import { calculateAttendanceStreak, getSubjectWiseSummary } from './attendanceMath';
import { formatLocalDate, formatPrettyDate, getTodayLocal } from './dateUtils';
import { getBondLevelInfo } from '../data/mascotBondData';
import { getBatchOptionsForBranch, VNIT_S2027_BRANCHES } from '../data/vnitS2027Preset';
import { normalizeLogsWithMetadata } from './firestoreSync';

const VNIT_BRANCH_CODE_SET = new Set(VNIT_S2027_BRANCHES.map((b) => b.code));

const VNIT_SHORT_NAMES = {
  CSE: 'Computer Science',
  ECE: 'Electronics & Comm.',
  EEE: 'Electrical & Electronics',
  MEC: 'Mechanical Engg.',
  CIV: 'Civil Engg.',
  CME: 'Chemical Engg.',
  MIN: 'Mining Engg.',
  MME: 'Metallurgical & Mat.',
  MTC: 'Math & Computing',
  AID: 'CSE (AI & DS)',
  VDT: 'VLSI Design & Tech',
  BPT: 'Bioprocess Tech',
  EGP: 'Engg. Physics',
};

export function parseLastUpdatedMs(val) {
  if (!val) return 0;
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  const parsed = Date.parse(val);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function formatLastUpdated(ms) {
  if (!ms) return 'Never';
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function normalizeYear(rawYear) {
  const txt = String(rawYear || '').trim();
  if (!txt) return 'Profile Pending';
  if (/1st|first|\bsem\s*[12]\b|\byear\s*1\b/i.test(txt)) return '1st Year';
  if (/2nd|second|\bsem\s*[34]\b|\byear\s*2\b/i.test(txt)) return '2nd Year';
  if (/3rd|third|\bsem\s*[56]\b|\byear\s*3\b/i.test(txt)) return '3rd Year';
  if (/4th|fourth|final|\bsem\s*[78]\b|\byear\s*4\b/i.test(txt)) return '4th Year';
  return txt;
}

export function normalizeVnitBranchCode(rawBranch) {
  const txt = String(rawBranch || '').trim();
  if (!txt) return 'Other / Unassigned';
  const upper = txt.toUpperCase();

  // Direct prefix or parenthesized token match like "CSE (R1)" or "CSE"
  const directToken = upper.match(/^([A-Z]{3})\b/);
  if (directToken && VNIT_BRANCH_CODE_SET.has(directToken[1])) {
    return directToken[1];
  }
  for (const code of VNIT_BRANCH_CODE_SET) {
    if (new RegExp(`\\b${code}\\b`, 'i').test(txt)) return code;
  }

  if (/artificial\s*intelligence|ai\s*&\s*ds|\baids\b/i.test(txt)) return 'AID';
  if (/vlsi/i.test(txt)) return 'VDT';
  if (/bioprocess|\bbpt\b/i.test(txt)) return 'BPT';
  if (/math.*comput/i.test(txt)) return 'MTC';
  if (/eng.*phys|physics/i.test(txt)) return 'EGP';
  if (/computer\s*science/i.test(txt)) return 'CSE';
  if (/electronics\s*(?:&|and)?\s*comm/i.test(txt)) return 'ECE';
  if (/electrical/i.test(txt)) return 'EEE';
  if (/mechanical/i.test(txt)) return 'MEC';
  if (/civil/i.test(txt)) return 'CIV';
  if (/chemical/i.test(txt)) return 'CME';
  if (/mining/i.test(txt)) return 'MIN';
  if (/metallurg/i.test(txt)) return 'MME';

  return 'Other / Unassigned';
}

function extractSectionFromBranch(rawBranch) {
  const m = String(rawBranch || '').match(/\(([A-Z]\d?)\)/);
  return m ? m[1] : '';
}

function resolveLastActiveDate(logs = {}, mascotBond = {}, lastUpdatedMs = 0) {
  const candidates = [];
  if (typeof mascotBond?.lastLoggedDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(mascotBond.lastLoggedDay)) {
    candidates.push(mascotBond.lastLoggedDay);
  }
  if (logs && typeof logs === 'object') {
    Object.entries(logs).forEach(([dateIso, entries]) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateIso) && Array.isArray(entries) && entries.length > 0) {
        candidates.push(dateIso);
      }
    });
  }
  if (lastUpdatedMs > 0) {
    candidates.push(formatLocalDate(new Date(lastUpdatedMs)));
  }
  if (candidates.length === 0) return null;
  candidates.sort();
  return candidates[candidates.length - 1];
}

export function formatLastActiveLabel(lastActiveDate, lastUpdatedMs, todayIso = getTodayLocal()) {
  if (!lastActiveDate && !lastUpdatedMs) return 'Never';
  if (lastActiveDate === todayIso) return 'Today';
  if (lastActiveDate) return formatPrettyDate(lastActiveDate);
  return formatLastUpdated(lastUpdatedMs);
}

/**
 * Pure normalizer for any Firestore users/{uid} document snapshot or plain object.
 * Strictly evaluates subject-wise 75% eligibility per component.
 */
export function normalizeStudentRecord(docOrObj, todayIso = getTodayLocal()) {
  const isSnap = typeof docOrObj?.data === 'function';
  const raw = isSnap ? docOrObj.data() || {} : docOrObj || {};
  const uid = (isSnap ? docOrObj.id : raw.uid || raw.id) || '';

  const profile = raw.profile && typeof raw.profile === 'object' ? raw.profile : {};
  const sp =
    raw.studentProfile && typeof raw.studentProfile === 'object' ? raw.studentProfile : {};
  const mascotBond =
    raw.mascotBond && typeof raw.mascotBond === 'object' ? raw.mascotBond : {};

  const subjects = Array.isArray(raw.subjects) ? raw.subjects.filter(Boolean) : [];
  const logs = normalizeLogsWithMetadata(raw.logs).logs;
  const timetable = raw.timetable && typeof raw.timetable === 'object' ? raw.timetable : {};
  const holidays = Array.isArray(raw.holidays) ? raw.holidays : [];
  const holidayRanges = Array.isArray(raw.holidayRanges) ? raw.holidayRanges : [];
  const dayOverrides =
    raw.dayOverrides && typeof raw.dayOverrides === 'object' ? raw.dayOverrides : {};

  const summary = getSubjectWiseSummary(
    subjects,
    logs,
    profile,
    {},
    timetable,
    holidays,
    todayIso,
    dayOverrides,
    raw.officialBaselines && typeof raw.officialBaselines === 'object' ? raw.officialBaselines : {},
    holidayRanges
  );

  const targetPct = Number(profile.targetPercentage) || 75;
  const name =
    String(raw.displayName || sp.name || profile.studentName || raw.email || '').trim() ||
    'Unnamed Student';
  const email = String(raw.email || '').trim() || '—';
  const photoURL = String(raw.photoURL || '').trim();

  const rawCollege = String(sp.college || profile.college || '').trim();
  const isVnit = Boolean(sp.isVnitS2027 === true || /vnit|visvesvaraya/i.test(rawCollege));
  const college = isVnit
    ? 'VNIT Nagpur'
    : rawCollege || 'Unassigned / Profile Pending';

  const rawBranch = String(sp.branch || profile.branch || '').trim();
  const branchCode = isVnit
    ? normalizeVnitBranchCode(rawBranch)
    : rawBranch || 'Unassigned / Legacy';
  const branchDisplay = isVnit
    ? branchCode === 'Other / Unassigned'
      ? rawBranch || 'Profile Pending'
      : branchCode
    : rawBranch || 'Profile Pending';

  const year = normalizeYear(sp.year || profile.year || '');
  const batchNum =
    sp.batch !== undefined && sp.batch !== null && sp.batch !== ''
      ? Math.max(1, Number(sp.batch) || 1)
      : null;

  let section = String(sp.section || extractSectionFromBranch(rawBranch) || '').trim();
  if (!section && isVnit && branchCode !== 'Other / Unassigned' && batchNum) {
    const matchedOpt = getBatchOptionsForBranch(branchCode).find((o) => o.batch === batchNum);
    if (matchedOpt?.section) section = matchedOpt.section;
  }

  const lastUpdatedMs = parseLastUpdatedMs(raw.lastUpdated);
  const lastActiveDate = resolveLastActiveDate(logs, mascotBond, lastUpdatedMs);
  const bondXp = Math.max(0, Math.round(Number(mascotBond.xp) || 0));
  const bondInfo = getBondLevelInfo(bondXp);
  const streak = Math.max(
    Math.max(0, Number(mascotBond.streak) || 0),
    calculateAttendanceStreak(logs, todayIso)
  );

  const totalSubjects = subjects.length;
  const atRiskSubjects = (summary.dangerSubjects || []).map(({ subject, stats }) => ({
    subject,
    stats,
  }));
  const atRiskCount = atRiskSubjects.length;
  const lowestSubjectPct = summary.lowestSubject?.stats?.percentage ?? null;
  const lowestSubjectCode = summary.lowestSubject?.subject?.code || null;
  const lowestSubjectName = summary.lowestSubject?.subject?.name || null;
  const lowestSubjectType = summary.lowestSubject?.subject?.type || null;

  let status = 'no_logs';
  if (atRiskCount > 0) {
    status = 'danger';
  } else if (totalSubjects > 0 && summary.trackedCount > 0) {
    status = 'safe';
  }

  return {
    uid,
    name,
    email,
    photoURL,
    college,
    rawCollege,
    isVnit,
    branch: branchDisplay,
    branchCode,
    rawBranch,
    year,
    section,
    batch: batchNum,
    isVnitS2027: Boolean(sp.isVnitS2027),
    isLegacyProfile: !sp.completed,
    targetPct,
    lastUpdatedMs,
    lastActiveDate,
    isActiveToday: Boolean(lastActiveDate && lastActiveDate === todayIso),
    presence: raw.presence && typeof raw.presence === 'object' ? raw.presence : null,
    bondLevel: bondInfo.level,
    bondLevelTitle: bondInfo.title,
    bondXp,
    streak,
    totalSubjects,
    trackedCount: summary.trackedCount,
    safeCount: summary.safeCount,
    atRiskSubjects,
    atRiskCount,
    dangerCount: atRiskCount,
    lowestSubjectPct,
    lowestPct: lowestSubjectPct,
    lowestSubjectCode,
    lowestCode: lowestSubjectCode,
    lowestSubjectName,
    lowestSubjectType,
    lowestStatus: summary.lowestSubject?.stats?.status || 'unlogged',
    status,
    subjects,
    subjectList: summary.subjectEntries || [],
    summary,
    isDemoStudent: Boolean(raw.isDemoStudent),
  };
}

/**
 * Aggregate metrics across all 13 official VNIT branches (+ Other / Unassigned if present).
 */
export function buildVnitBranchSummary(students = [], todayIso = getTodayLocal()) {
  const vnitStudents = (Array.isArray(students) ? students : []).filter((s) => s.isVnit);
  const byBranch = new Map();

  VNIT_S2027_BRANCHES.forEach((b) => {
    byBranch.set(b.code, {
      branchCode: b.code,
      branchName: b.fullName,
      shortName: VNIT_SHORT_NAMES[b.code] || b.fullName,
      sections: b.sections,
      batchCount: b.batchCount,
      studentCount: 0,
      atRiskStudentCount: 0,
      activeTodayCount: 0,
      safeStudentCount: 0,
      noLogsCount: 0,
    });
  });

  vnitStudents.forEach((st) => {
    const key = byBranch.has(st.branchCode) ? st.branchCode : 'Other / Unassigned';
    if (!byBranch.has(key)) {
      byBranch.set(key, {
        branchCode: 'Other / Unassigned',
        branchName: 'Other / Profile Pending',
        shortName: 'Unassigned',
        sections: [],
        batchCount: 0,
        studentCount: 0,
        atRiskStudentCount: 0,
        activeTodayCount: 0,
        safeStudentCount: 0,
        noLogsCount: 0,
      });
    }
    const bucket = byBranch.get(key);
    bucket.studentCount += 1;
    if (st.atRiskCount > 0) bucket.atRiskStudentCount += 1;
    else if (st.status === 'safe') bucket.safeStudentCount += 1;
    else bucket.noLogsCount += 1;
    if (st.lastActiveDate === todayIso || st.isActiveToday) {
      bucket.activeTodayCount += 1;
    }
  });

  return [...byBranch.values()];
}

function escapeCsvCell(val) {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Build CSV text and trigger download when running in the browser.
 */
export function exportStudentsToCsv(students = [], filename = '') {
  const headers = [
    'Name',
    'Email',
    'College',
    'Year',
    'Branch',
    'Section',
    'Batch',
    'Subjects Under 75%',
    'Lowest Subject',
    'Last Active',
    'Streak',
  ];

  const rows = (Array.isArray(students) ? students : []).map((st) => {
    const lowestLabel =
      st.lowestSubjectPct !== null
        ? `${st.lowestSubjectCode ? `${st.lowestSubjectCode} ` : ''}(${st.lowestSubjectPct.toFixed(1)}%)`
        : '—';
    return [
      st.name,
      st.email,
      st.college,
      st.year,
      st.branch,
      st.section || '—',
      st.batch ? `Batch ${st.batch}` : '—',
      st.atRiskCount,
      lowestLabel,
      st.lastActiveDate || (st.lastUpdatedMs ? formatLastUpdated(st.lastUpdatedMs) : 'Never'),
      `${st.streak || 0}d`,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csvContent = [headers.map(escapeCsvCell).join(','), ...rows].join('\n');

  if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const safeName = filename || `bunkly-students-${getTodayLocal()}.csv`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.click();
    URL.revokeObjectURL(url);
  }

  return csvContent;
}
