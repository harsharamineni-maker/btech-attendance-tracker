import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { MASCOT_DIALOGUE_BANK, pickMascotDialogue } from '../data/mascotDialogue';
import { MASCOT_DIALOGUE_BANK_BOY } from '../data/mascotDialogueBoy';
import { composeModularReaction } from '../data/mascotModular';
import {
  BANTER_SCENES,
  DAILY_SECRETS,
  extractFirstName,
  formatBanterChoices,
  getAllMascotStickers,
  getBondLevelInfo,
  getMascotSrc,
  interpolateMascotText,
  pickBanterScene,
} from '../data/mascotBondData';
import { BANTER_SCENES_BOY, DAILY_SECRETS_BOY } from '../data/mascotBondDataBoy';
import { addDays, eachDateInRange, getDayShort, getTodayLocal } from '../utils/dateUtils';
import {
  canRefillDailyAiPack,
  drawUnusedAiBanterScene,
  drawUnusedAiReaction,
  fetchDailyAiPack,
  getCachedDailyDare,
  pruneOldAiPacks,
} from '../utils/dailyAiPack';
import {
  acceptDailyBet,
  addRememberedFact,
  computeCompanionMood,
  computeYesterdaySummary,
  consumePendingSwitchTease,
  deleteRememberedFact,
  getFriendlyFirstName,
  getMemorySummary,
  getOrCreateDailyBet,
  getRememberedFacts,
  getTopExcuse,
  loadCompanionMemory,
  recordAttendanceMemory,
  recordCompanionSwitch,
  recordExcuse,
  recordProfSyncMismatch,
  recordVisitDate,
  resolveDailyBet,
} from '../utils/companionMemory';
import {
  getChatQuotaRemaining,
  loadChatHistory,
  saveChatHistory,
  sendQuickChatTurn,
} from '../utils/quickChat';
import { getEpisodesForCompanion } from '../data/companionEpisodes';
import { getEffectiveDayInfo } from '../utils/scheduleEngine';
import { db } from '../firebase';
import { buildFullUserFirestorePayload, syncMascotBondDelta } from '../utils/firestoreSync';

const COMPANION_MODE_KEY = 'btech_mascot_companion_mode_v1';
const COMPANION_ID_KEY = 'bunkly_companion_id';
const COMPANION_PROMPT_SEEN_KEY = 'bunkly_companion_prompt_seen';
const BOND_STORAGE_PREFIX = 'btech_mascot_bond_v1_';
const LAST_ACTIVE_KEY = 'btech_mascot_last_active_v1';
const GREETING_SESSION_PREFIX = 'btech_mascot_greeted_';
const BANTER_SESSION_PREFIX = 'btech_mascot_autobanter_';

export const DEFAULT_MASCOT_BOND = {
  xp: 0,
  level: 1,
  streak: 0,
  lastLoggedDay: null,
  lastSecretClaimedDate: null,
  claimedSecretDates: [],
  lastHeadpatDate: null,
  lastWinBackDate: null,
  dailyBanterXpDate: null,
  dailyBanterXpCount: 0,
  seenBanterIds: [],
  completedEpisodeIds: [],
};

const MascotContext = createContext(null);

export function useMascot() {
  return useContext(MascotContext);
}

export function triggerCelebrationHaptic() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([12, 30, 12]);
    }
  } catch {
    // Ignore unsupported platforms
  }
}

export function normalizeMascotBond(raw) {
  const base = { ...DEFAULT_MASCOT_BOND };
  if (!raw || typeof raw !== 'object') return base;
  const xp = Math.max(0, Math.round(Number(raw.xp) || 0));
  const info = getBondLevelInfo(xp);
  const claimedSecretDates = Array.isArray(raw.claimedSecretDates)
    ? raw.claimedSecretDates.filter(Boolean).slice(-90)
    : [];
  if (raw.lastSecretClaimedDate && !claimedSecretDates.includes(raw.lastSecretClaimedDate)) {
    claimedSecretDates.push(raw.lastSecretClaimedDate);
  }
  const completedEpisodeIds = Array.isArray(raw.completedEpisodeIds)
    ? raw.completedEpisodeIds.filter(Boolean).slice(-24)
    : [];
  return {
    ...base,
    ...raw,
    xp,
    level: info.level,
    streak: Math.max(0, Math.round(Number(raw.streak) || 0)),
    dailyBanterXpCount: Math.max(0, Math.round(Number(raw.dailyBanterXpCount) || 0)),
    seenBanterIds: Array.isArray(raw.seenBanterIds) ? raw.seenBanterIds.slice(-24) : [],
    claimedSecretDates,
    completedEpisodeIds,
  };
}

/**
 * Compute today's class logging progress for Daily Secret unlocking.
 */
export function computeTodayLogProgress(state, todayIso = getTodayLocal()) {
  const subjects = Array.isArray(state?.subjects) ? state.subjects : [];
  const subjectSet = new Set(subjects.map((s) => s.id));
  const dayInfo = getEffectiveDayInfo(todayIso, state || {});
  const scheduled = (dayInfo.slots || []).filter((slot) => subjectSet.has(slot.subjectId));
  const dayLogs = Array.isArray(state?.logs?.[todayIso]) ? state.logs[todayIso] : [];

  let todayLogged = 0;
  scheduled.forEach((ttEntry) => {
    const hasLog = dayLogs.some(
      (l) =>
        !l.isExtra &&
        (l.timetableEntryId === ttEntry.id ||
          (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId))
    );
    if (hasLog) todayLogged += 1;
  });

  const todayAnyLogsCount = dayLogs.filter((l) => l && l.status).length;
  const todayTotal = scheduled.length;
  const unlocked = todayTotal > 0 ? todayLogged >= todayTotal : todayAnyLogsCount >= 1;

  return {
    todayTotal,
    todayLogged,
    todayAnyLogsCount,
    unlocked,
  };
}

/**
 * Pure detector for yesterday's & recent multi-day missed scheduled classes.
 * Strictly honors [max(semesterStart, trackingStartDate), min(yesterday, semesterEnd)],
 * Holidays, Working Saturdays (dayOverrides), and off Sundays.
 */
export function analyzeMissedAttendance(state, todayIso = getTodayLocal()) {
  const empty = {
    yesterdayIso: addDays(todayIso, -1),
    missedYesterdayCount: 0,
    yesterdayScheduledCount: 0,
    missedMultiDays: 0,
    mostRecentMissedDate: null,
  };

  if (
    !state?.profile?.onboardingCompleted ||
    !Array.isArray(state.subjects) ||
    state.subjects.length === 0
  ) {
    return empty;
  }

  const yesterdayIso = addDays(todayIso, -1);
  const semStart = state.profile.semesterStart || '';
  const semEnd = state.profile.semesterEnd || '';
  const trackStart = state.profile.trackingStartDate || semStart;
  const startBound =
    trackStart && semStart
      ? trackStart > semStart
        ? trackStart
        : semStart
      : trackStart || semStart;
  const endBound = semEnd && semEnd < yesterdayIso ? semEnd : yesterdayIso;

  if (!startBound || !endBound || startBound > endBound) {
    return empty;
  }

  const subjectSet = new Set(state.subjects.map((s) => s.id));

  const inspectDateMissing = (dateIso) => {
    const dayInfo = getEffectiveDayInfo(dateIso, state);
    const scheduled = (dayInfo.slots || []).filter((slot) => subjectSet.has(slot.subjectId));
    if (scheduled.length === 0) {
      return { scheduledCount: 0, unloggedCount: 0, loggedCount: 0 };
    }
    const dayLogs = Array.isArray(state.logs?.[dateIso]) ? state.logs[dateIso] : [];
    let unloggedCount = 0;
    let loggedCount = 0;

    scheduled.forEach((ttEntry) => {
      const hasLog = dayLogs.some(
        (l) =>
          !l.isExtra &&
          (l.timetableEntryId === ttEntry.id ||
            (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId))
      );
      if (hasLog) loggedCount += 1;
      else unloggedCount += 1;
    });

    return { scheduledCount: scheduled.length, unloggedCount, loggedCount };
  };

  let missedYesterdayCount = 0;
  let yesterdayScheduledCount = 0;
  if (yesterdayIso >= startBound && yesterdayIso <= endBound) {
    const yRes = inspectDateMissing(yesterdayIso);
    missedYesterdayCount = yRes.unloggedCount;
    yesterdayScheduledCount = yRes.scheduledCount;
  }

  const windowStart =
    addDays(yesterdayIso, -3) > startBound ? addDays(yesterdayIso, -3) : startBound;
  const recentDates =
    windowStart <= endBound ? eachDateInRange(windowStart, endBound, 6).reverse() : [];

  let consecutiveZeroDays = 0;
  let mostRecentMissedDate = null;

  for (const dIso of recentDates) {
    const res = inspectDateMissing(dIso);
    if (res.scheduledCount === 0) continue;
    if (res.loggedCount === 0) {
      consecutiveZeroDays += 1;
      if (!mostRecentMissedDate) mostRecentMissedDate = dIso;
    } else {
      break;
    }
  }

  return {
    yesterdayIso,
    missedYesterdayCount,
    yesterdayScheduledCount,
    missedMultiDays: consecutiveZeroDays >= 2 ? consecutiveZeroDays : 0,
    mostRecentMissedDate: mostRecentMissedDate || (missedYesterdayCount > 0 ? yesterdayIso : null),
  };
}

export function MascotProvider({
  children,
  state,
  subjectSummary = null,
  user = null,
  isAppReady = false,
  isTourActive = false,
  isBusyHidden = false,
  unreadNoticeCount = 0,
  streak = 0,
  onJumpToCalendarDate = null,
  onOpenNotices = null,
  onSyncCompanionMode = null,
  onSyncCompanionChoice = null,
  onSyncMascotBond = null,
}) {
  const [localMode, setLocalMode] = useState(() => {
    try {
      const saved = localStorage.getItem(COMPANION_MODE_KEY);
      return saved === 'quiet' ? 'quiet' : 'flirty';
    } catch {
      return 'flirty';
    }
  });

  const [localCompanionId, setLocalCompanionId] = useState(() => {
    try {
      return localStorage.getItem(COMPANION_ID_KEY) === 'boy' ? 'boy' : 'girl';
    } catch {
      return 'girl';
    }
  });

  const [localPromptSeen, setLocalPromptSeen] = useState(() => {
    try {
      return localStorage.getItem(COMPANION_PROMPT_SEEN_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const companionId =
    state?.profile?.companionId === 'boy' || state?.profile?.companionId === 'girl'
      ? state.profile.companionId
      : localCompanionId;

  const hasSeenCompanionChoice =
    typeof state?.profile?.hasSeenCompanionChoice === 'boolean'
      ? state.profile.hasSeenCompanionChoice
      : localPromptSeen;

  const activeDialogueBank =
    companionId === 'boy' ? MASCOT_DIALOGUE_BANK_BOY : MASCOT_DIALOGUE_BANK;
  const activeBanterPool = companionId === 'boy' ? BANTER_SCENES_BOY : BANTER_SCENES;
  const activeSecretsPool = companionId === 'boy' ? DAILY_SECRETS_BOY : DAILY_SECRETS;
  const winBackPhrase = companionId === 'boy' ? 'Win Him Back' : 'Win Her Back';
  const talkToLabel = companionId === 'boy' ? 'Talk to Him' : 'Talk to Her';

  useEffect(() => {
    try {
      localStorage.setItem(COMPANION_ID_KEY, companionId);
    } catch {
      // Ignore quota
    }
    if (typeof Image !== 'undefined') {
      getAllMascotStickers(companionId).forEach((src) => {
        const img = new Image();
        img.src = src;
        img.decode?.().catch(() => {});
      });
    }
  }, [companionId]);

  const companionMode =
    state?.profile?.companionMode === 'quiet' || state?.profile?.companionMode === 'flirty'
      ? state.profile.companionMode
      : localMode;

  const setCompanionMode = useCallback(
    (nextMode) => {
      const resolved = nextMode === 'quiet' ? 'quiet' : 'flirty';
      setLocalMode(resolved);
      try {
        localStorage.setItem(COMPANION_MODE_KEY, resolved);
      } catch {
        // Ignore
      }
      onSyncCompanionMode?.(resolved);
      if (resolved === 'quiet') {
        setActiveBubble(null);
        setHubOpen(false);
      }
    },
    [onSyncCompanionMode]
  );

  // Bond state synced cleanly with state.mascotBond + localStorage fallback
  const [localBondFallback, setLocalBondFallback] = useState(() => {
    try {
      const raw = localStorage.getItem(`${BOND_STORAGE_PREFIX}${user?.uid || 'local'}`);
      return raw ? normalizeMascotBond(JSON.parse(raw)) : { ...DEFAULT_MASCOT_BOND };
    } catch {
      return { ...DEFAULT_MASCOT_BOND };
    }
  });

  const bond = useMemo(() => {
    const cloudBond = state?.mascotBond ? normalizeMascotBond(state.mascotBond) : null;
    if (cloudBond && cloudBond.xp >= localBondFallback.xp) return cloudBond;
    return localBondFallback;
  }, [state?.mascotBond, localBondFallback]);

  const bondRef = useRef(bond);
  bondRef.current = bond;

  const bondInfo = useMemo(() => getBondLevelInfo(bond.xp, companionId), [bond.xp, companionId]);
  const bondLevelRef = useRef(bondInfo.level);
  bondLevelRef.current = bondInfo.level;

  const firstName = useMemo(
    () =>
      getFriendlyFirstName(
        state?.studentProfile?.name || state?.profile?.studentName,
        user?.displayName
      ),
    [state?.studentProfile?.name, state?.profile?.studentName, user?.displayName]
  );

  const [activeBubble, setActiveBubble] = useState(null);
  const [hubOpen, setHubOpenRaw] = useState(false);
  // currentMessage = { id, sceneId?, mascot, title, text, xpBadge, replyChoices: [], threadDepth: 0, source }
  const [currentMessage, setCurrentMessage] = useState(null);
  const [repliesExpanded, setRepliesExpanded] = useState(false);
  const [heartBurstKey, setHeartBurstKey] = useState(0);
  const currentMessageRef = useRef(currentMessage);
  currentMessageRef.current = currentMessage;

  const hubContent = useMemo(
    () =>
      currentMessage
        ? {
            mascot: currentMessage.mascot,
            title: currentMessage.title,
            copy: currentMessage.text,
            xpBadge: currentMessage.xpBadge || null,
          }
        : null,
    [currentMessage]
  );
  const [dangerFlag, setDangerFlag] = useState(false);
  const [adoringUntilMs, setAdoringUntilMs] = useState(0);
  const [unreadAlertDot, setUnreadAlertDot] = useState(false);
  const [externalBusyCount, setExternalBusyCount] = useState(0);
  const [tourRevealCompanion, setTourRevealCompanion] = useState(false);
  const [hoverAnticipation, setHoverAnticipationRaw] = useState(null);
  const [chatHistory, setChatHistory] = useState([]);
  const [suggestedChatChips, setSuggestedChatChips] = useState([]);
  const [rememberedFacts, setRememberedFacts] = useState(() => getRememberedFacts());
  const [dailyBet, setDailyBet] = useState(() => loadCompanionMemory().dailyBet || null);
  const [isChatSending, setIsChatSending] = useState(false);
  const [chatQuotaVersion, setChatQuotaVersion] = useState(0);
  const [aiPackVersion, setAiPackVersion] = useState(0);
  const [memoryVersion, setMemoryVersion] = useState(0);

  const registerBusyOverlay = useCallback((active) => {
    setExternalBusyCount((c) => Math.max(0, c + (active ? 1 : -1)));
  }, []);

  const lastIdxMapRef = useRef({});
  const routineToastCountRef = useRef(0);
  const newlyUnlockedTierRef = useRef(0);
  const idleAlternateRef = useRef(0);
  const lastSpecialHookAtRef = useRef(0);
  const debounceTimerRef = useRef(null);
  const dismissTimerRef = useRef(null);
  const levelUpTimerRef = useRef(null);
  const followUpTimerRef = useRef(null);
  const isBubblePausedRef = useRef(false);
  const pokeTimesRef = useRef([]);
  const astrolabeCooldownRef = useRef(0);
  const sessionEvaluatedRef = useRef('');
  const autoBanterDoneRef = useRef('');
  const celebratedStreakRef = useRef(0);
  const activeBubbleRef = useRef(activeBubble);
  activeBubbleRef.current = activeBubble;

  const todayIso = getTodayLocal();
  const todayProgress = useMemo(
    () => computeTodayLogProgress(state, todayIso),
    [state, todayIso]
  );
  const missedSummary = useMemo(
    () => analyzeMissedAttendance(state, todayIso),
    [state, todayIso]
  );

  // Hydrate rolling daily chat history cleanly on companion/day switch
  useEffect(() => {
    setChatHistory(loadChatHistory(companionId, todayIso));
  }, [companionId, todayIso]);

  // Compute yesterday digest on rollover so morning teasing knows what happened
  const yesterdaySummary = useMemo(
    () => computeYesterdaySummary(state?.logs || {}, state?.subjects || [], todayIso),
    [state?.logs, state?.subjects, todayIso]
  );

  // Live 6-state emotional mood machine
  const companionMoodInfo = useMemo(() => {
    const mem = loadCompanionMemory();
    return computeCompanionMood({
      subjects: state?.subjects || [],
      logs: state?.logs || {},
      memory: mem,
      subjectStatsMap: subjectSummary?.subjectStatsMap || {},
      now: new Date(),
      streak,
    });
  }, [state?.subjects, state?.logs, subjectSummary?.subjectStatsMap, streak, memoryVersion]);
  const companionMood = companionMoodInfo.mood;

  const deleteFact = useCallback((factId) => {
    const updated = deleteRememberedFact(factId);
    setRememberedFacts(updated);
    setMemoryVersion((v) => v + 1);
  }, []);

  const secretClaimedToday =
    bond.lastSecretClaimedDate === todayIso ||
    (Array.isArray(bond.claimedSecretDates) && bond.claimedSecretDates.includes(todayIso));
  const secretReadyToClaim = todayProgress.unlocked && !secretClaimedToday;
  const stateRef = useRef(state);
  stateRef.current = state;

  // Dynamic Mood Calculation: sulking -> excited -> playful / adoring
  const mood = useMemo(() => {
    if (adoringUntilMs > Date.now()) return 'adoring';
    if (missedSummary.missedYesterdayCount > 0 || dangerFlag) return 'sulking';
    if (todayProgress.unlocked || streak >= 3) return 'excited';
    return 'playful';
  }, [adoringUntilMs, missedSummary.missedYesterdayCount, dangerFlag, todayProgress.unlocked, streak]);

  const setHoverAnticipation = useCallback(
    (info) => {
      if (companionMode === 'quiet' || isTourActive) return;
      if (!info) {
        setHoverAnticipationRaw(null);
        return;
      }
      setHoverAnticipationRaw({
        status: info.status === 'absent' ? 'absent' : 'present',
        subjectCode: info.subjectCode || '',
        pct: info.pct ?? null,
      });
    },
    [companionMode, isTourActive]
  );

  const hoverWhisper = useMemo(() => {
    if (!hoverAnticipation) return null;
    if (
      hoverAnticipation.status === 'absent' &&
      hoverAnticipation.pct !== null &&
      hoverAnticipation.pct < 78
    ) {
      return companionId === 'boy'
        ? "Don't even think about it..."
        : "Don't even think about it...";
    }
    if (hoverAnticipation.status === 'present') {
      return companionId === 'boy' ? 'Back-row approved~' : "That's more like it~";
    }
    return null;
  }, [hoverAnticipation, companionId]);

  const ambientPose = useMemo(() => {
    if (hoverAnticipation) {
      if (
        hoverAnticipation.status === 'absent' &&
        hoverAnticipation.pct !== null &&
        hoverAnticipation.pct < 78
      ) {
        return getMascotSrc(companionId, 'pout.png');
      }
      if (hoverAnticipation.status === 'present') {
        return getMascotSrc(companionId, 'wink.png');
      }
    }
    if (mood === 'adoring') return getMascotSrc(companionId, 'blush_peek.png');
    if (mood === 'sulking') {
      return getMascotSrc(
        companionId,
        missedSummary.missedYesterdayCount > 0 ? 'jealous.png' : 'pout.png'
      );
    }
    if (mood === 'excited') {
      return getMascotSrc(companionId, secretReadyToClaim ? 'kiss.png' : 'heart.png');
    }
    return getMascotSrc(companionId, 'smirk.png');
  }, [companionId, hoverAnticipation, mood, missedSummary.missedYesterdayCount, secretReadyToClaim]);

  const setHubOpen = useCallback((nextValOrUpdater) => {
    setHubOpenRaw((prev) => {
      const next =
        typeof nextValOrUpdater === 'function' ? nextValOrUpdater(prev) : Boolean(nextValOrUpdater);
      if (!next) {
        if (followUpTimerRef.current) {
          clearTimeout(followUpTimerRef.current);
          followUpTimerRef.current = null;
        }
        setRepliesExpanded(false);
      }
      return next;
    });
  }, []);

  const buildInterpVars = useCallback(
    (extra = {}) => {
      const lowest = subjectSummary?.lowestSubject;
      return {
        name: firstName,
        subject: extra.subject || lowest?.subject?.code || 'this course',
        pct:
          extra.pct !== undefined && extra.pct !== null
            ? extra.pct
            : lowest?.stats?.percentage !== undefined && lowest?.stats?.percentage !== null
            ? lowest.stats.percentage.toFixed(1)
            : '75.0',
        safeBunks:
          extra.safeBunks !== undefined && extra.safeBunks !== null
            ? extra.safeBunks
            : lowest?.stats?.safeSkipsSessions ?? 0,
        neededClasses:
          extra.neededClasses !== undefined && extra.neededClasses !== null
            ? extra.neededClasses
            : lowest?.stats?.mustAttendSessions ?? 0,
        done: todayProgress.todayLogged,
        total: todayProgress.todayTotal || todayProgress.todayAnyLogsCount,
        streak: Math.max(streak, bondRef.current.streak || 0),
        count: extra.count ?? 0,
        days: extra.days ?? 0,
        diff: extra.diff ?? '',
        asOfDate: extra.asOfDate ?? '',
        level: bondInfo.level,
        bondLevel: bondInfo.level,
        levelTitle: bondInfo.title,
      };
    },
    [
      firstName,
      subjectSummary?.lowestSubject,
      todayProgress.todayLogged,
      todayProgress.todayTotal,
      todayProgress.todayAnyLogsCount,
      streak,
      bondInfo.level,
      bondInfo.title,
    ]
  );

  const scheduleDismiss = useCallback((durationMs) => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    if (isBubblePausedRef.current) return;
    dismissTimerRef.current = window.setTimeout(() => {
      setActiveBubble(null);
      dismissTimerRef.current = null;
    }, durationMs);
  }, []);

  const dismissBubble = useCallback(() => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    setActiveBubble(null);
  }, []);

  const setBubbleHovered = useCallback(
    (hovered) => {
      isBubblePausedRef.current = hovered;
      if (hovered) {
        if (dismissTimerRef.current) {
          clearTimeout(dismissTimerRef.current);
          dismissTimerRef.current = null;
        }
      } else if (activeBubbleRef.current) {
        const hasInteractive =
          Boolean(activeBubbleRef.current.actionLabel) ||
          Boolean(activeBubbleRef.current.banterScene) ||
          Boolean(activeBubbleRef.current.quickReplies?.length);
        scheduleDismiss(hasInteractive ? 9000 : 5500);
      }
    },
    [scheduleDismiss]
  );

  const persistBond = useCallback(
    (nextBond) => {
      const normalized = normalizeMascotBond(nextBond);
      setLocalBondFallback(normalized);
      try {
        localStorage.setItem(
          `${BOND_STORAGE_PREFIX}${user?.uid || 'local'}`,
          JSON.stringify(normalized)
        );
      } catch {
        // Ignore quota error
      }
      onSyncMascotBond?.(normalized);
      return normalized;
    },
    [user?.uid, onSyncMascotBond]
  );

  const fireHeartBurst = useCallback(() => {
    setHeartBurstKey((k) => k + 1);
  }, []);

  const triggerMascot = useCallback(
    (category, options = {}) => {
      if (companionMode === 'quiet' || isTourActive) return;

      if (category.startsWith('astrolabe_') && !options.force) {
        const now = Date.now();
        if (now - astrolabeCooldownRef.current < 4000) return;
        astrolabeCooldownRef.current = now;
      }

      if (category === 'absent_danger') setDangerFlag(true);
      if (category === 'recovered_75' || category === 'present_all_done_today') {
        setDangerFlag(false);
      }

      const emit = () => {
        const vars = buildInterpVars({
          subject: options.subjectName,
          pct: options.pct,
          safeBunks: options.safeBunks,
          neededClasses: options.neededClasses,
          count: options.count,
          days: options.days,
          streak: options.streak,
          diff: options.diff,
          asOfDate: options.asOfDate,
        });
        const bank = options.bankOverride || activeDialogueBank;
        const targetCid = options.companionIdOverride || companionId;

        let line = null;
        if (!options.skipAiPack) {
          line = drawUnusedAiReaction({
            companionId: targetCid,
            todayIso,
            category,
            vars,
          });
        }

        if (!line && options.allowModular) {
          routineToastCountRef.current += 1;
          if (routineToastCountRef.current % 4 === 0) {
            line = composeModularReaction(targetCid, category, vars);
          }
        }

        if (!line) {
          const prioritizeNewTier =
            newlyUnlockedTierRef.current > 0 &&
            newlyUnlockedTierRef.current === bondLevelRef.current;
          line = pickMascotDialogue(
            category,
            vars,
            lastIdxMapRef.current,
            bondLevelRef.current,
            bank,
            {
              companionId: targetCid,
              prioritizeNewTier,
            }
          );
          if (prioritizeNewTier) {
            newlyUnlockedTierRef.current = 0;
          }
        }

        if (typeof line.index === 'number') {
          lastIdxMapRef.current[category] = line.index;
        }
        const resolvedMascot = getMascotSrc(targetCid, line.mascot);
        const resolvedQuickReplies = Array.isArray(line.quickReplies)
          ? line.quickReplies.map((qr) => ({
              ...qr,
              replyMascot: getMascotSrc(targetCid, qr.replyMascot),
            }))
          : null;
        const resolvedReplyChoices = Array.isArray(line.replyChoices)
          ? line.replyChoices.map((rc) => ({
              ...rc,
              replyMascot: getMascotSrc(targetCid, rc.replyMascot),
            }))
          : [];

        if (options.heartBurst) {
          fireHeartBurst();
        }

        const bubbleObj = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          category,
          mascot: resolvedMascot,
          title: line.title,
          copy: line.copy,
          xpGained: options.xpGained || 0,
          heartBurst: Boolean(options.heartBurst),
          actionLabel: options.actionLabel || null,
          onAction: options.onAction || null,
          quickReplies: resolvedQuickReplies,
          banterScene: null,
        };
        setActiveBubble(bubbleObj);
        if (options.syncHub !== false) {
          const msgSource = category.startsWith('greeting_') ? 'greeting' : 'event';
          setCurrentMessage({
            id: `hub_${Date.now()}`,
            sceneId: null,
            mascot: resolvedMascot,
            title: line.title,
            text: line.copy,
            xpBadge: options.xpGained ? `+${options.xpGained} XP` : null,
            replyChoices: resolvedReplyChoices,
            threadDepth: 0,
            source: msgSource,
          });
          setRepliesExpanded(false);
        }
        scheduleDismiss(
          options.actionLabel || (line.quickReplies && line.quickReplies.length > 0)
            ? 8500
            : 5500
        );
      };

      if (options.immediate) {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        emit();
        return;
      }

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        emit();
      }, 180);
    },
    [companionMode, companionId, todayIso, activeDialogueBank, isTourActive, buildInterpVars, fireHeartBurst, scheduleDismiss]
  );

  const switchCompanion = useCallback(
    (nextId, { markSeen = true, welcomeBubble = true, showInHub = false } = {}) => {
      const resolvedId = nextId === 'boy' ? 'boy' : 'girl';
      const hadPriorSwitch = Boolean(getMemorySummary(todayIso)?.lastCompanionSwitchAt);
      recordCompanionSwitch(resolvedId);
      const nextBank = resolvedId === 'boy' ? MASCOT_DIALOGUE_BANK_BOY : MASCOT_DIALOGUE_BANK;
      lastIdxMapRef.current = {};
      setLocalCompanionId(resolvedId);
      setChatHistory([]);
      try {
        localStorage.setItem(COMPANION_ID_KEY, resolvedId);
        if (markSeen) {
          setLocalPromptSeen(true);
          localStorage.setItem(COMPANION_PROMPT_SEEN_KEY, 'true');
        }
      } catch {
        // Ignore quota
      }
      onSyncCompanionChoice?.({
        companionId: resolvedId,
        hasSeenCompanionChoice: markSeen ? true : hasSeenCompanionChoice,
      });

      if (typeof Image !== 'undefined') {
        getAllMascotStickers(resolvedId).forEach((src) => {
          const img = new Image();
          img.src = src;
          img.decode?.().catch(() => {});
        });
      }

      if (showInHub || welcomeBubble) {
        const teaseSwitch = hadPriorSwitch && Boolean(consumePendingSwitchTease());
        const welcomeCat = teaseSwitch ? 'companion_switch_tease' : 'companion_welcome';
        const line = pickMascotDialogue(
          welcomeCat,
          buildInterpVars(),
          {},
          bondLevelRef.current,
          nextBank,
          { companionId: resolvedId }
        );
        const resolvedMascot = getMascotSrc(resolvedId, line.mascot);
        setCurrentMessage({
          id: `welcome_${Date.now()}`,
          sceneId: null,
          mascot: resolvedMascot,
          title: line.title,
          text: line.copy,
          xpBadge: null,
          replyChoices: [],
          threadDepth: 0,
          source: 'greeting',
        });
        setRepliesExpanded(false);

        if (welcomeBubble && companionMode !== 'quiet' && !isTourActive) {
          triggerMascot(welcomeCat, {
            immediate: true,
            bankOverride: nextBank,
            companionIdOverride: resolvedId,
          });
        }
      }
    },
    [
      todayIso,
      companionMode,
      isTourActive,
      hasSeenCompanionChoice,
      onSyncCompanionChoice,
      buildInterpVars,
      triggerMascot,
    ]
  );

  const dismissCompanionChoice = useCallback(() => {
    setLocalPromptSeen(true);
    try {
      localStorage.setItem(COMPANION_PROMPT_SEEN_KEY, 'true');
    } catch {
      // Ignore quota
    }
    onSyncCompanionChoice?.({
      companionId,
      hasSeenCompanionChoice: true,
    });
  }, [companionId, onSyncCompanionChoice]);

  const awardBondXp = useCallback(
    (amount, patchFields = {}, options = {}) => {
      if (!amount && Object.keys(patchFields).length === 0) return { xpAwarded: 0, leveledUp: false };
      const curr = bondRef.current;
      const oldLevel = getBondLevelInfo(curr.xp).level;
      const xpDelta = Math.max(0, Math.round(amount || 0));
      const nextXp = curr.xp + xpDelta;
      const newInfo = getBondLevelInfo(nextXp);
      const nextStreak = Math.max(curr.streak || 0, streak || 0);
      const nextBond = persistBond({
        ...curr,
        ...patchFields,
        xp: nextXp,
        level: newInfo.level,
        streak: nextStreak,
        lastLoggedDay: options.markActiveDay ? todayIso : curr.lastLoggedDay,
      });

      if (user?.uid && db) {
        const isSameBanterDay = curr.dailyBanterXpDate === todayIso;
        const banterDelta =
          patchFields.dailyBanterXpDate === todayIso && isSameBanterDay
            ? Math.max(0, (patchFields.dailyBanterXpCount || 0) - (curr.dailyBanterXpCount || 0))
            : 0;
        const resetBanterCount =
          patchFields.dailyBanterXpDate === todayIso && !isSameBanterDay
            ? patchFields.dailyBanterXpCount ?? 1
            : undefined;
        const prevSeenSet = new Set(Array.isArray(curr.seenBanterIds) ? curr.seenBanterIds : []);
        const newSeenBanterIds = Array.isArray(patchFields.seenBanterIds)
          ? patchFields.seenBanterIds.filter((id) => !prevSeenSet.has(id))
          : [];
        const prevEpisodeSet = new Set(
          Array.isArray(curr.completedEpisodeIds) ? curr.completedEpisodeIds : []
        );
        const newCompletedEpisodeIds = Array.isArray(patchFields.completedEpisodeIds)
          ? patchFields.completedEpisodeIds.filter((id) => !prevEpisodeSet.has(id))
          : [];

        syncMascotBondDelta({
          db,
          uid: user.uid,
          xpDelta,
          newLevel: newInfo.level,
          streak: nextStreak,
          lastLoggedDay: options.markActiveDay ? todayIso : undefined,
          lastSecretClaimedDate: patchFields.lastSecretClaimedDate,
          claimedSecretDate: patchFields.lastSecretClaimedDate || undefined,
          lastHeadpatDate: patchFields.lastHeadpatDate,
          lastWinBackDate: patchFields.lastWinBackDate,
          dailyBanterXpDate: patchFields.dailyBanterXpDate,
          dailyBanterXpDelta: banterDelta,
          resetDailyBanterCount: resetBanterCount,
          newSeenBanterIds,
          newCompletedEpisodeIds,
          buildFallbackPayload: () =>
            buildFullUserFirestorePayload({ ...(stateRef.current || {}), mascotBond: nextBond }, user),
        }).catch(() => {});
      }

      const leveledUp = newInfo.level > oldLevel;
      if (leveledUp) {
        newlyUnlockedTierRef.current = newInfo.level;
        triggerCelebrationHaptic();
        if (levelUpTimerRef.current) clearTimeout(levelUpTimerRef.current);
        levelUpTimerRef.current = window.setTimeout(() => {
          triggerMascot('level_up', {
            immediate: true,
            heartBurst: true,
            xpGained: 0,
          });
        }, options.delayLevelUpMs ?? 1200);
      }
    return { xpAwarded: amount, leveledUp, newInfo, nextBond };
    },
    [persistBond, streak, todayIso, triggerMascot, user]
  );

  // Expand the contextual replies for the CURRENT message on screen (never overwrites her text!)
  const revealReplies = useCallback(() => {
    if (currentMessageRef.current?.replyChoices?.length > 0) {
      setRepliesExpanded(true);
    }
  }, []);

  // Start a fresh unseen Banter conversation tree (used by "✨ New Topic" / "💬 Talk to Her" / startup auto-banter)
  const startNextBanter = useCallback(
    ({ inBubble = false } = {}) => {
      if (companionMode === 'quiet' || isTourActive) return;
      if (followUpTimerRef.current) {
        clearTimeout(followUpTimerRef.current);
        followUpTimerRef.current = null;
      }
      const isWeekend = ['Sat', 'Sun'].includes(getDayShort(todayIso));
      const aiScene = drawUnusedAiBanterScene({ companionId, todayIso });
      const scene =
        aiScene ||
        pickBanterScene({
          companionId,
          level: bondLevelRef.current,
          hasDanger: (subjectSummary?.dangerCount || 0) > 0,
          streak,
          isWeekend,
          seenBanterIds: bondRef.current.seenBanterIds,
          banterPool: activeBanterPool,
        });
      const vars = buildInterpVars();
      const promptCopy = interpolateMascotText(scene.prompt, vars);
      const formattedChoices = formatBanterChoices(scene.choices, vars);
      const formattedScene = {
        ...scene,
        promptCopy,
        choices: formattedChoices,
      };

      const nextMsgTitle =
        scene.isAiPack ? 'Fresh Between Us ✨' : `${bondInfo.title} · Chat`;

      if (inBubble) {
        setActiveBubble({
          id: `banter_${Date.now()}`,
          category: 'banter_prompt',
          mascot: scene.mascot,
          title: nextMsgTitle,
          copy: promptCopy,
          banterScene: formattedScene,
        });
        scheduleDismiss(9500);
      } else {
        setCurrentMessage({
          id: `banter_${Date.now()}`,
          sceneId: scene.id,
          mascot: scene.mascot,
          title: scene.isAiPack ? 'Fresh Between Us ✨' : 'Just Between Us~',
          text: promptCopy,
          xpBadge: null,
          replyChoices: formattedChoices,
          threadDepth: 0,
          source: 'banter',
        });
        setRepliesExpanded(true);
      }
    },
    [
      companionId,
      companionMode,
      activeBanterPool,
      isTourActive,
      todayIso,
      subjectSummary?.dangerCount,
      streak,
      buildInterpVars,
      bondInfo.title,
      scheduleDismiss,
    ]
  );

  // Tap any contextual reply choice (Turn 1 -> Turn 2 -> Turn 3+ in-thread)
  const selectReplyChoice = useCallback(
    (choice) => {
      if (!choice) return;
      const prevMsg = currentMessageRef.current;
      const curr = bondRef.current;
      const isTodayCap = curr.dailyBanterXpDate === todayIso;
      const usedToday = isTodayCap ? curr.dailyBanterXpCount || 0 : 0;
      const isTurnZero = !prevMsg || prevMsg.threadDepth === 0;
      const canEarnXp = isTurnZero ? usedToday < 3 : usedToday <= 5;
      const earnedXp = canEarnXp ? choice.xp || 10 : 0;

      const patch = {};
      if (isTurnZero) {
        patch.dailyBanterXpDate = todayIso;
        patch.dailyBanterXpCount = canEarnXp ? usedToday + 1 : usedToday;
      }
      if (prevMsg?.sceneId && !String(prevMsg.sceneId).startsWith('ai_banter_')) {
        const eligibleCount = activeBanterPool.filter(
          (s) => (s.minBondLevel ?? s.minLevel ?? 1) <= bondLevelRef.current
        ).length;
        let nextSeen = [
          ...(curr.seenBanterIds || []).filter((id) => id !== prevMsg.sceneId),
          prevMsg.sceneId,
        ].slice(-24);
        if (eligibleCount > 1 && nextSeen.length >= eligibleCount) {
          nextSeen = [prevMsg.sceneId];
        }
        patch.seenBanterIds = nextSeen;
      }

      if (earnedXp > 0 || Object.keys(patch).length > 0) {
        awardBondXp(earnedXp, patch, { delayLevelUpMs: 1400 });
      }

      if (choice.heartBurst) {
        fireHeartBurst();
        triggerCelebrationHaptic();
      }

      const nextChoices = Array.isArray(choice.followUpChoices) ? choice.followUpChoices : [];
      setCurrentMessage({
        id: `reply_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sceneId: prevMsg?.sceneId || null,
        mascot: choice.replyMascot,
        title: choice.label,
        text: choice.replyText,
        xpBadge: earnedXp > 0 ? `+${earnedXp} XP` : null,
        replyChoices: nextChoices,
        threadDepth: (prevMsg?.threadDepth || 0) + 1,
        source: prevMsg?.source || 'banter',
      });
      setRepliesExpanded(nextChoices.length > 0);
    },
    [todayIso, activeBanterPool, awardBondXp, fireHeartBurst]
  );

  const selectBanterChoice = useCallback(
    (scene, choice, { fromBubble = false } = {}) => {
      if (!scene || !choice) return;
      if (!fromBubble) {
        selectReplyChoice(choice);
        return;
      }

      const curr = bondRef.current;
      const isTodayCap = curr.dailyBanterXpDate === todayIso;
      const usedToday = isTodayCap ? curr.dailyBanterXpCount || 0 : 0;
      const canEarnXp = usedToday < 3;
      const earnedXp = canEarnXp ? choice.xp || 12 : 0;

      const isAiScene = String(scene.id || '').startsWith('ai_banter_');
      const eligibleCount = activeBanterPool.filter(
        (s) => (s.minBondLevel ?? s.minLevel ?? 1) <= bondLevelRef.current
      ).length;
      let nextSeen = isAiScene
        ? curr.seenBanterIds || []
        : [
            ...(curr.seenBanterIds || []).filter((id) => id !== scene.id),
            scene.id,
          ].slice(-24);
      if (!isAiScene && eligibleCount > 1 && nextSeen.length >= eligibleCount) {
        nextSeen = [scene.id];
      }

      awardBondXp(
        earnedXp,
        {
          dailyBanterXpDate: todayIso,
          dailyBanterXpCount: canEarnXp ? usedToday + 1 : usedToday,
          ...(isAiScene ? {} : { seenBanterIds: nextSeen }),
        },
        { delayLevelUpMs: 1400 }
      );

      if (choice.heartBurst) {
        fireHeartBurst();
        triggerCelebrationHaptic();
      }

      const nextChoices = Array.isArray(choice.followUpChoices) ? choice.followUpChoices : [];
      setCurrentMessage({
        id: `banter_reply_${Date.now()}`,
        sceneId: scene.id,
        mascot: choice.replyMascot,
        title: choice.label,
        text: choice.replyText,
        xpBadge: earnedXp > 0 ? `+${earnedXp} XP` : null,
        replyChoices: nextChoices,
        threadDepth: 1,
        source: 'banter',
      });
      setRepliesExpanded(false);

      setActiveBubble({
        id: `banter_reply_${Date.now()}`,
        category: 'banter_reply',
        mascot: choice.replyMascot,
        title: choice.label,
        copy: choice.replyText,
        xpGained: earnedXp,
        heartBurst: Boolean(choice.heartBurst),
        banterScene: null,
      });
      scheduleDismiss(5500);
    },
    [selectReplyChoice, todayIso, activeBanterPool, awardBondXp, fireHeartBurst, scheduleDismiss]
  );

  const selectQuickReply = useCallback(
    (quickReply) => {
      const currBubble = activeBubbleRef.current;
      if (!quickReply || !currBubble) return;
      if (typeof quickReply.onSelectCustom === 'function') {
        const res = quickReply.onSelectCustom();
        if (res) {
          setActiveBubble({
            ...currBubble,
            id: `qr_custom_${Date.now()}`,
            mascot: res.mascot || quickReply.replyMascot,
            title: res.title || quickReply.label,
            copy: res.copy || quickReply.replyText,
            xpGained: res.xpGained || 0,
            heartBurst: Boolean(res.heartBurst),
            quickReplies: null,
            banterScene: null,
          });
          setCurrentMessage({
            id: `qr_custom_hub_${Date.now()}`,
            sceneId: null,
            mascot: res.mascot || quickReply.replyMascot,
            title: res.title || quickReply.label,
            text: res.copy || quickReply.replyText,
            xpBadge: res.xpGained > 0 ? `+${res.xpGained} XP` : null,
            replyChoices: [],
            threadDepth: 1,
            source: 'event',
          });
          scheduleDismiss(5800);
        }
        return;
      }

      const curr = bondRef.current;
      const isTodayCap = curr.dailyBanterXpDate === todayIso;
      const usedToday = isTodayCap ? curr.dailyBanterXpCount || 0 : 0;
      const canEarnXp = usedToday < 5 && (quickReply.xp || 0) > 0;
      const earnedXp = canEarnXp ? quickReply.xp : 0;
      if (earnedXp > 0) {
        awardBondXp(earnedXp, {}, { delayLevelUpMs: 1400 });
      }

      if (quickReply.heartBurst) {
        fireHeartBurst();
        triggerCelebrationHaptic();
      }

      const nextBubble = {
        ...currBubble,
        id: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        mascot: quickReply.replyMascot,
        title: quickReply.label,
        copy: quickReply.replyText,
        xpGained: earnedXp,
        heartBurst: Boolean(quickReply.heartBurst),
        quickReplies: null,
        banterScene: null,
      };
      setActiveBubble(nextBubble);
      setCurrentMessage({
        id: nextBubble.id,
        sceneId: null,
        mascot: quickReply.replyMascot,
        title: quickReply.label,
        text: quickReply.replyText,
        xpBadge: earnedXp > 0 ? `+${earnedXp} XP` : null,
        replyChoices: Array.isArray(quickReply.followUpChoices) ? quickReply.followUpChoices : [],
        threadDepth: 1,
        source: 'event',
      });
      setRepliesExpanded(false);
      scheduleDismiss(4500);
    },
    [todayIso, awardBondXp, fireHeartBurst, scheduleDismiss]
  );

  // ❤️ Compliment / Headpat
  const triggerHeadpat = useCallback(() => {
    const allowedInTour = isTourActive && tourRevealCompanion;
    if (companionMode === 'quiet' && !allowedInTour) return;
    if (followUpTimerRef.current) {
      clearTimeout(followUpTimerRef.current);
      followUpTimerRef.current = null;
    }
    const curr = bondRef.current;
    const canEarnXp = curr.lastHeadpatDate !== todayIso;
    const earnedXp = canEarnXp ? 8 : 0;
    if (canEarnXp) {
      awardBondXp(earnedXp, { lastHeadpatDate: todayIso }, { delayLevelUpMs: 1300 });
    }
    fireHeartBurst();
    triggerCelebrationHaptic();
    const vars = buildInterpVars();
    const aiBlush = !isTourActive
      ? drawUnusedAiReaction({
          companionId,
          todayIso,
          category: 'headpat_compliment',
          vars,
        })
      : null;
    const prioritizeNewTier =
      newlyUnlockedTierRef.current > 0 && newlyUnlockedTierRef.current === bondLevelRef.current;
    const line =
      aiBlush ||
      pickMascotDialogue(
        'headpat_compliment',
        vars,
        lastIdxMapRef.current,
        bondLevelRef.current,
        activeDialogueBank,
        { companionId, prioritizeNewTier }
      );
    if (!aiBlush && prioritizeNewTier) {
      newlyUnlockedTierRef.current = 0;
    }
    if (typeof line.index === 'number') {
      lastIdxMapRef.current.headpat_compliment = line.index;
    }
    setCurrentMessage({
      id: `blush_${Date.now()}`,
      sceneId: null,
      mascot: getMascotSrc(companionId, line.mascot),
      title: line.title,
      text: line.copy,
      xpBadge: earnedXp > 0 ? `+${earnedXp} XP` : null,
      replyChoices: Array.isArray(line.replyChoices)
        ? line.replyChoices.map((rc) => ({
            ...rc,
            replyMascot: getMascotSrc(companionId, rc.replyMascot),
          }))
        : [],
      threadDepth: 0,
      source: 'blush',
    });
    setRepliesExpanded(false);
  }, [companionMode, companionId, activeDialogueBank, isTourActive, tourRevealCompanion, todayIso, awardBondXp, fireHeartBurst, buildInterpVars]);

  // 🎁 Daily Full-Log Secret Reward
  const claimDailySecret = useCallback(() => {
    if (companionMode === 'quiet') return;
    if (followUpTimerRef.current) {
      clearTimeout(followUpTimerRef.current);
      followUpTimerRef.current = null;
    }
    const curr = bondRef.current;

    if (!todayProgress.unlocked) {
      const promptCopy =
        todayProgress.todayTotal > 0
          ? `Only ${todayProgress.todayLogged}/${todayProgress.todayTotal} classes logged today, ${firstName}~ Finish all of today's classes and I'll whisper my secret note!`
          : `No scheduled classes today, ${firstName}~ Log 1 quick/extra check-in today to unlock my secret note!`;
      setCurrentMessage({
        id: `secret_locked_${Date.now()}`,
        sceneId: null,
        mascot: getMascotSrc(companionId, 'secret.png'),
        title: `Locked (${todayProgress.todayLogged}/${todayProgress.todayTotal || 1})`,
        text: promptCopy,
        xpBadge: null,
        replyChoices: [],
        threadDepth: 0,
        source: 'secret',
      });
      setRepliesExpanded(false);
      return;
    }

    const dayNum = Number(todayIso.replace(/-/g, '')) || 1;
    const secretItem = activeSecretsPool[dayNum % activeSecretsPool.length];
    const vars = buildInterpVars();
    const title = interpolateMascotText(secretItem.title, vars);
    const copy = interpolateMascotText(secretItem.copy, vars);

    const canEarnXp = !secretClaimedToday;
    const earnedXp = canEarnXp ? 25 : 0;
    if (canEarnXp) {
      const nextClaimed = [
        ...(Array.isArray(curr.claimedSecretDates) ? curr.claimedSecretDates : []).filter(
          (d) => d !== todayIso
        ),
        todayIso,
      ];
      awardBondXp(
        earnedXp,
        { lastSecretClaimedDate: todayIso, claimedSecretDates: nextClaimed },
        { delayLevelUpMs: 1400 }
      );
    }
    setAdoringUntilMs(Date.now() + 90000);
    fireHeartBurst();
    triggerCelebrationHaptic();
    setUnreadAlertDot(false);
    setCurrentMessage({
      id: `secret_${Date.now()}`,
      sceneId: null,
      mascot: getMascotSrc(companionId, secretItem.mascot),
      title,
      text: copy,
      xpBadge: earnedXp > 0 ? `+${earnedXp} XP` : 'Unlocked ♥',
      replyChoices: [],
      threadDepth: 0,
      source: 'secret',
    });
    setRepliesExpanded(false);
  }, [
    companionMode,
    companionId,
    activeSecretsPool,
    todayProgress.unlocked,
    todayProgress.todayLogged,
    todayProgress.todayTotal,
    firstName,
    todayIso,
    secretClaimedToday,
    buildInterpVars,
    awardBondXp,
    fireHeartBurst,
  ]);

  // Attendance Event Hooks (Present, Absent, Undo, Win Her/Him Back, Time & Stat Buckets)
  const recordAttendanceEvent = useCallback(
    ({
      actionType, // 'present' | 'absent' | 'od' | 'cancelled' | 'undo' | 'past_fix'
      dateIso,
      subjectCode,
      subjectId = null,
      slotId = null,
      afterPct = null,
      safeBunks = null,
      neededClasses = null,
      sameDayAbsentCount = 0,
      justRecovered75 = false,
      allTodayDone = false,
      wasSulkingYesterday = false,
    }) => {
      if (companionMode === 'quiet' || isTourActive) return;

      // Keep local behavioral Companion Memory updated on attendance actions
      if (actionType === 'present' || actionType === 'od' || actionType === 'absent') {
        recordAttendanceMemory({
          actionType,
          subjectCode,
          dateIso,
          streak,
          justRecovered75,
        });
      }

      // Check optional mid-day AI refill silently if user exhausted today's pack
      if (user?.uid && canRefillDailyAiPack(companionId, todayIso)) {
        const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        fetchDailyAiPack({
          companionId,
          todayIso,
          isRefill: true,
          payload: {
            companionId,
            firstName: String(firstName || 'troublemaker').slice(0, 24),
            bondLevel: bondLevelRef.current,
            streak,
            dayOfWeek: dayNames[new Date().getDay()] || 'Today',
            memorySummary: getMemorySummary(todayIso),
          },
        })
          .then((r) => {
            if (r?.ok) setAiPackVersion((v) => v + 1);
          })
          .catch(() => {});
      }

      // Special forgiveness loop when logging yesterday while sulking
      if (
        wasSulkingYesterday &&
        dateIso === missedSummary.yesterdayIso &&
        actionType !== 'undo' &&
        actionType !== 'cancelled'
      ) {
        const canEarnWinBack = bondRef.current.lastWinBackDate !== missedSummary.yesterdayIso;
        const winXp = canEarnWinBack ? 20 : 0;
        if (canEarnWinBack) {
          awardBondXp(
            winXp,
            { lastWinBackDate: missedSummary.yesterdayIso },
            { markActiveDay: true, delayLevelUpMs: 1500 }
          );
        }
        setAdoringUntilMs(Date.now() + 120000);
        setDangerFlag(false);
        triggerCelebrationHaptic();
        triggerMascot('win_her_back', {
          subjectName: subjectCode,
          pct: afterPct !== null ? afterPct.toFixed(1) : undefined,
          safeBunks,
          neededClasses,
          xpGained: winXp,
          heartBurst: true,
        });
        return;
      }

      if (actionType === 'past_fix') {
        triggerMascot('calendar_past_fix', {
          subjectName: subjectCode,
          pct: afterPct !== null ? afterPct.toFixed(1) : undefined,
          safeBunks,
          neededClasses,
        });
        return;
      }

      if (actionType === 'undo') {
        triggerMascot('undo_action');
        return;
      }

      if (actionType === 'present' || actionType === 'od') {
        const xpAward = justRecovered75 ? 25 : 10;
        awardBondXp(xpAward, {}, { markActiveDay: true, delayLevelUpMs: 1400 });

        if (justRecovered75) {
          triggerCelebrationHaptic();
          triggerMascot('recovered_75', {
            subjectName: subjectCode,
            pct: afterPct !== null ? afterPct.toFixed(1) : undefined,
            safeBunks,
            neededClasses,
            xpGained: xpAward,
            heartBurst: true,
          });
        } else if (allTodayDone) {
          triggerCelebrationHaptic();
          const allDoneCat =
            secretClaimedToday && routineToastCountRef.current % 2 === 1
              ? 'celebrate'
              : 'present_all_done_today';
          triggerMascot(allDoneCat, {
            subjectName: subjectCode,
            pct: afterPct !== null ? afterPct.toFixed(1) : undefined,
            safeBunks,
            neededClasses,
            xpGained: xpAward,
            heartBurst: true,
            actionLabel: !secretClaimedToday ? 'Claim Daily Secret 🎁' : null,
            onAction: !secretClaimedToday
              ? () => {
                  dismissBubble();
                  setHubOpen(true);
                  claimDailySecret();
                }
              : null,
          });
        } else {
          const now = new Date();
          const mins = now.getHours() * 60 + now.getMinutes();
          const presentCategory =
            mins < 9 * 60 + 30
              ? 'present_early'
              : mins >= 13 * 60 + 30 && mins <= 16 * 60 + 30
              ? 'present_afternoon'
              : 'present_normal';

          triggerMascot(presentCategory, {
            subjectName: subjectCode,
            pct: afterPct !== null ? afterPct.toFixed(1) : undefined,
            safeBunks,
            neededClasses,
            xpGained: xpAward,
            allowModular: true,
          });
        }
        return;
      }

      // Check Daily Bet resolution first (won / lost payoff)
      if (
        (actionType === 'present' || actionType === 'od' || actionType === 'absent') &&
        subjectId &&
        dateIso === todayIso
      ) {
        const betRes = resolveDailyBet({ dateIso, subjectId, slotId, actionType });
        if (betRes.resolved) {
          setDailyBet(betRes.bet);
          setMemoryVersion((v) => v + 1);
          if (betRes.outcome === 'won') {
            const winXp = betRes.xpEligible ? 20 : 0;
            if (winXp > 0) awardBondXp(winXp, {}, { markActiveDay: true, delayLevelUpMs: 1400 });
            triggerCelebrationHaptic();
            fireHeartBurst();
            const cid = companionId;
            setActiveBubble({
              id: `bet_won_${Date.now()}`,
              category: 'bet_won',
              mascot: getMascotSrc(cid, cid === 'boy' ? 'heart.png' : 'kiss.png'),
              title: 'Bet Won ♥',
              copy:
                cid === 'boy'
                  ? `Kept your word on ${subjectCode}, ${firstName}~ Honestly, competence looks dangerously good on you. Collecting my coffee smile later.`
                  : `You actually won our ${subjectCode} bet, ${firstName}! Look at you keeping your word—it's kind of ridiculously attractive.`,
              xpGained: winXp,
              heartBurst: true,
              quickReplies: null,
              banterScene: null,
            });
            scheduleDismiss(7000);
            return;
          }
          if (betRes.outcome === 'lost') {
            const cid = companionId;
            setActiveBubble({
              id: `bet_lost_${Date.now()}`,
              category: 'bet_lost',
              mascot: getMascotSrc(cid, cid === 'boy' ? 'smirk.png' : 'jealous.png'),
              title: 'You Owe Me One 😏',
              copy:
                cid === 'boy'
                  ? `You bailed on our ${subjectCode} bet, ${firstName}. Officially, you owe me coffee and five minutes after class tomorrow.`
                  : `Lost our ${subjectCode} bet already? Oh, you owe me big tomorrow, ${firstName}—don't think I forget.`,
              xpGained: 0,
              heartBurst: false,
              quickReplies: null,
              banterScene: null,
            });
            scheduleDismiss(7000);
            return;
          }
        }
      }

      if (actionType === 'absent') {
        const xpAward = 5;
        awardBondXp(xpAward, {}, { markActiveDay: true, delayLevelUpMs: 1400 });
        const targetPct = Number(state?.profile?.targetPercentage) || 75;
        const pctFixed = afterPct !== null ? afterPct.toFixed(1) : undefined;
        const cid = companionId;
        const memNow = loadCompanionMemory();
        const sleptCount = Number(memNow.excuseCounts?.slept_in) || 0;

        const makeExcuseReply = (key, label) => ({
          label,
          xp: 0,
          replyMascot: getMascotSrc(
            cid,
            key === 'missed_you'
              ? 'blush_peek.png'
              : key === 'slept_in'
              ? 'smirk.png'
              : 'pout.png'
          ),
          heartBurst: key === 'missed_you',
          onSelectCustom: () => {
            const exRes = recordExcuse({
              key,
              subjectName: subjectCode || 'class',
              dateIso,
              slotKey: slotId || `${subjectCode || 'quick'}_absent`,
            });
            setMemoryVersion((v) => v + 1);
            if (exRes.xpEligible) {
              awardBondXp(5, {}, { delayLevelUpMs: 1200 });
            }
            if (key === 'missed_you') {
              fireHeartBurst();
              return {
                title: 'Wait—Say That Again! ♥',
                copy:
                  cid === 'boy'
                    ? `Wait, you skipped ${subjectCode} just to talk to me? Don't say that with a straight face, ${firstName}—wrecking my composure over here.`
                    : `Okay, blaming ${subjectCode} on missing me is SO unfair, ${firstName}... my ears are literally burning right now.`,
                mascot: getMascotSrc(cid, cid === 'boy' ? 'shy.png' : 'kiss.png'),
                xpGained: exRes.xpEligible ? 5 : 0,
                heartBurst: true,
              };
            }
            if (key === 'slept_in') {
              const repeats = exRes.count;
              return {
                title: repeats >= 2 ? `Snooze #${repeats}, Really? 😏` : 'Slept In Again?~',
                copy:
                  repeats >= 2
                    ? `That's excuse #${repeats} on my record, ${firstName}. Give me your number and I'll wake you up myself tomorrow.`
                    : `Sleeping through ${subjectCode}? You're lucky that excuse is half-cute—still owing me one tomorrow.`,
                mascot: getMascotSrc(cid, 'smirk.png'),
                xpGained: exRes.xpEligible ? 5 : 0,
                heartBurst: false,
              };
            }
            return {
              title: 'Fair, Barely~',
              copy:
                cid === 'boy'
                  ? `Boring lecture? Should've pulled me into the back row—we'd have made ${subjectCode} way more interesting.`
                  : `Calling ${subjectCode} boring when you could've just texted me from the back row? Next time ask first.`,
              mascot: getMascotSrc(cid, 'pout.png'),
              xpGained: exRes.xpEligible ? 5 : 0,
              heartBurst: false,
            };
          },
        });

        const absentCat =
          sameDayAbsentCount >= 2
            ? 'absent_streak'
            : afterPct !== null && afterPct + 1e-9 < targetPct
            ? 'absent_danger'
            : afterPct !== null && afterPct < 82
            ? 'absent_edge'
            : 'absent_safe';

        const excuseLabel =
          sleptCount >= 2 && absentCat !== 'absent_danger'
            ? `Slept in again, or what's the excuse for ${subjectCode}?`
            : absentCat === 'absent_danger'
            ? `Okay jokes aside, ${subjectCode} dropped to ${pctFixed}%—what happened?`
            : `Ditching ${subjectCode} already, ${firstName}? Tell me why—`;

        setActiveBubble({
          id: `absent_ex_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          category: absentCat,
          mascot: getMascotSrc(
            cid,
            absentCat === 'absent_danger'
              ? 'pout.png'
              : absentCat === 'absent_streak'
              ? 'jealous.png'
              : 'smirk.png'
          ),
          title:
            absentCat === 'absent_streak'
              ? 'Two Skips & No Invite? 😏'
              : absentCat === 'absent_danger'
              ? `Watch ${subjectCode} (${pctFixed}%)`
              : `Skipping ${subjectCode}?`,
          copy: excuseLabel,
          xpGained: xpAward,
          heartBurst: false,
          quickReplies: [
            makeExcuseReply('slept_in', 'Slept in'),
            makeExcuseReply('boring_class', 'Boring class'),
            makeExcuseReply('missed_you', 'Missed you instead'),
          ],
          banterScene: null,
        });
        scheduleDismiss(9500);
        if (absentCat === 'absent_danger') setDangerFlag(true);
        return;
      }
    },
    [
      companionMode,
      activeBanterPool,
      isTourActive,
      missedSummary.yesterdayIso,
      awardBondXp,
      triggerMascot,
      secretClaimedToday,
      dismissBubble,
      claimDailySecret,
      state?.profile?.targetPercentage,
    ]
  );

  // Medallion Tap -> Toggle Companion Hub (tracking rapid pokes when hub is already open or closed)
  const toggleHubOrPoke = useCallback(() => {
    const allowedInTour = isTourActive && tourRevealCompanion;
    if (companionMode === 'quiet' && !allowedInTour) return;
    setUnreadAlertDot(false);
    dismissBubble();

    const now = Date.now();
    pokeTimesRef.current = [...pokeTimesRef.current.filter((t) => now - t < 8000), now];

    if (pokeTimesRef.current.length >= 4) {
      setHubOpen(true);
      fireHeartBurst();
      triggerCelebrationHaptic();
      const line = pickMascotDialogue(
        'poke_flustered',
        buildInterpVars(),
        lastIdxMapRef.current,
        bondLevelRef.current,
        activeDialogueBank
      );
      lastIdxMapRef.current.poke_flustered = line.index;
      setCurrentMessage({
        id: `poke_flustered_${Date.now()}`,
        sceneId: null,
        mascot: getMascotSrc(companionId, line.mascot),
        title: line.title,
        text: line.copy,
        xpBadge: null,
        replyChoices: Array.isArray(line.replyChoices)
          ? line.replyChoices.map((rc) => ({
              ...rc,
              replyMascot: getMascotSrc(companionId, rc.replyMascot),
            }))
          : [],
        threadDepth: 0,
        source: 'greeting',
      });
      setRepliesExpanded(false);
      return;
    }

    setHubOpen((wasOpen) => {
      const next = !wasOpen;
      if (next) {
        idleAlternateRef.current += 1;
        const cat =
          mood === 'sulking' && missedSummary.missedYesterdayCount > 0
            ? 'missed_yesterday'
            : idleAlternateRef.current % 2 === 0
            ? 'idle'
            : 'poke_casual';
        const line = pickMascotDialogue(
          cat,
          buildInterpVars({ count: missedSummary.missedYesterdayCount }),
          lastIdxMapRef.current,
          bondLevelRef.current,
          activeDialogueBank,
          { companionId }
        );
        if (typeof line.index === 'number') {
          lastIdxMapRef.current[cat] = line.index;
        }
        setCurrentMessage({
          id: `poke_${Date.now()}`,
          sceneId: null,
          mascot: getMascotSrc(companionId, line.mascot),
          title: line.title,
          text: line.copy,
          xpBadge: null,
          replyChoices: Array.isArray(line.replyChoices)
            ? line.replyChoices.map((rc) => ({
                ...rc,
                replyMascot: getMascotSrc(companionId, rc.replyMascot),
              }))
            : [],
          threadDepth: 0,
          source: cat === 'missed_yesterday' ? 'event' : 'greeting',
        });
        setRepliesExpanded(false);
      }
      return next;
    });
  }, [
    companionMode,
    companionId,
    activeDialogueBank,
    isTourActive,
    tourRevealCompanion,
    dismissBubble,
    fireHeartBurst,
    buildInterpVars,
    mood,
    missedSummary.missedYesterdayCount,
  ]);

  // Clear danger / alert indicators cleanly when fixed
  useEffect(() => {
    if ((subjectSummary?.dangerCount || 0) === 0) {
      setDangerFlag(false);
    }
    if (missedSummary.missedYesterdayCount === 0 && unreadNoticeCount === 0 && !secretReadyToClaim) {
      setUnreadAlertDot(false);
    } else if (
      missedSummary.missedYesterdayCount > 0 ||
      unreadNoticeCount > 0 ||
      secretReadyToClaim
    ) {
      setUnreadAlertDot(true);
    }
  }, [
    subjectSummary?.dangerCount,
    missedSummary.missedYesterdayCount,
    unreadNoticeCount,
    secretReadyToClaim,
  ]);

  // Session startup evaluation + Natural ~2.5s Auto-Banter prompt
  useEffect(() => {
    if (!isAppReady || isTourActive || isBusyHidden || companionMode === 'quiet') {
      return undefined;
    }

    const sessionKey = `${user?.uid || 'local'}_${todayIso}`;
    if (sessionEvaluatedRef.current === sessionKey) return undefined;
    sessionEvaluatedRef.current = sessionKey;

    try {
      localStorage.setItem(LAST_ACTIVE_KEY, todayIso);
    } catch {
      // Ignore
    }

    const { daysAway } = recordVisitDate(todayIso);

    const startupTimer = window.setTimeout(() => {
      if (daysAway >= 3) {
        triggerMascot('welcome_back', {
          days: daysAway,
          heartBurst: true,
          immediate: true,
        });
        return;
      }

      if (missedSummary.missedMultiDays >= 2) {
        setUnreadAlertDot(true);
        triggerMascot('missed_multi_day', {
          days: missedSummary.missedMultiDays,
          actionLabel: 'Catch Up →',
          onAction: () => {
            onJumpToCalendarDate?.(
              missedSummary.mostRecentMissedDate || missedSummary.yesterdayIso
            );
            dismissBubble();
          },
          immediate: true,
        });
        return;
      }

      if (missedSummary.missedYesterdayCount > 0) {
        setUnreadAlertDot(true);
        triggerMascot('missed_yesterday', {
          count: missedSummary.missedYesterdayCount,
          actionLabel: `${winBackPhrase} (Log Yesterday) →`,
          onAction: () => {
            onJumpToCalendarDate?.(missedSummary.yesterdayIso);
            dismissBubble();
          },
          immediate: true,
        });
        return;
      }

      if (unreadNoticeCount > 0) {
        setUnreadAlertDot(true);
        triggerMascot('unread_notice', {
          count: unreadNoticeCount,
          actionLabel: 'Open Notices',
          onAction: () => {
            onOpenNotices?.();
            dismissBubble();
          },
          immediate: true,
        });
        return;
      }

      // Daily Bet offer once per day if there's an unlogged scheduled slot today
      const todayInfoForBet = getEffectiveDayInfo(todayIso, state);
      const createdBet = getOrCreateDailyBet({
        todayIso,
        todaySlots: todayInfoForBet.slots || [],
        todayLogs: Array.isArray(state?.logs?.[todayIso]) ? state.logs[todayIso] : [],
        subjects: state?.subjects || [],
        subjectStatsMap: subjectSummary?.subjectStatsMap || {},
        timeSlots: state?.timeSlots || [],
      });
      if (createdBet && createdBet.status === 'pending' && !createdBet.accepted) {
        setDailyBet(createdBet);
        setActiveBubble({
          id: `bet_offer_${Date.now()}`,
          category: 'bet_offer',
          mascot: getMascotSrc(companionId, 'wink.png'),
          title: 'Quick Little Bet~',
          copy:
            companionId === 'boy'
              ? `Bet you won't actually make it to ${createdBet.subjectName}${createdBet.slotTime ? ` (${createdBet.slotTime})` : ''} today. If you do, iced coffee's on me.`
              : `Little dare, ${firstName}: show up for ${createdBet.subjectName}${createdBet.slotTime ? ` (${createdBet.slotTime})` : ''} today. Bail, and you owe me one tomorrow.`,
          xpGained: 0,
          heartBurst: false,
          quickReplies: [
            {
              label: 'Deal, watch me',
              replyMascot: getMascotSrc(companionId, 'excited.png'),
              onSelectCustom: () => {
                const nextBet = acceptDailyBet('deal', todayIso);
                setDailyBet(nextBet);
                setMemoryVersion((v) => v + 1);
                return {
                  title: "It's A Date Then~",
                  copy: `Holding you to ${createdBet.subjectName}, ${firstName}. Don't keep me waiting!`,
                  mascot: getMascotSrc(companionId, 'excited.png'),
                  xpGained: 0,
                  heartBurst: true,
                };
              },
            },
            {
              label: 'Make me',
              replyMascot: getMascotSrc(companionId, 'smirk.png'),
              onSelectCustom: () => {
                const nextBet = acceptDailyBet('make_me', todayIso);
                setDailyBet(nextBet);
                setMemoryVersion((v) => v + 1);
                return {
                  title: 'Oh, Playing Hard Now? 😏',
                  copy: `Careful saying "make me" to me, ${firstName}. Front row—be there.`,
                  mascot: getMascotSrc(companionId, 'smirk.png'),
                  xpGained: 0,
                  heartBurst: false,
                };
              },
            },
          ],
          banterScene: null,
        });
        scheduleDismiss(10000);
        return;
      }

      // Auto-Banter once per session after a ~2.5s natural beat if nothing urgent fired
      const autoBanterKey = `${BANTER_SESSION_PREFIX}${user?.uid || 'local'}_${todayIso}`;
      let didAutoBanter = false;
      try {
        didAutoBanter = sessionStorage.getItem(autoBanterKey) === '1';
      } catch {
        didAutoBanter = false;
      }
      if (!didAutoBanter) {
        try {
          sessionStorage.setItem(autoBanterKey, '1');
        } catch {
          // Ignore
        }
        autoBanterDoneRef.current = sessionKey;
        startNextBanter({ inBubble: true });
        return;
      }

      // Fallback contextual greeting once per session
      const greetKey = `${GREETING_SESSION_PREFIX}${user?.uid || 'local'}_${todayIso}`;
      let alreadyGreeted = false;
      try {
        alreadyGreeted = sessionStorage.getItem(greetKey) === '1';
      } catch {
        alreadyGreeted = false;
      }
      if (alreadyGreeted) return;
      try {
        sessionStorage.setItem(greetKey, '1');
      } catch {
        // Ignore
      }

      const todayInfo = getEffectiveDayInfo(todayIso, state);
      const now = new Date();
      const mins = now.getHours() * 60 + now.getMinutes();
      const isLateNightWindow = mins >= 23 * 60 || mins <= 4 * 60;
      const lateNightKey = `btech_mascot_late_night_${user?.uid || 'local'}_${todayIso}`;
      let lateNightAlreadyShown = false;
      try {
        lateNightAlreadyShown = localStorage.getItem(lateNightKey) === '1';
      } catch {
        lateNightAlreadyShown = false;
      }

      if (isLateNightWindow && !lateNightAlreadyShown) {
        try {
          localStorage.setItem(lateNightKey, '1');
        } catch {
          // Ignore quota
        }
        triggerMascot('late_night', { immediate: true });
      } else if (todayInfo.mode === 'override') {
        triggerMascot('greeting_working_saturday', { immediate: true });
      } else if (
        todayInfo.mode === 'holiday' ||
        todayInfo.mode === 'weekend' ||
        (todayInfo.slots || []).length === 0
      ) {
        triggerMascot('greeting_holiday_or_sunday', { immediate: true });
      } else if (isLateNightWindow) {
        triggerMascot('late_night', { immediate: true });
      } else {
        triggerMascot('greeting_morning', { immediate: true });
      }
    }, 2400);

    return () => clearTimeout(startupTimer);
  }, [
    isAppReady,
    isTourActive,
    isBusyHidden,
    companionMode,
    user?.uid,
    todayIso,
    state,
    missedSummary,
    unreadNoticeCount,
    triggerMascot,
    startNextBanter,
    onJumpToCalendarDate,
    onOpenNotices,
    dismissBubble,
  ]);

  // Authentic Streak Milestone Celebration
  useEffect(() => {
    if (!isAppReady || isTourActive || companionMode === 'quiet') return;
    if (
      streak >= 3 &&
      (streak === 3 || streak === 5 || streak >= 7) &&
      celebratedStreakRef.current !== streak
    ) {
      const milestoneKey = `btech_mascot_streak_${user?.uid || 'local'}_${todayIso}_${streak}`;
      try {
        if (sessionStorage.getItem(milestoneKey) === '1') return;
        sessionStorage.setItem(milestoneKey, '1');
      } catch {
        // Ignore
      }
      celebratedStreakRef.current = streak;
      if (!activeBubbleRef.current && !hubOpen) {
        const milestoneCat = streak >= 5 && streak % 2 === 0 ? 'celebrate' : 'streak_milestone';
        triggerMascot(milestoneCat, { streak, heartBurst: true });
      }
    }
  }, [streak, isAppReady, isTourActive, companionMode, user?.uid, todayIso, hubOpen, triggerMascot]);

  // Layer 3: Once-a-day silent background Gemini Fresh Pack sync (never blocks render or fails offline)
  useEffect(() => {
    if (!isAppReady || !user?.uid || companionMode === 'quiet') return undefined;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return undefined;

    pruneOldAiPacks(todayIso);

    const runFetch = () => {
      const entries = Array.isArray(subjectSummary?.subjectEntries)
        ? subjectSummary.subjectEntries
        : [];
      const lowestDanger = (subjectSummary?.dangerSubjects || [])[0] || null;
      const dangerSubject = lowestDanger
        ? {
            name: String(lowestDanger.subject?.code || lowestDanger.subject?.name || '').slice(0, 24),
            pct: Math.round(Number(lowestDanger.stats?.percentage ?? 70)),
          }
        : null;
      const safeCandidates = entries
        .filter((e) => (e?.stats?.percentage ?? 0) >= 82)
        .sort((a, b) => (b.stats?.percentage || 0) - (a.stats?.percentage || 0));
      const topSafe = safeCandidates[0] || null;
      const safeSubject = topSafe
        ? {
            name: String(topSafe.subject?.code || topSafe.subject?.name || '').slice(0, 24),
            pct: Math.round(Number(topSafe.stats?.percentage ?? 85)),
          }
        : null;

      const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const dayOfWeek = dayNames[new Date().getDay()] || 'Today';

      const memForDaily = getMemorySummary(todayIso);
      const todayFirstInfo = getEffectiveDayInfo(todayIso, state);
      const firstSub = todayFirstInfo?.slots?.[0]
        ? (state?.subjects || []).find((s) => s.id === todayFirstInfo.slots[0].subjectId)
        : null;

      fetchDailyAiPack({
        companionId,
        todayIso,
        payload: {
          companionId,
          friendlyName: String(firstName || 'troublemaker').slice(0, 24),
          firstName: String(firstName || 'troublemaker').slice(0, 24),
          bondLevel: bondInfo.level,
          companionMood,
          streak,
          dayOfWeek,
          todayFirstClass: firstSub ? `${firstSub.code || firstSub.name}` : '',
          dangerSubject,
          safeSubject,
          yesterdaySummary,
          topExcuse: getTopExcuse(),
          rememberedFacts: memForDaily.rememberedFacts,
          recentProfSyncMismatch: memForDaily.recentProfSyncMismatch,
          memorySummary: memForDaily,
        },
      })
        .then((res) => {
          if (res?.ok) setAiPackVersion((v) => v + 1);
        })
        .catch(() => {});
    };

    let idleId = null;
    let timeoutId = null;
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(runFetch, { timeout: 3000 });
    } else if (typeof window !== 'undefined') {
      timeoutId = window.setTimeout(runFetch, 2000);
    }

    return () => {
      if (idleId !== null && typeof window?.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    };
  }, [
    isAppReady,
    user?.uid,
    companionMode,
    companionId,
    todayIso,
    firstName,
    bondInfo.level,
    streak,
    subjectSummary?.dangerSubjects,
    subjectSummary?.subjectEntries,
  ]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
      if (levelUpTimerRef.current) clearTimeout(levelUpTimerRef.current);
      if (followUpTimerRef.current) clearTimeout(followUpTimerRef.current);
    };
  }, []);

  const themeReactionCooldownRef = useRef(0);
  const offlineNoticeTriggeredRef = useRef(false);

  const canFireSpecialHook = useCallback(() => {
    const now = Date.now();
    if (now - lastSpecialHookAtRef.current < 90000) return false;
    lastSpecialHookAtRef.current = now;
    return true;
  }, []);

  const notifyThemeChange = useCallback(
    (resolvedTheme) => {
      if (!isAppReady || isTourActive || companionMode === 'quiet') return;
      const now = Date.now();
      if (now - themeReactionCooldownRef.current < 2200) return;
      themeReactionCooldownRef.current = now;
      if (resolvedTheme === 'dark') {
        const hr = new Date().getHours();
        if ((hr >= 21 || hr < 4) && canFireSpecialHook()) {
          setActiveBubble({
            id: `dark_cozy_${Date.now()}`,
            category: 'theme_dark',
            mascot: getMascotSrc(companionId, 'blush_peek.png'),
            title: 'Lights Dimmed? Cozy.~ 🌙',
            copy: `Lights dimmed? Cozy, ${firstName}~ Checking attendance after dark with me feels dangerously warm.`,
            xpGained: 0,
            heartBurst: true,
            quickReplies: null,
            banterScene: null,
          });
          scheduleDismiss(5000);
          return;
        }
      }
      triggerMascot(resolvedTheme === 'dark' ? 'theme_dark' : 'theme_light', {
        immediate: true,
      });
    },
    [isAppReady, isTourActive, companionMode, companionId, firstName, canFireSpecialHook, scheduleDismiss, triggerMascot]
  );

  const notifyWhatIfSim = useCallback(
    ({ skippedCount = 0, dangerSubjectCode = null } = {}) => {
      if (!isAppReady || isTourActive || companionMode === 'quiet') return;
      if (skippedCount >= 2 && canFireSpecialHook()) {
        triggerMascot('whatif_heist', {
          count: skippedCount,
          subjectName: dangerSubjectCode || undefined,
          immediate: false,
        });
      }
    },
    [isAppReady, isTourActive, companionMode, canFireSpecialHook, triggerMascot]
  );

  const notifyProfSheetSync = useCallback(
    ({ delta = 0, subjectCode = '', pct = null, asOfDate = '' } = {}) => {
      if (!isAppReady || isTourActive || companionMode === 'quiet') return;
      const mem = loadCompanionMemory();
      if (delta !== 0) {
        recordProfSyncMismatch({ subject: subjectCode, delta, asOfDate });
        setMemoryVersion((v) => v + 1);
      }
      const numericDelta = Number(delta) || 0;
      const category =
        numericDelta < 0
          ? 'prof_sync_lower'
          : numericDelta > 0
          ? 'prof_sync_higher'
          : 'prof_sync_match';
      const diffStr = `${Math.abs(numericDelta)} ${Math.abs(numericDelta) === 1 ? 'hr' : 'hrs'}`;
      triggerMascot(category, {
        subjectName: subjectCode || undefined,
        pct: pct !== null && pct !== undefined && Number.isFinite(pct) ? pct.toFixed(1) : undefined,
        diff: diffStr,
        asOfDate: asOfDate || undefined,
        immediate: true,
        heartBurst: numericDelta >= 0,
        skipAiPack: true,
      });
      void mem;
    },
    [isAppReady, isTourActive, companionMode, triggerMascot]
  );

  const completeEpisode = useCallback(
    (episode) => {
      if (!episode?.id) return { xpAwarded: 0 };
      const curr = bondRef.current;
      const existing = Array.isArray(curr.completedEpisodeIds) ? curr.completedEpisodeIds : [];
      const alreadyDone = existing.includes(episode.id);
      const reward = alreadyDone ? 0 : Number(episode.xpReward) || 25;
      if (!alreadyDone) {
        awardBondXp(
          reward,
          { completedEpisodeIds: [...existing, episode.id] },
          { delayLevelUpMs: 1200 }
        );
      }
      fireHeartBurst();
      triggerCelebrationHaptic();
      return { xpAwarded: reward, alreadyDone };
    },
    [awardBondXp, fireHeartBurst]
  );

  const chatQuotaRemaining = useMemo(
    () => getChatQuotaRemaining(todayIso),
    [todayIso, chatQuotaVersion]
  );

  const dailyDare = useMemo(
    () => getCachedDailyDare({ companionId, todayIso, vars: buildInterpVars() }),
    [companionId, todayIso, aiPackVersion, buildInterpVars]
  );

  const episodes = useMemo(() => getEpisodesForCompanion(companionId), [companionId]);
  const completedEpisodeIds = useMemo(
    () => (Array.isArray(bond.completedEpisodeIds) ? bond.completedEpisodeIds : []),
    [bond.completedEpisodeIds]
  );

  const sendQuickChat = useCallback(
    async (rawText) => {
      const text = String(rawText || '').trim();
      if (!text || isChatSending) return null;
      setIsChatSending(true);
      const userTurn = { role: 'user', text, ts: Date.now() };
      const nextHistPreview = [...chatHistory.slice(-11), userTurn];
      setChatHistory(nextHistPreview);
      saveChatHistory(companionId, todayIso, nextHistPreview);

      const lowest = subjectSummary?.lowestSubject;
      const safeEntries = (Array.isArray(subjectSummary?.subjectEntries)
        ? subjectSummary.subjectEntries
        : []
      )
        .filter((e) => (e?.stats?.percentage ?? 0) >= 82)
        .sort((a, b) => (b.stats?.percentage || 0) - (a.stats?.percentage || 0));
      const topSafe = safeEntries[0] || null;
      const memSnap = getMemorySummary(todayIso);

      const attendanceContext = {
        streak,
        todayDone: todayProgress.todayLogged,
        todayTotal: todayProgress.todayTotal || todayProgress.todayAnyLogsCount,
        dangerCount: subjectSummary?.dangerCount || 0,
        lowestSubject: lowest
          ? {
              code: lowest.subject?.code || '',
              pct: Math.round(Number(lowest.stats?.percentage ?? 75)),
              mustAttendHours: Number(lowest.stats?.mustAttendHours) || 0,
              safeSkipsHours: Number(lowest.stats?.safeSkipsHours) || 0,
            }
          : null,
      };

      const res = await sendQuickChatTurn({
        companionId,
        companionMode,
        firstName,
        friendlyName: firstName,
        bondLevel: bondInfo.level,
        bondTitle: bondInfo.title,
        companionMood,
        userMessage: text,
        history: chatHistory.slice(-6).map((t) => ({ role: t.role, text: t.text })),
        todaySummary: {
          done: todayProgress.todayLogged,
          total: todayProgress.todayTotal || todayProgress.todayAnyLogsCount,
          left: Math.max(0, (todayProgress.todayTotal || 0) - todayProgress.todayLogged),
        },
        dangerSubject: lowest
          ? {
              code: lowest.subject?.code || '',
              pct: Math.round(Number(lowest.stats?.percentage ?? 75)),
              mustAttendHours: Number(lowest.stats?.mustAttendHours) || 0,
              safeSkipsHours: Number(lowest.stats?.safeSkipsHours) || 0,
            }
          : null,
        safeSubject: topSafe
          ? {
              code: topSafe.subject?.code || '',
              pct: Math.round(Number(topSafe.stats?.percentage ?? 85)),
              safeSkipsHours: Number(topSafe.stats?.safeSkipsHours) || 0,
            }
          : null,
        yesterdaySummary,
        topExcuse: memSnap.topExcuse,
        activeBet: dailyBet,
        recentProfSyncMismatch: memSnap.recentProfSyncMismatch,
        rememberedFacts: memSnap.rememberedFacts,
        attendanceContext,
        memorySummary: memSnap,
        todayIso,
        vars: buildInterpVars(),
      });

      setChatQuotaVersion((v) => v + 1);
      setIsChatSending(false);

      if (res?.newFact) {
        const factRes = addRememberedFact(res.newFact);
        if (factRes.added) {
          setRememberedFacts(factRes.facts);
          setMemoryVersion((v) => v + 1);
        }
      }

      if (Array.isArray(res?.suggestedChips)) {
        setSuggestedChatChips(res.suggestedChips);
      }

      if (res?.reply) {
        const companionTurn = {
          role: 'companion',
          text: res.reply,
          mascot: res.mascot || getMascotSrc(companionId, 'smile.png'),
          ts: Date.now(),
        };
        setChatHistory((prev) => {
          const updated = [...prev.slice(-11), companionTurn];
          saveChatHistory(companionId, todayIso, updated);
          return updated;
        });
        setCurrentMessage({
          id: `chat_${Date.now()}`,
          sceneId: null,
          mascot: companionTurn.mascot,
          title: res.quotaExhausted ? 'Catch You Tomorrow~' : firstName ? `${firstName} ↔ Chat` : 'Quick Chat',
          text: res.reply,
          xpBadge: null,
          replyChoices: [],
          threadDepth: 0,
          source: 'chat',
        });
        if (res.ok) {
          fireHeartBurst();
        }
      }
      return res;
    },
    [
      isChatSending,
      chatHistory,
      subjectSummary?.lowestSubject,
      subjectSummary?.dangerCount,
      streak,
      todayProgress.todayLogged,
      todayProgress.todayTotal,
      todayProgress.todayAnyLogsCount,
      companionId,
      firstName,
      bondInfo.level,
      todayIso,
      buildInterpVars,
      fireHeartBurst,
    ]
  );

  const notifyNetworkChange = useCallback(
    ({ isOnline, loggedWhileOffline = 0 }) => {
      if (!isAppReady || isTourActive || companionMode === 'quiet') return;
      if (!isOnline) {
        if (offlineNoticeTriggeredRef.current) return;
        offlineNoticeTriggeredRef.current = true;
        triggerMascot('went_offline', { immediate: true });
        return;
      }
      offlineNoticeTriggeredRef.current = false;
      if (loggedWhileOffline > 0) {
        triggerMascot('back_online', {
          immediate: true,
          heartBurst: true,
          count: loggedWhileOffline,
        });
      }
    },
    [isAppReady, isTourActive, companionMode, triggerMascot]
  );

  const value = useMemo(
    () => ({
      companionId,
      companionMode,
      setCompanionMode,
      hasSeenCompanionChoice,
      switchCompanion,
      dismissCompanionChoice,
      winBackPhrase,
      talkToLabel,
      bond,
      bondInfo,
      firstName,
      mood,
      companionMood,
      moodReason: companionMoodInfo.reason,
      rememberedFacts,
      deleteFact,
      dailyBet,
      suggestedChatChips,
      yesterdaySummary,
      streak,
      todayProgress,
      secretClaimedToday,
      secretReadyToClaim,
      activeBubble,
      hubOpen,
      setHubOpen,
      currentMessage,
      repliesExpanded,
      hubContent,
      heartBurstKey,
      ambientPose,
      hoverAnticipation,
      hoverWhisper,
      setHoverAnticipation,
      unreadAlertDot,
      missedSummary,
      episodes,
      completedEpisodeIds,
      completeEpisode,
      dailyDare,
      chatHistory,
      chatQuotaRemaining,
      isChatSending,
      sendQuickChat,
      tourRevealCompanion,
      setTourRevealCompanion,
      isVisible:
        isAppReady &&
        !isBusyHidden &&
        externalBusyCount === 0 &&
        ((isTourActive && tourRevealCompanion) ||
          (!isTourActive && companionMode === 'flirty')),
      triggerMascot,
      recordAttendanceEvent,
      notifyWhatIfSim,
      notifyProfSheetSync,
      notifyThemeChange,
      notifyNetworkChange,
      revealReplies,
      startNextBanter,
      startBanterScene: startNextBanter,
      selectReplyChoice,
      selectBanterChoice,
      selectQuickReply,
      triggerHeadpat,
      claimDailySecret,
      dismissBubble,
      pokeMascot: toggleHubOrPoke,
      setBubbleHovered,
      registerBusyOverlay,
      jumpToYesterday: () => {
        setHubOpen(false);
        dismissBubble();
        onJumpToCalendarDate?.(missedSummary.yesterdayIso);
      },
    }),
    [
      companionId,
      companionMode,
      setCompanionMode,
      hasSeenCompanionChoice,
      switchCompanion,
      dismissCompanionChoice,
      winBackPhrase,
      talkToLabel,
      bond,
      bondInfo,
      firstName,
      mood,
      companionMood,
      companionMoodInfo.reason,
      rememberedFacts,
      deleteFact,
      dailyBet,
      suggestedChatChips,
      yesterdaySummary,
      streak,
      todayProgress,
      secretClaimedToday,
      secretReadyToClaim,
      activeBubble,
      hubOpen,
      setHubOpen,
      currentMessage,
      repliesExpanded,
      hubContent,
      heartBurstKey,
      ambientPose,
      hoverAnticipation,
      hoverWhisper,
      setHoverAnticipation,
      unreadAlertDot,
      missedSummary,
      episodes,
      completedEpisodeIds,
      completeEpisode,
      dailyDare,
      chatHistory,
      chatQuotaRemaining,
      isChatSending,
      sendQuickChat,
      tourRevealCompanion,
      isAppReady,
      isTourActive,
      isBusyHidden,
      externalBusyCount,
      triggerMascot,
      recordAttendanceEvent,
      notifyWhatIfSim,
      notifyProfSheetSync,
      notifyThemeChange,
      notifyNetworkChange,
      revealReplies,
      startNextBanter,
      selectReplyChoice,
      selectBanterChoice,
      selectQuickReply,
      triggerHeadpat,
      claimDailySecret,
      dismissBubble,
      toggleHubOrPoke,
      setBubbleHovered,
      registerBusyOverlay,
      onJumpToCalendarDate,
    ]
  );

  return <MascotContext.Provider value={value}>{children}</MascotContext.Provider>;
}
