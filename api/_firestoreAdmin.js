/**
 * api/_firestoreAdmin.js
 *
 * Zero-dependency Firestore REST helper signed with Node's built-in `node:crypto`
 * using FIREBASE_SERVICE_ACCOUNT_JSON. Avoids bundling heavy firebase-admin on Vercel.
 */
import crypto from 'node:crypto';

const COLLECTION = 'pushSubscriptions';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let cachedToken = { token: '', expiresAt: 0 };
let cachedGoogleCerts = { certs: null, expiresAt: 0 };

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

export function getConfiguredProjectId() {
  const sa = parseServiceAccount();
  return String(
    sa?.project_id || process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || ''
  ).trim();
}

function decodeBase64UrlJson(segment) {
  const padded = segment + '='.repeat((4 - (segment.length % 4)) % 4);
  const json = Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  return JSON.parse(json);
}

async function fetchGoogleSecureTokenCerts() {
  const nowMs = Date.now();
  if (cachedGoogleCerts.certs && cachedGoogleCerts.expiresAt > nowMs) {
    return cachedGoogleCerts.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Could not fetch Google public certs (${res.status})`);
  }
  const certs = await res.json();
  const cc = String(res.headers.get('cache-control') || '');
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.min(3600 * 6, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  cachedGoogleCerts = { certs, expiresAt: nowMs + ttlSec * 1000 };
  return certs;
}

/**
 * Verify a Firebase Auth ID token RS256 signature against Google's published x509 certs
 * using only Node's built-in `node:crypto` (no heavy firebase-admin bundle).
 */
export async function verifyFirebaseIdToken(idToken, expectedProjectId = getConfiguredProjectId()) {
  const raw = String(idToken || '').trim();
  const parts = raw.split('.');
  if (parts.length !== 3) {
    return { ok: false, reason: 'malformed_token' };
  }
  if (!expectedProjectId) {
    return { ok: false, reason: 'missing_project_id' };
  }

  let header;
  let payload;
  try {
    header = decodeBase64UrlJson(parts[0]);
    payload = decodeBase64UrlJson(parts[1]);
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }

  if (header?.alg !== 'RS256' || !header?.kid) {
    return { ok: false, reason: 'unsupported_alg' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (Number(payload?.exp || 0) <= nowSec) {
    return { ok: false, reason: 'token_expired' };
  }
  if (Number(payload?.iat || 0) > nowSec + 60) {
    return { ok: false, reason: 'token_future_iat' };
  }
  if (payload?.aud !== expectedProjectId) {
    return { ok: false, reason: 'invalid_audience' };
  }
  if (payload?.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    return { ok: false, reason: 'invalid_issuer' };
  }
  const uid = String(payload?.sub || payload?.user_id || '').trim();
  if (!uid) {
    return { ok: false, reason: 'missing_uid' };
  }

  let certs;
  try {
    certs = await fetchGoogleSecureTokenCerts();
  } catch (err) {
    return { ok: false, reason: err?.message || 'cert_fetch_failed' };
  }
  const certPem = certs?.[header.kid];
  if (!certPem) {
    return { ok: false, reason: 'unknown_kid' };
  }

  const sigBuf = Buffer.from(
    (parts[2] + '='.repeat((4 - (parts[2].length % 4)) % 4))
      .replace(/-/g, '+')
      .replace(/_/g, '/'),
    'base64'
  );
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  const validSig = verifier.verify(certPem, sigBuf);
  if (!validSig) {
    return { ok: false, reason: 'invalid_signature' };
  }

  return {
    ok: true,
    claims: {
      uid,
      email: String(payload?.email || '').trim().toLowerCase(),
      emailVerified: Boolean(payload?.email_verified),
    },
  };
}

/**
 * Match verified Firebase Auth claims against configured admin UID(s) or optional ADMIN_EMAILS.
 */
export function isAdminClaims(claims) {
  if (!claims?.uid) return false;
  const uidAllowList = [process.env.ADMIN_UID, process.env.VITE_ADMIN_UID]
    .flatMap((v) => String(v || '').split(','))
    .map((s) => s.trim())
    .filter(Boolean);
  if (uidAllowList.includes(claims.uid)) return true;

  const emailAllowList = String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (claims.email && claims.emailVerified !== false && emailAllowList.includes(claims.email)) {
    return true;
  }

  return false;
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
  if ('timestampValue' in v) {
    const ms = Date.parse(String(v.timestampValue));
    return Number.isNaN(ms) ? String(v.timestampValue) : ms;
  }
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
  const id = decodeURIComponent(doc.name.split('/').pop() || '');
  const data = {};
  Object.entries(doc.fields || {}).forEach(([k, v]) => {
    data[k] = fromFirestoreValue(v);
  });
  return { id, uid: data.uid || id, ...data };
}

export async function getPushSubscriptionDoc(uid) {
  const sa = parseServiceAccount();
  if (!sa) return { ok: false, reason: 'missing_service_account', doc: null };
  const token = await getAccessToken(sa);
  const safeUid = encodeURIComponent(String(uid).trim());
  const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/${COLLECTION}/${safeUid}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return { ok: true, doc: null };
  if (!res.ok) return { ok: false, status: res.status, doc: null };
  const json = await res.json();
  return { ok: true, doc: decodeDoc(json) };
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

/**
 * Soft-prune a dead/revoked push subscription (404 / 410):
 * clears `subscription` (endpoint + keys) while keeping safe status metadata
 * so AdminDashboard distinguishes "Revoked" from "Never Enabled".
 */
export async function revokePushSubscriptionDoc(uid, existingDoc = null) {
  const base = existingDoc && typeof existingDoc === 'object' ? { ...existingDoc } : {};
  delete base.id;
  delete base.endpoint;
  delete base.keys;
  delete base.p256dh;
  delete base.auth;
  const revokedAt = new Date().toISOString();
  const payload = {
    ...base,
    uid: String(uid || base.uid || '').trim(),
    subscription: null,
    enabled: false,
    permissionState: 'revoked',
    disabledReason: 'push_service_gone',
    revokedAt,
    updatedAt: Date.now(),
  };
  const writeRes = await setPushSubscriptionDoc(uid, payload);
  return { ...writeRes, revokedAt, payload };
}

export async function listPushSubscriptionDocs() {
  const sa = parseServiceAccount();
  if (!sa) return { ok: false, reason: 'missing_service_account', docs: [] };
  const token = await getAccessToken(sa);
  const base = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/${COLLECTION}`;
  const docs = [];
  let pageToken = '';

  for (let i = 0; i < 10; i += 1) {
    const qs = pageToken ? `?pageSize=300&pageToken=${encodeURIComponent(pageToken)}` : '?pageSize=300';
    const res = await fetch(`${base}${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      console.error(`[firestoreAdmin] listPushSubscriptionDocs failed: HTTP ${res.status}`);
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

export const DEFAULT_ACADEMIC_CALENDAR = {
  semesterActive: true,
  semesterStartDate: '',
  semesterEndDate: '',
  holidays: [],
  holidayRanges: [],
  dayOverrides: {},
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_OVERRIDE_DAYS = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

/**
 * Pure validator/sanitizer for the global `appConfig/academicCalendar` document.
 */
export function normalizeAcademicCalendar(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const semesterActive = src.semesterActive === false ? false : true;
  const semesterStartDate =
    typeof src.semesterStartDate === 'string' && ISO_DATE_RE.test(src.semesterStartDate.trim())
      ? src.semesterStartDate.trim()
      : '';
  const semesterEndDate =
    typeof src.semesterEndDate === 'string' && ISO_DATE_RE.test(src.semesterEndDate.trim())
      ? src.semesterEndDate.trim()
      : '';

  const seenHolDates = new Set();
  const holidays = Array.isArray(src.holidays)
    ? src.holidays
        .map((h) => ({
          date: String(h?.date || '').trim(),
          label: String(h?.label || 'Campus Holiday').trim().slice(0, 80) || 'Campus Holiday',
        }))
        .filter((h) => {
          if (!ISO_DATE_RE.test(h.date) || seenHolDates.has(h.date)) return false;
          seenHolDates.add(h.date);
          return true;
        })
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 120)
    : [];

  const holidayRanges = Array.isArray(src.holidayRanges)
    ? src.holidayRanges
        .map((r) => {
          const start = String(r?.start || '').trim();
          const end = String(r?.end || start).trim();
          return {
            start,
            end,
            label: String(r?.label || 'Semester Break').trim().slice(0, 80) || 'Semester Break',
          };
        })
        .filter((r) => ISO_DATE_RE.test(r.start) && ISO_DATE_RE.test(r.end) && r.end >= r.start)
        .sort((a, b) => a.start.localeCompare(b.start))
        .slice(0, 40)
    : [];

  const dayOverrides = {};
  if (src.dayOverrides && typeof src.dayOverrides === 'object' && !Array.isArray(src.dayOverrides)) {
    Object.entries(src.dayOverrides).forEach(([dateKey, dayVal]) => {
      const dk = String(dateKey || '').trim();
      const dv = String(dayVal || '').trim();
      if (ISO_DATE_RE.test(dk) && VALID_OVERRIDE_DAYS.has(dv)) {
        dayOverrides[dk] = dv;
      }
    });
  }

  return {
    semesterActive,
    semesterStartDate,
    semesterEndDate,
    holidays,
    holidayRanges,
    dayOverrides,
    updatedAt: typeof src.updatedAt === 'number' && Number.isFinite(src.updatedAt) ? src.updatedAt : null,
  };
}

export async function getAcademicCalendarDoc() {
  const sa = parseServiceAccount();
  if (!sa) {
    return {
      ok: false,
      reason: 'missing_service_account',
      calendar: normalizeAcademicCalendar(DEFAULT_ACADEMIC_CALENDAR),
    };
  }
  try {
    const token = await getAccessToken(sa);
    const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/appConfig/academicCalendar`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 404) {
      return {
        ok: true,
        exists: false,
        calendar: normalizeAcademicCalendar(DEFAULT_ACADEMIC_CALENDAR),
      };
    }
    if (!res.ok) {
      console.error(`[firestoreAdmin] getAcademicCalendarDoc failed: HTTP ${res.status}`);
      return {
        ok: false,
        status: res.status,
        reason: `http_${res.status}`,
        calendar: normalizeAcademicCalendar(DEFAULT_ACADEMIC_CALENDAR),
      };
    }
    const json = await res.json();
    const decoded = decodeDoc(json) || {};
    return {
      ok: true,
      exists: true,
      calendar: normalizeAcademicCalendar(decoded),
    };
  } catch (err) {
    return {
      ok: false,
      reason: err?.message || 'calendar_read_failed',
      calendar: normalizeAcademicCalendar(DEFAULT_ACADEMIC_CALENDAR),
    };
  }
}

export async function setAcademicCalendarDoc(calendarInput) {
  const sa = parseServiceAccount();
  const normalized = {
    ...normalizeAcademicCalendar(calendarInput),
    updatedAt: Date.now(),
  };
  if (!sa) {
    return { ok: false, reason: 'missing_service_account', calendar: normalized };
  }
  const token = await getAccessToken(sa);
  const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/appConfig/academicCalendar`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(encodeDocFields(normalized)),
  });
  return { ok: res.ok, status: res.status, calendar: normalized };
}

/**
 * Read a single `timetablePacks/{packId}` document via Firestore REST.
 */
export async function getTimetablePackDoc(packId) {
  const sa = parseServiceAccount();
  if (!sa) return { ok: false, reason: 'missing_service_account', doc: null };
  const token = await getAccessToken(sa);
  const safeId = encodeURIComponent(String(packId || '').trim());
  const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/timetablePacks/${safeId}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return { ok: true, doc: null };
  if (!res.ok) return { ok: false, status: res.status, doc: null };
  const json = await res.json();
  const decoded = decodeDoc(json);
  return { ok: true, doc: decoded ? { ...decoded, packId: decoded.packId || decoded.id } : null };
}

/**
 * Write a `timetablePacks/{packId}` document via Firestore REST PATCH.
 * Strips transient `id` field and ensures `packId` is stored on the document.
 */
export async function setTimetablePackDoc(packId, packData = {}) {
  const cleanId = String(packId || '').trim();
  if (!cleanId) {
    return { ok: false, status: 400, error: 'Missing packId.' };
  }
  const sa = parseServiceAccount();
  if (!sa) {
    return { ok: false, reason: 'missing_service_account', error: 'missing_service_account' };
  }
  const token = await getAccessToken(sa);
  const safeId = encodeURIComponent(cleanId);
  const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/timetablePacks/${safeId}`;
  const payload = {
    ...(packData && typeof packData === 'object' ? packData : {}),
    packId: cleanId,
  };
  delete payload.id;

  try {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(encodeDocFields(payload)),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        status: res.status,
        error: errText ? `HTTP ${res.status}: ${errText.slice(0, 220)}` : `HTTP ${res.status}`,
      };
    }
    return { ok: true, status: res.status, doc: payload };
  } catch (err) {
    return { ok: false, error: err?.message || 'network_error' };
  }
}

/**
 * List all documents in a top-level Firestore collection (paginated, max 10 pages × 300 docs).
 */
async function listCollectionDocs(collectionName) {
  const sa = parseServiceAccount();
  if (!sa) return { ok: false, reason: 'missing_service_account', docs: [] };
  const token = await getAccessToken(sa);
  const base = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/${collectionName}`;
  const docs = [];
  let pageToken = '';

  for (let i = 0; i < 10; i += 1) {
    const qs = pageToken
      ? `?pageSize=300&pageToken=${encodeURIComponent(pageToken)}`
      : '?pageSize=300';
    const res = await fetch(`${base}${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      console.error(`[firestoreAdmin] listCollectionDocs(${collectionName}) failed: HTTP ${res.status}`);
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

export async function listTimetablePackDocs() {
  const res = await listCollectionDocs('timetablePacks');
  return {
    ...res,
    docs: (res.docs || []).map((d) => ({ ...d, packId: d.packId || d.id })),
  };
}

export async function listUserDocs() {
  return listCollectionDocs('users');
}

/**
 * Expand any flat dot-path keys (e.g. `{ 'profile.semesterEnd': '2027-05-04' }`)
 * into nested plain objects (`{ profile: { semesterEnd: '2027-05-04' } }`) so Firestore REST
 * always serializes nested `mapValue`s instead of literal dot-containing root field names.
 */
export function expandDotPathObject(input = {}) {
  const out = {};
  Object.entries(input || {}).forEach(([rawKey, val]) => {
    if (val === undefined) return;
    if (!rawKey.includes('.')) {
      if (
        val &&
        typeof val === 'object' &&
        !Array.isArray(val) &&
        out[rawKey] &&
        typeof out[rawKey] === 'object' &&
        !Array.isArray(out[rawKey])
      ) {
        out[rawKey] = { ...out[rawKey], ...val };
      } else {
        out[rawKey] = val;
      }
      return;
    }
    const parts = rawKey.split('.').filter(Boolean);
    let cursor = out;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const seg = parts[i];
      if (!cursor[seg] || typeof cursor[seg] !== 'object' || Array.isArray(cursor[seg])) {
        cursor[seg] = {};
      }
      cursor = cursor[seg];
    }
    cursor[parts[parts.length - 1]] = val;
  });
  return out;
}

/**
 * Merge-patch specific dotted field paths on `users/{uid}` using Firestore REST `updateMask.fieldPaths`
 * so `presence`, `logs`, `profile.studentName`, `mascotBond`, and other unrelated fields are NEVER overwritten.
 * Supports both nested objects (`{ profile: { semesterEnd } }`) and flat dot-path keys (`{ 'profile.semesterEnd': ... }`).
 */
export async function patchUserDocFieldPaths(uid, fieldsObj, fieldPaths = []) {
  const sa = parseServiceAccount();
  if (!sa) return { ok: false, reason: 'missing_service_account', error: 'missing_service_account' };
  const token = await getAccessToken(sa);
  const safeUid = encodeURIComponent(String(uid || '').trim());
  const params = new URLSearchParams();
  fieldPaths.forEach((fp) => params.append('updateMask.fieldPaths', fp));
  const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/users/${safeUid}?${params.toString()}`;
  const normalizedBody = expandDotPathObject(fieldsObj);
  try {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(encodeDocFields(normalizedBody)),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        status: res.status,
        error: errText ? `HTTP ${res.status}: ${errText.slice(0, 220)}` : `HTTP ${res.status}`,
      };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, error: err?.message || 'network_error' };
  }
}

/**
 * Dedicated Firestore REST field deletion for stray root-level keys on `users/{uid}`.
 * Sends an empty `fields` map with ONLY the targeted keys in `updateMask.fieldPaths`.
 */
export async function deleteUserDocRootFields(uid, fieldNames = []) {
  const keys = (Array.isArray(fieldNames) ? fieldNames : [])
    .map((k) => String(k || '').trim())
    .filter(Boolean);
  if (keys.length === 0) return { ok: true, status: 200 };
  const sa = parseServiceAccount();
  if (!sa) return { ok: false, reason: 'missing_service_account', error: 'missing_service_account' };
  const token = await getAccessToken(sa);
  const safeUid = encodeURIComponent(String(uid || '').trim());
  const params = new URLSearchParams();
  keys.forEach((k) => params.append('updateMask.fieldPaths', k));
  const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/users/${safeUid}?${params.toString()}`;
  try {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields: {} }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        status: res.status,
        error: errText ? `HTTP ${res.status}: ${errText.slice(0, 220)}` : `HTTP ${res.status}`,
      };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, error: err?.message || 'network_error' };
  }
}

/**
 * Fetch a single `users/{uid}` document via Firestore REST (mirroring `getPushSubscriptionDoc`).
 * Returns `{ ok: true, doc: null }` on 404 or `{ ok: true, doc }` on 200.
 */
export async function getUserDoc(uid) {
  const safeUidRaw = String(uid || '').trim();
  if (!safeUidRaw) return { ok: false, reason: 'invalid_uid', doc: null };
  const sa = parseServiceAccount();
  if (!sa) return { ok: false, reason: 'missing_service_account', doc: null };
  try {
    const token = await getAccessToken(sa);
    const safeUid = encodeURIComponent(safeUidRaw);
    const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/users/${safeUid}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 404) return { ok: true, doc: null };
    if (!res.ok) return { ok: false, status: res.status, doc: null };
    const json = await res.json();
    return { ok: true, doc: decodeDoc(json) };
  } catch (err) {
    return { ok: false, error: err?.message || 'user_read_failed', doc: null };
  }
}

const FIREBASE_CUSTOM_TOKEN_AUD =
  'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';

/**
 * Mint a zero-dependency Firebase Auth Custom Token signed with RS256 (`node:crypto`).
 * Expires in 30 minutes (`exp = iat + 1800`) and stamps `impersonatedByAdmin: true`.
 */
export function createFirebaseCustomToken(targetUid, additionalClaims = {}) {
  const sa = parseServiceAccount();
  if (!sa) return { ok: false, reason: 'missing_service_account' };

  const cleanUid = String(targetUid || '').trim();
  if (!cleanUid || cleanUid.length > 128) {
    return { ok: false, reason: 'invalid_uid' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      sub: sa.client_email,
      aud: FIREBASE_CUSTOM_TOKEN_AUD,
      iat: nowSec,
      exp: nowSec + 1800,
      uid: cleanUid,
      claims: {
        ...(additionalClaims && typeof additionalClaims === 'object' ? additionalClaims : {}),
        impersonatedByAdmin: true,
      },
    })
  );

  const unsigned = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const sig = signer
    .sign(sa.private_key)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

  return { ok: true, customToken: `${unsigned}.${sig}` };
}
