/**
 * src/utils/dailyAiPack.js
 *
 * Layer 3 client-side manager for Bunkly's once-a-day cached Gemini Fresh Pack:
 * - Stores under `bunkly_ai_pack_<companionId>_<YYYY-MM-DD>`
 * - Prunes stale dates automatically
 * - Enforces a 15-minute cooldown if an upstream fetch fails/times out
 * - Blends unseen AI pack lines seamlessly ahead of Layer 2 via drawFromBag,
 *   recording each seen item so once exhausted it falls back smoothly to Layer 2.
 */
import { drawFromBag, getRecentLines, recordRecentLine } from './dialogueBag';
import { getMemorySummary, recordRecentTheme } from './companionMemory';
import { getMascotSrc, interpolateMascotText, normalizeSpriteKey } from '../data/mascotBondData';

export const AI_PACK_PREFIX = 'bunkly_ai_pack_';
export const AI_SEEN_PREFIX = 'bunkly_ai_seen_';
export const AI_COOLDOWN_PREFIX = 'bunkly_ai_pack_cooldown_';
export const AI_REFILL_COUNT_PREFIX = 'bunkly_ai_refill_count_';
export const AI_RETRY_COOLDOWN_MS = 30 * 60 * 1000;

export const ROTATING_CAMPUS_THEMES = [
  'early_coffee_bet',
  'back_bench_conspiracy',
  'canteen_treat',
  'rainy_bunk_temptation',
  'lab_partner_energy',
  'midnight_overthink',
  'front_row_dare',
  'exam_countdown_tension',
  'weekend_countdown',
  'attendance_redemption',
  'rival_energy',
  'campus_walk',
  'secret_admiration',
  'proxy_temptation',
];

export function pickNextDailyTheme(todayIso = '', recentThemes = []) {
  const recentSet = new Set(Array.isArray(recentThemes) ? recentThemes : []);
  const available = ROTATING_CAMPUS_THEMES.filter((id) => !recentSet.has(id));
  const pool = available.length > 0 ? available : ROTATING_CAMPUS_THEMES;
  const numericDate = Number(String(todayIso || '').replace(/-/g, '')) || 1;
  return pool[numericDate % pool.length];
}

const memoryAiStore = new Map();

const AI_SLOT_TITLES = {
  present: ['Fresh Check-In ✨', 'Clean Roll Call~', 'Dangerously Reliable'],
  absentSafe: ['Smooth Escape 😏', 'Safe Margin Mode~', 'Leaving Me Hanging?'],
  absentDanger: ['Watch That 75%!', 'No More Skips!', 'Careful There~'],
  excuseCallout: ['Caught That Excuse 😏', 'Likely Story~', 'I Remember Everything'],
  betOffer: ['Today’s Little Bet', 'Dare You~', 'Owe Me Coffee?'],
  betWon: ['Bet Won ♥', 'Kept Your Word!', 'Dangerously Impressive'],
  betLost: ['You Owe Me One 😏', 'Bet Lost~', 'Collecting Tomorrow'],
  protectiveCheckin: ['Jokes Aside, Listen', 'Need You Safe ♥', 'Stay Above 75%'],
  blush: ['Caught Me Smiling~', 'Too Smooth!! ♥', 'Face Warming Up 👉👈'],
  lateNight: ['Still Awake? 🌙', 'Midnight Company~', 'Can’t Sleep Either?'],
  dailySecret: ['Just For You 🤫', 'Unlocked Secret ♥', 'Between Us Two'],
};

const HEART_SPRITES = new Set(['kiss', 'heart', 'blush_peek', 'shy', 'starry']);

function readKeyJson(key, fallback = null) {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
      return fallback;
    }
  } catch {
    // Fallback to memory store
  }
  return memoryAiStore.has(key) ? memoryAiStore.get(key) : fallback;
}

function writeKeyJson(key, value) {
  memoryAiStore.set(key, value);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore quota / private mode
  }
}

export function getAiPackCacheKey(companionId = 'girl', dateIso) {
  const cid = companionId === 'boy' ? 'boy' : 'girl';
  return `${AI_PACK_PREFIX}${cid}_${dateIso}`;
}

export function getAiSeenKey(companionId = 'girl', dateIso) {
  const cid = companionId === 'boy' ? 'boy' : 'girl';
  return `${AI_SEEN_PREFIX}${cid}_${dateIso}`;
}

export function getAiCooldownKey(companionId = 'girl') {
  const cid = companionId === 'boy' ? 'boy' : 'girl';
  return `${AI_COOLDOWN_PREFIX}${cid}`;
}

export function pruneOldAiPacks(todayIso) {
  if (!todayIso) return;
  const dateSuffixRegex = /(\d{4}-\d{2}-\d{2})$/;

  for (const key of Array.from(memoryAiStore.keys())) {
    if (
      (key.startsWith(AI_PACK_PREFIX) || key.startsWith(AI_SEEN_PREFIX) || key.startsWith(AI_REFILL_COUNT_PREFIX)) &&
      !key.startsWith(AI_COOLDOWN_PREFIX)
    ) {
      const m = key.match(dateSuffixRegex);
      if (m && m[1] !== todayIso) {
        memoryAiStore.delete(key);
      }
    }
  }

  try {
    if (typeof localStorage === 'undefined') return;
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith(AI_PACK_PREFIX) || k.startsWith(AI_SEEN_PREFIX) || k.startsWith(AI_REFILL_COUNT_PREFIX)) &&
        !k.startsWith(AI_COOLDOWN_PREFIX)
      ) {
        const m = k.match(dateSuffixRegex);
        if (m && m[1] !== todayIso) {
          toRemove.push(k);
        }
      }
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage read errors
  }
}

export function getCachedDailyAiPack(companionId = 'girl', dateIso) {
  if (!dateIso) return null;
  const key = getAiPackCacheKey(companionId, dateIso);
  const pack = readKeyJson(key, null);
  if (!pack || typeof pack !== 'object') return null;
  return pack;
}

export function saveCachedDailyAiPack(companionId = 'girl', dateIso, pack) {
  if (!dateIso || !pack || typeof pack !== 'object') return null;
  pruneOldAiPacks(dateIso);
  const key = getAiPackCacheKey(companionId, dateIso);
  writeKeyJson(key, pack);
  return pack;
}

export function canFetchDailyAiPack(companionId = 'girl', dateIso, nowMs = Date.now()) {
  if (!dateIso) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (getCachedDailyAiPack(companionId, dateIso)) {
    return false;
  }
  const cooldownData = readKeyJson(getAiCooldownKey(companionId), null);
  const lastFailedAt = Number(cooldownData?.failedAt || 0);
  if (lastFailedAt > 0 && nowMs - lastFailedAt < AI_RETRY_COOLDOWN_MS) {
    return false;
  }
  return true;
}

export function markAiPackFetchFailed(companionId = 'girl', nowMs = Date.now()) {
  writeKeyJson(getAiCooldownKey(companionId), { failedAt: nowMs });
}

export function clearAiPackMemoryForTests() {
  memoryAiStore.clear();
}

export function getRefillCountToday(todayIso) {
  if (!todayIso) return 0;
  const val = readKeyJson(`${AI_REFILL_COUNT_PREFIX}${todayIso}`, 0);
  return Math.max(0, Number(val) || 0);
}

export function isAiPackExhausted(companionId = 'girl', todayIso) {
  const cid = companionId === 'boy' ? 'boy' : 'girl';
  const pack = getCachedDailyAiPack(cid, todayIso);
  if (!pack) return false;
  const seenSet = new Set(getSeenIds(cid, todayIso));
  for (const slotKey of [
    'present',
    'absentSafe',
    'absentDanger',
    'excuseCallout',
    'betOffer',
    'betWon',
    'betLost',
    'protectiveCheckin',
    'blush',
    'lateNight',
  ]) {
    const list = Array.isArray(pack[slotKey]) ? pack[slotKey] : [];
    for (let i = 0; i < list.length; i += 1) {
      if (list[i]?.text && !seenSet.has(`ai_${slotKey}_${todayIso}_${i}`)) {
        return false;
      }
    }
  }
  const banterList = Array.isArray(pack.banter) ? pack.banter : [];
  for (let i = 0; i < banterList.length; i += 1) {
    if (banterList[i]?.opening && !seenSet.has(`ai_banter_${todayIso}_${i}`)) {
      return false;
    }
  }
  return true;
}

export function canRefillDailyAiPack(companionId = 'girl', todayIso, nowMs = Date.now()) {
  if (!todayIso) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (getRefillCountToday(todayIso) >= 1) return false;
  const cooldownData = readKeyJson(getAiCooldownKey(companionId), null);
  const lastFailedAt = Number(cooldownData?.failedAt || 0);
  if (lastFailedAt > 0 && nowMs - lastFailedAt < AI_RETRY_COOLDOWN_MS) return false;
  return isAiPackExhausted(companionId, todayIso);
}

export async function fetchDailyAiPack({
  companionId = 'girl',
  todayIso,
  payload,
  fetchImpl = typeof fetch === 'function' ? fetch : null,
  isRefill = false,
} = {}) {
  const cid = companionId === 'boy' ? 'boy' : 'girl';
  if (!fetchImpl) return { ok: false, skipped: true };
  if (isRefill) {
    if (!canRefillDailyAiPack(cid, todayIso)) {
      return { ok: false, skipped: true };
    }
  } else if (!canFetchDailyAiPack(cid, todayIso)) {
    return { ok: false, skipped: true };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 11000) : null;

  try {
    const memorySummary = payload?.memorySummary || getMemorySummary(todayIso);
    const chosenThemeId =
      payload?.themeId || pickNextDailyTheme(todayIso, memorySummary?.recentThemes || []);

    const res = await fetchImpl('/api/mascot-daily', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      ...(controller ? { signal: controller.signal } : {}),
      body: JSON.stringify({
        ...payload,
        companionId: cid,
        themeId: chosenThemeId,
        memorySummary,
        recentLines: getRecentLines().slice(-4),
      }),
    });

    if (!res.ok) {
      markAiPackFetchFailed(cid);
      return { ok: false, status: res.status };
    }

    const json = await res.json();
    const candidatePack =
      json && typeof json === 'object' && json.ok === true && json.pack && typeof json.pack === 'object'
        ? json.pack
        : json && typeof json === 'object' && json.ok !== false && Array.isArray(json.present)
        ? json
        : null;

    if (!candidatePack) {
      markAiPackFetchFailed(cid);
      return { ok: false, pack: null };
    }

    if (isRefill) {
      writeKeyJson(`${AI_REFILL_COUNT_PREFIX}${todayIso}`, getRefillCountToday(todayIso) + 1);
      writeKeyJson(getAiSeenKey(cid, todayIso), []);
    }
    recordRecentTheme(json?.meta?.themeId || chosenThemeId);
    saveCachedDailyAiPack(cid, todayIso, candidatePack);
    return { ok: true, pack: candidatePack };
  } catch {
    markAiPackFetchFailed(cid);
    return { ok: false, networkError: true };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function getCachedDailyDare({ companionId = 'girl', todayIso, vars = {} } = {}) {
  const cid = companionId === 'boy' ? 'boy' : 'girl';
  if (!todayIso) return null;
  const pack = getCachedDailyAiPack(cid, todayIso);
  if (!pack?.dailyDare?.text) return null;
  return {
    text: interpolateMascotText(pack.dailyDare.text, vars),
    mascot: getMascotSrc(cid, normalizeSpriteKey(pack.dailyDare.sprite || 'smirk')),
  };
}

export function mapCategoryToAiSlot(category) {
  if (
    category === 'present_early' ||
    category === 'present_afternoon' ||
    category === 'present_normal'
  ) {
    return 'present';
  }
  if (category === 'absent_safe' || category === 'absent_edge') {
    return 'absentSafe';
  }
  if (category === 'absent_danger') {
    return 'absentDanger';
  }
  if (category === 'headpat_compliment') {
    return 'blush';
  }
  if (category === 'excuse_callout') {
    return 'excuseCallout';
  }
  if (category === 'bet_offer') {
    return 'betOffer';
  }
  if (category === 'bet_won') {
    return 'betWon';
  }
  if (category === 'bet_lost') {
    return 'betLost';
  }
  if (category === 'protective_checkin') {
    return 'protectiveCheckin';
  }
  if (category === 'late_night' || category === 'greeting_late_night') {
    return 'lateNight';
  }
  return null;
}

function getSeenIds(companionId, todayIso) {
  const arr = readKeyJson(getAiSeenKey(companionId, todayIso), []);
  return Array.isArray(arr) ? arr : [];
}

function markIdSeen(companionId, todayIso, id) {
  const curr = getSeenIds(companionId, todayIso);
  if (!curr.includes(id)) {
    writeKeyJson(getAiSeenKey(companionId, todayIso), [...curr, id]);
  }
}

/**
 * Draw one unseen item from today's cached AI pack for the requested reaction category.
 * Returns null as soon as today's AI lines for that slot have been seen (falling back to Layer 2).
 */
export function drawUnusedAiReaction({
  companionId = 'girl',
  todayIso,
  category,
  vars = {},
}) {
  const cid = companionId === 'boy' ? 'boy' : 'girl';
  const slotKey = mapCategoryToAiSlot(category);
  if (!slotKey || !todayIso) return null;

  const pack = getCachedDailyAiPack(cid, todayIso);
  const rawList = Array.isArray(pack?.[slotKey]) ? pack[slotKey] : [];
  if (rawList.length === 0) return null;

  const seenSet = new Set(getSeenIds(cid, todayIso));
  const candidates = rawList
    .map((item, idx) => ({
      ...item,
      id: `ai_${slotKey}_${todayIso}_${idx}`,
      spriteKey: normalizeSpriteKey(item?.sprite),
    }))
    .filter((item) => item.text && !seenSet.has(item.id));

  if (candidates.length === 0) return null;

  const chosen =
    drawFromBag(`${cid}:ai_${slotKey}_${todayIso}`, candidates, {
      getId: (it) => it.id,
      getText: (it) => it.text,
      avoidRecent: true,
      recordShown: false,
    }) || candidates[0];

  markIdSeen(cid, todayIso, chosen.id);

  const titlePool = AI_SLOT_TITLES[slotKey] || ['Fresh Thought~'];
  const pickedTitle = drawFromBag(`${cid}:ai_title_${slotKey}`, titlePool, {
    getId: (t, idx) => `ait_${idx}_${t}`,
    avoidRecent: false,
    recordShown: false,
  });

  const resolvedCopy = interpolateMascotText(chosen.text, vars);
  recordRecentLine(resolvedCopy);

  return {
    mascot: getMascotSrc(cid, chosen.spriteKey),
    title: interpolateMascotText(pickedTitle || 'Fresh Thought~', vars),
    copy: resolvedCopy,
    quickReplies: null,
    replyChoices: [],
    isAiPack: true,
  };
}

/**
 * Draw an unseen 2-turn AI banter scene from today's cached pack (converting options to Hub choices).
 */
export function drawUnusedAiBanterScene({ companionId = 'girl', todayIso }) {
  const cid = companionId === 'boy' ? 'boy' : 'girl';
  if (!todayIso) return null;

  const pack = getCachedDailyAiPack(cid, todayIso);
  const rawBanter = Array.isArray(pack?.banter) ? pack.banter : [];
  if (rawBanter.length === 0) return null;

  const seenSet = new Set(getSeenIds(cid, todayIso));
  const candidates = rawBanter
    .map((scene, idx) => ({
      ...scene,
      id: `ai_banter_${todayIso}_${idx}`,
    }))
    .filter((sc) => sc.opening && Array.isArray(sc.options) && sc.options.length >= 2 && !seenSet.has(sc.id));

  if (candidates.length === 0) return null;

  const chosen =
    drawFromBag(`${cid}:ai_banter_${todayIso}`, candidates, {
      getId: (sc) => sc.id,
      getText: (sc) => sc.opening,
      avoidRecent: true,
      recordShown: true,
    }) || candidates[0];

  markIdSeen(cid, todayIso, chosen.id);

  const openingSpriteKey = normalizeSpriteKey(chosen.openingSprite || 'beckon');
  return {
    id: chosen.id,
    minLevel: 1,
    minBondLevel: 1,
    mascot: getMascotSrc(cid, openingSpriteKey),
    prompt: chosen.opening,
    isAiPack: true,
    choices: chosen.options.map((opt) => {
      const replySpriteKey = normalizeSpriteKey(opt.replySprite || 'smile');
      return {
        label: opt.label,
        xp: 12,
        replyMascot: getMascotSrc(cid, replySpriteKey),
        heartBurst: HEART_SPRITES.has(replySpriteKey),
        replyText: opt.reply,
        followUpChoices: [],
      };
    }),
  };
}
