import {
  detectTimetableFromPages,
  encodeSelectedPagesForVision,
  normalizeVisionResponse,
  prepareTimetableUpload,
} from './pdfTimetableDetector';
import {
  createSampleTimetableTextFile,
  IMAGE_FALLBACK_MAX_DIM,
  IMAGE_FALLBACK_QUALITY,
  isSupportedImportFile,
  isSupportedTextOrPdfFile,
  prepareDocumentPayload,
  readTextSource,
  SCANNED_PDF_NOTICE,
} from './textDocumentReader';
import {
  alignEntriesToCanonicalHourlySlots,
  formatClockMinutes,
  getMergedTimeRange,
  getSlotSpanCount,
  parseClockMinutes,
} from './scheduleEngine';

export {
  prepareTimetableUpload,
  prepareDocumentPayload,
  readTextSource,
  SCANNED_PDF_NOTICE,
  isSupportedImportFile,
  isSupportedTextOrPdfFile,
  createSampleTimetableTextFile,
  alignEntriesToCanonicalHourlySlots,
  getMergedTimeRange,
  getSlotSpanCount,
};

const CLIENT_RETRY_DELAY_MS = 1000;
const LANE3_CONCURRENCY = 2;

function sleepClient(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

export class VisionApiError extends Error {
  constructor(
    message,
    {
      status = 500,
      code = 'EXTRACTION_ERROR',
      canFallbackLocal = false,
      laneUsed = 'text',
      modelUsed = null,
    } = {}
  ) {
    super(message);
    this.name = 'VisionApiError';
    this.status = status;
    this.code = code;
    this.canFallbackLocal = canFallbackLocal;
    this.laneUsed = laneUsed;
    this.modelUsed = modelUsed;
  }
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

const VALID_DAYS_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CONF_RANK_CLIENT = { high: 3, medium: 2, low: 1 };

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
        auditWarnings.push(
          `Index lists ${mCode} (${mType}) — not detected in Mon–Sat. Click + Add Missing Class below to add it.`
        );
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
          `Index lists ${mCode} (${mType} · ${batchTok}) — not detected in Mon–Sat. Click + Add Missing Class below to add it.`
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
      mode: rawImportData.mode || 'text_ai',
      strategy: rawImportData.strategy || 'Text AI (Single-Pass)',
      detectedFormat: rawImportData.detectedFormat || 'text',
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
      failedPages: Array.isArray(rawImportData.failedPages) ? rawImportData.failedPages : [],
      modelsUsed: Array.isArray(rawImportData.modelsUsed) ? rawImportData.modelsUsed : [],
      verification: rawImportData.verification || null,
      calendarDiagnostics: rawImportData.calendarDiagnostics || null,
      extractedText: rawImportData.extractedText || '',
      calendarExtractedText: rawImportData.calendarExtractedText || '',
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
    mode: rawImportData.mode || 'text_ai',
    strategy: rawImportData.strategy || timetableResult.strategy,
    semesterDates: rawImportData.semesterDates || timetableResult.semesterDates || null,
    collisions,
    conflictKeys,
    auditWarnings: audit.auditWarnings,
    manifestVerified: audit.manifestVerified,
    manifestStats: { matched: audit.matchedCount, total: audit.totalExpected },
    failedPages: Array.isArray(rawImportData.failedPages) ? rawImportData.failedPages : [],
    modelsUsed: Array.isArray(rawImportData.modelsUsed) ? rawImportData.modelsUsed : [],
    verification: rawImportData.verification || null,
    calendarDiagnostics: rawImportData.calendarDiagnostics || null,
    extractedText: rawImportData.extractedText || '',
    calendarExtractedText: rawImportData.calendarExtractedText || '',
    calendar: rawImportData.calendar || null,
    rawImportData,
  };
}

function formatAiErrorMessage(scope, status, rawMsg, code) {
  const clean = (rawMsg || '').trim();
  if (status === 429 || /rate limit|quota|resource exhausted/i.test(clean)) {
    return `${scope} error (429): Rate limit exceeded — wait a moment and retry.`;
  }
  return `${scope} error (${status || code || '500'}): ${clean || 'Request failed.'}`;
}

function buildFallbackCalendarFromText(preparedCalendar) {
  const fullText =
    typeof preparedCalendar === 'string'
      ? preparedCalendar
      : preparedCalendar?.text ||
        (preparedCalendar?.pages || []).map((p) => p.text || p.extractedText || '').join('\n');
  const isoMatches = fullText.match(/\b20\d{2}-\d{2}-\d{2}\b/g) || [];
  return {
    mode: 'local_fallback',
    laneUsed: 'text',
    academicTerm: null,
    semesterStart: isoMatches[0] || null,
    lastTeachingDate: isoMatches[1] || null,
    semesterEnd: isoMatches[1] || null,
    attendanceDisplayDate: null,
    holidays: [],
    dayOverrides: [],
    examSlots: [],
    events: [],
    warnings: [
      'Server AI key not configured — extracted basic dates from local text. Verify holidays & Working Saturdays.',
    ],
  };
}

function normalizeCalendarResponsePayload(data, fallbackLane = 'text') {
  const semStart = /^\d{4}-\d{2}-\d{2}$/.test(data?.semesterStart || '')
    ? data.semesterStart
    : null;
  const lastTeachingDate = /^\d{4}-\d{2}-\d{2}$/.test(data?.lastTeachingDate || '')
    ? data.lastTeachingDate
    : /^\d{4}-\d{2}-\d{2}$/.test(data?.semesterEnd || '')
    ? data.semesterEnd
    : null;

  return {
    mode: data?.laneUsed === 'native_pdf' || data?.laneUsed === 'image' ? 'vision_ai' : 'text_ai',
    laneUsed: data?.laneUsed || fallbackLane,
    modelUsed: data?.modelUsed || null,
    verification: data?.verification || null,
    academicTerm: data?.academicTerm || null,
    semesterStart: semStart,
    lastTeachingDate,
    semesterEnd: lastTeachingDate,
    attendanceDisplayDate: /^\d{4}-\d{2}-\d{2}$/.test(data?.attendanceDisplayDate || '')
      ? data.attendanceDisplayDate
      : null,
    holidays: Array.isArray(data?.holidays)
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
    dayOverrides: Array.isArray(data?.dayOverrides)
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
    examSlots: Array.isArray(data?.examSlots) ? data.examSlots : [],
    events: Array.isArray(data?.events)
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
    warnings: Array.isArray(data?.warnings) ? data.warnings.filter(Boolean) : [],
  };
}

async function resolveNormalizedPayload(input, label, kind) {
  if (!input) return null;
  if (typeof input === 'string') {
    return prepareDocumentPayload(null, input, kind);
  }
  if (input.lane && (input.text || input.pdfBase64 || input.encodedPages?.length)) {
    return input;
  }
  if (input instanceof File || typeof input.text === 'function') {
    return prepareDocumentPayload(input, '', kind);
  }
  if (typeof input.text === 'string' && input.text.trim()) {
    return {
      lane: 'text',
      documentKind: kind,
      kind: input.kind || 'text',
      fileName: input.fileName || label,
      text: input.text,
      totalPages: input.totalPages || 1,
      pages: input.pages || [{ pageNumber: 1, text: input.text }],
      nativePdfFallbackBase64: input.nativePdfFallbackBase64 || null,
    };
  }
  return null;
}

async function postJsonWithRetry(url, bodyObj, scope, onProgress, retryDelayMs) {
  let res;
  let data = {};
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyObj),
      });
      data = await res.json().catch(() => ({}));
      if (res.ok || (res.status === 503 && data?.code === 'MISSING_API_KEY')) {
        return { ok: res.ok, status: res.status, data };
      }
      if (attempt === 0 && (res.status === 429 || res.status === 503 || res.status === 504)) {
        onProgress?.(`${scope} busy — retrying with backup model…`);
        await sleepClient(retryDelayMs);
        continue;
      }
      return { ok: false, status: res.status, data };
    } catch (networkErr) {
      if (attempt === 0) {
        onProgress?.(`${scope} request timed out — retrying…`);
        await sleepClient(retryDelayMs);
        continue;
      }
      throw new VisionApiError(
        `${scope} network error: ${networkErr?.message || 'Request failed or timed out.'}`,
        {
          status: 0,
          code: 'NETWORK_ERROR',
          laneUsed: bodyObj?.lane || 'text',
        }
      );
    }
  }
  return { ok: Boolean(res?.ok), status: res?.status || 502, data };
}

/**
 * 3-Lane Academic Calendar Analyzer (Text, Native PDF, or Image Fallback)
 * with automatic Lane 2 Native PDF retry when Lane 1 text misses dates/Working Saturdays.
 */
export async function analyzeAcademicCalendar(
  calendarInput,
  onProgress = null,
  { retryDelayMs = CLIENT_RETRY_DELAY_MS, forceLane = null } = {}
) {
  const prepared = await resolveNormalizedPayload(
    calendarInput,
    'Academic Calendar',
    'calendar'
  );
  if (!prepared) return null;

  const laneToUse = forceLane || prepared.lane;
  onProgress?.(
    laneToUse === 'native_pdf'
      ? 'Analyzing Academic Calendar PDF (Native Vision)…'
      : laneToUse === 'image_pages'
      ? 'Analyzing Academic Calendar image…'
      : 'Extracting Academic Calendar dates, holidays & Working Saturdays…'
  );

  let reqPayload;
  if (laneToUse === 'native_pdf') {
    const pdfBase64 = prepared.pdfBase64 || prepared.nativePdfFallbackBase64;
    if (!pdfBase64) {
      throw new VisionApiError('Native PDF data unavailable for calendar retry (file > 3 MB).', {
        status: 400,
        code: 'NO_NATIVE_PDF',
        laneUsed: 'native_pdf',
      });
    }
    reqPayload = {
      lane: 'native_pdf',
      fileName: prepared.fileName,
      pdfBase64,
      mimeType: 'application/pdf',
      text: prepared.text || '',
    };
  } else if (laneToUse === 'image_pages') {
    reqPayload = {
      lane: 'image_pages',
      fileName: prepared.fileName,
      pages: (prepared.encodedPages || []).slice(0, 3),
    };
  } else {
    reqPayload = {
      lane: 'text',
      fileName: prepared.fileName,
      text: prepared.text,
    };
  }

  let outcome = await postJsonWithRetry(
    '/api/parse-calendar',
    reqPayload,
    'Calendar',
    onProgress,
    retryDelayMs
  );

  if (!outcome.ok && outcome.status === 503 && outcome.data?.code === 'MISSING_API_KEY') {
    return buildFallbackCalendarFromText(prepared);
  }

  if (!outcome.ok) {
    throw new VisionApiError(
      formatAiErrorMessage('Calendar', outcome.status, outcome.data?.error, outcome.data?.code),
      {
        status: outcome.status,
        code: outcome.data?.code || 'GEMINI_API_ERROR',
        laneUsed: laneToUse,
      }
    );
  }

  let normalized = normalizeCalendarResponsePayload(outcome.data, laneToUse);

  // Automatic upgrade to Lane 2 Native PDF if Lane 1 text missed semester dates or Working Saturdays
  const needsVisualCalendarRetry =
    laneToUse === 'text' &&
    Boolean(prepared.nativePdfFallbackBase64) &&
    (!normalized.semesterStart ||
      !normalized.lastTeachingDate ||
      normalized.dayOverrides.length === 0);

  if (needsVisualCalendarRetry) {
    onProgress?.('Retrying Academic Calendar with Native PDF Vision for visual grid & Working Saturdays…');
    try {
      const nativeOutcome = await postJsonWithRetry(
        '/api/parse-calendar',
        {
          lane: 'native_pdf',
          fileName: prepared.fileName,
          pdfBase64: prepared.nativePdfFallbackBase64,
          mimeType: 'application/pdf',
          text: prepared.text || '',
        },
        'Calendar (Native PDF)',
        onProgress,
        retryDelayMs
      );
      if (nativeOutcome.ok) {
        const nativeNorm = normalizeCalendarResponsePayload(nativeOutcome.data, 'native_pdf');
        const origRichness =
          (normalized.semesterStart ? 1 : 0) +
          (normalized.lastTeachingDate ? 1 : 0) +
          normalized.holidays.length +
          normalized.dayOverrides.length * 2;
        const nativeRichness =
          (nativeNorm.semesterStart ? 1 : 0) +
          (nativeNorm.lastTeachingDate ? 1 : 0) +
          nativeNorm.holidays.length +
          nativeNorm.dayOverrides.length * 2;
        if (nativeRichness >= origRichness) {
          normalized = nativeNorm;
        }
      }
    } catch {
      // Keep original Lane 1 calendar result cleanly if retry encounters transient error
    }
  }

  return normalized;
}

/**
 * Execute Timetable extraction across Lane 1 ('text'), Lane 2 ('native_pdf'), or Lane 3 ('image_pages').
 */
async function analyzeTimetablePayload({
  preparedTimetable,
  selectedTimetablePages = null,
  section = '',
  practicalBatch = '',
  tutorialBatch = '',
  onProgress = null,
  retryDelayMs = CLIENT_RETRY_DELAY_MS,
}) {
  const lane = preparedTimetable.lane || 'text';

  // Lane 1 (Text-First: untouched fast single API call) & Lane 2 (Native PDF single API call)
  if (lane === 'text' || lane === 'native_pdf') {
    const reqBody =
      lane === 'native_pdf'
        ? {
            lane: 'native_pdf',
            fileName: preparedTimetable.fileName,
            pdfBase64: preparedTimetable.pdfBase64,
            mimeType: 'application/pdf',
            text: preparedTimetable.text || '',
            section: section.trim(),
            practicalBatch: practicalBatch.trim(),
            tutorialBatch: tutorialBatch.trim(),
          }
        : {
            lane: 'text',
            fileName: preparedTimetable.fileName,
            text: preparedTimetable.text,
            section: section.trim(),
            practicalBatch: practicalBatch.trim(),
            tutorialBatch: tutorialBatch.trim(),
          };

    const outcome = await postJsonWithRetry(
      '/api/parse-timetable',
      reqBody,
      'Timetable',
      onProgress,
      retryDelayMs
    );

    if (!outcome.ok && outcome.status === 503 && outcome.data?.code === 'MISSING_API_KEY') {
      return { missingKey: true };
    }
    if (!outcome.ok) {
      throw new VisionApiError(
        formatAiErrorMessage('Timetable', outcome.status, outcome.data?.error, outcome.data?.code),
        {
          status: outcome.status,
          code: outcome.data?.code || 'GEMINI_API_ERROR',
          canFallbackLocal: Boolean(preparedTimetable.text),
          laneUsed: lane,
        }
      );
    }

    return { missingKey: false, laneUsed: lane, data: outcome.data, failedPages: [] };
  }

  // Lane 3 (Compressed Image Fallback: screenshots or oversized scanned PDFs with concurrency=2)
  const allEncoded = preparedTimetable.encodedPages || [];
  const chosenPages =
    selectedTimetablePages && selectedTimetablePages.length > 0
      ? allEncoded.filter((p) => selectedTimetablePages.includes(p.pageNumber))
      : allEncoded;

  if (chosenPages.length === 0) {
    throw new Error('Select at least 1 timetable page to analyze.');
  }

  const pageResults = [];
  const failedPages = [];
  let cursor = 0;
  let abortedMissingKey = false;
  let completed = 0;

  onProgress?.(`Analyzing ${chosenPages.length} image page(s)…`);

  const runWorker = async () => {
    while (cursor < chosenPages.length && !abortedMissingKey) {
      const idx = cursor;
      cursor += 1;
      const p = chosenPages[idx];
      try {
        const outcome = await postJsonWithRetry(
          '/api/parse-timetable',
          {
            lane: 'image',
            fileName: preparedTimetable.fileName,
            pages: [p],
            section: section.trim(),
            practicalBatch: practicalBatch.trim(),
            tutorialBatch: tutorialBatch.trim(),
          },
          `Page ${p.pageNumber}`,
          onProgress,
          retryDelayMs
        );
        if (!outcome.ok && outcome.status === 503 && outcome.data?.code === 'MISSING_API_KEY') {
          abortedMissingKey = true;
          return;
        }
        if (outcome.ok) {
          pageResults.push({ pageNumber: p.pageNumber, data: outcome.data });
          completed += 1;
          onProgress?.(`Analyzed ${completed} of ${chosenPages.length} pages…`);
        } else {
          failedPages.push({
            pageNumber: p.pageNumber,
            error: formatAiErrorMessage(
              `Page ${p.pageNumber}`,
              outcome.status,
              outcome.data?.error,
              outcome.data?.code
            ),
            status: outcome.status,
            code: outcome.data?.code,
          });
        }
      } catch (err) {
        failedPages.push({
          pageNumber: p.pageNumber,
          error: err?.message || `Failed to scan Page ${p.pageNumber}`,
          status: err?.status || 0,
          code: err?.code || 'NETWORK_ERROR',
        });
      }
    }
  };

  const workers = Math.max(1, Math.min(LANE3_CONCURRENCY, chosenPages.length));
  await Promise.all(Array.from({ length: workers }, () => runWorker()));

  if (abortedMissingKey) {
    return { missingKey: true };
  }

  if (pageResults.length === 0 && failedPages.length > 0) {
    throw new VisionApiError(failedPages[0].error, {
      status: failedPages[0].status,
      code: failedPages[0].code,
      canFallbackLocal: Boolean(preparedTimetable.text),
      laneUsed: 'image_pages',
    });
  }

  // Merge multi-page image results cleanly
  const merged = {
    detectedFormat: 'screenshot',
    semesterStart: null,
    semesterEnd: null,
    lunchWindow: null,
    detectedBatchesOrSections: [],
    subjects: [],
    courseCatalog: [],
    expectedManifest: [],
    entries: [],
    warnings: [],
    modelUsed: null,
    verification: {
      passedChecks: 0,
      autoFixes: [],
      warnings: [],
      repaired: false,
      laneUsed: 'image_pages',
      modelUsed: null,
    },
  };
  const models = new Set();
  const autoFixes = new Set();

  pageResults.forEach(({ data }) => {
    if (!data) return;
    if (data.modelUsed) models.add(data.modelUsed);
    if (!merged.semesterStart && data.semesterStart) merged.semesterStart = data.semesterStart;
    if (!merged.semesterEnd && data.semesterEnd) merged.semesterEnd = data.semesterEnd;
    if (!merged.lunchWindow && data.lunchWindow) merged.lunchWindow = data.lunchWindow;
    if (Array.isArray(data.detectedBatchesOrSections)) {
      merged.detectedBatchesOrSections.push(...data.detectedBatchesOrSections);
    }
    if (Array.isArray(data.subjects)) merged.subjects.push(...data.subjects);
    if (Array.isArray(data.courseCatalog)) merged.courseCatalog.push(...data.courseCatalog);
    if (Array.isArray(data.expectedManifest)) merged.expectedManifest.push(...data.expectedManifest);
    if (Array.isArray(data.entries)) merged.entries.push(...data.entries);
    if (Array.isArray(data.warnings)) merged.warnings.push(...data.warnings);
    if (data.verification) {
      merged.verification.passedChecks = Math.max(
        merged.verification.passedChecks,
        data.verification.passedChecks || 0
      );
      if (data.verification.repaired) merged.verification.repaired = true;
      (data.verification.autoFixes || []).forEach((f) => autoFixes.add(f));
    }
  });

  merged.detectedBatchesOrSections = Array.from(new Set(merged.detectedBatchesOrSections));
  merged.modelUsed = [...models].join(', ');
  merged.verification.autoFixes = [...autoFixes];
  merged.verification.modelUsed = merged.modelUsed;

  return { missingKey: false, laneUsed: 'image_pages', data: merged, failedPages };
}

/**
 * One-click Lane 3 partial failure page retry.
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
  let targetPage = preparedTimetable.encodedPages?.find((p) => p.pageNumber === pageNumber);
  if (!targetPage && preparedTimetable.preparedUpload) {
    const [encoded] = await encodeSelectedPagesForVision(
      preparedTimetable.preparedUpload,
      [pageNumber],
      { maxDim: IMAGE_FALLBACK_MAX_DIM, quality: IMAGE_FALLBACK_QUALITY, maxPages: 1 }
    );
    targetPage = encoded;
  }
  if (!targetPage) {
    throw new Error(`Could not locate image for Page ${pageNumber}.`);
  }

  onProgress?.(`Retrying Page ${pageNumber}…`);
  const outcome = await postJsonWithRetry(
    '/api/parse-timetable',
    {
      lane: 'image',
      fileName: preparedTimetable.fileName,
      pages: [targetPage],
      section: section.trim(),
      practicalBatch: practicalBatch.trim(),
      tutorialBatch: tutorialBatch.trim(),
    },
    `Page ${pageNumber}`,
    onProgress,
    retryDelayMs
  );

  if (!outcome.ok) {
    throw new VisionApiError(
      formatAiErrorMessage(`Page ${pageNumber}`, outcome.status, outcome.data?.error, outcome.data?.code),
      { status: outcome.status, code: outcome.data?.code }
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

  const nextRawImportData = {
    ...rawImportData,
    lunchWindow: nextLunchWindow,
    subjects: enrichedSubjects,
    courseCatalog: nextCatalog,
    expectedManifest: nextManifest,
    allEntries: enrichedEntries,
    detectedBatchesOrSections: nextBatches,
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

export function runLocalDualFallback({
  preparedCalendar = null,
  preparedTimetable,
  countTutorialsWithLectures = false,
  note = 'Used local plain-text fallback parser (configure the server AI key for full extraction).',
}) {
  if (preparedTimetable?.rawPdfPages?.some((p) => p.tokens?.length > 0)) {
    const localResult = detectTimetableFromPages(preparedTimetable.rawPdfPages, {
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
      extractedText: preparedTimetable.text || '',
      calendar: calendarResult,
    };
  }

  const text = String(preparedTimetable?.text || '');
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const parsedEntries = [];
  const dayRegex = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/i;
  const timeRegex = /(\d{1,2}[:.]\d{2})\s*(?:AM|PM)?\s*[-–—]\s*(\d{1,2}[:.]\d{2})\s*(?:AM|PM)?/i;
  const codeRegex = /\b([A-Z]{2,5}\s*\d{2,4}[A-Z]?)\b/g;

  for (const line of lines) {
    const dm = line.match(dayRegex);
    const tm = line.match(timeRegex);
    if (!dm || !tm) continue;
    const day = dm[1].slice(0, 3);
    const normalizedDay = day.charAt(0).toUpperCase() + day.slice(1).toLowerCase();
    const codes = [...line.matchAll(codeRegex)].map((m) => m[1].replace(/\s+/g, '').toUpperCase());
    if (codes.length === 0) continue;
    const isLab = /\b(lab|practical|P\d)\b/i.test(line);
    const isTut = !isLab && /\b(tut|tutorial|T\d)\b/i.test(line);
    const batches = [...line.matchAll(/\b([PT][1-8])\b/gi)].map((m) => m[1].toUpperCase());
    parsedEntries.push({
      day: normalizedDay,
      startTime: tm[1].replace('.', ':').padStart(5, '0'),
      endTime: tm[2].replace('.', ':').padStart(5, '0'),
      subjectCode: codes.join(' / '),
      subjectName: codes.join(' / '),
      type: isLab ? 'Lab' : isTut ? 'Tutorial' : 'Lecture',
      weight: isLab ? 2 : 1,
      batches,
      confidence: 'medium',
    });
  }

  if (parsedEntries.length === 0) {
    throw new Error(
      'Local text fallback could not parse lines without a server Gemini API key configured. Format lines as "Mon | 09:00-09:55 | CSLA102 Lecture".'
    );
  }

  const normalized = normalizeVisionResponse(
    {
      detectedFormat: 'text',
      entries: expandCompoundBatchEntries(parsedEntries),
      warnings: [note],
    },
    { countTutorialsWithLectures }
  );

  return {
    ...normalized,
    mode: 'local_fallback',
    fallbackNotice: note,
    collisions: findSlotCollisions(normalized.rawEntries || []),
    auditWarnings: [],
    manifestVerified: false,
    extractedText: text,
    calendar: preparedCalendar ? buildFallbackCalendarFromText(preparedCalendar) : null,
  };
}

/**
 * Orchestrates the 4-Layer Self-Verifying Extraction Pipeline across Text, Native PDF, and Image lanes.
 * Calendar errors or empty extractions are captured in `calendarDiagnostics` (never swallowed silently).
 */
export async function analyzeDualImport({
  preparedCalendar = null,
  calendarPastedText = '',
  preparedTimetable = null,
  timetablePastedText = '',
  selectedTimetablePages = null,
  section = '',
  practicalBatch = '',
  tutorialBatch = '',
  countTutorialsWithLectures = false,
  onProgress = null,
  retryDelayMs = CLIENT_RETRY_DELAY_MS,
}) {
  const resolvedTimetable = await resolveNormalizedPayload(
    preparedTimetable || timetablePastedText,
    'Weekly Timetable',
    'timetable'
  );
  if (!resolvedTimetable) {
    throw new Error(
      'Please upload a Timetable (.pdf, .txt, .md, .csv, screenshot) or paste your schedule text.'
    );
  }

  const resolvedCalendar =
    preparedCalendar || calendarPastedText?.trim()
      ? await resolveNormalizedPayload(
          preparedCalendar || calendarPastedText,
          'Academic Calendar',
          'calendar'
        )
      : null;

  onProgress?.(
    resolvedCalendar
      ? `Running ${resolvedCalendar.lane === 'native_pdf' ? 'Native PDF' : 'Text'} Calendar + ${
          resolvedTimetable.lane === 'native_pdf'
            ? 'Native PDF'
            : resolvedTimetable.lane === 'image_pages'
            ? 'Vision Image'
            : 'Text AI'
        } Timetable…`
      : `Extracting schedule via ${
          resolvedTimetable.lane === 'native_pdf'
            ? 'Native PDF Vision'
            : resolvedTimetable.lane === 'image_pages'
            ? 'Compressed Image Vision'
            : 'Single-Pass Text AI'
        }…`
  );

  let calendarDiagnostics = null;
  const calendarPromise = resolvedCalendar
    ? analyzeAcademicCalendar(resolvedCalendar, null, { retryDelayMs }).catch((err) => {
        calendarDiagnostics = {
          hasError: true,
          errorMessage: err?.message || 'Academic Calendar extraction failed.',
          laneUsed: err?.laneUsed || resolvedCalendar.lane,
          modelUsed: err?.modelUsed || null,
          canRetryNativeVision: Boolean(
            resolvedCalendar.pdfBase64 || resolvedCalendar.nativePdfFallbackBase64
          ),
        };
        return null;
      })
    : Promise.resolve(null);

  const [calendarResult, timetableOutcome] = await Promise.all([
    calendarPromise,
    analyzeTimetablePayload({
      preparedTimetable: resolvedTimetable,
      selectedTimetablePages,
      section,
      practicalBatch,
      tutorialBatch,
      onProgress,
      retryDelayMs,
    }),
  ]);

  if (timetableOutcome.missingKey) {
    return runLocalDualFallback({
      preparedCalendar: resolvedCalendar,
      preparedTimetable: resolvedTimetable,
      countTutorialsWithLectures,
    });
  }

  // Flag empty calendar extraction cleanly instead of silently ignoring
  if (
    resolvedCalendar &&
    calendarResult &&
    !calendarDiagnostics &&
    !calendarResult.semesterStart &&
    !calendarResult.lastTeachingDate &&
    (calendarResult.holidays?.length || 0) === 0 &&
    (calendarResult.dayOverrides?.length || 0) === 0
  ) {
    calendarDiagnostics = {
      hasError: true,
      errorMessage:
        'Calendar was processed, but 0 semester dates, holidays, or Working Saturdays were detected.',
      laneUsed: calendarResult.laneUsed || resolvedCalendar.lane,
      modelUsed: calendarResult.modelUsed || null,
      canRetryNativeVision: Boolean(
        resolvedCalendar.pdfBase64 || resolvedCalendar.nativePdfFallbackBase64
      ),
    };
  } else if (calendarResult) {
    calendarDiagnostics = {
      hasError: false,
      errorMessage: null,
      laneUsed: calendarResult.laneUsed || resolvedCalendar?.lane || 'text',
      modelUsed: calendarResult.modelUsed || null,
      verification: calendarResult.verification || null,
      canRetryNativeVision: Boolean(
        resolvedCalendar?.pdfBase64 || resolvedCalendar?.nativePdfFallbackBase64
      ),
    };
  }

  const data = timetableOutcome.data || {};
  const lunchWindow = data.lunchWindow?.startTime && data.lunchWindow?.endTime ? data.lunchWindow : null;
  const dedupedManifest = deduplicateManifestItems(data.expectedManifest || []);
  const allExpandedEntries = reconcileAndDedupeEntries(data.entries || [], lunchWindow);

  if (allExpandedEntries.length === 0 && (!timetableOutcome.failedPages || timetableOutcome.failedPages.length === 0)) {
    throw new VisionApiError(
      'AI scanned your document but found 0 Mon–Sat timetable sessions matching your section. Check your Section filter or extracted text and retry.',
      {
        status: 200,
        code: 'NO_ENTRIES_MATCHED',
        canFallbackLocal: Boolean(resolvedTimetable.text),
        laneUsed: timetableOutcome.laneUsed,
      }
    );
  }

  const { enrichedSubjects, enrichedEntries } = enrichCatalogAndManifestNames(
    data.subjects || [],
    allExpandedEntries,
    data.courseCatalog || [],
    dedupedManifest
  );

  const semStart = calendarResult?.semesterStart || data.semesterStart || null;
  const semEnd = calendarResult?.lastTeachingDate || calendarResult?.semesterEnd || data.semesterEnd || null;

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

  const modelsUsed = Array.from(
    new Set([data.modelUsed, calendarResult?.modelUsed].filter(Boolean))
  );

  const laneLabel =
    timetableOutcome.laneUsed === 'native_pdf'
      ? 'Native PDF Vision'
      : timetableOutcome.laneUsed === 'image_pages'
      ? 'Vision Image'
      : 'Text AI (Single-Pass)';

  const rawImportData = {
    mode: timetableOutcome.laneUsed === 'text' ? 'text_ai' : 'vision_ai',
    strategy: laneLabel,
    laneUsed: timetableOutcome.laneUsed,
    detectedFormat: data.detectedFormat || (timetableOutcome.laneUsed === 'text' ? 'text' : 'grid'),
    detectedBatchesOrSections: Array.isArray(data.detectedBatchesOrSections)
      ? data.detectedBatchesOrSections
      : [],
    semesterDates: semStart || semEnd ? { semesterStart: semStart, semesterEnd: semEnd } : null,
    lunchWindow,
    subjects: enrichedSubjects,
    courseCatalog: Array.isArray(data.courseCatalog) ? data.courseCatalog : [],
    expectedManifest: dedupedManifest,
    allEntries: enrichedEntries,
    warnings: Array.from(new Set((data.warnings || []).filter(Boolean))),
    failedPages: timetableOutcome.failedPages || [],
    modelsUsed,
    verification: data.verification || null,
    calendarDiagnostics,
    extractedText: resolvedTimetable.text || '',
    calendarExtractedText: resolvedCalendar?.text || '',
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
