/**
 * api/admin-notify.js
 *
 * GET  /api/admin-notify  -> Returns privacy-safe push subscriber metadata (never endpoint/keys)
 * POST /api/admin-notify  -> Broadcasts an admin in-app notice as a Web Push notification
 *
 * Both methods require a valid Firebase Auth ID token belonging to the configured Admin UID or ADMIN_EMAILS.
 * Uses distinct tag `bunkly-notice-<noticeId>` and NEVER mutates `sentSlotsToday` or `recentTemplateIds`.
 */
import * as webpushMod from 'web-push';
const webpush = webpushMod.default || webpushMod;
import {
  isAdminClaims,
  isFirestoreAdminConfigured,
  listPushSubscriptionDocs,
  revokePushSubscriptionDoc,
  verifyFirebaseIdToken,
} from './_firestoreAdmin.js';

const BATCH_SIZE = 10;

function configureVapid() {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY || '').trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(process.env.VAPID_SUBJECT || 'mailto:support@bunkly.app').trim();
  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

function sanitizeRelativeUrl(rawUrl) {
  const trimmed = String(rawUrl || '/').trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  return trimmed.slice(0, 120);
}

function sanitizeNoticeTagId(rawId) {
  const cleaned = String(rawId || 'broadcast')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 48);
  return cleaned || `broadcast-${Date.now()}`;
}

function toSafeSubscriber(sub) {
  const permState = String(sub?.permissionState || (sub?.enabled ? 'granted' : 'default')).trim();
  const disabledReason = String(sub?.disabledReason || '').trim();
  return {
    uid: String(sub?.uid || sub?.id || '').trim(),
    enabled: Boolean(sub?.enabled),
    permissionState: permState,
    disabledReason,
    revokedAt: sub?.revokedAt ? String(sub.revokedAt) : null,
    frequency: sub?.frequency === '3x' ? '3x' : '2x',
    lockScreenStyle: sub?.lockScreenStyle === 'discreet' ? 'discreet' : 'companion',
    lastSentDate: sub?.lastSentDate ? String(sub.lastSentDate).slice(0, 12) : null,
    updatedAt: typeof sub?.updatedAt === 'number' && Number.isFinite(sub.updatedAt) ? sub.updatedAt : null,
    weekdayClassCounts:
      sub?.weekdayClassCounts && typeof sub.weekdayClassCounts === 'object'
        ? sub.weekdayClassCounts
        : null,
    userHolidayDates: Array.isArray(sub?.userHolidayDates) ? sub.userHolidayDates : [],
  };
}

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

  // Allow dependency injection in tests via req._verifyTokenImpl (unused in prod)
  const verifyFn =
    typeof req._verifyTokenImpl === 'function' ? req._verifyTokenImpl : verifyFirebaseIdToken;
  const authRes = await verifyFn(idToken);
  if (!authRes?.ok || !authRes?.claims?.uid) {
    return res.status(401).json({ ok: false, error: 'Invalid or expired Firebase ID token.' });
  }

  if (!isAdminClaims(authRes.claims)) {
    return res.status(403).json({ ok: false, error: 'Forbidden: admin privileges required.' });
  }

  const listFn =
    typeof req._listSubsImpl === 'function' ? req._listSubsImpl : listPushSubscriptionDocs;
  const usingListMock = typeof req._listSubsImpl === 'function';

  // ---- GET: Safe subscriber metadata lookup (strictly strips endpoint/keys/p256dh/auth) ----
  if (req.method === 'GET') {
    if (!usingListMock && !isFirestoreAdminConfigured()) {
      return res.status(200).json({
        ok: false,
        reason: 'missing_service_account',
        count: 0,
        subscribers: [],
      });
    }

    const listRes = await listFn();
    if (!listRes?.ok) {
      return res.status(200).json({
        ok: false,
        reason: 'list_failed',
        count: 0,
        subscribers: [],
      });
    }

    const subscribers = (listRes.docs || [])
      .map(toSafeSubscriber)
      .filter((s) => Boolean(s.uid));
    const count = subscribers.filter((s) => s.enabled).length;
    const blockedCount = subscribers.filter((s) => s.permissionState === 'denied').length;
    const revokedCount = subscribers.filter(
      (s) => s.permissionState === 'revoked' || s.disabledReason === 'push_service_gone'
    ).length;

    return res.status(200).json({
      ok: true,
      count,
      blockedCount,
      revokedCount,
      subscribers,
    });
  }

  // ---- POST: Broadcast admin notice Web Push ----
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const rawTitle = String(body.title || '').replace(/\s+/g, ' ').trim();
  if (!rawTitle) {
    return res.status(400).json({ ok: false, error: 'Notice title is required.' });
  }

  const title = rawTitle.slice(0, 80);
  const rawMessage = String(body.body || '').replace(/\s+/g, ' ').trim();
  const messageBody = (rawMessage || 'Tap to view the latest notice in Bunkly.').slice(0, 180);
  const url = sanitizeRelativeUrl(body.url);
  const noticeTagId = sanitizeNoticeTagId(body.noticeId);

  const revokeFn =
    typeof req._revokeSubImpl === 'function'
      ? req._revokeSubImpl
      : typeof req._deleteSubImpl === 'function'
      ? req._deleteSubImpl
      : revokePushSubscriptionDoc;
  const sendFn =
    typeof req._sendPushImpl === 'function'
      ? req._sendPushImpl
      : (sub, payloadStr) => webpush.sendNotification(sub, payloadStr);

  const usingMocks = usingListMock || typeof req._sendPushImpl === 'function';

  if (!usingMocks && (!isFirestoreAdminConfigured() || !configureVapid())) {
    return res.status(200).json({
      ok: false,
      reason: 'missing_vapid_or_service_account',
      total: 0,
      sent: 0,
      failed: 0,
      pruned: 0,
    });
  }

  const listRes = await listFn();
  if (!listRes?.ok) {
    return res.status(200).json({
      ok: false,
      reason: 'list_failed',
      total: 0,
      sent: 0,
      failed: 0,
      pruned: 0,
    });
  }

  const targets = (listRes.docs || []).filter(
    (sub) => sub?.enabled === true && Boolean(sub?.subscription?.endpoint)
  );

  const payloadStr = JSON.stringify({
    title,
    body: messageBody,
    icon: '/notif-icon.png',
    badge: '/notif-badge.png',
    tag: `bunkly-notice-${noticeTagId}`,
    url,
    type: 'admin_notice',
  });

  let sent = 0;
  let failed = 0;
  let pruned = 0;

  for (let i = 0; i < targets.length; i += BATCH_SIZE) {
    const batch = targets.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async (sub) => {
        try {
          await sendFn(sub.subscription, payloadStr);
          return { status: 'sent' };
        } catch (err) {
          const code = Number(err?.statusCode || 0);
          if (code === 404 || code === 410) {
            await revokeFn(sub.id, sub);
            return { status: 'pruned' };
          }
          return { status: 'failed' };
        }
      })
    );

    results.forEach((r) => {
      if (r.status === 'fulfilled') {
        if (r.value.status === 'sent') sent += 1;
        else if (r.value.status === 'pruned') pruned += 1;
        else failed += 1;
      } else {
        failed += 1;
      }
    });
  }

  return res.status(200).json({
    ok: true,
    total: targets.length,
    sent,
    failed,
    pruned,
  });
}
