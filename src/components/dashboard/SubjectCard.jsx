import { memo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, X, ShieldAlert, Compass, RotateCcw, History } from 'lucide-react';
import TiltCard from '../ui/TiltCard';
import ComponentTypeBadge from '../ui/ComponentTypeBadge';
import { STATUS_COLORS } from '../../utils/attendanceMath';
import { formatPrettyDate } from '../../utils/dateUtils';
import { stripTrailingTypeSuffix } from '../../utils/formatters';
import { useMascot } from '../../context/MascotContext';

function SubjectCard({
  subject,
  stats,
  isFirstCard = false,
  isInspected = false,
  isPreSemester = false,
  recoveryInfo = null,
  hasUndoHistory = false,
  onInspect3D = null,
  onOpenHistory = null,
  onQuickLog,
  onUndoLast = null,
}) {
  const [flashStatus, setFlashStatus] = useState(null);
  const mascotCtx = useMascot();
  const statusMeta = STATUS_COLORS[stats.status] || STATUS_COLORS.unlogged;
  const pctDisplay = stats.percentage !== null ? `${stats.percentage.toFixed(1)}%` : '—';
  const fillPct = stats.percentage !== null ? Math.min(100, Math.max(0, stats.percentage)) : 0;

  const sessionWord =
    subject.type === 'Lab'
      ? stats.safeSkipsSessions === 1 || stats.mustAttendSessions === 1
        ? 'lab'
        : 'labs'
      : stats.safeSkipsSessions === 1 || stats.mustAttendSessions === 1
      ? 'class'
      : 'classes';

  const handleQuickAction = (e, status) => {
    e?.stopPropagation?.();
    if (!isPreSemester) {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(6);
        } catch {
          // ignore
        }
      }
      setFlashStatus(status);
      setTimeout(() => setFlashStatus(null), 500);
    }
    onQuickLog(subject, status);
  };

  const isMultiHourLab =
    ['lab', 'practical'].includes(String(subject.type || '').toLowerCase()) &&
    Number(subject.weight) > 1;

  let adviceText = '';
  let adviceTone = 'text-[#5C6152]';

  if (stats.total > 0) {
    if (stats.percentage + 1e-9 >= stats.targetPct) {
      if (stats.safeSkipsSessions > 0) {
        adviceText = `Safe to skip next ${stats.safeSkipsSessions} ${sessionWord}${
          subject.weight > 1 ? ` (${stats.safeSkipsHours} hrs)` : ''
        }`;
        adviceTone = 'text-[#3A4620]';
      } else {
        adviceText = "On the edge — don't skip next class";
        adviceTone = 'text-[#8A5A12]';
      }
    } else {
      adviceText = `Attend the next ${stats.mustAttendSessions} ${sessionWord} in a row to reach ${stats.targetPct}%${
        subject.weight > 1 ? ` (${stats.mustAttendHours} hrs)` : ''
      }`;
      adviceTone = 'text-[#8E3B27]';
    }
  }

  return (
    <TiltCard
      data-tour={isFirstCard ? 'subject-ledger-card' : undefined}
      className={`rounded-[20px] p-4 sm:p-5 flex flex-col justify-between gap-3 sm:gap-3.5 transition-[border-color,box-shadow,background-color] duration-200 ${
        isInspected
          ? 'ring-2 ring-[#3F4F24]/50 dark:ring-[#8FB359]/55'
          : flashStatus === 'present'
          ? 'ring-1 ring-[#3F4F24]/45 dark:ring-[#8FB359]/50 shadow-[0_0_24px_-8px_rgba(63,79,36,0.32)]'
          : flashStatus === 'absent'
          ? 'ring-1 ring-[#AE422B]/45 dark:ring-[#E57A6E]/50 shadow-[0_0_24px_-8px_rgba(174,66,43,0.30)]'
          : ''
      }`}
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-2.5 sm:gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1 text-[11px] text-[#4A5042]">
            <span className="font-mono-num font-semibold text-[#3F4F24]">
              {subject.code}
            </span>
            <ComponentTypeBadge type={subject.type} weight={subject.weight} />
            {!isMultiHourLab && <span>· {subject.weight}h</span>}
          </div>
          <h3 className="font-display font-medium text-base sm:text-lg text-[#161A11] leading-snug line-clamp-2 break-words">
            {stripTrailingTypeSuffix(subject.name)}
          </h3>
        </div>

        <div className="text-right shrink-0">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.p
              key={pctDisplay}
              initial={{ y: -4, opacity: 0.5 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 4, opacity: 0 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="font-display tabular-nums text-[1.75rem] leading-none font-medium tracking-[-0.025em]"
              style={{ color: statusMeta.hex }}
            >
              {pctDisplay}
            </motion.p>
          </AnimatePresence>
          <p className="tabular-nums text-[11px] text-[#434A3C]">
            {stats.attended}/{stats.total} hrs
          </p>
        </div>
      </div>

      {/* Sleek h-1.5 Progress Bar with 75% Threshold Tick (no repeated 0%/75%/100% row) */}
      <div
        className="relative h-1.5 w-full rounded-full bg-[#161A11]/[0.08] dark:bg-white/[0.09] overflow-hidden"
        role="progressbar"
        aria-valuenow={Math.round(fillPct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${subject.code} attendance ${pctDisplay}, target ${stats.targetPct}%`}
        title={`Target: ${stats.targetPct}%`}
      >
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${fillPct}%` }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="h-full rounded-full"
          style={{ backgroundColor: statusMeta.barColor }}
        />
        <div
          aria-hidden="true"
          className="absolute top-0 bottom-0 w-px bg-[#1F2418]/45 dark:bg-white/45"
          style={{ left: `${stats.targetPct}%` }}
        />
      </div>

      {/* Safe Bunk / Recovery Insight */}
      {stats.total > 0 ? (
        <motion.div
          key={adviceText}
          initial={{ opacity: 0.7 }}
          animate={{ opacity: 1 }}
          className={`rounded-2xl px-3 py-2 border text-xs font-medium flex flex-col gap-1 ${statusMeta.badgeBg}`}
        >
          <div className="flex items-start gap-2">
            {stats.status === 'danger' && (
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className={adviceTone}>{adviceText}</span>
          </div>
          {stats.status === 'danger' && recoveryInfo?.label && (
            <span className="text-[11px] tabular-nums text-[#7A3522] dark:text-[#F09A8C] pl-6">
              {recoveryInfo.label}
            </span>
          )}
        </motion.div>
      ) : (
        <p className="text-[11px] text-[#5C6152] px-0.5">
          No classes logged yet
        </p>
      )}

      {/* Borderless Hairline-Top Semester Forecast Row */}
      {typeof stats.totalSemesterSessions === 'number' && stats.totalSemesterSessions > 0 && (
        <div className="pt-2.5 border-t border-[#161A11]/[0.06] dark:border-white/[0.06] space-y-2">
          <div className="grid grid-cols-3 gap-2 text-left">
            <div className="min-w-0">
              <p className="text-[11px] text-[#5C6152]">Remaining</p>
              <p className="tabular-nums text-xs font-medium text-[#3A4620] leading-tight whitespace-nowrap">
                {stats.totalRemainingSessions}{' '}
                {subject.type === 'Lab'
                  ? stats.totalRemainingSessions === 1
                    ? 'lab'
                    : 'labs'
                  : 'left'}
                {subject.weight > 1 && (
                  <span className="block sm:inline sm:ml-1 text-[11px] opacity-85">
                    <span className="hidden sm:inline">· </span>
                    {stats.totalRemainingHours}h
                  </span>
                )}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-[#5C6152]">Total Sem</p>
              <p className="tabular-nums text-xs font-medium text-[#1F2418] truncate">
                {stats.totalSemesterSessions} classes
              </p>
            </div>
            <div className="min-w-0 sm:text-right">
              <p className="text-[11px] text-[#5C6152]">End Budget</p>
              <p
                className={`tabular-nums text-xs font-medium truncate ${
                  stats.endSemSkipsLeftSessions < 0
                    ? 'text-[#B8543B]'
                    : stats.endSemSkipsLeftSessions === 0
                    ? 'text-[#C98A2E]'
                    : 'text-[#4F5D2F]'
                }`}
              >
                {stats.endSemSkipsLeftSessions >= 0
                  ? `${stats.endSemSkipsLeftSessions} skip${
                      stats.endSemSkipsLeftSessions === 1 ? '' : 's'
                    }`
                  : `-${Math.abs(stats.endSemSkipsLeftSessions)} over`}
              </p>
            </div>
          </div>

          {stats.isRecoveryImpossible && (
            <div className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#B8543B]/12 border border-[#B8543B]/30 text-[11px] font-medium text-[#8E3B27]">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#B8543B]" />
              <span>
                Max possible: {stats.maxPossibleFinalPercent.toFixed(1)}% — even attending all
                remaining classes falls below {stats.targetPct ?? 75}% (need extra classes/OD).
              </span>
            </div>
          )}
        </div>
      )}

      {/* Minimal Official Baseline Tag (update/remove in Settings) */}
      {stats.officialBaseline?.asOfDate && (
        <p
          className="text-[11px] font-medium text-[#3F4F24]/85 dark:text-[#9AC062]/90 px-0.5 truncate"
          title={`Official baseline: ${stats.officialBaseline.attended}/${stats.officialBaseline.held}. Update or remove in Settings.`}
        >
          Official: {formatPrettyDate(stats.officialBaseline.asOfDate)}
        </p>
      )}

      {/* Quick Micro Log + Quiet Ghost Secondary Actions */}
      <div className="pt-2 border-t border-[#161A11]/[0.06] dark:border-white/[0.06] flex items-center justify-between gap-1 sm:gap-2">
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {onInspect3D ? (
            <div className="bunkly-tooltip-wrap">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={(e) => {
                  e.stopPropagation();
                  onInspect3D(subject.id);
                }}
                className={`min-h-[34px] sm:min-h-0 inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium transition-[background-color,color,transform] cursor-pointer whitespace-nowrap ${
                  isInspected
                    ? 'bg-[#3F4F24]/12 dark:bg-[#8FB359]/18 text-[#2E3B18] dark:text-[#C5E395]'
                    : 'text-[#5C6152] dark:text-[#A5AE98] hover:text-[#161A11] dark:hover:text-[#F2ECE0] hover:bg-[#161A11]/[0.05] dark:hover:bg-white/[0.07]'
                }`}
                aria-label={`Inspect ${subject.code} in 3D Astrolabe`}
              >
                <Compass className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">3D</span>
                <span className="hidden sm:inline">
                  {isInspected ? 'In 3D' : '3D'}
                </span>
              </motion.button>
              <span className="bunkly-tooltip" role="tooltip">
                Inspect in 3D Astrolabe
              </span>
            </div>
          ) : null}

          {onOpenHistory && (
            <motion.button
              type="button"
              data-testid="subject-history-od-btn"
              whileTap={{ scale: 0.96 }}
              onClick={(e) => {
                e.stopPropagation();
                onOpenHistory(subject);
              }}
              className="min-h-[34px] sm:min-h-0 inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] hover:text-[#161A11] dark:hover:text-[#F2ECE0] hover:bg-[#161A11]/[0.05] dark:hover:bg-white/[0.07] transition-[background-color,color,transform] cursor-pointer whitespace-nowrap"
              title="History, OD (Duty/Medical) & Cancelled logs"
              aria-label={`History for ${subject.code}`}
            >
              <History className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" aria-hidden="true" />
              <span>History</span>
            </motion.button>
          )}

          {hasUndoHistory && onUndoLast && (
            <motion.button
              type="button"
              data-tour="undo-action"
              whileTap={{ scale: 0.96 }}
              onClick={(e) => {
                e.stopPropagation();
                onUndoLast(subject);
              }}
              className="min-h-[34px] sm:min-h-0 inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] hover:text-[#161A11] dark:hover:text-[#F2ECE0] hover:bg-[#161A11]/[0.05] dark:hover:bg-white/[0.07] transition-[background-color,color,transform] cursor-pointer"
              title="Undo latest attendance log for this course"
              aria-label={`Undo latest log for ${subject.code}`}
            >
              <RotateCcw className="w-3.5 h-3.5 sm:w-3 sm:h-3" aria-hidden="true" />
              <span className="hidden sm:inline">Undo</span>
            </motion.button>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <motion.button
            type="button"
            data-tour={isFirstCard ? 'subject-card-present-btn' : undefined}
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.14 }}
            onMouseEnter={() =>
              mascotCtx?.setHoverAnticipation({
                status: 'present',
                subjectCode: subject.code,
                pct: stats.percentage,
              })
            }
            onMouseLeave={() => mascotCtx?.setHoverAnticipation(null)}
            onClick={(e) => handleQuickAction(e, 'present')}
            className={`min-h-[36px] sm:min-h-0 inline-flex items-center justify-center gap-0.5 sm:gap-1 px-2 sm:px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-medium transition-[transform,opacity,background-color,border-color,color] cursor-pointer whitespace-nowrap ${
              isPreSemester
                ? 'glass-liquid-pill pre-sem-guarded text-[#3F4F24]'
                : flashStatus === 'present'
                ? 'glass-jewel-olive'
                : 'glass-liquid-pill text-[#3F4F24] hover:border-[#3F4F24]/55'
            }`}
            title={isPreSemester ? 'Classes have not started yet — tap for What-If Simulator' : undefined}
          >
            <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>Present</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.14 }}
            onMouseEnter={() =>
              mascotCtx?.setHoverAnticipation({
                status: 'absent',
                subjectCode: subject.code,
                pct: stats.percentage,
              })
            }
            onMouseLeave={() => mascotCtx?.setHoverAnticipation(null)}
            onClick={(e) => handleQuickAction(e, 'absent')}
            className={`min-h-[36px] sm:min-h-0 inline-flex items-center justify-center gap-0.5 sm:gap-1 px-2 sm:px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-medium transition-[transform,opacity,background-color,border-color,color] cursor-pointer whitespace-nowrap ${
              isPreSemester
                ? 'glass-liquid-pill pre-sem-guarded text-[#AE422B]'
                : flashStatus === 'absent'
                ? 'glass-jewel-danger'
                : 'glass-liquid-pill text-[#AE422B] hover:border-[#AE422B]/55'
            }`}
            title={isPreSemester ? 'Classes have not started yet — tap for What-If Simulator' : undefined}
          >
            <X className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>Absent</span>
          </motion.button>
        </div>
      </div>
    </TiltCard>
  );
}

export default memo(SubjectCard);
