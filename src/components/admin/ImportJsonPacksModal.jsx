import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Database,
  Edit3,
  FileJson,
  Send,
  Upload,
  X,
} from 'lucide-react';
import ModalPortal from '../ui/ModalPortal';
import WeeklyTimetableBuilder from '../timetable/WeeklyTimetableBuilder';
import {
  saveTimetablePackViaApi,
  syncTimetablePackViaApi,
} from '../../utils/firestoreSync';
import {
  classifyDraftPublishAction,
  parseAndValidatePacksJson,
  SAMPLE_PACK_JSON_TEMPLATE,
} from '../../utils/timetablePacks';
import { VNIT_S2027_CALENDAR, VNIT_TIME_SLOTS } from '../../data/vnitS2027Preset';

export default function ImportJsonPacksModal({
  user = null,
  adminState = null,
  existingPacks = [],
  isOnline = true,
  onClose,
  onPublished,
  onShowToast,
}) {
  const fileRef = useRef(null);
  const [rawJson, setRawJson] = useState('');
  const [applySharedCalendar, setApplySharedCalendar] = useState(true);
  const [validPacks, setValidPacks] = useState([]);
  const [errors, setErrors] = useState([]);
  const [editingDraftId, setEditingDraftId] = useState(null);
  const [publishingMode, setPublishingMode] = useState(null); // null | 'save' | 'sync'
  const [publishResults, setPublishResults] = useState({});

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !editingDraftId) onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, editingDraftId]);

  const sharedDefaults = useMemo(
    () =>
      applySharedCalendar
        ? {
            college: 'VNIT Nagpur',
            yearLabel: adminState?.studentProfile?.year || '1st Year',
            semesterLabel: VNIT_S2027_CALENDAR.semesterLabel,
            semesterStart: adminState?.profile?.semesterStart || VNIT_S2027_CALENDAR.semesterStart,
            semesterEnd: adminState?.profile?.semesterEnd || VNIT_S2027_CALENDAR.lastTeachingDate,
            holidays: adminState?.holidays || [],
            holidayRanges: adminState?.holidayRanges || adminState?.holidays || [],
            dayOverrides: adminState?.dayOverrides || {},
            calendarEvents: adminState?.calendarEvents || [],
            timeSlots: adminState?.timeSlots?.length ? adminState.timeSlots : VNIT_TIME_SLOTS,
          }
        : null,
    [applySharedCalendar, adminState]
  );

  const handleCopySample = async () => {
    const text = JSON.stringify(SAMPLE_PACK_JSON_TEMPLATE, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      onShowToast?.('Sample JSON template copied to clipboard!');
    } catch {
      setRawJson(text);
      onShowToast?.('Sample JSON template loaded into editor.');
    }
  };

  const handleFileUpload = async (file) => {
    if (!file) return;
    try {
      const content = await file.text();
      setRawJson(content);
      const res = parseAndValidatePacksJson(content, sharedDefaults);
      setValidPacks(res.validPacks);
      setErrors(res.errors);
      setPublishResults({});
      setEditingDraftId(null);
    } catch {
      setValidPacks([]);
      setPublishResults({});
      setEditingDraftId(null);
      setErrors(['Could not read selected .json file.']);
    }
  };

  const handleValidate = () => {
    const res = parseAndValidatePacksJson(rawJson, sharedDefaults);
    setValidPacks(res.validPacks);
    setErrors(res.errors);
    setPublishResults({});
    setEditingDraftId(null);
  };

  const handleBulkSave = async ({ syncAfter = false } = {}) => {
    if (!isOnline || publishingMode || validPacks.length === 0) return;
    setPublishingMode(syncAfter ? 'sync' : 'save');
    const nextResults = { ...publishResults };
    let okCount = 0;

    for (const pack of validPacks) {
      try {
        const cleanPackPayload = {
          ...pack,
          timeSlots: Array.isArray(pack.timeSlots) && pack.timeSlots.length > 0
            ? pack.timeSlots
            : adminState?.timeSlots?.length
            ? adminState.timeSlots
            : VNIT_TIME_SLOTS,
        };
        delete cleanPackPayload.draftId;
        delete cleanPackPayload.weeklyHours;

        const saved = await saveTimetablePackViaApi(pack.packId, cleanPackPayload, user);
        okCount += 1;

        if (!syncAfter) {
          nextResults[pack.draftId] = {
            ok: true,
            version: saved.version,
            savedOnly: true,
          };
        } else {
          try {
            const syncRes = await syncTimetablePackViaApi(saved.packId, user);
            nextResults[pack.draftId] = {
              ok: (syncRes.errors ?? 0) === 0,
              version: saved.version,
              synced: syncRes.synced ?? 0,
              alreadyUpToDate: syncRes.alreadyUpToDate ?? 0,
              skippedCustomEdited: syncRes.skippedCustomEdited ?? 0,
              errors: syncRes.errors ?? 0,
              errorSamples: Array.isArray(syncRes.errorSamples) ? syncRes.errorSamples : [],
            };
          } catch (syncErr) {
            nextResults[pack.draftId] = {
              ok: false,
              version: saved.version,
              errors: 1,
              error: syncErr?.message || 'Saved pack, but student sync failed.',
              errorSamples: [],
            };
          }
        }
      } catch (err) {
        nextResults[pack.draftId] = {
          ok: false,
          errors: 1,
          error: err?.message || 'Failed to save pack.',
          errorSamples: [],
        };
      }
      setPublishResults({ ...nextResults });
    }

    setPublishingMode(null);
    if (okCount > 0) {
      onShowToast?.(
        syncAfter
          ? `Saved & synced ${okCount} pack${okCount === 1 ? '' : 's'}!`
          : `Saved ${okCount} pack${okCount === 1 ? '' : 's'}!`
      );
      onPublished?.();
    }
  };

  const editingDraft = validPacks.find((p) => p.draftId === editingDraftId) || null;

  return (
    <ModalPortal lockScroll>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import JSON Timetable Packs"
        data-testid="import-json-packs-modal"
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-2 sm:p-4 glass-modal-scrim"
        onClick={() => !editingDraftId && onClose?.()}
      >
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.97 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="relative z-[110] w-full max-w-3xl max-h-[88dvh] flex flex-col overflow-hidden glass-liquid-modal lg-sheet rounded-3xl"
        >
          <div className="modal-sticky-header shrink-0 px-4 sm:px-5 pt-4 pb-3.5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display text-lg font-medium text-[#161A11] dark:text-[#F2ECE0] leading-snug">
                Import Timetable Packs
              </h3>
              <p className="text-xs text-[#4A5042] dark:text-[#A5AE98] mt-0.5">
                Paste one JSON pack, an array, or upload a <code className="font-mono-num">.json</code> file.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Import JSON modal"
              className="glass-liquid-pill w-9 h-9 rounded-full flex items-center justify-center text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="modal-scroll-body flex-1 overflow-y-auto px-4 sm:px-5 pb-5 space-y-4">
            {!editingDraft ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="copy-sample-json-btn"
                      onClick={handleCopySample}
                      className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-[#3F4F24] dark:text-[#9AC062] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy sample JSON</span>
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={(e) => handleFileUpload(e.target.files?.[0])}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-[#4A5042] dark:text-[#D5DFCA] cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Upload .json</span>
                    </button>
                  </div>
                </div>

                <textarea
                  rows={8}
                  aria-label="Timetable packs JSON"
                  spellCheck={false}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  value={rawJson}
                  onChange={(e) => setRawJson(e.target.value)}
                  placeholder='Paste a single pack object { "branch": "CSE", "subjects": [...], "timetable": {...} }, an array [...], or { "packs": [...] }'
                  className="w-full p-3.5 rounded-2xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] font-mono-num text-[11px] leading-relaxed text-[#161A11] dark:text-[#F2ECE0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 dark:focus-visible:ring-[#8FB359]/60 focus-visible:border-[#3F4F24] resize-y"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-xs text-[#161A11] dark:text-[#F2ECE0] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applySharedCalendar}
                      onChange={(e) => setApplySharedCalendar(e.target.checked)}
                      className="accent-[#3F4F24]"
                    />
                    <span>Apply my current VNIT Semester Dates, Holidays &amp; Working-Saturday Swaps</span>
                  </label>
                  <button
                    type="button"
                    data-testid="validate-json-packs-btn"
                    onClick={handleValidate}
                    className="glass-jewel-olive px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
                  >
                    Validate &amp; preview
                  </button>
                </div>

                {errors.length > 0 && (
                  <div
                    role="alert"
                    aria-live="assertive"
                    className="rounded-2xl p-3.5 bg-[#AE422B]/12 border border-[#AE422B]/30 space-y-1"
                  >
                    {errors.map((err, idx) => (
                      <p key={idx} className="text-xs text-[#872E1B] dark:text-[#F8B4A6] flex items-start gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{err}</span>
                      </p>
                    ))}
                  </div>
                )}

                {validPacks.length > 0 && (
                  <div className="space-y-2.5">
                    <p
                      role="status"
                      aria-live="polite"
                      className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0] flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4 text-[#3F4F24] dark:text-[#9AC062]" aria-hidden="true" />
                      <span>Validated {validPacks.length} pack{validPacks.length === 1 ? '' : 's'}</span>
                    </p>
                    {validPacks.map((pack) => {
                      const cls = classifyDraftPublishAction(pack, existingPacks);
                      const res = publishResults[pack.draftId];
                      return (
                        <div
                          key={pack.draftId}
                          className="glass-liquid-inset rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                                {pack.branch}
                                {pack.sectionOrBatch ? ` · ${pack.sectionOrBatch}` : ''}
                              </span>
                              <span className="tabular-nums text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#3F4F24]/14 dark:bg-[#8FB359]/20 text-[#2E3B18] dark:text-[#C5E395]">
                                {cls.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#4A5042] dark:text-[#A5AE98] truncate tabular-nums">
                              <span className="font-mono-num">{pack.packId}</span>
                              {pack.semesterStart || pack.semesterEnd
                                ? ` · ${pack.semesterStart || '—'} → ${pack.semesterEnd || '—'}`
                                : ''}
                            </p>
                            <p className="text-[10.5px] font-mono-num text-[#5C6152] dark:text-[#A5AE98]">
                              {pack.subjects.length} subjects · {pack.weeklyHours} hrs/wk · {pack.holidays?.length || 0} holidays · {pack.holidayRanges?.length || 0} ranges · {Object.keys(pack.dayOverrides || {}).length} overrides
                            </p>
                            {res && (
                              <div
                                role="status"
                                aria-live="polite"
                                className={`mt-1 rounded-lg px-2.5 py-1.5 text-[10.5px] border space-y-0.5 ${
                                  res.ok
                                    ? 'bg-[#3F4F24]/10 dark:bg-[#8FB359]/14 border-[#3F4F24]/25 text-[#2E3B18] dark:text-[#D1EC9E]'
                                    : 'bg-[#AE422B]/10 border-[#AE422B]/30 text-[#872E1B] dark:text-[#F8B4A6]'
                                }`}
                              >
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono-num">
                                  {res.version !== undefined && <span className="font-bold">v{res.version} saved</span>}
                                  {res.synced !== undefined && <span>synced: <strong>{res.synced}</strong></span>}
                                  {res.alreadyUpToDate !== undefined && <span>up-to-date: <strong>{res.alreadyUpToDate}</strong></span>}
                                  {res.skippedCustomEdited !== undefined && <span>custom-skipped: <strong>{res.skippedCustomEdited}</strong></span>}
                                  {res.errors !== undefined && <span>errors: <strong>{res.errors}</strong></span>}
                                  {res.savedOnly && <span className="font-sans">Saved to Firestore.</span>}
                                </div>
                                {res.error && <p className="font-sans">{res.error}</p>}
                                {Array.isArray(res.errorSamples) && res.errorSamples.length > 0 && (
                                  <ul className="pl-3 list-disc font-mono-num text-[10px]">
                                    {res.errorSamples.map((s, sIdx) => (
                                      <li key={`${s.uid}_${sIdx}`}><strong>{s.uid}:</strong> {s.error}</li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setEditingDraftId(pack.draftId)}
                            className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062] shrink-0 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" aria-hidden="true" />
                            <span>Inspect / Edit Grid</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                {validPacks.length > 1 && (
                  <div
                    data-testid="json-pack-switcher-pills"
                    className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
                  >
                    {validPacks.map((p) => {
                      const active = p.draftId === editingDraft.draftId;
                      return (
                        <button
                          key={p.draftId}
                          type="button"
                          onClick={() => setEditingDraftId(p.draftId)}
                          className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-[transform,opacity,background-color,border-color,color] ${
                            active
                              ? 'glass-jewel-olive'
                              : 'glass-liquid-pill text-[#4A5042] dark:text-[#D5DFCA]'
                          }`}
                        >
                          {p.branch}
                          {p.sectionOrBatch ? ` · ${p.sectionOrBatch}` : ''}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                    Editing {editingDraft.branch}
                    {editingDraft.sectionOrBatch ? ` · ${editingDraft.sectionOrBatch}` : ''} ({editingDraft.packId})
                  </p>
                  <button
                    type="button"
                    onClick={() => setEditingDraftId(null)}
                    className="glass-jewel-olive px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer"
                  >
                    Done Editing
                  </button>
                </div>
                <WeeklyTimetableBuilder
                  subjects={editingDraft.subjects}
                  timeSlots={editingDraft.timeSlots?.length ? editingDraft.timeSlots : VNIT_TIME_SLOTS}
                  timetable={editingDraft.timetable}
                  onChangeTimetable={(nextTimetable) =>
                    setValidPacks((prev) =>
                      prev.map((p) => {
                        if (p.draftId !== editingDraft.draftId) return p;
                        const nextWeeklyHours = Object.values(nextTimetable || {})
                          .flat()
                          .reduce(
                            (sum, slot) =>
                              sum + Math.max(1, Number(slot?.durationHours ?? slot?.span ?? slot?.durationSlots ?? 1)),
                            0
                          );
                        return { ...p, timetable: nextTimetable, weeklyHours: nextWeeklyHours };
                      })
                    )
                  }
                  onChangeTimeSlots={(nextSlots) =>
                    setValidPacks((prev) =>
                      prev.map((p) => (p.draftId === editingDraft.draftId ? { ...p, timeSlots: nextSlots } : p))
                    )
                  }
                />
              </div>
            )}
          </div>

          <div className="shrink-0 px-4 sm:px-5 py-3.5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              className="glass-liquid-pill min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
            >
              Close
            </button>
            {!editingDraft && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="json-save-only-btn"
                  disabled={validPacks.length === 0 || Boolean(publishingMode) || !isOnline}
                  onClick={() => handleBulkSave({ syncAfter: false })}
                  className="glass-liquid-pill min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-[#3F4F24] dark:text-[#C5E395] disabled:opacity-50 cursor-pointer"
                >
                  <Database className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{publishingMode === 'save' ? 'Saving…' : 'Save Only'}</span>
                </button>
                <button
                  type="button"
                  data-testid="json-save-and-sync-btn"
                  disabled={validPacks.length === 0 || Boolean(publishingMode) || !isOnline}
                  onClick={() => handleBulkSave({ syncAfter: true })}
                  className="glass-jewel-olive min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {publishingMode === 'sync'
                      ? 'Saving & Syncing…'
                      : `Save & Sync ${validPacks.length} Pack${validPacks.length === 1 ? '' : 's'}`}
                  </span>
                </button>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </ModalPortal>
  );
}
