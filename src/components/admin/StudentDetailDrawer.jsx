import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  CalendarDays,
  Flame,
  GraduationCap,
  Heart,
  ShieldAlert,
  X,
} from 'lucide-react';
import ModalPortal from '../ui/ModalPortal';
import ComponentTypeBadge from '../ui/ComponentTypeBadge';
import { STATUS_COLORS } from '../../utils/attendanceMath';
import { formatLastActiveLabel } from '../../utils/adminAnalytics';
import { formatLastSeen, getInitials, isUserOnline } from '../../utils/presence';

export default function StudentDetailDrawer({ student, onClose }) {
  const [filterMode, setFilterMode] = useState('All');
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setFilterMode('All');
    setAvatarFailed(false);
  }, [student?.uid]);

  useEffect(() => {
    if (!student) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [student, onClose]);

  const counts = useMemo(() => {
    const entries = student?.subjectList || [];
    let atRisk = 0;
    let lectures = 0;
    let labs = 0;
    let tutorials = 0;
    entries.forEach(({ subject, stats }) => {
      if (stats?.total > 0 && stats?.status === 'danger') atRisk += 1;
      const t = String(subject?.type || '').toLowerCase();
      if (t === 'lab') labs += 1;
      else if (t === 'tutorial') tutorials += 1;
      else lectures += 1;
    });
    return { total: entries.length, atRisk, lectures, labs, tutorials };
  }, [student]);

  const sortedAndFilteredSubjects = useMemo(() => {
    const entries = [...(student?.subjectList || [])];
    // Sort <75% subjects first, then borderline, safe, and unlogged
    const statusOrder = { danger: 0, borderline: 1, safe: 2, unlogged: 3 };
    entries.sort((a, b) => {
      const sa = statusOrder[a.stats?.status || 'unlogged'] ?? 9;
      const sb = statusOrder[b.stats?.status || 'unlogged'] ?? 9;
      if (sa !== sb) return sa - sb;
      const pa = a.stats?.percentage ?? 999;
      const pb = b.stats?.percentage ?? 999;
      return pa - pb;
    });

    if (filterMode === 'All') return entries;
    if (filterMode === 'At Risk') {
      return entries.filter(({ stats }) => stats?.total > 0 && stats?.status === 'danger');
    }
    if (filterMode === 'Lectures') {
      return entries.filter(
        ({ subject }) => String(subject?.type || 'Lecture').toLowerCase() === 'lecture'
      );
    }
    if (filterMode === 'Labs') {
      return entries.filter(({ subject }) => String(subject?.type || '').toLowerCase() === 'lab');
    }
    if (filterMode === 'Tutorials') {
      return entries.filter(
        ({ subject }) => String(subject?.type || '').toLowerCase() === 'tutorial'
      );
    }
    return entries;
  }, [student, filterMode]);

  if (!student) return null;

  const isMobileSheet =
    typeof window !== 'undefined' ? window.innerWidth < 768 : false;

  const lastActiveText = formatLastActiveLabel(student.lastActiveDate, student.lastUpdatedMs);
  const sectionBatchText = [
    student.section || null,
    student.batch ? `P${student.batch}/T${student.batch}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] flex items-end md:items-stretch justify-center md:justify-end glass-modal-scrim"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={`Attendance breakdown for ${student.name}`}
          initial={isMobileSheet ? { y: '100%' } : { x: '100%' }}
          animate={isMobileSheet ? { y: 0 } : { x: 0 }}
          exit={isMobileSheet ? { y: '100%' } : { x: '100%' }}
          transition={{ type: 'spring', damping: 28, stiffness: 280 }}
          className="w-full md:max-w-lg max-h-[90dvh] md:max-h-none md:h-full rounded-t-[28px] md:rounded-t-none md:rounded-l-[28px] glass-liquid-modal border-t md:border-t-0 md:border-l border-white/75 p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] overflow-y-auto space-y-5 overscroll-contain shadow-2xl"
        >
          {/* Mobile Pull Handle */}
          <div className="md:hidden w-10 h-1 rounded-full bg-[#1C2214]/20 mx-auto -mt-1 mb-1" />

          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0">
                {student.photoURL && !avatarFailed ? (
                  <img
                    src={student.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-12 h-12 rounded-full object-cover border border-[#E4DAC7]"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-[#3F4F24] text-[#FAF7F0] text-sm font-semibold flex items-center justify-center">
                    {getInitials(student.name)}
                  </div>
                )}
                {isUserOnline(student.presence) && (
                  <span
                    title="Online now"
                    className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-[#FAF7F0] dark:ring-[#181D14] animate-pulse"
                  />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-xl font-semibold text-[#161A11] truncate">
                  {student.name}
                </h3>
                <p className="text-xs text-[#5C6152] truncate">
                  {student.email} ·{' '}
                  <span
                    className={
                      isUserOnline(student.presence)
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : ''
                    }
                  >
                    {formatLastSeen(student.presence)}
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#3F4F24]/12 text-[#2E3B18] text-[11px] font-semibold">
                    <GraduationCap className="w-3 h-3" />
                    <span>{student.college}</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full glass-liquid-pill text-[11px] font-semibold text-[#3A4620]">
                    {student.branch}
                    {sectionBatchText ? ` · ${sectionBatchText}` : ''}
                  </span>
                  <span className="px-2 py-0.5 rounded-full glass-liquid-inset text-[11px] font-medium text-[#4A5042]">
                    {student.year}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close student inspector"
              className="w-10 h-10 inline-flex items-center justify-center rounded-full glass-liquid-pill hover:border-[#3F4F24]/50 text-[#4A5042] hover:text-[#161A11] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Activity, Streak, Bond & 75% Summary Ledger */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="glass-liquid-inset rounded-2xl p-3">
              <p className="text-[10px] uppercase tracking-wider text-[#5C6152] font-semibold">
                Subjects ≥{student.targetPct}%
              </p>
              <p className="font-mono-num text-base font-semibold text-[#161A11] mt-0.5">
                {student.safeCount}/{student.trackedCount}
              </p>
            </div>
            <div className="glass-liquid-inset rounded-2xl p-3">
              <p className="text-[10px] uppercase tracking-wider text-[#5C6152] font-semibold">
                Below {student.targetPct}%
              </p>
              <p
                className={`font-mono-num text-base font-semibold mt-0.5 ${
                  student.atRiskCount > 0 ? 'text-[#AE422B]' : 'text-[#3F4F24]'
                }`}
              >
                {student.atRiskCount}
              </p>
            </div>
            <div className="glass-liquid-inset rounded-2xl p-3">
              <p className="text-[10px] uppercase tracking-wider text-[#5C6152] font-semibold inline-flex items-center gap-1">
                <CalendarDays className="w-3 h-3" />
                Last Active
              </p>
              <p className="font-mono-num text-xs font-semibold text-[#161A11] mt-1 truncate">
                {lastActiveText}
              </p>
            </div>
            <div className="glass-liquid-inset rounded-2xl p-3">
              <p className="text-[10px] uppercase tracking-wider text-[#5C6152] font-semibold inline-flex items-center gap-1">
                <Flame className="w-3 h-3 text-[#B5741A]" />
                Streak · Bond
              </p>
              <p className="font-mono-num text-xs font-semibold text-[#161A11] mt-1 inline-flex items-center gap-1.5">
                <span>{student.streak || 0}d</span>
                <span className="text-[#8A8D80]">·</span>
                <span className="inline-flex items-center gap-0.5 text-[#8E3B52]">
                  <Heart className="w-3 h-3 fill-current" />
                  Lvl {student.bondLevel || 1}
                </span>
              </p>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#4A5042]">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Subject-Wise 75% Ledger ({counts.total})</span>
              </div>
              {student.lowestSubjectPct !== null && (
                <span className="font-mono-num text-[11px] font-semibold text-[#4A5042]">
                  Lowest:{' '}
                  <span style={{ color: STATUS_COLORS[student.lowestStatus]?.hex }}>
                    {student.lowestSubjectCode ? `${student.lowestSubjectCode} ` : ''}
                    {student.lowestSubjectPct.toFixed(1)}%
                  </span>
                </span>
              )}
            </div>

            {counts.total > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {[
                  { id: 'All', label: `All (${counts.total})` },
                  ...(counts.atRisk > 0 ? [{ id: 'At Risk', label: `At Risk (${counts.atRisk})` }] : []),
                  ...(counts.lectures > 0
                    ? [{ id: 'Lectures', label: `Lectures (${counts.lectures})` }]
                    : []),
                  ...(counts.labs > 0 ? [{ id: 'Labs', label: `Labs (${counts.labs})` }] : []),
                  ...(counts.tutorials > 0
                    ? [{ id: 'Tutorials', label: `Tutorials (${counts.tutorials})` }]
                    : []),
                ].map((pill) => {
                  const active = filterMode === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setFilterMode(pill.id)}
                      className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                        active
                          ? 'glass-jewel-olive'
                          : 'glass-liquid-pill text-[#3A4620] hover:border-[#3F4F24]/55'
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Subject Rows */}
          <div className="space-y-2.5">
            {sortedAndFilteredSubjects.length === 0 ? (
              <div className="glass-liquid-inset text-xs text-[#4A5042] p-5 rounded-2xl text-center">
                {counts.total === 0
                  ? 'This student has not set up any subjects yet.'
                  : `No subjects match the "${filterMode}" filter.`}
              </div>
            ) : (
              sortedAndFilteredSubjects.map(({ subject, stats }) => {
                const meta = STATUS_COLORS[stats?.status || 'unlogged'];
                const isDanger = stats?.total > 0 && stats?.status === 'danger';
                const isLab = String(subject?.type || '').toLowerCase() === 'lab';
                const unitWord = isLab ? 'lab' : 'class';
                const pluralWord = isLab ? 'labs' : 'classes';

                let guidanceText = 'No classes logged yet';
                let guidanceTone = 'text-[#5C6152]';
                if (stats?.total > 0) {
                  if (stats.percentage + 1e-9 >= (stats.targetPct || 75)) {
                    if (stats.safeSkipsSessions > 0) {
                      guidanceText = `Safe to skip ${stats.safeSkipsSessions} ${
                        stats.safeSkipsSessions === 1 ? unitWord : pluralWord
                      }${subject.weight > 1 ? ` (${stats.safeSkipsHours}h)` : ''}`;
                      guidanceTone = 'text-[#3A4620]';
                    } else {
                      guidanceText = 'On threshold — attend next class';
                      guidanceTone = 'text-[#8E5B12]';
                    }
                  } else {
                    guidanceText = `Needs ${stats.mustAttendSessions} ${
                      stats.mustAttendSessions === 1 ? unitWord : pluralWord
                    } in a row for ${stats.targetPct || 75}%${
                      subject.weight > 1 ? ` (${stats.mustAttendHours}h)` : ''
                    }`;
                    guidanceTone = 'text-[#872E1B]';
                  }
                }

                return (
                  <div
                    key={subject.id}
                    className={`glass-liquid-inset p-3.5 rounded-2xl space-y-2 border ${
                      isDanger ? 'border-[#AE422B]/35 bg-[#FBF2EE]/80' : 'border-white/55'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-num text-[11px] font-semibold text-[#3F4F24]">
                            {subject.code}
                          </span>
                          <ComponentTypeBadge type={subject.type} weight={subject.weight} />
                          <span className="font-mono-num text-[10px] text-[#5C6152]">
                            · {subject.weight || 1}h
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#161A11] mt-0.5 leading-snug">
                          {subject.name}
                        </p>
                      </div>

                      <div className="text-right font-mono-num shrink-0">
                        <p className="text-base font-semibold" style={{ color: meta.hex }}>
                          {stats?.percentage !== null
                            ? `${stats.percentage.toFixed(1)}%`
                            : '—'}
                        </p>
                        <p className="text-[11px] text-[#5C6152]">
                          {stats?.attended ?? 0}/{stats?.total ?? 0} hrs
                        </p>
                      </div>
                    </div>

                    <div className="relative h-2 w-full rounded-full bg-[#E4DAC7]/70 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${
                            stats?.percentage !== null
                              ? Math.min(100, Math.max(0, stats.percentage))
                              : 0
                          }%`,
                          backgroundColor: meta.barColor,
                        }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[#1F2418]/50"
                        style={{ left: `${student.targetPct}%` }}
                      />
                    </div>

                    <div className={`flex items-center gap-1.5 text-[11px] font-medium ${guidanceTone}`}>
                      {isDanger && <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-[#AE422B]" />}
                      <span>{guidanceText}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </motion.div>
      </div>
    </ModalPortal>
  );
}
