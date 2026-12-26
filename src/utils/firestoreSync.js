import {
  addDoc,
  arrayUnion,
  collection,
  deleteField,
  doc,
  FieldPath,
  getDocs,
  increment,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

function sanitizeKeyToken(raw) {
  return String(raw || '')
    .trim()
    .replace(/[~*/[\].]/g, '_');
}

/**
 * Derive a deterministic Firestore map key for an attendance log entry so two
 * devices marking the same scheduled slot resolve cleanly to the same field
 * while separate slots/quick/extra logs never overwrite each other.
 */
export function getLogEntryStorageKey(entry) {
  if (!entry || typeof entry !== 'object') return `log_${Date.now()}`;
  if (entry.firestoreKey) return String(entry.firestoreKey);
  if (!entry.isExtra) {
    if (entry.timetableEntryId) return `sched_${sanitizeKeyToken(entry.timetableEntryId)}`;
    if (entry.slotId && entry.subjectId) {
      return `sched_${sanitizeKeyToken(entry.slotId)}__${sanitizeKeyToken(entry.subjectId)}`;
    }
  }
  return sanitizeKeyToken(entry.id || `entry_${Date.now()}`);
}

/**
 * Strip transient fields (`firestoreKey`, `undefined`) before persisting a single log entry.
 */
export function cleanLogEntryForFirestore(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const out = {};
  Object.entries(entry).forEach(([k, v]) => {
    if (k === 'firestoreKey' || v === undefined) return;
    out[k] = v;
  });
  return out;
}

/**
 * Normalize either legacy Array-per-day logs (`{ "2027-01-12": [...] }`) or
 * new Map-per-day logs (`{ "2027-01-12": { key: entryObj } }`) into Array-per-day
 * for React state, attendanceMath, and adminAnalytics — also reporting which dates
 * were still stored as legacy Arrays on Firestore.
 */
export function normalizeLogsWithMetadata(rawLogs) {
  const normalized = {};
  const legacyArrayDates = new Set();

  if (!rawLogs || typeof rawLogs !== 'object' || Array.isArray(rawLogs)) {
    return { logs: normalized, legacyArrayDates };
  }

  Object.entries(rawLogs).forEach(([dateIso, dayVal]) => {
    if (!dayVal) return;
    if (Array.isArray(dayVal)) {
      legacyArrayDates.add(dateIso);
      normalized[dateIso] = dayVal.filter((e) => e && typeof e === 'object');
      return;
    }
    if (typeof dayVal === 'object') {
      const arr = Object.entries(dayVal)
        .filter(([, entry]) => entry && typeof entry === 'object')
        .map(([mapKey, entry]) => ({
          ...entry,
          firestoreKey: entry.firestoreKey || mapKey,
        }))
        .sort(
          (a, b) =>
            Number(a.createdAt ?? a.timestamp ?? 0) - Number(b.createdAt ?? b.timestamp ?? 0)
        );
      if (arr.length > 0) {
        normalized[dateIso] = arr;
      }
    }
  });

  return { logs: normalized, legacyArrayDates };
}

/**
 * Convert Array-per-day logs `{ dateIso: [entry, ...] }` into nested Map format
 * `{ dateIso: { [entryKey]: cleanEntry } }` for initial Firestore writes / imports.
 */
export function serializeLogsToFirestoreMap(logs) {
  const mapLogs = {};
  if (!logs || typeof logs !== 'object') return mapLogs;

  Object.entries(logs).forEach(([dateIso, dayVal]) => {
    if (Array.isArray(dayVal)) {
      if (dayVal.length === 0) return;
      const dayMap = {};
      dayVal.forEach((entry) => {
        const clean = cleanLogEntryForFirestore(entry);
        if (!clean) return;
        const key = getLogEntryStorageKey(entry);
        dayMap[key] = clean;
      });
      if (Object.keys(dayMap).length > 0) {
        mapLogs[dateIso] = dayMap;
      }
    } else if (dayVal && typeof dayVal === 'object') {
      const dayMap = {};
      Object.entries(dayVal).forEach(([k, entry]) => {
        const clean = cleanLogEntryForFirestore(entry);
        if (clean) dayMap[k] = clean;
      });
      if (Object.keys(dayMap).length > 0) {
        mapLogs[dateIso] = dayMap;
      }
    }
  });

  return mapLogs;
}

/**
 * Build a full initial/replacement user document payload (serializing logs as nested Maps).
 */
export function getSubjectComponentKey(subjectOrId) {
  const raw =
    typeof subjectOrId === 'string'
      ? subjectOrId
      : subjectOrId?.id || subjectOrId?.subjectId || '';
  return sanitizeKeyToken(raw || 'unknown_subject');
}

/**
 * Determine whether a Firestore user document represents a returning/onboarded user,
 * supporting canonical `onboarded: true`, `profile.onboardingCompleted: true`,
 * and legacy accounts with saved subjects/timetable.
 */
export function hasCompletedOnboardingFromDoc(data) {
  if (!data || typeof data !== 'object') return false;
  if (data.onboarded === true) return true;
  if (data.profile?.onboardingCompleted === true) return true;
  const hasSubjects = Array.isArray(data.subjects) && data.subjects.length > 0;
  const hasTimetable =
    data.timetable &&
    typeof data.timetable === 'object' &&
    Object.values(data.timetable).some((arr) => Array.isArray(arr) && arr.length > 0);
  if (hasSubjects && hasTimetable) return true;
  if (hasSubjects) return true;
  return false;
}

export function buildFullUserFirestorePayload(trackerState, user) {
  const isOnboarded = Boolean(
    trackerState?.onboarded || trackerState?.profile?.onboardingCompleted
  );
  return {
    onboarded: isOnboarded,
    profile: {
      ...(trackerState.profile || {}),
      ...(isOnboarded ? { onboardingCompleted: true } : {}),
    },
    studentProfile: trackerState.studentProfile,
    subjects: trackerState.subjects,
    timeSlots: trackerState.timeSlots,
    timetable: trackerState.timetable,
    logs: serializeLogsToFirestoreMap(trackerState.logs),
    officialBaselines: trackerState.officialBaselines || {},
    holidays: trackerState.holidays || [],
    holidayRanges: trackerState.holidayRanges || trackerState.holidays || [],
    dayOverrides: trackerState.dayOverrides || {},
    calendarEvents: trackerState.calendarEvents || [],
    subscribedPackId: trackerState.subscribedPackId || null,
    subscribedPackVersion: Number(trackerState.subscribedPackVersion) || 0,
    hasCustomTimetableEdits: Boolean(trackerState.hasCustomTimetableEdits),
    dismissedPackVersion:
      trackerState.dismissedPackVersion !== null && trackerState.dismissedPackVersion !== undefined
        ? Number(trackerState.dismissedPackVersion) || null
        : null,
    semesterArchives: Array.isArray(trackerState.semesterArchives)
      ? trackerState.semesterArchives
      : [],
    readNoticeIds: trackerState.readNoticeIds || [],
    dismissedPinnedIds: trackerState.dismissedPinnedIds || [],
    mascotBond: trackerState.mascotBond || {},
    notifications: trackerState.notifications,
    email: user?.email || '',
    displayName: user?.displayName || trackerState.profile?.studentName || '',
    photoURL: user?.photoURL || '',
    lastSyncedAt: serverTimestamp(),
    lastUpdated: serverTimestamp(),
  };
}

/**
 * Safely apply an atomic Firestore `updateDoc` patch, falling back to `setDoc(..., { merge: true })`
 * only if the user document does not exist yet (`not-found`).
 */
export async function safePatchUserDoc(userRef, patchOrFieldArgs, buildFallbackPayload = null) {
  if (!userRef) return;
  try {
    if (Array.isArray(patchOrFieldArgs)) {
      await updateDoc(userRef, ...patchOrFieldArgs);
    } else {
      await updateDoc(userRef, patchOrFieldArgs);
    }
  } catch (err) {
    const code = String(err?.code || '').toLowerCase();
    const msg = String(err?.message || '').toLowerCase();
    if (
      (code === 'not-found' || msg.includes('no document to update')) &&
      typeof buildFallbackPayload === 'function'
    ) {
      await setDoc(userRef, buildFallbackPayload(), { merge: true });
      return;
    }
    throw err;
  }
}

/**
 * Persist a single attendance mark (`present`, `absent`, `od`, `cancelled`, `scheduled`)
 * via FieldPath / dot-notation `updateDoc` without overwriting other dates or slots.
 */
export async function syncLogEntryMark({
  db,
  uid,
  dateIso,
  entry,
  promoteDayLogs = null,
  buildFallbackPayload = null,
}) {
  if (!db || !uid || !dateIso || !entry) return;
  const userRef = doc(db, 'users', uid);

  if (Array.isArray(promoteDayLogs)) {
    const dayMap = {};
    promoteDayLogs.forEach((item) => {
      const clean = cleanLogEntryForFirestore(item);
      if (clean) dayMap[getLogEntryStorageKey(item)] = clean;
    });
    await safePatchUserDoc(
      userRef,
      [
        new FieldPath('logs', dateIso),
        dayMap,
        'lastSyncedAt',
        serverTimestamp(),
        'lastUpdated',
        serverTimestamp(),
      ],
      buildFallbackPayload
    );
    return;
  }

  const entryKey = getLogEntryStorageKey(entry);
  const cleanEntry = cleanLogEntryForFirestore(entry);
  if (!cleanEntry) return;

  await safePatchUserDoc(
    userRef,
    [
      new FieldPath('logs', dateIso, entryKey),
      cleanEntry,
      'lastSyncedAt',
      serverTimestamp(),
      'lastUpdated',
      serverTimestamp(),
    ],
    buildFallbackPayload
  );
}

/**
 * Persist batch log marks across multiple dates/slots cleanly in a single atomic `updateDoc`.
 */
export async function syncBatchLogMarks({
  db,
  uid,
  items = [],
  legacyArrayDates = null,
  stateLogs = {},
  buildFallbackPayload = null,
}) {
  if (!db || !uid || !Array.isArray(items) || items.length === 0) return;
  const userRef = doc(db, 'users', uid);
  const fieldArgs = [];
  const promotedDates = new Set();

  items.forEach(({ dateIso, entry }) => {
    if (!dateIso || !entry) return;
    if (legacyArrayDates?.has(dateIso) && !promotedDates.has(dateIso)) {
      promotedDates.add(dateIso);
      const dayMap = {};
      (stateLogs[dateIso] || []).forEach((item) => {
        const clean = cleanLogEntryForFirestore(item);
        if (clean) dayMap[getLogEntryStorageKey(item)] = clean;
      });
      fieldArgs.push(new FieldPath('logs', dateIso), dayMap);
      return;
    }
    if (!promotedDates.has(dateIso)) {
      const clean = cleanLogEntryForFirestore(entry);
      if (clean) {
        fieldArgs.push(new FieldPath('logs', dateIso, getLogEntryStorageKey(entry)), clean);
      }
    }
  });

  if (fieldArgs.length === 0) return;
  fieldArgs.push('lastSyncedAt', serverTimestamp(), 'lastUpdated', serverTimestamp());
  await safePatchUserDoc(userRef, fieldArgs, buildFallbackPayload);
}

/**
 * Remove a single attendance mark via `deleteField()` (so concurrent device marks are untouched).
 */
export async function syncLogEntryDelete({
  db,
  uid,
  dateIso,
  entry,
  promoteDayLogs = null,
  buildFallbackPayload = null,
}) {
  if (!db || !uid || !dateIso || !entry) return;
  const userRef = doc(db, 'users', uid);

  if (Array.isArray(promoteDayLogs)) {
    const dayMap = {};
    promoteDayLogs.forEach((item) => {
      const clean = cleanLogEntryForFirestore(item);
      if (clean) dayMap[getLogEntryStorageKey(item)] = clean;
    });
    await safePatchUserDoc(
      userRef,
      [
        new FieldPath('logs', dateIso),
        Object.keys(dayMap).length > 0 ? dayMap : deleteField(),
        'lastSyncedAt',
        serverTimestamp(),
        'lastUpdated',
        serverTimestamp(),
      ],
      buildFallbackPayload
    );
    return;
  }

  const entryKey = getLogEntryStorageKey(entry);
  await safePatchUserDoc(
    userRef,
    [
      new FieldPath('logs', dateIso, entryKey),
      deleteField(),
      'lastSyncedAt',
      serverTimestamp(),
      'lastUpdated',
      serverTimestamp(),
    ],
    buildFallbackPayload
  );
}

/**
 * Atomically increment Mascot Bond XP & numeric counters and merge array claims (`arrayUnion`)
 * without overwriting concurrent progress from another device.
 */
export async function syncMascotBondDelta({
  db,
  uid,
  xpDelta = 0,
  newLevel = null,
  streak = null,
  lastLoggedDay = undefined,
  lastSecretClaimedDate = undefined,
  claimedSecretDate = undefined,
  lastHeadpatDate = undefined,
  lastWinBackDate = undefined,
  dailyBanterXpDate = undefined,
  dailyBanterXpDelta = 0,
  resetDailyBanterCount = undefined,
  newSeenBanterIds = [],
  newCompletedEpisodeIds = [],
  buildFallbackPayload = null,
}) {
  if (!db || !uid) return;
  const userRef = doc(db, 'users', uid);
  const patch = {
    lastSyncedAt: serverTimestamp(),
    lastUpdated: serverTimestamp(),
  };

  if (xpDelta > 0) {
    patch['mascotBond.xp'] = increment(Math.round(xpDelta));
  }
  if (newLevel !== null && newLevel !== undefined) {
    patch['mascotBond.level'] = newLevel;
  }
  if (streak !== null && streak !== undefined) {
    patch['mascotBond.streak'] = streak;
  }
  if (lastLoggedDay !== undefined) {
    patch['mascotBond.lastLoggedDay'] = lastLoggedDay;
  }
  if (lastSecretClaimedDate !== undefined) {
    patch['mascotBond.lastSecretClaimedDate'] = lastSecretClaimedDate;
  }
  if (claimedSecretDate) {
    patch['mascotBond.claimedSecretDates'] = arrayUnion(claimedSecretDate);
  }
  if (lastHeadpatDate !== undefined) {
    patch['mascotBond.lastHeadpatDate'] = lastHeadpatDate;
  }
  if (lastWinBackDate !== undefined) {
    patch['mascotBond.lastWinBackDate'] = lastWinBackDate;
  }
  if (dailyBanterXpDate !== undefined) {
    patch['mascotBond.dailyBanterXpDate'] = dailyBanterXpDate;
  }
  if (typeof resetDailyBanterCount === 'number') {
    patch['mascotBond.dailyBanterXpCount'] = resetDailyBanterCount;
  } else if (dailyBanterXpDelta > 0) {
    patch['mascotBond.dailyBanterXpCount'] = increment(dailyBanterXpDelta);
  }
  if (Array.isArray(newSeenBanterIds) && newSeenBanterIds.length > 0) {
    patch['mascotBond.seenBanterIds'] = arrayUnion(...newSeenBanterIds);
  }
  if (Array.isArray(newCompletedEpisodeIds) && newCompletedEpisodeIds.length > 0) {
    patch['mascotBond.completedEpisodeIds'] = arrayUnion(...newCompletedEpisodeIds);
  }

  await safePatchUserDoc(userRef, patch, buildFallbackPayload);
}

/**
 * Atomically persist or remove a single subject/component official baseline via FieldPath `updateDoc`.
 */
export async function syncOfficialBaseline({
  db,
  uid,
  subjectKey,
  baseline,
  buildFallbackPayload = null,
}) {
  if (!db || !uid || !subjectKey) return;
  const safeKey = sanitizeKeyToken(subjectKey);
  const userRef = doc(db, 'users', uid);

  await safePatchUserDoc(
    userRef,
    [
      new FieldPath('officialBaselines', safeKey),
      baseline ? baseline : deleteField(),
      'lastSyncedAt',
      serverTimestamp(),
      'lastUpdated',
      serverTimestamp(),
    ],
    buildFallbackPayload
  );
}

/**
 * Atomically update the user's single VNIT enrollmentNumber via dot-notation `updateDoc`.
 */
export async function syncEnrollmentNumber({
  db,
  uid,
  enrollmentNumber,
  buildFallbackPayload = null,
}) {
  if (!db || !uid) return;
  const clean = String(enrollmentNumber ?? '').trim().toUpperCase();
  const userRef = doc(db, 'users', uid);

  await safePatchUserDoc(
    userRef,
    {
      'profile.enrollmentNumber': clean,
      'studentProfile.enrollmentNumber': clean,
      lastSyncedAt: serverTimestamp(),
      lastUpdated: serverTimestamp(),
    },
    buildFallbackPayload
  );
}

/**
 * Atomically persist the user's `preferMonogram` avatar preference via `{ merge: true }`
 * / dot-notation updateDoc without touching `presence` or other profile fields.
 */
export async function syncPreferMonogram({
  db,
  uid,
  preferMonogram,
  buildFallbackPayload = null,
}) {
  if (!db || !uid) return;
  const userRef = doc(db, 'users', uid);
  await safePatchUserDoc(
    userRef,
    {
      'profile.preferMonogram': Boolean(preferMonogram),
      lastSyncedAt: serverTimestamp(),
      lastUpdated: serverTimestamp(),
    },
    buildFallbackPayload
  );
}

const PACKS_CACHE_KEY = 'bunkly_timetable_packs_cache_v1';

function readCachedTimetablePacks() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(PACKS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCachedTimetablePacks(packs) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(PACKS_CACHE_KEY, JSON.stringify(packs));
  } catch {
    // Ignore storage quota errors
  }
}

function isPermissionDeniedError(err) {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return code === 'permission-denied' || msg.includes('missing or insufficient permissions');
}

/**
 * Fetch active official timetable packs from `timetablePacks` with offline cache
 * and silent graceful handling of offline or `permission-denied` states.
 */
export async function fetchActiveTimetablePacks(db) {
  const cached = readCachedTimetablePacks();
  if (!db) {
    return { packs: cached, fromCache: true, permissionDenied: false, offline: true };
  }
  try {
    const snap = await getDocs(query(collection(db, 'timetablePacks'), where('active', '==', true)));
    const packs = snap.docs
      .map((d) => {
        const data = d.data() || {};
        return {
          ...data,
          packId: data.packId || d.id,
          updatedAt:
            typeof data.updatedAt?.toDate === 'function'
              ? data.updatedAt.toDate().toISOString()
              : data.updatedAt || null,
        };
      })
      .sort((a, b) => String(b.semesterStart || '').localeCompare(String(a.semesterStart || '')));
    writeCachedTimetablePacks(packs);
    return { packs, fromCache: false, permissionDenied: false, offline: false };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return { packs: cached, fromCache: true, permissionDenied: true, offline: false };
    }
    return { packs: cached, fromCache: true, permissionDenied: false, offline: true };
  }
}

/**
 * Admin-only: atomically publish a new version of an official pack (`timetablePacks/{packId}`).
 * Increments `version` inside a Firestore transaction unless `forceInitialVersion` is set.
 */
export async function publishTimetablePack(db, packData, adminUser = null, { forceInitialVersion = false } = {}) {
  if (!db || !packData?.packId) {
    throw new Error('Missing Firestore instance or packId.');
  }
  const packRef = doc(db, 'timetablePacks', packData.packId);

  const published = await runTransaction(db, async (tx) => {
    const existingSnap = await tx.get(packRef);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;
    const prevVersion = Number(existingData?.version) || 0;
    const nextVersion = forceInitialVersion && !existingSnap.exists()
      ? Math.max(1, Number(packData.version) || 1)
      : Math.max(prevVersion + 1, Number(packData.version) || 1);

    const payload = {
      packId: packData.packId,
      college: String(packData.college || 'VNIT Nagpur').trim(),
      branch: String(packData.branch || 'CSE').trim(),
      yearLabel: String(packData.yearLabel || '1st Year').trim(),
      semesterLabel: String(packData.semesterLabel || '').trim(),
      semesterStart: String(packData.semesterStart || '').trim(),
      semesterEnd: String(packData.semesterEnd || '').trim(),
      batchNumber: Number(packData.batchNumber) || 1,
      section: String(packData.section || '').trim(),
      sectionOrBatch: String(packData.sectionOrBatch || '').trim(),
      version: nextVersion,
      changelog: String(packData.changelog || `Updated to v${nextVersion}`).trim(),
      subjects: Array.isArray(packData.subjects) ? packData.subjects : [],
      timeSlots: Array.isArray(packData.timeSlots) ? packData.timeSlots : [],
      timetable: packData.timetable || {},
      holidays: Array.isArray(packData.holidays) ? packData.holidays : [],
      holidayRanges: Array.isArray(packData.holidayRanges)
        ? packData.holidayRanges
        : Array.isArray(packData.holidays)
        ? packData.holidays
        : [],
      dayOverrides: packData.dayOverrides || {},
      calendarEvents: Array.isArray(packData.calendarEvents) ? packData.calendarEvents : [],
      active: packData.active !== false,
      updatedAt: serverTimestamp(),
      updatedBy: adminUser?.uid || packData.updatedBy || 'admin',
      updatedByName: adminUser?.displayName || adminUser?.email || 'Admin',
    };

    tx.set(packRef, payload, { merge: true });
    return {
      ...payload,
      updatedAt: new Date().toISOString(),
    };
  });

  // Update local cache optimistically
  const prevCached = readCachedTimetablePacks().filter((p) => p?.packId !== published.packId);
  writeCachedTimetablePacks([published, ...prevCached]);
  return published;
}

/**
 * Route an Admin Timetable Pack save strictly through `POST /api/admin-save-pack`
 * so Firestore Admin REST persists the document (never silently blocked by client rules)
 * and auto-increments `version`. Updates local pack cache immediately on success.
 */
export async function saveTimetablePackViaApi(packId, packData, adminUser = null) {
  const cleanId = String(packId || packData?.packId || '').trim();
  if (!cleanId) {
    throw new Error('Missing packId.');
  }
  const idToken = adminUser?.getIdToken ? await adminUser.getIdToken() : '';
  if (!idToken) {
    const err = new Error('Sign in again to save timetable packs.');
    err.code = 'auth-required';
    throw err;
  }

  const payloadPack = {
    ...(packData && typeof packData === 'object' ? packData : {}),
    packId: cleanId,
  };
  delete payloadPack.id;

  const resp = await fetch('/api/admin-save-pack', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ packId: cleanId, pack: payloadPack }),
  });

  const contentType = String(resp.headers.get('content-type') || '');
  if (!contentType.includes('application/json')) {
    const err = new Error('Save endpoint inactive in static preview — run on Vercel or dev server.');
    err.code = 'preview-inactive';
    throw err;
  }

  const data = await resp.json();
  if (!resp.ok || !data?.ok) {
    const err = new Error(
      data?.reason === 'missing_service_account'
        ? 'Configure FIREBASE_SERVICE_ACCOUNT_JSON on server to save timetable packs.'
        : data?.error || `Failed to save pack (HTTP ${resp.status}).`
    );
    err.code = data?.reason || `http-${resp.status}`;
    err.status = resp.status;
    throw err;
  }

  const savedDoc = {
    ...payloadPack,
    ...(data.doc && typeof data.doc === 'object' ? data.doc : {}),
    packId: data.packId || cleanId,
    version: data.version || data.doc?.version || 1,
  };

  const prevCached = readCachedTimetablePacks().filter((p) => p?.packId !== savedDoc.packId);
  writeCachedTimetablePacks([savedDoc, ...prevCached]);
  return savedDoc;
}

/**
 * Push a saved official pack to all matching untouched students via `POST /api/admin-sync-pack`.
 */
export async function syncTimetablePackViaApi(packId, adminUser = null, { force = false } = {}) {
  const cleanId = String(packId || '').trim();
  if (!cleanId) {
    throw new Error('Missing packId.');
  }
  const idToken = adminUser?.getIdToken ? await adminUser.getIdToken() : '';
  if (!idToken) {
    const err = new Error('Sign in again to sync students.');
    err.code = 'auth-required';
    throw err;
  }

  const resp = await fetch('/api/admin-sync-pack', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ packId: cleanId, ...(force ? { force: true } : {}) }),
  });

  const contentType = String(resp.headers.get('content-type') || '');
  if (!contentType.includes('application/json')) {
    const err = new Error('Sync endpoint inactive in static preview — run on Vercel or dev server.');
    err.code = 'preview-inactive';
    throw err;
  }

  const data = await resp.json();
  if (!resp.ok || !data?.ok) {
    const err = new Error(
      data?.reason === 'missing_service_account'
        ? 'Configure FIREBASE_SERVICE_ACCOUNT_JSON on server to push pack updates.'
        : data?.error || 'Could not sync matching students.'
    );
    err.code = data?.reason || `http-${resp.status}`;
    err.status = resp.status;
    throw err;
  }

  return data;
}

/**
 * Community submission: write a student's verified timetable to `timetableSubmissions/{autoId}`.
 */
export async function submitBranchTimetable(db, submission, user = null) {
  if (!db) throw new Error('Cloud sync unavailable while offline.');
  const payload = {
    submittedByUid: user?.uid || submission.submittedByUid || '',
    submittedByName: String(
      submission.submittedByName || user?.displayName || user?.email || 'Student'
    ).trim(),
    college: String(submission.college || 'VNIT Nagpur').trim(),
    branch: String(submission.branch || '').trim(),
    yearLabel: String(submission.yearLabel || '').trim(),
    semesterLabel: String(submission.semesterLabel || '').trim(),
    semesterStart: String(submission.semesterStart || '').trim(),
    semesterEnd: String(submission.semesterEnd || '').trim(),
    section: String(submission.section || '').trim(),
    subjects: Array.isArray(submission.subjects) ? submission.subjects : [],
    timeSlots: Array.isArray(submission.timeSlots) ? submission.timeSlots : [],
    timetable: submission.timetable || {},
    holidays: Array.isArray(submission.holidays) ? submission.holidays : [],
    dayOverrides: submission.dayOverrides || {},
    note: String(submission.note || '').trim(),
    status: 'pending',
    createdAt: serverTimestamp(),
  };
  const ref = await addDoc(collection(db, 'timetableSubmissions'), payload);
  return { id: ref.id, ...payload };
}

/**
 * Admin-only: fetch pending branch timetable submissions.
 */
export async function fetchPendingTimetableSubmissions(db) {
  if (!db) return { submissions: [], permissionDenied: false, offline: true };
  try {
    const snap = await getDocs(
      query(collection(db, 'timetableSubmissions'), where('status', '==', 'pending'))
    );
    const submissions = snap.docs
      .map((d) => {
        const data = d.data() || {};
        return {
          id: d.id,
          ...data,
          createdAt:
            typeof data.createdAt?.toDate === 'function'
              ? data.createdAt.toDate().toISOString()
              : data.createdAt || null,
        };
      })
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return { submissions, permissionDenied: false, offline: false };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return { submissions: [], permissionDenied: true, offline: false };
    }
    return { submissions: [], permissionDenied: false, offline: true };
  }
}

/**
 * Admin-only: mark a pending submission as `'approved'` or `'dismissed'`.
 */
export async function resolveTimetableSubmission(db, submissionId, status, adminUid = '') {
  if (!db || !submissionId) return;
  const ref = doc(db, 'timetableSubmissions', submissionId);
  await updateDoc(ref, {
    status: status === 'approved' ? 'approved' : 'dismissed',
    resolvedAt: serverTimestamp(),
    resolvedBy: adminUid || 'admin',
  });
}
