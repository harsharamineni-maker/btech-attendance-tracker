/**
 * src/utils/companionMemory.js
 *
 * Stateful Companion Memory, Live Mood Machine, Excuse Tracking,
 * Remembered Facts (max 8), Yesterday Summary, and Daily Bets.
 * Persists locally under `bunkly_companion_memory_v1` using strictly local IST date keys.
 */
import { addDays, diffDaysLocal, formatLocalDate, getTodayLocal } from './dateUtils.js';

export const MEMORY_STORAGE_KEY = 'bunkly_companion_memory_v1';
export const MAX_REMEMBERED_FACTS = 8;

const DEFAULT_MEMORY = {
  mostBunkedSubject: null, // { code, count }
  bunkCountsByCode: {},
  lastBunked: null, // { code, date }
  lastVisitDate: null, // 'YYYY-MM-DD'
  lastAwayCheckedDate: null,
  lastComputedDaysAway: 0,
  currentAttendanceStreak: 0,
  sameDayBunkCount: 0,
  sameDayBunkDate: null,
  lastCompanionSwitchAt: null,
  pendingSwitchFromId: null,
  savedFromDangerCount: 0,
  recoveredDate: null,
  excuseCounts: {}, // { slept_in: 3, boring_class: 1, missed_you: 2, valid_reason: 1 }
  lastExcuse: null, // { key, subjectName, date }
  awardedExcuseXpKeys: [], // ["YYYY-MM-DD__slotId"]
  rememberedFacts: [], // max 8: [{ id, text, createdAt }]
  dailyBet: null, // { date, subjectId, subjectName, slotId, slotTime, targetAction, status, rewardClaimed, accepted }
  yesterdaySummary: null, // { date, presentCount, absentCount, skippedSubjects: [] }
  recentProfSyncMismatch: null, // { subject, delta, asOfDate }
  recentThemes: [], // max 7 daily theme IDs
  recentOpenings: [], // max 15 normalized snippets
};

let memoryFallback = null;

function cloneDefault() {
  return {
    ...DEFAULT_MEMORY,
    bunkCountsByCode: {},
    excuseCounts: {},
    awardedExcuseXpKeys: [],
    rememberedFacts: [],
    recentThemes: [],
    recentOpenings: [],
  };
}

function toTitleCase(word) {
  const w = String(word || '');
  if (!w) return '';
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

/**
 * Extract a warm, human first name from profile strings:
 * - Strips VNIT enrollment prefixes ("BT26CSE061 HARSHA" -> "Harsha")
 * - Skips 1-2 letter dotted/bare initials ("R. Harsha" -> "Harsha")
 * - Converts ALL CAPS to Title Case ("HARSHA" -> "Harsha")
 * - Falls back cleanly to "troublemaker" when empty.
 */
export function getFriendlyFirstName(profileOrString = '', fallbackDisplayName = '') {
  let raw = '';
  if (typeof profileOrString === 'string') {
    raw = profileOrString || fallbackDisplayName || '';
  } else if (profileOrString && typeof profileOrString === 'object') {
    raw =
      profileOrString.studentName ||
      profileOrString.name ||
      profileOrString.displayName ||
      fallbackDisplayName ||
      '';
  } else {
    raw = fallbackDisplayName || '';
  }

  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'troublemaker';

  // Split by whitespace/underscores/slashes while keeping dots attached to inspect initials
  const tokens = trimmed
    .replace(/[\r\n\t]+/g, ' ')
    .split(/[\s_/|\\]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const tok of tokens) {
    // Skip roll numbers like BT26CSE061, 26CSE061, 061, or mixed alphanumeric IDs
    if (/\d/.test(tok)) continue;
    // Strip punctuation except letters
    const lettersOnly = tok.replace(/[^A-Za-z]/g, '');
    if (!lettersOnly) continue;
    // Skip 1-2 letter initials like "R.", "A", "K.V."
    if (lettersOnly.length <= 2) continue;
    // Skip honorifics
    if (['mr', 'ms', 'mrs', 'miss', 'dr', 'prof'].includes(lettersOnly.toLowerCase())) continue;
    return toTitleCase(lettersOnly);
  }

  return 'troublemaker';
}

export function loadCompanionMemory() {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(MEMORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            ...cloneDefault(),
            ...parsed,
            bunkCountsByCode:
              parsed.bunkCountsByCode && typeof parsed.bunkCountsByCode === 'object'
                ? { ...parsed.bunkCountsByCode }
                : {},
            excuseCounts:
              parsed.excuseCounts && typeof parsed.excuseCounts === 'object'
                ? { ...parsed.excuseCounts }
                : {},
            awardedExcuseXpKeys: Array.isArray(parsed.awardedExcuseXpKeys)
              ? parsed.awardedExcuseXpKeys.slice(-80)
              : [],
            rememberedFacts: Array.isArray(parsed.rememberedFacts)
              ? parsed.rememberedFacts.slice(-MAX_REMEMBERED_FACTS)
              : [],
            recentThemes: Array.isArray(parsed.recentThemes)
              ? parsed.recentThemes.slice(-7)
              : [],
            recentOpenings: Array.isArray(parsed.recentOpenings)
              ? parsed.recentOpenings.slice(-15)
              : [],
          };
        }
      }
    }
  } catch {
    // Fallback to in-memory copy
  }
  if (!memoryFallback) {
    memoryFallback = cloneDefault();
  }
  return {
    ...cloneDefault(),
    ...memoryFallback,
    bunkCountsByCode: { ...(memoryFallback.bunkCountsByCode || {}) },
    excuseCounts: { ...(memoryFallback.excuseCounts || {}) },
    awardedExcuseXpKeys: [...(memoryFallback.awardedExcuseXpKeys || [])],
    rememberedFacts: [...(memoryFallback.rememberedFacts || [])],
    recentThemes: [...(memoryFallback.recentThemes || [])],
    recentOpenings: [...(memoryFallback.recentOpenings || [])],
  };
}

export function saveCompanionMemory(next) {
  const normalized = {
    ...cloneDefault(),
    ...(next || {}),
    bunkCountsByCode:
      next?.bunkCountsByCode && typeof next.bunkCountsByCode === 'object'
        ? { ...next.bunkCountsByCode }
        : {},
    excuseCounts:
      next?.excuseCounts && typeof next.excuseCounts === 'object'
        ? { ...next.excuseCounts }
        : {},
    awardedExcuseXpKeys: Array.isArray(next?.awardedExcuseXpKeys)
      ? next.awardedExcuseXpKeys.slice(-80)
      : [],
    rememberedFacts: Array.isArray(next?.rememberedFacts)
      ? next.rememberedFacts.slice(-MAX_REMEMBERED_FACTS)
      : [],
    recentThemes: Array.isArray(next?.recentThemes) ? next.recentThemes.slice(-7) : [],
    recentOpenings: Array.isArray(next?.recentOpenings) ? next.recentOpenings.slice(-15) : [],
  };
  memoryFallback = normalized;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignore storage quota errors
  }
  return normalized;
}

export function clearCompanionMemoryForTests() {
  memoryFallback = null;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(MEMORY_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

function recomputeMostBunked(countsMap = {}) {
  let bestCode = null;
  let bestCount = 0;
  Object.entries(countsMap).forEach(([code, cnt]) => {
    const n = Number(cnt) || 0;
    if (n > bestCount) {
      bestCount = n;
      bestCode = code;
    }
  });
  return bestCode ? { code: bestCode, count: bestCount } : null;
}

export function getTopExcuse(mem = null) {
  const source = mem || loadCompanionMemory();
  const counts = source?.excuseCounts || {};
  let bestKey = null;
  let bestCount = 0;
  Object.entries(counts).forEach(([key, val]) => {
    const n = Number(val) || 0;
    if (n > bestCount) {
      bestCount = n;
      bestKey = key;
    }
  });
  return bestKey ? { key: bestKey, count: bestCount } : null;
}

/**
 * Record a bunk excuse picked from the 2-tap floating bubble micro-conversation.
 * XP awards are strictly deduplicated per (dateIso, slotKey) so toggling cannot farm XP.
 */
export function recordExcuse({
  key,
  subjectName = '',
  dateIso = getTodayLocal(),
  slotKey = 'default',
} = {}) {
  const cleanKey = String(key || '').trim().toLowerCase().slice(0, 24);
  if (!cleanKey) return { count: 0, xpEligible: false, memory: loadCompanionMemory() };

  const mem = loadCompanionMemory();
  const nextExcuses = { ...(mem.excuseCounts || {}) };
  nextExcuses[cleanKey] = (Number(nextExcuses[cleanKey]) || 0) + 1;

  const dedupeToken = `${dateIso}__${slotKey || 'quick'}`;
  const alreadyAwarded = Array.isArray(mem.awardedExcuseXpKeys)
    ? mem.awardedExcuseXpKeys.includes(dedupeToken)
    : false;
  const nextAwarded = alreadyAwarded
    ? mem.awardedExcuseXpKeys
    : [...(mem.awardedExcuseXpKeys || []), dedupeToken].slice(-80);

  const memory = saveCompanionMemory({
    ...mem,
    excuseCounts: nextExcuses,
    lastExcuse: {
      key: cleanKey,
      subjectName: String(subjectName || '').trim().slice(0, 28),
      date: dateIso,
    },
    awardedExcuseXpKeys: nextAwarded,
  });

  return {
    count: nextExcuses[cleanKey],
    xpEligible: !alreadyAwarded,
    memory,
  };
}

/**
 * Persistent Remembered Facts (max 8, case-insensitive deduplication, 1-tap delete).
 */
export function getRememberedFacts() {
  return [...(loadCompanionMemory().rememberedFacts || [])];
}

export function addRememberedFact(rawText, nowMs = Date.now()) {
  const clean = String(rawText || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
  if (clean.length < 4) return { added: false, facts: getRememberedFacts() };

  const mem = loadCompanionMemory();
  const existing = Array.isArray(mem.rememberedFacts) ? mem.rememberedFacts : [];
  const lower = clean.toLowerCase();
  if (existing.some((f) => String(f?.text || '').trim().toLowerCase() === lower)) {
    return { added: false, facts: [...existing] };
  }

  const nextFact = {
    id: `fact_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
    text: clean,
    createdAt: nowMs,
  };
  const nextFacts = [...existing, nextFact].slice(-MAX_REMEMBERED_FACTS);
  saveCompanionMemory({ ...mem, rememberedFacts: nextFacts });
  return { added: true, fact: nextFact, facts: nextFacts };
}

export function deleteRememberedFact(factId) {
  if (!factId) return getRememberedFacts();
  const mem = loadCompanionMemory();
  const nextFacts = (mem.rememberedFacts || []).filter((f) => f?.id !== factId);
  saveCompanionMemory({ ...mem, rememberedFacts: nextFacts });
  return nextFacts;
}

/**
 * Compute compact local digest of yesterday's attendance for natural morning teasing.
 */
export function computeYesterdaySummary(logs = {}, subjects = [], todayIso = getTodayLocal()) {
  const yIso = addDays(todayIso, -1);
  const dayLogs = Array.isArray(logs?.[yIso]) ? logs[yIso] : [];
  const subjectMap = new Map(
    (Array.isArray(subjects) ? subjects : []).map((s) => [s.id, s])
  );

  let presentCount = 0;
  let absentCount = 0;
  const skippedSet = new Set();

  dayLogs.forEach((l) => {
    if (!l) return;
    if (l.status === 'present' || l.status === 'od') {
      presentCount += 1;
    } else if (l.status === 'absent') {
      absentCount += 1;
      const sub = subjectMap.get(l.subjectId);
      if (sub?.code) skippedSet.add(sub.code);
    }
  });

  const summary = {
    date: yIso,
    presentCount,
    absentCount,
    skippedSubjects: [...skippedSet].slice(0, 5),
  };

  const mem = loadCompanionMemory();
  if (
    !mem.yesterdaySummary ||
    mem.yesterdaySummary.date !== yIso ||
    mem.yesterdaySummary.presentCount !== presentCount ||
    mem.yesterdaySummary.absentCount !== absentCount
  ) {
    saveCompanionMemory({ ...mem, yesterdaySummary: summary });
  }
  return summary;
}

/**
 * Daily Bet Engine: create one flirty dare targeting an upcoming class today
 * (prioritizing danger/borderline, else earliest unlogged slot) and resolve on mark.
 */
export function getOrCreateDailyBet({
  todayIso = getTodayLocal(),
  todaySlots = [],
  todayLogs = [],
  subjects = [],
  subjectStatsMap = {},
  timeSlots = [],
} = {}) {
  const mem = loadCompanionMemory();
  if (mem.dailyBet?.date === todayIso) {
    return mem.dailyBet;
  }

  if (!Array.isArray(todaySlots) || todaySlots.length === 0) {
    return null;
  }

  const subjectMap = new Map((subjects || []).map((s) => [s.id, s]));
  const slotMetaMap = new Map((timeSlots || []).map((t) => [t.id, t]));

  const unlogged = todaySlots.filter((tt) => {
    return !(todayLogs || []).some(
      (l) =>
        !l.isExtra &&
        (l.timetableEntryId === tt.id ||
          (l.slotId === tt.slotId && l.subjectId === tt.subjectId))
    );
  });

  if (unlogged.length === 0) return null;

  // Prefer danger (<75%), then borderline (<80%), else earliest unlogged slot
  let chosen = unlogged[0];
  let bestScore = -1;
  unlogged.forEach((tt) => {
    const stats = subjectStatsMap?.[tt.subjectId];
    let score = 1;
    if (stats?.status === 'danger') score = 3;
    else if (stats?.status === 'borderline') score = 2;
    if (score > bestScore) {
      bestScore = score;
      chosen = tt;
    }
  });

  const sub = subjectMap.get(chosen.subjectId);
  const meta = slotMetaMap.get(chosen.slotId);
  if (!sub) return null;

  const bet = {
    date: todayIso,
    subjectId: sub.id,
    subjectName: sub.code || sub.name || 'class',
    slotId: chosen.slotId || chosen.id || '',
    slotTime: meta?.start || meta?.label || '',
    targetAction: 'attend',
    status: 'pending',
    rewardClaimed: false,
    accepted: null,
  };

  saveCompanionMemory({ ...mem, dailyBet: bet });
  return bet;
}

export function acceptDailyBet(choiceKey = 'deal', todayIso = getTodayLocal()) {
  const mem = loadCompanionMemory();
  if (!mem.dailyBet || mem.dailyBet.date !== todayIso) return null;
  const next = { ...mem.dailyBet, accepted: choiceKey };
  saveCompanionMemory({ ...mem, dailyBet: next });
  return next;
}

export function resolveDailyBet({
  dateIso = getTodayLocal(),
  subjectId,
  slotId,
  actionType,
} = {}) {
  const mem = loadCompanionMemory();
  const bet = mem.dailyBet;
  if (!bet || bet.date !== dateIso || bet.status !== 'pending') {
    return { resolved: false, bet };
  }

  const sameSubject = subjectId && bet.subjectId === subjectId;
  const sameSlot = !bet.slotId || !slotId || bet.slotId === slotId;
  if (!sameSubject || !sameSlot) {
    return { resolved: false, bet };
  }

  if (actionType === 'present' || actionType === 'od') {
    const nextBet = { ...bet, status: 'won', rewardClaimed: !bet.rewardClaimed };
    saveCompanionMemory({ ...mem, dailyBet: nextBet });
    return { resolved: true, outcome: 'won', xpEligible: !bet.rewardClaimed, bet: nextBet };
  }

  if (actionType === 'absent') {
    const nextBet = { ...bet, status: 'lost', rewardClaimed: false };
    saveCompanionMemory({ ...mem, dailyBet: nextBet });
    return { resolved: true, outcome: 'lost', xpEligible: false, bet: nextBet };
  }

  return { resolved: false, bet };
}

export function recordProfSyncMismatch({ subject, delta, asOfDate }) {
  const mem = loadCompanionMemory();
  return saveCompanionMemory({
    ...mem,
    recentProfSyncMismatch: {
      subject: String(subject || '').slice(0, 20),
      delta: Math.round(Number(delta) || 0),
      asOfDate: String(asOfDate || '').slice(0, 12),
    },
  });
}

/**
 * Live 6-State Flirty Mood Machine:
 *   protective | missed_you | sulky | proud | late_night_soft | playful
 */
export function computeCompanionMood({
  subjects = [],
  logs = {},
  memory = null,
  subjectStatsMap = {},
  now = new Date(),
  streak = 0,
} = {}) {
  const mem = memory || loadCompanionMemory();
  const todayIso = formatLocalDate(now);
  const mins = now.getHours() * 60 + now.getMinutes();
  const isLateNight = mins >= 23 * 60 || mins <= 4 * 60 + 30;

  // 1. Protective: any tracked subject < 65% OR mustAttendHours >= 8
  for (const sub of Array.isArray(subjects) ? subjects : []) {
    const st = subjectStatsMap?.[sub.id] || sub?.stats;
    if (st && Number(st.total) > 0) {
      if (Number(st.percentage) < 65 || Number(st.mustAttendHours) >= 8) {
        return {
          mood: 'protective',
          reason: `${sub.code || sub.name} needs backup (${Math.round(st.percentage)}%)`,
        };
      }
    }
  }

  // 2. Missed You: no app open / log for 2+ days
  const daysAway =
    mem.lastAwayCheckedDate === todayIso
      ? Number(mem.lastComputedDaysAway) || 0
      : mem.lastVisitDate && mem.lastVisitDate < todayIso
      ? Math.max(0, diffDaysLocal(mem.lastVisitDate, todayIso))
      : 0;

  if (daysAway >= 2) {
    return { mood: 'missed_you', reason: `${daysAway} days since last check-in` };
  }

  // 3. Sulky: 2+ absents today OR lost daily bet
  const todayLogs = Array.isArray(logs?.[todayIso]) ? logs[todayIso] : [];
  const todayAbsents = todayLogs.filter((l) => l && l.status === 'absent').length;
  const memoryAbsents = mem.sameDayBunkDate === todayIso ? Number(mem.sameDayBunkCount) || 0 : 0;
  const lostBet =
    mem.dailyBet?.status === 'lost' &&
    (mem.dailyBet.date === todayIso || mem.dailyBet.date === addDays(todayIso, -1));

  if (todayAbsents >= 2 || memoryAbsents >= 2 || lostBet) {
    return {
      mood: 'sulky',
      reason: lostBet ? 'lost daily bet' : `${Math.max(todayAbsents, memoryAbsents)} skips today`,
    };
  }

  // 4. Late-Night Soft (23:00–04:30) takes emotional tone before playful/default
  if (isLateNight) {
    return { mood: 'late_night_soft', reason: 'late-night window' };
  }

  // 5. Proud: won today's bet, recovered above 75% today, or 3+ day streak
  const effectiveStreak = Math.max(Number(streak) || 0, Number(mem.currentAttendanceStreak) || 0);
  const wonTodayBet = mem.dailyBet?.date === todayIso && mem.dailyBet?.status === 'won';
  const recoveredToday = mem.recoveredDate === todayIso;
  if (wonTodayBet || recoveredToday || effectiveStreak >= 3) {
    return {
      mood: 'proud',
      reason: wonTodayBet ? 'won daily bet' : recoveredToday ? 'recovered 75%' : `${effectiveStreak}d streak`,
    };
  }

  return { mood: 'playful', reason: 'default charm' };
}

/**
 * Record visit date cleanly on session open and compute daysAway since lastVisitDate.
 * Returns { daysAway, memory }.
 */
export function recordVisitDate(todayIso = getTodayLocal()) {
  const mem = loadCompanionMemory();
  let daysAway = 0;

  if (mem.lastAwayCheckedDate === todayIso) {
    daysAway = Number(mem.lastComputedDaysAway) || 0;
  } else if (mem.lastVisitDate && mem.lastVisitDate < todayIso) {
    daysAway = Math.max(0, diffDaysLocal(mem.lastVisitDate, todayIso));
  }

  const next = saveCompanionMemory({
    ...mem,
    lastVisitDate: todayIso,
    lastAwayCheckedDate: todayIso,
    lastComputedDaysAway: daysAway,
    ...(mem.sameDayBunkDate && mem.sameDayBunkDate !== todayIso
      ? { sameDayBunkCount: 0, sameDayBunkDate: todayIso }
      : {}),
  });

  return { daysAway, memory: next };
}

/**
 * Update memory on attendance mark events (absent tracking, streak, and <75% recovery wins).
 */
export function recordAttendanceMemory({
  actionType,
  subjectCode,
  dateIso = getTodayLocal(),
  streak = 0,
  justRecovered75 = false,
} = {}) {
  const mem = loadCompanionMemory();
  const nextCounts = { ...(mem.bunkCountsByCode || {}) };
  let lastBunked = mem.lastBunked;
  let sameDayBunkCount = mem.sameDayBunkDate === dateIso ? mem.sameDayBunkCount || 0 : 0;
  let sameDayBunkDate = dateIso;
  let savedFromDangerCount = Number(mem.savedFromDangerCount) || 0;
  let recoveredDate = mem.recoveredDate || null;

  const cleanCode = String(subjectCode || '').trim().slice(0, 24);

  if (actionType === 'absent') {
    if (cleanCode) {
      nextCounts[cleanCode] = (Number(nextCounts[cleanCode]) || 0) + 1;
      lastBunked = { code: cleanCode, date: dateIso };
    }
    sameDayBunkCount += 1;
  }

  if (justRecovered75 && (actionType === 'present' || actionType === 'od')) {
    savedFromDangerCount += 1;
    recoveredDate = dateIso;
  }

  const nextStreak = Math.max(0, Number(streak) || 0);

  return saveCompanionMemory({
    ...mem,
    bunkCountsByCode: nextCounts,
    mostBunkedSubject: recomputeMostBunked(nextCounts),
    lastBunked,
    currentAttendanceStreak: nextStreak,
    sameDayBunkCount,
    sameDayBunkDate,
    savedFromDangerCount,
    recoveredDate,
  });
}

export function recordCompanionSwitch(nextCompanionId, nowMs = Date.now()) {
  const mem = loadCompanionMemory();
  return saveCompanionMemory({
    ...mem,
    lastCompanionSwitchAt: nowMs,
    pendingSwitchFromId: nextCompanionId === 'boy' ? 'girl' : 'boy',
  });
}

export function consumePendingSwitchTease() {
  const mem = loadCompanionMemory();
  if (!mem.pendingSwitchFromId) return null;
  const fromId = mem.pendingSwitchFromId;
  saveCompanionMemory({
    ...mem,
    pendingSwitchFromId: null,
  });
  return fromId;
}

export function recordRecentTheme(themeId) {
  if (!themeId) return loadCompanionMemory();
  const mem = loadCompanionMemory();
  const nextThemes = [
    ...(mem.recentThemes || []).filter((t) => t !== themeId),
    String(themeId),
  ].slice(-7);
  return saveCompanionMemory({
    ...mem,
    recentThemes: nextThemes,
  });
}

export function recordRecentOpening(text) {
  const snippet = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 45);
  if (snippet.length < 6) return loadCompanionMemory();
  const mem = loadCompanionMemory();
  const lower = snippet.toLowerCase();
  const nextOpenings = [
    ...(mem.recentOpenings || []).filter((o) => o.toLowerCase() !== lower),
    snippet,
  ].slice(-15);
  return saveCompanionMemory({
    ...mem,
    recentOpenings: nextOpenings,
  });
}

export function getMemorySummary(todayIso = getTodayLocal()) {
  const mem = loadCompanionMemory();
  const daysAway =
    mem.lastAwayCheckedDate === todayIso
      ? Number(mem.lastComputedDaysAway) || 0
      : mem.lastVisitDate && mem.lastVisitDate < todayIso
      ? Math.max(0, diffDaysLocal(mem.lastVisitDate, todayIso))
      : 0;

  return {
    mostBunkedSubject: mem.mostBunkedSubject || null,
    lastBunked: mem.lastBunked || null,
    topExcuse: getTopExcuse(mem),
    lastExcuse: mem.lastExcuse || null,
    rememberedFacts: [...(mem.rememberedFacts || [])],
    dailyBet: mem.dailyBet || null,
    yesterdaySummary: mem.yesterdaySummary || null,
    recentProfSyncMismatch: mem.recentProfSyncMismatch || null,
    lastVisitDate: mem.lastVisitDate || null,
    daysAway,
    currentAttendanceStreak: Number(mem.currentAttendanceStreak) || 0,
    sameDayBunkCount: mem.sameDayBunkDate === todayIso ? Number(mem.sameDayBunkCount) || 0 : 0,
    lastCompanionSwitchAt: mem.lastCompanionSwitchAt || null,
    savedFromDangerCount: Number(mem.savedFromDangerCount) || 0,
    recentThemes: [...(mem.recentThemes || [])],
    recentOpenings: [...(mem.recentOpenings || [])],
  };
}
