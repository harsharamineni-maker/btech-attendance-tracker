import {
  buildDocumentUserParts,
  callGeminiWithFailover,
  safeParseGeminiJson,
} from './_geminiClient.js';
import {
  reconcileDayOverrides,
  validateAndSanitizeCalendar,
} from './_scheduleValidator.js';

export { reconcileDayOverrides };

export function normalizeCalendarPayload(raw) {
  return validateAndSanitizeCalendar(raw);
}

const DEFAULT_MAX_PAYLOAD_BYTES = 4.5 * 1024 * 1024;
const LARGE_MAX_PAYLOAD_BYTES = 12 * 1024 * 1024;

function getMaxPayloadBytes() {
  return process.env.VERCEL_LARGE_BODY === 'true'
    ? LARGE_MAX_PAYLOAD_BYTES
    : DEFAULT_MAX_PAYLOAD_BYTES;
}

export const CALENDAR_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    academicTerm: { type: 'STRING', nullable: true },
    semesterStart: { type: 'STRING', nullable: true },
    lastTeachingDate: { type: 'STRING', nullable: true },
    attendanceDisplayDate: { type: 'STRING', nullable: true },
    holidays: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          label: { type: 'STRING' },
          startDate: { type: 'STRING' },
          endDate: { type: 'STRING' },
          kind: { type: 'STRING', enum: ['public_holiday', 'exam_break'] },
        },
        required: ['label', 'startDate', 'endDate', 'kind'],
      },
    },
    dayOverrides: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          date: { type: 'STRING' },
          followDay: { type: 'STRING', enum: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] },
          label: { type: 'STRING' },
          confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
          reason: { type: 'STRING', nullable: true },
        },
        required: ['date', 'followDay', 'label', 'confidence'],
      },
    },
    examSlots: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          slot: { type: 'STRING' },
          midSemDate: { type: 'STRING', nullable: true },
          endSemDate: { type: 'STRING', nullable: true },
        },
        required: ['slot'],
      },
    },
    events: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          label: { type: 'STRING' },
          startDate: { type: 'STRING' },
          endDate: { type: 'STRING' },
          kind: { type: 'STRING', enum: ['exam_slot', 'activity', 'squeezed', 'milestone'] },
        },
        required: ['label', 'startDate', 'endDate', 'kind'],
      },
    },
    warnings: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: ['holidays', 'dayOverrides', 'examSlots', 'events', 'warnings'],
};

const ACADEMIC_CALENDAR_SYSTEM_PROMPT = `You are a precision B.Tech / university Academic Calendar extraction engine reading native PDFs, images, or text tables.
Return ONLY valid RFC 8259 JSON matching the schema.

CRITICAL RULES:
1. Semester Window:
   - semesterStart: Date of Commencement of Classes / Regular Teaching ("YYYY-MM-DD" or null).
   - lastTeachingDate: Strictly the "Last Date of Formal Teaching" / "Last Instruction Day" — do NOT confuse this with End-Sem exam end dates, grade declaration, or attendance display dates!
   - attendanceDisplayDate: Date of Attendance Display / Detention List if printed, else null.
2. Holidays & Exam Breaks (holidays[]):
   - Extract EVERY Public Holiday, Institute Holiday, Festival Break, and Mid-Sem / Sessional Examination block.
   - Use kind = "public_holiday" for declared non-working holidays and kind = "exam_break" for Mid-Sem / Sessional exam weeks (when regular classes are suspended).
3. Working Saturdays & Day-Order Overrides (dayOverrides[]):
   - Inspect any shaded SAT column cells in every month grid FIRST to see which exact Saturdays are working days, and read footnotes ONLY to know which weekday timetable ("Mon" | "Tue" | "Wed" | "Thu" | "Fri") each Saturday follows.
   - Footnotes often omit earlier month names (e.g., "9th (Tuesday), 16th (Thursday), 20th, 27th March 2027 (Friday)" where 9th & 16th are shaded Saturdays in JANUARY, not March!). Verify the day-of-week is Saturday in the calendar grid.
4. Informational Events (events[]):
   - Put squeezed-timetable days, technical/cultural fests, orientation, sports days, or special events where classes are NOT cancelled into events[] (kind: "squeezed" | "activity" | "exam_slot" | "milestone") — NEVER into holidays[].
5. Exam Slots (examSlots[]):
   - Extract Exam Slot codes ("A" through "H") and their Mid-Sem / End-Sem exam dates ("YYYY-MM-DD") when listed.`;

const CALENDAR_REPAIR_PROMPT = `You are a precision Academic Calendar verification & self-repair engine.
Our deterministic validator found concrete defects in the Pass 1 extraction (such as a missing semesterStart/lastTeachingDate, lastTeachingDate overlapping End-Sem exams, or a dayOverride landing on a non-Saturday weekday).
Carefully inspect the attached Academic Calendar again (checking shaded SAT column cells and the exact "Last Day of Teaching / Instruction" vs End-Sem exams) and return the COMPLETE, corrected JSON object matching the schema.`;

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
    if (Buffer.byteLength(JSON.stringify(req.body), 'utf8') > maxBytes) {
      const err = new Error('Calendar payload exceeds server limit.');
      err.statusCode = 413;
      throw err;
    }
    return req.body;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
      const err = new Error('Calendar payload exceeds server limit.');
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
      const err = new Error('Calendar payload exceeds server limit.');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function resolveCalendarLanePayload(body = {}) {
  const requestedLane = String(body?.lane || '').trim();
  const fileName =
    typeof body?.fileName === 'string' ? body.fileName.trim().slice(0, 120) : '';

  if (requestedLane === 'native_pdf' || (typeof body?.pdfBase64 === 'string' && body.pdfBase64.trim())) {
    const cleanPdf = String(body.pdfBase64 || '')
      .replace(/^data:[^;]+;base64,/, '')
      .trim();
    if (!cleanPdf) return { error: 'Native Calendar PDF is missing pdfBase64.', status: 400 };
    return {
      laneUsed: 'native_pdf',
      fileName: fileName || 'academic-calendar.pdf',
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
            pageNumber: 1,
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
        textHints.push(p.extractedText.trim().slice(0, 5000));
      }
    }
    if (inlineDataList.length === 0) {
      return { error: 'Calendar image payload is missing imageBase64.', status: 400 };
    }
    return {
      laneUsed: 'image',
      fileName: fileName || 'academic-calendar.jpg',
      inlineDataList,
      textContent: textHints.join('\n\n'),
    };
  }

  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) {
    return { error: 'Academic Calendar text is required.', code: 'EMPTY_TEXT', status: 400 };
  }
  return {
    laneUsed: 'text',
    fileName: fileName || 'Pasted Academic Calendar Text',
    inlineDataList: [],
    textContent: text,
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
      error: err?.message || 'Invalid JSON payload.',
    });
  }

  const resolved = resolveCalendarLanePayload(body);
  if (resolved.error) {
    return sendJson(res, resolved.status || 400, {
      error: resolved.error,
      code: resolved.code || 'INVALID_INPUT',
    });
  }

  const textPrompt = [
    `Source File: ${resolved.fileName} (Lane: ${resolved.laneUsed})`,
    'Extract semesterStart, lastTeachingDate (strictly formal teaching end, before End-Sem exams), holidays (including Mid-Sem break), Working Saturday dayOverrides (Mon–Fri timetable order), examSlots, and academic events.',
    resolved.textContent
      ? `\n--- ACADEMIC CALENDAR TEXT ---\n${resolved.textContent}`
      : '\nRead all shaded calendar grid cells, SAT columns, legends, holidays, and footnotes directly from the attached document.',
  ].join('\n');

  const userParts = buildDocumentUserParts({
    inlineDataList: resolved.inlineDataList,
    textPrompt,
  });

  try {
    const result = await callGeminiWithFailover({
      apiKey,
      systemInstruction: ACADEMIC_CALENDAR_SYSTEM_PROMPT,
      contents: [{ role: 'user', parts: userParts }],
      maxOutputTokens: 16384,
      responseSchema: CALENDAR_RESPONSE_SCHEMA,
      isNativePdf: resolved.laneUsed === 'native_pdf',
      logTag: 'parse-calendar',
    });

    if (!result.ok) {
      let geminiErrorMessage = result.message || `Gemini API error (${result.status})`;
      if (result.status === 400 || result.status === 401 || result.status === 403) {
        const looksValid = apiKey.startsWith('AIza') && apiKey.length >= 30;
        console.error(
          `[parse-calendar] Auth/request error (${result.status}): keyLength=${apiKey.length}, startsWithAIza=${apiKey.startsWith('AIza')}`
        );
        const keyHint = looksValid
          ? 'The configured GEMINI_API_KEY was rejected or revoked by Google (or lacks Generative Language API access).'
          : `The configured GEMINI_API_KEY looks malformed (length=${apiKey.length}, expected an "AIza..." Google AI Studio key without quotes/whitespace).`;
        geminiErrorMessage = `${keyHint} (${geminiErrorMessage})`;
      } else {
        console.error(`[parse-calendar] Upstream ${result.status}: ${geminiErrorMessage}`);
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
        error: 'Gemini returned an empty calendar response.',
        code: 'GEMINI_API_ERROR',
        status: 502,
      });
    }

    let parsedPass = safeParseGeminiJson(rawText);
    let sanitized = validateAndSanitizeCalendar(parsedPass);
    let repaired = false;
    let modelUsed = result.modelUsed;

    // Layer 3C — Targeted 1-Shot Self-Repair Loop (max 1 extra call, ONLY if defects > 0)
    if (sanitized.defects.length > 0 && !body?.skipRepair) {
      const repairPrompt = [
        `Defects detected in Pass 1:\n${sanitized.defects
          .map((d, i) => `${i + 1}. ${d.message}`)
          .join('\n')}`,
        `Pass 1 Calendar Output:\n${JSON.stringify({
          semesterStart: sanitized.semesterStart,
          lastTeachingDate: sanitized.lastTeachingDate,
          holidaysCount: sanitized.holidays.length,
          dayOverrides: sanitized.dayOverrides,
        })}`,
        resolved.textContent ? `\n--- ACADEMIC CALENDAR TEXT ---\n${resolved.textContent}` : null,
        '\nInspect the calendar carefully (including shaded SAT cells and formal teaching dates) and return the complete corrected JSON.',
      ]
        .filter(Boolean)
        .join('\n\n');

      try {
        const repairRes = await callGeminiWithFailover({
          apiKey,
          systemInstruction: CALENDAR_REPAIR_PROMPT,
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
          responseSchema: CALENDAR_RESPONSE_SCHEMA,
          preferModel: 'gemini-4-hydrogen',
          isNativePdf: resolved.laneUsed === 'native_pdf',
          logTag: 'parse-calendar-repair',
        });

        if (repairRes.ok) {
          const repairTxt = repairRes.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (repairTxt) {
            const repairParsed = safeParseGeminiJson(repairTxt);
            const repairSanitized = validateAndSanitizeCalendar(repairParsed);
            if (repairSanitized.defects.length <= sanitized.defects.length) {
              sanitized = repairSanitized;
              repaired = true;
              modelUsed = `${result.modelUsed} → ${repairRes.modelUsed}`;
            }
          }
        }
      } catch (repairErr) {
        console.warn('[parse-calendar] Self-repair skipped:', repairErr?.message || repairErr);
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
    console.error('[parse-calendar] Exception:', err?.message || err);
    return sendJson(res, 502, {
      error: err?.message || 'Unexpected error calling Gemini Calendar API.',
      code: 'GEMINI_API_ERROR',
      status: 502,
    });
  }
}
