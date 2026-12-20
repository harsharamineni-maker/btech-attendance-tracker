/**
 * src/utils/quickChat.js
 *
 * Client manager for Capped Daily Quick Chat (6 turns/day under `bunkly_chat_quota_<YYYY-MM-DD>`)
 * with silent local Shuffle Bag comebacks when `/api/mascot-chat` fails or times out.
 */
import { drawFromBag } from './dialogueBag';
import { getMascotSrc, interpolateMascotText, normalizeSpriteKey } from '../data/mascotBondData';

export const DAILY_CHAT_LIMIT = 6;
export const CHAT_QUOTA_PREFIX = 'bunkly_chat_quota_';

const memoryChatQuota = new Map();

export const QUICK_CHAT_STARTERS = [
  'Roast my attendance',
  'Should I bunk today?',
  'Convince me to go',
];

const LOCAL_FALLBACK_COMEBACKS = {
  girl: [
    {
      sprite: 'smirk',
      reply: 'Smooth talker, {name}~ Guard {subject} ({pct}%) first and then maybe I’ll let you skip with me.',
    },
    {
      sprite: 'wink',
      reply: 'With {safeBunks} safe bunks banked, {name}, you’ve earned a tiny break—just don’t ditch me on {subject}!',
    },
    {
      sprite: 'blush_peek',
      reply: 'Talking to me instead of listening to lecture notes? Bold move, {name}—good thing I like the attention.',
    },
    {
      sprite: 'pout',
      reply: 'Watch that {subject} percentage ({pct}%), troublemaker—show up next slot and win an extra smile from me!',
    },
    {
      sprite: 'beckon',
      reply: 'Alright {name}, one coffee run won’t ruin a {streak}d streak—only if you save the window seat for me!',
    },
    {
      sprite: 'kiss',
      reply: 'Saying lines like that mid-week? Careless, {name}~ Lock in today’s classes and earn tonight’s secret.',
    },
  ],
  boy: [
    {
      sprite: 'smirk',
      reply: 'Talking tough with {subject} sitting at {pct}%, {name}? Lock in one more Present and coffee’s on me.',
    },
    {
      sprite: 'wink',
      reply: 'With {safeBunks} safe skips stocked up, {name}, a canteen detour stays clean—just save me a seat!',
    },
    {
      sprite: 'blush_peek',
      reply: 'Careful dropping lines like that right now, {name}—almost made me forget your 75% math over here.',
    },
    {
      sprite: 'pout',
      reply: 'Hey, keep eyes on {subject} ({pct}%) first, {name}! Attend the next slot with me before risking a bunk.',
    },
    {
      sprite: 'beckon',
      reply: 'Back-row strategy tip, {name}: check What-If before skipping, and never miss iced coffee breaks with me.',
    },
    {
      sprite: 'heart',
      reply: 'Honestly, checking in with {name} beats half these lecture slides any day of the week.',
    },
  ],
};

function readQuotaCount(todayIso) {
  const key = `${CHAT_QUOTA_PREFIX}${todayIso}`;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        const num = Number(raw);
        return Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0;
      }
      return 0;
    }
  } catch {
    // Fallback
  }
  return memoryChatQuota.has(key) ? memoryChatQuota.get(key) : 0;
}

function writeQuotaCount(todayIso, count) {
  const key = `${CHAT_QUOTA_PREFIX}${todayIso}`;
  const clean = Math.max(0, Math.round(Number(count) || 0));
  memoryChatQuota.set(key, clean);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, String(clean));
    }
  } catch {
    // Ignore
  }
  return clean;
}

export function getChatQuotaRemaining(todayIso) {
  if (!todayIso) return DAILY_CHAT_LIMIT;
  return Math.max(0, DAILY_CHAT_LIMIT - readQuotaCount(todayIso));
}

export function consumeChatQuota(todayIso) {
  if (!todayIso) return DAILY_CHAT_LIMIT;
  const nextUsed = Math.min(DAILY_CHAT_LIMIT, readQuotaCount(todayIso) + 1);
  writeQuotaCount(todayIso, nextUsed);
  return Math.max(0, DAILY_CHAT_LIMIT - nextUsed);
}

export function clearChatQuotaForTests() {
  memoryChatQuota.clear();
}

export function drawQuickChatFallback(companionId = 'girl', vars = {}) {
  const cid = companionId === 'boy' ? 'boy' : 'girl';
  const pool = LOCAL_FALLBACK_COMEBACKS[cid];
  const item =
    drawFromBag(`${cid}:quick_chat_fallback`, pool, {
      getId: (entry, idx) => `qcf_${idx}_${entry.sprite}`,
      getText: (entry) => entry.reply,
      avoidRecent: true,
      recordShown: true,
    }) || pool[0];

  return {
    reply: interpolateMascotText(item.reply, vars),
    mascot: getMascotSrc(cid, item.sprite),
  };
}

export async function sendQuickChatTurn({
  companionId = 'girl',
  firstName = 'troublemaker',
  bondLevel = 1,
  userMessage,
  history = [],
  attendanceContext = null,
  memorySummary = null,
  todayIso,
  vars = {},
  fetchImpl = typeof fetch === 'function' ? fetch : null,
} = {}) {
  const cid = companionId === 'boy' ? 'boy' : 'girl';
  const cleanMsg = String(userMessage || '').trim();
  if (!cleanMsg) return { ok: false, empty: true };

  const remainingBefore = getChatQuotaRemaining(todayIso);
  if (remainingBefore <= 0) {
    return {
      ok: false,
      quotaExhausted: true,
      remaining: 0,
      reply:
        "Save some charm for tomorrow—I'm keeping my best lines for your next class.",
      mascot: getMascotSrc(cid, 'wink'),
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const fb = drawQuickChatFallback(cid, vars);
    return {
      ok: false,
      offline: true,
      remaining: remainingBefore,
      ...fb,
    };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 6500) : null;

  try {
    const res = await (fetchImpl || fetch)('/api/mascot-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      ...(controller ? { signal: controller.signal } : {}),
      body: JSON.stringify({
        companionId: cid,
        firstName: String(firstName || 'troublemaker').slice(0, 24),
        bondLevel,
        userMessage: cleanMsg.slice(0, 180),
        history: Array.isArray(history) ? history.slice(-4) : [],
        attendanceContext,
        memorySummary,
      }),
    });

    if (!res.ok) {
      const fb = drawQuickChatFallback(cid, vars);
      return { ok: false, remaining: remainingBefore, ...fb };
    }

    const json = await res.json();
    if (!json?.ok || !json?.reply) {
      const fb = drawQuickChatFallback(cid, vars);
      return { ok: false, remaining: remainingBefore, ...fb };
    }

    const remainingAfter = consumeChatQuota(todayIso);
    return {
      ok: true,
      remaining: remainingAfter,
      reply: json.reply,
      mascot: getMascotSrc(cid, normalizeSpriteKey(json.sprite || 'smile')),
      isAiChat: true,
    };
  } catch {
    const fb = drawQuickChatFallback(cid, vars);
    return { ok: false, remaining: remainingBefore, ...fb };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
