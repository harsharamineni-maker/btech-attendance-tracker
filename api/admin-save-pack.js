/**
 * api/admin-save-pack.js
 *
 * POST /api/admin-save-pack
 * Body: { packId: string, pack: object }
 *
 * Admin-only endpoint that validates and writes `timetablePacks/{packId}` via
 * Firestore Admin REST (bypassing client Firestore Security Rules restrictions),
 * preserves `createdAt`, and auto-increments `version`:
 *   nextVersion = Math.max((Number(existing?.version) || 0) + 1, Number(pack.version) || 1)
 */
import {
  getTimetablePackDoc,
  isAdminClaims,
  isFirestoreAdminConfigured,
  setTimetablePackDoc,
  verifyFirebaseIdToken,
} from './_firestoreAdmin.js';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validatePackPayload(packId, pack) {
  const cleanId = String(packId || '').trim();
  if (!cleanId) {
    return { ok: false, error: 'Missing required field "packId".' };
  }
  if (cleanId.length > 128 || cleanId.includes('/')) {
    return { ok: false, error: 'Invalid "packId" (must be 1–128 chars with no "/").' };
  }
  if (!pack || typeof pack !== 'object' || Array.isArray(pack)) {
    return { ok: false, error: 'Missing or invalid "pack" object.' };
  }
  if (!Array.isArray(pack.subjects)) {
    return { ok: false, error: 'Pack must include a "subjects" array.' };
  }
  if (!Array.isArray(pack.timeSlots)) {
    return { ok: false, error: 'Pack must include a "timeSlots" array.' };
  }
  if (!pack.timetable || typeof pack.timetable !== 'object' || Array.isArray(pack.timetable)) {
    return { ok: false, error: 'Pack must include a "timetable" object.' };
  }

  const semStart = pack.semesterStart !== undefined && pack.semesterStart !== null
    ? String(pack.semesterStart).trim()
    : '';
  const semEnd = pack.semesterEnd !== undefined && pack.semesterEnd !== null
    ? String(pack.semesterEnd).trim()
    : '';

  if (semStart && !ISO_DATE_RE.test(semStart)) {
    return { ok: false, error: 'Invalid "semesterStart": expected YYYY-MM-DD.' };
  }
  if (semEnd && !ISO_DATE_RE.test(semEnd)) {
    return { ok: false, error: 'Invalid "semesterEnd": expected YYYY-MM-DD.' };
  }
  if (semStart && semEnd && semEnd < semStart) {
    return { ok: false, error: 'Invalid semester dates: "semesterEnd" cannot be before "semesterStart".' };
  }

  return { ok: true, cleanId, semStart, semEnd };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed. Use POST.' });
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

  const getPackFn = typeof req._getPackImpl === 'function' ? req._getPackImpl : getTimetablePackDoc;
  const setPackFn = typeof req._setPackImpl === 'function' ? req._setPackImpl : setTimetablePackDoc;
  const usingMocks =
    typeof req._getPackImpl === 'function' || typeof req._setPackImpl === 'function';

  if (!usingMocks && !isFirestoreAdminConfigured()) {
    return res.status(200).json({
      ok: false,
      reason: 'missing_service_account',
      error: 'Server Firestore Admin credentials (FIREBASE_SERVICE_ACCOUNT_JSON) are not configured.',
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
    }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ ok: false, error: 'Request body must be a JSON object.' });
  }

  const { packId, pack } = body;
  const validation = validatePackPayload(packId, pack);
  if (!validation.ok) {
    return res.status(400).json({ ok: false, error: validation.error });
  }

  const cleanId = validation.cleanId;
  const existingRes = await getPackFn(cleanId);
  if (!existingRes?.ok) {
    return res.status(502).json({
      ok: false,
      error: existingRes?.error || `Could not read existing timetable pack "${cleanId}".`,
    });
  }
  const existing = existingRes.doc || null;

  const nextVersion = Math.max(
    (Number(existing?.version) || 0) + 1,
    Number(pack.version) || 1
  );
  const nowIso = new Date().toISOString();

  const payload = {
    ...pack,
    packId: cleanId,
    version: nextVersion,
    active: pack.active !== false,
    ...(pack.createdAt
      ? { createdAt: pack.createdAt }
      : existing?.createdAt
      ? { createdAt: existing.createdAt }
      : { createdAt: nowIso }),
    updatedAt: nowIso,
    updatedBy: authRes.claims.uid || pack.updatedBy || 'admin',
  };
  delete payload.id;

  const saveRes = await setPackFn(cleanId, payload);
  if (!saveRes?.ok) {
    return res.status(502).json({
      ok: false,
      error: saveRes?.error || `Could not save timetable pack "${cleanId}".`,
    });
  }

  return res.status(200).json({
    ok: true,
    packId: cleanId,
    version: nextVersion,
    doc: saveRes.doc || payload,
  });
}
