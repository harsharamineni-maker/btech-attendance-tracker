import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Download,
  Upload,
  Plus,
  Trash2,
  Lock,
  Unlock,
  Calendar as CalendarIcon,
  RotateCcw,
  ShieldCheck,
  LogOut,
  Cloud,
  Palmtree,
  Gauge,
  Sparkles,
  FileUp,
  UserCheck,
  Sun,
  Moon,
  Monitor,
  Smartphone,
} from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import WeeklyTimetableBuilder from '../timetable/WeeklyTimetableBuilder';
import { useTheme } from '../../context/ThemeContext';
import { usePwaInstall } from '../../hooks/usePwaInstall';
const PdfTimetableDetectorModal = lazy(() =>
  import('../timetable/PdfTimetableDetectorModal')
);
import {
  DAYS_MON_SAT,
  formatPrettyDate,
  getDayShort,
  getTodayLocal,
} from '../../utils/dateUtils';
import { validateImportedState } from '../../utils/storage';
import { useMascot } from '../../context/MascotContext';
import {
  buildVnitSchedule,
  getBatchOptionsForBranch,
  getBranchMeta,
  VNIT_S2027_BRANCHES,
} from '../../data/vnitS2027Preset';

export default function SettingsPanel({
  state,
  user = null,
  syncStatus = 'idle',
  reducedGlass = false,
  onToggleReducedGlass = null,
  onUpdateState,
  onLoadDemo,
  onResetOnboarding,
  onSignOut,
  onShowToast,
  onTestReminder,
  onReplayTour = null,
}) {
  const fileInputRef = useRef(null);
  const mascotCtx = useMascot();
  const themeCtx = useTheme();
  const { canPromptInstall, isStandalone, isIos, promptInstall } = usePwaInstall();

  const [spName, setSpName] = useState(
    () => state.studentProfile?.name || state.profile?.studentName || user?.displayName || ''
  );
  const [spBranch, setSpBranch] = useState(
    () => state.studentProfile?.branch || state.profile?.branch || ''
  );
  const [spYear, setSpYear] = useState(() => state.studentProfile?.year || '');
  const [spCollege, setSpCollege] = useState(() => state.studentProfile?.college || '');

  const isVnitFirstYearUser =
    state.studentProfile?.isVnitS2027 ||
    (spCollege.trim() === 'VNIT Nagpur' && spYear.trim() === '1st Year');
  const [vnitEditBranch, setVnitEditBranch] = useState(() =>
    getBranchMeta(state.studentProfile?.branch) ? state.studentProfile.branch : 'CSE'
  );
  const [vnitEditBatch, setVnitEditBatch] = useState(
    () => Number(state.studentProfile?.batch) || 1
  );
  const [vnitEditElective, setVnitEditElective] = useState(
    () => state.studentProfile?.electiveName || ''
  );
  const [vnitConfirmSwitch, setVnitConfirmSwitch] = useState(false);

  useEffect(() => {
    setSpName(
      state.studentProfile?.name || state.profile?.studentName || user?.displayName || ''
    );
    setSpBranch(state.studentProfile?.branch || state.profile?.branch || '');
    setSpYear(state.studentProfile?.year || '');
    setSpCollege(state.studentProfile?.college || '');
    if (getBranchMeta(state.studentProfile?.branch)) {
      setVnitEditBranch(state.studentProfile.branch);
    }
    if (state.studentProfile?.batch) {
      setVnitEditBatch(Number(state.studentProfile.batch) || 1);
    }
    setVnitEditElective(state.studentProfile?.electiveName || '');
  }, [
    state.studentProfile?.name,
    state.studentProfile?.branch,
    state.studentProfile?.year,
    state.studentProfile?.college,
    state.studentProfile?.batch,
    state.studentProfile?.electiveName,
    state.profile?.studentName,
    state.profile?.branch,
    user?.displayName,
  ]);

  const handleSaveStudentProfile = (e) => {
    e.preventDefault();
    const cleanName = spName.trim();
    const cleanBranch = spBranch.trim();
    const cleanYear = spYear.trim();
    const cleanCollege = spCollege.trim();
    onUpdateState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        studentName: cleanName || prev.profile.studentName,
        branch: cleanBranch || prev.profile.branch,
      },
      studentProfile: {
        ...(prev.studentProfile || {}),
        name: cleanName,
        branch: cleanBranch,
        year: cleanYear,
        college: cleanCollege,
        completed: Boolean(
          prev.studentProfile?.completed ||
            (cleanName && cleanBranch && cleanYear && cleanCollege)
        ),
      },
    }));
    onShowToast?.('Student profile saved!');
  };

  const handleApplyVnitBranchBatchSwitch = () => {
    try {
      const nextPreset = buildVnitSchedule({
        branch: vnitEditBranch,
        batchNumber: vnitEditBatch,
        electiveName: vnitEditElective,
      });
      onUpdateState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...nextPreset.profilePatch,
          studentName: prev.studentProfile?.name || prev.profile.studentName,
          onboardingCompleted: true,
        },
        studentProfile: {
          ...(prev.studentProfile || {}),
          college: 'VNIT Nagpur',
          year: '1st Year',
          branch: vnitEditBranch,
          section: nextPreset.meta.section,
          batch: nextPreset.meta.batchNumber,
          isVnitS2027: true,
          electiveName: vnitEditElective.trim(),
          completed: true,
        },
        subjects: nextPreset.subjects,
        timeSlots: nextPreset.timeSlots,
        timetable: nextPreset.timetable,
        holidays: nextPreset.holidays,
        dayOverrides: nextPreset.dayOverrides,
        calendarEvents: nextPreset.calendarEvents,
      }));
      setSpBranch(vnitEditBranch);
      setVnitConfirmSwitch(false);
      onShowToast?.(
        `Switched to ${vnitEditBranch} · ${nextPreset.meta.batchLabel} timetable!`
      );
    } catch (err) {
      onShowToast?.(err?.message || 'Could not switch VNIT batch.', 'error');
    }
  };
  const [newSubName, setNewSubName] = useState('');
  const [newSubCode, setNewSubCode] = useState('');
  const [newSubType, setNewSubType] = useState('Lecture');
  const [newSubWeight, setNewSubWeight] = useState(1);
  const [showPdfDetector, setShowPdfDetector] = useState(false);

  useEffect(() => {
    if (!showPdfDetector || !mascotCtx?.registerBusyOverlay) return undefined;
    mascotCtx.registerBusyOverlay(true);
    return () => mascotCtx.registerBusyOverlay(false);
  }, [showPdfDetector, mascotCtx]);
  const [holidayLabel, setHolidayLabel] = useState('');
  const [holidayStart, setHolidayStart] = useState(
    state.profile?.semesterStart || getTodayLocal()
  );
  const [holidayEnd, setHolidayEnd] = useState(
    state.profile?.semesterStart || getTodayLocal()
  );
  const [ovrDate, setOvrDate] = useState(
    state.profile?.semesterStart || getTodayLocal()
  );
  const [ovrFollowDay, setOvrFollowDay] = useState('Tue');
  const [ovrLabel, setOvrLabel] = useState('');

  const permissionStatus =
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported';

  const updateProfile = (patch) => {
    onUpdateState((prev) => ({
      ...prev,
      profile: { ...prev.profile, ...patch },
    }));
  };

  const handleToggleNotifications = async () => {
    if (state.notifications.enabled) {
      onUpdateState((prev) => ({
        ...prev,
        notifications: { ...prev.notifications, enabled: false },
      }));
      onShowToast('Daily reminder paused.');
      return;
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      let perm = Notification.permission;
      if (perm === 'default') {
        try {
          perm = await Notification.requestPermission();
        } catch {
          perm = 'denied';
        }
      }
      onUpdateState((prev) => ({
        ...prev,
        notifications: { ...prev.notifications, enabled: true },
      }));
      if (perm === 'granted') {
        onShowToast('Browser notifications enabled!');
      } else {
        onShowToast('Reminder saved (in-app mode; browser notifications blocked).');
      }
    } else {
      onUpdateState((prev) => ({
        ...prev,
        notifications: { ...prev.notifications, enabled: true },
      }));
      onShowToast('In-app daily reminder enabled.');
    }
  };

  const handleAddSubject = (e) => {
    e.preventDefault();
    if (!newSubName.trim()) return;
    const sub = {
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: newSubName.trim(),
      code:
        newSubCode.trim().toUpperCase() || `CS${200 + state.subjects.length + 1}`,
      type: newSubType,
      weight: Math.max(1, Number(newSubWeight) || 1),
      initialAttended: 0,
      initialTotal: 0,
    };
    onUpdateState((prev) => ({
      ...prev,
      subjects: [...prev.subjects, sub],
    }));
    setNewSubName('');
    setNewSubCode('');
    setNewSubType('Lecture');
    setNewSubWeight(1);
    onShowToast(`Added ${sub.name}`);
  };

  const handleDeleteSubject = (subId) => {
    onUpdateState((prev) => {
      const nextTimetable = {};
      Object.keys(prev.timetable).forEach((day) => {
        nextTimetable[day] = (prev.timetable[day] || []).filter(
          (e) => e.subjectId !== subId
        );
      });
      return {
        ...prev,
        subjects: prev.subjects.filter((s) => s.id !== subId),
        timetable: nextTimetable,
      };
    });
    onShowToast('Course removed from tracker.');
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `btech-attendance-backup-${toLocalISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('JSON backup downloaded.');
  };

  const handleImportJson = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validated = validateImportedState(parsed);
      onUpdateState(validated);
      onShowToast('Backup imported successfully!');
    } catch (err) {
      onShowToast(err.message || 'Invalid JSON backup file.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Profile & Attendance Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#1F2418]">
            Semester & Per-Subject 75% Rules
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#3A4620] mb-1">
                Student Name
              </label>
              <input
                type="text"
                value={state.profile.studentName}
                onChange={(e) => updateProfile({ studentName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3A4620] mb-1">
                Branch / Semester
              </label>
              <input
                type="text"
                value={state.profile.branch}
                onChange={(e) => updateProfile({ branch: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3A4620] mb-1">
                Semester Start
              </label>
              <input
                type="date"
                value={state.profile.semesterStart}
                onChange={(e) => updateProfile({ semesterStart: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3A4620] mb-1">
                Semester End
              </label>
              <input
                type="date"
                value={state.profile.semesterEnd}
                onChange={(e) => updateProfile({ semesterEnd: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-sm font-mono-num"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#3A4620] mb-1">
                Mid-Semester Sync / Tracking Start Date
              </label>
              <input
                type="date"
                value={state.profile.trackingStartDate || state.profile.semesterStart}
                onChange={(e) => updateProfile({ trackingStartDate: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-sm font-mono-num"
              />
              <p className="text-[11px] text-[#5C6152] mt-1">
                Set to Semester Start when starting fresh. If using Mid-Semester Sync, unmarked alerts & scheduled forecast begin from this date.
              </p>
            </div>
          </div>

          {/* Per-Subject 75% Rule Lock */}
          <div className="p-3.5 rounded-2xl bg-[#F4EFE6]/85 border border-[#E4DAC7] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {state.profile.overrideTarget ? (
                <Unlock className="w-4 h-4 text-[#C98A2E]" />
              ) : (
                <Lock className="w-4 h-4 text-[#4F5D2F]" />
              )}
              <div>
                <p className="text-xs font-semibold text-[#1F2418]">
                  Minimum Required Attendance (Per Subject):{' '}
                  <span className="font-mono-num">{state.profile.targetPercentage}%</span>
                </p>
                <p className="text-[11px] text-[#5C6152]">
                  Every course must individually remain at or above {state.profile.targetPercentage}%.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {state.profile.overrideTarget && (
                <input
                  type="number"
                  min={50}
                  max={95}
                  value={state.profile.targetPercentage}
                  onChange={(e) =>
                    updateProfile({
                      targetPercentage: Math.min(95, Math.max(50, Number(e.target.value) || 75)),
                    })
                  }
                  className="w-16 px-2 py-1 rounded-lg bg-[#FAF7F0] border border-[#4F5D2F] text-xs font-mono-num text-center"
                />
              )}
              <button
                type="button"
                onClick={() =>
                  updateProfile({
                    overrideTarget: !state.profile.overrideTarget,
                    targetPercentage: state.profile.overrideTarget
                      ? 75
                      : state.profile.targetPercentage,
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-semibold text-[#3A4620] cursor-pointer"
              >
                {state.profile.overrideTarget ? 'Lock 75%' : 'Override'}
              </button>
            </div>
          </div>

          {/* OD / Medical Leave Rule */}
          <div className="p-3.5 rounded-2xl bg-[#F4EFE6]/85 border border-[#E4DAC7] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#C98A2E]" />
              <div>
                <p className="text-xs font-semibold text-[#1F2418]">
                  Duty / Medical Leave (OD) Handling
                </p>
                <p className="text-[11px] text-[#5C6152]">
                  {state.profile.odCountsAsPresent
                    ? 'Counted as Present (+Attended & +Total)'
                    : 'Excluded from Total (like Cancelled)'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                updateProfile({ odCountsAsPresent: !state.profile.odCountsAsPresent })
              }
              className="px-3 py-1.5 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-semibold text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer shrink-0"
            >
              {state.profile.odCountsAsPresent ? 'Count as Present' : 'Exclude'}
            </button>
          </div>
        </section>

        {/* Account, Profile, Reminders & Backup */}
        <div className="space-y-5">
          {/* Editable Student Profile Card */}
          <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-[#4F5D2F]" />
                <h2 className="font-display text-xl font-semibold text-[#1F2418]">
                  Student Profile
                </h2>
              </div>
              {spYear && (
                <span className="font-mono-num text-[11px] px-2.5 py-0.5 rounded-full bg-[#F4EFE6] border border-[#E4DAC7] text-[#3A4620]">
                  {spYear}
                </span>
              )}
            </div>

            <form onSubmit={handleSaveStudentProfile} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#3A4620] mb-1">
                    Name
                  </label>
                  <input
                    type="text"
                    value={spName}
                    onChange={(e) => setSpName(e.target.value)}
                    placeholder="Your name or nickname"
                    className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-sm text-[#1F2418]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3A4620] mb-1">
                    Branch
                  </label>
                  <input
                    type="text"
                    value={spBranch}
                    onChange={(e) => setSpBranch(e.target.value)}
                    placeholder="e.g., CSE, ECE, AI & ML"
                    className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-sm text-[#1F2418]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3A4620] mb-1">
                    Year
                  </label>
                  <select
                    value={spYear}
                    onChange={(e) => setSpYear(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-sm text-[#1F2418]"
                  >
                    <option value="">Select Year</option>
                    <option value="1st Year">1st Year</option>
                    <option value="2nd Year">2nd Year</option>
                    <option value="3rd Year">3rd Year</option>
                    <option value="4th Year">4th Year</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3A4620] mb-1">
                    College
                  </label>
                  <input
                    type="text"
                    value={spCollege}
                    onChange={(e) => setSpCollege(e.target.value)}
                    placeholder="College name"
                    className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-sm text-[#1F2418]"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="glass-jewel-olive min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold cursor-pointer active:scale-[0.97] transition-transform"
                >
                  Save Profile
                </button>
              </div>
            </form>

            {isVnitFirstYearUser && (
              <div className="pt-4 border-t border-[#E4DAC7]/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#1F2418]">
                      VNIT 1st-Year (S2027) Branch & Paired Batch
                    </p>
                    <p className="text-[11px] text-[#5C6152]">
                      Switch your Branch or P/T Batch anytime; updates subjects & weekly timetable cleanly.
                    </p>
                  </div>
                  {state.studentProfile?.section && state.studentProfile?.batch && (
                    <span className="font-mono-num text-[11px] px-2.5 py-0.5 rounded-full bg-[#4F5D2F]/12 text-[#3A4620]">
                      {state.studentProfile.branch} · {state.studentProfile.section} · P
                      {state.studentProfile.batch}/T{state.studentProfile.batch}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#3A4620] mb-1">
                      VNIT Branch
                    </label>
                    <select
                      value={vnitEditBranch}
                      onChange={(e) => {
                        const nextBranch = e.target.value;
                        setVnitEditBranch(nextBranch);
                        const meta = getBranchMeta(nextBranch);
                        if (meta && vnitEditBatch > meta.batchCount) {
                          setVnitEditBatch(1);
                        }
                        setVnitConfirmSwitch(false);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-xs font-medium text-[#1F2418]"
                    >
                      {VNIT_S2027_BRANCHES.map((b) => (
                        <option key={b.code} value={b.code}>
                          {b.code} — {b.fullName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#3A4620] mb-1">
                      Paired Batch
                    </label>
                    <select
                      value={vnitEditBatch}
                      onChange={(e) => {
                        setVnitEditBatch(Number(e.target.value) || 1);
                        setVnitConfirmSwitch(false);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-xs font-medium text-[#1F2418]"
                    >
                      {getBatchOptionsForBranch(vnitEditBranch).map((opt) => (
                        <option key={opt.batch} value={opt.batch}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {getBranchMeta(vnitEditBranch)?.hasElective && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#3A4620] mb-1">
                      Institute Elective Name (optional)
                    </label>
                    <input
                      type="text"
                      value={vnitEditElective}
                      onChange={(e) => {
                        setVnitEditElective(e.target.value);
                        setVnitConfirmSwitch(false);
                      }}
                      placeholder="Leave blank for IE-XXX"
                      className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-xs text-[#1F2418]"
                    />
                  </div>
                )}

                {!vnitConfirmSwitch ? (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setVnitConfirmSwitch(true)}
                      className="glass-liquid-pill min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer"
                    >
                      Switch Branch / Batch…
                    </button>
                  </div>
                ) : (
                  <div className="p-3 rounded-2xl bg-[#C98A2E]/12 border border-[#C98A2E]/35 space-y-2.5">
                    <p className="text-xs text-[#7A5114]">
                      Update your timetable & subjects to{' '}
                      <strong>
                        {vnitEditBranch} · Batch {vnitEditBatch}
                      </strong>
                      ? Existing daily attendance logs stay untouched, while new batch subjects replace old preset courses.
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setVnitConfirmSwitch(false)}
                        className="px-3 py-1.5 rounded-full text-xs font-semibold text-[#5C6152] hover:text-[#1F2418] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleApplyVnitBranchBatchSwitch}
                        className="glass-jewel-olive px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                      >
                        Confirm Switch
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Account & Cloud Sync */}
          <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud className="w-5 h-5 text-[#4F5D2F]" />
                <h2 className="font-display text-xl font-semibold text-[#1F2418]">
                  Account & Cloud Sync
                </h2>
              </div>
              <span className="font-mono-num text-[11px] px-2.5 py-0.5 rounded-full bg-[#F4EFE6] border border-[#E4DAC7] text-[#3A4620]">
                {user
                  ? syncStatus === 'syncing'
                    ? 'Saving to Cloud…'
                    : syncStatus === 'offline'
                    ? 'Offline Cache'
                    : 'Cloud Synced'
                  : 'Local Mode'}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#F4EFE6]/80 border border-[#E4DAC7]">
              <div className="flex items-center gap-3 min-w-0">
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    className="w-9 h-9 rounded-full object-cover border border-[#E4DAC7] shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold flex items-center justify-center shrink-0">
                    {(user?.displayName || state.profile.studentName || 'ST')
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1F2418] truncate">
                    {user?.displayName || state.profile.studentName || 'Student Account'}
                  </p>
                  <p className="text-[11px] text-[#5C6152] truncate">
                    {user?.email || 'Offline browser storage only'}
                  </p>
                </div>
              </div>

              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#FAF7F0] border border-[#B8543B]/35 text-xs font-semibold text-[#8E3B27] hover:bg-[#B8543B]/10 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </section>

          {/* Reminders Panel */}
          <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-[#4F5D2F]" />
                <h2 className="font-display text-xl font-semibold text-[#1F2418]">
                  Smart Reminders
                </h2>
              </div>
              <span className="font-mono-num text-[11px] px-2.5 py-0.5 rounded-full bg-[#F4EFE6] border border-[#E4DAC7] text-[#5C6152]">
                Permission: {permissionStatus}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#F4EFE6]/80 border border-[#E4DAC7]">
              <div>
                <p className="text-xs font-semibold text-[#1F2418]">Daily Check-In Reminder</p>
                <p className="text-[11px] text-[#5C6152]">
                  Prompts you to log today’s classes before bedtime.
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleNotifications}
                className={`px-4 py-2 min-h-[44px] rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  state.notifications.enabled
                    ? 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620]'
                    : 'bg-[#FAF7F0] text-[#3A4620] border-[#E4DAC7]'
                }`}
              >
                {state.notifications.enabled ? 'Enabled' : 'Enable Reminder'}
              </button>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#3A4620] mb-1">
                  Reminder Time
                </label>
                <input
                  type="time"
                  value={state.notifications.reminderTime}
                  onChange={(e) =>
                    onUpdateState((prev) => ({
                      ...prev,
                      notifications: { ...prev.notifications, reminderTime: e.target.value },
                    }))
                  }
                  className="px-3 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] text-sm font-mono-num"
                />
              </div>

              <button
                type="button"
                onClick={onTestReminder}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FAF7F0] border border-[#4F5D2F]/40 text-xs font-semibold text-[#3A4620] hover:bg-[#4F5D2F]/10 cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5 text-[#4F5D2F]" />
                <span>Test Reminder</span>
              </button>
            </div>
          </section>

          {/* JSON Export / Import Backup */}
          <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-xl font-semibold text-[#1F2418]">
              Backup & Workspace Actions
            </h2>
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleExportJson}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON Backup</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-semibold text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import JSON Backup</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportJson}
                className="hidden"
              />

              <button
                type="button"
                onClick={onLoadDemo}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-[#F4EFE6] border border-[#E4DAC7] text-xs font-semibold text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer"
              >
                <CalendarIcon className="w-3.5 h-3.5 text-[#4F5D2F]" />
                <span>Load Demo Schedule</span>
              </button>

              <button
                type="button"
                onClick={onResetOnboarding}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-[#B8543B]/10 border border-[#B8543B]/30 text-xs font-semibold text-[#8E3B27] hover:bg-[#B8543B]/20 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset & Re-run Onboarding</span>
              </button>

              {onReplayTour && (
                <button
                  type="button"
                  onClick={onReplayTour}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-[#4F5D2F]/12 border border-[#4F5D2F]/35 text-xs font-semibold text-[#3A4620] hover:bg-[#4F5D2F]/20 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#4F5D2F]" />
                  <span>Replay Interactive Tour</span>
                </button>
              )}
            </div>
          </section>

          {/* Mascot Companion Mode & Bond Card */}
          {mascotCtx && (
            <section
              data-tour="settings-mascot-card"
              className="editorial-card rounded-3xl p-5 sm:p-6 space-y-3.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="glass-liquid-pill p-1.5 rounded-xl shrink-0">
                    <img
                      src={mascotCtx.ambientPose || '/mascot/smile.png'}
                      alt="Anime guide"
                      className="w-7 h-7 object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-semibold text-[#171C11]">
                        Mascot Companion
                      </h2>
                      <span className="font-mono-num text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#C76B7E]/15 text-[#9A4256] border border-[#C76B7E]/30">
                        Lvl {mascotCtx.bondInfo.level} · {mascotCtx.bondInfo.title} · {mascotCtx.bondInfo.xp} XP
                      </span>
                    </div>
                    <p className="text-xs text-[#434A3B] mt-0.5">
                      Show your interactive companion across tabs with live attendance reactions and daily secrets.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => mascotCtx.setCompanionMode('flirty')}
                    className={`px-3 py-2 min-h-[40px] rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                      mascotCtx.companionMode === 'flirty'
                        ? 'glass-jewel-olive'
                        : 'glass-liquid-pill text-[#2E3B18]'
                    }`}
                  >
                    Active Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => mascotCtx.setCompanionMode('quiet')}
                    className={`px-3 py-2 min-h-[40px] rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                      mascotCtx.companionMode === 'quiet'
                        ? 'glass-jewel-olive'
                        : 'glass-liquid-pill text-[#434A3C]'
                    }`}
                  >
                    Quiet Mode
                  </button>
                  {onReplayTour && (
                    <button
                      type="button"
                      onClick={onReplayTour}
                      className="px-3 py-2 min-h-[40px] rounded-full text-xs font-semibold glass-liquid-pill text-[#3A4620] hover:border-[#3F4F24]/55 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#3F4F24]" />
                      <span>Replay Tour</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Campus Companion Switcher (preserves Bond Level, XP, Streaks & Daily Secrets) */}
              <div className="pt-2 border-t border-[#E4DAC7]/70 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#3F4F24]">
                    Campus Companion
                  </p>
                  <span className="text-[11px] text-[#5C6152]">
                    Switching keeps your Bond Level, Streak & Secrets intact
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    {
                      id: 'girl',
                      title: 'Playful Classmate',
                      quote: "Guarding your 75%—just don't make me wait~",
                      img: '/mascot/wave.png',
                    },
                    {
                      id: 'boy',
                      title: 'Back-Row Partner',
                      quote: "Saved you a seat—let's keep 75% safe & skip smart~",
                      img: '/mascot/boy/wave.png',
                    },
                  ].map((option) => {
                    const isCurrent = (mascotCtx.companionId || 'girl') === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() =>
                          mascotCtx.switchCompanion(option.id, {
                            markSeen: true,
                            welcomeBubble: true,
                          })
                        }
                        className={`flex items-center gap-3 p-3 rounded-2xl border-2 text-left transition-all cursor-pointer active:scale-[0.985] ${
                          isCurrent
                            ? 'border-[#3F4F24] bg-[#3F4F24]/8 shadow-xs'
                            : 'glass-liquid-pill border-transparent hover:border-[#3F4F24]/35'
                        }`}
                      >
                        <img
                          src={option.img}
                          alt={option.title}
                          className="w-12 h-12 object-contain shrink-0 select-none"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#171C11] truncate">
                              {option.title}
                            </span>
                            {isCurrent && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#3F4F24] text-[#FCF9F2] shrink-0">
                                Active
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#434A3B] leading-snug mt-0.5">
                            {option.quote}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* Appearance (Light / Dark / System) */}
          {themeCtx && (
            <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#171C11]">
                    Appearance
                  </h2>
                  <p className="text-xs text-[#434A3B] mt-0.5">
                    Switch between Warm Beige editorial light and Dark Moss & Olive.
                  </p>
                </div>
                <div className="glass-liquid-inset p-1 rounded-full inline-flex items-center gap-1">
                  {[
                    { id: 'light', label: 'Light', icon: Sun },
                    { id: 'dark', label: 'Dark', icon: Moon },
                    { id: 'system', label: 'System', icon: Monitor },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = themeCtx.themeMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const prevResolved = themeCtx.resolvedTheme;
                          themeCtx.setThemeMode(opt.id);
                          const nextResolved =
                            opt.id === 'system'
                              ? window.matchMedia?.('(prefers-color-scheme: dark)').matches
                                ? 'dark'
                                : 'light'
                              : opt.id;
                          if (nextResolved !== prevResolved) {
                            mascotCtx?.notifyThemeChange?.(nextResolved);
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-full text-xs font-semibold transition-all cursor-pointer ${
                          active
                            ? 'glass-jewel-olive'
                            : 'text-[#3A4620] hover:text-[#161A11]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* Install Bunkly PWA Card (hidden automatically in standalone/APK) */}
          {!isStandalone && (canPromptInstall || isIos) && (
            <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="glass-liquid-pill p-2 rounded-xl text-[#3F5023] shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[#171C11]">
                      Install Bunkly (Works Offline)
                    </h2>
                    <p className="text-xs text-[#434A3B] mt-0.5">
                      {canPromptInstall
                        ? 'Install Bunkly on your device for instant launch and full offline attendance logging.'
                        : 'Tap Share → Add to Home Screen in Safari to install Bunkly for offline access.'}
                    </p>
                  </div>
                </div>
                {canPromptInstall && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await promptInstall();
                      if (res?.outcome === 'accepted') {
                        onShowToast?.('Bunkly installed! Ready for offline use.');
                      }
                    }}
                    className="glass-jewel-olive px-4 py-2 min-h-[42px] rounded-full text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Install App
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Visual Performance / Reduced Glass Toggle */}
          {onToggleReducedGlass && (
            <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="glass-liquid-pill p-2 rounded-xl text-[#3F5023] shrink-0">
                    <Gauge className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[#171C11]">
                      Performance / Reduced Glass
                    </h2>
                    <p className="text-xs text-[#434A3B] mt-0.5">
                      Replaces backdrop blur with lightweight solid-tinted cream surfaces for older devices or battery saver mode.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={reducedGlass}
                  onClick={onToggleReducedGlass}
                  className={`px-3.5 py-2 min-h-[44px] rounded-full text-xs font-semibold border transition-all cursor-pointer shrink-0 ${
                    reducedGlass
                      ? 'bg-gradient-to-br from-[#5B6B38] to-[#3A4620] text-[#FAF7F0] border-[#3A4620]'
                      : 'glass-liquid-pill text-[#2E3B18]'
                  }`}
                >
                  {reducedGlass ? 'Reduced Glass ON' : 'Liquid Glass'}
                </button>
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Holidays & Non-Teaching Breaks */}
      <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palmtree className="w-5 h-5 text-[#4F5D2F]" />
            <div>
              <h2 className="font-display text-xl font-semibold text-[#1F2418]">
                Holidays & Non-Teaching Breaks
              </h2>
              <p className="text-xs text-[#5C6152]">
                Single holidays or exam-week ranges added here are automatically excluded from Remaining, Unmarked, and Total Semester counts.
              </p>
            </div>
          </div>
          <span className="font-mono-num text-xs text-[#5C6152]">
            {(state.holidays || []).length} configured
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!holidayStart) return;
            const start = holidayStart;
            const end = holidayEnd && holidayEnd >= holidayStart ? holidayEnd : holidayStart;
            const label = holidayLabel.trim() || (start === end ? 'College Holiday' : 'Exam / Academic Break');
            onUpdateState((prev) => ({
              ...prev,
              holidays: [
                ...(prev.holidays || []),
                {
                  id: `hol_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  label,
                  startDate: start,
                  endDate: end,
                },
              ],
            }));
            setHolidayLabel('');
            onShowToast(`Added "${label}" to holidays.`);
          }}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-3.5 rounded-2xl bg-[#F4EFE6]/80 border border-[#E4DAC7]"
        >
          <div className="sm:col-span-5">
            <label className="block sm:hidden text-[11px] font-semibold text-[#3A4620] mb-1">
              Holiday / Break Label
            </label>
            <input
              type="text"
              placeholder="Label (e.g., Republic Day or Mid-Sem Exams)"
              value={holidayLabel}
              onChange={(e) => setHolidayLabel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block sm:hidden text-[11px] font-semibold text-[#3A4620] mb-1">
              Start Date
            </label>
            <input
              type="date"
              value={holidayStart}
              onChange={(e) => {
                setHolidayStart(e.target.value);
                if (!holidayEnd || holidayEnd < e.target.value) {
                  setHolidayEnd(e.target.value);
                }
              }}
              aria-label="Holiday start date"
              className="w-full px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block sm:hidden text-[11px] font-semibold text-[#3A4620] mb-1">
              End Date
            </label>
            <input
              type="date"
              value={holidayEnd}
              min={holidayStart}
              onChange={(e) => setHolidayEnd(e.target.value)}
              aria-label="Holiday end date"
              className="w-full px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num"
            />
          </div>
          <button
            type="submit"
            className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2.5 sm:py-2 rounded-xl bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Holiday</span>
          </button>
        </form>

        {(state.holidays || []).length > 0 && (
          <div className="flex flex-wrap gap-2">
            {(state.holidays || []).map((hol) => (
              <div
                key={hol.id}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F4EFE6] border border-[#E4DAC7] text-xs"
              >
                <span className="font-semibold text-[#1F2418]">{hol.label}</span>
                <span className="font-mono-num text-[11px] text-[#5C6152]">
                  {hol.startDate === hol.endDate
                    ? formatPrettyDate(hol.startDate, true)
                    : `${formatPrettyDate(hol.startDate)} – ${formatPrettyDate(hol.endDate, true)}`}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateState((prev) => ({
                      ...prev,
                      holidays: (prev.holidays || []).filter((h) => h.id !== hol.id),
                    }))
                  }
                  className="text-[#5C6152] hover:text-[#B8543B] cursor-pointer"
                  aria-label={`Remove ${hol.label}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Working Saturdays & Day-Order Overrides */}
      <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#1F2418]">
              Working Saturdays & Day Overrides
            </h2>
            <p className="text-xs text-[#5C6152]">
              Substitute any date (e.g. a Working Saturday) to follow a specific Monday–Friday timetable across your Dashboard, Forecast, and Simulator.
            </p>
          </div>
          <span className="font-mono-num text-xs text-[#5C6152]">
            {Object.keys(state.dayOverrides || {}).length} configured
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!ovrDate) return;
            const dShort = getDayShort(ovrDate);
            const isSat = dShort === 'Sat';
            const label =
              ovrLabel.trim() || `Instruction Day (${ovrFollowDay} Timetable)`;
            onUpdateState((prev) => ({
              ...prev,
              dayOverrides: {
                ...(prev.dayOverrides || {}),
                [ovrDate]: {
                  followDay: ovrFollowDay,
                  label,
                  confidence: isSat ? 'high' : 'low',
                  reason: isSat
                    ? null
                    : `Date falls on ${dShort}, not Saturday — please verify`,
                },
              },
            }));
            setOvrLabel('');
            onShowToast(`Set ${ovrDate} to follow ${ovrFollowDay} timetable.`);
          }}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-3.5 rounded-2xl bg-[#F4EFE6]/80 border border-[#E4DAC7]"
        >
          <div className="sm:col-span-4 flex items-center gap-2">
            <input
              type="date"
              value={ovrDate}
              onChange={(e) => setOvrDate(e.target.value)}
              aria-label="Working Saturday date"
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num"
            />
            {ovrDate && (() => {
              const dShort = getDayShort(ovrDate);
              const isSat = dShort === 'Sat';
              return (
                <span
                  className={`px-2 py-1 rounded-full text-[10px] font-semibold border shrink-0 ${
                    isSat
                      ? 'bg-[#3F4F24]/12 text-[#2E3B18] border-[#3F4F24]/25'
                      : 'bg-[#B5741A]/18 text-[#872E1B] border-[#AE422B]/35'
                  }`}
                >
                  {isSat ? 'Sat' : `${dShort} · Not Sat`}
                </span>
              );
            })()}
          </div>
          <select
            value={ovrFollowDay}
            onChange={(e) => setOvrFollowDay(e.target.value)}
            aria-label="Follow weekday timetable"
            className="sm:col-span-3 px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-semibold"
          >
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((wd) => (
              <option key={wd} value={wd}>
                Follow {wd} Timetable
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Label (optional, e.g. Working Saturday)"
            value={ovrLabel}
            onChange={(e) => setOvrLabel(e.target.value)}
            className="sm:col-span-3 px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs"
          />
          <button
            type="submit"
            className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2.5 sm:py-2 rounded-xl bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Override</span>
          </button>
        </form>

        {Object.keys(state.dayOverrides || {}).length > 0 && (
          <div className="flex flex-wrap gap-2">
            {Object.entries(state.dayOverrides || {})
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([dateKey, ovr]) => {
                const dShort = getDayShort(dateKey);
                const isSat = dShort === 'Sat';
                const needsCheck =
                  !isSat || (ovr?.confidence && ovr.confidence !== 'high');
                return (
                  <div
                    key={dateKey}
                    className={`px-3 py-2 rounded-xl border text-xs space-y-0.5 ${
                      needsCheck
                        ? 'bg-[#B5741A]/12 border-[#B5741A]/45'
                        : 'bg-[#FAF7F0]/80 border-[#E4DAC7]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num font-semibold text-[#1F2418]">
                        {formatPrettyDate(dateKey, true)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          isSat
                            ? 'bg-[#3F4F24]/12 text-[#2E3B18] border-[#3F4F24]/25'
                            : 'bg-[#B5741A]/18 text-[#872E1B] border-[#AE422B]/35'
                        }`}
                      >
                        {isSat ? 'Sat' : `${dShort} · Not Sat`}
                      </span>
                      <span className="font-semibold text-[#8E5B12]">
                        Follows {ovr.followDay}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateState((prev) => {
                            const next = { ...(prev.dayOverrides || {}) };
                            delete next[dateKey];
                            return { ...prev, dayOverrides: next };
                          })
                        }
                        className="text-[#5C6152] hover:text-[#B8543B] cursor-pointer"
                        aria-label={`Remove override on ${dateKey}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {(ovr?.reason || !isSat) && (
                      <p className="text-[11px] text-[#8E5B12]">
                        {ovr?.reason || `Date falls on ${dShort}, not Saturday — please verify`}
                      </p>
                    )}
                  </div>
                );
              })}
          </div>
        )}
      </section>

      {/* Manage Courses */}
      <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#1F2418]">
          Manage Courses
        </h2>

        <form
          onSubmit={handleAddSubject}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-3.5 rounded-2xl bg-[#F4EFE6]/80 border border-[#E4DAC7]"
        >
          <input
            type="text"
            placeholder="Course Name"
            value={newSubName}
            onChange={(e) => setNewSubName(e.target.value)}
            className="sm:col-span-5 px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs"
          />
          <input
            type="text"
            placeholder="Code (e.g. CS301)"
            value={newSubCode}
            onChange={(e) => setNewSubCode(e.target.value)}
            className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num uppercase"
          />
          <select
            value={newSubType}
            onChange={(e) => {
              const t = e.target.value;
              setNewSubType(t);
              setNewSubWeight(t === 'Lab' ? 2 : 1);
            }}
            className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs"
          >
            <option value="Lecture">Lecture</option>
            <option value="Lab">Lab</option>
            <option value="Tutorial">Tutorial</option>
          </select>
          <input
            type="number"
            min={1}
            max={4}
            value={newSubWeight}
            onChange={(e) => setNewSubWeight(Math.max(1, Number(e.target.value) || 1))}
            className="sm:col-span-1 px-2.5 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-mono-num text-center"
            title="Hours per session"
          />
          <button
            type="submit"
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {state.subjects.map((sub) => (
            <div
              key={sub.id}
              className="p-3 rounded-xl bg-[#F4EFE6]/65 border border-[#E4DAC7] flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#1F2418] truncate">
                  {sub.code} · {sub.name}
                </p>
                <p className="text-[11px] text-[#5C6152]">
                  {sub.type} ({sub.weight}h)
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteSubject(sub.id)}
                className="p-1.5 rounded-lg text-[#5C6152] hover:text-[#B8543B] cursor-pointer"
                title="Delete course"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Edit Weekly Timetable */}
      <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="font-display text-xl font-semibold text-[#1F2418]">
            Edit Weekly Timetable
          </h2>
          <div
            data-tour="settings-tour-replay"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              onClick={() => setShowPdfDetector(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#4F5D2F]/12 border border-[#4F5D2F]/35 text-xs font-semibold text-[#3A4620] hover:bg-[#4F5D2F]/20 cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5 text-[#4F5D2F]" />
              <span>AI Import</span>
            </button>
            {onReplayTour && (
              <button
                type="button"
                onClick={onReplayTour}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Replay Interactive Tour</span>
              </button>
            )}
          </div>
        </div>
        <WeeklyTimetableBuilder
          subjects={state.subjects}
          timeSlots={state.timeSlots}
          timetable={state.timetable}
          onChangeTimetable={(nextTimetable) =>
            onUpdateState((prev) => ({ ...prev, timetable: nextTimetable }))
          }
          onChangeTimeSlots={(nextSlots) =>
            onUpdateState((prev) => ({ ...prev, timeSlots: nextSlots }))
          }
          onOpenPdfDetector={() => setShowPdfDetector(true)}
        />
      </section>

      <AnimatePresence>
        {showPdfDetector && (
          <Suspense fallback={null}>
            <PdfTimetableDetectorModal
              onClose={() => setShowPdfDetector(false)}
              onApplyDetected={(detected) => {
                onUpdateState((prev) => {
                  const existingByKey = new Map(
                    prev.subjects.map((s) => [
                      `${s.code.trim().toUpperCase()}::${s.type || 'Lecture'}`,
                      s,
                    ])
                  );
                  const idRemap = {};
                  const mergedSubjects = [...prev.subjects];

                  detected.subjects.forEach((detSub) => {
                    const subKey = `${detSub.code.trim().toUpperCase()}::${detSub.type || 'Lecture'}`;
                    const existing = existingByKey.get(subKey);
                    if (existing) {
                      idRemap[detSub.id] = existing.id;
                    } else {
                      idRemap[detSub.id] = detSub.id;
                      mergedSubjects.push(detSub);
                    }
                  });

                  const remappedTimetable = {};
                  DAYS_MON_SAT.forEach((day) => {
                    remappedTimetable[day] = (detected.timetable[day] || []).map((entry) => ({
                      ...entry,
                      subjectId: idRemap[entry.subjectId] || entry.subjectId,
                    }));
                  });

                  return {
                    ...prev,
                    profile: detected.semesterDates
                      ? {
                          ...prev.profile,
                          semesterStart:
                            detected.semesterDates.semesterStart || prev.profile.semesterStart,
                          semesterEnd:
                            detected.semesterDates.semesterEnd || prev.profile.semesterEnd,
                        }
                      : prev.profile,
                    holidays:
                      Array.isArray(detected.holidays) && detected.holidays.length > 0
                        ? detected.holidays
                        : prev.holidays,
                    dayOverrides:
                      detected.dayOverrides &&
                      Object.keys(detected.dayOverrides).length > 0
                        ? { ...(prev.dayOverrides || {}), ...detected.dayOverrides }
                        : prev.dayOverrides,
                    calendarEvents:
                      Array.isArray(detected.calendarEvents) && detected.calendarEvents.length > 0
                        ? detected.calendarEvents
                        : prev.calendarEvents,
                    subjects: mergedSubjects,
                    timeSlots:
                      detected.timeSlots?.length > 0 ? detected.timeSlots : prev.timeSlots,
                    timetable: remappedTimetable,
                  };
                });
                onShowToast(
                  `Imported ${detected.subjects.length} courses & schedule!`
                );
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>
    </div>
  );
}
