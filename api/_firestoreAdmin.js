/**
 * api/_firestoreAdmin.js
 *
 * Zero-dependency Firestore REST helper signed with Node's built-in `node:crypto`
 * using FIREBASE_SERVICE_ACCOUNT_JSON. Avoids bundling heavy firebase-admin on Vercel.
 */
import crypto from 'node:crypto';

const COLLECTION = 'pushSubscriptions';
let cachedToken = { token: '', expiresAt: 0 };

function parseServiceAccount() {
  const raw = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw || raw === 'undefined') return null;
  try {
    const cleaned = raw.replace(/^["']|["']$/g, '');
    const parsed = JSON.parse(cleaned);
    if (!parsed?.project_id || !parsed?.client_email || !parsed?.private_key) {
      return null;
    }
    return {
      ...parsed,
      private_key: String(parsed.private_key).replace(/\\n/g, '\n'),
    };
  } catch {
    return null;
  }
}

export function isFirestoreAdminConfigured() {
  return Boolean(parseServiceAccount());
}

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getAccessToken(sa) {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedToken.token && cachedToken.expiresAt - 60 > nowSec) {
    return cachedToken.token;
  }

  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const sig = signer
    .sign(sa.private_key)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${sig}`,
    }),
  });
  if (!res.ok) {
    throw new Error(`OAuth token exchange failed (${res.status})`);
  }
  const data = await res.json();
  cachedToken = {
    token: data.access_token,
    expiresAt: nowSec + Number(data.expires_in || 3600),
  };
  return cachedToken.token;
}

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    Object.entries(val).forEach(([k, v]) => {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    });
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return String(v.stringValue);
  if ('arrayValue' in v) {
    return Array.isArray(v.arrayValue?.values)
      ? v.arrayValue.values.map(fromFirestoreValue)
      : [];
  }
  if ('mapValue' in v) {
    const out = {};
    Object.entries(v.mapValue?.fields || {}).forEach(([k, val]) => {
      out[k] = fromFirestoreValue(val);
    });
    return out;
  }
  return null;
}

function encodeDocFields(obj = {}) {
  const fields = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  });
  return { fields };
}

function decodeDoc(doc) {
  if (!doc?.name) return null;
  const id = doc.name.split('/').pop();
  const data = {};
  Object.entries(doc.fields || {}).forEach(([k, v]) => {
    data[k] = fromFirestoreValue(v);
  });
  return { id, ...data };
}

export async function setPushSubscriptionDoc(uid, data) {
  const sa = parseServiceAccount();
  if (!sa) return { ok: false, reason: 'missing_service_account' };
  const token = await getAccessToken(sa);
  const safeUid = encodeURIComponent(String(uid).trim());
  const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/${COLLECTION}/${safeUid}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(encodeDocFields(data)),
  });
  return { ok: res.ok, status: res.status };
}

export async function deletePushSubscriptionDoc(uid) {
  const sa = parseServiceAccount();
  if (!sa) return { ok: false, reason: 'missing_service_account' };
  const token = await getAccessToken(sa);
  const safeUid = encodeURIComponent(String(uid).trim());
  const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/${COLLECTION}/${safeUid}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return { ok: res.ok || res.status === 404, status: res.status };
}

export async function listPushSubscriptionDocs() {
  const sa = parseServiceAccount();
  if (!sa) return { ok: false, reason: 'missing_service_account', docs: [] };
  const token = await getAccessToken(sa);
  const base = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/${COLLECTION}`;
  const docs = [];
  let pageToken = '';

  for (let i = 0; i < 10; i += 1) {
    const qs = pageToken ? `?pageSize=100&pageToken=${encodeURIComponent(pageToken)}` : '?pageSize=100';
    const res = await fetch(`${base}${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      return { ok: false, status: res.status, docs };
    }
    const json = await res.json();
    (json.documents || []).forEach((d) => {
      const dec = decodeDoc(d);
      if (dec) docs.push(dec);
    });
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }

  return { ok: true, docs };
}
