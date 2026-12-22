import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Edit3,
  FileUp,
  Layers,
  Loader2,
  RefreshCw,
  Send,
  StopCircle,
  X,
} from 'lucide-react';
import ModalPortal from '../ui/ModalPortal';
import WeeklyTimetableBuilder from '../timetable/WeeklyTimetableBuilder';
import { db } from '../../firebase';
import { publishTimetablePack } from '../../utils/firestoreSync';
import {
  buildBulkPackDraftsFromPages,
  classifyDraftPublishAction,
  slugifyPackId,
} from '../../utils/timetablePacks';
import { VNIT_S2027_CALENDAR, VNIT_TIME_SLOTS } from '../../data/vnitS2027Preset';
import { DAYS_MON_SAT } from '../../utils/dateUtils';
import { formatClockMinutes, parseClockMinutes } from '../../utils/scheduleEngine';

function countWeeklySlots(timetable) {
  return Object.values(timetable || {}).reduce(
    (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
    0
  );
}

function countLabSubjects(subjects = []) {
  return (Array.isArray(subjects) ? subjects : []).filter(
    (s) => String(s?.type || '').toLowerCase() === 'lab' || Number(s?.weight) >= 2
  ).length;
}

/**
 * Convert `/api/parse-timetable` JSON response into canonical Bunkly `{ subjects, timeSlots, timetable }`
 * keeping multi-hour labs spanned once without doubling attendance weight.
 */
function buildScheduleFromApiResponse(apiJson) {
  const baseSlots = VNIT_TIME_SLOTS.map((s) => ({ ...s }));
  const subjectByKey = new Map();
  const normalizeType = (raw) => {
    const t = String(raw || '').toLowerCase();
    if (t === 'lab' || t === 'practical') return 'Lab';
    if (t === 'tutorial' || t === 'tut') return 'Tutorial';
    return 'Lecture';
  };

  (apiJson?.subjects || []).forEach((s) => {
    const code = String(s?.code || '').trim().toUpperCase();
    if (!code) return;
    const type = normalizeType(s.type);
    const key = `${code}::${type}`;
    if (!subjectByKey.has(key)) {
      const suffix = type === 'Lab' ? 'P' : type === 'Tutorial' ? 'T' : 'L';
      subjectByKey.set(key, {
        id: `${code}-${suffix}`,
        code,
        name: String(s.name || code).trim(),
        type,
        componentType: type.toLowerCase(),
        weight: Math.max(1, Number(s.weight) || (type === 'Lab' ? 2 : 1)),
        initialAttended: 0,
        initialTotal: 0,
      });
    }
  });

  const timetable = { Mon: [], Tue: [], Wed: [], Thu: [], Fri: [], Sat: [] };
  (apiJson?.entries || []).forEach((ent, idx) => {
    const day = DAYS_MON_SAT.find(
      (d) => d.toLowerCase() === String(ent?.day || '').slice(0, 3).toLowerCase()
    );
    if (!day) return;
    const code = String(ent?.subjectCode || '').trim().toUpperCase();
    if (!code) return;
    const type = normalizeType(ent.type);
    const key = `${code}::${type}`;
    if (!subjectByKey.has(key)) {
      const suffix = type === 'Lab' ? 'P' : type === 'Tutorial' ? 'T' : 'L';
      subjectByKey.set(key, {
        id: `${code}-${suffix}`,
        code,
        name: String(ent.subjectName || code).trim(),
        type,
        componentType: type.toLowerCase(),
        weight: Math.max(1, Number(ent.weight) || (type === 'Lab' ? 2 : 1)),
        initialAttended: 0,
        initialTotal: 0,
      });
    }
    const sub = subjectByKey.get(key);
    const startMins = parseClockMinutes(ent.startTime);
    const endMins = parseClockMinutes(ent.endTime);
    let slotIdx = baseSlots.findIndex((s) => s.startTime === ent.startTime);
    if (slotIdx === -1 && startMins !== null) {
      slotIdx = baseSlots.findIndex((s) => {
        const sm = parseClockMinutes(s.startTime);
        return sm !== null && Math.abs(sm - startMins) <= 20;
      });
    }
    if (slotIdx === -1) {
      const newSlotId = `slot_${baseSlots.length + 1}`;
      const startLabel = ent.startTime || (startMins !== null ? formatClockMinutes(startMins) : '09:00');
      const endLabel = ent.endTime || (endMins !== null ? formatClockMinutes(endMins) : '09:55');
      baseSlots.push({
        id: newSlotId,
        label: `${startLabel} – ${endLabel}`,
        startTime: startLabel,
        endTime: endLabel,
        durationMinutes: 55,
      });
      slotIdx = baseSlots.length - 1;
    }
    const slot = baseSlots[slotIdx];
    const span = Math.max(
      1,
      Number(ent.weight) ||
        (startMins !== null && endMins !== null && endMins > startMins
          ? Math.max(1, Math.round((endMins - startMins) / 60))
          : sub.weight || 1)
    );
    const endSlot = baseSlots[Math.min(baseSlots.length - 1, slotIdx + span - 1)];
    timetable[day].push({
      id: `mp_${day}_${slot.id}_${sub.id}_${idx}`,
      slotId: slot.id,
      subjectId: sub.id,
      span,
      durationSlots: span,
      customWeight: span > 1 ? span : undefined,
      startTime: slot.startTime,
      endTime: endSlot?.endTime || ent.endTime || slot.endTime,
      slotLabel: slot.label,
      mergedLabel: span > 1 ? `${slot.startTime} – ${endSlot?.endTime || ent.endTime}` : slot.label,
    });
  });

  return {
    subjects: [...subjectByKey.values()],
    timeSlots: baseSlots,
    timetable,
    warnings: Array.isArray(apiJson?.warnings) ? apiJson.warnings : [],
  };
}

export default function MasterPdfImporter({
  user = null,
  adminState = null,
  existingPacks = [],
  isOnline = true,
  onClose,
  onPublished,
  onShowToast,
}) {
  const fileRef = useRef(null);
  const abortRef = useRef(false);

  const [step, setStep] = useState(1); // 1: upload & pick, 2: sequential parse, 3: review & publish
  const [pdfFile, setPdfFile] = useState(null);
  const [inspecting, setInspecting] = useState(false);
  const [pages, setPages] = useState([]); // { pageNumber, previewDataUrl, extractedHeaderText, branch, sectionOrBatch, selected }
  const [errorMsg, setErrorMsg] = useState('');

  // Shared metadata
  const [yearLabel, setYearLabel] = useState(adminState?.studentProfile?.year || '1st Year');
  const [semesterLabel, setSemesterLabel] = useState(VNIT_S2027_CALENDAR.semesterLabel);
  const [changelog, setChangelog] = useState('Imported from official Master PDF.');
  const [applySharedCalendar, setApplySharedCalendar] = useState(true);

  // Step 2: sequential extraction progress
  const [parsing, setParsing] = useState(false);
  const [parseIndex, setParseIndex] = useState(0);
  const [pageStatuses, setPageStatuses] = useState({}); // { [pageNumber]: { status: 'pending'|'parsing'|'done'|'error'|'cancelled', error?, draft? } }

  // Step 3: review drafts & inline WeeklyTimetableBuilder editor
  const [drafts, setDrafts] = useState([]);
  const [editingDraftId, setEditingDraftId] = useState(null);
  const [publishing, setPublishing] = useState(false);
  const [publishResults, setPublishResults] = useState({}); // { [draftId]: { ok, msg } }

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !editingDraftId) onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, editingDraftId]);

  const sharedCalendarMeta = useMemo(() => {
    if (!applySharedCalendar) {
      return {
        college: 'VNIT Nagpur',
        yearLabel,
        semesterLabel,
        semesterStart: '',
        semesterEnd: '',
        holidays: [],
        holidayRanges: [],
        dayOverrides: {},
        calendarEvents: [],
        changelog,
      };
    }
    return {
      college: 'VNIT Nagpur',
      yearLabel,
      semesterLabel,
      semesterStart: adminState?.profile?.semesterStart || VNIT_S2027_CALENDAR.semesterStart,
      semesterEnd: adminState?.profile?.semesterEnd || VNIT_S2027_CALENDAR.lastTeachingDate,
      holidays: adminState?.holidays || [],
      holidayRanges: adminState?.holidayRanges || adminState?.holidays || [],
      dayOverrides: adminState?.dayOverrides || {},
      calendarEvents: adminState?.calendarEvents || [],
      changelog,
    };
  }, [applySharedCalendar, adminState, yearLabel, semesterLabel, changelog]);

  const handleFileChange = async (file) => {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      setErrorMsg('Please upload a .pdf Master Timetable file.');
      return;
    }
    setErrorMsg('');
    setInspecting(true);
    try {
      const { inspectPdfPages } = await import('../../utils/pdfPageSplitter');
      const result = await inspectPdfPages(file, { thumbnailWidth: 420 });
      setPdfFile(file);
      setPages(
        (result.pages || []).map((p) => ({
          ...p,
          branch: p.guessedBranch || 'CSE',
          sectionOrBatch: p.guessedSectionOrBatch || '',
          selected: true,
        }))
      );
      if ((result.pages || []).length === 0) {
        setErrorMsg('No readable pages found in this PDF.');
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Could not inspect PDF pages.');
    } finally {
      setInspecting(false);
    }
  };

  const selectedPages = useMemo(() => pages.filter((p) => p.selected), [pages]);

  const parseSinglePage = async (pageObj) => {
    const { renderSinglePdfPageForAI } = await import('../../utils/pdfPageSplitter');
    const rendered = await renderSinglePdfPageForAI(pdfFile, pageObj.pageNumber, {
      scale: 2.0,
      maxDimension: 1800,
      quality: 0.84,
    });
    const sectionFilter = [pageObj.branch, pageObj.sectionOrBatch].filter(Boolean).join(' ');
    const resp = await fetch('/api/parse-timetable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lane: 'image',
        fileName: rendered.fileName,
        section: sectionFilter,
        pages: [
          {
            pageNumber: rendered.pageNumber,
            imageBase64: rendered.imageBase64,
            mimeType: rendered.mimeType,
            extractedText: rendered.extractedText,
          },
        ],
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error || `HTTP ${resp.status} while parsing page ${pageObj.pageNumber}.`);
    }
    const built = buildScheduleFromApiResponse(data);
    const [draft] = buildBulkPackDraftsFromPages(
      [
        {
          pageNumber: pageObj.pageNumber,
          branch: pageObj.branch,
          sectionOrBatch: pageObj.sectionOrBatch,
          subjects: built.subjects,
          timeSlots: built.timeSlots,
          timetable: built.timetable,
          included: true,
        },
      ],
      sharedCalendarMeta
    );
    return draft;
  };

  const handleStartSequentialParse = async () => {
    if (!pdfFile || selectedPages.length === 0) return;
    if (!isOnline) {
      setErrorMsg('Reconnect to the internet to run AI extraction.');
      return;
    }
    setErrorMsg('');
    abortRef.current = false;
    setStep(2);
    setParsing(true);
    setParseIndex(0);

    const initialStatuses = {};
    selectedPages.forEach((p) => {
      initialStatuses[p.pageNumber] = { status: 'pending' };
    });
    setPageStatuses(initialStatuses);

    const collectedDrafts = [];
    for (let i = 0; i < selectedPages.length; i += 1) {
      if (abortRef.current) {
        setPageStatuses((prev) => ({
          ...prev,
          [selectedPages[i].pageNumber]: { status: 'cancelled' },
        }));
        continue;
      }
      const p = selectedPages[i];
      setParseIndex(i + 1);
      setPageStatuses((prev) => ({
        ...prev,
        [p.pageNumber]: { status: 'parsing' },
      }));
      try {
        const draft = await parseSinglePage(p);
        collectedDrafts.push(draft);
        setPageStatuses((prev) => ({
          ...prev,
          [p.pageNumber]: { status: 'done', draft },
        }));
      } catch (err) {
        setPageStatuses((prev) => ({
          ...prev,
          [p.pageNumber]: { status: 'error', error: err?.message || 'Extraction failed.' },
        }));
      }
    }

    setParsing(false);
    if (collectedDrafts.length > 0) {
      setDrafts(collectedDrafts);
    }
  };

  const handleRetryPage = async (pageObj) => {
    if (!isOnline || parsing) return;
    setPageStatuses((prev) => ({
      ...prev,
      [pageObj.pageNumber]: { status: 'parsing' },
    }));
    try {
      const draft = await parseSinglePage(pageObj);
      setPageStatuses((prev) => ({
        ...prev,
        [pageObj.pageNumber]: { status: 'done', draft },
      }));
      setDrafts((prev) => [
        ...prev.filter((d) => d.pageNumber !== pageObj.pageNumber),
        draft,
      ]);
    } catch (err) {
      setPageStatuses((prev) => ({
        ...prev,
        [pageObj.pageNumber]: { status: 'error', error: err?.message || 'Retry failed.' },
      }));
    }
  };

  const includedDrafts = drafts.filter((d) => d.included);

  const handleBulkPublish = async () => {
    if (!isOnline || publishing || includedDrafts.length === 0) return;
    setPublishing(true);
    const nextResults = { ...publishResults };
    let okCount = 0;

    for (const draft of includedDrafts) {
      try {
        const saved = await publishTimetablePack(db, draft, user);
        nextResults[draft.draftId] = {
          ok: true,
          msg: `Published v${saved.version}`,
        };
        okCount += 1;
      } catch (err) {
        const isPerm = String(err?.code || '').toLowerCase() === 'permission-denied';
        nextResults[draft.draftId] = {
          ok: false,
          msg: isPerm
            ? 'Permission denied — deploy updated firestore.rules'
            : err?.message || 'Failed to publish',
        };
      }
      setPublishResults({ ...nextResults });
    }

    setPublishing(false);
    if (okCount > 0) {
      onShowToast?.(`Published ${okCount} official timetable pack${okCount === 1 ? '' : 's'}!`);
      onPublished?.();
    }
  };

  const editingDraft = drafts.find((d) => d.draftId === editingDraftId) || null;

  return (
    <ModalPortal lockScroll>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import Multi-Branch Master PDF"
        data-testid="master-pdf-importer-modal"
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-2 sm:p-4 glass-modal-scrim"
        onClick={() => !editingDraftId && onClose?.()}
      >
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.97 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="relative z-[110] w-full max-w-4xl max-h-[88dvh] flex flex-col overflow-hidden glass-liquid-modal lg-sheet rounded-3xl"
        >
          {/* Sticky Header */}
          <div className="modal-sticky-header shrink-0 px-4 sm:px-5 pt-4 pb-3.5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#3F4F24] dark:text-[#9AC062]">
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Step {step} of 3 · Master PDF Bulk Importer</span>
              </div>
              <h3 className="font-display text-lg font-medium text-[#161A11] dark:text-[#F2ECE0] leading-snug mt-0.5">
                {step === 1
                  ? 'Upload & Select Branch Pages'
                  : step === 2
                  ? 'Sequential AI Page Extraction'
                  : 'Review, Edit & Bulk Publish Packs'}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Master PDF Importer"
              className="glass-liquid-pill w-9 h-9 rounded-full flex items-center justify-center text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="modal-scroll-body flex-1 overflow-y-auto px-4 sm:px-5 pb-5 space-y-4">
            {errorMsg && (
              <div className="rounded-2xl px-3.5 py-2.5 bg-[#AE422B]/12 border border-[#AE422B]/30 text-xs text-[#872E1B] dark:text-[#F8B4A6] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* STEP 1: Upload & Pick Pages */}
            {step === 1 && (
              <>
                <div className="glass-liquid-inset rounded-2xl p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5C6152] dark:text-[#A5AE98] mb-1">
                        Year
                      </label>
                      <input
                        type="text"
                        value={yearLabel}
                        onChange={(e) => setYearLabel(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-xl bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5C6152] dark:text-[#A5AE98] mb-1">
                        Semester Label
                      </label>
                      <input
                        type="text"
                        value={semesterLabel}
                        onChange={(e) => setSemesterLabel(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-xl bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5C6152] dark:text-[#A5AE98] mb-1">
                        Shared Changelog
                      </label>
                      <input
                        type="text"
                        value={changelog}
                        onChange={(e) => setChangelog(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-xl bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] text-xs"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 pt-1 text-xs text-[#161A11] dark:text-[#F2ECE0] cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="shared-vnit-calendar-toggle"
                      checked={applySharedCalendar}
                      onChange={(e) => setApplySharedCalendar(e.target.checked)}
                      className="mt-0.5 accent-[#3F4F24]"
                    />
                    <span>
                      Apply my current VNIT Semester Dates, Holidays &amp; Working-Saturday Swaps to all packs
                    </span>
                  </label>
                </div>

                {/* File Drop / Upload Trigger */}
                <div className="glass-liquid-inset rounded-2xl p-5 text-center space-y-2.5 border border-dashed border-[#3F4F24]/35">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => handleFileChange(e.target.files?.[0])}
                    className="hidden"
                  />
                  <FileUp className="w-6 h-6 mx-auto text-[#3F4F24] dark:text-[#9AC062]" />
                  <p className="text-xs font-medium text-[#161A11] dark:text-[#F2ECE0]">
                    {pdfFile
                      ? `Loaded: ${pdfFile.name} (${pages.length} page${pages.length === 1 ? '' : 's'})`
                      : 'Upload VNIT multi-branch Master Timetable PDF'}
                  </p>
                  <button
                    type="button"
                    disabled={inspecting}
                    onClick={() => fileRef.current?.click()}
                    className="glass-liquid-pill inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-[#3F4F24] dark:text-[#9AC062] cursor-pointer"
                  >
                    {inspecting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Rendering previews…</span>
                      </>
                    ) : (
                      <span>{pdfFile ? 'Choose Another PDF' : 'Select Master PDF'}</span>
                    )}
                  </button>
                </div>

                {/* Thumbnails Grid */}
                {pages.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                        Selected Pages ({selectedPages.length}/{pages.length})
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPages((prev) => prev.map((p) => ({ ...p, selected: true })))}
                          className="glass-liquid-pill px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer"
                        >
                          Select All
                        </button>
                        <button
                          type="button"
                          onClick={() => setPages((prev) => prev.map((p) => ({ ...p, selected: false })))}
                          className="glass-liquid-pill px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer"
                        >
                          Deselect All
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {pages.map((p) => (
                        <div
                          key={p.pageNumber}
                          className={`rounded-2xl p-2.5 border transition-all space-y-2 ${
                            p.selected
                              ? 'glass-liquid-card border-[#3F4F24]/50'
                              : 'glass-liquid-inset border-black/[0.06] dark:border-white/[0.08] opacity-70'
                          }`}
                        >
                          <div className="relative overflow-hidden rounded-xl bg-white">
                            <img
                              src={p.previewDataUrl}
                              alt={`PDF page ${p.pageNumber}`}
                              className="w-full h-28 object-cover object-top"
                            />
                            <label className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-semibold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={p.selected}
                                onChange={(e) =>
                                  setPages((prev) =>
                                    prev.map((item) =>
                                      item.pageNumber === p.pageNumber
                                        ? { ...item, selected: e.target.checked }
                                        : item
                                    )
                                  )
                                }
                                className="accent-[#8FB359]"
                              />
                              <span>Page {p.pageNumber}</span>
                            </label>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="text"
                              placeholder="Branch (CSE)"
                              value={p.branch}
                              onChange={(e) =>
                                setPages((prev) =>
                                  prev.map((item) =>
                                    item.pageNumber === p.pageNumber
                                      ? { ...item, branch: e.target.value.toUpperCase() }
                                      : item
                                  )
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] text-[11px] font-semibold"
                            />
                            <input
                              type="text"
                              placeholder="Sec/Batch"
                              value={p.sectionOrBatch}
                              onChange={(e) =>
                                setPages((prev) =>
                                  prev.map((item) =>
                                    item.pageNumber === p.pageNumber
                                      ? { ...item, sectionOrBatch: e.target.value }
                                      : item
                                  )
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] text-[11px]"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* STEP 2: Sequential Extraction Progress */}
            {step === 2 && (
              <div className="space-y-3">
                <div className="glass-liquid-inset rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                    {parsing ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#3F4F24] dark:text-[#9AC062]" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-[#3F4F24] dark:text-[#9AC062]" />
                    )}
                    <span>
                      {parsing
                        ? `Parsing page ${parseIndex} of ${selectedPages.length} (${
                            selectedPages[Math.max(0, parseIndex - 1)]?.branch || 'Branch'
                          })…`
                        : `Finished parsing (${drafts.length}/${selectedPages.length} succeeded)`}
                    </span>
                  </div>
                  {parsing && (
                    <button
                      type="button"
                      onClick={() => {
                        abortRef.current = true;
                      }}
                      className="glass-liquid-pill inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold text-[#AE422B] cursor-pointer"
                    >
                      <StopCircle className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {selectedPages.map((p) => {
                    const st = pageStatuses[p.pageNumber] || { status: 'pending' };
                    return (
                      <div
                        key={p.pageNumber}
                        className="glass-liquid-inset rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                            Page {p.pageNumber} · {p.branch}
                            {p.sectionOrBatch ? ` (${p.sectionOrBatch})` : ''}
                          </span>
                          {st.status === 'error' && (
                            <p className="text-[11px] text-[#AE422B] dark:text-[#F09A8C] truncate">
                              {st.error}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {st.status === 'parsing' && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3F4F24]" />
                          )}
                          {st.status === 'done' && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062]">
                              <Check className="w-3.5 h-3.5" />
                              <span>{st.draft?.subjects?.length || 0} subj</span>
                            </span>
                          )}
                          {st.status === 'error' && (
                            <button
                              type="button"
                              onClick={() => handleRetryPage(p)}
                              className="glass-liquid-pill inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#3F4F24] cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Retry</span>
                            </button>
                          )}
                          {(st.status === 'pending' || st.status === 'cancelled') && (
                            <span className="text-[11px] text-[#5C6152] capitalize">
                              {st.status}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 3: Review, Edit Grid & Bulk Publish */}
            {step === 3 && !editingDraft && (
              <div className="space-y-2.5">
                {drafts.length === 0 ? (
                  <p className="text-xs text-[#5C6152] py-6 text-center glass-liquid-inset rounded-2xl">
                    No parsed drafts yet. Go back and parse at least one page.
                  </p>
                ) : (
                  drafts.map((draft) => {
                    const cls = classifyDraftPublishAction(draft, existingPacks);
                    const res = publishResults[draft.draftId];
                    return (
                      <div
                        key={draft.draftId}
                        className="glass-liquid-inset rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={draft.included}
                            onChange={(e) =>
                              setDrafts((prev) =>
                                prev.map((d) =>
                                  d.draftId === draft.draftId
                                    ? { ...d, included: e.target.checked }
                                    : d
                                )
                              )
                            }
                            className="mt-1 accent-[#3F4F24]"
                          />
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                                {draft.branch}
                                {draft.sectionOrBatch ? ` · ${draft.sectionOrBatch}` : ''}
                              </span>
                              <span className="font-mono-num text-[10px] px-2 py-0.5 rounded-full bg-[#3F4F24]/14 dark:bg-[#8FB359]/20 text-[#2E3B18] dark:text-[#C5E395]">
                                {cls.badge}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono-num text-[#4A5042] dark:text-[#A5AE98] truncate">
                              {draft.packId} · {draft.subjects?.length || 0} subj ·{' '}
                              {countWeeklySlots(draft.timetable)} slots ·{' '}
                              {countLabSubjects(draft.subjects)} labs (2h)
                            </p>
                            {res && (
                              <p
                                className={`text-[11px] font-medium ${
                                  res.ok
                                    ? 'text-[#3F4F24] dark:text-[#9AC062]'
                                    : 'text-[#AE422B] dark:text-[#F09A8C]'
                                }`}
                              >
                                {res.msg}
                              </p>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setEditingDraftId(draft.draftId)}
                          className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062] shrink-0 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Inspect / Edit Grid</span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Inline Draft Grid Editor (reuses WeeklyTimetableBuilder) */}
            {step === 3 && editingDraft && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                    Editing {editingDraft.branch}
                    {editingDraft.sectionOrBatch ? ` · ${editingDraft.sectionOrBatch}` : ''} (
                    {editingDraft.packId})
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
                  timeSlots={editingDraft.timeSlots}
                  timetable={editingDraft.timetable}
                  onChangeTimetable={(nextTimetable) =>
                    setDrafts((prev) =>
                      prev.map((d) =>
                        d.draftId === editingDraft.draftId ? { ...d, timetable: nextTimetable } : d
                      )
                    )
                  }
                  onChangeTimeSlots={(nextSlots) =>
                    setDrafts((prev) =>
                      prev.map((d) =>
                        d.draftId === editingDraft.draftId ? { ...d, timeSlots: nextSlots } : d
                      )
                    )
                  }
                />
              </div>
            )}
          </div>

          {/* Footer Controls */}
          <div className="shrink-0 px-4 sm:px-5 py-3.5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
            {step === 1 ? (
              <button
                type="button"
                onClick={onClose}
                className="glass-liquid-pill min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            ) : (
              <button
                type="button"
                disabled={parsing}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="glass-liquid-pill min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}

            {step === 1 && (
              <button
                type="button"
                disabled={!pdfFile || selectedPages.length === 0 || inspecting}
                onClick={handleStartSequentialParse}
                className="glass-jewel-olive min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <span>Parse {selectedPages.length} Page{selectedPages.length === 1 ? '' : 's'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {step === 2 && (
              <button
                type="button"
                disabled={parsing || drafts.length === 0}
                onClick={() => setStep(3)}
                className="glass-jewel-olive min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <span>Review {drafts.length} Draft{drafts.length === 1 ? '' : 's'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {step === 3 && !editingDraft && (
              <button
                type="button"
                disabled={publishing || includedDrafts.length === 0 || !isOnline}
                onClick={handleBulkPublish}
                className="glass-jewel-olive min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {publishing
                    ? 'Publishing…'
                    : `Publish ${includedDrafts.length} Verified Pack${
                        includedDrafts.length === 1 ? '' : 's'
                      }`}
                </span>
              </button>
            )}
          </div>
        </motion.div>
      </div>
    </ModalPortal>
  );
}
