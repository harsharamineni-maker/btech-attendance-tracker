/**
 * src/utils/subjectMatcher.js
 *
 * 4-Signal Timetable Date-Pattern Subject Matcher:
 *   1. Filename & Header Match (course code, subject title/acronym, L/P/T component cue)
 *   2. Timetable Weekday Overlap (local Mon-Sat extracted dates vs. scheduled days)
 *   3. Held-Count Proximity (sheet held count vs. logged/expected classes up to asOfDate)
 *   4. Skip auto-guess when totals-only sheet has no subject text and no dates
 */
import { getDayShort, getTodayLocal } from './dateUtils.js';

const COMPONENT_CUE_PATTERNS = {
  Lab: /\b(lab|labs|practical|practicals|prac|workshop)\b/i,
  Tutorial: /\b(tut|tuts|tutorial|tutorials)\b/i,
  Lecture: /\b(lec|lecture|lectures|theory)\b/i,
};

function normalizeTokenText(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildAcronym(name) {
  const cleaned = String(name || '')
    .replace(/\((lab|labs|practical|practicals|tut|tutorial|tutorials|lec|lecture|lectures)\)/gi, ' ')
    .replace(/[^A-Za-z0-9\s\-&/]+/g, ' ');
  return cleaned
    .split(/[\s\-&/]+/)
    .filter((w) => w.length >= 2 && !['OF', 'AND', 'THE', 'IN', 'TO', 'FOR'].includes(w.toUpperCase()))
    .map((w) => w[0].toUpperCase())
    .join('');
}

function detectComponentCue(text) {
  if (!text) return null;
  if (COMPONENT_CUE_PATTERNS.Lab.test(text)) return 'Lab';
  if (COMPONENT_CUE_PATTERNS.Tutorial.test(text)) return 'Tutorial';
  if (COMPONENT_CUE_PATTERNS.Lecture.test(text)) return 'Lecture';
  return null;
}

function getScheduledWeekdaysBySubject(timetable = {}) {
  const map = new Map();
  Object.entries(timetable || {}).forEach(([day, entries]) => {
    if (!Array.isArray(entries)) return;
    entries.forEach((entry) => {
      if (!entry?.subjectId) return;
      if (!map.has(entry.subjectId)) map.set(entry.subjectId, new Set());
      map.get(entry.subjectId).add(day);
    });
  });
  return map;
}

function getLoggedHeldBySubject(logs = {}, asOfDate = null) {
  const counts = new Map();
  Object.entries(logs || {}).forEach(([dateKey, dayLogs]) => {
    if (asOfDate && dateKey > asOfDate) return;
    if (!Array.isArray(dayLogs)) return;
    dayLogs.forEach((l) => {
      if (!l?.subjectId) return;
      if (l.status === 'present' || l.status === 'absent' || l.status === 'od') {
        const w = Math.max(1, Number(l.weight) || 1);
        counts.set(l.subjectId, (counts.get(l.subjectId) || 0) + w);
      }
    });
  });
  return counts;
}

/**
 * Rank all candidate subjects for a parsed professor sheet.
 * Returns { candidates: [{ subject, score, reasons, primaryReason }], shouldAutoSelect }.
 */
export function rankCandidateSubjects({
  fileName = '',
  detectedSubjectText = '',
  detectedSubjectHints = '',
  extractedDates = [],
  held = null,
  asOfDate = getTodayLocal(),
  subjects = [],
  timetable = {},
  logs = {},
} = {}) {
  if (!Array.isArray(subjects) || subjects.length === 0) {
    return { candidates: [], shouldAutoSelect: false };
  }

  const combinedText = [fileName, detectedSubjectText, detectedSubjectHints]
    .filter(Boolean)
    .join(' ');
  const normText = normalizeTokenText(combinedText);
  const compactText = normText.replace(/\s+/g, '');
  const componentCue = detectComponentCue(combinedText);

  const validDates = Array.isArray(extractedDates)
    ? extractedDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d)))
    : [];
  const extractedWeekdays = [...new Set(validDates.map((d) => getDayShort(d)).filter(Boolean))];
  const weekdayCounts = new Map();
  validDates.forEach((d) => {
    const wd = getDayShort(d);
    if (wd) weekdayCounts.set(wd, (weekdayCounts.get(wd) || 0) + 1);
  });

  const hasTextSignal = normText.length >= 2 && !/^IMG\s*\d+$|^DOCUMENT$|^SHEET$|^ATTENDANCE$/.test(normText);
  const hasDateSignal = validDates.length > 0;
  const hasHeldSignal = Number.isFinite(Number(held)) && Number(held) > 0;

  const schedDaysMap = getScheduledWeekdaysBySubject(timetable);
  const loggedHeldMap = getLoggedHeldBySubject(logs, asOfDate);

  const scored = subjects.map((subject) => {
    let score = 0;
    const reasons = [];
    const normCode = normalizeTokenText(subject.code).replace(/\s+/g, '');
    const normName = normalizeTokenText(subject.name);
    const acronym = buildAcronym(subject.name);
    const subType = subject.type || 'Lecture';
    const schedDays = schedDaysMap.get(subject.id) || new Set();

    // Signal 1: Course code / title / acronym / component cue match
    if (normCode.length >= 4 && compactText.includes(normCode)) {
      score += 65;
      reasons.push(`Matched course code ${subject.code}`);
    } else if (normCode.length >= 3 && new RegExp(`\\b${escapeRegExp(normCode)}\\b`).test(normText)) {
      score += 55;
      reasons.push(`Matched course code ${subject.code}`);
    }

    if (normName.length >= 4) {
      if (normText.includes(normName)) {
        score += 45;
        reasons.push(`Matched title "${subject.name}"`);
      } else {
        const words = normName.split(' ').filter((w) => w.length >= 3);
        const hits = words.filter((w) => new RegExp(`\\b${escapeRegExp(w)}\\b`).test(normText));
        if (hits.length > 0) {
          score += Math.min(35, hits.length * 14);
          reasons.push(`Matched keyword "${hits[0]}"`);
        }
      }
    }

    if (acronym.length >= 2 && acronym.length <= 5 && new RegExp(`\\b${escapeRegExp(acronym)}\\b`).test(normText)) {
      score += 24;
      reasons.push(`Matched acronym ${acronym}`);
    }

    if (componentCue) {
      if (subType === componentCue) {
        score += 18;
        reasons.push(`Matched ${componentCue} component`);
      } else {
        score -= 10;
      }
    }

    // Signal 2: Timetable Weekday Overlap (decisive for unlabeled PDFs)
    if (hasDateSignal && schedDays.size > 0) {
      let matchedDateEntries = 0;
      const matchedDays = [];
      weekdayCounts.forEach((cnt, wd) => {
        if (schedDays.has(wd)) {
          matchedDateEntries += cnt;
          matchedDays.push(wd);
        }
      });

      const overlapRatio = matchedDateEntries / validDates.length;
      const coverageRatio = matchedDays.length / schedDays.size;
      const mismatchCount = validDates.length - matchedDateEntries;

      if (matchedDays.length > 0) {
        const weekdayScore = Math.round(overlapRatio * 50 + coverageRatio * 18 - mismatchCount * 2);
        score += weekdayScore;
        reasons.push(`Matched ${matchedDays.join('/')} timetable dates`);
      } else {
        score -= 15;
      }
    }

    // Signal 3: Held-count proximity tie-breaker
    if (hasHeldSignal) {
      const sheetHeld = Number(held);
      const loggedHeld =
        (Number(subject.initialTotal) || 0) + (loggedHeldMap.get(subject.id) || 0);
      if (loggedHeld > 0) {
        const diff = Math.abs(sheetHeld - loggedHeld);
        if (diff === 0) {
          score += 12;
          reasons.push('Exact held-count match');
        } else if (diff <= 2) {
          score += 8;
        } else if (diff <= 5) {
          score += 3;
        }
      }
    }

    return {
      subject,
      score,
      reasons,
      primaryReason: reasons[0] || '',
      extractedWeekdays,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const top = scored[0];
  // Do NOT auto-guess on totals-only sheets with zero meaningful text and zero dates
  const shouldAutoSelect = Boolean(
    top &&
      (hasTextSignal || hasDateSignal) &&
      top.score >= 16 &&
      top.reasons.length > 0
  );

  return {
    candidates: scored,
    shouldAutoSelect,
  };
}
