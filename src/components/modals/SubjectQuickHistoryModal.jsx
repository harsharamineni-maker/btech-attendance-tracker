import { useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { X, ShieldCheck, Ban, Trash2, Clock, Check, AlertCircle } from 'lucide-react';
import ModalPortal from '../ui/ModalPortal';
import ComponentTypeBadge from '../ui/ComponentTypeBadge';
import { STATUS_COLORS, projectRecoveryDate } from '../../utils/attendanceMath';
import { formatPrettyDate, getTodayIst } from '../../utils/dateUtils';
import { stripTrailingTypeSuffix } from '../../utils/formatters';
import { getMergedTimeRange, getSlotSpanCount } from '../../utils/scheduleEngine';

const STATUS_OPTIONS = [
  { id: 'present', label: 'Present' },
  { id: 'absent', label: 'Absent' },
  { id: 'od', label: 'OD' },
  { id: 'cancelled', label: 'Cancel' },
];

export default function SubjectQuickHistoryModal({
  subject,
  stats = {},
  state,
  onClose,
  onQuickLogStatus,
  onUpdateEntryStatus,
  onDeleteEntry,
}) {
  const todayIst = getTodayIst();
  const semStart = state.profile?.semesterStart || '';
  const semEnd = state.profile?.semesterEnd || '';
  const targetPct = Number(state.profile?.targetPercentage) || 75;
  const isPreSemester = Boolean(semStart && todayIst < semStart);
  const odCountsAsPresent = state.profile?.odCountsAsPresent !== false;

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const slotMap = useMemo(
    () => Object.fromEntries((state.timeSlots || []).map((s, idx) => [s.id, { ...s, idx }])),
    [state.timeSlots]
  );

  const recoveryInfo = useMemo(() => {
    if (!subject || !stats?.total || stats.percentage === null || stats.percentage + 1e-9 >= targetPct) {
      return null;
    }
    return projectRecoveryDate({
      subject,
      currentAttended: stats.attended,
      currentHeld: stats.total,
      targetPct,
      fromDate: todayIst,
      semesterStart: semStart,
      semesterEnd: semEnd,
      holidays: state.holidays || [],
      dayOverrides: state.dayOverrides || {},
      timetable: state.timetable || {},
      timeSlots: state.timeSlots || [],
    });
  }, [
    subject,
    stats,
    targetPct,
    todayIst,
    semStart,
    semEnd,
    state.holidays,
    state.dayOverrides,
    state.timetable,
    state.timeSlots,
  ]);

  const recentLogs = useMemo(() => {
    if (!subject) return [];
    const items = [];
    Object.entries(state.logs || {}).forEach(([dateIso, dayLogs]) => {
      if (!Array.isArray(dayLogs)) return;
      dayLogs.forEach((entry) => {
        if (!entry || entry.subjectId !== subject.id) return;
        const slot = entry.slotId ? slotMap[entry.slotId] : null;
        let timeLabel = entry.isExtra ? entry.label || 'Extra / Quick log' : 'Scheduled';
        if (!entry.isExtra && slot) {
          const span = getSlotSpanCount(entry, subject, state.timeSlots);
          const merged = getMergedTimeRange(slot.idx, span, state.timeSlots, entry);
          timeLabel = merged.label;
        }
        items.push({ dateIso, entry, timeLabel });
      });
    });
    return items.sort((a, b) => {
      if (b.dateIso !== a.dateIso) return b.dateIso.localeCompare(a.dateIso);
      return Number(b.entry.createdAt ?? b.entry.timestamp ?? 0) - Number(a.entry.createdAt ?? a.entry.timestamp ?? 0);
    });
  }, [subject, state.logs, state.timeSlots, slotMap]);

  if (!subject) return null;

  const statusMeta = STATUS_COLORS[stats.status] || STATUS_COLORS.unlogged;
  const pctDisplay = stats.percentage !== null && stats.percentage !== undefined
    ? `${stats.percentage.toFixed(1)}%`
    : '—';
  const isMultiHourLab =
    ['lab', 'practical'].includes(String(subject.type || '').toLowerCase()) &&
    Number(subject.weight) > 1;

  return (
    <ModalPortal lockScroll>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${subject.code} History and OD`}
        data-testid="subject-quick-history-modal"
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-2 sm:p-4 glass-modal-scrim"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.97 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="relative z-[110] w-full max-w-lg max-h-[86dvh] flex flex-col overflow-hidden glass-liquid-modal lg-sheet rounded-3xl"
        >
          {/* Dense frosted sticky header */}
          <div className="modal-sticky-header shrink-0 px-4 sm:px-5 pt-4 pb-3.5 flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-mono-num font-semibold text-[#3F4F24] dark:text-[#9AC062]">
                  {subject.code}
                </span>
                <ComponentTypeBadge type={subject.type} weight={subject.weight} />
                {!isMultiHourLab && (
                  <span className="text-[#4A5042] dark:text-[#A5AE98]">· {subject.weight}h</span>
                )}
              </div>
              <h3 className="font-display text-lg font-medium text-[#161A11] dark:text-[#F2ECE0] leading-snug">
                {stripTrailingTypeSuffix(subject.name)}
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                <span className="font-semibold" style={{ color: statusMeta.hex }}>
                  {pctDisplay}
                </span>
                <span className="text-[#4A5042] dark:text-[#A5AE98]">
                  {stats.attended || 0}/{stats.total || 0} hrs
                </span>
                {recoveryInfo?.label && (
                  <span className="text-[11px] text-[#8E3B27] dark:text-[#F09A8C]">
                    · {recoveryInfo.label}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close subject history"
              className="glass-liquid-pill w-9 h-9 rounded-full flex items-center justify-center text-[#161A11] dark:text-[#F2ECE0] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Scrollable Body with smooth top dissolve mask */}
          <div className="modal-scroll-body flex-1 overflow-y-auto px-4 sm:px-5 pt-4 pb-5 space-y-4">
            {/* Quick OD & Cancelled Actions */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#4A5042] dark:text-[#A5AE98]">
                Quick log special status
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="quick-mark-od-btn"
                  onClick={() => onQuickLogStatus?.(subject, 'od')}
                  className={`min-h-[42px] px-3 py-2 rounded-2xl glass-liquid-pill flex items-center justify-center gap-1.5 text-xs font-semibold text-[#3F4F24] dark:text-[#9AC062] cursor-pointer transition-[transform,opacity,background-color,border-color,color] ${
                    isPreSemester ? 'pre-sem-guarded' : 'hover:border-[#3F4F24]/55'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Mark OD</span>
                </button>
                <button
                  type="button"
                  data-testid="quick-mark-cancel-btn"
                  onClick={() => onQuickLogStatus?.(subject, 'cancelled')}
                  className={`min-h-[42px] px-3 py-2 rounded-2xl glass-liquid-pill flex items-center justify-center gap-1.5 text-xs font-semibold text-[#475569] dark:text-[#CBD5E1] cursor-pointer transition-[transform,opacity,background-color,border-color,color] ${
                    isPreSemester ? 'pre-sem-guarded' : 'hover:border-[#64748B]/55'
                  }`}
                >
                  <Ban className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Mark Cancelled</span>
                </button>
              </div>
              <p className="text-[11px] text-[#5C6152] dark:text-[#A5AE98] flex items-start gap-1.5 leading-snug">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-80" aria-hidden="true" />
                <span>
                  {odCountsAsPresent
                    ? 'OD (Duty/Medical) counts toward attended eligibility; Cancelled does not penalize your denominator.'
                    : 'OD is currently paused in Settings; Cancelled does not penalize your denominator.'}
                </span>
              </p>
            </div>

            {/* Recent Session Logs */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[#4A5042] dark:text-[#A5AE98] tabular-nums">
                  Recent sessions ({recentLogs.length})
                </p>
              </div>

              {recentLogs.length === 0 ? (
                <div className="glass-liquid-inset rounded-2xl p-5 text-center space-y-1.5">
                  <Clock className="w-5 h-5 mx-auto text-[#4A5042]/70 dark:text-[#A5AE98]/70" aria-hidden="true" />
                  <p className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                    {isPreSemester
                      ? `No sessions logged yet — semester starts ${formatPrettyDate(semStart)}`
                      : 'No sessions logged yet for this course.'}
                  </p>
                  {typeof stats.totalSemesterSessions === 'number' && stats.totalSemesterSessions > 0 && (
                    <p className="text-[11px] font-mono-num text-[#4A5042] dark:text-[#A5AE98]">
                      {stats.totalSemesterSessions} total classes · {stats.endSemSkipsLeftSessions} skip
                      {stats.endSemSkipsLeftSessions === 1 ? '' : 's'} in Sem budget
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {recentLogs.map(({ dateIso, entry, timeLabel }) => (
                    <div
                      key={`${dateIso}_${entry.id}`}
                      className="glass-liquid-inset rounded-2xl p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                            {formatPrettyDate(dateIso)}
                          </p>
                          <p className="text-[11px] font-mono-num text-[#4A5042] dark:text-[#A5AE98] truncate">
                            {timeLabel} · {entry.weight || subject.weight || 1}h
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteEntry?.(dateIso, entry)}
                          aria-label="Clear session log"
                          title="Undo / Clear this session"
                          className="glass-liquid-pill px-2 py-1 rounded-full text-[11px] font-medium text-[#AE422B] dark:text-[#E57A6E] inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Clear</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-4 gap-1">
                        {STATUS_OPTIONS.map((opt) => {
                          const active = entry.status === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => onUpdateEntryStatus?.(dateIso, entry, opt.id)}
                              className={`min-h-[30px] px-1.5 py-1 rounded-full text-[10px] font-semibold inline-flex items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                                active
                                  ? opt.id === 'absent'
                                    ? 'glass-jewel-danger'
                                    : opt.id === 'cancelled'
                                    ? 'bg-[#64748B] text-white'
                                    : 'glass-jewel-olive'
                                  : 'glass-liquid-pill text-[#3E4537] dark:text-[#D5D8CC]'
                              }`}
                            >
                              {active && <Check className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />}
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </ModalPortal>
  );
}
