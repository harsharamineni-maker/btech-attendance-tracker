import { formatLocalDate, DAYS_MON_SAT } from './dateUtils';
import { normalizeDaySlots } from './scheduleEngine';
import { getBondLevelInfo } from '../data/mascotBondData';
import { normalizeLogsWithMetadata } from './firestoreSync';

export const STORAGE_KEY = 'btech_attendance_tracker_v1';

export function getUserStorageKey(uid) {
  return uid ? `${STORAGE_KEY}_${uid}` : STORAGE_KEY;
}

/**
 * Clear Bunkly's cached user/session localStorage keys while preserving UI theme preference.
 * Used before signing in as an impersonated debug UID and when ending an impersonated session.
 */
export function clearBunklyLocalStorage() {
  if (typeof localStorage === 'undefined') return;
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k === 'bunkly_theme') continue;
      if (
        k.startsWith(STORAGE_KEY) ||
        k.startsWith('bunkly_') ||
        k.startsWith('btech_')
      ) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage restriction
  }
}

export const DEFAULT_TIME_SLOTS = [
  { id: 'slot_1', label: '09:00 – 10:00', startTime: '09:00', endTime: '10:00' },
  { id: 'slot_2', label: '10:00 – 11:00', startTime: '10:00', endTime: '11:00' },
  { id: 'slot_3', label: '11:15 – 12:15', startTime: '11:15', endTime: '12:15' },
  { id: 'slot_4', label: '12:15 – 13:15', startTime: '12:15', endTime: '13:15' },
  { id: 'slot_5', label: '14:15 – 15:15', startTime: '14:15', endTime: '15:15' },
  { id: 'slot_6', label: '15:15 – 16:15', startTime: '15:15', endTime: '16:15' },
];

export function createInitialState() {
  const today = new Date();
  const year = today.getFullYear();
  const semStart = `${year}-08-03`;
  const semEnd = `${year}-12-22`;
  const todayIso = formatLocalDate(today);

  return {
    onboarded: false,
    profile: {
      studentName: '',
      branch: 'B.Tech Computer Science',
      semesterStart: semStart,
      semesterEnd: semEnd,
      trackingStartDate: semStart,
      targetPercentage: 75,
      overrideTarget: false,
      odCountsAsPresent: true,
      onboardingCompleted: false,
      companionId: 'girl',
      hasSeenCompanionChoice: false,
      enrollmentNumber: '',
      preferMonogram: false,
    },
    studentProfile: {
      name: '',
      branch: '',
      year: '',
      college: '',
      section: '',
      batch: null,
      isVnitS2027: false,
      electiveName: '',
      enrollmentNumber: '',
      completed: false,
    },
    subjects: [],
    timeSlots: DEFAULT_TIME_SLOTS,
    timetable: {
      Mon: [],
      Tue: [],
      Wed: [],
      Thu: [],
      Fri: [],
      Sat: [],
    },
    logs: {},
    officialBaselines: {},
    holidays: [],
    holidayRanges: [],
    dayOverrides: {},
    calendarEvents: [],
    subscribedPackId: null,
    subscribedPackVersion: 0,
    hasCustomTimetableEdits: false,
    dismissedPackVersion: null,
    semesterArchives: [],
    readNoticeIds: [],
    dismissedPinnedIds: [],
    mascotBond: {
      xp: 0,
      level: 1,
      streak: 0,
      lastLoggedDay: null,
      lastSecretClaimedDate: null,
      claimedSecretDates: [],
      lastHeadpatDate: null,
      lastWinBackDate: null,
      dailyBanterXpDate: null,
      dailyBanterXpCount: 0,
      seenBanterIds: [],
      completedEpisodeIds: [],
    },
    notifications: {
      enabled: false,
      reminderTime: '18:30',
      lastNotifiedDate: null,
      frequency: '2x',
      lockScreenStyle: 'companion',
      pushSubscribed: false,
      lastCompletedDate: null,
    },
  };
}

/**
 * Normalize partial or cloud-fetched tracker state against the current schema.
 */
export function normalizeTrackerState(parsed) {
  const base = createInitialState();
  if (!parsed || typeof parsed !== 'object') return base;
  const resolvedTimeSlots =
    Array.isArray(parsed.timeSlots) && parsed.timeSlots.length > 0
      ? parsed.timeSlots
      : base.timeSlots;
  const rawTimetable = { ...base.timetable, ...(parsed.timetable || {}) };
  const normalizedTimetable = { ...base.timetable };
  DAYS_MON_SAT.forEach((day) => {
    normalizedTimetable[day] = normalizeDaySlots(rawTimetable[day], resolvedTimeSlots);
  });

  const rawTourStatus = parsed.profile?.tourStatus;
  const rawCompanionMode = parsed.profile?.companionMode;
  const resolvedProfile = { ...base.profile, ...(parsed.profile || {}) };
  if (
    rawTourStatus !== 'pending' &&
    rawTourStatus !== 'completed' &&
    rawTourStatus !== 'skipped'
  ) {
    delete resolvedProfile.tourStatus;
  }
  if (rawCompanionMode !== 'flirty' && rawCompanionMode !== 'quiet') {
    delete resolvedProfile.companionMode;
  }
  resolvedProfile.companionId = parsed.profile?.companionId === 'boy' ? 'boy' : 'girl';
  resolvedProfile.hasSeenCompanionChoice = Boolean(parsed.profile?.hasSeenCompanionChoice);
  resolvedProfile.preferMonogram = Boolean(parsed.profile?.preferMonogram);
  resolvedProfile.enrollmentNumber = String(
    parsed.profile?.enrollmentNumber ?? parsed.studentProfile?.enrollmentNumber ?? ''
  )
    .trim()
    .toUpperCase();

  const rawStudentProfile =
    parsed.studentProfile && typeof parsed.studentProfile === 'object'
      ? parsed.studentProfile
      : {};
  const resolvedStudentProfile = {
    name: String(rawStudentProfile.name ?? '').trim(),
    branch: String(rawStudentProfile.branch ?? '').trim(),
    year: String(rawStudentProfile.year ?? '').trim(),
    college: String(rawStudentProfile.college ?? '').trim(),
    section: String(rawStudentProfile.section ?? '').trim(),
    batch:
      rawStudentProfile.batch !== undefined && rawStudentProfile.batch !== null && rawStudentProfile.batch !== ''
        ? Math.max(1, Number(rawStudentProfile.batch) || 1)
        : null,
    isVnitS2027: Boolean(rawStudentProfile.isVnitS2027),
    electiveName: String(rawStudentProfile.electiveName ?? '').trim(),
    enrollmentNumber: String(
      rawStudentProfile.enrollmentNumber ?? parsed.profile?.enrollmentNumber ?? ''
    )
      .trim()
      .toUpperCase(),
    completed: Boolean(rawStudentProfile.completed),
  };
  if (resolvedStudentProfile.name && !resolvedProfile.studentName) {
    resolvedProfile.studentName = resolvedStudentProfile.name;
  }
  if (
    resolvedStudentProfile.branch &&
    (!resolvedProfile.branch || resolvedProfile.branch === base.profile.branch)
  ) {
    resolvedProfile.branch = resolvedStudentProfile.branch;
  }

  return {
    ...base,
    onboarded: Boolean(
      parsed.onboarded === true || parsed.profile?.onboardingCompleted === true
    ),
    profile: resolvedProfile,
    studentProfile: resolvedStudentProfile,
    timetable: normalizedTimetable,
    notifications: {
      ...base.notifications,
      ...(parsed.notifications || {}),
      frequency: parsed.notifications?.frequency === '3x' ? '3x' : '2x',
      lockScreenStyle:
        parsed.notifications?.lockScreenStyle === 'discreet' ? 'discreet' : 'companion',
      pushSubscribed: Boolean(parsed.notifications?.pushSubscribed),
      lastCompletedDate: parsed.notifications?.lastCompletedDate || null,
    },
    subjects: Array.isArray(parsed.subjects) ? parsed.subjects : base.subjects,
    timeSlots: resolvedTimeSlots,
    logs: normalizeLogsWithMetadata(parsed.logs).logs,
    officialBaselines:
      parsed.officialBaselines &&
      typeof parsed.officialBaselines === 'object' &&
      !Array.isArray(parsed.officialBaselines)
        ? { ...parsed.officialBaselines }
        : {},
    holidays: Array.isArray(parsed.holidays) ? parsed.holidays : [],
    holidayRanges: Array.isArray(parsed.holidayRanges)
      ? parsed.holidayRanges
      : Array.isArray(parsed.holidays)
      ? parsed.holidays
      : [],
    dayOverrides:
      parsed.dayOverrides && typeof parsed.dayOverrides === 'object' && !Array.isArray(parsed.dayOverrides)
        ? parsed.dayOverrides
        : {},
    calendarEvents: Array.isArray(parsed.calendarEvents) ? parsed.calendarEvents : [],
    subscribedPackId:
      typeof parsed.subscribedPackId === 'string' && parsed.subscribedPackId.trim()
        ? parsed.subscribedPackId.trim()
        : null,
    subscribedPackVersion: Math.max(0, Number(parsed.subscribedPackVersion) || 0),
    hasCustomTimetableEdits: Boolean(parsed.hasCustomTimetableEdits),
    dismissedPackVersion:
      parsed.dismissedPackVersion !== null &&
      parsed.dismissedPackVersion !== undefined &&
      parsed.dismissedPackVersion !== ''
        ? Number(parsed.dismissedPackVersion) || null
        : null,
    semesterArchives: Array.isArray(parsed.semesterArchives)
      ? parsed.semesterArchives.filter((a) => a && typeof a === 'object')
      : [],
    readNoticeIds: Array.isArray(parsed.readNoticeIds) ? parsed.readNoticeIds : [],
    dismissedPinnedIds: Array.isArray(parsed.dismissedPinnedIds)
      ? parsed.dismissedPinnedIds
      : [],
    mascotBond: (() => {
      const merged =
        parsed.mascotBond && typeof parsed.mascotBond === 'object'
          ? { ...base.mascotBond, ...parsed.mascotBond }
          : { ...base.mascotBond };
      const xp = Math.max(0, Math.round(Number(merged.xp) || 0));
      const claimedSecretDates = Array.isArray(parsed.mascotBond?.claimedSecretDates)
        ? parsed.mascotBond.claimedSecretDates.filter(Boolean)
        : [];
      if (merged.lastSecretClaimedDate && !claimedSecretDates.includes(merged.lastSecretClaimedDate)) {
        claimedSecretDates.push(merged.lastSecretClaimedDate);
      }
      const completedEpisodeIds = Array.isArray(parsed.mascotBond?.completedEpisodeIds)
        ? parsed.mascotBond.completedEpisodeIds.filter(Boolean)
        : [];
      return {
        ...merged,
        xp,
        level: getBondLevelInfo(xp).level,
        claimedSecretDates,
        completedEpisodeIds,
      };
    })(),
  };
}

export function loadTrackerState(uid = null) {
  try {
    const raw = localStorage.getItem(getUserStorageKey(uid));
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw);
    return normalizeTrackerState(parsed);
  } catch {
    return createInitialState();
  }
}

export function saveTrackerState(state, uid = null) {
  try {
    localStorage.setItem(getUserStorageKey(uid), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function validateImportedState(parsed) {
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file must contain a valid JSON object.');
  }
  if (!parsed.profile || !Array.isArray(parsed.subjects) || !parsed.timetable) {
    throw new Error('Backup is missing required profile, subjects, or timetable fields.');
  }
  return normalizeTrackerState(parsed);
}
