export const DAYS_MON_SAT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Convert a Date object to local YYYY-MM-DD string without UTC shift.
 */
export function toLocalISO(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parse a YYYY-MM-DD string into a local Date at midnight.
 */
export function parseLocalISO(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

/**
 * Return a new YYYY-MM-DD string offset by deltaDays.
 */
export function addDays(isoStr, deltaDays) {
  const dt = parseLocalISO(isoStr);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalISO(dt);
}

/**
 * Get short day name ('Sun' | 'Mon' | ... | 'Sat') for an ISO date string.
 */
export function getDayShort(isoStr) {
  const dt = parseLocalISO(isoStr);
  return DAY_NAMES[dt.getDay()];
}

/**
 * Format an ISO date string nicely (e.g., "Thu, 10 Dec").
 */
export function formatPrettyDate(isoStr) {
  if (!isoStr) return '';
  const dt = parseLocalISO(isoStr);
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/**
 * Format month and year (e.g., "December 2026").
 */
export function formatMonthYear(year, monthIndex) {
  const dt = new Date(year, monthIndex, 1);
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

/**
 * Return array of ISO date strings from startIso to endIso inclusive.
 */
export function getDatesBetween(startIso, endIso, maxDays = 120) {
  const results = [];
  if (!startIso || !endIso || startIso > endIso) return results;
  let curr = startIso;
  let guard = 0;
  while (curr <= endIso && guard < maxDays) {
    results.push(curr);
    curr = addDays(curr, 1);
    guard += 1;
  }
  return results;
}
