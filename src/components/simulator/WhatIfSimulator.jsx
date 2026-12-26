import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  Sliders,
  RotateCcw,
  ArrowRight,
  CalendarX,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  ArrowUp,
} from 'lucide-react';
import AttendanceOrbCanvas from '../three/AttendanceOrbCanvas';
import ComponentTypeBadge from '../ui/ComponentTypeBadge';
import { HardwareSwitchGroup, VernierGauge } from '../ui/Instruments';
import { useMascot } from '../../context/MascotContext';
import {
  formatWhatIfRowDelta,
  getSubjectWiseSummary,
  getEntryWeight,
  STATUS_COLORS,
} from '../../utils/attendanceMath';
import {
  addDays,
  eachDateInRange,
  formatPrettyDate,
  getTodayIst,
} from '../../utils/dateUtils';
import { stripTrailingTypeSuffix } from '../../utils/formatters';
import {
  findUpcomingBridgeDays,
  getEffectiveDayInfo,
  getMergedTimeRange,
  getSlotSpanCount,
} from '../../utils/scheduleEngine';

export default function WhatIfSimulator({
  state,
  baselineSummary,
  pendingWhatIfDate = null,
  onConsumePendingDate = null,
}) {
  const todayIso = getTodayIst();
  const semStart = state.profile?.semesterStart || '';
  const semEnd = state.profile?.semesterEnd || '';
  const summaryRef = useRef(null);
  const [summaryOutOfView, setSummaryOutOfView] = useState(false);

  const upcomingDates = useMemo(() => {
    const baseDate = semStart && semStart > todayIso ? semStart : addDays(todayIso, 1);
    let end = addDays(baseDate, 13);
    if (semEnd && end > semEnd) end = semEnd;
    if (baseDate > end) return [];
    return eachDateInRange(baseDate, end, 14);
  }, [todayIso, semStart, semEnd]);

  const upcomingBridgeDays = useMemo(
    () =>
      findUpcomingBridgeDays({
        fromDate: todayIso,
        semesterStart: semStart,
        semesterEnd: semEnd,
        holidays: state.holidays || [],
        holidayRanges: state.holidayRanges || [],
        dayOverrides: state.dayOverrides || {},
        timetable: state.timetable || {},
        timeSlots: state.timeSlots || [],
        maxLookaheadDays: 45,
      }),
    [todayIso, semStart, semEnd, state.holidays, state.holidayRanges, state.dayOverrides, state.timetable, state.timeSlots]
  );

  const bridgeMap = useMemo(
    () => Object.fromEntries(upcomingBridgeDays.map((b) => [b.date, b])),
    [upcomingBridgeDays]
  );
  const nearestBridge = upcomingBridgeDays[0] || null;

  const [actions, setActions] = useState({});
  const [pinnedDates, setPinnedDates] = useState([]);
  const [activePreset, setActivePreset] = useState(null);
  const [selectedSimDate, setSelectedSimDate] = useState(null);
  const [dayTrayMode, setDayTrayMode] = useState('single'); // 'single' | 'week'

  const subjectMap = useMemo(
    () => Object.fromEntries(state.subjects.map((s) => [s.id, s])),
    [state.subjects]
  );

  const slotMap = useMemo(
    () => Object.fromEntries(state.timeSlots.map((s, idx) => [s.id, { ...s, idx }])),
    [state.timeSlots]
  );

  const buildDayObj = useCallback(
    (dateIso, isPinnedExtra = false) => {
      const info = getEffectiveDayInfo(dateIso, state);
      const entries = [...(info.slots || [])].sort(
        (a, b) => (slotMap[a.slotId]?.idx ?? 99) - (slotMap[b.slotId]?.idx ?? 99)
      );
      return {
        dateIso,
        dayName: info.effectiveWeekday,
        rawWeekday: info.rawWeekday,
        mode: info.mode,
        override: info.override,
        holiday: info.holiday,
        bridge: bridgeMap[dateIso] || null,
        isPinnedExtra,
        entries,
      };
    },
    [state, slotMap, bridgeMap]
  );

  const upcomingDays = useMemo(
    () => upcomingDates.map((d) => buildDayObj(d, false)),
    [upcomingDates, buildDayObj]
  );

  const extraPinnedDays = useMemo(() => {
    const baseSet = new Set(upcomingDates);
    return pinnedDates
      .filter((d) => d && !baseSet.has(d))
      .sort()
      .map((d) => buildDayObj(d, true));
  }, [pinnedDates, upcomingDates, buildDayObj]);

  const allSimDays = useMemo(
    () => [...extraPinnedDays, ...upcomingDays],
    [extraPinnedDays, upcomingDays]
  );

  // Keep selectedSimDate synced to the first available day with classes
  useEffect(() => {
    if (selectedSimDate && allSimDays.some((d) => d.dateIso === selectedSimDate)) return;
    const firstActive =
      allSimDays.find((d) => !d.holiday && d.entries.length > 0) || allSimDays[0] || null;
    if (firstActive) setSelectedSimDate(firstActive.dateIso);
  }, [allSimDays, selectedSimDate]);

  const activeDayObj = useMemo(
    () =>
      allSimDays.find((d) => d.dateIso === selectedSimDate) ||
      allSimDays.find((d) => !d.holiday && d.entries.length > 0) ||
      allSimDays[0] ||
      null,
    [allSimDays, selectedSimDate]
  );

  const visibleTrayDays = useMemo(() => {
    if (dayTrayMode === 'week') {
      const nonEmpty = allSimDays.filter((d) => d.entries.length > 0 || d.isPinnedExtra);
      return nonEmpty.slice(0, 7);
    }
    return activeDayObj ? [activeDayObj] : [];
  }, [dayTrayMode, allSimDays, activeDayObj]);

  const skipEntireDate = useCallback(
    (dateIso, replace = true) => {
      if (!dateIso) return;
      const dayObj = buildDayObj(dateIso, !upcomingDates.includes(dateIso));
      if (!upcomingDates.includes(dateIso)) {
        setPinnedDates((prev) => (prev.includes(dateIso) ? prev : [...prev, dateIso]));
      }
      setSelectedSimDate(dateIso);
      setActions((prev) => {
        const next = replace ? {} : { ...prev };
        dayObj.entries.forEach((e) => {
          next[`${dateIso}_${e.id}`] = 'skip';
        });
        return next;
      });
    },
    [buildDayObj, upcomingDates]
  );

  // Consume one-shot bridge-day handoff from Calendar ("Test in What-If ->")
  useEffect(() => {
    if (!pendingWhatIfDate) return;
    skipEntireDate(pendingWhatIfDate, true);
    onConsumePendingDate?.();
    const timer = window.setTimeout(() => {
      document
        .querySelector(`[data-sim-date="${pendingWhatIfDate}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [pendingWhatIfDate, skipEntireDate, onConsumePendingDate]);

  // Track whether the top summary section has scrolled out of view (for Sticky Verdict Bar)
  useEffect(() => {
    const el = summaryRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setSummaryOutOfView(!entry.isIntersecting);
      },
      { rootMargin: '-76px 0px 0px 0px', threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const toggleClassAction = (dateIso, ttEntryId, mode) => {
    const key = `${dateIso}_${ttEntryId}`;
    setActions((prev) => {
      const next = { ...prev };
      if (next[key] === mode) {
        delete next[key];
      } else {
        next[key] = mode;
      }
      return next;
    });
  };

  const toggleWholeDay = (dayObj, mode) => {
    if (dayObj.entries.length === 0) return;
    setActions((prev) => {
      const next = { ...prev };
      const allAlreadySet = dayObj.entries.every(
        (e) => next[`${dayObj.dateIso}_${e.id}`] === mode
      );
      dayObj.entries.forEach((e) => {
        const key = `${dayObj.dateIso}_${e.id}`;
        if (allAlreadySet) delete next[key];
        else next[key] = mode;
      });
      return next;
    });
  };

  const applyPreset = (presetType) => {
    if (presetType === 'clear') {
      setActions({});
      setPinnedDates([]);
      setActivePreset(null);
      return;
    }
    setActivePreset(presetType);
    if (presetType === 'bridge' && nearestBridge) {
      skipEntireDate(nearestBridge.date, true);
      return;
    }
    const next = {};
    setPinnedDates([]);
    if (presetType === 'tomorrow') {
      const targetDay =
        upcomingDays.find((d) => !d.holiday && d.entries.length > 0) || upcomingDays[0];
      targetDay?.entries.forEach((e) => {
        next[`${targetDay.dateIso}_${e.id}`] = 'skip';
      });
      if (targetDay) setSelectedSimDate(targetDay.dateIso);
    } else if (presetType === 'friday') {
      const fri =
        upcomingDays.find((d) => d.dayName === 'Fri' && !d.holiday && d.entries.length > 0) ||
        upcomingDays.find((d) => d.dayName === 'Fri');
      fri?.entries.forEach((e) => {
        next[`${fri.dateIso}_${e.id}`] = 'skip';
      });
      if (fri) setSelectedSimDate(fri.dateIso);
    } else if (presetType === 'trip3') {
      upcomingDays.slice(0, 3).forEach((d) => {
        d.entries.forEach((e) => {
          next[`${d.dateIso}_${e.id}`] = 'skip';
        });
      });
      if (upcomingDays[0]) setSelectedSimDate(upcomingDays[0].dateIso);
    } else if (presetType === 'attend7') {
      upcomingDays.slice(0, 7).forEach((d) => {
        d.entries.forEach((e) => {
          next[`${d.dateIso}_${e.id}`] = 'attend';
        });
      });
      if (upcomingDays[0]) setSelectedSimDate(upcomingDays[0].dateIso);
    }
    setActions(next);
  };

  const targetPct = Number(state.profile.targetPercentage) || 75;

  const {
    simulatedSummary,
    skippedCount,
    attendedCount,
    newlyAtRiskSubjects,
    simSkipHoursBySub,
  } = useMemo(() => {
    const overrides = {};
    const skipHrsMap = {};
    let skips = 0;
    let attends = 0;

    allSimDays.forEach((dayObj) => {
      dayObj.entries.forEach((ttEntry) => {
        const key = `${dayObj.dateIso}_${ttEntry.id}`;
        const act = actions[key];
        if (!act) return;
        const sub = subjectMap[ttEntry.subjectId];
        if (!sub) return;
        const w = getEntryWeight(ttEntry, sub);
        if (!overrides[sub.id]) {
          overrides[sub.id] = { extraAttended: 0, extraTotal: 0, extraSessions: 0 };
        }
        if (act === 'skip') {
          overrides[sub.id].extraTotal += w;
          overrides[sub.id].extraSessions += 1;
          skipHrsMap[sub.id] = (skipHrsMap[sub.id] || 0) + w;
          skips += 1;
        } else if (act === 'attend') {
          overrides[sub.id].extraAttended += w;
          overrides[sub.id].extraTotal += w;
          overrides[sub.id].extraSessions += 1;
          attends += 1;
        }
      });
    });

    const sim = getSubjectWiseSummary(
      state.subjects,
      state.logs,
      state.profile,
      overrides,
      state.timetable,
      state.holidays || [],
      todayIso,
      state.dayOverrides || {},
      state.officialBaselines || {},
      state.holidayRanges || []
    );

    const droppedBelow = state.subjects.filter((sub) => {
      const b = baselineSummary.subjectStatsMap[sub.id];
      const a = sim.subjectStatsMap[sub.id];
      return (
        b?.total > 0 &&
        b.percentage + 1e-9 >= targetPct &&
        a?.total > 0 &&
        a.percentage + 1e-9 < targetPct
      );
    });

    return {
      simulatedSummary: sim,
      skippedCount: skips,
      attendedCount: attends,
      newlyAtRiskSubjects: droppedBelow,
      simSkipHoursBySub: skipHrsMap,
    };
  }, [
    actions,
    allSimDays,
    subjectMap,
    state.subjects,
    state.logs,
    state.profile,
    state.timetable,
    state.holidays,
    state.holidayRanges,
    state.dayOverrides,
    state.officialBaselines,
    baselineSummary,
    targetPct,
    todayIso,
  ]);

  const simSatellites = useMemo(
    () =>
      state.subjects.map((sub) => {
        const st = simulatedSummary.subjectStatsMap[sub.id];
        return {
          id: sub.id,
          code: sub.code,
          name: sub.name,
          type: sub.type || 'Lecture',
          weight: sub.weight || 1,
          status: st?.status || 'unlogged',
          percentage: st?.percentage ?? null,
        };
      }),
    [state.subjects, simulatedSummary.subjectStatsMap]
  );

  const simLowest = simulatedSummary.lowestSubject;
  const mascotCtx = useMascot();
  const prevSkippedCountRef = useRef(0);

  useEffect(() => {
    if (skippedCount > prevSkippedCountRef.current && mascotCtx) {
      const targetSub =
        newlyAtRiskSubjects[0] || simulatedSummary.dangerSubjects[0]?.subject;
      if (skippedCount >= 2 && mascotCtx.notifyWhatIfSim) {
        mascotCtx.notifyWhatIfSim({
          skippedCount,
          dangerSubjectCode: targetSub?.code || null,
        });
      } else if (targetSub) {
        mascotCtx.triggerMascot('whatif_danger', { subjectName: targetSub.code });
      } else {
        mascotCtx.triggerMascot('whatif_safe');
      }
    }
    prevSkippedCountRef.current = skippedCount;
  }, [skippedCount, newlyAtRiskSubjects, simulatedSummary.dangerSubjects, mascotCtx]);

  const firstUpcomingSkipKey = useMemo(() => {
    for (const dayObj of allSimDays) {
      for (const ttEntry of dayObj.entries) {
        if (subjectMap[ttEntry.subjectId]) {
          return `${dayObj.dateIso}_${ttEntry.id}`;
        }
      }
    }
    return null;
  }, [allSimDays, subjectMap]);

  const simulatedCount = skippedCount + attendedCount;
  const showVerdictBar = simulatedCount > 0 && summaryOutOfView;
  const isPreSemBaseline = baselineSummary.trackedCount === 0;
  const overBudgetCount = isPreSemBaseline
    ? state.subjects.filter((sub) => {
        const hrs = simSkipHoursBySub[sub.id] || 0;
        const maxHrs = Number(baselineSummary.subjectStatsMap[sub.id]?.maxEndSemAbsencesHours);
        return hrs > 0 && Number.isFinite(maxHrs) && hrs > maxHrs;
      }).length
    : 0;
  const firstAtRiskSub =
    newlyAtRiskSubjects[0] || simulatedSummary.dangerSubjects[0]?.subject || null;
  const firstAtRiskStats = firstAtRiskSub
    ? simulatedSummary.subjectStatsMap[firstAtRiskSub.id]
    : null;
  const dangerCount = isPreSemBaseline ? overBudgetCount : simulatedSummary.dangerSubjects.length;

  const scrollToImpact = () => {
    summaryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderDayCard = (dayObj) => {
    if (dayObj.entries.length === 0) {
      return (
        <div
          key={dayObj.dateIso}
          data-sim-date={dayObj.dateIso}
          className="md:col-span-2 px-3.5 py-2 rounded-xl border border-dashed border-[#E4DAC7]/90 dark:border-white/[0.10] bg-[#F4EFE6]/35 dark:bg-white/[0.02] flex items-center justify-between gap-2 text-xs text-[#6B7062] dark:text-[#A5AE98]"
        >
          <span className="font-medium text-[#4A5042] dark:text-[#C5CCC0]">
            {formatPrettyDate(dayObj.dateIso)}
          </span>
          <span className="truncate">
            {dayObj.holiday ? dayObj.holiday.label : 'No scheduled classes'}
          </span>
        </div>
      );
    }

    const allSkipped = dayObj.entries.every(
      (e) => actions[`${dayObj.dateIso}_${e.id}`] === 'skip'
    );

    return (
      <div
        key={dayObj.dateIso}
        data-sim-date={dayObj.dateIso}
        className={`p-3.5 sm:p-4 rounded-2xl border space-y-2.5 ${
          dayObj.isPinnedExtra
            ? 'md:col-span-2 bg-[#FFF7EE]/90 dark:bg-[#2B2216]/80 border-[#FF5A26]/40 ring-1 ring-[#FF5A26]/20'
            : 'bg-[#F4F0E8]/75 dark:bg-white/[0.03] border-[#161A11]/[0.07] dark:border-white/[0.08]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-sm font-semibold text-[#1F2418]">
                {formatPrettyDate(dayObj.dateIso)}
              </p>
              {dayObj.bridge && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FF5A26]/14 border border-[#FF5A26]/35 text-[10px] font-semibold text-[#C94218] dark:text-[#FF8F6B]">
                  <Sparkles className="w-2.5 h-2.5" />
                  {dayObj.bridge.label}
                  {dayObj.bridge.holidayLabel ? ` · ${dayObj.bridge.holidayLabel}` : ''}
                </span>
              )}
              {dayObj.override && (
                <span className="px-1.5 py-0.5 rounded bg-[#B5741A]/15 border border-[#B5741A]/35 text-[10px] font-semibold text-[#8E5B12]">
                  Follows {dayObj.override.followDay}
                </span>
              )}
              {dayObj.isPinnedExtra && (
                <span className="px-1.5 py-0.5 rounded bg-[#3F4F24]/12 border border-[#3F4F24]/25 text-[10px] font-semibold text-[#3A4620] dark:text-[#9AC062]">
                  Pinned Date
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#5C6152] font-mono-num">
              {dayObj.entries.length} scheduled{' '}
              {dayObj.entries.length === 1 ? 'class' : 'classes'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => toggleWholeDay(dayObj, 'skip')}
            className={`px-3 py-1.5 min-h-[36px] rounded-full text-[11px] font-semibold border transition-colors cursor-pointer shrink-0 ${
              allSkipped
                ? 'bg-[#B8543B] text-[#FAF7F0] border-[#8E3B27]'
                : 'bg-[#FAF7F0] text-[#B8543B] border-[#E4DAC7] hover:border-[#B8543B]'
            }`}
          >
            {allSkipped ? 'Skipping Day ✓' : 'Skip Full Day'}
          </button>
        </div>

        <div className={dayObj.isPinnedExtra ? 'grid grid-cols-1 md:grid-cols-2 gap-1.5' : 'space-y-1.5'}>
          {dayObj.entries.map((ttEntry) => {
            const sub = subjectMap[ttEntry.subjectId];
            if (!sub) return null;
            const weight = getEntryWeight(ttEntry, sub);
            const act = actions[`${dayObj.dateIso}_${ttEntry.id}`] || null;
            const slot = slotMap[ttEntry.slotId];
            const span = getSlotSpanCount(ttEntry, sub, state.timeSlots);
            const merged = getMergedTimeRange(
              slot?.idx ?? -1,
              span,
              state.timeSlots,
              ttEntry
            );
            const baseStats = baselineSummary.subjectStatsMap[sub.id];
            const rowDelta = act
              ? formatWhatIfRowDelta({
                  stats: baseStats,
                  action: act,
                  weight,
                  targetPct,
                  totalSimSkipsForSubject: simSkipHoursBySub[sub.id] || weight,
                })
              : null;

            return (
              <div
                key={ttEntry.id}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition-[background-color,border-color] duration-150 ${
                  act === 'skip'
                    ? 'bg-[#AE422B]/[0.05] dark:bg-[#E57A6E]/[0.08] border-[#AE422B]/30 dark:border-[#E57A6E]/35'
                    : act === 'attend'
                    ? 'bg-[#3F5E24]/[0.05] dark:bg-[#8FB359]/[0.08] border-[#3F5E24]/30 dark:border-[#8FB359]/35'
                    : 'bg-white dark:bg-[#131811] border-[#161A11]/[0.06] dark:border-white/[0.08]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-num text-[10px] font-semibold text-[#3F4F24] dark:text-[#A8D16D]">
                      {sub.code}
                    </span>
                    <ComponentTypeBadge type={sub.type} compact weight={weight} />
                    {rowDelta && (
                      <span
                        data-testid="whatif-row-delta"
                        className={`inline-flex items-center px-1.5 py-0.5 rounded-md font-mono-num text-[10px] font-semibold leading-none border ${
                          rowDelta.tone === 'danger'
                            ? 'bg-[#B8543B]/14 text-[#8E3B27] border-[#B8543B]/35 dark:text-[#F09A8C]'
                            : rowDelta.tone === 'warn'
                            ? 'bg-[#C98A2E]/16 text-[#8E5B12] border-[#C98A2E]/35 dark:text-[#F0C16B]'
                            : 'bg-[#4F5D2F]/12 text-[#2E3B18] border-[#4F5D2F]/25 dark:text-[#9AC062]'
                        }`}
                      >
                        {rowDelta.label}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-[#1F2418] dark:text-[#FAF7F0] truncate mt-0.5">
                    {stripTrailingTypeSuffix(sub.name)}
                  </p>
                  <p className="text-[10.5px] text-[#5C6152] dark:text-[#9CA690] font-mono-num">
                    {merged.label}
                    {!(sub.type === 'Lab' && weight > 1) ? ` · ${weight}h` : ''}
                  </p>
                </div>

                {/* Machined Attend / Skip Dual Switch */}
                <div className="inline-flex items-center p-[2px] rounded-xl bg-black/[0.045] dark:bg-white/[0.07] border border-black/[0.06] dark:border-white/[0.10] gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleClassAction(dayObj.dateIso, ttEntry.id, 'attend')}
                    className={`px-2.5 py-1.5 min-h-[36px] rounded-[9px] text-[11px] font-semibold cursor-pointer transition-[background-color,color,transform] active:scale-[0.97] ${
                      act === 'attend'
                        ? 'glass-jewel-olive border'
                        : 'text-[#3F4F24] dark:text-[#A8D16D] hover:bg-white/70 dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    Attend
                  </button>
                  <button
                    type="button"
                    data-tour={
                      `${dayObj.dateIso}_${ttEntry.id}` === firstUpcomingSkipKey
                        ? 'whatif-skip-btn'
                        : undefined
                    }
                    onClick={() => toggleClassAction(dayObj.dateIso, ttEntry.id, 'skip')}
                    className={`px-2.5 py-1.5 min-h-[36px] rounded-[9px] text-[11px] font-semibold cursor-pointer transition-[background-color,color,transform] active:scale-[0.97] ${
                      act === 'skip'
                        ? 'glass-jewel-danger border'
                        : 'text-[#AE422B] dark:text-[#F09A8C] hover:bg-white/70 dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    Skip
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div data-tour="whatif-impact-zone" className="flex flex-col gap-5 sm:gap-6">
      {/* Sticky Floating Liquid Glass Verdict Bar (docked beneath top navbar when scrolled) */}
      {typeof document !== 'undefined' &&
        showVerdictBar &&
        createPortal(
          <div
            data-testid="whatif-verdict-bar"
            className="verdict-sticky-bar fixed top-[4.6rem] md:top-[4.9rem] inset-x-3 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:w-auto md:max-w-2xl z-40 rounded-full px-3 py-2 flex items-center justify-between gap-2 text-[11px] sm:text-xs"
          >
            <div className="flex items-center gap-1.5 min-w-0 font-mono-num">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  dangerCount > 0 ? 'bg-[#B8543B]' : 'bg-[#4F5D2F] dark:bg-[#8FB359]'
                }`}
              />
              <span className="truncate font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                {skippedCount > 0
                  ? `${skippedCount} skip${skippedCount === 1 ? '' : 's'}`
                  : `${attendedCount} attend`}
                {' · '}
                {isPreSemBaseline
                  ? overBudgetCount > 0
                    ? `${overBudgetCount} over budget`
                    : 'Pre-Sem budget'
                  : `${simulatedSummary.safeCount}/${simulatedSummary.trackedCount} Safe`}
                {!isPreSemBaseline && dangerCount > 0 && firstAtRiskSub && firstAtRiskStats?.percentage !== null
                  ? ` · ${firstAtRiskSub.code} ${Math.round(firstAtRiskStats.percentage)}%`
                  : ''}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={scrollToImpact}
                className="glass-liquid-pill px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#3A4620] dark:text-[#F2ECE0] inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowUp className="w-3 h-3" />
                <span>Impact</span>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('clear')}
                className="glass-liquid-pill px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#AE422B] dark:text-[#E57A6E] cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Top Subject-Wise Drop Warning / Safe Banner */}
      {simulatedCount > 0 && (
        <div
          className={`rounded-2xl p-4 border flex items-start gap-3 shadow-xs ${
            (!isPreSemBaseline && simulatedSummary.dangerSubjects.length > 0) ||
            (isPreSemBaseline && overBudgetCount > 0)
              ? 'bg-[#FFF3F0] dark:bg-[#231412] border-[#B8543B]/35 text-[#8E3B27] dark:text-[#F5ACA3]'
              : isPreSemBaseline
              ? 'bg-[#FFF9F0] dark:bg-[#221D12] border-[#C98A2E]/35 text-[#7A5114] dark:text-[#F2C97D]'
              : 'bg-[#F3F7EC] dark:bg-[#171F13] border-[#4F5D2F]/30 text-[#3A4620] dark:text-[#C8E89A]'
          }`}
        >
          {(!isPreSemBaseline && simulatedSummary.dangerSubjects.length > 0) ||
          (isPreSemBaseline && overBudgetCount > 0) ? (
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#B8543B]" />
          ) : (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#4F5D2F]" />
          )}
          <div className="text-xs sm:text-sm">
            {isPreSemBaseline ? (
              <p className="font-semibold">
                {overBudgetCount > 0
                  ? `${overBudgetCount} subject${overBudgetCount > 1 ? 's' : ''} would exceed their total semester skip budget.`
                  : `Simulating ${skippedCount} skip${skippedCount === 1 ? '' : 's'}${
                      attendedCount > 0 ? ` · ${attendedCount} attend` : ''
                    } — check each subject’s updated semester skip budget below.`}
              </p>
            ) : newlyAtRiskSubjects.length > 0 ? (
              <p className="font-semibold">
                Simulation Alert: Skipping these classes pushes{' '}
                <span className="underline underline-offset-2">
                  {newlyAtRiskSubjects.map((s) => `${s.code} (${s.name})`).join(', ')}
                </span>{' '}
                below {targetPct}%!
              </p>
            ) : simulatedSummary.dangerSubjects.length > 0 ? (
              <p className="font-semibold">
                {simulatedSummary.dangerSubjects.length} subject
                {simulatedSummary.dangerSubjects.length > 1 ? 's' : ''} below {targetPct}%:{' '}
                {simulatedSummary.dangerSubjects
                  .map(
                    ({ subject, stats }) =>
                      `${subject.code} (${stats.percentage.toFixed(1)}%)`
                  )
                  .join(', ')}
              </p>
            ) : simulatedSummary.trackedCount === 0 ? (
              <p className="font-semibold">
                Simulating {skippedCount} skip{skippedCount === 1 ? '' : 's'}
                {attendedCount > 0 ? ` · ${attendedCount} attend` : ''} — check each subject’s
                updated semester skip budget below.
              </p>
            ) : (
              <p className="font-semibold">
                All {simulatedSummary.trackedCount} tracked subjects stay ≥ {targetPct}% under this scenario.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Top Obsidian Blast-Radius Flight Console & Ghost-Delta Impact Matrix */}
      {(() => {
        const totalSubs = state.subjects.length;
        const baseTracked = Number(baselineSummary.trackedCount) || 0;
        const baseSafe = Number(baselineSummary.safeCount) || 0;
        const projTracked = Number(simulatedSummary.trackedCount) || 0;
        const projSafe = Number(simulatedSummary.safeCount) || 0;
        const safeDelta = projSafe - baseSafe;
        const projHudValue =
          projTracked > 0
            ? `${projSafe} / ${projTracked} SAFE`
            : totalSubs > 0
            ? `0 / ${totalSubs} LOADED`
            : '—';
        const baseLabel =
          baseTracked > 0
            ? `${baseSafe} / ${baseTracked} ≥ ${targetPct}%`
            : totalSubs > 0
            ? `0 / ${totalSubs} loaded`
            : '0 courses';
        const projLabel =
          projTracked > 0
            ? `${projSafe} / ${projTracked} ≥ ${targetPct}%`
            : totalSubs > 0
            ? `0 / ${totalSubs} loaded`
            : '0 courses';

        const consoleMood = isPreSemBaseline
          ? overBudgetCount > 0
            ? 'danger'
            : skippedCount > 0
            ? 'borderline'
            : 'safe'
          : dangerCount > 0
          ? 'danger'
          : simulatedSummary.borderlineCount > 0
          ? 'borderline'
          : 'safe';

        return (
          <div
            ref={summaryRef}
            data-tour="whatif-projected-summary"
            className="w-full space-y-5"
          >
            {/* 1. Obsidian Flight Console Monolith (ALWAYS FIRST on 368px, 1100px, and 1366px+) */}
            <div
              data-mood={consoleMood}
              className="hero-obsidian-stage w-full rounded-[24px] p-4 sm:p-6 overflow-hidden"
            >
              <span className="instrument-reticle" aria-hidden="true" />
              <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                {/* 3D Projected Astrolabe */}
                <div className="lg:col-span-5">
                  <AttendanceOrbCanvas
                    percentage={simulatedSummary.eligibilityRatioPct}
                    status={simulatedSummary.status}
                    targetPercentage={targetPct}
                    hudTopLabel="PROJECTED"
                    hudMainValue={projHudValue}
                    hudSubline={
                      simulatedCount === 0
                        ? simLowest
                          ? `Lowest: ${simLowest.subject.code} · ${simLowest.stats.percentage.toFixed(1)}%`
                          : totalSubs > 0
                          ? 'Tap classes below'
                          : 'No courses yet'
                        : `${skippedCount} skipped · ${attendedCount} attended`
                    }
                    satellites={simSatellites}
                    hasDangerSubject={simulatedSummary.dangerCount > 0}
                    heightClass="h-[250px] sm:h-[268px]"
                  />
                </div>

                {/* Control Deck, Kinetic Delta Telemetry & Hardware Keys */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p
                        className={`text-xs font-medium inline-flex items-center gap-1.5 ${
                          consoleMood === 'danger'
                            ? 'text-[#F09A8C]'
                            : consoleMood === 'borderline'
                            ? 'text-[#F2C97D]'
                            : 'text-[#A8D16D]'
                        }`}
                      >
                        <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {simulatedCount === 0
                            ? 'Standby · Ready to simulate'
                            : isPreSemBaseline
                            ? overBudgetCount > 0
                              ? `Budget alert · ${overBudgetCount} course${overBudgetCount > 1 ? 's' : ''} over sem budget`
                              : `Pre-semester preview · ${skippedCount} skip${skippedCount === 1 ? '' : 's'} within sem budget`
                            : dangerCount > 0
                            ? `Blast radius · ${dangerCount} course${dangerCount > 1 ? 's' : ''} below ${targetPct}%`
                            : 'Blast radius contained · All eligible'}
                        </span>
                      </p>
                      <h2 className="font-display text-2xl sm:text-[1.85rem] font-medium tracking-[-0.025em] text-[#FAF7F0] mt-1">
                        What-If Flight Console
                      </h2>
                      <p className="text-xs text-[#A9B49D] mt-1">
                        Test skipping tomorrow, Friday, or a multi-day trip without touching your real attendance logs.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => applyPreset('clear')}
                      className="hardware-key inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  </div>

                  {/* Kinetic Delta Telemetry Bar */}
                  <div className="rounded-2xl bg-white/[0.06] border border-white/[0.11] p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                    <div>
                      <span className="text-[11px] text-[#A9B49D] block">Current Safe</span>
                      <span className="font-display tabular-nums text-lg sm:text-xl font-medium text-[#FAF7F0]">
                        {baseLabel}
                      </span>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-center justify-start gap-2 sm:gap-1">
                      <ArrowRight className="w-4 h-4 text-[#A9B49D]" aria-hidden="true" />
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full font-mono-num text-[10.5px] font-semibold border ${
                          simulatedCount === 0
                            ? 'bg-white/[0.06] border-white/[0.12] text-[#A9B49D]'
                            : safeDelta < 0 || overBudgetCount > 0
                            ? 'bg-[#E57A6E]/18 border-[#E57A6E]/40 text-[#F6B2AA]'
                            : safeDelta > 0
                            ? 'bg-[#A8D16D]/18 border-[#A8D16D]/40 text-[#C8E89A]'
                            : 'bg-[#A8D16D]/12 border-[#A8D16D]/30 text-[#C8E89A]'
                        }`}
                      >
                        {simulatedCount === 0
                          ? 'No delta'
                          : isPreSemBaseline
                          ? overBudgetCount > 0
                            ? `${overBudgetCount} over budget`
                            : 'Within budget'
                          : safeDelta === 0
                          ? '0 broken'
                          : safeDelta < 0
                          ? `${safeDelta} at risk`
                          : `+${safeDelta} recovered`}
                      </span>
                    </div>

                    <div className="sm:text-right">
                      <span className="text-[11px] text-[#A9B49D] block">Projected Safe</span>
                      <span
                        className="font-display tabular-nums text-lg sm:text-xl font-medium"
                        style={{
                          color:
                            simulatedSummary.status === 'danger'
                              ? '#F09A8C'
                              : simulatedSummary.status === 'borderline'
                              ? '#F2C97D'
                              : '#A8D16D',
                        }}
                      >
                        {projLabel}
                      </span>
                    </div>
                  </div>

                  {/* Machined Hardware Scenario Keys */}
                  <div className="space-y-2">
                    <p className="text-[10.5px] font-medium text-[#A9B49D]">
                      Quick scenarios
                    </p>
                    <div className="flex overflow-x-auto sm:flex-wrap gap-2 no-scrollbar pb-1">
                      {nearestBridge && (
                        <button
                          type="button"
                          data-testid="whatif-bridge-preset"
                          onClick={() => applyPreset('bridge')}
                          className={`hardware-key inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                            activePreset === 'bridge' ? 'hardware-key-active' : 'border-[#FF8F6B]/40 text-[#FFB39A]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              activePreset === 'bridge' ? 'bg-[#C8E89A] shadow-[0_0_6px_#C8E89A]' : 'bg-[#FF7D52]'
                            }`}
                            aria-hidden="true"
                          />
                          <Sparkles className="w-3 h-3" aria-hidden="true" />
                          <span>{nearestBridge.shortLabel}</span>
                        </button>
                      )}
                      {[
                        { id: 'tomorrow', label: 'Skip Tomorrow' },
                        { id: 'friday', label: 'This Friday' },
                        { id: 'trip3', label: '3-Day Trip' },
                        { id: 'attend7', label: 'Attend Next 7d' },
                      ].map((preset) => {
                        const isPresetActive = activePreset === preset.id && simulatedCount > 0;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => applyPreset(preset.id)}
                            className={`hardware-key inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                              isPresetActive ? 'hardware-key-active' : ''
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full transition-colors ${
                                isPresetActive
                                  ? 'bg-[#C8E89A] shadow-[0_0_6px_#C8E89A]'
                                  : preset.id === 'attend7'
                                  ? 'bg-[#A8D16D]/55'
                                  : 'bg-white/25'
                              }`}
                              aria-hidden="true"
                            />
                            <span>{preset.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Compact Day-Strip Picker + Active Day Tray (eliminates 14-day vertical scroll wall) */}
            <section className="glass-liquid-card w-full rounded-[22px] p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CalendarX className="w-4 h-4 text-[#3F4F24] dark:text-[#A8D16D] shrink-0" aria-hidden="true" />
                  <h3 className="font-display text-lg font-medium tracking-[-0.02em] text-[#161A11] dark:text-[#FAF7F0] truncate">
                    Select Classes to Simulate
                  </h3>
                </div>
                <HardwareSwitchGroup
                  layoutId="whatif-day-tray-mode"
                  value={dayTrayMode}
                  onChange={setDayTrayMode}
                  ariaLabel="Day picker mode"
                  size="xs"
                  options={[
                    { value: 'single', label: 'Selected Day' },
                    { value: 'week', label: 'Full Week' },
                  ]}
                />
              </div>

              {/* Horizontal Scrollable 14-Day Pill Strip */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 pr-4 [mask-image:linear-gradient(to_right,black_0%,black_calc(100%-22px),transparent_100%)]">
                {allSimDays.map((dayObj) => {
                  const isSelected = activeDayObj?.dateIso === dayObj.dateIso && dayTrayMode === 'single';
                  const skipBadgeCount = dayObj.entries.filter(
                    (e) => actions[`${dayObj.dateIso}_${e.id}`] === 'skip'
                  ).length;
                  const attendBadgeCount = dayObj.entries.filter(
                    (e) => actions[`${dayObj.dateIso}_${e.id}`] === 'attend'
                  ).length;
                  const dayNum = dayObj.dateIso.slice(8, 10).replace(/^0/, '');
                  const shortWd = (dayObj.rawWeekday || dayObj.dayName || '').slice(0, 3);

                  return (
                    <button
                      key={dayObj.dateIso}
                      type="button"
                      onClick={() => {
                        setSelectedSimDate(dayObj.dateIso);
                        setDayTrayMode('single');
                      }}
                      className={`relative shrink-0 min-w-[54px] px-2.5 py-2 rounded-xl border flex flex-col items-center gap-0.5 transition-[background-color,border-color,color,transform] duration-150 cursor-pointer active:scale-[0.96] ${
                        isSelected
                          ? 'bg-[#131910] dark:bg-[#FAF7F0] text-[#FAF7F0] dark:text-[#131910] border-[#131910] dark:border-[#FAF7F0] shadow-xs'
                          : dayObj.holiday
                          ? 'bg-[#C98A2E]/10 text-[#7A5114] dark:text-[#E3C896] border-[#C98A2E]/35'
                          : dayObj.entries.length === 0
                          ? 'bg-[#F4F0E8]/45 dark:bg-white/[0.02] text-[#8A8D80] border-[#161A11]/[0.05] dark:border-white/[0.06] opacity-70'
                          : 'bg-[#F4F0E8]/85 dark:bg-white/[0.045] text-[#161A11] dark:text-[#FAF7F0] border-[#161A11]/[0.08] dark:border-white/[0.10] hover:border-[#C9A96E]/60'
                      }`}
                    >
                      {skipBadgeCount > 0 && (
                        <span
                          aria-label={`${skipBadgeCount} skipped`}
                          className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#AE422B] text-[#FAF7F0] font-mono-num text-[9px] font-bold flex items-center justify-center shadow-xs"
                        >
                          {skipBadgeCount}
                        </span>
                      )}
                      {skipBadgeCount === 0 && attendBadgeCount > 0 && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#3F5E24] dark:bg-[#8FB359] ring-2 ring-white dark:ring-[#131811]"
                        />
                      )}
                      <span className="text-[9.5px] font-medium opacity-75 leading-none uppercase">
                        {shortWd}
                      </span>
                      <span className="font-mono-num text-sm font-semibold leading-none mt-0.5">
                        {dayNum}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Active Day Card (or Full Week Grid) */}
              <div className={dayTrayMode === 'week' ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : 'space-y-3'}>
                {visibleTrayDays.map(renderDayCard)}
              </div>
            </section>

            {/* 3. Ghost-Delta Impact Matrix (Pure Porcelain / Obsidian Subject Grid) */}
            <div className="glass-liquid-card rounded-[22px] p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-medium tracking-[-0.02em] text-[#161A11] dark:text-[#FAF7F0]">
                  Ghost-Delta Subject Impact
                </h3>
                <span className="text-[11px] text-[#5C6152] dark:text-[#9CA690] tabular-nums">
                  {state.subjects.length} courses · hatched slice shows delta across {targetPct}% pin
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
                {state.subjects.map((sub) => {
                  const before = baselineSummary.subjectStatsMap[sub.id];
                  const after = simulatedSummary.subjectStatsMap[sub.id];
                  const simSkipHrs = simSkipHoursBySub[sub.id] || 0;
                  const changed =
                    before.total !== after.total || before.attended !== after.attended;
                  const afterMeta = STATUS_COLORS[after.status] || STATUS_COLORS.unlogged;
                  const isPreSem = before.total === 0;
                  const beforeBudget = Number(before.endSemSkipsLeftSessions) || 0;
                  const afterBudget =
                    isPreSem && simSkipHrs > 0
                      ? Math.floor(
                          (Number(before.maxEndSemAbsencesHours || 0) - simSkipHrs) /
                            Math.max(1, Number(sub.weight) || 1)
                        )
                      : beforeBudget;
                  const pctDelta =
                    before.percentage !== null && after.percentage !== null
                      ? after.percentage - before.percentage
                      : null;
                  const brokeThreshold =
                    before.percentage !== null &&
                    after.percentage !== null &&
                    before.percentage + 1e-9 >= targetPct &&
                    after.percentage + 1e-9 < targetPct;

                  return (
                    <motion.div
                      key={sub.id}
                      layout
                      className={`p-3.5 rounded-2xl border transition-[background-color,border-color,box-shadow] duration-150 space-y-2.5 ${
                        brokeThreshold
                          ? 'bg-[#FFF5F2] dark:bg-[#231412] border-[#AE422B]/45 dark:border-[#E57A6E]/45 ring-1 ring-[#AE422B]/15'
                          : changed
                          ? 'bg-white dark:bg-[#171E14] border-[#3F4F24]/40 dark:border-[#8FB359]/40 shadow-sm'
                          : 'bg-[#F4F0E8]/65 dark:bg-white/[0.03] border-[#161A11]/[0.06] dark:border-white/[0.08]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-num text-[10.5px] font-semibold text-[#3F4F24] dark:text-[#A8D16D]">
                              {sub.code}
                            </span>
                            <ComponentTypeBadge type={sub.type} weight={sub.weight} compact />
                          </div>
                          <p className="text-xs font-medium text-[#161A11] dark:text-[#FAF7F0] truncate mt-0.5">
                            {stripTrailingTypeSuffix(sub.name)}
                          </p>
                        </div>

                        {pctDelta !== null && Math.abs(pctDelta) > 0.05 ? (
                          <span
                            className={`px-2 py-0.5 rounded-full font-mono-num text-[10px] font-semibold shrink-0 ${
                              pctDelta < 0
                                ? 'bg-[#AE422B]/12 text-[#8E3B27] dark:bg-[#E57A6E]/18 dark:text-[#F5ACA3]'
                                : 'bg-[#3F5E24]/12 text-[#2E3B18] dark:bg-[#8FB359]/18 dark:text-[#C8E89A]'
                            }`}
                          >
                            {pctDelta > 0 ? `+${pctDelta.toFixed(1)}%` : `${pctDelta.toFixed(1)}%`}
                          </span>
                        ) : isPreSem && simSkipHrs > 0 ? (
                          <span
                            className={`px-2 py-0.5 rounded-full font-mono-num text-[10px] font-semibold shrink-0 ${
                              afterBudget < 0
                                ? 'bg-[#AE422B]/12 text-[#8E3B27] dark:text-[#F5ACA3]'
                                : 'bg-[#C98A2E]/14 text-[#8E5B12] dark:text-[#F2C97D]'
                            }`}
                          >
                            -{simSkipHrs}h
                          </span>
                        ) : null}
                      </div>

                      {/* Side-by-side Editorial Delta Readout */}
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        {isPreSem && simSkipHrs > 0 ? (
                          <div className="inline-flex items-baseline gap-1.5 text-xs">
                            <span className="text-[#5C6152] dark:text-[#9CA690]">
                              {beforeBudget} skips
                            </span>
                            <ArrowRight className="w-3 h-3 text-[#5C6152] self-center" aria-hidden="true" />
                            <span
                              className={`font-display text-base font-medium ${
                                afterBudget < 0
                                  ? 'text-[#AE422B] dark:text-[#F09A8C]'
                                  : 'text-[#3F5E24] dark:text-[#A8D16D]'
                              }`}
                            >
                              {afterBudget} left
                            </span>
                          </div>
                        ) : (
                          <div className="inline-flex items-baseline gap-1.5">
                            <span className="text-xs text-[#5C6152] dark:text-[#9CA690]">
                              {before.percentage !== null ? `${before.percentage.toFixed(1)}%` : '—'}
                            </span>
                            {changed && (
                              <>
                                <ArrowRight className="w-3 h-3 text-[#5C6152] self-center" aria-hidden="true" />
                                <span
                                  className="font-display text-lg font-medium leading-none"
                                  style={{ color: afterMeta.hex }}
                                >
                                  {after.percentage !== null ? `${after.percentage.toFixed(1)}%` : '—'}
                                </span>
                              </>
                            )}
                          </div>
                        )}

                        <span
                          className={`text-[10.5px] font-medium truncate ${
                            isPreSem && simSkipHrs > 0
                              ? afterBudget < 0
                                ? 'text-[#8E3B27] dark:text-[#F5ACA3]'
                                : 'text-[#8E5B12] dark:text-[#F2C97D]'
                              : brokeThreshold
                              ? 'text-[#8E3B27] dark:text-[#F5ACA3]'
                              : after.status === 'danger'
                              ? 'text-[#8E3B27] dark:text-[#F09A8C]'
                              : 'text-[#5C6152] dark:text-[#A5AE98]'
                          }`}
                        >
                          {isPreSem && simSkipHrs > 0
                            ? afterBudget < 0
                              ? 'Exceeds sem budget'
                              : `Budget ok · ${afterBudget} left`
                            : after.total > 0
                            ? after.percentage + 1e-9 >= after.targetPct
                              ? after.safeSkipsSessions > 0
                                ? `Still Safe · +${after.safeSkipsSessions}`
                                : 'On edge · 0 skips'
                              : `Breaks ${targetPct}% · Need +${after.mustAttendSessions}`
                            : `${beforeBudget} sem skips`}
                        </span>
                      </div>

                      {/* VernierGauge in Ghost-Delta Mode */}
                      <VernierGauge
                        value={before.percentage}
                        projectedValue={changed ? after.percentage : null}
                        targetPct={targetPct}
                        status={after.status}
                        size="sm"
                        showTicks={true}
                        label={`${sub.code} simulation gauge`}
                      />
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
