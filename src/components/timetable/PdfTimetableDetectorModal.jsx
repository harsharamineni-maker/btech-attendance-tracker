import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  FileUp,
  Sparkles,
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
  Filter,
  Image as ImageIcon,
  RefreshCw,
} from 'lucide-react';
import {
  analyzePreparedTimetable,
  materializeSchedule,
  prepareTimetableUpload,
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
  const [preparing, setPreparing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [stageText, setStageText] = useState('');
  const [error, setError] = useState('');

  const [prepared, setPrepared] = useState(null);
  const [selectedPages, setSelectedPages] = useState([]);
  const [studentFilter, setStudentFilter] = useState('');
  const [detected, setDetected] = useState(null);
  const [countTutorialsWithLectures, setCountTutorialsWithLectures] = useState(false);
  const [typeFilter, setTypeFilter] = useState('All');

  const handlePrepareFile = async (file, { autoAnalyze = false } = {}) => {
    if (!file) return;
    setError('');
    setDetected(null);
    setPrepared(null);
    setTypeFilter('All');
    setPreparing(true);
    setStageText('Rendering page previews & extracting hints…');

    try {
      const prep = await prepareTimetableUpload(file);
      const defaultSelected =
        prep.kind === 'image' || prep.pages.length <= 2
          ? prep.pages.map((p) => p.pageNumber)
          : prep.pages.slice(0, 2).map((p) => p.pageNumber);

      setPrepared(prep);
      setSelectedPages(defaultSelected);
      setPreparing(false);
      setStageText('');

      if (autoAnalyze) {
        await runVisionAnalysis(prep, defaultSelected, studentFilter);
      }
    } catch (err) {
      setError(err.message || 'Could not read the uploaded PDF or image.');
      setPreparing(false);
      setStageText('');
    }
  };

  const runVisionAnalysis = async (
    prepObj = prepared,
    pagesToUse = selectedPages,
    filterStr = studentFilter
  ) => {
    if (!prepObj) return;
    if (pagesToUse.length === 0) {
      setError('Select at least 1 page (up to 4) to analyze.');
      return;
    }

    setError('');
    setAnalyzing(true);
    setStageText(
      `Compressing ${pagesToUse.length} ${
        pagesToUse.length === 1 ? 'page' : 'pages'
      } & running Multimodal Vision AI…`
    );

    try {
      const result = await analyzePreparedTimetable(prepObj, {
        selectedPageNumbers: pagesToUse,
        studentFilter: filterStr,
        countTutorialsWithLectures,
      });
      setDetected(result);
      setTypeFilter('All');
    } catch (err) {
      setError(err.message || 'Could not extract timetable from this upload.');
    } finally {
      setAnalyzing(false);
      setStageText('');
    }
  };

  const togglePageSelection = (pageNumber) => {
    setError('');
    setSelectedPages((prev) => {
      if (prev.includes(pageNumber)) {
        return prev.filter((p) => p !== pageNumber);
      }
      if (prev.length >= 4) {
        setError('You can select up to 4 pages per AI scan to keep detection fast and accurate.');
        return prev;
      }
      return [...prev, pageNumber].sort((a, b) => a - b);
    });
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
    if (file) handlePrepareFile(file);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    const valid =
      file.type === 'application/pdf' ||
      file.type.startsWith('image/') ||
      /\.(pdf|png|jpe?g|webp)$/i.test(lower);

    if (valid) {
      handlePrepareFile(file);
    } else {
      setError('Please drop a .pdf timetable or a .png, .jpg, or .webp screenshot.');
    }
  };

  const handleTrySamplePdf = () => {
    const sampleFile = createSampleTimetablePdfFile();
    handlePrepareFile(sampleFile, { autoAnalyze: true });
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

  const handleApplyClean = () => {
    if (!detected) return;
    const cleanSubjects = detected.subjects.map((s) => ({
      id: s.id,
      name: s.name,
      code: s.code,
      type: s.type,
      weight: s.weight,
      initialAttended: 0,
      initialTotal: 0,
    }));

    const cleanTimetable = {};
    DAYS_MON_SAT.forEach((day) => {
      cleanTimetable[day] = (detected.timetable[day] || []).map((entry) => ({
        id: entry.id,
        slotId: entry.slotId,
        subjectId: entry.subjectId,
        durationSlots: Math.max(1, Number(entry.durationSlots) || 1),
        customWeight: entry.customWeight ?? null,
      }));
    });

    onApplyDetected({
      ...detected,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#1F2418]/40 backdrop-blur-xs">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96 }}
        className="w-[calc(100%-1.5rem)] max-w-3xl max-h-[88dvh] editorial-card-elevated rounded-3xl flex flex-col overflow-hidden"
      >
        {/* Sticky Header */}
        <div className="px-5 sm:px-7 pt-5 pb-3.5 border-b border-[#E4DAC7]/75 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-[#4F5D2F]/12 text-[#4F5D2F] shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-lg sm:text-2xl font-semibold text-[#1F2418]">
                Universal AI Timetable Detector
              </h3>
              <p className="text-xs text-[#5C6152] mt-0.5">
                Reads grids, merged labs, transposed tables, slot matrices, multi-column PDFs, and screenshots (.pdf, .png, .jpg, .webp).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[#E4DAC7]/50 text-[#5C6152] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Middle Body */}
        <div className="p-5 sm:p-7 overflow-y-auto space-y-5 flex-1">
          {/* File Dropzone (shown when no file prepared yet, or compact replace bar) */}
          {!prepared ? (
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
                accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />

              <div className="flex flex-col items-center gap-2.5">
                <div className="w-11 h-11 rounded-2xl bg-[#FAF7F0] border border-[#E4DAC7] flex items-center justify-center text-[#4F5D2F]">
                  {isWorking ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <FileUp className="w-5 h-5" />
                  )}
                </div>

                {isWorking ? (
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#1F2418]">Preparing file…</p>
                    <p className="text-xs text-[#5C6152]">{stageText}</p>
                  </div>
                ) : (
                  <>
                    <div>
                      <p className="text-sm font-semibold text-[#1F2418]">
                        Drop your timetable PDF or screenshot, or{' '}
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="text-[#4F5D2F] underline underline-offset-2 hover:text-[#3A4620] cursor-pointer"
                        >
                          browse file
                        </button>
                      </p>
                      <p className="text-[11px] text-[#5C6152] mt-0.5">
                        Accepts PDF, PNG, JPG, or WEBP. Uses secure server-side Gemini Vision AI with automatic local PDF fallback.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleTrySamplePdf}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Try Sample B.Tech PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadSamplePdf}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-medium text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Sample PDF</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Prepared File Header + Change File */}
              <div className="p-3.5 rounded-2xl bg-[#F4EFE6]/85 border border-[#E4DAC7] flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#4F5D2F]/12 text-[#4F5D2F] flex items-center justify-center shrink-0">
                    {prepared.kind === 'image' ? (
                      <ImageIcon className="w-4 h-4" />
                    ) : (
                      <FileUp className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#1F2418] truncate">
                      {prepared.fileName}
                    </p>
                    <p className="text-[11px] text-[#5C6152] font-mono-num">
                      {prepared.kind === 'image'
                        ? 'Image Screenshot · Compressed to ≤1600px JPEG'
                        : `${prepared.totalPages} PDF page${prepared.totalPages === 1 ? '' : 's'} · ${selectedPages.length}/4 selected`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isWorking}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-full bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-semibold text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer disabled:opacity-50"
                  >
                    Change File
                  </button>
                </div>
              </div>

              {/* Page Picker (shown prominently for >2 pages, compact thumbnail strip for <=2 pages) */}
              {prepared.pages.length > 0 && !detected && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#3A4620]">
                      {prepared.pages.length > 2
                        ? 'Select up to 4 pages containing your schedule & course legend'
                        : 'Page Preview'}
                    </p>
                    {prepared.pages.length > 2 && (
                      <span className="font-mono-num text-[11px] text-[#5C6152]">
                        {selectedPages.length} / 4 selected
                      </span>
                    )}
                  </div>

                  <div
                    className={`grid gap-2.5 ${
                      prepared.pages.length === 1
                        ? 'grid-cols-1 max-w-[240px]'
                        : prepared.pages.length === 2
                        ? 'grid-cols-2 max-w-md'
                        : 'grid-cols-2 sm:grid-cols-4'
                    }`}
                  >
                    {prepared.pages.map((pg) => {
                      const isSel = selectedPages.includes(pg.pageNumber);
                      return (
                        <button
                          key={pg.pageNumber}
                          type="button"
                          disabled={prepared.pages.length <= 2}
                          onClick={() => togglePageSelection(pg.pageNumber)}
                          className={`group relative rounded-xl overflow-hidden border-2 text-left transition-all ${
                            isSel
                              ? 'border-[#4F5D2F] ring-2 ring-[#4F5D2F]/25'
                              : 'border-[#E4DAC7] opacity-75 hover:opacity-100'
                          } ${prepared.pages.length > 2 ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          <img
                            src={pg.previewUrl}
                            alt={`Page ${pg.pageNumber}`}
                            className="w-full h-28 sm:h-32 object-cover object-top bg-white"
                          />
                          <div className="px-2 py-1 bg-[#FAF7F0] border-t border-[#E4DAC7] flex items-center justify-between text-[11px] font-mono-num">
                            <span className="font-semibold text-[#1F2418]">
                              Page {pg.pageNumber}
                            </span>
                            <span
                              className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                isSel
                                  ? 'bg-[#4F5D2F] text-[#FAF7F0]'
                                  : 'bg-[#E4DAC7] text-[#5C6152]'
                              }`}
                            >
                              {isSel ? '✓' : ''}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Optional Section / Batch Filter + Analyze with AI CTA */}
              {!detected && (
                <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E4DAC7] space-y-3">
                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-[#3A4620] mb-1.5">
                      <Filter className="w-3.5 h-3.5 text-[#4F5D2F]" />
                      <span>Your Section / Batch (optional — e.g. CSE-R, P2, T2)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., CSE-R, P2, T2 (leave blank if single-section timetable)"
                      value={studentFilter}
                      onChange={(e) => setStudentFilter(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-xs focus:outline-none focus:border-[#4F5D2F]"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isWorking || selectedPages.length === 0}
                    onClick={() => runVisionAnalysis()}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#4F5D2F] hover:bg-[#3A4620] text-[#FAF7F0] text-sm font-semibold shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {analyzing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{stageText || 'Analyzing with Vision AI…'}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>Analyze with AI</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-2xl bg-[#B8543B]/10 border border-[#B8543B]/35 flex items-start gap-2.5 text-xs text-[#8E3B27]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Review Section */}
          {detected && (
            <div className="space-y-4 pt-1">
              {/* Fallback Inline Notice */}
              {detected.fallbackNotice && (
                <div className="p-3.5 rounded-2xl bg-[#C98A2E]/14 border border-[#C98A2E]/40 flex items-start gap-2.5 text-xs text-[#7A5114]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#C98A2E]" />
                  <span>{detected.fallbackNotice}</span>
                </div>
              )}

              {/* Summary + Mode Badge + Detected Semester Dates */}
              <div className="p-3.5 rounded-2xl bg-[#4F5D2F]/10 border border-[#4F5D2F]/30 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#4F5D2F] shrink-0" />
                    <span className="text-xs font-semibold text-[#1F2418]">
                      Detected {detected.subjects.length} subjects, {detected.timeSlots.length} slots, {totalSessions} weekly sessions
                    </span>
                  </div>
                  <span
                    className={`font-mono-num text-[10px] uppercase px-2.5 py-0.5 rounded-full border font-semibold ${
                      detected.mode === 'vision_ai'
                        ? 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620]'
                        : 'bg-[#C98A2E]/18 text-[#7A5114] border-[#C98A2E]/45'
                    }`}
                  >
                    {detected.mode === 'vision_ai' ? 'Parsed with Vision AI' : 'Local Fallback'}
                  </span>
                </div>

                {detected.semesterDates && (
                  <div className="flex items-center gap-1.5 text-[11px] text-[#3A4620] font-mono-num">
                    <Calendar className="w-3.5 h-3.5 text-[#4F5D2F] shrink-0" />
                    <span>
                      Semester dates: <strong>{detected.semesterDates.semesterStart || '—'}</strong> →{' '}
                      <strong>{detected.semesterDates.semesterEnd || '—'}</strong> (auto-fills Step 1)
                    </span>
                  </div>
                )}
              </div>

              {/* AI Warnings & Detected Batches Quick Re-scan Shortcut */}
              {(detected.warnings?.length > 0 || detected.detectedBatchesOrSections?.length > 0) && (
                <div className="p-3.5 rounded-2xl bg-[#C98A2E]/10 border border-[#C98A2E]/35 space-y-2.5 text-xs text-[#7A5114]">
                  {detected.warnings?.map((w, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#C98A2E]" />
                      <span>{w}</span>
                    </div>
                  ))}

                  {detected.detectedBatchesOrSections?.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-[11px] font-semibold text-[#3A4620]">
                        Detected Batches / Sections — tap one to filter &amp; re-scan:
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {detected.detectedBatchesOrSections.map((batch) => (
                          <button
                            key={batch}
                            type="button"
                            disabled={analyzing}
                            onClick={() => {
                              setStudentFilter(batch);
                              runVisionAnalysis(prepared, selectedPages, batch);
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono-num font-semibold border transition-colors cursor-pointer ${
                              studentFilter === batch
                                ? 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620]'
                                : 'bg-[#FAF7F0] text-[#3A4620] border-[#C98A2E]/45 hover:border-[#4F5D2F]'
                            }`}
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Filter: {batch}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Tutorial Merging Toggle */}
              <div className="p-3 rounded-2xl bg-[#F4EFE6]/85 border border-[#E4DAC7] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#1F2418]">
                    Count Tutorials together with Lectures
                  </p>
                  <p className="text-[11px] text-[#5C6152]">
                    {countTutorialsWithLectures
                      ? 'Tutorials share the Lecture attendance bucket (Labs stay separate with ≥2h weight).'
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
                    <span>Review &amp; Edit Detected Subjects</span>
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
                  {visibleSubjects.map((sub) => {
                    const isFlagged = sub.hasLowConfidence || (sub.confidence && sub.confidence !== 'high');
                    return (
                      <div
                        key={sub.id}
                        className={`flex flex-col gap-1.5 p-2.5 rounded-xl border ${
                          isFlagged
                            ? 'bg-[#C98A2E]/12 border-[#C98A2E]/45'
                            : 'bg-[#F4EFE6]/80 border-[#E4DAC7]'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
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

                        {isFlagged && (
                          <p className="text-[11px] text-[#7A5114] flex items-center gap-1.5">
                            <AlertTriangle className="w-3 h-3 shrink-0 text-[#C98A2E]" />
                            <span>
                              Check {sub.confidence} confidence match
                              {sub.reasons?.length ? `: ${sub.reasons[0]}` : '.'}
                            </span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Weekly Slots Preview (with individual delete + medium/low confidence highlight) */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#3A4620]">
                  <Layers className="w-3.5 h-3.5" />
                  <span>Detected Weekly Schedule Preview</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                  {DAYS_MON_SAT.map((day) => {
                    const entries = detected.timetable[day] || [];
                    const subMap = Object.fromEntries(detected.subjects.map((s) => [s.id, s]));
                    const slotMap = Object.fromEntries(detected.timeSlots.map((s) => [s.id, s]));
                    return (
                      <div
                        key={day}
                        className="p-2.5 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] space-y-1.5"
                      >
                        <p className="text-[11px] font-semibold text-[#3A4620]">{day}</p>
                        {entries.length === 0 ? (
                          <p className="text-[10px] text-[#5C6152]">No classes</p>
                        ) : (
                          entries.map((entry) => {
                            const sub = subMap[entry.subjectId];
                            const slot = slotMap[entry.slotId];
                            const w = sub?.weight || entry.durationSlots || 1;
                            const isWarn = entry.confidence && entry.confidence !== 'high';
                            return (
                              <div
                                key={entry.id}
                                className={`flex items-center justify-between gap-1.5 px-1.5 py-1 rounded-lg border ${
                                  isWarn
                                    ? 'bg-[#C98A2E]/12 border-[#C98A2E]/45 text-[#7A5114]'
                                    : 'bg-[#F4EFE6]/60 border-transparent text-[#1F2418]'
                                }`}
                                title={entry.reason || undefined}
                              >
                                <p className="text-[10px] font-mono-num truncate">
                                  {slot?.startTime || ''} · <strong>{sub?.code}</strong>{' '}
                                  <span className="text-[#5C6152]">
                                    ({sub?.type?.slice(0, 3)}
                                    {w > 1 ? ` · ${w}h` : ''})
                                  </span>
                                </p>
                                <button
                                  type="button"
                                  onClick={() => removeDetectedTimetableEntry(day, entry.id)}
                                  className="text-[#8A8D80] hover:text-[#B8543B] shrink-0 cursor-pointer"
                                  title="Remove session"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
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
        </div>

        {/* Sticky Footer Actions */}
        <div className="px-5 sm:px-7 py-3.5 border-t border-[#E4DAC7] bg-[#FAF7F0]/90 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {detected ? (
            <button
              type="button"
              onClick={() => setDetected(null)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[#3A4620] bg-[#F4EFE6] border border-[#E4DAC7] hover:border-[#4F5D2F] cursor-pointer"
            >
              ← Re-pick Pages / Batch
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 sm:py-2 rounded-xl text-xs font-medium text-[#5C6152] hover:bg-[#E4DAC7]/40 cursor-pointer"
            >
              Cancel
            </button>
            {detected && (
              <button
                type="button"
                onClick={handleApplyClean}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] shadow-sm cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Apply Detected Timetable</span>
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
