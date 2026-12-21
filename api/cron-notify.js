/**
 * api/cron-notify.js
 *
 * Scheduled 2-3x/day Web Push dispatcher secured by CRON_SECRET.
 * Accepts ?slot=morning|midday|evening (Asia/Kolkata IST).
 * Automatically deletes expired/unsubscribed endpoints (HTTP 404/410).
 */
import * as webpushMod from 'web-push';
const webpush = webpushMod.default || webpushMod;
import {
  deletePushSubscriptionDoc,
  isFirestoreAdminConfigured,
  listPushSubscriptionDocs,
  setPushSubscriptionDoc,
} from './_firestoreAdmin.js';
import {
  VALID_PUSH_SLOTS,
  getIstDateAndWeekday,
  pickPushCopy,
  shouldSendSlotToSub,
} from './_pushTemplates.js';

function isAuthorizedCronRequest(req) {
  const secret = String(process.env.CRON_SECRET || '').trim();
  if (!secret) return false;

  const authHeader = String(req.headers?.authorization || req.headers?.Authorization || '');
  if (authHeader === `Bearer ${secret}`) return true;

  try {
    const rawUrl = String(req.url || '');
    const qsIdx = rawUrl.indexOf('?');
    if (qsIdx >= 0) {
      const params = new URLSearchParams(rawUrl.slice(qsIdx + 1));
      if (params.get('secret') === secret) return true;
    }
  } catch {
    // Ignore parse issues
  }

  if (req.query?.secret && String(req.query.secret) === secret) return true;
  return false;
}

function parseSlotFromReq(req) {
  if (req.query?.slot) return String(req.query.slot).trim().toLowerCase();
  try {
    const rawUrl = String(req.url || '');
    const qsIdx = rawUrl.indexOf('?');
    if (qsIdx >= 0) {
      const params = new URLSearchParams(rawUrl.slice(qsIdx + 1));
      return String(params.get('slot') || '').trim().toLowerCase();
    }
  } catch {
    // Ignore
  }
  return '';
}

function configureVapid() {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY || '').trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(process.env.VAPID_SUBJECT || 'mailto:support@bunkly.app').trim();
  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

export default async function handler(req, res) {
  if (!isAuthorizedCronRequest(req)) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const slot = parseSlotFromReq(req);
  if (!VALID_PUSH_SLOTS.includes(slot)) {
    return res.status(400).json({ ok: false, error: 'Invalid slot. Use morning, midday, or evening.' });
  }

  if (!isFirestoreAdminConfigured() || !configureVapid()) {
    return res.status(200).json({
      ok: false,
      reason: 'missing_vapid_or_service_account',
      sent: 0,
      skipped: 0,
      pruned: 0,
    });
  }

  const { istDate, istWeekday } = getIstDateAndWeekday(new Date());
  const listRes = await listPushSubscriptionDocs();
  if (!listRes.ok) {
    return res.status(200).json({ ok: false, reason: 'list_failed', sent: 0, skipped: 0, pruned: 0 });
  }

  let sent = 0;
  let skipped = 0;
  let pruned = 0;

  for (const sub of listRes.docs) {
    const decision = shouldSendSlotToSub(sub, { slot, istDate, istWeekday });
    if (!decision.send) {
      skipped += 1;
      continue;
    }

    const copy = pickPushCopy(sub, slot, {
      istDate,
      istWeekday,
      classesToday: decision.classesToday,
    });
    const { nextRecentIds, templateId: _tid, ...wirePayload } = copy;
    wirePayload.icon = '/notif-icon.png';
    wirePayload.badge = '/notif-badge.png';

    try {
      await webpush.sendNotification(sub.subscription, JSON.stringify(wirePayload));
      const nextSlots = [...decision.sentToday, slot].slice(0, 3);
      const nextRecentMap = {
        ...(sub.recentTemplateIds && typeof sub.recentTemplateIds === 'object'
          ? sub.recentTemplateIds
          : {}),
        [slot]: nextRecentIds,
      };
      await setPushSubscriptionDoc(sub.id, {
        ...sub,
        id: undefined,
        lastSentDate: istDate,
        sentSlotsToday: nextSlots,
        recentTemplateIds: nextRecentMap,
        updatedAt: Date.now(),
      });
      sent += 1;
    } catch (err) {
      const status = Number(err?.statusCode || 0);
      if (status === 404 || status === 410) {
        await deletePushSubscriptionDoc(sub.id);
        pruned += 1;
      } else {
        skipped += 1;
      }
    }
  }

  return res.status(200).json({
    ok: true,
    slot,
    istDate,
    istWeekday,
    total: listRes.docs.length,
    sent,
    skipped,
    pruned,
  });
}
