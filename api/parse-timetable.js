import { callGeminiWithFailover, safeParseGeminiJson } from './_geminiClient.js';

const MAX_PAYLOAD_BYTES = 260 * 1024; // ~250 KB text payload limit
const VALID_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const VALID_TYPES = ['Lecture', 'Tutorial', 'Lab'];
const VALID_CONF = ['high', 'medium', 'low'];
const VALID_FORMATS = ['grid', 'list', 'multi_column', 'slot_matrix', 'text'];
const CONF_RANK = { high: 3, medium: 2, low: 1 };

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
          confidence: { type: 'STRING', enum: VALID_CONF },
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

const TEXT_TIMETABLE_SYSTEM_PROMPT = `You are a precision B.Tech / university timetable extraction engine parsing structured or unstructured text (Markdown tables, CSV/TSV, pipe-delimited PDF tables, WhatsApp lists, or multi-page college schedules).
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
   - Cross-reference any Course Title / Theory Catalog / Exam Slot / Practical-Tutorial Allocation lists anywhere in the text to populate courseCatalog[] ([{ code, fullName, examSlot }]) and expectedManifest[] ([{ code, name, type, batches }]).
   - Use full descriptive names for subjectName and subjects[].name whenever present in the document.
5. 24-Hour Times, Lunch & Edge Columns:
   - Convert ALL times strictly to 24-hour "HH:MM" (college afternoon hours 1:00–7:55 become 13:00–19:55).
   - Never invent classes during LUNCH (if a LUNCH window exists, put it in lunchWindow: { startTime, endTime }).
   - Never skip rightmost columns or evening tutorials (e.g., 17:00–17:55 Slot 9).
   - Never merge or drop a same-day Lecture + Tutorial of the same course code — emit them as two separate entries at their respective times.
   - If a 2-hour Lab (e.g. 10:00–11:55) spans two hourly column headers in a pipe-delimited PDF row, emit it ONCE with startTime "10:00", endTime "11:55", weight: 2 — NEVER emit a duplicate continuation at 11:00.`;

function sendJson(res, statusCode, payload) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(payload);
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
  return undefined;
}

function parseClockMinutes(clockStr) {
  const m = String(clockStr || '').trim().match(/^(\d{1,2})[:.](\d{2})/);
  if (!m) return null;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh > 23 || mm > 59) return null;
  return hh * 60 + mm;
}

function formatClockMinutes(totalMinutes) {
  const clamped = Math.max(0, Math.round(totalMinutes));
  const hh = Math.floor(clamped / 60) % 24;
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Normalize time expressions ("8:00 AM", "2:00", "4:00 PM", "17:00", "14.55")
 * strictly into 24-hour "HH:MM". Afternoon college hours 1:00..7:55 without AM/PM convert to 13:00..19:55.
 */
export function normalizeCollegeTime24h(timeStr, { startMinsHint = null } = {}) {
  const raw = String(timeStr || '').trim();
  const m = raw.match(/(\d{1,2})[:.](\d{2})(?:\s*(AM|PM))?/i);
  if (!m) return null;

  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  const ampm = (m[3] || '').toUpperCase();
  if (Number.isNaN(hh) || Number.isNaN(mm) || mm > 59 || hh > 23) return null;

  if (ampm === 'PM' && hh < 12) hh += 12;
  else if (ampm === 'AM' && hh === 12) hh = 0;
  else if (!ampm && hh >= 1 && hh <= 7) {
    // College afternoon classes 1:00 - 7:55 -> 13:00 - 19:55
    hh += 12;
  }

  let mins = hh * 60 + mm;
  if (startMinsHint !== null && mins <= startMinsHint && hh < 12 && !ampm) {
    mins += 720;
  }
  if (mins >= 24 * 60) return null;
  return formatClockMinutes(mins);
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

export function reconcileAndDedupeEntries(entries = [], lunchWindow = null) {
  const expanded = expandCompoundBatchEntries(entries);
  if (expanded.length === 0) return [];

  const parsedItems = expanded
    .map((ent) => {
      const start24 = normalizeCollegeTime24h(ent.startTime) || ent.startTime;
      const startMins = parseClockMinutes(start24);
      if (startMins === null) return null;
      const end24 = normalizeCollegeTime24h(ent.endTime, { startMinsHint: startMins }) || ent.endTime;
      let endMins = parseClockMinutes(end24);
      const isLab = ent.type === 'Lab' || (Number(ent.weight) || 1) >= 2;
      if (endMins === null || endMins <= startMins) {
        endMins = startMins + (isLab ? Math.max(2, Number(ent.weight) || 2) * 60 - 5 : 55);
      }
      const effectiveEnd = isLab
        ? Math.max(endMins, startMins + Math.max(2, Number(ent.weight) || 2) * 60 - 5)
        : endMins;
      return {
        ...ent,
        startTime: formatClockMinutes(startMins),
        endTime: formatClockMinutes(endMins),
        _startMins: startMins,
        _endMins: endMins,
        _effectiveEnd: effectiveEnd,
        _dur: endMins - startMins,
      };
    })
    .filter(Boolean);

  let lunchStartMins = parseClockMinutes(normalizeCollegeTime24h(lunchWindow?.startTime) || '');
  let lunchEndMins = parseClockMinutes(normalizeCollegeTime24h(lunchWindow?.endTime) || '');
  if (lunchStartMins === null || lunchEndMins === null || lunchEndMins <= lunchStartMins) {
    const has12Lecture = parsedItems.some(
      (it) => it._startMins >= 715 && it._startMins <= 730 && it.type !== 'Lab'
    );
    const hasMorningOrAfternoon = parsedItems.some(
      (it) => it._startMins < 720 || it._startMins >= 780
    );
    if (!has12Lecture && hasMorningOrAfternoon) {
      lunchStartMins = 720;
      lunchEndMins = 780;
    } else {
      lunchStartMins = null;
      lunchEndMins = null;
    }
  }

  const batchesOverlap = (a = [], b = []) => {
    if (a.length === 0 && b.length === 0) return true;
    if (a.length > 0 && b.length > 0) return a.some((tok) => b.includes(tok));
    return false;
  };

  const afterLunchGuard = [];
  for (const cand of parsedItems) {
    const isLab = cand.type === 'Lab' || (Number(cand.weight) || 1) >= 2;
    const crossesLunch =
      lunchStartMins !== null &&
      isLab &&
      cand._startMins < lunchStartMins &&
      cand._effectiveEnd > lunchStartMins + 10;

    if (crossesLunch && cand._startMins >= 645 && cand._startMins <= 675) {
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
      if (hasEarlierHead) continue;
      afterLunchGuard.push({
        ...cand,
        confidence: 'low',
        reason: 'Overlaps lunch window — verify start/end time',
      });
      continue;
    }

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
      if (!duplicate) kept.push(cand);
    }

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
      const start24 = normalizeCollegeTime24h(e.startTime) || String(e.startTime).trim();
      const startMins = parseClockMinutes(start24);
      const end24 =
        normalizeCollegeTime24h(e.endTime, { startMinsHint: startMins }) ||
        String(e.endTime || '').trim();
      const type = VALID_TYPES.includes(e.type) ? e.type : 'Lecture';
      const weight =
        type === 'Lab'
          ? Math.max(2, Math.min(4, Math.round(Number(e.weight) || 2)))
          : Math.max(1, Math.min(4, Math.round(Number(e.weight) || 1)));
      return {
        day: matchedDay,
        startTime: start24,
        endTime: end24,
        subjectCode: rawCode,
        subjectName: String(e.subjectName || rawCode).trim(),
        type,
        weight,
        batches: normalizeBatchTokens(e.batches ?? e.batch),
        room: e.room ? String(e.room).trim() : null,
        confidence: VALID_CONF.includes(e.confidence) ? e.confidence : 'high',
        reason: e.reason ? String(e.reason).trim() : null,
      };
    })
    .filter(Boolean);
}

/**
 * Deterministic JS Timetable Reconciler:
 * 1. Normalizes all times to 24h HH:MM.
 * 2. Expands slash-paired codes/batches & removes merged-lab ghosts/overlap duplicates.
 * 3. Fills missing subject names & exam slots from courseCatalog[] + expectedManifest[].
 * 4. Ensures subjects[] covers every code+type pair, sorted cleanly.
 * 5. Computes missingFromManifest[] warnings if manifest items weren't found.
 */
export function reconcileTimetableOutput(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};

  const lunchWindow =
    obj.lunchWindow &&
    typeof obj.lunchWindow === 'object' &&
    typeof obj.lunchWindow.startTime === 'string' &&
    typeof obj.lunchWindow.endTime === 'string'
      ? {
          startTime:
            normalizeCollegeTime24h(obj.lunchWindow.startTime) ||
            obj.lunchWindow.startTime.trim(),
          endTime:
            normalizeCollegeTime24h(obj.lunchWindow.endTime) ||
            obj.lunchWindow.endTime.trim(),
        }
      : null;

  const courseCatalog = Array.isArray(obj.courseCatalog)
    ? obj.courseCatalog
        .filter((c) => c && typeof c.code === 'string' && c.code.trim())
        .map((c) => ({
          code: c.code.replace(/\s+/g, '').toUpperCase(),
          fullName: String(c.fullName || c.code).trim(),
          examSlot: c.examSlot ? String(c.examSlot).trim().toUpperCase() : null,
        }))
    : [];

  const expectedManifest = Array.isArray(obj.expectedManifest)
    ? obj.expectedManifest
        .filter((m) => m && typeof m.code === 'string' && m.code.trim())
        .map((m) => ({
          code: m.code.replace(/\s+/g, '').toUpperCase(),
          name: String(m.name || m.code).trim(),
          type: VALID_TYPES.includes(m.type) ? m.type : 'Tutorial',
          batches: normalizeBatchTokens(m.batches ?? m.batch),
        }))
    : [];

  const catalogByCode = new Map();
  courseCatalog.forEach((c) => {
    if (!catalogByCode.has(c.code) || c.fullName.length > catalogByCode.get(c.code).fullName.length) {
      catalogByCode.set(c.code, c);
    }
  });
  const manifestNameByCode = new Map();
  expectedManifest.forEach((m) => {
    if (
      m.name &&
      m.name.toUpperCase() !== m.code &&
      (!manifestNameByCode.has(m.code) || m.name.length > manifestNameByCode.get(m.code).length)
    ) {
      manifestNameByCode.set(m.code, m.name);
    }
  });

  const normalizedRawEntries = normalizeEntriesList(obj.entries);
  const dedupedEntries = reconcileAndDedupeEntries(normalizedRawEntries, lunchWindow);

  const enrichedEntries = dedupedEntries.map((ent) => {
    const code = ent.subjectCode.replace(/\s+/g, '').toUpperCase();
    const cat = catalogByCode.get(code);
    const manName = manifestNameByCode.get(code);
    const existing = (ent.subjectName || '').trim();
    const bestName =
      cat?.fullName ||
      (existing && existing.toUpperCase() !== code ? existing : null) ||
      manName ||
      existing ||
      code;
    return {
      ...ent,
      subjectCode: code,
      subjectName: bestName,
    };
  });

  const subjectMap = new Map();
  (Array.isArray(obj.subjects) ? obj.subjects : []).forEach((s) => {
    if (!s || typeof s.code !== 'string' || !s.code.trim()) return;
    const code = s.code.replace(/\s+/g, '').toUpperCase();
    const type = VALID_TYPES.includes(s.type) ? s.type : 'Lecture';
    const key = `${code}::${type}`;
    const cat = catalogByCode.get(code);
    const manName = manifestNameByCode.get(code);
    const existing = String(s.name || '').trim();
    const bestName =
      cat?.fullName ||
      (existing && existing.toUpperCase() !== code ? existing : null) ||
      manName ||
      existing ||
      code;
    subjectMap.set(key, {
      code,
      name: bestName,
      type,
      weight:
        type === 'Lab'
          ? Math.max(2, Math.min(4, Math.round(Number(s.weight) || 2)))
          : Math.max(1, Math.min(4, Math.round(Number(s.weight) || 1))),
      examSlot: s.examSlot ? String(s.examSlot).trim().toUpperCase() : cat?.examSlot || null,
    });
  });

  enrichedEntries.forEach((ent) => {
    const key = `${ent.subjectCode}::${ent.type}`;
    if (!subjectMap.has(key)) {
      const cat = catalogByCode.get(ent.subjectCode);
      subjectMap.set(key, {
        code: ent.subjectCode,
        name: ent.subjectName,
        type: ent.type,
        weight: ent.weight,
        examSlot: cat?.examSlot || null,
      });
    }
  });

  const warnings = Array.isArray(obj.warnings)
    ? obj.warnings.filter((w) => typeof w === 'string' && w.trim())
    : [];

  const missingFromManifest = [];
  expectedManifest.forEach((m) => {
    const matched = enrichedEntries.some((e) => {
      if (e.subjectCode !== m.code || e.type !== m.type) return false;
      if (m.batches.length === 0 || e.batches.length === 0) return true;
      return m.batches.some((b) => e.batches.includes(b));
    });
    if (!matched) {
      missingFromManifest.push(`${m.code} (${m.type})`);
    }
  });
  if (missingFromManifest.length > 0) {
    warnings.push(
      `Manifest check: not yet matched in schedule (${missingFromManifest.join(', ')}).`
    );
  }

  return {
    detectedFormat: VALID_FORMATS.includes(obj.detectedFormat) ? obj.detectedFormat : 'text',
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
    subjects: [...subjectMap.values()],
    courseCatalog,
    expectedManifest,
    entries: enrichedEntries,
    missingFromManifest,
    warnings: Array.from(new Set(warnings)),
  };
}

async function readRequestBody(req) {
  if (req.body && typeof req.body === 'object') {
    const approxBytes = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
    if (approxBytes > MAX_PAYLOAD_BYTES) {
      const err = new Error('Text payload exceeds 250 KB limit.');
      err.statusCode = 413;
      throw err;
    }
    return req.body;
  }

  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_PAYLOAD_BYTES) {
      const err = new Error('Text payload exceeds 250 KB limit.');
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
      const err = new Error('Text payload exceeds 250 KB limit.');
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
      error: err?.message || 'Invalid JSON request payload.',
    });
  }

  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) {
    return sendJson(res, 400, {
      error: 'Timetable text is required.',
      code: 'EMPTY_TEXT',
    });
  }

  const fileName = typeof body?.fileName === 'string' ? body.fileName.trim().slice(0, 120) : '';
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

  const userPrompt = [
    fileName ? `Source File: ${fileName}` : 'Source: Pasted Schedule Text',
    section
      ? `Target Section Filter: "${section}" (Extract classes ONLY for this section; match ignoring minor spaces/parens like CSE (R1) vs CSE(R1). Still include ALL P1/P2/T1/T2 batches in that section tagged in batches[].)`
      : 'Target Section Filter: None (Extract all classes cleanly; tag any P/T batches in batches[].)',
    practicalBatch || tutorialBatch
      ? `Student Batch Preferences: Practical=${practicalBatch || 'All'}, Tutorial=${tutorialBatch || 'All'} (Still emit every batch found in the target section so live UI switching works.)`
      : null,
    '',
    '--- TIMETABLE TEXT ---',
    text,
  ]
    .filter((line) => line !== null)
    .join('\n');

  try {
    const result = await callGeminiWithFailover({
      apiKey,
      systemInstruction: TEXT_TIMETABLE_SYSTEM_PROMPT,
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      maxOutputTokens: 16384,
      responseSchema: TIMETABLE_RESPONSE_SCHEMA,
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

    const parsed = safeParseGeminiJson(rawText);
    return sendJson(res, 200, {
      modelUsed: result.modelUsed,
      ...reconcileTimetableOutput(parsed),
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
