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
  deleteUserDocRootFields,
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

function canonicalStringify(value) {
  const seen = new WeakSet();
  const sortValue = (v) => {
    if (v === null || v === undefined) return null;
    if (typeof v !== 'object') return v;
    if (seen.has(v)) return null;
    seen.add(v);
    if (Array.isArray(v)) {
      return v.map(sortValue);
    }
    const sorted = {};
    Object.keys(v)
      .sort()
      .forEach((k) => {
        if (v[k] !== undefined) {
          sorted[k] = sortValue(v[k]);
        }
      });
    return sorted;
  };
  return JSON.stringify(sortValue(value));
}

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
  const forceSync = body.force === true;
  if (!packId) {
    return res.status(400).json({ ok: false, error: 'Missing required field "packId".' });
  }

  const getPackFn = typeof req._getPackImpl === 'function' ? req._getPackImpl : getTimetablePackDoc;
  const listPacksFn = typeof req._listPacksImpl === 'function' ? req._listPacksImpl : listTimetablePackDocs;
  const listUsersFn = typeof req._listUsersImpl === 'function' ? req._listUsersImpl : listUserDocs;
  const patchUserFn =
    typeof req._patchUserImpl === 'function' ? req._patchUserImpl : patchUserDocFieldPaths;
  const deleteRootFieldsFn =
    typeof req._deleteRootFieldsImpl === 'function'
      ? req._deleteRootFieldsImpl
      : deleteUserDocRootFields;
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
  const errorSamples = [];
  const pushErrorSample = (uid, errMsg) => {
    if (errorSamples.length < 5) {
      errorSamples.push({ uid, error: String(errMsg || 'unknown_error').slice(0, 220) });
    }
  };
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
    const userSemStart = String(userDoc.profile?.semesterStart || '').trim();
    const userSemEnd = String(userDoc.profile?.semesterEnd || '').trim();
    const nextState = applyPackPreservingAttendance(userDoc, targetPack);
    const targetSemStart = String(nextState.profile?.semesterStart || targetPack.semesterStart || '').trim();
    const targetSemEnd = String(nextState.profile?.semesterEnd || targetPack.semesterEnd || '').trim();

    const strayRootKeys = [];
    if (Object.prototype.hasOwnProperty.call(userDoc, 'semesterStart')) strayRootKeys.push('semesterStart');
    if (Object.prototype.hasOwnProperty.call(userDoc, 'semesterEnd')) strayRootKeys.push('semesterEnd');
    const hasRootSemesterFields = strayRootKeys.length > 0;

    const subjectsDrifted =
      canonicalStringify(userDoc.subjects || []) !== canonicalStringify(nextState.subjects || []);
    const timeSlotsDrifted =
      canonicalStringify(userDoc.timeSlots || []) !== canonicalStringify(nextState.timeSlots || []);
    const timetableDrifted =
      canonicalStringify(userDoc.timetable || {}) !== canonicalStringify(nextState.timetable || {});
    const holidaysDrifted =
      canonicalStringify(userDoc.holidays || []) !== canonicalStringify(nextState.holidays || []);
    const holidayRangesDrifted =
      canonicalStringify(userDoc.holidayRanges || []) !== canonicalStringify(nextState.holidayRanges || []);
    const dayOverridesDrifted =
      canonicalStringify(userDoc.dayOverrides || {}) !== canonicalStringify(nextState.dayOverrides || {});
    const calendarEventsDrifted =
      canonicalStringify(userDoc.calendarEvents || []) !== canonicalStringify(nextState.calendarEvents || []);

    const upToDate =
      !forceSync &&
      !match.isLegacyRelink &&
      !hasRootSemesterFields &&
      userVersion >= targetVersion &&
      userSemStart === targetSemStart &&
      userSemEnd === targetSemEnd &&
      !subjectsDrifted &&
      !timeSlotsDrifted &&
      !timetableDrifted &&
      !holidaysDrifted &&
      !holidayRangesDrifted &&
      !dayOverridesDrifted &&
      !calendarEventsDrifted;

    if (upToDate) {
      alreadyUpToDate += 1;
      continue;
    }

    // Step 1: Patch data fields cleanly — nested `profile.*` ONLY, zero omitted delete keys mixed in!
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
    try {
      const patchRes = await patchUserFn(uid, patchObj, fieldPaths);
      if (!patchRes?.ok) {
        errors += 1;
        pushErrorSample(uid, patchRes?.error || patchRes?.reason || `status_${patchRes?.status || 'failed'}`);
        continue;
      }

      // Step 2: Dedicated root-level cleanup (separate REST PATCH with empty fields + updateMask)
      // so deleting stray root semesterStart/semesterEnd can NEVER drop or block profile.* updates.
      if (hasRootSemesterFields) {
        const delRes = await deleteRootFieldsFn(uid, strayRootKeys);
        if (!delRes?.ok) {
          errors += 1;
          pushErrorSample(uid, `root_cleanup_failed: ${delRes?.error || delRes?.reason || delRes?.status || 'failed'}`);
          continue;
        }
      }

      synced += 1;
    } catch (err) {
      errors += 1;
      pushErrorSample(uid, err?.message || 'exception');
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
    ...(errorSamples.length > 0 ? { errorSamples } : {}),
    message: `Synced ${synced} student${synced === 1 ? '' : 's'} · Skipped ${skippedCustomEdited} custom-edited${
      errors > 0 ? ` · ${errors} failed` : ''
    }`,
  });
}
