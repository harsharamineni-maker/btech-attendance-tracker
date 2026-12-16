export const VALID_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const VALID_TYPES = ['Lecture', 'Tutorial', 'Lab'];
export const VALID_CONF = ['high', 'medium', 'low'];
export const VALID_FORMATS = ['grid', 'list', 'multi_column', 'slot_matrix', 'text', 'screenshot'];

const CONF_RANK = { high: 3, medium: 2, low: 1 };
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

export function parseClockMinutes(clockStr) {
  const m = String(clockStr || '').trim().match(/^(\d{1,2})[:.](\d{2})/);
  if (!m) return null;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh > 23 || mm > 59) return null;
  return hh * 60 + mm;
}

export function formatClockMinutes(totalMinutes) {
  const clamped = Math.max(0, Math.round(totalMinutes));
  const hh = Math.floor(clamped / 60) % 24;
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Normalize time expressions ("8:00 AM", "2:00", "4:00 PM", "17:00", "14.55")
 * strictly into 24-hour "HH:MM". College afternoon hours 1:00..7:55 convert to 13:00..19:55.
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

export function expandCompoundBatchEntries(entries = [], onAutoFix = null) {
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
        onAutoFix?.(`Split slash cell ${codes.join('/')} across ${batchTokens.join('/')}`);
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

export function reconcileAndDedupeEntries(
  entries = [],
  lunchWindow = null,
  { onAutoFix = null } = {}
) {
  const expanded = expandCompoundBatchEntries(entries, onAutoFix);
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
        if (ent.endTime && endMins !== null && endMins <= startMins) {
          onAutoFix?.(`Rejected/repaired invalid end time on ${ent.day} ${ent.subjectCode}`);
        }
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
      if (hasEarlierHead) {
        onAutoFix?.(
          `Removed merged-lab continuation ghost (${cand.day} ${cand.startTime} ${cand.subjectCode})`
        );
        continue;
      }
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
      onAutoFix?.(`Clamped ${cand.day} ${cand.subjectCode} before lunch (${formatClockMinutes(clampedEnd)})`);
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
      else {
        onAutoFix?.(`Deduplicated overlapping ${day} ${cand.startTime} ${cand.subjectCode}`);
      }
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
 * Layer 3A — Deterministic Timetable Validator & Sanitizer.
 * Returns normalized timetable data + concrete `defects[]` + `verification` metadata.
 */
export function validateAndSanitizeTimetable(
  raw,
  { practicalBatch = '', tutorialBatch = '' } = {}
) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const autoFixes = [];
  const defects = [];
  const recordFix = (msg) => {
    if (msg && !autoFixes.includes(msg)) autoFixes.push(msg);
  };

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
  const dedupedEntries = reconcileAndDedupeEntries(normalizedRawEntries, lunchWindow, {
    onAutoFix: recordFix,
  });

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

  // Compute concrete defects for targeted 1-shot self-repair
  if (enrichedEntries.length === 0) {
    defects.push({
      type: 'empty_schedule',
      message: '0 timetable entries extracted — inspect schedule grid/lines carefully.',
    });
  }

  const pFilter = practicalBatch.trim().toUpperCase();
  const tFilter = tutorialBatch.trim().toUpperCase();
  const missingFromManifest = [];

  expectedManifest.forEach((m) => {
    let relevant = m.batches;
    if (m.type === 'Lab' && pFilter && pFilter !== 'ALL' && m.batches.length > 0) {
      relevant = m.batches.filter((b) => b === pFilter);
      if (relevant.length === 0) return;
    }
    if (m.type === 'Tutorial' && tFilter && tFilter !== 'ALL' && m.batches.length > 0) {
      relevant = m.batches.filter((b) => b === tFilter);
      if (relevant.length === 0) return;
    }

    const matched = enrichedEntries.some((e) => {
      if (e.subjectCode !== m.code || e.type !== m.type) return false;
      if (relevant.length === 0 || e.batches.length === 0) return true;
      return relevant.some((b) => e.batches.includes(b));
    });
    if (!matched) {
      const batchNote = relevant.length > 0 ? ` [${relevant.join('/')}]` : '';
      missingFromManifest.push(`${m.code} (${m.type}${batchNote})`);
      defects.push({
        type: 'missing_manifest_item',
        code: m.code,
        courseType: m.type,
        batches: relevant,
        message: `Expected ${m.code} (${m.type}${batchNote}) from manifest/index is missing from weekly schedule.`,
      });
    }
  });

  // Check unexpected empty weekdays on multi-day grid schedules (Mon–Fri)
  const monToFri = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const populatedWeekdays = monToFri.filter((d) =>
    enrichedEntries.some((e) => e.day === d)
  );
  if (
    enrichedEntries.length >= 8 &&
    populatedWeekdays.length === 4 &&
    ['grid', 'multi_column', 'slot_matrix', 'screenshot'].includes(obj.detectedFormat)
  ) {
    const missingDay = monToFri.find((d) => !populatedWeekdays.includes(d));
    if (missingDay) {
      defects.push({
        type: 'missing_weekday',
        day: missingDay,
        message: `${missingDay} has 0 classes while the other 4 weekdays are populated.`,
      });
    }
  }

  // Check unresolvable same-slot collision within the exact same batch
  const byDay = new Map();
  VALID_DAYS.forEach((d) => byDay.set(d, []));
  enrichedEntries.forEach((e) => byDay.get(e.day)?.push(e));
  byDay.forEach((dayList, day) => {
    for (let i = 0; i < dayList.length; i += 1) {
      for (let j = i + 1; j < dayList.length; j += 1) {
        const a = dayList[i];
        const b = dayList[j];
        const aStart = parseClockMinutes(a.startTime);
        const aEnd = parseClockMinutes(a.endTime);
        const bStart = parseClockMinutes(b.startTime);
        const bEnd = parseClockMinutes(b.endTime);
        if (aStart === null || aEnd === null || bStart === null || bEnd === null) continue;
        if (!(bStart < aEnd && aStart < bEnd)) continue;

        const sameBatch =
          (a.batches.length === 0 && b.batches.length === 0) ||
          (a.batches.length > 0 && b.batches.some((tok) => b.batches.includes(tok)));
        if (sameBatch) {
          defects.push({
            type: 'same_batch_collision',
            day,
            message: `${day} ${a.startTime}: ${a.subjectCode} (${a.type}) overlaps ${b.subjectCode} (${b.type}) for the same batch.`,
          });
        }
      }
    }
  });

  const warnings = Array.isArray(obj.warnings)
    ? obj.warnings.filter((w) => typeof w === 'string' && w.trim())
    : [];
  defects.forEach((d) => {
    if (!warnings.includes(d.message)) warnings.push(d.message);
  });

  // Deterministic check count (24h normalization, slash splitting, lunch boundary, catalog backfill, chrono sort, manifest, collision)
  const passedChecks = Math.max(1, 7 - defects.length);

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
    defects,
    autoFixes,
    passedChecks,
  };
}

function isIso(val) {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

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
 * Local-time Working Saturday reconciler.
 */
export function reconcileDayOverrides(
  dayOverrides = [],
  semesterStart = null,
  lastTeachingDate = null,
  holidays = [],
  { onAutoFix = null, onDefect = null } = {}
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
        onAutoFix?.(
          `Auto-corrected ${origMonth} ${dom} (${origWeekdayShort}) → Sat, ${sat.monthShort} ${dom}, ${sat.year}`
        );
      } else {
        confidence = 'low';
        reason = `Date falls on ${origWeekdayFull}, not Saturday — please verify`;
        onDefect?.({
          type: 'non_saturday_override',
          date: finalDate,
          message: `Unresolved non-Saturday override (${finalDate} is ${origWeekdayFull}, not Saturday).`,
        });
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

/**
 * Layer 3B — Deterministic Academic Calendar Validator & Sanitizer.
 */
export function validateAndSanitizeCalendar(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const validFollow = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const validConf = ['high', 'medium', 'low'];
  const validEvKinds = ['exam_slot', 'activity', 'squeezed', 'milestone'];

  const autoFixes = [];
  const defects = [];
  const recordFix = (msg) => {
    if (msg && !autoFixes.includes(msg)) autoFixes.push(msg);
  };
  const recordDefect = (d) => {
    if (d) defects.push(d);
  };

  const semesterStart = isIso(obj.semesterStart) ? obj.semesterStart.trim() : null;
  const lastTeachingDate = isIso(obj.lastTeachingDate) ? obj.lastTeachingDate.trim() : null;
  const attendanceDisplayDate = isIso(obj.attendanceDisplayDate)
    ? obj.attendanceDisplayDate.trim()
    : null;

  // Deduplicate and chronologically sort holidays
  const holByKey = new Map();
  (Array.isArray(obj.holidays) ? obj.holidays : [])
    .filter((h) => h && isIso(h.startDate))
    .forEach((h) => {
      const startDate = h.startDate.trim();
      const endDate =
        isIso(h.endDate) && h.endDate.trim() >= startDate ? h.endDate.trim() : startDate;
      const kind = h.kind === 'exam_break' ? 'exam_break' : 'public_holiday';
      const label = String(h.label || 'Holiday').trim();
      const key = `${startDate}|${endDate}|${label.toLowerCase()}`;
      if (!holByKey.has(key)) {
        holByKey.set(key, { label, startDate, endDate, kind });
      }
    });
  const holidays = [...holByKey.values()].sort((a, b) =>
    a.startDate.localeCompare(b.startDate)
  );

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

  const dayOverrides = reconcileDayOverrides(
    rawOverrides,
    semesterStart,
    lastTeachingDate,
    holidays,
    { onAutoFix: recordFix, onDefect: recordDefect }
  );

  const examSlots = Array.isArray(obj.examSlots)
    ? obj.examSlots
        .filter((s) => s && typeof s.slot === 'string' && s.slot.trim())
        .map((s) => ({
          slot: s.slot.trim().toUpperCase(),
          midSemDate: isIso(s.midSemDate) ? s.midSemDate.trim() : null,
          endSemDate: isIso(s.endSemDate) ? s.endSemDate.trim() : null,
        }))
    : [];

  const events = Array.isArray(obj.events)
    ? obj.events
        .filter((e) => e && isIso(e.startDate))
        .map((e) => ({
          label: String(e.label || 'Academic Event').trim(),
          startDate: e.startDate.trim(),
          endDate:
            isIso(e.endDate) && e.endDate.trim() >= e.startDate.trim()
              ? e.endDate.trim()
              : e.startDate.trim(),
          kind: validEvKinds.includes(e.kind) ? e.kind : 'activity',
        }))
    : [];

  // Invariant checks on semester window
  if (!semesterStart || !lastTeachingDate) {
    defects.push({
      type: 'missing_semester_window',
      message: 'Missing semesterStart or lastTeachingDate in Academic Calendar output.',
    });
  } else if (semesterStart >= lastTeachingDate) {
    defects.push({
      type: 'invalid_semester_window',
      message: `semesterStart (${semesterStart}) must be strictly before lastTeachingDate (${lastTeachingDate}).`,
    });
  }

  // Check if lastTeachingDate overlaps End-Sem exam dates
  if (lastTeachingDate) {
    const endSemDates = [
      ...examSlots.map((es) => es.endSemDate).filter(isIso),
      ...events
        .filter((ev) => /end[-\s]?sem/i.test(ev.label))
        .map((ev) => ev.startDate)
        .filter(isIso),
    ].sort();
    if (endSemDates.length > 0 && lastTeachingDate >= endSemDates[0]) {
      defects.push({
        type: 'last_teaching_after_endsem',
        message: `lastTeachingDate (${lastTeachingDate}) appears to overlap or follow End-Sem exams starting ${endSemDates[0]}.`,
      });
    }
  }

  const warnings = Array.isArray(obj.warnings)
    ? obj.warnings.filter((w) => typeof w === 'string' && w.trim())
    : [];
  defects.forEach((d) => {
    if (!warnings.includes(d.message)) warnings.push(d.message);
  });

  const passedChecks = Math.max(1, 5 - defects.length);

  return {
    academicTerm: obj.academicTerm ? String(obj.academicTerm).trim() : null,
    semesterStart,
    lastTeachingDate,
    attendanceDisplayDate,
    holidays,
    dayOverrides,
    examSlots,
    events,
    warnings: Array.from(new Set(warnings)),
    defects,
    autoFixes,
    passedChecks,
  };
}
