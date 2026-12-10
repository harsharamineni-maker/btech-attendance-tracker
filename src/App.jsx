import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard,
  Sliders,
  CalendarDays,
  Settings,
  GraduationCap,
  BellRing,
  ShieldCheck,
  LogOut,
  Cloud,
  Loader2,
} from 'lucide-react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from './firebase';
import AmbientHeroCanvas from './components/three/AmbientHeroCanvas';
import LoginScreen from './components/auth/LoginScreen';
import OnboardingWizard from './components/onboarding/OnboardingWizard';
import DashboardView from './components/dashboard/DashboardView';
import ExtraClassModal from './components/dashboard/ExtraClassModal';
import WhatIfSimulator from './components/simulator/WhatIfSimulator';
import CalendarHistory from './components/calendar/CalendarHistory';
import SettingsPanel from './components/settings/SettingsPanel';
import AdminDashboard from './components/admin/AdminDashboard';
import FooterBadge from './components/ui/FooterBadge';
import {
  calculateAttendanceStreak,
  getProactiveRiskAlerts,
  getSubjectWiseSummary,
  getUnmarkedPastClasses,
} from './utils/attendanceMath';
import { formatLocalDate, getTodayLocal } from './utils/dateUtils';
import {
  createInitialState,
  loadTrackerState,
  normalizeTrackerState,
  saveTrackerState,
} from './utils/storage';
import { buildDemoBTechState } from './data/demoSchedule';

const BASE_TABS = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Home', icon: LayoutDashboard },
  { id: 'simulator', label: 'What-If Simulator', mobileLabel: 'What-If', icon: Sliders },
  { id: 'calendar', label: 'Calendar & Stats', mobileLabel: 'Calendar', icon: CalendarDays },
  { id: 'settings', label: 'Settings', mobileLabel: 'Settings', icon: Settings },
];

const ADMIN_UID = import.meta.env.VITE_ADMIN_UID || '';

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(isFirebaseConfigured);
  const [localPreviewMode, setLocalPreviewMode] = useState(false);
  const [syncStatus, setSyncStatus] = useState('idle');
  const [syncError, setSyncError] = useState('');

  const [state, setState] = useState(() => createInitialState());
  const [activeTab, setActiveTab] = useState('dashboard');
  const [calendarFocusDate, setCalendarFocusDate] = useState(null);
  const [extraModalDate, setExtraModalDate] = useState(null);
  const [toast, setToast] = useState(null);
  const [orbPulseKey, setOrbPulseKey] = useState(0);

  const cloudHydratedRef = useRef(false);
  const debounceTimerRef = useRef(null);

  const showToast = (message, tone = 'info') => {
    setToast({ id: Date.now(), message, tone });
    setTimeout(() => {
      setToast((curr) => (curr && Date.now() - curr.id >= 3200 ? null : curr));
    }, 3400);
  };

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthLoading(false);
      return undefined;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (!firebaseUser) {
        cloudHydratedRef.current = false;
        setUser(null);
        setState(createInitialState());
        setActiveTab('dashboard');
        setSyncStatus('idle');
        setAuthLoading(false);
        return;
      }

      cloudHydratedRef.current = false;
      setUser(firebaseUser);
      setLocalPreviewMode(false);
      setAuthLoading(true);

      const cachedState = loadTrackerState(firebaseUser.uid);

      try {
        const userRef = doc(db, 'users', firebaseUser.uid);
        const snap = await getDoc(userRef);

        if (snap.exists()) {
          const rawCloud = snap.data() || {};
          const cloudData = normalizeTrackerState(rawCloud);
          const shouldPushLocal =
            cloudData.subjects.length === 0 && cachedState.subjects.length > 0;
          const resolvedData = shouldPushLocal ? cachedState : cloudData;
          if (!resolvedData.profile.studentName && firebaseUser.displayName) {
            resolvedData.profile.studentName = firebaseUser.displayName;
          }
          saveTrackerState(resolvedData, firebaseUser.uid);
          setState(resolvedData);
          if (shouldPushLocal || !rawCloud.email) {
            await setDoc(
              userRef,
              {
                profile: resolvedData.profile,
                subjects: resolvedData.subjects,
                timeSlots: resolvedData.timeSlots,
                timetable: resolvedData.timetable,
                logs: resolvedData.logs,
                holidays: resolvedData.holidays || [],
                notifications: resolvedData.notifications,
                email: firebaseUser.email || '',
                displayName:
                  firebaseUser.displayName || resolvedData.profile.studentName || '',
                photoURL: firebaseUser.photoURL || '',
                lastUpdated: serverTimestamp(),
              },
              { merge: true }
            );
          }
          setSyncStatus('synced');
          setSyncError('');
        } else {
          const initialForUser = {
            ...cachedState,
            profile: {
              ...cachedState.profile,
              studentName:
                cachedState.profile.studentName || firebaseUser.displayName || '',
            },
          };
          saveTrackerState(initialForUser, firebaseUser.uid);
          setState(initialForUser);
          setSyncStatus('syncing');

          await setDoc(
            userRef,
            {
              profile: initialForUser.profile,
              subjects: initialForUser.subjects,
              timeSlots: initialForUser.timeSlots,
              timetable: initialForUser.timetable,
              logs: initialForUser.logs,
              holidays: initialForUser.holidays || [],
              notifications: initialForUser.notifications,
              email: firebaseUser.email || '',
              displayName:
                firebaseUser.displayName || initialForUser.profile.studentName || '',
              photoURL: firebaseUser.photoURL || '',
              lastUpdated: serverTimestamp(),
            },
            { merge: true }
          );
          setSyncStatus('synced');
          setSyncError('');
        }
      } catch (err) {
        setState(cachedState);
        setSyncStatus('offline');
        setSyncError(err?.message || 'Could not reach Cloud Firestore.');
      } finally {
        cloudHydratedRef.current = true;
        setAuthLoading(false);
      }
    });

    return () => {
      unsubscribe();
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (user) {
      saveTrackerState(state, user.uid);
      if (!cloudHydratedRef.current || !db) return undefined;

      setSyncStatus('syncing');
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

      const uidSnapshot = user.uid;
      debounceTimerRef.current = setTimeout(async () => {
        try {
          const userRef = doc(db, 'users', uidSnapshot);
          await setDoc(
            userRef,
            {
              profile: state.profile,
              subjects: state.subjects,
              timeSlots: state.timeSlots,
              timetable: state.timetable,
              logs: state.logs,
              holidays: state.holidays || [],
              notifications: state.notifications,
              email: user.email || '',
              displayName: user.displayName || state.profile?.studentName || '',
              photoURL: user.photoURL || '',
              lastUpdated: serverTimestamp(),
            },
            { merge: true }
          );
          setSyncStatus('synced');
          setSyncError('');
        } catch (err) {
          setSyncStatus('offline');
          setSyncError(err?.message || 'Cloud sync blocked or offline.');
        }
      }, 800);

      return () => {
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      };
    }

    if (localPreviewMode) {
      saveTrackerState(state, null);
    }

    return undefined;
  }, [state, user, localPreviewMode]);

  const handleEnterLocalPreview = () => {
    setState(loadTrackerState(null));
    setLocalPreviewMode(true);
    setActiveTab('dashboard');
  };

  const handleSignOut = async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    cloudHydratedRef.current = false;

    if (auth && user) {
      try {
        await signOut(auth);
      } catch {
        // Proceed with local cleanup
      }
    }

    setUser(null);
    setLocalPreviewMode(false);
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
        todayIso
      ),
    [state.subjects, state.logs, state.profile, state.timetable, state.holidays, todayIso]
  );

  const streak = useMemo(
    () => calculateAttendanceStreak(state.logs, todayIso),
    [state.logs, todayIso]
  );

  const riskAlerts = useMemo(
    () =>
      getProactiveRiskAlerts(
        state.subjects,
        state.logs,
        state.timetable,
        state.profile,
        todayIso,
        state.holidays || []
      ),
    [state.subjects, state.logs, state.timetable, state.profile, todayIso, state.holidays]
  );

  const unmarkedClasses = useMemo(
    () =>
      getUnmarkedPastClasses(
        state.subjects,
        state.logs,
        state.timetable,
        state.profile,
        todayIso,
        state.holidays || []
      ),
    [state.subjects, state.logs, state.timetable, state.profile, todayIso, state.holidays]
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
          'Take 10 seconds to log today’s lectures and labs in 75% Studio.'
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

  const handleLogScheduledClass = (dateIso, ttEntry, subject, weight, newStatus) => {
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
        const entryObj = {
          id:
            existingIdx !== -1
              ? dayLogs[existingIdx].id
              : `log_${dateIso}_${ttEntry.id}_${Date.now()}`,
          timetableEntryId: ttEntry.id,
          subjectId: subject.id,
          slotId: ttEntry.slotId,
          weight,
          status: newStatus,
          isExtra: false,
          timestamp: Date.now(),
        };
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
  };

  const handleQuickLogSubject = (subject, status) => {
    setOrbPulseKey((k) => k + 1);
    setState((prev) => {
      const dayLogs = [...(prev.logs[todayIso] || [])];
      dayLogs.push({
        id: `quick_${todayIso}_${subject.id}_${Date.now()}`,
        subjectId: subject.id,
        weight: subject.weight || 1,
        status,
        isExtra: true,
        label: 'Quick Card Log',
        timestamp: Date.now(),
      });
      return {
        ...prev,
        logs: { ...prev.logs, [todayIso]: dayLogs },
      };
    });
    showToast(
      `Logged ${subject.code} as ${status.toUpperCase()} (+${subject.weight || 1}h)`
    );
  };

  const handleSaveExtraClass = ({ date, subjectId, weight, status, label }) => {
    setOrbPulseKey((k) => k + 1);
    setState((prev) => {
      const dayLogs = [...(prev.logs[date] || [])];
      dayLogs.push({
        id: `extra_${date}_${subjectId}_${Date.now()}`,
        subjectId,
        weight,
        status,
        isExtra: true,
        label,
        timestamp: Date.now(),
      });
      return {
        ...prev,
        logs: { ...prev.logs, [date]: dayLogs },
      };
    });
    showToast(
      status === 'scheduled'
        ? 'Upcoming extra class scheduled — semester forecast updated.'
        : 'Extra class logged.'
    );
  };

  const handleToggleHoliday = (dateIso, existingHoliday) => {
    setOrbPulseKey((k) => k + 1);
    if (existingHoliday) {
      setState((prev) => ({
        ...prev,
        holidays: (prev.holidays || []).filter((h) => h.id !== existingHoliday.id),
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

  const handleJumpToCalendarDate = (dateIso) => {
    setCalendarFocusDate(dateIso);
    setActiveTab('calendar');
  };

  const handleDeleteExtraLog = (dateIso, logId) => {
    setOrbPulseKey((k) => k + 1);
    setState((prev) => ({
      ...prev,
      logs: {
        ...prev.logs,
        [dateIso]: (prev.logs[dateIso] || []).filter((l) => l.id !== logId),
      },
    }));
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
    setState((prev) => {
      const nextLogs = { ...prev.logs };
      unmarkedClasses.forEach((item) => {
        const dayLogs = [...(nextLogs[item.date] || [])];
        dayLogs.push({
          id: `resolved_${item.date}_${item.timetableEntry.id}_${Date.now()}`,
          timetableEntryId: item.timetableEntry.id,
          subjectId: item.subject.id,
          slotId: item.timetableEntry.slotId,
          weight: item.weight,
          status: 'present',
          isExtra: false,
          timestamp: Date.now(),
        });
        nextLogs[item.date] = dayLogs;
      });
      return { ...prev, logs: nextLogs };
    });
    showToast(`Marked ${unmarkedClasses.length} unmarked classes as Present.`);
  };

  const handleLoadDemo = () => {
    const demoState = buildDemoBTechState();
    if (user?.displayName && !demoState.profile.studentName) {
      demoState.profile.studentName = user.displayName;
    }
    setState(demoState);
    setActiveTab('dashboard');
    setOrbPulseKey((k) => k + 1);
    showToast('Loaded demo B.Tech CSE schedule!');
  };

  const handleResetOnboarding = () => {
    const fresh = createInitialState();
    if (user?.displayName) fresh.profile.studentName = user.displayName;
    setState(fresh);
    setActiveTab('dashboard');
    showToast('Workspace reset to onboarding.');
  };

  if (authLoading) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-3 bg-[#F4EFE6]">
        <div className="grain-overlay" />
        <Loader2 className="w-8 h-8 text-[#4F5D2F] animate-spin" />
        <p className="font-display text-lg font-semibold text-[#1F2418]">
          Syncing your 75% Studio…
        </p>
      </div>
    );
  }

  if (!user && !localPreviewMode) {
    return <LoginScreen onLocalPreview={handleEnterLocalPreview} />;
  }

  if (!state.profile.onboardingCompleted) {
    return (
      <>
        <div className="grain-overlay" />
        <OnboardingWizard
          initialState={state}
          user={user}
          onComplete={(completedState) => {
            setState(completedState);
            setActiveTab('dashboard');
          }}
          onLoadDemo={handleLoadDemo}
          onSignOut={handleSignOut}
        />
      </>
    );
  }

  const isAdmin = Boolean(user?.uid && ADMIN_UID && user.uid === ADMIN_UID);
  const visibleTabs = isAdmin
    ? [...BASE_TABS, { id: 'admin', label: 'Admin', mobileLabel: 'Admin', icon: ShieldCheck }]
    : BASE_TABS;

  const userInitial = (state.profile.studentName || user?.displayName || user?.email || 'S')
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <div className="relative min-h-[100dvh] flex flex-col overflow-x-clip">
      <div className="grain-overlay" />

      {/* Fullscreen Interactive Ceramic & Frosted Glass 3D Sculpture Backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0 opacity-65">
        <AmbientHeroCanvas className="w-full h-full" intensity={0.88} />
      </div>

      {/* Top Sticky Editorial Header */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-[#F4EFE6]/85 border-b border-[#E4DAC7]">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 py-2.5 sm:py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-3">
          <div className="flex items-center justify-between gap-2.5 min-w-0">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-[#4F5D2F] text-[#FAF7F0] flex items-center justify-center shadow-xs shrink-0">
                <GraduationCap className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="font-display text-base sm:text-xl font-semibold text-[#1F2418] leading-tight truncate">
                    75% Studio
                  </h1>
                  {user && (
                    <span
                      title={syncError || 'Cloud Firestore Sync Status'}
                      className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono-num ${
                        syncStatus === 'offline' && syncError
                          ? 'bg-[#B8543B]/12 border-[#B8543B]/35 text-[#8E3B27]'
                          : 'bg-[#FAF7F0] border-[#E4DAC7] text-[#4F5D2F]'
                      }`}
                    >
                      <Cloud className="w-3 h-3" />
                      {syncStatus === 'syncing'
                        ? 'Syncing…'
                        : syncStatus === 'offline'
                        ? syncError?.toLowerCase().includes('permission')
                          ? 'Sync Blocked'
                          : 'Cached'
                        : 'Synced'}
                    </span>
                  )}
                </div>
                <p className="text-[11px] sm:text-xs text-[#5C6152] truncate">
                  {state.profile.studentName || user?.displayName
                    ? `${state.profile.studentName || user?.displayName} · ${
                        state.profile.branch || 'B.Tech'
                      }`
                    : state.profile.branch || 'B.Tech Subject-Wise Tracker'}
                </p>
              </div>
            </div>

            {/* Mobile-only compact Avatar + Sync + Sign-Out controls */}
            <div className="flex md:hidden items-center gap-1.5 shrink-0">
              {user && (
                <span
                  title={syncError || 'Cloud Sync'}
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-full border ${
                    syncStatus === 'offline' && syncError
                      ? 'bg-[#B8543B]/12 border-[#B8543B]/35 text-[#8E3B27]'
                      : 'bg-[#FAF7F0] border-[#E4DAC7] text-[#4F5D2F]'
                  }`}
                >
                  <Cloud className="w-3.5 h-3.5" />
                </span>
              )}
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Student'}
                  className="w-8 h-8 rounded-full border border-[#E4DAC7] object-cover"
                />
              ) : (
                <span className="w-8 h-8 rounded-full bg-[#4F5D2F]/14 border border-[#4F5D2F]/25 text-xs font-semibold text-[#3A4620] flex items-center justify-center">
                  {userInitial}
                </span>
              )}
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#FAF7F0] border border-[#E4DAC7] text-[#8E3B27] hover:border-[#B8543B] cursor-pointer"
                title={user ? `Sign out (${user.email})` : 'Exit Local Mode'}
                aria-label="Sign Out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Tablet-only Sign Out pill (hidden on mobile & lg) */}
            <button
              type="button"
              onClick={handleSignOut}
              className="hidden md:inline-flex lg:hidden items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-semibold text-[#8E3B27] hover:border-[#B8543B] cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>

          {/* Desktop / Tablet Top Navigation Bar */}
          <div className="hidden md:flex items-center justify-between lg:justify-end gap-2">
            <nav className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:pb-0">
              {visibleTabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#4F5D2F] text-[#FAF7F0] shadow-xs'
                        : 'bg-[#FAF7F0]/85 text-[#3A4620] border border-[#E4DAC7] hover:border-[#4F5D2F]/50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={handleSignOut}
              className="hidden lg:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FAF7F0]/85 border border-[#E4DAC7] text-xs font-semibold text-[#8E3B27] hover:bg-[#B8543B]/10 hover:border-[#B8543B]/40 transition-colors cursor-pointer shrink-0"
              title={user ? `Sign out (${user.email})` : 'Exit Local Mode'}
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-3.5 sm:px-6 pt-4 sm:pt-6 pb-2">
        <AnimatePresence mode="wait">
          {activeTab === 'dashboard' && (
            <motion.div
              key="tab_dashboard"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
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
                onDeleteExtraLog={handleDeleteExtraLog}
                onResolveUnmarked={handleResolveUnmarked}
                onResolveAllUnmarkedPresent={handleResolveAllUnmarkedPresent}
                onOpenExtraModal={() => setExtraModalDate(todayIso)}
                onJumpToCalendarDate={handleJumpToCalendarDate}
              />
            </motion.div>
          )}

          {activeTab === 'simulator' && (
            <motion.div
              key="tab_simulator"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <WhatIfSimulator state={state} baselineSummary={subjectSummary} />
            </motion.div>
          )}

          {activeTab === 'calendar' && (
            <motion.div
              key="tab_calendar"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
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
              />
            </motion.div>
          )}

          {activeTab === 'settings' && (
            <motion.div
              key="tab_settings"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <SettingsPanel
                state={state}
                user={user}
                syncStatus={syncStatus}
                onUpdateState={setState}
                onLoadDemo={handleLoadDemo}
                onResetOnboarding={handleResetOnboarding}
                onSignOut={handleSignOut}
                onShowToast={showToast}
                onTestReminder={() =>
                  triggerNotification(
                    '75% Studio Reminder',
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
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <AdminDashboard adminUid={user?.uid} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <FooterBadge className="pb-24 md:pb-6" />

      {/* Mobile Fixed Frosted-Cream Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 inset-x-0 z-40 md:hidden backdrop-blur-md bg-[#FAF7F0]/92 border-t border-[#E4DAC7] pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-12px_rgba(58,70,32,0.12)]"
      >
        <div
          className="grid items-center px-1.5 py-1.5"
          style={{
            gridTemplateColumns: `repeat(${visibleTabs.length}, minmax(0, 1fr))`,
          }}
        >
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl transition-colors cursor-pointer ${
                  isActive
                    ? 'text-[#3A4620] bg-[#4F5D2F]/12 font-semibold'
                    : 'text-[#5C6152] hover:text-[#1F2418]'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-[#4F5D2F]' : ''}`} />
                <span className="text-[10px] leading-tight truncate max-w-full">
                  {tab.mobileLabel || tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Extra / Makeup Class Modal */}
      <AnimatePresence>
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

      {/* Toast Feedback Banner */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12 }}
            className={`fixed bottom-20 md:bottom-5 right-4 left-4 sm:left-auto z-50 sm:max-w-sm px-4 py-3 rounded-2xl shadow-lg border flex items-center gap-2.5 text-xs font-semibold ${
              toast.tone === 'error'
                ? 'bg-[#B8543B] text-[#FAF7F0] border-[#8E3B27]'
                : 'bg-[#3A4620] text-[#FAF7F0] border-[#4F5D2F]'
            }`}
          >
            <BellRing className="w-4 h-4 shrink-0" />
            <span>{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
