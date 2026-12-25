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
        dayOverrides: state.dayOverrides || {},
        timetable: state.timetable || {},
        timeSlots: state.timeSlots || [],
        maxLookaheadDays: 45,
      }),
    [todayIso, semStart, semEnd, state.holidays, state.dayOverrides, state.timetable, state.timeSlots]
  );

  const bridgeMap = useMemo(
    () => Object.fromEntries(upcomingBridgeDays.map((b) => [b.date, b])),
    [upcomingBridgeDays]
  );
  const nearestBridge = upcomingBridgeDays[0] || null;

  const [actions, setActions] = useState({});
  const [pinnedDates, setPinnedDates] = useState([]);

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

  const skipEntireDate = useCallback(
    (dateIso, replace = true) => {
      if (!dateIso) return;
      const dayObj = buildDayObj(dateIso, !upcomingDates.includes(dateIso));
      if (!upcomingDates.includes(dateIso)) {
        setPinnedDates((prev) => (prev.includes(dateIso) ? prev : [...prev, dateIso]));
      }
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
      return;
    }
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
    } else if (presetType === 'friday') {
      const fri =
        upcomingDays.find((d) => d.dayName === 'Fri' && !d.holiday && d.entries.length > 0) ||
        upcomingDays.find((d) => d.dayName === 'Fri');
      fri?.entries.forEach((e) => {
        next[`${fri.dateIso}_${e.id}`] = 'skip';
      });
    } else if (presetType === 'trip3') {
      upcomingDays.slice(0, 3).forEach((d) => {
        d.entries.forEach((e) => {
          next[`${d.dateIso}_${e.id}`] = 'skip';
        });
      });
    } else if (presetType === 'attend7') {
      upcomingDays.slice(0, 7).forEach((d) => {
        d.entries.forEach((e) => {
          next[`${d.dateIso}_${e.id}`] = 'attend';
        });
      });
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
      state.dayOverrides || {}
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
    state.dayOverrides,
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
        className={`p-3.5 rounded-2xl border space-y-2.5 ${
          dayObj.isPinnedExtra
            ? 'md:col-span-2 bg-[#FFF7EE]/85 dark:bg-[#2B2216]/75 border-[#FF5A26]/40 ring-1 ring-[#FF5A26]/20'
            : 'bg-[#F4EFE6]/75 border-[#E4DAC7]'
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
                className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7]/80"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-num text-[10px] font-semibold text-[#4F5D2F]">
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
                  <p className="text-xs font-semibold text-[#1F2418] truncate mt-0.5">
                    {sub.name}
                  </p>
                  <p className="text-[10px] text-[#5C6152] font-mono-num">
                    {merged.label}
                    {!(sub.type === 'Lab' && weight > 1) ? ` · ${weight}h` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleClassAction(dayObj.dateIso, ttEntry.id, 'attend')}
                    className={`px-3 py-1.5 min-h-[40px] rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                      act === 'attend'
                        ? 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620]'
                        : 'bg-[#F4EFE6] text-[#4F5D2F] border-[#E4DAC7]'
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
                    className={`px-3 py-1.5 min-h-[40px] rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                      act === 'skip'
                        ? 'bg-[#B8543B] text-[#FAF7F0] border-[#8E3B27]'
                        : 'bg-[#F4EFE6] text-[#B8543B] border-[#E4DAC7]'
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
          className={`rounded-2xl p-4 border flex items-start gap-3 ${
            !isPreSemBaseline && simulatedSummary.dangerSubjects.length > 0
              ? 'bg-[#F8ECE7]/92 border-[#B8543B]/35 text-[#8E3B27]'
              : isPreSemBaseline && overBudgetCount > 0
              ? 'bg-[#F8ECE7]/92 border-[#B8543B]/35 text-[#8E3B27]'
              : 'bg-[#4F5D2F]/10 border-[#4F5D2F]/30 text-[#3A4620]'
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

      {/* Top Simulator Summary & 3D Projected Subject Astrolabe */}
      {(() => {
        const totalSubs = state.subjects.length;
        const baseTracked = Number(baselineSummary.trackedCount) || 0;
        const baseSafe = Number(baselineSummary.safeCount) || 0;
        const projTracked = Number(simulatedSummary.trackedCount) || 0;
        const projSafe = Number(simulatedSummary.safeCount) || 0;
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
        return (
      <div
        ref={summaryRef}
        data-tour="whatif-projected-summary"
        className="order-2 lg:order-1 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5"
      >
        <div className="lg:col-span-5 editorial-card-elevated rounded-3xl p-4 sm:p-5 flex flex-col items-center justify-center">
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
            heightClass="h-[260px]"
          />

          <div className="w-full mt-2 p-3.5 rounded-2xl glass-liquid-inset flex items-center justify-between text-xs">
            <div>
              <span className="text-[#5C6152] dark:text-[#A5AE98] block">Current Safe Subjects</span>
              <span className="tabular-nums text-base font-semibold text-[#1F2418] dark:text-[#F2ECE0]">
                {baseLabel}
              </span>
            </div>
            <ArrowRight className="w-4 h-4 text-[#5C6152]" aria-hidden="true" />
            <div className="text-right">
              <span className="text-[#5C6152] dark:text-[#A5AE98] block">Projected Safe</span>
              <span
                className="tabular-nums text-base font-semibold"
                style={{ color: STATUS_COLORS[simulatedSummary.status]?.hex }}
              >
                {projLabel}
              </span>
            </div>
          </div>
        </div>

        {/* Before vs After Subject Impact */}
        <div className="lg:col-span-7 editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#4F5D2F] dark:text-[#9AC062]" aria-hidden="true" />
              <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[#1F2418] dark:text-[#F2ECE0]">
                What-If Subject Impact
              </h2>
            </div>
            <button
              type="button"
              onClick={() => applyPreset('clear')}
              className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-[#3A4620] dark:text-[#D5DFCA] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Simulation</span>
            </button>
          </div>

          <p className="text-xs text-[#5C6152] dark:text-[#A5AE98]">
            Test skipping tomorrow, Friday, or a multi-day trip to see exact per-subject {targetPct}% eligibility impact without altering real records.
          </p>

          {/* Quick Scenario Presets (with nearest Bridge Day chip) */}
          <div className="preset-scroll-fade flex overflow-x-auto sm:flex-wrap gap-2 no-scrollbar pb-1 -mx-1 px-2 sm:px-1">
            {nearestBridge && (
              <button
                type="button"
                data-testid="whatif-bridge-preset"
                onClick={() => applyPreset('bridge')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-full bg-[#FF5A26]/12 border border-[#FF5A26]/35 hover:border-[#FF5A26] text-xs font-semibold text-[#C94218] dark:text-[#FF8F6B] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{nearestBridge.shortLabel}</span>
              </button>
            )}
            {[
              { id: 'tomorrow', label: 'Tomorrow' },
              { id: 'friday', label: 'This Friday' },
              { id: 'trip3', label: '3-Day Trip' },
              { id: 'attend7', label: 'Next 7 Days' },
            ].map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-full text-xs font-medium text-[#3A4620] dark:text-[#D5DFCA] cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{preset.label}</span>
              </button>
            ))}
          </div>

          {/* Per-subject Before vs After Cards */}
          <div className="scroll-fade-bottom grid grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-2.5 max-h-none sm:max-h-[420px] sm:overflow-y-auto sm:pr-1 sm:pb-6">
            {state.subjects.map((sub) => {
              const before = baselineSummary.subjectStatsMap[sub.id];
              const after = simulatedSummary.subjectStatsMap[sub.id];
              const simSkipHrs = simSkipHoursBySub[sub.id] || 0;
              const changed =
                before.total !== after.total || before.attended !== after.attended;
              const afterMeta = STATUS_COLORS[after.status] || STATUS_COLORS.unlogged;
              const statusShifted = before.status !== after.status;
              const isPreSem = before.total === 0;
              const beforeBudget = Number(before.endSemSkipsLeftSessions) || 0;
              const afterBudget = isPreSem && simSkipHrs > 0
                ? Math.floor((Number(before.maxEndSemAbsencesHours || 0) - simSkipHrs) / Math.max(1, Number(sub.weight) || 1))
                : beforeBudget;

              return (
                <motion.div
                  key={sub.id}
                  layout
                  className={`p-3 rounded-2xl border transition-colors ${
                    changed
                      ? 'bg-[#FAF7F0] border-[#4F5D2F]/45 shadow-xs'
                      : 'bg-[#F4EFE6]/65 border-[#E4DAC7]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-num text-[10px] font-semibold text-[#4F5D2F]">
                          {sub.code}
                        </span>
                        <ComponentTypeBadge type={sub.type} weight={sub.weight} />
                      </div>
                      <p className="text-xs font-semibold text-[#1F2418] truncate mt-0.5">
                        {stripTrailingTypeSuffix(sub.name)}
                      </p>
                    </div>
                    {statusShifted && (
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${afterMeta.badgeBg}`}
                      >
                        → {afterMeta.label}
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    {isPreSem && simSkipHrs > 0 ? (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FAF7F0] border border-[#E4DAC7] text-[11px] font-mono-num">
                        <span className="text-[#5C6152]">{beforeBudget}</span>
                        <ArrowRight className="w-3 h-3 text-[#5C6152] shrink-0" />
                        <span
                          className={`font-semibold ${
                            afterBudget < 0 ? 'text-[#B8543B]' : 'text-[#3A4620]'
                          }`}
                        >
                          {afterBudget} left
                        </span>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num">
                        <span className="text-[#5C6152]">
                          {before.percentage !== null ? `${before.percentage.toFixed(1)}%` : '—'}
                        </span>
                        <ArrowRight className="w-3 h-3 text-[#5C6152] shrink-0" />
                        <span className="font-semibold" style={{ color: afterMeta.hex }}>
                          {after.percentage !== null ? `${after.percentage.toFixed(1)}%` : '—'}
                        </span>
                      </div>
                    )}

                    {after.total > 0 && (
                      <p className="text-[11px] text-[#5C6152] truncate">
                        {after.percentage + 1e-9 >= after.targetPct
                          ? after.safeSkipsSessions > 0
                            ? `${after.safeSkipsSessions} skips left`
                            : '0 skips left'
                          : `Need +${after.mustAttendSessions}`}
                      </p>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>
        );
      })()}

      {/* Upcoming 14-Day Schedule Selector (+ Pinned Bridge Days outside 14-day list) */}
      <section className="order-1 lg:order-2 editorial-card rounded-3xl p-4 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <CalendarX className="w-4 h-4 text-[#4F5D2F]" />
          <h3 className="font-display text-lg font-semibold text-[#1F2418]">
            Select Upcoming Classes to Skip or Attend (Next 14 Days)
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {extraPinnedDays.map(renderDayCard)}
          {upcomingDays.map(renderDayCard)}
        </div>
      </section>
    </div>
  );
}
