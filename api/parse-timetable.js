import { callGeminiWithFailover } from './_geminiClient.js';

const MAX_PAGES = 4;
const MAX_PAYLOAD_BYTES = 4 * 1024 * 1024; // ~4 MB Vercel serverless safety guard

const EXTRACT_SYSTEM_PROMPT = `You are a precision B.Tech / university academic timetable extraction engine with vision & layout understanding.
Read the attached college timetable page(s) and return ONLY valid RFC 8259 JSON (no markdown, no comments, every array string MUST be double-quoted).

STEP 1 — CLASSIFY THE PAGE (pageType):
- "day_grid": One or more single-day tables (e.g. Monday, Tuesday) with multiple section rows down the left and hourly time columns across the top.
- "weekly_grid": A Mon–Sat grid for a section or class.
- "course_catalog": Theory Course Title / Exam-Slot mapping table with NO weekly schedule grid cells.
- "batch_manifest": Practical & Tutorial Batch Allocation Table / Index mapping courses to batches (e.g. P1, P2, T1, T2).
- "other": Cover notes, room charts, or irrelevant pages.

STEP 2 — FORCED SLOT-BY-SLOT TRANSCRIPTION (when pageType is "day_grid" or "weekly_grid"):
1. First transcribe EVERY column header from left to right into timeColumns[] in strict 24-hour "HH:MM" format (convert afternoon college hours 1:00–7:55 to 13:00–19:55; skip the LUNCH column). If a LUNCH column is visible (e.g. between 11:55 and 13:00), return lunchWindow: { "startTime": "12:00", "endTime": "13:00" }.
2. Locate the EXACT target section row (if a target section is requested, e.g. "CSE (R1)") and transcribe EVERY SINGLE time slot from left to right (colIndex 1 through the final rightmost column, INCLUDING Slot 9 / 17:00–17:55!) into slotTranscript[]:
   - NEVER skip a column! If a cell contains "-" or is blank, still emit it with isEmpty: true, isContinuation: false, rawCellText: "-".
   - MERGED 2-SLOT CELLS RULE: When a yellow Practical/Lab cell spans TWO consecutive morning columns (Slots 3 & 4, 10:00–11:55 AM, or Slots 1 & 2, 8:00–9:55 AM), record it ONCE at the starting column (10:00–11:55, spansColumns: 2) and mark the second covered column (colIndex: 4, 11:00–11:55) as isContinuation: true, isEmpty: true. NEVER emit the same merged lab a second time at 11:00.
   - Capture rawCellText verbatim (including newlines like "CSLA102\\nT1" or "CSLA103 / ECLA101\\nP1 / P2") and cellTint ("blue" | "yellow" | "white" | "empty").
3. Derive entries[] from EVERY non-empty, non-continuation slot in slotTranscript[] (NEVER omit pale-blue Tutorial cells, Slot 9 cells, or alternate batches in that section row):
   - Merged 2-slot yellow cells or duration >= 90 min -> type = "Lab", weight = Math.max(2, Math.round(durationMinutes / 60)).
   - Blue cells or T1..T8 cells -> type = "Tutorial", weight = 1 (or 2 if >= 90 min).
   - White theory cells -> type = "Lecture", weight = 1, batches = [].
   - Positional 1-to-1 slash mapping: "CSLA103 / ECLA101" over "P1 / P2" -> emit TWO entries: CSLA103 (batches: ["P1"]) and ECLA101 (batches: ["P2"]). Same for T1 / T2 tutorials.
   - Shared multi-batch: "SAA102" over "P1 / P2" -> emit ONE entry with batches: ["P1", "P2"].

STEP 3 — REFERENCE PAGES:
- When pageType is "course_catalog": populate courseCatalog[] ([{ code, fullName, examSlot }]) and return entries: [].
- When pageType is "batch_manifest": for the requested section/branch, extract every listed Tutorial and Lab/Practical course and its assigned batches into expectedManifest[] ([{ code, name, type, batches }]), with entries: [].

REQUIRED JSON OUTPUT STRUCTURE:
{
  "pageType": "day_grid" | "weekly_grid" | "course_catalog" | "batch_manifest" | "other",
  "detectedFormat": "grid" | "list" | "multi_column" | "slot_matrix" | "screenshot",
  "semesterStart": "YYYY-MM-DD" | null,
  "semesterEnd": "YYYY-MM-DD" | null,
  "lunchWindow": { "startTime": "HH:MM", "endTime": "HH:MM" } | null,
  "detectedBatchesOrSections": ["string"],
  "timeColumns": [
    { "colIndex": 1, "label": "string", "startTime": "HH:MM", "endTime": "HH:MM" }
  ],
  "slotTranscript": [
    {
      "day": "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat",
      "colIndex": 1,
      "startTime": "HH:MM",
      "endTime": "HH:MM",
      "spansColumns": 1,
      "rawCellText": "string",
      "cellTint": "blue" | "yellow" | "white" | "empty",
      "isEmpty": false,
      "isContinuation": false
    }
  ],
  "subjects": [
    { "code": "string", "name": "string", "type": "Lecture" | "Tutorial" | "Lab", "weight": 1, "examSlot": "string" | null }
  ],
  "courseCatalog": [
    { "code": "string", "fullName": "string", "examSlot": "string" | null }
  ],
  "expectedManifest": [
    { "code": "string", "name": "string", "type": "Lecture" | "Tutorial" | "Lab", "batches": ["string"] }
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

const AUDIT_SYSTEM_PROMPT = `You are a precision timetable audit & missing-cell recovery engine.
In an earlier pass for the target section, certain expected classes listed in the timetable index were missed (often pale-blue tutorial cells, faint scans, or rightmost Slot 9 / 17:00–17:55 cells).
Carefully inspect EVERY column (Slots 1 through 9, paying special attention to pale-blue Tutorial cells and rightmost columns) of the target section row across the attached day-grid page(s). Do NOT re-emit a continuation of an already-present 10:00–11:55 Lab at 11:00.
Return ONLY valid RFC 8259 JSON (no markdown, double-quoted strings only) with slotTranscript[] for the cells where missing items were found AND recoveredEntries[] (and entries[]) containing ONLY the newly recovered entries with exact day, 24-hour startTime/endTime, type, weight, and batches.

REQUIRED JSON OUTPUT STRUCTURE:
{
  "slotTranscript": [
    {
      "day": "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat",
      "colIndex": 9,
      "startTime": "17:00",
      "endTime": "17:55",
      "spansColumns": 1,
      "rawCellText": "CSLA102\\nT1",
      "cellTint": "blue",
      "isEmpty": false
    }
  ],
  "recoveredEntries": [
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

const VALID_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const VALID_TYPES = ['Lecture', 'Tutorial', 'Lab'];
const VALID_CONF = ['high', 'medium', 'low'];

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

function parseClockMinutes(clockStr) {
  const m = String(clockStr || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh > 23 || mm > 59) return null;
  return hh * 60 + mm;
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
      .split(/[/,;\s]+/)
      .map((t) => t.trim().toUpperCase())
      .filter((t) => /^[PT]\d+[A-Z]?$/i.test(t) || /^[A-Z]\d+$/i.test(t))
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
 * Deterministic JS safety net expanding slash-paired multi-batch cells
 * and preserving separate batches at identical (day, startTime) slots.
 */
export function expandCompoundBatchEntries(entries = []) {
  const expanded = [];
  const dedupe = new Set();

  (Array.isArray(entries) ? entries : []).forEach((ent) => {
    if (!ent || typeof ent !== 'object') return;
    const rawCode = String(ent.subjectCode || '')
      .replace(/\s*\/\s*/g, '/')
      .trim();
    if (!rawCode || rawCode === '-') return;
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
            batches: batchTokens,
            confidence: 'low',
            reason:
              batchTokens.length === 0
                ? 'Multiple slash-separated codes in one cell — verify which belongs to your batch'
                : 'Slash-separated codes count differed from batches count — verify batch assignment',
          };
          const key = `${item.day}|${item.startTime}|${item.subjectCode}|${item.type}|${[...batchTokens]
            .sort()
            .join(',')}`;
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

/**
 * Deterministic JS Slot-Transcript Reconciler:
 * Parses every non-empty slotTranscript[] cell, detects course codes & P/T batch tokens,
 * fixes mistyped blue/yellow cells, and rescues any missed classes (e.g. Slot 9 tutorials)
 * that Gemini wrote into slotTranscript[] but forgot to copy into entries[].
 */
function formatClockMinutes(totalMinutes) {
  const clamped = Math.max(0, Math.round(totalMinutes));
  const hh = Math.floor(clamped / 60) % 24;
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

const DAY_ORDER = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5 };
const CONF_RANK = { high: 3, medium: 2, low: 1 };

/**
 * Deterministic JS Interval-Overlap, Lunch-Boundary & Chronological Reconciler.
 * - Discards 11:00–12:55 merged-lab continuation ghosts when a 10:00–11:55 Lab exists
 * - Flags standalone lunch-crossing Labs as confidence="low"
 * - Collapses overlapping intervals for identical (day, subjectCode, type, overlapping batches)
 * - Returns entries strictly sorted chronologically by day + startTime ascending
 */
export function reconcileAndDedupeEntries(entries = [], lunchWindow = null) {
  const expanded = expandCompoundBatchEntries(entries);
  if (expanded.length === 0) return [];

  const parsedItems = expanded
    .map((ent) => {
      const startMins = parseClockMinutes(ent.startTime);
      if (startMins === null) return null;
      let endMins = parseClockMinutes(ent.endTime);
      const isLab = ent.type === 'Lab' || (Number(ent.weight) || 1) >= 2;
      if (endMins === null || endMins <= startMins) {
        endMins = startMins + (isLab ? Math.max(2, Number(ent.weight) || 2) * 60 - 5 : 55);
      }
      const effectiveEnd = isLab
        ? Math.max(endMins, startMins + Math.max(2, Number(ent.weight) || 2) * 60 - 5)
        : endMins;
      return {
        ...ent,
        endTime: formatClockMinutes(endMins),
        _startMins: startMins,
        _endMins: endMins,
        _effectiveEnd: effectiveEnd,
        _dur: endMins - startMins,
      };
    })
    .filter(Boolean);

  // Determine lunch window [lunchStartMins, lunchEndMins]
  let lunchStartMins = parseClockMinutes(lunchWindow?.startTime);
  let lunchEndMins = parseClockMinutes(lunchWindow?.endTime);
  if (lunchStartMins === null || lunchEndMins === null || lunchEndMins <= lunchStartMins) {
    const has12Lecture = parsedItems.some(
      (it) => it._startMins >= 715 && it._startMins <= 730 && it.type !== 'Lab'
    );
    const hasMorningOrAfternoon = parsedItems.some(
      (it) => it._startMins < 720 || it._startMins >= 780
    );
    if (!has12Lecture && hasMorningOrAfternoon) {
      lunchStartMins = 720; // 12:00
      lunchEndMins = 780; // 13:00
    } else {
      lunchStartMins = null;
      lunchEndMins = null;
    }
  }

  const batchesOverlap = (a = [], b = []) => {
    if (a.length === 0 && b.length === 0) return true;
    if (a.length > 0 && b.length > 0) {
      return a.some((tok) => b.includes(tok));
    }
    return false;
  };

  // Lunch-boundary check & ghost discard
  const afterLunchGuard = [];
  for (const cand of parsedItems) {
    const isLab = cand.type === 'Lab' || (Number(cand.weight) || 1) >= 2;
    const crossesLunch =
      lunchStartMins !== null &&
      isLab &&
      cand._startMins < lunchStartMins &&
      cand._effectiveEnd > lunchStartMins + 10;

    if (crossesLunch && cand._startMins >= 645 && cand._startMins <= 675) {
      // Starting at ~11:00 and crossing into 12:00–12:55 lunch window
      const hasEarlierHead = parsedItems.some(
        (other) =>
          other !== cand &&
          other.day === cand.day &&
          other.subjectCode === cand.subjectCode &&
          other.type === cand.type &&
          other._startMins >= 585 &&
          other._startMins < cand._startMins &&
          (batchesOverlap(other.batches, cand.batches) ||
            other.batches.length === 0 ||
            cand.batches.length === 0)
      );
      if (hasEarlierHead) {
        // Discard 11:00 merged-cell continuation ghost cleanly
        continue;
      }
      afterLunchGuard.push({
        ...cand,
        confidence: 'low',
        reason: 'Overlaps lunch window — verify start/end time',
      });
      continue;
    }

    // Clamp earlier morning Labs so they never auto-extend across lunchStartMins
    if (
      lunchStartMins !== null &&
      isLab &&
      cand._startMins < lunchStartMins &&
      cand._endMins > lunchStartMins
    ) {
      const clampedEnd = Math.max(cand._startMins + 55, lunchStartMins - 5);
      afterLunchGuard.push({
        ...cand,
        endTime: formatClockMinutes(clampedEnd),
        _endMins: clampedEnd,
        _effectiveEnd: clampedEnd,
        _dur: clampedEnd - cand._startMins,
      });
      continue;
    }

    afterLunchGuard.push(cand);
  }

  // Group by day, sort by startMins asc + longest duration desc, collapse overlapping duplicates
  const byDay = new Map();
  VALID_DAYS.forEach((d) => byDay.set(d, []));
  afterLunchGuard.forEach((item) => {
    if (byDay.has(item.day)) byDay.get(item.day).push(item);
  });

  const finalResults = [];
  VALID_DAYS.forEach((day) => {
    const dayItems = byDay.get(day) || [];
    dayItems.sort((a, b) => {
      if (a._startMins !== b._startMins) return a._startMins - b._startMins;
      if (b._dur !== a._dur) return b._dur - a._dur;
      const confDiff = (CONF_RANK[b.confidence] || 0) - (CONF_RANK[a.confidence] || 0);
      if (confDiff !== 0) return confDiff;
      return b.batches.length - a.batches.length;
    });

    const kept = [];
    for (const cand of dayItems) {
      const duplicate = kept.find((existing) => {
        if (existing.subjectCode !== cand.subjectCode || existing.type !== cand.type) {
          return false;
        }
        const batchMatch =
          batchesOverlap(existing.batches, cand.batches) ||
          (cand._startMins === existing._startMins &&
            (existing.batches.length === 0 || cand.batches.length === 0));
        if (!batchMatch) return false;

        return (
          cand._startMins === existing._startMins ||
          (cand._startMins >= existing._startMins && cand._startMins < existing._effectiveEnd)
        );
      });

      if (!duplicate) {
        kept.push(cand);
      }
    }

    // Strict chronological sort within each day
    kept.sort((a, b) => {
      if (a._startMins !== b._startMins) return a._startMins - b._startMins;
      return a.subjectCode.localeCompare(b.subjectCode);
    });

    kept.forEach(({ _startMins, _endMins, _effectiveEnd, _dur, ...clean }) => {
      finalResults.push(clean);
    });
  });

  return finalResults;
}

export function reconcileFromSlotTranscript(
  slotTranscript = [],
  aiEntries = [],
  lunchWindow = null
) {
  const expandedAi = expandCompoundBatchEntries(aiEntries);
  const reconciled = [...expandedAi];

  const hasEquivalentEntry = (candidate) =>
    reconciled.some((existing) => {
      if (existing.day !== candidate.day || existing.startTime !== candidate.startTime) {
        return false;
      }
      if (existing.subjectCode !== candidate.subjectCode) return false;
      // Same code & slot: check if type matches or if batches overlap
      const existingBatches = new Set(existing.batches || []);
      if (candidate.batches.length === 0 && existingBatches.size === 0) {
        return existing.type === candidate.type;
      }
      if (candidate.batches.every((b) => existingBatches.has(b))) {
        // Upgrade existing mistyped entry if transcript clearly caught Tutorial/Lab
        if (existing.type === 'Lecture' && candidate.type !== 'Lecture') {
          existing.type = candidate.type;
          existing.weight = candidate.weight;
        }
        return true;
      }
      return false;
    });

  (Array.isArray(slotTranscript) ? slotTranscript : []).forEach((slot) => {
    if (!slot || slot.isEmpty || slot.isContinuation === true) return;
    const day = VALID_DAYS.find(
      (d) => d.toLowerCase() === String(slot.day || '').trim().slice(0, 3).toLowerCase()
    );
    if (!day) return;

    const rawText = String(slot.rawCellText || '').trim();
    if (!rawText || /^[-—–.\s]+$/.test(rawText) || /^lunch$/i.test(rawText)) return;

    const startTime = String(slot.startTime || '').trim();
    let endTime = String(slot.endTime || '').trim();
    const startMins = parseClockMinutes(startTime);
    if (startMins === null) return;
    let endMins = parseClockMinutes(endTime);
    if (endMins === null || endMins <= startMins) {
      const spans = Math.max(1, Number(slot.spansColumns) || 1);
      endMins = startMins + spans * 55;
      endTime = `${String(Math.floor(endMins / 60) % 24).padStart(2, '0')}:${String(
        endMins % 60
      ).padStart(2, '0')}`;
    }
    const durationMinutes = Math.max(30, endMins - startMins);

    // Detect batch tokens P1..P8 and T1..T8
    const pracMatches = rawText.match(/\bP[1-8]\b/gi) || [];
    const tutMatches = rawText.match(/\bT[1-8]\b/gi) || [];
    const batchTokens = [];
    [...pracMatches, ...tutMatches].forEach((b) => {
      const up = b.toUpperCase();
      if (!batchTokens.includes(up)) batchTokens.push(up);
    });

    // Extract course codes from lines (excluding standalone batch / slot / room-only tokens)
    const cleanedForCodes = rawText
      .replace(/\b[PT][1-8]\b/gi, ' ')
      .replace(/\b(?:ROOM|CR|CRC|LT)[-\s]?\d{1,4}\b/gi, ' ');
    const codeMatches =
      cleanedForCodes.match(/\b[A-Z]{2,5}[-\s]?\d{2,3}[A-Z]?\b/g) || [];
    const codes = [];
    codeMatches.forEach((rawC) => {
      const norm = rawC.replace(/[-\s]+/g, '').toUpperCase();
      if (norm && !codes.includes(norm)) codes.push(norm);
    });
    if (codes.length === 0) return;

    const tint = String(slot.cellTint || '').toLowerCase();
    const spans = Math.max(1, Number(slot.spansColumns) || 1);

    let type = 'Lecture';
    let weight = 1;
    if (
      pracMatches.length > 0 ||
      tint === 'yellow' ||
      spans >= 2 ||
      durationMinutes >= 90
    ) {
      type = 'Lab';
      weight = Math.max(2, Math.round(durationMinutes / 60));
    } else if (
      tutMatches.length > 0 ||
      tint === 'blue' ||
      /\b(?:tut|tutorial)\b|\(T\)/i.test(rawText)
    ) {
      type = 'Tutorial';
      weight = durationMinutes >= 90 ? 2 : 1;
    }

    const synthesized = expandCompoundBatchEntries([
      {
        day,
        startTime,
        endTime,
        subjectCode: codes.join(' / '),
        subjectName: codes.join(' / '),
        type,
        weight,
        batches: batchTokens,
        room: null,
        confidence: 'high',
        reason: null,
      },
    ]);

    synthesized.forEach((cand) => {
      if (!hasEquivalentEntry(cand)) {
        reconciled.push({
          ...cand,
          reason: cand.reason || 'Recovered deterministically from slotTranscript',
        });
      }
    });
  });

  // Final deterministic interval-overlap, lunch-boundary & chronological dedupe
  return reconcileAndDedupeEntries(reconciled, lunchWindow);
}

function normalizeEntriesList(rawEntries) {
  return (Array.isArray(rawEntries) ? rawEntries : [])
    .filter((e) => e && typeof e.day === 'string' && typeof e.startTime === 'string')
    .map((e) => {
      const matchedDay = VALID_DAYS.find(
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
        type: VALID_TYPES.includes(e.type) ? e.type : 'Lecture',
        weight: Math.max(1, Math.min(4, Math.round(Number(e.weight) || 1))),
        batches: normalizeBatchTokens(e.batches ?? e.batch),
        room: e.room ? String(e.room).trim() : null,
        confidence: VALID_CONF.includes(e.confidence) ? e.confidence : 'high',
        reason: e.reason ? String(e.reason).trim() : null,
      };
    })
    .filter(Boolean);
}

function normalizeTimetablePayload(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const validFormats = ['grid', 'list', 'multi_column', 'slot_matrix', 'screenshot'];
  const validPageTypes = ['day_grid', 'weekly_grid', 'course_catalog', 'batch_manifest', 'other'];

  const slotTranscript = Array.isArray(obj.slotTranscript) ? obj.slotTranscript : [];
  const lunchWindow =
    obj.lunchWindow &&
    typeof obj.lunchWindow === 'object' &&
    typeof obj.lunchWindow.startTime === 'string' &&
    typeof obj.lunchWindow.endTime === 'string'
      ? {
          startTime: obj.lunchWindow.startTime.trim(),
          endTime: obj.lunchWindow.endTime.trim(),
        }
      : null;
  const normalizedRawEntries = normalizeEntriesList(obj.entries);
  const reconciledEntries = reconcileFromSlotTranscript(
    slotTranscript,
    normalizedRawEntries,
    lunchWindow
  );

  return {
    pageType: validPageTypes.includes(obj.pageType) ? obj.pageType : 'weekly_grid',
    detectedFormat: validFormats.includes(obj.detectedFormat) ? obj.detectedFormat : 'grid',
    semesterStart:
      typeof obj.semesterStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.semesterStart)
        ? obj.semesterStart
        : null,
    semesterEnd:
      typeof obj.semesterEnd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.semesterEnd)
        ? obj.semesterEnd
        : null,
    lunchWindow,
    detectedBatchesOrSections: Array.isArray(obj.detectedBatchesOrSections)
      ? obj.detectedBatchesOrSections.filter((x) => typeof x === 'string' && x.trim())
      : [],
    timeColumns: Array.isArray(obj.timeColumns) ? obj.timeColumns : [],
    slotTranscript,
    subjects: Array.isArray(obj.subjects)
      ? obj.subjects
          .filter((s) => s && typeof s.code === 'string' && s.code.trim())
          .map((s) => ({
            code: s.code.trim(),
            name: String(s.name || s.code).trim(),
            type: VALID_TYPES.includes(s.type) ? s.type : 'Lecture',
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
    expectedManifest: Array.isArray(obj.expectedManifest)
      ? obj.expectedManifest
          .filter((m) => m && typeof m.code === 'string' && m.code.trim())
          .map((m) => ({
            code: m.code.replace(/\s+/g, '').toUpperCase(),
            name: String(m.name || m.code).trim(),
            type: VALID_TYPES.includes(m.type) ? m.type : 'Tutorial',
            batches: normalizeBatchTokens(m.batches ?? m.batch),
          }))
      : [],
    entries: reconciledEntries,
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

  const mode = body?.mode === 'audit' ? 'audit' : 'extract';
  const rawPages = Array.isArray(body?.pages)
    ? body.pages
    : body?.page && typeof body.page === 'object'
    ? [body.page]
    : [];

  const section = typeof body?.section === 'string' ? body.section.trim().slice(0, 60) : '';
  const practicalBatch =
    typeof body?.practicalBatch === 'string' ? body.practicalBatch.trim().slice(0, 60) : '';
  const tutorialBatch =
    typeof body?.tutorialBatch === 'string' ? body.tutorialBatch.trim().slice(0, 60) : '';
  const legacyFilter =
    typeof body?.studentFilter === 'string' ? body.studentFilter.trim().slice(0, 120) : '';

  if (rawPages.length === 0) {
    return sendJson(res, 400, { error: 'At least 1 timetable page or image is required.' });
  }

  if (rawPages.length > MAX_PAGES) {
    return sendJson(res, 400, {
      error: `Too many pages selected (${rawPages.length}). Maximum ${MAX_PAGES} pages per request.`,
    });
  }

  const targetSectionHint = section || legacyFilter;
  const userParts = [];

  if (mode === 'audit') {
    const missingItems = Array.isArray(body?.missingItems) ? body.missingItems : [];
    const existingEntries = Array.isArray(body?.existingEntries) ? body.existingEntries : [];
    userParts.push({
      text: `AUDIT PASS FOR TARGET SECTION "${targetSectionHint || 'ALL'}":
In the first extraction pass, these expected classes from the timetable index were NOT found:
${JSON.stringify(missingItems, null, 2)}

Existing extracted entries (for context so you know which slots already succeeded):
${JSON.stringify(
  existingEntries.map((e) => ({
    day: e.day,
    startTime: e.startTime,
    endTime: e.endTime,
    code: e.subjectCode,
    type: e.type,
    batches: e.batches,
  }))
)}

Carefully inspect EVERY column (Slots 1 through 9, especially pale-blue Tutorial cells and rightmost Slot 9 / 17:00–17:55) of the "${targetSectionHint || 'target'}" row on these attached pages and return ONLY the missing entries with exact day, 24-hour start/end time, type, weight, and batches.`,
    });
  } else {
    userParts.push({
      text: targetSectionHint
        ? `Extract the timetable for TARGET SECTION "${targetSectionHint}" from the attached ${rawPages.length} page(s), OR courseCatalog[] / expectedManifest[] if this is a reference/index page.
CRITICAL INSTRUCTIONS:
1. If this is a day_grid or weekly_grid page, first transcribe timeColumns[] and EVERY SINGLE column (left-to-right through the final rightmost column, including Slot 9 / 17:00–17:55) for the "${targetSectionHint}" row into slotTranscript[].
2. Extract EVERY Lecture, Practical/Lab, and Tutorial cell across ALL batches in "${targetSectionHint}" (e.g. P1, P2, T1, T2) tagged in batches[] — do NOT omit pale-blue tutorial cells or rightmost columns.
3. Exclude other sections.${
            practicalBatch || tutorialBatch
              ? ` (Student prefers Practical=${practicalBatch || 'All'}, Tutorial=${tutorialBatch || 'All'} — still include all batches within "${targetSectionHint}" tagged in batches[] so live switching works.)`
              : ''
          }`
        : `Classify this page and extract slotTranscript[] + entries[] (or courseCatalog[] / expectedManifest[] if index/catalog page). Transcribe every column left-to-right including rightmost columns and pale-blue tutorials, tagging every Lab/Tutorial with batches[].`,
    });
  }

  for (const page of rawPages) {
    const pageNo = Number(page?.pageNumber) || 1;
    const base64Data = typeof page?.imageBase64 === 'string'
      ? page.imageBase64.replace(/^data:[^;]+;base64,/, '').trim()
      : '';
    const mimeType =
      typeof page?.mimeType === 'string' && page.mimeType.startsWith('image/')
        ? page.mimeType
        : 'image/jpeg';
    const isLikelyScanned = Boolean(page?.isLikelyScanned);
    // Image-First Guardrail: NEVER inject noisy OCR text hints for scanned pages
    const extractedText =
      !isLikelyScanned && typeof page?.extractedText === 'string'
        ? page.extractedText.trim().slice(0, 8000)
        : '';

    if (!base64Data && !extractedText) {
      return sendJson(res, 400, {
        error: `Page ${pageNo} is missing imageBase64 or extractedText data.`,
      });
    }

    if (!base64Data) {
      userParts.push({
        text: `--- PAGE ${pageNo} TEXT (REFERENCE/INDEX PAGE) ---\n${extractedText}`,
      });
    } else {
      userParts.push({
        text: `--- PAGE ${pageNo} IMAGE ---${
          extractedText
            ? `\nSupplementary PDF text hint for Page ${pageNo}:\n${extractedText}`
            : '\n(Read strictly from the attached high-resolution image.)'
        }`,
      });
      userParts.push({
        inline_data: {
          mime_type: mimeType,
          data: base64Data,
        },
      });
    }
  }

  try {
    const result = await callGeminiWithFailover({
      apiKey,
      systemInstruction: mode === 'audit' ? AUDIT_SYSTEM_PROMPT : EXTRACT_SYSTEM_PROMPT,
      contents: [{ role: 'user', parts: userParts }],
      maxOutputTokens: 4096,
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
      const statusOut =
        result.status >= 400 && result.status < 600 ? result.status : 502;
      return sendJson(res, statusOut, {
        error: geminiErrorMessage,
        code: 'GEMINI_API_ERROR',
        status: result.status,
      });
    }

    const geminiJson = result.data;
    const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return sendJson(res, 502, {
        error: 'Gemini Vision AI returned an empty response.',
        code: 'GEMINI_API_ERROR',
        status: 502,
      });
    }

    const parsed = safeParseGeminiJson(rawText);

    if (mode === 'audit') {
      const slotTranscript = Array.isArray(parsed.slotTranscript) ? parsed.slotTranscript : [];
      const rawRecovered = normalizeEntriesList(
        parsed.recoveredEntries || parsed.entries || []
      );
      const recoveredEntries = reconcileFromSlotTranscript(slotTranscript, rawRecovered);
      return sendJson(res, 200, {
        modelUsed: result.modelUsed,
        recoveredEntries,
        slotTranscript,
        warnings: Array.isArray(parsed.warnings)
          ? parsed.warnings.filter((w) => typeof w === 'string' && w.trim())
          : [],
      });
    }

    return sendJson(res, 200, {
      modelUsed: result.modelUsed,
      ...normalizeTimetablePayload(parsed),
    });
  } catch (err) {
    console.error('[parse-timetable] Exception:', err?.message || err);
    return sendJson(res, 502, {
      error: err?.message || 'Failed to parse Gemini Vision AI response.',
      code: 'GEMINI_API_ERROR',
      status: 502,
    });
  }
}
