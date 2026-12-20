/**
 * src/utils/companionMemory.js
 *
 * Lightweight behavioral Companion Memory Engine stored in localStorage
 * under `bunkly_companion_memory_v1` (zero extra Firestore reads).
 */
import { diffDaysLocal, getTodayLocal } from './dateUtils';

export const MEMORY_STORAGE_KEY = 'bunkly_companion_memory_v1';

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
  recentThemes: [], // max 7 daily theme IDs
  recentOpenings: [], // max 15 normalized first-45-char snippets
};

let memoryFallback = null;

function cloneDefault() {
  return {
    ...DEFAULT_MEMORY,
    bunkCountsByCode: {},
    recentThemes: [],
    recentOpenings: [],
  };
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
    recentThemes: [...(memoryFallback.recentThemes || [])],
    recentOpenings: [...(memoryFallback.recentOpenings || [])],
  };
}

export function saveCompanionMemory(next) {
  const normalized = {
    ...cloneDefault(),
    ...(next || {}),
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
