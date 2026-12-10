import { useState } from 'react';
import { Plus, Trash2, Clock, BookOpen, X, FileUp } from 'lucide-react';
import { DAYS_MON_SAT } from '../../utils/dateUtils';

/**
 * Shared interactive Monday–Saturday timetable builder supporting
 * customizable time slots and multi-hour lab blocks.
 */
export default function WeeklyTimetableBuilder({
  subjects = [],
  timeSlots = [],
  timetable = {},
  onChangeTimetable,
  onChangeTimeSlots,
  onOpenPdfDetector = null,
}) {
  const [editingCell, setEditingCell] = useState(null);
  const [activeMobileDay, setActiveMobileDay] = useState(DAYS_MON_SAT[0]);
  const [selectedSubjectId, setSelectedSubjectId] = useState(subjects[0]?.id || '');
  const [durationSlots, setDurationSlots] = useState(1);
  const [addingSlot, setAddingSlot] = useState(false);
  const [newStartTime, setNewStartTime] = useState('16:30');
  const [newEndTime, setNewEndTime] = useState('17:30');

  const subjectMap = Object.fromEntries(subjects.map((s) => [s.id, s]));

  const getCellOccupancy = (day, slotIndex) => {
    const entries = timetable[day] || [];
    for (const entry of entries) {
      const headIdx = timeSlots.findIndex((s) => s.id === entry.slotId);
      if (headIdx === -1) continue;
      const span = Math.max(1, Number(entry.durationSlots) || 1);
      if (slotIndex === headIdx) {
        return { entry, isHead: true, span };
      }
      if (slotIndex > headIdx && slotIndex < headIdx + span) {
        return { entry, isHead: false, span };
      }
    }
    return null;
  };

  const openCellEditor = (day, slotId) => {
    const existing = (timetable[day] || []).find((e) => e.slotId === slotId);
    const defaultSub = existing?.subjectId || subjects[0]?.id || '';
    const subObj = subjectMap[defaultSub];
    setSelectedSubjectId(defaultSub);
    setDurationSlots(
      existing?.durationSlots ||
        Math.min(3, Math.max(1, Number(subObj?.weight) || (subObj?.type === 'Lab' ? 2 : 1)))
    );
    setEditingCell({ day, slotId });
  };

  const handleSelectSubjectInModal = (subId) => {
    setSelectedSubjectId(subId);
    const sub = subjectMap[subId];
    setDurationSlots(
      Math.min(3, Math.max(1, Number(sub?.weight) || (sub?.type === 'Lab' ? 2 : 1)))
    );
  };

  const handleAssignCell = () => {
    if (!editingCell || !selectedSubjectId) return;
    const { day, slotId } = editingCell;
    const startIdx = timeSlots.findIndex((s) => s.id === slotId);
    if (startIdx === -1) return;

    const maxPossibleSpan = Math.max(1, timeSlots.length - startIdx);
    const clampedSpan = Math.min(maxPossibleSpan, Math.max(1, Number(durationSlots) || 1));
    const sub = subjectMap[selectedSubjectId];
    const defaultWeight = Math.max(1, Number(sub?.weight) || 1);
    const occupiedIndices = new Set(
      Array.from({ length: clampedSpan }, (_, offset) => startIdx + offset)
    );

    const filtered = (timetable[day] || []).filter((entry) => {
      const eStart = timeSlots.findIndex((s) => s.id === entry.slotId);
      if (eStart === -1) return false;
      const eSpan = Math.max(1, Number(entry.durationSlots) || 1);
      for (let i = eStart; i < eStart + eSpan; i += 1) {
        if (occupiedIndices.has(i)) return false;
      }
      return true;
    });

    const newEntry = {
      id: `tt_${day.toLowerCase()}_${slotId}_${Date.now()}`,
      slotId,
      subjectId: selectedSubjectId,
      durationSlots: clampedSpan,
      customWeight: clampedSpan !== defaultWeight ? clampedSpan : null,
    };

    onChangeTimetable({
      ...timetable,
      [day]: [...filtered, newEntry],
    });
    setEditingCell(null);
  };

  const handleRemoveEntry = (day, entryId) => {
    onChangeTimetable({
      ...timetable,
      [day]: (timetable[day] || []).filter((e) => e.id !== entryId),
    });
  };

  const handleAddTimeSlot = () => {
    if (!newStartTime || !newEndTime) return;
    const newSlot = {
      id: `slot_${Date.now()}`,
      label: `${newStartTime} – ${newEndTime}`,
      startTime: newStartTime,
      endTime: newEndTime,
    };
    onChangeTimeSlots([...timeSlots, newSlot]);
    setAddingSlot(false);
  };

  const handleDeleteSlot = (slotId) => {
    if (timeSlots.length <= 1) return;
    onChangeTimeSlots(timeSlots.filter((s) => s.id !== slotId));
    const cleanedTimetable = {};
    DAYS_MON_SAT.forEach((day) => {
      cleanedTimetable[day] = (timetable[day] || []).filter((e) => e.slotId !== slotId);
    });
    onChangeTimetable(cleanedTimetable);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#5C6152]">
          Click any cell to assign a Lecture, Tutorial, or multi-hour Lab block.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenPdfDetector && (
            <button
              type="button"
              onClick={onOpenPdfDetector}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#4F5D2F] text-[#FAF7F0] hover:bg-[#3A4620] shadow-xs transition-colors cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>AI Import PDF / Image</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setAddingSlot((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-[#FAF7F0] border border-[#E4DAC7] text-[#3A4620] hover:border-[#4F5D2F] transition-colors cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Add Time Slot</span>
          </button>
        </div>
      </div>

      {addingSlot && (
        <div className="p-3 rounded-xl bg-[#F4EFE6] border border-[#E4DAC7] flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-medium text-[#5C6152] mb-1">Start</label>
            <input
              type="time"
              value={newStartTime}
              onChange={(e) => setNewStartTime(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#5C6152] mb-1">End</label>
            <input
              type="time"
              value={newEndTime}
              onChange={(e) => setNewEndTime(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num"
            />
          </div>
          <button
            type="button"
            onClick={handleAddTimeSlot}
            className="px-3.5 py-1.5 rounded-lg bg-[#4F5D2F] text-[#FAF7F0] text-xs font-medium hover:bg-[#3A4620] cursor-pointer"
          >
            Save Slot
          </button>
          <button
            type="button"
            onClick={() => setAddingSlot(false)}
            className="px-2.5 py-1.5 rounded-lg text-xs text-[#5C6152] hover:text-[#1F2418] cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {subjects.length === 0 ? (
        <div className="p-6 rounded-2xl bg-[#F4EFE6]/70 border border-dashed border-[#E4DAC7] text-center text-sm text-[#5C6152]">
          Add at least one subject first so you can assign it to your weekly timetable.
        </div>
      ) : (
        <>
          {/* Mobile Day-Switcher List View (< md) */}
          <div className="md:hidden space-y-3">
            <div className="grid grid-cols-6 gap-1 p-1 rounded-2xl bg-[#F4EFE6] border border-[#E4DAC7]">
              {DAYS_MON_SAT.map((day) => {
                const count = (timetable[day] || []).length;
                const isSelected = activeMobileDay === day;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setActiveMobileDay(day)}
                    className={`py-2 px-1 rounded-xl text-center transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#4F5D2F] text-[#FAF7F0] shadow-xs'
                        : 'text-[#3A4620] hover:bg-[#FAF7F0]'
                    }`}
                  >
                    <span className="block text-xs font-semibold">{day}</span>
                    <span
                      className={`block text-[10px] font-mono-num ${
                        isSelected ? 'text-[#FAF7F0]/85' : 'text-[#5C6152]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2">
              {timeSlots.map((slot, slotIdx) => {
                const occ = getCellOccupancy(activeMobileDay, slotIdx);
                if (occ && !occ.isHead) {
                  return null;
                }
                if (occ && occ.isHead) {
                  const sub = subjectMap[occ.entry.subjectId];
                  const isLab = sub?.type === 'Lab' || occ.span > 1;
                  return (
                    <div
                      key={`${activeMobileDay}_${slot.id}`}
                      className={`p-3 rounded-2xl border flex items-center justify-between gap-2.5 ${
                        isLab
                          ? 'bg-[#4F5D2F]/12 border-[#4F5D2F]/35'
                          : 'bg-[#FAF7F0] border-[#8E9B6E]/55'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openCellEditor(activeMobileDay, slot.id)}
                        className="flex-1 text-left min-w-0 cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-num text-[11px] font-semibold text-[#5C6152]">
                            {slot.label}
                          </span>
                          <span className="font-mono-num text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#E4DAC7]/60 text-[#3A4620]">
                            {sub?.code || 'SUB'}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#1F2418] truncate mt-0.5">
                          {sub?.name || 'Unknown'}
                        </p>
                        <p className="text-[11px] text-[#5C6152]">
                          {sub?.type} · {occ.span} slot{occ.span > 1 ? 's' : ''}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRemoveEntry(activeMobileDay, occ.entry.id)}
                        className="p-2 rounded-xl text-[#5C6152] hover:text-[#B8543B] hover:bg-[#B8543B]/10 shrink-0 cursor-pointer"
                        aria-label="Clear slot"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                }

                return (
                  <button
                    key={`${activeMobileDay}_${slot.id}`}
                    type="button"
                    onClick={() => openCellEditor(activeMobileDay, slot.id)}
                    className="w-full p-3 rounded-2xl border border-dashed border-[#E4DAC7] bg-[#FAF7F0]/70 hover:border-[#4F5D2F] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono-num text-xs font-medium text-[#3A4620]">
                        {slot.label}
                      </span>
                      <span className="text-xs text-[#8A8D80]">Tap to assign class</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {timeSlots.length > 1 && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteSlot(slot.id);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.stopPropagation();
                              handleDeleteSlot(slot.id);
                            }
                          }}
                          className="p-1.5 text-[#8A8D80] hover:text-[#B8543B]"
                          title="Remove time slot"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <Plus className="w-4 h-4 text-[#4F5D2F]" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Desktop / Tablet Full Mon–Sat Grid (md+) */}
          <div className="hidden md:block overflow-x-auto pb-2 -mx-1 px-1">
            <table className="w-full min-w-[680px] border-separate border-spacing-1.5">
            <thead>
              <tr>
                <th className="w-32 text-left text-[11px] uppercase tracking-wider text-[#5C6152] font-semibold px-2 py-1.5">
                  Time Slot
                </th>
                {DAYS_MON_SAT.map((day) => (
                  <th
                    key={day}
                    className="text-center text-xs font-semibold text-[#3A4620] bg-[#E4DAC7]/45 rounded-lg py-1.5 px-2"
                  >
                    {day}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {timeSlots.map((slot, slotIdx) => (
                <tr key={slot.id}>
                  <td className="align-middle px-2 py-1.5 bg-[#F4EFE6]/85 rounded-xl border border-[#E4DAC7]/80">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono-num text-[11px] font-medium text-[#3A4620] whitespace-nowrap">
                        {slot.label}
                      </span>
                      {timeSlots.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSlot(slot.id)}
                          title="Remove time slot"
                          className="text-[#8A8D80] hover:text-[#B8543B] p-0.5 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </td>

                  {DAYS_MON_SAT.map((day) => {
                    const occ = getCellOccupancy(day, slotIdx);
                    if (occ && !occ.isHead) {
                      return null;
                    }
                    if (occ && occ.isHead) {
                      const sub = subjectMap[occ.entry.subjectId];
                      const isLab = sub?.type === 'Lab' || occ.span > 1;
                      return (
                        <td
                          key={`${day}_${slot.id}`}
                          rowSpan={occ.span}
                          className="align-stretch"
                        >
                          <div
                            className={`group relative h-full min-h-[54px] rounded-xl p-2 border transition-all flex flex-col justify-between ${
                              isLab
                                ? 'bg-[#4F5D2F]/14 border-[#4F5D2F]/35 text-[#3A4620]'
                                : 'bg-[#FAF7F0] border-[#8E9B6E]/55 text-[#1F2418]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1">
                              <span className="font-mono-num text-[10px] font-semibold uppercase tracking-wide text-[#4F5D2F]">
                                {sub?.code || 'SUB'}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveEntry(day, occ.entry.id)}
                                title="Clear slot"
                                className="opacity-70 hover:opacity-100 text-[#5C6152] hover:text-[#B8543B] cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => openCellEditor(day, slot.id)}
                              className="text-left cursor-pointer"
                            >
                              <p className="text-xs font-semibold leading-tight line-clamp-2">
                                {sub?.name || 'Unknown'}
                              </p>
                              <p className="text-[10px] text-[#5C6152] mt-0.5">
                                {sub?.type} · {occ.span} slot{occ.span > 1 ? 's' : ''}
                              </p>
                            </button>
                          </div>
                        </td>
                      );
                    }

                    return (
                      <td key={`${day}_${slot.id}`}>
                        <button
                          type="button"
                          onClick={() => openCellEditor(day, slot.id)}
                          className="w-full min-h-[54px] rounded-xl border border-dashed border-[#E4DAC7] bg-[#FAF7F0]/55 hover:bg-[#4F5D2F]/8 hover:border-[#4F5D2F]/45 flex items-center justify-center text-[#8A8D80] hover:text-[#4F5D2F] transition-colors cursor-pointer"
                          title={`Assign class on ${day} (${slot.label})`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}

      {/* Cell Assignment Modal */}
      {editingCell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#1F2418]/35 backdrop-blur-xs">
          <div className="w-[calc(100%-0.5rem)] max-w-md max-h-[88dvh] editorial-card-elevated rounded-2xl flex flex-col overflow-hidden">
            <div className="px-5 pt-4 pb-3 border-b border-[#E4DAC7]/75 flex items-center justify-between shrink-0">
              <div>
                <h4 className="font-display text-lg font-semibold text-[#1F2418]">
                  Assign {editingCell.day} Slot
                </h4>
                <p className="text-xs text-[#5C6152] font-mono-num">
                  {timeSlots.find((s) => s.id === editingCell.slotId)?.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="p-1.5 rounded-full hover:bg-[#E4DAC7]/50 text-[#5C6152] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#3A4620]">Select Course</label>
                <div className="grid grid-cols-1 gap-1.5 max-h-52 overflow-y-auto pr-1">
                  {subjects.map((sub) => {
                    const active = selectedSubjectId === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => handleSelectSubjectInModal(sub.id)}
                        className={`flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-[#4F5D2F]/12 border-[#4F5D2F] text-[#1F2418]'
                            : 'bg-[#F4EFE6]/65 border-[#E4DAC7] hover:border-[#8E9B6E]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <BookOpen className="w-4 h-4 text-[#4F5D2F] shrink-0" />
                          <div>
                            <p className="text-sm font-semibold leading-tight">{sub.name}</p>
                            <p className="text-[11px] text-[#5C6152] font-mono-num">
                              {sub.code} · {sub.type} ({sub.weight}h)
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#3A4620]">
                  Block Duration (Slots)
                </label>
                <div className="flex gap-2">
                  {[1, 2, 3].map((span) => (
                    <button
                      key={span}
                      type="button"
                      onClick={() => setDurationSlots(span)}
                      className={`flex-1 py-2.5 sm:py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                        durationSlots === span
                          ? 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620]'
                          : 'bg-[#F4EFE6] text-[#3A4620] border-[#E4DAC7] hover:border-[#4F5D2F]/50'
                      }`}
                    >
                      {span} {span === 1 ? 'Slot (1 hr)' : `Slots (${span} hrs)`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#E4DAC7]/75 bg-[#FAF7F0]/90 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="px-4 py-2.5 sm:py-2 rounded-xl text-xs font-medium text-[#5C6152] hover:bg-[#E4DAC7]/40 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAssignCell}
                className="px-5 py-2.5 sm:py-2 rounded-xl text-xs font-semibold bg-[#4F5D2F] text-[#FAF7F0] hover:bg-[#3A4620] shadow-sm cursor-pointer"
              >
                Assign to Timetable
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
