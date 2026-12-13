const MAX_CALENDAR_PAGES = 3;
const MAX_PAYLOAD_BYTES = 4 * 1024 * 1024;

const ACADEMIC_CALENDAR_SYSTEM_PROMPT = `You are a precision B.Tech / university Academic Calendar extraction engine with visual grid and table reasoning.
Read the attached Academic Calendar pages (up to 3 pages) and return ONLY a valid JSON object matching the exact schema below.

CRITICAL RULES:
1. Semester Window:
   - semesterStart: Date of Commencement of Classes / Regular Teaching ("YYYY-MM-DD" or null).
   - lastTeachingDate: Strictly the "Last Date of Formal Teaching" / "Last Instruction Day" — do NOT confuse this with End-Sem exam end dates, grade declaration, or attendance display dates!
   - attendanceDisplayDate: Date of Attendance Display / Detention List if printed, else null.
2. Holidays & Exam Breaks (holidays[]):
   - Extract EVERY Public Holiday, Institute Holiday, Festival Break, and Mid-Sem / Sessional Examination block.
   - Set kind = "public_holiday" for declared non-working holidays and kind = "exam_break" for Mid-Sem / Sessional exam weeks (when regular classes are suspended).
3. Working Saturdays & Day-Order Overrides (dayOverrides[]):
   - Step 1 — Inspect Shaded SAT Columns FIRST: Check the legend color for "Classes" (or Working Days), scan the SAT column of EVERY month grid between semesterStart and lastTeachingDate (Jan, Feb, Mar, Apr, etc.), and record EVERY working Saturday with its exact YYYY-MM-DD from that month's calendar grid.
   - Step 2 — Match Footnotes to Those Saturdays: Read the bottom "Instruction day" note ONLY to assign which weekday ("Mon" | "Tue" | "Wed" | "Thu" | "Fri") each shaded Saturday follows. CRITICAL WARNING: footnotes frequently omit earlier month names (e.g., "9th (Tuesday), 16th (Thursday), 20th, 27th March 2027 (Friday)" when 9th and 16th are actually shaded Saturdays in JANUARY, not March!). Always trust the actual shaded SAT cell in each month grid over a missing month name in footnotes.
   - Only emit overrides for Mon–Fri timetables ("Mon" | "Tue" | "Wed" | "Thu" | "Fri").
   - If punctuation, year/month rollover, or cell color is slightly ambiguous, set confidence = "medium" (or "low") and explain briefly in reason.
4. Informational Events (events[]):
   - Put squeezed-timetable days, technical/cultural fests, orientation, sports days, or special events where classes are NOT fully cancelled into events[] (kind: "squeezed" | "activity" | "exam_slot" | "milestone") — NEVER put them in holidays[].
5. Exam Slots (examSlots[]):
   - Extract Exam Slot codes ("A" through "H") and their Mid-Sem / End-Sem exam dates ("YYYY-MM-DD") if an exam schedule table is printed.

REQUIRED JSON OUTPUT STRUCTURE (return ONLY valid RFC 8259 JSON — no markdown, no comments, and every string inside warnings[] MUST be double-quoted):
{
  "academicTerm": "string" | null,
  "semesterStart": "YYYY-MM-DD" | null,
  "lastTeachingDate": "YYYY-MM-DD" | null,
  "attendanceDisplayDate": "YYYY-MM-DD" | null,
  "holidays": [
    {
      "label": "string",
      "startDate": "YYYY-MM-DD",
      "endDate": "YYYY-MM-DD",
      "kind": "public_holiday" | "exam_break"
    }
  ],
  "dayOverrides": [
    {
      "date": "YYYY-MM-DD",
      "followDay": "Mon" | "Tue" | "Wed" | "Thu" | "Fri",
      "label": "string",
      "confidence": "high" | "medium" | "low",
      "reason": "string" | null
    }
  ],
  "examSlots": [
    {
      "slot": "string",
      "midSemDate": "YYYY-MM-DD" | null,
      "endSemDate": "YYYY-MM-DD" | null
    }
  ],
  "events": [
    {
      "label": "string",
      "startDate": "YYYY-MM-DD",
      "endDate": "YYYY-MM-DD",
      "kind": "exam_slot" | "activity" | "squeezed" | "milestone"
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

function safeParseGeminiJson(text) {
  let clean = String(text || '').trim();
  if (clean.startsWith('```')) {
    clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  const firstBrace = clean.indexOf('{');
  const lastBrace = clean.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    clean = clean.slice(firstBrace, lastBrace + 1);
  }
  clean = clean.replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(clean);
}

function isIso(val) {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FULL_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function parseLocalIso(iso) {
  if (!isIso(iso)) return null;
  const [y, m, d] = iso.trim().split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

function formatLocalIso(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isDateOnHoliday(dateIso, holidays = []) {
  return (Array.isArray(holidays) ? holidays : []).some((h) => {
    if (!h?.startDate) return false;
    const end = h.endDate || h.startDate;
    return dateIso >= h.startDate && dateIso <= end;
  });
}

/**
 * Deterministic JS Saturday validator & auto-corrector.
 * If an extracted dayOverride lands on a non-Saturday (e.g. footnote omitted "January"
 * so AI wrote 2027-03-09 Tue instead of Sat 2027-01-09), searches [semesterStart, lastTeachingDate]
 * for a unique non-holiday Saturday with the same day-of-month and auto-corrects it.
 */
export function reconcileDayOverrides(
  dayOverrides = [],
  semesterStart = null,
  lastTeachingDate = null,
  holidays = []
) {
  if (!Array.isArray(dayOverrides) || dayOverrides.length === 0) return [];

  const startDt = parseLocalIso(semesterStart);
  const endDt = parseLocalIso(lastTeachingDate);
  const candidateSaturdays = [];

  if (startDt && endDt && startDt <= endDt) {
    const cursor = new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate());
    let guard = 0;
    while (cursor <= endDt && guard < 420) {
      guard += 1;
      if (cursor.getDay() === 6) {
        const iso = formatLocalIso(cursor);
        if (!isDateOnHoliday(iso, holidays)) {
          candidateSaturdays.push({
            iso,
            dayOfMonth: cursor.getDate(),
            monthShort: SHORT_MONTHS[cursor.getMonth()],
            year: cursor.getFullYear(),
          });
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  const byDate = new Map();
  const confRank = { high: 3, medium: 2, low: 1 };

  dayOverrides.forEach((entry) => {
    if (!entry || !isIso(entry.date)) return;
    const dt = parseLocalIso(entry.date);
    if (!dt) return;

    let finalDate = entry.date.trim();
    let confidence = entry.confidence || 'high';
    let reason = entry.reason || null;

    if (dt.getDay() !== 6) {
      const dom = dt.getDate();
      const origMonth = SHORT_MONTHS[dt.getMonth()];
      const origWeekdayShort = SHORT_WEEKDAYS[dt.getDay()];
      const origWeekdayFull = FULL_WEEKDAYS[dt.getDay()];

      const matches = candidateSaturdays.filter((s) => s.dayOfMonth === dom);
      if (matches.length === 1) {
        const sat = matches[0];
        finalDate = sat.iso;
        confidence = 'medium';
        reason = `Auto-corrected from ${origMonth} ${dom} (${origWeekdayShort}) to Sat, ${sat.monthShort} ${dom}, ${sat.year} — please verify`;
      } else {
        confidence = 'low';
        reason = `Date falls on ${origWeekdayFull}, not Saturday — please verify`;
      }
    }

    const nextObj = {
      ...entry,
      date: finalDate,
      confidence,
      reason,
    };

    const existing = byDate.get(finalDate);
    if (!existing || (confRank[confidence] || 0) > (confRank[existing.confidence] || 0)) {
      byDate.set(finalDate, nextObj);
    }
  });

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function normalizeCalendarPayload(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const validFollow = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const validConf = ['high', 'medium', 'low'];
  const validEvKinds = ['exam_slot', 'activity', 'squeezed', 'milestone'];

  const semesterStart = isIso(obj.semesterStart) ? obj.semesterStart.trim() : null;
  const lastTeachingDate = isIso(obj.lastTeachingDate) ? obj.lastTeachingDate.trim() : null;
  const holidays = Array.isArray(obj.holidays)
    ? obj.holidays
        .filter((h) => h && isIso(h.startDate))
        .map((h) => ({
          label: String(h.label || 'Holiday').trim(),
          startDate: h.startDate.trim(),
          endDate: isIso(h.endDate) && h.endDate.trim() >= h.startDate.trim()
            ? h.endDate.trim()
            : h.startDate.trim(),
          kind: h.kind === 'exam_break' ? 'exam_break' : 'public_holiday',
        }))
    : [];

  const rawOverrides = Array.isArray(obj.dayOverrides)
    ? obj.dayOverrides
        .filter((o) => o && isIso(o.date) && validFollow.includes(o.followDay))
        .map((o) => ({
          date: o.date.trim(),
          followDay: o.followDay,
          label: String(o.label || `Instruction Day (${o.followDay} Timetable)`).trim(),
          confidence: validConf.includes(o.confidence) ? o.confidence : 'high',
          reason: o.reason ? String(o.reason).trim() : null,
        }))
    : [];

  return {
    academicTerm: obj.academicTerm ? String(obj.academicTerm).trim() : null,
    semesterStart,
    lastTeachingDate,
    attendanceDisplayDate: isIso(obj.attendanceDisplayDate)
      ? obj.attendanceDisplayDate.trim()
      : null,
    holidays,
    dayOverrides: reconcileDayOverrides(rawOverrides, semesterStart, lastTeachingDate, holidays),
    examSlots: Array.isArray(obj.examSlots)
      ? obj.examSlots
          .filter((s) => s && typeof s.slot === 'string' && s.slot.trim())
          .map((s) => ({
            slot: s.slot.trim().toUpperCase(),
            midSemDate: isIso(s.midSemDate) ? s.midSemDate.trim() : null,
            endSemDate: isIso(s.endSemDate) ? s.endSemDate.trim() : null,
          }))
      : [],
    events: Array.isArray(obj.events)
      ? obj.events
          .filter((e) => e && isIso(e.startDate))
          .map((e) => ({
            label: String(e.label || 'Academic Event').trim(),
            startDate: e.startDate.trim(),
            endDate: isIso(e.endDate) && e.endDate.trim() >= e.startDate.trim()
              ? e.endDate.trim()
              : e.startDate.trim(),
            kind: validEvKinds.includes(e.kind) ? e.kind : 'activity',
          }))
      : [],
    warnings: Array.isArray(obj.warnings)
      ? obj.warnings.filter((w) => typeof w === 'string' && w.trim())
      : [],
  };
}

async function readRequestBody(req) {
  if (req.body && typeof req.body === 'object') {
    if (Buffer.byteLength(JSON.stringify(req.body), 'utf8') > MAX_PAYLOAD_BYTES) {
      const err = new Error('Calendar payload exceeds 4 MB limit.');
      err.statusCode = 413;
      throw err;
    }
    return req.body;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_PAYLOAD_BYTES) {
      const err = new Error('Calendar payload exceeds 4 MB limit.');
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
      const err = new Error('Calendar payload exceeds 4 MB limit.');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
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

  const pages = Array.isArray(body?.pages) ? body.pages : [];
  if (pages.length === 0) {
    return sendJson(res, 400, { error: 'At least 1 Academic Calendar page is required.' });
  }
  if (pages.length > MAX_CALENDAR_PAGES) {
    return sendJson(res, 400, {
      error: `Maximum ${MAX_CALENDAR_PAGES} Academic Calendar pages per request.`,
    });
  }

  const userParts = [
    {
      text: `Extract semester dates, holidays, mid-sem exam breaks, Working Saturday day-order overrides, exam slot dates, and academic events from these ${pages.length} Academic Calendar page(s).`,
    },
  ];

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
      typeof page?.extractedText === 'string' ? page.extractedText.trim().slice(0, 10000) : '';

    if (!base64Data) {
      return sendJson(res, 400, { error: `Calendar page ${pageNo} is missing imageBase64.` });
    }

    userParts.push({
      text: `--- CALENDAR PAGE ${pageNo} ---${
        extractedText ? `\nExtracted text hint:\n${extractedText}` : ''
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
          parts: [{ text: ACADEMIC_CALENDAR_SYSTEM_PROMPT }],
        },
        contents: [{ role: 'user', parts: userParts }],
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
          `[parse-calendar] Auth/request error (${geminiRes.status}): keyLength=${apiKey.length}, startsWithAIza=${apiKey.startsWith('AIza')}`
        );
        const keyHint = looksValid
          ? 'The configured GEMINI_API_KEY was rejected or revoked by Google (or lacks Generative Language API access).'
          : `The configured GEMINI_API_KEY looks malformed (length=${apiKey.length}, expected an "AIza..." Google AI Studio key without quotes/whitespace).`;
        geminiErrorMessage = `${keyHint} (${geminiErrorMessage})`;
      } else {
        console.error(`[parse-calendar] Upstream ${geminiRes.status}: ${geminiErrorMessage}`);
      }
      const statusOut =
        geminiRes.status >= 400 && geminiRes.status < 600 ? geminiRes.status : 502;
      return sendJson(res, statusOut, {
        error: geminiErrorMessage,
        code: 'GEMINI_API_ERROR',
        status: geminiRes.status,
      });
    }

    const data = await geminiRes.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!rawText) {
      return sendJson(res, 502, {
        error: 'Gemini Vision returned an empty calendar response.',
        code: 'GEMINI_API_ERROR',
        status: 502,
      });
    }
    const parsed = safeParseGeminiJson(rawText);
    return sendJson(res, 200, normalizeCalendarPayload(parsed));
  } catch (err) {
    console.error('[parse-calendar] Exception:', err?.message || err);
    return sendJson(res, 502, {
      error: err?.message || 'Unexpected error calling Gemini Vision Calendar API.',
      code: 'GEMINI_API_ERROR',
      status: 502,
    });
  }
}
