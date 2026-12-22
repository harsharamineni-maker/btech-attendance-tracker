import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Calendar as CalendarIcon,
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
} from 'lucide-react';
import {
  formatLocalDate,
  formatMonthYear,
  formatPrettyDate,
  getHolidayForDate,
  getTodayIst,
  isWithinSemester,
  parseLocalDate,
} from '../../utils/dateUtils';
import {
  findUpcomingBridgeDays,
  getEffectiveDayInfo,
  getMergedTimeRange,
  getSlotSpanCount,
} from '../../utils/scheduleEngine';
import {
  getDayLogSummary,
  getEntryWeight,
  projectRecoveryDate,
  STATUS_COLORS,
} from '../../utils/attendanceMath';
import StatusPillGroup from '../ui/StatusPill';
import ComponentTypeBadge from '../ui/ComponentTypeBadge';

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
  const selectedDayName = selectedDayInfo.effectiveWeekday;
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
        dayOverrides: state.dayOverrides || {},
        timetable: state.timetable || {},
        timeSlots: state.timeSlots || [],
        maxLookaheadDays: 60,
      }),
    [todayIso, semStart, semEnd, state.holidays, state.dayOverrides, state.timetable, state.timeSlots]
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

  const dotColors = {
    present: '#4F5D2F',
    mixed: '#C98A2E',
    absent: '#B8543B',
    cancelled: '#64748B',
  };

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

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Monthly Calendar Grid */}
        <div className="lg:col-span-7 editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarIcon className="w-5 h-5 text-[#4F5D2F]" />
              <h2 className="font-display text-xl font-semibold text-[#1F2418]">
                {formatMonthYear(viewYear, viewMonth)}
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={prevMonth}
                className="w-10 h-10 inline-flex items-center justify-center rounded-xl bg-[#F4EFE6] border border-[#E4DAC7] hover:border-[#4F5D2F] text-[#3A4620] cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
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
                className="px-3 py-1.5 rounded-xl bg-[#F4EFE6] border border-[#E4DAC7] text-xs font-semibold text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer"
              >
                {semStart && todayIso < semStart ? 'Sem Start' : 'Today'}
              </button>
              <button
                type="button"
                onClick={nextMonth}
                className="w-10 h-10 inline-flex items-center justify-center rounded-xl bg-[#F4EFE6] border border-[#E4DAC7] hover:border-[#4F5D2F] text-[#3A4620] cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-[#5C6152] py-1"
              >
                {wd}
              </div>
            ))}

            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty_${idx}`} className="min-h-[42px] aspect-square sm:aspect-auto sm:h-12" />;
              }
              const summary = getDayLogSummary(state.logs[cell.iso]);
              const isSelected = selectedDate === cell.iso;
              const isToday = todayIso === cell.iso;
              const inSemester = isWithinSemester(cell.iso, state.profile);
              const isBoundary = cell.iso === semStart || cell.iso === semEnd;
              const holiday = getHolidayForDate(cell.iso, state.holidays || []);
              const dayOverride = state.dayOverrides?.[cell.iso] || null;
              const bridge = bridgeByDate[cell.iso] || null;
              const hasSavedLogs = Boolean(summary);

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
                  className={`relative min-h-[42px] aspect-square sm:aspect-auto sm:h-12 rounded-xl border flex flex-col items-center justify-center transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620] shadow-sm'
                      : holiday
                      ? 'bg-[#C98A2E]/12 text-[#7A5114] border-[#C98A2E]/45 hover:border-[#C98A2E]'
                      : dayOverride && inSemester
                      ? 'bg-[#B5741A]/10 text-[#1F2418] border-[#B5741A]/55 ring-1 ring-[#4F5D2F]/30 hover:border-[#4F5D2F]'
                      : bridge
                      ? 'bg-[#FF5A26]/[0.06] text-[#1F2418] border-[#FF5A26]/40 hover:border-[#FF5A26]'
                      : isBoundary
                      ? 'bg-[#4F5D2F]/14 text-[#1F2418] border-[#4F5D2F] ring-1 ring-[#4F5D2F]/35'
                      : isToday
                      ? 'bg-[#4F5D2F]/12 text-[#1F2418] border-[#4F5D2F]/45'
                      : !inSemester && !hasSavedLogs
                      ? 'bg-[#F4EFE6]/30 text-[#8A8D80] border-[#E4DAC7]/45 opacity-60 hover:opacity-90'
                      : 'bg-[#F4EFE6]/65 text-[#1F2418] border-[#E4DAC7]/80 hover:border-[#8E9B6E]'
                  }`}
                >
                  {bridge && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-1 left-1 w-1.5 h-1.5 rotate-45 rounded-[1px] ${
                        isSelected ? 'bg-[#FFD479]' : 'bg-[#FF5A26]'
                      }`}
                    />
                  )}
                  {dayOverride && inSemester && (
                    <span
                      className={`absolute top-0.5 right-1 text-[8px] font-mono-num font-bold leading-none ${
                        isSelected ? 'text-[#FAF7F0]/90' : 'text-[#8E5B12]'
                      }`}
                    >
                      {dayOverride.followDay}
                    </span>
                  )}
                  <span className="font-mono-num text-xs font-semibold">{cell.day}</span>
                  {holiday && !summary ? (
                    <span
                      className={`w-1.5 h-1.5 rounded-full mt-1 ${
                        isSelected ? 'bg-[#FAF7F0]' : 'bg-[#C98A2E]'
                      }`}
                    />
                  ) : (
                    summary && (
                      <span
                        className={`w-2 h-2 rounded-full mt-1 ${
                          summary.dotType === 'cancelled'
                            ? isSelected
                              ? 'bg-transparent border-2 border-[#FAF7F0]'
                              : 'bg-transparent border-2 border-[#64748B] dark:border-[#94A3B8]'
                            : ''
                        }`}
                        style={
                          summary.dotType === 'cancelled'
                            ? undefined
                            : {
                                backgroundColor: isSelected
                                  ? '#FAF7F0'
                                  : dotColors[summary.dotType] || '#64748B',
                              }
                        }
                        title={`${summary.present}P · ${summary.absent}A · ${summary.cancelled}C`}
                      />
                    )
                  )}
                </button>
              );
            })}
          </div>

          {/* Dot Legend */}
          <div className="pt-2 border-t border-[#E4DAC7]/75 flex flex-wrap items-center gap-3.5 text-[11px] text-[#5C6152]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#4F5D2F]" />
              All Present / OD
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#C98A2E]" />
              Mixed / Holiday
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#B8543B]" />
              Absent
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full border-2 border-[#64748B] dark:border-[#94A3B8] bg-transparent" />
              Cancelled
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rotate-45 rounded-[1px] bg-[#FF5A26]" />
              Bridge Day
            </span>
            {semStart && semEnd && (
              <span className="inline-flex items-center gap-1.5 font-mono-num text-[10px] text-[#3A4620]">
                <span className="w-2.5 h-2.5 rounded-sm border border-[#4F5D2F] bg-[#4F5D2F]/14" />
                Sem: {formatPrettyDate(semStart)} – {formatPrettyDate(semEnd)}
              </span>
            )}
          </div>
        </div>

        {/* Selected Day Editor Panel (tightened desktop fit so 4-5 classes stay visible without clipping) */}
        <div
          data-tour="calendar-day-inspector"
          className="lg:col-span-5 editorial-card rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-3"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#5C6152] font-semibold">
                  Day Inspector
                </p>
                <h3 className="font-display text-xl font-semibold text-[#1F2418]">
                  {formatPrettyDate(selectedDate, true)}
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {onSetDayOverride && selectedInSemester && !selectedHoliday && (
                  <select
                    value={selectedOverride?.followDay || ''}
                    onChange={(e) =>
                      onSetDayOverride(selectedDate, e.target.value || null)
                    }
                    aria-label="Day-order override"
                    className="glass-liquid-pill px-3 py-1.5 min-h-[40px] rounded-full text-xs font-semibold text-[#3A4620] cursor-pointer"
                  >
                    <option value="">Normal Day</option>
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((wd) => (
                      <option key={wd} value={wd}>
                        Follow {wd}
                      </option>
                    ))}
                  </select>
                )}
                {onToggleHoliday && (
                  <button
                    type="button"
                    onClick={() => onToggleHoliday(selectedDate, selectedHoliday)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                      selectedHoliday
                        ? 'bg-[#C98A2E] text-[#FAF7F0] border-[#A8701F]'
                        : 'bg-[#F4EFE6] text-[#3A4620] border-[#E4DAC7] hover:border-[#C98A2E]'
                    }`}
                  >
                    <Palmtree className="w-3.5 h-3.5" />
                    <span>
                      {selectedHoliday
                        ? selectedHoliday.category === 'exam_break'
                          ? 'Exam Break (Undo)'
                          : 'Holiday (Undo)'
                        : 'Mark Holiday'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenExtraModalForDate(selectedDate)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] rounded-full bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Add Extra</span>
                </button>
              </div>
            </div>

            {selectedBridge && (
              <div
                data-testid="calendar-bridge-callout"
                className="glass-liquid-inset px-3.5 py-2.5 rounded-2xl border border-[#FF5A26]/35 bg-[#FF5A26]/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <Sparkles className="w-4 h-4 text-[#FF5A26] shrink-0 mt-0.5" />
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
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            {selectedOverride && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#4F5D2F]/10 border border-[#4F5D2F]/30 text-xs text-[#2E3B18]">
                <strong>{selectedOverride.label || `Instruction Day (${selectedOverride.followDay})`}</strong> — scheduled slots follow your{' '}
                <strong>{selectedOverride.followDay}</strong> timetable.
              </div>
            )}

            {selectedDayInfo.calendarEvents?.length > 0 && (
              <div className="glass-liquid-inset px-3.5 py-2 rounded-xl text-xs text-[#434A3C] space-y-1">
                {selectedDayInfo.calendarEvents.map((ev) => (
                  <p key={ev.id}>
                    <span className="font-semibold text-[#14190E]">{ev.label}</span>
                    {ev.kind ? ` · ${ev.kind.replace('_', ' ')}` : ''}
                  </p>
                ))}
              </div>
            )}

            {selectedHoliday && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#C98A2E]/12 border border-[#C98A2E]/35 text-xs text-[#7A5114]">
                <strong>
                  {selectedHoliday.category === 'exam_break' ? 'Exam Break' : 'Holiday'}:{' '}
                  {selectedHoliday.label}
                </strong>{' '}
                — regular classes on this date are excluded from Conducted, Unmarked, and Remaining counts.
              </div>
            )}

            {!selectedInSemester && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#F4EFE6] border border-[#E4DAC7] text-xs text-[#5C6152]">
                Outside active semester ({semStart ? formatPrettyDate(semStart) : '—'} to{' '}
                {semEnd ? formatPrettyDate(semEnd) : '—'}). Regular schedule is paused; extra logs remain editable.
              </div>
            )}

            {scheduledForSelected.length === 0 && extraLogsForSelected.length === 0 ? (
              <div className="p-5 rounded-2xl bg-[#F4EFE6]/75 border border-dashed border-[#E4DAC7] text-center text-xs text-[#5C6152]">
                {selectedHoliday
                  ? `Regular classes paused for ${selectedHoliday.label}. Click “Add Extra” if a special makeup class took place.`
                  : !selectedInSemester
                  ? 'No regular classes scheduled outside semester dates.'
                  : `No regular classes scheduled on ${selectedDayName}. Click “Add Extra” to log a makeup session on this date.`}
              </div>
            ) : (
              <div className="space-y-2 max-h-[380px] lg:max-h-none xl:max-h-[560px] overflow-y-auto pr-1">
                {scheduledForSelected.map((ttEntry) => {
                  const sub = subjectMap[ttEntry.subjectId];
                  if (!sub) return null;
                  const slot = slotMap[ttEntry.slotId];
                  const span = getSlotSpanCount(ttEntry, sub, state.timeSlots);
                  const merged = getMergedTimeRange(slot?.idx ?? -1, span, state.timeSlots, ttEntry);
                  const log = findLog(ttEntry);
                  const weight = getEntryWeight(ttEntry, sub);

                  return (
                    <div
                      key={ttEntry.id}
                      className="p-2.5 rounded-2xl bg-[#F4EFE6]/80 border border-[#E4DAC7] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-num text-[11px] font-semibold text-[#4F5D2F]">
                              {sub.code}
                            </span>
                            <ComponentTypeBadge type={sub.type} weight={weight} />
                          </div>
                          <p className="text-xs font-semibold text-[#1F2418] mt-0.5">
                            {sub.name}
                          </p>
                          <p className="text-[11px] text-[#5C6152] font-mono-num">
                            {merged.label} · {weight}h{sub.type === 'Lab' ? ' Lab' : ''}
                          </p>
                        </div>
                      </div>

                      <StatusPillGroup
                        compact
                        currentStatus={log?.status || null}
                        onSelect={(status) =>
                          onLogScheduledClass(selectedDate, ttEntry, sub, weight, status)
                        }
                      />
                    </div>
                  );
                })}

                {extraLogsForSelected.map((extra) => {
                  const sub = subjectMap[extra.subjectId];
                  return (
                    <div
                      key={extra.id}
                      className="p-3 rounded-2xl bg-[#8E9B6E]/12 border border-[#8E9B6E]/35 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-xs font-semibold text-[#1F2418]">
                          [Extra] {sub?.name || 'Course'} · {extra.weight}h
                        </p>
                        <p className="text-[11px] text-[#5C6152] font-mono-num uppercase">
                          {extra.status} {extra.label ? `· ${extra.label}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteExtraLog(selectedDate, extra.id)}
                        className="p-1.5 rounded-lg text-[#5C6152] hover:text-[#B8543B] cursor-pointer"
                        title="Undo extra log"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <p className="text-[11px] text-[#5C6152]">
            Tip: Click an active pill again to undo/clear that class log.
          </p>
        </div>
      </div>

      {/* Strictly Subject-Wise Breakdown Bars & Analytics */}
      <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#4F5D2F]" />
            <h3 className="font-display text-xl font-semibold text-[#1F2418]">
              Subject-Wise Attendance & {targetPct}% Threshold
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 font-mono-num text-[#3A4620]">
              <CheckCircle2 className="w-4 h-4 text-[#4F5D2F]" />
              Safe (≥{targetPct}%):{' '}
              <strong>
                {subjectSummary.trackedCount === 0 && state.subjects.length > 0
                  ? `0/${state.subjects.length} loaded`
                  : `${subjectSummary.safeCount}/${subjectSummary.trackedCount}`}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono-num text-[#8E3B27]">
              <ShieldAlert className="w-4 h-4 text-[#B8543B]" />
              Danger (&lt;{targetPct}%): <strong>{subjectSummary.dangerCount}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono-num text-[#3A4620]">
              Streak: <strong>{streak}d</strong>
            </span>
          </div>
        </div>

        <div className="space-y-3">
          {state.subjects.map((sub) => {
            const st = subjectSummary.subjectStatsMap[sub.id];
            const pct = st?.percentage;
            const meta = STATUS_COLORS[st?.status || 'unlogged'];
            const fill = pct !== null ? Math.min(100, Math.max(0, pct)) : 0;

            return (
              <div key={sub.id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num font-semibold text-[#4F5D2F] shrink-0">
                      {sub.code}
                    </span>
                    <ComponentTypeBadge type={sub.type} compact />
                    <span className="font-medium text-[#1F2418] truncate">{sub.name}</span>
                  </div>
                  <div className="hidden sm:flex items-center gap-3 shrink-0 font-mono-num">
                    <span className="text-[#5C6152]">
                      {st.attended}/{st.total}h
                    </span>
                    <span className="font-semibold w-14 text-right" style={{ color: meta.hex }}>
                      {pct !== null ? `${pct.toFixed(1)}%` : '—'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="relative h-2.5 flex-1 rounded-full bg-[#E4DAC7]/65 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${fill}%` }}
                      transition={{ type: 'spring', stiffness: 160, damping: 24 }}
                      className="h-full rounded-full"
                      style={{ backgroundColor: meta.barColor }}
                    />
                    {/* Visible 75% threshold vertical marker line */}
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-[#1F2418]/65"
                      style={{ left: `${targetPct}%` }}
                      title={`${targetPct}% Minimum Threshold`}
                    />
                  </div>
                  <div className="flex sm:hidden items-center gap-2 shrink-0 font-mono-num text-[11px]">
                    <span className="text-[#5C6152]">
                      {st.attended}/{st.total}h
                    </span>
                    <span className="font-semibold w-11 text-right" style={{ color: meta.hex }}>
                      {pct !== null ? `${pct.toFixed(1)}%` : '—'}
                    </span>
                  </div>
                </div>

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
                    dayOverrides: state.dayOverrides || {},
                    timetable: state.timetable || {},
                    timeSlots: state.timeSlots || [],
                  });
                  if (!rec?.label) return null;
                  return (
                    <p
                      data-testid="calendar-recovery-label"
                      className={`text-[11px] font-mono-num ${
                        rec.recoverable
                          ? 'text-[#8E5B12] dark:text-[#E2A84B]'
                          : 'text-[#8E3B27] dark:text-[#F09A8C]'
                      }`}
                    >
                      {rec.label}
                    </p>
                  );
                })()}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
