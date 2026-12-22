import {
  buildDocumentUserParts,
  callGeminiWithFailover,
  safeParseGeminiJson,
} from './_geminiClient.js';
import {
  expandCompoundBatchEntries,
  normalizeBatchTokens,
  normalizeCollegeTime24h,
  reconcileAndDedupeEntries,
  VALID_DAYS,
  VALID_FORMATS,
  VALID_TYPES,
  validateAndSanitizeTimetable,
} from './_scheduleValidator.js';

export const maxDuration = 120;
export const config = { maxDuration: 120 };

export {
  expandCompoundBatchEntries,
  normalizeBatchTokens,
  normalizeCollegeTime24h,
  reconcileAndDedupeEntries,
};

export function reconcileTimetableOutput(raw, opts = {}) {
  return validateAndSanitizeTimetable(raw, opts);
}

const DEFAULT_MAX_PAYLOAD_BYTES = 4.5 * 1024 * 1024;
const LARGE_MAX_PAYLOAD_BYTES = 12 * 1024 * 1024;

function getMaxPayloadBytes() {
  return process.env.VERCEL_LARGE_BODY === 'true'
    ? LARGE_MAX_PAYLOAD_BYTES
    : DEFAULT_MAX_PAYLOAD_BYTES;
}

export const TIMETABLE_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    detectedFormat: {
      type: 'STRING',
      enum: VALID_FORMATS,
    },
    semesterStart: { type: 'STRING', nullable: true },
    semesterEnd: { type: 'STRING', nullable: true },
    lunchWindow: {
      type: 'OBJECT',
      nullable: true,
      properties: {
        startTime: { type: 'STRING' },
        endTime: { type: 'STRING' },
      },
      required: ['startTime', 'endTime'],
    },
    detectedBatchesOrSections: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    subjects: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          code: { type: 'STRING' },
          name: { type: 'STRING' },
          type: { type: 'STRING', enum: VALID_TYPES },
          weight: { type: 'INTEGER' },
          examSlot: { type: 'STRING', nullable: true },
        },
        required: ['code', 'name', 'type', 'weight'],
      },
    },
    courseCatalog: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          code: { type: 'STRING' },
          fullName: { type: 'STRING' },
          examSlot: { type: 'STRING', nullable: true },
        },
        required: ['code', 'fullName'],
      },
    },
    expectedManifest: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          code: { type: 'STRING' },
          name: { type: 'STRING' },
          type: { type: 'STRING', enum: VALID_TYPES },
          batches: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
        },
        required: ['code', 'name', 'type', 'batches'],
      },
    },
    entries: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          day: { type: 'STRING', enum: VALID_DAYS },
          startTime: { type: 'STRING' },
          endTime: { type: 'STRING' },
          subjectCode: { type: 'STRING' },
          subjectName: { type: 'STRING' },
          type: { type: 'STRING', enum: VALID_TYPES },
          weight: { type: 'INTEGER' },
          batches: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          room: { type: 'STRING', nullable: true },
          confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
          reason: { type: 'STRING', nullable: true },
        },
        required: ['day', 'startTime', 'endTime', 'subjectCode', 'subjectName', 'type', 'weight', 'batches'],
      },
    },
    warnings: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: ['detectedFormat', 'subjects', 'entries', 'warnings'],
};

const TIMETABLE_SYSTEM_PROMPT = `You are a precision B.Tech / university timetable extraction engine parsing text schedules, coordinate-aligned PDFs, native PDFs, and timetable screenshots.
Return ONLY valid RFC 8259 JSON matching the schema.

CRITICAL RULES:
1. Section Isolation:
   - If a target section is requested (e.g., "CSE (R1)", "Sec A"), extract classes ONLY for that section (matching case-insensitively and ignoring minor spacing or parentheses like "CSE(R1)" vs "CSE (R1)").
   - If the document contains only a single section or personal schedule, extract all classes.
   - Always list all sections/batches visible in detectedBatchesOrSections[].
2. Preserve All Batches Within the Target Section:
   - Common Lectures apply to the entire section -> batches: [], type: "Lecture", weight: 1.
   - Practicals / Labs -> type: "Lab", weight: 2 (or 3 if 3h duration >= 150 min), batches: ["P1"] or ["P1", "P2"] etc. Never drop P1/P2/P3/P4 or T1/T2/T3/T4 batches in the target section row so users can switch batches live in the UI.
   - Tutorials -> type: "Tutorial", weight: 1 (or 2 if >= 90 min), batches: ["T1"] etc.
3. Positional Slash Splitting:
   - If a cell pairs multiple codes with batches, e.g. "CSLA103 / ECLA101" with "P1 / P2", emit TWO separate Lab entries: CSLA103 with batches: ["P1"] and ECLA101 with batches: ["P2"]. Same for T1 / T2 tutorials.
   - If a cell has ONE course over multiple batches, e.g. "SAA102" with "P1 / P2", emit ONE entry with batches: ["P1", "P2"].
4. Exact Course Names & Reference Tables:
   - Cross-reference any Course Title / Theory Catalog / Exam Slot / Practical-Tutorial Allocation lists anywhere in the document to populate courseCatalog[] ([{ code, fullName, examSlot }]) and expectedManifest[] ([{ code, name, type, batches }]).
   - Use full descriptive names for subjectName and subjects[].name whenever present in the document.
5. 24-Hour Times, Lunch & Edge Columns:
   - Convert ALL times strictly to 24-hour "HH:MM" (college afternoon hours 1:00–7:55 become 13:00–19:55).
   - Never invent classes during LUNCH (if a LUNCH window exists, put it in lunchWindow: { startTime, endTime }).
   - Never skip rightmost columns or evening tutorials (e.g., 17:00–17:55 Slot 9).
   - Never merge or drop a same-day Lecture + Tutorial of the same course code — emit them as two separate entries at their respective times.
   - If a 2-hour Lab (e.g. 10:00–11:55) spans two hourly column headers, emit it ONCE with startTime "10:00", endTime "11:55", weight: 2 — NEVER emit a duplicate continuation at 11:00.`;

const TIMETABLE_REPAIR_PROMPT = `You are a precision timetable verification & self-repair engine.
A first extraction pass finished, and our deterministic validator flagged specific defects (for example, an expected Tutorial/Lab from the manifest missing from Mon–Sat, an empty weekday in a full grid, or a same-batch time collision).
Re-examine the attached timetable carefully (checking rightmost Slot 9 / 17:00–17:55 columns, pale-blue Tutorial cells, and split slash batches) and return ONLY valid RFC 8259 JSON containing corrected/missing entries in entries[], plus any updated subjects[], courseCatalog[], or warnings[]. Do NOT duplicate already-valid entries unless fixing a time/collision defect.`;

function sendJson(res, statusCode, payload) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(payload);
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
  return undefined;
}

async function readRequestBody(req) {
  const maxBytes = getMaxPayloadBytes();
  if (req.body && typeof req.body === 'object') {
    const approxBytes = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
    if (approxBytes > maxBytes) {
      const err = new Error('Timetable payload exceeds server limit.');
      err.statusCode = 413;
      throw err;
    }
    return req.body;
  }

  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
      const err = new Error('Timetable payload exceeds server limit.');
      err.statusCode = 413;
      throw err;
    }
    return JSON.parse(req.body);
  }

  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      const err = new Error('Timetable payload exceeds server limit.');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function resolveIncomingLanePayload(body = {}) {
  const requestedLane = String(body?.lane || '').trim();
  const fileName =
    typeof body?.fileName === 'string' ? body.fileName.trim().slice(0, 120) : '';

  if (requestedLane === 'native_pdf' || (typeof body?.pdfBase64 === 'string' && body.pdfBase64.trim())) {
    const cleanPdf = String(body.pdfBase64 || '')
      .replace(/^data:[^;]+;base64,/, '')
      .trim();
    if (!cleanPdf) return { error: 'Native PDF payload is missing pdfBase64.', status: 400 };
    return {
      laneUsed: 'native_pdf',
      fileName: fileName || 'timetable.pdf',
      inlineDataList: [{ mimeType: 'application/pdf', data: cleanPdf }],
      textContent: typeof body?.text === 'string' ? body.text.trim() : '',
    };
  }

  if (
    requestedLane === 'image' ||
    requestedLane === 'image_pages' ||
    typeof body?.imageBase64 === 'string' ||
    (Array.isArray(body?.pages) && body.pages.length > 0)
  ) {
    const pages = Array.isArray(body?.pages)
      ? body.pages
      : [
          {
            pageNumber: body?.pageNumber || 1,
            imageBase64: body?.imageBase64,
            mimeType: body?.mimeType || 'image/jpeg',
            extractedText: body?.extractedText || body?.text || '',
          },
        ];

    const inlineDataList = [];
    const textHints = [];
    for (const p of pages) {
      const cleanImg = String(p?.imageBase64 || '')
        .replace(/^data:[^;]+;base64,/, '')
        .trim();
      if (cleanImg) {
        inlineDataList.push({
          mimeType:
            typeof p?.mimeType === 'string' && p.mimeType.startsWith('image/')
              ? p.mimeType
              : 'image/jpeg',
          data: cleanImg,
        });
      }
      if (typeof p?.extractedText === 'string' && p.extractedText.trim()) {
        textHints.push(`--- PAGE ${p.pageNumber || 1} HINT ---\n${p.extractedText.trim().slice(0, 4000)}`);
      }
    }
    if (inlineDataList.length === 0) {
      return { error: 'Image payload is missing imageBase64.', status: 400 };
    }
    return {
      laneUsed: 'image',
      fileName: fileName || 'timetable-image.jpg',
      inlineDataList,
      textContent: textHints.join('\n\n'),
    };
  }

  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) {
    return { error: 'Timetable text is required.', code: 'EMPTY_TEXT', status: 400 };
  }
  return {
    laneUsed: 'text',
    fileName: fileName || 'Pasted Schedule Text',
    inlineDataList: [],
    textContent: text,
  };
}

function mergeTimetablePassWithRepair(pass1Raw, repairRaw) {
  if (!repairRaw || typeof repairRaw !== 'object') return pass1Raw;
  return {
    ...pass1Raw,
    subjects: [...(pass1Raw.subjects || []), ...(repairRaw.subjects || [])],
    courseCatalog: [...(pass1Raw.courseCatalog || []), ...(repairRaw.courseCatalog || [])],
    expectedManifest: [...(pass1Raw.expectedManifest || []), ...(repairRaw.expectedManifest || [])],
    entries: [...(pass1Raw.entries || []), ...(repairRaw.entries || [])],
    warnings: [...(pass1Raw.warnings || []), ...(repairRaw.warnings || [])],
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
  }

  const apiKey = (process.env.GEMINI_API_KEY || '')
    .trim()
    .replace(/^["']|["']$/g, '');
  if (!apiKey || apiKey === 'undefined' || apiKey.includes('your_')) {
    return sendJson(res, 503, {
      error: 'GEMINI_API_KEY is not configured on the server',
      code: 'MISSING_API_KEY',
    });
  }

  let body;
  try {
    body = await readRequestBody(req);
  } catch (err) {
    return sendJson(res, err?.statusCode || 400, {
      error: err?.message || 'Invalid JSON request payload.',
    });
  }

  const resolved = resolveIncomingLanePayload(body);
  if (resolved.error) {
    return sendJson(res, resolved.status || 400, {
      error: resolved.error,
      code: resolved.code || 'INVALID_INPUT',
    });
  }

  const section =
    typeof body?.section === 'string'
      ? body.section.trim().slice(0, 60)
      : typeof body?.studentFilter === 'string'
      ? body.studentFilter.trim().slice(0, 60)
      : '';
  const practicalBatch =
    typeof body?.practicalBatch === 'string' ? body.practicalBatch.trim().slice(0, 40) : '';
  const tutorialBatch =
    typeof body?.tutorialBatch === 'string' ? body.tutorialBatch.trim().slice(0, 40) : '';

  const textPrompt = [
    `Source File: ${resolved.fileName} (Lane: ${resolved.laneUsed})`,
    section
      ? `Target Section Filter: "${section}" (Extract classes ONLY for this section; match ignoring minor spaces/parens like CSE (R1) vs CSE(R1). Still include ALL P1/P2/T1/T2 batches in that section tagged in batches[].)`
      : 'Target Section Filter: None (Extract all classes cleanly; tag any P/T batches in batches[].)',
    practicalBatch || tutorialBatch
      ? `Student Batch Preferences: Practical=${practicalBatch || 'All'}, Tutorial=${tutorialBatch || 'All'} (Still emit every batch found in the target section so live UI switching works.)`
      : null,
    resolved.textContent
      ? `\n--- TIMETABLE TEXT ---\n${resolved.textContent}`
      : '\nRead all days, time columns, courses, course catalog tables, and P/T batch assignments directly from the attached document.',
  ]
    .filter((line) => line !== null)
    .join('\n');

  const userParts = buildDocumentUserParts({
    inlineDataList: resolved.inlineDataList,
    textPrompt,
  });

  try {
    const result = await callGeminiWithFailover({
      apiKey,
      systemInstruction: TIMETABLE_SYSTEM_PROMPT,
      contents: [{ role: 'user', parts: userParts }],
      maxOutputTokens: 16384,
      responseSchema: TIMETABLE_RESPONSE_SCHEMA,
      isNativePdf: resolved.laneUsed === 'native_pdf',
      logTag: 'parse-timetable',
    });

    if (!result.ok) {
      let geminiErrorMessage = result.message || `Gemini API error (${result.status})`;
      if (result.status === 400 || result.status === 401 || result.status === 403) {
        const looksValid = apiKey.startsWith('AIza') && apiKey.length >= 30;
        console.error(
          `[parse-timetable] Auth/request error (${result.status}): keyLength=${apiKey.length}, startsWithAIza=${apiKey.startsWith('AIza')}`
        );
        const keyHint = looksValid
          ? 'The configured GEMINI_API_KEY was rejected or revoked by Google (or lacks Generative Language API access).'
          : `The configured GEMINI_API_KEY looks malformed (length=${apiKey.length}, expected an "AIza..." Google AI Studio key without quotes/whitespace).`;
        geminiErrorMessage = `${keyHint} (${geminiErrorMessage})`;
      } else {
        console.error(`[parse-timetable] Upstream ${result.status}: ${geminiErrorMessage}`);
      }
      const statusOut = result.status >= 400 && result.status < 600 ? result.status : 502;
      return sendJson(res, statusOut, {
        error: geminiErrorMessage,
        code: 'GEMINI_API_ERROR',
        status: result.status,
      });
    }

    const rawText = result.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!rawText) {
      return sendJson(res, 502, {
        error: 'Gemini returned an empty timetable response.',
        code: 'GEMINI_API_ERROR',
        status: 502,
      });
    }

    let parsedPass = safeParseGeminiJson(rawText);
    let sanitized = validateAndSanitizeTimetable(parsedPass, {
      practicalBatch,
      tutorialBatch,
    });
    let repaired = false;
    let modelUsed = result.modelUsed;

    // Layer 3C — Targeted 1-Shot Self-Repair Loop (max 1 extra call, ONLY if defects > 0)
    if (sanitized.defects.length > 0 && !body?.skipRepair) {
      const repairPrompt = [
        `Target Section: "${section || 'ALL'}"`,
        `Defects detected in Pass 1:\n${sanitized.defects
          .map((d, i) => `${i + 1}. ${d.message}`)
          .join('\n')}`,
        `Pass 1 entries summary (${sanitized.entries.length} total):\n${JSON.stringify(
          sanitized.entries.map((e) => ({
            day: e.day,
            startTime: e.startTime,
            endTime: e.endTime,
            code: e.subjectCode,
            type: e.type,
            batches: e.batches,
          }))
        )}`,
        resolved.textContent ? `\n--- TIMETABLE TEXT ---\n${resolved.textContent}` : null,
        '\nReturn ONLY valid JSON with the missing or corrected entries[] and updated subjects/courseCatalog.',
      ]
        .filter(Boolean)
        .join('\n\n');

      try {
        const repairRes = await callGeminiWithFailover({
          apiKey,
          systemInstruction: TIMETABLE_REPAIR_PROMPT,
          contents: [
            {
              role: 'user',
              parts: buildDocumentUserParts({
                inlineDataList: resolved.inlineDataList,
                textPrompt: repairPrompt,
              }),
            },
          ],
          maxOutputTokens: 16384,
          responseSchema: TIMETABLE_RESPONSE_SCHEMA,
          preferModel: 'gemini-4-hydrogen',
          isNativePdf: resolved.laneUsed === 'native_pdf',
          logTag: 'parse-timetable-repair',
        });

        if (repairRes.ok) {
          const repairTxt = repairRes.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (repairTxt) {
            const repairParsed = safeParseGeminiJson(repairTxt);
            parsedPass = mergeTimetablePassWithRepair(parsedPass, repairParsed);
            sanitized = validateAndSanitizeTimetable(parsedPass, {
              practicalBatch,
              tutorialBatch,
            });
            repaired = true;
            modelUsed = `${result.modelUsed} → ${repairRes.modelUsed}`;
          }
        }
      } catch (repairErr) {
        console.warn('[parse-timetable] Self-repair skipped:', repairErr?.message || repairErr);
      }
    }

    const { defects, autoFixes, passedChecks, ...cleanPayload } = sanitized;

    return sendJson(res, 200, {
      modelUsed,
      laneUsed: resolved.laneUsed,
      ...cleanPayload,
      verification: {
        passedChecks,
        autoFixes,
        warnings: cleanPayload.warnings,
        defects,
        repaired,
        laneUsed: resolved.laneUsed,
        modelUsed,
      },
    });
  } catch (err) {
    console.error('[parse-timetable] Exception:', err?.message || err);
    return sendJson(res, 502, {
      error: err?.message || 'Failed to parse Gemini timetable response.',
      code: 'GEMINI_API_ERROR',
      status: 502,
    });
  }
}
