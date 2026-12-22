import {
  arrayUnion,
  deleteField,
  doc,
  FieldPath,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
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

export function buildFullUserFirestorePayload(trackerState, user) {
  return {
    profile: trackerState.profile,
    studentProfile: trackerState.studentProfile,
    subjects: trackerState.subjects,
    timeSlots: trackerState.timeSlots,
    timetable: trackerState.timetable,
    logs: serializeLogsToFirestoreMap(trackerState.logs),
    officialBaselines: trackerState.officialBaselines || {},
    holidays: trackerState.holidays || [],
    dayOverrides: trackerState.dayOverrides || {},
    calendarEvents: trackerState.calendarEvents || [],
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
