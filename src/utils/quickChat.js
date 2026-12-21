/**
 * src/utils/quickChat.js
 *
 * Stateful Multi-Turn Quick Chat (10 turns/day under `bunkly_chat_quota_<YYYY-MM-DD>`)
 * with rolling daily thread persistence (`bunkly_chat_history_<companionId>_<YYYY-MM-DD>`)
 * and a rich, context-aware offline local fallback engine.
 */
import { drawFromBag } from './dialogueBag.js';
import { getMascotSrc, interpolateMascotText, normalizeSpriteKey } from '../data/mascotBondData.js';

export const DAILY_CHAT_LIMIT = 10;
export const CHAT_QUOTA_PREFIX = 'bunkly_chat_quota_';
export const CHAT_HISTORY_PREFIX = 'bunkly_chat_history_';
export const MAX_CHAT_HISTORY = 12;

const memoryChatQuota = new Map();
const memoryChatHistory = new Map();

export const QUICK_CHAT_STARTERS = [
  'Roast my attendance',
  'Should I bunk today?',
  'Convince me to go',
];

const DEFAULT_CHIPS = {
  girl: ['Only showing up for you', "You're cute when you pout"],
  boy: ['Try and stop me', 'Save me a seat then'],
};

const KEYWORD_FALLBACKS = {
  girl: [
    {
      re: /\b(miss|missed|waiting|lonely|alone)\b/i,
      sprite: 'blush_peek',
      reply: "Admitting you missed me this fast, {name}? Careful—say it again and I won't let you leave my screen.",
      chips: ['Already thinking about you', 'Make me stay then'],
    },
    {
      re: /\b(cute|pretty|gorgeous|hot|crush|blush|love|like you)\b/i,
      sprite: 'kiss',
      reply: "Oh, so you're throwing lines like that right in the middle of the day? My heart didn't even get a warning, {name}.",
      chips: ['I meant every word', 'Blushing already?'],
    },
    {
      re: /\b(sorry|my bad|forgive|oops)\b/i,
      sprite: 'smirk',
      reply: "Apologies sound way sweeter when you actually show up for {subject} ({pct}%), {name}. Still—you're hard to stay mad at.",
      chips: ['Watch me make it up', 'Owe you coffee then?'],
    },
    {
      re: /\b(bunk|skip|ditch|proxy)\b/i,
      sprite: 'pout',
      reply: "Thinking of ditching {subject} ({pct}%)? If you bail, you're owing me an explanation and my favorite coffee tomorrow.",
      chips: ['Worth it to talk to you', 'Fine, going for you'],
    },
    {
      re: /\b(tired|sleep|sleepy|bed|exhausted|awake|night)\b/i,
      sprite: 'sleepy',
      reply: "Exhausted again, {name}? I'm terrible at telling you to log off when I secretly love having you here talking to me.",
      chips: ['Stay up with me?', 'Wake me up tomorrow'],
    },
    {
      re: /\b(prof|sheet|mismatch|roll|sync)\b/i,
      sprite: 'thinking',
      reply: "Still thinking about that {subject} sheet? Keep your eyes sharp next roll call—I want you right where I can see you safe.",
      chips: ['Sit closer next time?', 'Good catch syncing'],
    },
  ],
  boy: [
    {
      re: /\b(miss|missed|waiting|lonely|alone)\b/i,
      sprite: 'blush_peek',
      reply: "Say that quieter, {name}. If you keep admitting you missed me, I'm skipping my own seat to sit right beside you.",
      chips: ['Promise you will?', 'Caught me missing you'],
    },
    {
      re: /\b(cute|handsome|hot|crush|blush|love|like you)\b/i,
      sprite: 'shy',
      reply: "Give a guy a two-second warning before dropping a line like that, {name}. Completely wrecked my composure over here.",
      chips: ['Good, I like you flustered', 'I meant every word'],
    },
    {
      re: /\b(sorry|my bad|forgive|oops)\b/i,
      sprite: 'smirk',
      reply: "Half-forgiven already, {name}—the other half costs showing up for {subject} ({pct}%) and saving me five minutes after class.",
      chips: ['Deal, after class then', 'Making it up to you'],
    },
    {
      re: /\b(bunk|skip|ditch|proxy)\b/i,
      sprite: 'jealous',
      reply: "Sneaking off from {subject} ({pct}%) without even asking me along? Bold move—make sure it's worth owing me a coffee.",
      chips: ['Come with me next time', 'Okay fine, attending'],
    },
    {
      re: /\b(tired|sleep|sleepy|bed|exhausted|awake|night)\b/i,
      sprite: 'sleepy',
      reply: "Late eyes and still texting me, {name}? Rest up soon—I want you half-awake in my row tomorrow, not crashing through the 8 AM.",
      chips: ['Only if you save a seat', 'Say goodnight properly'],
    },
    {
      re: /\b(prof|sheet|mismatch|roll|sync)\b/i,
      sprite: 'thinking',
      reply: "Keeping receipts on that {subject} sheet? Smart—next lecture we lock in early so nobody messes with your marks.",
      chips: ['Backup plan ready', 'Sit front row with me'],
    },
  ],
};

const LOCAL_FALLBACK_COMEBACKS = {
  girl: [
    {
      sprite: 'smirk',
      reply: "Smooth talker, {name}~ Guard {subject} ({pct}%) first and then maybe I'll let you distract me all evening.",
      chips: ['Distracting you is fun', 'Watch me lock in'],
    },
    {
      sprite: 'wink',
      reply: "With {safeBunks} safe skips banked, {name}, you've got room to tease—just don't ditch me on {subject}.",
      chips: ['Saving my skips for you', 'Front row tomorrow'],
    },
    {
      sprite: 'blush_peek',
      reply: "Talking to me instead of paying attention in class? Bold move, {name}—good thing I love having your attention.",
      chips: ['You have all of it', 'Make me focus then'],
    },
    {
      sprite: 'pout',
      reply: "Keep an eye on {subject} ({pct}%), {name}—show up next slot and win something better than a smile.",
      chips: ['Oh? What do I win?', "Deal, don't forget"],
    },
    {
      sprite: 'beckon',
      reply: "One cold coffee run won't break a {streak}d streak—only if you save the seat right next to me.",
      chips: ['Seat already saved', 'Coffee is on me'],
    },
  ],
  boy: [
    {
      sprite: 'smirk',
      reply: "Talking tough with {subject} at {pct}%, {name}? Show up next slot and iced coffee's officially on me.",
      chips: ['Holding you to that', 'Make it a double shot'],
    },
    {
      sprite: 'wink',
      reply: "With {safeBunks} safe skips stocked, {name}, we've got breathing room—just don't ghost me on {subject}.",
      chips: ['Never ghosting you', 'Next break is ours'],
    },
    {
      sprite: 'blush_peek',
      reply: "Careful saying things like that right now, {name}—almost made me forget your entire timetable over here.",
      chips: ['Good distraction?', 'Focus on me instead'],
    },
    {
      sprite: 'pout',
      reply: "Eyes on {subject} ({pct}%) first, {name}! Walk into the next class with me before risking another skip.",
      chips: ['Saving a seat by you', 'Alright, deal'],
    },
    {
      sprite: 'heart',
      reply: "Honestly, five minutes talking to {name} beats every single slide deck on campus.",
      chips: ['Then stay longer', 'Saying that again?'],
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

export function getChatHistoryKey(companionId = 'girl', todayIso) {
  const cid = companionId === 'boy' ? 'boy' : 'girl';
  return `${CHAT_HISTORY_PREFIX}${cid}_${todayIso}`;
}

export function loadChatHistory(companionId = 'girl', todayIso) {
  if (!todayIso) return [];
  const key = getChatHistoryKey(companionId, todayIso);
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.slice(-MAX_CHAT_HISTORY) : [];
      }
      return [];
    }
  } catch {
    // Fallback
  }
  return memoryChatHistory.has(key) ? [...memoryChatHistory.get(key)] : [];
}

export function saveChatHistory(companionId = 'girl', todayIso, messages = []) {
  if (!todayIso) return [];
  const key = getChatHistoryKey(companionId, todayIso);
  const trimmed = Array.isArray(messages) ? messages.slice(-MAX_CHAT_HISTORY) : [];
  memoryChatHistory.set(key, trimmed);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(trimmed));
    }
  } catch {
    // Ignore
  }
  return trimmed;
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
  memoryChatHistory.clear();
}

export function drawQuickChatFallback(companionId = 'girl', vars = {}, userMessage = '', context = {}) {
  const cid = companionId === 'boy' ? 'boy' : 'girl';
  const msg = String(userMessage || '').trim();

  // First try keyword-aware local charming reply for real dead-zone responsiveness
  if (msg) {
    const kwList = KEYWORD_FALLBACKS[cid] || [];
    const matched = kwList.find((k) => k.re.test(msg));
    if (matched) {
      return {
        reply: interpolateMascotText(matched.reply, vars),
        mascot: getMascotSrc(cid, matched.sprite),
        sprite: matched.sprite,
        suggestedChips: matched.chips || DEFAULT_CHIPS[cid],
        newFact: null,
      };
    }
  }

  // Call out repeat excuse naturally when offline
  if (context?.topExcuse?.key === 'slept_in' && context?.topExcuse?.count >= 2 && /morning|wake|late|8/i.test(msg)) {
    const reply =
      cid === 'boy'
        ? `Still hitting snooze on {subject}? That's ${context.topExcuse.count} times now, {name}—guess I'm calling you myself.`
        : `Hitting snooze again? That's excuse #${context.topExcuse.count}, {name}—admit you just like making me pout.`;
    return {
      reply: interpolateMascotText(reply, vars),
      mascot: getMascotSrc(cid, 'smirk'),
      sprite: 'smirk',
      suggestedChips: cid === 'boy' ? ['Call me then', 'Alarm failed me'] : ['You caught me', 'Call me tomorrow'],
      newFact: null,
    };
  }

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
    sprite: item.sprite,
    suggestedChips: Array.isArray(item.chips) ? item.chips.slice(0, 2) : DEFAULT_CHIPS[cid],
    newFact: null,
  };
}

export async function sendQuickChatTurn({
  companionId = 'girl',
  firstName = 'troublemaker',
  friendlyName = '',
  companionMode = 'flirty',
  bondLevel = 1,
  bondTitle = '',
  companionMood = 'playful',
  userMessage,
  history = [],
  todaySummary = null,
  dangerSubject = null,
  safeSubject = null,
  yesterdaySummary = null,
  topExcuse = null,
  activeBet = null,
  recentProfSyncMismatch = null,
  rememberedFacts = [],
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
      sprite: 'wink',
      suggestedChips: [],
      newFact: null,
    };
  }

  const fbContext = { topExcuse, dangerSubject, companionMood };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const fb = drawQuickChatFallback(cid, vars, cleanMsg, fbContext);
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
    const resolvedName = String(friendlyName || firstName || 'troublemaker').slice(0, 24);
    const res = await (fetchImpl || fetch)('/api/mascot-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      ...(controller ? { signal: controller.signal } : {}),
      body: JSON.stringify({
        companionId: cid,
        companionMode,
        friendlyName: resolvedName,
        firstName: resolvedName,
        bondLevel,
        bondTitle,
        companionMood,
        userMessage: cleanMsg.slice(0, 180),
        history: Array.isArray(history) ? history.slice(-6) : [],
        todaySummary,
        dangerSubject,
        safeSubject,
        yesterdaySummary,
        topExcuse,
        activeBet,
        recentProfSyncMismatch,
        rememberedFacts,
        attendanceContext,
        memorySummary,
      }),
    });

    if (!res.ok) {
      const fb = drawQuickChatFallback(cid, vars, cleanMsg, fbContext);
      return { ok: false, remaining: remainingBefore, ...fb };
    }

    const json = await res.json();
    if (!json?.ok || !json?.reply) {
      const fb = drawQuickChatFallback(cid, vars, cleanMsg, fbContext);
      return { ok: false, remaining: remainingBefore, ...fb };
    }

    const remainingAfter = consumeChatQuota(todayIso);
    const cleanSprite = normalizeSpriteKey(json.sprite || 'smile');
    return {
      ok: true,
      remaining: remainingAfter,
      reply: json.reply,
      sprite: cleanSprite,
      mascot: getMascotSrc(cid, cleanSprite),
      suggestedChips: Array.isArray(json.suggestedChips)
        ? json.suggestedChips.slice(0, 2)
        : DEFAULT_CHIPS[cid],
      newFact: typeof json.newFact === 'string' && json.newFact.trim() ? json.newFact.trim() : null,
      isAiChat: true,
    };
  } catch {
    const fb = drawQuickChatFallback(cid, vars, cleanMsg, fbContext);
    return { ok: false, remaining: remainingBefore, ...fb };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
