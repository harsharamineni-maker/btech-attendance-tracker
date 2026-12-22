import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Send, Share2, WifiOff, X } from 'lucide-react';
import ModalPortal from '../ui/ModalPortal';
import { db } from '../../firebase';
import { submitBranchTimetable } from '../../utils/firestoreSync';

export default function SubmitTimetableModal({
  state,
  user = null,
  isOnline = true,
  onClose,
  onShowToast,
}) {
  const [branch, setBranch] = useState(
    () => state.studentProfile?.branch || state.profile?.branch || ''
  );
  const [yearSem, setYearSem] = useState(() =>
    [state.studentProfile?.year, state.profile?.semesterStart ? `Sem ${state.profile.semesterStart.slice(0, 4)}` : '']
      .filter(Boolean)
      .join(' · ')
  );
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const weeklySlotsCount = Object.values(state.timetable || {}).reduce(
    (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
    0
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!isOnline) {
      setErrorMsg('Reconnect to the internet to submit your timetable.');
      return;
    }
    if (!branch.trim() || !yearSem.trim()) {
      setErrorMsg('Please enter both Branch and Year / Semester.');
      return;
    }
    if (!Array.isArray(state.subjects) || state.subjects.length === 0) {
      setErrorMsg('Add your subjects and weekly timetable before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      await submitBranchTimetable(
        db,
        {
          college: state.studentProfile?.college || 'VNIT Nagpur',
          branch: branch.trim().toUpperCase(),
          yearLabel: state.studentProfile?.year || '1st Year',
          semesterLabel: yearSem.trim(),
          semesterStart: state.profile?.semesterStart || '',
          semesterEnd: state.profile?.semesterEnd || '',
          section: state.studentProfile?.section || '',
          subjects: state.subjects || [],
          timeSlots: state.timeSlots || [],
          timetable: state.timetable || {},
          holidays: state.holidays || [],
          dayOverrides: state.dayOverrides || {},
          note: note.trim(),
        },
        user
      );
      onShowToast?.('Timetable submitted for Admin review. Thanks for helping peers!');
      onClose?.();
    } catch (err) {
      const code = String(err?.code || '').toLowerCase();
      if (code === 'permission-denied') {
        setErrorMsg('Submissions are not enabled in Firestore rules yet.');
      } else {
        setErrorMsg(err?.message || 'Could not submit timetable. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal lockScroll>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Submit My Timetable for Other Branches"
        data-testid="submit-timetable-modal"
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-2 sm:p-4 glass-modal-scrim"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.97 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="relative z-[110] w-full max-w-md max-h-[86dvh] flex flex-col overflow-hidden glass-liquid-modal lg-sheet rounded-3xl"
        >
          <div className="modal-sticky-header shrink-0 px-4 sm:px-5 pt-4 pb-3.5 flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#3F4F24] dark:text-[#9AC062]">
                <Share2 className="w-3.5 h-3.5" />
                <span>Share with VNIT Peers</span>
              </div>
              <h3 className="font-display text-lg font-medium text-[#161A11] dark:text-[#F2ECE0] leading-snug mt-0.5">
                Submit Branch Timetable
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close submit timetable modal"
              className="glass-liquid-pill w-9 h-9 rounded-full flex items-center justify-center text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="modal-scroll-body flex-1 overflow-y-auto px-4 sm:px-5 pb-5 space-y-3.5">
            <div className="glass-liquid-inset rounded-2xl px-3.5 py-2.5 text-xs text-[#4A5042] dark:text-[#A5AE98] flex items-center justify-between gap-2">
              <span>Current timetable attached</span>
              <span className="font-mono-num font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                {state.subjects?.length || 0} subjects · {weeklySlotsCount} slots
              </span>
            </div>

            {!isOnline && (
              <div className="rounded-xl px-3 py-2 bg-[#B5741A]/12 text-[#8E5B12] dark:text-[#E2A84B] text-xs flex items-center gap-2">
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                <span>You are offline. Reconnect to send this submission.</span>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98] mb-1">
                Branch
              </label>
              <input
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="e.g., ECE, Mech, EEE"
                className="w-full px-3.5 py-2.5 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-sm text-[#161A11] dark:text-[#F2ECE0] focus:outline-none focus:border-[#3F4F24]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98] mb-1">
                Year / Semester
              </label>
              <input
                type="text"
                value={yearSem}
                onChange={(e) => setYearSem(e.target.value)}
                placeholder="e.g., 2nd Year · Sem 4 (2027)"
                className="w-full px-3.5 py-2.5 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-sm text-[#161A11] dark:text-[#F2ECE0] focus:outline-none focus:border-[#3F4F24]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98] mb-1">
                Note <span className="font-normal opacity-75">(optional)</span>
              </label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Any batch/section details or lab timings note…"
                className="w-full px-3.5 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs text-[#161A11] dark:text-[#F2ECE0] focus:outline-none focus:border-[#3F4F24] resize-none"
              />
            </div>

            {errorMsg && (
              <p className="text-xs font-medium text-[#AE422B] dark:text-[#F09A8C]">
                {errorMsg}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="glass-liquid-pill min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold text-[#4A5042] dark:text-[#D5DFCA] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !isOnline}
                className="glass-jewel-olive min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Submitting…' : 'Submit for Review'}</span>
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </ModalPortal>
  );
}
