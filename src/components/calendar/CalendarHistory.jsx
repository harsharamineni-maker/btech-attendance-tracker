import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  PlusCircle,
  Trash2,
  BarChart3,
  CheckCircle2,
  ShieldAlert,
  Palmtree,
  Sparkles,
  ArrowRight,
  CheckCheck,
} from 'lucide-react';
import {
  diffDaysLocal,
  formatLocalDate,
  formatMonthYear,
  formatPrettyDate,
  getNonTeachingEntryForDate,
  getTodayIst,
  isNonTeachingDate,
  isWithinSemester,
  parseLocalDate,
} from '../../utils/dateUtils';
import {
  findUpcomingBridgeDays,
  getEffectiveDayInfo,
  getMergedTimeRange,
  getSlotSpanCount,
  mergeHolidayLists,
} from '../../utils/scheduleEngine';
import {
  getDayLogSummary,
  getEntryWeight,
  projectRecoveryDate,
  STATUS_COLORS,
} from '../../utils/attendanceMath';
import { stripTrailingTypeSuffix } from '../../utils/formatters';
import StatusPillGroup from '../ui/StatusPill';
import ComponentTypeBadge from '../ui/ComponentTypeBadge';
import { VernierGauge } from '../ui/Instruments';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function CalendarHistory({
  state,
  subjectSummary,
  streak,
  initialFocusDate = null,
  onLogScheduledClass,
  onDeleteExtraLog,
  onOpenExtraModalForDate,
  onToggleHoliday,
  onSetDayOverride = null,
  onTestDateInWhatIf = null,
}) {
  const todayIso = getTodayIst();
  const semStart = state.profile?.semesterStart || '';
  const semEnd = state.profile?.semesterEnd || '';
  const focusDateIso =
    typeof initialFocusDate === 'string'
      ? initialFocusDate
      : initialFocusDate?.date || null;

  const defaultAnchorIso = useMemo(() => {
    if (focusDateIso) return focusDateIso;
    if (semStart && todayIso < semStart) return semStart;
    if (semEnd && todayIso > semEnd) return semEnd;
    return todayIso;
  }, [focusDateIso, semStart, semEnd, todayIso]);

  const [selectedDate, setSelectedDate] = useState(defaultAnchorIso);

  const initialAnchorDate = parseLocalDate(defaultAnchorIso);
  const [viewYear, setViewYear] = useState(initialAnchorDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialAnchorDate.getMonth());

  useEffect(() => {
    if (!focusDateIso) return;
    const dt = parseLocalDate(focusDateIso);
    setSelectedDate(focusDateIso);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
    if (typeof initialFocusDate === 'object' && initialFocusDate?.scrollInspector) {
      const t = window.setTimeout(() => {
        document
          .querySelector('[data-tour="calendar-day-inspector"]')
          ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 140);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [initialFocusDate, focusDateIso]);

  const subjectMap = useMemo(
    () => Object.fromEntries(state.subjects.map((s) => [s.id, s])),
    [state.subjects]
  );
  const slotMap = useMemo(
    () => Object.fromEntries(state.timeSlots.map((s, idx) => [s.id, { ...s, idx }])),
    [state.timeSlots]
  );

  // Semester Runway Ribbon telemetry (percent elapsed, holiday ticks, today marker, working days remaining)
  const semesterRunway = useMemo(() => {
    if (!semStart || !semEnd || semEnd <= semStart) return null;
    const totalDays = Math.max(1, diffDaysLocal(semStart, semEnd));
    const elapsedRaw = diffDaysLocal(semStart, todayIso);
    const pctElapsed = Math.min(100, Math.max(0, (elapsedRaw / totalDays) * 100));
    const isPreSem = todayIso < semStart;
    const isPostSem = todayIso > semEnd;

    const allNonTeaching = mergeHolidayLists(state.holidays || [], state.holidayRanges || []);
    const holidayTicks = allNonTeaching
      .map((h) => {
        const s = h?.startDate || h?.date;
        if (!s) return null;
        const e = h?.endDate || s;
        if (e < semStart || s > semEnd) return null;
        const clampedStart = s < semStart ? semStart : s;
        const clampedEnd = e > semEnd ? semEnd : e;
        const startPct = Math.min(100, Math.max(0, (diffDaysLocal(semStart, clampedStart) / totalDays) * 100));
        const endPct = Math.min(100, Math.max(startPct, (diffDaysLocal(semStart, clampedEnd) / totalDays) * 100));
        return {
          key: `${s}_${e}_${h.label || ''}`,
          startDate: clampedStart,
          endDate: clampedEnd,
          label: h.label || 'Holiday',
          category: h.category,
          leftPct: startPct,
          widthPct: endPct - startPct,
        };
      })
      .filter(Boolean);

    // Count remaining scheduled working days (excl. Sundays, holidays & holidayRanges/exam breaks)
    let remainingWorkingDays = 0;
    const startCursor = isPreSem ? semStart : todayIso;
    if (!isPostSem) {
      const cursor = parseLocalDate(startCursor);
      const endDt = parseLocalDate(semEnd);
      let guard = 0;
      while (cursor <= endDt && guard < 240) {
        const iso = formatLocalDate(cursor);
        const dayOfWeek = cursor.getDay();
        const isNonTeaching = isNonTeachingDate(iso, state.holidays || [], state.holidayRanges || []);
        const hasOverride = Boolean(state.dayOverrides?.[iso]);
        if (!isNonTeaching && (dayOfWeek !== 0 || hasOverride)) {
          remainingWorkingDays += 1;
        }
        cursor.setDate(cursor.getDate() + 1);
        guard += 1;
      }
    }

    return {
      totalDays,
      pctElapsed,
      isPreSem,
      isPostSem,
      holidayTicks,
      remainingWorkingDays,
      daysUntilStart: isPreSem ? diffDaysLocal(todayIso, semStart) : 0,
    };
  }, [semStart, semEnd, todayIso, state.holidays, state.holidayRanges, state.dayOverrides]);

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;

    const cells = [];
    for (let i = 0; i < startOffset; i += 1) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dt = new Date(viewYear, viewMonth, day);
      cells.push({
        day,
        iso: formatLocalDate(dt),
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectedDayInfo = useMemo(
    () => getEffectiveDayInfo(selectedDate, state),
    [selectedDate, state]
  );
  const selectedDateObj = useMemo(() => parseLocalDate(selectedDate), [selectedDate]);
  const selectedDayNum = String(selectedDateObj.getDate()).padStart(2, '0');
  const selectedDayName = selectedDayInfo.effectiveWeekday;
  const selectedFullWeekday = selectedDateObj.toLocaleDateString('en-US', { weekday: 'long' });
  const selectedMonthYear = formatMonthYear(selectedDateObj.getFullYear(), selectedDateObj.getMonth());
  const selectedInSemester = isWithinSemester(selectedDate, state.profile);
  const selectedHoliday = selectedDayInfo.holiday;
  const selectedOverride = selectedDayInfo.override;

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
        maxLookaheadDays: 60,
      }),
    [todayIso, semStart, semEnd, state.holidays, state.holidayRanges, state.dayOverrides, state.timetable, state.timeSlots]
  );

  const bridgeByDate = useMemo(
    () => Object.fromEntries(upcomingBridgeDays.map((b) => [b.date, b])),
    [upcomingBridgeDays]
  );
  const selectedBridge = bridgeByDate[selectedDate] || null;

  const scheduledForSelected = useMemo(() => {
    if (!selectedDayInfo.slots || selectedDayInfo.slots.length === 0) return [];
    return [...selectedDayInfo.slots].sort(
      (a, b) => (slotMap[a.slotId]?.idx ?? 99) - (slotMap[b.slotId]?.idx ?? 99)
    );
  }, [selectedDayInfo.slots, slotMap]);

  const logsForSelected = state.logs[selectedDate] || [];
  const extraLogsForSelected = logsForSelected.filter((l) => l.isExtra);

  const findLog = (ttEntry) =>
    logsForSelected.find(
      (l) =>
        !l.isExtra &&
        (l.timetableEntryId === ttEntry.id ||
          (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId))
    );

  const targetPct = Number(state.profile.targetPercentage) || 75;

  const tourCalendarDayIso = useMemo(() => {
    let firstInSem = null;
    for (const cell of calendarCells) {
      if (!cell) continue;
      if (!isWithinSemester(cell.iso, state.profile)) continue;
      if (!firstInSem) firstInSem = cell.iso;
      const info = getEffectiveDayInfo(cell.iso, state);
      if (!info.holiday && info.slots && info.slots.length > 0) {
        return cell.iso;
      }
    }
    return firstInSem;
  }, [calendarCells, state]);

  const unloggedScheduledCount = scheduledForSelected.filter((e) => !findLog(e)).length;

  const handleMarkSelectedAllPresent = () => {
    if (!selectedInSemester || selectedHoliday) return;
    scheduledForSelected.forEach((ttEntry) => {
      const existing = findLog(ttEntry);
      if (existing) return;
      const sub = subjectMap[ttEntry.subjectId];
      if (!sub) return;
      const weight = getEntryWeight(ttEntry, sub);
      onLogScheduledClass(selectedDate, ttEntry, sub, weight, 'present');
    });
  };

  const dayModeBadge = selectedHoliday
    ? {
        label: selectedHoliday.category === 'exam_break' ? 'Exam Break' : 'Holiday',
        tone: 'bg-[#E2A84B]/18 text-[#F2C97D] border-[#E2A84B]/35',
      }
    : selectedOverride
    ? {
        label: `Working Day · Follows ${selectedOverride.followDay}`,
        tone: 'bg-[#E2A84B]/18 text-[#F2C97D] border-[#E2A84B]/35',
      }
    : !selectedInSemester
    ? {
        label: 'Outside Semester',
        tone: 'bg-white/[0.08] text-[#C5CCC0] border-white/[0.14]',
      }
    : {
        label: `Regular ${selectedDayName} Schedule`,
        tone: 'bg-[#A8D16D]/16 text-[#C8E89A] border-[#A8D16D]/30',
      };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Obsidian Semester Runway Ribbon */}
      {semesterRunway && (
        <section
          aria-label="Semester progress runway"
          className="hero-obsidian-stage rounded-[20px] px-4 sm:px-6 py-4 overflow-hidden"
        >
          <span className="instrument-reticle" aria-hidden="true" />
          <div className="relative z-10 flex flex-col md:flex-row md:items-center gap-4">
            <div className="shrink-0 space-y-0.5 md:w-[210px]">
              <p className="text-[11px] font-medium text-[#A9B49D]">
                {state.profile?.semesterLabel || 'Active Semester'}
              </p>
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className="font-display text-2xl font-medium tracking-[-0.03em] text-[#FAF7F0]">
                  {semesterRunway.isPreSem
                    ? `T-${semesterRunway.daysUntilStart}d`
                    : `${semesterRunway.pctElapsed.toFixed(0)}%`}
                </span>
                <span className="text-xs text-[#A9B49D]">
                  {semesterRunway.isPreSem
                    ? 'until Day 1'
                    : semesterRunway.isPostSem
                    ? 'completed'
                    : 'elapsed'}
                </span>
              </div>
            </div>

            {/* Precision Timeline Track */}
            <div className="flex-1 min-w-0 space-y-2">
              <div className="relative h-2.5 w-full rounded-full bg-white/[0.10] shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]">
                {/* Progress fill */}
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#5F7A33] to-[#A8D16D] transition-[width] duration-300"
                  style={{ width: `${semesterRunway.pctElapsed}%` }}
                />

                {/* Holiday / Exam Break ticks (single-day notches & range spans) */}
                {semesterRunway.holidayTicks.map((tick) => {
                  const isSpan = tick.widthPct > 0.6;
                  const titleText = `${tick.category === 'exam_break' ? 'Exam Break' : 'Holiday'}: ${tick.label} (${formatPrettyDate(tick.startDate)}${tick.endDate !== tick.startDate ? ` – ${formatPrettyDate(tick.endDate)}` : ''})`;
                  return (
                    <span
                      key={tick.key}
                      title={titleText}
                      className={`absolute -top-[2px] -bottom-[2px] rounded-full ${
                        tick.category === 'exam_break'
                          ? 'bg-[#E57A6E]/90 shadow-[0_0_6px_rgba(229,122,110,0.65)]'
                          : 'bg-[#E2A84B]/90 shadow-[0_0_6px_rgba(226,168,75,0.55)]'
                      } ${isSpan ? '' : 'w-[3px] -translate-x-1/2'}`}
                      style={
                        isSpan
                          ? { left: `${tick.leftPct}%`, width: `${tick.widthPct}%` }
                          : { left: `${tick.leftPct}%` }
                      }
                    />
                  );
                })}

                {/* Glowing Today Marker Pin */}
                {!semesterRunway.isPreSem && !semesterRunway.isPostSem && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#FAF7F0] border-2 border-[#3F5E24] shadow-[0_0_10px_rgba(168,209,109,0.85)]"
                    style={{ left: `${semesterRunway.pctElapsed}%` }}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono-num text-[#A9B49D]">
                <span>{formatPrettyDate(semStart)}</span>
                <span className="text-[#C8E89A]">
                  {semesterRunway.isPostSem
                    ? 'Term ended'
                    : `${semesterRunway.remainingWorkingDays} working days left`}
                </span>
                <span>{formatPrettyDate(semEnd)}</span>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Editorial Heatmap Month Grid */}
        <div className="lg:col-span-7 glass-liquid-card rounded-[24px] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl sm:text-[1.9rem] font-medium tracking-[-0.03em] text-[#161A11] dark:text-[#FAF7F0] leading-none">
                {formatMonthYear(viewYear, viewMonth)}
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={prevMonth}
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-[#F4F0E8] dark:bg-white/[0.06] border border-[#161A11]/[0.08] dark:border-white/[0.12] hover:border-[#3F4F24]/50 text-[#161A11] dark:text-[#FAF7F0] cursor-pointer active:scale-[0.96] transition-[transform,border-color]"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const anchor = semStart && todayIso < semStart ? semStart : todayIso;
                  const dt = parseLocalDate(anchor);
                  setViewYear(dt.getFullYear());
                  setViewMonth(dt.getMonth());
                  setSelectedDate(anchor);
                }}
                className="h-9 px-3 rounded-xl bg-[#F4F0E8] dark:bg-white/[0.06] border border-[#161A11]/[0.08] dark:border-white/[0.12] text-xs font-semibold text-[#3F4F24] dark:text-[#A8D16D] hover:border-[#3F4F24]/50 cursor-pointer active:scale-[0.97] transition-[transform,border-color]"
              >
                {semStart && todayIso < semStart ? 'Sem Start' : 'Today'}
              </button>
              <button
                type="button"
                onClick={nextMonth}
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-[#F4F0E8] dark:bg-white/[0.06] border border-[#161A11]/[0.08] dark:border-white/[0.12] hover:border-[#3F4F24]/50 text-[#161A11] dark:text-[#FAF7F0] cursor-pointer active:scale-[0.96] transition-[transform,border-color]"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-[#5C6152] dark:text-[#9CA690] py-1"
              >
                {wd}
              </div>
            ))}

            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty_${idx}`} className="min-h-[46px] sm:h-14" />;
              }
              const summary = getDayLogSummary(state.logs[cell.iso]);
              const isSelected = selectedDate === cell.iso;
              const isToday = todayIso === cell.iso;
              const inSemester = isWithinSemester(cell.iso, state.profile);
              const isBoundary = cell.iso === semStart || cell.iso === semEnd;
              const holiday = getNonTeachingEntryForDate(cell.iso, state.holidays || [], state.holidayRanges || []);
              const isExamBreak = holiday?.category === 'exam_break';
              const dayOverride = state.dayOverrides?.[cell.iso] || null;
              const bridge = bridgeByDate[cell.iso] || null;
              const hasSavedLogs = Boolean(summary);

              // Proportional signature bar counts along bottom edge of logged day
              const pCount = (summary?.present || 0) + (summary?.od || 0);
              const aCount = summary?.absent || 0;
              const cCount = summary?.cancelled || 0;
              const segTotal = Math.max(1, pCount + aCount + cCount);

              return (
                <button
                  key={cell.iso}
                  type="button"
                  data-tour={cell.iso === tourCalendarDayIso ? 'calendar-active-day' : undefined}
                  data-bridge-date={bridge ? cell.iso : undefined}
                  onClick={() => setSelectedDate(cell.iso)}
                  title={
                    bridge
                      ? `Bridge Day: Skip for a ${bridge.label}${bridge.holidayLabel ? ` (incl. ${bridge.holidayLabel})` : ''}`
                      : dayOverride
                      ? `Working Day · Follows ${dayOverride.followDay} (${dayOverride.label})`
                      : holiday
                      ? holiday.category === 'exam_break'
                        ? `Exam Break: ${holiday.label}`
                        : `Holiday: ${holiday.label}`
                      : cell.iso === semStart
                      ? 'Semester Start Date'
                      : cell.iso === semEnd
                      ? 'Semester End Date'
                      : undefined
                  }
                  className={`relative min-h-[46px] sm:h-14 rounded-xl border flex flex-col items-center justify-between pt-2 pb-1.5 px-1 overflow-hidden transition-[background-color,border-color,color,transform] duration-150 cursor-pointer active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24] dark:focus-visible:ring-[#A8D16D] ${
                    isSelected
                      ? 'bg-[#131910] dark:bg-[#FAF7F0] text-[#FAF7F0] dark:text-[#131910] border-[#131910] dark:border-[#FAF7F0] shadow-[0_6px_16px_-6px_rgba(19,25,16,0.45)]'
                      : isExamBreak
                      ? 'cal-holiday-hatch bg-[#FFF1EF] dark:bg-[#2A1916] text-[#8E3B27] dark:text-[#F4A698] border-[#AE422B]/40 hover:border-[#AE422B]'
                      : holiday
                      ? 'cal-holiday-hatch bg-[#FFF9F0] dark:bg-[#231D12] text-[#7A5114] dark:text-[#F2C97D] border-[#C98A2E]/40 hover:border-[#C98A2E]'
                      : dayOverride && inSemester
                      ? 'bg-[#B5741A]/[0.09] text-[#161A11] dark:text-[#FAF7F0] border-[#B5741A]/50 hover:border-[#B5741A]'
                      : bridge
                      ? 'bg-[#FF5A26]/[0.06] text-[#161A11] dark:text-[#FAF7F0] border-[#FF5A26]/40 hover:border-[#FF5A26]'
                      : isBoundary
                      ? 'bg-[#3F5E24]/10 text-[#161A11] dark:text-[#FAF7F0] border-[#3F5E24]/55'
                      : isToday
                      ? 'bg-white dark:bg-[#192115] text-[#161A11] dark:text-[#FAF7F0] border-[#3F5E24] ring-1 ring-[#3F5E24]/40 dark:ring-[#A8D16D]/50'
                      : !inSemester && !hasSavedLogs
                      ? 'bg-[#F4F0E8]/35 dark:bg-white/[0.015] text-[#8A8D80] dark:text-[#66705D] border-[#161A11]/[0.04] dark:border-white/[0.04] opacity-65 hover:opacity-95'
                      : 'bg-[#F4F0E8]/75 dark:bg-white/[0.04] text-[#161A11] dark:text-[#FAF7F0] border-[#161A11]/[0.06] dark:border-white/[0.08] hover:border-[#3F5E24]/45 dark:hover:border-[#A8D16D]/45'
                  }`}
                >
                  {/* Working-Saturday Amber Corner Notch */}
                  {dayOverride && inSemester && (
                    <span
                      className={`absolute top-0.5 right-1 text-[8px] font-mono-num font-bold leading-none ${
                        isSelected ? 'text-[#E2A84B] dark:text-[#8E5B12]' : 'text-[#8E5B12] dark:text-[#F2C97D]'
                      }`}
                    >
                      →{dayOverride.followDay.slice(0, 2)}
                    </span>
                  )}

                  {/* Bridge-day diamond marker */}
                  {bridge && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-1 left-1 w-1.5 h-1.5 rotate-45 rounded-[1px] ${
                        isSelected ? 'bg-[#FFD479]' : 'bg-[#FF5A26]'
                      }`}
                    />
                  )}

                  <span className="font-mono-num text-xs font-semibold leading-none">
                    {cell.day}
                  </span>

                  {/* Bottom Proportional Attendance Signature Bar */}
                  {summary && pCount + aCount + cCount > 0 ? (
                    <div
                      className="w-full h-[4px] rounded-full flex overflow-hidden gap-[1px]"
                      title={`${summary.present}P · ${summary.od || 0}OD · ${summary.absent}A · ${summary.cancelled}C`}
                    >
                      {pCount > 0 && (
                        <span
                          className={`h-full ${
                            isSelected ? 'bg-[#A8D16D] dark:bg-[#3F5E24]' : 'bg-[#3F5E24] dark:bg-[#8FB359]'
                          }`}
                          style={{ width: `${(pCount / segTotal) * 100}%` }}
                        />
                      )}
                      {aCount > 0 && (
                        <span
                          className="h-full bg-[#AE422B] dark:bg-[#E57A6E]"
                          style={{ width: `${(aCount / segTotal) * 100}%` }}
                        />
                      )}
                      {cCount > 0 && (
                        <span
                          className={`h-full ${
                            isSelected ? 'bg-white/40 dark:bg-black/30' : 'bg-[#64748B]/55'
                          }`}
                          style={{ width: `${(cCount / segTotal) * 100}%` }}
                        />
                      )}
                    </div>
                  ) : holiday ? (
                    <span
                      className={`w-3 h-[3px] rounded-full ${
                        isSelected
                          ? isExamBreak
                            ? 'bg-[#E57A6E]'
                            : 'bg-[#E2A84B]'
                          : isExamBreak
                          ? 'bg-[#AE422B]/85 dark:bg-[#E57A6E]/85'
                          : 'bg-[#C98A2E]/85'
                      }`}
                    />
                  ) : (
                    <span className="h-[4px]" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Crisp Telemetry Legend */}
          <div className="pt-2.5 border-t border-[#161A11]/[0.07] dark:border-white/[0.08] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#5C6152] dark:text-[#9CA690]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-[4px] rounded-full bg-[#3F5E24] dark:bg-[#8FB359]" />
              Present / OD
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-[4px] rounded-full bg-[#AE422B] dark:bg-[#E57A6E]" />
              Absent
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-[4px] rounded-full bg-[#C98A2E]" />
              Holiday / Break
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-[4px] rounded-full bg-[#64748B]/60" />
              Cancelled
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rotate-45 rounded-[1px] bg-[#FF5A26]" />
              Bridge Day
            </span>
            {semStart && semEnd && (
              <span className="inline-flex items-center gap-1.5 font-mono-num text-[10.5px] text-[#3F4F24] dark:text-[#A8D16D] ml-auto">
                Sem: {formatPrettyDate(semStart)} – {formatPrettyDate(semEnd)}
              </span>
            )}
          </div>
        </div>

        {/* Luxury Editorial Day Dossier (Right Panel — sticky on lg+ laptops) */}
        <div
          data-tour="calendar-day-inspector"
          className="lg:col-span-5 lg:sticky lg:top-24 lg:self-start glass-liquid-card rounded-[24px] overflow-hidden flex flex-col justify-between"
        >
          {/* Obsidian Editorial Dossier Header */}
          <div className="hero-obsidian-stage px-5 py-4 space-y-3 border-x-0 border-t-0 rounded-none">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-baseline gap-3 min-w-0">
                <span className="font-display text-5xl font-normal leading-none tracking-[-0.04em] text-[#FAF7F0] tabular-nums">
                  {selectedDayNum}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-medium text-[#FAF7F0] truncate">
                    {selectedFullWeekday}
                  </p>
                  <p className="text-xs text-[#A9B49D] truncate">{selectedMonthYear}</p>
                </div>
              </div>

              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10.5px] font-medium border shrink-0 whitespace-nowrap ${dayModeBadge.tone}`}
              >
                {dayModeBadge.label}
              </span>
            </div>

            {/* Quick Dossier Triggers */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {selectedInSemester && !selectedHoliday && scheduledForSelected.length > 0 && unloggedScheduledCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkSelectedAllPresent}
                  className="hardware-key inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5 text-[#A8D16D]" aria-hidden="true" />
                  <span>Mark All Present</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenExtraModalForDate(selectedDate)}
                className="hardware-key-active hardware-key inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Extra</span>
              </button>

              {onToggleHoliday && (
                <button
                  type="button"
                  onClick={() => onToggleHoliday(selectedDate, selectedHoliday)}
                  className={`hardware-key inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium cursor-pointer ${
                    selectedHoliday ? 'border-[#E2A84B]/55 text-[#F2C97D]' : ''
                  }`}
                >
                  <Palmtree className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {selectedHoliday
                      ? selectedHoliday.category === 'exam_break'
                        ? 'Undo Break'
                        : 'Undo Holiday'
                      : 'Holiday'}
                  </span>
                </button>
              )}

              {onSetDayOverride && selectedInSemester && !selectedHoliday && (
                <select
                  value={selectedOverride?.followDay || ''}
                  onChange={(e) => onSetDayOverride(selectedDate, e.target.value || null)}
                  aria-label="Day-order override"
                  className="hardware-key px-2.5 py-1.5 rounded-full text-[11px] font-medium cursor-pointer"
                >
                  <option value="" className="bg-[#131910] text-[#FAF7F0]">
                    Normal Day
                  </option>
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((wd) => (
                    <option key={wd} value={wd} className="bg-[#131910] text-[#FAF7F0]">
                      Follow {wd}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Dossier Body */}
          <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
            <div className="space-y-3">
              {selectedBridge && (
                <div
                  data-testid="calendar-bridge-callout"
                  className="px-3.5 py-2.5 rounded-2xl border border-[#FF5A26]/35 bg-[#FF5A26]/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <Sparkles className="w-4 h-4 text-[#FF5A26] shrink-0 mt-0.5" aria-hidden="true" />
                    <p className="text-[#161A11] dark:text-[#F2ECE0] leading-snug">
                      <strong>Bridge Day</strong> · Skip{' '}
                      <span className="font-semibold">{formatPrettyDate(selectedBridge.date)}</span>{' '}
                      for a <strong>{selectedBridge.label.toLowerCase()}</strong>
                      {selectedBridge.holidayLabel ? ` (incl. ${selectedBridge.holidayLabel})` : ''}
                    </p>
                  </div>
                  {onTestDateInWhatIf && (
                    <button
                      type="button"
                      data-testid="bridge-test-whatif-btn"
                      onClick={() => onTestDateInWhatIf(selectedBridge.date)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#FF5A26] text-white text-[11px] font-semibold hover:brightness-105 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <span>Test in What-If</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}

              {selectedOverride && (
                <div className="px-3.5 py-2 rounded-xl bg-[#3F5E24]/10 border border-[#3F5E24]/25 text-xs text-[#2E3B18] dark:text-[#C8E89A]">
                  <strong>{selectedOverride.label || `Instruction Day (${selectedOverride.followDay})`}</strong>{' '}
                  — follows your <strong>{selectedOverride.followDay}</strong> timetable.
                </div>
              )}

              {selectedDayInfo.calendarEvents?.length > 0 && (
                <div className="px-3.5 py-2 rounded-xl bg-[#F4F0E8] dark:bg-white/[0.04] border border-[#161A11]/[0.06] dark:border-white/[0.08] text-xs text-[#434A3C] dark:text-[#C5CCC0] space-y-1">
                  {selectedDayInfo.calendarEvents.map((ev) => (
                    <p key={ev.id}>
                      <span className="font-semibold text-[#161A11] dark:text-[#FAF7F0]">{ev.label}</span>
                      {ev.kind ? ` · ${ev.kind.replace('_', ' ')}` : ''}
                    </p>
                  ))}
                </div>
              )}

              {selectedHoliday && (
                <div className="px-3.5 py-2 rounded-xl bg-[#C98A2E]/12 border border-[#C98A2E]/35 text-xs text-[#7A5114] dark:text-[#F2C97D]">
                  <strong>
                    {selectedHoliday.category === 'exam_break' ? 'Exam Break' : 'Holiday'}:{' '}
                    {selectedHoliday.label}
                  </strong>{' '}
                  — regular classes excluded from Conducted, Unmarked, and Remaining counts.
                </div>
              )}

              {!selectedInSemester && (
                <div className="px-3.5 py-2 rounded-xl bg-[#F4F0E8] dark:bg-white/[0.04] border border-[#161A11]/[0.06] dark:border-white/[0.08] text-xs text-[#5C6152] dark:text-[#A5AE98]">
                  Outside active semester ({semStart ? formatPrettyDate(semStart) : '—'} to{' '}
                  {semEnd ? formatPrettyDate(semEnd) : '—'}). Extra logs remain editable.
                </div>
              )}

              {/* Vertical Timeline List of Day's Classes */}
              {scheduledForSelected.length === 0 && extraLogsForSelected.length === 0 ? (
                <div className="p-5 rounded-2xl bg-[#F4F0E8]/75 dark:bg-white/[0.03] border border-dashed border-[#161A11]/12 dark:border-white/12 text-center text-xs text-[#5C6152] dark:text-[#A5AE98]">
                  {selectedHoliday
                    ? `Regular classes paused for ${selectedHoliday.label}. Tap “Add Extra” if a makeup session occurred.`
                    : !selectedInSemester
                    ? 'No regular classes scheduled outside semester dates.'
                    : `No regular classes scheduled on ${selectedDayName}. Tap “Add Extra” to log a makeup session.`}
                </div>
              ) : (
                <div className="space-y-2 max-h-[380px] lg:max-h-none xl:max-h-[520px] overflow-y-auto pr-1">
                  {scheduledForSelected.map((ttEntry, rowIdx) => {
                    const sub = subjectMap[ttEntry.subjectId];
                    if (!sub) return null;
                    const slot = slotMap[ttEntry.slotId];
                    const span = getSlotSpanCount(ttEntry, sub, state.timeSlots);
                    const merged = getMergedTimeRange(slot?.idx ?? -1, span, state.timeSlots, ttEntry);
                    const log = findLog(ttEntry);
                    const weight = getEntryWeight(ttEntry, sub);
                    const status = log?.status || null;
                    const nodeColor =
                      status === 'present'
                        ? 'bg-[#3F5E24] dark:bg-[#8FB359] border-[#3F5E24] dark:border-[#8FB359]'
                        : status === 'absent'
                        ? 'bg-[#AE422B] dark:bg-[#E57A6E] border-[#AE422B] dark:border-[#E57A6E]'
                        : status === 'od'
                        ? 'bg-[#C98A2E] border-[#C98A2E]'
                        : status === 'cancelled'
                        ? 'bg-transparent border-[#64748B]'
                        : 'bg-white dark:bg-[#131811] border-[#161A11]/25 dark:border-white/30';

                    return (
                      <div key={ttEntry.id} className="relative flex items-stretch gap-2.5">
                        <div className="relative flex flex-col items-center w-3 shrink-0 pt-3">
                          {rowIdx > 0 && (
                            <span
                              aria-hidden="true"
                              className="absolute -top-2 h-5 w-px bg-[#161A11]/12 dark:bg-white/14"
                            />
                          )}
                          {rowIdx < scheduledForSelected.length - 1 && (
                            <span
                              aria-hidden="true"
                              className="absolute top-6 -bottom-2 w-px bg-[#161A11]/12 dark:bg-white/14"
                            />
                          )}
                          <span className={`relative z-10 w-2.5 h-2.5 rounded-full border-2 ${nodeColor}`} />
                        </div>

                        <div className="flex-1 min-w-0 p-2.5 rounded-2xl bg-[#F4F0E8]/80 dark:bg-white/[0.04] border border-[#161A11]/[0.06] dark:border-white/[0.08] space-y-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono-num text-[11px] font-semibold text-[#3F4F24] dark:text-[#A8D16D]">
                                {sub.code}
                              </span>
                              <ComponentTypeBadge type={sub.type} weight={weight} compact />
                              <span className="ml-auto text-[10.5px] text-[#5C6152] dark:text-[#9CA690] font-mono-num">
                                {merged.label}
                              </span>
                            </div>
                            <p className="text-xs font-medium text-[#161A11] dark:text-[#FAF7F0] mt-0.5 truncate">
                              {stripTrailingTypeSuffix(sub.name)}
                            </p>
                          </div>

                          <StatusPillGroup
                            compact
                            currentStatus={status}
                            onSelect={(nextStatus) =>
                              onLogScheduledClass(selectedDate, ttEntry, sub, weight, nextStatus)
                            }
                          />
                        </div>
                      </div>
                    );
                  })}

                  {extraLogsForSelected.map((extra) => {
                    const sub = subjectMap[extra.subjectId];
                    return (
                      <div
                        key={extra.id}
                        className="p-3 rounded-2xl bg-[#3F5E24]/10 border border-[#3F5E24]/25 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#161A11] dark:text-[#FAF7F0] truncate">
                            [Extra] {sub?.name || 'Course'} · {extra.weight}h
                          </p>
                          <p className="text-[11px] text-[#5C6152] dark:text-[#A5AE98] font-mono-num uppercase">
                            {extra.status} {extra.label ? `· ${extra.label}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteExtraLog(selectedDate, extra.id)}
                          aria-label="Undo extra log"
                          className="p-1.5 rounded-lg text-[#5C6152] hover:text-[#AE422B] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <p className="text-[11px] text-[#5C6152] dark:text-[#9CA690]">
              Tap an active pill again to undo or clear that class log.
            </p>
          </div>
        </div>
      </div>

      {/* Strictly Subject-Wise Vernier Breakdown */}
      <section className="glass-liquid-card rounded-[24px] overflow-hidden">
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-[#161A11]/[0.07] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#3F4F24] dark:text-[#E3C896]" aria-hidden="true" />
            <h3 className="font-display text-xl font-medium tracking-[-0.02em] text-[#161A11] dark:text-[#FAF7F0]">
              Subject Attendance Breakdown
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-[#3A4620] dark:text-[#C8E89A]">
              <CheckCircle2 className="w-4 h-4 text-[#3F5E24] dark:text-[#8FB359]" aria-hidden="true" />
              Safe (≥{targetPct}%):{' '}
              <strong>
                {subjectSummary.trackedCount === 0 && state.subjects.length > 0
                  ? `0/${state.subjects.length} loaded`
                  : `${subjectSummary.safeCount}/${subjectSummary.trackedCount}`}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#8E3B27] dark:text-[#F09A8C]">
              <ShieldAlert className="w-4 h-4 text-[#AE422B] dark:text-[#E57A6E]" aria-hidden="true" />
              Danger (&lt;{targetPct}%): <strong>{subjectSummary.dangerCount}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#3A4620] dark:text-[#C8E89A]">
              Streak: <strong>{streak}d</strong>
            </span>
          </div>
        </div>

        {/* Column Header Strip */}
        <div className="hidden sm:grid grid-cols-12 gap-3 px-6 py-2 text-[10.5px] font-medium uppercase tracking-wider text-[#5C6152] dark:text-[#9CA690] bg-[#F4F0E8]/55 dark:bg-white/[0.025] border-b border-[#161A11]/[0.06] dark:border-white/[0.06]">
          <span className="col-span-5">Course</span>
          <span className="col-span-5">Progress &amp; {targetPct}% Pin</span>
          <span className="col-span-2 text-right">Hours / %</span>
        </div>

        <div className="divide-y divide-[#161A11]/[0.06] dark:divide-white/[0.06]">
          {state.subjects.map((sub) => {
            const st = subjectSummary.subjectStatsMap[sub.id];
            const pct = st?.percentage;
            const meta = STATUS_COLORS[st?.status || 'unlogged'];

            return (
              <div
                key={sub.id}
                className="px-5 sm:px-6 py-3 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-3 items-center hover:bg-black/[0.015] dark:hover:bg-white/[0.02] transition-colors"
              >
                <div className="sm:col-span-5 flex items-center justify-between sm:justify-start gap-2 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num text-[11px] font-semibold text-[#3F4F24] dark:text-[#A8D16D] shrink-0">
                      {sub.code}
                    </span>
                    <ComponentTypeBadge type={sub.type} compact />
                    <span className="text-xs font-medium text-[#161A11] dark:text-[#FAF7F0] truncate">
                      {stripTrailingTypeSuffix(sub.name)}
                    </span>
                  </div>
                  <div className="flex sm:hidden items-center gap-2 shrink-0 tabular-nums">
                    <span className="text-[11px] text-[#5C6152] dark:text-[#9CA690]">
                      {st.attended}/{st.total}h
                    </span>
                    <span
                      className="font-display font-medium text-sm"
                      style={{ color: meta.hex }}
                    >
                      {pct !== null ? `${pct.toFixed(1)}%` : '—'}
                    </span>
                  </div>
                </div>

                <div className="sm:col-span-5 space-y-1">
                  <VernierGauge
                    value={pct}
                    targetPct={targetPct}
                    status={st?.status || 'unlogged'}
                    size="sm"
                    label={`${sub.code} attendance ${pct !== null ? `${pct.toFixed(1)}%` : 'unlogged'}`}
                  />
                  {st?.total > 0 && pct !== null && pct + 1e-9 < targetPct && (() => {
                    const rec = projectRecoveryDate({
                      subject: sub,
                      currentAttended: st.attended,
                      currentHeld: st.total,
                      targetPct,
                      fromDate: todayIso,
                      semesterStart: semStart,
                      semesterEnd: semEnd,
                      holidays: state.holidays || [],
                      holidayRanges: state.holidayRanges || [],
                      dayOverrides: state.dayOverrides || {},
                      timetable: state.timetable || {},
                      timeSlots: state.timeSlots || [],
                    });
                    if (!rec?.label) return null;
                    return (
                      <p
                        data-testid="calendar-recovery-label"
                        className={`text-[10.5px] font-mono-num ${
                          rec.recoverable
                            ? 'text-[#8E5B12] dark:text-[#E3C896]'
                            : 'text-[#8E3B27] dark:text-[#F09A8C]'
                        }`}
                      >
                        {rec.label}
                      </p>
                    );
                  })()}
                </div>

                <div className="hidden sm:flex sm:col-span-2 items-center justify-end gap-2.5 tabular-nums">
                  <span className="text-[11px] text-[#5C6152] dark:text-[#9CA690]">
                    {st.attended}/{st.total}h
                  </span>
                  <span
                    className="font-display font-medium w-12 text-right text-sm"
                    style={{ color: meta.hex }}
                  >
                    {pct !== null ? `${pct.toFixed(1)}%` : '—'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
