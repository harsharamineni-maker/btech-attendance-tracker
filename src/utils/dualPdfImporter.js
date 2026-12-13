import {
  detectTimetableFromPages,
  encodeSelectedPagesForVision,
  normalizeVisionResponse,
  prepareTimetableUpload,
} from './pdfTimetableDetector';

export { prepareTimetableUpload };

const CHUNK_SIZE = 2;
const VISION_MAX_DIM = 1850;
const VISION_JPEG_QUALITY = 0.82;

export class VisionApiError extends Error {
  constructor(message, { status = 500, code = 'VISION_API_ERROR', canFallbackLocal = false } = {}) {
    super(message);
    this.name = 'VisionApiError';
    this.status = status;
    this.code = code;
    this.canFallbackLocal = canFallbackLocal;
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
}

/**
 * Deterministic JS safety net expanding slash-paired multi-batch cells
 * (e.g. "CSLA103 / ECLA101" with ["P1", "P2"]) without dropping or overwriting batches.
 */
export function expandCompoundBatchEntries(entries = []) {
  const expanded = [];
  const dedupe = new Set();

  (Array.isArray(entries) ? entries : []).forEach((ent) => {
    if (!ent || typeof ent !== 'object') return;
    const rawCode = String(ent.subjectCode || '')
      .replace(/\s*\/\s*/g, '/')
      .trim();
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
 * Filter section entries deterministically by Practical Batch (Labs) and Tutorial Batch (Tutorials).
 * Common Lectures (batches.length === 0) are always kept.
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
    // Lecture with explicit batch tag: keep unless clearly tagged only for a different batch
    if (pActive && batches.some((b) => /^P\d+$/i.test(b))) {
      return batches.includes(pTarget);
    }
    if (tActive && batches.some((b) => /^T\d+$/i.test(b))) {
      return batches.includes(tTarget);
    }
    return true;
  });
}

/**
 * Detect exact same-(day, startTime) slot collisions across filtered entries (e.g. P1 & P2 in same slot).
 */
export function findSlotCollisions(rawEntries = []) {
  const bySlot = new Map();
  (Array.isArray(rawEntries) ? rawEntries : []).forEach((ent) => {
    const start = ent.slotLabel ? ent.slotLabel.split('–')[0].trim() : ent.startTime || '';
    const key = `${ent.day}|${start}`;
    if (!bySlot.has(key)) bySlot.set(key, []);
    bySlot.get(key).push(ent);
  });

  const collisions = [];
  bySlot.forEach((items, key) => {
    if (items.length <= 1) return;
    const [day, start] = key.split('|');
    const desc = items
      .map((it) => {
        const bTag = it.batches?.length ? ` [${it.batches.join('/')}]` : '';
        return `${it.code || it.subjectCode}${bTag}`;
      })
      .join(' & ');
    collisions.push(`${day} ${start}: ${desc}`);
  });
  return collisions;
}

/**
 * Rebuild materialized schedule + subjects + calendar cross-links instantaneously from cached rawImportData
 * whenever the user switches Practical Batch, Tutorial Batch, or Count Tutorials toggle in Review Modal.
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

  const filteredEntries = filterEntriesByBatch(rawImportData.allEntries || [], {
    practicalBatch,
    tutorialBatch,
  });

  if (filteredEntries.length === 0) {
    // Return clean empty materialized view with warning rather than crashing while toggling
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

  // Cross-link Academic Calendar Exam Slots to Subjects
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

  const collisions = findSlotCollisions(timetableResult.rawEntries || []);

  return {
    ...timetableResult,
    semesterDates: rawImportData.semesterDates || timetableResult.semesterDates || null,
    collisions,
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
  try {
    res = await fetch('/api/parse-calendar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pages: encodedPages }),
    });
    data = await res.json().catch(() => ({}));
  } catch (networkErr) {
    throw new VisionApiError(
      `Vision AI Calendar network error: ${networkErr?.message || 'Request failed or timed out.'}`,
      { status: 0, code: 'NETWORK_ERROR', canFallbackLocal: preparedCalendar.kind === 'pdf' }
    );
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
    calendar: calendarResult,
  };
}

/**
 * Chunk multi-page timetables into 1–2 page high-res batches (1850px, JPEG 0.82),
 * expand slash-paired multi-batch entries, preserve all section batches in rawImportData
 * for instant live Review Modal batch filtering, and surface real Vision API errors.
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
}) {
  let calendarResult = null;
  if (preparedCalendar) {
    calendarResult = await analyzeAcademicCalendar(preparedCalendar, onProgress);
  }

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

  const chunks = [];
  for (let i = 0; i < allPageNums.length; i += CHUNK_SIZE) {
    chunks.push(allPageNums.slice(i, i + CHUNK_SIZE));
  }

  const mergedSubjects = [];
  const mergedCatalog = [];
  const mergedEntries = [];
  const mergedWarnings = [];
  const mergedBatches = new Set();
  let detectedFormat = 'grid';
  let semStart = calendarResult?.semesterStart || null;
  let semEnd = calendarResult?.lastTeachingDate || null;
  let missingServerKey = false;

  for (let c = 0; c < chunks.length; c += 1) {
    const chunkPages = chunks[c];
    const rangeLabel =
      chunkPages.length === 1
        ? `Page ${chunkPages[0]}`
        : `Pages ${chunkPages[0]}–${chunkPages[chunkPages.length - 1]}`;
    onProgress?.(
      chunks.length > 1
        ? `Reading Timetable ${rangeLabel} (${c + 1}/${chunks.length})…`
        : `Analyzing Timetable with Vision AI…`
    );

    const encodedChunk = await encodeSelectedPagesForVision(preparedTimetable, chunkPages, {
      maxDim: VISION_MAX_DIM,
      quality: VISION_JPEG_QUALITY,
      maxPages: CHUNK_SIZE,
    });

    let res;
    let data = {};
    try {
      res = await fetch('/api/parse-timetable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pages: encodedChunk,
          section: section.trim(),
          practicalBatch: practicalBatch.trim(),
          tutorialBatch: tutorialBatch.trim(),
        }),
      });
      data = await res.json().catch(() => ({}));
    } catch (networkErr) {
      throw new VisionApiError(
        `Vision AI network error on ${rangeLabel}: ${
          networkErr?.message || 'Request failed or timed out.'
        }`,
        { status: 0, code: 'NETWORK_ERROR', canFallbackLocal: hasSelectablePdfText }
      );
    }

    if (res.ok) {
      if (data.detectedFormat) detectedFormat = data.detectedFormat;
      if (!semStart && data.semesterStart) semStart = data.semesterStart;
      if (!semEnd && data.semesterEnd) semEnd = data.semesterEnd;
      if (Array.isArray(data.subjects)) mergedSubjects.push(...data.subjects);
      if (Array.isArray(data.courseCatalog)) mergedCatalog.push(...data.courseCatalog);
      if (Array.isArray(data.entries)) mergedEntries.push(...data.entries);
      if (Array.isArray(data.warnings)) mergedWarnings.push(...data.warnings);
      if (Array.isArray(data.detectedBatchesOrSections)) {
        data.detectedBatchesOrSections.forEach((b) => b && mergedBatches.add(b));
      }
      continue;
    }

    if (res.status === 503 && data?.code === 'MISSING_API_KEY') {
      missingServerKey = true;
      break;
    }

    throw new VisionApiError(
      formatVisionErrorMessage(rangeLabel, res.status, data?.error, data?.code),
      {
        status: res.status,
        code: data?.code || 'GEMINI_API_ERROR',
        canFallbackLocal: hasSelectablePdfText,
      }
    );
  }

  if (missingServerKey) {
    return runLocalDualFallback({
      preparedCalendar,
      preparedTimetable,
      selectedTimetablePages: allPageNums,
      countTutorialsWithLectures,
      note: 'Server Vision AI key not configured — fell back to local text parser.',
    });
  }

  const allExpandedEntries = expandCompoundBatchEntries(mergedEntries);
  if (allExpandedEntries.length === 0) {
    throw new VisionApiError(
      'Vision AI scanned all selected pages but found 0 Mon–Sat timetable sessions matching your section. Check your Section name or page selection and retry.',
      {
        status: 200,
        code: 'NO_ENTRIES_MATCHED',
        canFallbackLocal: hasSelectablePdfText,
      }
    );
  }

  // Enrich subjects & entries across chunks using mergedCatalog
  const catalogMap = new Map();
  mergedCatalog.forEach((item) => {
    const code = (item?.code || '').replace(/\s+/g, '').toUpperCase();
    if (!code) return;
    catalogMap.set(code, {
      fullName: (item.fullName || '').trim(),
      examSlot: item.examSlot ? String(item.examSlot).trim().toUpperCase() : null,
    });
  });

  const enrichedEntries = allExpandedEntries.map((ent) => {
    const code = (ent?.subjectCode || '').replace(/\s+/g, '').toUpperCase();
    const cat = catalogMap.get(code);
    return {
      ...ent,
      subjectName: cat?.fullName || ent.subjectName,
    };
  });

  const enrichedSubjects = mergedSubjects.map((sub) => {
    const code = (sub?.code || '').replace(/\s+/g, '').toUpperCase();
    const cat = catalogMap.get(code);
    return {
      ...sub,
      name: cat?.fullName || sub.name,
      examSlot: sub.examSlot || cat?.examSlot || null,
    };
  });

  // Collect exam slot events from calendar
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
    strategy: `Vision AI · ${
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
    subjects: enrichedSubjects,
    courseCatalog: mergedCatalog,
    allEntries: enrichedEntries,
    warnings: Array.from(new Set(mergedWarnings.filter(Boolean))),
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
