import { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Flame,
  AlertCircle,
  CalendarClock,
  PlusCircle,
  BookOpen,
  Trash2,
  CheckCircle2,
  ShieldAlert,
  CalendarDays,
  Sparkles,
} from 'lucide-react';
import AttendanceOrbCanvas from '../three/AttendanceOrbCanvas';
import SubjectCard from './SubjectCard';
import AlertsBanner from './AlertsBanner';
import StatusPillGroup from '../ui/StatusPill';
import {
  diffDaysLocal,
  formatPrettyDate,
  getDayShort,
  getHolidayForDate,
  getTodayLocal,
} from '../../utils/dateUtils';
import { getEntryWeight, STATUS_COLORS } from '../../utils/attendanceMath';

export default function DashboardView({
  state,
  subjectSummary,
  streak,
  riskAlerts,
  unmarkedClasses,
  orbPulseKey = 0,
  onLogScheduledClass,
  onQuickLogSubject,
  onDeleteExtraLog,
  onResolveUnmarked,
  onResolveAllUnmarkedPresent,
  onOpenExtraModal,
  onJumpToCalendarDate,
}) {
  const [inspectedSubjectId, setInspectedSubjectId] = useState(null);
  const orbSectionRef = useRef(null);

  const todayIso = getTodayLocal();
  const todayDay = getDayShort(todayIso);
  const semStart = state.profile?.semesterStart || '';
  const semEnd = state.profile?.semesterEnd || '';
  const isBeforeSemesterStart = Boolean(semStart && todayIso < semStart);
  const isAfterSemesterEnd = Boolean(semEnd && todayIso > semEnd);
  const isActiveSemesterDay = !isBeforeSemesterStart && !isAfterSemesterEnd;
  const todayHoliday = getHolidayForDate(todayIso, state.holidays || []);
  const daysUntilSemesterStart = isBeforeSemesterStart ? diffDaysLocal(todayIso, semStart) : 0;

  const slotMap = Object.fromEntries(state.timeSlots.map((s, idx) => [s.id, { ...s, idx }]));
  const subjectMap = Object.fromEntries(state.subjects.map((s) => [s.id, s]));

  const todaySchedule =
    isActiveSemesterDay && !todayHoliday
      ? [...(state.timetable[todayDay] || [])].sort((a, b) => {
          const idxA = slotMap[a.slotId]?.idx ?? 99;
          const idxB = slotMap[b.slotId]?.idx ?? 99;
          return idxA - idxB;
        })
      : [];

  const todayLogs = state.logs[todayIso] || [];
  const todayExtraLogs = todayLogs.filter((l) => l.isExtra);

  const findTodayLogForEntry = (ttEntry) =>
    todayLogs.find(
      (l) =>
        !l.isExtra &&
        (l.timetableEntryId === ttEntry.id ||
          (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId))
    );

  // Build satellites array for the 3D Astrolabe
  const satellites = useMemo(
    () =>
      state.subjects.map((sub) => {
        const st = subjectSummary.subjectStatsMap[sub.id];
        return {
          id: sub.id,
          code: sub.code,
          name: sub.name,
          status: st?.status || 'unlogged',
          percentage: st?.percentage ?? null,
        };
      }),
    [state.subjects, subjectSummary.subjectStatsMap]
  );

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
    : `Target ≥ ${targetPct}% per subject`;

  const handleInspectSubject = (subId) => {
    setInspectedSubjectId((curr) => (curr === subId ? null : subId));
    orbSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const summaryMeta = STATUS_COLORS[subjectSummary.status] || STATUS_COLORS.unlogged;

  return (
    <div className="space-y-6">
      {/* Proactive Risk Alerts & Unmarked Class Banner */}
      <AlertsBanner
        riskAlerts={riskAlerts}
        unmarkedClasses={unmarkedClasses}
        onResolveUnmarked={onResolveUnmarked}
        onResolveAllUnmarkedPresent={onResolveAllUnmarkedPresent}
      />

      {/* Hero Row: Interactive 3D Subject Astrolabe + Strictly Subject-Wise KPIs */}
      <div ref={orbSectionRef} className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="lg:col-span-7 editorial-card-elevated rounded-3xl p-4 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="w-full sm:w-[58%] shrink-0">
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
                onSelectSubject={setInspectedSubjectId}
              />
            </div>

            <div className="flex-1 w-full space-y-3.5">
              <div>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${summaryMeta.badgeBg}`}
                >
                  <span>
                    {subjectSummary.dangerCount > 0
                      ? 'Eligibility At Risk'
                      : subjectSummary.borderlineCount > 0
                      ? 'Borderline Margin'
                      : subjectSummary.trackedCount > 0
                      ? 'All Subjects Eligible'
                      : 'Ready to Track'}
                  </span>
                </span>
                <h2 className="font-display text-2xl font-semibold text-[#1F2418] mt-2">
                  {subjectSummary.trackedCount === 0
                    ? 'Start Logging Classes'
                    : subjectSummary.dangerCount === 0
                    ? 'Every Course ≥ 75%'
                    : `${subjectSummary.dangerCount} Course${
                        subjectSummary.dangerCount > 1 ? 's' : ''
                      } Below ${targetPct}%`}
                </h2>
                <p className="text-xs text-[#5C6152] mt-1">
                  Exam eligibility requires{' '}
                  <strong className="text-[#1F2418]">≥ {targetPct}% in every subject</strong>{' '}
                  individually.
                </p>
              </div>

              {/* Strictly Subject-Wise KPI Pair: Eligible Subjects & Danger Zone Count */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-2xl bg-[#F4EFE6]/90 border border-[#E4DAC7]">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-medium text-[#5C6152]">
                      Eligible Subjects
                    </span>
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#4F5D2F]" />
                  </div>
                  <p className="font-mono-num text-xl font-semibold text-[#3A4620] mt-1">
                    {subjectSummary.safeCount}{' '}
                    <span className="text-xs font-normal text-[#5C6152]">
                      / {subjectSummary.trackedCount} ≥ {targetPct}%
                    </span>
                  </p>
                </div>

                <div
                  className={`p-3 rounded-2xl border ${
                    subjectSummary.dangerCount > 0
                      ? 'bg-[#B8543B]/12 border-[#B8543B]/35'
                      : 'bg-[#F4EFE6]/90 border-[#E4DAC7]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[11px] font-medium ${
                        subjectSummary.dangerCount > 0 ? 'text-[#8E3B27]' : 'text-[#5C6152]'
                      }`}
                    >
                      Danger Zone
                    </span>
                    <ShieldAlert
                      className={`w-3.5 h-3.5 ${
                        subjectSummary.dangerCount > 0 ? 'text-[#B8543B]' : 'text-[#8E9B6E]'
                      }`}
                    />
                  </div>
                  <p
                    className={`font-mono-num text-xl font-semibold mt-1 ${
                      subjectSummary.dangerCount > 0 ? 'text-[#B8543B]' : 'text-[#3A4620]'
                    }`}
                  >
                    {subjectSummary.dangerCount}{' '}
                    <span className="text-xs font-normal text-[#5C6152]">
                      {subjectSummary.dangerCount === 1 ? 'course' : 'courses'}
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Right Analytics Column: Streak + Most Critical Subject Spotlight */}
        <div className="lg:col-span-5 grid grid-cols-2 lg:flex lg:flex-col gap-3 sm:gap-5">
          {/* Attendance Streak Widget */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className="col-span-2 editorial-card rounded-3xl p-4 sm:p-5 flex items-center justify-between gap-4"
          >
            <div>
              <p className="text-[11px] uppercase tracking-[0.15em] text-[#5C6152] font-semibold">
                Attendance Streak
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="font-mono-num text-3xl font-semibold text-[#1F2418]">
                  {streak}
                </span>
                <span className="text-sm text-[#5C6152]">
                  {streak === 1 ? 'active day' : 'active days'}
                </span>
              </div>
              <p className="text-xs text-[#5C6152] mt-1">
                Consecutive logged days with zero absences
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-[#4F5D2F]/12 border border-[#4F5D2F]/20 flex items-center justify-center text-[#4F5D2F] shrink-0">
              <Flame className="w-6 h-6" />
            </div>
          </motion.div>

          {/* Most Critical Subject Spotlight */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="col-span-2 editorial-card rounded-3xl p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase tracking-[0.15em] text-[#5C6152] font-semibold">
                Most Critical Subject
              </span>
              <AlertCircle
                className="w-4 h-4"
                style={{
                  color: lowest ? STATUS_COLORS[lowest.stats.status]?.hex : '#8E9B6E',
                }}
              />
            </div>

            {lowest ? (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono-num text-[11px] font-semibold text-[#4F5D2F]">
                      {lowest.subject.code}
                    </span>
                    <h3 className="font-display text-lg font-semibold text-[#1F2418] truncate">
                      {lowest.subject.name}
                    </h3>
                  </div>
                  <span
                    className="font-mono-num text-2xl font-semibold shrink-0"
                    style={{ color: STATUS_COLORS[lowest.stats.status]?.hex }}
                  >
                    {lowest.stats.percentage.toFixed(1)}%
                  </span>
                </div>
                <p className="text-xs text-[#5C6152]">
                  {lowest.stats.percentage + 1e-9 < targetPct
                    ? `Attend the next ${lowest.stats.mustAttendSessions} ${
                        lowest.subject.type === 'Lab' ? 'lab' : 'class'
                      }${lowest.stats.mustAttendSessions > 1 ? 'es' : ''} in a row to reach ${targetPct}%.`
                    : lowest.stats.safeSkipsSessions === 0
                    ? "Right on the margin — don't skip the next session."
                    : `Buffer of ${lowest.stats.safeSkipsSessions} safe skip${
                        lowest.stats.safeSkipsSessions > 1 ? 's' : ''
                      } remaining.`}
                </p>
              </div>
            ) : (
              <p className="text-xs text-[#5C6152]">
                No logged hours yet. Once classes are marked, your tightest subject appears here.
              </p>
            )}
          </motion.div>
        </div>
      </div>

      {/* Today's Interactive Schedule */}
      <section className="editorial-card rounded-3xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-[#4F5D2F]/12 text-[#4F5D2F] shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-semibold text-[#1F2418]">
                Today’s Interactive Schedule
              </h2>
              <p className="text-xs text-[#5C6152] font-mono-num">
                {formatPrettyDate(todayIso, true)} ·{' '}
                {isBeforeSemesterStart
                  ? `Starts ${formatPrettyDate(semStart, true)}`
                  : isAfterSemesterEnd
                  ? `Completed ${formatPrettyDate(semEnd, true)}`
                  : todayHoliday
                  ? `Holiday · ${todayHoliday.label}`
                  : `${todaySchedule.length} scheduled ${
                      todaySchedule.length === 1 ? 'block' : 'blocks'
                    }`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenExtraModal}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-full bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] shadow-xs cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Extra / Makeup Class</span>
          </button>
        </div>

        {isBeforeSemesterStart ? (
          <div className="p-5 sm:p-6 rounded-2xl bg-[#4F5D2F]/8 border border-[#4F5D2F]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-[#4F5D2F]/12 text-[#4F5D2F] shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#1F2418]">
                  Semester begins on {formatPrettyDate(semStart, true)} — in{' '}
                  <span className="font-mono-num text-[#4F5D2F]">
                    {daysUntilSemesterStart} day{daysUntilSemesterStart === 1 ? '' : 's'}
                  </span>
                  .
                </p>
                <p className="text-xs text-[#5C6152]">
                  Previewing full semester schedule. Regular classes will appear here automatically once the semester opens.
                </p>
              </div>
            </div>
            {onJumpToCalendarDate && (
              <button
                type="button"
                onClick={() => onJumpToCalendarDate(semStart)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[#FAF7F0] border border-[#4F5D2F]/35 text-xs font-semibold text-[#3A4620] hover:bg-[#4F5D2F] hover:text-[#FAF7F0] transition-colors shrink-0 cursor-pointer"
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Jump to {formatPrettyDate(semStart)}</span>
              </button>
            )}
          </div>
        ) : isAfterSemesterEnd ? (
          <div className="p-5 sm:p-6 rounded-2xl bg-[#8E9B6E]/12 border border-[#8E9B6E]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#1F2418]">
                Semester completed on {formatPrettyDate(semEnd, true)}.
              </p>
              <p className="text-xs text-[#5C6152]">
                Regular schedule has wrapped up. You can still review or edit past attendance logs in Calendar History.
              </p>
            </div>
            {onJumpToCalendarDate && (
              <button
                type="button"
                onClick={() => onJumpToCalendarDate(semEnd)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-semibold text-[#3A4620] hover:border-[#4F5D2F] shrink-0 cursor-pointer"
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Open Calendar History</span>
              </button>
            )}
          </div>
        ) : todayHoliday && todayExtraLogs.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#8E9B6E]/12 border border-dashed border-[#8E9B6E]/45 text-center space-y-2">
            <p className="text-sm font-medium text-[#3A4620]">
              Holiday: {todayHoliday.label} — no regular classes counted today.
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
          <div className="space-y-2.5">
            {todaySchedule.map((ttEntry) => {
              const sub = subjectMap[ttEntry.subjectId];
              if (!sub) return null;
              const slot = slotMap[ttEntry.slotId];
              const existingLog = findTodayLogForEntry(ttEntry);
              const weight = getEntryWeight(ttEntry, sub);

              return (
                <div
                  key={ttEntry.id}
                  className="p-3.5 sm:p-4 rounded-2xl bg-[#F4EFE6]/75 border border-[#E4DAC7] flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <div className="px-2.5 py-1.5 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-center shrink-0">
                      <p className="font-mono-num text-[11px] font-semibold text-[#3A4620]">
                        {slot?.startTime || '—'}
                      </p>
                      <p className="font-mono-num text-[10px] text-[#5C6152]">
                        {weight}h block
                      </p>
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-num text-[11px] font-semibold text-[#4F5D2F]">
                          {sub.code}
                        </span>
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#FAF7F0] border border-[#E4DAC7] text-[#5C6152]">
                          {sub.type}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#1F2418] leading-snug mt-0.5 break-words">
                        {sub.name}
                      </p>
                    </div>
                  </div>

                  <StatusPillGroup
                    currentStatus={existingLog?.status || null}
                    onSelect={(newStatus) =>
                      onLogScheduledClass(todayIso, ttEntry, sub, weight, newStatus)
                    }
                  />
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

      {/* Subject-wise Tactile 3D Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#4F5D2F]" />
            <h2 className="font-display text-xl font-semibold text-[#1F2418]">
              Course Attendance & {targetPct}% Eligibility
            </h2>
          </div>
          <span className="text-xs text-[#5C6152] font-mono-num">
            {state.subjects.length} courses
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {state.subjects.map((subject) => (
            <SubjectCard
              key={subject.id}
              subject={subject}
              stats={subjectSummary.subjectStatsMap[subject.id]}
              isInspected={inspectedSubjectId === subject.id}
              onInspect3D={handleInspectSubject}
              onQuickLog={onQuickLogSubject}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
