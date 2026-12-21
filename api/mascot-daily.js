import {
  callGeminiWithFailover,
  safeParseGeminiJson,
} from './_geminiClient.js';
import {
  DAILY_CAMPUS_THEMES,
  DAILY_THEME_IDS,
  VALID_MASCOT_SPRITE_KEYS,
  buildVoiceSystemHeader,
  clampNumber,
  cleanLineCopy,
  hasBannedOrMalformedText,
  sanitizeMemorySummary,
  sanitizeShortText,
  sanitizeSpriteKey,
} from './_mascotVoice.js';

export { VALID_MASCOT_SPRITE_KEYS, DAILY_CAMPUS_THEMES };

const lineItemSchema = {
  type: 'OBJECT',
  properties: {
    text: { type: 'STRING' },
    sprite: { type: 'STRING', enum: VALID_MASCOT_SPRITE_KEYS },
  },
  required: ['text', 'sprite'],
};

const MASCOT_DAILY_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    present: { type: 'ARRAY', items: lineItemSchema },
    absentSafe: { type: 'ARRAY', items: lineItemSchema },
    absentDanger: { type: 'ARRAY', items: lineItemSchema },
    excuseCallout: { type: 'ARRAY', items: lineItemSchema },
    betOffer: { type: 'ARRAY', items: lineItemSchema },
    betWon: { type: 'ARRAY', items: lineItemSchema },
    betLost: { type: 'ARRAY', items: lineItemSchema },
    protectiveCheckin: { type: 'ARRAY', items: lineItemSchema },
    blush: { type: 'ARRAY', items: lineItemSchema },
    lateNight: { type: 'ARRAY', items: lineItemSchema },
    dailyDare: lineItemSchema,
    dailySecret: lineItemSchema,
    banter: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          opening: { type: 'STRING' },
          openingSprite: { type: 'STRING', enum: VALID_MASCOT_SPRITE_KEYS },
          options: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                label: { type: 'STRING' },
                reply: { type: 'STRING' },
                replySprite: { type: 'STRING', enum: VALID_MASCOT_SPRITE_KEYS },
              },
              required: ['label', 'reply', 'replySprite'],
            },
          },
        },
        required: ['opening', 'openingSprite', 'options'],
      },
    },
  },
  required: [
    'present',
    'absentSafe',
    'absentDanger',
    'blush',
    'lateNight',
    'dailyDare',
    'banter',
  ],
};

const VALID_MOODS = new Set([
  'protective',
  'missed_you',
  'sulky',
  'proud',
  'late_night_soft',
  'playful',
]);

function sanitizeSubjectInfo(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = sanitizeShortText(raw.name || raw.code, 24, '');
  if (!name) return null;
  return {
    name,
    pct: clampNumber(raw.pct, 0, 100, 75),
    mustAttendHours: clampNumber(raw.mustAttendHours, 0, 99, 0),
    safeSkipsHours: clampNumber(raw.safeSkipsHours, 0, 99, 0),
  };
}

function resolveDailyTheme(requestedThemeId, recentThemes = []) {
  const cleanReq = sanitizeShortText(requestedThemeId, 32, '');
  const matched = DAILY_CAMPUS_THEMES.find((t) => t.id === cleanReq);
  if (matched) return matched;

  const recentSet = new Set(Array.isArray(recentThemes) ? recentThemes : []);
  const available = DAILY_CAMPUS_THEMES.filter((t) => !recentSet.has(t.id));
  const pool = available.length > 0 ? available : DAILY_CAMPUS_THEMES;
  const daySeed = new Date().getDate() + new Date().getMonth() * 31;
  return pool[daySeed % pool.length];
}

export function sanitizeMascotDailyInput(body = {}) {
  const safeBody = body && typeof body === 'object' ? body : {};
  const companionId = safeBody.companionId === 'boy' ? 'boy' : 'girl';
  const firstName = sanitizeShortText(
    safeBody.friendlyName || safeBody.firstName,
    24,
    'troublemaker'
  );
  const bondLevel = clampNumber(safeBody.bondLevel, 1, 9, 1);
  const companionMood = VALID_MOODS.has(safeBody.companionMood)
    ? safeBody.companionMood
    : 'playful';
  const streak = clampNumber(safeBody.streak, 0, 365, 0);
  const dayOfWeek = sanitizeShortText(safeBody.dayOfWeek, 16, 'Today');
  const dangerSubject = sanitizeSubjectInfo(safeBody.dangerSubject);
  const safeSubject = sanitizeSubjectInfo(safeBody.safeSubject);
  const todayFirstClass = sanitizeShortText(safeBody.todayFirstClass, 32, '');
  const memorySummary = sanitizeMemorySummary({
    ...(safeBody.memorySummary && typeof safeBody.memorySummary === 'object'
      ? safeBody.memorySummary
      : {}),
    ...(safeBody.yesterdaySummary ? { yesterdaySummary: safeBody.yesterdaySummary } : {}),
    ...(safeBody.topExcuse ? { topExcuse: safeBody.topExcuse } : {}),
    ...(Array.isArray(safeBody.rememberedFacts)
      ? { rememberedFacts: safeBody.rememberedFacts }
      : {}),
  });
  const recentProfSyncMismatch =
    safeBody.recentProfSyncMismatch && typeof safeBody.recentProfSyncMismatch === 'object'
      ? {
          subject: sanitizeShortText(safeBody.recentProfSyncMismatch.subject, 20, ''),
          delta: clampNumber(safeBody.recentProfSyncMismatch.delta, -99, 99, 0),
        }
      : null;
  const recentThemes = Array.isArray(safeBody.memorySummary?.recentThemes)
    ? safeBody.memorySummary.recentThemes
        .slice(0, 7)
        .filter((t) => DAILY_THEME_IDS.includes(t))
    : [];
  const theme = resolveDailyTheme(safeBody.themeId || safeBody.theme, recentThemes);
  const recentLines = Array.isArray(safeBody.recentLines)
    ? safeBody.recentLines
        .slice(0, 4)
        .map((line) => sanitizeShortText(line, 140, ''))
        .filter(Boolean)
    : [];
  const recentOpenings = memorySummary?.recentOpenings || [];

  return {
    companionId,
    firstName,
    bondLevel,
    companionMood,
    streak,
    dayOfWeek,
    dangerSubject,
    safeSubject,
    todayFirstClass,
    recentProfSyncMismatch,
    memorySummary,
    theme,
    recentLines,
    recentOpenings,
  };
}

const ARRAY_PACK_SLOTS = [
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
];

export function countValidPackItems(pack) {
  if (!pack || typeof pack !== 'object') return 0;
  let total = 0;
  ARRAY_PACK_SLOTS.forEach((k) => {
    if (Array.isArray(pack[k])) total += pack[k].length;
  });
  if (pack.dailyDare?.text) total += 1;
  if (pack.dailySecret?.text) total += 1;
  if (Array.isArray(pack.banter)) {
    total += pack.banter.length;
  }
  return total;
}

export function sanitizeMascotPackOutput(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};

  const normalizeReactionArray = (arr, maxCount = 3) => {
    if (!Array.isArray(arr)) return [];
    return arr
      .slice(0, maxCount)
      .map((item) => {
        const cleaned = cleanLineCopy(item?.text);
        if (hasBannedOrMalformedText(cleaned, 165)) return null;
        return {
          text: cleaned,
          sprite: sanitizeSpriteKey(item?.sprite),
        };
      })
      .filter(Boolean);
  };

  const normalizeSingle = (rawItem) => {
    if (!rawItem || typeof rawItem !== 'object') return null;
    const text = cleanLineCopy(rawItem.text);
    if (hasBannedOrMalformedText(text, 165)) return null;
    return {
      text,
      sprite: sanitizeSpriteKey(rawItem.sprite),
    };
  };

  const normalizeBanterArray = (arr) => {
    if (!Array.isArray(arr)) return [];
    return arr
      .slice(0, 3)
      .map((scene) => {
        const opening = cleanLineCopy(scene?.opening);
        if (hasBannedOrMalformedText(opening, 165)) return null;

        const options = Array.isArray(scene?.options)
          ? scene.options
              .slice(0, 3)
              .map((opt) => {
                const label = cleanLineCopy(opt?.label);
                const reply = cleanLineCopy(opt?.reply);
                if (hasBannedOrMalformedText(label, 52) || hasBannedOrMalformedText(reply, 165)) {
                  return null;
                }
                return {
                  label,
                  reply,
                  replySprite: sanitizeSpriteKey(opt?.replySprite),
                };
              })
              .filter(Boolean)
          : [];

        if (options.length < 2) return null;
        return {
          opening,
          openingSprite: sanitizeSpriteKey(scene?.openingSprite),
          options,
        };
      })
      .filter(Boolean);
  };

  return {
    present: normalizeReactionArray(obj.present, 3),
    absentSafe: normalizeReactionArray(obj.absentSafe, 3),
    absentDanger: normalizeReactionArray(obj.absentDanger, 3),
    excuseCallout: normalizeReactionArray(obj.excuseCallout, 2),
    betOffer: normalizeReactionArray(obj.betOffer, 2),
    betWon: normalizeReactionArray(obj.betWon, 2),
    betLost: normalizeReactionArray(obj.betLost, 2),
    protectiveCheckin: normalizeReactionArray(obj.protectiveCheckin, 2),
    blush: normalizeReactionArray(obj.blush, 3),
    lateNight: normalizeReactionArray(obj.lateNight, 2),
    dailyDare: normalizeSingle(obj.dailyDare),
    dailySecret: normalizeSingle(obj.dailySecret),
    banter: normalizeBanterArray(obj.banter),
  };
}

function buildDailySystemInstruction(input) {
  const header = buildVoiceSystemHeader(
    input.companionId,
    input.firstName,
    input.bondLevel,
    input.companionMood
  );

  return `${header}

TODAY'S CAMPUS THEME:
- Theme ID: "${input.theme.id}" — ${input.theme.label}

ORIGINALITY & PERSONAL MEMORY RULES:
- Every line MUST sound written specifically for ${input.firstName} today—weave in their dangerSubject, safeSubject, todayFirstClass, yesterdaySummary, topExcuse, recentProfSyncMismatch, or rememberedFacts naturally when interesting (never like a spreadsheet).
- Do NOT repeat or lightly reword anything from recentOpenings or avoidRepeatingThemes.
- Banter option labels: Short and cheeky (2-5 words, under 44 chars).

SPRITES & SCHEMA:
- Use ONLY sprite keys from: ${VALID_MASCOT_SPRITE_KEYS.join(', ')}.
- Return STRICT JSON containing: present (3), absentSafe (2), absentDanger (2), excuseCallout (2), betOffer (2), betWon (2), betLost (2), protectiveCheckin (2), blush (2), lateNight (2), dailyDare (1), dailySecret (1), and banter (2 distinct 2-turn scenes with 2 options each).`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  try {
    const apiKey = String(process.env.GEMINI_API_KEY || '')
      .trim()
      .replace(/^["']|["']$/g, '');
    if (!apiKey || apiKey === 'undefined' || apiKey.includes('your_')) {
      return res.status(200).json({ ok: false, pack: null });
    }

    const input = sanitizeMascotDailyInput(req.body);
    const systemInstruction = buildDailySystemInstruction(input);

    const contextSummary = {
      companionId: input.companionId,
      friendlyName: input.firstName,
      bondLevel: input.bondLevel,
      companionMood: input.companionMood,
      streak: input.streak,
      dayOfWeek: input.dayOfWeek,
      theme: input.theme,
      todayFirstClass: input.todayFirstClass,
      dangerSubject: input.dangerSubject,
      safeSubject: input.safeSubject,
      recentProfSyncMismatch: input.recentProfSyncMismatch,
      memorySummary: input.memorySummary,
      avoidRepeatingThemes: input.recentLines,
      recentOpenings: input.recentOpenings,
    };

    const geminiResult = await callGeminiWithFailover({
      apiKey,
      modelChain: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-3.8-flash'],
      maxAttempts: 2,
      disableFinalRetry: true,
      silentLogs: true,
      systemInstruction,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Generate today's personalized companion pack JSON matching the voice examples above:\n${JSON.stringify(
                contextSummary
              )}`,
            },
          ],
        },
      ],
      maxOutputTokens: 1200,
      temperature: 0.95,
      responseSchema: MASCOT_DAILY_RESPONSE_SCHEMA,
      timeoutMs: 6500,
      failoverDelayMs: 120,
      finalRetryDelayMs: 0,
      logTag: 'mascot-daily',
    });

    if (!geminiResult?.ok) {
      return res.status(200).json({ ok: false, pack: null });
    }

    const rawText =
      geminiResult.data?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || '')
        .join('\n') || '';

    const parsed = safeParseGeminiJson(rawText);
    const sanitizedPack = sanitizeMascotPackOutput(parsed);
    const validCount = countValidPackItems(sanitizedPack);

    if (validCount < 4) {
      return res.status(200).json({ ok: false, pack: null });
    }

    return res.status(200).json({
      ok: true,
      pack: sanitizedPack,
      meta: {
        companionId: input.companionId,
        themeId: input.theme.id,
        modelUsed: geminiResult.modelUsed,
        validItems: validCount,
        generatedAt: new Date().toISOString(),
      },
    });
  } catch {
    return res.status(200).json({ ok: false, pack: null });
  }
}
