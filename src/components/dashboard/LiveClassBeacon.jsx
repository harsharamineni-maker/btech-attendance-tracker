import { useEffect, useMemo, useState } from 'react';
import { Check, X, Clock, CalendarDays } from 'lucide-react';
import ComponentTypeBadge from '../ui/ComponentTypeBadge';
import { evaluateBunkVerdict } from '../../utils/attendanceMath';
import {
  formatMinutesCountdown,
  formatPrettyDate,
  getNowIstParts,
} from '../../utils/dateUtils';
import { stripTrailingTypeSuffix } from '../../utils/formatters';
import { getLiveClassBeacon } from '../../utils/scheduleEngine';

const TONE_STYLES = {
  emerald: {
    dot: 'bg-[#3F7A4D] dark:bg-[#6EE7A0]',
    ring: 'bg-[#3F7A4D]/25 dark:bg-[#6EE7A0]/25',
    badge: 'bg-[#3F4F24]/12 text-[#2E3B18] border-[#3F4F24]/25 dark:bg-[#8FB359]/18 dark:text-[#B5DF7D] dark:border-[#8FB359]/35',
  },
  amber: {
    dot: 'bg-[#C98A2E] dark:bg-[#F2B84B]',
    ring: 'bg-[#C98A2E]/25 dark:bg-[#F2B84B]/25',
    badge: 'bg-[#C98A2E]/14 text-[#8E5B12] border-[#C98A2E]/35 dark:bg-[#E2A84B]/18 dark:text-[#F2C97D] dark:border-[#E2A84B]/35',
  },
  coral: {
    dot: 'bg-[#AE422B] dark:bg-[#F0806E]',
    ring: 'bg-[#AE422B]/25 dark:bg-[#F0806E]/25',
    badge: 'bg-[#B8543B]/14 text-[#8E3B27] border-[#B8543B]/35 dark:bg-[#E57A6E]/18 dark:text-[#F5ACA3] dark:border-[#E57A6E]/35',
  },
  sage: {
    dot: 'bg-[#6D8251] dark:bg-[#9AC062]',
    ring: 'bg-[#6D8251]/25 dark:bg-[#9AC062]/25',
    badge: 'bg-[#4F5D2F]/10 text-[#3A4620] border-[#4F5D2F]/22 dark:bg-[#8FB359]/14 dark:text-[#C5DFA0] dark:border-[#8FB359]/25',
  },
};

/**
 * Compact Liquid Glass "Up Next · Can I Bunk?" Beacon Strip inside Today's Schedule.
 * Updates every 30s strictly in Asia/Kolkata (IST).
 */
export default function LiveClassBeacon({
  state,
  subjectStatsMap = {},
  targetPct = 75,
  onLogScheduledClass,
}) {
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowTick(Date.now());
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  const beacon = useMemo(() => {
    const nowIst = getNowIstParts(new Date(nowTick));
    return getLiveClassBeacon({
      nowIst,
      semesterStart: state.profile?.semesterStart || '',
      semesterEnd: state.profile?.semesterEnd || '',
      timetable: state.timetable || {},
      timeSlots: state.timeSlots || [],
      subjects: state.subjects || [],
      holidays: state.holidays || [],
      holidayRanges: state.holidayRanges || [],
      dayOverrides: state.dayOverrides || {},
      attendanceLogs: state.logs || {},
      subjectStats: subjectStatsMap,
      targetPct,
      evaluateVerdict: evaluateBunkVerdict,
    });
  }, [
    nowTick,
    state.profile?.semesterStart,
    state.profile?.semesterEnd,
    state.timetable,
    state.timeSlots,
    state.subjects,
    state.holidays,
    state.holidayRanges,
    state.dayOverrides,
    state.logs,
    subjectStatsMap,
    targetPct,
  ]);

  if (!beacon) return null;

  const isPreSem = beacon.mode === 'pre-semester';
  const isLive = beacon.mode === 'live';
  const isUpcoming = beacon.mode === 'upcoming';
  const isIdle = beacon.mode === 'done' || beacon.mode === 'holiday' || beacon.mode === 'off-day';

  const activeItem = isLive || isUpcoming ? beacon.slot : beacon.nextClass;
  const verdict = beacon.verdict;
  const tone = TONE_STYLES[verdict?.tone || 'sage'] || TONE_STYLES.sage;

  const canQuickLog =
    (isLive || isUpcoming) && activeItem && !beacon.existingLog && typeof onLogScheduledClass === 'function';

  const statusHeadline = isPreSem
    ? beacon.message
    : isLive
    ? `Live · ${formatMinutesCountdown(beacon.minutesRemaining)} left`
    : isUpcoming
    ? `Starts in ${formatMinutesCountdown(beacon.minutesUntilStart)}`
    : beacon.mode === 'holiday'
    ? `Holiday · ${beacon.holidayLabel}`
    : beacon.mode === 'done'
    ? 'Done for today'
    : 'No classes today';

  return (
    <div
      data-testid="live-class-beacon"
      data-beacon-mode={beacon.mode}
      className="lg-beacon rounded-2xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {/* Pulsing indicator strictly for genuinely live classes */}
        <span className="relative flex h-2.5 w-2.5 mt-1.5 shrink-0" aria-hidden="true">
          {isLive && (
            <span
              className={`motion-reduce:hidden animate-ping absolute inline-flex h-full w-full rounded-full opacity-65 ${tone.ring}`}
            />
          )}
          <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${tone.dot}`} />
        </span>

        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-medium text-[#3F4F24] dark:text-[#A9CE74] inline-flex items-center gap-1">
              {isPreSem ? (
                <CalendarDays className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Clock className="w-3 h-3" aria-hidden="true" />
              )}
              <span>{statusHeadline}</span>
            </span>
            {activeItem && (
              <>
                <span className="text-[#4A5042]/50 dark:text-[#A5AE98]/50">·</span>
                <span className="font-mono-num font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                  {activeItem.subject.code}
                </span>
                <ComponentTypeBadge
                  type={activeItem.subject.type}
                  compact
                  weight={activeItem.weight}
                />
              </>
            )}
          </div>

          {activeItem ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <span className="font-medium text-[#161A11] dark:text-[#F2ECE0] truncate max-w-[230px] sm:max-w-none">
                {stripTrailingTypeSuffix(activeItem.subject.name)}
              </span>
              <span className="font-mono-num text-[11px] text-[#4A5042] dark:text-[#A5AE98] whitespace-nowrap">
                {activeItem.timeLabel}
                {isIdle && beacon.nextScheduledDate
                  ? ` · ${formatPrettyDate(beacon.nextScheduledDate)}`
                  : ''}
              </span>
            </div>
          ) : (
            <p className="text-xs text-[#4A5042] dark:text-[#A5AE98]">
              Enjoy your break — upcoming classes will appear here automatically.
            </p>
          )}
        </div>
      </div>

      {/* Right side: Instant Verdict Pill (+ inline Present / Absent when live/upcoming & unlogged) */}
      <div className="flex flex-wrap items-center gap-1.5 sm:justify-end shrink-0 pl-5 sm:pl-0">
        {verdict && activeItem && (
          <span
            title={verdict.detail}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold leading-tight ${tone.badge}`}
          >
            <span>{verdict.label}</span>
            <span className="hidden md:inline font-normal opacity-90">· {verdict.detail}</span>
          </span>
        )}
        {verdict && activeItem && (
          <span className="md:hidden text-[11px] tabular-nums text-[#4A5042] dark:text-[#A5AE98]">
            {verdict.detail}
          </span>
        )}

        {canQuickLog && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                onLogScheduledClass(
                  beacon.dateStr,
                  activeItem.entry,
                  activeItem.subject,
                  activeItem.weight,
                  'present'
                )
              }
              className="glass-liquid-pill min-h-[30px] px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062] inline-flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3 h-3" aria-hidden="true" />
              <span>Present</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onLogScheduledClass(
                  beacon.dateStr,
                  activeItem.entry,
                  activeItem.subject,
                  activeItem.weight,
                  'absent'
                )
              }
              className="glass-liquid-pill min-h-[30px] px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#AE422B] dark:text-[#E57A6E] inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3" aria-hidden="true" />
              <span>Absent</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
