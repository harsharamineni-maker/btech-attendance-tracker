import { memo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, X, ShieldAlert, Compass, RotateCcw, History } from 'lucide-react';
import TiltCard from '../ui/TiltCard';
import ComponentTypeBadge from '../ui/ComponentTypeBadge';
import { STATUS_COLORS } from '../../utils/attendanceMath';
import { formatPrettyDate } from '../../utils/dateUtils';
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
      className={`rounded-[26px] sm:rounded-[28px] p-4 sm:p-5 flex flex-col justify-between gap-3 sm:gap-4 ${
        isInspected ? 'ring-2 ring-[#3F4F24]/55' : ''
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
          <h3 className="font-display font-medium text-base sm:text-lg text-[#161A11] leading-snug line-clamp-2">
            {subject.name}
          </h3>
        </div>

        <div
          className="text-right shrink-0 pointer-events-none"
          style={{ transform: 'translateZ(12px)' }}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.p
              key={pctDisplay}
              initial={{ y: -6, opacity: 0.4, scale: 0.94 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 6, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              className="font-mono-num text-2xl font-semibold tracking-tight"
              style={{ color: statusMeta.hex }}
            >
              {pctDisplay}
            </motion.p>
          </AnimatePresence>
          <p className="font-mono-num text-[11px] text-[#434A3C]">
            {stats.attended}/{stats.total} hrs
          </p>
        </div>
      </div>

      {/* Progress Bar with 75% Threshold Marker */}
      <div className="space-y-1.5">
        <div className="relative h-2.5 w-full rounded-full bg-[#E4DAC7]/65 overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${fillPct}%` }}
            transition={{ type: 'spring', stiffness: 180, damping: 24 }}
            className="h-full rounded-full"
            style={{ backgroundColor: statusMeta.barColor }}
          />
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-[#1F2418]/45"
            style={{ left: `${stats.targetPct}%` }}
            title={`Target: ${stats.targetPct}%`}
          />
        </div>

        <div className="flex items-center justify-between text-[10px] font-mono-num text-[#5C6152]">
          <span>0%</span>
          <span>Target {stats.targetPct}%</span>
          <span>100%</span>
        </div>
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
            <span className="text-[11px] font-mono-num text-[#7A3522] dark:text-[#F09A8C] pl-6">
              {recoveryInfo.label}
            </span>
          )}
        </motion.div>
      ) : (
        <p className="text-[11px] text-[#5C6152] px-0.5">
          No classes logged yet
        </p>
      )}

      {/* Semester Forecast Strip: Remaining Till End-Sem & Total Semester Sessions (Tier 3 inset) */}
      {typeof stats.totalSemesterSessions === 'number' && stats.totalSemesterSessions > 0 && (
        <div className="glass-liquid-inset rounded-2xl px-3 py-2.5 space-y-2">
          <div className="grid grid-cols-3 gap-2 text-center sm:text-left">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-[#5C6152]">Remaining</p>
              <p className="font-mono-num text-[11px] font-semibold text-[#3A4620] leading-tight whitespace-nowrap">
                {stats.totalRemainingSessions}{' '}
                {subject.type === 'Lab'
                  ? stats.totalRemainingSessions === 1
                    ? 'lab'
                    : 'labs'
                  : 'left'}
                {subject.weight > 1 && (
                  <span className="block sm:inline sm:ml-1 text-[10px] sm:text-[11px] opacity-85">
                    <span className="hidden sm:inline">· </span>
                    {stats.totalRemainingHours}h
                  </span>
                )}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-[#5C6152]">Total Sem</p>
              <p className="font-mono-num text-[11px] font-semibold text-[#1F2418] truncate">
                {stats.totalSemesterSessions} classes
              </p>
            </div>
            <div className="min-w-0 sm:text-right">
              <p className="text-[10px] uppercase tracking-wider text-[#5C6152]">End Budget</p>
              <p
                className={`font-mono-num text-[11px] font-semibold truncate ${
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

      {/* Quick Micro Log + Inspect in 3D + History */}
      <div className="pt-2 border-t border-[#E4DAC7]/75 flex items-center justify-between gap-1 sm:gap-2">
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {onInspect3D ? (
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={(e) => {
                e.stopPropagation();
                onInspect3D(subject.id);
              }}
              className={`min-h-[36px] sm:min-h-0 inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer whitespace-nowrap ${
                isInspected
                  ? 'glass-jewel-olive'
                  : 'glass-liquid-pill text-[#3A4620] hover:border-[#4F5D2F]/60'
              }`}
              title="Inspect this subject in the 3D Astrolabe"
            >
              <Compass className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
              <span className="sm:hidden">{isInspected ? '3D ✓' : '3D'}</span>
              <span className="hidden sm:inline">
                {isInspected ? 'In 3D' : '3D'}
              </span>
            </motion.button>
          ) : null}

          {onOpenHistory && (
            <motion.button
              type="button"
              data-testid="subject-history-od-btn"
              whileTap={{ scale: 0.94 }}
              onClick={(e) => {
                e.stopPropagation();
                onOpenHistory(subject);
              }}
              className="glass-liquid-pill min-h-[36px] sm:min-h-0 inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#3A4620] dark:text-[#D5DFCA] hover:border-[#4F5D2F]/55 cursor-pointer whitespace-nowrap"
              title="History, OD (Duty/Medical) & Cancelled logs"
              aria-label={`History for ${subject.code}`}
            >
              <History className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
              <span>History</span>
            </motion.button>
          )}

          {hasUndoHistory && onUndoLast && (
            <motion.button
              type="button"
              data-tour="undo-action"
              whileTap={{ scale: 0.94 }}
              onClick={(e) => {
                e.stopPropagation();
                onUndoLast(subject);
              }}
              className="glass-liquid-pill min-h-[36px] sm:min-h-0 inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold text-[#434A3C] hover:text-[#14190E] cursor-pointer"
              title="Undo latest attendance log for this course"
            >
              <RotateCcw className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
              <span className="hidden sm:inline">Undo</span>
            </motion.button>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <motion.button
            type="button"
            data-tour={isFirstCard ? 'subject-card-present-btn' : undefined}
            whileTap={{ scale: 0.94 }}
            whileHover={{ y: -1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
            onMouseEnter={() =>
              mascotCtx?.setHoverAnticipation({
                status: 'present',
                subjectCode: subject.code,
                pct: stats.percentage,
              })
            }
            onMouseLeave={() => mascotCtx?.setHoverAnticipation(null)}
            onClick={(e) => handleQuickAction(e, 'present')}
            className={`min-h-[36px] sm:min-h-0 inline-flex items-center justify-center gap-0.5 sm:gap-1 px-2 sm:px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              isPreSemester
                ? 'glass-liquid-pill pre-sem-guarded text-[#3F4F24]'
                : flashStatus === 'present'
                ? 'glass-jewel-olive'
                : 'glass-liquid-pill text-[#3F4F24] hover:border-[#3F4F24]/55'
            }`}
            title={isPreSemester ? 'Classes have not started yet — tap for What-If Simulator' : undefined}
          >
            <Check className="w-3 h-3 shrink-0" />
            <span>Present</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            whileHover={{ y: -1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
            onMouseEnter={() =>
              mascotCtx?.setHoverAnticipation({
                status: 'absent',
                subjectCode: subject.code,
                pct: stats.percentage,
              })
            }
            onMouseLeave={() => mascotCtx?.setHoverAnticipation(null)}
            onClick={(e) => handleQuickAction(e, 'absent')}
            className={`min-h-[36px] sm:min-h-0 inline-flex items-center justify-center gap-0.5 sm:gap-1 px-2 sm:px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              isPreSemester
                ? 'glass-liquid-pill pre-sem-guarded text-[#AE422B]'
                : flashStatus === 'absent'
                ? 'glass-jewel-danger'
                : 'glass-liquid-pill text-[#AE422B] hover:border-[#AE422B]/55'
            }`}
            title={isPreSemester ? 'Classes have not started yet — tap for What-If Simulator' : undefined}
          >
            <X className="w-3 h-3 shrink-0" />
            <span>Absent</span>
          </motion.button>
        </div>
      </div>
    </TiltCard>
  );
}

export default memo(SubjectCard);
