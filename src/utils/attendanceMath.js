import {
  addDays,
  eachDateInRange,
  formatPrettyDate,
  getDayShort,
  getTodayLocal,
} from './dateUtils.js';
import { getEffectiveDayInfo, mergeHolidayLists } from './scheduleEngine.js';

export const EPSILON = 1e-9;

export function getBaselineKey(subjectOrId) {
  const raw =
    typeof subjectOrId === 'string'
      ? subjectOrId
      : subjectOrId?.id ||
        `${subjectOrId?.code || 'sub'}_${subjectOrId?.type || 'Lecture'}`;
  return String(raw).trim().replace(/[~*/[\].]/g, '_');
}

function normalizeActiveBaseline(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const asOfDate = String(raw.asOfDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) return null;
  const held = Number(raw.held);
  const attended = Number(raw.attended);
  if (!Number.isFinite(held) || !Number.isFinite(attended) || held < 0 || attended < 0) {
    return null;
  }
  return {
    ...raw,
    attended: Math.min(Math.round(attended), Math.round(held)),
    held: Math.round(held),
    asOfDate,
  };
}

export const STATUS_COLORS = {
  safe: {
    hex: '#3F4F24',
    deepHex: '#2E3B18',
    label: 'Safe Zone',
    badgeBg: 'bg-[#3F4F24]/12 text-[#2E3B18] border-[#3F4F24]/25 dark:bg-[#8FB359]/18 dark:text-[#9AC062] dark:border-[#8FB359]/35',
    barColor: '#3F4F24',
  },
  borderline: {
    hex: '#B5741A',
    deepHex: '#8E5B12',
    label: 'Borderline',
    badgeBg: 'bg-[#B5741A]/14 text-[#8E5B12] border-[#B5741A]/30 dark:bg-[#E2A84B]/18 dark:text-[#E2A84B] dark:border-[#E2A84B]/35',
    barColor: '#B5741A',
  },
  danger: {
    hex: '#AE422B',
    deepHex: '#872E1B',
    label: 'Danger Zone',
    badgeBg: 'bg-[#AE422B]/14 text-[#872E1B] border-[#AE422B]/30 dark:bg-[#E57A6E]/18 dark:text-[#E57A6E] dark:border-[#E57A6E]/35',
    barColor: '#AE422B',
  },
  unlogged: {
    hex: '#7A7E6E',
    deepHex: '#4A5042',
    label: 'No Classes Yet',
    badgeBg: 'bg-[#E4DAC7]/55 text-[#4A5042] border-[#E4DAC7] dark:bg-[#232A1D] dark:text-[#A5AE98] dark:border-[#F2ECE0]/15',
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

function createEmptyAccumulator(subject, effectiveStart, officialBaseline = null) {
  return {
    subject,
    effectiveStart,
    officialBaseline,
    baselineAsOfDate: officialBaseline?.asOfDate || null,
    conductedHours: 0,
    conductedSessions: 0,
    attendedHours: 0,
    absentHours: 0,
    cancelledCount: 0,
    remainingScheduledHours: 0,
    remainingScheduledSessions: 0,
    unmarkedPastHours: 0,
    unmarkedPastSessions: 0,
    remainingExtraHours: 0,
    remainingExtraSessions: 0,
  };
}

function finalizeSubjectForecast(subject, acc, profile = {}, overrides = null) {
  const targetPct = Number(profile.targetPercentage) || 75;
  const p = targetPct / 100;
  const sessionWeight = Math.max(1, Number(subject.weight) || 1);

  const officialBaseline = acc.officialBaseline || null;
  const initialAttended = officialBaseline
    ? Math.max(0, Number(officialBaseline.attended) || 0)
    : Number(subject.initialAttended) || 0;
  const initialTotal = officialBaseline
    ? Math.max(0, Number(officialBaseline.held) || 0)
    : Number(subject.initialTotal) || 0;
  const initialSessions =
    initialTotal > 0 ? Math.max(1, Math.round(initialTotal / sessionWeight)) : 0;

  let {
    conductedHours,
    conductedSessions,
    attendedHours,
    absentHours,
    cancelledCount,
    remainingScheduledHours,
    remainingScheduledSessions,
    unmarkedPastHours,
    unmarkedPastSessions,
    remainingExtraHours,
    remainingExtraSessions,
  } = acc;

  if (overrides) {
    const ovAtt = Number(overrides.extraAttended) || 0;
    const ovTot = Number(overrides.extraTotal) || 0;
    const ovAbs = Math.max(0, ovTot - ovAtt);
    const ovSess = Number(overrides.extraSessions) || Math.round(ovTot / sessionWeight);

    attendedHours += ovAtt;
    absentHours += ovAbs;
    conductedHours += ovTot;
    conductedSessions += ovSess;

    const movedHrs = Math.min(remainingScheduledHours, ovTot);
    const movedSess = Math.min(remainingScheduledSessions, ovSess);
    remainingScheduledHours -= movedHrs;
    remainingScheduledSessions -= movedSess;
  }

  const currentAttendedHours = initialAttended + attendedHours;
  const currentConductedHours = initialTotal + conductedHours;
  const currentAbsentHours = Math.max(0, currentConductedHours - currentAttendedHours);

  const percentage =
    currentConductedHours === 0 ? null : (currentAttendedHours / currentConductedHours) * 100;
  const status = getStatusFromPercentage(percentage, targetPct);

  let safeSkipsHours = 0;
  let safeSkipsSessions = 0;
  let mustAttendHours = 0;
  let mustAttendSessions = 0;

  if (currentConductedHours > 0) {
    if (currentAttendedHours / currentConductedHours >= p - EPSILON) {
      safeSkipsHours = Math.max(
        0,
        Math.floor(currentAttendedHours / p - currentConductedHours + EPSILON)
      );
      safeSkipsSessions = Math.max(
        0,
        Math.floor(
          (currentAttendedHours / p - currentConductedHours) / sessionWeight + EPSILON
        )
      );
    } else {
      const denom = Math.max(EPSILON, 1 - p);
      mustAttendHours = Math.max(
        1,
        Math.ceil((p * currentConductedHours - currentAttendedHours) / denom - EPSILON)
      );
      mustAttendSessions = Math.max(
        1,
        Math.ceil(
          (p * currentConductedHours - currentAttendedHours) / denom / sessionWeight -
            EPSILON
        )
      );
    }
  }

  const totalRemainingSessions = remainingScheduledSessions + remainingExtraSessions;
  const totalRemainingHours = remainingScheduledHours + remainingExtraHours;

  const totalSemesterSessions =
    initialSessions + conductedSessions + unmarkedPastSessions + totalRemainingSessions;
  const totalSemesterHours =
    initialTotal + conductedHours + unmarkedPastHours + totalRemainingHours;

  const minRequiredEndSemHours =
    totalSemesterHours > 0 ? Math.ceil(p * totalSemesterHours - EPSILON) : 0;
  const maxEndSemAbsencesHours = Math.max(
    0,
    totalSemesterHours - minRequiredEndSemHours
  );
  const endSemSkipsLeftHours = maxEndSemAbsencesHours - currentAbsentHours;
  const endSemSkipsLeftSessions =
    endSemSkipsLeftHours >= 0
      ? Math.floor(endSemSkipsLeftHours / sessionWeight + EPSILON)
      : -Math.ceil(Math.abs(endSemSkipsLeftHours) / sessionWeight - EPSILON);

  const maxPossibleFinalPercent =
    totalSemesterHours > 0
      ? ((currentAttendedHours + totalRemainingHours + unmarkedPastHours) /
          totalSemesterHours) *
        100
      : 100;

  const isRecoveryImpossible =
    totalSemesterHours > 0 &&
    currentAttendedHours + totalRemainingHours + unmarkedPastHours + EPSILON <
      p * totalSemesterHours;

  return {
    subjectId: subject.id,
    attended: currentAttendedHours,
    total: currentConductedHours,
    absentHours: currentAbsentHours,
    percentage,
    status,
    safeSkipsHours,
    safeSkipsSessions,
    mustAttendHours,
    mustAttendSessions,
    sessionWeight,
    targetPct,
    conductedSessions: initialSessions + conductedSessions,
    conductedHours: currentConductedHours,
    cancelledCount,
    remainingScheduledSessions,
    remainingScheduledHours,
    remainingExtraSessions,
    remainingExtraHours,
    unmarkedPastSessions,
    unmarkedPastHours,
    totalRemainingSessions,
    totalRemainingHours,
    totalSemesterSessions,
    totalSemesterHours,
    minRequiredEndSemHours,
    maxEndSemAbsencesHours,
    endSemSkipsLeftHours,
    endSemSkipsLeftSessions,
    maxPossibleFinalPercent,
    isRecoveryImpossible,
    officialBaseline,
  };
}

/**
 * Single-pass Semester Forecast engine: scans [minEffectiveStart, semesterEnd]
 * and state.logs ONCE across all subjects and returns { [subjectId]: stats }.
 */
export function buildSemesterForecastMap(
  state = {},
  todayIso = getTodayLocal(),
  subjectOverrides = {}
) {
  const subjects = state.subjects || [];
  if (subjects.length === 0) return {};

  const profile = state.profile || {};
  const logs = state.logs || {};
  const timetable = state.timetable || {};
  const holidays = state.holidays || [];
  const holidayRanges = state.holidayRanges || [];
  const dayOverrides = state.dayOverrides || {};
  const officialBaselines = state.officialBaselines || {};

  const odCountsAsPresent = profile.odCountsAsPresent !== false;
  const semesterStart = profile.semesterStart || todayIso;
  const semesterEnd = profile.semesterEnd || semesterStart;
  const trackingStart = profile.trackingStartDate || semesterStart;

  const accById = new Map();
  let minEffectiveStart = '';

  subjects.forEach((subject) => {
    const baseKey = getBaselineKey(subject);
    const officialBaseline = normalizeActiveBaseline(
      officialBaselines?.[baseKey] ?? officialBaselines?.[subject.id] ?? null
    );
    const hasInitialCounts =
      (Number(subject.initialTotal) || 0) > 0 || (Number(subject.initialAttended) || 0) > 0;
    const effectiveStart = officialBaseline
      ? addDays(officialBaseline.asOfDate, 1)
      : hasInitialCounts && trackingStart > semesterStart
      ? trackingStart
      : semesterStart;
    accById.set(subject.id, createEmptyAccumulator(subject, effectiveStart, officialBaseline));
    if (!minEffectiveStart || (effectiveStart && effectiveStart < minEffectiveStart)) {
      minEffectiveStart = effectiveStart;
    }
  });

  // 1. Scan [minEffectiveStart, semesterEnd] ONCE
  if (minEffectiveStart && semesterEnd && minEffectiveStart <= semesterEnd) {
    const dates = eachDateInRange(minEffectiveStart, semesterEnd, 450);
    for (let i = 0; i < dates.length; i += 1) {
      const d = dates[i];
      const dayInfo = getEffectiveDayInfo(d, {
        profile,
        timetable,
        timeSlots: state.timeSlots,
        holidays,
        holidayRanges,
        dayOverrides,
      });
      const daySlots = dayInfo.slots || [];
      if (daySlots.length === 0) continue;

      const dayLogs = logs[d] || [];

      for (let j = 0; j < daySlots.length; j += 1) {
        const ttEntry = daySlots[j];
        const acc = accById.get(ttEntry.subjectId);
        if (!acc || (acc.effectiveStart && d < acc.effectiveStart)) continue;

        const w = getEntryWeight(ttEntry, acc.subject);
        let log = null;
        for (let k = 0; k < dayLogs.length; k += 1) {
          const l = dayLogs[k];
          if (
            !l.isExtra &&
            (l.timetableEntryId === ttEntry.id ||
              (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId))
          ) {
            log = l;
            break;
          }
        }

        if (log) {
          const logW = Number(log.weight ?? w) || w;
          if (log.status === 'present' || (log.status === 'od' && odCountsAsPresent)) {
            acc.conductedHours += logW;
            acc.conductedSessions += 1;
            acc.attendedHours += logW;
          } else if (log.status === 'absent') {
            acc.conductedHours += logW;
            acc.conductedSessions += 1;
            acc.absentHours += logW;
          } else if (
            log.status === 'cancelled' ||
            (log.status === 'od' && !odCountsAsPresent)
          ) {
            acc.cancelledCount += 1;
          }
        } else if (d >= todayIso || todayIso < semesterStart) {
          acc.remainingScheduledHours += w;
          acc.remainingScheduledSessions += 1;
        } else {
          acc.unmarkedPastHours += w;
          acc.unmarkedPastSessions += 1;
        }
      }
    }
  }

  // 2. Scan Extra / Quick-Log Classes ONCE across ALL dates in state.logs
  Object.entries(logs).forEach(([dateKey, dayLogs]) => {
    if (!Array.isArray(dayLogs)) return;
    for (let k = 0; k < dayLogs.length; k += 1) {
      const entry = dayLogs[k];
      if (!entry?.isExtra) continue;
      const acc = accById.get(entry.subjectId);
      if (!acc) continue;
      if (acc.baselineAsOfDate && dateKey <= acc.baselineAsOfDate) continue;

      const sessionWeight = Math.max(1, Number(acc.subject.weight) || 1);
      const ew = Number(entry.weight ?? sessionWeight) || sessionWeight;

      if (entry.status === 'present' || (entry.status === 'od' && odCountsAsPresent)) {
        acc.conductedHours += ew;
        acc.conductedSessions += 1;
        acc.attendedHours += ew;
      } else if (entry.status === 'absent') {
        acc.conductedHours += ew;
        acc.conductedSessions += 1;
        acc.absentHours += ew;
      } else if (entry.status === 'scheduled') {
        if (dateKey >= todayIso || todayIso < semesterStart) {
          acc.remainingExtraHours += ew;
          acc.remainingExtraSessions += 1;
        } else {
          acc.unmarkedPastHours += ew;
          acc.unmarkedPastSessions += 1;
        }
      } else if (
        entry.status === 'cancelled' ||
        (entry.status === 'od' && !odCountsAsPresent)
      ) {
        acc.cancelledCount += 1;
      }
    }
  });

  const forecastMap = {};
  subjects.forEach((subject) => {
    const acc = accById.get(subject.id);
    const ov = subjectOverrides?.[subject.id] || null;
    forecastMap[subject.id] = finalizeSubjectForecast(subject, acc, profile, ov);
  });
  return forecastMap;
}

/**
 * Compute comprehensive per-subject Semester Forecast & current 75% stats across
 * [effectiveStart, profile.semesterEnd], excluding holidays and cancelled classes
 * and handling scheduled & logged extra classes without double-counting.
 */
export function getSubjectSemesterForecast(
  subject,
  state = {},
  todayIso = getTodayLocal(),
  overrides = null
) {
  const forecastMap = buildSemesterForecastMap(
    { ...state, subjects: [subject] },
    todayIso,
    overrides ? { [subject.id]: overrides } : {}
  );
  return forecastMap[subject.id];
}

/**
 * Exact "Safe Again" Recovery Date projection strictly in local/IST calendar dates.
 * Walks forward day-by-day from tomorrow (or semesterStart if pre-semester) through semesterEnd,
 * applying holidays, holidayRanges, dayOverrides, and real weighted class hours (2h Lab, 1h Lec/Tut).
 */
export function projectRecoveryDate({
  subject,
  currentAttended = 0,
  currentHeld = 0,
  targetPct = 75,
  fromDate = getTodayLocal(),
  semesterStart = '',
  semesterEnd = '',
  holidays = [],
  holidayRanges = [],
  dayOverrides = {},
  timetable = {},
  timeSlots = [],
} = {}) {
  if (!subject || !semesterEnd) return null;
  const att0 = Math.max(0, Number(currentAttended) || 0);
  const held0 = Math.max(0, Number(currentHeld) || 0);
  const target = Number(targetPct) || 75;
  if (held0 <= 0) return null;
  const currentPct = (att0 / held0) * 100;
  if (currentPct + 1e-9 >= target) return null;

  const mergedHolidays = mergeHolidayLists(holidays, holidayRanges);
  const tomorrow = addDays(fromDate, 1);
  const scanStart = semesterStart && tomorrow < semesterStart ? semesterStart : tomorrow;
  if (scanStart > semesterEnd) {
    return {
      recoverable: false,
      recoveryDate: null,
      maxAchievablePct: currentPct,
      remainingClasses: 0,
      remainingHours: 0,
      label: `Max achievable: ${currentPct.toFixed(1)}% before ${formatPrettyDate(semesterEnd)}`,
    };
  }

  const dates = eachDateInRange(scanStart, semesterEnd, 450);
  const simState = {
    profile: { semesterStart: semesterStart || scanStart, semesterEnd },
    holidays: mergedHolidays,
    dayOverrides: dayOverrides || {},
    timetable: timetable || {},
    timeSlots: timeSlots || [],
  };

  let simAtt = att0;
  let simHeld = held0;
  let classesNeeded = 0;
  let hoursNeeded = 0;

  for (let i = 0; i < dates.length; i += 1) {
    const d = dates[i];
    const info = getEffectiveDayInfo(d, simState);
    if (!info.slots || info.slots.length === 0) continue;

    for (let j = 0; j < info.slots.length; j += 1) {
      const ttEntry = info.slots[j];
      if (ttEntry.subjectId !== subject.id) continue;
      const w = getEntryWeight(ttEntry, subject);
      simAtt += w;
      simHeld += w;
      classesNeeded += 1;
      hoursNeeded += w;
      const pct = (simAtt / simHeld) * 100;
      if (pct + 1e-9 >= target) {
        return {
          recoverable: true,
          recoveryDate: d,
          classesNeeded,
          hoursNeeded,
          projectedPct: pct,
          label: `Safe by ${formatPrettyDate(d)} (attend next ${classesNeeded})`,
        };
      }
    }
  }

  const maxAchievablePct = simHeld > 0 ? (simAtt / simHeld) * 100 : currentPct;
  return {
    recoverable: false,
    recoveryDate: null,
    maxAchievablePct,
    remainingClasses: classesNeeded,
    remainingHours: hoursNeeded,
    label: `Max achievable: ${maxAchievablePct.toFixed(1)}% before ${formatPrettyDate(semesterEnd)}`,
  };
}

/**
 * Pure What-If row delta formatter supporting both active semester (held > 0 -> %)
 * and pre-semester (held === 0 -> remaining semester skip budget) modes.
 */
export function formatWhatIfRowDelta({
  stats = {},
  action = null,
  weight = 1,
  targetPct = 75,
  totalSimSkipsForSubject = null,
} = {}) {
  if (!action || (action !== 'skip' && action !== 'attend')) return null;
  const w = Math.max(1, Number(weight) || 1);
  const target = Number(targetPct ?? stats?.targetPct) || 75;
  const held = Math.max(0, Number(stats?.total) || 0);
  const attended = Math.max(0, Number(stats?.attended) || 0);

  if (held > 0) {
    const beforePct = Number(stats?.percentage ?? (attended / held) * 100);
    const afterAtt = attended + (action === 'attend' ? w : 0);
    const afterHeld = held + w;
    const afterPct = (afterAtt / afterHeld) * 100;
    const isDanger = afterPct + 1e-9 < target;
    return {
      mode: 'percent',
      tone: isDanger ? 'danger' : 'safe',
      beforePct,
      afterPct,
      label: `${Math.round(beforePct)}% → ${Math.round(afterPct)}%${isDanger ? ' ⚠' : ''}`,
    };
  }

  const baseMaxSkipHours = Number(stats?.maxEndSemAbsencesHours);
  const baseBudgetSessions = Number.isFinite(Number(stats?.endSemSkipsLeftSessions))
    ? Number(stats.endSemSkipsLeftSessions)
    : Number.isFinite(baseMaxSkipHours)
    ? Math.floor(baseMaxSkipHours / w)
    : 0;

  if (action === 'skip') {
    const totalSkipHours =
      totalSimSkipsForSubject !== null && Number.isFinite(Number(totalSimSkipsForSubject))
        ? Number(totalSimSkipsForSubject)
        : w;
    const prevBudget = baseBudgetSessions;
    const afterBudgetHours = Number.isFinite(baseMaxSkipHours)
      ? baseMaxSkipHours - totalSkipHours
      : (baseBudgetSessions - 1) * w;
    const afterBudgetSessions = Math.floor(afterBudgetHours / w);
    const isDanger = afterBudgetHours < 0;
    return {
      mode: 'budget',
      tone: isDanger ? 'danger' : totalSkipHours >= Math.max(1, baseMaxSkipHours - w) ? 'warn' : 'safe',
      beforeBudget: prevBudget,
      afterBudget: afterBudgetSessions,
      label: isDanger
        ? `Budget ${prevBudget} → ${afterBudgetSessions} ⚠`
        : `Budget ${prevBudget} → ${afterBudgetSessions}`,
    };
  }

  return {
    mode: 'budget',
    tone: 'safe',
    label: `+${w}h banked`,
  };
}

/**
 * Instant "Can I Bunk?" verdict for a single scheduled class slot using real weighted hours.
 */
export function evaluateBunkVerdict({
  subject = {},
  stats = {},
  weight = 1,
  targetPct = 75,
} = {}) {
  const w = Math.max(1, Number(weight ?? subject?.weight) || 1);
  const target = Number(targetPct ?? stats?.targetPct) || 75;
  const isLab = ['lab', 'practical'].includes(String(subject?.type || '').toLowerCase()) || w >= 2;
  const held = Math.max(0, Number(stats?.total) || 0);
  const attended = Math.max(0, Number(stats?.attended) || 0);

  if (held <= 0) {
    const budgetSessions = Number.isFinite(Number(stats?.endSemSkipsLeftSessions))
      ? Math.max(0, Number(stats.endSemSkipsLeftSessions))
      : 0;
    const noun = isLab
      ? budgetSessions === 1
        ? 'lab skip'
        : 'lab skips'
      : budgetSessions === 1
      ? 'skip'
      : 'skips';
    return {
      safe: true,
      tone: isLab ? 'amber' : 'sage',
      label: isLab ? '2× weight Lab' : 'Day-1 Ready',
      detail: `1st session · ${budgetSessions} ${noun} in Sem budget`,
      projectedPct: null,
      skipsLeftAfter: budgetSessions,
    };
  }

  const afterHeld = held + w;
  const projectedPct = (attended / afterHeld) * 100;
  if (projectedPct + 1e-9 >= target) {
    // Remaining safe weighted hours after skipping this slot: attended / (afterHeld + extra) >= target/100
    const maxTotalHoursAllowed = Math.floor((attended * 100) / target + 1e-9);
    const skipsLeftHoursAfter = Math.max(0, maxTotalHoursAllowed - afterHeld);
    const skipsLeftAfter = Math.floor(skipsLeftHoursAfter / w);
    const isBorderline = projectedPct < target + 3;
    return {
      safe: true,
      tone: isBorderline ? 'amber' : 'emerald',
      label: 'Safe to bunk',
      detail: `Stays ${projectedPct.toFixed(1)}% · ${skipsLeftAfter} skip${
        skipsLeftAfter === 1 ? '' : 's'
      } left after`,
      projectedPct,
      skipsLeftAfter,
    };
  }

  return {
    safe: false,
    tone: 'coral',
    label: 'Must attend',
    detail: `Skipping drops you to ${projectedPct.toFixed(1)}%`,
    projectedPct,
    skipsLeftAfter: 0,
  };
}

/**
 * Backwards-compatible wrapper computing subject stats + forecast.
 */
export function calculateSubjectStats(
  subject,
  logs = {},
  profile = {},
  overrides = null,
  timetable = {},
  holidays = [],
  todayIso = getTodayLocal(),
  dayOverrides = {},
  officialBaselines = {},
  holidayRanges = []
) {
  return getSubjectSemesterForecast(
    subject,
    { profile, logs, timetable, holidays, holidayRanges, dayOverrides, officialBaselines },
    todayIso,
    overrides
  );
}

/**
 * Sum Bunkly's tracked attendance counts strictly up to and including `asOfDate`
 * (using initialAttended/initialTotal + logs <= asOfDate, ignoring cancelled and uncounted OD).
 * Used to compare an uploaded professor sheet against the student's own log.
 */
export function getBunklyCountsUpToDate(subject, state = {}, asOfDate) {
  if (!subject || !asOfDate || !/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
    return { attended: 0, held: 0, percentage: null };
  }
  const profile = state.profile || {};
  const logs = state.logs || {};
  const timetable = state.timetable || {};
  const holidays = state.holidays || [];
  const holidayRanges = state.holidayRanges || [];
  const dayOverrides = state.dayOverrides || {};
  const odCountsAsPresent = profile.odCountsAsPresent !== false;
  const sessionWeight = Math.max(1, Number(subject.weight) || 1);

  const initialAttended = Number(subject.initialAttended) || 0;
  const initialTotal = Number(subject.initialTotal) || 0;
  const hasInitialCounts = initialTotal > 0 || initialAttended > 0;
  const semStart = profile.semesterStart || '';
  const trackStart = profile.trackingStartDate || semStart;
  const effectiveStart =
    hasInitialCounts && semStart && trackStart > semStart ? trackStart : semStart;

  let attended = initialAttended;
  let held = initialTotal;

  // Scheduled slots up to asOfDate (using effective weekday / holidays / overrides)
  const loggedSchedKeys = new Set();
  const scanStart =
    effectiveStart && effectiveStart <= asOfDate
      ? effectiveStart
      : Object.keys(logs)
          .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= asOfDate)
          .sort()[0] || '';

  if (scanStart && scanStart <= asOfDate) {
    const dates = eachDateInRange(scanStart, asOfDate, 450);
    for (let i = 0; i < dates.length; i += 1) {
      const d = dates[i];
      if (effectiveStart && d < effectiveStart) continue;
      const dayLogs = Array.isArray(logs[d]) ? logs[d] : [];
      if (dayLogs.length === 0) continue;
      const dayInfo = getEffectiveDayInfo(d, {
        profile,
        timetable,
        timeSlots: state.timeSlots,
        holidays,
        holidayRanges,
        dayOverrides,
      });
      const daySlots = dayInfo.slots || [];
      for (let j = 0; j < daySlots.length; j += 1) {
        const ttEntry = daySlots[j];
        if (ttEntry.subjectId !== subject.id) continue;
        const w = getEntryWeight(ttEntry, subject);
        const match = dayLogs.find(
          (l) =>
            !l.isExtra &&
            (l.timetableEntryId === ttEntry.id ||
              (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId))
        );
        if (!match) continue;
        loggedSchedKeys.add(`${d}__${match.id || match.timetableEntryId || match.slotId}`);
        const logW = Number(match.weight ?? w) || w;
        if (match.status === 'present' || (match.status === 'od' && odCountsAsPresent)) {
          attended += logW;
          held += logW;
        } else if (match.status === 'absent') {
          held += logW;
        }
      }
    }
  }

  // Extra / quick-log entries + any non-extra logs on dates <= asOfDate not already matched to a slot
  Object.entries(logs).forEach(([dateKey, dayLogs]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || dateKey > asOfDate) return;
    if (effectiveStart && dateKey < effectiveStart) return;
    if (!Array.isArray(dayLogs)) return;
    for (let k = 0; k < dayLogs.length; k += 1) {
      const entry = dayLogs[k];
      if (!entry || entry.subjectId !== subject.id) continue;
      const dedupeKey = `${dateKey}__${entry.id || entry.timetableEntryId || entry.slotId}`;
      if (!entry.isExtra && loggedSchedKeys.has(dedupeKey)) continue;
      const ew = Number(entry.weight ?? sessionWeight) || sessionWeight;
      if (entry.status === 'present' || (entry.status === 'od' && odCountsAsPresent)) {
        attended += ew;
        held += ew;
      } else if (entry.status === 'absent') {
        held += ew;
      }
    }
  });

  const percentage = held === 0 ? null : (attended / held) * 100;
  return { attended, held, percentage };
}

/**
 * Strict Subject-Wise 75% Eligibility Summary (no aggregate overall % calculation).
 */
export function getSubjectWiseSummary(
  subjects = [],
  logs = {},
  profile = {},
  subjectOverrides = {},
  timetable = {},
  holidays = [],
  todayIso = getTodayLocal(),
  dayOverrides = {},
  officialBaselines = {},
  holidayRanges = []
) {
  const targetPct = Number(profile.targetPercentage) || 75;
  const safeThreshold = targetPct <= 75 ? 80 : targetPct + 5;

  const subjectStatsMap = buildSemesterForecastMap(
    { subjects, profile, logs, timetable, holidays, holidayRanges, dayOverrides, officialBaselines },
    todayIso,
    subjectOverrides
  );
  const subjectEntries = [];
  const dangerSubjects = [];

  let trackedCount = 0;
  let safeCount = 0;
  let comfortablySafeCount = 0;
  let borderlineCount = 0;
  let dangerCount = 0;
  let lowestSubject = null;

  subjects.forEach((subject) => {
    const stats = subjectStatsMap[subject.id];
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
export function calculateAttendanceStreak(logs = {}, todayIso = getTodayLocal()) {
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
 * Proactive risk alerts: warn only if tomorrow is inside the active semester
 * and NOT a holiday, and skipping tomorrow's classes drops a subject below targetPct.
 */
export function getProactiveRiskAlerts(
  subjects = [],
  logs = {},
  timetable = {},
  profile = {},
  todayIso = getTodayLocal(),
  holidays = [],
  dayOverrides = {},
  precomputedStatsMap = null,
  officialBaselines = {},
  holidayRanges = []
) {
  const tomorrowIso = addDays(todayIso, 1);
  const tomorrowInfo = getEffectiveDayInfo(tomorrowIso, {
    profile,
    timetable,
    holidays,
    holidayRanges,
    dayOverrides,
  });
  const tomorrowSlots = tomorrowInfo.slots || [];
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
    const stats =
      precomputedStatsMap?.[subjectId] ||
      getSubjectSemesterForecast(
        sub,
        { profile, logs, timetable, holidays, holidayRanges, dayOverrides, officialBaselines },
        todayIso
      );
    if (!stats || stats.total === 0) return;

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
 * Find past scheduled classes strictly within:
 * [max(profile.semesterStart, profile.trackingStartDate), min(yesterday, profile.semesterEnd)]
 * skipping any holiday dates.
 */
export function getUnmarkedPastClasses(
  subjects = [],
  logs = {},
  timetable = {},
  profile = {},
  todayIso = getTodayLocal(),
  holidays = [],
  dayOverrides = {},
  holidayRanges = []
) {
  const yesterdayIso = addDays(todayIso, -1);
  const semStart = profile.semesterStart || yesterdayIso;
  const semEnd = profile.semesterEnd || yesterdayIso;
  const trackStart = profile.trackingStartDate || semStart;

  const startIso = trackStart > semStart ? trackStart : semStart;
  const endIso = yesterdayIso < semEnd ? yesterdayIso : semEnd;

  if (!startIso || !endIso || startIso > endIso) return [];

  const subjectMap = Object.fromEntries(subjects.map((s) => [s.id, s]));
  const dates = eachDateInRange(startIso, endIso, 450);
  const unmarked = [];

  dates.forEach((dateIso) => {
    const dayInfo = getEffectiveDayInfo(dateIso, {
      profile,
      timetable,
      holidays,
      holidayRanges,
      dayOverrides,
    });
    const scheduled = dayInfo.slots || [];
    if (scheduled.length === 0) return;
    const dayName = dayInfo.effectiveWeekday || getDayShort(dateIso);
    const dayLogs = logs[dateIso] || [];

    scheduled.forEach((ttEntry) => {
      const sub = subjectMap[ttEntry.subjectId];
      if (!sub) return;
      const alreadyLogged = dayLogs.some(
        (l) =>
          !l.isExtra &&
          (l.timetableEntryId === ttEntry.id ||
            (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId))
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
 * Compute day summary status dot for the calendar.
 */
export function getDayLogSummary(dayLogs = []) {
  if (!Array.isArray(dayLogs) || dayLogs.length === 0) return null;
  let present = 0;
  let absent = 0;
  let cancelled = 0;
  let od = 0;
  let scheduled = 0;

  dayLogs.forEach((l) => {
    if (l.status === 'present') present += 1;
    else if (l.status === 'absent') absent += 1;
    else if (l.status === 'cancelled') cancelled += 1;
    else if (l.status === 'od') od += 1;
    else if (l.status === 'scheduled') scheduled += 1;
  });

  let dotType = 'cancelled';
  if (absent > 0 && present + od > 0) dotType = 'mixed';
  else if (absent > 0) dotType = 'absent';
  else if (present + od > 0) dotType = 'present';
  else if (scheduled > 0) dotType = 'mixed';

  return { present, absent, cancelled, od, scheduled, dotType, total: dayLogs.length };
}
