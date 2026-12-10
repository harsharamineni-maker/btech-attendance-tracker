import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  FileUp,
  Sparkles,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Download,
  BookOpen,
  Layers,
  KeyRound,
  Trash2,
} from 'lucide-react';
import { detectTimetableFromPdf } from '../../utils/pdfTimetableDetector';
import { createSampleTimetablePdfFile } from '../../utils/sampleTimetablePdf';
import { DAYS_MON_SAT } from '../../utils/dateUtils';

export default function PdfTimetableDetectorModal({
  onClose,
  onApplyDetected,
}) {
  const fileInputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [stageText, setStageText] = useState('');
  const [error, setError] = useState('');
  const [fileName, setFileName] = useState('');
  const [detected, setDetected] = useState(null);
  const [showAiKey, setShowAiKey] = useState(false);
  const [geminiApiKey, setGeminiApiKey] = useState('');

  const runDetection = async (file) => {
    if (!file) return;
    setError('');
    setDetected(null);
    setFileName(file.name);
    setLoading(true);
    setStageText('Reading PDF pages & spatial text coordinates…');

    try {
      await new Promise((r) => setTimeout(r, 180));
      setStageText('Detecting weekday axes, time slots & multi-hour lab blocks…');
      const result = await detectTimetableFromPdf(file, { geminiApiKey });
      setDetected(result);
    } catch (err) {
      setError(err.message || 'Could not parse timetable from this PDF.');
    } finally {
      setLoading(false);
      setStageText('');
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) runDetection(file);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      runDetection(file);
    } else {
      setError('Please drop a valid .pdf timetable file.');
    }
  };

  const handleTrySamplePdf = () => {
    const sampleFile = createSampleTimetablePdfFile();
    runDetection(sampleFile);
  };

  const handleDownloadSamplePdf = () => {
    const sampleFile = createSampleTimetablePdfFile();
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
      return {
        ...prev,
        subjects: prev.subjects.map((s) => (s.id === subId ? { ...s, ...patch } : s)),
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

  const totalSessions = detected
    ? DAYS_MON_SAT.reduce((sum, d) => sum + (detected.timetable[d]?.length || 0), 0)
    : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1F2418]/40 backdrop-blur-xs">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96 }}
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto editorial-card-elevated rounded-3xl p-5 sm:p-7 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-2xl bg-[#4F5D2F]/12 text-[#4F5D2F] shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#1F2418]">
                AI PDF Timetable Detector
              </h3>
              <p className="text-xs text-[#5C6152] mt-0.5">
                Upload your college timetable PDF — automatically detects days, time slots, subjects, and 2–3h lab blocks.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[#E4DAC7]/50 text-[#5C6152] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
            dragActive
              ? 'border-[#4F5D2F] bg-[#4F5D2F]/10'
              : 'border-[#E4DAC7] bg-[#F4EFE6]/70 hover:border-[#8E9B6E]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex flex-col items-center gap-2.5">
            <div className="w-11 h-11 rounded-2xl bg-[#FAF7F0] border border-[#E4DAC7] flex items-center justify-center text-[#4F5D2F]">
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <FileUp className="w-5 h-5" />
              )}
            </div>

            {loading ? (
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#1F2418]">
                  Analyzing {fileName}…
                </p>
                <p className="text-xs text-[#5C6152]">{stageText}</p>
              </div>
            ) : (
              <>
                <div>
                  <p className="text-sm font-semibold text-[#1F2418]">
                    Drop your timetable PDF here, or{' '}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[#4F5D2F] underline underline-offset-2 hover:text-[#3A4620] cursor-pointer"
                    >
                      browse file
                    </button>
                  </p>
                  <p className="text-[11px] text-[#5C6152] mt-0.5">
                    Works offline in your browser for standard text PDFs (grid or list format).
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleTrySamplePdf}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Try Sample B.Tech Timetable PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadSamplePdf}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-medium text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Sample PDF</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-[#F4EFE6]/65 border border-[#E4DAC7] px-4 py-2.5">
          <button
            type="button"
            onClick={() => setShowAiKey((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-medium text-[#3A4620] cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#4F5D2F]" />
              <span>Scanned image PDF? Optional Gemini Vision AI boost</span>
            </span>
            <span className="text-[#5C6152]">{showAiKey ? 'Hide' : 'Configure'}</span>
          </button>

          {showAiKey && (
            <div className="mt-2.5 pt-2.5 border-t border-[#E4DAC7] space-y-2">
              <p className="text-[11px] text-[#5C6152]">
                Only needed if your PDF is a scanned photo without selectable text. Your key stays in memory for this upload only.
              </p>
              <input
                type="password"
                placeholder="Paste optional Gemini API key (AIza...)"
                value={geminiApiKey}
                onChange={(e) => setGeminiApiKey(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num focus:outline-none focus:border-[#4F5D2F]"
              />
            </div>
          )}
        </div>

        {error && (
          <div className="p-3.5 rounded-2xl bg-[#B8543B]/10 border border-[#B8543B]/35 flex items-start gap-2.5 text-xs text-[#8E3B27]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {detected && (
          <div className="space-y-4 pt-1">
            <div className="p-3.5 rounded-2xl bg-[#4F5D2F]/10 border border-[#4F5D2F]/30 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#4F5D2F]" />
                <span className="text-xs font-semibold text-[#1F2418]">
                  Detected {detected.subjects.length} courses, {detected.timeSlots.length} time slots, and {totalSessions} weekly sessions
                </span>
              </div>
              <span className="font-mono-num text-[10px] uppercase px-2.5 py-0.5 rounded-full bg-[#FAF7F0] border border-[#E4DAC7] text-[#3A4620]">
                {detected.strategy} · {detected.confidence} confidence
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#3A4620]">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Review & Edit Detected Courses</span>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {detected.subjects.map((sub) => (
                  <div
                    key={sub.id}
                    className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7]"
                  >
                    <input
                      type="text"
                      value={sub.code}
                      onChange={(e) =>
                        updateDetectedSubject(sub.id, { code: e.target.value.toUpperCase() })
                      }
                      className="col-span-3 sm:col-span-2 px-2 py-1.5 rounded-lg bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num"
                      title="Course Code"
                    />
                    <input
                      type="text"
                      value={sub.name}
                      onChange={(e) =>
                        updateDetectedSubject(sub.id, { name: e.target.value })
                      }
                      className="col-span-9 sm:col-span-5 px-2.5 py-1.5 rounded-lg bg-[#FAF7F0] border border-[#E4DAC7] text-xs"
                      title="Course Name"
                    />
                    <select
                      value={sub.type}
                      onChange={(e) => {
                        const t = e.target.value;
                        updateDetectedSubject(sub.id, {
                          type: t,
                          weight: t === 'Lab' ? Math.max(2, sub.weight) : 1,
                        });
                      }}
                      className="col-span-6 sm:col-span-2 px-2 py-1.5 rounded-lg bg-[#FAF7F0] border border-[#E4DAC7] text-xs"
                    >
                      <option value="Lecture">Lecture</option>
                      <option value="Lab">Lab</option>
                      <option value="Tutorial">Tutorial</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={4}
                      value={sub.weight}
                      onChange={(e) =>
                        updateDetectedSubject(sub.id, {
                          weight: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="col-span-4 sm:col-span-2 px-2 py-1.5 rounded-lg bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num text-center"
                      title="Hours per session"
                    />
                    <button
                      type="button"
                      onClick={() => removeDetectedSubject(sub.id)}
                      className="col-span-2 sm:col-span-1 flex justify-center p-1.5 rounded-lg text-[#5C6152] hover:text-[#B8543B] cursor-pointer"
                      title="Remove detected course"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#3A4620]">
                <Layers className="w-3.5 h-3.5" />
                <span>Detected Weekly Schedule Preview</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
                {DAYS_MON_SAT.map((day) => {
                  const entries = detected.timetable[day] || [];
                  const subMap = Object.fromEntries(detected.subjects.map((s) => [s.id, s]));
                  const slotMap = Object.fromEntries(detected.timeSlots.map((s) => [s.id, s]));
                  return (
                    <div
                      key={day}
                      className="p-2.5 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] space-y-1"
                    >
                      <p className="text-[11px] font-semibold text-[#3A4620]">{day}</p>
                      {entries.length === 0 ? (
                        <p className="text-[10px] text-[#5C6152]">No classes</p>
                      ) : (
                        entries.map((entry) => {
                          const sub = subMap[entry.subjectId];
                          const slot = slotMap[entry.slotId];
                          return (
                            <p
                              key={entry.id}
                              className="text-[10px] font-mono-num text-[#1F2418] truncate"
                            >
                              {slot?.startTime || ''} · <strong>{sub?.code}</strong>
                              {entry.durationSlots > 1 ? ` (${entry.durationSlots}h)` : ''}
                            </p>
                          );
                        })
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-[#E4DAC7] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-[#5C6152] hover:bg-[#E4DAC7]/40 cursor-pointer"
          >
            Cancel
          </button>
          {detected && (
            <button
              type="button"
              onClick={() => {
                onApplyDetected(detected);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] shadow-sm cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Apply Detected Subjects & Timetable</span>
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
