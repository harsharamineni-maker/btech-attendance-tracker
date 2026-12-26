/**
 * api/admin-impersonate.js
 *
 * POST /api/admin-impersonate
 * Body: { uid: string }
 *
 * Admin-only debug endpoint that mints a short-lived (30m) Firebase Custom Token
 * for an existing `users/{uid}` document using zero-dependency `node:crypto` RS256.
 * Rejects non-admins (403), missing/invalid UIDs (400), and nonexistent users (404).
 */
import {
  createFirebaseCustomToken,
  getUserDoc,
  isAdminClaims,
  isFirestoreAdminConfigured,
  verifyFirebaseIdToken,
} from './_firestoreAdmin.js';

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

  const getUserFn = typeof req._getUserImpl === 'function' ? req._getUserImpl : getUserDoc;
  const createTokenFn =
    typeof req._createCustomTokenImpl === 'function'
      ? req._createCustomTokenImpl
      : createFirebaseCustomToken;
  const usingMocks =
    typeof req._getUserImpl === 'function' || typeof req._createCustomTokenImpl === 'function';

  if (!usingMocks && !isFirestoreAdminConfigured()) {
    return res.status(200).json({
      ok: false,
      reason: 'missing_service_account',
      error: 'Server Firestore Admin credentials (FIREBASE_SERVICE_ACCOUNT_JSON) are not configured.',
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const targetUid = String(body.uid || '').trim();
  if (!targetUid || targetUid.length > 128) {
    return res.status(400).json({ ok: false, error: 'Provide a valid student UID (1–128 characters).' });
  }

  const userRes = await getUserFn(targetUid);
  if (!userRes?.ok) {
    return res.status(502).json({
      ok: false,
      error: userRes?.error || 'Could not verify target student document in Firestore.',
    });
  }
  if (!userRes.doc) {
    return res.status(404).json({
      ok: false,
      error: `No student document found for UID "${targetUid}".`,
    });
  }

  const tokenRes = createTokenFn(targetUid);
  if (!tokenRes?.ok || !tokenRes?.customToken) {
    return res.status(500).json({
      ok: false,
      reason: tokenRes?.reason || 'token_sign_failed',
      error: 'Failed to create Firebase custom token.',
    });
  }

  return res.status(200).json({
    ok: true,
    targetUid,
    customToken: tokenRes.customToken,
  });
}
