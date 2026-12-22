export const DAYS_MON_SAT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Format a local Date object into "YYYY-MM-DD" without UTC conversion.
 */
export function formatLocalDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parse a "YYYY-MM-DD" string into a local Date at midnight (never UTC).
 */
export function parseLocalDate(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return new Date();
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

/**
 * Return today's local calendar date as "YYYY-MM-DD".
 */
export function getTodayLocal() {
  return formatLocalDate(new Date());
}

/**
 * Return today's calendar date strictly in Asia/Kolkata (IST) as "YYYY-MM-DD".
 */
export function getTodayIst(date = new Date()) {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const out = fmt.format(date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(out)) return out;
  } catch {
    // Fallback below if Intl timeZone unavailable
  }
  const istMs = date.getTime() + 5.5 * 3600000;
  const d = new Date(istMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
}

/**
 * Return current date & clock minutes strictly in Asia/Kolkata (IST).
 * Accepts an optional Date / timestamp for deterministic testing.
 */
export function getNowIstParts(now = new Date()) {
  const dt = now instanceof Date ? now : new Date(now);
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(dt);
    const get = (type) => parts.find((p) => p.type === type)?.value || '';
    const year = get('year');
    const month = get('month');
    const day = get('day');
    let hour = parseInt(get('hour'), 10);
    if (hour === 24) hour = 0;
    const minute = parseInt(get('minute'), 10);
    if (/^\d{4}$/.test(year) && /^\d{2}$/.test(month) && /^\d{2}$/.test(day) && Number.isFinite(hour) && Number.isFinite(minute)) {
      return {
        dateStr: `${year}-${month}-${day}`,
        hour,
        minute,
        minutesFromMidnight: hour * 60 + minute,
      };
    }
  } catch {
    // Fallback below if Intl formatToParts unavailable
  }
  const istMs = dt.getTime() + 5.5 * 3600000;
  const d = new Date(istMs);
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  return {
    dateStr: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
      d.getUTCDate()
    ).padStart(2, '0')}`,
    hour,
    minute,
    minutesFromMidnight: hour * 60 + minute,
  };
}

/**
 * Compact human-readable countdown (e.g., 14 -> "14m", 74 -> "1h 14m", 60 -> "1h").
 */
export function formatMinutesCountdown(totalMinutes) {
  const m = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h}h` : `${h}h ${rem}m`;
}

/**
 * Iterate day-by-day from startIso to endIso (inclusive) using local dates.
 */
export function eachDateInRange(startIso, endIso, maxDays = 450) {
  const results = [];
  if (!startIso || !endIso || startIso > endIso) return results;
  const d = parseLocalDate(startIso);
  let guard = 0;
  while (guard < maxDays) {
    const iso = formatLocalDate(d);
    if (iso > endIso) break;
    results.push(iso);
    d.setDate(d.getDate() + 1);
    guard += 1;
  }
  return results;
}

// Backwards-compatible aliases
export const toLocalISO = formatLocalDate;
export const parseLocalISO = parseLocalDate;
export const getDatesBetween = eachDateInRange;

/**
 * Return a new YYYY-MM-DD string offset by deltaDays in local time.
 */
export function addDays(isoStr, deltaDays) {
  const dt = parseLocalDate(isoStr);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalDate(dt);
}

/**
 * Whole calendar day difference (toIso - fromIso) safe across DST.
 */
export function diffDaysLocal(fromIso, toIso) {
  const a = parseLocalDate(fromIso);
  const b = parseLocalDate(toIso);
  a.setHours(12, 0, 0, 0);
  b.setHours(12, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/**
 * Get short day name ('Sun' | 'Mon' | ... | 'Sat') for a local ISO date string.
 */
export function getDayShort(isoStr) {
  const dt = parseLocalDate(isoStr);
  return DAY_NAMES[dt.getDay()];
}

/**
 * Format an ISO date string nicely (e.g., "Thu, 10 Dec").
 */
export function formatPrettyDate(isoStr, includeYear = false) {
  if (!isoStr) return '';
  const dt = parseLocalDate(isoStr);
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}

/**
 * Format month and year (e.g., "January 2027").
 */
export function formatMonthYear(year, monthIndex) {
  const dt = new Date(year, monthIndex, 1);
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

/**
 * Check if isoStr falls within [semesterStart, semesterEnd] inclusive.
 */
export function isWithinSemester(isoStr, profile = {}) {
  if (!isoStr) return false;
  if (profile.semesterStart && isoStr < profile.semesterStart) return false;
  if (profile.semesterEnd && isoStr > profile.semesterEnd) return false;
  return true;
}

/**
 * Find matching holiday object if isoStr falls inside any { startDate, endDate }.
 */
export function getHolidayForDate(isoStr, holidays = []) {
  if (!isoStr || !Array.isArray(holidays)) return null;
  return (
    holidays.find((h) => {
      if (!h?.startDate) return false;
      const end = h.endDate || h.startDate;
      return isoStr >= h.startDate && isoStr <= end;
    }) || null
  );
}
