import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import ModalPortal from '../ui/ModalPortal';
import {
  FileUp,
  FileText,
  ScanLine,
  X,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Download,
  BookOpen,
  Layers,
  Trash2,
  Calendar,
  CalendarDays,
  Filter,
  RefreshCw,
  Plus,
  ChevronDown,
  WifiOff,
} from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import {
  analyzeAcademicCalendar,
  analyzeDualImport,
  createSampleTimetableTextFile,
  isSupportedImportFile,
  makeEntryConflictKey,
  prepareDocumentPayload,
  rebuildImportedSchedule,
  retrySingleTimetablePage,
  runLocalDualFallback,
  VisionApiError,
} from '../../utils/dualPdfImporter';
import { materializeSchedule } from '../../utils/pdfTimetableDetector';
import { DAYS_MON_SAT, getDayShort, getTodayLocal } from '../../utils/dateUtils';
import { getMergedTimeRange, getSlotSpanCount } from '../../utils/scheduleEngine';

const FILTER_TABS = [
  { id: 'All', label: 'All' },
  { id: 'Lecture', label: 'Lectures' },
  { id: 'Tutorial', label: 'Tutorials' },
  { id: 'Lab', label: 'Labs' },
];

export default function PdfTimetableDetectorModal({
  onClose,
  onApplyDetected,
}) {
  const { isOnline } = useOnlineStatus();
  const calendarInputRef = useRef(null);
  const timetableInputRef = useRef(null);

  const [calDragActive, setCalDragActive] = useState(false);
  const [ttDragActive, setTtDragActive] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [stageText, setStageText] = useState('');
  const [error, setError] = useState('');
  const [errorMeta, setErrorMeta] = useState(null); // { canRetry, canFallbackLocal }

  // Input mode ('file' | 'paste') & prepared documents
  const [calInputMode, setCalInputMode] = useState('file');
  const [ttInputMode, setTtInputMode] = useState('file');
  const [calPastedText, setCalPastedText] = useState('');
  const [ttPastedText, setTtPastedText] = useState('');
  const [preparedCalendar, setPreparedCalendar] = useState(null);
  const [preparedTimetable, setPreparedTimetable] = useState(null);
  const [selectedTtPages, setSelectedTtPages] = useState([]);
  const [retryingPageNo, setRetryingPageNo] = useState(null);
  const [pageRetryError, setPageRetryError] = useState('');
  const [retryingCalNative, setRetryingCalNative] = useState(false);
  const [showExtractedText, setShowExtractedText] = useState(false);
  const [multiPagePicker, setMultiPagePicker] = useState(null); // { file, pageCount, pages }
  const [pickingSinglePage, setPickingSinglePage] = useState(false);

  // 3-field inline filter
  const [section, setSection] = useState('');
  const [practicalBatch, setPracticalBatch] = useState('');
  const [tutorialBatch, setTutorialBatch] = useState('');

  // Review state (Dual-Tab + Live Interactive Batch Filter)
  const [detected, setDetected] = useState(null);
  const [rawImportData, setRawImportData] = useState(null);
  const [reviewPracticalBatch, setReviewPracticalBatch] = useState('All');
  const [reviewTutorialBatch, setReviewTutorialBatch] = useState('All');
  const [reviewTab, setReviewTab] = useState('timetable'); // 'calendar' | 'timetable'
  const [countTutorialsWithLectures, setCountTutorialsWithLectures] = useState(false);
  const [typeFilter, setTypeFilter] = useState('All');

  // Editable Calendar review state
  const [calSemStart, setCalSemStart] = useState('');
  const [calSemEnd, setCalSemEnd] = useState('');
  const [calHolidays, setCalHolidays] = useState([]);
  const [calDayOverrides, setCalDayOverrides] = useState([]);
  const [calEvents, setCalEvents] = useState([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (!analyzing) {
      setElapsedSeconds(0);
      return undefined;
    }
    setElapsedSeconds(0);
    const id = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [analyzing]);

  // Quick-add override / holiday inside Tab 1
  const [newOvrDate, setNewOvrDate] = useState(getTodayLocal());
  const [newOvrFollow, setNewOvrFollow] = useState('Tue');
  const [newHolLabel, setNewHolLabel] = useState('');
  const [newHolStart, setNewHolStart] = useState(getTodayLocal());

  // Inline "+ Add Missing Class" state inside Tab 2
  const [showAddMissing, setShowAddMissing] = useState(false);
  const [addDay, setAddDay] = useState('Mon');
  const [addStart, setAddStart] = useState('17:00');
  const [addEnd, setAddEnd] = useState('17:55');
  const [addCode, setAddCode] = useState('');
  const [addName, setAddName] = useState('');
  const [addType, setAddType] = useState('Tutorial');
  const [addWeight, setAddWeight] = useState(1);
  const [addBatch, setAddBatch] = useState('');

  const handleOpenAddMissing = (prefillCode = '', prefillType = 'Tutorial', prefillBatch = '') => {
    setShowAddMissing(true);
    if (prefillCode) {
      setAddCode(prefillCode);
      const match =
        detected?.subjects?.find((s) => s.code === prefillCode) ||
        rawImportData?.courseCatalog?.find((c) => c.code === prefillCode);
      setAddName(match?.fullName || match?.name || prefillCode);
    }
    if (prefillType) {
      setAddType(prefillType);
      setAddWeight(prefillType === 'Lab' ? 2 : 1);
    }
    if (prefillBatch) {
      setAddBatch(prefillBatch);
    } else if (prefillType === 'Tutorial' && reviewTutorialBatch !== 'All') {
      setAddBatch(reviewTutorialBatch);
    } else if (prefillType === 'Lab' && reviewPracticalBatch !== 'All') {
      setAddBatch(reviewPracticalBatch);
    }
  };

  const handleAddMissingSubmit = (e) => {
    e.preventDefault();
    const cleanCode = addCode.replace(/\s+/g, '').toUpperCase();
    if (!cleanCode || !addStart || !addEnd) return;
    const matchedCatalog = rawImportData?.courseCatalog?.find((c) => c.code === cleanCode);
    const matchedSubject = detected?.subjects?.find((s) => s.code === cleanCode);
    const finalName =
      addName.trim() || matchedCatalog?.fullName || matchedSubject?.baseName || cleanCode;
    const newRawEntry = {
      day: addDay,
      startTime: addStart,
      endTime: addEnd,
      subjectCode: cleanCode,
      subjectName: finalName,
      type: addType,
      weight: addType === 'Lab' ? Math.max(2, Number(addWeight) || 2) : Number(addWeight) || 1,
      batches: addBatch && addBatch !== 'None' ? [addBatch.trim().toUpperCase()] : [],
      room: null,
      confidence: 'high',
      reason: 'Manually added in review',
    };

    if (rawImportData) {
      const nextRaw = {
        ...rawImportData,
        allEntries: [...(rawImportData.allEntries || []), newRawEntry],
      };
      setRawImportData(nextRaw);
      const rebuilt = rebuildImportedSchedule(nextRaw, {
        practicalBatch: reviewPracticalBatch === 'All' ? '' : reviewPracticalBatch,
        tutorialBatch: reviewTutorialBatch === 'All' ? '' : reviewTutorialBatch,
        countTutorialsWithLectures,
      });
      if (rebuilt) setDetected(rebuilt);
    }
    setAddCode('');
    setAddName('');
    setShowAddMissing(false);
  };

  const handlePrepareCalendar = async (file) => {
    if (!isSupportedImportFile(file)) {
      setError('Academic Calendar must be a .pdf, .txt, .md, .csv, .tsv, or screenshot (.png/.jpg/.webp).');
      return;
    }
    setError('');
    setErrorMeta(null);
    setPreparing(true);
    setStageText('Inspecting Academic Calendar…');
    try {
      const prep = await prepareDocumentPayload(file, '', 'calendar');
      setPreparedCalendar(prep);
    } catch (err) {
      setError(err?.message || 'Could not read Academic Calendar file.');
    } finally {
      setPreparing(false);
      setStageText('');
    }
  };

  const handleSelectSinglePdfPage = async (pageObj) => {
    if (!multiPagePicker?.file || pickingSinglePage) return;
    setPickingSinglePage(true);
    setError('');
    setStageText(`Extracting Page ${pageObj.pageNumber} only…`);
    try {
      const { renderSinglePdfPageForAI } = await import('../../utils/pdfPageSplitter');
      const rendered = await renderSinglePdfPageForAI(
        multiPagePicker.file,
        pageObj.pageNumber,
        { scale: 2.0, maxDimension: 1800, quality: 0.84 }
      );
      const binStr = atob(rendered.imageBase64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i += 1) bytes[i] = binStr.charCodeAt(i);
      const singlePageFile = new File([bytes], rendered.fileName, { type: 'image/jpeg' });

      if (pageObj.guessedBranch && !section.trim()) {
        setSection(
          [pageObj.guessedBranch, pageObj.guessedSectionOrBatch].filter(Boolean).join(' ')
        );
      }
      setMultiPagePicker(null);

      const prep = await prepareDocumentPayload(singlePageFile, '', 'timetable');
      setPreparedTimetable(prep);
      setSelectedTtPages((prep?.pages || []).map((p) => p.pageNumber));
    } catch (err) {
      setError(err?.message || `Could not extract Page ${pageObj.pageNumber}.`);
    } finally {
      setPickingSinglePage(false);
      setStageText('');
    }
  };

  const handlePrepareTimetable = async (file, { autoAnalyze = false } = {}) => {
    if (!isSupportedImportFile(file)) {
      setError('Weekly Timetable must be a .pdf, .txt, .md, .csv, .tsv, or screenshot (.png/.jpg/.webp).');
      return;
    }
    setError('');
    setErrorMeta(null);
    setDetected(null);
    setMultiPagePicker(null);
    setPreparing(true);
    setStageText('Routing Timetable document…');

    try {
      const isPdf = /\.pdf$/i.test(String(file.name || '')) || file.type === 'application/pdf';
      if (isPdf && !autoAnalyze) {
        const { inspectPdfPages } = await import('../../utils/pdfPageSplitter');
        const info = await inspectPdfPages(file, { thumbnailWidth: 420 });
        if ((info?.pageCount || 0) > 1 && (info?.pages || []).length > 1) {
          setMultiPagePicker({
            file,
            pageCount: info.pageCount,
            pages: info.pages,
          });
          setPreparing(false);
          setStageText('');
          return;
        }
      }

      const prep = await prepareDocumentPayload(file, '', 'timetable');
      setPreparedTimetable(prep);
      setSelectedTtPages((prep?.pages || []).map((p) => p.pageNumber));
      setPreparing(false);
      setStageText('');

      if (autoAnalyze) {
        await runDualAnalysis(prep);
      }
    } catch (err) {
      setError(err?.message || 'Could not read Weekly Timetable file.');
      setPreparing(false);
      setStageText('');
    }
  };

  const resolveActiveTimetableSource = async (explicitTt = null) => {
    if (explicitTt) return explicitTt;
    if (ttInputMode === 'paste') {
      return ttPastedText.trim()
        ? prepareDocumentPayload(null, ttPastedText, 'timetable')
        : null;
    }
    return preparedTimetable;
  };

  const resolveActiveCalendarSource = async () => {
    if (calInputMode === 'paste') {
      return calPastedText.trim()
        ? prepareDocumentPayload(null, calPastedText, 'calendar')
        : null;
    }
    return preparedCalendar;
  };

  const runDualAnalysis = async (explicitTt = null) => {
    const ttSource = await resolveActiveTimetableSource(explicitTt);
    if (!ttSource) {
      setError('Please upload a Timetable (.pdf, .txt, .md, .csv, screenshot) or paste your schedule text first.');
      return;
    }

    const calSource = await resolveActiveCalendarSource();

    setError('');
    setErrorMeta(null);
    setAnalyzing(true);
    setStageText(
      calSource
        ? 'Extracting Calendar & Timetable…'
        : 'Extracting schedule & running verification…'
    );

    try {
      const result = await analyzeDualImport({
        preparedCalendar: calSource,
        preparedTimetable: ttSource,
        selectedTimetablePages: selectedTtPages,
        section,
        practicalBatch,
        tutorialBatch,
        countTutorialsWithLectures,
        onProgress: (msg) => setStageText(msg),
      });

      applyResultToReviewState(result);
    } catch (err) {
      setError(err?.message || 'Could not extract schedule from input.');
      setErrorMeta({
        canRetry: true,
        canFallbackLocal:
          err instanceof VisionApiError
            ? err.canFallbackLocal
            : Boolean(ttSource?.text),
      });
    } finally {
      setAnalyzing(false);
      setStageText('');
    }
  };

  const handleRetryFailedPage = async (pageNumber) => {
    if (!preparedTimetable || !rawImportData || retryingPageNo !== null) return;
    setRetryingPageNo(pageNumber);
    setPageRetryError('');
    try {
      const updated = await retrySingleTimetablePage({
        preparedTimetable,
        pageNumber,
        rawImportData,
        section,
        practicalBatch: reviewPracticalBatch === 'All' ? '' : reviewPracticalBatch,
        tutorialBatch: reviewTutorialBatch === 'All' ? '' : reviewTutorialBatch,
        countTutorialsWithLectures,
        onProgress: (msg) => setStageText(msg),
      });
      setRawImportData(updated.rawImportData);
      setDetected(updated);
    } catch (err) {
      setPageRetryError(err?.message || `Could not retry Page ${pageNumber}.`);
    } finally {
      setRetryingPageNo(null);
      setStageText('');
    }
  };

  const handleRetryCalendarNative = async () => {
    if (retryingCalNative) return;
    const calSource = await resolveActiveCalendarSource();
    if (!calSource) return;
    setRetryingCalNative(true);
    setStageText('Retrying Academic Calendar with Native PDF Vision…');
    try {
      const canNative = Boolean(calSource.pdfBase64 || calSource.nativePdfFallbackBase64);
      const nextCal = await analyzeAcademicCalendar(calSource, (m) => setStageText(m), {
        forceLane: canNative ? 'native_pdf' : null,
      });
      if (nextCal) {
        const nextSemStart = nextCal.semesterStart || calSemStart || null;
        const nextSemEnd = nextCal.lastTeachingDate || nextCal.semesterEnd || calSemEnd || null;
        setCalSemStart(nextSemStart || '');
        setCalSemEnd(nextSemEnd || '');
        setCalHolidays(nextCal.holidays || []);
        setCalDayOverrides(nextCal.dayOverrides || []);
        setCalEvents(nextCal.events || []);

        const updatedDiag = {
          hasError: false,
          errorMessage: null,
          laneUsed: nextCal.laneUsed || 'native_pdf',
          modelUsed: nextCal.modelUsed || null,
          verification: nextCal.verification || null,
          canRetryNativeVision: canNative,
        };
        setDetected((prev) =>
          prev
            ? {
                ...prev,
                semesterDates:
                  nextSemStart || nextSemEnd
                    ? { semesterStart: nextSemStart, semesterEnd: nextSemEnd }
                    : prev.semesterDates,
                calendar: nextCal,
                calendarDiagnostics: updatedDiag,
              }
            : prev
        );
        setRawImportData((prev) =>
          prev
            ? {
                ...prev,
                semesterDates:
                  nextSemStart || nextSemEnd
                    ? { semesterStart: nextSemStart, semesterEnd: nextSemEnd }
                    : prev.semesterDates,
                calendar: nextCal,
                calendarDiagnostics: updatedDiag,
              }
            : prev
        );
      }
    } catch (err) {
      setDetected((prev) =>
        prev
          ? {
              ...prev,
              calendarDiagnostics: {
                ...(prev.calendarDiagnostics || {}),
                hasError: true,
                errorMessage: err?.message || 'Native Vision retry failed.',
                laneUsed: err?.laneUsed || 'native_pdf',
              },
            }
          : prev
      );
    } finally {
      setRetryingCalNative(false);
      setStageText('');
    }
  };

  const togglePageSelection = (pageNumber) => {
    setError('');
    setSelectedTtPages((prev) =>
      prev.includes(pageNumber)
        ? prev.filter((p) => p !== pageNumber)
        : [...prev, pageNumber].sort((a, b) => a - b)
    );
  };

  const applyResultToReviewState = (result) => {
    setDetected(result);
    setRawImportData(result.rawImportData || null);
    setReviewPracticalBatch(practicalBatch.trim().toUpperCase() || 'All');
    setReviewTutorialBatch(tutorialBatch.trim().toUpperCase() || 'All');
    setTypeFilter('All');
    setShowExtractedText(false);
    const cal = result.calendar;
    setCalSemStart(result.semesterDates?.semesterStart || '');
    setCalSemEnd(result.semesterDates?.semesterEnd || '');
    setCalHolidays(cal?.holidays || []);
    setCalDayOverrides(cal?.dayOverrides || []);
    setCalEvents(cal?.events || []);

    if (cal && (cal.holidays?.length || cal.dayOverrides?.length || cal.semesterStart)) {
      setReviewTab('calendar');
    } else {
      setReviewTab('timetable');
    }
  };

  const handleBatchSwitch = (nextPrac, nextTut, nextMergeTut = countTutorialsWithLectures) => {
    setReviewPracticalBatch(nextPrac);
    setReviewTutorialBatch(nextTut);
    if (!rawImportData) return;
    const rebuilt = rebuildImportedSchedule(rawImportData, {
      practicalBatch: nextPrac === 'All' ? '' : nextPrac,
      tutorialBatch: nextTut === 'All' ? '' : nextTut,
      countTutorialsWithLectures: nextMergeTut,
    });
    if (rebuilt) {
      setDetected(rebuilt);
      setTypeFilter('All');
    }
  };

  const handleLocalFallback = async () => {
    const ttSource = await resolveActiveTimetableSource();
    if (!ttSource) return;
    const calSource = await resolveActiveCalendarSource();
    setError('');
    setErrorMeta(null);
    try {
      const result = runLocalDualFallback({
        preparedCalendar: calSource,
        preparedTimetable: ttSource,
        countTutorialsWithLectures,
      });
      applyResultToReviewState(result);
    } catch (err) {
      setError(err?.message || 'Local text fallback failed.');
      setErrorMeta({ canRetry: true, canFallbackLocal: false });
    }
  };

  const handleToggleMergeTutorials = () => {
    const nextVal = !countTutorialsWithLectures;
    setCountTutorialsWithLectures(nextVal);
    if (rawImportData) {
      handleBatchSwitch(reviewPracticalBatch, reviewTutorialBatch, nextVal);
      return;
    }
    if (detected?.rawEntries) {
      const rematerialized = materializeSchedule(detected, {
        countTutorialsWithLectures: nextVal,
      });
      setDetected({
        ...rematerialized,
        collisions: detected.collisions || [],
        calendar: detected.calendar,
      });
      setTypeFilter('All');
    }
  };

  const handleTrySampleText = () => {
    const sampleFile = createSampleTimetableTextFile();
    setTtInputMode('file');
    handlePrepareTimetable(sampleFile, { autoAnalyze: true });
  };

  const handleDownloadSampleText = () => {
    const sampleFile = createSampleTimetableTextFile();
    const url = URL.createObjectURL(sampleFile);
    const a = document.createElement('a');
    a.href = url;
    a.download = sampleFile.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const updateDetectedSubject = (subId, patch) => {
    setDetected((prev) => {
      if (!prev) return prev;
      const updatedSubjects = prev.subjects.map((s) =>
        s.id === subId ? { ...s, ...patch } : s
      );
      const updatedSubMap = Object.fromEntries(updatedSubjects.map((s) => [s.id, s]));

      const updatedTimetable = {};
      DAYS_MON_SAT.forEach((d) => {
        updatedTimetable[d] = (prev.timetable[d] || []).map((entry) => {
          if (entry.subjectId !== subId) return entry;
          const sub = updatedSubMap[subId];
          return {
            ...entry,
            customWeight: sub.weight > 1 && entry.durationSlots === 1 ? sub.weight : null,
          };
        });
      });

      return {
        ...prev,
        subjects: updatedSubjects,
        timetable: updatedTimetable,
      };
    });
  };

  const removeDetectedSubject = (subId) => {
    setDetected((prev) => {
      if (!prev) return prev;
      const nextTimetable = {};
      DAYS_MON_SAT.forEach((d) => {
        nextTimetable[d] = (prev.timetable[d] || []).filter((e) => e.subjectId !== subId);
      });
      return {
        ...prev,
        subjects: prev.subjects.filter((s) => s.id !== subId),
        timetable: nextTimetable,
      };
    });
  };

  const removeDetectedTimetableEntry = (day, entryId) => {
    setDetected((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        timetable: {
          ...prev.timetable,
          [day]: (prev.timetable[day] || []).filter((e) => e.id !== entryId),
        },
      };
    });
  };

  const handleApplyComplete = () => {
    if (!detected) return;
    const cleanSubjects = detected.subjects.map((s) => ({
      id: s.id,
      name: s.name,
      code: s.code,
      type: s.type,
      weight: s.weight,
      examSlot: s.examSlot || null,
      initialAttended: 0,
      initialTotal: 0,
    }));

    const cleanTimetable = {};
    DAYS_MON_SAT.forEach((day) => {
      cleanTimetable[day] = (detected.timetable[day] || []).map((entry) => {
        const span = Math.max(1, Number(entry.span ?? entry.durationSlots) || 1);
        return {
          id: entry.id,
          slotId: entry.slotId,
          subjectId: entry.subjectId,
          span,
          durationSlots: span,
          customWeight: entry.customWeight ?? null,
          ...(entry.startTime ? { startTime: entry.startTime } : {}),
          ...(entry.endTime ? { endTime: entry.endTime } : {}),
        };
      });
    });

    const dayOverridesDict = {};
    calDayOverrides.forEach((ovr) => {
      if (!ovr?.date || !ovr?.followDay) return;
      dayOverridesDict[ovr.date] = {
        followDay: ovr.followDay,
        label: ovr.label || `Instruction Day (${ovr.followDay} Timetable)`,
        confidence: ovr.confidence || 'high',
        reason: ovr.reason || null,
      };
    });

    onApplyDetected({
      ...detected,
      semesterDates:
        calSemStart || calSemEnd
          ? {
              semesterStart: calSemStart || null,
              semesterEnd: calSemEnd || null,
            }
          : detected.semesterDates,
      holidays: calHolidays,
      dayOverrides: dayOverridesDict,
      calendarEvents: calEvents,
      subjects: cleanSubjects,
      timetable: cleanTimetable,
    });
    onClose();
  };

  const totalSessions = detected
    ? DAYS_MON_SAT.reduce((sum, d) => sum + (detected.timetable[d]?.length || 0), 0)
    : 0;

  const countsByType = detected
    ? {
        All: detected.subjects.length,
        Lecture: detected.subjects.filter((s) => s.type === 'Lecture').length,
        Tutorial: detected.subjects.filter((s) => s.type === 'Tutorial').length,
        Lab: detected.subjects.filter((s) => s.type === 'Lab').length,
      }
    : { All: 0, Lecture: 0, Tutorial: 0, Lab: 0 };

  const visibleSubjects = detected
    ? detected.subjects.filter((s) => typeFilter === 'All' || s.type === typeFilter)
    : [];

  const isWorking = preparing || analyzing;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-4 glass-modal-scrim">
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 18, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28 }}
          className="w-full md:max-w-4xl max-h-[92dvh] md:max-h-[89dvh] glass-liquid-modal rounded-t-[28px] md:rounded-[28px] flex flex-col overflow-hidden overscroll-contain"
        >
        <div className="md:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
          <span className="w-10 h-1 rounded-full bg-[#161A11]/15" />
        </div>
        {/* Sticky Header */}
        <div className="px-4 sm:px-7 pt-3 md:pt-5 pb-3.5 border-b border-white/60 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="glass-liquid-pill p-2.5 rounded-2xl text-[#3F4F24] shrink-0">
              <ScanLine className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-lg sm:text-2xl font-medium text-[#14190E]">
                4-Layer AI Schedule & Calendar Importer
              </h3>
              <p className="text-xs text-[#434A3C] mt-0.5">
                Reads <span className="font-mono-num">.txt, .md, .csv, .pdf</span> (digital, flattened, or scanned), screenshots, and pasted text with deterministic self-verification.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="glass-liquid-pill w-10 h-10 inline-flex items-center justify-center rounded-full text-[#434A3C] hover:text-[#14190E] cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Middle Body */}
        <div className="p-5 sm:p-6 pb-6 overflow-y-auto flex-1 space-y-4">
          {!detected ? (
            <div className="space-y-4">
              {/* Dual Dropzones / Paste Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Card 1: Academic Calendar (File OR Paste) */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setCalDragActive(true);
                  }}
                  onDragLeave={() => setCalDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setCalDragActive(false);
                    setCalInputMode('file');
                    const f = e.dataTransfer?.files?.[0];
                    if (f) handlePrepareCalendar(f);
                  }}
                  className={`rounded-2xl border-2 border-dashed p-4 sm:p-5 transition-all flex flex-col justify-between gap-3 ${
                    calDragActive
                      ? 'border-[#3F4F24] bg-[#3F4F24]/10'
                      : preparedCalendar || (calInputMode === 'paste' && calPastedText.trim())
                      ? 'border-[#3F4F24]/60 bg-white/55'
                      : 'border-[#D5C9B4] bg-white/35'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3F4F24]">
                        <CalendarDays className="w-4 h-4" />
                        <span>1. Academic Calendar</span>
                      </span>
                      <div className="glass-liquid-inset p-0.5 rounded-full inline-flex items-center gap-0.5 text-[10px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setCalInputMode('file')}
                          className={`px-2 py-0.5 rounded-full cursor-pointer transition-all ${
                            calInputMode === 'file' ? 'glass-jewel-olive' : 'text-[#434A3C]'
                          }`}
                        >
                          Upload
                        </button>
                        <button
                          type="button"
                          onClick={() => setCalInputMode('paste')}
                          className={`px-2 py-0.5 rounded-full cursor-pointer transition-all ${
                            calInputMode === 'paste' ? 'glass-jewel-olive' : 'text-[#434A3C]'
                          }`}
                        >
                          Paste Text
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[#434A3C]">
                      Optional · Extracts semester start, last teaching date, holidays, exam breaks, and Working Saturdays.
                    </p>
                  </div>

                  {calInputMode === 'paste' ? (
                    <div className="space-y-1.5">
                      <textarea
                        rows={4}
                        value={calPastedText}
                        onChange={(e) => setCalPastedText(e.target.value)}
                        placeholder="Paste Academic Calendar dates, holidays, or Working Saturday notices here…"
                        className="w-full rounded-xl bg-white/80 border border-[#D5C9B4] px-3 py-2 text-base sm:text-xs font-mono-num focus:outline-none focus:border-[#3F4F24]"
                      />
                      <div className="flex items-center justify-between text-[10px] text-[#7A7E6E]">
                        <span>{calPastedText.length.toLocaleString()} chars</span>
                        {calPastedText && (
                          <button
                            type="button"
                            onClick={() => setCalPastedText('')}
                            className="text-[#AE422B] hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  ) : preparedCalendar ? (
                    <div className="glass-liquid-inset p-3 rounded-xl flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#14190E] truncate">
                          {preparedCalendar.fileName}
                        </p>
                        <p className="text-[11px] font-mono-num text-[#3F4F24]">
                          {preparedCalendar.lane === 'native_pdf'
                            ? `Native PDF Vision · ${preparedCalendar.totalPages} page(s)`
                            : preparedCalendar.lane === 'image_pages'
                            ? `Image Vision · ${preparedCalendar.totalPages} page(s)`
                            : `${preparedCalendar.totalPages > 1 ? `${preparedCalendar.totalPages} pages · ` : ''}${preparedCalendar.charCount.toLocaleString()} chars (Text AI)`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreparedCalendar(null)}
                        className="text-xs text-[#AE422B] hover:underline shrink-0 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isWorking}
                      onClick={() => calendarInputRef.current?.click()}
                      className="glass-liquid-pill w-full py-2.5 min-h-[42px] px-3 rounded-xl text-xs font-semibold text-[#2E3B18] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FileUp className="w-3.5 h-3.5" />
                      <span>Upload Calendar (PDF, Text, Image)</span>
                    </button>
                  )}

                  <input
                    ref={calendarInputRef}
                    type="file"
                    accept=".pdf,.txt,.md,.csv,.tsv,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,text/csv,text/markdown,image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handlePrepareCalendar(f);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </div>

                {/* Card 2: Weekly Timetable (File OR Paste) */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setTtDragActive(true);
                  }}
                  onDragLeave={() => setTtDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setTtDragActive(false);
                    setTtInputMode('file');
                    const f = e.dataTransfer?.files?.[0];
                    if (f) handlePrepareTimetable(f);
                  }}
                  className={`rounded-2xl border-2 border-dashed p-4 sm:p-5 transition-all flex flex-col justify-between gap-3 ${
                    ttDragActive
                      ? 'border-[#3F4F24] bg-[#3F4F24]/10'
                      : preparedTimetable || (ttInputMode === 'paste' && ttPastedText.trim())
                      ? 'border-[#3F4F24]/60 bg-white/55'
                      : 'border-[#D5C9B4] bg-white/35'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14190E]">
                        <Layers className="w-4 h-4 text-[#3F4F24]" />
                        <span>2. Weekly Timetable *</span>
                      </span>
                      <div className="glass-liquid-inset p-0.5 rounded-full inline-flex items-center gap-0.5 text-[10px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setTtInputMode('file')}
                          className={`px-2 py-0.5 rounded-full cursor-pointer transition-all ${
                            ttInputMode === 'file' ? 'glass-jewel-olive' : 'text-[#434A3C]'
                          }`}
                        >
                          Upload
                        </button>
                        <button
                          type="button"
                          onClick={() => setTtInputMode('paste')}
                          className={`px-2 py-0.5 rounded-full cursor-pointer transition-all ${
                            ttInputMode === 'paste' ? 'glass-jewel-olive' : 'text-[#434A3C]'
                          }`}
                        >
                          Paste Text
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[#434A3C]">
                      Reads digital PDFs, .txt/.csv/.md, pasted text, scanned PDFs, and phone screenshots.
                    </p>
                  </div>

                  {ttInputMode === 'paste' ? (
                    <div className="space-y-1.5">
                      <textarea
                        rows={4}
                        value={ttPastedText}
                        onChange={(e) => setTtPastedText(e.target.value)}
                        placeholder={`Paste timetable rows from WhatsApp, Notepad, CSV, or college portal…\ne.g. Mon | 08:00-08:55 | CSLA102 Lecture`}
                        className="w-full rounded-xl bg-white/80 border border-[#D5C9B4] px-3 py-2 text-base sm:text-xs font-mono-num focus:outline-none focus:border-[#3F4F24]"
                      />
                      <div className="flex items-center justify-between text-[10px] text-[#7A7E6E]">
                        <span>{ttPastedText.length.toLocaleString()} chars</span>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={handleTrySampleText}
                            className="text-[#3F4F24] font-semibold hover:underline cursor-pointer"
                          >
                            Try Sample .txt
                          </button>
                          {ttPastedText && (
                            <button
                              type="button"
                              onClick={() => setTtPastedText('')}
                              className="text-[#AE422B] hover:underline cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : preparedTimetable ? (
                    <div className="glass-liquid-inset p-3 rounded-xl flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#14190E] truncate">
                          {preparedTimetable.fileName}
                        </p>
                        <p className="text-[11px] font-mono-num text-[#3F4F24]">
                          {preparedTimetable.lane === 'native_pdf'
                            ? `Native PDF Vision · ${preparedTimetable.totalPages} page(s)`
                            : preparedTimetable.lane === 'image_pages'
                            ? `Image Fallback · ${selectedTtPages.length} of ${preparedTimetable.totalPages} page(s)`
                            : `${preparedTimetable.totalPages > 1 ? `${preparedTimetable.totalPages} pages · ` : ''}${preparedTimetable.charCount.toLocaleString()} chars (Text AI)`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPreparedTimetable(null);
                          setSelectedTtPages([]);
                        }}
                        className="text-xs text-[#AE422B] hover:underline shrink-0 cursor-pointer"
                      >
                        Change
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={isWorking}
                        onClick={() => timetableInputRef.current?.click()}
                        className="glass-jewel-olive w-full py-2.5 min-h-[42px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <FileUp className="w-3.5 h-3.5" />
                        <span>Upload Timetable (PDF, Text, Image)</span>
                      </button>
                      <div className="flex items-center justify-center gap-3 text-[11px]">
                        <button
                          type="button"
                          onClick={handleTrySampleText}
                          className="text-[#3F4F24] font-semibold underline underline-offset-2 cursor-pointer"
                        >
                          Try Sample .txt
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadSampleText}
                          className="text-[#434A3C] inline-flex items-center gap-1 hover:text-[#14190E] cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>Download .txt Template</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <input
                    ref={timetableInputRef}
                    type="file"
                    accept=".pdf,.txt,.md,.csv,.tsv,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,text/csv,text/markdown,image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handlePrepareTimetable(f);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </div>
              </div>

              {/* Multi-Page PDF Page Picker Guard (prevents cross-branch AI confusion) */}
              {multiPagePicker && (
                <div
                  data-testid="student-pdf-page-picker"
                  className="glass-liquid-card p-4 rounded-2xl border border-[#3F4F24]/35 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                        This PDF has {multiPagePicker.pageCount} pages — select only your branch/section&apos;s page to scan
                      </p>
                      <p className="text-[11px] text-[#4A5042] dark:text-[#A5AE98] mt-0.5">
                        Only the single page you tap is sent to the AI parser so branches never mix together.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMultiPagePicker(null)}
                      className="glass-liquid-pill p-1 rounded-full text-[#4A5042] cursor-pointer"
                      aria-label="Cancel page selection"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-60 overflow-y-auto pr-0.5">
                    {multiPagePicker.pages.map((p) => (
                      <button
                        key={p.pageNumber}
                        type="button"
                        disabled={pickingSinglePage}
                        onClick={() => handleSelectSinglePdfPage(p)}
                        className="glass-liquid-inset rounded-xl p-1.5 text-left hover:border-[#3F4F24]/60 border border-black/[0.06] dark:border-white/[0.10] transition-all cursor-pointer disabled:opacity-50"
                      >
                        <img
                          src={p.previewDataUrl}
                          alt={`Page ${p.pageNumber}`}
                          className="w-full h-20 object-cover object-top rounded-lg bg-white"
                        />
                        <p className="text-[10px] font-semibold text-[#161A11] dark:text-[#F2ECE0] mt-1 truncate">
                          Page {p.pageNumber}
                          {p.guessedBranch ? ` · ${p.guessedBranch}` : ''}
                        </p>
                        {p.guessedSectionOrBatch && (
                          <p className="text-[9px] text-[#3F4F24] dark:text-[#9AC062] truncate">
                            {p.guessedSectionOrBatch}
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 3-Field Compact Section & Batch Filter */}
              <div className="glass-liquid-inset p-4 rounded-2xl space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#14190E]">
                  <Filter className="w-3.5 h-3.5 text-[#3F4F24]" />
                  <span>Section & Batch Filter (optional — isolates your classes in multi-section schedules)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    placeholder="Section (e.g. CSE (R1), Sec A)"
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                    className="glass-liquid-pill px-3 py-2 rounded-xl text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Practical Batch (e.g. P2)"
                    value={practicalBatch}
                    onChange={(e) => setPracticalBatch(e.target.value)}
                    className="glass-liquid-pill px-3 py-2 rounded-xl text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Tutorial Batch (e.g. T2)"
                    value={tutorialBatch}
                    onChange={(e) => setTutorialBatch(e.target.value)}
                    className="glass-liquid-pill px-3 py-2 rounded-xl text-sm"
                  />
                </div>
              </div>

              {/* Lane 3 Page Picker (only for oversized multi-page scanned PDF fallback) */}
              {preparedTimetable?.lane === 'image_pages' && preparedTimetable.pages?.length > 1 && (
                <div className="glass-liquid-inset p-4 rounded-2xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#14190E]">
                      Scanned PDF Pages ({selectedTtPages.length} of {preparedTimetable.pages.length} selected · Lane 3 Compressed Image Fallback)
                    </p>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedTtPages(preparedTimetable.pages.map((p) => p.pageNumber))
                        }
                        className="font-semibold text-[#3F4F24] hover:underline cursor-pointer"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedTtPages([])}
                        className="text-[#434A3C] hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {preparedTimetable.pages.map((p) => {
                      const isSelected = selectedTtPages.includes(p.pageNumber);
                      return (
                        <button
                          key={p.pageNumber}
                          type="button"
                          onClick={() => togglePageSelection(p.pageNumber)}
                          className={`relative rounded-xl overflow-hidden border-2 transition-all text-left cursor-pointer ${
                            isSelected
                              ? 'border-[#3F4F24] ring-2 ring-[#3F4F24]/20 bg-white'
                              : 'border-[#E4DAC7] bg-white/60 opacity-65 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={p.previewUrl}
                            alt={`Page ${p.pageNumber}`}
                            className="w-full h-24 object-cover object-top bg-white"
                          />
                          <div className="px-1.5 py-1 flex items-center justify-between text-[10px] font-mono-num bg-white/90">
                            <span>Pg {p.pageNumber}</span>
                            {isSelected && <CheckCircle2 className="w-3 h-3 text-[#3F4F24]" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Analyze CTA + Live Progress */}
              {!isOnline && (
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8E5B12]">
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  <span>Reconnect to internet to run AI PDF scan</span>
                </p>
              )}
              <button
                type="button"
                disabled={
                  !isOnline ||
                  isWorking ||
                  (ttInputMode === 'paste'
                    ? !ttPastedText.trim()
                    : !preparedTimetable ||
                      (preparedTimetable.lane === 'image_pages' && selectedTtPages.length === 0))
                }
                onClick={() => runDualAnalysis()}
                className="glass-jewel-olive w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-sm font-semibold transition-all disabled:opacity-55 cursor-pointer"
              >
                {isWorking ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {stageText || 'Extracting schedule with Text AI…'}
                      {analyzing && elapsedSeconds > 0 ? ` (${elapsedSeconds}s)` : ''}
                    </span>
                  </>
                ) : (
                  <>
                    <ScanLine className="w-4 h-4" />
                    <span>
                      Extract{' '}
                      {preparedCalendar || (calInputMode === 'paste' && calPastedText.trim())
                        ? 'Calendar & Timetable'
                        : 'Timetable Schedule'}
                    </span>
                  </>
                )}
              </button>
            </div>
          ) : (
            /* Dual-Tab Review View */
            <div className="space-y-4">
              {/* Verification Status Pill + Collapsible Diagnostics Drawer */}
              {(() => {
                const ver = detected.verification || {};
                const autoFixes = ver.autoFixes || [];
                const activeWarnings = detected.warnings || [];
                const hasFlagged =
                  activeWarnings.length > 0 ||
                  detected.calendarDiagnostics?.hasError ||
                  (detected.failedPages?.length || 0) > 0;
                const laneText =
                  detected.rawImportData?.laneUsed === 'native_pdf'
                    ? 'Native PDF'
                    : detected.rawImportData?.laneUsed === 'image_pages'
                    ? 'Image Vision'
                    : 'Text AI';
                const modelBadge =
                  ver.modelUsed || detected.modelsUsed?.join(', ') || '';
                const checksCount = ver.passedChecks || 7;

                return (
                  <div className="glass-liquid-inset rounded-2xl p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {hasFlagged ? (
                          <AlertTriangle className="w-4 h-4 text-[#B5741A] shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-[#3F4F24] shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                hasFlagged
                                  ? 'bg-[#B5741A]/14 border-[#B5741A]/40 text-[#7A5114]'
                                  : 'bg-[#3F4F24]/12 border-[#3F4F24]/30 text-[#2E3B18]'
                              }`}
                            >
                              {hasFlagged ? 'Needs Check' : 'Verified'} · {checksCount} checks passed · {laneText}
                              {modelBadge ? ` · ${modelBadge}` : ''}
                              {ver.repaired ? ' · Self-Repaired' : ''}
                            </span>
                            <span className="text-xs font-semibold text-[#14190E]">
                              {detected.subjects.length} courses · {totalSessions} weekly slots
                              {calDayOverrides.length > 0 ? ` · ${calDayOverrides.length} Working Saturdays` : ''}
                            </span>
                            {detected.manifestVerified && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#3F4F24]/14 border border-[#3F4F24]/30 text-[10px] font-semibold text-[#2E3B18]">
                                <CheckCircle2 className="w-3 h-3" />
                                Manifest verified
                              </span>
                            )}
                          </div>
                          {autoFixes.length > 0 && (
                            <p className="text-[11px] text-[#7A5114]">
                              Auto-fixes applied: {autoFixes.slice(0, 3).join(' · ')}
                              {autoFixes.length > 3 ? ` (+${autoFixes.length - 3} more)` : ''}
                            </p>
                          )}
                          {detected.fallbackNotice && (
                            <p className="text-[11px] text-[#8E5B12]">{detected.fallbackNotice}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setShowExtractedText((v) => !v)}
                          className="glass-liquid-pill inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold text-[#434A3C] cursor-pointer"
                        >
                          <FileText className="w-3 h-3" />
                          <span>{showExtractedText ? 'Hide Diagnostics' : 'Diagnostics'}</span>
                          <ChevronDown
                            className={`w-3 h-3 transition-transform ${
                              showExtractedText ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDetected(null);
                            setRawImportData(null);
                            setShowExtractedText(false);
                          }}
                          className="glass-liquid-pill px-3 py-1 rounded-full text-[11px] font-semibold text-[#3F4F24] cursor-pointer"
                        >
                          Re-upload
                        </button>
                      </div>
                    </div>

                    {showExtractedText && (
                      <div className="space-y-2 pt-1 border-t border-[#161A11]/8">
                        <div className="flex flex-wrap gap-3 text-[11px] font-mono-num text-[#434A3C]">
                          <span>Lane: {detected.rawImportData?.laneUsed || 'text'}</span>
                          <span>Models: {modelBadge || 'local'}</span>
                          <span>Self-Repair: {ver.repaired ? 'Triggered & Merged' : 'Clean Pass 1'}</span>
                        </div>
                        {autoFixes.length > 0 && (
                          <div className="text-[11px] text-[#7A5114] space-y-0.5">
                            {autoFixes.map((af, idx) => (
                              <p key={idx}>• {af}</p>
                            ))}
                          </div>
                        )}
                        {detected.extractedText && (
                          <pre className="max-h-48 overflow-y-auto rounded-xl bg-white/80 border border-[#E4DAC7] p-3 text-[11px] font-mono-num text-[#161A11] whitespace-pre-wrap break-words">
                            {detected.extractedText}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Lane 3 Partial Page Failure Recovery Banner */}
              {detected.failedPages?.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-[#B5741A]/14 border border-[#B5741A]/45 space-y-2 text-xs text-[#7A5114]">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B5741A]" />
                    <div className="space-y-1 flex-1">
                      <p className="font-semibold">
                        {detected.failedPages.length} scanned page
                        {detected.failedPages.length > 1 ? 's' : ''} failed — completed pages were preserved.
                      </p>
                      {detected.failedPages.map((fp) => (
                        <div
                          key={fp.pageNumber}
                          className="flex flex-wrap items-center justify-between gap-2 pt-1"
                        >
                          <span className="text-[11px]">
                            • Page {fp.pageNumber}: {fp.error || 'Temporary timeout/busy'}
                          </span>
                          <button
                            type="button"
                            disabled={retryingPageNo !== null}
                            onClick={() => handleRetryFailedPage(fp.pageNumber)}
                            className="glass-liquid-pill inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold text-[#2E3B18] cursor-pointer disabled:opacity-50"
                          >
                            {retryingPageNo === fp.pageNumber ? (
                              <>
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>{stageText || `Retrying Page ${fp.pageNumber}…`}</span>
                              </>
                            ) : (
                              <>
                                <RefreshCw className="w-3 h-3" />
                                <span>Retry Page {fp.pageNumber}</span>
                              </>
                            )}
                          </button>
                        </div>
                      ))}
                      {pageRetryError && (
                        <p className="text-[11px] font-semibold text-[#872E1B] pt-1">
                          {pageRetryError}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Live Interactive Batch Filter (Practical P1–P4 + Tutorial T1–T4) */}
              {rawImportData && (
                <div className="glass-liquid-inset p-3.5 rounded-2xl space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14190E]">
                      <Filter className="w-3.5 h-3.5 text-[#3F4F24]" />
                      <span>Instant Batch Filter (switches live without re-scanning)</span>
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-[#434A3C] mr-1">
                        Practical:
                      </span>
                      {['All', 'P1', 'P2', 'P3', 'P4'].map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => handleBatchSwitch(b, reviewTutorialBatch)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-mono-num font-semibold cursor-pointer transition-all ${
                            reviewPracticalBatch === b
                              ? 'glass-jewel-olive'
                              : 'glass-liquid-pill text-[#434A3C] hover:text-[#14190E]'
                          }`}
                        >
                          {b}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-[#434A3C] mr-1">
                        Tutorial:
                      </span>
                      {['All', 'T1', 'T2', 'T3', 'T4'].map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => handleBatchSwitch(reviewPracticalBatch, b)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-mono-num font-semibold cursor-pointer transition-all ${
                            reviewTutorialBatch === b
                              ? 'glass-jewel-olive'
                              : 'glass-liquid-pill text-[#434A3C] hover:text-[#14190E]'
                          }`}
                        >
                          {b}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Manifest Audit Warnings Banner */}
              {detected.auditWarnings?.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-[#B5741A]/14 border border-[#B5741A]/45 space-y-1.5 text-xs text-[#7A5114]">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-[#B5741A]" />
                    <span>Index Audit Check ({detected.auditWarnings.length} missed item{detected.auditWarnings.length > 1 ? 's' : ''}):</span>
                  </p>
                  {detected.auditWarnings.map((aw, idx) => (
                    <p key={idx} className="text-[11px] pl-5.5">
                      • {aw}
                    </p>
                  ))}
                  <div className="pl-5.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setReviewTab('timetable');
                        handleOpenAddMissing('', 'Tutorial', '');
                      }}
                      className="glass-liquid-pill inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold text-[#2E3B18] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>+ Add Missing Class</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Slot Collision / Conflict Guard Banner */}
              {detected.collisions?.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-[#B5741A]/14 border border-[#B5741A]/45 flex items-start gap-2.5 text-xs text-[#7A5114]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B5741A]" />
                  <div>
                    <p className="font-semibold">
                      Multiple batches detected in the same time slot ({detected.collisions[0]}).
                    </p>
                    <p className="text-[11px] mt-0.5">
                      Select your Practical & Tutorial batch above so only your classes are imported.
                    </p>
                  </div>
                </div>
              )}

              {detected.warnings?.length > 0 && (
                <div className="p-3 rounded-2xl bg-[#B5741A]/12 border border-[#B5741A]/35 space-y-1 text-xs text-[#7A5114]">
                  {detected.warnings.map((w, i) => (
                    <p key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </p>
                  ))}
                  {detected.detectedBatchesOrSections?.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] font-semibold">Quick filter:</span>
                      {detected.detectedBatchesOrSections.slice(0, 8).map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => {
                            setSection(b);
                            runDualAnalysis();
                          }}
                          className="glass-liquid-pill px-2 py-0.5 rounded-full text-[10px] font-mono-num text-[#14190E] cursor-pointer"
                        >
                          <RefreshCw className="w-2.5 h-2.5 inline mr-1" />
                          {b}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Dual-Tab Switcher */}
              <div className="glass-liquid-inset p-1 rounded-2xl sm:rounded-full grid grid-cols-2 sm:inline-flex items-center gap-1 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setReviewTab('calendar')}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded-xl sm:rounded-full text-[11px] sm:text-xs font-semibold transition-all cursor-pointer text-center ${
                    reviewTab === 'calendar'
                      ? 'glass-jewel-olive'
                      : 'text-[#434A3C] hover:text-[#14190E]'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    Calendar ({calHolidays.length + calDayOverrides.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setReviewTab('timetable')}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded-xl sm:rounded-full text-[11px] sm:text-xs font-semibold transition-all cursor-pointer text-center ${
                    reviewTab === 'timetable'
                      ? 'glass-jewel-olive'
                      : 'text-[#434A3C] hover:text-[#14190E]'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>
                    Timetable & Courses ({detected.subjects.length})
                  </span>
                </button>
              </div>

              {reviewTab === 'calendar' ? (
                <div className="space-y-4 pb-6">
                  {/* Calendar Diagnostic Banner (never swallows errors or empty calendar parses) */}
                  {detected.calendarDiagnostics?.hasError && (
                    <div className="p-3.5 rounded-2xl bg-[#B5741A]/14 border border-[#B5741A]/45 space-y-2 text-xs text-[#7A5114]">
                      <div className="flex items-start justify-between gap-2.5 flex-wrap">
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B5741A]" />
                          <div className="space-y-0.5">
                            <p className="font-semibold">
                              Calendar Extraction Issue ({detected.calendarDiagnostics.laneUsed || 'text'}
                              {detected.calendarDiagnostics.modelUsed ? ` · ${detected.calendarDiagnostics.modelUsed}` : ''})
                            </p>
                            <p className="text-[11px]">
                              {detected.calendarDiagnostics.errorMessage}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={retryingCalNative}
                          onClick={handleRetryCalendarNative}
                          className="glass-jewel-olive inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer shrink-0 disabled:opacity-60"
                        >
                          {retryingCalNative ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3 h-3" />
                          )}
                          <span>Retry Calendar (Native Vision)</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Semester Commencement & Last Teaching Date */}
                  <div className="glass-liquid-inset p-4 rounded-2xl grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3F4F24] mb-1">
                        Commencement of Classes
                      </label>
                      <input
                        type="date"
                        value={calSemStart}
                        onChange={(e) => setCalSemStart(e.target.value)}
                        className="glass-liquid-pill w-full px-3 py-2 rounded-xl text-sm font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3F4F24] mb-1">
                        Last Date of Formal Teaching
                      </label>
                      <input
                        type="date"
                        value={calSemEnd}
                        onChange={(e) => setCalSemEnd(e.target.value)}
                        className="glass-liquid-pill w-full px-3 py-2 rounded-xl text-sm font-mono-num"
                      />
                    </div>
                  </div>

                  {/* Working Saturdays / Day Overrides Table */}
                  <div className="glass-liquid-inset p-4 rounded-2xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-semibold text-[#14190E]">
                          Working Saturdays & Day-Order Overrides ({calDayOverrides.length})
                        </h4>
                        <p className="text-[11px] text-[#434A3C]">
                          Medium/low confidence rows are highlighted in Ochre for double-checking.
                        </p>
                      </div>
                    </div>

                    {calDayOverrides.length > 0 && (
                      <div className="space-y-2 pb-1">
                        {calDayOverrides.map((ovr) => {
                          const dayLabel = ovr.date ? getDayShort(ovr.date) : '';
                          const isSat = dayLabel === 'Sat';
                          const needsCheck =
                            !isSat || (ovr.confidence && ovr.confidence !== 'high');
                          return (
                            <div
                              key={ovr.id}
                              className={`p-2.5 rounded-xl border space-y-1.5 text-xs ${
                                needsCheck
                                  ? 'bg-[#B5741A]/12 border-[#B5741A]/45'
                                  : 'bg-white/65 border-[#E4DAC7]'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                  <input
                                    type="date"
                                    value={ovr.date}
                                    onChange={(e) => {
                                      const nextDate = e.target.value;
                                      const nextDay = nextDate ? getDayShort(nextDate) : '';
                                      const nextIsSat = nextDay === 'Sat';
                                      setCalDayOverrides((prev) =>
                                        prev.map((x) =>
                                          x.id === ovr.id
                                            ? {
                                                ...x,
                                                date: nextDate,
                                                confidence: nextIsSat ? 'high' : 'low',
                                                reason: nextIsSat
                                                  ? null
                                                  : `Date falls on ${nextDay || 'invalid date'}, not Saturday — please verify`,
                                              }
                                            : x
                                        )
                                      );
                                    }}
                                    className="glass-liquid-pill px-2 py-1 rounded-lg text-xs font-mono-num"
                                  />
                                  {dayLabel && (
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                        isSat
                                          ? 'bg-[#3F4F24]/12 text-[#2E3B18] border-[#3F4F24]/25'
                                          : 'bg-[#B5741A]/18 text-[#872E1B] border-[#AE422B]/35'
                                      }`}
                                    >
                                      {isSat ? 'Sat' : `${dayLabel} · Not Sat`}
                                    </span>
                                  )}
                                  <select
                                    value={ovr.followDay}
                                    onChange={(e) =>
                                      setCalDayOverrides((prev) =>
                                        prev.map((x) =>
                                          x.id === ovr.id ? { ...x, followDay: e.target.value } : x
                                        )
                                      )
                                    }
                                    className="glass-liquid-pill px-2 py-1 rounded-lg text-xs font-semibold"
                                  >
                                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((wd) => (
                                      <option key={wd} value={wd}>
                                        Follows {wd}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCalDayOverrides((prev) => prev.filter((x) => x.id !== ovr.id))
                                  }
                                  className="p-1 text-[#434A3C] hover:text-[#AE422B] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              {(ovr.reason || !isSat) && (
                                <p className="text-[11px] font-medium text-[#8E5B12] pl-0.5">
                                  {ovr.reason ||
                                    `Date falls on ${dayLabel}, not Saturday — please verify`}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* + Add Working Saturday */}
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/55">
                      <input
                        type="date"
                        value={newOvrDate}
                        onChange={(e) => setNewOvrDate(e.target.value)}
                        className="glass-liquid-pill px-2.5 py-1.5 rounded-xl text-xs font-mono-num"
                      />
                      {newOvrDate && (() => {
                        const dShort = getDayShort(newOvrDate);
                        const dIsSat = dShort === 'Sat';
                        return (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              dIsSat
                                ? 'bg-[#3F4F24]/12 text-[#2E3B18] border-[#3F4F24]/25'
                                : 'bg-[#B5741A]/18 text-[#872E1B] border-[#AE422B]/35'
                            }`}
                          >
                            {dIsSat ? 'Sat' : `${dShort} · Not Sat`}
                          </span>
                        );
                      })()}
                      <select
                        value={newOvrFollow}
                        onChange={(e) => setNewOvrFollow(e.target.value)}
                        className="glass-liquid-pill px-2.5 py-1.5 rounded-xl text-xs font-semibold"
                      >
                        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((wd) => (
                          <option key={wd} value={wd}>
                            Follows {wd}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          if (!newOvrDate) return;
                          setCalDayOverrides((prev) => [
                            ...prev,
                            {
                              id: `ovr_manual_${Date.now()}`,
                              date: newOvrDate,
                              followDay: newOvrFollow,
                              label: `Working Saturday (${newOvrFollow} Timetable)`,
                              confidence: 'high',
                            },
                          ]);
                        }}
                        className="glass-liquid-pill inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold text-[#3F4F24] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Working Saturday</span>
                      </button>
                    </div>
                  </div>

                  {/* Holidays & Exam Breaks List */}
                  <div className="glass-liquid-inset p-4 rounded-2xl space-y-3">
                    <h4 className="text-xs font-semibold text-[#14190E]">
                      Holidays & Mid-Sem Exam Breaks ({calHolidays.length})
                    </h4>
                    {calHolidays.length > 0 && (
                      <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                        {calHolidays.map((h) => (
                          <span
                            key={h.id}
                            className="glass-liquid-pill inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px]"
                          >
                            <span className="font-semibold text-[#14190E]">{h.label}</span>
                            <span className="font-mono-num text-[#434A3C]">
                              {h.startDate === h.endDate ? h.startDate : `${h.startDate}–${h.endDate}`}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setCalHolidays((prev) => prev.filter((x) => x.id !== h.id))
                              }
                              className="text-[#7A7E6E] hover:text-[#AE422B] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/55">
                      <input
                        type="text"
                        placeholder="Add holiday label"
                        value={newHolLabel}
                        onChange={(e) => setNewHolLabel(e.target.value)}
                        className="glass-liquid-pill px-2.5 py-1.5 rounded-xl text-xs"
                      />
                      <input
                        type="date"
                        value={newHolStart}
                        onChange={(e) => setNewHolStart(e.target.value)}
                        className="glass-liquid-pill px-2.5 py-1.5 rounded-xl text-xs font-mono-num"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newHolStart) return;
                          setCalHolidays((prev) => [
                            ...prev,
                            {
                              id: `hol_manual_${Date.now()}`,
                              label: newHolLabel.trim() || 'College Holiday',
                              startDate: newHolStart,
                              endDate: newHolStart,
                              kind: 'public_holiday',
                            },
                          ]);
                          setNewHolLabel('');
                        }}
                        className="glass-liquid-pill inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold text-[#3F4F24] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Holiday</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* Tab 2: Timetable & Courses */
                <div className="space-y-4 pb-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {FILTER_TABS.map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setTypeFilter(tab.id)}
                          className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                            typeFilter === tab.id
                              ? 'glass-jewel-olive'
                              : 'glass-liquid-pill text-[#434A3C]'
                          }`}
                        >
                          {tab.label} ({countsByType[tab.id]})
                        </button>
                      ))}
                    </div>

                    <label className="glass-liquid-pill px-3 py-1.5 rounded-full inline-flex items-center gap-2 text-xs font-medium text-[#14190E] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={countTutorialsWithLectures}
                        onChange={handleToggleMergeTutorials}
                      />
                      <span>Count Tutorials with Lectures</span>
                    </label>
                  </div>

                  {/* Courses List */}
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {visibleSubjects.map((sub) => (
                      <div
                        key={sub.id}
                        className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2.5 ${
                          sub.hasLowConfidence
                            ? 'bg-[#B5741A]/12 border-[#B5741A]/40'
                            : 'glass-liquid-inset'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-num text-[11px] font-semibold text-[#3F4F24]">
                              {sub.code}
                            </span>
                            {sub.examSlot && (
                              <span className="px-1.5 py-0.5 rounded bg-[#B5741A]/15 text-[10px] font-mono-num font-semibold text-[#8E5B12]">
                                Slot {sub.examSlot}
                              </span>
                            )}
                            {(sub.type === 'Lab' || sub.type === 'Tutorial') &&
                              Array.isArray(sub.batches) &&
                              sub.batches.length > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#3F4F24]/12 text-[10px] font-mono-num font-semibold text-[#2E3B18]">
                                  {sub.batches.join('/')}
                                </span>
                              )}
                          </div>
                          <input
                            type="text"
                            value={sub.name}
                            onChange={(e) =>
                              updateDetectedSubject(sub.id, { name: e.target.value })
                            }
                            className="w-full bg-transparent text-xs font-semibold text-[#14190E] focus:outline-none mt-0.5"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {['Lecture', 'Tutorial', 'Lab'].map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() =>
                                updateDetectedSubject(sub.id, {
                                  type: t,
                                  weight: t === 'Lab' ? Math.max(2, sub.weight) : 1,
                                })
                              }
                              className={`px-2 py-1 rounded-full text-[10px] font-semibold cursor-pointer ${
                                sub.type === t
                                  ? 'glass-jewel-olive'
                                  : 'glass-liquid-pill text-[#434A3C]'
                              }`}
                            >
                              {t === 'Lecture' ? 'Lec' : t === 'Tutorial' ? 'Tut' : 'Lab'}
                            </button>
                          ))}

                          <select
                            value={sub.weight}
                            onChange={(e) =>
                              updateDetectedSubject(sub.id, { weight: Number(e.target.value) || 1 })
                            }
                            className="glass-liquid-pill px-2 py-1 rounded-full text-[10px] font-mono-num font-semibold"
                          >
                            {[1, 2, 3, 4].map((w) => (
                              <option key={w} value={w}>
                                {w}h
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => removeDetectedSubject(sub.id)}
                            className="p-1 text-[#434A3C] hover:text-[#AE422B] cursor-pointer"
                            title="Remove course"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* + Add Missing Class Toggle & Form */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-[#434A3C]">
                        Missing a faded Tutorial, Slot 9 cell, or extra Lab?
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAddMissing((v) => !v)}
                        className="glass-liquid-pill inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold text-[#3F4F24] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{showAddMissing ? 'Hide Form' : '+ Add Missing Class'}</span>
                      </button>
                    </div>

                    {showAddMissing && (
                      <form
                        onSubmit={handleAddMissingSubmit}
                        className="glass-liquid-inset p-3.5 rounded-2xl grid grid-cols-2 sm:grid-cols-12 gap-2 text-xs"
                      >
                        <select
                          value={addDay}
                          onChange={(e) => setAddDay(e.target.value)}
                          className="sm:col-span-2 glass-liquid-pill px-2 py-1.5 rounded-xl font-semibold"
                        >
                          {DAYS_MON_SAT.map((d) => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                        <input
                          type="time"
                          value={addStart}
                          onChange={(e) => setAddStart(e.target.value)}
                          className="sm:col-span-2 glass-liquid-pill px-2 py-1.5 rounded-xl font-mono-num"
                        />
                        <input
                          type="time"
                          value={addEnd}
                          onChange={(e) => setAddEnd(e.target.value)}
                          className="sm:col-span-2 glass-liquid-pill px-2 py-1.5 rounded-xl font-mono-num"
                        />
                        <input
                          type="text"
                          placeholder="Code (e.g. CSLA102)"
                          value={addCode}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase();
                            setAddCode(val);
                            const cat = rawImportData?.courseCatalog?.find((c) => c.code === val.trim());
                            const sub = detected?.subjects?.find((s) => s.code === val.trim());
                            if (cat?.fullName || sub?.baseName) {
                              setAddName(cat?.fullName || sub?.baseName);
                            }
                          }}
                          required
                          className="sm:col-span-2 glass-liquid-pill px-2.5 py-1.5 rounded-xl font-mono-num uppercase"
                        />
                        <input
                          type="text"
                          placeholder="Course Name"
                          value={addName}
                          onChange={(e) => setAddName(e.target.value)}
                          className="col-span-2 sm:col-span-4 glass-liquid-pill px-2.5 py-1.5 rounded-xl"
                        />
                        <select
                          value={addType}
                          onChange={(e) => {
                            const t = e.target.value;
                            setAddType(t);
                            setAddWeight(t === 'Lab' ? 2 : 1);
                          }}
                          className="sm:col-span-3 glass-liquid-pill px-2 py-1.5 rounded-xl font-semibold"
                        >
                          <option value="Lecture">Lecture</option>
                          <option value="Tutorial">Tutorial</option>
                          <option value="Lab">Lab</option>
                        </select>
                        <select
                          value={addWeight}
                          onChange={(e) => setAddWeight(Number(e.target.value) || 1)}
                          className="sm:col-span-2 glass-liquid-pill px-2 py-1.5 rounded-xl font-mono-num"
                        >
                          {[1, 2, 3, 4].map((w) => (
                            <option key={w} value={w}>{w}h</option>
                          ))}
                        </select>
                        <select
                          value={addBatch}
                          onChange={(e) => setAddBatch(e.target.value)}
                          className="sm:col-span-3 glass-liquid-pill px-2 py-1.5 rounded-xl font-mono-num"
                        >
                          <option value="">All / Common</option>
                          {['P1', 'P2', 'P3', 'P4', 'T1', 'T2', 'T3', 'T4'].map((b) => (
                            <option key={b} value={b}>{b}</option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          className="col-span-2 sm:col-span-4 glass-jewel-olive px-3 py-1.5 rounded-xl font-semibold cursor-pointer"
                        >
                          Add Class to Review
                        </button>
                      </form>
                    )}
                  </div>

                  {/* Weekly Slots Summary */}
                  <div className="glass-liquid-inset p-3.5 rounded-2xl space-y-2 max-h-48 overflow-y-auto">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#434A3C]">
                      Weekly Mon–Sat Slots ({totalSessions})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {DAYS_MON_SAT.map((day) => {
                        const slotIdxLookup = new Map(
                          (detected.timeSlots || []).map((s, idx) => [s.id, idx])
                        );
                        const entries = [...(detected.timetable[day] || [])].sort((a, b) => {
                          const iA = slotIdxLookup.get(a.slotId) ?? 999;
                          const iB = slotIdxLookup.get(b.slotId) ?? 999;
                          if (iA !== iB) return iA - iB;
                          return String(a.startTime || '').localeCompare(String(b.startTime || ''));
                        });
                        if (entries.length === 0) return null;
                        const conflictSet = new Set(detected.conflictKeys || []);
                        return (
                          <div key={day} className="glass-liquid-pill p-2.5 rounded-xl space-y-1">
                            <p className="text-[11px] font-semibold text-[#3F4F24]">{day}</p>
                            {entries.map((ent) => {
                              const sub = detected.subjects.find((s) => s.id === ent.subjectId);
                              const slotIdx = (detected.timeSlots || []).findIndex(
                                (s) => s.id === ent.slotId
                              );
                              const span = getSlotSpanCount(ent, sub, detected.timeSlots || []);
                              const merged = getMergedTimeRange(
                                slotIdx,
                                span,
                                detected.timeSlots || [],
                                ent
                              );
                              const cKey = makeEntryConflictKey(
                                day,
                                merged.start,
                                sub?.code,
                                sub?.type
                              );
                              const hasConflict =
                                conflictSet.has(cKey) || ent.confidence === 'low';
                              return (
                                <div
                                  key={ent.id}
                                  className={`flex items-center justify-between gap-1 text-[11px] ${
                                    hasConflict
                                      ? 'px-1.5 py-1 rounded-lg bg-[#B5741A]/16 border border-[#B5741A]/45'
                                      : ''
                                  }`}
                                  title={ent.reason || (hasConflict ? 'Overlapping or low-confidence slot' : undefined)}
                                >
                                  <span className="truncate text-[#14190E]">
                                    <span className="font-mono-num text-[#434A3C]">
                                      {merged.label}
                                    </span>{' '}
                                    · {sub?.code || 'SUB'} (
                                    {sub?.type === 'Lab'
                                      ? `Lab ${sub?.weight || span}h`
                                      : sub?.type === 'Tutorial'
                                      ? 'Tut'
                                      : 'Lec'}
                                    )
                                    {Array.isArray(ent.batches) && ent.batches.length > 0 && (
                                      <span className="ml-1 px-1 py-0.2 rounded bg-[#3F4F24]/12 font-mono-num text-[9px] font-semibold text-[#2E3B18]">
                                        {ent.batches.join('/')}
                                      </span>
                                    )}
                                    {hasConflict && (
                                      <span className="ml-1 px-1 py-0.2 rounded bg-[#B5741A]/25 font-semibold text-[9px] text-[#7A5114]">
                                        {conflictSet.has(cKey) ? 'Overlap' : 'Verify'}
                                      </span>
                                    )}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => removeDetectedTimetableEntry(day, ent.id)}
                                    className="text-[#7A7E6E] hover:text-[#AE422B] cursor-pointer shrink-0"
                                    aria-label={`Remove ${sub?.code || 'class'} on ${day}`}
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-2xl bg-[#AE422B]/12 border border-[#AE422B]/35 space-y-2.5 text-xs text-[#872E1B]">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="font-medium leading-relaxed">{error}</span>
              </div>
              {errorMeta && !isWorking && (preparedTimetable || ttPastedText.trim()) && (
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  {errorMeta.canRetry && (
                    <button
                      type="button"
                      onClick={() => runDualAnalysis()}
                      className="glass-jewel-olive inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Retry Text AI</span>
                    </button>
                  )}
                  {errorMeta.canFallbackLocal && (
                    <button
                      type="button"
                      onClick={handleLocalFallback}
                      className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold text-[#2E3B18] cursor-pointer"
                    >
                      <span>Try Local Text Fallback</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-7 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] md:pb-3.5 border-t border-white/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <span className="text-[11px] text-[#434A3C] hidden sm:inline">
            {detected
              ? 'Review tabs above, then apply everything cleanly.'
              : 'Supports .txt, .md, .csv, .tsv, pasted text, and digital PDFs.'}
          </span>
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto sm:ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto glass-liquid-pill px-4 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 rounded-full text-xs font-semibold text-[#434A3C] cursor-pointer text-center"
            >
              Cancel
            </button>
            {detected && (
              <button
                type="button"
                onClick={handleApplyComplete}
                className="w-full sm:w-auto glass-jewel-olive px-5 py-2.5 min-h-[44px] rounded-full text-xs sm:text-sm font-semibold cursor-pointer text-center"
              >
                Apply Complete Semester Schedule
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
    </ModalPortal>
  );
}
