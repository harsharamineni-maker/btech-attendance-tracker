import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  Bell,
  BellRing,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Database,
  Download,
  FileSpreadsheet,
  FileUp,
  Gauge,
  GraduationCap,
  Lock,
  LogOut,
  Monitor,
  Moon,
  Palmtree,
  Plus,
  RotateCcw,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
  Upload,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import WeeklyTimetableBuilder from '../timetable/WeeklyTimetableBuilder';
import ModalPortal from '../ui/ModalPortal';
import ProfileAvatar from '../ui/ProfileAvatar';
import SemesterRolloverModal from '../modals/SemesterRolloverModal';
import SubmitTimetableModal from '../modals/SubmitTimetableModal';
import { useTheme } from '../../context/ThemeContext';
import EclipseThemeToggle from '../ui/EclipseThemeToggle';
import { useMascot } from '../../context/MascotContext';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { getMascotSrc } from '../../data/mascotBondData';
import {
  DAYS_MON_SAT,
  formatPrettyDate,
  getDayShort,
  getTodayLocal,
} from '../../utils/dateUtils';
import { validateImportedState } from '../../utils/storage';
import { getBaselineKey } from '../../utils/attendanceMath';
import {
  buildPushMetadata,
  getVapidPublicKey,
  isIosNonStandalone,
  isPushSupported,
  sendTestPushNotification,
  subscribeToPush,
  syncPushSubscription,
  unsubscribeFromPush,
} from '../../utils/pushNotifications';
import {
  buildVnitSchedule,
  getBatchOptionsForBranch,
  getBranchMeta,
  VNIT_S2027_BRANCHES,
} from '../../data/vnitS2027Preset';

const PdfTimetableDetectorModal = lazy(() =>
  import('../timetable/PdfTimetableDetectorModal')
);

function IosSwitch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 dark:focus-visible:ring-[#8FB359]/65 focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F0] dark:focus-visible:ring-offset-[#12150F] ${
        checked
          ? 'bg-[#3F4F24] dark:bg-[#66823A]'
          : 'bg-black/[0.14] dark:bg-white/[0.16]'
      }`}
    >
      <span
        className={`inline-block h-6 w-6 rounded-full bg-white dark:bg-[#F2ECE0] shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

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
  onOpenProfSync = null,
  onSaveEnrollmentNumber = null,
  onClearBaseline = null,
  onTogglePreferMonogram = null,
  subjectSummary = null,
  availablePacks = [],
  onRolloverSemester = null,
}) {
  const fileInputRef = useRef(null);
  const savedTimerRef = useRef(null);
  const mascotCtx = useMascot();
  const themeCtx = useTheme();
  const { isOnline } = useOnlineStatus();
  const { canPromptInstall, isStandalone, isIos, promptInstall } = usePwaInstall();

  // Student ID Card state
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileSavedFlash, setProfileSavedFlash] = useState(false);
  const [spName, setSpName] = useState(
    () => state.studentProfile?.name || state.profile?.studentName || user?.displayName || ''
  );
  const [spBranch, setSpBranch] = useState(
    () => state.studentProfile?.branch || state.profile?.branch || ''
  );
  const [spYear, setSpYear] = useState(() => state.studentProfile?.year || '');
  const [spCollege, setSpCollege] = useState(() => state.studentProfile?.college || '');
  const [spEnrollment, setSpEnrollment] = useState(
    () => state.profile?.enrollmentNumber || state.studentProfile?.enrollmentNumber || ''
  );

  // VNIT S2027 Switcher state
  const isVnitFirstYearUser = Boolean(
    state.studentProfile?.isVnitS2027 ||
      (spCollege.trim() === 'VNIT Nagpur' && spYear.trim() === '1st Year')
  );
  const [vnitModalOpen, setVnitModalOpen] = useState(false);
  const [vnitEditBranch, setVnitEditBranch] = useState(() =>
    getBranchMeta(state.studentProfile?.branch) ? state.studentProfile.branch : 'CSE'
  );
  const [vnitEditBatch, setVnitEditBatch] = useState(
    () => Number(state.studentProfile?.batch) || 1
  );
  const [vnitEditElective, setVnitEditElective] = useState(
    () => state.studentProfile?.electiveName || ''
  );

  // Tool Modals & Disclosure Sections
  const [showPdfDetector, setShowPdfDetector] = useState(false);
  const [showScheduleEditorModal, setShowScheduleEditorModal] = useState(false);
  const [showIosInstallSheet, setShowIosInstallSheet] = useState(false);
  const [showRolloverModal, setShowRolloverModal] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [pastSemOpen, setPastSemOpen] = useState(false);
  const [openExtraSection, setOpenExtraSection] = useState(null); // 'reminders' | 'backup' | null

  // Timetable, Course & Academic Rule sub-form states
  const [newSubName, setNewSubName] = useState('');
  const [newSubCode, setNewSubCode] = useState('');
  const [newSubType, setNewSubType] = useState('Lecture');
  const [newSubWeight, setNewSubWeight] = useState(1);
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

  useEffect(() => {
    setSpName(
      state.studentProfile?.name || state.profile?.studentName || user?.displayName || ''
    );
    setSpBranch(state.studentProfile?.branch || state.profile?.branch || '');
    setSpYear(state.studentProfile?.year || '');
    setSpCollege(state.studentProfile?.college || '');
    setSpEnrollment(
      state.profile?.enrollmentNumber || state.studentProfile?.enrollmentNumber || ''
    );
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
    state.studentProfile?.enrollmentNumber,
    state.profile?.enrollmentNumber,
    state.profile?.studentName,
    state.profile?.branch,
    user?.displayName,
  ]);

  const anyModalOpen =
    showPdfDetector ||
    vnitModalOpen ||
    showScheduleEditorModal ||
    showIosInstallSheet ||
    showRolloverModal ||
    showSubmitModal;

  useEffect(() => {
    if (!anyModalOpen || !mascotCtx?.registerBusyOverlay) return undefined;
    mascotCtx.registerBusyOverlay(true);
    return () => mascotCtx.registerBusyOverlay(false);
  }, [anyModalOpen, mascotCtx]);

  useEffect(
    () => () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    },
    []
  );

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

  const handleSaveStudentProfile = (e) => {
    e.preventDefault();
    const cleanName = spName.trim();
    const cleanBranch = spBranch.trim();
    const cleanYear = spYear.trim();
    const cleanCollege = spCollege.trim();
    const cleanEnrollment = spEnrollment.trim().toUpperCase();
    onUpdateState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        studentName: cleanName || prev.profile.studentName,
        branch: cleanBranch || prev.profile.branch,
        enrollmentNumber: cleanEnrollment,
      },
      studentProfile: {
        ...(prev.studentProfile || {}),
        name: cleanName,
        branch: cleanBranch,
        year: cleanYear,
        college: cleanCollege,
        enrollmentNumber: cleanEnrollment,
        completed: Boolean(
          prev.studentProfile?.completed ||
            (cleanName && cleanBranch && cleanYear && cleanCollege)
        ),
      },
    }));
    onSaveEnrollmentNumber?.(cleanEnrollment);
    setEditingProfile(false);
    setProfileSavedFlash(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => setProfileSavedFlash(false), 2400);
    onShowToast?.('Student profile saved!');
  };

  const handleCancelProfileEdit = () => {
    setSpName(
      state.studentProfile?.name || state.profile?.studentName || user?.displayName || ''
    );
    setSpBranch(state.studentProfile?.branch || state.profile?.branch || '');
    setSpYear(state.studentProfile?.year || '');
    setSpCollege(state.studentProfile?.college || '');
    setSpEnrollment(
      state.profile?.enrollmentNumber || state.studentProfile?.enrollmentNumber || ''
    );
    setEditingProfile(false);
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
      setVnitModalOpen(false);
      onShowToast?.(
        `Switched to ${vnitEditBranch} · ${nextPreset.meta.batchLabel} timetable!`
      );
    } catch (err) {
      onShowToast?.(err?.message || 'Could not switch VNIT batch.', 'error');
    }
  };

  const handleToggleNotifications = async () => {
    if (state.notifications.enabled) {
      await unsubscribeFromPush();
      if (user?.uid) {
        syncPushSubscription({
          uid: user.uid,
          action: 'delete',
        }).catch(() => {});
      }
      onUpdateState((prev) => ({
        ...prev,
        notifications: { ...prev.notifications, enabled: false, pushSubscribed: false },
      }));
      onShowToast?.('Daily notifications paused.');
      return;
    }

    if (isIosNonStandalone()) {
      onShowToast?.(
        'On iPhone, tap Share -> Add to Home Screen first to enable push notifications.',
        'info'
      );
      return;
    }

    if (!isPushSupported() && typeof window !== 'undefined' && !('Notification' in window)) {
      onShowToast?.('Push notifications are not supported in this browser.', 'error');
      return;
    }

    const subRes = await subscribeToPush();
    if (subRes.ok && subRes.subscription) {
      if (user?.uid) {
        const meta = buildPushMetadata({
          state: {
            ...state,
            notifications: { ...state.notifications, enabled: true },
          },
          user,
        });
        syncPushSubscription({
          uid: user.uid,
          subscription: subRes.subscription,
          metadata: meta,
          action: 'upsert',
        }).catch(() => {});
      }
      onUpdateState((prev) => ({
        ...prev,
        notifications: { ...prev.notifications, enabled: true, pushSubscribed: true },
      }));
      onShowToast?.('Daily push notifications enabled!');
      return;
    }

    if (subRes.reason === 'permission_denied') {
      onShowToast?.('Notification permission denied in browser settings.', 'error');
      return;
    }

    if (subRes.reason === 'missing_vapid') {
      onUpdateState((prev) => ({
        ...prev,
        notifications: { ...prev.notifications, enabled: true, pushSubscribed: false },
      }));
      onShowToast?.('Preferences saved. Add VITE_VAPID_PUBLIC_KEY to enable background push.');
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
      onShowToast?.(
        perm === 'granted'
          ? 'Browser notifications enabled!'
          : 'Reminder saved (in-app mode; browser notifications blocked).'
      );
    } else {
      onUpdateState((prev) => ({
        ...prev,
        notifications: { ...prev.notifications, enabled: true },
      }));
      onShowToast?.('In-app daily reminder enabled.');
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
      hasCustomTimetableEdits: true,
    }));
    setNewSubName('');
    setNewSubCode('');
    setNewSubType('Lecture');
    setNewSubWeight(1);
    onShowToast?.(`Added ${sub.name}`);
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
        hasCustomTimetableEdits: true,
      };
    });
    onShowToast?.('Course removed from tracker.');
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bunkly-backup-${getTodayLocal()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast?.('JSON backup downloaded.');
  };

  const handleImportJson = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validated = validateImportedState(parsed);
      onUpdateState(validated);
      onShowToast?.('Backup imported successfully!');
    } catch (err) {
      onShowToast?.(err.message || 'Invalid JSON backup file.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleInstallAction = async () => {
    if (isStandalone) {
      onShowToast?.('Bunkly is already installed for offline use.');
      return;
    }
    if (canPromptInstall) {
      const res = await promptInstall();
      if (res?.outcome === 'accepted') {
        onShowToast?.('Bunkly installed! Ready for offline use.');
      }
      return;
    }
    setShowIosInstallSheet(true);
  };

  const displayStudentName =
    state.studentProfile?.name ||
    state.profile?.studentName ||
    user?.displayName ||
    'Student';
  const displayEmail = user?.email || 'Local offline workspace';
  const initials = displayStudentName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'ST';

  const metadataPills = [];
  if (state.studentProfile?.college) metadataPills.push(state.studentProfile.college);
  if (state.studentProfile?.year) metadataPills.push(state.studentProfile.year);
  if (state.studentProfile?.branch || state.profile?.branch) {
    metadataPills.push(state.studentProfile?.branch || state.profile?.branch);
  }
  if (isVnitFirstYearUser && state.studentProfile?.section && state.studentProfile?.batch) {
    metadataPills.push(
      `${state.studentProfile.section} · P${state.studentProfile.batch}/T${state.studentProfile.batch}`
    );
  }
  const savedEnrollmentDisplay = String(
    state.profile?.enrollmentNumber || state.studentProfile?.enrollmentNumber || ''
  ).trim();
  if (savedEnrollmentDisplay) {
    metadataPills.push(savedEnrollmentDisplay);
  }

  const companionId = mascotCtx?.companionId || 'girl';
  const activeCompanionAvatar = getMascotSrc(companionId, 'smile.png');
  const isQuietMode = mascotCtx?.companionMode === 'quiet';

  const accountSyncLabel = !isOnline
    ? 'Offline · Saved locally'
    : !user
    ? 'Bunkly · Local Mode'
    : syncStatus === 'syncing'
    ? 'Bunkly · Syncing…'
    : 'Bunkly · Cloud Synced';

  const vnitBatchChip =
    isVnitFirstYearUser && state.studentProfile?.branch && state.studentProfile?.batch
      ? `${state.studentProfile.branch} · P${state.studentProfile.batch}/T${state.studentProfile.batch}`
      : 'VNIT 1st Year';

  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-28 md:pb-12 space-y-6">
      {/* Page Header */}
      <header className="px-1">
        <h1 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.025em] text-[#161A11] dark:text-[#F2ECE0]">
          Settings
        </h1>
        <p className="text-xs sm:text-sm text-[#4A5042] dark:text-[#A5AE98] mt-0.5">
          Profile, theme, companion & offline schedule tools.
        </p>
      </header>

      {/* SECTION 1: STUDENT PROFILE (Compact ID Card) */}
      <section aria-label="Student Profile">
        <p className="text-xs font-medium text-[#4A5042] dark:text-[#A5AE98] px-1 mb-2">
          Student profile
        </p>

        <div className="glass-liquid-card rounded-2xl border border-black/[0.06] dark:border-white/[0.10] overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08]">
          <div className="p-4 sm:p-5">
          {!editingProfile ? (
            <div className="flex items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <ProfileAvatar
                  photoURL={user?.photoURL || ''}
                  name={displayStudentName}
                  preferMonogram={Boolean(state.profile?.preferMonogram)}
                  alt={displayStudentName}
                  sizeClass="w-12 h-12"
                  textClass="text-sm"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <p className="font-semibold text-base text-[#161A11] dark:text-[#F2ECE0] truncate">
                      {displayStudentName}
                    </p>
                    {profileSavedFlash && (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062] shrink-0">
                        <Check className="w-3 h-3" />
                        <span>Saved</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#4A5042]/75 dark:text-[#A5AE98]/80 truncate">
                    {displayEmail}
                  </p>
                  {metadataPills.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {metadataPills.map((item) => (
                        <span
                          key={item}
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-black/[0.045] dark:bg-white/[0.08] text-[#3E4537] dark:text-[#D5D8CC]"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setEditingProfile(true)}
                className="glass-liquid-pill px-3.5 py-1.5 min-h-[34px] rounded-full text-xs font-medium text-[#161A11] dark:text-[#F2ECE0] hover:border-[#3F4F24]/45 dark:hover:border-[#8FB359]/45 cursor-pointer shrink-0"
              >
                Edit
              </button>
            </div>
          ) : (
            <form onSubmit={handleSaveStudentProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sp-name" className="block text-[11px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98] mb-1">
                    Name
                  </label>
                  <input
                    id="sp-name"
                    type="text"
                    value={spName}
                    onChange={(e) => setSpName(e.target.value)}
                    placeholder="Your name or nickname"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-sm text-[#161A11] dark:text-[#F2ECE0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 dark:focus-visible:ring-[#8FB359]/60 focus-visible:border-[#3F4F24] dark:focus-visible:border-[#8FB359]"
                  />
                </div>
                <div>
                  <label htmlFor="sp-college" className="block text-[11px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98] mb-1">
                    College
                  </label>
                  <input
                    id="sp-college"
                    type="text"
                    value={spCollege}
                    onChange={(e) => setSpCollege(e.target.value)}
                    placeholder="College name"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-sm text-[#161A11] dark:text-[#F2ECE0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 dark:focus-visible:ring-[#8FB359]/60 focus-visible:border-[#3F4F24] dark:focus-visible:border-[#8FB359]"
                  />
                </div>
                <div>
                  <label htmlFor="sp-year" className="block text-[11px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98] mb-1">
                    Year
                  </label>
                  <select
                    id="sp-year"
                    value={spYear}
                    onChange={(e) => setSpYear(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-sm text-[#161A11] dark:text-[#F2ECE0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 dark:focus-visible:ring-[#8FB359]/60 focus-visible:border-[#3F4F24] dark:focus-visible:border-[#8FB359]"
                  >
                    <option value="">Select Year</option>
                    <option value="1st Year">1st Year</option>
                    <option value="2nd Year">2nd Year</option>
                    <option value="3rd Year">3rd Year</option>
                    <option value="4th Year">4th Year</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="sp-branch" className="block text-[11px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98] mb-1">
                    Branch
                  </label>
                  <input
                    id="sp-branch"
                    type="text"
                    spellCheck={false}
                    autoComplete="off"
                    value={spBranch}
                    onChange={(e) => setSpBranch(e.target.value)}
                    placeholder="e.g., CSE, ECE, AI & ML"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-sm text-[#161A11] dark:text-[#F2ECE0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 dark:focus-visible:ring-[#8FB359]/60 focus-visible:border-[#3F4F24] dark:focus-visible:border-[#8FB359]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="sp-enrollment" className="block text-[11px] font-semibold uppercase tracking-wider text-[#4A5042] dark:text-[#A5AE98] mb-1">
                    Enrollment Number
                  </label>
                  <input
                    id="sp-enrollment"
                    type="text"
                    spellCheck={false}
                    autoComplete="off"
                    value={spEnrollment}
                    onChange={(e) => setSpEnrollment(e.target.value.toUpperCase())}
                    placeholder="BT26CSE061"
                    autoCapitalize="characters"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] font-mono-num text-sm text-[#161A11] dark:text-[#F2ECE0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 dark:focus-visible:ring-[#8FB359]/60 focus-visible:border-[#3F4F24] dark:focus-visible:border-[#8FB359]"
                  />
                  <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/75 mt-1">
                    Used to match your row in WhatsApp professor attendance sheets (full ID or branch-wise 3-digit roll).
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCancelProfileEdit}
                  className="min-h-[38px] px-4 py-1.5 rounded-full text-xs font-medium text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] dark:hover:text-[#F2ECE0] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="glass-jewel-olive min-h-[38px] px-5 py-1.5 rounded-full text-xs font-semibold cursor-pointer active:scale-[0.98] transition-transform"
                >
                  Save Changes
                </button>
              </div>
            </form>
          )}
          </div>

          {/* Use Bunkly glass monogram toggle (replaces Google's default blue initial PNG) */}
          <div className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 bg-black/[0.015] dark:bg-white/[0.02]">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#161A11] dark:text-[#F2ECE0]">
                Use Bunkly glass monogram
              </p>
              <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80">
                Show the frosted moss monogram orb instead of your Google photo
              </p>
            </div>
            <IosSwitch
              checked={Boolean(state.profile?.preferMonogram)}
              label="Use Bunkly glass monogram"
              onChange={() => {
                const next = !Boolean(state.profile?.preferMonogram);
                if (onTogglePreferMonogram) {
                  onTogglePreferMonogram(next);
                } else {
                  updateProfile({ preferMonogram: next });
                }
              }}
            />
          </div>
        </div>
      </section>

      {/* SECTION 1B: OFFICIAL ATTENDANCE SYNC (Single Clean Home) */}
      {onOpenProfSync && (
        <section aria-label="Sync Prof Attendance Sheet">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#4A5042]/70 dark:text-[#A5AE98]/70 px-1 mb-2">
            Official Attendance Sheets
          </p>

          <div className="glass-liquid-card rounded-2xl border border-black/[0.06] dark:border-white/[0.10] overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            <button
              type="button"
              onClick={() => onOpenProfSync(null)}
              className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-[#3F4F24]/12 dark:bg-[#8FB359]/18 text-[#3F4F24] dark:text-[#9AC062] flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0] truncate">
                    Sync Prof Attendance Sheet
                  </p>
                  <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80 truncate">
                    Excel, CSV (offline), PDF or photo baseline sync
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#4A5042]/60 dark:text-[#A5AE98]/60 shrink-0" />
            </button>

            {(() => {
              const baselines = state.officialBaselines || {};
              const activeEntries = (state.subjects || [])
                .map((sub) => {
                  const key = getBaselineKey(sub);
                  const b = baselines[key] || baselines[sub.id] || null;
                  return b && b.asOfDate ? { sub, baseline: b } : null;
                })
                .filter(Boolean);
              if (activeEntries.length === 0) return null;
              return (
                <div className="px-4 py-3 space-y-2 bg-black/[0.015] dark:bg-white/[0.02]">
                  <p className="text-xs font-medium text-[#4A5042] dark:text-[#A5AE98] tabular-nums">
                    Active official baselines ({activeEntries.length})
                  </p>
                  <div className="space-y-1.5">
                    {activeEntries.map(({ sub, baseline }) => (
                      <div
                        key={sub.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl glass-liquid-inset text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenProfSync(sub)}
                          className="min-w-0 flex-1 text-left hover:underline cursor-pointer"
                          title="Tap to update this baseline"
                        >
                          <span className="font-mono-num font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                            {sub.code}
                          </span>
                          <span className="text-[#4A5042] dark:text-[#A5AE98]">
                            {' '}
                            · {sub.type === 'Lab' ? 'Lab' : sub.type === 'Tutorial' ? 'Tut' : 'Lec'}
                          </span>
                          <span className="block text-[11px] text-[#4A5042]/80 dark:text-[#A5AE98]/85 font-mono-num truncate">
                            {baseline.attended}/{baseline.held} · {formatPrettyDate(baseline.asOfDate)}
                          </span>
                        </button>
                        {onClearBaseline && (
                          <button
                            type="button"
                            onClick={() => onClearBaseline(sub)}
                            className="glass-liquid-pill px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#AE422B] dark:text-[#E57A6E] inline-flex items-center gap-1 hover:border-[#AE422B]/50 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove Baseline</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        </section>
      )}

      {/* SECTION 2: PREFERENCES (Slim Grouped iOS Card) */}
      <section aria-label="Preferences">
        <p className="text-xs font-medium text-[#4A5042] dark:text-[#A5AE98] px-1 mb-2">
          Preferences
        </p>

        <div
          data-tour="settings-mascot-card"
          className="glass-liquid-card rounded-2xl border border-black/[0.06] dark:border-white/[0.10] overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08]"
        >
          {/* Row 1: Appearance (Full-size Solar-Eclipse Toggle + Light/Dark/System) */}
          {themeCtx && (
            <div className="px-4 py-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-[#3F4F24]/10 dark:bg-[#8FB359]/16 text-[#3F4F24] dark:text-[#9AC062] flex items-center justify-center shrink-0">
                    {themeCtx.isDark ? (
                      <Moon className="w-3.5 h-3.5" />
                    ) : (
                      <Sun className="w-3.5 h-3.5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <span className="block text-sm font-medium text-[#161A11] dark:text-[#F2ECE0] truncate">
                      Appearance
                    </span>
                    <span className="block text-[11px] text-[#4A5042]/80 dark:text-[#A5AE98]/85 truncate">
                      {themeCtx.isDark ? 'Dark Moss' : 'Warm Beige'} · Tap to eclipse
                    </span>
                  </div>
                </div>

                <EclipseThemeToggle
                  size="large"
                  isDark={themeCtx.isDark}
                  onToggle={(nextResolved) => {
                    const prevResolved = themeCtx.resolvedTheme;
                    themeCtx.setThemeMode(nextResolved);
                    if (nextResolved !== prevResolved) {
                      mascotCtx?.notifyThemeChange?.(nextResolved);
                    }
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-black/[0.05] dark:border-white/[0.06]">
                <div className="min-w-0">
                  <span className="block text-xs font-medium text-[#161A11] dark:text-[#F2ECE0]">
                    Match device theme
                  </span>
                  <span className="block text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80">
                    {themeCtx.themeMode === 'system'
                      ? 'Following system appearance automatically'
                      : 'Using your manual Light / Dark choice'}
                  </span>
                </div>
                <IosSwitch
                  checked={themeCtx.themeMode === 'system'}
                  label="Match device theme"
                  onChange={() => {
                    const prevResolved = themeCtx.resolvedTheme;
                    if (themeCtx.themeMode === 'system') {
                      themeCtx.setThemeMode(themeCtx.isDark ? 'dark' : 'light');
                    } else {
                      themeCtx.setThemeMode('system');
                      const nextResolved = window.matchMedia?.('(prefers-color-scheme: dark)').matches
                        ? 'dark'
                        : 'light';
                      if (nextResolved !== prevResolved) {
                        mascotCtx?.notifyThemeChange?.(nextResolved);
                      }
                    }
                  }}
                />
              </div>
            </div>
          )}

          {/* Row 2: Companion */}
          {mascotCtx && (
            <div className="min-h-[54px] px-4 py-3 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={activeCompanionAvatar}
                  alt="Active companion"
                  className="w-6 h-6 rounded-full object-contain bg-[#FAF7F0] dark:bg-[#232A1D] ring-1 ring-black/10 dark:ring-white/15 shrink-0 select-none"
                />
                <span className="text-sm font-medium text-[#161A11] dark:text-[#F2ECE0] truncate">
                  Companion
                </span>
              </div>

              <div className="relative inline-flex items-center rounded-full bg-black/[0.05] dark:bg-white/[0.08] border border-white/60 dark:border-white/12 p-0.5 shrink-0">
                {[
                  { id: 'girl', label: 'Her' },
                  { id: 'boy', label: 'Him' },
                ].map((opt) => {
                  const active = companionId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        mascotCtx.switchCompanion(opt.id, {
                          markSeen: true,
                          welcomeBubble: true,
                        })
                      }
                      className={`relative z-10 px-3.5 py-1 min-h-[30px] rounded-full text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'text-[#14190E] dark:text-[#F8F4EC] font-semibold'
                          : 'text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] dark:hover:text-[#F2ECE0]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="settings-companion-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.8 }}
                          className="dock-lens-indicator absolute inset-0 rounded-full -z-10"
                        />
                      )}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Row 3: Quiet Mode */}
          {mascotCtx && (
            <div className="min-h-[54px] px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[#B5741A]/12 dark:bg-[#E2A84B]/18 text-[#8E5B12] dark:text-[#E2A84B] flex items-center justify-center shrink-0">
                  <VolumeX className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#161A11] dark:text-[#F2ECE0] leading-tight">
                    Quiet Mode
                  </p>
                  <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80 leading-tight mt-0.5">
                    Hide companion in class
                  </p>
                </div>
              </div>

              <IosSwitch
                checked={isQuietMode}
                label="Toggle Quiet Mode"
                onChange={() =>
                  mascotCtx.setCompanionMode(isQuietMode ? 'flirty' : 'quiet')
                }
              />
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2B: DAILY REMINDERS (Standard Web Push VAPID) */}
      <section id="daily-reminders" aria-label="Daily Reminders">
        <p className="text-xs font-medium text-[#4A5042] dark:text-[#A5AE98] px-1 mb-2">
          Daily reminders
        </p>

        <div className="glass-liquid-card rounded-2xl border border-black/[0.06] dark:border-white/[0.10] overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08]">
          {/* Master Toggle */}
          <div className="min-h-[56px] px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#3F4F24]/12 dark:bg-[#8FB359]/18 text-[#3F4F24] dark:text-[#9AC062] flex items-center justify-center shrink-0">
                <BellRing className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#161A11] dark:text-[#F2ECE0] truncate">
                  Enable Daily Notifications
                </p>
                <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80 truncate">
                  {typeof window !== 'undefined' &&
                  'Notification' in window &&
                  Notification.permission === 'denied'
                    ? 'Blocked in browser / phone settings'
                    : isIosNonStandalone()
                    ? 'Add to Home Screen on iPhone first'
                    : state.notifications.enabled
                    ? `${state.notifications.frequency === '3x' ? '3x' : '2x'} / day · ${
                        state.notifications.lockScreenStyle === 'discreet' ? 'Discreet' : 'Companion'
                      }`
                    : 'Off · Max 2–3 smart nudges/day'}
                </p>
              </div>
            </div>
            <IosSwitch
              checked={
                Boolean(state.notifications.enabled) &&
                !(
                  typeof window !== 'undefined' &&
                  'Notification' in window &&
                  Notification.permission === 'denied'
                )
              }
              label="Enable Daily Notifications"
              onChange={handleToggleNotifications}
            />
          </div>

          {/* Browser / Phone Permission Blocked Banner */}
          {typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'denied' && (
              <div className="px-4 py-2.5 bg-[#AE422B]/12 dark:bg-[#E26D56]/16 text-[11px] font-medium text-[#872E1B] dark:text-[#F8B4A6]">
                Notifications are blocked in your browser or phone settings. Open Site Settings → Notifications → Allow for Bunkly, then reload.
              </div>
            )}

          {/* Zero-Spam Holiday Silence Reassurance */}
          <div className="px-4 py-2 text-[11px] text-[#4A5042]/80 dark:text-[#A5AE98]/85 bg-black/[0.015] dark:bg-white/[0.02]">
            Automatically silent on Sundays, campus holidays, semester breaks, and days with 0 classes.
          </div>

          {/* iOS Non-Standalone Helper Tip */}
          {isIosNonStandalone() && (
            <div className="px-4 py-2.5 bg-[#B5741A]/10 dark:bg-[#E2A84B]/12 text-[11px] text-[#6B430C] dark:text-[#F3CA7E]">
              On iPhone, tap Share -&gt; Add to Home Screen first to enable push notifications.
            </div>
          )}

          {/* Frequency Picker (2x vs 3x per day) */}
          <div className="min-h-[52px] px-4 py-3 flex items-center justify-between gap-2.5">
            <span className="text-xs font-medium text-[#161A11] dark:text-[#F2ECE0]">
              Frequency
            </span>
            <div className="inline-flex items-center rounded-full bg-black/[0.045] dark:bg-white/[0.08] p-0.5 shrink-0">
              {[
                { id: '2x', label: '2x / day' },
                { id: '3x', label: '3x / day' },
              ].map((opt) => {
                const active = (state.notifications.frequency === '3x' ? '3x' : '2x') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateState((prev) => ({
                        ...prev,
                        notifications: { ...prev.notifications, frequency: opt.id },
                      }))
                    }
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-[transform,opacity,background-color,border-color,color] cursor-pointer ${
                      active
                        ? 'glass-jewel-olive'
                        : 'text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] dark:hover:text-[#F2ECE0]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lock-Screen Style Toggle (Companion vs Discreet) */}
          <div className="min-h-[52px] px-4 py-3 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#161A11] dark:text-[#F2ECE0]">
                Lock-Screen Style
              </p>
              <p className="text-[10px] text-[#4A5042]/75 dark:text-[#A5AE98]/75 truncate">
                {state.notifications.lockScreenStyle === 'discreet'
                  ? 'Neutral text for privacy'
                  : 'Uses your active companion voice'}
              </p>
            </div>
            <div className="inline-flex items-center rounded-full bg-black/[0.045] dark:bg-white/[0.08] p-0.5 shrink-0">
              {[
                { id: 'companion', label: 'Companion' },
                { id: 'discreet', label: 'Discreet' },
              ].map((opt) => {
                const active =
                  (state.notifications.lockScreenStyle === 'discreet' ? 'discreet' : 'companion') ===
                  opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateState((prev) => ({
                        ...prev,
                        notifications: { ...prev.notifications, lockScreenStyle: opt.id },
                      }))
                    }
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-[transform,opacity,background-color,border-color,color] cursor-pointer ${
                      active
                        ? 'glass-jewel-olive'
                        : 'text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] dark:hover:text-[#F2ECE0]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Send Test Notification */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80 truncate">
              {getVapidPublicKey()
                ? 'Morning · 7:45 AM · Evening · 8:30 PM IST'
                : 'Local preview ready (set VAPID keys for cron)'}
            </p>
            <button
              type="button"
              onClick={async () => {
                const res = await sendTestPushNotification({ uid: user?.uid, state, user });
                if (res.ok) {
                  onShowToast?.(
                    res.mode === 'server'
                      ? 'Test push notification sent!'
                      : 'Test notification triggered!'
                  );
                } else if (res.reason === 'permission_denied') {
                  onShowToast?.('Allow notifications in browser settings first.', 'error');
                } else {
                  onTestReminder?.();
                }
              }}
              className="glass-liquid-pill px-3 py-1.5 rounded-full text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062] shrink-0 cursor-pointer"
            >
              Send Test Notification
            </button>
          </div>
        </div>
      </section>

      {/* SECTION 3: SCHEDULE & TOOLS (2x2 Tile Grid + Clean Compact Rows) */}
      <section aria-label="Schedule & Tools" className="space-y-3">
        <p className="text-xs font-medium text-[#4A5042] dark:text-[#A5AE98] px-1">
          Schedule &amp; tools
        </p>

        {/* 2x2 Quick-Action Tile Grid */}
        <div className="grid grid-cols-2 gap-3">
          {/* Tile 1: VNIT Batch & Branch OR Edit Timetable */}
          <button
            type="button"
            onClick={() =>
              isVnitFirstYearUser
                ? setVnitModalOpen(true)
                : setShowScheduleEditorModal(true)
            }
            className="glass-liquid-card rounded-2xl p-4 text-left flex flex-col justify-between min-h-[104px] border border-black/[0.06] dark:border-white/[0.10] transition-[transform,border-color,background-color] active:scale-[0.98] hover:border-[#3F4F24]/35 dark:hover:border-[#8FB359]/40 cursor-pointer"
          >
            <div className="flex items-start justify-between gap-2 w-full">
              <span className="w-9 h-9 rounded-xl bg-[#3F4F24]/12 dark:bg-[#8FB359]/18 text-[#3F4F24] dark:text-[#9AC062] flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4" />
              </span>
              <ChevronRight className="w-4 h-4 text-[#4A5042]/50 dark:text-[#A5AE98]/60 shrink-0 mt-1" />
            </div>

            <div className="pt-2">
              <p className="text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0] leading-snug">
                {isVnitFirstYearUser ? 'VNIT Batch & Branch' : 'Edit Timetable'}
              </p>
              <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80 truncate mt-0.5">
                {isVnitFirstYearUser
                  ? vnitBatchChip
                  : `${state.subjects.length} course${state.subjects.length === 1 ? '' : 's'}`}
              </p>
            </div>
          </button>

          {/* Tile 2: Upload Custom PDF */}
          <button
            type="button"
            disabled={!isOnline}
            onClick={() => isOnline && setShowPdfDetector(true)}
            className={`glass-liquid-card rounded-2xl p-4 text-left flex flex-col justify-between min-h-[104px] border border-black/[0.06] dark:border-white/[0.10] transition-[transform,border-color,background-color,opacity] ${
              !isOnline
                ? 'opacity-55 cursor-not-allowed'
                : 'active:scale-[0.98] hover:border-[#3F4F24]/35 dark:hover:border-[#8FB359]/40 cursor-pointer'
            }`}
          >
            <div className="flex items-start justify-between gap-2 w-full">
              <span className="w-9 h-9 rounded-xl bg-[#B5741A]/12 dark:bg-[#E2A84B]/18 text-[#8E5B12] dark:text-[#E2A84B] flex items-center justify-center shrink-0">
                {isOnline ? <FileUp className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
              </span>
              {!isOnline ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#B5741A]/15 text-[#8E5B12] dark:text-[#E2A84B] whitespace-nowrap">
                  Online only
                </span>
              ) : (
                <ChevronRight className="w-4 h-4 text-[#4A5042]/50 dark:text-[#A5AE98]/60 shrink-0 mt-1" />
              )}
            </div>

            <div className="pt-2">
              <p className="text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0] leading-snug">
                Upload Custom PDF
              </p>
              <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80 truncate mt-0.5">
                Timetable &amp; Calendar
              </p>
            </div>
          </button>

          {/* Tile 3: Install Offline App */}
          <button
            type="button"
            onClick={handleInstallAction}
            className="glass-liquid-card rounded-2xl p-4 text-left flex flex-col justify-between min-h-[104px] border border-black/[0.06] dark:border-white/[0.10] transition-[transform,border-color,background-color] active:scale-[0.98] hover:border-[#3F4F24]/35 dark:hover:border-[#8FB359]/40 cursor-pointer"
          >
            <div className="flex items-start justify-between gap-2 w-full">
              <span className="w-9 h-9 rounded-xl bg-[#3F4F24]/12 dark:bg-[#8FB359]/18 text-[#3F4F24] dark:text-[#9AC062] flex items-center justify-center shrink-0">
                <Smartphone className="w-4 h-4" />
              </span>
              {isStandalone ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#3F4F24]/12 dark:bg-[#8FB359]/18 text-[#3F4F24] dark:text-[#9AC062] whitespace-nowrap">
                  Installed
                </span>
              ) : (
                <ChevronRight className="w-4 h-4 text-[#4A5042]/50 dark:text-[#A5AE98]/60 shrink-0 mt-1" />
              )}
            </div>

            <div className="pt-2">
              <p className="text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0] leading-snug">
                Install Offline App
              </p>
              <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80 truncate mt-0.5">
                {isStandalone ? 'Offline ready' : 'Works without signal'}
              </p>
            </div>
          </button>

          {/* Tile 4: Replay 1-Min Tour */}
          <button
            type="button"
            data-tour="settings-tour-replay"
            onClick={() => onReplayTour?.()}
            className="glass-liquid-card rounded-2xl p-4 text-left flex flex-col justify-between min-h-[104px] border border-black/[0.06] dark:border-white/[0.10] transition-[transform,border-color,background-color] active:scale-[0.98] hover:border-[#3F4F24]/35 dark:hover:border-[#8FB359]/40 cursor-pointer"
          >
            <div className="flex items-start justify-between gap-2 w-full">
              <span className="w-9 h-9 rounded-xl bg-[#B5741A]/12 dark:bg-[#E2A84B]/18 text-[#8E5B12] dark:text-[#E2A84B] flex items-center justify-center shrink-0">
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </span>
              <ChevronRight className="w-4 h-4 text-[#4A5042]/50 dark:text-[#A5AE98]/60 shrink-0 mt-1" />
            </div>

            <div className="pt-2">
              <p className="text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0] leading-snug">
                Replay 1-Min Tour
              </p>
              <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80 truncate mt-0.5">
                Guided walkthrough
              </p>
            </div>
          </button>
        </div>

        {/* Neat Grouped List for Advanced Schedule, Reminders & Backup Tools */}
        <div className="glass-liquid-card rounded-2xl border border-black/[0.06] dark:border-white/[0.10] overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08]">
          {/* Switch / Start New Semester Rollover */}
          <button
            type="button"
            data-testid="settings-rollover-btn"
            onClick={() => setShowRolloverModal(true)}
            className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#3F4F24]/12 dark:bg-[#8FB359]/18 text-[#3F4F24] dark:text-[#9AC062] flex items-center justify-center shrink-0">
                <Archive className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#161A11] dark:text-[#F2ECE0] truncate">
                  Switch / Start New Semester
                </p>
                <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80 truncate">
                  Archive current term &amp; load next official pack
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#4A5042]/60 dark:text-[#A5AE98]/60 shrink-0" />
          </button>

          {/* Community Branch Timetable Submission */}
          <button
            type="button"
            data-testid="settings-submit-timetable-btn"
            onClick={() => setShowSubmitModal(true)}
            className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#B5741A]/12 dark:bg-[#E2A84B]/18 text-[#8E5B12] dark:text-[#E2A84B] flex items-center justify-center shrink-0">
                <Share2 className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#161A11] dark:text-[#F2ECE0] truncate">
                  Submit My Timetable for Other Branches
                </p>
                <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80 truncate">
                  Share verified schedule for VNIT peers
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#4A5042]/60 dark:text-[#A5AE98]/60 shrink-0" />
          </button>

          {/* Advanced Schedule, Courses, 75% Rules & Holidays */}
          <button
            type="button"
            onClick={() => setShowScheduleEditorModal(true)}
            className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#3F4F24]/10 dark:bg-[#8FB359]/16 text-[#3F4F24] dark:text-[#9AC062] flex items-center justify-center shrink-0">
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#161A11] dark:text-[#F2ECE0] truncate">
                  Timetable, Courses &amp; 75% Rules
                </p>
                <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80 truncate">
                  Manual slots, holidays, Saturdays &amp; {state.profile.targetPercentage}% lock
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#4A5042]/60 dark:text-[#A5AE98]/60 shrink-0" />
          </button>

          {/* Reminders & Reduced Glass (Expandable) */}
          <div>
            <button
              type="button"
              onClick={() =>
                setOpenExtraSection((v) => (v === 'reminders' ? null : 'reminders'))
              }
              className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[#B5741A]/12 dark:bg-[#E2A84B]/18 text-[#8E5B12] dark:text-[#E2A84B] flex items-center justify-center shrink-0">
                  <Bell className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#161A11] dark:text-[#F2ECE0] truncate">
                    Reminders &amp; Glass Performance
                  </p>
                  <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80 truncate">
                    {state.notifications.enabled
                      ? `Daily at ${state.notifications.reminderTime}`
                      : 'Reminders paused'}{' '}
                    · {reducedGlass ? 'Reduced Glass' : 'Liquid Glass'}
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-[#4A5042]/60 dark:text-[#A5AE98]/60 shrink-0 transition-transform duration-200 ${
                  openExtraSection === 'reminders' ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openExtraSection === 'reminders' && (
              <div className="px-4 pb-4 pt-2 border-t border-black/[0.05] dark:border-white/[0.06] space-y-3 bg-black/[0.015] dark:bg-white/[0.02]">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                      Daily Check-In Reminder
                    </p>
                    <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80">
                      Permission: {permissionStatus}
                    </p>
                  </div>
                  <IosSwitch
                    checked={Boolean(state.notifications.enabled)}
                    label="Toggle Daily Check-In Reminder"
                    onChange={handleToggleNotifications}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <input
                    type="time"
                    value={state.notifications.reminderTime}
                    onChange={(e) =>
                      onUpdateState((prev) => ({
                        ...prev,
                        notifications: {
                          ...prev.notifications,
                          reminderTime: e.target.value,
                        },
                      }))
                    }
                    aria-label="Reminder time"
                    className="px-3 py-1.5 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={onTestReminder}
                    className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-[#3F4F24] dark:text-[#9AC062] cursor-pointer"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    <span>Test Reminder</span>
                  </button>
                </div>

                {onToggleReducedGlass && (
                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-black/[0.05] dark:border-white/[0.06]">
                    <div className="flex items-center gap-2 min-w-0">
                      <Gauge className="w-3.5 h-3.5 text-[#3F4F24] dark:text-[#9AC062] shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                          Reduced Glass Mode
                        </p>
                        <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80">
                          Solid surfaces for battery saver
                        </p>
                      </div>
                    </div>
                    <IosSwitch
                      checked={Boolean(reducedGlass)}
                      label="Toggle Reduced Glass Mode"
                      onChange={onToggleReducedGlass}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Backup & Workspace Actions (Expandable) */}
          <div>
            <button
              type="button"
              onClick={() =>
                setOpenExtraSection((v) => (v === 'backup' ? null : 'backup'))
              }
              className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-black/[0.05] dark:bg-white/[0.08] text-[#4A5042] dark:text-[#A5AE98] flex items-center justify-center shrink-0">
                  <Database className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#161A11] dark:text-[#F2ECE0] truncate">
                    Backup &amp; Workspace Data
                  </p>
                  <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80 truncate">
                    Export JSON, import backup or reset
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-[#4A5042]/60 dark:text-[#A5AE98]/60 shrink-0 transition-transform duration-200 ${
                  openExtraSection === 'backup' ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openExtraSection === 'backup' && (
              <div className="px-4 pb-4 pt-3 border-t border-black/[0.05] dark:border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-2 bg-black/[0.015] dark:bg-white/[0.02]">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="glass-jewel-olive inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="glass-liquid-pill inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import JSON</span>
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
                  className="glass-liquid-pill inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  <CalendarIcon className="w-3.5 h-3.5" />
                  <span>Load Demo Schedule</span>
                </button>
                <button
                  type="button"
                  onClick={onResetOnboarding}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#AE422B]/10 border border-[#AE422B]/25 text-xs font-semibold text-[#872E1B] dark:text-[#E57A6E] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Onboarding</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Collapsible Past Semesters Archive Section */}
      {Array.isArray(state.semesterArchives) && state.semesterArchives.length > 0 && (
        <section aria-label="Past Semesters">
          <div className="glass-liquid-card rounded-2xl border border-black/[0.06] dark:border-white/[0.10] overflow-hidden">
            <button
              type="button"
              onClick={() => setPastSemOpen((v) => !v)}
              className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[#3F4F24]/10 dark:bg-[#8FB359]/16 text-[#3F4F24] dark:text-[#9AC062] flex items-center justify-center shrink-0">
                  <Archive className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#161A11] dark:text-[#F2ECE0]">
                    Past Semesters ({state.semesterArchives.length})
                  </p>
                  <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/80">
                    Read-only archived term snapshots
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-[#4A5042]/60 shrink-0 transition-transform duration-200 ${
                  pastSemOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {pastSemOpen && (
              <div className="px-4 pb-4 pt-2 border-t border-black/[0.05] dark:border-white/[0.06] space-y-3">
                {state.semesterArchives.map((arch) => (
                  <div
                    key={arch.id}
                    className="glass-liquid-inset rounded-2xl p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                          {arch.semesterLabel}
                        </p>
                        <p className="text-[10px] font-mono-num text-[#5C6152] dark:text-[#A5AE98]">
                          {arch.semesterStart || '—'} → {arch.semesterEnd || '—'}
                        </p>
                      </div>
                      <span className="font-mono-num text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062]">
                        {arch.totalAttendedHours || 0}/{arch.totalHeldHours || 0}h
                      </span>
                    </div>
                    {Array.isArray(arch.subjectsSummary) && arch.subjectsSummary.length > 0 && (
                      <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                        {arch.subjectsSummary.map((s, idx) => (
                          <div
                            key={`${arch.id}_${s.code}_${idx}`}
                            className="py-1 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="text-[#4A5042] dark:text-[#D5DFCA] truncate">
                              <strong className="font-mono-num">{s.code}</strong> · {s.type}
                            </span>
                            <span className="font-mono-num text-[#161A11] dark:text-[#F2ECE0] shrink-0">
                              {s.pct !== null && s.pct !== undefined ? `${s.pct.toFixed(1)}%` : '—'} ({s.attendedHours}/{s.heldHours}h)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION 4: ACCOUNT & SIGN OUT */}
      <section aria-label="Account">
        <p className="text-xs font-medium text-[#4A5042] dark:text-[#A5AE98] px-1 mb-2">
          Account
        </p>

        <div className="glass-liquid-card rounded-2xl border border-black/[0.06] dark:border-white/[0.10] overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08]">
          {/* Sync Status Row */}
          <div className="min-h-[50px] px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#3F4F24]/10 dark:bg-[#8FB359]/16 text-[#3F4F24] dark:text-[#9AC062] flex items-center justify-center shrink-0">
                <Cloud className="w-3.5 h-3.5" />
              </span>
              <span className="text-sm font-medium text-[#161A11] dark:text-[#F2ECE0] truncate">
                {accountSyncLabel}
              </span>
            </div>
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                !isOnline
                  ? 'bg-[#E2A84B]'
                  : syncStatus === 'syncing'
                  ? 'bg-[#B5741A] animate-pulse motion-reduce:animate-none'
                  : 'bg-emerald-600'
              }`}
              aria-hidden="true"
            />
          </div>

          {/* Sign Out Row */}
          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left text-rose-700 dark:text-[#E57A6E] font-medium hover:bg-[#AE422B]/[0.06] dark:hover:bg-[#E57A6E]/[0.08] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 text-sm font-medium">
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Sign Out</span>
              </span>
              <ChevronRight className="w-4 h-4 opacity-50 shrink-0" />
            </button>
          )}
        </div>
      </section>

      {/* Self-portaled Rollover & Community Submission Modals */}
      <AnimatePresence>
        {showRolloverModal && (
          <SemesterRolloverModal
            state={state}
            subjectSummary={subjectSummary}
            availablePacks={availablePacks}
            onClose={() => setShowRolloverModal(false)}
            onConfirmRollover={onRolloverSemester}
            onOpenAiScanner={() => setShowPdfDetector(true)}
            onOpenManualSetup={() => setShowScheduleEditorModal(true)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showSubmitModal && (
          <SubmitTimetableModal
            state={state}
            user={user}
            isOnline={isOnline}
            onClose={() => setShowSubmitModal(false)}
            onShowToast={onShowToast}
          />
        )}
      </AnimatePresence>

      {/* PORTAL MODALS (always above sticky navbar with reference-counted body scroll lock) */}
      {anyModalOpen && (
        <ModalPortal lockScroll>
          <AnimatePresence>
            {/* 1. VNIT S2027 Branch & Batch Switcher Modal */}
            {vnitModalOpen && (
              <motion.div
                key="vnit_switcher_modal"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-3 sm:p-4 glass-modal-scrim"
                onClick={() => setVnitModalOpen(false)}
              >
                <motion.div
                  initial={{ opacity: 0, y: 18, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 14, scale: 0.97 }}
                  onClick={(e) => e.stopPropagation()}
                  className="relative z-[110] w-full max-w-md glass-liquid-modal rounded-3xl p-5 sm:p-6 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg font-medium text-[#161A11] dark:text-[#F2ECE0]">
                        VNIT Branch &amp; Batch
                      </h3>
                      <p className="text-xs text-[#4A5042] dark:text-[#A5AE98] mt-0.5">
                        Updates preset courses &amp; weekly slots while keeping logged history safe.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setVnitModalOpen(false)}
                      className="p-1.5 rounded-full text-[#4A5042] dark:text-[#A5AE98] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                      aria-label="Close VNIT switcher"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#3F4F24] dark:text-[#9AC062] mb-1">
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
                        }}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-sm text-[#161A11] dark:text-[#F2ECE0]"
                      >
                        {VNIT_S2027_BRANCHES.map((b) => (
                          <option key={b.code} value={b.code}>
                            {b.code} — {b.fullName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#3F4F24] dark:text-[#9AC062] mb-1">
                        Paired P / T Batch
                      </label>
                      <select
                        value={vnitEditBatch}
                        onChange={(e) => setVnitEditBatch(Number(e.target.value) || 1)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-sm text-[#161A11] dark:text-[#F2ECE0]"
                      >
                        {getBatchOptionsForBranch(vnitEditBranch).map((opt) => (
                          <option key={opt.batch} value={opt.batch}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {getBranchMeta(vnitEditBranch)?.hasElective && (
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#3F4F24] dark:text-[#9AC062] mb-1">
                          Institute Elective Name (optional)
                        </label>
                        <input
                          type="text"
                          value={vnitEditElective}
                          onChange={(e) => setVnitEditElective(e.target.value)}
                          placeholder="Leave blank for IE-XXX"
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-sm text-[#161A11] dark:text-[#F2ECE0]"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setVnitModalOpen(false)}
                      className="min-h-[40px] px-4 py-2 rounded-full text-xs font-medium text-[#4A5042] dark:text-[#A5AE98] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyVnitBranchBatchSwitch}
                      className="glass-jewel-olive min-h-[40px] px-5 py-2 rounded-full text-xs font-semibold cursor-pointer"
                    >
                      Apply {vnitEditBranch} · Batch {vnitEditBatch}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}

            {/* 2. Timetable, Courses, Rules & Holidays Drawer/Modal */}
            {showScheduleEditorModal && (
              <motion.div
                key="schedule_rules_modal"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-2 sm:p-4 glass-modal-scrim"
                onClick={() => setShowScheduleEditorModal(false)}
              >
                <motion.div
                  initial={{ opacity: 0, y: 20, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 14, scale: 0.98 }}
                  onClick={(e) => e.stopPropagation()}
                  className="relative z-[110] w-full max-w-4xl max-h-[88dvh] flex flex-col overflow-hidden glass-liquid-modal rounded-3xl"
                >
                  <div className="modal-sticky-header shrink-0 px-4 sm:px-6 pt-4 sm:pt-5 pb-3.5 flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg sm:text-xl font-medium text-[#161A11] dark:text-[#F2ECE0]">
                        Timetable, Courses &amp; 75% Rules
                      </h3>
                      <p className="text-xs text-[#4A5042] dark:text-[#A5AE98]">
                        Edit slots, courses, semester bounds, holidays &amp; Working Saturdays.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowScheduleEditorModal(false)}
                      className="glass-liquid-pill w-9 h-9 rounded-full flex items-center justify-center text-[#161A11] dark:text-[#F2ECE0] cursor-pointer shrink-0"
                      aria-label="Close timetable and rules editor"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="modal-scroll-body flex-1 overflow-y-auto px-4 sm:px-6 pt-4 pb-6 space-y-6">

                  {/* Semester Bounds & 75% Rules */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-medium text-[#3F4F24] dark:text-[#9AC062]">
                      Semester &amp; Per-Subject Rules
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4A5042] dark:text-[#A5AE98] mb-1">
                          Semester Start
                        </label>
                        <input
                          type="date"
                          value={state.profile.semesterStart}
                          onChange={(e) => updateProfile({ semesterStart: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4A5042] dark:text-[#A5AE98] mb-1">
                          Semester End
                        </label>
                        <input
                          type="date"
                          value={state.profile.semesterEnd}
                          onChange={(e) => updateProfile({ semesterEnd: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4A5042] dark:text-[#A5AE98] mb-1">
                          Tracking Start (Mid-Sem Sync)
                        </label>
                        <input
                          type="date"
                          value={state.profile.trackingStartDate || state.profile.semesterStart}
                          onChange={(e) => updateProfile({ trackingStartDate: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs font-mono-num"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="p-3 rounded-2xl glass-liquid-inset flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {state.profile.overrideTarget ? (
                            <Unlock className="w-4 h-4 text-[#B5741A] dark:text-[#E2A84B] shrink-0" />
                          ) : (
                            <Lock className="w-4 h-4 text-[#3F4F24] dark:text-[#9AC062] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold">
                              Minimum Target: {state.profile.targetPercentage}%
                            </p>
                            <p className="text-[11px] opacity-70 truncate">
                              Per-subject threshold
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {state.profile.overrideTarget && (
                            <input
                              type="number"
                              min={50}
                              max={95}
                              value={state.profile.targetPercentage}
                              onChange={(e) =>
                                updateProfile({
                                  targetPercentage: Math.min(
                                    95,
                                    Math.max(50, Number(e.target.value) || 75)
                                  ),
                                })
                              }
                              className="w-14 px-2 py-1 rounded-lg glass-liquid-card border border-black/15 text-xs font-mono-num text-center"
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
                            className="glass-liquid-pill px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer"
                          >
                            {state.profile.overrideTarget ? 'Lock 75%' : 'Override'}
                          </button>
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl glass-liquid-inset flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <ShieldCheck className="w-4 h-4 text-[#B5741A] dark:text-[#E2A84B] shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold">Duty / Medical Leave (OD)</p>
                            <p className="text-[11px] opacity-70 truncate">
                              {state.profile.odCountsAsPresent
                                ? 'Counted as Present'
                                : 'Excluded from Total'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateProfile({ odCountsAsPresent: !state.profile.odCountsAsPresent })
                          }
                          className="glass-liquid-pill px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer shrink-0"
                        >
                          {state.profile.odCountsAsPresent ? 'Present' : 'Exclude'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Holidays & Non-Teaching Breaks */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-[#3F4F24] dark:text-[#9AC062] inline-flex items-center gap-1.5">
                        <Palmtree className="w-3.5 h-3.5" />
                        <span>Holidays &amp; Breaks ({(state.holidays || []).length})</span>
                      </h4>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!holidayStart) return;
                        const start = holidayStart;
                        const end =
                          holidayEnd && holidayEnd >= holidayStart ? holidayEnd : holidayStart;
                        const label =
                          holidayLabel.trim() ||
                          (start === end ? 'College Holiday' : 'Exam / Academic Break');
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
                        onShowToast?.(`Added "${label}" to holidays.`);
                      }}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2"
                    >
                      <input
                        type="text"
                        placeholder="Label (e.g., Republic Day)"
                        value={holidayLabel}
                        onChange={(e) => setHolidayLabel(e.target.value)}
                        className="sm:col-span-5 px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs"
                      />
                      <input
                        type="date"
                        value={holidayStart}
                        onChange={(e) => {
                          setHolidayStart(e.target.value);
                          if (!holidayEnd || holidayEnd < e.target.value) {
                            setHolidayEnd(e.target.value);
                          }
                        }}
                        className="sm:col-span-3 px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs font-mono-num"
                      />
                      <input
                        type="date"
                        value={holidayEnd}
                        min={holidayStart}
                        onChange={(e) => setHolidayEnd(e.target.value)}
                        className="sm:col-span-2 px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs font-mono-num"
                      />
                      <button
                        type="submit"
                        className="sm:col-span-2 glass-jewel-olive inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </form>
                    {(state.holidays || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {(state.holidays || []).map((hol) => (
                          <span
                            key={hol.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl glass-liquid-pill text-[11px]"
                          >
                            <span className="font-semibold">{hol.label}</span>
                            <span className="font-mono-num opacity-70">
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
                              className="opacity-60 hover:text-[#AE422B] cursor-pointer"
                              aria-label={`Remove ${hol.label}`}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Working Saturdays & Day Overrides */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#3F4F24] dark:text-[#9AC062]">
                      Working Saturdays &amp; Day Overrides ({Object.keys(state.dayOverrides || {}).length})
                    </h4>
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
                        onShowToast?.(`Set ${ovrDate} to follow ${ovrFollowDay} timetable.`);
                      }}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2"
                    >
                      <input
                        type="date"
                        value={ovrDate}
                        onChange={(e) => setOvrDate(e.target.value)}
                        className="sm:col-span-4 px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs font-mono-num"
                      />
                      <select
                        value={ovrFollowDay}
                        onChange={(e) => setOvrFollowDay(e.target.value)}
                        className="sm:col-span-3 px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs font-semibold"
                      >
                        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((wd) => (
                          <option key={wd} value={wd}>
                            Follow {wd}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder="Label (optional)"
                        value={ovrLabel}
                        onChange={(e) => setOvrLabel(e.target.value)}
                        className="sm:col-span-3 px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs"
                      />
                      <button
                        type="submit"
                        className="sm:col-span-2 glass-jewel-olive inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </form>
                    {Object.keys(state.dayOverrides || {}).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(state.dayOverrides || {})
                          .sort(([a], [b]) => a.localeCompare(b))
                          .map(([dateKey, ovr]) => (
                            <span
                              key={dateKey}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl glass-liquid-pill text-[11px]"
                            >
                              <span className="font-mono-num font-semibold">
                                {formatPrettyDate(dateKey, true)}
                              </span>
                              <span className="text-[#8E5B12] dark:text-[#E2A84B] font-semibold">
                                → {ovr.followDay}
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
                                className="opacity-60 hover:text-[#AE422B] cursor-pointer"
                                aria-label={`Remove override on ${dateKey}`}
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* Manage Courses */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#3F4F24] dark:text-[#9AC062]">
                      Manage Courses ({state.subjects.length})
                    </h4>
                    <form onSubmit={handleAddSubject} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="text"
                        placeholder="Course Name"
                        value={newSubName}
                        onChange={(e) => setNewSubName(e.target.value)}
                        className="sm:col-span-5 px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Code (CS301)"
                        value={newSubCode}
                        onChange={(e) => setNewSubCode(e.target.value)}
                        className="sm:col-span-2 px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs font-mono-num uppercase"
                      />
                      <select
                        value={newSubType}
                        onChange={(e) => {
                          const t = e.target.value;
                          setNewSubType(t);
                          setNewSubWeight(t === 'Lab' ? 2 : 1);
                        }}
                        className="sm:col-span-2 px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs"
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
                        className="sm:col-span-1 px-2 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs font-mono-num text-center"
                        title="Hours per session"
                      />
                      <button
                        type="submit"
                        className="sm:col-span-2 glass-jewel-olive inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </form>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {state.subjects.map((sub) => (
                        <div
                          key={sub.id}
                          className="px-3 py-2 rounded-xl glass-liquid-inset flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">
                              {sub.code} · {sub.name}
                            </p>
                            <p className="text-[11px] opacity-70">
                              {sub.type} ({sub.weight}h)
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteSubject(sub.id)}
                            className="p-1 opacity-60 hover:text-[#AE422B] cursor-pointer"
                            title="Delete course"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Weekly Timetable Grid */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#3F4F24] dark:text-[#9AC062]">
                      Weekly Timetable Grid
                    </h4>
                    <WeeklyTimetableBuilder
                      subjects={state.subjects}
                      timeSlots={state.timeSlots}
                      timetable={state.timetable}
                      onChangeTimetable={(nextTimetable) =>
                        onUpdateState((prev) => ({
                          ...prev,
                          timetable: nextTimetable,
                          hasCustomTimetableEdits: true,
                        }))
                      }
                      onChangeTimeSlots={(nextSlots) =>
                        onUpdateState((prev) => ({
                          ...prev,
                          timeSlots: nextSlots,
                          hasCustomTimetableEdits: true,
                        }))
                      }
                      onOpenPdfDetector={() => {
                        setShowScheduleEditorModal(false);
                        setShowPdfDetector(true);
                      }}
                    />
                  </div>
                  </div>
                </motion.div>
              </motion.div>
            )}

            {/* 3. iOS / Browser Manual Install Hint Sheet */}
            {showIosInstallSheet && (
              <motion.div
                key="ios_install_sheet"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-3 sm:p-4 glass-modal-scrim"
                onClick={() => setShowIosInstallSheet(false)}
              >
                <motion.div
                  initial={{ opacity: 0, y: 18, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 14, scale: 0.97 }}
                  onClick={(e) => e.stopPropagation()}
                  className="relative z-[110] w-full max-w-sm glass-liquid-modal rounded-3xl p-5 space-y-3 text-center"
                >
                  <div className="w-11 h-11 rounded-2xl bg-[#3F4F24]/12 dark:bg-[#8FB359]/18 text-[#3F4F24] dark:text-[#9AC062] mx-auto flex items-center justify-center">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-medium text-[#161A11] dark:text-[#F2ECE0]">
                    Install Bunkly Offline
                  </h3>
                  <p className="text-xs text-[#4A5042] dark:text-[#A5AE98] leading-relaxed">
                    {isIos
                      ? 'In Safari, tap the Share button at the bottom of your screen, then choose “Add to Home Screen” for instant offline access.'
                      : 'Open your browser menu (⋮) and tap “Install app” or “Add to Home screen” to keep Bunkly working offline in lecture halls.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowIosInstallSheet(false)}
                    className="glass-jewel-olive w-full min-h-[42px] rounded-full text-xs font-semibold cursor-pointer"
                  >
                    Got It
                  </button>
                </motion.div>
              </motion.div>
            )}

            {/* 4. AI PDF Timetable & Calendar Importer Modal */}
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
                    onShowToast?.(
                      `Imported ${detected.subjects.length} courses & schedule!`
                    );
                  }}
                />
              </Suspense>
            )}
          </AnimatePresence>
        </ModalPortal>
      )}
    </div>
  );
}
