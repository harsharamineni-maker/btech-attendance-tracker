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

const MASCOT_DAILY_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    present: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          text: { type: 'STRING' },
          sprite: { type: 'STRING', enum: VALID_MASCOT_SPRITE_KEYS },
        },
        required: ['text', 'sprite'],
      },
    },
    absentSafe: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          text: { type: 'STRING' },
          sprite: { type: 'STRING', enum: VALID_MASCOT_SPRITE_KEYS },
        },
        required: ['text', 'sprite'],
      },
    },
    absentDanger: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          text: { type: 'STRING' },
          sprite: { type: 'STRING', enum: VALID_MASCOT_SPRITE_KEYS },
        },
        required: ['text', 'sprite'],
      },
    },
    blush: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          text: { type: 'STRING' },
          sprite: { type: 'STRING', enum: VALID_MASCOT_SPRITE_KEYS },
        },
        required: ['text', 'sprite'],
      },
    },
    lateNight: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          text: { type: 'STRING' },
          sprite: { type: 'STRING', enum: VALID_MASCOT_SPRITE_KEYS },
        },
        required: ['text', 'sprite'],
      },
    },
    dailyDare: {
      type: 'OBJECT',
      properties: {
        text: { type: 'STRING' },
        sprite: { type: 'STRING', enum: VALID_MASCOT_SPRITE_KEYS },
      },
      required: ['text', 'sprite'],
    },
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

function sanitizeSubjectInfo(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = sanitizeShortText(raw.name, 24, '');
  if (!name) return null;
  const pct = clampNumber(raw.pct, 0, 100, 75);
  return { name, pct };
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
  const firstName = sanitizeShortText(safeBody.firstName, 24, 'troublemaker');
  const bondLevel = clampNumber(safeBody.bondLevel, 1, 9, 1);
  const streak = clampNumber(safeBody.streak, 0, 365, 0);
  const dayOfWeek = sanitizeShortText(safeBody.dayOfWeek, 16, 'Today');
  const dangerSubject = sanitizeSubjectInfo(safeBody.dangerSubject);
  const safeSubject = sanitizeSubjectInfo(safeBody.safeSubject);
  const memorySummary = sanitizeMemorySummary(safeBody.memorySummary);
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
    streak,
    dayOfWeek,
    dangerSubject,
    safeSubject,
    memorySummary,
    theme,
    recentLines,
    recentOpenings,
  };
}

export function countValidPackItems(pack) {
  if (!pack || typeof pack !== 'object') return 0;
  let total = 0;
  ['present', 'absentSafe', 'absentDanger', 'blush', 'lateNight'].forEach((k) => {
    if (Array.isArray(pack[k])) total += pack[k].length;
  });
  if (pack.dailyDare?.text) total += 1;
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
        if (hasBannedOrMalformedText(cleaned, 160)) return null;
        return {
          text: cleaned,
          sprite: sanitizeSpriteKey(item?.sprite),
        };
      })
      .filter(Boolean);
  };

  const normalizeDare = (rawDare) => {
    if (!rawDare || typeof rawDare !== 'object') return null;
    const text = cleanLineCopy(rawDare.text);
    if (hasBannedOrMalformedText(text, 160)) return null;
    return {
      text,
      sprite: sanitizeSpriteKey(rawDare.sprite),
    };
  };

  const normalizeBanterArray = (arr) => {
    if (!Array.isArray(arr)) return [];
    return arr
      .slice(0, 3)
      .map((scene) => {
        const opening = cleanLineCopy(scene?.opening);
        if (hasBannedOrMalformedText(opening, 160)) return null;

        const options = Array.isArray(scene?.options)
          ? scene.options
              .slice(0, 3)
              .map((opt) => {
                const label = cleanLineCopy(opt?.label);
                const reply = cleanLineCopy(opt?.reply);
                if (hasBannedOrMalformedText(label, 52) || hasBannedOrMalformedText(reply, 160)) {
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
    blush: normalizeReactionArray(obj.blush, 3),
    lateNight: normalizeReactionArray(obj.lateNight, 2),
    dailyDare: normalizeDare(obj.dailyDare),
    banter: normalizeBanterArray(obj.banter),
  };
}

function buildDailySystemInstruction(input) {
  const header = buildVoiceSystemHeader(input.companionId, input.firstName, input.bondLevel);

  return `${header}

TODAY'S CAMPUS THEME (build the pack's mood and callbacks naturally around this angle):
- Theme ID: "${input.theme.id}" — ${input.theme.label}

ORIGINALITY & MEMORY RULES:
- Every reaction and banter scene MUST be 100% original—do NOT repeat or lightly reword anything from recentOpenings or avoidRepeatingThemes.
- Use memorySummary naturally when interesting (e.g. playfully call out their mostBunkedSubject, savedFromDanger comeback wins, or daysAway if >= 3)—never read stats aloud like a spreadsheet.
- Banter Option Labels: Short and cheeky (2-5 words, under 44 chars).

SPRITES & SCHEMA:
- Use ONLY sprite keys from: ${VALID_MASCOT_SPRITE_KEYS.join(', ')}.
- Return STRICT JSON matching the schema: present (3 items), absentSafe (3 items), absentDanger (3 items), blush (3 items), lateNight (2 items), dailyDare (1 punchy 1-line campus challenge), and banter (3 distinct 2-turn scenes with 2 options each).`;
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
      firstName: input.firstName,
      bondLevel: input.bondLevel,
      streak: input.streak,
      dayOfWeek: input.dayOfWeek,
      theme: input.theme,
      dangerSubject: input.dangerSubject,
      safeSubject: input.safeSubject,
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
              text: `Generate today's themed fresh companion pack JSON matching the voice examples above:\n${JSON.stringify(
                contextSummary
              )}`,
            },
          ],
        },
      ],
      maxOutputTokens: 950,
      temperature: 0.95,
      responseSchema: MASCOT_DAILY_RESPONSE_SCHEMA,
      timeoutMs: 6000,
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
