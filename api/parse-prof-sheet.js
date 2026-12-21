/**
 * api/parse-prof-sheet.js
 *
 * Hardened Vercel Serverless Function for WhatsApp Prof Sheet Sync fallback.
 * Accepts either:
 *   - { mode: "text_snippet", textSnippet, fileName, enrollmentNumber, shortRoll, studentName }
 *   - { mode: "media", mimeType, base64Data, fileName, enrollmentNumber, shortRoll, studentName }
 *
 * Privacy & Resilience:
 *   - Never stores uploaded files or classmate rows anywhere.
 *   - Enforces POST-only, MIME whitelist, 4 MB cap, strict timeout, max 2 attempts.
 *   - Always returns HTTP 200 { ok: false, reason: ... } on upstream error / no match / invalid JSON.
 */
import {
  buildDocumentUserParts,
  callGeminiWithFailover,
  safeParseGeminiJson,
} from './_geminiClient.js';

const ALLOWED_MEDIA_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const MAX_MEDIA_BYTES = 4 * 1024 * 1024;
const MAX_SNIPPET_CHARS = 12000;
const FALLBACK_REASON =
  'Could not read your row automatically — enter the counts manually below.';

const PROF_SHEET_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    matched: { type: 'BOOLEAN' },
    candidates: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          matchedRoll: { type: 'STRING' },
          matchedName: { type: 'STRING' },
          attended: { type: 'INTEGER' },
          held: { type: 'INTEGER' },
        },
        required: ['matchedRoll', 'matchedName', 'attended', 'held'],
      },
    },
    asOfDate: { type: 'STRING', nullable: true },
    extractedDates: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    detectedSubjectText: { type: 'STRING', nullable: true },
    confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
    note: { type: 'STRING', nullable: true },
  },
  required: ['matched', 'candidates', 'extractedDates', 'confidence'],
};

function sanitizeShort(val, maxLen = 40) {
  return String(val ?? '')
    .replace(/[\r\n\t\u0000-\u001F\u007F]/g, ' ')
    .replace(/[`${}<>\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function estimateBase64Bytes(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  if (!clean) return 0;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

function isValidIsoDate(val) {
  if (!val || typeof val !== 'string') return false;
  const m = val.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const mo = Number(m[2]);
  const d = Number(m[3]);
  return mo >= 1 && mo <= 12 && d >= 1 && d <= 31;
}

export function validateProfSheetOutput(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const rawCandidates = Array.isArray(obj.candidates) ? obj.candidates : [];

  const validCandidates = rawCandidates
    .slice(0, 5)
    .map((c) => {
      const matchedRoll = sanitizeShort(c?.matchedRoll, 32);
      const matchedName = sanitizeShort(c?.matchedName, 80);
      const attended = Math.round(Number(c?.attended));
      const held = Math.round(Number(c?.held));
      if (!matchedRoll) return null;
      if (!Number.isFinite(attended) || !Number.isFinite(held)) return null;
      if (attended < 0 || held < 0 || attended > held || held > 500) return null;
      return {
        matchedRoll,
        matchedName,
        attended,
        held,
      };
    })
    .filter(Boolean);

  if (!obj.matched || validCandidates.length === 0) {
    return {
      ok: false,
      matched: false,
      candidates: [],
      reason: sanitizeShort(obj.note, 140) || FALLBACK_REASON,
    };
  }

  const extractedDates = Array.isArray(obj.extractedDates)
    ? [...new Set(obj.extractedDates.map((d) => String(d || '').trim()).filter(isValidIsoDate))].sort()
    : [];

  const asOfDate = isValidIsoDate(obj.asOfDate)
    ? String(obj.asOfDate).trim()
    : extractedDates.length > 0
    ? extractedDates[extractedDates.length - 1]
    : null;

  const confidence = ['high', 'medium', 'low'].includes(obj.confidence)
    ? obj.confidence
    : validCandidates.length > 1
    ? 'medium'
    : 'high';

  return {
    ok: true,
    matched: true,
    candidates: validCandidates,
    asOfDate,
    extractedDates,
    detectedSubjectText: sanitizeShort(obj.detectedSubjectText, 80) || '',
    confidence,
    note: sanitizeShort(obj.note, 160) || '',
  };
}

function buildSystemInstruction({ enrollmentNumber, shortRoll, studentName }) {
  return `You extract ONE student's official attendance row from a professor's college attendance sheet.

TARGET STUDENT:
- Full Enrollment Number: "${enrollmentNumber || 'N/A'}"
- Branch-wise 3-Digit Roll Suffix (if sheet omits branch prefix): "${shortRoll || 'N/A'}" (or unpadded numeric form)
- Profile Name (cross-check hint only — always copy name directly from the row!): "${studentName || 'N/A'}"

STRICT MATCHING & ANTI-ROW-DRIFT RULES:
1. Prefer EXACT match on the full enrollment number (e.g., BT26CSE061) ignoring case/spaces/hyphens.
2. Only if full enrollment does not appear on the sheet, match the exact 3-digit or unpadded short roll ONLY inside the Roll/Enrollment/ID column (NEVER match substrings like "161" or "0610", dates, or counts).
3. If MULTIPLE rows match the short 3-digit roll (e.g., CSE061 and ECE061 both printed as 061), return ALL matching rows (up to 5) in "candidates" so the student picks theirs.
4. For EVERY candidate row, you MUST read "matchedRoll", "matchedName", "attended", and "held" from the EXACT SAME horizontal table row so there is zero row drift.
5. Prefer explicit "Total Attended" / "Total Held" summary columns when present. Otherwise count date cells: P / PR / 1 / Present / checkmark -> attended; A / AB / 0 / Absent / X -> absent; ignore blank / - / Holiday / Cancelled.
6. Ensure 0 <= attended <= held. Never invent counts. If you cannot confidently locate the target row or valid counts, return matched: false and candidates: [].
7. Extract all class dates found in the column headers as "YYYY-MM-DD" strings into "extractedDates", set "asOfDate" to the latest date found (or null if none), and set "detectedSubjectText" to any course code/title found in the header/title.`;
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
      return res.status(200).json({ ok: false, reason: FALLBACK_REASON });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const mode = body.mode === 'text_snippet' ? 'text_snippet' : body.mode === 'media' ? 'media' : '';
    const enrollmentNumber = sanitizeShort(body.enrollmentNumber, 32).toUpperCase();
    const shortRoll = sanitizeShort(body.shortRoll, 8);
    const studentName = sanitizeShort(body.studentName, 64);
    const fileName = sanitizeShort(body.fileName, 120);

    if (!mode || (!enrollmentNumber && !shortRoll)) {
      return res.status(200).json({
        ok: false,
        reason: 'Please enter your VNIT Enrollment Number first.',
      });
    }

    const systemInstruction = buildSystemInstruction({
      enrollmentNumber,
      shortRoll,
      studentName,
    });

    let userParts = [];
    let isNativePdf = false;

    if (mode === 'text_snippet') {
      const snippet = String(body.textSnippet || '').slice(0, MAX_SNIPPET_CHARS).trim();
      if (!snippet) {
        return res.status(200).json({ ok: false, reason: FALLBACK_REASON });
      }
      userParts = buildDocumentUserParts({
        textPrompt: `File name: ${fileName || 'attendance.pdf'}\n\nPre-filtered table header + candidate rows:\n${snippet}`,
      });
    } else {
      const mimeType = String(body.mimeType || '').trim().toLowerCase();
      if (!ALLOWED_MEDIA_MIMES.has(mimeType)) {
        return res.status(200).json({
          ok: false,
          reason: 'Unsupported file format. Use PDF, JPG, PNG, or WEBP.',
        });
      }
      const rawBase64 = String(body.base64Data || '').replace(/^data:[^;]+;base64,/, '');
      const byteSize = estimateBase64Bytes(rawBase64);
      if (!rawBase64 || byteSize > MAX_MEDIA_BYTES) {
        return res.status(200).json({
          ok: false,
          reason: 'File exceeds the 4 MB upload limit — please crop or compress it, or enter counts manually.',
        });
      }
      isNativePdf = mimeType === 'application/pdf';
      userParts = buildDocumentUserParts({
        inlineData: { mimeType, data: rawBase64 },
        textPrompt: `File name: ${fileName || 'sheet'}\nLocate the target student row and return strict JSON.`,
      });
    }

    const geminiResult = await callGeminiWithFailover({
      apiKey,
      modelChain: ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-4-hydrogen'],
      maxAttempts: 2,
      disableFinalRetry: true,
      silentLogs: true,
      isNativePdf,
      timeoutMs: isNativePdf ? 14000 : 10000,
      failoverDelayMs: 200,
      finalRetryDelayMs: 0,
      maxOutputTokens: 1200,
      responseSchema: PROF_SHEET_RESPONSE_SCHEMA,
      systemInstruction,
      contents: [{ role: 'user', parts: userParts }],
      logTag: 'parse-prof-sheet',
    });

    if (!geminiResult?.ok) {
      return res.status(200).json({ ok: false, reason: FALLBACK_REASON });
    }

    const rawText =
      geminiResult.data?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || '')
        .join('\n') || '';
    const parsed = safeParseGeminiJson(rawText);
    const validated = validateProfSheetOutput(parsed);
    return res.status(200).json(validated);
  } catch {
    return res.status(200).json({ ok: false, reason: FALLBACK_REASON });
  }
}
