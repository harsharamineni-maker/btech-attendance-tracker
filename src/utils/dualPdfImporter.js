import {
  detectTimetableFromPages,
  encodeSelectedPagesForVision,
  normalizeVisionResponse,
  prepareTimetableUpload,
} from './pdfTimetableDetector';
import {
  alignEntriesToCanonicalHourlySlots,
  formatClockMinutes,
  getMergedTimeRange,
  getSlotSpanCount,
  parseClockMinutes,
} from './scheduleEngine';

export {
  prepareTimetableUpload,
  alignEntriesToCanonicalHourlySlots,
  getMergedTimeRange,
  getSlotSpanCount,
};

const VISION_MAX_DIM = 1350;
const VISION_JPEG_QUALITY = 0.76;
const EXTRACT_CONCURRENCY = 3;
const PAGE_STAGGER_MS = 120;
const CLIENT_RETRY_DELAY_MS = 1200;
const AUDIT_CHUNK_SIZE = 3;

function sleepClient(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

export class VisionApiError extends Error {
  constructor(message, { status = 500, code = 'VISION_API_ERROR', canFallbackLocal = false } = {}) {
    super(message);
    this.name = 'VisionApiError';
    this.status = status;
    this.code = code;
    this.canFallbackLocal = canFallbackLocal;
  }
}

/**
 * Heuristic check to prevent noisy CamScanner/OCR text layers from corrupting Gemini Vision's reading.
 */
export function detectIsLikelyScanned(pageMeta) {
  const text = String(pageMeta?.extractedText || '').trim();
  if (!text || text.length < 80) return true;
  if (/camscanner/i.test(text)) return true;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 12) {
    const singleWordLines = lines.filter((l) => l.split(/\s+/).length <= 1).length;
    if (singleWordLines / lines.length > 0.65) return true;
  }
  return false;
}

/**
 * Clean typed course-catalog / exam-slot / batch-index pages (Pages 6–8) can be parsed
 * cleanly from PDF text in 1–2s without uploading a large Vision JPEG.
 */
export function isTextFastReferencePage(pageMeta) {
  if (!pageMeta || detectIsLikelyScanned(pageMeta)) return false;
  const txt = String(pageMeta.extractedText || '').trim();
  if (txt.length <= 300) return false;
  const hasRefKeywords =
    /\b(?:exam\s*slots?|list\s*of\s*practicals?|practicals?\s*\/\s*tutorials?|theory\s*course\s*title|lab\s*\/\s*tutorial\s*courses?|batch\s*allocation|course\s*details?)\b/i.test(
      txt
    );
  if (!hasRefKeywords) return false;
  // Never skip image if page contains hourly Mon–Sat class grid ranges (e.g. 8:00-8:55)
  const looksLikeTimeGrid =
    /\b(?:0?[89]|1[0-7])[:.]00\s*[-–]\s*(?:0?[89]|1[0-7])[:.]55\b/.test(txt);
  return !looksLikeTimeGrid;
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
 * without dropping or overwriting batches at identical slots.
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

const VALID_DAYS_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CONF_RANK_CLIENT = { high: 3, medium: 2, low: 1 };

/**
 * Deterministic JS Interval-Overlap, Lunch-Boundary & Chronological Reconciler.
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
  VALID_DAYS_ORDER.forEach((d) => byDay.set(d, []));
  afterLunchGuard.forEach((item) => {
    if (byDay.has(item.day)) byDay.get(item.day).push(item);
  });

  const finalResults = [];
  VALID_DAYS_ORDER.forEach((day) => {
    const dayItems = byDay.get(day) || [];
    dayItems.sort((a, b) => {
      if (a._startMins !== b._startMins) return a._startMins - b._startMins;
      if (b._dur !== a._dur) return b._dur - a._dur;
      const confDiff =
        (CONF_RANK_CLIENT[b.confidence] || 0) - (CONF_RANK_CLIENT[a.confidence] || 0);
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

/**
 * Filter section entries deterministically by Practical Batch (Labs) and Tutorial Batch (Tutorials).
 */
export function filterEntriesByBatch(
  entries = [],
  { practicalBatch = '', tutorialBatch = '' } = {}
) {
  const pTarget = (practicalBatch || '').trim().toUpperCase();
  const tTarget = (tutorialBatch || '').trim().toUpperCase();
  const pActive = pTarget && pTarget !== 'ALL';
  const tActive = tTarget && tTarget !== 'ALL';

  return (Array.isArray(entries) ? entries : []).filter((ent) => {
    const batches = normalizeBatchTokens(ent?.batches ?? ent?.batch);
    if (batches.length === 0) return true;

    if (ent.type === 'Lab') {
      if (!pActive) return true;
      return batches.includes(pTarget);
    }
    if (ent.type === 'Tutorial') {
      if (!tActive) return true;
      return batches.includes(tTarget);
    }
    if (pActive && batches.some((b) => /^P\d+$/i.test(b))) {
      return batches.includes(pTarget);
    }
    if (tActive && batches.some((b) => /^T\d+$/i.test(b))) {
      return batches.includes(tTarget);
    }
    return true;
  });
}

function getEntryMinuteSpan(ent) {
  let startStr = ent?.startTime;
  let endStr = ent?.endTime;
  if ((!startStr || !endStr) && typeof ent?.slotLabel === 'string') {
    const parts = ent.slotLabel.split(/\s*[–—-]\s*/);
    startStr = startStr || parts[0]?.trim();
    endStr = endStr || parts[1]?.trim();
  }
  const startMins = parseClockMinutes(startStr);
  if (startMins === null) return null;
  let endMins = parseClockMinutes(endStr);
  if (endMins === null || endMins <= startMins) {
    const dur = Number(ent?.durationMinutes) || (ent?.type === 'Lab' ? 115 : 55);
    endMins = startMins + dur;
  }
  return {
    startStr: formatClockMinutes(startMins),
    startMins,
    endMins,
  };
}

export function makeEntryConflictKey(day, startTime, code, type) {
  return `${day}|${startTime || ''}|${(code || '').toUpperCase()}|${type || 'Lecture'}`;
}

/**
 * Detect exact same-slot AND overlapping-interval collisions across filtered entries.
 */
export function findSlotCollisions(rawEntries = []) {
  const { collisions } = analyzeSlotConflicts(rawEntries);
  return collisions;
}

export function analyzeSlotConflicts(rawEntries = []) {
  const byDay = new Map();
  (Array.isArray(rawEntries) ? rawEntries : []).forEach((ent) => {
    if (!ent?.day) return;
    if (!byDay.has(ent.day)) byDay.set(ent.day, []);
    byDay.get(ent.day).push(ent);
  });

  const collisions = [];
  const seenDescriptions = new Set();
  const conflictKeys = new Set();

  byDay.forEach((items, day) => {
    const withSpan = items
      .map((ent) => {
        const span = getEntryMinuteSpan(ent);
        return span ? { ent, ...span } : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.startMins - b.startMins);

    for (let i = 0; i < withSpan.length; i += 1) {
      const a = withSpan[i];
      const overlappingGroup = [a];
      for (let j = i + 1; j < withSpan.length; j += 1) {
        const b = withSpan[j];
        if (b.startMins < a.endMins && a.startMins < b.endMins) {
          overlappingGroup.push(b);
        }
      }
      if (overlappingGroup.length > 1) {
        const descItems = overlappingGroup
          .map((g) => {
            const code = g.ent.code || g.ent.subjectCode || 'SUB';
            const bTag = g.ent.batches?.length ? ` [${g.ent.batches.join('/')}]` : '';
            conflictKeys.add(makeEntryConflictKey(day, g.startStr, code, g.ent.type));
            return `${code}${bTag}`;
          })
          .join(' & ');
        const msg = `${day} ${a.startStr}: ${descItems}`;
        if (!seenDescriptions.has(msg)) {
          seenDescriptions.add(msg);
          collisions.push(msg);
        }
      }
    }
  });

  return { collisions, conflictKeys: [...conflictKeys] };
}

/**
 * Verify extracted entries against expectedManifest[] (from index/batch pages).
 * Returns missing items for audit recovery + human-readable auditWarnings for the UI.
 */
export function computeManifestAudit(
  expectedManifest = [],
  entries = [],
  { practicalBatch = '', tutorialBatch = '' } = {}
) {
  if (!Array.isArray(expectedManifest) || expectedManifest.length === 0) {
    return {
      totalExpected: 0,
      matchedCount: 0,
      missingItems: [],
      auditWarnings: [],
      manifestVerified: false,
    };
  }

  const pTarget = (practicalBatch || '').trim().toUpperCase();
  const tTarget = (tutorialBatch || '').trim().toUpperCase();
  const pActive = pTarget && pTarget !== 'ALL';
  const tActive = tTarget && tTarget !== 'ALL';

  // Determine which batches exist in the extracted entries when no explicit filter is selected
  const seenBatches = new Set();
  entries.forEach((e) => {
    normalizeBatchTokens(e?.batches ?? e?.batch).forEach((b) => seenBatches.add(b));
  });

  const missingItems = [];
  const auditWarnings = [];
  let totalExpected = 0;
  let matchedCount = 0;

  expectedManifest.forEach((m) => {
    const mCode = (m.code || '').replace(/\s+/g, '').toUpperCase();
    const mType = m.type || 'Tutorial';
    const mBatches = normalizeBatchTokens(m.batches || []);
    if (!mCode) return;

    let relevantBatches = mBatches;
    if (mType === 'Lab' && pActive) {
      relevantBatches = mBatches.length > 0 ? mBatches.filter((b) => b === pTarget) : [pTarget];
    } else if (mType === 'Tutorial' && tActive) {
      relevantBatches = mBatches.length > 0 ? mBatches.filter((b) => b === tTarget) : [tTarget];
    } else if (mBatches.length > 0 && seenBatches.size > 0) {
      const intersect = mBatches.filter((b) => seenBatches.has(b));
      if (intersect.length > 0) relevantBatches = intersect;
    }

    if (relevantBatches.length === 0 && mBatches.length > 0) {
      // Filtered out by user's selected batch (not applicable)
      return;
    }

    if (relevantBatches.length === 0) {
      totalExpected += 1;
      const found = entries.some(
        (e) => (e.code || e.subjectCode) === mCode && e.type === mType
      );
      if (found) {
        matchedCount += 1;
      } else {
        missingItems.push({ code: mCode, name: m.name || mCode, type: mType, batch: null });
        auditWarnings.push(`Index lists ${mCode} (${mType}) — not detected in Mon–Fri. Click + Add Missing Class below to add it.`);
      }
      return;
    }

    relevantBatches.forEach((batchTok) => {
      totalExpected += 1;
      const found = entries.some((e) => {
        const eCode = (e.code || e.subjectCode || '').toUpperCase();
        const eBatches = normalizeBatchTokens(e?.batches ?? e?.batch);
        return (
          eCode === mCode &&
          e.type === mType &&
          (eBatches.length === 0 || eBatches.includes(batchTok))
        );
      });
      if (found) {
        matchedCount += 1;
      } else {
        missingItems.push({ code: mCode, name: m.name || mCode, type: mType, batch: batchTok });
        auditWarnings.push(
          `Index lists ${mCode} (${mType} · ${batchTok}) — not detected in Mon–Fri. Click + Add Missing Class below to add it.`
        );
      }
    });
  });

  return {
    totalExpected,
    matchedCount,
    missingItems,
    auditWarnings,
    manifestVerified: totalExpected > 0 && missingItems.length === 0,
  };
}

/**
 * Rebuild materialized schedule + audit status instantaneously from cached rawImportData.
 */
export function rebuildImportedSchedule(
  rawImportData,
  {
    practicalBatch = '',
    tutorialBatch = '',
    countTutorialsWithLectures = false,
  } = {}
) {
  if (!rawImportData) return null;

  const cleanedAllEntries = reconcileAndDedupeEntries(
    rawImportData.allEntries || [],
    rawImportData.lunchWindow || null
  );

  const filteredEntries = filterEntriesByBatch(cleanedAllEntries, {
    practicalBatch,
    tutorialBatch,
  });

  const audit = computeManifestAudit(rawImportData.expectedManifest || [], filteredEntries, {
    practicalBatch,
    tutorialBatch,
  });

  if (filteredEntries.length === 0) {
    return {
      mode: rawImportData.mode || 'vision_ai',
      strategy: rawImportData.strategy || 'Vision AI',
      detectedFormat: rawImportData.detectedFormat || 'grid',
      confidence: 'medium',
      warnings: [
        ...(rawImportData.warnings || []),
        `No sessions matched Practical=${practicalBatch || 'All'} / Tutorial=${tutorialBatch || 'All'}. Try switching batch to "All".`,
      ],
      detectedBatchesOrSections: rawImportData.detectedBatchesOrSections || [],
      semesterDates: rawImportData.semesterDates || null,
      rawEntries: [],
      subjects: [],
      timeSlots: [],
      timetable: { Mon: [], Tue: [], Wed: [], Thu: [], Fri: [], Sat: [] },
      collisions: [],
      conflictKeys: [],
      auditWarnings: audit.auditWarnings,
      manifestVerified: false,
      manifestStats: { matched: audit.matchedCount, total: audit.totalExpected },
      calendar: rawImportData.calendar || null,
      rawImportData,
    };
  }

  const timetableResult = normalizeVisionResponse(
    {
      detectedFormat: rawImportData.detectedFormat,
      semesterStart: rawImportData.semesterDates?.semesterStart || null,
      semesterEnd: rawImportData.semesterDates?.semesterEnd || null,
      detectedBatchesOrSections: rawImportData.detectedBatchesOrSections || [],
      subjects: rawImportData.subjects || [],
      courseCatalog: rawImportData.courseCatalog || [],
      entries: filteredEntries,
      warnings: rawImportData.warnings || [],
    },
    { countTutorialsWithLectures }
  );

  if (rawImportData.calendar?.examSlots?.length) {
    const slotInfoByLetter = new Map();
    rawImportData.calendar.examSlots.forEach((es) => {
      const letter = String(es?.slot || '').trim().toUpperCase();
      if (letter) slotInfoByLetter.set(letter, es);
    });
    timetableResult.subjects = timetableResult.subjects.map((sub) => {
      const es = sub.examSlot ? slotInfoByLetter.get(sub.examSlot) : null;
      return es
        ? {
            ...sub,
            midSemDate: es.midSemDate || null,
            endSemDate: es.endSemDate || null,
          }
        : sub;
    });
  }

  const { collisions, conflictKeys } = analyzeSlotConflicts(timetableResult.rawEntries || []);

  return {
    ...timetableResult,
    semesterDates: rawImportData.semesterDates || timetableResult.semesterDates || null,
    collisions,
    conflictKeys,
    auditWarnings: audit.auditWarnings,
    manifestVerified: audit.manifestVerified,
    manifestStats: { matched: audit.matchedCount, total: audit.totalExpected },
    failedPages: Array.isArray(rawImportData.failedPages) ? rawImportData.failedPages : [],
    modelsUsed: Array.isArray(rawImportData.modelsUsed) ? rawImportData.modelsUsed : [],
    calendar: rawImportData.calendar || null,
    rawImportData,
  };
}

function formatVisionErrorMessage(scope, status, rawMsg, code) {
  const clean = (rawMsg || '').trim();
  if (status === 429 || /rate limit|quota|resource exhausted/i.test(clean)) {
    return `Vision AI ${scope} error (429): Rate limit exceeded — wait a moment and retry.`;
  }
  return `Vision AI ${scope} error (${status || code || '500'}): ${clean || 'Request failed.'}`;
}

function buildFallbackCalendarFromText(prepared) {
  const fullText = (prepared?.pages || []).map((p) => p.extractedText || '').join('\n');
  const warnings = [
    'Server Vision AI key not configured — extracted basic dates from local text. Verify holidays & Working Saturdays.',
  ];
  const isoMatches = fullText.match(/\b20\d{2}-\d{2}-\d{2}\b/g) || [];
  return {
    mode: 'local_fallback',
    academicTerm: null,
    semesterStart: isoMatches[0] || null,
    lastTeachingDate: isoMatches[1] || null,
    attendanceDisplayDate: null,
    holidays: [],
    dayOverrides: [],
    examSlots: [],
    events: [],
    warnings,
  };
}

/**
 * Analyze an Academic Calendar PDF / image (up to 3 pages) via /api/parse-calendar.
 */
export async function analyzeAcademicCalendar(preparedCalendar, onProgress = null) {
  if (!preparedCalendar || !preparedCalendar.pages?.length) return null;
  onProgress?.('Reading Academic Calendar…');

  const pageNums = preparedCalendar.pages.slice(0, 3).map((p) => p.pageNumber);
  const encodedPages = await encodeSelectedPagesForVision(preparedCalendar, pageNums, {
    maxDim: VISION_MAX_DIM,
    quality: VISION_JPEG_QUALITY,
    maxPages: 3,
  });

  let res;
  let data = {};
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      res = await fetch('/api/parse-calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pages: encodedPages }),
      });
      data = await res.json().catch(() => ({}));
      if (res.ok || (res.status === 503 && data?.code === 'MISSING_API_KEY')) break;
      if (attempt === 0 && (res.status === 503 || res.status === 504)) {
        onProgress?.('Academic Calendar service busy — retrying with fast backup model…');
        await sleepClient(CLIENT_RETRY_DELAY_MS);
        continue;
      }
      break;
    } catch (networkErr) {
      if (attempt === 0) {
        onProgress?.('Calendar request timed out — retrying…');
        await sleepClient(CLIENT_RETRY_DELAY_MS);
        continue;
      }
      throw new VisionApiError(
        `Vision AI Calendar network error: ${networkErr?.message || 'Request failed or timed out.'}`,
        { status: 0, code: 'NETWORK_ERROR', canFallbackLocal: preparedCalendar.kind === 'pdf' }
      );
    }
  }

  if (res.ok) {
    return {
      mode: 'vision_ai',
      academicTerm: data.academicTerm || null,
      semesterStart: /^\d{4}-\d{2}-\d{2}$/.test(data.semesterStart || '')
        ? data.semesterStart
        : null,
      lastTeachingDate: /^\d{4}-\d{2}-\d{2}$/.test(data.lastTeachingDate || '')
        ? data.lastTeachingDate
        : null,
      attendanceDisplayDate: /^\d{4}-\d{2}-\d{2}$/.test(data.attendanceDisplayDate || '')
        ? data.attendanceDisplayDate
        : null,
      holidays: Array.isArray(data.holidays)
        ? data.holidays
            .filter((h) => h?.startDate)
            .map((h, i) => ({
              id: `cal_hol_${i + 1}_${Date.now()}`,
              label: (h.label || 'Holiday').trim(),
              startDate: h.startDate,
              endDate: h.endDate && h.endDate >= h.startDate ? h.endDate : h.startDate,
              kind: h.kind === 'exam_break' ? 'exam_break' : 'public_holiday',
            }))
        : [],
      dayOverrides: Array.isArray(data.dayOverrides)
        ? data.dayOverrides
            .filter(
              (o) =>
                /^\d{4}-\d{2}-\d{2}$/.test(o?.date || '') &&
                ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(o?.followDay)
            )
            .map((o, i) => ({
              id: `cal_ovr_${i + 1}_${o.date}`,
              date: o.date,
              followDay: o.followDay,
              label: (o.label || `Instruction Day (${o.followDay} Timetable)`).trim(),
              confidence: ['high', 'medium', 'low'].includes(o.confidence)
                ? o.confidence
                : 'high',
              reason: o.reason || null,
            }))
        : [],
      examSlots: Array.isArray(data.examSlots) ? data.examSlots : [],
      events: Array.isArray(data.events)
        ? data.events
            .filter((e) => e?.startDate)
            .map((e, i) => ({
              id: `cal_ev_${i + 1}_${Date.now()}`,
              label: (e.label || 'Academic Event').trim(),
              startDate: e.startDate,
              endDate: e.endDate && e.endDate >= e.startDate ? e.endDate : e.startDate,
              kind: e.kind || 'activity',
            }))
        : [],
      warnings: Array.isArray(data.warnings) ? data.warnings.filter(Boolean) : [],
    };
  }

  if (res.status === 503 && data?.code === 'MISSING_API_KEY') {
    return buildFallbackCalendarFromText(preparedCalendar);
  }

  throw new VisionApiError(
    formatVisionErrorMessage('Calendar', res.status, data?.error, data?.code),
    {
      status: res.status,
      code: data?.code || 'GEMINI_API_ERROR',
      canFallbackLocal: preparedCalendar.kind === 'pdf',
    }
  );
}

/**
 * Explicit local text fallback runner.
 */
export function runLocalDualFallback({
  preparedCalendar = null,
  preparedTimetable,
  selectedTimetablePages = null,
  countTutorialsWithLectures = false,
  note = 'Used local text PDF parser.',
}) {
  if (!preparedTimetable || preparedTimetable.kind !== 'pdf' || !preparedTimetable.rawPdfPages) {
    throw new Error('Local text fallback only supports PDFs with selectable text.');
  }

  const allPageNums =
    selectedTimetablePages && selectedTimetablePages.length > 0
      ? [...selectedTimetablePages].sort((a, b) => a - b)
      : preparedTimetable.pages.map((p) => p.pageNumber);

  const selectedRawPages = preparedTimetable.rawPdfPages.filter((p) =>
    allPageNums.includes(p.pageNumber)
  );
  if (!selectedRawPages.some((p) => p.tokens && p.tokens.length > 0)) {
    throw new Error(
      'This PDF contains scanned images with no selectable text — Vision AI is required.'
    );
  }

  const localResult = detectTimetableFromPages(selectedRawPages, {
    countTutorialsWithLectures,
  });
  const calendarResult = preparedCalendar ? buildFallbackCalendarFromText(preparedCalendar) : null;

  return {
    ...localResult,
    mode: 'local_fallback',
    fallbackNotice: note,
    collisions: findSlotCollisions(localResult.rawEntries || []),
    auditWarnings: [],
    manifestVerified: false,
    calendar: calendarResult,
  };
}

function deduplicateManifestItems(manifestList = []) {
  const deduped = [];
  const keys = new Set();
  manifestList.forEach((m) => {
    const code = (m?.code || '').replace(/\s+/g, '').toUpperCase();
    const type = m?.type || 'Tutorial';
    const batches = normalizeBatchTokens(m?.batches || []);
    const k = `${code}|${type}|${[...batches].sort().join(',')}`;
    if (!code || keys.has(k)) return;
    keys.add(k);
    deduped.push({ code, name: m.name || code, type, batches });
  });
  return deduped;
}

function enrichCatalogAndManifestNames(subjects = [], entries = [], catalog = [], manifest = []) {
  const catalogMap = new Map();
  catalog.forEach((item) => {
    const code = (item?.code || '').replace(/\s+/g, '').toUpperCase();
    if (!code) return;
    catalogMap.set(code, {
      fullName: (item.fullName || '').trim(),
      examSlot: item.examSlot ? String(item.examSlot).trim().toUpperCase() : null,
    });
  });

  const manifestNameMap = new Map();
  manifest.forEach((m) => {
    const code = (m?.code || '').replace(/\s+/g, '').toUpperCase();
    const mName = (m?.name || '').trim();
    if (!code || !mName || mName.toUpperCase() === code) return;
    const prev = manifestNameMap.get(code);
    if (!prev || mName.length > prev.length) {
      manifestNameMap.set(code, mName);
    }
  });

  const enrichedEntries = entries.map((ent) => {
    const code = (ent?.subjectCode || '').replace(/\s+/g, '').toUpperCase();
    const cat = catalogMap.get(code);
    const manifestName = manifestNameMap.get(code);
    const existingName = (ent?.subjectName || '').trim();
    const bestName =
      cat?.fullName ||
      (existingName && existingName.toUpperCase() !== code ? existingName : null) ||
      manifestName ||
      existingName ||
      code;
    return { ...ent, subjectName: bestName };
  });

  const enrichedSubjects = subjects.map((sub) => {
    const code = (sub?.code || '').replace(/\s+/g, '').toUpperCase();
    const cat = catalogMap.get(code);
    const manifestName = manifestNameMap.get(code);
    const existingName = (sub?.name || '').trim();
    const bestName =
      cat?.fullName ||
      (existingName && existingName.toUpperCase() !== code ? existingName : null) ||
      manifestName ||
      existingName ||
      code;
    return {
      ...sub,
      name: bestName,
      examSlot: sub.examSlot || cat?.examSlot || null,
    };
  });

  return { enrichedSubjects, enrichedEntries };
}

async function fetchTimetablePageWithRetry({
  payloadPage,
  section,
  practicalBatch,
  tutorialBatch,
  hasSelectablePdfText,
  onProgress,
  retryDelayMs = CLIENT_RETRY_DELAY_MS,
}) {
  const pNum = payloadPage?.pageNumber || 1;
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let res;
    let data = {};
    try {
      res = await fetch('/api/parse-timetable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'extract',
          page: payloadPage,
          section: section.trim(),
          practicalBatch: practicalBatch.trim(),
          tutorialBatch: tutorialBatch.trim(),
        }),
      });
      data = await res.json().catch(() => ({}));
    } catch (networkErr) {
      lastError = {
        status: 0,
        code: 'NETWORK_ERROR',
        error: `Vision AI network error on Page ${pNum}: ${
          networkErr?.message || 'Request failed or timed out.'
        }`,
      };
      if (attempt === 0) {
        onProgress?.(`Page ${pNum} busy — retrying with fast backup model…`);
        await sleepClient(retryDelayMs);
        continue;
      }
      return { ok: false, ...lastError, canFallbackLocal: hasSelectablePdfText };
    }

    if (res.ok) {
      return { ok: true, data };
    }

    if (res.status === 503 && data?.code === 'MISSING_API_KEY') {
      return { ok: false, missingKey: true, status: 503, data };
    }

    lastError = {
      status: res.status,
      code: data?.code || 'GEMINI_API_ERROR',
      error: formatVisionErrorMessage(`Page ${pNum}`, res.status, data?.error, data?.code),
    };

    if (attempt === 0 && (res.status === 429 || res.status === 503 || res.status === 504)) {
      onProgress?.(
        res.status === 429
          ? `Page ${pNum} rate-limited — pausing briefly to retry…`
          : `Page ${pNum} busy — retrying with fast backup model…`
      );
      await sleepClient(retryDelayMs);
      continue;
    }

    return { ok: false, ...lastError, canFallbackLocal: hasSelectablePdfText };
  }

  return { ok: false, ...(lastError || { status: 503, code: 'GEMINI_API_ERROR', error: `Page ${pNum} failed.` }), canFallbackLocal: hasSelectablePdfText };
}

async function prepareSinglePagePayload(preparedTimetable, pNum, pageMeta) {
  if (preparedTimetable.kind === 'pdf' && isTextFastReferencePage(pageMeta)) {
    return {
      pageNumber: pNum,
      imageBase64: null,
      mimeType: null,
      extractedText: pageMeta.extractedText || '',
      isLikelyScanned: false,
      textFast: true,
    };
  }
  const [encoded] = await encodeSelectedPagesForVision(preparedTimetable, [pNum], {
    maxDim: VISION_MAX_DIM,
    quality: VISION_JPEG_QUALITY,
    maxPages: 1,
  });
  return {
    ...encoded,
    isLikelyScanned:
      preparedTimetable.kind === 'image' ? true : detectIsLikelyScanned(pageMeta),
  };
}

/**
 * 4-Stage High-Speed Verified Slot-by-Slot Timetable Engine:
 * 1. Sends clean catalog/manifest pages (Pages 6–8) as fast TEXT-ONLY without image encoding.
 * 2. Renders grid pages cleanly at 1350px (JPEG 0.76) with clean extractedText booster.
 * 3. Runs Academic Calendar + Timetable worker pool (concurrency = 3) in parallel with 429/503 retry & partial recovery.
 * 4. Skips mode:"audit" whenever Pass 1 already satisfies expectedManifest[] for the user's batch.
 */
export async function analyzeDualImport({
  preparedCalendar = null,
  preparedTimetable,
  selectedTimetablePages = null,
  section = '',
  practicalBatch = '',
  tutorialBatch = '',
  countTutorialsWithLectures = false,
  onProgress = null,
  concurrency = EXTRACT_CONCURRENCY,
  staggerMs = PAGE_STAGGER_MS,
  retryDelayMs = CLIENT_RETRY_DELAY_MS,
}) {
  if (!preparedTimetable || !preparedTimetable.pages?.length) {
    throw new Error('Please upload a Weekly Timetable PDF or screenshot.');
  }

  const allPageNums =
    selectedTimetablePages && selectedTimetablePages.length > 0
      ? [...selectedTimetablePages].sort((a, b) => a - b)
      : preparedTimetable.pages.map((p) => p.pageNumber);

  const hasSelectablePdfText =
    preparedTimetable.kind === 'pdf' &&
    preparedTimetable.rawPdfPages?.some(
      (p) => allPageNums.includes(p.pageNumber) && p.tokens && p.tokens.length > 0
    );

  onProgress?.(
    preparedCalendar
      ? `Preparing Calendar + ${allPageNums.length} timetable pages…`
      : `Preparing ${allPageNums.length} timetable pages…`
  );

  // Start Academic Calendar in parallel with Timetable encoding/scanning
  let calendarError = null;
  const calendarPromise = preparedCalendar
    ? analyzeAcademicCalendar(preparedCalendar, null).catch((err) => {
        calendarError = err;
        return null;
      })
    : Promise.resolve(null);

  // Prepare payloads: text-fast for clean index pages, 1350px JPEG (0.76) for schedule grids
  const encodedPageMap = new Map();
  for (let i = 0; i < allPageNums.length; i += 1) {
    const pNum = allPageNums[i];
    const pageMeta = preparedTimetable.pages.find((p) => p.pageNumber === pNum);
    encodedPageMap.set(pNum, await prepareSinglePagePayload(preparedTimetable, pNum, pageMeta));
  }

  const pageResults = [];
  const failedPages = [];
  let completedCount = 0;
  let cursor = 0;
  let abortedMissingKey = false;

  onProgress?.(`Analyzed 0 of ${allPageNums.length} pages…`);

  // Parallel worker pool (concurrency = 3)
  const workerCount = Math.max(1, Math.min(concurrency, allPageNums.length));
  const runWorker = async (workerIdx) => {
    if (workerIdx > 0 && staggerMs > 0) {
      await sleepClient(workerIdx * staggerMs);
    }
    while (cursor < allPageNums.length && !abortedMissingKey) {
      const idx = cursor;
      cursor += 1;
      const pNum = allPageNums[idx];
      const payloadPage = encodedPageMap.get(pNum);

      const outcome = await fetchTimetablePageWithRetry({
        payloadPage,
        section,
        practicalBatch,
        tutorialBatch,
        hasSelectablePdfText,
        onProgress,
        retryDelayMs,
      });

      if (outcome.missingKey) {
        abortedMissingKey = true;
        return;
      }

      if (outcome.ok) {
        pageResults.push({ pageNumber: pNum, data: outcome.data });
        completedCount += 1;
        onProgress?.(`Analyzed ${completedCount} of ${allPageNums.length} pages…`);
      } else {
        failedPages.push({
          pageNumber: pNum,
          error: outcome.error,
          status: outcome.status,
          code: outcome.code,
        });
      }
    }
  };

  const [calendarResult] = await Promise.all([
    calendarPromise,
    ...Array.from({ length: workerCount }, (_, wIdx) => runWorker(wIdx)),
  ]);

  if (calendarError && !abortedMissingKey) {
    throw calendarError;
  }

  if (abortedMissingKey) {
    return runLocalDualFallback({
      preparedCalendar,
      preparedTimetable,
      selectedTimetablePages: allPageNums,
      countTutorialsWithLectures,
      note: 'Server Vision AI key not configured — fell back to local text parser.',
    });
  }

  if (completedCount === 0 && failedPages.length > 0) {
    const first = failedPages[0];
    throw new VisionApiError(first.error, {
      status: first.status,
      code: first.code,
      canFallbackLocal: hasSelectablePdfText,
    });
  }

  const mergedSubjects = [];
  const mergedCatalog = [];
  const mergedEntries = [];
  const mergedManifest = [];
  const mergedWarnings = [];
  const mergedBatches = new Set();
  const modelsUsed = new Set();
  const dayPageNumbers = [];
  let detectedFormat = 'grid';
  let semStart = calendarResult?.semesterStart || null;
  let semEnd = calendarResult?.lastTeachingDate || null;
  let detectedLunchWindow = null;

  pageResults.forEach((item) => {
    if (!item?.data) return;
    const { pageNumber, data } = item;
    if (data.modelUsed) modelsUsed.add(data.modelUsed);
    if (data.detectedFormat) detectedFormat = data.detectedFormat;
    if (!semStart && data.semesterStart) semStart = data.semesterStart;
    if (!semEnd && data.semesterEnd) semEnd = data.semesterEnd;
    if (!detectedLunchWindow && data.lunchWindow?.startTime && data.lunchWindow?.endTime) {
      detectedLunchWindow = data.lunchWindow;
    }
    if (Array.isArray(data.subjects)) mergedSubjects.push(...data.subjects);
    if (Array.isArray(data.courseCatalog)) mergedCatalog.push(...data.courseCatalog);
    if (Array.isArray(data.expectedManifest)) mergedManifest.push(...data.expectedManifest);
    if (Array.isArray(data.entries)) mergedEntries.push(...data.entries);
    if (Array.isArray(data.warnings)) mergedWarnings.push(...data.warnings);
    if (Array.isArray(data.detectedBatchesOrSections)) {
      data.detectedBatchesOrSections.forEach((b) => b && mergedBatches.add(b));
    }
    if (
      data.pageType === 'day_grid' ||
      data.pageType === 'weekly_grid' ||
      (Array.isArray(data.entries) && data.entries.length > 0)
    ) {
      dayPageNumbers.push(pageNumber);
    }
  });

  const dedupedManifest = deduplicateManifestItems(mergedManifest);
  let allExpandedEntries = reconcileAndDedupeEntries(mergedEntries, detectedLunchWindow);

  // Automatic Missing-Class Audit Pass against expectedManifest[]
  if (dedupedManifest.length > 0 && dayPageNumbers.length > 0) {
    const preAudit = computeManifestAudit(dedupedManifest, allExpandedEntries, {
      practicalBatch,
      tutorialBatch,
    });
    if (preAudit.missingItems.length > 0) {
      onProgress?.(
        `Verifying & recovering ${preAudit.missingItems.length} missing tutorial/lab slot(s)…`
      );
      for (let i = 0; i < dayPageNumbers.length; i += AUDIT_CHUNK_SIZE) {
        const chunkNums = dayPageNumbers.slice(i, i + AUDIT_CHUNK_SIZE);
        const auditPages = chunkNums.map((n) => encodedPageMap.get(n)).filter(Boolean);
        try {
          const auditRes = await fetch('/api/parse-timetable', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'audit',
              pages: auditPages,
              section: section.trim(),
              missingItems: preAudit.missingItems,
              existingEntries: allExpandedEntries,
            }),
          });
          if (auditRes.ok) {
            const auditData = await auditRes.json().catch(() => ({}));
            if (auditData?.modelUsed) modelsUsed.add(auditData.modelUsed);
            if (Array.isArray(auditData?.recoveredEntries) && auditData.recoveredEntries.length > 0) {
              allExpandedEntries = reconcileAndDedupeEntries(
                [...allExpandedEntries, ...auditData.recoveredEntries],
                detectedLunchWindow
              );
            }
          }
        } catch {
          // Audit failure is non-fatal; auditWarnings will still flag missing manifest items cleanly
        }
      }
    }
  }

  if (allExpandedEntries.length === 0 && failedPages.length === 0) {
    throw new VisionApiError(
      'Vision AI scanned all selected pages but found 0 Mon–Sat timetable sessions matching your section. Check your Section name or page selection and retry.',
      {
        status: 200,
        code: 'NO_ENTRIES_MATCHED',
        canFallbackLocal: hasSelectablePdfText,
      }
    );
  }

  const { enrichedSubjects, enrichedEntries } = enrichCatalogAndManifestNames(
    mergedSubjects,
    allExpandedEntries,
    mergedCatalog,
    dedupedManifest
  );

  const examEvents = [];
  if (calendarResult?.examSlots?.length) {
    calendarResult.examSlots.forEach((es) => {
      const letter = String(es?.slot || '').trim().toUpperCase();
      if (!letter) return;
      if (es.midSemDate) {
        examEvents.push({
          id: `exam_mid_${letter}_${es.midSemDate}`,
          label: `Mid-Sem Slot ${letter}`,
          startDate: es.midSemDate,
          endDate: es.midSemDate,
          kind: 'exam_slot',
          slot: letter,
        });
      }
      if (es.endSemDate) {
        examEvents.push({
          id: `exam_end_${letter}_${es.endSemDate}`,
          label: `End-Sem Slot ${letter}`,
          startDate: es.endSemDate,
          endDate: es.endSemDate,
          kind: 'exam_slot',
          slot: letter,
        });
      }
    });
  }

  const rawImportData = {
    mode: 'vision_ai',
    strategy: `Vision AI (Slot-Verified) · ${
      {
        grid: 'Grid Matrix',
        list: 'Row List',
        multi_column: 'Multi-Column List',
        slot_matrix: 'Slot-Code Matrix',
        screenshot: 'Screenshot',
      }[detectedFormat] || 'Universal Layout'
    }`,
    detectedFormat,
    detectedBatchesOrSections: [...mergedBatches],
    semesterDates: semStart || semEnd ? { semesterStart: semStart, semesterEnd: semEnd } : null,
    lunchWindow: detectedLunchWindow,
    subjects: enrichedSubjects,
    courseCatalog: mergedCatalog,
    expectedManifest: dedupedManifest,
    allEntries: enrichedEntries,
    warnings: Array.from(new Set(mergedWarnings.filter(Boolean))),
    failedPages,
    modelsUsed: [...modelsUsed],
    calendar: calendarResult
      ? {
          ...calendarResult,
          events: [...(calendarResult.events || []), ...examEvents],
        }
      : null,
  };

  return rebuildImportedSchedule(rawImportData, {
    practicalBatch,
    tutorialBatch,
    countTutorialsWithLectures,
  });
}

/**
 * Re-scan a single previously failed timetable page and merge its extracted data
 * cleanly into existing rawImportData without re-scanning already-succeeded pages.
 */
export async function retrySingleTimetablePage({
  preparedTimetable,
  pageNumber,
  rawImportData,
  section = '',
  practicalBatch = '',
  tutorialBatch = '',
  countTutorialsWithLectures = false,
  onProgress = null,
  retryDelayMs = CLIENT_RETRY_DELAY_MS,
}) {
  if (!preparedTimetable || !rawImportData) {
    throw new Error('Missing prepared timetable or cached import state.');
  }
  const pageMeta = preparedTimetable.pages?.find((p) => p.pageNumber === pageNumber);
  onProgress?.(`Retrying Page ${pageNumber}…`);
  const payloadPage = await prepareSinglePagePayload(preparedTimetable, pageNumber, pageMeta);

  const outcome = await fetchTimetablePageWithRetry({
    payloadPage,
    section,
    practicalBatch,
    tutorialBatch,
    hasSelectablePdfText: preparedTimetable.kind === 'pdf',
    onProgress,
    retryDelayMs,
  });

  if (!outcome.ok) {
    throw new VisionApiError(
      outcome.error || `Failed to scan Page ${pageNumber}.`,
      { status: outcome.status, code: outcome.code }
    );
  }

  const data = outcome.data || {};
  const nextLunchWindow =
    rawImportData.lunchWindow ||
    (data.lunchWindow?.startTime && data.lunchWindow?.endTime ? data.lunchWindow : null);
  const nextCatalog = [
    ...(rawImportData.courseCatalog || []),
    ...(Array.isArray(data.courseCatalog) ? data.courseCatalog : []),
  ];
  const nextManifest = deduplicateManifestItems([
    ...(rawImportData.expectedManifest || []),
    ...(Array.isArray(data.expectedManifest) ? data.expectedManifest : []),
  ]);
  const nextSubjects = [
    ...(rawImportData.subjects || []),
    ...(Array.isArray(data.subjects) ? data.subjects : []),
  ];
  const mergedEntries = reconcileAndDedupeEntries(
    [
      ...(rawImportData.allEntries || []),
      ...(Array.isArray(data.entries) ? data.entries : []),
    ],
    nextLunchWindow
  );

  const { enrichedSubjects, enrichedEntries } = enrichCatalogAndManifestNames(
    nextSubjects,
    mergedEntries,
    nextCatalog,
    nextManifest
  );

  const nextBatches = Array.from(
    new Set([
      ...(rawImportData.detectedBatchesOrSections || []),
      ...(Array.isArray(data.detectedBatchesOrSections)
        ? data.detectedBatchesOrSections
        : []),
    ])
  ).filter(Boolean);

  const nextModels = Array.from(
    new Set([
      ...(rawImportData.modelsUsed || []),
      ...(data.modelUsed ? [data.modelUsed] : []),
    ])
  );

  const nextWarnings = Array.from(
    new Set([
      ...(rawImportData.warnings || []),
      ...(Array.isArray(data.warnings) ? data.warnings : []),
    ])
  ).filter(Boolean);

  const nextSemDates =
    rawImportData.semesterDates ||
    (data.semesterStart || data.semesterEnd
      ? {
          semesterStart: data.semesterStart || null,
          semesterEnd: data.semesterEnd || null,
        }
      : null);

  const nextRawImportData = {
    ...rawImportData,
    semesterDates: nextSemDates,
    lunchWindow: nextLunchWindow,
    subjects: enrichedSubjects,
    courseCatalog: nextCatalog,
    expectedManifest: nextManifest,
    allEntries: enrichedEntries,
    detectedBatchesOrSections: nextBatches,
    warnings: nextWarnings,
    modelsUsed: nextModels,
    failedPages: (rawImportData.failedPages || []).filter(
      (fp) => fp.pageNumber !== pageNumber
    ),
  };

  return rebuildImportedSchedule(nextRawImportData, {
    practicalBatch,
    tutorialBatch,
    countTutorialsWithLectures,
  });
}
