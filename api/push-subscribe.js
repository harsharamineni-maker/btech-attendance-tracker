/**
 * api/push-subscribe.js
 *
 * POST /api/push-subscribe
 * Saves, updates, deletes, or sends a test ping for a user's Web Push subscription
 * in Firestore `pushSubscriptions/{uid}` using lightweight REST signing.
 */
import * as webpushMod from 'web-push';
const webpush = webpushMod.default || webpushMod;
import {
  deletePushSubscriptionDoc,
  isFirestoreAdminConfigured,
  setPushSubscriptionDoc,
} from './_firestoreAdmin.js';
import { getIstDateAndWeekday, pickPushCopy } from './_pushTemplates.js';

function configureVapid() {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY || '').trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(process.env.VAPID_SUBJECT || 'mailto:support@bunkly.app').trim();
  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const action = String(body.action || 'upsert').toLowerCase();

    if (action === 'test') {
      const sub = body.subscription;
      if (!sub?.endpoint) {
        return res.status(200).json({ ok: false, reason: 'no_subscription' });
      }
      if (!configureVapid()) {
        return res.status(200).json({ ok: false, reason: 'missing_vapid' });
      }
      const { istDate, istWeekday } = getIstDateAndWeekday(new Date());
      const copy = pickPushCopy(
        {
          id: body.uid || 'test',
          lockScreenStyle: body.lockScreenStyle === 'discreet' ? 'discreet' : 'companion',
          companionId: body.companionId === 'boy' ? 'boy' : 'girl',
          companionMode: body.companionMode === 'quiet' ? 'quiet' : 'flirty',
          friendlyName: String(body.friendlyName || 'troublemaker').slice(0, 24),
          dangerSubjectsSummary: Array.isArray(body.dangerSubjectsSummary)
            ? body.dangerSubjectsSummary.slice(0, 3)
            : [],
        },
        'morning',
        { istDate, istWeekday, classesToday: 2 }
      );
      await webpush.sendNotification(
        sub,
        JSON.stringify({
          ...copy,
          title: body.lockScreenStyle === 'discreet' ? 'Bunkly' : `${copy.title} (Test)`,
          tag: 'bunkly-test',
        })
      );
      return res.status(200).json({ ok: true, sent: true });
    }

    const uid = String(body.uid || '').trim();
    if (!uid) {
      return res.status(400).json({ ok: false, reason: 'missing_uid' });
    }

    if (!isFirestoreAdminConfigured()) {
      return res.status(200).json({ ok: false, reason: 'missing_service_account' });
    }

    if (action === 'delete' || body.enabled === false) {
      const delRes = await deletePushSubscriptionDoc(uid);
      return res.status(200).json({ ok: delRes.ok, deleted: true });
    }

    const subscription = body.subscription;
    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      return res.status(400).json({ ok: false, reason: 'invalid_subscription' });
    }

    const weekdayCounts = {};
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((d) => {
      weekdayCounts[d] = Math.max(0, Math.round(Number(body.weekdayClassCounts?.[d]) || 0));
    });

    const dangerSubjectsSummary = Array.isArray(body.dangerSubjectsSummary)
      ? body.dangerSubjectsSummary
          .slice(0, 3)
          .map((d) => ({
            code: String(d?.code || '').slice(0, 20),
            pct: Math.max(0, Math.min(100, Math.round(Number(d?.pct) || 0))),
          }))
          .filter((d) => d.code)
      : [];

    const docData = {
      subscription: {
        endpoint: String(subscription.endpoint),
        keys: {
          p256dh: String(subscription.keys.p256dh),
          auth: String(subscription.keys.auth),
        },
      },
      enabled: true,
      frequency: body.frequency === '3x' ? '3x' : '2x',
      lockScreenStyle: body.lockScreenStyle === 'discreet' ? 'discreet' : 'companion',
      companionId: body.companionId === 'boy' ? 'boy' : 'girl',
      companionMode: body.companionMode === 'quiet' ? 'quiet' : 'flirty',
      friendlyName: String(body.friendlyName || 'troublemaker').slice(0, 24),
      weekdayClassCounts: weekdayCounts,
      dangerSubjectsSummary,
      holidayDates: Array.isArray(body.holidayDates)
        ? body.holidayDates.slice(0, 60).map((d) => String(d).slice(0, 12))
        : [],
      lastCompletedDate: body.lastCompletedDate ? String(body.lastCompletedDate).slice(0, 12) : null,
      ...(body.lastSentDate ? { lastSentDate: String(body.lastSentDate).slice(0, 12) } : {}),
      ...(Array.isArray(body.sentSlotsToday) ? { sentSlotsToday: body.sentSlotsToday.slice(0, 3) } : {}),
      updatedAt: Date.now(),
    };

    const writeRes = await setPushSubscriptionDoc(uid, docData);
    return res.status(200).json({ ok: writeRes.ok, saved: writeRes.ok });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      reason: err?.message || 'push_subscribe_error',
    });
  }
}
