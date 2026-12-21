/**
 * src/utils/profSheetParser.js
 *
 * 100% Local Offline Excel (.xlsx, .xls) and CSV parser using lazy `await import('xlsx')`.
 * Isolates ONLY the signed-in student's row in memory and discards all classmate rows immediately.
 */
import { formatLocalDate, getTodayLocal } from './dateUtils.js';
import {
  extractShortRoll,
  matchRollCell,
  resolveEnrollmentCandidates,
} from './enrollmentMatcher.js';

const MONTH_MAP = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

const PRESENT_TOKENS = new Set(['P', 'PR', 'PRE', 'PRESENT', '1', '✓', '✔', 'YES', 'Y']);
const ABSENT_TOKENS = new Set(['A', 'AB', 'ABS', 'ABSENT', '0', '✗', '✘', '×', 'NO', 'N']);
const IGNORE_TOKENS = new Set(['', '-', '—', 'H', 'HOL', 'HOLIDAY', 'C', 'CANCEL', 'CANCELLED', 'NA', 'N/A', 'EX']);

function excelSerialToLocalIso(serial) {
  const num = Number(serial);
  if (!Number.isFinite(num) || num < 36526 || num > 73050) return null; // ~2000..2100
  const wholeDays = Math.floor(num);
  // Excel epoch is 1899-12-30 local time (avoids UTC shift!)
  const dt = new Date(1899, 11, 30 + wholeDays, 12, 0, 0, 0);
  return formatLocalDate(dt);
}

/**
 * Parse a cell value or column header into a local "YYYY-MM-DD" string if it looks like a date.
 */
export function parseSheetDateToken(rawVal, fallbackYear = new Date().getFullYear()) {
  if (rawVal === null || rawVal === undefined || rawVal === '') return null;

  if (rawVal instanceof Date && !Number.isNaN(rawVal.getTime())) {
    return formatLocalDate(rawVal);
  }

  if (typeof rawVal === 'number' && rawVal >= 36526 && rawVal <= 73050) {
    return excelSerialToLocalIso(rawVal);
  }

  const s = String(rawVal).trim();
  if (!s) return null;

  // YYYY-MM-DD
  let m = s.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return formatLocalDate(new Date(y, mo - 1, d, 12, 0, 0, 0));
    }
  }

  // DD/MM/YYYY or DD-MM-YY or DD/MM
  m = s.match(/^(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?$/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = m[3] ? Number(m[3]) : fallbackYear;
    if (y < 100) y += 2000;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return formatLocalDate(new Date(y, mo - 1, d, 12, 0, 0, 0));
    }
  }

  // DD Mon [YY/YYYY] or Mon DD [YY/YYYY]
  m = s.match(/^(\d{1,2})[\s\-/]*([A-Za-z]{3,9})[\s\-/']*(\d{2,4})?$/);
  if (m) {
    const d = Number(m[1]);
    const mo = MONTH_MAP[m[2].slice(0, 3).toLowerCase()];
    let y = m[3] ? Number(m[3]) : fallbackYear;
    if (y < 100) y += 2000;
    if (mo !== undefined && d >= 1 && d <= 31) {
      return formatLocalDate(new Date(y, mo, d, 12, 0, 0, 0));
    }
  }

  m = s.match(/^([A-Za-z]{3,9})[\s\-/]+(\d{1,2})(?:[,\s\-/']+?(\d{2,4}))?$/);
  if (m) {
    const mo = MONTH_MAP[m[1].slice(0, 3).toLowerCase()];
    const d = Number(m[2]);
    let y = m[3] ? Number(m[3]) : fallbackYear;
    if (y < 100) y += 2000;
    if (mo !== undefined && d >= 1 && d <= 31) {
      return formatLocalDate(new Date(y, mo, d, 12, 0, 0, 0));
    }
  }

  return null;
}

function classifyAttendanceCell(val) {
  if (val === null || val === undefined) return 'ignore';
  const raw = String(val).trim().toUpperCase();
  if (IGNORE_TOKENS.has(raw)) return 'ignore';
  if (PRESENT_TOKENS.has(raw)) return 'present';
  if (ABSENT_TOKENS.has(raw)) return 'absent';
  return 'ignore';
}

function parseNumericCell(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  const s = String(val ?? '').trim();
  if (!s || /%$/.test(s)) return null;
  const num = Number(s);
  return Number.isFinite(num) ? num : null;
}

/**
 * Scan the top ~15 rows to locate header row and classify roll, name, summary, and date columns.
 */
export function detectSheetColumns(rows = [], fallbackYear = new Date().getFullYear()) {
  const maxScan = Math.min(rows.length, 15);
  let bestRowIdx = -1;
  let bestScore = 0;
  let bestMeta = null;

  for (let r = 0; r < maxScan; r += 1) {
    const row = Array.isArray(rows[r]) ? rows[r] : [];
    if (row.length < 2) continue;

    let rollCol = -1;
    let srCol = -1;
    let nameCol = -1;
    let attendedCol = -1;
    let heldCol = -1;
    let percentCol = -1;
    const dateCols = [];

    for (let c = 0; c < row.length; c += 1) {
      const rawCell = row[c];
      const txt = String(rawCell ?? '').trim();
      const lower = txt.toLowerCase();

      const parsedDate = parseSheetDateToken(rawCell, fallbackYear);
      if (parsedDate) {
        dateCols.push({ col: c, date: parsedDate });
        continue;
      }

      if (!lower) continue;

      if (/\b(enroll|enrol|enrollment|enrolment|bt\s*no|reg\.?\s*no|roll\s*no|roll|id\s*no|id)\b/i.test(lower)) {
        if (rollCol === -1) rollCol = c;
      } else if (/^\s*sr\.?\s*(?:no)?\s*$/i.test(lower) || /^\s*s\.?\s*no\.?\s*$/i.test(lower)) {
        if (srCol === -1) srCol = c;
      } else if (/\b(name|student)\b/i.test(lower) && nameCol === -1) {
        nameCol = c;
      } else if (/\b(attended|present|tot\.?\s*p|total\s*present|p\s*count|classes\s*attended)\b/i.test(lower)) {
        attendedCol = c;
      } else if (/\b(held|conducted|total\s*classes|total\s*held|tot\.?\s*classes|total)\b/i.test(lower) && !/%/.test(lower)) {
        heldCol = c;
      } else if (/%|percent|percentage/.test(lower)) {
        percentCol = c;
      }
    }

    let score = 0;
    if (rollCol !== -1) score += 5;
    else if (srCol !== -1) score += 2;
    if (nameCol !== -1) score += 4;
    if (attendedCol !== -1) score += 4;
    if (heldCol !== -1) score += 4;
    if (percentCol !== -1) score += 2;
    if (dateCols.length > 0) score += Math.min(8, dateCols.length * 1.5);

    if (score > bestScore && score >= 4) {
      bestScore = score;
      bestRowIdx = r;
      bestMeta = {
        headerRowIdx: r,
        rollCol: rollCol !== -1 ? rollCol : srCol,
        srCol,
        nameCol,
        attendedCol,
        heldCol,
        percentCol,
        dateCols,
      };
    }
  }

  return bestMeta || {
    headerRowIdx: 0,
    rollCol: 0,
    srCol: -1,
    nameCol: 1,
    attendedCol: -1,
    heldCol: -1,
    percentCol: -1,
    dateCols: [],
  };
}

/**
 * Pure row-matrix parser (shared by Excel/CSV and unit tests without needing DOM File objects).
 */
export function parseAttendanceRows({
  rows = [],
  enrollmentNumber = '',
  studentName = '',
  fileName = '',
  todayIso = getTodayLocal(),
} = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      ok: false,
      reason: 'The uploaded sheet appears to be empty.',
      candidates: [],
      extractedDates: [],
    };
  }

  const fallbackYear = Number(String(todayIso).slice(0, 4)) || new Date().getFullYear();
  const headerMeta = detectSheetColumns(rows, fallbackYear);
  const { headerRowIdx, rollCol, srCol, nameCol, attendedCol, heldCol, dateCols } = headerMeta;

  // Gather subject hint text strictly from header/title rows above the student list
  const detectedSubjectHints = rows
    .slice(0, Math.max(1, headerRowIdx))
    .map((r) => (Array.isArray(r) ? r.join(' ') : ''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);

  const extractedDates = [...new Set(dateCols.map((d) => d.date))].sort();
  const asOfDate =
    extractedDates.length > 0 ? extractedDates[extractedDates.length - 1] : todayIso;

  const short = extractShortRoll(enrollmentNumber);
  const rawMatches = [];

  for (let r = headerRowIdx + 1; r < rows.length; r += 1) {
    const row = Array.isArray(rows[r]) ? rows[r] : [];
    if (row.length === 0) continue;

    // 1. Check Roll column strictly first, then full row for exact Tier 1 enrollment
    let hit = null;
    if (rollCol >= 0 && rollCol < row.length) {
      hit = matchRollCell(row[rollCol], enrollmentNumber, { allowShortRoll: true });
    }
    if (!hit && srCol >= 0 && srCol !== rollCol && srCol < row.length) {
      // Only allow exact full enrollment inside srCol if separate rollCol exists, else allow short roll
      hit = matchRollCell(row[srCol], enrollmentNumber, { allowShortRoll: rollCol === -1 });
    }
    if (!hit) {
      // Check first 4 columns for exact full enrollment (Tier 1 only to avoid false 3-digit hits!)
      for (let c = 0; c < Math.min(row.length, 4); c += 1) {
        const tier1Hit = matchRollCell(row[c], enrollmentNumber, { allowShortRoll: false });
        if (tier1Hit) {
          hit = tier1Hit;
          break;
        }
      }
    }

    if (!hit) continue;

    // Extract name safely from detected nameCol (or nearest text cell)
    let matchedName = '';
    if (nameCol >= 0 && nameCol < row.length) {
      matchedName = String(row[nameCol] ?? '').trim();
    } else {
      for (let c = 0; c < Math.min(row.length, 5); c += 1) {
        const txt = String(row[c] ?? '').trim();
        if (txt && /[A-Za-z]{2,}/.test(txt) && !/\d{4}/.test(txt)) {
          matchedName = txt;
          break;
        }
      }
    }

    // Count Extraction: Prefer valid explicit summary columns; otherwise count P/A date cells
    let attended = null;
    let held = null;

    if (attendedCol >= 0 && heldCol >= 0) {
      const aNum = parseNumericCell(row[attendedCol]);
      const hNum = parseNumericCell(row[heldCol]);
      if (
        aNum !== null &&
        hNum !== null &&
        aNum >= 0 &&
        hNum >= 0 &&
        aNum <= hNum &&
        hNum <= 500
      ) {
        attended = Math.round(aNum);
        held = Math.round(hNum);
      }
    }

    if ((attended === null || held === null) && dateCols.length > 0) {
      let pCount = 0;
      let aCount = 0;
      dateCols.forEach(({ col }) => {
        const cls = classifyAttendanceCell(row[col]);
        if (cls === 'present') pCount += 1;
        else if (cls === 'absent') aCount += 1;
      });
      if (pCount + aCount > 0) {
        attended = pCount;
        held = pCount + aCount;
      }
    }

    if (attended === null || held === null) continue;

    rawMatches.push({
      tier: hit.tier,
      matchType: hit.matchType,
      matchedRoll: hit.matchedRoll || short.padded || enrollmentNumber,
      matchedName,
      attended,
      held,
    });
  }

  const resolved = resolveEnrollmentCandidates(rawMatches, studentName, 5);
  if (!resolved.matched) {
    return {
      ok: false,
      reason: `Could not find ${enrollmentNumber || 'your roll number'} in ${fileName || 'this sheet'}. Try another tab or enter counts manually.`,
      candidates: [],
      extractedDates,
      asOfDate,
      detectedSubjectHints,
    };
  }

  return {
    ok: true,
    matched: true,
    ambiguous: resolved.ambiguous,
    candidates: resolved.candidates,
    asOfDate,
    extractedDates,
    detectedSubjectText: '',
    detectedSubjectHints,
    confidence: resolved.ambiguous ? 'medium' : resolved.candidates[0]?.tier === 1 ? 'high' : 'medium',
    sourceMode: 'offline_excel',
  };
}

/**
 * Dynamically load SheetJS (`xlsx`) and return worksheet names + parsed rows for the selected tab.
 */
export async function parseSpreadsheetFile(
  file,
  { enrollmentNumber = '', studentName = '', sheetName = null, todayIso = getTodayLocal() } = {}
) {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: 'array', cellDates: true });
  const sheetNames = Array.isArray(workbook.SheetNames) ? workbook.SheetNames : [];

  const nonEmptySheets = sheetNames.filter((name) => {
    const ws = workbook.Sheets[name];
    if (!ws || !ws['!ref']) return false;
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    return rows.some((r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== ''));
  });

  const activeSheet =
    sheetName && nonEmptySheets.includes(sheetName)
      ? sheetName
      : nonEmptySheets[0] || sheetNames[0] || null;

  if (!activeSheet) {
    return {
      ok: false,
      sheetNames: nonEmptySheets,
      activeSheet: null,
      reason: 'No readable worksheet found in this file.',
      candidates: [],
      extractedDates: [],
    };
  }

  const ws = workbook.Sheets[activeSheet];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });

  const parsed = parseAttendanceRows({
    rows,
    enrollmentNumber,
    studentName,
    fileName: file.name || '',
    todayIso,
  });

  return {
    ...parsed,
    sheetNames: nonEmptySheets,
    activeSheet,
  };
}
