const MAX_PAGES = 4;
const MAX_PAYLOAD_BYTES = 4 * 1024 * 1024; // ~4 MB Vercel serverless safety guard

const UNIVERSAL_TIMETABLE_SYSTEM_PROMPT = `You are a universal B.Tech / university academic timetable extraction engine with vision & layout understanding.
Read the attached college timetable page(s) (PDF renders or screenshots) and return ONLY a valid JSON object matching the exact schema below.

HANDLE ALL TIMETABLE FORMATS & MERGED SLASH-PAIRED CELLS:
1. DO NOT silently drop other batches in the target section row:
   - When a section row is requested (e.g. "CSE (R1)"), extract EVERY Lecture, Practical/Lab, and Tutorial cell in that entire section row and tag each entry with its exact "batches" array (e.g. ["P1"], ["P2"], ["P1", "P2"], ["T1"], or [] for common lectures shared by the whole section).
2. Merged 2-Slot Lab Cells (e.g. Slots 3 & 4, 10:00–11:55 AM, or 16:00–17:55):
   - Look closely for missing vertical borders between adjacent morning or afternoon columns (1+2 or 3+4).
   - Read BOTH lines inside colored or white merged cells carefully, even when split across two text colors or separated by "/" with spaces.
   - Set type = "Lab" and weight = 2 (or 4 for 4-slot labs, or Math.max(2, Math.round(durationMinutes / 60))).
3. Positional 1-to-1 Slash Mapping (CRITICAL):
   - If a cell at Mon 10:00-11:55 shows Line 1: "CSLA103 / ECLA101" and Line 2: "P1 / P2", you MUST emit TWO separate Lab entries at startTime: "10:00", endTime: "11:55", type: "Lab", weight: 2:
     * Entry 1: subjectCode: "CSLA103", batches: ["P1"]
     * Entry 2: subjectCode: "ECLA101", batches: ["P2"]
   - Apply the exact same 1-to-1 positional rule to slash-paired Tutorial cells (e.g. "CODE1 / CODE2" over "T1 / T2" -> CODE1 gets ["T1"], CODE2 gets ["T2"]).
4. Shared Multi-Batch Cells:
   - If a cell shows ONE course code over multiple batches (e.g. Line 1: "SAA102" or "SAA103", Line 2: "P1 / P2"), emit ONE entry with batches: ["P1", "P2"] so both P1 and P2 receive it.
5. Course Catalog / Index Pages (Reference-Only Pages):
   - When a chunk contains a Theory Course Title / Exam-Slot mapping table or Lab/Tutorial index with NO weekly schedule grid cells on these pages, populate courseCatalog[] cleanly and return entries: []. Never invent fake timetable slots.
6. Dash / Empty / Lunch Cells:
   - Ignore cells containing only "-", blank space, Lunch, Recess, Tea Break, Library, or disclaimer/footer notes.
7. Time Rules:
   - Convert all startTime and endTime values to 24-hour "HH:MM" format (e.g. "08:00", "10:00", "11:55", "14:00", "17:55"). Infer PM for afternoon hours like 1:00–5:55 when AM/PM is omitted.
   - Extract semesterStart and semesterEnd ("YYYY-MM-DD") if printed, else null.

REQUIRED JSON OUTPUT STRUCTURE (return ONLY valid JSON, no markdown):
{
  "detectedFormat": "grid" | "list" | "multi_column" | "slot_matrix" | "screenshot",
  "semesterStart": "YYYY-MM-DD" | null,
  "semesterEnd": "YYYY-MM-DD" | null,
  "detectedBatchesOrSections": ["string"],
  "subjects": [
    {
      "code": "string",
      "name": "string",
      "type": "Lecture" | "Tutorial" | "Lab",
      "weight": 1,
      "examSlot": "string" | null
    }
  ],
  "courseCatalog": [
    {
      "code": "string",
      "fullName": "string",
      "examSlot": "string" | null
    }
  ],
  "entries": [
    {
      "day": "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat",
      "startTime": "HH:MM",
      "endTime": "HH:MM",
      "subjectCode": "string",
      "subjectName": "string",
      "type": "Lecture" | "Tutorial" | "Lab",
      "weight": 1,
      "batches": ["string"],
      "room": "string" | null,
      "confidence": "high" | "medium" | "low",
      "reason": "string" | null
    }
  ],
  "warnings": ["string"]
}`;

function sendJson(res, statusCode, payload) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(payload);
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
  return undefined;
}

function stripJsonFences(text) {
  let clean = String(text || '').trim();
  if (clean.startsWith('```')) {
    clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  return clean;
}

export function normalizeBatchTokens(rawBatches) {
  const arr = Array.isArray(rawBatches)
    ? rawBatches
    : typeof rawBatches === 'string'
    ? [rawBatches]
    : [];
  const tokens = [];
  const seen = new Set();
  arr.forEach((item) => {
    if (typeof item !== 'string') return;
    item
      .replace(/\s*\/\s*/g, '/')
      .split(/[/,;]+/)
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean)
      .forEach((tok) => {
        if (!seen.has(tok)) {
          seen.add(tok);
          tokens.push(tok);
        }
      });
  });
  return tokens;
}

/**
 * Deterministic JS safety net: expands slash-paired multi-batch cells
 * (e.g. "CSLA103 / ECLA101" with ["P1", "P2"]) into separate entries,
 * and preserves existing entries without overwriting across batches.
 */
export function expandCompoundBatchEntries(entries = []) {
  const expanded = [];
  const dedupe = new Set();

  (Array.isArray(entries) ? entries : []).forEach((ent) => {
    if (!ent || typeof ent !== 'object') return;
    const rawCode = String(ent.subjectCode || '')
      .replace(/\s*\/\s*/g, '/')
      .trim();
    const rawName = String(ent.subjectName || rawCode)
      .replace(/\s*\/\s*/g, '/')
      .trim();
    const batchTokens = normalizeBatchTokens(ent.batches ?? ent.batch);

    if (rawCode.includes('/')) {
      const codes = rawCode
        .split('/')
        .map((c) => c.replace(/\s+/g, '').toUpperCase())
        .filter(Boolean);
      const names = rawName.includes('/')
        ? rawName.split('/').map((n) => n.trim()).filter(Boolean)
        : [];

      if (codes.length > 1 && codes.length === batchTokens.length) {
        codes.forEach((code, idx) => {
          const item = {
            ...ent,
            subjectCode: code,
            subjectName: names[idx] || code,
            batches: [batchTokens[idx]],
          };
          const key = `${item.day}|${item.startTime}|${item.subjectCode}|${item.type}|${item.batches.join(',')}`;
          if (!dedupe.has(key)) {
            dedupe.add(key);
            expanded.push(item);
          }
        });
        return;
      }

      if (codes.length > 1) {
        codes.forEach((code, idx) => {
          const item = {
            ...ent,
            subjectCode: code,
            subjectName: names[idx] || code,
            batches: batchTokens.length > 0 ? batchTokens : [],
            confidence: 'low',
            reason:
              batchTokens.length === 0
                ? 'Multiple slash-separated codes in one cell — verify which belongs to your batch'
                : 'Slash-separated codes count differed from batches count — verify batch assignment',
          };
          const key = `${item.day}|${item.startTime}|${item.subjectCode}|${item.type}|${item.batches.join(',')}`;
          if (!dedupe.has(key)) {
            dedupe.add(key);
            expanded.push(item);
          }
        });
        return;
      }
    }

    const cleanCode = rawCode.replace(/\s+/g, '').toUpperCase();
    const item = {
      ...ent,
      subjectCode: cleanCode,
      subjectName: rawName || cleanCode,
      batches: batchTokens,
    };
    const key = `${item.day}|${item.startTime}|${item.subjectCode}|${item.type}|${[...batchTokens]
      .sort()
      .join(',')}`;
    if (!dedupe.has(key)) {
      dedupe.add(key);
      expanded.push(item);
    }
  });

  return expanded;
}

function normalizeTimetablePayload(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const validFormats = ['grid', 'list', 'multi_column', 'slot_matrix', 'screenshot'];
  const validDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const validTypes = ['Lecture', 'Tutorial', 'Lab'];
  const validConf = ['high', 'medium', 'low'];

  const preEntries = Array.isArray(obj.entries)
    ? obj.entries
        .filter((e) => e && typeof e.day === 'string' && typeof e.startTime === 'string')
        .map((e) => {
          const matchedDay = validDays.find(
            (d) => d.toLowerCase() === e.day.trim().slice(0, 3).toLowerCase()
          );
          if (!matchedDay) return null;
          const rawCode = String(e.subjectCode || '').trim();
          if (!rawCode || rawCode === '-') return null;
          return {
            day: matchedDay,
            startTime: String(e.startTime).trim(),
            endTime: String(e.endTime || '').trim(),
            subjectCode: rawCode,
            subjectName: String(e.subjectName || rawCode).trim(),
            type: validTypes.includes(e.type) ? e.type : 'Lecture',
            weight: Math.max(1, Math.min(4, Math.round(Number(e.weight) || 1))),
            batches: normalizeBatchTokens(e.batches ?? e.batch),
            room: e.room ? String(e.room).trim() : null,
            confidence: validConf.includes(e.confidence) ? e.confidence : 'high',
            reason: e.reason ? String(e.reason).trim() : null,
          };
        })
        .filter(Boolean)
    : [];

  return {
    detectedFormat: validFormats.includes(obj.detectedFormat) ? obj.detectedFormat : 'grid',
    semesterStart:
      typeof obj.semesterStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.semesterStart)
        ? obj.semesterStart
        : null,
    semesterEnd:
      typeof obj.semesterEnd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.semesterEnd)
        ? obj.semesterEnd
        : null,
    detectedBatchesOrSections: Array.isArray(obj.detectedBatchesOrSections)
      ? obj.detectedBatchesOrSections.filter((x) => typeof x === 'string' && x.trim())
      : [],
    subjects: Array.isArray(obj.subjects)
      ? obj.subjects
          .filter((s) => s && typeof s.code === 'string' && s.code.trim())
          .map((s) => ({
            code: s.code.trim(),
            name: String(s.name || s.code).trim(),
            type: validTypes.includes(s.type) ? s.type : 'Lecture',
            weight: Math.max(1, Math.min(4, Math.round(Number(s.weight) || 1))),
            examSlot: s.examSlot ? String(s.examSlot).trim() : null,
          }))
      : [],
    courseCatalog: Array.isArray(obj.courseCatalog)
      ? obj.courseCatalog
          .filter((c) => c && typeof c.code === 'string' && c.code.trim())
          .map((c) => ({
            code: c.code.trim(),
            fullName: String(c.fullName || c.code).trim(),
            examSlot: c.examSlot ? String(c.examSlot).trim() : null,
          }))
      : [],
    entries: expandCompoundBatchEntries(preEntries),
    warnings: Array.isArray(obj.warnings)
      ? obj.warnings.filter((w) => typeof w === 'string' && w.trim())
      : [],
  };
}

async function readRequestBody(req) {
  if (req.body && typeof req.body === 'object') {
    const approxBytes = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
    if (approxBytes > MAX_PAYLOAD_BYTES) {
      const err = new Error('Payload exceeds 4 MB limit. Please select up to 4 pages or a smaller image.');
      err.statusCode = 413;
      throw err;
    }
    return req.body;
  }

  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_PAYLOAD_BYTES) {
      const err = new Error('Payload exceeds 4 MB limit. Please select up to 4 pages or a smaller image.');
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
    if (totalBytes > MAX_PAYLOAD_BYTES) {
      const err = new Error('Payload exceeds 4 MB limit. Please select up to 4 pages or a smaller image.');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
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
    const status = err?.statusCode || 400;
    return sendJson(res, status, {
      error: err?.message || 'Invalid JSON request payload.',
    });
  }

  const pages = Array.isArray(body?.pages) ? body.pages : [];
  const section = typeof body?.section === 'string' ? body.section.trim().slice(0, 60) : '';
  const practicalBatch =
    typeof body?.practicalBatch === 'string' ? body.practicalBatch.trim().slice(0, 60) : '';
  const tutorialBatch =
    typeof body?.tutorialBatch === 'string' ? body.tutorialBatch.trim().slice(0, 60) : '';
  const legacyFilter =
    typeof body?.studentFilter === 'string' ? body.studentFilter.trim().slice(0, 120) : '';

  if (pages.length === 0) {
    return sendJson(res, 400, { error: 'At least 1 timetable page or image is required.' });
  }

  if (pages.length > MAX_PAGES) {
    return sendJson(res, 400, {
      error: `Too many pages selected (${pages.length}). Maximum ${MAX_PAGES} pages per request.`,
    });
  }

  const targetSectionHint = section || legacyFilter;
  const userParts = [];
  userParts.push({
    text: targetSectionHint
      ? `Extract the weekly Mon-Sat timetable for TARGET SECTION "${targetSectionHint}" from the attached ${pages.length} page(s), plus any courseCatalog[] mappings. IMPORTANT: Within that section row, extract EVERY Lecture, Practical/Lab, and Tutorial cell across ALL batches (e.g. P1, P2, T1, T2) and tag each entry with its exact batches[] array (splitting slash-paired cells like "CSLA103 / ECLA101" over "P1 / P2" into TWO separate entries with batches: ["P1"] and ["P2"]). Keep [] for common section lectures. Exclude other sections.${
          practicalBatch || tutorialBatch
            ? ` (Student prefers Practical=${practicalBatch || 'All'}, Tutorial=${tutorialBatch || 'All'} — still include all section batches tagged accurately in batches[] so interactive batch switching works.)`
            : ''
        }`
      : `Extract the complete weekly Mon-Sat timetable and courseCatalog[] mappings from the attached ${pages.length} page(s). Tag every Lab and Tutorial entry with its exact batches[] array (splitting slash-paired cells into separate entries with positional batches), and use batches: [] for common lectures. List detected sections/batches in detectedBatchesOrSections.`,
  });

  for (const page of pages) {
    const pageNo = Number(page?.pageNumber) || 1;
    const base64Data = typeof page?.imageBase64 === 'string'
      ? page.imageBase64.replace(/^data:[^;]+;base64,/, '').trim()
      : '';
    const mimeType =
      typeof page?.mimeType === 'string' && page.mimeType.startsWith('image/')
        ? page.mimeType
        : 'image/jpeg';
    const extractedText =
      typeof page?.extractedText === 'string' ? page.extractedText.trim().slice(0, 8000) : '';

    if (!base64Data) {
      return sendJson(res, 400, {
        error: `Page ${pageNo} is missing imageBase64 data.`,
      });
    }

    userParts.push({
      text: `--- PAGE ${pageNo} IMAGE ---${
        extractedText
          ? `\nSupplementary PDF text hint for Page ${pageNo} (use to avoid code/title OCR typos):\n${extractedText}`
          : ''
      }`,
    });
    userParts.push({
      inline_data: {
        mime_type: mimeType,
        data: base64Data,
      },
    });
  }

  const model =
    (process.env.GEMINI_MODEL || 'gemini-2.5-flash')
      .trim()
      .replace(/^["']|["']$/g, '') || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  try {
    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: UNIVERSAL_TIMETABLE_SYSTEM_PROMPT }],
        },
        contents: [
          {
            role: 'user',
            parts: userParts,
          },
        ],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 8192,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      let geminiErrorMessage = `Gemini API error (${geminiRes.status})`;
      try {
        const errJson = JSON.parse(errText);
        if (errJson?.error?.message) {
          geminiErrorMessage = errJson.error.message;
        }
      } catch {
        if (errText) geminiErrorMessage = errText.slice(0, 260);
      }
      if (geminiRes.status === 400 || geminiRes.status === 401) {
        const looksValid = apiKey.startsWith('AIza') && apiKey.length >= 30;
        console.error(
          `[parse-timetable] Auth/request error (${geminiRes.status}): keyLength=${apiKey.length}, startsWithAIza=${apiKey.startsWith('AIza')}`
        );
        const keyHint = looksValid
          ? 'The configured GEMINI_API_KEY was rejected or revoked by Google (or lacks Generative Language API access).'
          : `The configured GEMINI_API_KEY looks malformed (length=${apiKey.length}, expected an "AIza..." Google AI Studio key without quotes/whitespace).`;
        geminiErrorMessage = `${keyHint} (${geminiErrorMessage})`;
      } else {
        console.error(`[parse-timetable] Upstream ${geminiRes.status}: ${geminiErrorMessage}`);
      }
      const statusOut =
        geminiRes.status >= 400 && geminiRes.status < 600 ? geminiRes.status : 502;
      return sendJson(res, statusOut, {
        error: geminiErrorMessage,
        code: 'GEMINI_API_ERROR',
        status: geminiRes.status,
      });
    }

    const geminiJson = await geminiRes.json();
    const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return sendJson(res, 502, {
        error: 'Gemini Vision AI returned an empty response.',
        code: 'GEMINI_API_ERROR',
        status: 502,
      });
    }

    const parsed = JSON.parse(stripJsonFences(rawText));
    return sendJson(res, 200, normalizeTimetablePayload(parsed));
  } catch (err) {
    console.error('[parse-timetable] Exception:', err?.message || err);
    return sendJson(res, 502, {
      error: err?.message || 'Failed to parse Gemini Vision AI response.',
      code: 'GEMINI_API_ERROR',
      status: 502,
    });
  }
}
