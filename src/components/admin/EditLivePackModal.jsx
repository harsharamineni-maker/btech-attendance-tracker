import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Layers, Plus, Send, Trash2, X } from 'lucide-react';
import ModalPortal from '../ui/ModalPortal';
import WeeklyTimetableBuilder from '../timetable/WeeklyTimetableBuilder';
import { db } from '../../firebase';
import { publishTimetablePack } from '../../utils/firestoreSync';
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
  const [saving, setSaving] = useState(false);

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

  const handlePublish = async () => {
    if (!isOnline || saving) return;
    setSaving(true);
    try {
      const saved = await publishTimetablePack(
        db,
        {
          ...pack,
          branch: branch.trim().toUpperCase() || pack.branch,
          sectionOrBatch: sectionOrBatch.trim(),
          yearLabel: yearLabel.trim(),
          semesterLabel: semesterLabel.trim(),
          changelog: changelog.trim() || `Updated to v${nextVersion}.`,
          subjects,
          timeSlots,
          timetable,
        },
        user
      );
      onShowToast?.(`Published ${saved.packId} v${saved.version}!`);
      onPublished?.(saved);
      onClose?.();
    } catch (err) {
      const isPerm = String(err?.code || '').toLowerCase() === 'permission-denied';
      onShowToast?.(
        isPerm
          ? 'Permission denied — deploy updated firestore.rules.'
          : err?.message || 'Could not publish updated pack.',
        'error'
      );
    } finally {
      setSaving(false);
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
              <div className="sm:col-span-2 lg:col-span-4">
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

          <div className="shrink-0 px-4 sm:px-5 py-3.5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              className="glass-liquid-pill min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !isOnline}
              onClick={handlePublish}
              className="glass-jewel-olive min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{saving ? 'Publishing…' : `Publish v${nextVersion}`}</span>
            </button>
          </div>
        </motion.div>
      </div>
    </ModalPortal>
  );
}
