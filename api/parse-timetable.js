const MAX_PAGES = 4;
const MAX_PAYLOAD_BYTES = 4 * 1024 * 1024; // ~4 MB Vercel serverless safety guard

const UNIVERSAL_TIMETABLE_SYSTEM_PROMPT = `You are a universal B.Tech / university academic timetable extraction engine with vision & layout understanding.
Your task is to read one or more college timetable pages (PDF renders or screenshots) and return a clean, accurate, structured JSON weekly schedule.

HANDLE ALL TIMETABLE FORMATS:
1. Grid / Matrix Timetables: Visually trace table cell borders and row/column headers. Detect merged cells spanning 2 or 3 consecutive time columns/rows as a Lab/Practical block with weight = number of spanned hourly slots (typically 2 or 3).
2. Transposed Grids: Support both "Days as Rows" (Mon–Sat down the left) and "Days as Columns" (Mon–Sat across the top).
3. Multi-Section / Multi-Column Lists: Accurately separate LECTURES, TUTORIALS, and PRACTICALS/LABS even when they sit side-by-side in multi-column layouts and share identical course codes.
4. Slot-Code Matrices (IIT/NIT/VIT style): When one page shows slot letters/tokens (e.g. A, B, C, P, L1+L2, E1) in a weekly matrix and another page maps course codes to those slot codes, cross-reference both pages automatically to resolve every slot into exact course code, name, type, and day/time.
5. Screenshots / Photos / Scanned PDFs: Use visual cues, cell alignment, arrows, and supplementary extracted text hints (when provided) to prevent OCR typos in course codes.

CLASSIFICATION & WEIGHT RULES:
- Lab: Explicit Lab/Practical/Workshop/(P)/P1/P2 cues OR session duration >= 90 minutes -> type = "Lab", weight = Math.max(2, Math.round(durationMinutes / 60)).
- Tutorial: Explicit Tut/Tutorial/(T)/T1/T2 cues in a 45–80 minute slot, or items explicitly under a TUTORIALS section -> type = "Tutorial", weight = 1.
- Lecture: Standard 45–80 minute theory classes or items under LECTURES -> type = "Lecture", weight = 1.
- Separate Tracking: Keep Lecture, Tutorial, and Lab entries separate in subjects[] and entries[] even when they share the exact same course code (e.g., CSLA102 Lecture vs CSLA102 Tutorial vs CSLA102 Lab).

BATCH / SECTION FILTERING:
- If a studentFilter is provided (for example "CSE (R), P2, T2" or "Batch B1"), extract ONLY classes belonging to that section/batch/group PLUS common lectures shared across batches. Exclude classes exclusively marked for other batches/sections.
- If multiple sections, batches, or lab groups (e.g. P1/P2, B1/B2, Sec A/B) appear on the timetable and no studentFilter was supplied, populate detectedBatchesOrSections with the list of detected labels and add a clear warning recommending the user select their batch and re-scan.

TIME & NOISE RULES:
- Convert all startTime and endTime values strictly to 24-hour "HH:MM" format (e.g., "08:00", "14:00", "17:55"). Infer PM for typical afternoon college hours like 1:00–5:55 when AM/PM is omitted.
- Ignore Lunch, Recess, Tea Break, Short Break, Library, Free periods, blank cells, and disclaimer/footer notes (such as "Note: No P2 practical is assigned on Wednesday...").
- Extract semesterStart and semesterEnd ("YYYY-MM-DD") if semester dates appear anywhere on the page; otherwise return null.
- Mark confidence as "high", "medium", or "low" per entry; if "medium" or "low", provide a concise reason (e.g., "Blurry text in merged cell" or "Assumed PM for 2:00-2:55").`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    detectedFormat: {
      type: 'STRING',
      enum: ['grid', 'list', 'multi_column', 'slot_matrix', 'screenshot'],
    },
    semesterStart: { type: 'STRING', nullable: true },
    semesterEnd: { type: 'STRING', nullable: true },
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
          type: { type: 'STRING', enum: ['Lecture', 'Tutorial', 'Lab'] },
          weight: { type: 'INTEGER' },
        },
        required: ['code', 'name', 'type', 'weight'],
      },
    },
    entries: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          day: {
            type: 'STRING',
            enum: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
          },
          startTime: { type: 'STRING' },
          endTime: { type: 'STRING' },
          subjectCode: { type: 'STRING' },
          subjectName: { type: 'STRING' },
          type: { type: 'STRING', enum: ['Lecture', 'Tutorial', 'Lab'] },
          weight: { type: 'INTEGER' },
          room: { type: 'STRING', nullable: true },
          confidence: {
            type: 'STRING',
            enum: ['high', 'medium', 'low'],
          },
          reason: { type: 'STRING', nullable: true },
        },
        required: [
          'day',
          'startTime',
          'endTime',
          'subjectCode',
          'subjectName',
          'type',
          'weight',
          'confidence',
        ],
      },
    },
    warnings: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: [
    'detectedFormat',
    'detectedBatchesOrSections',
    'subjects',
    'entries',
    'warnings',
  ],
};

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

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return sendJson(res, 503, {
      error: 'GEMINI_API_KEY is not configured on the server.',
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
  const studentFilter =
    typeof body?.studentFilter === 'string' ? body.studentFilter.trim().slice(0, 120) : '';

  if (pages.length === 0) {
    return sendJson(res, 400, { error: 'At least 1 timetable page or image is required.' });
  }

  if (pages.length > MAX_PAGES) {
    return sendJson(res, 400, {
      error: `Too many pages selected (${pages.length}). Maximum ${MAX_PAGES} pages per request.`,
    });
  }

  const userParts = [];
  userParts.push({
    text: studentFilter
      ? `Extract the weekly Mon-Sat timetable from the attached ${pages.length} page(s). STUDENT FILTER / BATCH / SECTION: "${studentFilter}". Only include sessions applicable to "${studentFilter}" (plus common lectures) and exclude unrelated batches.`
      : `Extract the complete weekly Mon-Sat timetable from the attached ${pages.length} page(s). No batch filter was specified — if multiple batches/sections exist, list them in detectedBatchesOrSections and warn the user.`,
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

  const model = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      return sendJson(res, 502, {
        error: `Gemini Vision API returned ${geminiRes.status}: ${errText.slice(0, 220)}`,
        code: 'UPSTREAM_ERROR',
      });
    }

    const geminiJson = await geminiRes.json();
    const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return sendJson(res, 502, {
        error: 'Gemini Vision AI returned an empty response.',
        code: 'EMPTY_RESPONSE',
      });
    }

    const parsed = JSON.parse(rawText);
    return sendJson(res, 200, parsed);
  } catch (err) {
    return sendJson(res, 502, {
      error: err?.message || 'Failed to communicate with Gemini Vision AI.',
      code: 'UPSTREAM_EXCEPTION',
    });
  }
}
