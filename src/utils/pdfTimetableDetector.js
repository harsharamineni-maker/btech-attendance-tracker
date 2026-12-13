import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { DAYS_MON_SAT } from './dateUtils';
import {
  alignEntriesToCanonicalHourlySlots,
  formatClockMinutes,
} from './scheduleEngine';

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

const COURSE_CODE_REGEX = /\b([A-Z]{2,5}\s*\d{2,4}[A-Z]{0,2})\b/;
const COMBINED_CODE_SUBJECT_REGEX =
  /^([A-Z]{2,5}\s*\d{2,4}[A-Z]{0,2})\s*(?:[-–—:]\s*|\s+)(.+)$/i;

const FOOTER_START_REGEX = /^(note|source|remarks|prepared\s+by|disclaimer)\s*:/i;

const MONTHS = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

/**
 * Normalize a matched time range into 24h HH:MM strings + durationMinutes.
 * Inherits AM/PM from end time when omitted on start time (e.g. 4:00-5:55 PM -> 16:00-17:55).
 */
export function normalizeTimeMatch(match) {
  let sh = parseInt(match[1], 10);
  const sm = parseInt(match[2], 10);
  let sAmPm = (match[3] || '').toUpperCase();
  let eh = parseInt(match[4], 10);
  const em = parseInt(match[5], 10);
  const eAmPm = (match[6] || '').toUpperCase();

  if (Number.isNaN(sh) || Number.isNaN(eh) || sm > 59 || em > 59) return null;

  // Inherit AM/PM from end time if start omits it
  if (!sAmPm && eAmPm) {
    if (eAmPm === 'AM') {
      sAmPm = 'AM';
    } else if (eAmPm === 'PM') {
      // If start is 8..11 and end is 12..1 or 12..5 (crossing noon), start is AM
      if (sh >= 8 && sh <= 11 && (eh === 12 || eh < sh)) {
        sAmPm = 'AM';
      } else {
        sAmPm = 'PM';
      }
    }
  }

  if (sAmPm === 'PM' && sh < 12) sh += 12;
  if (sAmPm === 'AM' && sh === 12) sh = 0;
  if (eAmPm === 'PM' && eh < 12) eh += 12;
  if (eAmPm === 'AM' && eh === 12) eh = 0;

  // Fallback college heuristic when neither side specifies AM/PM
  if (!sAmPm && !eAmPm) {
    if (sh >= 1 && sh <= 6) sh += 12;
    if (eh >= 1 && eh <= 7) eh += 12;
  }

  if (eh < sh && eh < 12) eh += 12;
  if (sh > 23 || eh > 23) return null;

  const minutesStart = sh * 60 + sm;
  const minutesEnd = eh * 60 + em;
  const durationMinutes = Math.max(0, minutesEnd - minutesStart);

  const startTime = `${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')}`;
  const endTime = `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`;

  return {
    startTime,
    endTime,
    label: `${startTime} – ${endTime}`,
    minutesStart,
    minutesEnd,
    durationMinutes,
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

function parseDateToken(str) {
  // Match "4 January 2027" or "04 Jan 2027"
  const named = str.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (named) {
    const day = parseInt(named[1], 10);
    const month = MONTHS[named[2].toLowerCase()];
    const year = parseInt(named[3], 10);
    if (month && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  // Match YYYY-MM-DD
  const iso = str.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso[0];
  // Match DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
  if (dmy) {
    const day = parseInt(dmy[1], 10);
    const month = parseInt(dmy[2], 10);
    const year = parseInt(dmy[3], 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
}

/**
 * Auto-extract semester start/end dates from metadata lines like
 * "Semester dates: 4 January 2027 - 10 May 2027".
 */
export function extractSemesterDates(lines) {
  for (const line of lines) {
    const text = line.text.trim();
    if (!/(semester|term|session|duration)\s*(dates?|period)?/i.test(text) && !/\d{4}\s*(?:-|–|to)\s*.*\d{4}/.test(text)) {
      continue;
    }
    const parts = text.split(/\s*(?:-|–|—|\bto\b)\s*/i);
    if (parts.length >= 2) {
      const start = parseDateToken(parts[0]);
      const end = parseDateToken(parts[1]);
      if (start && end && start < end) {
        return { semesterStart: start, semesterEnd: end };
      }
    }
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
      const y = viewport.height - ty; // Convert bottom-up PDF Y to top-down visual Y
      const width = Math.max(6, item.width || str.length * 5);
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

    // Merge tokens that share the exact baseline and almost touch (<= 7px gap)
    tokens.sort((a, b) => (Math.abs(a.y - b.y) < 3.5 ? a.x - b.x : a.y - b.y));
    const merged = [];
    for (const tok of tokens) {
      const prev = merged[merged.length - 1];
      if (
        prev &&
        Math.abs(prev.y - tok.y) < 3.5 &&
        tok.x - (prev.x + prev.width) >= -2 &&
        tok.x - (prev.x + prev.width) <= 7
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
 * Group tokens into visual horizontal lines within a column/page.
 */
function groupTokensIntoLines(tokens) {
  const sorted = [...tokens].sort((a, b) =>
    Math.abs(a.y - b.y) < 4.5 ? a.x - b.x : a.y - b.y
  );
  const lines = [];
  for (const tok of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - tok.y) < 4.5) {
      last.tokens.push(tok);
      last.text = last.tokens.map((t) => t.str).join(' ').replace(/\s+/g, ' ').trim();
      last.maxX = Math.max(last.maxX, tok.x + tok.width);
    } else {
      lines.push({
        y: tok.y,
        minX: tok.x,
        maxX: tok.x + tok.width,
        tokens: [tok],
        text: tok.str,
      });
    }
  }
  return lines;
}

/**
 * Cluster tokens into vertical columns using DAY column anchors or vertical X-gutters.
 * Prevents right-column sections (e.g. TUTORIALS) from interleaving with left-column LECTURES.
 */
function clusterTokensByColumns(tokens, pageWidth) {
  // Find distinct "DAY" header tokens or Day-row tokens aligned in vertical columns
  const dayHeaderTokens = tokens.filter((t) => /^day$/i.test(t.str.trim()));
  const dayAnchorClusters = [];

  if (dayHeaderTokens.length >= 2) {
    const sortedHeaders = [...dayHeaderTokens].sort((a, b) => a.x - b.x);
    sortedHeaders.forEach((h) => {
      const last = dayAnchorClusters[dayAnchorClusters.length - 1];
      if (!last || h.x - last.x > 110) {
        dayAnchorClusters.push({ x: h.x, minY: h.y });
      }
    });
  }

  // Fallback: detect distinct clusters of Day tokens (Mon..Fri) separated horizontally > 140pt
  if (dayAnchorClusters.length < 2) {
    const dayRowTokens = tokens.filter((t) => matchDayToken(t.str));
    const sortedDayToks = [...dayRowTokens].sort((a, b) => a.x - b.x);
    const clusters = [];
    sortedDayToks.forEach((dt) => {
      const matchCluster = clusters.find((c) => Math.abs(c.avgX - dt.x) < 60);
      if (matchCluster) {
        matchCluster.items.push(dt);
        matchCluster.avgX =
          matchCluster.items.reduce((s, item) => s + item.x, 0) /
          matchCluster.items.length;
      } else {
        clusters.push({ avgX: dt.x, items: [dt] });
      }
    });
    const strongClusters = clusters
      .filter((c) => c.items.length >= 2)
      .sort((a, b) => a.avgX - b.avgX);

    if (strongClusters.length >= 2) {
      // Check that they aren't a 2D matrix (where days are spread across top row)
      const firstSpreadY =
        Math.max(...strongClusters[0].items.map((i) => i.y)) -
        Math.min(...strongClusters[0].items.map((i) => i.y));
      if (firstSpreadY > 40) {
        dayAnchorClusters.length = 0;
        strongClusters.forEach((c) => dayAnchorClusters.push({ x: c.avgX }));
      }
    }
  }

  if (dayAnchorClusters.length < 2) {
    return [tokens];
  }

  // Compute column split X boundaries just left of each subsequent DAY column anchor
  const splitXs = [];
  for (let i = 1; i < dayAnchorClusters.length; i += 1) {
    splitXs.push(dayAnchorClusters[i].x - 16);
  }

  // Exclude full-width metadata / footer lines from column clustering if they span across splitXs
  const fullLines = groupTokensIntoLines(tokens);
  const fullWidthLineYs = new Set(
    fullLines
      .filter(
        (l) =>
          (l.maxX - l.minX > pageWidth * 0.6 && FOOTER_START_REGEX.test(l.text)) ||
          /semester\s+dates?/i.test(l.text)
      )
      .map((l) => Math.round(l.y))
  );

  const columns = Array.from({ length: splitXs.length + 1 }, () => []);
  tokens.forEach((tok) => {
    if (fullWidthLineYs.has(Math.round(tok.y))) return;
    let colIdx = 0;
    while (colIdx < splitXs.length && tok.x >= splitXs[colIdx]) {
      colIdx += 1;
    }
    columns[colIdx].push(tok);
  });

  return columns.filter((col) => col.length > 0);
}

/**
 * Parse a section banner line ("LECTURES", "TUTORIALS", "PRACTICALS/LABS").
 */
function detectSectionBanner(lineText) {
  const clean = lineText.trim();
  if (TIME_RANGE_REGEX.test(clean) || clean.length > 48) return null;
  if (/^(practicals?\s*\/\s*labs?|practicals?|labs?|laboratory)(\s+schedule)?$/i.test(clean)) {
    return 'Lab';
  }
  if (/^(tutorials?)(\s+schedule)?$/i.test(clean)) {
    return 'Tutorial';
  }
  if (/^(lectures?)(\s+schedule)?$/i.test(clean)) {
    return 'Lecture';
  }
  return null;
}

/**
 * Detect a table header line such as:
 * - 4-column: "DAY | TIME | COURSE CODE | SUBJECT" -> resets to Lecture
 * - 3-column: "DAY | TIME | CODE + SUBJECT" (or COURSE) -> Tutorial or Lab
 */
function detectTableHeader(line) {
  const text = line.text.trim();
  if (TIME_RANGE_REGEX.test(text)) return null;
  const hasDay = /\bday\b/i.test(text);
  const hasTime = /\btime\b/i.test(text);
  if (!hasDay || !hasTime) return null;

  const hasCourseCodeCol = /\bcourse\s*code\b/i.test(text) || /\bcode\b/i.test(text);
  const hasSubjectCol = /\b(subject|course\s*name|title)\b/i.test(text);

  if (hasCourseCodeCol && hasSubjectCol && !/\+/.test(text)) {
    return { kind: '4col', resetSection: 'Lecture' };
  }
  return { kind: '3col', resetSection: null };
}

/**
 * Parse combined or separated "CODE + SUBJECT" strings into { code, name }.
 */
function parseCodeAndSubject(rawText) {
  const cleaned = rawText
    .replace(/\s+/g, ' ')
    .replace(/^[-–—:|,\s]+/, '')
    .trim();
  if (!cleaned || IGNORE_CELL_WORDS.test(cleaned)) return null;

  const combinedMatch = cleaned.match(COMBINED_CODE_SUBJECT_REGEX);
  if (combinedMatch) {
    const code = combinedMatch[1].replace(/\s+/g, '').toUpperCase();
    const name = combinedMatch[2]
      .replace(/^[-–—:|,\s]+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    return { code, name: name || code };
  }

  // Handle line where code is alone (and title wraps onto next line)
  const codeOnly = cleaned.match(/^([A-Z]{2,5}\s*\d{2,4}[A-Z]{0,2})$/i);
  if (codeOnly) {
    return {
      code: codeOnly[1].replace(/\s+/g, '').toUpperCase(),
      name: '',
    };
  }

  const anyCode = cleaned.match(COURSE_CODE_REGEX);
  if (anyCode) {
    const code = anyCode[1].replace(/\s+/g, '').toUpperCase();
    const name = cleaned
      .replace(anyCode[0], '')
      .replace(/^[-–—:|,\s]+|[-–—:|,\s]+$/g, '')
      .trim();
    return { code, name: name || code };
  }

  return {
    code: makeShortCode(cleaned),
    name: cleaned,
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

function inferSubjectTypeFromText(code = '', text = '') {
  const combined = `${code} ${text}`.toLowerCase();
  if (/\b(lab|laboratory|practical|prac|workshop)\b/.test(combined)) {
    return 'Lab';
  }
  if (/\b(tut|tutorial)\b/.test(combined)) {
    return 'Tutorial';
  }
  if (/\b(lecture)\b/.test(combined)) {
    return 'Lecture';
  }
  return null;
}

/**
 * Parse a single vertical column's lines using section banners, table headers,
 * hard duration safeguards, wrapped continuation merging, and footer ignoring.
 */
function parseColumnLines(lines) {
  let activeSection = null; // 'Lecture' | 'Tutorial' | 'Lab'
  let columnMode = null; // '4col' | '3col'
  let currentDay = null;
  let lastRow = null;
  let inFooterNote = false;
  const rows = [];

  for (const line of lines) {
    const text = line.text.trim();
    if (!text) continue;

    // Ignore footer lines starting with Note: or Source: (and their wrapped lines)
    if (FOOTER_START_REGEX.test(text)) {
      inFooterNote = true;
      lastRow = null;
      continue;
    }

    // Section banner resets footer state and updates activeSection
    const banner = detectSectionBanner(text);
    if (banner) {
      activeSection = banner;
      inFooterNote = false;
      currentDay = null;
      lastRow = null;
      continue;
    }

    // Table column header resets footer state & clarifies section
    const header = detectTableHeader(line);
    if (header) {
      columnMode = header.kind;
      if (header.resetSection) {
        activeSection = header.resetSection;
      }
      inFooterNote = false;
      currentDay = null;
      lastRow = null;
      continue;
    }

    if (inFooterNote) continue;
    if (/semester\s+dates?/i.test(text) || /^page\s+\d+/i.test(text)) continue;

    const timeMatch = text.match(TIME_RANGE_REGEX);
    if (timeMatch) {
      const normalizedTime = normalizeTimeMatch(timeMatch);
      if (!normalizedTime) continue;

      const matchIdx = text.indexOf(timeMatch[0]);
      const beforeTime = text.slice(0, matchIdx).trim();
      const afterTime = text.slice(matchIdx + timeMatch[0].length).trim();

      if (beforeTime) {
        const dayFound = matchDayToken(beforeTime);
        if (dayFound) currentDay = dayFound;
      }

      if (!currentDay) continue;
      if (!afterTime || IGNORE_CELL_WORDS.test(afterTime)) {
        lastRow = null;
        continue;
      }

      const parsedCourse = parseCodeAndSubject(afterTime);
      if (!parsedCourse) {
        lastRow = null;
        continue;
      }

      // Determine type & weight with hard time-range duration safeguard
      const explicitInRow = inferSubjectTypeFromText(parsedCourse.code, afterTime);
      let type = activeSection || 'Lecture';
      if (normalizedTime.durationMinutes >= 90) {
        if (explicitInRow === 'Lecture' || explicitInRow === 'Tutorial') {
          type = explicitInRow;
        } else {
          type = 'Lab';
        }
      } else {
        if (activeSection === 'Tutorial') {
          type = 'Tutorial';
        } else if (activeSection === 'Lecture' || columnMode === '4col') {
          type = 'Lecture';
        } else if (explicitInRow) {
          type = explicitInRow;
        } else if (normalizedTime.minutesStart >= 14 * 60 && normalizedTime.minutesStart < 16 * 60) {
          type = 'Tutorial';
        } else {
          type = 'Lecture';
        }
      }

      const weight =
        type === 'Lab'
          ? Math.max(2, Math.round(normalizedTime.durationMinutes / 60) || 2)
          : 1;

      const rowObj = {
        day: currentDay,
        time: normalizedTime,
        code: parsedCourse.code,
        name: parsedCourse.name,
        type,
        weight,
        lastY: line.y,
      };
      rows.push(rowObj);
      lastRow = rowObj;
      continue;
    }

    // No time match on this line: check if it's a standalone Day label or a wrapped continuation
    const standaloneDay = matchDayToken(text);
    if (standaloneDay) {
      currentDay = standaloneDay;
      lastRow = null;
      continue;
    }

    // Merge wrapped continuation line into previous row's subject title
    if (
      lastRow &&
      line.y - lastRow.lastY <= 24 &&
      !IGNORE_CELL_WORDS.test(text) &&
      !/^\d+$/.test(text)
    ) {
      lastRow.name = lastRow.name ? `${lastRow.name} ${text}` : text;
      lastRow.lastY = line.y;
    }
  }

  return rows;
}

/**
 * Detect multi-column / multi-section row-based timetables (like VNIT CSE).
 */
function detectMultiSectionColumns(pages) {
  const allEntries = [];
  let semesterDates = null;

  for (const page of pages) {
    const fullPageLines = groupTokensIntoLines(page.tokens);
    if (!semesterDates) {
      semesterDates = extractSemesterDates(fullPageLines);
    }

    const columns = clusterTokensByColumns(page.tokens, page.width);
    columns.forEach((colTokens) => {
      const colLines = groupTokensIntoLines(colTokens);
      const parsedRows = parseColumnLines(colLines);
      allEntries.push(...parsedRows);
    });
  }

  if (allEntries.length === 0) return null;

  // Build sorted, unique normalized time slots without collisions
  const slotByLabel = new Map();
  allEntries.forEach((row) => {
    if (!slotByLabel.has(row.time.label)) {
      slotByLabel.set(row.time.label, row.time);
    }
  });

  const sortedSlots = [...slotByLabel.values()].sort((a, b) =>
    a.minutesStart !== b.minutesStart
      ? a.minutesStart - b.minutesStart
      : a.minutesEnd - b.minutesEnd
  );

  const timeSlots = sortedSlots.map((t, idx) => ({
    id: `slot_pdf_${idx + 1}`,
    label: t.label,
    startTime: t.startTime,
    endTime: t.endTime,
    durationMinutes: t.durationMinutes,
  }));

  const slotIdByLabel = Object.fromEntries(timeSlots.map((s) => [s.label, s.id]));

  const rawEntries = allEntries.map((row) => ({
    day: row.day,
    slotId: slotIdByLabel[row.time.label],
    code: row.code,
    name: row.name || row.code,
    type: row.type,
    weight: row.weight,
    durationSlots: 1,
    durationMinutes: row.time.durationMinutes,
  }));

  return {
    strategy: 'Multi-Section Column Parser',
    confidence: 'high',
    semesterDates,
    timeSlots,
    rawEntries,
  };
}

/**
 * Parse course legend entries like "CS201 - Data Structures (Lecture)".
 */
function extractCourseLegend(lines) {
  const legend = {};
  for (const line of lines) {
    const text = line.text.trim();
    if (TIME_RANGE_REGEX.test(text) && !/legend|course|subject/i.test(text)) {
      if (DAY_PATTERNS.some((d) => d.regex.test(text))) continue;
    }
    const legendMatch = text.match(
      /^([A-Z]{2,5}[-\s]?\d{2,4}[A-Z]{0,2})\s*(?:[-–—:|])\s*(.+)$/
    );
    if (legendMatch) {
      const code = legendMatch[1].replace(/\s+/g, '').toUpperCase();
      const rest = legendMatch[2].trim();
      const type = inferSubjectTypeFromText(code, rest) || (/[0-9]l$/i.test(code) ? 'Lab' : 'Lecture');
      let weight = type === 'Lab' ? 2 : 1;
      const hrMatch = rest.match(/\(?\b([1-4])\s*(?:h|hr|hrs|hour|hours)\b\)?/i);
      if (hrMatch) weight = parseInt(hrMatch[1], 10);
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

/**
 * Fallback 2D matrix grid detector (Days as Rows vs Time Slots as Columns, or vice versa).
 */
function detectFromMatrixGrid(tokens, legend, semesterDates) {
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

  if (dayTokens.length < 2 || timeTokens.length < 2) return null;

  const uniqueDays = [];
  const seenDays = new Set();
  for (const dt of dayTokens) {
    if (!seenDays.has(dt.day)) {
      seenDays.add(dt.day);
      uniqueDays.push(dt);
    }
  }

  const uniqueTimes = [];
  const seenTimes = new Set();
  for (const tt of timeTokens) {
    if (!seenTimes.has(tt.label)) {
      seenTimes.add(tt.label);
      uniqueTimes.push(tt);
    }
  }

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
  if (!daysAreRows && !daysAreCols) return null;

  const sortedDays = [...uniqueDays].sort((a, b) =>
    daysAreRows ? a.cy - b.cy : a.cx - b.cx
  );
  const sortedTimes = [...uniqueTimes].sort((a, b) =>
    daysAreRows ? a.cx - b.cx : a.cy - b.cy
  );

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

  const gridMinX = daysAreRows ? sortedTimes[0].x - 25 : sortedDays[0].x - 30;
  const gridMaxX = daysAreRows
    ? sortedTimes[sortedTimes.length - 1].x + sortedTimes[sortedTimes.length - 1].width + 55
    : sortedDays[sortedDays.length - 1].x + sortedDays[sortedDays.length - 1].width + 55;
  const gridMinY = daysAreRows ? sortedDays[0].y - 25 : sortedTimes[0].y - 25;
  const gridMaxY = daysAreRows
    ? sortedDays[sortedDays.length - 1].y + 35
    : sortedTimes[sortedTimes.length - 1].y + 35;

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

  const buckets = {};
  for (const tok of bodyTokens) {
    const dayCoord = daysAreRows ? tok.cy : tok.cx;
    const timeCoord = daysAreRows ? tok.cx : tok.cy;
    let dIdx = dayIntervals.findIndex((iv) => dayCoord >= iv.min && dayCoord <= iv.max);
    if (dIdx === -1) dIdx = findNearestIdx(dayIntervals, dayCoord, daysAreRows ? 'cy' : 'cx');
    let tIdx = timeIntervals.findIndex((iv) => timeCoord >= iv.min && timeCoord <= iv.max);
    if (tIdx === -1) tIdx = findNearestIdx(timeIntervals, timeCoord, daysAreRows ? 'cx' : 'cy');
    if (dIdx === -1 || tIdx === -1) continue;
    const key = `${dIdx}_${tIdx}`;
    if (!buckets[key]) buckets[key] = [];
    buckets[key].push(tok);
  }

  const nonBreakTimeIndices = [];
  timeIntervals.forEach((_, tIdx) => {
    let breakCount = 0;
    let totalCells = 0;
    dayIntervals.forEach((__, dIdx) => {
      const toks = buckets[`${dIdx}_${tIdx}`];
      if (!toks || toks.length === 0) return;
      totalCells += 1;
      const joined = toks.map((t) => t.str).join(' ').trim();
      if (/^(lunch|break|recess|tea\s*break)$/i.test(joined)) breakCount += 1;
    });
    if (!(totalCells > 0 && breakCount / totalCells >= 0.5)) {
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
      durationMinutes: tObj.durationMinutes,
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
      if (!cellText || IGNORE_CELL_WORDS.test(cellText)) return;

      const parsed = parseCodeAndSubject(cellText);
      if (!parsed) return;

      const legendEntry = legend[parsed.code];
      const name = legendEntry?.name || parsed.name || parsed.code;
      const type =
        legendEntry?.type ||
        inferSubjectTypeFromText(parsed.code, cellText) ||
        (/[0-9]l$/i.test(parsed.code) ? 'Lab' : 'Lecture');

      let durationSlots = 1;
      const minX = Math.min(...toks.map((t) => t.x));
      const maxX = Math.max(...toks.map((t) => t.x + t.width));
      const hrMatch = cellText.match(/\b([2-4])\s*(?:h|hr|hrs|hour|hours)\b/i);
      const explicitHours = hrMatch ? parseInt(hrMatch[1], 10) : null;

      if (daysAreRows) {
        for (
          let look = orderIdx + 1;
          look < nonBreakTimeIndices.length && look < orderIdx + 3;
          look += 1
        ) {
          const nextTIdx = nonBreakTimeIndices[look];
          const nextToks = buckets[`${dIdx}_${nextTIdx}`];
          const nextInterval = timeIntervals[nextTIdx];
          const crossesBoundary = maxX > nextInterval.min + 8 && minX < nextInterval.max;
          const isExplicitSpan =
            explicitHours &&
            explicitHours >= look - orderIdx + 1 &&
            (!nextToks || nextToks.length === 0);
          const isEmptyLabNeighbor =
            type === 'Lab' &&
            look === orderIdx + 1 &&
            (!nextToks || nextToks.length === 0) &&
            nextTIdx === tIdx + 1;

          if (crossesBoundary || isExplicitSpan || isEmptyLabNeighbor) {
            durationSlots += 1;
          } else {
            break;
          }
        }
      } else if (explicitHours && explicitHours > 1) {
        durationSlots = Math.min(3, explicitHours);
      }

      if (durationSlots > 1) {
        skipUntilOrderIdx = orderIdx + durationSlots;
      }

      const weight =
        durationSlots > 1 ? durationSlots : legendEntry?.weight || (type === 'Lab' ? 2 : 1);

      rawEntries.push({
        day: dayName,
        slotId: timeIdxToSlot[tIdx].slot.id,
        code: parsed.code,
        name,
        type,
        weight,
        durationSlots,
        durationMinutes: sortedTimes[tIdx].durationMinutes * durationSlots,
      });
    });
  });

  if (rawEntries.length === 0) return null;

  return {
    strategy: daysAreRows ? 'Grid (Days as Rows)' : 'Grid (Days as Columns)',
    confidence: 'high',
    semesterDates,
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
 * Materialize raw detected entries into separate subjects keyed by `${code}::${type}`
 * and a clean Mon–Sat timetable. Supports optional "Count Tutorials together with Lectures"
 * while keeping Labs strictly separate.
 */
export function materializeSchedule(
  detection,
  { countTutorialsWithLectures = false } = {}
) {
  const subjectByKey = new Map();
  const slotById = Object.fromEntries((detection.timeSlots || []).map((s) => [s.id, s]));

  (detection.rawEntries || []).forEach((entry) => {
    const effectiveType =
      countTutorialsWithLectures && entry.type === 'Tutorial' ? 'Lecture' : entry.type;
    const key = `${entry.code}::${effectiveType}`;
    const conf = entry.confidence || 'high';

    if (!subjectByKey.has(key)) {
      const baseName = entry.baseName || entry.name || entry.code;
      let displayName = baseName;
      if (effectiveType === 'Tutorial' && !/\btutorial\b/i.test(baseName)) {
        displayName = `${baseName} (Tutorial)`;
      } else if (effectiveType === 'Lab' && !/\b(lab|practical)\b/i.test(baseName)) {
        displayName = `${baseName} (Lab)`;
      }

      const weight =
        effectiveType === 'Lab'
          ? Math.max(2, Number(entry.weight) || Number(entry.durationSlots) || 2)
          : Math.max(1, Number(entry.weight) || 1);

      subjectByKey.set(key, {
        id: `sub_pdf_${subjectByKey.size + 1}_${key.replace(/[^A-Z0-9]/gi, '_').toLowerCase()}`,
        subjectKey: key,
        code: entry.code,
        name: displayName,
        baseName,
        type: effectiveType,
        weight,
        examSlot: entry.examSlot || null,
        batches: [...(entry.batches || [])],
        initialAttended: 0,
        initialTotal: 0,
        hasLowConfidence: conf !== 'high',
        confidence: conf,
        reasons: entry.reason ? [entry.reason] : [],
      });
    } else {
      const existing = subjectByKey.get(key);
      if (!existing.examSlot && entry.examSlot) {
        existing.examSlot = entry.examSlot;
      }
      if (Array.isArray(entry.batches) && entry.batches.length > 0) {
        const merged = new Set([...(existing.batches || []), ...entry.batches]);
        existing.batches = [...merged];
      }
      if (conf !== 'high') {
        existing.hasLowConfidence = true;
        if (conf === 'low' || existing.confidence === 'high') {
          existing.confidence = conf;
        }
        if (entry.reason && !existing.reasons.includes(entry.reason)) {
          existing.reasons.push(entry.reason);
        }
      }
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

  (detection.rawEntries || []).forEach((entry, idx) => {
    if (!DAYS_MON_SAT.includes(entry.day)) return;
    const effectiveType =
      countTutorialsWithLectures && entry.type === 'Tutorial' ? 'Lecture' : entry.type;
    const key = `${entry.code}::${effectiveType}`;
    const sub = subjectByKey.get(key);
    if (!sub) return;

    const alreadySame = timetable[entry.day].some(
      (e) => e.slotId === entry.slotId && e.subjectId === sub.id
    );
    if (alreadySame) return;

    const slot = slotById[entry.slotId];
    const span = Math.max(1, Number(entry.span ?? entry.durationSlots) || 1);
    timetable[entry.day].push({
      id: `tt_pdf_${entry.day.toLowerCase()}_${idx + 1}`,
      slotId: entry.slotId,
      subjectId: sub.id,
      span,
      durationSlots: span,
      startTime: entry.startTime || slot?.startTime || null,
      endTime: entry.endTime || slot?.endTime || null,
      customWeight: sub.weight > 1 && span === 1 ? sub.weight : null,
      batches: Array.isArray(entry.batches) ? entry.batches : [],
      room: entry.room || null,
      confidence: entry.confidence || 'high',
      reason: entry.reason || null,
      slotLabel: entry.mergedLabel || slot?.label || null,
    });
  });

  // Ensure every day's timetable entries are strictly sorted chronologically
  const slotIdxMap = new Map(
    (detection.timeSlots || []).map((s, idx) => [s.id, idx])
  );
  DAYS_MON_SAT.forEach((day) => {
    timetable[day].sort((a, b) => {
      const idxA = slotIdxMap.get(a.slotId) ?? 999;
      const idxB = slotIdxMap.get(b.slotId) ?? 999;
      if (idxA !== idxB) return idxA - idxB;
      return String(a.startTime || '').localeCompare(String(b.startTime || ''));
    });
  });

  return {
    mode: detection.mode || 'local',
    strategy: detection.strategy,
    detectedFormat: detection.detectedFormat || null,
    confidence: detection.confidence || 'high',
    fallbackNotice: detection.fallbackNotice || null,
    warnings: Array.isArray(detection.warnings) ? detection.warnings : [],
    detectedBatchesOrSections: Array.isArray(detection.detectedBatchesOrSections)
      ? detection.detectedBatchesOrSections
      : [],
    semesterDates: detection.semesterDates || null,
    rawEntries: detection.rawEntries || [],
    subjects: [...subjectByKey.values()],
    timeSlots: detection.timeSlots || [],
    timetable,
  };
}

/**
 * Compress an HTMLCanvasElement or HTMLImageElement to JPEG (<= maxDim on longest side, quality 0.82).
 */
function compressSourceToJpeg(source, srcWidth, srcHeight, maxDim = 1600, quality = 0.82) {
  const scale = Math.min(1, maxDim / Math.max(1, srcWidth, srcHeight));
  const targetW = Math.max(1, Math.round(srcWidth * scale));
  const targetH = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  // White backdrop ensures transparent PNGs render cleanly as JPEG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return {
    dataUrl,
    imageBase64: dataUrl.split(',')[1] || '',
    mimeType: 'image/jpeg',
  };
}

function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode uploaded image file.'));
    };
    img.src = url;
  });
}

function extractPageTokensAndText(textContent, viewportHeight) {
  const tokens = [];
  textContent.items.forEach((item) => {
    const str = (item.str || '').replace(/\s+/g, ' ').trim();
    if (!str) return;
    const [, , , , tx, ty] = item.transform;
    const x = tx;
    const y = viewportHeight - ty;
    const width = Math.max(6, item.width || str.length * 5);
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

  tokens.sort((a, b) => (Math.abs(a.y - b.y) < 3.5 ? a.x - b.x : a.y - b.y));
  const merged = [];
  for (const tok of tokens) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Math.abs(prev.y - tok.y) < 3.5 &&
      tok.x - (prev.x + prev.width) >= -2 &&
      tok.x - (prev.x + prev.width) <= 7
    ) {
      prev.str = `${prev.str} ${tok.str}`.replace(/\s+/g, ' ').trim();
      prev.width = tok.x + tok.width - prev.x;
      prev.cx = prev.x + prev.width / 2;
    } else {
      merged.push({ ...tok });
    }
  }

  const lines = groupTokensIntoLines(merged);
  const extractedText = lines.map((l) => l.text).join('\n');
  return { tokens: merged, extractedText };
}

/**
 * Prepare an uploaded PDF or image screenshot for preview, optional page picking, and Vision AI analysis.
 */
export async function prepareTimetableUpload(file) {
  if (!file) throw new Error('No file provided.');
  const nameLower = (file.name || '').toLowerCase();
  const isPdf = file.type === 'application/pdf' || nameLower.endsWith('.pdf');
  const isImage =
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp)$/i.test(nameLower);

  if (!isPdf && !isImage) {
    throw new Error('Unsupported file format. Upload a .pdf timetable or .png / .jpg / .webp screenshot.');
  }

  if (isImage) {
    const img = await loadImageFile(file);
    const compressed = compressSourceToJpeg(img, img.naturalWidth || img.width, img.naturalHeight || img.height, 1600, 0.82);
    return {
      kind: 'image',
      fileName: file.name || 'timetable-screenshot.jpg',
      totalPages: 1,
      pages: [
        {
          pageNumber: 1,
          previewUrl: compressed.dataUrl,
          imageBase64: compressed.imageBase64,
          mimeType: compressed.mimeType,
          extractedText: '',
        },
      ],
      rawPdfPages: null,
      pdfBytes: null,
    };
  }

  const buffer = await file.arrayBuffer();
  const pdfBytes = new Uint8Array(buffer);
  const pdf = await pdfjsLib.getDocument({ data: pdfBytes.slice() }).promise;
  const maxRenderPages = Math.min(pdf.numPages, 12);
  const pages = [];

  for (let p = 1; p <= maxRenderPages; p += 1) {
    const page = await pdf.getPage(p);
    const baseVp = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();
    const { tokens, extractedText } = extractPageTokensAndText(textContent, baseVp.height);

    // Render crisp thumbnail preview (~460px max side)
    const thumbScale = Math.min(1.4, 460 / Math.max(1, baseVp.width, baseVp.height));
    const thumbVp = page.getViewport({ scale: thumbScale });
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = Math.max(1, Math.round(thumbVp.width));
    thumbCanvas.height = Math.max(1, Math.round(thumbVp.height));
    const thumbCtx = thumbCanvas.getContext('2d');
    thumbCtx.fillStyle = '#FFFFFF';
    thumbCtx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
    await page.render({ canvasContext: thumbCtx, viewport: thumbVp }).promise;
    const previewUrl = thumbCanvas.toDataURL('image/jpeg', 0.78);

    pages.push({
      pageNumber: p,
      width: baseVp.width,
      height: baseVp.height,
      tokens,
      extractedText,
      previewUrl,
    });
  }

  return {
    kind: 'pdf',
    fileName: file.name || 'timetable.pdf',
    totalPages: pdf.numPages,
    pages,
    rawPdfPages: pages,
    pdfBytes,
  };
}

/**
 * Encode selected pages into <=maxDim JPEG base64 payloads for Vision APIs.
 */
export async function encodeSelectedPagesForVision(
  prepared,
  selectedPageNumbers,
  { maxDim = 1600, quality = 0.82, maxPages = 4 } = {}
) {
  if (prepared.kind === 'image') {
    const p = prepared.pages[0];
    return [
      {
        pageNumber: 1,
        imageBase64: p.imageBase64,
        mimeType: p.mimeType,
        extractedText: p.extractedText || '',
      },
    ];
  }

  const chosen = (selectedPageNumbers?.length
    ? selectedPageNumbers
    : prepared.pages.slice(0, 2).map((p) => p.pageNumber)
  ).slice(0, maxPages);

  const pdf = await pdfjsLib.getDocument({ data: prepared.pdfBytes.slice() }).promise;
  const encoded = [];

  for (const pageNo of chosen) {
    const pageMeta = prepared.pages.find((p) => p.pageNumber === pageNo);
    const page = await pdf.getPage(pageNo);
    const baseVp = page.getViewport({ scale: 1 });
    const renderScale = Math.min(3.5, maxDim / Math.max(1, baseVp.width, baseVp.height));
    const vp = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;

    const compressed = compressSourceToJpeg(canvas, canvas.width, canvas.height, maxDim, quality);
    encoded.push({
      pageNumber: pageNo,
      imageBase64: compressed.imageBase64,
      mimeType: compressed.mimeType,
      extractedText: pageMeta?.extractedText || '',
    });
  }

  return encoded;
}

function normalizeClock24(rawTime) {
  if (!rawTime || typeof rawTime !== 'string') return null;
  const cleaned = rawTime.trim().toUpperCase();
  const m = cleaned.match(/(\d{1,2})[:.](\d{2})\s*(AM|PM)?/i);
  if (!m) return null;
  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  const ampm = (m[3] || '').toUpperCase();
  if (Number.isNaN(hh) || Number.isNaN(mm) || mm > 59) return null;
  if (ampm === 'PM' && hh < 12) hh += 12;
  if (ampm === 'AM' && hh === 12) hh = 0;
  if (hh > 23) return null;
  return {
    hhmm: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
    minutes: hh * 60 + mm,
  };
}

/**
 * Post-validate, deduplicate, sort timeSlots chronologically, and normalize Gemini Vision AI JSON.
 */
export function normalizeVisionResponse(
  aiJson,
  { countTutorialsWithLectures = false } = {}
) {
  const subjectsMetaByKey = new Map();
  const subjectsMetaByCode = new Map();

  (Array.isArray(aiJson?.subjects) ? aiJson.subjects : []).forEach((s) => {
    const code = (s?.code || '').replace(/\s+/g, '').toUpperCase();
    const type = ['Lecture', 'Tutorial', 'Lab'].includes(s?.type) ? s.type : 'Lecture';
    const name = (s?.name || code || 'Course').trim();
    const weight = Math.max(1, Math.min(4, Number(s?.weight) || (type === 'Lab' ? 2 : 1)));
    const examSlot = s?.examSlot ? String(s.examSlot).trim().toUpperCase() : null;
    if (!code) return;
    const meta = { code, name, type, weight, examSlot };
    subjectsMetaByKey.set(`${code}::${type}`, meta);
    if (!subjectsMetaByCode.has(code)) subjectsMetaByCode.set(code, meta);
  });

  const catalogByCode = new Map();
  (Array.isArray(aiJson?.courseCatalog) ? aiJson.courseCatalog : []).forEach((c) => {
    const code = (c?.code || '').replace(/\s+/g, '').toUpperCase();
    if (!code) return;
    catalogByCode.set(code, {
      code,
      fullName: (c?.fullName || code).trim(),
      examSlot: c?.examSlot ? String(c.examSlot).trim().toUpperCase() : null,
    });
  });

  const normalizedEntries = [];
  const dedupeSet = new Set();

  const normalizeClientBatchTokens = (rawBatches) => {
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
  };

  // Client-side JS slash-expansion safety net
  const expandedInputEntries = [];
  (Array.isArray(aiJson?.entries) ? aiJson.entries : []).forEach((ent) => {
    if (!ent) return;
    const rawCode = String(ent.subjectCode || '')
      .replace(/\s*\/\s*/g, '/')
      .trim();
    const rawName = String(ent.subjectName || rawCode)
      .replace(/\s*\/\s*/g, '/')
      .trim();
    const batches = normalizeClientBatchTokens(ent.batches ?? ent.batch);

    if (rawCode.includes('/')) {
      const codes = rawCode
        .split('/')
        .map((c) => c.replace(/\s+/g, '').toUpperCase())
        .filter(Boolean);
      const names = rawName.includes('/')
        ? rawName.split('/').map((n) => n.trim()).filter(Boolean)
        : [];
      if (codes.length > 1 && codes.length === batches.length) {
        codes.forEach((c, idx) => {
          expandedInputEntries.push({
            ...ent,
            subjectCode: c,
            subjectName: names[idx] || c,
            batches: [batches[idx]],
          });
        });
        return;
      }
      if (codes.length > 1) {
        codes.forEach((c, idx) => {
          expandedInputEntries.push({
            ...ent,
            subjectCode: c,
            subjectName: names[idx] || c,
            batches,
            confidence: 'low',
            reason:
              batches.length === 0
                ? 'Multiple slash-separated codes in one cell — verify which belongs to your batch'
                : 'Slash-separated codes count differed from batches count — verify batch assignment',
          });
        });
        return;
      }
    }
    expandedInputEntries.push({ ...ent, batches });
  });

  expandedInputEntries.forEach((ent) => {
    const day = DAYS_MON_SAT.find((d) => d.toLowerCase() === String(ent?.day || '').slice(0, 3).toLowerCase());
    if (!day) return;

    const start = normalizeClock24(ent?.startTime);
    let end = normalizeClock24(ent?.endTime);
    if (!start) return;
    if (!end || end.minutes <= start.minutes) {
      const fallbackMins = start.minutes + 55;
      end = {
        hhmm: formatClockMinutes(fallbackMins),
        minutes: fallbackMins,
      };
    }

    let durationMinutes = Math.max(30, end.minutes - start.minutes);
    const code = (ent?.subjectCode || '').replace(/\s+/g, '').toUpperCase() || makeShortCode(ent?.subjectName || 'COURSE');
    let type = ['Lecture', 'Tutorial', 'Lab'].includes(ent?.type) ? ent.type : 'Lecture';
    if (durationMinutes >= 90 && type === 'Lecture' && !/\blecture\b/i.test(ent?.subjectName || '')) {
      type = 'Lab';
    }

    const matchedMeta =
      subjectsMetaByKey.get(`${code}::${type}`) || subjectsMetaByCode.get(code);
    const catalogMeta = catalogByCode.get(code);
    const name = (catalogMeta?.fullName || ent?.subjectName || matchedMeta?.name || code).trim();
    const examSlot = matchedMeta?.examSlot || catalogMeta?.examSlot || null;
    const weight =
      type === 'Lab'
        ? Math.max(2, Number(ent?.weight) || Math.round(durationMinutes / 60) || 2)
        : Math.max(1, Number(ent?.weight) || 1);

    // Ensure multi-hour Labs with truncated endTime (e.g. 10:00–10:55 + weight 2) expand cleanly to 11:55
    const labSpan =
      type === 'Lab' || weight >= 2
        ? Math.max(Number(ent?.span) || 1, Math.round(weight || 2), 2)
        : Math.max(1, Number(ent?.span) || 1);
    if ((type === 'Lab' || weight >= 2) && durationMinutes < 90) {
      const expandedEndMins = start.minutes + labSpan * 60 - 5;
      end = {
        hhmm: formatClockMinutes(expandedEndMins),
        minutes: expandedEndMins,
      };
      durationMinutes = Math.max(30, end.minutes - start.minutes);
    }
    const batches = Array.isArray(ent?.batches) ? ent.batches : [];

    // NEVER dedupe solely by (day, startTime): preserve separate batches (e.g. P1 vs P2)
    const dedupeKey = `${day}|${start.hhmm}|${code}|${type}|${[...batches].sort().join(',')}`;
    if (dedupeSet.has(dedupeKey)) return;
    dedupeSet.add(dedupeKey);

    const label = `${start.hhmm} – ${end.hhmm}`;

    normalizedEntries.push({
      day,
      slotLabel: label,
      startTime: start.hhmm,
      endTime: end.hhmm,
      minutesStart: start.minutes,
      minutesEnd: end.minutes,
      code,
      name,
      type,
      weight,
      examSlot,
      batches,
      durationSlots: 1,
      durationMinutes,
      room: ent?.room || null,
      confidence: ['high', 'medium', 'low'].includes(ent?.confidence) ? ent.confidence : 'high',
      reason: ent?.reason || null,
    });
  });

  if (normalizedEntries.length === 0) {
    throw new Error(
      'No Mon–Sat class sessions could be detected from the selected pages. Check your page selection or batch filter.'
    );
  }

  const { timeSlots, alignedEntries } = alignEntriesToCanonicalHourlySlots(normalizedEntries);

  const slotIdByLabel = Object.fromEntries(timeSlots.map((s) => [s.label, s.id]));
  const rawEntries = alignedEntries.map((ent) => ({
    ...ent,
    slotId: slotIdByLabel[ent.slotLabel] || timeSlots[0]?.id,
  }));

  const isoRegex = /^\d{4}-\d{2}-\d{2}$/;
  const semesterStart = isoRegex.test(aiJson?.semesterStart || '') ? aiJson.semesterStart : null;
  const semesterEnd = isoRegex.test(aiJson?.semesterEnd || '') ? aiJson.semesterEnd : null;
  const semesterDates =
    semesterStart || semesterEnd ? { semesterStart, semesterEnd } : null;

  const formatLabels = {
    grid: 'Grid Matrix',
    list: 'Row List',
    multi_column: 'Multi-Column List',
    slot_matrix: 'Slot-Code Matrix',
    screenshot: 'Screenshot',
  };
  const fmt = formatLabels[aiJson?.detectedFormat] || 'Universal Layout';

  return materializeSchedule(
    {
      mode: 'vision_ai',
      strategy: `Vision AI · ${fmt}`,
      detectedFormat: aiJson?.detectedFormat || 'screenshot',
      confidence: rawEntries.some((e) => e.confidence === 'low')
        ? 'medium'
        : 'high',
      warnings: Array.isArray(aiJson?.warnings) ? aiJson.warnings.filter(Boolean) : [],
      detectedBatchesOrSections: Array.isArray(aiJson?.detectedBatchesOrSections)
        ? aiJson.detectedBatchesOrSections.filter(Boolean)
        : [],
      semesterDates,
      timeSlots,
      rawEntries,
    },
    { countTutorialsWithLectures }
  );
}

/**
 * Analyze prepared PDF/image pages via /api/parse-timetable with graceful fallback
 * to local spatial PDF parsing whenever AI Vision is unavailable (503/network error).
 */
export async function analyzePreparedTimetable(
  prepared,
  {
    selectedPageNumbers = null,
    studentFilter = '',
    countTutorialsWithLectures = false,
  } = {}
) {
  const chosenPages =
    selectedPageNumbers && selectedPageNumbers.length > 0
      ? selectedPageNumbers.slice(0, 2)
      : prepared.pages.slice(0, 2).map((p) => p.pageNumber);

  const encodedPages = await encodeSelectedPagesForVision(prepared, chosenPages, {
    maxDim: 1280,
    quality: 0.75,
    maxPages: 2,
  });

  let response;
  let data = {};
  try {
    response = await fetch('/api/parse-timetable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pages: encodedPages,
        studentFilter: studentFilter.trim(),
      }),
    });
    data = await response.json().catch(() => ({}));
  } catch (err) {
    throw new Error(`Vision AI network error: ${err?.message || 'Could not reach /api/parse-timetable'}`);
  }

  if (response.ok) {
    return normalizeVisionResponse(data, { countTutorialsWithLectures });
  }

  const fallbackReason = data?.error || `Server responded with ${response.status}`;
  // Only fall back automatically when server key is missing (503 MISSING_API_KEY)
  if (response.status === 503 && data?.code === 'MISSING_API_KEY') {
    if (prepared.kind === 'pdf' && prepared.rawPdfPages) {
      const selectedRawPages = prepared.rawPdfPages.filter((p) =>
        chosenPages.includes(p.pageNumber)
      );
      const hasText = selectedRawPages.some((p) => p.tokens && p.tokens.length > 0);
      if (hasText) {
        const localResult = detectTimetableFromPages(selectedRawPages, {
          countTutorialsWithLectures,
        });
        return {
          ...localResult,
          mode: 'local_fallback',
          fallbackNotice: 'Server Vision AI key not configured — fell back to local text parser.',
          warnings: [
            ...(localResult.warnings || []),
            ...(fallbackReason ? [`Vision AI note: ${fallbackReason}`] : []),
          ],
        };
      }
      throw new Error(
        `This PDF contains scanned images with no selectable text, and Vision AI is unavailable (${fallbackReason}).`
      );
    }
    throw new Error(
      `Vision AI is currently unavailable (${fallbackReason}). Configure the server Vision AI key to parse screenshots.`
    );
  }

  throw new Error(`Vision AI error (${response.status}): ${fallbackReason}`);
}

/**
 * Pure spatial detection pipeline on pre-extracted PDF pages (exported for unit verification).
 */
export function detectTimetableFromPages(
  pages,
  { countTutorialsWithLectures = false } = {}
) {
  const allTokens = pages.flatMap((p) => p.tokens);
  const allLines = pages.flatMap((p) => groupTokensIntoLines(p.tokens));
  const semesterDates = extractSemesterDates(allLines);

  // 1. Prefer Multi-Section Column Parser when section banners or DAY+TIME headers exist
  const multiSectionResult = detectMultiSectionColumns(pages);
  if (multiSectionResult && multiSectionResult.rawEntries.length >= 2) {
    return materializeSchedule(multiSectionResult, { countTutorialsWithLectures });
  }

  // 2. Fallback to 2D Matrix Grid Parser (Days vs Time Slots)
  const legend = extractCourseLegend(allLines);
  for (const page of pages) {
    const gridResult = detectFromMatrixGrid(page.tokens, legend, semesterDates);
    if (gridResult) {
      return materializeSchedule(gridResult, { countTutorialsWithLectures });
    }
  }

  if (allTokens.length === 0) {
    throw new Error(
      'This PDF appears to be a scanned image with no selectable text. Configure the server Vision AI key to parse scanned PDFs.'
    );
  }

  throw new Error(
    'Could not automatically detect a Mon–Sat timetable in this PDF. Check your page selection or configure Vision AI on the server.'
  );
}

/**
 * Legacy/direct PDF convenience entry point.
 */
export async function detectTimetableFromPdf(
  file,
  { studentFilter = '', countTutorialsWithLectures = false } = {}
) {
  const prepared = await prepareTimetableUpload(file);
  return analyzePreparedTimetable(prepared, {
    studentFilter,
    countTutorialsWithLectures,
  });
}
