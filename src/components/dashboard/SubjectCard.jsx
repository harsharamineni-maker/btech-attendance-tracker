import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, X, ShieldAlert, Sparkles, Compass } from 'lucide-react';
import TiltCard from '../ui/TiltCard';
import { STATUS_COLORS } from '../../utils/attendanceMath';

export default function SubjectCard({
  subject,
  stats,
  isInspected = false,
  onInspect3D = null,
  onQuickLog,
}) {
  const [flashStatus, setFlashStatus] = useState(null);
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

  const handleQuickAction = (status) => {
    setFlashStatus(status);
    onQuickLog(subject, status);
    setTimeout(() => setFlashStatus(null), 500);
  };

  let adviceText = 'No classes logged yet — tap today’s schedule or quick log below.';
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
      className={`p-4 sm:p-5 flex flex-col justify-between gap-3.5 sm:gap-4 ${
        isInspected ? 'ring-2 ring-[#4F5D2F]/60' : ''
      }`}
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-2.5 sm:gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
            <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#E4DAC7]/65 text-[#3A4620]">
              {subject.code}
            </span>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#F4EFE6] border border-[#E4DAC7] text-[#5C6152]">
              {subject.type} · {subject.weight}h
            </span>
          </div>
          <h3 className="font-display text-base sm:text-lg font-semibold text-[#1F2418] leading-snug line-clamp-2">
            {subject.name}
          </h3>
        </div>

        <div className="text-right shrink-0">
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
          <p className="font-mono-num text-[11px] text-[#5C6152]">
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
      <motion.div
        key={adviceText}
        initial={{ opacity: 0.7 }}
        animate={{ opacity: 1 }}
        className={`rounded-xl px-3 py-2.5 border text-xs font-medium flex items-start gap-2 ${statusMeta.badgeBg}`}
      >
        {stats.status === 'danger' ? (
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        ) : (
          <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
        )}
        <span className={adviceTone}>{adviceText}</span>
      </motion.div>

      {/* Semester Forecast Strip: Remaining Till End-Sem & Total Semester Sessions */}
      {typeof stats.totalSemesterSessions === 'number' && stats.totalSemesterSessions > 0 && (
        <div className="rounded-xl px-3 py-2.5 bg-[#F4EFE6]/85 border border-[#E4DAC7]/90 space-y-2">
          <div className="grid grid-cols-3 gap-2 text-center sm:text-left">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-[#5C6152]">Remaining</p>
              <p className="font-mono-num text-[11px] font-semibold text-[#3A4620] truncate">
                {stats.totalRemainingSessions}{' '}
                {subject.type === 'Lab'
                  ? stats.totalRemainingSessions === 1
                    ? 'lab'
                    : 'labs'
                  : 'left'}
                {subject.weight > 1 ? ` · ${stats.totalRemainingHours}h` : ''}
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

      {/* Quick Micro Log + Inspect in 3D */}
      <div className="pt-1.5 border-t border-[#E4DAC7]/75 flex flex-wrap items-center justify-between gap-2">
        {onInspect3D ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={() => onInspect3D(subject.id)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
              isInspected
                ? 'bg-[#3A4620] text-[#FAF7F0] border-[#3A4620]'
                : 'bg-[#FAF7F0] text-[#3A4620] border-[#E4DAC7] hover:border-[#4F5D2F]'
            }`}
            title="Inspect this subject in the 3D Astrolabe"
          >
            <Compass className="w-3 h-3" />
            <span>{isInspected ? 'In 3D View' : 'Inspect in 3D'}</span>
          </motion.button>
        ) : (
          <span className="text-[11px] text-[#5C6152]">Quick log ({subject.weight}h):</span>
        )}

        <div className="flex items-center gap-1.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            whileHover={{ y: -1 }}
            onClick={() => handleQuickAction('present')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
              flashStatus === 'present'
                ? 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620]'
                : 'bg-[#F4EFE6] text-[#4F5D2F] border-[#E4DAC7] hover:bg-[#4F5D2F] hover:text-[#FAF7F0]'
            }`}
          >
            <Check className="w-3 h-3" />
            <span>Present</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            whileHover={{ y: -1 }}
            onClick={() => handleQuickAction('absent')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
              flashStatus === 'absent'
                ? 'bg-[#B8543B] text-[#FAF7F0] border-[#8E3B27]'
                : 'bg-[#F4EFE6] text-[#B8543B] border-[#E4DAC7] hover:bg-[#B8543B] hover:text-[#FAF7F0]'
            }`}
          >
            <X className="w-3 h-3" />
            <span>Absent</span>
          </motion.button>
        </div>
      </div>
    </TiltCard>
  );
}
