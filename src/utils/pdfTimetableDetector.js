import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { DAYS_MON_SAT } from './dateUtils';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const DAY_PATTERNS = [
  { day: 'Mon', regex: /\b(mon|monday)\b/i },
  { day: 'Tue', regex: /\b(tue|tues|tuesday)\b/i },
  { day: 'Wed', regex: /\b(wed|wednesday)\b/i },
  { day: 'Thu', regex: /\b(thu|thur|thurs|thursday)\b/i },
  { day: 'Fri', regex: /\b(fri|friday)\b/i },
  { day: 'Sat', regex: /\b(sat|saturday)\b/i },
];

const IGNORE_CELL_WORDS =
  /^(lunch|break|recess|tea\s*break|short\s*break|free|library|sports|mentoring|club|holiday|off|-+|—+|n\/a)$/i;

const TIME_RANGE_REGEX =
  /(\d{1,2})[:.](\d{2})\s*(AM|PM)?\s*(?:-|–|—|to)\s*(\d{1,2})[:.](\d{2})\s*(AM|PM)?/i;

const COURSE_CODE_REGEX = /\b([A-Z]{2,5}[-\s]?\d{2,4}[A-Z]{0,2})\b/;

/**
 * Normalize a matched time range into 24h HH:MM strings.
 */
function normalizeTimeMatch(match) {
  let sh = parseInt(match[1], 10);
  const sm = parseInt(match[2], 10);
  const sAmPm = (match[3] || '').toUpperCase();
  let eh = parseInt(match[4], 10);
  const em = parseInt(match[5], 10);
  const eAmPm = (match[6] || '').toUpperCase();

  if (Number.isNaN(sh) || Number.isNaN(eh) || sm > 59 || em > 59) return null;

  if (sAmPm === 'PM' && sh < 12) sh += 12;
  if (sAmPm === 'AM' && sh === 12) sh = 0;
  if (eAmPm === 'PM' && eh < 12) eh += 12;
  if (eAmPm === 'AM' && eh === 12) eh = 0;

  // College heuristic: 01:00..06:59 without AM/PM is afternoon (13:00..18:59)
  if (!sAmPm && sh >= 1 && sh <= 6) sh += 12;
  if (!eAmPm && eh >= 1 && eh <= 7) eh += 12;

  if (eh < sh && eh < 12) eh += 12;
  if (sh > 23 || eh > 23) return null;

  const startTime = `${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')}`;
  const endTime = `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`;
  return {
    startTime,
    endTime,
    label: `${startTime} – ${endTime}`,
    minutesStart: sh * 60 + sm,
  };
}

function matchDayToken(text) {
  const trimmed = text.trim();
  if (trimmed.length > 16) return null;
  for (const item of DAY_PATTERNS) {
    if (item.regex.test(trimmed)) return item.day;
  }
  return null;
}

/**
 * Extract positioned text tokens across up to 5 PDF pages.
 */
export async function extractPdfPages(file) {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  const pdf = await loadingTask.promise;

  const pageCount = Math.min(pdf.numPages, 5);
  const pages = [];

  for (let p = 1; p <= pageCount; p += 1) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const tokens = [];
    textContent.items.forEach((item) => {
      const str = (item.str || '').replace(/\s+/g, ' ').trim();
      if (!str) return;
      const [, , , , tx, ty] = item.transform;
      const x = tx;
      const y = viewport.height - ty;
      const width = Math.max(8, item.width || str.length * 5);
      const height = Math.max(8, item.height || 10);
      tokens.push({
        str,
        x,
        y,
        cx: x + width / 2,
        cy: y,
        width,
        height,
      });
    });

    // Merge tokens that are on the exact same baseline and almost touching (< 6px gap)
    tokens.sort((a, b) => (Math.abs(a.y - b.y) < 4 ? a.x - b.x : a.y - b.y));
    const merged = [];
    for (const tok of tokens) {
      const prev = merged[merged.length - 1];
      if (
        prev &&
        Math.abs(prev.y - tok.y) < 4 &&
        tok.x - (prev.x + prev.width) >= -3 &&
        tok.x - (prev.x + prev.width) <= 8
      ) {
        prev.str = `${prev.str} ${tok.str}`.replace(/\s+/g, ' ').trim();
        prev.width = tok.x + tok.width - prev.x;
        prev.cx = prev.x + prev.width / 2;
      } else {
        merged.push({ ...tok });
      }
    }

    pages.push({
      pageNumber: p,
      width: viewport.width,
      height: viewport.height,
      tokens: merged,
    });
  }

  return pages;
}

/**
 * Group tokens into horizontal text lines for legend & fallback parsing.
 */
function groupTokensIntoLines(tokens) {
  const sorted = [...tokens].sort((a, b) =>
    Math.abs(a.y - b.y) < 5 ? a.x - b.x : a.y - b.y
  );
  const lines = [];
  for (const tok of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - tok.y) < 5) {
      last.tokens.push(tok);
      last.text = last.tokens.map((t) => t.str).join(' ');
    } else {
      lines.push({ y: tok.y, tokens: [tok], text: tok.str });
    }
  }
  return lines;
}

/**
 * Parse course legend entries like "CS201 - Data Structures (Lecture)" or "CS201L: DSA Lab (2h)".
 */
function extractCourseLegend(lines) {
  const legend = {};

  for (const line of lines) {
    const text = line.text.trim();
    // Skip lines that look like day schedule rows or time ranges
    if (TIME_RANGE_REGEX.test(text) && !/legend|course|subject/i.test(text)) {
      // Allow legend line only if it explicitly has "Code - Name" format without day token
      if (DAY_PATTERNS.some((d) => d.regex.test(text))) continue;
    }

    const legendMatch = text.match(
      /^([A-Z]{2,5}[-\s]?\d{2,4}[A-Z]{0,2})\s*(?:[-–—:|])\s*(.+)$/
    );
    if (legendMatch) {
      const code = legendMatch[1].replace(/\s+/g, '').toUpperCase();
      let rest = legendMatch[2].trim();

      // Infer type & weight from parenthetical hints
      let type = inferSubjectType(code, rest);
      let weight = type === 'Lab' ? 2 : 1;

      const hrMatch = rest.match(/\(?\b([1-4])\s*(?:h|hr|hrs|hour|hours)\b\)?/i);
      if (hrMatch) weight = parseInt(hrMatch[1], 10);

      // Clean parenthetical metadata from display name
      const cleanName = rest
        .replace(/\((?:lecture|lab|tutorial|practical|[\d\s]+h(?:rs?)?[^)]*)\)/gi, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (cleanName.length >= 3) {
        legend[code] = { code, name: cleanName, type, weight };
      }
    }
  }

  return legend;
}

function inferSubjectType(code = '', nameOrCell = '') {
  const combined = `${code} ${nameOrCell}`.toLowerCase();
  if (
    /\b(lab|laboratory|practical|prac|workshop)\b/.test(combined) ||
    /[0-9]l$/i.test(code.trim())
  ) {
    return 'Lab';
  }
  if (/\b(tut|tutorial)\b/.test(combined) || /[0-9]t$/i.test(code.trim())) {
    return 'Tutorial';
  }
  return 'Lecture';
}

function parseCellText(rawText, legend) {
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  if (!cleaned || IGNORE_CELL_WORDS.test(cleaned)) return null;

  const codeMatch = cleaned.match(COURSE_CODE_REGEX);
  const code = codeMatch ? codeMatch[1].replace(/\s+/g, '').toUpperCase() : null;

  let name = cleaned;
  if (code && legend[code]) {
    name = legend[code].name;
  } else if (code) {
    const stripped = cleaned
      .replace(codeMatch[0], '')
      .replace(/^[-–—:|,\s]+|[-–—:|,\s]+$/g, '')
      .replace(/\((?:\d+h[^)]*|lab|lecture|tutorial)\)/gi, '')
      .trim();
    name = stripped.length >= 3 ? stripped : code;
  }

  const legendEntry = code ? legend[code] : null;
  const type = legendEntry?.type || inferSubjectType(code || '', cleaned);

  let explicitHours = null;
  const hrMatch = cleaned.match(/\b([2-4])\s*(?:h|hr|hrs|hour|hours)\b/i);
  if (hrMatch) explicitHours = parseInt(hrMatch[1], 10);

  const weight = legendEntry?.weight || explicitHours || (type === 'Lab' ? 2 : 1);

  return {
    code: code || makeShortCode(name),
    name,
    type,
    weight,
    explicitHours,
  };
}

function makeShortCode(name) {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 6).toUpperCase();
  return words
    .slice(0, 4)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

/**
 * Detect 2D grid orientation & extract (Day, TimeSlot, Course, Duration) tuples.
 */
function detectFromGrid(tokens, legend) {
  const dayTokens = [];
  const timeTokens = [];

  for (const tok of tokens) {
    const day = matchDayToken(tok.str);
    if (day) {
      dayTokens.push({ ...tok, day });
      continue;
    }
    const tMatch = tok.str.match(TIME_RANGE_REGEX);
    if (tMatch) {
      const normalized = normalizeTimeMatch(tMatch);
      if (normalized) {
        timeTokens.push({ ...tok, ...normalized });
      }
    }
  }

  if (dayTokens.length < 2 || timeTokens.length < 2) {
    return null;
  }

  // Deduplicate day tokens by unique day (keep first/header occurrence)
  const uniqueDays = [];
  const seenDays = new Set();
  for (const dt of dayTokens) {
    if (!seenDays.has(dt.day)) {
      seenDays.add(dt.day);
      uniqueDays.push(dt);
    }
  }

  // Deduplicate time tokens by label
  const uniqueTimes = [];
  const seenTimes = new Set();
  for (const tt of timeTokens) {
    if (!seenTimes.has(tt.label)) {
      seenTimes.add(tt.label);
      uniqueTimes.push(tt);
    }
  }

  // Determine orientation:
  // Days as rows => day tokens vary more in Y than in X; Time tokens vary more in X than in Y
  const daySpreadX =
    Math.max(...uniqueDays.map((d) => d.cx)) - Math.min(...uniqueDays.map((d) => d.cx));
  const daySpreadY =
    Math.max(...uniqueDays.map((d) => d.cy)) - Math.min(...uniqueDays.map((d) => d.cy));
  const timeSpreadX =
    Math.max(...uniqueTimes.map((t) => t.cx)) - Math.min(...uniqueTimes.map((t) => t.cx));
  const timeSpreadY =
    Math.max(...uniqueTimes.map((t) => t.cy)) - Math.min(...uniqueTimes.map((t) => t.cy));

  const daysAreRows = daySpreadY >= daySpreadX && timeSpreadX >= timeSpreadY;
  const daysAreCols = daySpreadX > daySpreadY && timeSpreadY > timeSpreadX;

  if (!daysAreRows && !daysAreCols) {
    return null;
  }

  // Sort headers spatially along their axis
  const sortedDays = [...uniqueDays].sort((a, b) =>
    daysAreRows ? a.cy - b.cy : a.cx - b.cx
  );
  const sortedTimes = [...uniqueTimes].sort((a, b) =>
    daysAreRows ? a.cx - b.cx : a.cy - b.cy
  );

  // Build spatial intervals for each axis
  const buildIntervals = (headers, coordKey) =>
    headers.map((h, idx) => {
      const prev = idx > 0 ? headers[idx - 1][coordKey] : h[coordKey] - 60;
      const next = idx < headers.length - 1 ? headers[idx + 1][coordKey] : h[coordKey] + 60;
      return {
        header: h,
        min: (prev + h[coordKey]) / 2,
        max: (h[coordKey] + next) / 2,
      };
    });

  const dayIntervals = buildIntervals(sortedDays, daysAreRows ? 'cy' : 'cx');
  const timeIntervals = buildIntervals(sortedTimes, daysAreRows ? 'cx' : 'cy');

  const gridMinX = daysAreRows
    ? sortedTimes[0].x - 25
    : sortedDays[0].x - 30;
  const gridMaxX = daysAreRows
    ? sortedTimes[sortedTimes.length - 1].x + sortedTimes[sortedTimes.length - 1].width + 55
    : sortedDays[sortedDays.length - 1].x + sortedDays[sortedDays.length - 1].width + 55;
  const gridMinY = daysAreRows
    ? sortedDays[0].y - 25
    : sortedTimes[0].y - 25;
  const gridMaxY = daysAreRows
    ? sortedDays[sortedDays.length - 1].y + 35
    : sortedTimes[sortedTimes.length - 1].y + 35;

  // Filter body tokens inside the grid excluding header tokens themselves
  const headerSet = new Set([...sortedDays, ...sortedTimes]);
  const bodyTokens = tokens.filter(
    (tok) =>
      !headerSet.has(tok) &&
      tok.cx >= gridMinX &&
      tok.cx <= gridMaxX &&
      tok.cy >= gridMinY &&
      tok.cy <= gridMaxY &&
      !TIME_RANGE_REGEX.test(tok.str) &&
      !matchDayToken(tok.str)
  );

  // Bucket tokens into [dayIdx][timeIdx]
  const buckets = {};
  for (const tok of bodyTokens) {
    const dayCoord = daysAreRows ? tok.cy : tok.cx;
    const timeCoord = daysAreRows ? tok.cx : tok.cy;

    let dIdx = dayIntervals.findIndex((iv) => dayCoord >= iv.min && dayCoord <= iv.max);
    if (dIdx === -1) {
      dIdx = findNearestIdx(dayIntervals, dayCoord, daysAreRows ? 'cy' : 'cx');
    }

    let tIdx = timeIntervals.findIndex((iv) => timeCoord >= iv.min && timeCoord <= iv.max);
    if (tIdx === -1) {
      tIdx = findNearestIdx(timeIntervals, timeCoord, daysAreRows ? 'cx' : 'cy');
    }

    if (dIdx === -1 || tIdx === -1) continue;
    const key = `${dIdx}_${tIdx}`;
    if (!buckets[key]) buckets[key] = [];
    buckets[key].push(tok);
  }

  // Detect columns that are purely LUNCH / BREAK across most days so we skip creating timetable slots for lunch
  const nonBreakTimeIndices = [];
  timeIntervals.forEach((iv, tIdx) => {
    let breakCount = 0;
    let totalCells = 0;
    dayIntervals.forEach((_, dIdx) => {
      const toks = buckets[`${dIdx}_${tIdx}`];
      if (!toks || toks.length === 0) return;
      totalCells += 1;
      const joined = toks.map((t) => t.str).join(' ').trim();
      if (/^(lunch|break|recess|tea\s*break)$/i.test(joined)) {
        breakCount += 1;
      }
    });
    const isBreakCol = totalCells > 0 && breakCount / totalCells >= 0.5;
    if (!isBreakCol) {
      nonBreakTimeIndices.push(tIdx);
    }
  });

  const timeIdxToSlot = {};
  const finalTimeSlots = nonBreakTimeIndices.map((tIdx, orderIdx) => {
    const tObj = sortedTimes[tIdx];
    const slot = {
      id: `slot_pdf_${orderIdx + 1}`,
      label: tObj.label,
      startTime: tObj.startTime,
      endTime: tObj.endTime,
    };
    timeIdxToSlot[tIdx] = { slot, slotOrderIdx: orderIdx };
    return slot;
  });

  const rawEntries = [];
  dayIntervals.forEach((dIv, dIdx) => {
    const dayName = dIv.header.day;
    let skipUntilOrderIdx = -1;

    nonBreakTimeIndices.forEach((tIdx, orderIdx) => {
      if (orderIdx < skipUntilOrderIdx) return;
      const toks = buckets[`${dIdx}_${tIdx}`];
      if (!toks || toks.length === 0) return;

      const cellText = toks
        .sort((a, b) => (Math.abs(a.y - b.y) < 5 ? a.x - b.x : a.y - b.y))
        .map((t) => t.str)
        .join(' ');

      const parsed = parseCellText(cellText, legend);
      if (!parsed) return;

      // Determine multi-slot duration if cell spans into next non-break slot(s) or is a Lab
      let durationSlots = 1;
      const minX = Math.min(...toks.map((t) => t.x));
      const maxX = Math.max(...toks.map((t) => t.x + t.width));

      if (daysAreRows) {
        // Check if text horizontally crosses midpoint into next time column, or if next bucket is empty & subject is Lab
        for (let look = orderIdx + 1; look < nonBreakTimeIndices.length && look < orderIdx + 3; look += 1) {
          const nextTIdx = nonBreakTimeIndices[look];
          const nextToks = buckets[`${dIdx}_${nextTIdx}`];
          const nextInterval = timeIntervals[nextTIdx];
          const crossesBoundary = maxX > nextInterval.min + 8 && minX < nextInterval.max;
          const isExplicitSpan =
            parsed.explicitHours && parsed.explicitHours >= look - orderIdx + 1 && (!nextToks || nextToks.length === 0);
          const isEmptyLabNeighbor =
            parsed.type === 'Lab' &&
            look === orderIdx + 1 &&
            (!nextToks || nextToks.length === 0) &&
            nextTIdx === tIdx + 1;

          if (crossesBoundary || isExplicitSpan || isEmptyLabNeighbor) {
            durationSlots += 1;
          } else {
            break;
          }
        }
      } else if (parsed.explicitHours && parsed.explicitHours > 1) {
        durationSlots = Math.min(3, parsed.explicitHours);
      }

      if (durationSlots > 1) {
        skipUntilOrderIdx = orderIdx + durationSlots;
      }

      rawEntries.push({
        day: dayName,
        slotId: timeIdxToSlot[tIdx].slot.id,
        durationSlots,
        parsed,
      });
    });
  });

  if (rawEntries.length === 0) return null;

  return {
    strategy: daysAreRows ? 'Grid (Days as Rows)' : 'Grid (Days as Columns)',
    confidence: 'high',
    timeSlots: finalTimeSlots,
    rawEntries,
  };
}

function findNearestIdx(intervals, coord, key) {
  let bestIdx = -1;
  let bestDist = Infinity;
  intervals.forEach((iv, idx) => {
    const dist = Math.abs(iv.header[key] - coord);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = idx;
    }
  });
  return bestDist <= 95 ? bestIdx : -1;
}

/**
 * Fallback line-by-line parser for list-style timetable PDFs.
 */
function detectFromLines(lines, legend) {
  let currentDay = null;
  const rawEntries = [];
  const slotMapByLabel = new Map();

  for (const line of lines) {
    const text = line.text.trim();
    if (!text) continue;

    // Check if line starts with or is a Day heading
    for (const item of DAY_PATTERNS) {
      if (item.regex.test(text)) {
        const tCheck = text.match(TIME_RANGE_REGEX);
        if (!tCheck || text.indexOf(tCheck[0]) > 2) {
          currentDay = item.day;
        }
        break;
      }
    }

    const tMatch = text.match(TIME_RANGE_REGEX);
    if (tMatch && currentDay) {
      const normalized = normalizeTimeMatch(tMatch);
      if (!normalized) continue;

      const remainder = text
        .replace(tMatch[0], '')
        .replace(/\b(mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday)\b/gi, '')
        .replace(/^[-–—:|,\s]+|[-–—:|,\s]+$/g, '')
        .trim();

      const parsed = parseCellText(remainder, legend);
      if (!parsed) continue;

      if (!slotMapByLabel.has(normalized.label)) {
        slotMapByLabel.set(normalized.label, {
          id: `slot_pdf_${slotMapByLabel.size + 1}`,
          ...normalized,
        });
      }
      const slot = slotMapByLabel.get(normalized.label);
      rawEntries.push({
        day: currentDay,
        slotId: slot.id,
        durationSlots: parsed.explicitHours || (parsed.type === 'Lab' ? 2 : 1),
        parsed,
      });
    }
  }

  if (rawEntries.length === 0) return null;

  const timeSlots = [...slotMapByLabel.values()]
    .sort((a, b) => a.minutesStart - b.minutesStart)
    .map(({ id, label, startTime, endTime }) => ({ id, label, startTime, endTime }));

  return {
    strategy: 'Line-by-Line Schedule Parser',
    confidence: 'medium',
    timeSlots,
    rawEntries,
  };
}

/**
 * Convert raw detected entries into normalized { subjects, timeSlots, timetable }.
 */
function materializeSchedule(detection) {
  const subjectByCode = new Map();

  detection.rawEntries.forEach(({ durationSlots, parsed }) => {
    const key = parsed.code || parsed.name.toUpperCase();
    if (!subjectByCode.has(key)) {
      const weight =
        durationSlots > 1 ? durationSlots : parsed.weight || (parsed.type === 'Lab' ? 2 : 1);
      subjectByCode.set(key, {
        id: `sub_pdf_${subjectByCode.size + 1}_${key.replace(/[^A-Z0-9]/gi, '').toLowerCase()}`,
        name: parsed.name,
        code: parsed.code,
        type: parsed.type,
        weight,
        initialAttended: 0,
        initialTotal: 0,
      });
    }
  });

  const timetable = {
    Mon: [],
    Tue: [],
    Wed: [],
    Thu: [],
    Fri: [],
    Sat: [],
  };

  detection.rawEntries.forEach(({ day, slotId, durationSlots, parsed }, idx) => {
    if (!DAYS_MON_SAT.includes(day)) return;
    const key = parsed.code || parsed.name.toUpperCase();
    const sub = subjectByCode.get(key);
    if (!sub) return;

    const alreadyInSlot = timetable[day].some((e) => e.slotId === slotId);
    if (alreadyInSlot) return;

    timetable[day].push({
      id: `tt_pdf_${day.toLowerCase()}_${idx + 1}`,
      slotId,
      subjectId: sub.id,
      durationSlots: Math.max(1, durationSlots || 1),
    });
  });

  return {
    strategy: detection.strategy,
    confidence: detection.confidence,
    subjects: [...subjectByCode.values()],
    timeSlots: detection.timeSlots,
    timetable,
  };
}

/**
 * Optional Gemini AI parser for scanned or non-standard timetable PDFs.
 */
async function detectWithGeminiAI(file, extractedText, apiKey) {
  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64Pdf = btoa(binary);

  const prompt = `You are a B.Tech college timetable extraction AI. Extract the weekly Mon-Sat class schedule, time slots, and subjects from this PDF.
Return ONLY valid JSON (no markdown fences) with this exact structure:
{
  "timeSlots": [{ "id": "slot_1", "label": "09:00 – 10:00", "startTime": "09:00", "endTime": "10:00" }],
  "subjects": [{ "id": "sub_1", "code": "CS201", "name": "Data Structures", "type": "Lecture", "weight": 1 }],
  "timetable": {
    "Mon": [{ "id": "tt_1", "slotId": "slot_1", "subjectId": "sub_1", "durationSlots": 1 }],
    "Tue": [], "Wed": [], "Thu": [], "Fri": [], "Sat": []
  }
}
Rules:
- Exclude Lunch/Break slots.
- For 2 or 3 hour Labs, set type="Lab", weight=2 or 3, and durationSlots=2 or 3.
- Use 24-hour HH:MM format for startTime and endTime.
${extractedText ? `\nExtracted text context:\n${extractedText.slice(0, 6000)}` : ''}`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      apiKey.trim()
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: base64Pdf,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API error (${response.status}): ${errText.slice(0, 140)}`);
  }

  const data = await response.json();
  const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawJson) {
    throw new Error('Gemini AI returned an empty response.');
  }

  const parsed = JSON.parse(rawJson);
  const subjects = (parsed.subjects || []).map((s, idx) => ({
    id: s.id || `sub_ai_${idx + 1}`,
    code: (s.code || `SUB${idx + 1}`).toUpperCase(),
    name: s.name || `Course ${idx + 1}`,
    type: ['Lecture', 'Lab', 'Tutorial'].includes(s.type) ? s.type : 'Lecture',
    weight: Math.max(1, Number(s.weight) || 1),
    initialAttended: 0,
    initialTotal: 0,
  }));

  const timetable = { Mon: [], Tue: [], Wed: [], Thu: [], Fri: [], Sat: [] };
  DAYS_MON_SAT.forEach((day) => {
    timetable[day] = Array.isArray(parsed.timetable?.[day])
      ? parsed.timetable[day].map((e, idx) => ({
          id: e.id || `tt_ai_${day}_${idx + 1}`,
          slotId: e.slotId,
          subjectId: e.subjectId,
          durationSlots: Math.max(1, Number(e.durationSlots) || 1),
        }))
      : [];
  });

  return {
    strategy: 'Gemini Vision AI PDF Extraction',
    confidence: 'high',
    subjects,
    timeSlots: parsed.timeSlots || [],
    timetable,
  };
}

/**
 * Main entry point: runs spatial PDF grid & legend extraction,
 * or optional Gemini AI extraction if an API key is provided.
 */
export async function detectTimetableFromPdf(file, { geminiApiKey = '' } = {}) {
  const pages = await extractPdfPages(file);
  const allTokens = pages.flatMap((p) => p.tokens);
  const allLines = pages.flatMap((p) => groupTokensIntoLines(p.tokens));
  const rawText = allLines.map((l) => l.text).join('\n');

  if (geminiApiKey && geminiApiKey.trim().length > 10) {
    return detectWithGeminiAI(file, rawText, geminiApiKey);
  }

  if (allTokens.length === 0) {
    throw new Error(
      'This PDF appears to be a scanned image with no selectable text. Expand "Use Gemini AI" below and paste a Gemini API key to parse scanned PDFs.'
    );
  }

  const legend = extractCourseLegend(allLines);

  // Try page-by-page 2D grid detection first
  for (const page of pages) {
    const gridResult = detectFromGrid(page.tokens, legend);
    if (gridResult) {
      return materializeSchedule(gridResult);
    }
  }

  // Fallback to line-by-line schedule detection
  const lineResult = detectFromLines(allLines, legend);
  if (lineResult) {
    return materializeSchedule(lineResult);
  }

  throw new Error(
    'Could not automatically detect a Mon–Sat timetable grid or time slots in this PDF. Try a text-based timetable PDF or use the optional Gemini AI mode.'
  );
}
