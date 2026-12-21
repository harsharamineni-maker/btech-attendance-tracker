import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  FileSpreadsheet,
  FileUp,
  Loader2,
  PenLine,
  ShieldCheck,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import ComponentTypeBadge from '../ui/ComponentTypeBadge';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { formatPrettyDate, getTodayLocal } from '../../utils/dateUtils';
import { getBaselineKey, getBunklyCountsUpToDate } from '../../utils/attendanceMath';
import {
  compareStudentNames,
  extractShortRoll,
  normalizeEnrollment,
} from '../../utils/enrollmentMatcher';
import { parseSpreadsheetFile } from '../../utils/profSheetParser';
import {
  analyzePdfFile,
  downscaleImageToBase64,
  fileToBase64,
} from '../../utils/pdfPreFilter';
import { rankCandidateSubjects } from '../../utils/subjectMatcher';

const MAX_DIRECT_PDF_BYTES = 4 * 1024 * 1024;
const OFFLINE_MEDIA_NOTE =
  'Scanning image/PDF sheets requires internet. For offline sync, ask your CR for the .xlsx/.csv file or enter totals manually.';

function getFileExtension(name) {
  const m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}

function getSourceLabel(sourceMode, fileName) {
  if (sourceMode === 'offline_excel') return fileName ? `Excel/CSV (${fileName})` : 'Excel/CSV';
  if (sourceMode === 'offline_pdf') return fileName ? `PDF (${fileName})` : 'PDF';
  if (sourceMode === 'ai_snippet') return fileName ? `AI PDF (${fileName})` : 'AI PDF';
  if (sourceMode === 'ai_media') return fileName ? `AI Scan (${fileName})` : 'AI Scan';
  return 'Manual Entry';
}

export default function ProfSheetSyncModal({
  state,
  initialSubject = null,
  onClose,
  onSaveEnrollmentNumber,
  onSaveBaseline,
  onClearBaseline,
}) {
  const fileInputRef = useRef(null);
  const { isOnline } = useOnlineStatus();
  const todayIso = getTodayLocal();

  const savedEnrollment = String(
    state?.profile?.enrollmentNumber || state?.studentProfile?.enrollmentNumber || ''
  ).trim();
  const profileName = String(
    state?.studentProfile?.name || state?.profile?.studentName || ''
  ).trim();

  const [enrollmentInput, setEnrollmentInput] = useState(savedEnrollment);
  const [enrollmentSavedFlash, setEnrollmentSavedFlash] = useState(false);

  const [phase, setPhase] = useState('upload'); // 'upload' | 'parsing' | 'review'
  const [statusLabel, setStatusLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [offlineNote, setOfflineNote] = useState('');

  // File & worksheet state kept strictly in memory (never saved to storage/Firestore)
  const [currentFile, setCurrentFile] = useState(null);
  const [sheetNames, setSheetNames] = useState([]);
  const [activeSheet, setActiveSheet] = useState(null);

  // Parsed match state
  const [sourceMode, setSourceMode] = useState('manual');
  const [candidates, setCandidates] = useState([]);
  const [selectedCandidateIdx, setSelectedCandidateIdx] = useState(0);
  const [extractedDates, setExtractedDates] = useState([]);
  const [detectedSubjectText, setDetectedSubjectText] = useState('');
  const [detectedSubjectHints, setDetectedSubjectHints] = useState('');

  // Review / Editable confirmation fields
  const [subjectLocked, setSubjectLocked] = useState(Boolean(initialSubject));
  const [selectedSubjectId, setSelectedSubjectId] = useState(initialSubject?.id || '');
  const [attendedInput, setAttendedInput] = useState('');
  const [heldInput, setHeldInput] = useState('');
  const [asOfDate, setAsOfDate] = useState(todayIso);
  const [autoMatchReason, setAutoMatchReason] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    setEnrollmentInput(savedEnrollment);
  }, [savedEnrollment]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const effectiveEnrollment = normalizeEnrollment(enrollmentInput || savedEnrollment);

  const subjects = Array.isArray(state?.subjects) ? state.subjects : [];
  const selectedSubject = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId) || null,
    [subjects, selectedSubjectId]
  );

  const activeCandidate = candidates[selectedCandidateIdx] || null;

  const nameCheck = useMemo(() => {
    if (!activeCandidate?.matchedName || !profileName) {
      return { mismatch: false, comparable: false, score: 1 };
    }
    return compareStudentNames(profileName, activeCandidate.matchedName);
  }, [activeCandidate?.matchedName, profileName]);

  const rankedSubjects = useMemo(() => {
    if (subjects.length === 0) return { candidates: [], shouldAutoSelect: false };
    return rankCandidateSubjects({
      fileName: currentFile?.name || '',
      detectedSubjectText,
      detectedSubjectHints,
      extractedDates,
      held: Number(heldInput) > 0 ? Number(heldInput) : null,
      asOfDate,
      subjects,
      timetable: state?.timetable || {},
      logs: state?.logs || {},
    });
  }, [
    subjects,
    currentFile?.name,
    detectedSubjectText,
    detectedSubjectHints,
    extractedDates,
    heldInput,
    asOfDate,
    state?.timetable,
    state?.logs,
  ]);

  const applyParsedResult = useCallback(
    (result, file, modeLabel) => {
      const nextCandidates = Array.isArray(result.candidates) ? result.candidates : [];
      const first = nextCandidates[0] || null;
      const nextDates = Array.isArray(result.extractedDates) ? result.extractedDates : [];
      const nextAsOf =
        result.asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(result.asOfDate)
          ? result.asOfDate
          : nextDates.length > 0
          ? nextDates[nextDates.length - 1]
          : todayIso;

      setCandidates(nextCandidates);
      setSelectedCandidateIdx(0);
      setExtractedDates(nextDates);
      setDetectedSubjectText(result.detectedSubjectText || '');
      setDetectedSubjectHints(result.detectedSubjectHints || '');
      setSourceMode(modeLabel);
      setAsOfDate(nextAsOf);
      if (first) {
        setAttendedInput(String(first.attended));
        setHeldInput(String(first.held));
      }

      if (!initialSubject && !subjectLocked) {
        const rank = rankCandidateSubjects({
          fileName: file?.name || '',
          detectedSubjectText: result.detectedSubjectText || '',
          detectedSubjectHints: result.detectedSubjectHints || '',
          extractedDates: nextDates,
          held: first?.held ?? null,
          asOfDate: nextAsOf,
          subjects,
          timetable: state?.timetable || {},
          logs: state?.logs || {},
        });
        if (rank.shouldAutoSelect && rank.candidates[0]?.subject) {
          setSelectedSubjectId(rank.candidates[0].subject.id);
          setAutoMatchReason(rank.candidates[0].primaryReason || 'Auto-matched');
        } else {
          setSelectedSubjectId('');
          setAutoMatchReason('');
        }
      }

      setPhase('review');
    },
    [initialSubject, subjectLocked, subjects, state?.timetable, state?.logs, todayIso]
  );

  const handleSaveEnrollmentInline = () => {
    const clean = normalizeEnrollment(enrollmentInput);
    if (!clean) {
      setErrorMsg('Enter your VNIT Enrollment Number (e.g., BT26CSE061).');
      return;
    }
    setErrorMsg('');
    setEnrollmentInput(clean);
    onSaveEnrollmentNumber?.(clean);
    setEnrollmentSavedFlash(true);
    window.setTimeout(() => setEnrollmentSavedFlash(false), 1800);
  };

  const openManualReview = () => {
    setErrorMsg('');
    setOfflineNote('');
    setValidationError('');
    setCandidates([]);
    setSelectedCandidateIdx(0);
    setSourceMode('manual');
    if (selectedSubject) {
      const counts = getBunklyCountsUpToDate(selectedSubject, state, asOfDate);
      setAttendedInput(counts.held > 0 ? String(counts.attended) : '');
      setHeldInput(counts.held > 0 ? String(counts.held) : '');
    }
    setPhase('review');
  };

  const callGeminiProfSheetApi = useCallback(
    async (payload) => {
      try {
        const resp = await fetch('/api/parse-prof-sheet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await resp.json().catch(() => null);
        if (!data || !data.ok) {
          return {
            ok: false,
            reason:
              data?.reason ||
              "Couldn't find your row automatically — enter your official counts below.",
          };
        }
        return data;
      } catch {
        return {
          ok: false,
          reason:
            "Couldn't reach the sheet reader right now — enter your official counts manually.",
        };
      }
    },
    []
  );

  const processExcelFile = useCallback(
    async (file, sheetOverride = null) => {
      setErrorMsg('');
      setOfflineNote('');
      setPhase('parsing');
      setStatusLabel(
        sheetOverride
          ? `Reading tab "${sheetOverride}" locally…`
          : 'Reading spreadsheet locally (offline)…'
      );

      try {
        const res = await parseSpreadsheetFile(file, {
          enrollmentNumber: effectiveEnrollment,
          studentName: profileName,
          sheetName: sheetOverride,
          todayIso,
        });
        setSheetNames(res.sheetNames || []);
        setActiveSheet(res.activeSheet || null);

        if (!res.ok) {
          setExtractedDates(res.extractedDates || []);
          setDetectedSubjectHints(res.detectedSubjectHints || '');
          setErrorMsg(res.reason || 'Could not locate your row in this sheet.');
          setSourceMode('manual');
          setPhase('review');
          return;
        }
        applyParsedResult(res, file, 'offline_excel');
      } catch {
        setErrorMsg('Could not read this spreadsheet. Check the file or enter totals manually.');
        setPhase('upload');
      }
    },
    [effectiveEnrollment, profileName, todayIso, applyParsedResult]
  );

  const processPdfFile = useCallback(
    async (file) => {
      setErrorMsg('');
      setOfflineNote('');
      setPhase('parsing');
      setStatusLabel('Pre-filtering PDF locally (offline)…');

      try {
        const pre = await analyzePdfFile(file, {
          enrollmentNumber: effectiveEnrollment,
          studentName: profileName,
          todayIso,
        });

        if (pre.localParsed?.ok) {
          applyParsedResult(pre.localParsed, file, 'offline_pdf');
          return;
        }

        if (pre.isScanned) {
          if (!isOnline) {
            setOfflineNote(OFFLINE_MEDIA_NOTE);
            setPhase('upload');
            return;
          }
          if (file.size > MAX_DIRECT_PDF_BYTES) {
            setErrorMsg(
              'Scanned PDF exceeds 4 MB. Crop/compress it or ask your CR for the .xlsx/.csv file.'
            );
            setPhase('upload');
            return;
          }
          setStatusLabel('Reading scanned PDF with AI…');
          const base64Data = await fileToBase64(file);
          const aiRes = await callGeminiProfSheetApi({
            mode: 'media',
            mimeType: 'application/pdf',
            base64Data,
            enrollmentNumber: effectiveEnrollment,
            shortRoll: extractShortRoll(effectiveEnrollment).padded,
            studentName: profileName,
            fileName: file.name || 'attendance.pdf',
          });
          if (!aiRes.ok) {
            setErrorMsg(aiRes.reason);
            setSourceMode('manual');
            setPhase('review');
            return;
          }
          applyParsedResult(aiRes, file, 'ai_media');
          return;
        }

        // Has selectable text, messy columns -> send ONLY pre-filtered snippet
        if (!isOnline) {
          setOfflineNote(OFFLINE_MEDIA_NOTE);
          setExtractedDates(pre.extractedDates || []);
          setDetectedSubjectHints(pre.detectedSubjectHints || '');
          setSourceMode('manual');
          setPhase('review');
          return;
        }

        if (!pre.textSnippet) {
          setErrorMsg(
            `Could not find ${effectiveEnrollment || 'your roll number'} in this PDF. Enter totals manually below.`
          );
          setExtractedDates(pre.extractedDates || []);
          setDetectedSubjectHints(pre.detectedSubjectHints || '');
          setSourceMode('manual');
          setPhase('review');
          return;
        }

        setStatusLabel('Matching your pre-filtered row with AI…');
        const aiRes = await callGeminiProfSheetApi({
          mode: 'text_snippet',
          textSnippet: pre.textSnippet,
          enrollmentNumber: effectiveEnrollment,
          shortRoll: extractShortRoll(effectiveEnrollment).padded,
          studentName: profileName,
          fileName: file.name || 'attendance.pdf',
        });
        if (!aiRes.ok) {
          setErrorMsg(aiRes.reason);
          setExtractedDates(pre.extractedDates || []);
          setDetectedSubjectHints(pre.detectedSubjectHints || '');
          setSourceMode('manual');
          setPhase('review');
          return;
        }
        applyParsedResult(
          {
            ...aiRes,
            extractedDates:
              aiRes.extractedDates?.length > 0 ? aiRes.extractedDates : pre.extractedDates || [],
            detectedSubjectHints: pre.detectedSubjectHints || '',
          },
          file,
          'ai_snippet'
        );
      } catch {
        setErrorMsg('Could not parse this PDF. Try the .xlsx/.csv file or enter counts manually.');
        setPhase('upload');
      }
    },
    [effectiveEnrollment, profileName, todayIso, isOnline, applyParsedResult, callGeminiProfSheetApi]
  );

  const processImageFile = useCallback(
    async (file) => {
      setErrorMsg('');
      setOfflineNote('');
      if (!isOnline) {
        setOfflineNote(OFFLINE_MEDIA_NOTE);
        return;
      }
      setPhase('parsing');
      setStatusLabel('Compressing screenshot & reading your row…');

      try {
        const { mimeType, base64Data } = await downscaleImageToBase64(file, {
          maxWidth: 1800,
          quality: 0.82,
        });
        const aiRes = await callGeminiProfSheetApi({
          mode: 'media',
          mimeType,
          base64Data,
          enrollmentNumber: effectiveEnrollment,
          shortRoll: extractShortRoll(effectiveEnrollment).padded,
          studentName: profileName,
          fileName: file.name || 'screenshot.jpg',
        });
        if (!aiRes.ok) {
          setErrorMsg(aiRes.reason);
          setSourceMode('manual');
          setPhase('review');
          return;
        }
        applyParsedResult(aiRes, file, 'ai_media');
      } catch {
        setErrorMsg('Could not process this image. Try a clearer crop or enter totals manually.');
        setPhase('upload');
      }
    },
    [isOnline, effectiveEnrollment, profileName, applyParsedResult, callGeminiProfSheetApi]
  );

  const handleFileChosen = async (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (!file) return;

    if (!effectiveEnrollment) {
      setErrorMsg('Save your VNIT Enrollment Number above first so I can find your row.');
      return;
    }

    if (enrollmentInput.trim() && normalizeEnrollment(enrollmentInput) !== normalizeEnrollment(savedEnrollment)) {
      onSaveEnrollmentNumber?.(effectiveEnrollment);
    }

    setCurrentFile(file);
    setSheetNames([]);
    setActiveSheet(null);
    setValidationError('');

    const ext = getFileExtension(file.name);
    if (['xlsx', 'xls', 'csv'].includes(ext)) {
      await processExcelFile(file);
    } else if (ext === 'pdf' || file.type === 'application/pdf') {
      await processPdfFile(file);
    } else if (['jpg', 'jpeg', 'png', 'webp'].includes(ext) || file.type.startsWith('image/')) {
      await processImageFile(file);
    } else {
      setErrorMsg('Supported formats: .xlsx, .xls, .csv, .pdf, .jpg, .png, .webp.');
    }
  };

  const handleSelectCandidate = (idx) => {
    setSelectedCandidateIdx(idx);
    const c = candidates[idx];
    if (c) {
      setAttendedInput(String(c.attended));
      setHeldInput(String(c.held));
      setValidationError('');
    }
  };

  const parsedAttended = attendedInput === '' ? NaN : Math.round(Number(attendedInput));
  const parsedHeld = heldInput === '' ? NaN : Math.round(Number(heldInput));
  const countsValid =
    Number.isFinite(parsedAttended) &&
    Number.isFinite(parsedHeld) &&
    parsedAttended >= 0 &&
    parsedHeld >= 0 &&
    parsedAttended <= parsedHeld;

  const officialPct =
    countsValid && parsedHeld > 0 ? (parsedAttended / parsedHeld) * 100 : null;

  const bunklyCounts = useMemo(() => {
    if (!selectedSubject || !/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
      return { attended: 0, held: 0, percentage: null };
    }
    return getBunklyCountsUpToDate(selectedSubject, state, asOfDate);
  }, [selectedSubject, state, asOfDate]);

  const mismatchInfo = useMemo(() => {
    if (!selectedSubject || !countsValid || (bunklyCounts.held === 0 && parsedHeld === 0)) {
      return null;
    }
    const delta = parsedAttended - bunklyCounts.attended;
    const heldDelta = parsedHeld - bunklyCounts.held;
    if (delta < 0) {
      return {
        kind: 'lower',
        delta,
        heldDelta,
        absDiff: Math.abs(delta),
        message: `Prof sheet is ${Math.abs(delta)} hr${Math.abs(delta) === 1 ? '' : 's'} LOWER than your Bunkly log (${bunklyCounts.attended}/${bunklyCounts.held}) as of ${formatPrettyDate(asOfDate)}.`,
      };
    }
    if (delta > 0) {
      return {
        kind: 'higher',
        delta,
        heldDelta,
        absDiff: delta,
        message: `Prof sheet is ${delta} hr${delta === 1 ? '' : 's'} HIGHER than your Bunkly log (${bunklyCounts.attended}/${bunklyCounts.held}) as of ${formatPrettyDate(asOfDate)}.`,
      };
    }
    if (heldDelta !== 0) {
      return {
        kind: 'match',
        delta: 0,
        heldDelta,
        absDiff: 0,
        message: `Attended matches your log (${parsedAttended}), though total held differs (${parsedHeld} vs ${bunklyCounts.held}).`,
      };
    }
    return {
      kind: 'match',
      delta: 0,
      heldDelta: 0,
      absDiff: 0,
      message: `Exact match with your Bunkly log (${bunklyCounts.attended}/${bunklyCounts.held}) as of ${formatPrettyDate(asOfDate)}.`,
    };
  }, [selectedSubject, countsValid, bunklyCounts, parsedAttended, parsedHeld, asOfDate]);

  const existingBaseline = useMemo(() => {
    if (!selectedSubject) return null;
    const key = getBaselineKey(selectedSubject);
    return state?.officialBaselines?.[key] || state?.officialBaselines?.[selectedSubject.id] || null;
  }, [selectedSubject, state?.officialBaselines]);

  const handleConfirmSave = () => {
    setValidationError('');
    if (!selectedSubject) {
      setValidationError('Pick which course & component this sheet belongs to.');
      return;
    }
    if (!countsValid) {
      setValidationError('Enter valid counts where 0 ≤ Official Attended ≤ Official Held.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
      setValidationError('Pick a valid Sheet Date.');
      return;
    }

    const baseline = {
      attended: parsedAttended,
      held: parsedHeld,
      asOfDate,
      sourceLabel: getSourceLabel(sourceMode, currentFile?.name || ''),
      syncedAt: Date.now(),
    };

    onSaveBaseline?.(selectedSubject, baseline, {
      delta: mismatchInfo?.delta ?? 0,
      pct: officialPct,
      asOfDate,
      bunklyAttended: bunklyCounts.attended,
      bunklyHeld: bunklyCounts.held,
    });
    onClose?.();
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#14190E]/50 backdrop-blur-[3px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 28, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 24, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        role="dialog"
        aria-modal="true"
        aria-label="Sync Official Prof Sheet"
        className="glass-liquid-modal w-full sm:max-w-xl max-h-[92dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-black/[0.07] dark:border-white/[0.10] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#3F4F24] dark:text-[#9AC062] shrink-0" />
              <h2 className="font-display text-lg font-semibold text-[#161A11] dark:text-[#F2ECE0] truncate">
                Sync Prof Sheet
              </h2>
            </div>
            <p className="text-[11px] text-[#4A5042] dark:text-[#A5AE98] mt-0.5 truncate">
              Processed privately in memory — classmates’ rows are discarded immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="glass-liquid-pill w-8 h-8 rounded-full flex items-center justify-center text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] dark:hover:text-[#F2ECE0] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Inline Enrollment Number Setup if unset */}
          {!savedEnrollment && (
            <div className="glass-liquid-inset rounded-2xl p-3.5 space-y-2 border border-[#B5741A]/25 dark:border-[#E2A84B]/25">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#8E5B12] dark:text-[#E2A84B]">
                  Your VNIT Enrollment Number
                </label>
                {enrollmentSavedFlash && (
                  <span className="text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062]">
                    Saved ✓
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={enrollmentInput}
                  onChange={(e) => setEnrollmentInput(e.target.value.toUpperCase())}
                  placeholder="BT26CSE061"
                  autoCapitalize="characters"
                  className="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl bg-white/75 dark:bg-black/25 border border-black/[0.10] dark:border-white/[0.14] text-sm font-mono-num text-[#161A11] dark:text-[#F2ECE0] focus:outline-none focus:border-[#3F4F24] dark:focus:border-[#8FB359]"
                />
                <button
                  type="button"
                  onClick={handleSaveEnrollmentInline}
                  className="glass-jewel-olive min-h-[40px] px-4 rounded-xl text-xs font-semibold cursor-pointer shrink-0"
                >
                  Save
                </button>
              </div>
              <p className="text-[11px] text-[#4A5042] dark:text-[#A5AE98]">
                Matches full ID (<span className="font-mono-num">BT26CSE061</span>) or branch-wise 3-digit roll (<span className="font-mono-num">061</span>).
              </p>
            </div>
          )}

          {/* Active enrollment pill when already saved */}
          {savedEnrollment && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] text-xs">
              <span className="text-[#4A5042] dark:text-[#A5AE98]">
                Matching enrollment:{' '}
                <strong className="font-mono-num text-[#161A11] dark:text-[#F2ECE0]">
                  {effectiveEnrollment}
                </strong>
              </span>
              {initialSubject && subjectLocked && (
                <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062]">
                  {initialSubject.code}
                  <ComponentTypeBadge type={initialSubject.type} compact />
                </span>
              )}
            </div>
          )}

          {/* Offline note banner */}
          {offlineNote && (
            <div className="rounded-2xl p-3.5 bg-[#B5741A]/12 dark:bg-[#E2A84B]/14 border border-[#B5741A]/30 dark:border-[#E2A84B]/30 flex items-start gap-2.5 text-xs text-[#6B430C] dark:text-[#F3CA7E]">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{offlineNote}</span>
            </div>
          )}

          {/* Error note banner */}
          {errorMsg && (
            <div className="rounded-2xl p-3.5 bg-[#AE422B]/10 dark:bg-[#E57A6E]/14 border border-[#AE422B]/30 dark:border-[#E57A6E]/30 flex items-start gap-2.5 text-xs text-[#872E1B] dark:text-[#F3ADA3]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* PHASE: UPLOAD */}
          {phase === 'upload' && (
            <div className="space-y-3">
              {/* Optional upfront subject/component lock (or leave on Auto-detect) */}
              {subjects.length > 0 && !initialSubject && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98]">
                    Course Target (optional — auto-detects on upload)
                  </p>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSubjectId('');
                        setSubjectLocked(false);
                        setAutoMatchReason('');
                      }}
                      className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-all ${
                        !subjectLocked
                          ? 'glass-jewel-olive border-transparent'
                          : 'glass-liquid-pill text-[#3A4620] dark:text-[#D5D8CC]'
                      }`}
                    >
                      Auto-detect
                    </button>
                    {subjects.map((sub) => {
                      const active = subjectLocked && selectedSubjectId === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            setSelectedSubjectId(sub.id);
                            setSubjectLocked(true);
                            setAutoMatchReason('');
                          }}
                          className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-all ${
                            active
                              ? 'glass-jewel-olive border-transparent'
                              : 'glass-liquid-pill text-[#2E3B18] dark:text-[#D5D8CC]'
                          }`}
                        >
                          <span className="font-mono-num">{sub.code}</span>
                          <span className="opacity-75">
                            {sub.type === 'Lab' ? 'Lab' : sub.type === 'Tutorial' ? 'Tut' : 'Lec'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.pdf,.jpg,.jpeg,.png,.webp"
                onChange={handleFileChosen}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-2xl border-2 border-dashed border-[#3F4F24]/30 dark:border-[#8FB359]/35 bg-[#3F4F24]/[0.03] dark:bg-[#8FB359]/[0.05] hover:border-[#3F4F24]/60 dark:hover:border-[#8FB359]/60 p-6 flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer"
              >
                <span className="w-11 h-11 rounded-2xl bg-[#3F4F24]/12 dark:bg-[#8FB359]/18 text-[#3F4F24] dark:text-[#9AC062] flex items-center justify-center">
                  <FileUp className="w-5 h-5" />
                </span>
                <p className="text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                  Upload WhatsApp Attendance Sheet
                </p>
                <p className="text-xs text-[#4A5042] dark:text-[#A5AE98] max-w-xs">
                  Excel &amp; CSV (<span className="font-mono-num">.xlsx .csv</span>) parse 100% offline. PDFs &amp; photos also supported.
                </p>
              </button>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={openManualReview}
                  className="glass-liquid-pill w-full min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <PenLine className="w-3.5 h-3.5" />
                  <span>Enter totals manually</span>
                </button>
              </div>
            </div>
          )}

          {/* PHASE: PARSING */}
          {phase === 'parsing' && (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-7 h-7 text-[#3F4F24] dark:text-[#9AC062] animate-spin" />
              <p className="text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                {statusLabel || 'Reading attendance sheet…'}
              </p>
              <p className="text-[11px] text-[#4A5042] dark:text-[#A5AE98]">
                Other students’ rows stay strictly out of storage.
              </p>
            </div>
          )}

          {/* PHASE: REVIEW & CONFIRM */}
          {phase === 'review' && (
            <div className="space-y-4">
              {/* Worksheet selector if Excel workbook has multiple tabs */}
              {currentFile && sheetNames.length > 1 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98]">
                    Worksheet Tab
                  </p>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {sheetNames.map((sn) => {
                      const active = sn === activeSheet;
                      return (
                        <button
                          key={sn}
                          type="button"
                          onClick={() => processExcelFile(currentFile, sn)}
                          className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                            active
                              ? 'glass-jewel-olive'
                              : 'glass-liquid-pill text-[#3A4620] dark:text-[#D5D8CC]'
                          }`}
                        >
                          {sn}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Matched Row Identity Banner */}
              {activeCandidate && (
                <div className="rounded-2xl p-3.5 bg-[#3F4F24]/[0.08] dark:bg-[#8FB359]/[0.12] border border-[#3F4F24]/20 dark:border-[#8FB359]/25 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <ShieldCheck className="w-4 h-4 text-[#3F4F24] dark:text-[#9AC062] shrink-0" />
                      <p className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0] truncate">
                        Matched Row:{' '}
                        <span className="font-mono-num">{activeCandidate.matchedRoll}</span>
                        {activeCandidate.matchedName ? ` • ${activeCandidate.matchedName}` : ''}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono-num uppercase text-[#3F4F24] dark:text-[#9AC062] shrink-0">
                      {activeCandidate.tier === 1 ? 'Exact ID' : 'Roll Match'}
                    </span>
                  </div>

                  {nameCheck.mismatch && (
                    <div className="rounded-xl px-3 py-2 bg-[#B5741A]/15 dark:bg-[#E2A84B]/18 border border-[#B5741A]/35 text-[11px] font-medium text-[#6B430C] dark:text-[#F3CA7E] flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        Row name “{activeCandidate.matchedName}” looks different from your profile name “{profileName}”. Double-check this is your row before saving.
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Multi-row candidate ambiguity picker (e.g., CSE061 vs ECE061 both printed as 061) */}
              {candidates.length > 1 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8E5B12] dark:text-[#E2A84B]">
                    Multiple rows matched — pick yours
                  </p>
                  <div className="space-y-1.5">
                    {candidates.map((cand, idx) => {
                      const chosen = idx === selectedCandidateIdx;
                      return (
                        <button
                          key={`${cand.matchedRoll}_${cand.matchedName}_${idx}`}
                          type="button"
                          onClick={() => handleSelectCandidate(idx)}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                            chosen
                              ? 'border-[#3F4F24] dark:border-[#8FB359] bg-[#3F4F24]/[0.09] dark:bg-[#8FB359]/[0.14]'
                              : 'border-black/[0.08] dark:border-white/[0.10] bg-black/[0.02] dark:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                chosen
                                  ? 'border-[#3F4F24] dark:border-[#8FB359]'
                                  : 'border-[#4A5042]/40'
                              }`}
                            >
                              {chosen && (
                                <span className="w-2 h-2 rounded-full bg-[#3F4F24] dark:bg-[#8FB359]" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0] truncate">
                                <span className="font-mono-num">{cand.matchedRoll}</span>
                                {cand.matchedName ? ` • ${cand.matchedName}` : ''}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono-num text-xs font-semibold text-[#3F4F24] dark:text-[#9AC062] shrink-0">
                            {cand.attended}/{cand.held}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Course / Component Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98]">
                    Course &amp; Component
                  </label>
                  {autoMatchReason && !subjectLocked && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#3F4F24]/10 dark:bg-[#8FB359]/18 text-[10px] font-semibold text-[#3F4F24] dark:text-[#9AC062]">
                      <Sparkles className="w-2.5 h-2.5" />
                      {autoMatchReason}
                    </span>
                  )}
                </div>

                {subjectLocked && selectedSubject ? (
                  <div className="px-3.5 py-2.5 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-mono-num text-xs font-semibold text-[#3F4F24] dark:text-[#9AC062]">
                        {selectedSubject.code}
                      </span>
                      <ComponentTypeBadge type={selectedSubject.type} compact />
                      <span className="text-xs text-[#161A11] dark:text-[#F2ECE0] truncate">
                        {selectedSubject.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSubjectLocked(false)}
                      className="text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062] hover:underline cursor-pointer shrink-0"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                    {(rankedSubjects.candidates.length > 0
                      ? rankedSubjects.candidates.map((c) => c.subject)
                      : subjects
                    ).map((sub) => {
                      const active = sub.id === selectedSubjectId;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            setSelectedSubjectId(sub.id);
                            setAutoMatchReason('');
                            setValidationError('');
                          }}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                            active
                              ? 'glass-jewel-olive'
                              : 'glass-liquid-pill text-[#2E3B18] dark:text-[#D5D8CC]'
                          }`}
                        >
                          <span className="font-mono-num">{sub.code}</span>
                          <span className="opacity-75">
                            {sub.type === 'Lab' ? 'Lab' : sub.type === 'Tutorial' ? 'Tut' : 'Lec'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Editable Counts + Sheet Date */}
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98] mb-1">
                    Attended (hrs)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={attendedInput}
                    onChange={(e) => setAttendedInput(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] font-mono-num text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0] focus:outline-none focus:border-[#3F4F24] dark:focus:border-[#8FB359]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98] mb-1">
                    Held (hrs)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={heldInput}
                    onChange={(e) => setHeldInput(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] font-mono-num text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0] focus:outline-none focus:border-[#3F4F24] dark:focus:border-[#8FB359]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98] mb-1">
                    Sheet Date
                  </label>
                  <div className="relative">
                    <input
                      type="date"
                      value={asOfDate}
                      onChange={(e) => setAsOfDate(e.target.value)}
                      className="w-full min-h-[42px] px-2.5 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] font-mono-num text-xs text-[#161A11] dark:text-[#F2ECE0] focus:outline-none focus:border-[#3F4F24] dark:focus:border-[#8FB359]"
                    />
                  </div>
                </div>
              </div>

              {/* Official percentage preview */}
              {countsValid && (
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#4A5042] dark:text-[#A5AE98]">
                    <Calendar className="w-3.5 h-3.5" />
                    Official baseline through {formatPrettyDate(asOfDate)}
                  </span>
                  <span className="font-mono-num font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                    {officialPct !== null ? `${officialPct.toFixed(1)}%` : '—'}
                  </span>
                </div>
              )}

              {/* Live Mismatch Alert */}
              {mismatchInfo && (
                <div
                  className={`rounded-2xl p-3.5 border flex items-start gap-2.5 text-xs font-medium ${
                    mismatchInfo.kind === 'lower'
                      ? 'bg-[#AE422B]/10 dark:bg-[#E57A6E]/14 border-[#AE422B]/30 text-[#872E1B] dark:text-[#F3ADA3]'
                      : mismatchInfo.kind === 'higher'
                      ? 'bg-[#3F4F24]/10 dark:bg-[#8FB359]/14 border-[#3F4F24]/30 text-[#2E3B18] dark:text-[#B9DC83]'
                      : 'bg-black/[0.035] dark:bg-white/[0.06] border-black/[0.08] dark:border-white/[0.12] text-[#3E4537] dark:text-[#D5D8CC]'
                  }`}
                >
                  {mismatchInfo.kind === 'lower' ? (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <p>{mismatchInfo.message}</p>
                    <p className="text-[11px] opacity-80">
                      Classes logged after {formatPrettyDate(asOfDate)} stack automatically on top. Past logs stay intact.
                    </p>
                  </div>
                </div>
              )}

              {validationError && (
                <p className="text-xs font-semibold text-[#AE422B] dark:text-[#E57A6E]">
                  {validationError}
                </p>
              )}

              {/* Existing Baseline Removal Option */}
              {existingBaseline && selectedSubject && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-black/[0.06] dark:border-white/[0.08] text-[11px] text-[#4A5042] dark:text-[#A5AE98]">
                  <span>
                    Active baseline: <strong className="font-mono-num">{existingBaseline.attended}/{existingBaseline.held}</strong> ({formatPrettyDate(existingBaseline.asOfDate)})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearBaseline?.(selectedSubject);
                      onClose?.();
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-[#AE422B] dark:text-[#E57A6E] hover:underline cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setValidationError('');
                  setPhase('upload');
                }}
                className="text-xs font-medium text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] dark:hover:text-[#F2ECE0] cursor-pointer"
              >
                ← Pick a different file
              </button>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {phase === 'review' && (
          <div className="px-5 py-3.5 border-t border-black/[0.07] dark:border-white/[0.10] flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="glass-liquid-pill min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold text-[#4A5042] dark:text-[#A5AE98] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmSave}
              className="glass-jewel-olive min-h-[40px] px-5 py-2 rounded-full text-xs font-semibold cursor-pointer active:scale-[0.98] transition-transform"
            >
              Save Official Baseline
            </button>
          </div>
        )}
      </motion.div>
    </div>,
    document.body
  );
}
