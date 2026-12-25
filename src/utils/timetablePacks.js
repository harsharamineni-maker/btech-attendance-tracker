import {
  buildVnitSchedule,
  VNIT_S2027_BRANCHES,
  VNIT_S2027_CALENDAR,
} from '../data/vnitS2027Preset.js';
import { getTodayIst } from './dateUtils.js';

export const VNIT_DEFAULT_CSE_PACK_ID = 'vnit-cse-sem2-2027';

function normalizeComponentType(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'lab' || val === 'practical' || val === 'p') return 'lab';
  if (val === 'tutorial' || val === 'tut' || val === 't') return 'tutorial';
  return 'lecture';
}

/**
 * Canonical match key for preserving attendance logs across pack updates
 * even when internal subject IDs change.
 */
export function getSubjectMatchKey(subject) {
  if (!subject || typeof subject !== 'object') return '';
  const code = String(subject.code || '').trim().toUpperCase();
  const comp = normalizeComponentType(subject.componentType || subject.type);
  return code ? `${code}::${comp}` : '';
}

/**
 * Build a clean Firestore-safe pack ID slug from college, branch, optional section, batch,
 * sectionOrBatch, and semesterLabel.
 * Backward-compatible: omits empty optional segments so `vnit-cse-sem2-2027` stays identical.
 */
export function slugifyPackId({
  college = 'vnit',
  branch = 'cse',
  section = '',
  batch = '',
  sectionOrBatch = '',
  semesterLabel = 'sem2-2027',
} = {}) {
  const batchToken =
    batch !== '' && batch !== null && batch !== undefined
      ? /^b\d+$/i.test(String(batch).trim())
        ? String(batch).trim().toLowerCase()
        : `b${String(batch).replace(/[^0-9a-z]/gi, '').toLowerCase()}`
      : '';
  const middleParts = section || batchToken ? [section, batchToken] : [sectionOrBatch];

  const parts = [college, branch, ...middleParts, semesterLabel]
    .filter((p) => String(p || '').trim().length > 0)
    .map((p) =>
      String(p || '')
        .toLowerCase()
        .replace(/nagpur/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
    )
    .filter(Boolean);
  return parts.join('-') || `pack-${Date.now()}`;
}

function cloneHolidays(list = []) {
  return (Array.isArray(list) ? list : []).map((h) => ({ ...h }));
}

function cloneDayOverrides(obj = {}) {
  const out = {};
  Object.entries(obj || {}).forEach(([k, v]) => {
    out[k] = v && typeof v === 'object' ? { ...v } : v;
  });
  return out;
}

/**
 * Normalize a student or pack batch number from number/string ("2", "Batch 2", "B2", "P2", "T2").
 */
export function normalizePackBatchNumber(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const n = Math.trunc(raw);
    return n >= 1 && n <= 20 ? n : null;
  }
  const str = String(raw).trim();
  if (!str) return null;
  const direct = Number(str);
  if (Number.isFinite(direct) && Number.isInteger(direct) && direct >= 1 && direct <= 20) {
    return direct;
  }
  const m = str.match(/(?:batch|bat|b|p|t)\s*[-_]?\s*(\d{1,2})\b/i) || str.match(/\b(\d{1,2})\b/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 1 && n <= 20 ? n : null;
}

/**
 * Normalize a college name for reliable pack matching ("VNIT Nagpur" -> "vnit").
 */
export function normalizePackCollege(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/nagpur/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

/**
 * Normalize a branch code ("CSE (R1)" -> "CSE", "Computer Science" -> "CSE").
 */
export function normalizePackBranch(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';
  const beforeParen = str.split('(')[0].trim().toUpperCase();
  if (beforeParen === 'COMPUTER SCIENCE' || beforeParen === 'COMPUTER SCIENCE & ENGINEERING') return 'CSE';
  return beforeParen.replace(/[^A-Z0-9]/g, '');
}

/**
 * Normalize a section label ("R1 · Batch 2" -> "R1", "r2" -> "R2").
 */
export function normalizePackSection(raw) {
  const str = String(raw || '').trim().toUpperCase();
  if (!str) return '';
  // Extract first section-like token before "·" / "BATCH" / ","
  const head = str.split(/[·,/|]/)[0].trim();
  const secMatch = head.match(/\b([A-Z]\d{1,2}|SEC\s*[A-Z0-9]+)\b/i);
  if (secMatch) {
    return secMatch[1].replace(/\s+/g, '').toUpperCase();
  }
  if (/batch|^\d+$/i.test(head)) return '';
  return head.replace(/[^A-Z0-9]/g, '');
}

/**
 * Infer VNIT CSE first-year section from paired batch number (1-2 -> R1, 3-4 -> R2).
 */
export function inferCseSectionFromBatch(batchNumber) {
  const b = normalizePackBatchNumber(batchNumber);
  if (b === 1 || b === 2) return 'R1';
  if (b === 3 || b === 4) return 'R2';
  return '';
}

/**
 * Extract normalized matching identity `(college, branch, section, batchNumber)` from a student state or pack.
 */
export function extractPackIdentity(source = {}, { isPack = false } = {}) {
  const sp = isPack ? source : source?.studentProfile || {};
  const prof = isPack ? source : source?.profile || {};

  const rawCollege = isPack
    ? source.college
    : sp.college || prof.college || '';
  const rawBranch = isPack
    ? source.branch
    : sp.branch || prof.branch || '';
  const rawSectionOrBatch = isPack
    ? source.sectionOrBatch || ''
    : sp.sectionOrBatch || sp.section || prof.sectionOrBatch || '';
  const rawSection = isPack
    ? source.section || rawSectionOrBatch
    : sp.section || rawSectionOrBatch || (/\(([^)]+)\)/.exec(String(prof.branch || ''))?.[1] || '');
  const rawBatch = isPack
    ? source.batchNumber ?? source.batch ?? rawSectionOrBatch
    : sp.batchNumber ?? sp.batch ?? sp.practicalBatch ?? sp.tutorialBatch ?? prof.batchNumber ?? prof.batch ?? rawSectionOrBatch;

  const college = normalizePackCollege(rawCollege);
  const branch = normalizePackBranch(rawBranch);
  const batchNumber = normalizePackBatchNumber(rawBatch);
  let section = normalizePackSection(rawSection);

  // If CSE student has a valid batch (1-4) and empty section, infer R1 (1-2) / R2 (3-4)
  if (!section && branch === 'CSE' && batchNumber !== null) {
    section = inferCseSectionFromBatch(batchNumber);
  }

  return { college, branch, section, batchNumber };
}

/**
 * Merge `pack.holidays` and `pack.holidayRanges` into deduplicated canonical `{ startDate, endDate, label, category }`
 * entries so multi-day `exam_break` ranges (e.g., Apr 22 – May 4) are ALWAYS respected in `state.holidays`
 * AND preserved in `state.holidayRanges`.
 */
export function mergePackHolidaysAndRanges(pack, fallbackHolidays = []) {
  const rawList = [];
  if (Array.isArray(pack?.holidays)) rawList.push(...pack.holidays);
  if (Array.isArray(pack?.holidayRanges)) rawList.push(...pack.holidayRanges);

  const sourceList = rawList.length > 0 ? rawList : Array.isArray(fallbackHolidays) ? fallbackHolidays : [];
  const seen = new Set();
  const normalized = [];

  sourceList.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const startDate = String(item.startDate || item.start || item.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return;
    const endDateRaw = String(item.endDate || item.end || startDate).trim();
    const endDate = /^\d{4}-\d{2}-\d{2}$/.test(endDateRaw) && endDateRaw >= startDate ? endDateRaw : startDate;
    const label = String(item.label || item.name || 'Holiday').trim() || 'Holiday';
    const category = String(item.category || item.type || 'holiday').trim().toLowerCase() === 'exam_break'
      ? 'exam_break'
      : 'holiday';
    const dedupeKey = `${startDate}|${endDate}|${label.toLowerCase()}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    normalized.push({
      id: String(item.id || `pack_hol_${startDate}_${idx}`),
      label,
      startDate,
      endDate,
      category,
    });
  });

  normalized.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate));
  return {
    holidays: normalized,
    holidayRanges: normalized.map((h) => ({ ...h })),
  };
}

/**
 * Resolve a student's active canonical pack strictly from packs where `active !== false`.
 * - Direct match when `state.subscribedPackId` is an active pack.
 * - Legacy/inactive/deleted fallback matches by normalized `(college, branch, section, batchNumber)`
 *   (inferring CSE R1 for batches 1-2 and R2 for batches 3-4 when section is empty, or matching
 *   uniquely by `(college, branch, batchNumber)` when unambiguous).
 */
export function resolveMatchingActivePack(state, availablePacks = []) {
  const activePacks = (Array.isArray(availablePacks) ? availablePacks : []).filter(
    (p) => p && p.active !== false && String(p.packId || '').trim().length > 0
  );
  if (activePacks.length === 0) {
    return { pack: null, isLegacyRelink: false, reason: 'no-active-packs' };
  }

  const userPackId = String(state?.subscribedPackId || '').trim();
  if (userPackId) {
    const direct = activePacks.find((p) => String(p.packId).trim() === userPackId);
    if (direct) {
      return { pack: direct, isLegacyRelink: false, reason: 'direct' };
    }
  }

  const userIdent = extractPackIdentity(state, { isPack: false });
  if (!userIdent.branch) {
    return { pack: null, isLegacyRelink: false, reason: 'missing-branch' };
  }

  const packIdents = activePacks.map((p) => ({
    pack: p,
    ident: extractPackIdentity(p, { isPack: true }),
  }));

  const collegeMatches = (pCollege, uCollege) => {
    if (!uCollege || !pCollege) return true;
    return pCollege === uCollege;
  };

  // Tier 1: exact (college, branch, section, batchNumber)
  if (userIdent.section && userIdent.batchNumber !== null) {
    const exact = packIdents.filter(
      ({ ident }) =>
        collegeMatches(ident.college, userIdent.college) &&
        ident.branch === userIdent.branch &&
        ident.section === userIdent.section &&
        ident.batchNumber === userIdent.batchNumber
    );
    if (exact.length === 1) {
      return {
        pack: exact[0].pack,
        isLegacyRelink: Boolean(userPackId !== exact[0].pack.packId),
        reason: userPackId ? 'legacy-relink-exact' : 'fallback-match-exact',
      };
    }
  }

  // Tier 2: unique (college, branch, batchNumber) when unambiguous
  if (userIdent.batchNumber !== null) {
    const byBatch = packIdents.filter(
      ({ ident }) =>
        collegeMatches(ident.college, userIdent.college) &&
        ident.branch === userIdent.branch &&
        ident.batchNumber === userIdent.batchNumber
    );
    if (byBatch.length === 1) {
      return {
        pack: byBatch[0].pack,
        isLegacyRelink: Boolean(userPackId !== byBatch[0].pack.packId),
        reason: userPackId ? 'legacy-relink-unique-batch' : 'fallback-match-unique-batch',
      };
    }
  }

  // Tier 3: unique (college, branch, section) when only one pack matches that section
  if (userIdent.section) {
    const bySec = packIdents.filter(
      ({ ident }) =>
        collegeMatches(ident.college, userIdent.college) &&
        ident.branch === userIdent.branch &&
        ident.section === userIdent.section
    );
    if (bySec.length === 1) {
      return {
        pack: bySec[0].pack,
        isLegacyRelink: Boolean(userPackId !== bySec[0].pack.packId),
        reason: userPackId ? 'legacy-relink-unique-section' : 'fallback-match-unique-section',
      };
    }
  }

  return { pack: null, isLegacyRelink: false, reason: 'not-found' };
}

/**
 * Shared server/client predicate determining whether a `users/{uid}` document matches `targetPack`
 * for an admin "Sync Students" push (matching direct subscribers OR inactive/legacy subscribers
 * whose normalized `(college, branch, section, batchNumber)` maps to `targetPack`).
 */
export function doesUserDocMatchTargetPack(userDoc, targetPack, activePackIdsSet = new Set()) {
  if (!userDoc || !targetPack || targetPack.active === false || !targetPack.packId) {
    return { matches: false, isLegacyRelink: false, reason: 'invalid' };
  }
  const targetId = String(targetPack.packId).trim();
  const userPackId = String(userDoc.subscribedPackId || '').trim();

  if (userPackId && userPackId === targetId) {
    return { matches: true, isLegacyRelink: false, reason: 'direct' };
  }

  // Never steal a student subscribed to a DIFFERENT active pack!
  if (userPackId && activePackIdsSet.has(userPackId)) {
    return { matches: false, isLegacyRelink: false, reason: 'other-active-pack' };
  }

  const userIdent = extractPackIdentity(userDoc, { isPack: false });
  const packIdent = extractPackIdentity(targetPack, { isPack: true });
  if (!userIdent.branch || userIdent.branch !== packIdent.branch) {
    return { matches: false, isLegacyRelink: false, reason: 'branch-mismatch' };
  }
  if (userIdent.college && packIdent.college && userIdent.college !== packIdent.college) {
    return { matches: false, isLegacyRelink: false, reason: 'college-mismatch' };
  }
  if (packIdent.batchNumber !== null && userIdent.batchNumber !== packIdent.batchNumber) {
    return { matches: false, isLegacyRelink: false, reason: 'batch-mismatch' };
  }
  if (packIdent.section && userIdent.section && userIdent.section !== packIdent.section) {
    return { matches: false, isLegacyRelink: false, reason: 'section-mismatch' };
  }
  // Require at least batch match when target pack specifies a batchNumber (prevents wrong-batch overwrite)
  if (packIdent.batchNumber !== null && userIdent.batchNumber === null) {
    return { matches: false, isLegacyRelink: false, reason: 'missing-batch' };
  }

  return { matches: true, isLegacyRelink: true, reason: userPackId ? 'legacy-relink' : 'unlinked-match' };
}

/**
 * Propagate shared semester dates, holidays, holidayRanges, dayOverrides, and metadata
 * across bulk-parsed page drafts without shared-reference mutation bugs.
 */
export function buildBulkPackDraftsFromPages(selectedPages = [], sharedMeta = {}) {
  const college = String(sharedMeta.college || 'VNIT Nagpur').trim();
  const yearLabel = String(sharedMeta.yearLabel || '1st Year').trim();
  const semesterLabel = String(sharedMeta.semesterLabel || VNIT_S2027_CALENDAR.semesterLabel).trim();
  const semesterStart = String(sharedMeta.semesterStart || '').trim();
  const semesterEnd = String(sharedMeta.semesterEnd || '').trim();
  const changelog = String(sharedMeta.changelog || 'Imported from Master PDF.').trim();
  const baseHolidays = Array.isArray(sharedMeta.holidays) ? sharedMeta.holidays : [];
  const baseHolidayRanges = Array.isArray(sharedMeta.holidayRanges)
    ? sharedMeta.holidayRanges
    : baseHolidays;
  const baseDayOverrides = sharedMeta.dayOverrides || {};

  return (Array.isArray(selectedPages) ? selectedPages : []).map((page) => {
    const branch = String(page.branch || page.guessedBranch || 'OTHER').trim().toUpperCase();
    const sectionOrBatch = String(page.sectionOrBatch ?? page.guessedSectionOrBatch ?? '').trim();
    const packId =
      page.packId ||
      slugifyPackId({
        college,
        branch,
        sectionOrBatch,
        semesterLabel,
      });

    return {
      draftId: `draft_p${page.pageNumber}_${branch}_${Math.random().toString(36).slice(2, 6)}`,
      pageNumber: page.pageNumber,
      packId,
      college,
      branch,
      sectionOrBatch,
      yearLabel,
      semesterLabel,
      semesterStart,
      semesterEnd,
      holidays: cloneHolidays(baseHolidays),
      holidayRanges: cloneHolidays(baseHolidayRanges),
      dayOverrides: cloneDayOverrides(baseDayOverrides),
      changelog,
      subjects: Array.isArray(page.subjects) ? page.subjects.map((s) => ({ ...s })) : [],
      timeSlots: Array.isArray(page.timeSlots) ? page.timeSlots.map((s) => ({ ...s })) : [],
      timetable: page.timetable || { Mon: [], Tue: [], Wed: [], Thu: [], Fri: [], Sat: [] },
      calendarEvents: Array.isArray(sharedMeta.calendarEvents)
        ? sharedMeta.calendarEvents.map((e) => ({ ...e }))
        : [],
      included: page.included !== false,
      active: true,
    };
  });
}

/**
 * Determine whether publishing a draft creates v1 or updates an existing pack to v(N+1).
 */
export function classifyDraftPublishAction(draft, existingPacks = []) {
  const id = String(draft?.packId || '').trim();
  const match = (Array.isArray(existingPacks) ? existingPacks : []).find(
    (p) => p && String(p.packId || '').trim() === id
  );
  if (match) {
    const currentVersion = Math.max(1, Number(match.version) || 1);
    return {
      mode: 'update',
      currentVersion,
      nextVersion: currentVersion + 1,
      badge: `Update · v${currentVersion} → v${currentVersion + 1}`,
    };
  }
  return {
    mode: 'create',
    currentVersion: 0,
    nextVersion: 1,
    badge: 'New · v1',
  };
}

/**
 * Group published/fallback packs cleanly by Semester -> Branch -> Section/Batch entries
 * for fast 2-tap selection even when 10–20+ packs are published.
 */
export function groupPacksByTermAndBranch(packs = []) {
  const termMap = new Map();
  (Array.isArray(packs) ? packs : []).forEach((pack) => {
    if (!pack || pack.active === false) return;
    const termLabel = String(pack.semesterLabel || 'Official VNIT Packs').trim();
    const branchCode = String(pack.branch || 'OTHER').trim().toUpperCase();
    if (!termMap.has(termLabel)) termMap.set(termLabel, new Map());
    const branchMap = termMap.get(termLabel);
    if (!branchMap.has(branchCode)) branchMap.set(branchCode, []);
    branchMap.get(branchCode).push(pack);
  });

  return [...termMap.entries()].map(([semesterLabel, branchMap]) => {
    const branches = [...branchMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([branch, items]) => ({
        branch,
        packs: items.sort((a, b) =>
          String(a.sectionOrBatch || a.section || '').localeCompare(
            String(b.sectionOrBatch || b.section || '')
          )
        ),
      }));
    return { semesterLabel, branches };
  });
}

/**
 * 4-level hierarchy for 50+ VNIT first-year packs:
 * Term -> Branch -> Section -> Packs (Batches).
 */
export function groupPacksByTermBranchSection(packs = []) {
  const termMap = new Map();
  (Array.isArray(packs) ? packs : []).forEach((pack) => {
    if (!pack || pack.active === false) return;
    const termLabel = String(pack.semesterLabel || 'Official VNIT Packs').trim();
    const branchCode = String(pack.branch || 'OTHER').trim().toUpperCase();
    const secLabel = String(pack.section || 'General').trim().toUpperCase();
    if (!termMap.has(termLabel)) termMap.set(termLabel, new Map());
    const branchMap = termMap.get(termLabel);
    if (!branchMap.has(branchCode)) branchMap.set(branchCode, new Map());
    const secMap = branchMap.get(branchCode);
    if (!secMap.has(secLabel)) secMap.set(secLabel, []);
    secMap.get(secLabel).push(pack);
  });

  return [...termMap.entries()].map(([semesterLabel, branchMap]) => ({
    semesterLabel,
    branches: [...branchMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([branch, secMap]) => ({
        branch,
        sections: [...secMap.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([section, items]) => ({
            section,
            packs: items.sort(
              (a, b) => (Number(a.batchNumber) || 1) - (Number(b.batchNumber) || 1)
            ),
          })),
      })),
  }));
}

export const SAMPLE_PACK_JSON_TEMPLATE = {
  college: 'VNIT Nagpur',
  branch: 'CSE',
  section: 'R1',
  batchNumber: 1,
  sectionOrBatch: 'R1 · Batch 1',
  yearLabel: '1st Year',
  semesterLabel: 'Summer 2027 (Sem 2)',
  changelog: 'Initial verified timetable pack',
  subjects: [
    { id: 'CSLA102-L', code: 'CSLA102', name: 'Data Structures and Program Design - I', type: 'Lecture', weight: 1 },
    { id: 'CSLA102-P', code: 'CSLA102', name: 'Data Structures and Program Design - I (Lab)', type: 'Lab', weight: 2 },
  ],
  timetable: {
    Mon: [{ id: 'm1', slotId: 'slot_3', subjectId: 'CSLA102-P', startTime: '10:00', endTime: '11:55', durationHours: 2, span: 2 }],
    Tue: [{ id: 't1', slotId: 'slot_6', subjectId: 'CSLA102-L', startTime: '14:00', endTime: '14:55', durationHours: 1, span: 1 }],
    Wed: [],
    Thu: [],
    Fri: [],
    Sat: [],
  },
};

const VALID_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Deterministic validator & normalizer for Admin JSON Pack Import.
 * Accepts:
 *  - Single pack object `{ branch, subjects, timetable, ... }`
 *  - Array `[pack1, pack2, ...]`
 *  - Wrapper `{ packs: [...] }`
 * Returns `{ validPacks, errors }` with crisp human-readable messages.
 */
export function parseAndValidatePacksJson(rawJsonText, sharedDefaults = null) {
  const errors = [];
  const validPacks = [];
  const trimmed = String(rawJsonText || '').trim();
  if (!trimmed) {
    return { validPacks: [], errors: ['Paste a JSON object/array or upload a .json file first.'] };
  }

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return { validPacks: [], errors: [`Invalid JSON syntax: ${err?.message || 'Could not parse JSON'}`] };
  }

  let rawList;
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.packs)) {
    rawList = parsed.packs;
  } else if (parsed && typeof parsed === 'object') {
    rawList = [parsed];
  } else {
    return { validPacks: [], errors: ['JSON root must be a pack object, an array of packs, or { "packs": [...] }.'] };
  }

  if (rawList.length === 0) {
    return { validPacks: [], errors: ['No packs found in JSON array.'] };
  }

  const useShared = Boolean(sharedDefaults && typeof sharedDefaults === 'object');

  rawList.forEach((rawPack, idx) => {
    const label = `Pack #${idx + 1}`;
    if (!rawPack || typeof rawPack !== 'object' || Array.isArray(rawPack)) {
      errors.push(`${label}: must be a JSON object.`);
      return;
    }

    const branch = String(rawPack.branch || '').trim().toUpperCase();
    if (!branch) {
      errors.push(`${label}: missing required field "branch".`);
      return;
    }

    if (!Array.isArray(rawPack.subjects) || rawPack.subjects.length === 0) {
      errors.push(`${label} (${branch}): "subjects" must be a non-empty array.`);
      return;
    }

    const subjectErrors = [];
    const normalizedSubjects = [];
    rawPack.subjects.forEach((sub, sIdx) => {
      if (!sub || typeof sub !== 'object') {
        subjectErrors.push(`${label} (${branch}) subject[${sIdx}]: must be an object.`);
        return;
      }
      const id = String(sub.id || '').trim();
      const code = String(sub.code || '').trim().toUpperCase();
      const name = String(sub.name || '').trim();
      const rawType = String(sub.type || '').trim();
      if (!id || !code || !name || !rawType) {
        subjectErrors.push(`${label} (${branch}) subject[${sIdx}]: requires "id", "code", "name", and "type".`);
        return;
      }
      const lowType = rawType.toLowerCase();
      const type = lowType === 'lab' || lowType === 'practical' ? 'Lab' : lowType === 'tutorial' ? 'Tutorial' : 'Lecture';
      const weight = Math.max(1, Number(sub.weight) || (type === 'Lab' ? 2 : 1));
      normalizedSubjects.push({
        ...sub,
        id,
        code,
        name,
        type,
        componentType: type.toLowerCase(),
        weight,
        initialAttended: Number(sub.initialAttended) || 0,
        initialTotal: Number(sub.initialTotal) || 0,
      });
    });

    if (subjectErrors.length > 0) {
      errors.push(...subjectErrors);
      return;
    }

    if (!rawPack.timetable || typeof rawPack.timetable !== 'object' || Array.isArray(rawPack.timetable)) {
      errors.push(`${label} (${branch}): missing required object "timetable".`);
      return;
    }

    const normalizedTimetable = { Mon: [], Tue: [], Wed: [], Thu: [], Fri: [], Sat: [] };
    const slotErrors = [];
    const subjectIds = new Set(normalizedSubjects.map((s) => s.id));
    let totalHours = 0;

    Object.entries(rawPack.timetable).forEach(([dayKey, entries]) => {
      const canonicalDay = VALID_WEEKDAYS.find((d) => d.toLowerCase() === dayKey.slice(0, 3).toLowerCase());
      if (!canonicalDay) return;
      if (!Array.isArray(entries)) {
        slotErrors.push(`${label} (${branch}) timetable.${dayKey}: must be an array.`);
        return;
      }
      entries.forEach((slot, eIdx) => {
        if (!slot || typeof slot !== 'object') {
          slotErrors.push(`${label} (${branch}) timetable.${dayKey}[${eIdx}]: must be an object.`);
          return;
        }
        const subId = String(slot.subjectId || '').trim();
        const startTime = String(slot.startTime || '').trim();
        const endTime = String(slot.endTime || '').trim();
        const dur = Number(slot.durationHours ?? slot.span ?? slot.durationSlots ?? 1);
        if (!subId || !subjectIds.has(subId)) {
          slotErrors.push(`${label} (${branch}) timetable.${dayKey}[${eIdx}]: invalid or unknown "subjectId" (${subId || 'empty'}).`);
          return;
        }
        if (!startTime || !endTime || !Number.isFinite(dur) || dur <= 0) {
          slotErrors.push(`${label} (${branch}) timetable.${dayKey}[${eIdx}]: requires valid "startTime", "endTime", and positive "durationHours".`);
          return;
        }
        totalHours += dur;
        normalizedTimetable[canonicalDay].push({
          ...slot,
          id: String(slot.id || `jp_${canonicalDay}_${eIdx}_${subId}`),
          slotId: String(slot.slotId || `slot_${eIdx + 1}`),
          subjectId: subId,
          startTime,
          endTime,
          durationHours: dur,
          span: dur,
          durationSlots: dur,
          customWeight: dur > 1 ? dur : slot.customWeight,
          mergedLabel: slot.mergedLabel || `${startTime} – ${endTime}`,
        });
      });
    });

    if (slotErrors.length > 0) {
      errors.push(...slotErrors);
      return;
    }

    const college = String(rawPack.college || (useShared ? sharedDefaults.college : '') || 'VNIT Nagpur').trim();
    const yearLabel = String(rawPack.yearLabel || (useShared ? sharedDefaults.yearLabel : '') || '1st Year').trim();
    const semesterLabel = String(
      rawPack.semesterLabel || (useShared ? sharedDefaults.semesterLabel : '') || VNIT_S2027_CALENDAR.semesterLabel
    ).trim();
    const section = String(rawPack.section || '').trim();
    const batchNumber = Number(rawPack.batchNumber) || 1;
    const sectionOrBatch = String(rawPack.sectionOrBatch || (section ? `${section} · Batch ${batchNumber}` : '')).trim();
    const packId =
      String(rawPack.packId || '').trim() ||
      slugifyPackId({
        college,
        branch,
        section,
        batch: rawPack.batchNumber ? batchNumber : '',
        sectionOrBatch,
        semesterLabel,
      });

    const holidaysSrc = useShared && Array.isArray(sharedDefaults.holidays)
      ? sharedDefaults.holidays
      : Array.isArray(rawPack.holidays)
      ? rawPack.holidays
      : [];
    const holidayRangesSrc = useShared && Array.isArray(sharedDefaults.holidayRanges)
      ? sharedDefaults.holidayRanges
      : Array.isArray(rawPack.holidayRanges)
      ? rawPack.holidayRanges
      : holidaysSrc;
    const overridesSrc = useShared && sharedDefaults.dayOverrides
      ? sharedDefaults.dayOverrides
      : rawPack.dayOverrides || {};
    const eventsSrc = useShared && Array.isArray(sharedDefaults.calendarEvents)
      ? sharedDefaults.calendarEvents
      : Array.isArray(rawPack.calendarEvents)
      ? rawPack.calendarEvents
      : [];

    validPacks.push({
      draftId: `json_${packId}_${idx}`,
      packId,
      college,
      branch,
      section,
      batchNumber,
      sectionOrBatch,
      yearLabel,
      semesterLabel,
      semesterStart: String(
        (useShared ? sharedDefaults.semesterStart : '') || rawPack.semesterStart || ''
      ).trim(),
      semesterEnd: String(
        (useShared ? sharedDefaults.semesterEnd : '') || rawPack.semesterEnd || ''
      ).trim(),
      holidays: cloneHolidays(holidaysSrc),
      holidayRanges: cloneHolidays(holidayRangesSrc),
      dayOverrides: cloneDayOverrides(overridesSrc),
      calendarEvents: eventsSrc.map((e) => ({ ...e })),
      changelog: String(rawPack.changelog || (useShared ? sharedDefaults.changelog : '') || 'Imported via JSON').trim(),
      subjects: normalizedSubjects,
      timeSlots:
        Array.isArray(rawPack.timeSlots) && rawPack.timeSlots.length > 0
          ? rawPack.timeSlots.map((s) => ({ ...s }))
          : useShared && Array.isArray(sharedDefaults.timeSlots) && sharedDefaults.timeSlots.length > 0
          ? sharedDefaults.timeSlots.map((s) => ({ ...s }))
          : [],
      timetable: normalizedTimetable,
      weeklyHours: totalHours,
      active: rawPack.active !== false,
    });
  });

  return { validPacks, errors };
}

/**
 * Build a deterministic default VNIT S2027 seed pack directly from the built-in
 * verified VNIT preset (zero retyping needed in Admin Dashboard).
 */
export function buildDefaultVnitSeedPack({
  branch = 'CSE',
  batchNumber = 1,
  packId = null,
  version = 1,
  changelog = 'Initial verified VNIT S2027 timetable & revised academic calendar.',
  updatedBy = 'admin',
  updatedAt = null,
} = {}) {
  const built = buildVnitSchedule({ branch, batchNumber });
  const branchCode = built.meta.branch;
  const resolvedPackId =
    packId ||
    (branchCode === 'CSE' && Number(batchNumber) === 1
      ? VNIT_DEFAULT_CSE_PACK_ID
      : `vnit-${branchCode.toLowerCase()}-b${built.meta.batchNumber}-sem2-2027`);

  const holidayRanges = (built.holidays || []).map((h) => ({
    id: h.id,
    label: h.label,
    startDate: h.startDate,
    endDate: h.endDate || h.startDate,
    category: h.category || 'holiday',
  }));

  return {
    packId: resolvedPackId,
    college: 'VNIT Nagpur',
    branch: branchCode,
    yearLabel: '1st Year',
    semesterLabel: VNIT_S2027_CALENDAR.semesterLabel,
    semesterStart: VNIT_S2027_CALENDAR.semesterStart,
    semesterEnd: VNIT_S2027_CALENDAR.lastTeachingDate,
    batchNumber: built.meta.batchNumber,
    section: built.meta.section,
    sectionOrBatch: '',
    version: Math.max(1, Number(version) || 1),
    changelog,
    subjects: built.subjects,
    timeSlots: built.timeSlots,
    timetable: built.timetable,
    holidays: built.holidays,
    holidayRanges,
    dayOverrides: built.dayOverrides,
    calendarEvents: built.calendarEvents,
    active: true,
    updatedAt: updatedAt || `${VNIT_S2027_CALENDAR.semesterStart}T00:00:00+05:30`,
    updatedBy,
  };
}

/**
 * Offline fallback list of official VNIT S2027 packs (1 default entry per branch).
 */
export function buildLocalFallbackVnitPacks() {
  return VNIT_S2027_BRANCHES.map((branchMeta) =>
    buildDefaultVnitSeedPack({
      branch: branchMeta.code,
      batchNumber: 1,
      packId:
        branchMeta.code === 'CSE'
          ? VNIT_DEFAULT_CSE_PACK_ID
          : `vnit-${branchMeta.code.toLowerCase()}-sem2-2027`,
      version: 1,
      changelog: `Verified VNIT S2027 (${branchMeta.code}) preset.`,
      updatedBy: 'builtin',
    })
  );
}

/**
 * Merge Firestore active packs with built-in local fallbacks (Firestore wins on matching packId).
 */
export function mergePacksWithFallback(remotePacks = [], fallbackPacks = []) {
  const byId = new Map();
  (Array.isArray(fallbackPacks) ? fallbackPacks : []).forEach((p) => {
    if (p?.packId) byId.set(p.packId, p);
  });
  (Array.isArray(remotePacks) ? remotePacks : []).forEach((p) => {
    if (p?.packId && p.active !== false) byId.set(p.packId, p);
  });
  return [...byId.values()].sort((a, b) => {
    const semCmp = String(b.semesterStart || '').localeCompare(String(a.semesterStart || ''));
    if (semCmp !== 0) return semCmp;
    return String(a.branch || '').localeCompare(String(b.branch || ''));
  });
}

/**
 * Detect whether an existing VNIT Sem 2 CSE state matches the default preset
 * so legacy accounts auto-link cleanly to `vnit-cse-sem2-2027` (v1).
 */
export function isMatchingDefaultVnitCsePreset(state) {
  if (!state || !Array.isArray(state.subjects) || state.subjects.length === 0) return false;
  const branch = String(state.studentProfile?.branch || state.profile?.branch || '').toUpperCase();
  const isCse = branch.includes('CSE');
  const isVnit =
    Boolean(state.studentProfile?.isVnitS2027) ||
    String(state.studentProfile?.college || '').toUpperCase().includes('VNIT') ||
    state.profile?.semesterStart === VNIT_S2027_CALENDAR.semesterStart;
  if (!isCse || !isVnit) return false;

  const codes = new Set(state.subjects.map((s) => String(s?.code || '').trim().toUpperCase()));
  return codes.has('CSLA102') || codes.has('CSLA103') || codes.has('ECLA101');
}

/**
 * Deterministic pack update evaluator:
 * - No update if inactive.
 * - Triggers update when:
 *   1. `isLegacyRelink` (`remotePack.packId !== userPackId`)
 *   2. `remoteVersion > userPackVersion`
 *   3. Pre-semester + clean + `remotePack.semesterEnd !== currentSemesterEnd`
 * - Pre-semester + no custom edits -> auto-apply silently (with toast).
 * - Mid-semester OR manual custom edits -> prompt banner (unless dismissed for this version).
 */
export function evaluatePackUpdate({
  userPackId,
  userPackVersion,
  hasCustomEdits = false,
  dismissedPackVersion = null,
  remotePack = null,
  todayIst = getTodayIst(),
  semesterStart = '',
  currentSemesterEnd = '',
  isLegacyRelink = false,
}) {
  if (!remotePack || remotePack.active === false) {
    return { action: 'none', pack: null, reason: 'inactive' };
  }

  const resolvedRelink =
    Boolean(isLegacyRelink) ||
    Boolean(userPackId && remotePack.packId && userPackId !== remotePack.packId && isLegacyRelink);

  if (!resolvedRelink && userPackId && remotePack.packId && userPackId !== remotePack.packId) {
    return { action: 'none', pack: null, reason: 'different-pack' };
  }

  const remoteVersion = Number(remotePack.version) || 0;
  const currentVersion = Number(userPackVersion) || 0;
  const effectiveStart = remotePack.semesterStart || semesterStart || '';
  const isPreSemester = Boolean(effectiveStart && todayIst < effectiveStart);
  const semesterEndChanged = Boolean(
    isPreSemester &&
      !hasCustomEdits &&
      remotePack.semesterEnd &&
      currentSemesterEnd &&
      remotePack.semesterEnd !== currentSemesterEnd
  );

  const needsUpdate =
    resolvedRelink || remoteVersion > currentVersion || semesterEndChanged;

  if (!needsUpdate) {
    return { action: 'none', pack: null, reason: 'up-to-date' };
  }

  if (isPreSemester && !hasCustomEdits) {
    return {
      action: 'auto-apply',
      pack: remotePack,
      reason: resolvedRelink
        ? 'legacy-relink'
        : semesterEndChanged && remoteVersion <= currentVersion
        ? 'semester-end-sync'
        : 'pre-semester-clean',
      isLegacyRelink: resolvedRelink,
    };
  }

  if (
    !resolvedRelink &&
    dismissedPackVersion !== null &&
    dismissedPackVersion !== undefined &&
    Number(dismissedPackVersion) === remoteVersion
  ) {
    return { action: 'none', pack: remotePack, reason: 'dismissed' };
  }

  return {
    action: 'prompt-banner',
    pack: remotePack,
    reason: hasCustomEdits
      ? 'custom-edits'
      : resolvedRelink
      ? 'legacy-relink'
      : 'mid-semester',
    isLegacyRelink: resolvedRelink,
  };
}

/**
 * Apply an updated timetable pack non-destructively within the same semester.
 * Preserves ALL existing attendance logs (remapping subject IDs via `code::componentType`
 * when internal IDs change) and resets custom-edit/dismissal flags.
 */
export function applyPackPreservingAttendance(state, pack) {
  if (!state || !pack) return state;

  const oldSubjects = Array.isArray(state.subjects) ? state.subjects : [];
  const nextSubjects = Array.isArray(pack.subjects) ? pack.subjects : oldSubjects;

  const nextByKey = new Map();
  nextSubjects.forEach((sub) => {
    const key = getSubjectMatchKey(sub);
    if (key) nextByKey.set(key, sub);
  });

  const oldIdToNextId = {};
  oldSubjects.forEach((oldSub) => {
    const key = getSubjectMatchKey(oldSub);
    const matched = key ? nextByKey.get(key) : null;
    if (matched && oldSub.id && matched.id) {
      oldIdToNextId[oldSub.id] = matched.id;
    } else if (oldSub.id) {
      oldIdToNextId[oldSub.id] = oldSub.id;
    }
  });

  const remapLogs = (rawLogs) => {
    const out = {};
    Object.entries(rawLogs || {}).forEach(([dateIso, dayVal]) => {
      if (Array.isArray(dayVal)) {
        out[dateIso] = dayVal.map((entry) => {
          if (!entry || typeof entry !== 'object') return entry;
          const mappedId = entry.subjectId ? oldIdToNextId[entry.subjectId] || entry.subjectId : entry.subjectId;
          return mappedId === entry.subjectId ? entry : { ...entry, subjectId: mappedId };
        });
      } else if (dayVal && typeof dayVal === 'object') {
        const dayMap = {};
        Object.entries(dayVal).forEach(([k, entry]) => {
          if (!entry || typeof entry !== 'object') return;
          const mappedId = entry.subjectId ? oldIdToNextId[entry.subjectId] || entry.subjectId : entry.subjectId;
          dayMap[k] = mappedId === entry.subjectId ? entry : { ...entry, subjectId: mappedId };
        });
        out[dateIso] = dayMap;
      }
    });
    return out;
  };

  const nextBaselines = {};
  Object.entries(state.officialBaselines || {}).forEach(([oldKey, val]) => {
    const mapped = oldIdToNextId[oldKey] || oldKey;
    nextBaselines[mapped] = val;
  });

  const { holidays: nextHolidays, holidayRanges: nextHolidayRanges } =
    mergePackHolidaysAndRanges(pack, state.holidays || []);

  const nextSemStart = pack.semesterStart || state.profile?.semesterStart || '';
  const nextSemEnd = pack.semesterEnd || state.profile?.semesterEnd || '';
  const nextTimeSlots =
    Array.isArray(pack.timeSlots) && pack.timeSlots.length > 0
      ? pack.timeSlots
      : state.timeSlots || [];

  const next = {
    ...state,
    profile: {
      ...(state.profile || {}),
      semesterStart: nextSemStart,
      semesterEnd: nextSemEnd,
      trackingStartDate: nextSemStart || state.profile?.trackingStartDate || '',
    },
    subjects: nextSubjects,
    timeSlots: nextTimeSlots,
    timetable: pack.timetable || state.timetable || {},
    holidays: nextHolidays,
    holidayRanges: nextHolidayRanges,
    dayOverrides: pack.dayOverrides || state.dayOverrides || {},
    calendarEvents: Array.isArray(pack.calendarEvents)
      ? pack.calendarEvents
      : state.calendarEvents || [],
    logs: remapLogs(state.logs),
    officialBaselines: nextBaselines,
    subscribedPackId: pack.packId || state.subscribedPackId || null,
    subscribedPackVersion: Number(pack.version) || 1,
    hasCustomTimetableEdits: false,
    dismissedPackVersion: null,
  };
  delete next.semesterStart;
  delete next.semesterEnd;
  return next;
}

/**
 * Produce a compact read-only semester archive snapshot without mutating source state.
 */
export function buildSemesterArchive({
  subjects = [],
  logs = null,
  attendanceLogs = null,
  subjectStatsMap = null,
  semesterLabel = '',
  semesterStart = '',
  semesterEnd = '',
  odCountsAsPresent = true,
  archivedAt = null,
} = {}) {
  const sourceLogs = logs || attendanceLogs || {};
  const subjectById = new Map((Array.isArray(subjects) ? subjects : []).map((s) => [s.id, s]));

  // Aggregate logs per subject when subjectStatsMap isn't supplied
  const agg = new Map();
  (Array.isArray(subjects) ? subjects : []).forEach((s) => {
    agg.set(s.id, {
      attendedHours: Number(s.initialAttended) || 0,
      heldHours: Number(s.initialTotal) || 0,
    });
  });

  if (!subjectStatsMap) {
    Object.values(sourceLogs || {}).forEach((dayVal) => {
      const entries = Array.isArray(dayVal)
        ? dayVal
        : dayVal && typeof dayVal === 'object'
        ? Object.values(dayVal)
        : [];
      entries.forEach((entry) => {
        if (!entry || typeof entry !== 'object' || !entry.subjectId) return;
        const sub = subjectById.get(entry.subjectId);
        if (!sub) return;
        const status = String(entry.status || '').toLowerCase();
        if (status === 'cancelled' || status === 'scheduled' || !status) return;
        const weight = Math.max(
          1,
          Number(entry.customWeight ?? entry.weight ?? sub.weight) || 1
        );
        const rec = agg.get(sub.id) || { attendedHours: 0, heldHours: 0 };
        if (status === 'present' || (status === 'od' && odCountsAsPresent)) {
          rec.attendedHours += weight;
          rec.heldHours += weight;
        } else if (status === 'absent') {
          rec.heldHours += weight;
        } else if (status === 'od' && !odCountsAsPresent) {
          // OD neutral when not counted as present
        }
        agg.set(sub.id, rec);
      });
    });
  }

  let totalAttendedHours = 0;
  let totalHeldHours = 0;
  const subjectsSummary = (Array.isArray(subjects) ? subjects : []).map((sub) => {
    const stats = subjectStatsMap?.[sub.id];
    const rec = agg.get(sub.id) || { attendedHours: 0, heldHours: 0 };
    const attendedHours = stats ? Number(stats.attended) || 0 : rec.attendedHours;
    const heldHours = stats ? Number(stats.total) || 0 : rec.heldHours;
    const pct = heldHours > 0 ? Math.round((attendedHours / heldHours) * 1000) / 10 : null;
    totalAttendedHours += attendedHours;
    totalHeldHours += heldHours;
    return {
      code: sub.code || '',
      name: sub.name || '',
      type: sub.type || 'Lecture',
      attendedHours,
      heldHours,
      pct,
    };
  });

  const overallPct =
    totalHeldHours > 0 ? Math.round((totalAttendedHours / totalHeldHours) * 1000) / 10 : null;
  const cleanLabel =
    String(semesterLabel || '').trim() ||
    (semesterStart && semesterEnd ? `${semesterStart} to ${semesterEnd}` : 'Archived Semester');
  const archiveId = `arch_${semesterStart || 'term'}_${semesterEnd || 'end'}_${Date.now()}`;

  return {
    id: archiveId,
    semesterLabel: cleanLabel,
    semesterStart: semesterStart || '',
    semesterEnd: semesterEnd || '',
    archivedAt: archivedAt || `${getTodayIst()}T00:00:00+05:30`,
    overallPct,
    totalHeldHours,
    totalAttendedHours,
    subjectsSummary,
  };
}

/**
 * Roll over cleanly into the next semester pack:
 * - Saves read-only archive snapshot into `semesterArchives`.
 * - Replaces subjects/timetable/holidays/dates and clears logs & baselines.
 * - Preserves profile, theme, monogram toggle, Companion XP/moments, and push settings.
 */
export function rolloverToNextSemester(state, nextPack, archiveSnapshot = null) {
  if (!state || !nextPack) return state;

  const existingArchives = Array.isArray(state.semesterArchives) ? state.semesterArchives : [];
  const nextArchives = archiveSnapshot
    ? [archiveSnapshot, ...existingArchives.filter((a) => a?.id !== archiveSnapshot.id)]
    : existingArchives;

  const nextHolidays = Array.isArray(nextPack.holidays)
    ? nextPack.holidays
    : Array.isArray(nextPack.holidayRanges)
    ? nextPack.holidayRanges
    : [];
  const nextTimeSlots =
    Array.isArray(nextPack.timeSlots) && nextPack.timeSlots.length > 0
      ? nextPack.timeSlots
      : state.timeSlots || [];

  return {
    ...state,
    profile: {
      ...(state.profile || {}),
      branch: nextPack.branch
        ? nextPack.section
          ? `${nextPack.branch} (${nextPack.section})`
          : nextPack.branch
        : state.profile?.branch || '',
      semesterStart: nextPack.semesterStart || state.profile?.semesterStart || '',
      semesterEnd: nextPack.semesterEnd || state.profile?.semesterEnd || '',
      trackingStartDate: nextPack.semesterStart || state.profile?.trackingStartDate || '',
      onboardingCompleted: true,
    },
    studentProfile: {
      ...(state.studentProfile || {}),
      branch: nextPack.branch || state.studentProfile?.branch || '',
      year: nextPack.yearLabel || state.studentProfile?.year || '',
      college: nextPack.college || state.studentProfile?.college || '',
      section: nextPack.sectionOrBatch || nextPack.section || state.studentProfile?.section || '',
    },
    subjects: Array.isArray(nextPack.subjects) ? nextPack.subjects : [],
    timeSlots: nextTimeSlots,
    timetable: nextPack.timetable || { Mon: [], Tue: [], Wed: [], Thu: [], Fri: [], Sat: [] },
    holidays: nextHolidays,
    holidayRanges: Array.isArray(nextPack.holidayRanges) ? nextPack.holidayRanges : nextHolidays,
    dayOverrides: nextPack.dayOverrides || {},
    calendarEvents: Array.isArray(nextPack.calendarEvents) ? nextPack.calendarEvents : [],
    logs: {},
    officialBaselines: {},
    subscribedPackId: nextPack.packId || null,
    subscribedPackVersion: Number(nextPack.version) || 1,
    hasCustomTimetableEdits: false,
    dismissedPackVersion: null,
    semesterArchives: nextArchives,
  };
}
