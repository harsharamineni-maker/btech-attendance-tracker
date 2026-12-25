import { lazy, Suspense, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Lock,
  Unlock,
  Plus,
  Trash2,
  ArrowRight,
  ArrowLeft,
  Calendar,
  BookOpen,
  Layers,
  CheckCircle2,
  FileUp,
  LogOut,
} from 'lucide-react';
import AmbientHeroCanvas from '../three/AmbientHeroCanvas';
import WeeklyTimetableBuilder from '../timetable/WeeklyTimetableBuilder';
const PdfTimetableDetectorModal = lazy(() =>
  import('../timetable/PdfTimetableDetectorModal')
);
import FooterBadge from '../ui/FooterBadge';
import { getTodayLocal } from '../../utils/dateUtils';
import {
  buildLocalFallbackVnitPacks,
  groupPacksByTermBranchSection,
  mergePacksWithFallback,
} from '../../utils/timetablePacks';

const STEPS = [
  { id: 1, title: 'Semester Setup', icon: Calendar },
  { id: 2, title: 'Add Subjects', icon: BookOpen },
  { id: 3, title: 'Weekly Timetable', icon: Layers },
  { id: 4, title: 'Mid-Semester Sync', icon: CheckCircle2 },
];

export default function OnboardingWizard({
  initialState,
  user = null,
  availablePacks = [],
  onComplete,
  onLoadDemo,
  onSignOut = null,
}) {
  const [step, setStep] = useState(1);
  const [profile, setProfile] = useState(initialState.profile);
  const [subjects, setSubjects] = useState(initialState.subjects);
  const [timeSlots, setTimeSlots] = useState(initialState.timeSlots);
  const [timetable, setTimetable] = useState(initialState.timetable);
  const [holidays, setHolidays] = useState(initialState.holidays || []);
  const [dayOverrides, setDayOverrides] = useState(initialState.dayOverrides || {});
  const [calendarEvents, setCalendarEvents] = useState(initialState.calendarEvents || []);
  const [syncMode, setSyncMode] = useState('fresh');
  const [syncDate, setSyncDate] = useState(getTodayLocal());
  const [launching, setLaunching] = useState(false);
  const [showPdfDetector, setShowPdfDetector] = useState(false);

  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subType, setSubType] = useState('Lecture');
  const [subWeight, setSubWeight] = useState(1);
  const [formError, setFormError] = useState('');
  const [packBranchFilter, setPackBranchFilter] = useState('ALL');
  const [packSearch, setPackSearch] = useState('');

  const officialPacks = useMemo(
    () => mergePacksWithFallback(availablePacks, buildLocalFallbackVnitPacks()),
    [availablePacks]
  );

  const packBranchChoices = useMemo(() => {
    const set = new Set();
    officialPacks.forEach((p) => {
      if (p?.branch) set.add(String(p.branch).trim().toUpperCase());
    });
    return ['ALL', ...[...set].sort((a, b) => a.localeCompare(b))];
  }, [officialPacks]);

  const groupedOfficialPacks = useMemo(() => {
    const q = packSearch.trim().toLowerCase();
    const filtered = officialPacks.filter((p) => {
      if (packBranchFilter !== 'ALL' && String(p.branch || '').toUpperCase() !== packBranchFilter) {
        return false;
      }
      if (!q) return true;
      return `${p.branch} ${p.sectionOrBatch || ''} ${p.section || ''} ${p.semesterLabel || ''}`
        .toLowerCase()
        .includes(q);
    });
    return groupPacksByTermBranchSection(filtered);
  }, [officialPacks, packBranchFilter, packSearch]);

  const handleSelectOfficialPack = (pack) => {
    if (!pack) return;
    setLaunching(true);
    setTimeout(() => {
      onComplete({
        ...initialState,
        profile: {
          ...profile,
          branch: pack.section ? `${pack.branch} (${pack.section})` : pack.branch || profile.branch,
          semesterStart: pack.semesterStart || profile.semesterStart,
          semesterEnd: pack.semesterEnd || profile.semesterEnd,
          trackingStartDate: pack.semesterStart || profile.semesterStart,
          onboardingCompleted: true,
        },
        studentProfile: {
          ...(initialState.studentProfile || {}),
          college: pack.college || 'VNIT Nagpur',
          branch: pack.branch || initialState.studentProfile?.branch || '',
          year: pack.yearLabel || initialState.studentProfile?.year || '1st Year',
          section: pack.section || '',
          batch: Number(pack.batchNumber) || 1,
          isVnitS2027: Boolean(pack.packId?.startsWith('vnit-') && pack.semesterStart === '2027-01-04'),
          completed: true,
        },
        subjects: Array.isArray(pack.subjects) ? pack.subjects : [],
        timeSlots: Array.isArray(pack.timeSlots) && pack.timeSlots.length > 0 ? pack.timeSlots : timeSlots,
        timetable: pack.timetable || timetable,
        holidays: Array.isArray(pack.holidays) ? pack.holidays : [],
        holidayRanges: Array.isArray(pack.holidayRanges) ? pack.holidayRanges : pack.holidays || [],
        dayOverrides: pack.dayOverrides || {},
        calendarEvents: Array.isArray(pack.calendarEvents) ? pack.calendarEvents : [],
        subscribedPackId: pack.packId || null,
        subscribedPackVersion: Number(pack.version) || 1,
        hasCustomTimetableEdits: false,
        dismissedPackVersion: null,
      });
    }, 350);
  };

  const handleTypeChange = (type) => {
    setSubType(type);
    setSubWeight(type === 'Lab' ? 2 : 1);
  };

  const handleAddSubject = (e) => {
    e.preventDefault();
    if (!subName.trim()) {
      setFormError('Please enter a subject name.');
      return;
    }
    const newSub = {
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: subName.trim(),
      code: subCode.trim().toUpperCase() || `CS${100 + subjects.length + 1}`,
      type: subType,
      weight: Math.max(1, Number(subWeight) || 1),
      initialAttended: 0,
      initialTotal: 0,
    };
    setSubjects((prev) => [...prev, newSub]);
    setSubName('');
    setSubCode('');
    setSubType('Lecture');
    setSubWeight(1);
    setFormError('');
  };

  const handleRemoveSubject = (subId) => {
    setSubjects((prev) => prev.filter((s) => s.id !== subId));
    const cleaned = {};
    Object.keys(timetable).forEach((day) => {
      cleaned[day] = (timetable[day] || []).filter((e) => e.subjectId !== subId);
    });
    setTimetable(cleaned);
  };

  const handleUpdateInitialHours = (subId, field, rawVal) => {
    const val = Math.max(0, Number(rawVal) || 0);
    setSubjects((prev) =>
      prev.map((s) => {
        if (s.id !== subId) return s;
        const next = { ...s, [field]: val };
        if (next.initialAttended > next.initialTotal && field === 'initialAttended') {
          next.initialTotal = next.initialAttended;
        }
        return next;
      })
    );
  };

  const handleNext = () => {
    if (step === 2 && subjects.length === 0) {
      setFormError('Add at least one subject to build your tracker.');
      return;
    }
    setFormError('');
    setStep((s) => Math.min(4, s + 1));
  };

  const handleLaunchTracker = () => {
    setLaunching(true);
    const finalizedSubjects =
      syncMode === 'fresh'
        ? subjects.map((s) => ({ ...s, initialAttended: 0, initialTotal: 0 }))
        : subjects;
    const semStart = profile.semesterStart || getTodayLocal();
    const hasInitialCounts =
      syncMode === 'mid' &&
      finalizedSubjects.some(
        (s) => (Number(s.initialTotal) || 0) > 0 || (Number(s.initialAttended) || 0) > 0
      );
    const effectiveSync = syncDate || getTodayLocal();
    const trackingStartDate = hasInitialCounts
      ? effectiveSync > semStart
        ? effectiveSync
        : semStart
      : semStart;

    setTimeout(() => {
      onComplete({
        ...initialState,
        profile: {
          ...profile,
          trackingStartDate,
          onboardingCompleted: true,
        },
        subjects: finalizedSubjects,
        timeSlots,
        timetable,
        holidays,
        dayOverrides,
        calendarEvents,
      });
    }, 650);
  };

  const handleTriggerDemo = () => {
    setLaunching(true);
    setTimeout(() => {
      onLoadDemo();
    }, 550);
  };

  return (
    <div className="relative min-h-[100dvh] flex flex-col justify-between pt-5 sm:pt-6 px-3.5 sm:px-6 overflow-x-clip">
      <AmbientHeroCanvas className="fixed inset-0 w-full h-full z-0 opacity-90" />

      <AnimatePresence>
        {launching && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#F4EFE6]/92 backdrop-blur-md flex flex-col items-center justify-center gap-4"
          >
            <motion.div
              animate={{ rotate: 360, scale: [0.92, 1.05, 1] }}
              transition={{ duration: 0.9, ease: 'easeInOut' }}
              className="w-14 h-14 rounded-full border-2 border-[#E4DAC7] border-t-[#3F4F24] flex items-center justify-center"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[#3F4F24]" />
            </motion.div>
            <p className="font-display text-2xl font-medium text-[#161A11]">
              Preparing your Attendance workspace…
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 w-full max-w-4xl mx-auto flex-1 flex flex-col justify-center">
        {onSignOut && (
          <div className="flex items-center justify-end mb-3">
            <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[#FAF7F0]/90 border border-[#E4DAC7] text-xs shadow-xs">
              <span className="text-[#5C6152] truncate max-w-[200px]">
                {user?.email || 'Offline Local Mode'}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1 font-semibold text-[#B8543B] hover:underline cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        )}

        {/* Editorial Header */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-6"
        >
          <h1 className="font-display text-3xl sm:text-5xl font-normal tracking-[-0.025em] text-[#161A11]">
            Set Your Schedule First.
          </h1>
          <p className="text-sm sm:text-base text-[#4A5042] mt-2 max-w-xl mx-auto">
            Configure your semester, weighted labs, and weekly grid — then track per-subject 75% eligibility, safe bunks, and recovery targets in real time.
          </p>
        </motion.div>

        {/* Stepper Pills (compact numbered circles + active step on mobile, full labels on sm+) */}
        <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 mb-5 sm:mb-6">
          {STEPS.map((st) => {
            const Icon = st.icon;
            const isActive = step === st.id;
            const isDone = step > st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  if (st.id < step || (st.id === 3 && subjects.length > 0)) setStep(st.id);
                }}
                className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 rounded-full text-xs font-medium border transition-[transform,opacity,background-color,border-color,color] cursor-pointer ${
                  isActive
                    ? 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620] shadow-sm'
                    : isDone
                    ? 'bg-[#FAF7F0] text-[#4F5D2F] border-[#8E9B6E]'
                    : 'bg-[#FAF7F0]/75 text-[#5C6152] border-[#E4DAC7]'
                }`}
              >
                <span
                  className={`sm:hidden w-4 h-4 rounded-full text-[10px] font-mono-num font-bold flex items-center justify-center ${
                    isActive
                      ? 'bg-[#FAF7F0] text-[#3A4620]'
                      : isDone
                      ? 'bg-[#4F5D2F]/15 text-[#3A4620]'
                      : 'bg-[#E4DAC7]/70 text-[#5C6152]'
                  }`}
                >
                  {st.id}
                </span>
                <Icon className="hidden sm:inline w-3.5 h-3.5" />
                <span className={isActive ? 'inline' : 'hidden sm:inline'}>
                  <span className="hidden sm:inline">{st.id}. </span>
                  {st.title}
                </span>
              </button>
            );
          })}
        </div>

        {/* Main Wizard Card */}
        <motion.div
          layout
          className="editorial-card-elevated rounded-3xl p-4 sm:p-8"
        >
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.22 }}
                className="space-y-6"
              >
                {/* Primary: Official Preloaded VNIT Packs (2-tap setup) */}
                <div className="glass-liquid-inset p-4 sm:p-5 rounded-2xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[#161A11] dark:text-[#F2ECE0] font-semibold text-sm">
                        Official Preloaded VNIT Packs
                      </p>
                      <p className="text-xs text-[#4A5042] dark:text-[#A5AE98] mt-0.5">
                        Pick your branch pack to launch immediately with verified subjects, labs, holidays &amp; working Saturdays.
                      </p>
                    </div>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={handleTriggerDemo}
                      className="glass-liquid-pill px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#3A4620] cursor-pointer whitespace-nowrap"
                    >
                      Try Demo
                    </motion.button>
                  </div>

                  <div className="space-y-2">
                    <input
                      type="text"
                      value={packSearch}
                      onChange={(e) => setPackSearch(e.target.value)}
                      placeholder="Filter branch, section or batch…"
                      className="w-full px-3 py-1.5 rounded-xl bg-white/60 dark:bg-black/25 border border-black/[0.08] dark:border-white/[0.12] text-xs"
                    />
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      {packBranchChoices.map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setPackBranchFilter(b)}
                          className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                            packBranchFilter === b
                              ? 'glass-jewel-olive'
                              : 'glass-liquid-pill text-[#4A5042] dark:text-[#D5DFCA]'
                          }`}
                        >
                          {b === 'ALL' ? 'All' : b}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {groupedOfficialPacks.map((term) => (
                      <div key={term.semesterLabel} className="space-y-1.5">
                        <p className="text-[11px] font-medium text-[#3F4F24] dark:text-[#9AC062]">
                          {term.semesterLabel}
                        </p>
                        <div className="space-y-2 max-h-44 overflow-y-auto pr-0.5">
                          {term.branches.map((bg) =>
                            bg.sections.map((sec) => (
                              <div key={`${bg.branch}_${sec.section}`} className="space-y-1">
                                <p className="text-[10px] font-semibold text-[#5C6152] dark:text-[#A5AE98]">
                                  {bg.branch} · {sec.section}
                                </p>
                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
                                  {sec.packs.map((pack) => {
                                    const subTag = pack.sectionOrBatch || `Batch ${pack.batchNumber || 1}`;
                                    return (
                                      <button
                                        key={pack.packId}
                                        type="button"
                                        onClick={() => handleSelectOfficialPack(pack)}
                                        className="glass-liquid-pill rounded-xl px-2.5 py-1.5 text-left hover:border-[#3F4F24]/55 transition-[transform,opacity,background-color,border-color,color] cursor-pointer"
                                      >
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="text-[11px] font-semibold text-[#161A11] dark:text-[#F2ECE0] truncate">
                                            {subTag}
                                          </span>
                                          <span className="font-mono-num text-[9px] text-[#3F4F24] dark:text-[#9AC062]">
                                            v{pack.version || 1}
                                          </span>
                                        </div>
                                        <p className="text-[10px] text-[#5C6152] dark:text-[#A5AE98] truncate">
                                          {pack.subjects?.length || 0} subj
                                        </p>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#4A5042] dark:text-[#A5AE98]">
                      Branch not listed? Scan timetable with AI or build manually.
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPdfDetector(true)}
                      className="glass-jewel-olive inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <FileUp className="w-3.5 h-3.5" />
                      <span>Scan Timetable with AI</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="onb-student-name" className="block text-xs font-semibold text-[#3A4620] mb-1.5">
                      Student Name <span className="font-normal text-[#5C6152]">(optional)</span>
                    </label>
                    <input
                      id="onb-student-name"
                      type="text"
                      placeholder="e.g., Aarav Verma"
                      value={profile.studentName}
                      onChange={(e) =>
                        setProfile((p) => ({ ...p, studentName: e.target.value }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-[#1F2418] placeholder:text-[#8A8D80] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 focus-visible:border-[#4F5D2F] text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="onb-branch" className="block text-xs font-semibold text-[#3A4620] mb-1.5">
                      Branch & Semester <span className="font-normal text-[#5C6152]">(optional)</span>
                    </label>
                    <input
                      id="onb-branch"
                      type="text"
                      placeholder="e.g., B.Tech CSE — Sem 4"
                      value={profile.branch}
                      onChange={(e) => setProfile((p) => ({ ...p, branch: e.target.value }))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-[#1F2418] placeholder:text-[#8A8D80] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 focus-visible:border-[#4F5D2F] text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="onb-sem-start" className="block text-xs font-semibold text-[#3A4620] mb-1.5">
                      Semester Start Date
                    </label>
                    <input
                      id="onb-sem-start"
                      type="date"
                      value={profile.semesterStart}
                      onChange={(e) =>
                        setProfile((p) => ({ ...p, semesterStart: e.target.value }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-[#1F2418] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 focus-visible:border-[#4F5D2F] text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label htmlFor="onb-sem-end" className="block text-xs font-semibold text-[#3A4620] mb-1.5">
                      Semester End Date
                    </label>
                    <input
                      id="onb-sem-end"
                      type="date"
                      value={profile.semesterEnd}
                      onChange={(e) =>
                        setProfile((p) => ({ ...p, semesterEnd: e.target.value }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-[#1F2418] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 focus-visible:border-[#4F5D2F] text-sm font-mono-num"
                    />
                  </div>
                </div>

                {/* Per-Subject 75% Attendance Rule Lock */}
                <div className="p-4 rounded-2xl bg-[#F4EFE6]/85 border border-[#E4DAC7] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-xl bg-[#4F5D2F]/12 text-[#4F5D2F] mt-0.5">
                      {profile.overrideTarget ? (
                        <Unlock className="w-4 h-4" />
                      ) : (
                        <Lock className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#1F2418]">
                          Minimum Required Attendance (Per Subject):
                        </span>
                        <span className="font-mono-num text-xs px-2 py-0.5 rounded-full bg-[#4F5D2F] text-[#FAF7F0] font-semibold">
                          {profile.targetPercentage}%
                        </span>
                      </div>
                      <p className="text-xs text-[#5C6152] mt-0.5">
                        Locked to the strict per-subject B.Tech 75% rule. Every individual course must stay at or above this bar.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {profile.overrideTarget && (
                      <input
                        type="number"
                        min={50}
                        max={95}
                        value={profile.targetPercentage}
                        onChange={(e) =>
                          setProfile((p) => ({
                            ...p,
                            targetPercentage: Math.min(95, Math.max(50, Number(e.target.value) || 75)),
                          }))
                        }
                        className="w-20 px-2.5 py-1.5 rounded-xl bg-[#FAF7F0] border border-[#4F5D2F] font-mono-num text-sm text-center"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setProfile((p) => ({
                          ...p,
                          overrideTarget: !p.overrideTarget,
                          targetPercentage: p.overrideTarget ? 75 : p.targetPercentage,
                        }))
                      }
                      className="px-3 py-1.5 rounded-xl text-xs font-medium border border-[#E4DAC7] bg-[#FAF7F0] text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer"
                    >
                      {profile.overrideTarget ? 'Reset to 75%' : 'Override'}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.22 }}
                className="space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl bg-[#4F5D2F]/8 border border-[#4F5D2F]/20">
                  <p className="text-xs text-[#3A4620]">
                    Have a timetable or academic calendar as PDF, screenshot, text, or CSV? Auto-extract courses, holidays, and working Saturdays with AI verification.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowPdfDetector(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] cursor-pointer shrink-0"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    <span>AI Import Text / PDF</span>
                  </button>
                </div>

                <form
                  onSubmit={handleAddSubject}
                  className="p-4 rounded-2xl bg-[#F4EFE6]/80 border border-[#E4DAC7] space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-5">
                      <label htmlFor="onb-sub-name" className="block text-[11px] font-semibold text-[#3A4620] mb-1">
                        Subject Name *
                      </label>
                      <input
                        id="onb-sub-name"
                        type="text"
                        placeholder="e.g., Data Structures"
                        value={subName}
                        onChange={(e) => setSubName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 focus-visible:border-[#4F5D2F] text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="onb-sub-code" className="block text-[11px] font-semibold text-[#3A4620] mb-1">
                        Code
                      </label>
                      <input
                        id="onb-sub-code"
                        type="text"
                        spellCheck={false}
                        autoComplete="off"
                        placeholder="CS201"
                        value={subCode}
                        onChange={(e) => setSubCode(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 focus-visible:border-[#4F5D2F] text-sm font-mono-num uppercase"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label htmlFor="onb-sub-type" className="block text-[11px] font-semibold text-[#3A4620] mb-1">
                        Type
                      </label>
                      <select
                        id="onb-sub-type"
                        value={subType}
                        onChange={(e) => handleTypeChange(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 focus-visible:border-[#4F5D2F] text-sm"
                      >
                        <option value="Lecture">Lecture</option>
                        <option value="Lab">Lab</option>
                        <option value="Tutorial">Tutorial</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="onb-sub-weight" className="block text-[11px] font-semibold text-[#3A4620] mb-1">
                        Hrs / Session
                      </label>
                      <input
                        id="onb-sub-weight"
                        type="number"
                        min={1}
                        max={4}
                        value={subWeight}
                        onChange={(e) => setSubWeight(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 focus-visible:border-[#4F5D2F] text-sm font-mono-num"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span role="alert" aria-live="polite" className="text-xs text-[#B8543B]">{formError}</span>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Course</span>
                    </button>
                  </div>
                </form>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5C6152]">
                      Your Courses ({subjects.length})
                    </h3>
                  </div>
                  {subjects.length === 0 ? (
                    <div className="p-6 rounded-2xl border border-dashed border-[#E4DAC7] text-center text-sm text-[#5C6152]">
                      No courses added yet. Add lectures and weighted labs above.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
                      {subjects.map((sub) => (
                        <div
                          key={sub.id}
                          className="flex items-center justify-between p-3 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7]"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#4F5D2F]/12 text-[#3A4620]">
                                {sub.code}
                              </span>
                              <span className="text-sm font-semibold text-[#1F2418]">
                                {sub.name}
                              </span>
                            </div>
                            <p className="text-xs text-[#5C6152] mt-1">
                              {sub.type} · Weight: <span className="font-mono-num">{sub.weight}h</span>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveSubject(sub.id)}
                            className="p-1.5 rounded-lg text-[#5C6152] hover:text-[#B8543B] hover:bg-[#B8543B]/10 cursor-pointer"
                            title="Remove course"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.22 }}
              >
                <WeeklyTimetableBuilder
                  subjects={subjects}
                  timeSlots={timeSlots}
                  timetable={timetable}
                  onChangeTimetable={setTimetable}
                  onChangeTimeSlots={setTimeSlots}
                  onOpenPdfDetector={() => setShowPdfDetector(true)}
                />
              </motion.div>
            )}

            {step === 4 && (
              <motion.div
                key="step4"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.22 }}
                className="space-y-5"
              >
                <div>
                  <h3 className="font-display text-xl font-semibold text-[#1F2418]">
                    Starting Fresh or Mid-Semester?
                  </h3>
                  <p className="text-xs text-[#5C6152] mt-1">
                    If classes have already begun, enter your current Attended and Total Conducted hours per course so 75% math starts accurately.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setSyncMode('fresh')}
                    className={`p-4 rounded-2xl border text-left transition-[transform,opacity,background-color,border-color,color] cursor-pointer ${
                      syncMode === 'fresh'
                        ? 'bg-[#4F5D2F]/12 border-[#4F5D2F]'
                        : 'bg-[#F4EFE6]/65 border-[#E4DAC7] hover:border-[#8E9B6E]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[#1F2418]">Starting Fresh</p>
                    <p className="text-xs text-[#5C6152] mt-0.5">
                      Zero classes conducted yet. Log everything from today onward.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSyncMode('mid')}
                    className={`p-4 rounded-2xl border text-left transition-[transform,opacity,background-color,border-color,color] cursor-pointer ${
                      syncMode === 'mid'
                        ? 'bg-[#4F5D2F]/12 border-[#4F5D2F]'
                        : 'bg-[#F4EFE6]/65 border-[#E4DAC7] hover:border-[#8E9B6E]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[#1F2418]">Mid-Semester Sync</p>
                    <p className="text-xs text-[#5C6152] mt-0.5">
                      Input existing Attended / Total hours from your college ERP. Daily unmarked alerts start from today.
                    </p>
                  </button>
                </div>

                {syncMode === 'mid' && (
                  <div className="space-y-3">
                    <div className="p-3 rounded-xl bg-[#4F5D2F]/8 border border-[#4F5D2F]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[#1F2418]">
                          Sync Cutoff Date (Classes already in ERP before this date)
                        </p>
                        <p className="text-[11px] text-[#5C6152]">
                          Scheduled forecast & unmarked alerts resume from this date onward.
                        </p>
                      </div>
                      <input
                        type="date"
                        value={syncDate}
                        onChange={(e) => setSyncDate(e.target.value)}
                        className="px-3 py-1.5 rounded-lg bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num shrink-0"
                      />
                    </div>
                    <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                    {subjects.map((sub) => {
                      const pct =
                        sub.initialTotal > 0
                          ? ((sub.initialAttended / sub.initialTotal) * 100).toFixed(1)
                          : '—';
                      return (
                        <div
                          key={sub.id}
                          className="p-3 rounded-xl bg-[#F4EFE6]/75 border border-[#E4DAC7] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-sm font-semibold text-[#1F2418]">
                              {sub.name}{' '}
                              <span className="font-mono-num text-xs text-[#5C6152]">
                                ({sub.code})
                              </span>
                            </p>
                            <p className="text-[11px] text-[#5C6152]">
                              Session weight: {sub.weight}h · Current:{' '}
                              <span className="font-mono-num font-semibold text-[#3A4620]">
                                {pct}
                                {pct !== '—' ? '%' : ''}
                              </span>
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <div>
                              <label className="block text-[10px] text-[#5C6152]">Attended (h)</label>
                              <input
                                type="number"
                                min={0}
                                value={sub.initialAttended}
                                onChange={(e) =>
                                  handleUpdateInitialHours(sub.id, 'initialAttended', e.target.value)
                                }
                                className="w-20 px-2.5 py-1.5 rounded-lg bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num"
                              />
                            </div>
                            <span className="text-[#5C6152] mt-4">/</span>
                            <div>
                              <label className="block text-[10px] text-[#5C6152]">Total (h)</label>
                              <input
                                type="number"
                                min={0}
                                value={sub.initialTotal}
                                onChange={(e) =>
                                  handleUpdateInitialHours(sub.id, 'initialTotal', e.target.value)
                                }
                                className="w-20 px-2.5 py-1.5 rounded-lg bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Footer Navigation */}
          <div className="sticky bottom-2 z-20 sm:static mt-6 sm:mt-7 px-3 py-2.5 sm:px-0 sm:py-0 sm:pt-5 rounded-2xl sm:rounded-none border border-white/75 sm:border-0 sm:border-t sm:border-[#E4DAC7] bg-[#FAF7F0]/92 sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none shadow-lg sm:shadow-none flex items-center justify-between gap-3">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl border border-[#E4DAC7] bg-[#FAF7F0] text-xs font-semibold text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            ) : (
              <div />
            )}

            {step < 4 ? (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#4F5D2F] text-[#FAF7F0] text-xs sm:text-sm font-semibold hover:bg-[#3A4620] shadow-sm cursor-pointer"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onClick={handleLaunchTracker}
                className="inline-flex items-center gap-2 px-6 py-3 min-h-[46px] rounded-xl bg-[#4F5D2F] text-[#FAF7F0] text-sm font-semibold hover:bg-[#3A4620] shadow-md cursor-pointer"
              >
                <span>Generate My Tracker</span>
                <ArrowRight className="w-4 h-4" />
              </motion.button>
            )}
          </div>
        </motion.div>
      </div>

      <FooterBadge className="pb-[max(1.25rem,env(safe-area-inset-bottom))]" />

      <AnimatePresence>
        {showPdfDetector && (
          <Suspense fallback={null}>
            <PdfTimetableDetectorModal
              onClose={() => setShowPdfDetector(false)}
              onApplyDetected={(detected) => {
                setSubjects(detected.subjects);
                if (detected.timeSlots?.length > 0) setTimeSlots(detected.timeSlots);
                setTimetable(detected.timetable);
                if (Array.isArray(detected.holidays)) {
                  setHolidays(detected.holidays);
                }
                if (detected.dayOverrides && typeof detected.dayOverrides === 'object') {
                  setDayOverrides(detected.dayOverrides);
                }
                if (Array.isArray(detected.calendarEvents)) {
                  setCalendarEvents(detected.calendarEvents);
                }
                if (detected.semesterDates?.semesterStart || detected.semesterDates?.semesterEnd) {
                  setProfile((p) => ({
                    ...p,
                    semesterStart: detected.semesterDates.semesterStart || p.semesterStart,
                    semesterEnd: detected.semesterDates.semesterEnd || p.semesterEnd,
                  }));
                }
                setFormError('');
                setStep(3);
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>
    </div>
  );
}
