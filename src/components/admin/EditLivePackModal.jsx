import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Database, Layers, Plus, Send, Trash2, X } from 'lucide-react';
import ModalPortal from '../ui/ModalPortal';
import WeeklyTimetableBuilder from '../timetable/WeeklyTimetableBuilder';
import {
  saveTimetablePackViaApi,
  syncTimetablePackViaApi,
} from '../../utils/firestoreSync';
import { VNIT_TIME_SLOTS } from '../../data/vnitS2027Preset';

export default function EditLivePackModal({
  pack,
  user = null,
  isOnline = true,
  onClose,
  onPublished,
  onShowToast,
}) {
  const [branch, setBranch] = useState(pack?.branch || '');
  const [sectionOrBatch, setSectionOrBatch] = useState(pack?.sectionOrBatch || '');
  const [yearLabel, setYearLabel] = useState(pack?.yearLabel || '1st Year');
  const [semesterLabel, setSemesterLabel] = useState(pack?.semesterLabel || '');
  const [semesterStart, setSemesterStart] = useState(pack?.semesterStart || '');
  const [semesterEnd, setSemesterEnd] = useState(pack?.semesterEnd || '');
  const [changelog, setChangelog] = useState('');
  const [subjects, setSubjects] = useState(() => (pack?.subjects || []).map((s) => ({ ...s })));
  const [timeSlots, setTimeSlots] = useState(() =>
    Array.isArray(pack?.timeSlots) && pack.timeSlots.length > 0
      ? pack.timeSlots.map((s) => ({ ...s }))
      : VNIT_TIME_SLOTS.map((s) => ({ ...s }))
  );
  const [timetable, setTimetable] = useState(() =>
    JSON.parse(JSON.stringify(pack?.timetable || { Mon: [], Tue: [], Wed: [], Thu: [], Fri: [], Sat: [] }))
  );
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState('Lecture');
  const [savingMode, setSavingMode] = useState(null); // null | 'save' | 'sync'
  const [statusSummary, setStatusSummary] = useState(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!pack) return null;
  const nextVersion = (Number(pack.version) || 1) + 1;

  const handleAddSubject = (e) => {
    e.preventDefault();
    const cleanCode = newCode.trim().toUpperCase();
    const cleanName = newName.trim();
    if (!cleanCode || !cleanName) return;
    const suffix = newType === 'Lab' ? 'P' : newType === 'Tutorial' ? 'T' : 'L';
    const id = `${cleanCode}-${suffix}`;
    if (subjects.some((s) => s.id === id)) {
      onShowToast?.(`${id} already exists in this pack.`, 'error');
      return;
    }
    setSubjects((prev) => [
      ...prev,
      {
        id,
        code: cleanCode,
        name: cleanName,
        type: newType,
        componentType: newType.toLowerCase(),
        weight: newType === 'Lab' ? 2 : 1,
        initialAttended: 0,
        initialTotal: 0,
      },
    ]);
    setNewCode('');
    setNewName('');
  };

  const handleRemoveSubject = (subId) => {
    setSubjects((prev) => prev.filter((s) => s.id !== subId));
    setTimetable((prev) => {
      const next = {};
      Object.entries(prev).forEach(([day, list]) => {
        next[day] = (Array.isArray(list) ? list : []).filter((item) => item.subjectId !== subId);
      });
      return next;
    });
  };

  const handleSave = async ({ syncAfter = false } = {}) => {
    if (!isOnline || savingMode) return;
    setSavingMode(syncAfter ? 'sync' : 'save');
    setStatusSummary(null);
    try {
      const saved = await saveTimetablePackViaApi(
        pack.packId,
        {
          ...pack,
          branch: branch.trim().toUpperCase() || pack.branch,
          sectionOrBatch: sectionOrBatch.trim(),
          yearLabel: yearLabel.trim(),
          semesterLabel: semesterLabel.trim(),
          semesterStart: semesterStart.trim(),
          semesterEnd: semesterEnd.trim(),
          changelog: changelog.trim() || `Updated to v${nextVersion}.`,
          subjects,
          timeSlots,
          timetable,
        },
        user
      );

      if (!syncAfter) {
        const savedSummary = { version: saved.version, savedOnly: true, updatedAt: Date.now() };
        setStatusSummary(savedSummary);
        onShowToast?.(`Saved ${saved.packId} v${saved.version}!`);
        onPublished?.(saved, savedSummary);
        return;
      }

      const syncRes = await syncTimetablePackViaApi(saved.packId, user);
      const syncSummary = {
        version: saved.version,
        synced: syncRes.synced ?? 0,
        alreadyUpToDate: syncRes.alreadyUpToDate ?? 0,
        skippedCustomEdited: syncRes.skippedCustomEdited ?? 0,
        errors: syncRes.errors ?? 0,
        errorSamples: Array.isArray(syncRes.errorSamples) ? syncRes.errorSamples : [],
        updatedAt: Date.now(),
      };
      setStatusSummary(syncSummary);
      onShowToast?.(`Saved v${saved.version} · ${syncRes.message || 'Sync complete'}`);
      onPublished?.(saved, syncSummary);
    } catch (err) {
      const errSummary = {
        error: err?.message || 'Could not save updated pack.',
        errors: 1,
        errorSamples: [],
      };
      setStatusSummary(errSummary);
      onShowToast?.(errSummary.error, 'error');
    } finally {
      setSavingMode(null);
    }
  };

  return (
    <ModalPortal lockScroll>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${pack.packId}`}
        data-testid="edit-live-pack-modal"
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-2 sm:p-4 glass-modal-scrim"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.97 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="relative z-[110] w-full max-w-4xl max-h-[90dvh] flex flex-col overflow-hidden glass-liquid-modal lg-sheet rounded-3xl"
        >
          <div className="modal-sticky-header shrink-0 px-4 sm:px-5 pt-4 pb-3.5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display text-lg font-medium text-[#161A11] dark:text-[#F2ECE0] truncate">
                <span className="font-mono-num">{pack.packId}</span>
              </h3>
              <p className="text-xs text-[#4A5042] dark:text-[#A5AE98] tabular-nums">
                Version v{pack.version || 1} → v{nextVersion}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Edit Live Pack modal"
              className="glass-liquid-pill w-9 h-9 rounded-full flex items-center justify-center text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="modal-scroll-body flex-1 overflow-y-auto px-4 sm:px-5 pb-5 space-y-4">
            {/* Metadata */}
            <div className="glass-liquid-inset rounded-2xl p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label htmlFor="edit-pack-branch" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
                  Branch
                </label>
                <input
                  id="edit-pack-branch"
                  type="text"
                  spellCheck={false}
                  autoComplete="off"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] text-xs"
                />
              </div>
              <div>
                <label htmlFor="edit-pack-section" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
                  Section / Batch
                </label>
                <input
                  id="edit-pack-section"
                  type="text"
                  spellCheck={false}
                  autoComplete="off"
                  value={sectionOrBatch}
                  onChange={(e) => setSectionOrBatch(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] text-xs"
                />
              </div>
              <div>
                <label htmlFor="edit-pack-year" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
                  Year
                </label>
                <input
                  id="edit-pack-year"
                  type="text"
                  value={yearLabel}
                  onChange={(e) => setYearLabel(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] text-xs"
                />
              </div>
              <div>
                <label htmlFor="edit-pack-semester" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
                  Semester label
                </label>
                <input
                  id="edit-pack-semester"
                  type="text"
                  value={semesterLabel}
                  onChange={(e) => setSemesterLabel(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] text-xs"
                />
              </div>
              <div>
                <label htmlFor="edit-pack-start" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
                  Semester start
                </label>
                <input
                  id="edit-pack-start"
                  type="date"
                  value={semesterStart}
                  onChange={(e) => setSemesterStart(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] font-mono-num text-xs"
                />
              </div>
              <div>
                <label htmlFor="edit-pack-end" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
                  Semester end
                </label>
                <input
                  id="edit-pack-end"
                  type="date"
                  value={semesterEnd}
                  onChange={(e) => setSemesterEnd(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] font-mono-num text-xs"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-2">
                <label htmlFor="edit-pack-changelog" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
                  Changelog (shown to students)
                </label>
                <input
                  id="edit-pack-changelog"
                  type="text"
                  placeholder="e.g., Moved CSLA102 Lab to Wed 10:00"
                  value={changelog}
                  onChange={(e) => setChangelog(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] text-xs"
                />
              </div>
            </div>

            {/* Quick Subjects Add/Remove */}
            <div className="glass-liquid-inset rounded-2xl p-3.5 space-y-2.5">
              <p className="text-xs font-medium text-[#3F4F24] dark:text-[#9AC062] tabular-nums">
                Subjects ({subjects.length})
              </p>
              <form onSubmit={handleAddSubject} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  aria-label="Course code"
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="Code (CSLA102)"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  className="sm:col-span-3 px-2.5 py-1.5 rounded-xl bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] font-mono-num text-xs"
                />
                <input
                  type="text"
                  aria-label="Course name"
                  placeholder="Course name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="sm:col-span-5 px-2.5 py-1.5 rounded-xl bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] text-xs"
                />
                <select
                  aria-label="Component type"
                  value={newType}
                  onChange={(e) => setNewType(e.target.value)}
                  className="sm:col-span-2 px-2 py-1.5 rounded-xl bg-white/60 dark:bg-[#1C2217] border border-black/[0.08] dark:border-white/[0.12] text-xs"
                >
                  <option value="Lecture">Lecture</option>
                  <option value="Lab">Lab</option>
                  <option value="Tutorial">Tutorial</option>
                </select>
                <button
                  type="submit"
                  className="sm:col-span-2 glass-liquid-pill inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-[#3F4F24] dark:text-[#9AC062] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </form>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {subjects.map((s) => (
                  <span
                    key={s.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/60 dark:bg-black/25 border border-black/[0.06] text-[10px] font-medium"
                  >
                    <strong className="font-mono-num">{s.code}</strong>
                    <span className="opacity-70">{s.type}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveSubject(s.id)}
                      className="opacity-60 hover:text-[#AE422B] cursor-pointer"
                      aria-label={`Remove ${s.code}`}
                    >
                      <Trash2 className="w-2.5 h-2.5" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            {/* Visual Weekly Timetable Grid Editor */}
            <WeeklyTimetableBuilder
              subjects={subjects}
              timeSlots={timeSlots}
              timetable={timetable}
              onChangeTimetable={setTimetable}
              onChangeTimeSlots={setTimeSlots}
            />
          </div>

          {statusSummary && (
            <div
              role="status"
              aria-live="polite"
              data-testid="edit-pack-sync-summary"
              className={`mx-4 sm:mx-5 mb-2 rounded-xl px-3 py-2 text-[11px] space-y-1 border ${
                statusSummary.error || (Number(statusSummary.errors) || 0) > 0
                  ? 'bg-[#AE422B]/10 border-[#AE422B]/30 text-[#872E1B] dark:text-[#F8B4A6]'
                  : 'bg-[#3F4F24]/10 dark:bg-[#8FB359]/14 border-[#3F4F24]/25 dark:border-[#8FB359]/30 text-[#2E3B18] dark:text-[#D1EC9E]'
              }`}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-num">
                {statusSummary.version !== undefined && (
                  <span className="font-bold">v{statusSummary.version} saved</span>
                )}
                {statusSummary.synced !== undefined && (
                  <span>synced: <strong>{statusSummary.synced}</strong></span>
                )}
                {statusSummary.alreadyUpToDate !== undefined && (
                  <span>up-to-date: <strong>{statusSummary.alreadyUpToDate}</strong></span>
                )}
                {statusSummary.skippedCustomEdited !== undefined && (
                  <span>custom-skipped: <strong>{statusSummary.skippedCustomEdited}</strong></span>
                )}
                {statusSummary.errors !== undefined && (
                  <span>errors: <strong>{statusSummary.errors}</strong></span>
                )}
                {statusSummary.savedOnly && (
                  <span className="font-sans">Saved to Firestore (students not synced yet).</span>
                )}
              </div>
              {statusSummary.error && <p className="font-sans">{statusSummary.error}</p>}
              {Array.isArray(statusSummary.errorSamples) && statusSummary.errorSamples.length > 0 && (
                <ul className="pl-3 list-disc font-mono-num text-[10px] space-y-0.5">
                  {statusSummary.errorSamples.map((s, idx) => (
                    <li key={`${s.uid}_${idx}`}><strong>{s.uid}:</strong> {s.error}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="shrink-0 px-4 sm:px-5 py-3.5 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              className="glass-liquid-pill min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
            >
              {statusSummary && !statusSummary.error ? 'Done' : 'Cancel'}
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="edit-pack-save-only-btn"
                disabled={Boolean(savingMode) || !isOnline}
                onClick={() => handleSave({ syncAfter: false })}
                className="glass-liquid-pill min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-[#3F4F24] dark:text-[#C5E395] disabled:opacity-50 cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{savingMode === 'save' ? 'Saving…' : 'Save Only'}</span>
              </button>
              <button
                type="button"
                data-testid="edit-pack-save-and-sync-btn"
                disabled={Boolean(savingMode) || !isOnline}
                onClick={() => handleSave({ syncAfter: true })}
                className="glass-jewel-olive min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{savingMode === 'sync' ? 'Saving & Syncing…' : `Save & Sync Students`}</span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </ModalPortal>
  );
}
