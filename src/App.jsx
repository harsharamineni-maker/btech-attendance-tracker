import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard,
  Sliders,
  CalendarDays,
  Settings,
  Bell,
  BellRing,
  ShieldCheck,
  LogOut,
  Loader2,
  X,
  Pin,
  Sun,
  Moon,
  Check,
} from 'lucide-react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDocFromCache, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  consumeGoogleRedirectResult,
  db,
  isFirebaseConfigured,
  signInWithImpersonationToken,
} from './firebase';
import { useTheme } from './context/ThemeContext';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import AmbientHeroCanvas from './components/three/AmbientHeroCanvas';
import LoginScreen from './components/auth/LoginScreen';
import MascotProfileOnboarding from './components/MascotProfileOnboarding';
import OnboardingWizard from './components/onboarding/OnboardingWizard';
import DashboardView from './components/dashboard/DashboardView';
import ExtraClassModal from './components/dashboard/ExtraClassModal';
import SubjectQuickHistoryModal from './components/modals/SubjectQuickHistoryModal';
import SemesterRolloverModal from './components/modals/SemesterRolloverModal';
import NotificationPromptModal from './components/modals/NotificationPromptModal';
import {
  readNotifPromptState,
  recordPromptDismiss,
  recordPromptOptIn,
  saveNotifPromptState,
  shouldAutoOpenNotifPrompt,
} from './utils/notificationPrompt';
import FooterBadge from './components/ui/FooterBadge';
import BunklyMark from './components/ui/BunklyMark';
import AmbientLightPools from './components/ui/AmbientLightPools';
import LiquidGlassDefs from './components/ui/LiquidGlassDefs';
import LiquidGlassSurface, { applyChromiumRefractClass } from './components/ui/LiquidGlassSurface';
import EclipseThemeToggle from './components/ui/EclipseThemeToggle';
import ProfileAvatar from './components/ui/ProfileAvatar';
import DesktopNavBar from './components/layout/DesktopNavBar';
import BottomNavDock from './components/layout/BottomNavDock';
import NoticesDrawer from './components/notices/NoticesDrawer';
import InteractiveTour from './components/InteractiveTour';
import TourErrorBoundary from './components/TourErrorBoundary';
import MascotCompanion from './components/MascotCompanion';
import { MascotProvider, useMascot } from './context/MascotContext';
import { getEffectiveDayInfo, planMarkAllPresentForDate } from './utils/scheduleEngine';

function MascotBridge({ apiRef }) {
  const ctx = useMascot();
  apiRef.current = ctx;
  return null;
}

const WhatIfSimulator = lazy(() => import('./components/simulator/WhatIfSimulator'));
const CalendarHistory = lazy(() => import('./components/calendar/CalendarHistory'));
const SettingsPanel = lazy(() => import('./components/settings/SettingsPanel'));
const AdminDashboard = lazy(() => import('./components/admin/AdminDashboard'));
const ProfSheetSyncModal = lazy(() => import('./components/modals/ProfSheetSyncModal'));

function TabLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading view"
      className="space-y-4 sm:space-y-5 motion-reduce:animate-none animate-pulse"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-8 h-[240px] rounded-[20px] bg-black/[0.045] dark:bg-white/[0.045] border border-black/[0.04] dark:border-white/[0.05]" />
        <div className="lg:col-span-4 h-[240px] rounded-[20px] bg-black/[0.045] dark:bg-white/[0.045] border border-black/[0.04] dark:border-white/[0.05]" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-[196px] rounded-[20px] bg-black/[0.04] dark:bg-white/[0.04] border border-black/[0.04] dark:border-white/[0.05]"
          />
        ))}
      </div>
    </div>
  );
}
import {
  doesNoticeMatchBranch,
  isNoticeExpired,
  subscribeToNotices,
} from './utils/noticesService';
import {
  calculateAttendanceStreak,
  getEntryWeight,
  getProactiveRiskAlerts,
  getSubjectWiseSummary,
  getUnmarkedPastClasses,
} from './utils/attendanceMath';
import { formatLocalDate, formatPrettyDate, getDayShort, getTodayIst, getTodayLocal, isNonTeachingDate } from './utils/dateUtils';
import { stripInlineMarkdown } from './utils/formatters';
import {
  clearBunklyLocalStorage,
  createInitialState,
  getUserStorageKey,
  loadTrackerState,
  normalizeTrackerState,
  saveTrackerState,
} from './utils/storage';
import {
  buildFullUserFirestorePayload,
  fetchActiveTimetablePacks,
  getLogEntryStorageKey,
  getSubjectComponentKey,
  hasCompletedOnboardingFromDoc,
  normalizeLogsWithMetadata,
  safePatchUserDoc,
  syncBatchLogMarks,
  syncEnrollmentNumber,
  syncLogEntryDelete,
  syncLogEntryMark,
  syncOfficialBaseline,
  syncPreferMonogram,
} from './utils/firestoreSync';
import {
  applyPackPreservingAttendance,
  evaluatePackUpdate,
  isMatchingDefaultVnitCsePreset,
  resolveMatchingActivePack,
  rolloverToNextSemester,
  VNIT_DEFAULT_CSE_PACK_ID,
} from './utils/timetablePacks';
import {
  buildPushMetadata,
  getActivePushSubscription,
  resetPushSyncDedupe,
  subscribeToPush,
  syncPushPermissionState,
  syncPushSubscription,
} from './utils/pushNotifications';
import { startPresenceHeartbeat } from './utils/presence';
import { buildDemoBTechState } from './data/demoSchedule';

const NON_LOG_SYNC_KEYS = [
  'onboarded',
  'profile',
  'studentProfile',
  'subjects',
  'timeSlots',
  'timetable',
  'holidays',
  'holidayRanges',
  'dayOverrides',
  'calendarEvents',
  'subscribedPackId',
  'subscribedPackVersion',
  'hasCustomTimetableEdits',
  'dismissedPackVersion',
  'semesterArchives',
  'readNoticeIds',
  'dismissedPinnedIds',
  'notifications',
];

function captureNonLogSnapshot(trackerState) {
  const snap = {};
  NON_LOG_SYNC_KEYS.forEach((k) => {
    snap[k] = trackerState?.[k];
  });
  return snap;
}

const BASE_TABS = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Home', icon: LayoutDashboard, tourId: 'nav-dashboard' },
  { id: 'simulator', label: 'What-If Simulator', mobileLabel: 'What-If', icon: Sliders, tourId: 'nav-whatif' },
  { id: 'calendar', label: 'Calendar & Stats', mobileLabel: 'Calendar', icon: CalendarDays, tourId: 'nav-calendar' },
  { id: 'settings', label: 'Settings', mobileLabel: 'Settings', icon: Settings, tourId: 'nav-settings' },
];

const ADMIN_UID = import.meta.env.VITE_ADMIN_UID || '';
const REDUCED_GLASS_KEY = 'btech_reduced_glass_v1';

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(isFirebaseConfigured);
  const [dataLoading, setDataLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [isImpersonating, setIsImpersonating] = useState(false);
  const [localPreviewMode, setLocalPreviewMode] = useState(false);
  const [syncStatus, setSyncStatus] = useState('idle');
  const [syncError, setSyncError] = useState('');
  const [reducedGlass, setReducedGlass] = useState(() => {
    try {
      return localStorage.getItem(REDUCED_GLASS_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    applyChromiumRefractClass();
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-reduced-glass', reducedGlass ? 'true' : 'false');
    try {
      localStorage.setItem(REDUCED_GLASS_KEY, reducedGlass ? 'true' : 'false');
    } catch {
      // Ignore storage quota error
    }
  }, [reducedGlass]);

  // Zero-re-render scroll-aware Liquid Glass chrome separation
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    let ticking = false;
    const syncScroll = () => {
      ticking = false;
      document.documentElement.dataset.scrolled = window.scrollY > 12 ? 'true' : 'false';
    };
    syncScroll();
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(syncScroll);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // rAF-throttled pointer specular glint strictly on desktop fine-pointer chrome
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return undefined;
    let rafId = 0;
    let lastTarget = null;
    let lastX = 0;
    let lastY = 0;
    const flush = () => {
      rafId = 0;
      if (!lastTarget) return;
      const rect = lastTarget.getBoundingClientRect();
      const gx = ((lastX - rect.left) / Math.max(1, rect.width)) * 100;
      const gy = ((lastY - rect.top) / Math.max(1, rect.height)) * 100;
      lastTarget.style.setProperty('--gx', `${gx.toFixed(1)}%`);
      lastTarget.style.setProperty('--gy', `${gy.toFixed(1)}%`);
      lastTarget.style.setProperty('--glint-o', '1');
    };
    const onMove = (e) => {
      const el = e.target?.closest?.('.glass-pointer-glint');
      if (lastTarget && lastTarget !== el) {
        lastTarget.style.setProperty('--glint-o', '0');
      }
      if (!el) {
        lastTarget = null;
        return;
      }
      lastTarget = el;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!rafId) rafId = requestAnimationFrame(flush);
    };
    document.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('pointermove', onMove);
    };
  }, []);

  const [state, setState] = useState(() => createInitialState());
  const [activeTab, setActiveTab] = useState('dashboard');
  const [calendarFocusDate, setCalendarFocusDate] = useState(null);
  const [pendingWhatIfDate, setPendingWhatIfDate] = useState(null);
  const [extraModalDate, setExtraModalDate] = useState(null);
  const [historyModalSubjectId, setHistoryModalSubjectId] = useState(null);
  const [rolloverModalOpen, setRolloverModalOpen] = useState(false);
  const [availablePacks, setAvailablePacks] = useState([]);
  const [profSyncModal, setProfSyncModal] = useState({ open: false, subject: null });
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [mobileProfileOpen, setMobileProfileOpen] = useState(false);
  const [desktopProfileOpen, setDesktopProfileOpen] = useState(false);
  const [headerAvatarFailed, setHeaderAvatarFailed] = useState(false);
  const [allNotices, setAllNotices] = useState([]);
  const [toast, setToast] = useState(null);
  const [orbPulseKey, setOrbPulseKey] = useState(0);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStepId, setTourStepId] = useState(null);

  const { isDark, toggleTheme } = useTheme();
  const { isOnline, justSynced } = useOnlineStatus();
  const [offlinePopoverOpen, setOfflinePopoverOpen] = useState(false);

  const [hydrationState, setHydrationState] = useState('idle'); // 'idle' | 'loading' | 'ready' | 'error'
  const [hydrationError, setHydrationError] = useState('');
  const [hydrationRetryKey, setHydrationRetryKey] = useState(0);

  const cloudHydratedRef = useRef(false);
  const cloudHydratedUidRef = useRef(null);
  const noticesUnsubRef = useRef(null);
  const presenceStopRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const tourOpenRef = useRef(false);
  tourOpenRef.current = tourOpen;
  const lastTourAttendanceRevertRef = useRef(null);
  const mascotApiRef = useRef(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;
  const userRefState = useRef(user);
  userRefState.current = user;
  const offlineMarksCountRef = useRef(0);
  const prevOnlineRef = useRef(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const legacyArrayDatesRef = useRef(new Set());
  const lastSyncedSnapshotRef = useRef(null);
  const pendingFullWriteRef = useRef(false);
  const autoAppliedPackKeyRef = useRef(null);

  useEffect(() => {
    setHeaderAvatarFailed(false);
  }, [user?.photoURL]);

  useEffect(() => {
    if (isOnline) setOfflinePopoverOpen(false);
  }, [isOnline]);

  const showToast = useCallback((message, tone = 'info', actionLabel = null, onAction = null, customDurationMs = null) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    const id = Date.now();
    // Support legacy (message, tone, onUndoFn) signature seamlessly
    const resolvedLabel = typeof actionLabel === 'function' ? '↺ Undo' : actionLabel;
    const resolvedFn = typeof actionLabel === 'function' ? actionLabel : onAction;
    setToast({ id, message, tone, actionLabel: resolvedLabel, onAction: resolvedFn });
    const duration =
      typeof customDurationMs === 'number' && customDurationMs > 0
        ? customDurationMs
        : resolvedFn
        ? tourOpenRef.current
          ? 20000
          : 6000
        : 3400;
    toastTimerRef.current = setTimeout(() => {
      setToast((curr) => (curr && curr.id === id ? null : curr));
    }, duration);
  }, []);

  const handleTogglePreferMonogram = useCallback(
    (nextVal) => {
      const clean = Boolean(nextVal);
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, preferMonogram: clean },
      }));
      if (user?.uid && db) {
        syncPreferMonogram({
          db,
          uid: user.uid,
          preferMonogram: clean,
          buildFallbackPayload: () => buildFullUserFirestorePayload(stateRef.current, user),
        }).catch(() => {});
      }
      showToast(clean ? 'Switched to Bunkly glass monogram!' : 'Using your Google profile photo.');
    },
    [user, showToast]
  );

  const handleTestDateInWhatIf = useCallback((dateIso) => {
    if (!dateIso) return;
    setPendingWhatIfDate(dateIso);
    setActiveTab('simulator');
  }, []);

  const handleOpenProfSync = useCallback((subject = null) => {
    setProfSyncModal({ open: true, subject: subject || null });
  }, []);

  const handleSaveEnrollmentNumber = useCallback(
    (rawEnrollment) => {
      const clean = String(rawEnrollment || '').trim().toUpperCase();
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, enrollmentNumber: clean },
        studentProfile: { ...(prev.studentProfile || {}), enrollmentNumber: clean },
      }));
      if (user?.uid && db) {
        syncEnrollmentNumber({
          db,
          uid: user.uid,
          enrollmentNumber: clean,
          buildFallbackPayload: () => buildFullUserFirestorePayload(user, stateRef.current),
        }).catch(() => {});
      }
    },
    [user]
  );

  const handleSaveOfficialBaseline = useCallback(
    (subject, baseline, deltaInfo = {}) => {
      if (!subject || !baseline) return;
      const subjectKey = getSubjectComponentKey(subject);
      setOrbPulseKey((k) => k + 1);
      setState((prev) => {
        const nextBaselines = {
          ...(prev.officialBaselines || {}),
          [subjectKey]: baseline,
        };
        const nextState = { ...prev, officialBaselines: nextBaselines };
        stateRef.current = nextState;
        return nextState;
      });
      if (user?.uid && db) {
        syncOfficialBaseline({
          db,
          uid: user.uid,
          subjectKey,
          baseline,
          buildFallbackPayload: () => buildFullUserFirestorePayload(user, stateRef.current),
        }).catch(() => {});
      }
      showToast(
        `Saved official baseline for ${subject.code} (${baseline.attended}/${baseline.held}).`
      );
      mascotApiRef.current?.notifyProfSheetSync?.({
        delta: deltaInfo?.delta ?? 0,
        subjectCode: subject.code,
        pct: deltaInfo?.pct ?? null,
        asOfDate: baseline.asOfDate,
      });
    },
    [user, showToast]
  );

  const handleClearOfficialBaseline = useCallback(
    (subject) => {
      if (!subject) return;
      const subjectKey = getSubjectComponentKey(subject);
      setOrbPulseKey((k) => k + 1);
      setState((prev) => {
        const nextBaselines = { ...(prev.officialBaselines || {}) };
        delete nextBaselines[subjectKey];
        if (subject.id && nextBaselines[subject.id]) delete nextBaselines[subject.id];
        const nextState = { ...prev, officialBaselines: nextBaselines };
        stateRef.current = nextState;
        return nextState;
      });
      if (user?.uid && db) {
        syncOfficialBaseline({
          db,
          uid: user.uid,
          subjectKey,
          baseline: null,
          buildFallbackPayload: () => buildFullUserFirestorePayload(user, stateRef.current),
        }).catch(() => {});
      }
      showToast(`Removed official baseline for ${subject.code}.`);
    },
    [user, showToast]
  );

  useEffect(() => {
    if (tourStepId === 'undo' && toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, [tourStepId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setMobileProfileOpen(false);
    try {
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch {
      window.scrollTo(0, 0);
    }
  }, [activeTab]);

  // Check Firebase Auth custom claim `impersonatedByAdmin` on the active session
  useEffect(() => {
    let active = true;
    if (!user?.getIdTokenResult) {
      setIsImpersonating(false);
      return undefined;
    }
    user
      .getIdTokenResult()
      .then((res) => {
        if (!active) return;
        setIsImpersonating(Boolean(res?.claims?.impersonatedByAdmin === true));
      })
      .catch(() => {
        if (active) setIsImpersonating(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const handleExitImpersonation = useCallback(async () => {
    if (auth) {
      try {
        await signOut(auth);
      } catch {
        // ignore and proceed to clean reload
      }
    }
    clearBunklyLocalStorage();
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthLoading(false);
      setDataLoading(false);
      return undefined;
    }

    let isMounted = true;
    let activeHydrationSeq = 0;
    let unsubscribe = null;

    const withTimeout = (promise, ms = 5000, label = 'Cloud Firestore request') =>
      Promise.race([
        promise,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
        ),
      ]);

    const detachActiveListeners = () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (noticesUnsubRef.current) {
        try {
          noticesUnsubRef.current();
        } catch {
          // ignore
        }
        noticesUnsubRef.current = null;
      }
      if (presenceStopRef.current) {
        try {
          presenceStopRef.current();
        } catch {
          // ignore
        }
        presenceStopRef.current = null;
      }
    };

    const attachAuthListener = () => {
      if (!isMounted) return;
      unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      const hydrationSeq = ++activeHydrationSeq;

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (!firebaseUser) {
        detachActiveListeners();
        cloudHydratedRef.current = false;
        cloudHydratedUidRef.current = null;
        resetPushSyncDedupe();
        setUser(null);
        setAllNotices([]);
        setDataLoading(false);
        setHydrationState('idle');
        setHydrationError('');
        setState(createInitialState());
        setActiveTab('dashboard');
        setSyncStatus('idle');
        setAuthLoading(false);
        return;
      }

      // Decouple Firebase Auth resolution from Firestore hydration immediately
      // and strictly block onboarding/writes until cloudHydratedUid === firebaseUser.uid.
      cloudHydratedRef.current = false;
      cloudHydratedUidRef.current = null;
      setAuthError('');
      setHydrationError('');
      setHydrationState('loading');
      setUser(firebaseUser);
      setLocalPreviewMode(false);
      setAuthLoading(false);
      setDataLoading(true);

      let hasRawLocalCache = false;
      try {
        hasRawLocalCache = Boolean(
          typeof localStorage !== 'undefined' &&
            localStorage.getItem(getUserStorageKey(firebaseUser.uid))
        );
      } catch {
        hasRawLocalCache = false;
      }
      const rawCached = hasRawLocalCache ? loadTrackerState(firebaseUser.uid) : null;
      const cachedState = normalizeTrackerState(rawCached);
      const fallbackForUser = {
        ...cachedState,
        profile: {
          ...cachedState.profile,
          studentName: cachedState.profile?.studentName || firebaseUser.displayName || '',
        },
        studentProfile: {
          branch: '',
          year: '',
          college: '',
          completed: false,
          ...(cachedState.studentProfile || {}),
          name:
            cachedState.studentProfile?.name ||
            cachedState.profile?.studentName ||
            firebaseUser.displayName ||
            '',
        },
      };

      const hasCachedState = Boolean(
        hasRawLocalCache &&
          (hasCompletedOnboardingFromDoc(cachedState) || cachedState.studentProfile?.completed)
      );

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (hasCachedState) {
          if (hasCompletedOnboardingFromDoc(fallbackForUser)) {
            fallbackForUser.onboarded = true;
            fallbackForUser.profile = { ...fallbackForUser.profile, onboardingCompleted: true };
          }
          lastSyncedSnapshotRef.current = captureNonLogSnapshot(fallbackForUser);
          setState(fallbackForUser);
          setSyncStatus('offline');
          setSyncError('');
          cloudHydratedUidRef.current = firebaseUser.uid;
          cloudHydratedRef.current = true;
          setHydrationState('ready');
          setDataLoading(false);
          return;
        }
        try {
          if (db) {
            const cachedSnap = await getDocFromCache(doc(db, 'users', firebaseUser.uid));
            if (cachedSnap?.exists() && isMounted && hydrationSeq === activeHydrationSeq) {
              const rawCachedDoc = cachedSnap.data() || {};
              legacyArrayDatesRef.current = normalizeLogsWithMetadata(
                rawCachedDoc.logs
              ).legacyArrayDates;
              const cloudData = normalizeTrackerState(rawCachedDoc);
              if (hasCompletedOnboardingFromDoc(rawCachedDoc)) {
                cloudData.onboarded = true;
                cloudData.profile = { ...cloudData.profile, onboardingCompleted: true };
                cloudData.studentProfile = { ...cloudData.studentProfile, completed: true };
              }
              if (!cloudData.profile.studentName && firebaseUser.displayName) {
                cloudData.profile.studentName = firebaseUser.displayName;
              }
              saveTrackerState(cloudData, firebaseUser.uid);
              lastSyncedSnapshotRef.current = captureNonLogSnapshot(cloudData);
              setState(cloudData);
              setSyncStatus('offline');
              setSyncError('');
              cloudHydratedUidRef.current = firebaseUser.uid;
              cloudHydratedRef.current = true;
              setHydrationState('ready');
              setDataLoading(false);
              return;
            }
          }
        } catch {
          // Offline with no cache — fall through to error/retry state below
        }
        if (isMounted && hydrationSeq === activeHydrationSeq) {
          setSyncStatus('offline');
          setHydrationError('You are offline and no saved copy was found on this device.');
          setHydrationState('error');
          setDataLoading(false);
        }
        return;
      }

      try {
        if (!db) {
          throw new Error('Cloud Firestore is not initialized.');
        }

        const userRef = doc(db, 'users', firebaseUser.uid);
        // Always read from the server on sign-in / fresh device so an empty IndexedDB cache
        // miss can NEVER misclassify a returning user as brand new.
        const snap = await withTimeout(
          getDocFromServer(userRef),
          10000,
          'Firestore server profile read'
        );
        if (!isMounted || hydrationSeq !== activeHydrationSeq) return;

        if (snap.exists()) {
          const rawCloud = snap.data() || {};
          legacyArrayDatesRef.current = normalizeLogsWithMetadata(rawCloud.logs).legacyArrayDates;
          const cloudData = normalizeTrackerState(rawCloud);
          const cloudOnboarded = hasCompletedOnboardingFromDoc(rawCloud);
          const shouldPushLocal =
            cloudData.subjects.length === 0 && hasCachedState && cachedState.subjects.length > 0;
          const resolvedData = shouldPushLocal ? cachedState : cloudData;

          if (!resolvedData.profile.studentName && firebaseUser.displayName) {
            resolvedData.profile.studentName = firebaseUser.displayName;
          }
          resolvedData.studentProfile = {
            name: '',
            branch: '',
            year: '',
            college: '',
            completed: false,
            ...(resolvedData.studentProfile || {}),
          };
          if (!resolvedData.studentProfile.name && resolvedData.profile.studentName) {
            resolvedData.studentProfile.name = resolvedData.profile.studentName;
          }

          if (cloudOnboarded || hasCompletedOnboardingFromDoc(resolvedData)) {
            resolvedData.onboarded = true;
            resolvedData.profile = { ...resolvedData.profile, onboardingCompleted: true };
            resolvedData.studentProfile = { ...resolvedData.studentProfile, completed: true };
          }

          saveTrackerState(resolvedData, firebaseUser.uid);
          lastSyncedSnapshotRef.current = captureNonLogSnapshot(resolvedData);
          setState(resolvedData);
          setSyncStatus('synced');
          setSyncError('');
          cloudHydratedUidRef.current = firebaseUser.uid;
          cloudHydratedRef.current = true;
          setHydrationState('ready');
          setDataLoading(false);

          if (
            shouldPushLocal ||
            !rawCloud.email ||
            (cloudOnboarded && rawCloud.onboarded !== true)
          ) {
            withTimeout(
              setDoc(
                userRef,
                buildFullUserFirestorePayload(resolvedData, firebaseUser),
                { merge: true }
              ),
              8000,
              'Firestore profile backfill'
            )
              .then(() => {
                legacyArrayDatesRef.current.clear();
              })
              .catch((writeErr) => {
                console.warn('Firestore backfill failed; continuing with hydrated state:', writeErr);
              });
          }
        } else {
          // Confirmed by server: genuinely brand-new user with no Firestore document yet.
          // Do NOT write empty defaults to Firestore before the user completes onboarding.
          legacyArrayDatesRef.current = new Set();
          lastSyncedSnapshotRef.current = captureNonLogSnapshot(fallbackForUser);
          setState(fallbackForUser);
          setSyncStatus('synced');
          setSyncError('');
          cloudHydratedUidRef.current = firebaseUser.uid;
          cloudHydratedRef.current = true;
          setHydrationState('ready');
          setDataLoading(false);
        }
      } catch (err) {
        console.warn('Firestore server hydration failed:', err);
        let recoveredFromCache = false;
        let resolvedFallback = null;
        if (hasCachedState) {
          resolvedFallback = fallbackForUser;
          recoveredFromCache = true;
        } else if (db) {
          try {
            const cachedSnap = await getDocFromCache(doc(db, 'users', firebaseUser.uid));
            if (cachedSnap?.exists()) {
              const rawCachedDoc = cachedSnap.data() || {};
              resolvedFallback = normalizeTrackerState(rawCachedDoc);
              if (hasCompletedOnboardingFromDoc(rawCachedDoc)) {
                resolvedFallback.onboarded = true;
                resolvedFallback.profile = {
                  ...resolvedFallback.profile,
                  onboardingCompleted: true,
                };
                resolvedFallback.studentProfile = {
                  ...resolvedFallback.studentProfile,
                  completed: true,
                };
              }
              recoveredFromCache = true;
            }
          } catch {
            // No cached snapshot available
          }
        }
        if (!isMounted || hydrationSeq !== activeHydrationSeq) return;

        if (recoveredFromCache && resolvedFallback) {
          saveTrackerState(resolvedFallback, firebaseUser.uid);
          lastSyncedSnapshotRef.current = captureNonLogSnapshot(resolvedFallback);
          setState(resolvedFallback);
          setSyncStatus('offline');
          setSyncError(
            typeof navigator !== 'undefined' && !navigator.onLine
              ? ''
              : err?.message || 'Using offline copy — could not reach Cloud Firestore.'
          );
          cloudHydratedUidRef.current = firebaseUser.uid;
          cloudHydratedRef.current = true;
          setHydrationState('ready');
          setDataLoading(false);
        } else {
          // CRITICAL: NEVER treat a failed Firestore read as a new user and NEVER enable writes.
          cloudHydratedRef.current = false;
          cloudHydratedUidRef.current = null;
          setSyncStatus('offline');
          setHydrationError(
            err?.message || 'Could not load your account from Cloud Firestore. Please retry.'
          );
          setHydrationState('error');
          setDataLoading(false);
        }
      }
    });
    };

    // Clean-boot impersonation handoff BEFORE attaching normal auth hydration listener
    let pendingImpersonateToken = '';
    try {
      if (typeof sessionStorage !== 'undefined') {
        pendingImpersonateToken = sessionStorage.getItem('bunkly_impersonate_token') || '';
        if (pendingImpersonateToken) {
          sessionStorage.removeItem('bunkly_impersonate_token');
        }
      }
    } catch {
      pendingImpersonateToken = '';
    }

    if (pendingImpersonateToken) {
      signInWithImpersonationToken(pendingImpersonateToken)
        .catch((err) => {
          if (!isMounted) return;
          console.error('Impersonation custom token sign-in failed:', err?.code, err?.message, err);
          setAuthError(`[${err?.code || 'auth/custom-token-failed'}] ${err?.message || 'Custom token sign-in failed.'}`);
        })
        .finally(() => {
          attachAuthListener();
        });
    } else {
      consumeGoogleRedirectResult().catch((err) => {
        if (!isMounted) return;
        console.error('Google redirect Sign-In error:', err?.code, err?.message, err);
        const code = err?.code || 'auth/redirect-error';
        setAuthError(`[${code}] ${err?.message || 'Google Sign-In redirect failed.'}`);
      });
      attachAuthListener();
    }

    return () => {
      isMounted = false;
      if (typeof unsubscribe === 'function') unsubscribe();
      detachActiveListeners();
    };
  }, [hydrationRetryKey]);

  // Real-time subscription to Admin Broadcast Notices
  useEffect(() => {
    if (noticesUnsubRef.current) {
      try {
        noticesUnsubRef.current();
      } catch {
        // ignore
      }
      noticesUnsubRef.current = null;
    }
    if (!user || !db) {
      setAllNotices([]);
      return undefined;
    }
    const unsub = subscribeToNotices((list) => {
      setAllNotices(list);
    });
    noticesUnsubRef.current = unsub;
    return () => {
      if (noticesUnsubRef.current === unsub) {
        noticesUnsubRef.current = null;
      }
      unsub();
    };
  }, [user]);

  // Fetch versioned official timetable packs (graceful offline & permission-denied fallback)
  const refreshTimetablePacks = useCallback(async () => {
    if (!db) return;
    const res = await fetchActiveTimetablePacks(db);
    if (Array.isArray(res?.packs)) {
      setAvailablePacks(res.packs);
    }
  }, []);

  useEffect(() => {
    if (!user || !db) return;
    refreshTimetablePacks();
  }, [user, refreshTimetablePacks]);

  // Auto-link legacy VNIT Sem 2 CSE accounts to the canonical active pack (falling back to vnit-cse-sem2-2027)
  useEffect(() => {
    if (dataLoading || (!user && !localPreviewMode)) return;
    if (user && hydrationState !== 'ready') return;
    if (!state.profile?.onboardingCompleted || state.subscribedPackId) return;
    if (isMatchingDefaultVnitCsePreset(state)) {
      const resolved = resolveMatchingActivePack(state, availablePacks);
      const targetId = resolved.pack?.packId || VNIT_DEFAULT_CSE_PACK_ID;
      const targetVer = resolved.pack ? Math.max(1, Number(resolved.pack.version) || 1) : 1;
      setState((prev) =>
        prev.subscribedPackId
          ? prev
          : {
              ...prev,
              subscribedPackId: targetId,
              subscribedPackVersion: targetVer,
            }
      );
    }
  }, [dataLoading, user, localPreviewMode, hydrationState, availablePacks, state.profile?.onboardingCompleted, state.subscribedPackId, state.subjects, state.studentProfile, state.profile?.branch, state.profile?.semesterStart]);

  // Evaluate official pack updates (handles active direct match AND legacy/inactive pack re-linking)
  const packEvaluation = useMemo(() => {
    if (availablePacks.length === 0) return { action: 'none', pack: null, reason: 'none' };
    if (!state.profile?.onboardingCompleted) return { action: 'none', pack: null, reason: 'not-onboarded' };
    const resolved = resolveMatchingActivePack(state, availablePacks);
    if (!resolved.pack) return { action: 'none', pack: null, reason: resolved.reason || 'not-found' };
    return evaluatePackUpdate({
      userPackId: state.subscribedPackId,
      userPackVersion: state.subscribedPackVersion,
      hasCustomEdits: state.hasCustomTimetableEdits,
      dismissedPackVersion: state.dismissedPackVersion,
      remotePack: resolved.pack,
      todayIst: getTodayIst(),
      semesterStart: state.profile?.semesterStart || '',
      currentSemesterEnd: state.profile?.semesterEnd || '',
      isLegacyRelink: resolved.isLegacyRelink,
    });
  }, [
    availablePacks,
    state.profile?.onboardingCompleted,
    state.profile?.semesterStart,
    state.profile?.semesterEnd,
    state.profile?.branch,
    state.studentProfile,
    state.subscribedPackId,
    state.subscribedPackVersion,
    state.hasCustomTimetableEdits,
    state.dismissedPackVersion,
  ]);

  useEffect(() => {
    if (dataLoading || (!user && !localPreviewMode)) return;
    if (user && hydrationState !== 'ready') return;
    if (packEvaluation.action !== 'auto-apply' || !packEvaluation.pack) return;
    const key = `${packEvaluation.pack.packId}@${packEvaluation.pack.version}@${packEvaluation.pack.semesterEnd || ''}`;
    if (autoAppliedPackKeyRef.current === key) return;
    autoAppliedPackKeyRef.current = key;
    pendingFullWriteRef.current = true;
    const targetPack = packEvaluation.pack;
    setState((prev) => applyPackPreservingAttendance(prev, targetPack));
    showToast(
      packEvaluation.isLegacyRelink
        ? `Linked to official pack ${targetPack.packId} (v${targetPack.version}).`
        : `Official VNIT timetable updated (v${targetPack.version}): ${
            targetPack.changelog || 'Schedule synced.'
          }`
    );
  }, [packEvaluation, dataLoading, user, localPreviewMode, hydrationState, showToast]);

  const packUpdateBanner =
    packEvaluation.action === 'prompt-banner' ? packEvaluation.pack : null;

  useEffect(() => {
    if (user) {
      // Strictly block BOTH localStorage and Firestore writes until cloud hydration succeeds for this uid.
      const isHydratedForUser =
        cloudHydratedRef.current &&
        cloudHydratedUidRef.current === user.uid &&
        hydrationState === 'ready';
      if (!isHydratedForUser) return undefined;
      saveTrackerState(state, user.uid);
      if (!db) return undefined;

      const forceFullWrite = pendingFullWriteRef.current;
      const prevSnap = lastSyncedSnapshotRef.current || {};
      const diffPatch = {};
      let hasNonLogChanges = false;

      NON_LOG_SYNC_KEYS.forEach((key) => {
        if (prevSnap[key] !== state[key]) {
          diffPatch[key] = state[key];
          hasNonLogChanges = true;
        }
      });

      // Attendance logs & mascotBond sync via their own atomic FieldPath / increment / arrayUnion ops.
      if (!forceFullWrite && !hasNonLogChanges) return undefined;

      setSyncStatus('syncing');
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

      const uidSnapshot = user.uid;
      debounceTimerRef.current = setTimeout(async () => {
        try {
          const userRef = doc(db, 'users', uidSnapshot);
          if (pendingFullWriteRef.current) {
            pendingFullWriteRef.current = false;
            await setDoc(userRef, buildFullUserFirestorePayload(stateRef.current, user), {
              merge: true,
            });
            legacyArrayDatesRef.current.clear();
          } else {
            await safePatchUserDoc(
              userRef,
              {
                ...diffPatch,
                email: user.email || '',
                displayName: user.displayName || stateRef.current.profile?.studentName || '',
                photoURL: user.photoURL || '',
                lastSyncedAt: serverTimestamp(),
                lastUpdated: serverTimestamp(),
              },
              () => buildFullUserFirestorePayload(stateRef.current, user)
            );
          }
          lastSyncedSnapshotRef.current = captureNonLogSnapshot(stateRef.current);
          setSyncStatus('synced');
          setSyncError('');
        } catch (err) {
          setSyncStatus('offline');
          setSyncError(err?.message || 'Cloud sync blocked or offline.');
        }
      }, 650);

      return () => {
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      };
    }

    if (localPreviewMode) {
      saveTrackerState(state, null);
    }

    return undefined;
  }, [state, user, localPreviewMode, hydrationState]);

  // Firestore persistentLocalCache automatically replays queued updateDoc/deleteField/increment
  // mutations on reconnect; stamp lastSyncedAt cleanly without overwriting concurrent logs.
  useEffect(() => {
    const wasOnline = prevOnlineRef.current;
    prevOnlineRef.current = isOnline;
    if (wasOnline === isOnline) return;

    if (!isOnline) {
      if (user) setSyncStatus('offline');
      mascotApiRef.current?.notifyNetworkChange?.({
        isOnline: false,
        loggedWhileOffline: offlineMarksCountRef.current,
      });
      return;
    }

    const loggedCount = offlineMarksCountRef.current;
    offlineMarksCountRef.current = 0;
    mascotApiRef.current?.notifyNetworkChange?.({
      isOnline: true,
      loggedWhileOffline: loggedCount,
    });

    if (
      user &&
      cloudHydratedRef.current &&
      cloudHydratedUidRef.current === user.uid &&
      hydrationState === 'ready' &&
      db
    ) {
      setSyncStatus('syncing');
      const userRef = doc(db, 'users', user.uid);
      safePatchUserDoc(
        userRef,
        {
          lastSyncedAt: serverTimestamp(),
          lastUpdated: serverTimestamp(),
        },
        () => buildFullUserFirestorePayload(stateRef.current, user)
      )
        .then(() => {
          setSyncStatus('synced');
          setSyncError('');
        })
        .catch((err) => {
          setSyncStatus('offline');
          setSyncError(err?.message || 'Cloud sync retry failed.');
        });
    }
  }, [isOnline, user]);

  const handleEnterLocalPreview = () => {
    setState(loadTrackerState(null));
    setLocalPreviewMode(true);
    setActiveTab('dashboard');
  };

  const handleSignOut = async () => {
    const signingOutUid = user?.uid || null;

    // 1. Detach all active Firestore listeners and cancel pending auto-saves BEFORE signOut(auth)
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (noticesUnsubRef.current) {
      try {
        noticesUnsubRef.current();
      } catch {
        // ignore
      }
      noticesUnsubRef.current = null;
    }
    if (presenceStopRef.current) {
      try {
        presenceStopRef.current();
      } catch {
        // ignore
      }
      presenceStopRef.current = null;
    }

    // 2. Clear hydration gate immediately so no React state reset can ever write back to Firestore
    cloudHydratedRef.current = false;
    cloudHydratedUidRef.current = null;

    // 3. Sign out from Firebase Auth
    if (auth && user) {
      try {
        await signOut(auth);
      } catch {
        // Proceed with local cleanup
      }
    }

    // 4. Clear only local session/cache keys safely after detaching listeners
    if (signingOutUid) {
      try {
        localStorage.removeItem(getUserStorageKey(signingOutUid));
      } catch {
        // ignore storage errors
      }
    }

    resetPushSyncDedupe();
    setAllNotices([]);
    setUser(null);
    setLocalPreviewMode(false);
    setHydrationState('idle');
    setHydrationError('');
    setDataLoading(false);
    setTourOpen(false);
    setTourStepId(null);
    lastTourAttendanceRevertRef.current = null;
    setState(createInitialState());
    setActiveTab('dashboard');
    setSyncStatus('idle');
    showToast('Signed out cleanly.');
  };

  const todayIso = getTodayLocal();

  const subjectSummary = useMemo(
    () =>
      getSubjectWiseSummary(
        state.subjects,
        state.logs,
        state.profile,
        {},
        state.timetable,
        state.holidays || [],
        todayIso,
        state.dayOverrides || {},
        state.officialBaselines || {},
        state.holidayRanges || []
      ),
    [
      state.subjects,
      state.logs,
      state.profile,
      state.timetable,
      state.holidays,
      state.holidayRanges,
      state.dayOverrides,
      state.officialBaselines,
      todayIso,
    ]
  );

  const streak = useMemo(
    () => calculateAttendanceStreak(state.logs, todayIso),
    [state.logs, todayIso]
  );

  const [notifPromptState, setNotifPromptState] = useState(() => readNotifPromptState());
  const [notifPromptOpen, setNotifPromptOpen] = useState(false);
  const notifSessionTriggeredRef = useRef(false);
  const notifAutoTimerRef = useRef(null);
  const notifPromptStateRef = useRef(notifPromptState);
  notifPromptStateRef.current = notifPromptState;

  const isAnyBlockingModalOpen = Boolean(
    authLoading ||
      dataLoading ||
      !state.profile?.onboardingCompleted ||
      !state.studentProfile?.completed ||
      state.profile?.tourStatus === 'pending' ||
      tourOpen ||
      noticesOpen ||
      extraModalDate ||
      profSyncModal.open ||
      mobileProfileOpen
  );
  const isAnyBlockingModalOpenRef = useRef(isAnyBlockingModalOpen);
  isAnyBlockingModalOpenRef.current = isAnyBlockingModalOpen;

  const tryOpenNotifPromptOnFirstLog = useCallback(() => {
    if (notifSessionTriggeredRef.current) return;
    if (activeTabRef.current !== 'dashboard') return;
    const allowed = shouldAutoOpenNotifPrompt({
      state: stateRef.current,
      promptState: notifPromptStateRef.current,
      todayIso: formatLocalDate(new Date()),
      hasOtherModalOpen: isAnyBlockingModalOpenRef.current,
      hasSubjects: (stateRef.current?.subjects?.length || 0) > 0,
    });
    if (!allowed) return;
    if (notifAutoTimerRef.current) {
      clearTimeout(notifAutoTimerRef.current);
      notifAutoTimerRef.current = null;
    }
    notifSessionTriggeredRef.current = true;
    window.setTimeout(() => setNotifPromptOpen(true), 450);
  }, []);

  // Peak-intent fallback: open smoothly after 2.5s settle on Dashboard if eligible
  useEffect(() => {
    if (notifSessionTriggeredRef.current || notifPromptOpen) return undefined;
    if ((!user && !localPreviewMode) || activeTab !== 'dashboard') return undefined;
    const allowed = shouldAutoOpenNotifPrompt({
      state,
      promptState: notifPromptState,
      todayIso,
      hasOtherModalOpen: isAnyBlockingModalOpen,
      hasSubjects: (state.subjects?.length || 0) > 0,
    });
    if (!allowed) return undefined;

    notifAutoTimerRef.current = window.setTimeout(() => {
      if (notifSessionTriggeredRef.current || isAnyBlockingModalOpenRef.current) return;
      notifSessionTriggeredRef.current = true;
      setNotifPromptOpen(true);
    }, 2500);
    return () => {
      if (notifAutoTimerRef.current) {
        clearTimeout(notifAutoTimerRef.current);
        notifAutoTimerRef.current = null;
      }
    };
  }, [
    user,
    localPreviewMode,
    activeTab,
    state,
    notifPromptState,
    notifPromptOpen,
    todayIso,
    isAnyBlockingModalOpen,
  ]);

  const handleDismissNotifPrompt = useCallback(() => {
    setNotifPromptOpen(false);
    setNotifPromptState((prev) => saveNotifPromptState(recordPromptDismiss(prev, new Date())));
  }, []);

  const handleEnableNotificationsFromModal = useCallback(
    async ({ lockScreenStyle = 'companion', frequency = '2x' } = {}) => {
      const style = lockScreenStyle === 'discreet' ? 'discreet' : 'companion';
      const freq = frequency === '3x' ? '3x' : '2x';
      const res = await subscribeToPush();

      if (res.ok && res.subscription) {
        let nextState = stateRef.current;
        setState((prev) => {
          nextState = {
            ...prev,
            notifications: {
              ...prev.notifications,
              enabled: true,
              pushSubscribed: true,
              lockScreenStyle: style,
              frequency: freq,
            },
          };
          return nextState;
        });
        if (userRefState.current?.uid) {
          const meta = buildPushMetadata({
            state: nextState,
            subjectSummary,
            user: userRefState.current,
            streak,
          });
          await syncPushSubscription({
            uid: userRefState.current.uid,
            subscription: res.subscription,
            metadata: meta,
            action: 'upsert',
            force: true,
          });
        }
        setNotifPromptState((prev) => saveNotifPromptState(recordPromptOptIn(prev)));
        window.setTimeout(() => setNotifPromptOpen(false), 900);
        showToast('Smart reminders enabled!');
        return { ok: true };
      }

      if (res.reason === 'missing_vapid') {
        setState((prev) => ({
          ...prev,
          notifications: {
            ...prev.notifications,
            enabled: true,
            pushSubscribed: false,
            lockScreenStyle: style,
            frequency: freq,
          },
        }));
        setNotifPromptState((prev) => saveNotifPromptState(recordPromptOptIn(prev)));
        window.setTimeout(() => setNotifPromptOpen(false), 900);
        showToast('Reminder preferences saved (server push keys pending).');
        return { ok: true };
      }

      if (res.reason === 'permission_denied') return { ok: false, reason: 'permission_denied' };

      showToast('Open Settings → Daily Reminders to configure notifications.', 'info');
      setNotifPromptOpen(false);
      setActiveTab('settings');
      window.setTimeout(() => {
        document.getElementById('daily-reminders')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 180);
      return { ok: false, reason: res.reason || 'unsupported' };
    },
    [showToast, subjectSummary, streak]
  );

  // Ultra-light online presence heartbeat (strictly hydrated visible tabs, <= 1 write / 2 min)
  useEffect(() => {
    if (presenceStopRef.current) {
      try {
        presenceStopRef.current();
      } catch {
        // ignore
      }
      presenceStopRef.current = null;
    }
    const canHeartbeat =
      Boolean(user?.uid && db) &&
      hydrationState === 'ready' &&
      cloudHydratedUidRef.current === user?.uid;
    if (!canHeartbeat) return undefined;
    const userRef = doc(db, 'users', user.uid);
    const stop = startPresenceHeartbeat({
      writePresence: (presence) => setDoc(userRef, { presence }, { merge: true }),
      makeTimestamp: () => serverTimestamp(),
    });
    presenceStopRef.current = stop;
    return () => {
      if (presenceStopRef.current === stop) {
        presenceStopRef.current = null;
      }
      stop?.();
    };
  }, [user?.uid, hydrationState]);

  // Sync real browser notification permission state (denied / lost subscription) safely & deduped
  useEffect(() => {
    if (!user?.uid || typeof window === 'undefined') return undefined;
    let permStatus = null;
    const runCheck = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      syncPushPermissionState({
        uid: user.uid,
        previouslyEnabled: Boolean(
          stateRef.current?.notifications?.enabled || stateRef.current?.notifications?.pushSubscribed
        ),
      }).catch(() => {});
    };
    runCheck();
    const onVis = () => {
      if (document.visibilityState === 'visible') runCheck();
    };
    document.addEventListener('visibilitychange', onVis);
    try {
      if (navigator.permissions?.query) {
        navigator.permissions
          .query({ name: 'notifications' })
          .then((status) => {
            permStatus = status;
            status.onchange = runCheck;
          })
          .catch(() => {});
      }
    } catch {
      // Safari / iOS may throw on permissions.query('notifications')
    }
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      if (permStatus) permStatus.onchange = null;
    };
  }, [user?.uid]);

  // Keep lightweight pushSubscriptions/{uid} metadata synced (1.5s debounce + hash dedupe)
  useEffect(() => {
    if (!user?.uid || !state.notifications?.enabled || !state.notifications?.pushSubscribed) return undefined;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return undefined;

    const timer = window.setTimeout(async () => {
      try {
        const sub = await getActivePushSubscription();
        if (!sub) return;
        const meta = buildPushMetadata({ state, subjectSummary, user, streak });
        await syncPushSubscription({
          uid: user.uid,
          subscription: sub.toJSON(),
          metadata: meta,
          action: 'upsert',
        });
      } catch {
        // Silent background metadata refresh
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [
    user,
    state.notifications?.enabled,
    state.notifications?.pushSubscribed,
    state.notifications?.frequency,
    state.notifications?.lockScreenStyle,
    state.notifications?.lastCompletedDate,
    state.profile?.companionId,
    state.profile?.companionMode,
    state.timetable,
    state.holidays,
    subjectSummary?.dangerSubjects,
    streak,
  ]);

  const riskAlerts = useMemo(
    () =>
      getProactiveRiskAlerts(
        state.subjects,
        state.logs,
        state.timetable,
        state.profile,
        todayIso,
        state.holidays || [],
        state.dayOverrides || {},
        subjectSummary.subjectStatsMap,
        state.officialBaselines || {},
        state.holidayRanges || []
      ),
    [
      state.subjects,
      state.logs,
      state.timetable,
      state.profile,
      todayIso,
      state.holidays,
      state.holidayRanges,
      state.dayOverrides,
      state.officialBaselines,
      subjectSummary.subjectStatsMap,
    ]
  );

  const unmarkedClasses = useMemo(
    () =>
      getUnmarkedPastClasses(
        state.subjects,
        state.logs,
        state.timetable,
        state.profile,
        todayIso,
        state.holidays || [],
        state.dayOverrides || {},
        state.holidayRanges || []
      ),
    [
      state.subjects,
      state.logs,
      state.timetable,
      state.profile,
      todayIso,
      state.holidays,
      state.holidayRanges,
      state.dayOverrides,
    ]
  );

  useEffect(() => {
    if (
      (!user && !localPreviewMode) ||
      !state.profile.onboardingCompleted ||
      !state.notifications.enabled
    ) {
      return undefined;
    }

    const checkReminder = () => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;
      const currentDayIso = formatLocalDate(now);
      if (
        hhmm === state.notifications.reminderTime &&
        state.notifications.lastNotifiedDate !== currentDayIso
      ) {
        triggerNotification(
          'Daily Attendance Check-In',
          'Take 10 seconds to log today’s lectures and labs.'
        );
        setState((prev) => ({
          ...prev,
          notifications: { ...prev.notifications, lastNotifiedDate: currentDayIso },
        }));
      }
    };

    const interval = setInterval(checkReminder, 25000);
    return () => clearInterval(interval);
  }, [
    user,
    localPreviewMode,
    state.profile.onboardingCompleted,
    state.notifications.enabled,
    state.notifications.reminderTime,
    state.notifications.lastNotifiedDate,
  ]);

  const triggerNotification = (title, body) => {
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(title, { body });
      } catch {
        // Fallback to toast
      }
    }
    showToast(`${title}: ${body}`);
  };

  const triggerAttendanceMascot = useCallback(
    ({ dateIso, subject, weight, newStatus, prevSnapshot = null, justMarkedEntry = null }) => {
      if (tourOpenRef.current || !newStatus || !mascotApiRef.current) return;
      const curr = stateRef.current;
      const odCounts = curr.profile?.odCountsAsPresent !== false;
      const targetPct = Number(curr.profile?.targetPercentage) || 75;

      const isAtt = (st) => st === 'present' || (st === 'od' && odCounts);
      const isCond = (st) => st === 'present' || st === 'absent' || (st === 'od' && odCounts);

      const beforeStats = subjectSummary.subjectStatsMap?.[subject.id];
      const prevW = prevSnapshot ? Number(prevSnapshot.weight || subject.weight || 1) : 0;
      const prevAtt = prevSnapshot && isAtt(prevSnapshot.status) ? prevW : 0;
      const prevCond = prevSnapshot && isCond(prevSnapshot.status) ? prevW : 0;
      const nextAtt = isAtt(newStatus) ? Number(weight || 1) : 0;
      const nextCond = isCond(newStatus) ? Number(weight || 1) : 0;

      const afterAttended = Math.max(0, (beforeStats?.attended || 0) - prevAtt + nextAtt);
      const afterTotal = Math.max(0, (beforeStats?.total || 0) - prevCond + nextCond);
      const afterPct = afterTotal > 0 ? (afterAttended / afterTotal) * 100 : null;
      const p = targetPct / 100;
      const unitWeight = Math.max(1, Number(subject.weight || weight) || 1);
      const safeBunks =
        afterTotal > 0 && afterAttended / afterTotal >= p - 1e-9
          ? Math.max(0, Math.floor((afterAttended / p - afterTotal) / unitWeight + 1e-9))
          : 0;
      const neededClasses =
        afterTotal > 0 && afterAttended / afterTotal < p - 1e-9
          ? Math.max(
              1,
              Math.ceil(
                (p * afterTotal - afterAttended) / Math.max(1e-9, 1 - p) / unitWeight - 1e-9
              )
            )
          : 0;
      const prevAbsentCount = (curr.logs?.[dateIso] || []).filter(
        (l) => l?.status === 'absent' && (!prevSnapshot || l.id !== prevSnapshot.id)
      ).length;
      const sameDayAbsentCount = prevAbsentCount + (newStatus === 'absent' ? 1 : 0);

      const wasSulkingYesterday =
        (mascotApiRef.current.missedSummary?.missedYesterdayCount || 0) > 0 &&
        dateIso === mascotApiRef.current.missedSummary?.yesterdayIso;

      if (wasSulkingYesterday && isCond(newStatus)) {
        mascotApiRef.current.recordAttendanceEvent({
          actionType: 'present',
          dateIso,
          subjectCode: subject.code,
          afterPct,
          safeBunks,
          neededClasses,
          wasSulkingYesterday: true,
        });
        return;
      }

      if (dateIso < todayIso && activeTabRef.current === 'calendar' && isCond(newStatus)) {
        mascotApiRef.current.recordAttendanceEvent({
          actionType: 'past_fix',
          dateIso,
          subjectCode: subject.code,
          afterPct,
          safeBunks,
          neededClasses,
        });
        return;
      }

      if (isAtt(newStatus)) {
        const justRecovered75 = Boolean(
          beforeStats?.total > 0 &&
            beforeStats.percentage + 1e-9 < targetPct &&
            afterPct !== null &&
            afterPct + 1e-9 >= targetPct
        );

        let allTodayDone = false;
        if (dateIso === todayIso) {
          const todaySlots = getEffectiveDayInfo(todayIso, curr).slots || [];
          if (todaySlots.length > 0) {
            const todayLogs = curr.logs?.[todayIso] || [];
            allTodayDone = todaySlots.every((slot) => {
              if (
                justMarkedEntry &&
                (slot.id === justMarkedEntry.id ||
                  (slot.slotId === justMarkedEntry.slotId &&
                    slot.subjectId === justMarkedEntry.subjectId))
              ) {
                return true;
              }
              return todayLogs.some(
                (l) =>
                  !l.isExtra &&
                  (l.timetableEntryId === slot.id ||
                    (l.slotId === slot.slotId && l.subjectId === slot.subjectId))
              );
            });
          }
        }

        if (allTodayDone && dateIso === todayIso) {
          setState((prev) =>
            prev.notifications?.lastCompletedDate === todayIso
              ? prev
              : {
                  ...prev,
                  notifications: {
                    ...prev.notifications,
                    lastCompletedDate: todayIso,
                  },
                }
          );
        }

        mascotApiRef.current.recordAttendanceEvent({
          actionType: newStatus,
          dateIso,
          subjectCode: subject.code,
          subjectId: subject.id,
          slotId: justMarkedEntry?.slotId || justMarkedEntry?.id || null,
          afterPct,
          safeBunks,
          neededClasses,
          justRecovered75,
          allTodayDone,
        });
      } else if (newStatus === 'absent') {
        mascotApiRef.current.recordAttendanceEvent({
          actionType: 'absent',
          dateIso,
          subjectCode: subject.code,
          subjectId: subject.id,
          slotId: justMarkedEntry?.slotId || justMarkedEntry?.id || null,
          afterPct,
          safeBunks,
          neededClasses,
          sameDayAbsentCount,
        });
      }
    },
    [todayIso, subjectSummary.subjectStatsMap]
  );

  const dispatchAtomicLogWrite = useCallback((dateIso, entry, updatedDayLogs = null) => {
    const activeUser = userRefState.current;
    if (!activeUser || !db || !dateIso || !entry) return;
    const isLegacyDay = legacyArrayDatesRef.current.has(dateIso);
    if (isLegacyDay) legacyArrayDatesRef.current.delete(dateIso);
    setSyncStatus(isOnlineRef.current ? 'syncing' : 'offline');

    syncLogEntryMark({
      db,
      uid: activeUser.uid,
      dateIso,
      entry,
      promoteDayLogs: isLegacyDay ? updatedDayLogs || stateRef.current.logs?.[dateIso] || [entry] : null,
      buildFallbackPayload: () => buildFullUserFirestorePayload(stateRef.current, activeUser),
    })
      .then(() => {
        setSyncStatus('synced');
        setSyncError('');
      })
      .catch((err) => {
        setSyncStatus('offline');
        setSyncError(err?.message || 'Cloud log update pending.');
      });
  }, []);

  const dispatchAtomicLogDelete = useCallback((dateIso, entry, remainingDayLogs = null) => {
    const activeUser = userRefState.current;
    if (!activeUser || !db || !dateIso || !entry) return;
    const isLegacyDay = legacyArrayDatesRef.current.has(dateIso);
    if (isLegacyDay) legacyArrayDatesRef.current.delete(dateIso);
    setSyncStatus(isOnlineRef.current ? 'syncing' : 'offline');

    syncLogEntryDelete({
      db,
      uid: activeUser.uid,
      dateIso,
      entry,
      promoteDayLogs: isLegacyDay ? remainingDayLogs || stateRef.current.logs?.[dateIso] || [] : null,
      buildFallbackPayload: () => buildFullUserFirestorePayload(stateRef.current, activeUser),
    })
      .then(() => {
        setSyncStatus('synced');
        setSyncError('');
      })
      .catch((err) => {
        setSyncStatus('offline');
        setSyncError(err?.message || 'Cloud delete pending.');
      });
  }, []);

  useEffect(() => {
    if (!desktopProfileOpen && !mobileProfileOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setDesktopProfileOpen(false);
        setMobileProfileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [desktopProfileOpen, mobileProfileOpen]);

  const handleLogScheduledClass = (dateIso, ttEntry, subject, weight, newStatus) => {
    const semStartGuard = stateRef.current.profile?.semesterStart || '';
    if (
      semStartGuard &&
      getTodayIst() < semStartGuard &&
      newStatus !== null &&
      !tourOpenRef.current
    ) {
      showToast(
        `Classes start ${formatPrettyDate(semStartGuard)} — try skipping scenarios in What-If Simulator instead.`,
        'info',
        'Open What-If',
        () => {
          setActiveTab('simulator');
          setToast(null);
        }
      );
      return;
    }
    const currDayLogs = stateRef.current.logs?.[dateIso] || [];
    const prevIdx = currDayLogs.findIndex(
      (l) =>
        !l.isExtra &&
        (l.timetableEntryId === ttEntry.id ||
          (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId))
    );
    const prevSnapshot = prevIdx !== -1 ? { ...currDayLogs[prevIdx] } : null;
    const targetLogId = prevSnapshot
      ? prevSnapshot.id
      : `log_${dateIso}_${ttEntry.id}_${Date.now()}`;
    const nowMs = Date.now();
    const entryObj =
      newStatus === null
        ? null
        : {
            id: targetLogId,
            timetableEntryId: ttEntry.id,
            subjectId: subject.id,
            slotId: ttEntry.slotId,
            weight,
            status: newStatus,
            isExtra: false,
            firestoreKey: prevSnapshot?.firestoreKey || getLogEntryStorageKey({ timetableEntryId: ttEntry.id, isExtra: false }),
            createdAt: nowMs,
            timestamp: nowMs,
          };

    const nextDayPreview = [...currDayLogs];
    if (newStatus === null) {
      if (prevIdx !== -1) nextDayPreview.splice(prevIdx, 1);
    } else if (prevIdx !== -1) {
      nextDayPreview[prevIdx] = entryObj;
    } else {
      nextDayPreview.push(entryObj);
    }

    setOrbPulseKey((k) => k + 1);
    setState((prev) => {
      const dayLogs = [...(prev.logs[dateIso] || [])];
      const existingIdx = dayLogs.findIndex(
        (l) =>
          !l.isExtra &&
          (l.timetableEntryId === ttEntry.id ||
            (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId))
      );

      if (newStatus === null) {
        if (existingIdx !== -1) dayLogs.splice(existingIdx, 1);
      } else {
        if (existingIdx !== -1) dayLogs[existingIdx] = entryObj;
        else dayLogs.push(entryObj);
      }

      return {
        ...prev,
        logs: {
          ...prev.logs,
          [dateIso]: dayLogs,
        },
      };
    });

    if (newStatus === null) {
      if (prevSnapshot) {
        dispatchAtomicLogDelete(dateIso, prevSnapshot, nextDayPreview);
      }
    } else {
      dispatchAtomicLogWrite(dateIso, entryObj, nextDayPreview);
    }

    if (newStatus !== null) {
      if (!isOnlineRef.current) {
        offlineMarksCountRef.current += 1;
      }
      const undoFn = () => {
        setOrbPulseKey((k) => k + 1);
        const currUndoLogs = [...(stateRef.current.logs?.[dateIso] || [])].filter(
          (l) => l.id !== targetLogId
        );
        if (prevSnapshot) currUndoLogs.push(prevSnapshot);

        setState((prev) => {
          const dayLogs = [...(prev.logs[dateIso] || [])].filter((l) => l.id !== targetLogId);
          if (prevSnapshot) {
            dayLogs.push(prevSnapshot);
          }
          return {
            ...prev,
            logs: { ...prev.logs, [dateIso]: dayLogs },
          };
        });
        if (prevSnapshot) {
          dispatchAtomicLogWrite(dateIso, prevSnapshot, currUndoLogs);
        } else {
          dispatchAtomicLogDelete(dateIso, entryObj, currUndoLogs);
        }
        setToast(null);
        if (!tourOpenRef.current) {
          mascotApiRef.current?.recordAttendanceEvent({ actionType: 'undo' });
        }
      };
      lastTourAttendanceRevertRef.current = undoFn;
      const statusLabel =
        newStatus === 'present'
          ? 'Present'
          : newStatus === 'absent'
          ? 'Absent'
          : newStatus === 'od'
          ? 'OD'
          : 'Cancelled';
      showToast(
        `Marked ${statusLabel} · ${subject.code} (${weight}h)`,
        'info',
        '↺ Undo',
        undoFn
      );
      triggerAttendanceMascot({
        dateIso,
        subject,
        weight,
        newStatus,
        prevSnapshot,
        justMarkedEntry: ttEntry,
      });
      if (!tourOpenRef.current) tryOpenNotifPromptOnFirstLog();
    }
  };

  const handleQuickLogSubject = useCallback(
    (subject, status) => {
      const curr = stateRef.current;
      const semStartGuard = curr.profile?.semesterStart || '';
      if (semStartGuard && getTodayIst() < semStartGuard && !tourOpenRef.current) {
        showToast(
          `Classes start ${formatPrettyDate(semStartGuard)} — try skipping scenarios in What-If Simulator instead.`,
          'info',
          'Open What-If',
          () => {
            setActiveTab('simulator');
            setToast(null);
          }
        );
        return;
      }
      setOrbPulseKey((k) => k + 1);
      const semStart = curr.profile?.semesterStart || '';
      const semEnd = curr.profile?.semesterEnd || '';
      const isActiveSemDay =
        (!semStart || todayIso >= semStart) &&
        (!semEnd || todayIso <= semEnd) &&
        !isNonTeachingDate(todayIso, curr.holidays || [], curr.holidayRanges || []);

      const existingTodayLogs = curr.logs[todayIso] || [];
      let targetSlot = null;
      if (isActiveSemDay) {
        const slotIndexMap = Object.fromEntries(
          (curr.timeSlots || []).map((s, idx) => [s.id, idx])
        );
        const todayDay = getDayShort(todayIso);
        const todayEntries = [...(curr.timetable?.[todayDay] || [])]
          .filter((e) => e.subjectId === subject.id)
          .sort((a, b) => (slotIndexMap[a.slotId] ?? 99) - (slotIndexMap[b.slotId] ?? 99));

        targetSlot = todayEntries.find(
          (ttEntry) =>
            !existingTodayLogs.some(
              (l) =>
                !l.isExtra &&
                (l.timetableEntryId === ttEntry.id ||
                  (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId))
            )
        );
      }

      const usedWeight = targetSlot
        ? getEntryWeight(targetSlot, subject)
        : Number(subject.weight) || 1;
      const newLogId = targetSlot
        ? `log_${todayIso}_${targetSlot.id}_${Date.now()}`
        : `quick_${todayIso}_${subject.id}_${Date.now()}`;

      const nowMs = Date.now();
      const rawEntry = targetSlot
        ? {
            id: newLogId,
            timetableEntryId: targetSlot.id,
            subjectId: subject.id,
            slotId: targetSlot.slotId,
            weight: usedWeight,
            status,
            isExtra: false,
            createdAt: nowMs,
            timestamp: nowMs,
          }
        : {
            id: newLogId,
            subjectId: subject.id,
            weight: usedWeight,
            status,
            isExtra: true,
            date: todayIso,
            label: 'Quick log',
            note: 'Quick log',
            createdAt: nowMs,
            timestamp: nowMs,
          };
      const newEntry = {
        ...rawEntry,
        firestoreKey: getLogEntryStorageKey(rawEntry),
      };

      const nextTodayLogs = [...existingTodayLogs, newEntry];
      setState((prev) => {
        const dayLogs = [...(prev.logs[todayIso] || []), newEntry];
        return {
          ...prev,
          logs: { ...prev.logs, [todayIso]: dayLogs },
        };
      });
      dispatchAtomicLogWrite(todayIso, newEntry, nextTodayLogs);

      const statusLabel = status === 'present' ? 'Present' : 'Absent';
      if (!isOnlineRef.current) {
        offlineMarksCountRef.current += 1;
      }
      const undoFn = () => {
        setOrbPulseKey((k) => k + 1);
        const remainingLogs = (stateRef.current.logs?.[todayIso] || []).filter(
          (l) => l.id !== newLogId
        );
        setState((prev) => ({
          ...prev,
          logs: {
            ...prev.logs,
            [todayIso]: (prev.logs[todayIso] || []).filter((l) => l.id !== newLogId),
          },
        }));
        dispatchAtomicLogDelete(todayIso, newEntry, remainingLogs);
        setToast(null);
        if (!tourOpenRef.current) {
          mascotApiRef.current?.recordAttendanceEvent({ actionType: 'undo' });
        }
      };
      lastTourAttendanceRevertRef.current = undoFn;
      showToast(
        `Marked ${statusLabel} · ${subject.code} (+${usedWeight}h)`,
        'info',
        '↺ Undo',
        undoFn
      );
      triggerAttendanceMascot({
        dateIso: todayIso,
        subject,
        weight: usedWeight,
        newStatus: status,
        prevSnapshot: null,
        justMarkedEntry: targetSlot,
      });
      if (!tourOpenRef.current) tryOpenNotifPromptOnFirstLog();
    },
    [todayIso, showToast, triggerAttendanceMascot, tryOpenNotifPromptOnFirstLog]
  );

  const handleUndoSubjectLog = useCallback(
    (subject) => {
      const curr = stateRef.current;
      let bestDate = null;
      let bestEntry = null;
      let bestScore = -1;

      Object.entries(curr.logs || {}).forEach(([dateKey, dayEntries]) => {
        if (!Array.isArray(dayEntries)) return;
        dayEntries.forEach((entry, idx) => {
          if (entry?.subjectId !== subject.id) return;
          const ts = Number(entry.createdAt ?? entry.timestamp ?? 0);
          if (
            !bestEntry ||
            ts > bestScore ||
            (ts === bestScore && (dateKey > bestDate || (dateKey === bestDate && idx >= 0)))
          ) {
            bestScore = ts;
            bestDate = dateKey;
            bestEntry = entry;
          }
        });
      });

      if (!bestEntry || !bestDate) return;

      setOrbPulseKey((k) => k + 1);
      const remainingLogs = (curr.logs?.[bestDate] || []).filter((l) => l.id !== bestEntry.id);
      setState((prev) => ({
        ...prev,
        logs: {
          ...prev.logs,
          [bestDate]: (prev.logs[bestDate] || []).filter((l) => l.id !== bestEntry.id),
        },
      }));
      dispatchAtomicLogDelete(bestDate, bestEntry, remainingLogs);

      showToast(
        `Undid ${bestEntry.status} · ${subject.code} (${bestEntry.weight || 1}h)`,
        'info',
        '↺ Redo',
        () => {
          setOrbPulseKey((k) => k + 1);
          const restoredDay = [...(stateRef.current.logs?.[bestDate] || [])];
          if (!restoredDay.some((l) => l.id === bestEntry.id)) restoredDay.push(bestEntry);
          setState((prev) => {
            const dayLogs = [...(prev.logs[bestDate] || [])];
            if (!dayLogs.some((l) => l.id === bestEntry.id)) {
              dayLogs.push(bestEntry);
            }
            return {
              ...prev,
              logs: { ...prev.logs, [bestDate]: dayLogs },
            };
          });
          dispatchAtomicLogWrite(bestDate, bestEntry, restoredDay);
          setToast(null);
        }
      );
      if (!tourOpenRef.current) {
        mascotApiRef.current?.recordAttendanceEvent({ actionType: 'undo' });
      }
    },
    [showToast]
  );

  const handleSaveExtraClass = ({ date, subjectId, weight, status, label }) => {
    setOrbPulseKey((k) => k + 1);
    const nowMs = Date.now();
    const extraEntry = {
      id: `extra_${date}_${subjectId}_${nowMs}`,
      subjectId,
      weight,
      status,
      isExtra: true,
      label,
      createdAt: nowMs,
      timestamp: nowMs,
    };
    extraEntry.firestoreKey = getLogEntryStorageKey(extraEntry);
    const nextDay = [...(stateRef.current.logs?.[date] || []), extraEntry];
    setState((prev) => {
      const dayLogs = [...(prev.logs[date] || []), extraEntry];
      return {
        ...prev,
        logs: { ...prev.logs, [date]: dayLogs },
      };
    });
    dispatchAtomicLogWrite(date, extraEntry, nextDay);
    showToast(
      status === 'scheduled'
        ? 'Upcoming extra class scheduled — semester forecast updated.'
        : 'Extra class logged.'
    );
  };

  const handleToggleHoliday = (dateIso, existingHoliday) => {
    setOrbPulseKey((k) => k + 1);
    if (existingHoliday) {
      const matchesExisting = (h) =>
        (existingHoliday.id && h?.id === existingHoliday.id) ||
        ((h?.startDate || h?.start || h?.date) === existingHoliday.startDate &&
          (h?.endDate || h?.end || h?.startDate || h?.start || h?.date) ===
            (existingHoliday.endDate || existingHoliday.startDate) &&
          String(h?.label || h?.name || '').toLowerCase() ===
            String(existingHoliday.label || '').toLowerCase());
      setState((prev) => ({
        ...prev,
        holidays: (prev.holidays || []).filter((h) => !matchesExisting(h)),
        holidayRanges: (prev.holidayRanges || []).filter((r) => !matchesExisting(r)),
      }));
      showToast(`Removed holiday: ${existingHoliday.label}`);
    } else {
      setState((prev) => ({
        ...prev,
        holidays: [
          ...(prev.holidays || []),
          {
            id: `hol_${dateIso}_${Date.now()}`,
            label: 'Holiday',
            startDate: dateIso,
            endDate: dateIso,
          },
        ],
      }));
      showToast(`Marked ${dateIso} as Holiday.`);
    }
  };

  const handleJumpToCalendarDate = useCallback((dateIso) => {
    setCalendarFocusDate({ date: dateIso, scrollInspector: true, seq: Date.now() });
    setActiveTab('calendar');
  }, []);

  const handleDeleteExtraLog = (dateIso, logId) => {
    setOrbPulseKey((k) => k + 1);
    const currDay = stateRef.current.logs?.[dateIso] || [];
    const targetEntry = currDay.find((l) => l.id === logId) || null;
    const remaining = currDay.filter((l) => l.id !== logId);
    setState((prev) => ({
      ...prev,
      logs: {
        ...prev.logs,
        [dateIso]: (prev.logs[dateIso] || []).filter((l) => l.id !== logId),
      },
    }));
    if (targetEntry) {
      dispatchAtomicLogDelete(dateIso, targetEntry, remaining);
    }
  };

  const handleResolveUnmarked = (item, status) => {
    handleLogScheduledClass(
      item.date,
      item.timetableEntry,
      item.subject,
      item.weight,
      status
    );
  };

  const handleResolveAllUnmarkedPresent = () => {
    setOrbPulseKey((k) => k + 1);
    const batchItems = [];
    const nextLogsPreview = { ...(stateRef.current.logs || {}) };
    const nowMs = Date.now();
    unmarkedClasses.forEach((item, idx) => {
      const rawEntry = {
        id: `resolved_${item.date}_${item.timetableEntry.id}_${nowMs}_${idx}`,
        timetableEntryId: item.timetableEntry.id,
        subjectId: item.subject.id,
        slotId: item.timetableEntry.slotId,
        weight: item.weight,
        status: 'present',
        isExtra: false,
        createdAt: nowMs + idx,
        timestamp: nowMs + idx,
      };
      rawEntry.firestoreKey = getLogEntryStorageKey(rawEntry);
      nextLogsPreview[item.date] = [...(nextLogsPreview[item.date] || []), rawEntry];
      batchItems.push({ dateIso: item.date, entry: rawEntry });
    });

    setState((prev) => {
      const nextLogs = { ...prev.logs };
      batchItems.forEach(({ dateIso, entry }) => {
        nextLogs[dateIso] = [...(nextLogs[dateIso] || []), entry];
      });
      return { ...prev, logs: nextLogs };
    });

    const activeUser = userRefState.current;
    if (activeUser && db && batchItems.length > 0) {
      setSyncStatus(isOnlineRef.current ? 'syncing' : 'offline');
      syncBatchLogMarks({
        db,
        uid: activeUser.uid,
        items: batchItems,
        legacyArrayDates: legacyArrayDatesRef.current,
        stateLogs: nextLogsPreview,
        buildFallbackPayload: () => buildFullUserFirestorePayload(stateRef.current, activeUser),
      })
        .then(() => {
          batchItems.forEach(({ dateIso }) => legacyArrayDatesRef.current.delete(dateIso));
          setSyncStatus('synced');
          setSyncError('');
        })
        .catch((err) => {
          setSyncStatus('offline');
          setSyncError(err?.message || 'Cloud batch update pending.');
        });
    }
    showToast(`Marked ${unmarkedClasses.length} unmarked classes as Present.`);
  };

  const handleLoadDemo = () => {
    pendingFullWriteRef.current = true;
    const demoState = buildDemoBTechState();
    if (user?.displayName && !demoState.profile.studentName) {
      demoState.profile.studentName = user.displayName;
    }
    setState((prev) => {
      const isBrandNewCompletion =
        !prev.profile?.onboardingCompleted &&
        prev.profile?.tourStatus === undefined;
      const mergedName =
        prev.studentProfile?.name ||
        prev.profile?.studentName ||
        demoState.profile.studentName;
      const mergedBranch =
        prev.studentProfile?.branch ||
        (prev.profile?.branch && prev.profile.branch !== 'B.Tech Computer Science'
          ? prev.profile.branch
          : demoState.profile.branch);
      return {
        ...demoState,
        studentProfile: prev.studentProfile || demoState.studentProfile,
        profile: {
          ...demoState.profile,
          studentName: mergedName,
          branch: mergedBranch,
          ...(isBrandNewCompletion
            ? { tourStatus: 'pending' }
            : prev.profile?.tourStatus
            ? { tourStatus: prev.profile.tourStatus }
            : {}),
        },
      };
    });
    setActiveTab('dashboard');
    setOrbPulseKey((k) => k + 1);
    showToast('Loaded demo B.Tech CSE schedule!');
  };

  const handleMarkAllPresentToday = useCallback(() => {
    const curr = stateRef.current;
    const todayIst = getTodayIst();
    const existingDayLogs = curr.logs?.[todayIst] || [];
    const plan = planMarkAllPresentForDate({
      dateIso: todayIst,
      state: curr,
      existingDayLogs,
    });

    if (plan.blocked) {
      showToast(
        `Classes start ${formatPrettyDate(plan.semesterStart)} — try skipping scenarios in What-If Simulator instead.`,
        'info',
        'Open What-If',
        () => {
          setActiveTab('simulator');
          setToast(null);
        }
      );
      return;
    }

    if (plan.allLogged || plan.unloggedSlots.length === 0) return;

    const subjectMap = Object.fromEntries((curr.subjects || []).map((s) => [s.id, s]));
    const nowMs = Date.now();
    const addedEntries = [];

    plan.unloggedSlots.forEach((ttEntry, idx) => {
      const sub = subjectMap[ttEntry.subjectId];
      if (!sub) return;
      const w = getEntryWeight(ttEntry, sub);
      const rawEntry = {
        id: `log_${todayIst}_${ttEntry.id}_${nowMs}_${idx}`,
        timetableEntryId: ttEntry.id,
        subjectId: sub.id,
        slotId: ttEntry.slotId,
        weight: w,
        status: 'present',
        isExtra: false,
        createdAt: nowMs + idx,
        timestamp: nowMs + idx,
      };
      addedEntries.push({
        ...rawEntry,
        firestoreKey: getLogEntryStorageKey(rawEntry),
      });
    });

    if (addedEntries.length === 0) return;
    const addedIds = new Set(addedEntries.map((e) => e.id));
    const nextDayLogs = [...existingDayLogs, ...addedEntries];

    setOrbPulseKey((k) => k + 1);
    setState((prev) => ({
      ...prev,
      logs: {
        ...prev.logs,
        [todayIst]: [...(prev.logs[todayIst] || []), ...addedEntries],
      },
    }));

    if (user?.uid && db) {
      syncBatchLogMarks({
        db,
        uid: user.uid,
        items: addedEntries.map((entry) => ({ dateIso: todayIst, entry })),
        legacyArrayDates: legacyArrayDatesRef.current,
        stateLogs: { ...(curr.logs || {}), [todayIst]: nextDayLogs },
        buildFallbackPayload: () => buildFullUserFirestorePayload(stateRef.current, user),
      }).catch(() => {});
    }

    const undoBatchFn = () => {
      setOrbPulseKey((k) => k + 1);
      const remaining = (stateRef.current.logs?.[todayIst] || []).filter(
        (l) => !addedIds.has(l.id)
      );
      setState((prev) => ({
        ...prev,
        logs: {
          ...prev.logs,
          [todayIst]: (prev.logs[todayIst] || []).filter((l) => !addedIds.has(l.id)),
        },
      }));
      addedEntries.forEach((entry) => {
        dispatchAtomicLogDelete(todayIst, entry, remaining);
      });
      setToast(null);
    };

    const count = addedEntries.length;
    showToast(
      `Marked ${count} ${count === 1 ? 'class' : 'classes'} Present for today`,
      'info',
      '↺ Undo',
      undoBatchFn,
      5000
    );
  }, [user, showToast, dispatchAtomicLogDelete]);

  const handleQuickLogSpecialStatus = useCallback(
    (subject, status) => {
      const curr = stateRef.current;
      const semStartGuard = curr.profile?.semesterStart || '';
      const todayIst = getTodayIst();
      if (semStartGuard && todayIst < semStartGuard && !tourOpenRef.current) {
        showToast(
          `Classes start ${formatPrettyDate(semStartGuard)} — try skipping scenarios in What-If Simulator instead.`,
          'info',
          'Open What-If',
          () => {
            setHistoryModalSubjectId(null);
            setActiveTab('simulator');
            setToast(null);
          }
        );
        return;
      }

      const existingTodayLogs = curr.logs?.[todayIst] || [];
      const dayInfo = getEffectiveDayInfo(todayIst, curr);
      const matchingSlot = (dayInfo.slots || []).find(
        (ttEntry) =>
          ttEntry.subjectId === subject.id &&
          !existingTodayLogs.some(
            (l) =>
              !l.isExtra &&
              (l.timetableEntryId === ttEntry.id ||
                (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId))
          )
      );

      if (matchingSlot) {
        const w = getEntryWeight(matchingSlot, subject);
        handleLogScheduledClass(todayIst, matchingSlot, subject, w, status);
        return;
      }

      const nowMs = Date.now();
      const usedWeight = Number(subject.weight) || 1;
      const rawEntry = {
        id: `special_${todayIst}_${subject.id}_${nowMs}`,
        subjectId: subject.id,
        weight: usedWeight,
        status,
        isExtra: true,
        date: todayIst,
        label: status === 'od' ? 'Duty / Medical Leave (OD)' : 'Cancelled by Prof',
        note: status === 'od' ? 'OD' : 'Cancelled',
        createdAt: nowMs,
        timestamp: nowMs,
      };
      const newEntry = { ...rawEntry, firestoreKey: getLogEntryStorageKey(rawEntry) };
      const nextDayLogs = [...existingTodayLogs, newEntry];
      setOrbPulseKey((k) => k + 1);
      setState((prev) => ({
        ...prev,
        logs: { ...prev.logs, [todayIst]: [...(prev.logs[todayIst] || []), newEntry] },
      }));
      dispatchAtomicLogWrite(todayIst, newEntry, nextDayLogs);
      showToast(
        `Marked ${status === 'od' ? 'OD' : 'Cancelled'} · ${subject.code} (${usedWeight}h)`,
        'info',
        '↺ Undo',
        () => {
          const remaining = (stateRef.current.logs?.[todayIst] || []).filter(
            (l) => l.id !== newEntry.id
          );
          setState((prev) => ({
            ...prev,
            logs: { ...prev.logs, [todayIst]: remaining },
          }));
          dispatchAtomicLogDelete(todayIst, newEntry, remaining);
          setToast(null);
        }
      );
    },
    [showToast, dispatchAtomicLogWrite, dispatchAtomicLogDelete]
  );

  const handleUpdateHistoryEntryStatus = useCallback(
    (dateIso, entry, nextStatus) => {
      if (!dateIso || !entry || !nextStatus) return;
      const updated = { ...entry, status: nextStatus, timestamp: Date.now() };
      const nextDayLogs = (stateRef.current.logs?.[dateIso] || []).map((l) =>
        l.id === entry.id ? updated : l
      );
      setOrbPulseKey((k) => k + 1);
      setState((prev) => ({
        ...prev,
        logs: {
          ...prev.logs,
          [dateIso]: (prev.logs[dateIso] || []).map((l) => (l.id === entry.id ? updated : l)),
        },
      }));
      dispatchAtomicLogWrite(dateIso, updated, nextDayLogs);
      showToast(`Updated to ${nextStatus.toUpperCase()}`);
    },
    [dispatchAtomicLogWrite, showToast]
  );

  const handleDeleteHistoryEntry = useCallback(
    (dateIso, entry) => {
      if (!dateIso || !entry) return;
      const remaining = (stateRef.current.logs?.[dateIso] || []).filter((l) => l.id !== entry.id);
      setOrbPulseKey((k) => k + 1);
      setState((prev) => ({
        ...prev,
        logs: {
          ...prev.logs,
          [dateIso]: (prev.logs[dateIso] || []).filter((l) => l.id !== entry.id),
        },
      }));
      dispatchAtomicLogDelete(dateIso, entry, remaining);
      showToast('Session log cleared.');
    },
    [dispatchAtomicLogDelete, showToast]
  );

  const handleApplyPackUpdate = useCallback(
    (pack) => {
      if (!pack) return;
      pendingFullWriteRef.current = true;
      setState((prev) => applyPackPreservingAttendance(prev, pack));
      showToast(`Applied official timetable v${pack.version}. Attendance logs preserved.`);
    },
    [showToast]
  );

  const handleDismissPackUpdate = useCallback((pack) => {
    if (!pack) return;
    setState((prev) => ({
      ...prev,
      dismissedPackVersion: Number(pack.version) || null,
    }));
  }, []);

  const handleRolloverSemester = useCallback(
    async ({ archiveSnapshot, nextPack }) => {
      if (!nextPack) return;
      pendingFullWriteRef.current = true;
      setState((prev) => rolloverToNextSemester(prev, nextPack, archiveSnapshot));
      setActiveTab('dashboard');
      showToast(
        `Archived "${archiveSnapshot?.semesterLabel || 'previous term'}" & started ${
          nextPack.branch
        } (${nextPack.semesterLabel || 'New Semester'})!`
      );
    },
    [showToast]
  );

  const handleResetOnboarding = () => {
    pendingFullWriteRef.current = true;
    const fresh = createInitialState();
    if (user?.displayName) fresh.profile.studentName = user.displayName;
    setState(fresh);
    setActiveTab('dashboard');
    showToast('Workspace reset to onboarding.');
  };

  if (authLoading) {
    return (
      <div className="relative min-h-[100dvh] flex flex-col items-center justify-center gap-3 overflow-hidden">
        <AmbientLightPools />
        <div className="grain-overlay" />
        <Loader2 className="relative z-10 w-7 h-7 text-[#3F4F24] animate-spin" />
        <p className="relative z-10 font-display text-lg font-medium text-[#161A11]">
          Loading Bunkly…
        </p>
      </div>
    );
  }

  if (!user && !localPreviewMode) {
    return <LoginScreen onLocalPreview={handleEnterLocalPreview} externalError={authError} />;
  }

  if (user && (dataLoading || hydrationState === 'loading' || hydrationState === 'idle')) {
    return (
      <div className="relative min-h-[100dvh] flex flex-col items-center justify-center gap-3 overflow-hidden px-6 text-center">
        <AmbientLightPools />
        <div className="grain-overlay" />
        <Loader2 className="relative z-10 w-7 h-7 text-[#3F4F24] animate-spin" />
        <p className="relative z-10 font-display text-lg font-medium text-[#161A11]">
          Loading your Bunkly workspace…
        </p>
        <p className="relative z-10 text-xs text-[#4A5042]">
          Syncing your timetable, subjects &amp; attendance ledger
        </p>
      </div>
    );
  }

  if (user && hydrationState === 'error') {
    return (
      <div className="relative min-h-[100dvh] flex flex-col items-center justify-center gap-4 overflow-hidden px-6 text-center">
        <AmbientLightPools />
        <div className="grain-overlay" />
        <div className="relative z-10 max-w-sm w-full glass-liquid-modal rounded-3xl p-6 space-y-4">
          <div className="space-y-1.5">
            <h1 className="font-display text-xl font-medium text-[#161A11] dark:text-[#F2ECE0]">
              Couldn’t load your account
            </h1>
            <p className="text-xs text-[#4A5042] dark:text-[#A5AE98] leading-relaxed">
              {hydrationError || 'We couldn’t reach Cloud Firestore right now. Your saved data is safe — please retry.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setHydrationRetryKey((k) => k + 1)}
              className="glass-jewel-olive min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
            >
              Retry sync
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="glass-liquid-pill min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold text-[#4A5042] dark:text-[#D5DFCA] cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isOnboardedAccount = hasCompletedOnboardingFromDoc(state);

  if (!isOnboardedAccount && !state.studentProfile?.completed) {
    return (
      <MascotProfileOnboarding
        initialProfile={
          state.studentProfile || {
            name: '',
            branch: '',
            year: '',
            college: '',
            section: '',
            batch: null,
            isVnitS2027: false,
            electiveName: '',
            completed: false,
          }
        }
        user={user}
        onComplete={(completedResult) => {
          const {
            presetScheduleState,
            companionId: chosenCompanionId,
            hasSeenCompanionChoice: chosenSeen,
            ...completedStudentProfile
          } = completedResult || {};
          const resolvedCid = chosenCompanionId === 'boy' ? 'boy' : 'girl';
          const resolvedSeen = chosenSeen !== undefined ? Boolean(chosenSeen) : true;
          try {
            localStorage.setItem('bunkly_companion_id', resolvedCid);
            localStorage.setItem('bunkly_companion_prompt_seen', resolvedSeen ? 'true' : 'false');
          } catch {
            // Ignore storage quota
          }
          if (presetScheduleState) {
            const basePrev = stateRef.current;
            const isBrandNewCompletion =
              !basePrev.profile?.onboardingCompleted &&
              basePrev.profile?.tourStatus === undefined;
            const nextState = {
              ...basePrev,
              onboarded: true,
              profile: {
                ...basePrev.profile,
                ...presetScheduleState.profilePatch,
                studentName: completedStudentProfile.name || basePrev.profile.studentName,
                onboardingCompleted: true,
                companionId: resolvedCid,
                hasSeenCompanionChoice: resolvedSeen,
                ...(isBrandNewCompletion
                  ? { tourStatus: 'pending' }
                  : basePrev.profile?.tourStatus
                  ? { tourStatus: basePrev.profile.tourStatus }
                  : {}),
              },
              studentProfile: {
                ...completedStudentProfile,
                completed: true,
              },
              subjects: presetScheduleState.subjects,
              timeSlots: presetScheduleState.timeSlots,
              timetable: presetScheduleState.timetable,
              holidays: presetScheduleState.holidays,
              holidayRanges:
                presetScheduleState.holidayRanges || presetScheduleState.holidays || [],
              dayOverrides: presetScheduleState.dayOverrides,
              calendarEvents: presetScheduleState.calendarEvents,
              subscribedPackId:
                presetScheduleState.subscribedPackId ?? basePrev.subscribedPackId ?? null,
              subscribedPackVersion: Number(
                presetScheduleState.subscribedPackVersion ?? basePrev.subscribedPackVersion ?? 0
              ),
            };
            pendingFullWriteRef.current = true;
            setState(nextState);
            if (user && db) {
              saveTrackerState(nextState, user.uid);
              setDoc(
                doc(db, 'users', user.uid),
                buildFullUserFirestorePayload(nextState, user),
                { merge: true }
              ).catch((writeErr) => {
                console.warn('Onboarding preset save failed; retrying via sync queue:', writeErr);
              });
            }
            setActiveTab('dashboard');
            return;
          }

          setState((prev) => ({
            ...prev,
            profile: {
              ...prev.profile,
              studentName: completedStudentProfile.name || prev.profile.studentName,
              branch: completedStudentProfile.branch || prev.profile.branch,
              companionId: resolvedCid,
              hasSeenCompanionChoice: resolvedSeen,
            },
            studentProfile: {
              ...completedStudentProfile,
              completed: true,
            },
          }));
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  if (!isOnboardedAccount) {
    return (
      <>
        <AmbientLightPools />
        <div className="grain-overlay" />
        <OnboardingWizard
          initialState={state}
          user={user}
          availablePacks={availablePacks}
          onComplete={async (completedState) => {
            const basePrev = stateRef.current;
            const isBrandNewCompletion =
              !basePrev.profile?.onboardingCompleted &&
              basePrev.profile?.tourStatus === undefined;
            const nextName =
              completedState.profile?.studentName || basePrev.studentProfile?.name || '';
            const nextBranch =
              completedState.profile?.branch || basePrev.studentProfile?.branch || '';
            const nextState = {
              ...completedState,
              onboarded: true,
              studentProfile: {
                ...(basePrev.studentProfile || {}),
                ...(completedState.studentProfile || {}),
                name: nextName || basePrev.studentProfile?.name || '',
                branch: nextBranch || basePrev.studentProfile?.branch || '',
                completed: true,
              },
              profile: {
                ...completedState.profile,
                studentName: nextName,
                branch: nextBranch || completedState.profile.branch,
                onboardingCompleted: true,
                ...(isBrandNewCompletion
                  ? { tourStatus: 'pending' }
                  : basePrev.profile?.tourStatus
                  ? { tourStatus: basePrev.profile.tourStatus }
                  : {}),
              },
              subscribedPackId:
                completedState.subscribedPackId ?? basePrev.subscribedPackId ?? null,
              subscribedPackVersion: Number(
                completedState.subscribedPackVersion ?? basePrev.subscribedPackVersion ?? 0
              ),
            };
            pendingFullWriteRef.current = true;
            if (user && db) {
              saveTrackerState(nextState, user.uid);
              try {
                await setDoc(
                  doc(db, 'users', user.uid),
                  buildFullUserFirestorePayload(nextState, user),
                  { merge: true }
                );
                legacyArrayDatesRef.current.clear();
              } catch (writeErr) {
                console.warn('Onboarding save failed; queued locally:', writeErr);
              }
            }
            setState(nextState);
            setActiveTab('dashboard');
          }}
          onLoadDemo={handleLoadDemo}
          onSignOut={handleSignOut}
        />
      </>
    );
  }

  const spDisplayName =
    state.studentProfile?.name || state.profile?.studentName || user?.displayName || '';
  const spDisplayBranch = state.studentProfile?.branch || state.profile?.branch || '';
  const spDisplayYear = state.studentProfile?.year || '';
  const headerSubtitleParts = [spDisplayName, spDisplayBranch, spDisplayYear].filter(Boolean);
  const headerSubtitle =
    headerSubtitleParts.length > 0 ? headerSubtitleParts.join(' · ') : 'B.Tech Subject-Wise';

  const isAdmin = Boolean(user?.uid && ADMIN_UID && user.uid === ADMIN_UID);
  const visibleTabs = isAdmin
    ? [...BASE_TABS, { id: 'admin', label: 'Admin', mobileLabel: 'Admin', icon: ShieldCheck }]
    : BASE_TABS;

  const visibleNotices = allNotices.filter((n) =>
    doesNoticeMatchBranch(
      n,
      {
        branch: state.studentProfile?.branch || state.profile.branch,
        college: state.studentProfile?.college || '',
        isVnitS2027: Boolean(state.studentProfile?.isVnitS2027),
      },
      isAdmin
    )
  );
  const readSet = new Set(state.readNoticeIds || []);
  const dismissedPinnedSet = new Set(state.dismissedPinnedIds || []);
  const activeNonExpiredNotices = visibleNotices.filter(
    (n) => !isNoticeExpired(n, todayIso)
  );
  const unreadActiveNotices = activeNonExpiredNotices.filter(
    (n) => !readSet.has(n.id)
  );
  const hasUrgentUnread = unreadActiveNotices.some((n) => n.priority === 'urgent');
  const pinnedActiveNotices = activeNonExpiredNotices.filter(
    (n) => n.pinned && !dismissedPinnedSet.has(n.id)
  );

  const handleMarkNoticeRead = (noticeId) => {
    setState((prev) => {
      if ((prev.readNoticeIds || []).includes(noticeId)) return prev;
      return {
        ...prev,
        readNoticeIds: [...(prev.readNoticeIds || []), noticeId],
      };
    });
  };

  const handleMarkAllNoticesRead = (ids) => {
    setState((prev) => {
      const merged = Array.from(new Set([...(prev.readNoticeIds || []), ...ids]));
      return { ...prev, readNoticeIds: merged };
    });
  };

  const handleDismissPinnedNotice = (noticeId) => {
    setState((prev) => ({
      ...prev,
      dismissedPinnedIds: Array.from(
        new Set([...(prev.dismissedPinnedIds || []), noticeId])
      ),
    }));
  };

  const handleSyncHolidayFromNotice = (notice) => {
    if (!notice?.holidaySync) return;
    setOrbPulseKey((k) => k + 1);
    setState((prev) => {
      const existing = (prev.holidays || []).some(
        (h) =>
          h.sourceNoticeId === notice.id ||
          (h.startDate === notice.holidaySync.startDate &&
            h.endDate === notice.holidaySync.endDate &&
            h.label.toLowerCase() === notice.holidaySync.label.toLowerCase())
      );
      if (existing) return prev;
      return {
        ...prev,
        holidays: [
          ...(prev.holidays || []),
          {
            id: `hol_notice_${notice.id}_${Date.now()}`,
            sourceNoticeId: notice.id,
            label: notice.holidaySync.label,
            startDate: notice.holidaySync.startDate,
            endDate: notice.holidaySync.endDate,
          },
        ],
      };
    });
    showToast(`Added "${notice.holidaySync.label}" to your Holidays.`);
  };

  const handleRemoveSyncedHoliday = (holidayId) => {
    setOrbPulseKey((k) => k + 1);
    setState((prev) => ({
      ...prev,
      holidays: (prev.holidays || []).filter((h) => h.id !== holidayId),
    }));
    showToast('Removed holiday from your calendar.');
  };

  const handleSetDayOverride = (dateIso, followDay, label = null) => {
    setOrbPulseKey((k) => k + 1);
    setState((prev) => {
      const next = { ...(prev.dayOverrides || {}) };
      if (!followDay) {
        delete next[dateIso];
      } else {
        next[dateIso] = {
          followDay,
          label: label || `Instruction Day (${followDay} Timetable)`,
        };
      }
      return { ...prev, dayOverrides: next };
    });
    showToast(
      followDay
        ? `Set ${dateIso} to follow ${followDay} timetable.`
        : `Cleared day override for ${dateIso}.`
    );
  };

  const handleSyncDayOverrideFromNotice = (notice) => {
    if (!notice?.dayOverrideSync) return;
    const { date, followDay, label } = notice.dayOverrideSync;
    handleSetDayOverride(date, followDay, label);
  };

  const handleRemoveSyncedDayOverride = (dateIso) => {
    handleSetDayOverride(dateIso, null);
  };

  const userInitial = (state.profile.studentName || user?.displayName || user?.email || 'S')
    .trim()
    .charAt(0)
    .toUpperCase();

  const syncDotClass =
    syncStatus === 'offline' && syncError
      ? syncError.toLowerCase().includes('permission')
        ? 'bg-[#AE422B]'
        : 'bg-[#B5741A]'
      : syncStatus === 'syncing'
      ? 'bg-[#B5741A] animate-pulse'
      : 'bg-emerald-600';

  const syncTooltip =
    syncError ||
    (syncStatus === 'syncing'
      ? 'Syncing to Cloud Firestore…'
      : syncStatus === 'offline'
      ? 'Offline cache'
      : 'Cloud synced');

  return (
    <MascotProvider
      state={state}
      subjectSummary={subjectSummary}
      user={user}
      isAppReady={Boolean(
        (user || localPreviewMode) &&
          state.profile?.onboardingCompleted &&
          !authLoading &&
          !dataLoading
      )}
      isTourActive={tourOpen}
      isBusyHidden={noticesOpen || Boolean(extraModalDate) || profSyncModal.open || Boolean(historyModalSubjectId) || rolloverModalOpen}
      unreadNoticeCount={unreadActiveNotices.length}
      streak={streak}
      onJumpToCalendarDate={handleJumpToCalendarDate}
      onOpenNotices={() => setNoticesOpen(true)}
      onSyncCompanionMode={(nextMode) =>
        setState((prev) => ({
          ...prev,
          profile: { ...prev.profile, companionMode: nextMode },
        }))
      }
      onSyncCompanionChoice={({ companionId: nextCid, hasSeenCompanionChoice: nextSeen }) =>
        setState((prev) => ({
          ...prev,
          profile: {
            ...prev.profile,
            companionId: nextCid === 'boy' ? 'boy' : 'girl',
            hasSeenCompanionChoice: Boolean(nextSeen),
          },
        }))
      }
      onSyncMascotBond={(nextBond) =>
        setState((prev) => ({
          ...prev,
          mascotBond: nextBond,
        }))
      }
    >
      <MascotBridge apiRef={mascotApiRef} />
      <div className="relative min-h-[100dvh] flex flex-col overflow-x-clip">
      <LiquidGlassDefs />
      <AmbientLightPools />
      <div className="grain-overlay" />

      {/* Fullscreen Interactive Studio-Lit 3D Sculpted Liquid Glass Backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0 opacity-85">
        <AmbientHeroCanvas className="w-full h-full" intensity={0.92} disabled={reducedGlass} />
      </div>

      {/* Viewport-Pinned Navigation Portals (directly under document.body) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <>
            {/* Slim Admin Impersonation Debug Banner */}
            {isImpersonating && user && (
              <div
                data-testid="impersonation-banner"
                role="status"
                className="fixed top-0 inset-x-0 z-[70] bg-[#3A2411]/95 border-b border-[#E3C896]/40 text-[#FAF7F0] px-3 py-1.5 flex items-center justify-center gap-3 text-[11px] font-medium"
              >
                <span className="truncate font-mono-num">
                  Impersonating UID: <strong className="text-[#E3C896]">{user.uid}</strong>
                </span>
                <span aria-hidden="true" className="opacity-45">·</span>
                <button
                  type="button"
                  onClick={handleExitImpersonation}
                  className="underline underline-offset-2 text-[#E3C896] hover:text-white font-semibold cursor-pointer shrink-0"
                >
                  Sign Out
                </button>
              </div>
            )}

            {/* Top scroll scrim so scrolled headings and dark buttons dissolve cleanly behind floating navbar */}
            <div
              aria-hidden="true"
              className="pointer-events-none fixed top-0 inset-x-0 h-24 z-40 bg-gradient-to-b from-[#F2EDE4] via-[#F2EDE4]/85 to-transparent dark:from-[#12150F] dark:via-[#12150F]/85 dark:to-transparent"
            />

            {/* Desktop / Tablet Pinned Floating Header (md+) */}
            <header className="hidden md:block fixed top-3 inset-x-4 max-w-6xl mx-auto z-50">
              <LiquidGlassSurface
                as="div"
                bezelWidth={22}
                scale={44}
                className="lg-lens desktop-nav-shell glass-liquid-chrome glass-scroll-chrome glass-pointer-glint rounded-full h-14 px-4 lg:px-5 flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BunklyMark className="w-7 h-7" />
                  <div className="min-w-0 relative">
                    <div className="flex items-center gap-2">
                      <h1 className="font-display font-medium text-lg tracking-[-0.025em] text-[#161A11] dark:text-[#F2ECE0] leading-none truncate">
                        Bunkly
                      </h1>
                      {!isOnline ? (
                        <button
                          type="button"
                          onClick={() => setOfflinePopoverOpen((v) => !v)}
                          title="Offline · Saved locally, will sync automatically"
                          aria-label="Offline · Saved locally, will sync automatically"
                          className="inline-flex items-center justify-center w-3 h-3 rounded-full cursor-pointer shrink-0"
                        >
                          <span className="w-2 h-2 rounded-full bg-[#E2A84B]" />
                        </button>
                      ) : justSynced ? (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#3F4F24] dark:text-[#9AC062] shrink-0">
                          <Check className="w-2.5 h-2.5" />
                          <span>Synced</span>
                        </span>
                      ) : (
                        user && (
                          <span
                            title={syncTooltip}
                            aria-label={syncTooltip}
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${syncDotClass}`}
                          />
                        )
                      )}
                    </div>
                    <p className="text-[11px] text-[#4A5042] dark:text-[#A5AE98] truncate max-w-[160px] lg:max-w-[260px] leading-tight mt-0.5">
                      {headerSubtitle}
                    </p>
                    {!isOnline && offlinePopoverOpen && (
                      <div className="absolute left-0 top-11 z-50 w-64 glass-liquid-modal rounded-xl px-3 py-2 text-[11px] font-medium text-[#161A11] dark:text-[#F2ECE0] shadow-lg">
                        Offline · Saved locally, will sync automatically
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <DesktopNavBar
                    tabs={visibleTabs}
                    activeTab={activeTab}
                    onSelectTab={setActiveTab}
                  />

                  <EclipseThemeToggle
                    size="compact"
                    isDark={isDark}
                    onToggle={(nextResolved) => {
                      toggleTheme();
                      mascotApiRef.current?.notifyThemeChange?.(nextResolved);
                    }}
                  />

                  {(user || localPreviewMode) && (
                    <button
                      type="button"
                      data-tour="notices-bell"
                      onClick={() => {
                        setDesktopProfileOpen(false);
                        setNoticesOpen(true);
                      }}
                      className="relative glass-liquid-pill inline-flex items-center justify-center w-8 h-8 rounded-full text-[#161A11] dark:text-[#F2ECE0] hover:border-[#3F4F24]/50 cursor-pointer shrink-0"
                      title="Notices & Announcements"
                      aria-label="Open notifications"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      {unreadActiveNotices.length > 0 && (
                        <span
                          className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${
                            hasUrgentUnread ? 'bg-[#AE422B]' : 'bg-[#3F4F24]'
                          }`}
                        />
                      )}
                    </button>
                  )}

                  {/* Compact Profile Orb with minimal Liquid Glass Popover */}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setDesktopProfileOpen((v) => !v)}
                      aria-label="Account menu"
                      aria-expanded={desktopProfileOpen}
                      data-testid="desktop-profile-orb"
                      className="rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 dark:focus-visible:ring-[#8FB359]/60"
                      title={user?.email || 'Account menu'}
                    >
                      <ProfileAvatar
                        photoURL={user?.photoURL || ''}
                        name={state.profile.studentName || user?.displayName || 'Student'}
                        preferMonogram={Boolean(state.profile?.preferMonogram)}
                        sizeClass="w-8 h-8"
                        textClass="text-xs"
                      />
                    </button>

                    <AnimatePresence>
                      {desktopProfileOpen && (
                        <>
                          <div
                            className="fixed inset-0 z-40"
                            onClick={() => setDesktopProfileOpen(false)}
                            aria-hidden="true"
                          />
                          <motion.div
                            initial={{ opacity: 0, y: -6, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -6, scale: 0.95 }}
                            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                            className="absolute right-0 top-11 z-50 w-56 glass-liquid-modal rounded-2xl p-2 space-y-1 shadow-xl"
                            role="menu"
                          >
                            <div className="px-2.5 py-2 border-b border-black/[0.06] dark:border-white/[0.08]">
                              <p className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0] truncate">
                                {state.profile.studentName || user?.displayName || 'Student'}
                              </p>
                              <p className="text-[11px] text-[#4A5042] dark:text-[#A5AE98] truncate">
                                {user?.email || 'Offline Local Mode'}
                              </p>
                            </div>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setDesktopProfileOpen(false);
                                setActiveTab('settings');
                              }}
                              className="w-full px-2.5 py-2 rounded-xl flex items-center gap-2 text-xs font-medium text-[#161A11] dark:text-[#F2ECE0] hover:bg-black/[0.045] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                            >
                              <Settings className="w-3.5 h-3.5 text-[#3F4F24] dark:text-[#9AC062]" />
                              <span>Profile &amp; Settings</span>
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setDesktopProfileOpen(false);
                                  setActiveTab('admin');
                                }}
                                className="w-full px-2.5 py-2 rounded-xl flex items-center gap-2 text-xs font-medium text-[#161A11] dark:text-[#F2ECE0] hover:bg-black/[0.045] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                              >
                                <ShieldCheck className="w-3.5 h-3.5 text-[#3F4F24] dark:text-[#9AC062]" />
                                <span>Admin Dashboard</span>
                              </button>
                            )}
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setDesktopProfileOpen(false);
                                handleSignOut();
                              }}
                              className="w-full px-2.5 py-2 rounded-xl flex items-center gap-2 text-xs font-semibold text-[#AE422B] dark:text-[#E57A6E] hover:bg-[#AE422B]/8 dark:hover:bg-[#E57A6E]/12 transition-colors cursor-pointer"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              <span>Sign Out</span>
                            </button>
                          </motion.div>
                        </>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </LiquidGlassSurface>
            </header>

            {/* Mobile Pinned Top Header (< md) */}
            <header className="md:hidden fixed top-[max(0.5rem,env(safe-area-inset-top))] inset-x-3 z-50">
              <LiquidGlassSurface
                as="div"
                bezelWidth={20}
                scale={44}
                className="lg-lens glass-liquid-chrome glass-scroll-chrome rounded-[24px] h-14 px-3.5 flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BunklyMark className="w-7 h-7" />
                  <div className="min-w-0 relative">
                    <div className="flex items-center gap-2">
                      <h1 className="font-display font-medium text-base tracking-[-0.025em] text-[#161A11] dark:text-[#F2ECE0] leading-none truncate">
                        Bunkly
                      </h1>
                      {!isOnline ? (
                        <button
                          type="button"
                          onClick={() => setOfflinePopoverOpen((v) => !v)}
                          title="Offline · Saved locally, will sync automatically"
                          aria-label="Offline · Saved locally, will sync automatically"
                          className="inline-flex items-center justify-center w-3 h-3 rounded-full cursor-pointer shrink-0"
                        >
                          <span className="w-2 h-2 rounded-full bg-[#E2A84B]" />
                        </button>
                      ) : justSynced ? (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#3F4F24] dark:text-[#9AC062] shrink-0">
                          <Check className="w-2.5 h-2.5" />
                          <span>Synced</span>
                        </span>
                      ) : (
                        user && (
                          <span
                            title={syncTooltip}
                            aria-label={syncTooltip}
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${syncDotClass}`}
                          />
                        )
                      )}
                    </div>
                    <p className="text-[11px] text-[#4A5042] dark:text-[#A5AE98] truncate max-w-[165px] leading-tight mt-0.5">
                      {headerSubtitle}
                    </p>
                    {!isOnline && offlinePopoverOpen && (
                      <div className="absolute left-0 top-11 z-50 w-60 glass-liquid-modal rounded-xl px-3 py-2 text-[11px] font-medium text-[#161A11] dark:text-[#F2ECE0] shadow-lg">
                        Offline · Saved locally, will sync automatically
                      </div>
                    )}
                  </div>
                </div>

                <div className="relative flex items-center gap-1.5 shrink-0">
                  <EclipseThemeToggle
                    size="compact"
                    isDark={isDark}
                    onToggle={(nextResolved) => {
                      toggleTheme();
                      mascotApiRef.current?.notifyThemeChange?.(nextResolved);
                    }}
                  />
                  {(user || localPreviewMode) && (
                    <button
                      type="button"
                      data-tour="notices-bell"
                      onClick={() => {
                        setMobileProfileOpen(false);
                        setNoticesOpen(true);
                      }}
                      className="relative glass-liquid-pill inline-flex items-center justify-center w-10 h-10 rounded-full text-[#161A11] cursor-pointer"
                      aria-label="Open notifications"
                    >
                      <Bell className="w-4 h-4" />
                      {unreadActiveNotices.length > 0 && (
                        <span
                          className={`absolute top-2 right-2 w-2 h-2 rounded-full ${
                            hasUrgentUnread ? 'bg-[#AE422B]' : 'bg-[#3F4F24]'
                          }`}
                        />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMobileProfileOpen((v) => !v)}
                    className="relative inline-flex items-center justify-center w-10 h-10 rounded-full shrink-0 cursor-pointer"
                    aria-label="Account menu"
                    aria-expanded={mobileProfileOpen}
                  >
                    <ProfileAvatar
                      photoURL={user?.photoURL || ''}
                      name={state.profile.studentName || user?.displayName || 'Student'}
                      preferMonogram={Boolean(state.profile?.preferMonogram)}
                      sizeClass="w-10 h-10"
                      textClass="text-sm"
                    />
                  </button>

                  <AnimatePresence>
                    {mobileProfileOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-40"
                          onClick={() => setMobileProfileOpen(false)}
                          aria-hidden="true"
                        />
                        <motion.div
                          initial={{ opacity: 0, y: -6, scale: 0.95 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -6, scale: 0.95 }}
                          transition={{ duration: 0.15 }}
                          className="absolute right-0 top-12 z-50 w-56 glass-liquid-modal rounded-2xl p-3 space-y-2.5"
                        >
                          <div className="min-w-0 px-1">
                            <p className="text-xs font-semibold text-[#161A11] truncate">
                              {state.profile.studentName || user?.displayName || 'Student'}
                            </p>
                            <p className="text-[11px] text-[#4A5042] truncate">
                              {user?.email || 'Offline Local Mode'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setMobileProfileOpen(false);
                              handleSignOut();
                            }}
                            className="w-full min-h-[40px] glass-liquid-pill rounded-xl px-3 py-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#AE422B] cursor-pointer"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>Sign Out</span>
                          </button>
                        </motion.div>
                      </>
                    )}
                  </AnimatePresence>
                </div>
              </LiquidGlassSurface>
            </header>
          </>,
          document.body
        )}

      {/* Main Content Container */}
      <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-3.5 sm:px-6 pt-20 md:pt-24 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] md:pb-12">
        {/* Pinned Notice Hairline Strip (consistent single-line layout across all tabs, stripped Markdown) */}
        {pinnedActiveNotices.length > 0 && (
          <div className="mb-4 space-y-2">
            {pinnedActiveNotices.map((pn) => {
              const accentColor =
                pn.priority === 'urgent'
                  ? '#AE422B'
                  : pn.priority === 'important'
                  ? '#B5741A'
                  : '#3F4F24';
              const cleanTitle = stripInlineMarkdown(pn.title);
              const cleanBody = stripInlineMarkdown(pn.body);
              return (
                <div
                  key={pn.id}
                  className="glass-liquid-card rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <Pin
                      aria-hidden="true"
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: accentColor }}
                    />
                    <p className="min-w-0 text-xs text-[#161A11] dark:text-[#F2ECE0] truncate">
                      <span className="font-semibold">{cleanTitle}</span>
                      {cleanBody ? <span className="text-[#4A5042] dark:text-[#A5AE98]"> — {cleanBody}</span> : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        handleMarkNoticeRead(pn.id);
                        setNoticesOpen(true);
                      }}
                      className="glass-liquid-pill px-2.5 py-1 rounded-full text-[11px] font-medium text-[#3F4F24] dark:text-[#9AC062] cursor-pointer"
                    >
                      Read
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDismissPinnedNotice(pn.id)}
                      className="p-1 text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] dark:hover:text-[#F2ECE0] cursor-pointer"
                      aria-label="Dismiss pinned notice"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <Suspense fallback={<TabLoadingFallback />}>
          <AnimatePresence mode="wait">
            {activeTab === 'dashboard' && (
              <motion.div
                key="tab_dashboard"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                <DashboardView
                  state={state}
                  subjectSummary={subjectSummary}
                  streak={streak}
                  riskAlerts={riskAlerts}
                  unmarkedClasses={unmarkedClasses}
                  orbPulseKey={orbPulseKey}
                  onLogScheduledClass={handleLogScheduledClass}
                  onQuickLogSubject={handleQuickLogSubject}
                  onUndoSubjectLog={handleUndoSubjectLog}
                  onOpenSubjectHistory={(sub) => setHistoryModalSubjectId(sub?.id || null)}
                  onMarkAllPresentToday={handleMarkAllPresentToday}
                  onDeleteExtraLog={handleDeleteExtraLog}
                  onResolveUnmarked={handleResolveUnmarked}
                  onResolveAllUnmarkedPresent={handleResolveAllUnmarkedPresent}
                  onOpenExtraModal={() => setExtraModalDate(todayIso)}
                  onJumpToCalendarDate={handleJumpToCalendarDate}
                  packUpdateBanner={packUpdateBanner}
                  onApplyPackUpdate={handleApplyPackUpdate}
                  onDismissPackUpdate={handleDismissPackUpdate}
                  onOpenRollover={() => setRolloverModalOpen(true)}
                />
              </motion.div>
            )}

            {activeTab === 'simulator' && (
              <motion.div
                key="tab_simulator"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                <WhatIfSimulator
                  state={state}
                  baselineSummary={subjectSummary}
                  pendingWhatIfDate={pendingWhatIfDate}
                  onConsumePendingDate={() => setPendingWhatIfDate(null)}
                />
              </motion.div>
            )}

            {activeTab === 'calendar' && (
              <motion.div
                key="tab_calendar"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                <CalendarHistory
                  state={state}
                  subjectSummary={subjectSummary}
                  streak={streak}
                  initialFocusDate={calendarFocusDate}
                  onLogScheduledClass={handleLogScheduledClass}
                  onDeleteExtraLog={handleDeleteExtraLog}
                  onOpenExtraModalForDate={(d) => setExtraModalDate(d)}
                  onToggleHoliday={handleToggleHoliday}
                  onSetDayOverride={handleSetDayOverride}
                  onTestDateInWhatIf={handleTestDateInWhatIf}
                />
              </motion.div>
            )}

            {activeTab === 'settings' && (
              <motion.div
                key="tab_settings"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                <SettingsPanel
                  state={state}
                  user={user}
                  syncStatus={syncStatus}
                  reducedGlass={reducedGlass}
                  onToggleReducedGlass={() => setReducedGlass((v) => !v)}
                  onUpdateState={(nextOrUpdater) => {
                    if (
                      typeof nextOrUpdater !== 'function' &&
                      nextOrUpdater &&
                      nextOrUpdater.logs !== stateRef.current.logs
                    ) {
                      pendingFullWriteRef.current = true;
                    }
                    setState(nextOrUpdater);
                  }}
                  onLoadDemo={handleLoadDemo}
                  onResetOnboarding={handleResetOnboarding}
                  onSignOut={handleSignOut}
                  onShowToast={showToast}
                  onReplayTour={() => {
                    setNoticesOpen(false);
                    setActiveTab('dashboard');
                    setTourOpen(true);
                  }}
                  onOpenProfSync={handleOpenProfSync}
                  onSaveEnrollmentNumber={handleSaveEnrollmentNumber}
                  onTogglePreferMonogram={handleTogglePreferMonogram}
                  onClearBaseline={handleClearOfficialBaseline}
                  subjectSummary={subjectSummary}
                  availablePacks={availablePacks}
                  onRolloverSemester={handleRolloverSemester}
                  onTestReminder={() =>
                    triggerNotification(
                      'Attendance Reminder',
                      riskAlerts.length > 0
                        ? riskAlerts[0].message
                        : 'Time for your daily B.Tech attendance check-in!'
                    )
                  }
                />
              </motion.div>
            )}

            {activeTab === 'admin' && isAdmin && (
              <motion.div
                key="tab_admin"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                <AdminDashboard
                  user={user}
                  adminUid={user?.uid}
                  adminName={user?.displayName || state.profile?.studentName || 'Administrator'}
                  notices={allNotices}
                  adminState={state}
                  onShowToast={showToast}
                  onPacksChanged={refreshTimetablePacks}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </Suspense>

        <FooterBadge className="mt-10" />
      </main>

      {/* Student Notification Center Drawer / Mobile Sheet */}
      <NoticesDrawer
        isOpen={noticesOpen}
        notices={visibleNotices}
        readNoticeIds={state.readNoticeIds || []}
        holidays={state.holidays || []}
        dayOverrides={state.dayOverrides || {}}
        onClose={() => setNoticesOpen(false)}
        onMarkRead={handleMarkNoticeRead}
        onMarkAllRead={handleMarkAllNoticesRead}
        onSyncHoliday={handleSyncHolidayFromNotice}
        onRemoveSyncedHoliday={handleRemoveSyncedHoliday}
        onSyncDayOverride={handleSyncDayOverrideFromNotice}
        onRemoveSyncedDayOverride={handleRemoveSyncedDayOverride}
      />

      {/* Detached Floating iOS 26 Liquid Glass Sliding Bottom Dock */}
      <BottomNavDock
        tabs={visibleTabs}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
      />

      {/* Extra / Makeup Class & Quick History Modals */}
      <AnimatePresence>
        {rolloverModalOpen && (
          <SemesterRolloverModal
            key="dashboard_rollover_modal"
            state={state}
            subjectSummary={subjectSummary}
            availablePacks={availablePacks}
            onClose={() => setRolloverModalOpen(false)}
            onConfirmRollover={handleRolloverSemester}
          />
        )}
        {historyModalSubjectId && (
          <SubjectQuickHistoryModal
            key={`history_${historyModalSubjectId}`}
            subject={(state.subjects || []).find((s) => s.id === historyModalSubjectId) || null}
            stats={subjectSummary.subjectStatsMap?.[historyModalSubjectId] || {}}
            state={state}
            onClose={() => setHistoryModalSubjectId(null)}
            onQuickLogStatus={handleQuickLogSpecialStatus}
            onUpdateEntryStatus={handleUpdateHistoryEntryStatus}
            onDeleteEntry={handleDeleteHistoryEntry}
          />
        )}
        {extraModalDate && (
          <ExtraClassModal
            subjects={state.subjects}
            subjectStatsMap={subjectSummary.subjectStatsMap}
            defaultDate={extraModalDate}
            onClose={() => setExtraModalDate(null)}
            onSave={handleSaveExtraClass}
          />
        )}
      </AnimatePresence>

      {/* Pre-Permission Smart Reminders Modal / Bottom Sheet */}
      <NotificationPromptModal
        isOpen={notifPromptOpen}
        state={state}
        subjectSummary={subjectSummary}
        todayIso={todayIso}
        onEnable={handleEnableNotificationsFromModal}
        onDismiss={handleDismissNotifPrompt}
      />

      {/* Lazy-Loaded WhatsApp Prof Sheet Sync Modal */}
      <Suspense fallback={null}>
        <AnimatePresence>
          {profSyncModal.open && (
            <ProfSheetSyncModal
              state={state}
              initialSubject={profSyncModal.subject}
              onClose={() => setProfSyncModal({ open: false, subject: null })}
              onSaveEnrollmentNumber={handleSaveEnrollmentNumber}
              onSaveBaseline={handleSaveOfficialBaseline}
              onClearBaseline={handleClearOfficialBaseline}
            />
          )}
        </AnimatePresence>
      </Suspense>

      {/* Student Interactive Anime Mascot Tour */}
      <TourErrorBoundary>
        <InteractiveTour
          showWelcome={Boolean(
            (user || localPreviewMode) &&
              state.profile.onboardingCompleted &&
              activeTab === 'dashboard' &&
              state.profile.tourStatus === 'pending' &&
              !tourOpen &&
              !noticesOpen &&
              !extraModalDate &&
              !profSyncModal.open
          )}
          isOpen={tourOpen}
          onStartTour={() => setTourOpen(true)}
          onSkipTour={() => {
            setTourOpen(false);
            setTourStepId(null);
            setState((prev) => ({
              ...prev,
              profile: {
                ...prev.profile,
                tourStatus:
                  prev.profile?.tourStatus === 'completed' ? 'completed' : 'skipped',
              },
            }));
          }}
          onCompleteTour={() => {
            setTourOpen(false);
            setTourStepId(null);
            setActiveTab('dashboard');
            setState((prev) => ({
              ...prev,
              profile: {
                ...prev.profile,
                tourStatus: 'completed',
              },
            }));
            showToast('Tour completed! Replay anytime from Settings.');
          }}
          onCloseNotices={() => setNoticesOpen(false)}
          onRevertTourAttendance={() => {
            lastTourAttendanceRevertRef.current?.();
            lastTourAttendanceRevertRef.current = null;
          }}
          onStepChange={setTourStepId}
        />
      </TourErrorBoundary>

      {/* 6-Second Floating Liquid Glass Undo / Redo Toast (portaled to document.body) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {toast && (
              <motion.div
                key={toast.id}
                role={toast.tone === 'error' ? 'alert' : 'status'}
                aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
                initial={{ opacity: 0, y: 20, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                className={`fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:bottom-6 inset-x-3 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 z-[70] sm:w-auto sm:min-w-[300px] sm:max-w-md px-4 py-3 rounded-2xl glass-liquid-chrome flex items-center justify-between gap-3 text-xs font-semibold ${
                  toast.tone === 'error' ? 'text-[#872E1B]' : 'text-[#14190E]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BellRing
                    aria-hidden="true"
                    className={`w-4 h-4 shrink-0 ${
                      toast.tone === 'error' ? 'text-[#AE422B]' : 'text-[#3F4F24]'
                    }`}
                  />
                  <span className="leading-snug">{toast.message}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {toast.onAction && (
                    <motion.button
                      type="button"
                      data-tour={
                        toast.actionLabel?.includes('Undo') ? 'undo-action' : undefined
                      }
                      whileTap={{ scale: 0.93 }}
                      onClick={toast.onAction}
                      className="glass-jewel-olive px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer"
                    >
                      {toast.actionLabel || '↺ Undo'}
                    </motion.button>
                  )}
                  <button
                    type="button"
                    onClick={() => setToast(null)}
                    aria-label="Dismiss notification"
                    className="glass-liquid-pill p-1 rounded-full text-[#434A3C] hover:text-[#14190E] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Site-Wide Floating Anime Mascot Companion */}
      <MascotCompanion />
    </div>
    </MascotProvider>
  );
}
