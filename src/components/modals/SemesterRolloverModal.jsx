import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  FileUp,
  Layers,
  Search,
  X,
} from 'lucide-react';
import ModalPortal from '../ui/ModalPortal';
import { formatPrettyDate, getTodayIst } from '../../utils/dateUtils';
import {
  buildLocalFallbackVnitPacks,
  buildSemesterArchive,
  groupPacksByTermBranchSection,
  mergePacksWithFallback,
} from '../../utils/timetablePacks';

export default function SemesterRolloverModal({
  state,
  subjectSummary = null,
  availablePacks = [],
  onClose,
  onConfirmRollover,
  onOpenAiScanner = null,
  onOpenManualSetup = null,
}) {
  const [step, setStep] = useState(1);
  const [archiveLabel, setArchiveLabel] = useState(() => {
    const start = state.profile?.semesterStart || '';
    const year = start ? start.slice(0, 4) : String(new Date().getFullYear());
    return state.studentProfile?.isVnitS2027 ? `Summer ${year} (Sem 2)` : `Semester (${year})`;
  });
  const [selectedPackId, setSelectedPackId] = useState(null);
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [packQuery, setPackQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const archivePreview = useMemo(
    () =>
      buildSemesterArchive({
        subjects: state.subjects || [],
        logs: state.logs || {},
        subjectStatsMap: subjectSummary?.subjectStatsMap || null,
        semesterLabel: archiveLabel.trim() || 'Completed Semester',
        semesterStart: state.profile?.semesterStart || '',
        semesterEnd: state.profile?.semesterEnd || '',
        odCountsAsPresent: state.profile?.odCountsAsPresent !== false,
        archivedAt: `${getTodayIst()}T00:00:00+05:30`,
      }),
    [
      state.subjects,
      state.logs,
      state.profile?.semesterStart,
      state.profile?.semesterEnd,
      state.profile?.odCountsAsPresent,
      subjectSummary?.subjectStatsMap,
      archiveLabel,
    ]
  );

  const packs = useMemo(
    () => mergePacksWithFallback(availablePacks, buildLocalFallbackVnitPacks()),
    [availablePacks]
  );

  const branchChoices = useMemo(() => {
    const set = new Set();
    packs.forEach((p) => {
      if (p?.branch) set.add(String(p.branch).trim().toUpperCase());
    });
    return ['ALL', ...[...set].sort((a, b) => a.localeCompare(b))];
  }, [packs]);

  const filteredPacks = useMemo(() => {
    const q = packQuery.trim().toLowerCase();
    return packs.filter((p) => {
      if (branchFilter !== 'ALL' && String(p.branch || '').toUpperCase() !== branchFilter) {
        return false;
      }
      if (!q) return true;
      return `${p.branch} ${p.sectionOrBatch || ''} ${p.section || ''} ${p.semesterLabel || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [packs, branchFilter, packQuery]);

  const termGroups = useMemo(
    () => groupPacksByTermBranchSection(filteredPacks),
    [filteredPacks]
  );

  const selectedPack = useMemo(
    () => packs.find((p) => p.packId === selectedPackId) || packs[0] || null,
    [packs, selectedPackId]
  );

  useEffect(() => {
    if (!selectedPackId && packs.length > 0) {
      const matchBranch = packs.find(
        (p) =>
          String(p.branch || '').toUpperCase() ===
          String(state.studentProfile?.branch || state.profile?.branch || '')
            .trim()
            .toUpperCase()
      );
      setSelectedPackId((matchBranch || packs[0]).packId);
    }
  }, [packs, selectedPackId, state.studentProfile?.branch, state.profile?.branch]);

  const handleConfirm = async () => {
    if (!selectedPack || submitting) return;
    setSubmitting(true);
    try {
      await onConfirmRollover?.({
        archiveSnapshot: archivePreview,
        nextPack: selectedPack,
      });
      onClose?.();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal lockScroll>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Switch or Start New Semester"
        data-testid="semester-rollover-modal"
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-2 sm:p-4 glass-modal-scrim"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.97 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="relative z-[110] w-full max-w-xl max-h-[86dvh] flex flex-col overflow-hidden glass-liquid-modal lg-sheet rounded-3xl"
        >
          {/* Sticky Header */}
          <div className="modal-sticky-header shrink-0 px-4 sm:px-5 pt-4 pb-3.5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#3F4F24] dark:text-[#9AC062] tabular-nums">
                Step {step} of 2 · Term rollover
              </p>
              <h3 className="font-display text-lg font-medium text-[#161A11] dark:text-[#F2ECE0] leading-snug mt-0.5">
                {step === 1 ? 'Archive Current Semester' : 'Pick Next Semester Pack'}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close semester rollover modal"
              className="glass-liquid-pill w-9 h-9 rounded-full flex items-center justify-center text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] dark:hover:text-[#F2ECE0] shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="modal-scroll-body flex-1 overflow-y-auto px-4 sm:px-5 pb-5 space-y-4">
            {step === 1 ? (
              <>
                <p className="text-xs text-[#4A5042] dark:text-[#A5AE98] leading-relaxed">
                  Your completed semester will be saved as a read-only snapshot under{' '}
                  <strong className="text-[#161A11] dark:text-[#F2ECE0]">Past Semesters</strong> in
                  Settings. Your profile, theme, avatar preference, Companion XP, and push settings stay intact.
                </p>

                <div>
                  <label htmlFor="rollover-archive-label" className="block text-xs font-medium text-[#4A5042] dark:text-[#A5AE98] mb-1.5">
                    Archive label
                  </label>
                  <input
                    id="rollover-archive-label"
                    type="text"
                    value={archiveLabel}
                    onChange={(e) => setArchiveLabel(e.target.value)}
                    placeholder="e.g., Summer 2027 (Sem 2)"
                    className="w-full px-3.5 py-2.5 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-sm text-[#161A11] dark:text-[#F2ECE0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 dark:focus-visible:ring-[#8FB359]/60 focus-visible:border-[#3F4F24]"
                  />
                </div>

                {/* Term Snapshot Card */}
                <div className="glass-liquid-inset rounded-2xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[#4A5042] dark:text-[#A5AE98]">
                      <Calendar className="w-3.5 h-3.5 text-[#3F4F24] dark:text-[#9AC062]" />
                      {archivePreview.semesterStart
                        ? formatPrettyDate(archivePreview.semesterStart, true)
                        : '—'}{' '}
                      →{' '}
                      {archivePreview.semesterEnd
                        ? formatPrettyDate(archivePreview.semesterEnd, true)
                        : '—'}
                    </span>
                    <span className="font-mono-num text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062]">
                      {archivePreview.totalAttendedHours}/{archivePreview.totalHeldHours} hrs
                    </span>
                  </div>

                  {archivePreview.subjectsSummary.length === 0 ? (
                    <p className="text-xs text-[#5C6152] dark:text-[#A5AE98] py-2 text-center">
                      No courses in the current term yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] max-h-52 overflow-y-auto pr-1">
                      {archivePreview.subjectsSummary.map((s, idx) => (
                        <div
                          key={`${s.code}_${s.type}_${idx}`}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-mono-num font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                              {s.code}
                            </span>{' '}
                            <span className="text-[11px] text-[#5C6152] dark:text-[#A5AE98]">
                              · {s.type}
                            </span>
                            <p className="text-[11px] text-[#4A5042] dark:text-[#A5AE98] truncate">
                              {s.name}
                            </p>
                          </div>
                          <div className="text-right shrink-0 font-mono-num">
                            <p className="font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                              {s.pct !== null ? `${s.pct.toFixed(1)}%` : '—'}
                            </p>
                            <p className="text-[10px] text-[#5C6152] dark:text-[#A5AE98]">
                              {s.attendedHours}/{s.heldHours}h
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <p className="text-xs text-[#4A5042] dark:text-[#A5AE98] leading-relaxed">
                  Choose an official preloaded VNIT pack to start fresh logs immediately, or use the AI scanner / manual setup for custom branches.
                </p>

                {/* Compact Search & Branch Filter Chips */}
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#5C6152] dark:text-[#A5AE98] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      type="text"
                      aria-label="Filter branch, section or batch"
                      value={packQuery}
                      onChange={(e) => setPackQuery(e.target.value)}
                      placeholder="Filter branch, section or batch…"
                      className="w-full pl-8 pr-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs text-[#161A11] dark:text-[#F2ECE0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 dark:focus-visible:ring-[#8FB359]/60 focus-visible:border-[#3F4F24]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {branchChoices.map((b) => {
                      const active = branchFilter === b;
                      return (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setBranchFilter(b)}
                          className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-semibold transition-[transform,opacity,background-color,border-color,color] cursor-pointer whitespace-nowrap ${
                            active
                              ? 'glass-jewel-olive'
                              : 'glass-liquid-pill text-[#4A5042] dark:text-[#D5DFCA]'
                          }`}
                        >
                          {b === 'ALL' ? 'All Branches' : b}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3">
                  {termGroups.length === 0 ? (
                    <p className="text-xs text-[#5C6152] dark:text-[#A5AE98] text-center py-4 glass-liquid-inset rounded-2xl">
                      No matching packs found.
                    </p>
                  ) : (
                    termGroups.map((term) => (
                      <div key={term.semesterLabel} className="space-y-2.5">
                        <p className="text-xs font-medium text-[#3F4F24] dark:text-[#9AC062]">
                          {term.semesterLabel}
                        </p>
                        <div className="space-y-2.5">
                          {term.branches.map((bg) => (
                            <div key={bg.branch} className="space-y-1.5">
                              {bg.sections.map((sec) => (
                                <div key={`${bg.branch}_${sec.section}`} className="space-y-1">
                                  <p className="text-[10px] font-semibold text-[#5C6152] dark:text-[#A5AE98] px-0.5">
                                    {bg.branch} · Section {sec.section}
                                  </p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    {sec.packs.map((pack) => {
                                      const active = selectedPack?.packId === pack.packId;
                                      const batchLabel = pack.sectionOrBatch || `Batch ${pack.batchNumber || 1}`;
                                      return (
                                        <button
                                          key={pack.packId}
                                          type="button"
                                          onClick={() => setSelectedPackId(pack.packId)}
                                          className={`text-left rounded-2xl p-2.5 border transition-[transform,opacity,background-color,border-color,color] cursor-pointer ${
                                            active
                                              ? 'glass-jewel-olive border-[#3F4F24]/50'
                                              : 'glass-liquid-inset border-black/[0.06] dark:border-white/[0.10] hover:border-[#3F4F24]/40'
                                          }`}
                                        >
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs font-semibold truncate">
                                              {batchLabel}
                                            </span>
                                            <span
                                              className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded-full shrink-0 ${
                                                active
                                                  ? 'bg-white/20 text-[#FCF9F2]'
                                                  : 'bg-black/[0.06] dark:bg-white/[0.10] text-[#4A5042] dark:text-[#A5AE98]'
                                              }`}
                                            >
                                              v{pack.version || 1}
                                            </span>
                                          </div>
                                          <p
                                            className={`text-[11px] mt-0.5 truncate ${
                                              active
                                                ? 'text-[#FCF9F2]/85'
                                                : 'text-[#5C6152] dark:text-[#A5AE98]'
                                            }`}
                                          >
                                            {pack.subjects?.length || 0} subjects ·{' '}
                                            {pack.semesterStart ? formatPrettyDate(pack.semesterStart) : 'TBD'}
                                          </p>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {(onOpenAiScanner || onOpenManualSetup) && (
                  <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#5C6152] dark:text-[#A5AE98]">
                      Branch not listed?
                    </span>
                    <div className="flex items-center gap-2">
                      {onOpenAiScanner && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose?.();
                            onOpenAiScanner();
                          }}
                          className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062] cursor-pointer"
                        >
                          <FileUp className="w-3 h-3" />
                          <span>Scan with AI</span>
                        </button>
                      )}
                      {onOpenManualSetup && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose?.();
                            onOpenManualSetup();
                          }}
                          className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold text-[#4A5042] dark:text-[#D5DFCA] cursor-pointer"
                        >
                          <Layers className="w-3 h-3" />
                          <span>Manual Setup</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Sticky Footer Actions */}
          <div className="shrink-0 px-4 sm:px-5 py-3.5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
            {step === 2 ? (
              <button
                type="button"
                onClick={() => setStep(1)}
                className="glass-liquid-pill min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-[#4A5042] dark:text-[#D5DFCA] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="glass-liquid-pill min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold text-[#4A5042] dark:text-[#D5DFCA] cursor-pointer"
              >
                Cancel
              </button>
            )}

            {step === 1 ? (
              <button
                type="button"
                onClick={() => setStep(2)}
                className="glass-jewel-olive min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
              >
                <span>Next: Choose Pack</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={!selectedPack || submitting}
                onClick={handleConfirm}
                className="glass-jewel-olive min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{submitting ? 'Archiving…' : 'Archive & Start Fresh'}</span>
              </button>
            )}
          </div>
        </motion.div>
      </div>
    </ModalPortal>
  );
}
