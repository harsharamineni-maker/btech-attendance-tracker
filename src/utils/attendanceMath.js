import { addDays, getDatesBetween, getDayShort, toLocalISO } from './dateUtils';

export const EPSILON = 1e-9;

export const STATUS_COLORS = {
  safe: {
    hex: '#4F5D2F',
    deepHex: '#3A4620',
    label: 'Safe Zone',
    badgeBg: 'bg-[#4F5D2F]/12 text-[#3A4620] border-[#4F5D2F]/25',
    barColor: '#4F5D2F',
  },
  borderline: {
    hex: '#C98A2E',
    deepHex: '#9C681B',
    label: 'Borderline',
    badgeBg: 'bg-[#C98A2E]/15 text-[#8A5A12] border-[#C98A2E]/30',
    barColor: '#C98A2E',
  },
  danger: {
    hex: '#B8543B',
    deepHex: '#8E3B27',
    label: 'Danger Zone',
    badgeBg: 'bg-[#B8543B]/14 text-[#8E3B27] border-[#B8543B]/30',
    barColor: '#B8543B',
  },
  unlogged: {
    hex: '#8E9B6E',
    deepHex: '#5C6152',
    label: 'No Classes Yet',
    badgeBg: 'bg-[#E4DAC7]/55 text-[#5C6152] border-[#E4DAC7]',
    barColor: '#8E9B6E',
  },
};

/**
 * Classify subject attendance percentage into 'safe', 'borderline', 'danger', or 'unlogged'.
 * Standard 75% rule:
 *   >= 80% -> safe (#4F5D2F)
 *   75% - 79.9% -> borderline (#C98A2E)
 *   < 75% -> danger (#B8543B)
 */
export function getStatusFromPercentage(percentage, targetPct = 75) {
  if (percentage === null || percentage === undefined || Number.isNaN(percentage)) {
    return 'unlogged';
  }
  const safeThreshold = targetPct <= 75 ? 80 : targetPct + 5;
  if (percentage + EPSILON < targetPct) return 'danger';
  if (percentage + EPSILON < safeThreshold) return 'borderline';
  return 'safe';
}

/**
 * Compute weighted attendance metrics and exact 75% math for a single subject.
 */
export function calculateSubjectStats(subject, logs = {}, profile = {}, overrides = null) {
  const targetPct = Number(profile.targetPercentage) || 75;
  const p = targetPct / 100;
  const odCountsAsPresent = profile.odCountsAsPresent !== false;
  const sessionWeight = Math.max(1, Number(subject.weight) || 1);

  let attended = Number(subject.initialAttended) || 0;
  let total = Number(subject.initialTotal) || 0;

  Object.values(logs).forEach((dayLogs) => {
    if (!Array.isArray(dayLogs)) return;
    dayLogs.forEach((entry) => {
      if (entry.subjectId !== subject.id) return;
      const w = Number(entry.weight ?? sessionWeight) || sessionWeight;
      if (entry.status === 'present') {
        attended += w;
        total += w;
      } else if (entry.status === 'absent') {
        total += w;
      } else if (entry.status === 'od') {
        if (odCountsAsPresent) {
          attended += w;
          total += w;
        }
      }
    });
  });

  if (overrides) {
    attended += Number(overrides.extraAttended) || 0;
    total += Number(overrides.extraTotal) || 0;
  }

  const percentage = total === 0 ? null : (attended / total) * 100;
  const status = getStatusFromPercentage(percentage, targetPct);

  let safeSkipsHours = 0;
  let safeSkipsSessions = 0;
  let mustAttendHours = 0;
  let mustAttendSessions = 0;

  if (total > 0) {
    if (attended / total >= p - EPSILON) {
      safeSkipsHours = Math.max(0, Math.floor(attended / p - total + EPSILON));
      safeSkipsSessions = Math.max(
        0,
        Math.floor((attended / p - total) / sessionWeight + EPSILON)
      );
    } else {
      const denom = Math.max(EPSILON, 1 - p);
      mustAttendHours = Math.max(1, Math.ceil((p * total - attended) / denom - EPSILON));
      mustAttendSessions = Math.max(
        1,
        Math.ceil(((p * total - attended) / denom) / sessionWeight - EPSILON)
      );
    }
  }

  return {
    subjectId: subject.id,
    attended,
    total,
    percentage,
    status,
    safeSkipsHours,
    safeSkipsSessions,
    mustAttendHours,
    mustAttendSessions,
    sessionWeight,
    targetPct,
  };
}

/**
 * Strict Subject-Wise 75% Eligibility Summary (no aggregate overall % calculation).
 * - status === 'danger' if even 1 tracked subject is < targetPct (75%)
 * - status === 'borderline' if all tracked subjects >= 75% but >= 1 is < 80%
 * - status === 'safe' only when every tracked subject is >= 80%
 */
export function getSubjectWiseSummary(
  subjects = [],
  logs = {},
  profile = {},
  subjectOverrides = {}
) {
  const targetPct = Number(profile.targetPercentage) || 75;
  const safeThreshold = targetPct <= 75 ? 80 : targetPct + 5;

  const subjectStatsMap = {};
  const subjectEntries = [];
  const dangerSubjects = [];

  let trackedCount = 0;
  let safeCount = 0; // >= targetPct (eligible)
  let comfortablySafeCount = 0; // >= safeThreshold (80%)
  let borderlineCount = 0; // 75% - 79.9%
  let dangerCount = 0; // < 75%
  let lowestSubject = null;

  subjects.forEach((subject) => {
    const ov = subjectOverrides[subject.id] || null;
    const stats = calculateSubjectStats(subject, logs, profile, ov);
    subjectStatsMap[subject.id] = stats;
    subjectEntries.push({ subject, stats });

    if (stats.total > 0) {
      trackedCount += 1;
      if (stats.percentage + EPSILON < targetPct) {
        dangerCount += 1;
        dangerSubjects.push({ subject, stats });
      } else {
        safeCount += 1;
        if (stats.percentage + EPSILON < safeThreshold) {
          borderlineCount += 1;
        } else {
          comfortablySafeCount += 1;
        }
      }

      if (!lowestSubject || stats.percentage < lowestSubject.stats.percentage) {
        lowestSubject = { subject, stats };
      }
    }
  });

  let status = 'unlogged';
  if (trackedCount > 0) {
    if (dangerCount > 0) status = 'danger';
    else if (borderlineCount > 0) status = 'borderline';
    else status = 'safe';
  }

  const eligibilityRatioPct =
    trackedCount === 0 ? null : (safeCount / trackedCount) * 100;

  return {
    totalSubjects: subjects.length,
    trackedCount,
    safeCount,
    comfortablySafeCount,
    borderlineCount,
    dangerCount,
    dangerSubjects,
    lowestSubject,
    status,
    eligibilityRatioPct,
    subjectStatsMap,
    subjectEntries,
  };
}

/**
 * Count consecutive active days ending at or before todayIso with no 'absent' entries.
 */
export function calculateAttendanceStreak(logs = {}, todayIso = toLocalISO()) {
  const datesWithLogs = Object.keys(logs)
    .filter((d) => d <= todayIso && Array.isArray(logs[d]) && logs[d].length > 0)
    .sort((a, b) => (a > b ? -1 : 1));

  let streak = 0;
  for (const dateKey of datesWithLogs) {
    const entries = logs[dateKey];
    const hasRelevant = entries.some(
      (e) => e.status === 'present' || e.status === 'absent' || e.status === 'od'
    );
    if (!hasRelevant) continue;
    const hasAbsent = entries.some((e) => e.status === 'absent');
    if (hasAbsent) break;
    streak += 1;
  }
  return streak;
}

/**
 * Proactive risk alerts: warn if skipping tomorrow's scheduled classes drops a subject below targetPct.
 */
export function getProactiveRiskAlerts(
  subjects = [],
  logs = {},
  timetable = {},
  profile = {},
  todayIso = toLocalISO()
) {
  const tomorrowIso = addDays(todayIso, 1);
  const tomorrowDay = getDayShort(tomorrowIso);
  const tomorrowSlots = timetable[tomorrowDay] || [];
  if (tomorrowSlots.length === 0) return [];

  const targetPct = Number(profile.targetPercentage) || 75;
  const p = targetPct / 100;
  const subjectMap = Object.fromEntries(subjects.map((s) => [s.id, s]));

  const weightTomorrowBySubject = {};
  tomorrowSlots.forEach((slotEntry) => {
    const sub = subjectMap[slotEntry.subjectId];
    if (!sub) return;
    const effectiveWeight = getEntryWeight(slotEntry, sub);
    weightTomorrowBySubject[sub.id] =
      (weightTomorrowBySubject[sub.id] || 0) + effectiveWeight;
  });

  const alerts = [];
  Object.entries(weightTomorrowBySubject).forEach(([subjectId, tomorrowWeight]) => {
    const sub = subjectMap[subjectId];
    if (!sub) return;
    const stats = calculateSubjectStats(sub, logs, profile);
    if (stats.total === 0) return;

    const currentPct = stats.percentage;
    const projectedPct = (stats.attended / (stats.total + tomorrowWeight)) * 100;

    if (stats.attended / stats.total >= p - EPSILON && projectedPct + EPSILON < targetPct) {
      alerts.push({
        id: `risk_${subjectId}_${tomorrowIso}`,
        subjectId,
        subjectName: sub.name,
        subjectCode: sub.code,
        tomorrowWeight,
        currentPct,
        projectedPct,
        message: `Skipping tomorrow's ${sub.name} (${tomorrowWeight}h) drops you from ${currentPct.toFixed(1)}% to ${projectedPct.toFixed(1)}%.`,
      });
    }
  });

  return alerts;
}

/**
 * Find past scheduled classes (up to yesterday) without a log entry,
 * starting from profile.trackingStartDate (or semesterStart) onward.
 */
export function getUnmarkedPastClasses(
  subjects = [],
  logs = {},
  timetable = {},
  profile = {},
  todayIso = toLocalISO()
) {
  const yesterdayIso = addDays(todayIso, -1);
  const lookbackStart = addDays(todayIso, -14);
  const anchorStart = profile.trackingStartDate || profile.semesterStart || lookbackStart;
  const startIso = anchorStart > lookbackStart ? anchorStart : lookbackStart;

  if (startIso > yesterdayIso) return [];

  const subjectMap = Object.fromEntries(subjects.map((s) => [s.id, s]));
  const dates = getDatesBetween(startIso, yesterdayIso, 21);
  const unmarked = [];

  dates.forEach((dateIso) => {
    const dayName = getDayShort(dateIso);
    const scheduled = timetable[dayName] || [];
    const dayLogs = logs[dateIso] || [];

    scheduled.forEach((ttEntry) => {
      const sub = subjectMap[ttEntry.subjectId];
      if (!sub) return;
      const alreadyLogged = dayLogs.some(
        (l) =>
          l.timetableEntryId === ttEntry.id ||
          (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId)
      );
      if (!alreadyLogged) {
        const weight = getEntryWeight(ttEntry, sub);
        unmarked.push({
          key: `${dateIso}_${ttEntry.id}`,
          date: dateIso,
          dayName,
          timetableEntry: ttEntry,
          subject: sub,
          weight,
        });
      }
    });
  });

  return unmarked;
}

/**
 * Determine effective weighted hours for a timetable entry.
 * Uses explicit customWeight/durationSlots when overridden, otherwise subject.weight.
 */
export function getEntryWeight(ttEntry, subject) {
  if (!subject) return Math.max(1, Number(ttEntry?.durationSlots) || 1);
  if (ttEntry?.customWeight !== undefined && ttEntry?.customWeight !== null) {
    return Math.max(1, Number(ttEntry.customWeight) || 1);
  }
  const dur = Number(ttEntry?.durationSlots);
  if (dur > 1) return dur;
  return Math.max(1, Number(subject.weight) || 1);
}

/**
 * Compute day summary status dot for the calendar.
 */
export function getDayLogSummary(dayLogs = []) {
  if (!Array.isArray(dayLogs) || dayLogs.length === 0) return null;
  let present = 0;
  let absent = 0;
  let cancelled = 0;
  let od = 0;

  dayLogs.forEach((l) => {
    if (l.status === 'present') present += 1;
    else if (l.status === 'absent') absent += 1;
    else if (l.status === 'cancelled') cancelled += 1;
    else if (l.status === 'od') od += 1;
  });

  let dotType = 'cancelled';
  if (absent > 0 && present + od > 0) dotType = 'mixed';
  else if (absent > 0) dotType = 'absent';
  else if (present + od > 0) dotType = 'present';

  return { present, absent, cancelled, od, dotType, total: dayLogs.length };
}
