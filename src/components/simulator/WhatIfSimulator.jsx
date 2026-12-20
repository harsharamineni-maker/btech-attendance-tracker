import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Sliders,
  RotateCcw,
  ArrowRight,
  CalendarX,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import AttendanceOrbCanvas from '../three/AttendanceOrbCanvas';
import ComponentTypeBadge from '../ui/ComponentTypeBadge';
import { useMascot } from '../../context/MascotContext';
import {
  getSubjectWiseSummary,
  getEntryWeight,
  STATUS_COLORS,
} from '../../utils/attendanceMath';
import {
  addDays,
  eachDateInRange,
  formatPrettyDate,
  getTodayLocal,
} from '../../utils/dateUtils';
import {
  getEffectiveDayInfo,
  getMergedTimeRange,
  getSlotSpanCount,
} from '../../utils/scheduleEngine';

export default function WhatIfSimulator({ state, baselineSummary }) {
  const todayIso = getTodayLocal();
  const semStart = state.profile?.semesterStart || '';
  const semEnd = state.profile?.semesterEnd || '';

  const upcomingDates = useMemo(() => {
    const baseDate = semStart && semStart > todayIso ? semStart : addDays(todayIso, 1);
    let end = addDays(baseDate, 13);
    if (semEnd && end > semEnd) end = semEnd;
    if (baseDate > end) return [];
    return eachDateInRange(baseDate, end, 14);
  }, [todayIso, semStart, semEnd]);

  const [actions, setActions] = useState({});

  const subjectMap = useMemo(
    () => Object.fromEntries(state.subjects.map((s) => [s.id, s])),
    [state.subjects]
  );

  const slotMap = useMemo(
    () => Object.fromEntries(state.timeSlots.map((s, idx) => [s.id, { ...s, idx }])),
    [state.timeSlots]
  );

  const upcomingDays = useMemo(() => {
    return upcomingDates.map((dateIso) => {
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
        entries,
      };
    });
  }, [upcomingDates, state, slotMap]);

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
    const next = {};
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

  const { simulatedSummary, skippedCount, attendedCount, newlyAtRiskSubjects } = useMemo(() => {
    const overrides = {};
    let skips = 0;
    let attends = 0;

    upcomingDays.forEach((dayObj) => {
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
    };
  }, [
    actions,
    upcomingDays,
    subjectMap,
    state.subjects,
    state.logs,
    state.profile,
    baselineSummary,
    targetPct,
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
    for (const dayObj of upcomingDays) {
      for (const ttEntry of dayObj.entries) {
        if (subjectMap[ttEntry.subjectId]) {
          return `${dayObj.dateIso}_${ttEntry.id}`;
        }
      }
    }
    return null;
  }, [upcomingDays, subjectMap]);

  return (
    <div data-tour="whatif-impact-zone" className="flex flex-col gap-5 sm:gap-6">
      {/* Top Subject-Wise Drop Warning / Safe Banner */}
      {skippedCount + attendedCount > 0 && (
        <div
          className={`rounded-2xl p-4 border flex items-start gap-3 ${
            simulatedSummary.dangerSubjects.length > 0
              ? 'bg-[#F8ECE7]/92 border-[#B8543B]/35 text-[#8E3B27]'
              : 'bg-[#4F5D2F]/10 border-[#4F5D2F]/30 text-[#3A4620]'
          }`}
        >
          {simulatedSummary.dangerSubjects.length > 0 ? (
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#B8543B]" />
          ) : (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#4F5D2F]" />
          )}
          <div className="text-xs sm:text-sm">
            {newlyAtRiskSubjects.length > 0 ? (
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
            ) : (
              <p className="font-semibold">
                All {simulatedSummary.trackedCount} tracked subjects stay ≥ {targetPct}% under this scenario.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Top Simulator Summary & 3D Projected Subject Astrolabe (below selector on mobile, top on lg+) */}
      <div
        data-tour="whatif-projected-summary"
        className="order-2 lg:order-1 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5"
      >
        <div className="lg:col-span-5 editorial-card-elevated rounded-3xl p-4 sm:p-5 flex flex-col items-center justify-center">
          <AttendanceOrbCanvas
            percentage={simulatedSummary.eligibilityRatioPct}
            status={simulatedSummary.status}
            targetPercentage={targetPct}
            hudTopLabel="PROJECTED"
            hudMainValue={
              simulatedSummary.trackedCount > 0
                ? `${simulatedSummary.safeCount} / ${simulatedSummary.trackedCount} SAFE`
                : state.subjects.length > 0
                ? `0 / ${state.subjects.length}`
                : '—'
            }
            hudSubline={
              skippedCount + attendedCount === 0
                ? simLowest
                  ? `Lowest: ${simLowest.subject.code} · ${simLowest.stats.percentage.toFixed(1)}%`
                  : state.subjects.length > 0
                  ? 'Tap classes below'
                  : 'No courses yet'
                : `${skippedCount} skipped · ${attendedCount} attended`
            }
            satellites={simSatellites}
            hasDangerSubject={simulatedSummary.dangerCount > 0}
            heightClass="h-[260px]"
          />

          <div className="w-full mt-2 p-3.5 rounded-2xl bg-[#F4EFE6]/90 border border-[#E4DAC7] flex items-center justify-between text-xs">
            <div>
              <span className="text-[#5C6152] block">Current Safe Subjects</span>
              <span className="font-mono-num text-base font-semibold text-[#1F2418]">
                {baselineSummary.trackedCount === 0 && state.subjects.length > 0
                  ? `0 / ${state.subjects.length} loaded`
                  : `${baselineSummary.safeCount} / ${baselineSummary.trackedCount} ≥ ${targetPct}%`}
              </span>
            </div>
            <ArrowRight className="w-4 h-4 text-[#5C6152]" />
            <div className="text-right">
              <span className="text-[#5C6152] block">Projected Safe</span>
              <span
                className="font-mono-num text-base font-semibold"
                style={{ color: STATUS_COLORS[simulatedSummary.status]?.hex }}
              >
                {simulatedSummary.trackedCount === 0 && state.subjects.length > 0
                  ? `0 / ${state.subjects.length} loaded`
                  : `${simulatedSummary.safeCount} / ${simulatedSummary.trackedCount} ≥ ${targetPct}%`}
              </span>
            </div>
          </div>
        </div>

        {/* Before vs After Subject Impact */}
        <div className="lg:col-span-7 editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#4F5D2F]" />
              <h2 className="font-display text-xl font-semibold text-[#1F2418]">
                “What-If” Subject Impact
              </h2>
            </div>
            <button
              type="button"
              onClick={() => applyPreset('clear')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F4EFE6] border border-[#E4DAC7] text-xs font-medium text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Simulation</span>
            </button>
          </div>

          <p className="text-xs text-[#5C6152]">
            Test skipping tomorrow, Friday, or a multi-day trip to see exact per-subject {targetPct}% eligibility impact without altering real records.
          </p>

          {/* Quick Scenario Presets */}
          <div className="flex overflow-x-auto sm:flex-wrap gap-2 no-scrollbar pb-1 -mx-1 px-1">
            {[
              { id: 'tomorrow', label: 'Skip All Tomorrow' },
              { id: 'friday', label: 'Skip This Friday' },
              { id: 'trip3', label: '3-Day Trip (Next 3 Days)' },
              { id: 'attend7', label: 'Attend All Next 7 Days' },
            ].map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-full bg-[#FAF7F0] border border-[#E4DAC7] hover:border-[#4F5D2F] text-xs font-medium text-[#3A4620] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{preset.label}</span>
              </button>
            ))}
          </div>

          {/* Per-subject Before vs After Cards */}
          <div className="grid grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-2.5 max-h-none sm:max-h-[420px] sm:overflow-y-auto sm:pr-1">
            {state.subjects.map((sub) => {
              const before = baselineSummary.subjectStatsMap[sub.id];
              const after = simulatedSummary.subjectStatsMap[sub.id];
              const changed =
                before.total !== after.total || before.attended !== after.attended;
              const afterMeta = STATUS_COLORS[after.status] || STATUS_COLORS.unlogged;
              const statusShifted = before.status !== after.status;
              const shortType =
                sub.type === 'Lab' ? `Lab ${sub.weight || 2}h` : sub.type === 'Tutorial' ? 'Tut' : 'Lec';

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
                        {sub.name}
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
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num">
                      <span className="text-[#5C6152]">
                        {before.percentage !== null ? `${before.percentage.toFixed(1)}%` : '—'}
                      </span>
                      <ArrowRight className="w-3 h-3 text-[#5C6152] shrink-0" />
                      <span className="font-semibold" style={{ color: afterMeta.hex }}>
                        {after.percentage !== null ? `${after.percentage.toFixed(1)}%` : '—'}
                      </span>
                    </div>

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

      {/* Upcoming 14-Day Schedule Selector (above Before/After on mobile, below on lg+) */}
      <section className="order-1 lg:order-2 editorial-card rounded-3xl p-4 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <CalendarX className="w-4 h-4 text-[#4F5D2F]" />
          <h3 className="font-display text-lg font-semibold text-[#1F2418]">
            Select Upcoming Classes to Skip or Attend (Next 14 Days)
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {upcomingDays.map((dayObj) => {
            const allSkipped =
              dayObj.entries.length > 0 &&
              dayObj.entries.every((e) => actions[`${dayObj.dateIso}_${e.id}`] === 'skip');
            return (
              <div
                key={dayObj.dateIso}
                className="p-3.5 rounded-2xl bg-[#F4EFE6]/75 border border-[#E4DAC7] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-sm font-semibold text-[#1F2418]">
                        {formatPrettyDate(dayObj.dateIso)}
                      </p>
                      {dayObj.override && (
                        <span className="px-1.5 py-0.5 rounded bg-[#B5741A]/15 border border-[#B5741A]/35 text-[10px] font-semibold text-[#8E5B12]">
                          Follows {dayObj.override.followDay}
                        </span>
                      )}
                      {dayObj.holiday && (
                        <span className="px-1.5 py-0.5 rounded bg-[#E4DAC7]/70 text-[10px] font-semibold text-[#4A5042]">
                          {dayObj.holiday.label}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#5C6152] font-mono-num">
                      {dayObj.entries.length} scheduled{' '}
                      {dayObj.entries.length === 1 ? 'class' : 'classes'}
                    </p>
                  </div>

                  {dayObj.entries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => toggleWholeDay(dayObj, 'skip')}
                      className={`px-3 py-1.5 min-h-[36px] rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                        allSkipped
                          ? 'bg-[#B8543B] text-[#FAF7F0] border-[#8E3B27]'
                          : 'bg-[#FAF7F0] text-[#B8543B] border-[#E4DAC7] hover:border-[#B8543B]'
                      }`}
                    >
                      {allSkipped ? 'Skipping Day ✓' : 'Skip Full Day'}
                    </button>
                  )}
                </div>

                {dayObj.entries.length === 0 ? (
                  <p className="text-xs text-[#8A8D80] italic">No classes scheduled.</p>
                ) : (
                  <div className="space-y-1.5">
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
                              <ComponentTypeBadge type={sub.type} compact />
                            </div>
                            <p className="text-xs font-semibold text-[#1F2418] truncate mt-0.5">
                              {sub.name}
                            </p>
                            <p className="text-[10px] text-[#5C6152] font-mono-num">
                              {merged.label} · {weight}h{sub.type === 'Lab' ? ' Lab' : ''}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                toggleClassAction(dayObj.dateIso, ttEntry.id, 'attend')
                              }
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
                              onClick={() =>
                                toggleClassAction(dayObj.dateIso, ttEntry.id, 'skip')
                              }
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
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
