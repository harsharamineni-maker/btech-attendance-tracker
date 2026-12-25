import { useState } from 'react';
import { motion } from 'framer-motion';
import { PlusCircle, CalendarClock, X } from 'lucide-react';
import { getTodayLocal } from '../../utils/dateUtils';
import ModalPortal from '../ui/ModalPortal';

export default function ExtraClassModal({
  subjects = [],
  subjectStatsMap = {},
  defaultDate = getTodayLocal(),
  onClose,
  onSave,
}) {
  const todayIso = getTodayLocal();
  const [date, setDate] = useState(defaultDate);
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || '');
  const [weight, setWeight] = useState(subjects[0]?.weight || 1);
  const [status, setStatus] = useState(defaultDate > todayIso ? 'scheduled' : 'present');
  const [note, setNote] = useState('');

  const isFutureDate = date > todayIso;
  const selectedSubject = subjects.find((s) => s.id === subjectId);
  const selectedStats = subjectId ? subjectStatsMap[subjectId] : null;
  const currentTotalSessions = selectedStats?.totalSemesterSessions ?? 0;
  const currentRemainingSessions = selectedStats?.totalRemainingSessions ?? 0;

  const handleSubjectChange = (id) => {
    setSubjectId(id);
    const sub = subjects.find((s) => s.id === id);
    if (sub) setWeight(sub.weight || 1);
  };

  const handleDateChange = (nextDate) => {
    setDate(nextDate);
    if (nextDate > todayIso) {
      setStatus('scheduled');
    } else if (status === 'scheduled') {
      setStatus('present');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!subjectId || !date) return;
    onSave({
      date,
      subjectId,
      weight: Math.max(1, Number(weight) || 1),
      status,
      label: note.trim() || (status === 'scheduled' ? 'Upcoming Extra Class' : 'Extra / Makeup Class'),
    });
    onClose();
  };

  const statusOptions = [
    { id: 'present', label: 'Present' },
    { id: 'absent', label: 'Absent' },
    { id: 'od', label: 'OD / Med' },
    { id: 'scheduled', label: 'Scheduled (Upcoming)' },
  ];

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-4 glass-modal-scrim">
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 18, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28 }}
          className="w-full md:max-w-md max-h-[90dvh] glass-liquid-modal rounded-t-[28px] md:rounded-[28px] flex flex-col overflow-hidden overscroll-contain"
        >
        <div className="md:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
          <span className="w-10 h-1 rounded-full bg-[#161A11]/15" />
        </div>
        <div className="modal-sticky-header px-5 sm:px-6 pt-3 md:pt-5 pb-3.5 border-b border-[#161A11]/[0.08] dark:border-white/[0.10] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <PlusCircle className="w-5 h-5 text-[#3F5023] dark:text-[#9AC062] shrink-0" aria-hidden="true" />
            <h3 className="font-display text-lg sm:text-xl font-medium text-[#171C11] dark:text-[#F2ECE0] truncate">
              Log Extra / Makeup Class
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close extra class dialog"
            className="glass-liquid-pill w-10 h-10 inline-flex items-center justify-center rounded-full text-[#434A3B] dark:text-[#D5DFCA] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="modal-scroll-body p-5 sm:p-6 overflow-y-auto space-y-4 flex-1">
          <div>
            <label htmlFor="extra-class-subject" className="block text-xs font-medium text-[#3A4620] dark:text-[#D5DFCA] mb-1">
              Course
            </label>
            <select
              id="extra-class-subject"
              value={subjectId}
              onChange={(e) => handleSubjectChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4EFE6]/80 dark:bg-[#1C2217] border border-[#E4DAC7] dark:border-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/40 dark:focus-visible:ring-[#8FB359]/50 text-sm"
            >
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code} — {sub.name} ({sub.type})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="extra-class-date" className="block text-xs font-medium text-[#3A4620] dark:text-[#D5DFCA] mb-1">
                Date{' '}
                {isFutureDate && (
                  <span className="text-[10px] font-medium text-[#4F5D2F] dark:text-[#9AC062]">(Upcoming)</span>
                )}
              </label>
              <input
                id="extra-class-date"
                type="date"
                value={date}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F4EFE6]/80 dark:bg-[#1C2217] border border-[#E4DAC7] dark:border-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/40 dark:focus-visible:ring-[#8FB359]/50 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="extra-class-weight" className="block text-xs font-medium text-[#3A4620] dark:text-[#D5DFCA] mb-1">
                Weight (Hours)
              </label>
              <input
                id="extra-class-weight"
                type="number"
                min={1}
                max={6}
                value={weight}
                onChange={(e) => setWeight(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F4EFE6]/80 dark:bg-[#1C2217] border border-[#E4DAC7] dark:border-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/40 dark:focus-visible:ring-[#8FB359]/50 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3A4620] mb-1.5">Status</label>
            <div className="grid grid-cols-2 gap-2">
              {statusOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatus(opt.id)}
                  className={`py-2 px-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                    status === opt.id
                      ? 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620]'
                      : 'bg-[#F4EFE6] text-[#3A4620] border-[#E4DAC7]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {selectedSubject && (
            <div className="rounded-xl px-3.5 py-2.5 bg-[#4F5D2F]/8 border border-[#4F5D2F]/20 flex items-start gap-2 text-xs text-[#3A4620]">
              <CalendarClock className="w-4 h-4 shrink-0 mt-0.5 text-[#4F5D2F] dark:text-[#9AC062]" aria-hidden="true" />
              <div>
                <p className="font-medium">
                  Total semester sessions for{' '}
                  <span className="font-mono-num font-semibold">{selectedSubject.code}</span> will
                  update:{' '}
                  <span className="font-mono-num font-semibold">
                    {currentTotalSessions} → {currentTotalSessions + 1}
                  </span>
                </p>
                {status === 'scheduled' && (
                  <p className="text-[11px] text-[#5C6152] mt-0.5">
                    Remaining till End-Sem:{' '}
                    <span className="font-mono-num font-semibold">
                      {currentRemainingSessions} → {currentRemainingSessions + 1}
                    </span>
                  </p>
                )}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="extra-class-note" className="block text-xs font-medium text-[#3A4620] dark:text-[#D5DFCA] mb-1">
              Note <span className="font-normal text-[#5C6152] dark:text-[#A5AE98]">(optional)</span>
            </label>
            <input
              id="extra-class-note"
              type="text"
              placeholder="e.g., Saturday Lab Makeup"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[#F4EFE6]/80 dark:bg-[#1C2217] border border-[#E4DAC7] dark:border-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/40 dark:focus-visible:ring-[#8FB359]/50 text-sm"
            />
          </div>

          </div>

          <div className="px-5 sm:px-6 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] md:pb-3.5 border-t border-[#161A11]/[0.08] dark:border-white/[0.10] flex justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="glass-liquid-pill px-4 py-2.5 sm:py-2 rounded-full text-xs font-medium text-[#434A3B] dark:text-[#D5DFCA] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="glass-jewel-olive px-5 py-2.5 sm:py-2 rounded-full text-xs font-medium cursor-pointer"
            >
              Save Extra Class
            </button>
          </div>
        </form>
        </motion.div>
      </div>
    </ModalPortal>
  );
}
