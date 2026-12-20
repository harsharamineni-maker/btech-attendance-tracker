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
  },
  required: ['reply', 'sprite'],
};

export function sanitizeChatInput(body = {}) {
  const safeBody = body && typeof body === 'object' ? body : {};
  const companionId = safeBody.companionId === 'boy' ? 'boy' : 'girl';
  const firstName = sanitizeShortText(safeBody.firstName, 24, 'troublemaker');
  const bondLevel = clampNumber(safeBody.bondLevel, 1, 9, 1);
  const userMessage = sanitizeShortText(safeBody.userMessage, 180, '');

  const history = Array.isArray(safeBody.history)
    ? safeBody.history
        .slice(-4)
        .map((turn) => {
          if (!turn || typeof turn !== 'object') return null;
          const role = turn.role === 'companion' ? 'companion' : 'user';
          const text = sanitizeShortText(turn.text, 160, '');
          if (!text) return null;
          return { role, text };
        })
        .filter(Boolean)
    : [];

  const att = safeBody.attendanceContext && typeof safeBody.attendanceContext === 'object'
    ? {
        streak: clampNumber(safeBody.attendanceContext.streak, 0, 365, 0),
        todayDone: clampNumber(safeBody.attendanceContext.todayDone, 0, 20, 0),
        todayTotal: clampNumber(safeBody.attendanceContext.todayTotal, 0, 20, 0),
        dangerCount: clampNumber(safeBody.attendanceContext.dangerCount, 0, 20, 0),
        lowestSubject: safeBody.attendanceContext.lowestSubject
          ? {
              code: sanitizeShortText(safeBody.attendanceContext.lowestSubject.code, 20, ''),
              pct: clampNumber(safeBody.attendanceContext.lowestSubject.pct, 0, 100, 75),
            }
          : null,
      }
    : null;

  const memorySummary = sanitizeMemorySummary(safeBody.memorySummary);

  return {
    companionId,
    firstName,
    bondLevel,
    userMessage,
    history,
    attendanceContext: att,
    memorySummary,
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

    const header = buildVoiceSystemHeader(input.companionId, input.firstName, input.bondLevel);
    const systemInstruction = `${header}

QUICK CHAT SAFETY & CONVERSATION RULES:
- Respond directly to the student's message in character (1-2 punchy sentences max, <= 175 chars).
- Keep banter playful, bold, cheeky, and sweet—NEVER NSFW/explicit, NEVER break character to mention being an AI or model.
- Use attendanceContext and memorySummary only when relevant to their question (e.g. if they ask whether to bunk or roast their stats).
- Return STRICT JSON { "reply": "...", "sprite": "<valid_sprite>" } using ONLY sprites from: ${VALID_MASCOT_SPRITE_KEYS.join(', ')}.`;

    const payload = {
      userMessage: input.userMessage,
      history: input.history,
      attendanceContext: input.attendanceContext,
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
              text: `Reply in character to this student's quick chat message:\n${JSON.stringify(
                payload
              )}`,
            },
          ],
        },
      ],
      maxOutputTokens: 280,
      temperature: 0.95,
      responseSchema: MASCOT_CHAT_RESPONSE_SCHEMA,
      timeoutMs: 5000,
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
    const reply = cleanLineCopy(parsed?.reply);
    if (hasBannedOrMalformedText(reply, 180)) {
      return res.status(200).json({ ok: false });
    }

    return res.status(200).json({
      ok: true,
      reply,
      sprite: sanitizeSpriteKey(parsed?.sprite),
    });
  } catch {
    return res.status(200).json({ ok: false });
  }
}
