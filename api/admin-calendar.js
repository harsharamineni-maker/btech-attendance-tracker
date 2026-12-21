/**
 * api/admin-calendar.js
 *
 * GET  /api/admin-calendar -> Read global campus academicCalendar config
 * POST /api/admin-calendar -> Validate & save global campus academicCalendar config
 *
 * Both methods require a valid Firebase Auth ID token belonging to the configured Admin UID or ADMIN_EMAILS.
 */
import {
  DEFAULT_ACADEMIC_CALENDAR,
  getAcademicCalendarDoc,
  isAdminClaims,
  isFirestoreAdminConfigured,
  normalizeAcademicCalendar,
  setAcademicCalendarDoc,
  verifyFirebaseIdToken,
} from './_firestoreAdmin.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed. Use GET or POST.' });
  }

  const authHeader = String(req.headers?.authorization || req.headers?.Authorization || '').trim();
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ ok: false, error: 'Missing Authorization Bearer token.' });
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return res.status(401).json({ ok: false, error: 'Empty Authorization Bearer token.' });
  }

  const verifyFn =
    typeof req._verifyTokenImpl === 'function' ? req._verifyTokenImpl : verifyFirebaseIdToken;
  const authRes = await verifyFn(idToken);
  if (!authRes?.ok || !authRes?.claims?.uid) {
    return res.status(401).json({ ok: false, error: 'Invalid or expired Firebase ID token.' });
  }

  if (!isAdminClaims(authRes.claims)) {
    return res.status(403).json({ ok: false, error: 'Forbidden: admin privileges required.' });
  }

  const getFn =
    typeof req._getCalendarImpl === 'function' ? req._getCalendarImpl : getAcademicCalendarDoc;
  const setFn =
    typeof req._setCalendarImpl === 'function' ? req._setCalendarImpl : setAcademicCalendarDoc;
  const usingMocks =
    typeof req._getCalendarImpl === 'function' || typeof req._setCalendarImpl === 'function';

  if (req.method === 'GET') {
    if (!usingMocks && !isFirestoreAdminConfigured()) {
      return res.status(200).json({
        ok: false,
        reason: 'missing_service_account',
        calendar: normalizeAcademicCalendar(DEFAULT_ACADEMIC_CALENDAR),
      });
    }
    const readRes = await getFn();
    return res.status(200).json({
      ok: Boolean(readRes?.ok),
      ...(readRes?.reason ? { reason: readRes.reason } : {}),
      calendar: normalizeAcademicCalendar(readRes?.calendar || DEFAULT_ACADEMIC_CALENDAR),
    });
  }

  // POST: validate & persist
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const source = body.calendar && typeof body.calendar === 'object' ? body.calendar : body;
  const normalized = normalizeAcademicCalendar(source);

  if (
    normalized.semesterStartDate &&
    normalized.semesterEndDate &&
    normalized.semesterEndDate < normalized.semesterStartDate
  ) {
    return res.status(400).json({
      ok: false,
      error: 'semesterEndDate cannot be earlier than semesterStartDate.',
    });
  }

  if (!usingMocks && !isFirestoreAdminConfigured()) {
    return res.status(200).json({
      ok: false,
      reason: 'missing_service_account',
      calendar: normalized,
    });
  }

  const writeRes = await setFn(normalized);
  return res.status(200).json({
    ok: Boolean(writeRes?.ok),
    ...(writeRes?.reason ? { reason: writeRes.reason } : {}),
    calendar: normalizeAcademicCalendar(writeRes?.calendar || normalized),
  });
}
