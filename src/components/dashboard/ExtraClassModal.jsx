import { useState } from 'react';
import { motion } from 'framer-motion';
import { PlusCircle, X } from 'lucide-react';
import { toLocalISO } from '../../utils/dateUtils';

export default function ExtraClassModal({
  subjects = [],
  defaultDate = toLocalISO(),
  onClose,
  onSave,
}) {
  const [date, setDate] = useState(defaultDate);
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || '');
  const [weight, setWeight] = useState(subjects[0]?.weight || 1);
  const [status, setStatus] = useState('present');
  const [note, setNote] = useState('');

  const handleSubjectChange = (id) => {
    setSubjectId(id);
    const sub = subjects.find((s) => s.id === id);
    if (sub) setWeight(sub.weight || 1);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!subjectId || !date) return;
    onSave({
      date,
      subjectId,
      weight: Math.max(1, Number(weight) || 1),
      status,
      label: note.trim() || 'Extra / Makeup Class',
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1F2418]/40 backdrop-blur-xs">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="w-full max-w-md editorial-card-elevated rounded-3xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PlusCircle className="w-5 h-5 text-[#4F5D2F]" />
            <h3 className="font-display text-xl font-semibold text-[#1F2418]">
              Log Extra / Makeup Class
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[#E4DAC7]/50 text-[#5C6152] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#3A4620] mb-1">Course</label>
            <select
              value={subjectId}
              onChange={(e) => handleSubjectChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] focus:outline-none focus:border-[#4F5D2F] text-sm"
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
              <label className="block text-xs font-semibold text-[#3A4620] mb-1">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] focus:outline-none focus:border-[#4F5D2F] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3A4620] mb-1">
                Weight (Hours)
              </label>
              <input
                type="number"
                min={1}
                max={6}
                value={weight}
                onChange={(e) => setWeight(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] focus:outline-none focus:border-[#4F5D2F] text-sm font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3A4620] mb-1.5">Status</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'present', label: 'Present' },
                { id: 'absent', label: 'Absent' },
                { id: 'od', label: 'OD / Med' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatus(opt.id)}
                  className={`py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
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

          <div>
            <label className="block text-xs font-semibold text-[#3A4620] mb-1">
              Note <span className="font-normal text-[#5C6152]">(optional)</span>
            </label>
            <input
              type="text"
              placeholder="e.g., Saturday Lab Makeup"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] focus:outline-none focus:border-[#4F5D2F] text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-[#5C6152] hover:bg-[#E4DAC7]/40 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-[#4F5D2F] text-[#FAF7F0] hover:bg-[#3A4620] shadow-sm cursor-pointer"
            >
              Save Extra Class
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
