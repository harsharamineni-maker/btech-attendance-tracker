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
  Calendar,
} from 'lucide-react';
import {
  detectTimetableFromPdf,
  materializeSchedule,
} from '../../utils/pdfTimetableDetector';
import { createSampleTimetablePdfFile } from '../../utils/sampleTimetablePdf';
import { DAYS_MON_SAT } from '../../utils/dateUtils';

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
  const fileInputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [stageText, setStageText] = useState('');
  const [error, setError] = useState('');
  const [fileName, setFileName] = useState('');
  const [detected, setDetected] = useState(null);
  const [showAiKey, setShowAiKey] = useState(false);
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [countTutorialsWithLectures, setCountTutorialsWithLectures] = useState(false);
  const [typeFilter, setTypeFilter] = useState('All');

  const runDetection = async (file) => {
    if (!file) return;
    setError('');
    setDetected(null);
    setTypeFilter('All');
    setFileName(file.name);
    setLoading(true);
    setStageText('Clustering PDF columns & reading visual coordinates…');

    try {
      await new Promise((r) => setTimeout(r, 180));
      setStageText('Detecting Lectures, Tutorials, Labs & slot durations…');
      const result = await detectTimetableFromPdf(file, {
        geminiApiKey,
        countTutorialsWithLectures,
      });
      setDetected(result);
    } catch (err) {
      setError(err.message || 'Could not parse timetable from this PDF.');
    } finally {
      setLoading(false);
      setStageText('');
    }
  };

  const handleToggleMergeTutorials = () => {
    const nextVal = !countTutorialsWithLectures;
    setCountTutorialsWithLectures(nextVal);
    if (detected?.rawEntries) {
      const rematerialized = materializeSchedule(detected, {
        countTutorialsWithLectures: nextVal,
      });
      setDetected(rematerialized);
      setTypeFilter('All');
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
      const updatedSubjects = prev.subjects.map((s) =>
        s.id === subId ? { ...s, ...patch } : s
      );
      const updatedSubMap = Object.fromEntries(updatedSubjects.map((s) => [s.id, s]));

      // Keep customWeight on timetable entries synced if weight changed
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
                Multi-section & multi-column parser: separates Lectures, Tutorials, and 2h Labs even when course codes match.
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
                    Supports multi-column section PDFs (e.g. VNIT CSE) and standard grid timetables offline.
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
            {/* Summary + Detected Semester Dates */}
            <div className="p-3.5 rounded-2xl bg-[#4F5D2F]/10 border border-[#4F5D2F]/30 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#4F5D2F]" />
                  <span className="text-xs font-semibold text-[#1F2418]">
                    Detected {detected.subjects.length} subjects, {detected.timeSlots.length} time slots, and {totalSessions} weekly sessions
                  </span>
                </div>
                <span className="font-mono-num text-[10px] uppercase px-2.5 py-0.5 rounded-full bg-[#FAF7F0] border border-[#E4DAC7] text-[#3A4620]">
                  {detected.strategy} · {detected.confidence}
                </span>
              </div>

              {detected.semesterDates && (
                <div className="flex items-center gap-1.5 text-[11px] text-[#3A4620] font-mono-num">
                  <Calendar className="w-3.5 h-3.5 text-[#4F5D2F]" />
                  <span>
                    Semester dates detected: <strong>{detected.semesterDates.semesterStart}</strong> →{' '}
                    <strong>{detected.semesterDates.semesterEnd}</strong> (auto-fills Step 1)
                  </span>
                </div>
              )}
            </div>

            {/* Tutorial Merging Toggle */}
            <div className="p-3 rounded-2xl bg-[#F4EFE6]/85 border border-[#E4DAC7] flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#1F2418]">
                  Count Tutorials together with Lectures
                </p>
                <p className="text-[11px] text-[#5C6152]">
                  {countTutorialsWithLectures
                    ? 'Tutorials share the Lecture attendance bucket (Labs stay strictly separate with 2h weight).'
                    : 'Lectures, Tutorials, and Labs are tracked separately for strict per-subject 75% accuracy.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleMergeTutorials}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
                  countTutorialsWithLectures
                    ? 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620]'
                    : 'bg-[#FAF7F0] text-[#3A4620] border-[#E4DAC7] hover:border-[#4F5D2F]'
                }`}
              >
                {countTutorialsWithLectures ? 'Merged with Lectures' : 'Keep Separate (Recommended)'}
              </button>
            </div>

            {/* Group / Filter Tabs + Detected Courses */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#3A4620]">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Review & Edit Detected Subjects</span>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {FILTER_TABS.map((tab) => {
                    const active = typeFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setTypeFilter(tab.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620]'
                            : 'bg-[#FAF7F0] text-[#5C6152] border-[#E4DAC7] hover:border-[#4F5D2F]'
                        }`}
                      >
                        {tab.label} ({countsByType[tab.id]})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {visibleSubjects.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7]"
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <input
                        type="text"
                        value={sub.code}
                        onChange={(e) =>
                          updateDetectedSubject(sub.id, { code: e.target.value.toUpperCase() })
                        }
                        className="w-24 shrink-0 px-2 py-1.5 rounded-lg bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num"
                        title="Course Code"
                      />
                      <input
                        type="text"
                        value={sub.name}
                        onChange={(e) =>
                          updateDetectedSubject(sub.id, { name: e.target.value })
                        }
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#FAF7F0] border border-[#E4DAC7] text-xs"
                        title="Course Name"
                      />
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      {/* One-click Type Toggle */}
                      <div className="inline-flex rounded-lg border border-[#E4DAC7] bg-[#FAF7F0] p-0.5">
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
                            className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                              sub.type === t
                                ? 'bg-[#4F5D2F] text-[#FAF7F0]'
                                : 'text-[#5C6152] hover:text-[#1F2418]'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>

                      {/* Quick Weight Selector (1h | 2h | 3h) */}
                      <div className="inline-flex rounded-lg border border-[#E4DAC7] bg-[#FAF7F0] p-0.5">
                        {[1, 2, 3].map((w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() => updateDetectedSubject(sub.id, { weight: w })}
                            className={`px-1.5 py-1 rounded-md text-[10px] font-mono-num font-semibold transition-colors cursor-pointer ${
                              sub.weight === w
                                ? 'bg-[#C98A2E] text-[#FAF7F0]'
                                : 'text-[#5C6152] hover:text-[#1F2418]'
                            }`}
                          >
                            {w}h
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => removeDetectedSubject(sub.id)}
                        className="p-1.5 rounded-lg text-[#5C6152] hover:text-[#B8543B] cursor-pointer"
                        title="Remove detected course"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Weekly Slots Preview */}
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
                          const w = sub?.weight || entry.durationSlots || 1;
                          return (
                            <p
                              key={entry.id}
                              className="text-[10px] font-mono-num text-[#1F2418] truncate"
                            >
                              {slot?.startTime || ''} · <strong>{sub?.code}</strong>{' '}
                              <span className="text-[#5C6152]">
                                ({sub?.type?.slice(0, 3)}
                                {w > 1 ? ` · ${w}h` : ''})
                              </span>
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
