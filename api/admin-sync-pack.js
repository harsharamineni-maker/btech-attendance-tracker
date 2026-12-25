/**
 * api/admin-sync-pack.js
 *
 * POST /api/admin-sync-pack
 * Body: { packId: string }
 *
 * Requires a verified Firebase Auth ID token belonging to the configured Admin UID or ADMIN_EMAILS.
 * Finds all users matching `subscribedPackId === pack.packId` OR (subscribed to an inactive/legacy pack
 * AND matching normalized `(college, branch, section, batchNumber)`).
 *
 * - For untouched students (`!hasCustomTimetableEdits`): patches `users/{uid}` atomically via
 *   `updateMask.fieldPaths` so `logs`, `presence`, `profile.studentName`, `officialBaselines`,
 *   and companion state are strictly preserved.
 * - Skips custom-edited students (`hasCustomTimetableEdits === true`) so they see the
 *   "Apply Update / Keep Mine" banner on next login.
 */
import {
  getTimetablePackDoc,
  isAdminClaims,
  isFirestoreAdminConfigured,
  listTimetablePackDocs,
  listUserDocs,
  patchUserDocFieldPaths,
  verifyFirebaseIdToken,
} from './_firestoreAdmin.js';
import {
  applyPackPreservingAttendance,
  doesUserDocMatchTargetPack,
} from '../src/utils/timetablePacks.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed. Use POST.' });
  }

  const authHeader = String(req.headers?.authorization || req.headers?.Authorization || '').trim();
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ ok: false, error: 'Missing Authorization Bearer token.' });
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return res.status(401).json({ ok: false, error: 'Empty Authorization Bearer token.' });
  }

  const verifyFn =
    typeof req._verifyTokenImpl === 'function' ? req._verifyTokenImpl : verifyFirebaseIdToken;
  const authRes = await verifyFn(idToken);
  if (!authRes?.ok || !authRes?.claims?.uid) {
    return res.status(401).json({ ok: false, error: 'Invalid or expired Firebase ID token.' });
  }
  if (!isAdminClaims(authRes.claims)) {
    return res.status(403).json({ ok: false, error: 'Forbidden: admin privileges required.' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const packId = String(body.packId || '').trim();
  if (!packId) {
    return res.status(400).json({ ok: false, error: 'Missing required field "packId".' });
  }

  const getPackFn = typeof req._getPackImpl === 'function' ? req._getPackImpl : getTimetablePackDoc;
  const listPacksFn = typeof req._listPacksImpl === 'function' ? req._listPacksImpl : listTimetablePackDocs;
  const listUsersFn = typeof req._listUsersImpl === 'function' ? req._listUsersImpl : listUserDocs;
  const patchUserFn =
    typeof req._patchUserImpl === 'function' ? req._patchUserImpl : patchUserDocFieldPaths;
  const usingMocks =
    typeof req._getPackImpl === 'function' ||
    typeof req._listUsersImpl === 'function' ||
    typeof req._patchUserImpl === 'function';

  if (!usingMocks && !isFirestoreAdminConfigured()) {
    return res.status(200).json({
      ok: false,
      reason: 'missing_service_account',
      error: 'Server Firestore Admin credentials (FIREBASE_SERVICE_ACCOUNT_JSON) are not configured.',
    });
  }

  const packRes = await getPackFn(packId);
  if (!packRes?.ok || !packRes?.doc) {
    return res.status(404).json({ ok: false, error: `Timetable pack "${packId}" not found.` });
  }
  const targetPack = { ...packRes.doc, packId: packRes.doc.packId || packId };
  if (targetPack.active === false) {
    return res.status(400).json({ ok: false, error: `Timetable pack "${packId}" is inactive.` });
  }

  const [allPacksRes, usersRes] = await Promise.all([listPacksFn(), listUsersFn()]);
  if (!usersRes?.ok) {
    return res.status(502).json({ ok: false, error: 'Could not list student accounts from Firestore.' });
  }

  const activePackIdsSet = new Set(
    (allPacksRes?.docs || [])
      .filter((p) => p && p.active !== false && (p.packId || p.id))
      .map((p) => String(p.packId || p.id).trim())
  );
  activePackIdsSet.add(packId);

  let synced = 0;
  let skippedCustomEdited = 0;
  let alreadyUpToDate = 0;
  let errors = 0;
  const targetVersion = Math.max(1, Number(targetPack.version) || 1);

  for (const userDoc of usersRes.docs || []) {
    const uid = String(userDoc?.uid || userDoc?.id || '').trim();
    if (!uid) continue;

    const match = doesUserDocMatchTargetPack(userDoc, targetPack, activePackIdsSet);
    if (!match.matches) continue;

    if (userDoc.hasCustomTimetableEdits) {
      skippedCustomEdited += 1;
      continue;
    }

    const userVersion = Number(userDoc.subscribedPackVersion) || 0;
    const userSemEnd = String(userDoc.profile?.semesterEnd || '').trim();
    const targetSemEnd = String(targetPack.semesterEnd || '').trim();
    const hasRootSemesterFields =
      Object.prototype.hasOwnProperty.call(userDoc, 'semesterStart') ||
      Object.prototype.hasOwnProperty.call(userDoc, 'semesterEnd');
    const nextState = applyPackPreservingAttendance(userDoc, targetPack);
    const userHolCount = Array.isArray(userDoc.holidays) ? userDoc.holidays.length : 0;
    const targetHolCount = Array.isArray(nextState.holidays) ? nextState.holidays.length : 0;

    const upToDate =
      !match.isLegacyRelink &&
      !hasRootSemesterFields &&
      userVersion >= targetVersion &&
      (!targetSemEnd || userSemEnd === targetSemEnd) &&
      userHolCount === targetHolCount;

    if (upToDate) {
      alreadyUpToDate += 1;
      continue;
    }

    // Write semesterStart/semesterEnd strictly inside nested `profile`.
    // Include root `semesterStart`/`semesterEnd` ONLY in `fieldPaths` (omitted from `patchObj`),
    // which performs Firestore REST FieldValue.delete() to remove any accidental root-level fields.
    const patchObj = {
      profile: {
        semesterStart: nextState.profile.semesterStart,
        semesterEnd: nextState.profile.semesterEnd,
        trackingStartDate: nextState.profile.trackingStartDate,
      },
      subjects: nextState.subjects,
      timeSlots: nextState.timeSlots,
      timetable: nextState.timetable,
      holidays: nextState.holidays,
      holidayRanges: nextState.holidayRanges,
      dayOverrides: nextState.dayOverrides,
      calendarEvents: nextState.calendarEvents,
      subscribedPackId: targetPack.packId,
      subscribedPackVersion: targetVersion,
      hasCustomTimetableEdits: false,
      dismissedPackVersion: null,
      lastUpdated: new Date().toISOString(),
    };
    const fieldPaths = [
      'profile.semesterStart',
      'profile.semesterEnd',
      'profile.trackingStartDate',
      'semesterStart',
      'semesterEnd',
      'subjects',
      'timeSlots',
      'timetable',
      'holidays',
      'holidayRanges',
      'dayOverrides',
      'calendarEvents',
      'subscribedPackId',
      'subscribedPackVersion',
      'hasCustomTimetableEdits',
      'dismissedPackVersion',
      'lastUpdated',
    ];

    // Only touch logs/officialBaselines if subject ID remapping actually changed any entry ID
    if (
      userDoc.logs &&
      JSON.stringify(nextState.logs) !== JSON.stringify(userDoc.logs)
    ) {
      patchObj.logs = nextState.logs;
      fieldPaths.push('logs');
    }
    if (
      userDoc.officialBaselines &&
      JSON.stringify(nextState.officialBaselines) !== JSON.stringify(userDoc.officialBaselines)
    ) {
      patchObj.officialBaselines = nextState.officialBaselines;
      fieldPaths.push('officialBaselines');
    }

    // Note: intentionally NEVER touching `presence`, `profile.studentName`, or `mascotBond`!
    const patchRes = await patchUserFn(uid, patchObj, fieldPaths);
    if (patchRes?.ok) {
      synced += 1;
    } else {
      errors += 1;
    }
  }

  return res.status(200).json({
    ok: true,
    packId: targetPack.packId,
    version: targetVersion,
    synced,
    skippedCustomEdited,
    alreadyUpToDate,
    errors,
    message: `Synced ${synced} student${synced === 1 ? '' : 's'} · Skipped ${skippedCustomEdited} custom-edited`,
  });
}
