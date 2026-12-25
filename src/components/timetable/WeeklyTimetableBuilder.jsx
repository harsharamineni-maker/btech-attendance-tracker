import { useState } from 'react';
import { Plus, Trash2, Clock, BookOpen, X, FileUp, AlertTriangle } from 'lucide-react';
import ModalPortal from '../ui/ModalPortal';
import { DAYS_MON_SAT } from '../../utils/dateUtils';
import {
  getMergedTimeRange,
  getSlotSpanCount,
  normalizeDaySlots,
} from '../../utils/scheduleEngine';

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
    const entries = normalizeDaySlots(timetable[day], timeSlots);
    const resolved = entries
      .map((entry) => {
        let headIdx = timeSlots.findIndex((s) => s.id === entry.slotId);
        if (headIdx === -1 && entry.startTime) {
          headIdx = timeSlots.findIndex((s) => s.startTime === entry.startTime);
        }
        if (headIdx === -1) return null;
        const sub = subjectMap[entry.subjectId];
        const span = getSlotSpanCount(entry, sub, timeSlots);
        return { entry, headIdx, span };
      })
      .filter(Boolean);

    // Strictly skip continuation cells covered by an earlier multi-slot Lab block
    for (const item of resolved) {
      if (slotIndex > item.headIdx && slotIndex < item.headIdx + item.span) {
        return { entry: item.entry, isHead: false, span: item.span };
      }
    }
    for (const item of resolved) {
      if (slotIndex === item.headIdx) {
        return { entry: item.entry, isHead: true, span: item.span };
      }
    }
    return null;
  };

  const openCellEditor = (day, slotId) => {
    const dayEntries = normalizeDaySlots(timetable[day], timeSlots);
    const existing = dayEntries.find((e) => e.slotId === slotId);
    const defaultSub = existing?.subjectId || subjects[0]?.id || '';
    const subObj = subjectMap[defaultSub];
    const startIdx = timeSlots.findIndex((s) => s.id === slotId);
    const maxSpan = startIdx >= 0 ? Math.max(1, timeSlots.length - startIdx) : 4;
    const rawSpan = existing
      ? getSlotSpanCount(existing, subObj, timeSlots)
      : Math.min(4, Math.max(1, Number(subObj?.weight) || (subObj?.type === 'Lab' ? 2 : 1)));
    setSelectedSubjectId(defaultSub);
    setDurationSlots(Math.min(maxSpan, rawSpan));
    setEditingCell({ day, slotId });
  };

  const handleSelectSubjectInModal = (subId) => {
    setSelectedSubjectId(subId);
    const sub = subjectMap[subId];
    const startIdx = editingCell
      ? timeSlots.findIndex((s) => s.id === editingCell.slotId)
      : 0;
    const maxSpan = startIdx >= 0 ? Math.max(1, timeSlots.length - startIdx) : 4;
    const preferred = Math.min(
      4,
      Math.max(1, Number(sub?.weight) || (sub?.type === 'Lab' ? 2 : 1))
    );
    setDurationSlots(Math.min(maxSpan, preferred));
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

    const filtered = normalizeDaySlots(timetable[day], timeSlots).filter((entry) => {
      const eStart = timeSlots.findIndex((s) => s.id === entry.slotId);
      if (eStart === -1) return false;
      const eSub = subjectMap[entry.subjectId];
      const eSpan = getSlotSpanCount(entry, eSub, timeSlots);
      for (let i = eStart; i < eStart + eSpan; i += 1) {
        if (occupiedIndices.has(i)) return false;
      }
      return true;
    });

    const mergedRange = getMergedTimeRange(startIdx, clampedSpan, timeSlots);
    const newEntry = {
      id: `tt_${day.toLowerCase()}_${slotId}_${Date.now()}`,
      slotId,
      subjectId: selectedSubjectId,
      span: clampedSpan,
      durationSlots: clampedSpan,
      startTime: mergedRange.start !== '—' ? mergedRange.start : undefined,
      endTime: mergedRange.end !== '—' ? mergedRange.end : undefined,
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
              <span>AI Import Calendar & Timetable</span>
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
                    className={`py-2 px-1 rounded-xl text-center transition-[background-color,color] cursor-pointer ${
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
                  const merged = getMergedTimeRange(slotIdx, occ.span, timeSlots, occ.entry);
                  const displayHours =
                    occ.entry?.customWeight ??
                    (occ.span > 1
                      ? Math.max(occ.span, Number(sub?.weight) || occ.span)
                      : Number(sub?.weight) || 1);
                  return (
                    <div
                      key={`${activeMobileDay}_${slot.id}`}
                      className={`rounded-2xl border flex items-center justify-between gap-2.5 ${
                        isLab
                          ? 'py-4 px-3.5 bg-gradient-to-br from-[#8E9B6E]/20 via-[#FAF7F0]/80 to-[#C98A2E]/14 border-[#4F5D2F]/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:from-[#3D4D26]/75 dark:via-[#222B1A]/92 dark:to-[#6E4A16]/60 dark:border-[#8FB359]/45 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_8px_18px_-10px_rgba(0,0,0,0.5)]'
                          : 'p-3 bg-[#FAF7F0] border-[#8E9B6E]/55 dark:bg-[#1E2518] dark:border-[#8FB359]/30'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openCellEditor(activeMobileDay, slot.id)}
                        className="flex-1 text-left min-w-0 cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`font-mono-num text-[11px] font-semibold ${
                              isLab
                                ? 'px-2 py-0.5 rounded-md bg-[#4F5D2F]/14 border border-[#4F5D2F]/25 text-[#2E3B18] dark:bg-[#8FB359]/22 dark:border-[#8FB359]/40 dark:text-[#E8DFC8]'
                                : 'text-[#5C6152] dark:text-[#B8C0AE]'
                            }`}
                          >
                            {isLab
                              ? `${merged.label} · ${displayHours}h ${sub?.type || 'Lab'}`
                              : merged.label}
                          </span>
                          <span className="font-mono-num text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#E4DAC7]/60 text-[#3A4620]">
                            {sub?.code || 'SUB'}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#1F2418] truncate mt-1">
                          {sub?.name || 'Unknown'}
                        </p>
                        {!isLab && (
                          <p className="text-[11px] text-[#5C6152]">
                            {sub?.type} · {displayHours}h
                          </p>
                        )}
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
                  <div
                    key={`${activeMobileDay}_${slot.id}`}
                    className="w-full p-3 rounded-2xl border border-dashed border-[#E4DAC7] bg-[#FAF7F0]/70 hover:border-[#4F5D2F] flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => openCellEditor(activeMobileDay, slot.id)}
                      className="flex-1 flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                    >
                      <span className="font-mono-num text-xs font-medium text-[#3A4620]">
                        {slot.label}
                      </span>
                      <span className="text-xs text-[#8A8D80] truncate">Tap to assign class</span>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      {timeSlots.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSlot(slot.id)}
                          aria-label={`Remove time slot ${slot.label}`}
                          className="p-1.5 rounded-lg text-[#8A8D80] hover:text-[#B8543B] cursor-pointer"
                          title="Remove time slot"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openCellEditor(activeMobileDay, slot.id)}
                        aria-label={`Assign class for ${slot.label}`}
                        className="p-1 text-[#4F5D2F] cursor-pointer"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Desktop / Tablet Full Mon–Sat Grid (md+) */}
          <div className="hidden md:block w-full overflow-x-auto pb-2 pr-1">
            <table className="w-full min-w-[760px] table-fixed border-separate border-spacing-1.5">
              <colgroup>
                <col className="w-[114px]" />
                {DAYS_MON_SAT.map((day) => (
                  <col key={day} />
                ))}
              </colgroup>
            <thead>
              <tr>
                <th className="w-[114px] text-left text-[11px] uppercase tracking-wider text-[#5C6152] font-semibold px-2 py-1.5">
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
                          aria-label={`Remove time slot ${slot.label}`}
                          title="Remove time slot"
                          className="text-[#8A8D80] hover:text-[#B8543B] p-0.5 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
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
                      const merged = getMergedTimeRange(slotIdx, occ.span, timeSlots, occ.entry);
                      const displayHours =
                        occ.entry?.customWeight ??
                        (occ.span > 1
                          ? Math.max(occ.span, Number(sub?.weight) || occ.span)
                          : Number(sub?.weight) || 1);
                      return (
                        <td
                          key={`${day}_${slot.id}`}
                          rowSpan={occ.span}
                          className="align-top h-px"
                        >
                          <div
                            style={{
                              minHeight: `${occ.span * 56 + (occ.span - 1) * 6}px`,
                            }}
                            className={`group relative h-full rounded-lg p-2.5 border transition-[background-color,border-color,color] flex flex-col justify-between gap-2 ${
                              isLab
                                ? 'bg-gradient-to-br from-[#8E9B6E]/20 via-[#FAF7F0]/78 to-[#C98A2E]/14 border-[#4F5D2F]/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.88),0_6px_16px_-10px_rgba(47,58,27,0.2)] text-[#232A19] dark:from-[#3D4D26]/78 dark:via-[#222B1A]/94 dark:to-[#6E4A16]/62 dark:border-[#8FB359]/45 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_8px_20px_-10px_rgba(0,0,0,0.52)] dark:text-[#F2ECE0]'
                                : 'bg-[#FAF7F0] border-[#8E9B6E]/55 text-[#1F2418] dark:bg-[#1E2518] dark:border-[#8FB359]/30 dark:text-[#F2ECE0]'
                            }`}
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-start justify-between gap-1">
                                <span className="font-mono-num text-[10px] font-semibold uppercase tracking-wide text-[#4F5D2F] truncate">
                                  {sub?.code || 'SUB'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveEntry(day, occ.entry.id)}
                                  aria-label={`Clear ${sub?.code || 'class'} block`}
                                  title="Clear block"
                                  className="opacity-70 hover:opacity-100 text-[#5C6152] hover:text-[#B8543B] cursor-pointer shrink-0"
                                >
                                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => openCellEditor(day, slot.id)}
                                className="w-full text-left cursor-pointer"
                              >
                                <p className="text-xs font-semibold leading-snug line-clamp-3 break-words">
                                  {sub?.name || 'Unknown'}
                                </p>
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => openCellEditor(day, slot.id)}
                              className="w-full text-left cursor-pointer"
                            >
                              {isLab ? (
                                <span className="inline-block max-w-full px-1.5 py-0.5 rounded-md bg-[#4F5D2F]/14 border border-[#4F5D2F]/25 font-mono-num text-[10px] font-semibold leading-tight text-[#2E3B18] dark:bg-[#8FB359]/22 dark:border-[#8FB359]/40 dark:text-[#E8DFC8]">
                                  {merged.label} · {displayHours}h {sub?.type || 'Lab'}
                                </span>
                              ) : (
                                <p className="text-[10px] text-[#5C6152]">
                                  {sub?.type} · {displayHours}h
                                </p>
                              )}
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
                          aria-label={`Assign class on ${day} ${slot.label}`}
                          className="w-full min-h-[54px] rounded-lg border border-dashed border-[#E4DAC7] bg-[#FAF7F0]/55 hover:bg-[#4F5D2F]/8 hover:border-[#4F5D2F]/45 flex items-center justify-center text-[#8A8D80] hover:text-[#4F5D2F] transition-colors cursor-pointer"
                          title={`Assign class on ${day} (${slot.label})`}
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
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
      {editingCell && (() => {
        const modalStartIdx = timeSlots.findIndex((s) => s.id === editingCell.slotId);
        const modalMaxSpan = modalStartIdx >= 0 ? Math.max(1, timeSlots.length - modalStartIdx) : 1;
        const modalClampedSpan = Math.min(modalMaxSpan, Math.max(1, Number(durationSlots) || 1));
        const modalMerged = getMergedTimeRange(modalStartIdx, modalClampedSpan, timeSlots);
        const occupiedIndices = new Set(
          Array.from({ length: modalClampedSpan }, (_, offset) => modalStartIdx + offset)
        );
        const conflicts = normalizeDaySlots(timetable[editingCell.day], timeSlots).filter((entry) => {
          if (entry.slotId === editingCell.slotId) return false;
          const eStart = timeSlots.findIndex((s) => s.id === entry.slotId);
          if (eStart === -1) return false;
          const eSpan = getSlotSpanCount(entry, subjectMap[entry.subjectId], timeSlots);
          for (let i = eStart; i < eStart + eSpan; i += 1) {
            if (occupiedIndices.has(i)) return true;
          }
          return false;
        });

        return (
        <ModalPortal>
        <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-4 glass-modal-scrim">
          <div className="w-full md:max-w-md max-h-[90dvh] glass-liquid-modal rounded-t-[28px] md:rounded-[28px] flex flex-col overflow-hidden overscroll-contain">
            <div className="md:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
              <span className="w-10 h-1 rounded-full bg-[#161A11]/15" />
            </div>
            <div className="px-5 pt-4 pb-3 border-b border-white/60 flex items-center justify-between shrink-0">
              <div>
                <h4 className="font-display text-lg font-semibold text-[#171C11]">
                  Assign {editingCell.day} Slot
                </h4>
                <p className="text-xs text-[#434A3B] font-mono-num">
                  {modalMerged.label}
                  {modalClampedSpan > 1 ? ` · ${modalClampedSpan}h block` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                aria-label="Close slot editor"
                className="glass-liquid-pill w-10 h-10 inline-flex items-center justify-center rounded-full text-[#434A3B] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto overscroll-contain space-y-4 flex-1">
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
                        className={`flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition-[background-color,border-color,color] cursor-pointer ${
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
                <div className="grid grid-cols-4 gap-2">
                  {[1, 2, 3, 4].map((span) => {
                    const disabled = span > modalMaxSpan;
                    return (
                      <button
                        key={span}
                        type="button"
                        disabled={disabled}
                        onClick={() => setDurationSlots(span)}
                        className={`py-2.5 sm:py-2 rounded-xl border text-xs font-medium transition-colors ${
                          disabled
                            ? 'opacity-40 bg-[#F4EFE6] text-[#8A8D80] border-[#E4DAC7] cursor-not-allowed'
                            : durationSlots === span
                            ? 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620] cursor-pointer'
                            : 'bg-[#F4EFE6] text-[#3A4620] border-[#E4DAC7] hover:border-[#4F5D2F]/50 cursor-pointer'
                        }`}
                      >
                        {span} {span === 1 ? 'Slot' : 'Slots'}
                      </button>
                    );
                  })}
                </div>
              </div>

              {conflicts.length > 0 && (
                <div className="p-2.5 rounded-xl bg-[#C98A2E]/14 border border-[#C98A2E]/35 flex items-start gap-2 text-xs text-[#8E5B12]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Spanning {modalClampedSpan} slots ({modalMerged.label}) will replace{' '}
                    <strong>
                      {conflicts
                        .map((c) => subjectMap[c.subjectId]?.code || 'class')
                        .join(', ')}
                    </strong>{' '}
                    in continuation slot{conflicts.length > 1 ? 's' : ''}.
                  </span>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-white/60 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="glass-liquid-pill px-4 py-2.5 sm:py-2 rounded-full text-xs font-medium text-[#434A3B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAssignCell}
                className="px-5 py-2.5 sm:py-2 rounded-full text-xs font-semibold bg-gradient-to-br from-[#5B6B38] to-[#3A4620] text-[#FAF7F0] shadow-sm cursor-pointer"
              >
                Assign to Timetable
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
        );
      })()}
    </div>
  );
}
