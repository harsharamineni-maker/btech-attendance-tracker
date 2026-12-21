import {
  callGeminiWithFailover,
  safeParseGeminiJson,
} from './_geminiClient.js';
import {
  VALID_MASCOT_SPRITE_KEYS,
  buildVoiceSystemHeader,
  clampNumber,
  cleanLineCopy,
  hasBannedOrMalformedText,
  sanitizeMemorySummary,
  sanitizeShortText,
  sanitizeSpriteKey,
} from './_mascotVoice.js';

const MASCOT_CHAT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: { type: 'STRING' },
    sprite: { type: 'STRING', enum: VALID_MASCOT_SPRITE_KEYS },
    suggestedChips: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    newFact: {
      type: 'STRING',
      nullable: true,
    },
  },
  required: ['reply', 'sprite', 'suggestedChips'],
};

const VALID_MOODS = new Set([
  'protective',
  'missed_you',
  'sulky',
  'proud',
  'late_night_soft',
  'playful',
]);

export function sanitizeChatInput(body = {}) {
  const safeBody = body && typeof body === 'object' ? body : {};
  const companionId = safeBody.companionId === 'boy' ? 'boy' : 'girl';
  const firstName = sanitizeShortText(
    safeBody.friendlyName || safeBody.firstName,
    24,
    'troublemaker'
  );
  const bondLevel = clampNumber(safeBody.bondLevel, 1, 9, 1);
  const bondTitle = sanitizeShortText(safeBody.bondTitle, 36, '');
  const companionMood = VALID_MOODS.has(safeBody.companionMood)
    ? safeBody.companionMood
    : 'playful';
  const userMessage = sanitizeShortText(safeBody.userMessage, 180, '');

  const history = Array.isArray(safeBody.history)
    ? safeBody.history
        .slice(-6)
        .map((turn) => {
          if (!turn || typeof turn !== 'object') return null;
          const role = turn.role === 'companion' ? 'companion' : 'user';
          const text = sanitizeShortText(turn.text, 160, '');
          if (!text) return null;
          return { role, text };
        })
        .filter(Boolean)
    : [];

  const sanitizeSubj = (raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const code = sanitizeShortText(raw.code || raw.name, 20, '');
    if (!code) return null;
    return {
      code,
      pct: clampNumber(raw.pct, 0, 100, 75),
      mustAttendHours: clampNumber(raw.mustAttendHours, 0, 99, 0),
      safeSkipsHours: clampNumber(raw.safeSkipsHours, 0, 99, 0),
    };
  };

  const rawAtt = safeBody.attendanceContext && typeof safeBody.attendanceContext === 'object'
    ? safeBody.attendanceContext
    : null;

  const attendanceContext = rawAtt
    ? {
        streak: clampNumber(rawAtt.streak, 0, 365, 0),
        todayDone: clampNumber(rawAtt.todayDone, 0, 20, 0),
        todayTotal: clampNumber(rawAtt.todayTotal, 0, 20, 0),
        dangerCount: clampNumber(rawAtt.dangerCount, 0, 20, 0),
        lowestSubject: sanitizeSubj(rawAtt.lowestSubject),
      }
    : null;

  const todaySummary =
    safeBody.todaySummary && typeof safeBody.todaySummary === 'object'
      ? {
          done: clampNumber(safeBody.todaySummary.done, 0, 20, 0),
          total: clampNumber(safeBody.todaySummary.total, 0, 20, 0),
          left: clampNumber(safeBody.todaySummary.left, 0, 20, 0),
        }
      : null;

  const dangerSubject = sanitizeSubj(safeBody.dangerSubject || rawAtt?.lowestSubject);
  const safeSubject = sanitizeSubj(safeBody.safeSubject);

  const memorySummary = sanitizeMemorySummary({
    ...(safeBody.memorySummary && typeof safeBody.memorySummary === 'object'
      ? safeBody.memorySummary
      : {}),
    ...(safeBody.topExcuse ? { topExcuse: safeBody.topExcuse } : {}),
    ...(safeBody.yesterdaySummary ? { yesterdaySummary: safeBody.yesterdaySummary } : {}),
    ...(safeBody.activeBet ? { activeBet: safeBody.activeBet } : {}),
    ...(Array.isArray(safeBody.rememberedFacts)
      ? { rememberedFacts: safeBody.rememberedFacts }
      : {}),
  });

  const recentProfSyncMismatch =
    safeBody.recentProfSyncMismatch && typeof safeBody.recentProfSyncMismatch === 'object'
      ? {
          subject: sanitizeShortText(safeBody.recentProfSyncMismatch.subject, 20, ''),
          delta: clampNumber(safeBody.recentProfSyncMismatch.delta, -99, 99, 0),
          asOfDate: sanitizeShortText(safeBody.recentProfSyncMismatch.asOfDate, 12, ''),
        }
      : null;

  return {
    companionId,
    firstName,
    bondLevel,
    bondTitle,
    companionMood,
    userMessage,
    history,
    attendanceContext,
    todaySummary,
    dangerSubject,
    safeSubject,
    recentProfSyncMismatch,
    memorySummary,
  };
}

export function sanitizeChatResponseOutput(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const reply = cleanLineCopy(obj.reply);
  if (hasBannedOrMalformedText(reply, 180)) {
    return { ok: false };
  }

  const suggestedChips = Array.isArray(obj.suggestedChips)
    ? obj.suggestedChips
        .map((c) => cleanLineCopy(c))
        .filter((c) => c && c.length >= 3 && c.length <= 48 && !hasBannedOrMalformedText(c, 50))
        .slice(0, 2)
    : [];

  let newFact = null;
  if (typeof obj.newFact === 'string' && obj.newFact.trim() && obj.newFact.trim().toLowerCase() !== 'null') {
    const cleanedFact = sanitizeShortText(obj.newFact, 56, '');
    const wordCount = cleanedFact.split(/\s+/).filter(Boolean).length;
    if (wordCount >= 2 && wordCount <= 8 && !hasBannedOrMalformedText(cleanedFact, 58)) {
      newFact = cleanedFact;
    }
  }

  return {
    ok: true,
    reply,
    sprite: sanitizeSpriteKey(obj.sprite),
    suggestedChips,
    newFact,
  };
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
      return res.status(200).json({ ok: false });
    }

    const input = sanitizeChatInput(req.body);
    if (!input.userMessage) {
      return res.status(200).json({ ok: false });
    }

    const header = buildVoiceSystemHeader(
      input.companionId,
      input.firstName,
      input.bondLevel,
      input.companionMood
    );
    const systemInstruction = `${header}

MULTI-TURN QUICK CHAT RULES:
- Respond directly to the user's latest message while building naturally on history (don't reset the conversation).
- Keep reply to 1-2 punchy, charming WhatsApp-style sentences (<= 175 chars).
- Return 2 short tappable suggestedChips (3-6 words each) written from the user's POV so they can effortlessly tease back in 1 tap (e.g., "Only showing up for you", "You're cute when you pout", "Try and stop me").
- Set newFact ONLY if the user clearly revealed a durable personal preference or habit (3-6 words, e.g. "Hates 8 AM lectures", "Loves cold coffee"); otherwise set newFact to null.
- Use attendanceContext, yesterdaySummary, topExcuse, activeBet, recentProfSyncMismatch, and rememberedFacts ONLY when naturally relevant—never list stats robotically.
- Return STRICT JSON matching the schema with sprite strictly from: ${VALID_MASCOT_SPRITE_KEYS.join(', ')}.`;

    const payload = {
      userMessage: input.userMessage,
      history: input.history,
      bondTitle: input.bondTitle,
      companionMood: input.companionMood,
      todaySummary: input.todaySummary,
      dangerSubject: input.dangerSubject,
      safeSubject: input.safeSubject,
      attendanceContext: input.attendanceContext,
      recentProfSyncMismatch: input.recentProfSyncMismatch,
      memorySummary: input.memorySummary,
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
              text: `Continue this live conversation in character and return strict JSON:\n${JSON.stringify(
                payload
              )}`,
            },
          ],
        },
      ],
      maxOutputTokens: 340,
      temperature: 0.95,
      responseSchema: MASCOT_CHAT_RESPONSE_SCHEMA,
      timeoutMs: 4800,
      failoverDelayMs: 120,
      finalRetryDelayMs: 0,
      logTag: 'mascot-chat',
    });

    if (!geminiResult?.ok) {
      return res.status(200).json({ ok: false });
    }

    const rawText =
      geminiResult.data?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || '')
        .join('\n') || '';
    const parsed = safeParseGeminiJson(rawText);
    const result = sanitizeChatResponseOutput(parsed);
    if (!result.ok) {
      return res.status(200).json({ ok: false });
    }

    return res.status(200).json(result);
  } catch {
    return res.status(200).json({ ok: false });
  }
}
