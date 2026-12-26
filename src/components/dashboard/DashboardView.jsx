import { useCallback, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CalendarClock,
  PlusCircle,
  BookOpen,
  Trash2,
  CalendarDays,
  ChevronDown,
  CheckCheck,
  RefreshCw,
  Archive,
  X,
  LayoutGrid,
  List,
  Check,
  Compass,
  History,
  ArrowRight,
} from 'lucide-react';
import AttendanceOrbCanvas from '../three/AttendanceOrbCanvas';
import SubjectCard from './SubjectCard';
import LiveClassBeacon from './LiveClassBeacon';
import AlertsBanner from './AlertsBanner';
import StatusPillGroup from '../ui/StatusPill';
import ComponentTypeBadge from '../ui/ComponentTypeBadge';
import {
  HardwareSwitchGroup,
  VernierGauge,
} from '../ui/Instruments';
import { useMascot } from '../../context/MascotContext';
import { getMascotSrc } from '../../data/mascotBondData';
import { stripTrailingTypeSuffix } from '../../utils/formatters';
import {
  diffDaysLocal,
  formatPrettyDate,
  getNonTeachingEntryForDate,
  getTodayIst,
  getTodayLocal,
} from '../../utils/dateUtils';
import {
  getEffectiveDayInfo,
  getMergedTimeRange,
  getSlotSpanCount,
} from '../../utils/scheduleEngine';
import { getEntryWeight, projectRecoveryDate, STATUS_COLORS } from '../../utils/attendanceMath';

export default function DashboardView({
  state,
  subjectSummary,
  streak,
  riskAlerts,
  unmarkedClasses,
  orbPulseKey = 0,
  onLogScheduledClass,
  onQuickLogSubject,
  onUndoSubjectLog = null,
  onOpenSubjectHistory = null,
  onMarkAllPresentToday = null,
  onDeleteExtraLog,
  onResolveUnmarked,
  onResolveAllUnmarkedPresent,
  onOpenExtraModal,
  onJumpToCalendarDate,
  packUpdateBanner = null,
  onApplyPackUpdate = null,
  onDismissPackUpdate = null,
  onOpenRollover = null,
}) {
  const [inspectedSubjectId, setInspectedSubjectId] = useState(null);
  const [courseFilter, setCourseFilter] = useState('All');
  const [courseViewMode, setCourseViewMode] = useState('cards'); // 'cards' | 'runway'
  const [comebackDismissed, setComebackDismissed] = useState(false);
  const orbSectionRef = useRef(null);
  const mascotCtx = useMascot();

  const todayIso = getTodayLocal();
  const todayIstIso = getTodayIst();
  const todayInfo = getEffectiveDayInfo(todayIso, state);
  const todayDay = todayInfo.rawWeekday;
  const semStart = state.profile?.semesterStart || '';
  const semEnd = state.profile?.semesterEnd || '';
  const isBeforeSemesterStart = Boolean(semStart && todayIstIso < semStart);
  const isAfterSemesterEnd = Boolean(semEnd && todayIso > semEnd);
  const todayHoliday =
    todayInfo.holiday ||
    getNonTeachingEntryForDate(todayIso, state.holidays || [], state.holidayRanges || []);
  const daysUntilSemesterStart = isBeforeSemesterStart ? diffDaysLocal(todayIso, semStart) : 0;

  const slotMap = Object.fromEntries(state.timeSlots.map((s, idx) => [s.id, { ...s, idx }]));
  const subjectMap = Object.fromEntries(state.subjects.map((s) => [s.id, s]));

  const todaySchedule =
    todayInfo.slots.length > 0
      ? [...todayInfo.slots].sort((a, b) => {
          const idxA = slotMap[a.slotId]?.idx ?? 99;
          const idxB = slotMap[b.slotId]?.idx ?? 99;
          return idxA - idxB;
        })
      : [];

  const subjectHasLogsMap = useMemo(() => {
    const map = {};
    Object.values(state.logs || {}).forEach((dayEntries) => {
      if (!Array.isArray(dayEntries)) return;
      dayEntries.forEach((entry) => {
        if (entry?.subjectId) map[entry.subjectId] = true;
      });
    });
    return map;
  }, [state.logs]);

  const todayLogs = state.logs[todayIso] || [];
  const todayExtraLogs = todayLogs.filter((l) => l.isExtra);

  const findTodayLogForEntry = (ttEntry) =>
    todayLogs.find(
      (l) =>
        !l.isExtra &&
        (l.timetableEntryId === ttEntry.id ||
          (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId))
    );

  const firstUnmarkedTodayId =
    !isBeforeSemesterStart && !isAfterSemesterEnd && !todayHoliday
      ? todaySchedule.find((entry) => !findTodayLogForEntry(entry))?.id || null
      : null;

  const allTodayLogged =
    !isBeforeSemesterStart &&
    !isAfterSemesterEnd &&
    !todayHoliday &&
    todaySchedule.length > 0 &&
    todaySchedule.every((entry) => Boolean(findTodayLogForEntry(entry)));

  // Build satellites array for the 3D Astrolabe (include type & weight for differentiation)
  const satellites = useMemo(
    () =>
      state.subjects.map((sub) => {
        const st = subjectSummary.subjectStatsMap[sub.id];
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
    [state.subjects, subjectSummary.subjectStatsMap]
  );

  // Pre-Semester Readiness metrics (used in Most Critical Subject card when T === 0)
  const readiness = useMemo(() => {
    let lecCount = 0;
    let tutCount = 0;
    let labCount = 0;
    let totalSemSessions = 0;
    let totalSemHours = 0;
    let lowestFreqSub = null;
    let firstLabSub = null;

    state.subjects.forEach((sub) => {
      if (sub.type === 'Lab') {
        labCount += 1;
        if (!firstLabSub) firstLabSub = sub;
      } else if (sub.type === 'Tutorial') {
        tutCount += 1;
      } else {
        lecCount += 1;
      }

      const st = subjectSummary.subjectStatsMap[sub.id];
      const semSessions = st?.totalSemesterSessions || 0;
      const semHours = st?.totalSemesterHours || 0;
      totalSemSessions += semSessions;
      totalSemHours += semHours;

      if (semSessions > 0) {
        if (!lowestFreqSub || semSessions < lowestFreqSub.semSessions) {
          lowestFreqSub = { sub, semSessions };
        }
      }
    });

    return {
      lecCount,
      tutCount,
      labCount,
      totalSemSessions,
      totalSemHours,
      lowestFreqSub,
      firstLabSub,
    };
  }, [state.subjects, subjectSummary.subjectStatsMap]);

  // Reserve & High-Stakes Vault telemetry (Pre-Semester total safe skips & Top 3 High-Stakes Radar)
  const vaultData = useMemo(() => {
    let totalBudgetSkips = 0;
    let totalCurrentSafeSkips = 0;

    state.subjects.forEach((sub) => {
      const st = subjectSummary.subjectStatsMap[sub.id];
      if (!st) return;
      if (Number(st.endSemSkipsLeftSessions) > 0) {
        totalBudgetSkips += Number(st.endSemSkipsLeftSessions);
      }
      if (st.total > 0 && Number(st.safeSkipsSessions) > 0) {
        totalCurrentSafeSkips += Number(st.safeSkipsSessions);
      }
    });

    const isPreMode = subjectSummary.trackedCount === 0;
    const ranked = [...state.subjects]
      .map((sub) => ({ sub, st: subjectSummary.subjectStatsMap[sub.id] || {} }))
      .sort((a, b) => {
        if (isPreMode) {
          const aWeight = Number(a.sub.weight) || 1;
          const bWeight = Number(b.sub.weight) || 1;
          const aLab = String(a.sub.type || '').toLowerCase() === 'lab';
          const bLab = String(b.sub.type || '').toLowerCase() === 'lab';
          if (aLab !== bLab) return aLab ? -1 : 1;
          if (aWeight !== bWeight) return bWeight - aWeight;
          const aSess = Number(a.st.totalSemesterSessions) || 999;
          const bSess = Number(b.st.totalSemesterSessions) || 999;
          return aSess - bSess;
        }
        const rankStatus = (status) => {
          if (status === 'danger') return 0;
          if (status === 'borderline') return 1;
          if (status === 'safe') return 2;
          return 3;
        };
        const rA = rankStatus(a.st.status);
        const rB = rankStatus(b.st.status);
        if (rA !== rB) return rA - rB;
        const pA = a.st.percentage ?? 999;
        const pB = b.st.percentage ?? 999;
        return pA - pB;
      })
      .slice(0, 3);

    return { totalBudgetSkips, totalCurrentSafeSkips, highStakesTop3: ranked };
  }, [state.subjects, subjectSummary.subjectStatsMap, subjectSummary.trackedCount]);

  // Determine active 3D Astrolabe HUD & percentage (All Subjects vs Single Subject Inspect)
  const inspectedSubject = inspectedSubjectId ? subjectMap[inspectedSubjectId] : null;
  const inspectedStats = inspectedSubject
    ? subjectSummary.subjectStatsMap[inspectedSubject.id]
    : null;

  const targetPct = Number(state.profile.targetPercentage) || 75;
  const lowest = subjectSummary.lowestSubject;

  const orbPercentage = inspectedStats
    ? inspectedStats.percentage
    : subjectSummary.eligibilityRatioPct;
  const orbStatus = inspectedStats ? inspectedStats.status : subjectSummary.status;
  const orbTopLabel = inspectedSubject
    ? `${inspectedSubject.code} · ${inspectedSubject.type}`
    : 'Subject Eligibility';
  const orbMainValue = inspectedStats
    ? inspectedStats.percentage !== null
      ? `${inspectedStats.percentage.toFixed(1)}%`
      : '—'
    : subjectSummary.trackedCount > 0
    ? `${subjectSummary.safeCount} / ${subjectSummary.trackedCount} SAFE`
    : '—';

  const orbSubline = inspectedStats
    ? inspectedStats.totalSemesterSessions > 0
      ? `${inspectedStats.totalRemainingSessions} remaining / ${inspectedStats.totalSemesterSessions} total`
      : inspectedStats.total === 0
      ? 'No classes logged'
      : inspectedStats.percentage + 1e-9 >= targetPct
      ? inspectedStats.safeSkipsSessions > 0
        ? `Safe skip: ${inspectedStats.safeSkipsSessions}`
        : "Don't skip next"
      : `Need +${inspectedStats.mustAttendSessions} in a row`
    : lowest
    ? `Lowest: ${lowest.subject.code} · ${lowest.stats.percentage.toFixed(1)}%`
    : `Target ≥ ${targetPct}%`;

  const handleSelectSubjectInspect = useCallback(
    (subId) => {
      setInspectedSubjectId(subId);
      if (subId && mascotCtx) {
        const sub = subjectMap[subId];
        const st = subjectSummary.subjectStatsMap[subId];
        if (sub && st && st.total > 0) {
          const cat =
            st.status === 'danger'
              ? 'astrolabe_danger'
              : st.status === 'borderline'
              ? 'astrolabe_edge'
              : 'astrolabe_safe';
          mascotCtx.triggerMascot(cat, {
            subjectName: sub.code,
            pct: st.percentage.toFixed(1),
          });
        }
      }
    },
    [mascotCtx, subjectMap, subjectSummary.subjectStatsMap]
  );

  const handleInspectSubject = useCallback(
    (subId) => {
      setInspectedSubjectId((curr) => {
        const nextId = curr === subId ? null : subId;
        if (nextId && mascotCtx) {
          const sub = subjectMap[nextId];
          const st = subjectSummary.subjectStatsMap[nextId];
          if (sub && st && st.total > 0) {
            const cat =
              st.status === 'danger'
                ? 'astrolabe_danger'
                : st.status === 'borderline'
                ? 'astrolabe_edge'
                : 'astrolabe_safe';
            mascotCtx.triggerMascot(cat, {
            subjectName: sub.code,
            pct: st.percentage.toFixed(1),
          });
          }
        }
        return nextId;
      });
      orbSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
    [mascotCtx, subjectMap, subjectSummary.subjectStatsMap]
  );

  const summaryMeta = STATUS_COLORS[subjectSummary.status] || STATUS_COLORS.unlogged;

  const componentCounts = useMemo(() => {
    let lectures = 0;
    let labs = 0;
    let tutorials = 0;
    state.subjects.forEach((s) => {
      const t = String(s.type || '').toLowerCase();
      if (t === 'lab') labs += 1;
      else if (t === 'tutorial') tutorials += 1;
      else lectures += 1;
    });
    const distinctTypes = [lectures, labs, tutorials].filter((n) => n > 0).length;
    return { lectures, labs, tutorials, distinctTypes };
  }, [state.subjects]);

  const recoveryMap = useMemo(() => {
    const map = {};
    state.subjects.forEach((sub) => {
      const st = subjectSummary.subjectStatsMap[sub.id];
      if (!st || st.total <= 0 || st.status !== 'danger') return;
      map[sub.id] = projectRecoveryDate({
        subject: sub,
        currentAttended: st.attended,
        currentHeld: st.total,
        targetPct,
        fromDate: todayIstIso,
        semesterStart: semStart,
        semesterEnd: semEnd,
        holidays: state.holidays || [],
        holidayRanges: state.holidayRanges || [],
        dayOverrides: state.dayOverrides || {},
        timetable: state.timetable || {},
        timeSlots: state.timeSlots || [],
      });
    });
    return map;
  }, [
    state.subjects,
    state.holidays,
    state.holidayRanges,
    state.dayOverrides,
    state.timetable,
    state.timeSlots,
    subjectSummary.subjectStatsMap,
    targetPct,
    todayIstIso,
    semStart,
    semEnd,
  ]);

  const filteredSubjects = useMemo(() => {
    if (courseFilter === 'All') return state.subjects;
    if (courseFilter === 'At Risk') {
      return state.subjects.filter((s) => {
        const st = subjectSummary.subjectStatsMap[s.id];
        return st && st.total > 0 && st.status === 'danger';
      });
    }
    if (courseFilter === 'Labs') return state.subjects.filter((s) => s.type === 'Lab');
    if (courseFilter === 'Tutorials') return state.subjects.filter((s) => s.type === 'Tutorial');
    if (courseFilter === 'Lectures') return state.subjects.filter((s) => s.type === 'Lecture');
    return state.subjects;
  }, [courseFilter, state.subjects, subjectSummary.subjectStatsMap]);

  return (
    <div className="space-y-6">
      {/* Official Timetable Update Prompt Banner (mid-semester or custom edits) */}
      {packUpdateBanner && (
        <div
          data-testid="pack-update-banner"
          className="glass-liquid-card rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <RefreshCw className="w-4 h-4 text-[#3F4F24] dark:text-[#9AC062] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0] leading-snug">
                Official VNIT Timetable Updated (v{packUpdateBanner.version})
                {packUpdateBanner.changelog ? ` — ${packUpdateBanner.changelog}` : ''}
              </p>
              <p className="text-[11px] text-[#4A5042] dark:text-[#A5AE98] mt-0.5">
                Existing attendance logs are preserved automatically when you apply this update.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onDismissPackUpdate?.(packUpdateBanner)}
              className="glass-liquid-pill min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold text-[#4A5042] dark:text-[#D5DFCA] cursor-pointer whitespace-nowrap"
            >
              Keep Mine
            </button>
            <button
              type="button"
              onClick={() => onApplyPackUpdate?.(packUpdateBanner)}
              className="glass-jewel-olive min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Apply Update
            </button>
          </div>
        </div>
      )}

      {/* Automatic Post-Semester Rollover Banner */}
      {isAfterSemesterEnd && onOpenRollover && (
        <div
          data-testid="post-sem-rollover-banner"
          className="glass-liquid-card rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-[#B5741A]/30"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Archive className="w-4 h-4 text-[#B5741A] dark:text-[#E2A84B] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                Semester completed on {formatPrettyDate(semEnd, true)}
              </p>
              <p className="text-[11px] text-[#4A5042] dark:text-[#A5AE98]">
                Archive this term read-only and roll into your next semester pack in 2 taps.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenRollover}
            className="glass-jewel-olive min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
          >
            Start Next Semester
          </button>
        </div>
      )}

      {/* One-Time Dismissible Companion Switch Promo for Existing Accounts */}
      {mascotCtx && !mascotCtx.hasSeenCompanionChoice && (
        <div className="glass-liquid-card rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-[#3F4F24]/25">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center -space-x-2 shrink-0">
              <img
                src="/mascot/wave.png"
                alt="Companion option 1"
                className="w-10 h-10 object-contain rounded-full bg-[#FAF7F0] ring-1 ring-[#3F4F24]/20 p-0.5 select-none"
              />
              <img
                src="/mascot/boy/wave.png"
                alt="Companion option 2"
                className="w-10 h-10 object-contain rounded-full bg-[#FAF7F0] ring-1 ring-[#3F4F24]/20 p-0.5 select-none"
              />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-medium text-[#161A11]">
                New Campus Companion Available
              </p>
              <p className="text-xs text-[#434A3C] leading-snug">
                Keep your current companion or switch anytime — your Bond Level, Streak, and Daily Secrets stay completely safe.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => mascotCtx.dismissCompanionChoice()}
              className="glass-liquid-pill min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#434A3C] hover:text-[#161A11] cursor-pointer whitespace-nowrap"
            >
              Keep Current
            </button>
            <button
              type="button"
              onClick={() =>
                mascotCtx.switchCompanion(mascotCtx.companionId === 'boy' ? 'girl' : 'boy', {
                  markSeen: true,
                  welcomeBubble: true,
                })
              }
              className="glass-jewel-olive min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {mascotCtx.companionId === 'boy' ? 'Switch to Her' : 'Switch to Him'}
            </button>
          </div>
        </div>
      )}

      {/* Proactive Risk Alerts & Unmarked Class Banner */}
      <AlertsBanner
        riskAlerts={riskAlerts}
        unmarkedClasses={unmarkedClasses}
        onResolveUnmarked={onResolveUnmarked}
        onResolveAllUnmarkedPresent={onResolveAllUnmarkedPresent}
      />

      {/* Missed-Yesterday Mascot Comeback Strip */}
      {!comebackDismissed &&
        mascotCtx?.companionMode === 'flirty' &&
        (mascotCtx?.missedSummary?.missedYesterdayCount || 0) > 0 && (
          <div className="glass-liquid-card rounded-2xl px-3.5 py-2.5 border-[#B5741A]/30 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={getMascotSrc(mascotCtx.companionId, 'pout.png')}
                alt="Missed yesterday reminder"
                className="w-11 h-11 object-contain shrink-0 select-none"
              />
              <p className="text-xs text-[#161A11] leading-snug">
                <span className="font-semibold">
                  {mascotCtx.companionId === 'boy'
                    ? 'Saved you a seat yesterday…'
                    : 'I missed you soo much yesterday…'}
                </span>{' '}
                <span className="text-[#434A3C]">
                  {mascotCtx.missedSummary.missedYesterdayCount} class
                  {mascotCtx.missedSummary.missedYesterdayCount === 1 ? '' : 'es'} left unlogged!
                </span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onJumpToCalendarDate?.(mascotCtx.missedSummary.yesterdayIso)}
                className="glass-jewel-olive px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Fix Yesterday
              </button>
              <button
                type="button"
                onClick={() => setComebackDismissed(true)}
                aria-label="Dismiss missed yesterday nudge"
                className="p-1.5 rounded-full text-[#5C6152] hover:text-[#161A11] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

      {/* Hero Row: 7-col Horological Astrolabe Monolith | 5-col Obsidian Reserve & High-Stakes Vault */}
      <div ref={orbSectionRef} className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-7 hero-obsidian-stage rounded-[24px] p-4 sm:p-6 flex flex-col justify-between gap-4 overflow-hidden"
        >
          <span className="instrument-reticle" aria-hidden="true" />
          <div className="relative z-10 flex flex-col sm:flex-row items-center gap-4 sm:gap-5">
            <div data-tour="astrolabe-hero" className="w-full sm:w-[54%] min-w-0 shrink-0">
              <AttendanceOrbCanvas
                percentage={orbPercentage}
                status={orbStatus}
                targetPercentage={targetPct}
                hudTopLabel={orbTopLabel}
                hudMainValue={orbMainValue}
                hudSubline={orbSubline}
                satellites={satellites}
                hasDangerSubject={subjectSummary.dangerCount > 0}
                pulseKey={orbPulseKey}
                showSelector
                selectedSubjectId={inspectedSubjectId}
                onSelectSubject={handleSelectSubjectInspect}
              />
            </div>

            <div className="flex-1 min-w-0 w-full space-y-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p
                    className={`text-xs font-medium ${
                      subjectSummary.dangerCount > 0
                        ? 'text-[#F09A8C]'
                        : subjectSummary.borderlineCount > 0
                        ? 'text-[#E3C896]'
                        : 'text-[#A8D16D]'
                    }`}
                  >
                    {subjectSummary.dangerCount > 0
                      ? 'Eligibility at risk'
                      : subjectSummary.borderlineCount > 0
                      ? 'Borderline margin'
                      : subjectSummary.trackedCount > 0
                      ? 'All subjects eligible'
                      : 'Ready to track'}
                  </p>
                  {isBeforeSemesterStart && (
                    <span
                      data-testid="pre-semester-badge"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium brass-pill whitespace-nowrap"
                    >
                      Pre-Semester
                    </span>
                  )}
                </div>
                <h2 className="font-display font-medium text-2xl sm:text-[1.75rem] tracking-[-0.025em] text-[#FAF7F0] mt-1 leading-tight">
                  {subjectSummary.trackedCount === 0
                    ? 'Start Logging Classes'
                    : subjectSummary.dangerCount === 0
                    ? 'Every Course ≥ 75%'
                    : `${subjectSummary.dangerCount} Course${
                        subjectSummary.dangerCount > 1 ? 's' : ''
                      } Below ${targetPct}%`}
                </h2>
                <p className="text-xs text-[#A9B49D] mt-1.5 leading-relaxed">
                  Exam eligibility requires{' '}
                  <strong className="text-[#FAF7F0] font-medium">≥ {targetPct}% in every subject</strong>{' '}
                  individually.
                </p>
              </div>

              {/* Translucent Dark-Glass Horizontal Metric Ledger */}
              <div className="rounded-xl bg-white/[0.05] border border-white/[0.10] grid grid-cols-3 divide-x divide-white/[0.10] py-3 px-0.5">
                <div className="px-2.5">
                  <span className="block text-[10.5px] text-[#A9B49D]">
                    Eligible
                  </span>
                  {subjectSummary.trackedCount === 0 && state.subjects.length > 0 ? (
                    <>
                      <p className="text-base sm:text-lg font-medium text-[#FAF7F0] mt-0.5 tabular-nums whitespace-nowrap">
                        0/{state.subjects.length}
                      </p>
                      <span className="block text-[10.5px] text-[#A9B49D] truncate">
                        {state.subjects.length} loaded
                      </span>
                    </>
                  ) : (
                    <>
                      <p className="text-base sm:text-lg font-medium text-[#A8D16D] mt-0.5 tabular-nums whitespace-nowrap">
                        {subjectSummary.safeCount}/{subjectSummary.trackedCount}
                      </p>
                      <span className="block text-[10.5px] text-[#A9B49D] tabular-nums">
                        ≥ {targetPct}%
                      </span>
                    </>
                  )}
                </div>

                <div className="px-2.5">
                  <span className="block text-[10.5px] text-[#A9B49D]">
                    At risk
                  </span>
                  <p
                    className={`text-base sm:text-lg font-medium mt-0.5 tabular-nums ${
                      subjectSummary.dangerCount > 0 ? 'text-[#F09A8C]' : 'text-[#FAF7F0]'
                    }`}
                  >
                    {subjectSummary.dangerCount}
                  </p>
                  <span className="block text-[10.5px] text-[#A9B49D]">
                    {subjectSummary.dangerCount === 1 ? 'course' : 'courses'}
                  </span>
                </div>

                <div className="px-2.5">
                  <span className="block text-[10.5px] text-[#A9B49D]">
                    Streak
                  </span>
                  <p className="text-base sm:text-lg font-medium text-[#FAF7F0] mt-0.5 tabular-nums">
                    {streak}d
                  </p>
                  <span className="block text-[10.5px] text-[#A9B49D]">zero miss</span>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Right Rail (5 cols desktop): Luxury Obsidian Reserve & High-Stakes Vault */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.06, duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-5 luxury-obsidian-stage rounded-[24px] p-4 sm:p-5 flex flex-col justify-between gap-4 overflow-hidden"
        >
          <span className="instrument-reticle" aria-hidden="true" />

          {/* Top Section: Reserve Telemetry */}
          <div className="relative z-10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#A9B49D]">
                Reserve &amp; high-stakes vault
              </span>
              <span className="brass-pill px-2 py-0.5 rounded-full text-[10px] font-medium tabular-nums">
                {subjectSummary.trackedCount === 0 ? 'Pre-Semester' : `≥ ${targetPct}% target`}
              </span>
            </div>

            {subjectSummary.trackedCount === 0 ? (
              <div className="flex items-end justify-between gap-3 pt-0.5">
                <div className="min-w-0">
                  <p className="font-display text-3xl sm:text-[2.15rem] font-normal leading-none tracking-[-0.03em] text-[#FAF7F0] tabular-nums">
                    {isBeforeSemesterStart ? (
                      <>
                        T-<span className="italic text-[#E3C896]">{daysUntilSemesterStart}d</span>
                      </>
                    ) : (
                      <span className="italic text-[#E3C896]">Day 1</span>
                    )}
                  </p>
                  <p className="text-[11.5px] text-[#A9B49D] mt-1.5 truncate">
                    {semStart ? `Starts ${formatPrettyDate(semStart)}` : 'Schedule ready to track'}
                  </p>
                </div>

                <div className="flex items-center gap-3.5 pl-3 border-l border-white/[0.10] shrink-0 tabular-nums">
                  <div className="text-right">
                    <p className="font-display text-lg font-medium leading-none text-[#FAF7F0]">
                      {readiness.totalSemSessions}
                    </p>
                    <p className="text-[10px] text-[#A9B49D] mt-1">Sem sessions</p>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-lg font-medium leading-none text-[#E3C896]">
                      {vaultData.totalBudgetSkips}
                    </p>
                    <p className="text-[10px] text-[#A9B49D] mt-1">Total skips</p>
                  </div>
                </div>
              </div>
            ) : lowest ? (
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-mono-num text-[#E3C896]">
                      {lowest.subject.code} · Lowest margin
                    </p>
                    <h3 className="font-display text-lg font-medium text-[#FAF7F0] truncate mt-0.5">
                      {stripTrailingTypeSuffix(lowest.subject.name)}
                    </h3>
                  </div>
                  <span
                    className="font-display text-3xl font-normal tracking-[-0.03em] shrink-0 tabular-nums"
                    style={{
                      color:
                        lowest.stats.status === 'danger'
                          ? '#F09A8C'
                          : lowest.stats.status === 'borderline'
                          ? '#E3C896'
                          : '#A8D16D',
                    }}
                  >
                    {lowest.stats.percentage.toFixed(1)}%
                  </span>
                </div>

                <VernierGauge
                  value={lowest.stats.percentage}
                  targetPct={targetPct}
                  status={lowest.stats.status}
                  size="sm"
                  darkSurface
                  label={`${lowest.subject.code} lowest margin ${lowest.stats.percentage.toFixed(1)}%`}
                />

                <div className="flex items-center justify-between text-[11px] text-[#A9B49D] tabular-nums">
                  <span>
                    {subjectSummary.safeCount}/{subjectSummary.trackedCount} eligible
                  </span>
                  <span className="text-[#E3C896]">
                    {vaultData.totalCurrentSafeSkips} safe skip{vaultData.totalCurrentSafeSkips === 1 ? '' : 's'} reserve
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {/* Bottom Section: High-Stakes 3-Course Radar */}
          {vaultData.highStakesTop3.length > 0 && (
            <div className="relative z-10 space-y-1.5 pt-3 border-t border-white/[0.08]">
              <div className="flex items-center justify-between text-[10.5px] text-[#A9B49D] px-0.5">
                <span>High-stakes radar</span>
                <span>Tap to lock 3D orb</span>
              </div>

              <div className="space-y-1.5">
                {vaultData.highStakesTop3.map(({ sub, st }) => {
                  const isLab = String(sub.type || '').toLowerCase() === 'lab';
                  const weight = Number(sub.weight) || 1;
                  const isActive = inspectedSubjectId === sub.id;
                  const hasLogs = Number(st.total) > 0 && st.percentage !== null;

                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => handleSelectSubjectInspect(isActive ? null : sub.id)}
                      className={`w-full rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2.5 text-left transition-[background-color,border-color,transform] duration-150 cursor-pointer active:scale-[0.985] ${
                        isActive
                          ? 'bg-white/[0.11] border-[#E3C896]/55'
                          : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] hover:border-[#C9A96E]/40'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-num text-[11px] font-semibold text-[#FAF7F0]">
                            {sub.code}
                          </span>
                          {weight > 1 ? (
                            <span className="brass-pill px-1.5 py-[1px] rounded text-[9.5px] font-semibold tracking-wide uppercase">
                              {weight}× {isLab ? 'Lab' : sub.type}
                            </span>
                          ) : (
                            <span className="px-1.5 py-[1px] rounded bg-white/[0.08] text-[9.5px] font-medium text-[#C5CCC0]">
                              {sub.type}
                            </span>
                          )}
                        </div>
                        <p className="text-[11.5px] text-[#B5BEB0] truncate">
                          {stripTrailingTypeSuffix(sub.name)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                        <span
                          className="text-xs font-semibold"
                          style={{
                            color: hasLogs
                              ? st.status === 'danger'
                                ? '#F09A8C'
                                : st.status === 'borderline'
                                ? '#E3C896'
                                : '#A8D16D'
                              : '#E3C896',
                          }}
                        >
                          {hasLogs
                            ? `${st.percentage.toFixed(1)}%`
                            : `${Math.max(0, Number(st.endSemSkipsLeftSessions) || 0)} skips max`}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#A9B49D]" aria-hidden="true" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </motion.div>
      </div>

      {/* Today's Interactive Schedule */}
      <section className="glass-liquid-card rounded-[22px] p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-medium tracking-[-0.02em] text-[#1F2418]">
              Today’s Schedule
            </h2>
            <p className="text-xs text-[#5C6152] tabular-nums flex flex-wrap items-center gap-1.5 mt-0.5">
                <span>
                  {formatPrettyDate(todayIso, true)} ·{' '}
                  {isBeforeSemesterStart
                    ? 'Preview mode'
                    : isAfterSemesterEnd
                    ? `Completed ${formatPrettyDate(semEnd, true)}`
                    : todayHoliday
                    ? `Holiday · ${todayHoliday.label}`
                    : `${todaySchedule.length} scheduled ${
                        todaySchedule.length === 1 ? 'block' : 'blocks'
                      }`}
                </span>
                {todayInfo.mode === 'override' && todayInfo.override && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#B5741A]/15 border border-[#B5741A]/35 text-[10px] font-semibold text-[#8E5B12]">
                    Working Saturday · Follows {todayInfo.override.followDay}
                  </span>
                )}
              </p>
            </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onMarkAllPresentToday && (isBeforeSemesterStart || (!isAfterSemesterEnd && !todayHoliday && todaySchedule.length > 0)) && (
              <button
                type="button"
                data-testid="mark-all-present-today-btn"
                disabled={allTodayLogged}
                onClick={onMarkAllPresentToday}
                className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-full text-xs font-semibold transition-[transform,opacity,background-color,border-color,color] whitespace-nowrap ${
                  allTodayLogged
                    ? 'glass-liquid-inset text-[#3F4F24]/75 dark:text-[#9AC062]/80 cursor-default'
                    : isBeforeSemesterStart
                    ? 'glass-liquid-pill pre-sem-guarded text-[#3F4F24] dark:text-[#9AC062] cursor-pointer'
                    : 'glass-liquid-pill text-[#3F4F24] dark:text-[#9AC062] hover:border-[#3F4F24]/55 cursor-pointer'
                }`}
                title={
                  allTodayLogged
                    ? 'All of today’s scheduled classes are already logged'
                    : isBeforeSemesterStart
                    ? 'Classes have not started yet — tap for What-If Simulator'
                    : 'Mark all unlogged classes today as Present'
                }
              >
                <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{allTodayLogged ? 'Today Logged' : 'All Present Today'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenExtraModal}
              className="glass-jewel-olive shrink-0 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full text-xs font-medium cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="sm:hidden">Extra</span>
              <span className="hidden sm:inline">Extra / Makeup Class</span>
            </button>
          </div>
        </div>

        {/* Live "Up Next · Can I Bunk?" Class Beacon Strip */}
        <LiveClassBeacon
          state={state}
          subjectStatsMap={subjectSummary.subjectStatsMap}
          targetPct={targetPct}
          onLogScheduledClass={onLogScheduledClass}
        />

        {isBeforeSemesterStart ? (
          <div className="glass-liquid-inset p-5 sm:p-6 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#161A11]">
                Semester begins on {formatPrettyDate(semStart, true)} — in{' '}
                <span className="tabular-nums font-medium text-[#3F4F24]">
                  {daysUntilSemesterStart} day{daysUntilSemesterStart === 1 ? '' : 's'}
                </span>
                .
              </p>
              <p className="text-xs text-[#4A5042]">
                Previewing full semester schedule. Regular classes will appear here automatically once the semester opens.
              </p>
            </div>
            {onJumpToCalendarDate && (
              <button
                type="button"
                onClick={() => onJumpToCalendarDate(semStart)}
                className="glass-liquid-pill inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-[#2E3B18] hover:border-[#3F4F24] transition-colors shrink-0 cursor-pointer"
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>View {formatPrettyDate(semStart)} Schedule</span>
              </button>
            )}
          </div>
        ) : isAfterSemesterEnd ? (
          <div className="glass-liquid-inset p-5 sm:p-6 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#1F2418] dark:text-[#F2ECE0]">
                Semester completed on {formatPrettyDate(semEnd, true)}.
              </p>
              <p className="text-xs text-[#5C6152] dark:text-[#A5AE98]">
                Regular schedule has wrapped up. You can still review or edit past attendance logs in Calendar History.
              </p>
            </div>
            {onJumpToCalendarDate && (
              <button
                type="button"
                onClick={() => onJumpToCalendarDate(semEnd)}
                className="glass-liquid-pill inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium text-[#3A4620] dark:text-[#D5DFCA] shrink-0 cursor-pointer"
              >
                <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open Calendar History</span>
              </button>
            )}
          </div>
        ) : todayHoliday && todayExtraLogs.length === 0 ? (
          <div className="glass-liquid-inset p-6 rounded-xl text-center space-y-2">
            <p className="text-sm font-medium text-[#3A4620]">
              {todayHoliday.category === 'exam_break'
                ? `Exam Break: ${todayHoliday.label} — regular classes paused during exams.`
                : `Holiday: ${todayHoliday.label} — no regular classes counted today.`}
            </p>
            <p className="text-xs text-[#5C6152]">
              You can still log an Extra / Makeup class if a session was conducted.
            </p>
          </div>
        ) : todaySchedule.length === 0 && todayExtraLogs.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#F4EFE6]/70 border border-dashed border-[#E4DAC7] text-center space-y-2">
            <p className="text-sm font-medium text-[#3A4620]">
              {todayDay === 'Sun'
                ? 'Sunday — No regular classes scheduled.'
                : `No classes assigned for ${todayDay} in your timetable.`}
            </p>
            <p className="text-xs text-[#5C6152]">
              You can log an Extra / Makeup class anytime or quick-log directly on any course card below.
            </p>
          </div>
        ) : (
          <div className="relative space-y-2.5 sm:space-y-2">
            {todaySchedule.map((ttEntry, rowIdx) => {
              const sub = subjectMap[ttEntry.subjectId];
              if (!sub) return null;
              const slot = slotMap[ttEntry.slotId];
              const span = getSlotSpanCount(ttEntry, sub, state.timeSlots);
              const merged = getMergedTimeRange(slot?.idx ?? -1, span, state.timeSlots, ttEntry);
              const existingLog = findTodayLogForEntry(ttEntry);
              const weight = getEntryWeight(ttEntry, sub);
              const status = existingLog?.status || null;
              const isLast = rowIdx === todaySchedule.length - 1 && todayExtraLogs.length === 0;
              const [startLabel, endLabel] = String(merged.label || '').split(/\s*[–-]\s*/);

              const spineNodeColor =
                status === 'present'
                  ? 'bg-[#3F5E24] dark:bg-[#8FB359] border-[#3F5E24] dark:border-[#8FB359] shadow-[0_0_8px_rgba(143,179,89,0.5)]'
                  : status === 'absent'
                  ? 'bg-[#AE422B] dark:bg-[#E57A6E] border-[#AE422B] dark:border-[#E57A6E] shadow-[0_0_8px_rgba(229,122,110,0.45)]'
                  : status === 'od'
                  ? 'bg-[#C98A2E] dark:bg-[#E2A84B] border-[#C98A2E] dark:border-[#E2A84B]'
                  : status === 'cancelled'
                  ? 'bg-transparent border-[#64748B] dark:border-[#94A3B8]'
                  : 'bg-[#FFFFFF] dark:bg-[#131811] border-[#161A11]/25 dark:border-white/30';

              const rowAccent =
                status === 'present'
                  ? 'bg-[#3F5E24]/[0.045] dark:bg-[#8FB359]/[0.06] border-[#3F5E24]/25 dark:border-[#8FB359]/25'
                  : status === 'absent'
                  ? 'bg-[#AE422B]/[0.045] dark:bg-[#E57A6E]/[0.06] border-[#AE422B]/25 dark:border-[#E57A6E]/25'
                  : status === 'od'
                  ? 'bg-[#C98A2E]/[0.05] dark:bg-[#E2A84B]/[0.07] border-[#C98A2E]/28 dark:border-[#E2A84B]/28'
                  : 'bg-[#F4F0E8]/75 dark:bg-white/[0.03] border-[#161A11]/[0.07] dark:border-white/[0.08]';

              return (
                <div
                  key={ttEntry.id}
                  data-tour={ttEntry.id === firstUnmarkedTodayId ? 'today-first-card' : undefined}
                  className="relative flex items-stretch gap-3 sm:gap-4"
                >
                  {/* Desktop Chronological Time Rail + Connecting Spine */}
                  <div className="hidden sm:flex items-center gap-3 shrink-0 w-[124px] py-2">
                    <div className="flex-1 text-right tabular-nums leading-tight">
                      <p className="font-mono-num text-xs font-semibold text-[#161A11] dark:text-[#FAF7F0]">
                        {startLabel || merged.label}
                      </p>
                      <p className="font-mono-num text-[10px] text-[#5C6152] dark:text-[#9CA690]">
                        {endLabel || `${weight}h`}
                      </p>
                    </div>
                    <div className="relative flex flex-col items-center self-stretch justify-center w-4">
                      {!isLast && (
                        <span
                          aria-hidden="true"
                          className="absolute top-[52%] -bottom-[calc(0.5rem+52%)] w-px bg-[#161A11]/12 dark:bg-white/14"
                        />
                      )}
                      {rowIdx > 0 && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-[calc(0.5rem+52%)] bottom-[52%] w-px bg-[#161A11]/12 dark:bg-white/14"
                        />
                      )}
                      <span
                        className={`relative z-10 w-3 h-3 rounded-full border-2 transition-[background-color,border-color,box-shadow] duration-200 ${spineNodeColor}`}
                      />
                    </div>
                  </div>

                  {/* Scheduled Session Row */}
                  <div
                    className={`flex-1 min-w-0 p-3.5 rounded-2xl border flex flex-col md:flex-row md:items-center justify-between gap-3 transition-[background-color,border-color] duration-200 ${rowAccent}`}
                  >
                    <div className="min-w-0 space-y-1">
                      {/* Mobile Compact Top Meta Line */}
                      <div className="flex sm:hidden flex-wrap items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full border ${spineNodeColor}`} aria-hidden="true" />
                        <span className="font-mono-num text-[11px] font-semibold text-[#3F5023] dark:text-[#A8D16D]">
                          {sub.code}
                        </span>
                        <ComponentTypeBadge type={sub.type} compact weight={weight} />
                        <span className="font-mono-num text-[11px] font-semibold text-[#2E3B18] dark:text-[#E7EDE0] ml-auto">
                          {merged.label}
                        </span>
                      </div>

                      <div className="hidden sm:flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-num text-[11px] font-semibold text-[#3F5023] dark:text-[#A8D16D]">
                          {sub.code}
                        </span>
                        <ComponentTypeBadge type={sub.type} weight={weight} />
                        <span className="text-[11px] text-[#5C6152] dark:text-[#9CA690] tabular-nums">
                          · {weight}h {sub.type === 'Lab' ? 'Lab' : 'block'}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[#171C11] dark:text-[#FAF7F0] leading-snug line-clamp-2 break-words">
                        {stripTrailingTypeSuffix(sub.name)}
                      </p>
                    </div>

                    <StatusPillGroup
                      currentStatus={status}
                      tourPresentTarget={ttEntry.id === firstUnmarkedTodayId}
                      onHoverOption={(optId) =>
                        mascotCtx?.setHoverAnticipation(
                          optId === 'present' || optId === 'absent'
                            ? {
                                status: optId,
                                subjectCode: sub.code,
                                pct: subjectSummary.subjectStatsMap?.[sub.id]?.percentage ?? null,
                              }
                            : null
                        )
                      }
                      onSelect={(newStatus) =>
                        onLogScheduledClass(todayIso, ttEntry, sub, weight, newStatus)
                      }
                    />
                  </div>
                </div>
              );
            })}

            {todayExtraLogs.map((extra) => {
              const sub = subjectMap[extra.subjectId];
              return (
                <div
                  key={extra.id}
                  className="p-3.5 rounded-2xl bg-[#8E9B6E]/12 border border-[#8E9B6E]/35 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="px-2 py-0.5 rounded-full bg-[#4F5D2F] text-[#FAF7F0] text-[10px] font-semibold uppercase">
                      Extra
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-[#1F2418]">
                        {sub?.name || 'Extra Class'}{' '}
                        <span className="font-mono-num text-xs text-[#5C6152]">
                          ({extra.weight}h · {extra.status.toUpperCase()})
                        </span>
                      </p>
                      {extra.label && (
                        <p className="text-xs text-[#5C6152]">{extra.label}</p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteExtraLog(todayIso, extra.id)}
                    className="p-1.5 rounded-lg text-[#5C6152] hover:text-[#B8543B] cursor-pointer"
                    title="Remove extra class log"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Subject-wise Course Cards / Compact Runway Table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <h2 className="font-display text-lg sm:text-xl font-medium tracking-[-0.02em] text-[#1F2418] dark:text-[#FAF7F0] whitespace-nowrap">
              All Courses
            </h2>
            <span className="text-xs text-[#5C6152] dark:text-[#A5AE98] tabular-nums shrink-0">
              {filteredSubjects.length}/{state.subjects.length}
            </span>
          </div>

          <HardwareSwitchGroup
            layoutId="course-view-mode"
            value={courseViewMode}
            onChange={setCourseViewMode}
            ariaLabel="Course layout view"
            size="xs"
            options={[
              { value: 'cards', label: 'Cards', icon: LayoutGrid },
              { value: 'runway', label: 'Runway', icon: List },
            ]}
          />
        </div>

        {/* Single-Row Segmented Component Filter Strip (Unified Sliding Liquid Glass Pill) */}
        {state.subjects.length > 0 &&
          (componentCounts.distinctTypes > 1 || subjectSummary.dangerCount > 0) && (
            <div className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto no-scrollbar p-1 rounded-full bg-black/[0.045] dark:bg-white/[0.08] border border-white/60 dark:border-white/12">
              {[
                { id: 'All', label: `All (${state.subjects.length})` },
                ...(componentCounts.lectures > 0
                  ? [{ id: 'Lectures', label: `Lectures (${componentCounts.lectures})` }]
                  : []),
                ...(componentCounts.labs > 0
                  ? [{ id: 'Labs', label: `Labs (${componentCounts.labs})` }]
                  : []),
                ...(componentCounts.tutorials > 0
                  ? [{ id: 'Tutorials', label: `Tutorials (${componentCounts.tutorials})` }]
                  : []),
                ...(subjectSummary.dangerCount > 0
                  ? [{ id: 'At Risk', label: `At Risk (${subjectSummary.dangerCount})` }]
                  : []),
              ].map((tab) => {
                const active = courseFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCourseFilter(tab.id)}
                    className={`relative shrink-0 min-h-[32px] px-3 py-1 rounded-full text-[11px] transition-colors cursor-pointer whitespace-nowrap active:scale-[0.96] ${
                      active
                        ? 'text-[#14190E] dark:text-[#F8F4EC] font-semibold'
                        : 'text-[#3B4234] dark:text-[#C5CCC0] hover:text-[#14190E] dark:hover:text-[#F8F4EC] font-medium'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="course-filter-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.8 }}
                        className="dock-lens-indicator absolute inset-0 rounded-full"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}

        {filteredSubjects.length === 0 ? (
          <div className="glass-liquid-inset p-6 rounded-xl text-center text-xs text-[#5C6152] dark:text-[#A5AE98]">
            No courses match the “{courseFilter}” filter.
          </div>
        ) : courseViewMode === 'runway' ? (
          /* High-Density Linear-Style Runway View */
          <div className="glass-liquid-card rounded-[20px] overflow-hidden divide-y divide-[#161A11]/[0.06] dark:divide-white/[0.06]">
            {filteredSubjects.map((subject) => {
              const st = subjectSummary.subjectStatsMap[subject.id];
              const meta = STATUS_COLORS[st?.status || 'unlogged'];
              const pctText = st?.percentage !== null ? `${st.percentage.toFixed(1)}%` : '—';
              const isInspected = inspectedSubjectId === subject.id;
              const statusDot =
                st?.status === 'safe'
                  ? 'bg-[#3F5E24] dark:bg-[#8FB359]'
                  : st?.status === 'borderline'
                  ? 'bg-[#C98A2E] dark:bg-[#E2A84B]'
                  : st?.status === 'danger'
                  ? 'bg-[#AE422B] dark:bg-[#E57A6E]'
                  : 'bg-[#7E8574]/50';
              const budgetText =
                st?.total > 0
                  ? st.percentage + 1e-9 >= st.targetPct
                    ? st.safeSkipsSessions > 0
                      ? `+${st.safeSkipsSessions} skip`
                      : 'Edge'
                    : `Need +${st.mustAttendSessions}`
                  : st?.totalSemesterSessions > 0
                  ? `${st.totalSemesterSessions} cls`
                  : '—';

              return (
                <div
                  key={subject.id}
                  className={`px-3.5 sm:px-4 py-3 flex flex-wrap md:flex-nowrap items-center gap-x-3 gap-y-2 transition-colors ${
                    isInspected
                      ? 'bg-[#3F4F24]/[0.06] dark:bg-[#8FB359]/[0.09]'
                      : 'hover:bg-black/[0.018] dark:hover:bg-white/[0.025]'
                  }`}
                >
                  {/* Course Identity */}
                  <div className="flex items-center gap-2.5 min-w-0 flex-1 md:w-[250px] md:flex-none">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${statusDot}`} aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num text-[11px] font-semibold text-[#3F4F24] dark:text-[#A8D16D] shrink-0">
                          {subject.code}
                        </span>
                        <ComponentTypeBadge type={subject.type} compact weight={subject.weight} />
                      </div>
                      <p className="text-xs font-medium text-[#161A11] dark:text-[#FAF7F0] truncate">
                        {stripTrailingTypeSuffix(subject.name)}
                      </p>
                    </div>
                  </div>

                  {/* Mini Inline VernierGauge (Desktop/Tablet) */}
                  <div className="hidden md:block flex-1 min-w-[120px] max-w-[260px]">
                    <VernierGauge
                      value={st?.percentage ?? null}
                      targetPct={targetPct}
                      status={st?.status || 'unlogged'}
                      size="sm"
                      showTicks={false}
                      label={`${subject.code} ${pctText}`}
                    />
                  </div>

                  {/* Metrics */}
                  <div className="flex items-center gap-3 shrink-0 tabular-nums ml-auto md:ml-0">
                    <div className="text-right min-w-[70px]">
                      <p className="font-display text-sm font-medium leading-none" style={{ color: meta.hex }}>
                        {pctText}
                      </p>
                      <p className="text-[10.5px] text-[#5C6152] dark:text-[#9CA690] mt-0.5">
                        {st?.attended ?? 0}/{st?.total ?? 0}h
                      </p>
                    </div>
                    <span className="hidden sm:inline-flex items-center justify-center min-w-[66px] px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-black/[0.04] dark:bg-white/[0.06] text-[#434A3C] dark:text-[#C5CCC0]">
                      {budgetText}
                    </span>
                  </div>

                  {/* 1-Tap Controls */}
                  <div className="flex items-center gap-1 shrink-0 w-full md:w-auto justify-end pt-1 md:pt-0 border-t md:border-t-0 border-[#161A11]/[0.05] dark:border-white/[0.05]">
                    <button
                      type="button"
                      onClick={() => handleInspectSubject(subject.id)}
                      aria-label={`Inspect ${subject.code} in 3D`}
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#5C6152] dark:text-[#A5AE98] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
                    >
                      <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    {onOpenSubjectHistory && (
                      <button
                        type="button"
                        data-testid="subject-history-od-btn"
                        onClick={() => onOpenSubjectHistory(subject)}
                        aria-label={`History for ${subject.code}`}
                        className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#5C6152] dark:text-[#A5AE98] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onQuickLogSubject(subject, 'present')}
                      aria-label={`Mark ${subject.code} Present`}
                      className="h-8 px-2.5 rounded-full inline-flex items-center justify-center gap-1 text-[11px] font-semibold bg-white dark:bg-[#1E251A] text-[#3F4F24] dark:text-[#A8D16D] border border-black/[0.08] dark:border-white/[0.12] hover:border-[#3F4F24]/50 cursor-pointer active:scale-[0.96] transition-transform"
                    >
                      <Check className="w-3 h-3" aria-hidden="true" />
                      <span className="sm:hidden">P</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickLogSubject(subject, 'absent')}
                      aria-label={`Mark ${subject.code} Absent`}
                      className="h-8 px-2.5 rounded-full inline-flex items-center justify-center gap-1 text-[11px] font-semibold bg-white dark:bg-[#1E251A] text-[#AE422B] dark:text-[#F09A8C] border border-black/[0.08] dark:border-white/[0.12] hover:border-[#AE422B]/50 cursor-pointer active:scale-[0.96] transition-transform"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                      <span className="sm:hidden">A</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
            {filteredSubjects.map((subject, idx) => (
              <motion.div
                key={subject.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.28,
                  delay: Math.min(idx * 0.03, 0.24),
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="h-full"
              >
                <SubjectCard
                  subject={subject}
                  stats={subjectSummary.subjectStatsMap[subject.id]}
                  isFirstCard={idx === 0}
                  isInspected={inspectedSubjectId === subject.id}
                  isPreSemester={isBeforeSemesterStart}
                  recoveryInfo={recoveryMap[subject.id] || null}
                  hasUndoHistory={Boolean(subjectHasLogsMap[subject.id])}
                  onInspect3D={handleInspectSubject}
                  onOpenHistory={onOpenSubjectHistory}
                  onQuickLog={onQuickLogSubject}
                  onUndoLast={onUndoSubjectLog}
                />
              </motion.div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
