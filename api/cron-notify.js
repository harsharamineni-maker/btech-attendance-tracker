/**
 * api/cron-notify.js
 *
 * Scheduled 2-3x/day Web Push dispatcher secured by CRON_SECRET.
 * Accepts ?slot=morning|midday|evening (Asia/Kolkata IST).
 * Enforces strict Global Campus Calendar + Per-User Holiday & Zero-Class silence gates.
 * Automatically deletes expired/unsubscribed endpoints (HTTP 404/410).
 */
import * as webpushMod from 'web-push';
const webpush = webpushMod.default || webpushMod;
import {
  DEFAULT_ACADEMIC_CALENDAR,
  getAcademicCalendarDoc,
  isFirestoreAdminConfigured,
  listPushSubscriptionDocs,
  revokePushSubscriptionDoc,
  setPushSubscriptionDoc,
} from './_firestoreAdmin.js';
import {
  VALID_PUSH_SLOTS,
  evaluateGlobalSilenceGate,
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

  const usingMocks =
    typeof req._listSubsImpl === 'function' || typeof req._getCalendarImpl === 'function';

  if (!usingMocks && (!isFirestoreAdminConfigured() || !configureVapid())) {
    return res.status(200).json({
      ok: false,
      reason: 'missing_vapid_or_service_account',
      sent: 0,
      skipped: 0,
      pruned: 0,
      skipReasons: {},
    });
  }

  const nowDate = req._now instanceof Date ? req._now : new Date();
  const { istDate, istWeekday } = getIstDateAndWeekday(nowDate);

  // 1. Global Gate (FAIL SAFE: never silently ignore a failed calendar read!)
  const getCalFn =
    typeof req._getCalendarImpl === 'function' ? req._getCalendarImpl : getAcademicCalendarDoc;
  const calRes = await getCalFn();
  if (!calRes?.ok) {
    console.error('[cron-notify] Failed to read appConfig/academicCalendar; aborting send to fail safe:', calRes?.reason || calRes?.status);
    return res.status(200).json({
      ok: false,
      slot,
      istDate,
      istWeekday,
      effectiveWeekday: istWeekday,
      globalSkipReason: 'calendar_read_failed',
      reason: calRes?.reason || 'calendar_read_failed',
      total: 0,
      sent: 0,
      skipped: 0,
      pruned: 0,
      skipReasons: { calendar_read_failed: 1 },
    });
  }
  const calendar = calRes.calendar || DEFAULT_ACADEMIC_CALENDAR;
  const globalGate = evaluateGlobalSilenceGate(calendar, { istDate, istWeekday });

  if (globalGate.skip) {
    return res.status(200).json({
      ok: true,
      slot,
      istDate,
      istWeekday,
      effectiveWeekday: globalGate.effectiveWeekday,
      globalSkipReason: globalGate.globalSkipReason,
      total: 0,
      sent: 0,
      skipped: 0,
      pruned: 0,
      skipReasons: { [globalGate.globalSkipReason]: 1 },
    });
  }

  // 2. Per-User Gate
  const listFn =
    typeof req._listSubsImpl === 'function' ? req._listSubsImpl : listPushSubscriptionDocs;
  const setFn =
    typeof req._setSubImpl === 'function' ? req._setSubImpl : setPushSubscriptionDoc;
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

  const listRes = await listFn();
  if (!listRes?.ok) {
    return res.status(200).json({
      ok: false,
      reason: 'list_failed',
      sent: 0,
      skipped: 0,
      pruned: 0,
      skipReasons: {},
    });
  }

  let sent = 0;
  let skipped = 0;
  let pruned = 0;
  const skipReasons = {};
  const recordSkip = (reason) => {
    skipped += 1;
    skipReasons[reason] = (skipReasons[reason] || 0) + 1;
  };

  for (const sub of listRes.docs || []) {
    const decision = shouldSendSlotToSub(sub, {
      slot,
      istDate,
      istWeekday,
      effectiveWeekday: globalGate.effectiveWeekday,
    });
    if (!decision.send) {
      recordSkip(decision.reason);
      continue;
    }

    const copy = pickPushCopy(sub, slot, {
      istDate,
      istWeekday: globalGate.effectiveWeekday,
      classesToday: decision.classesToday,
    });
    const { nextRecentIds, templateId: _tid, ...wirePayload } = copy;
    wirePayload.icon = '/notif-icon.png';
    wirePayload.badge = '/notif-badge.png';

    try {
      await sendFn(sub.subscription, JSON.stringify(wirePayload));
      const nextSlots = [...decision.sentToday, slot].slice(0, 3);
      const nextRecentMap = {
        ...(sub.recentTemplateIds && typeof sub.recentTemplateIds === 'object'
          ? sub.recentTemplateIds
          : {}),
        [slot]: nextRecentIds,
      };
      await setFn(sub.id, {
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
        await revokeFn(sub.id, sub);
        pruned += 1;
      } else {
        recordSkip('send_error');
      }
    }
  }

  return res.status(200).json({
    ok: true,
    slot,
    istDate,
    istWeekday,
    effectiveWeekday: globalGate.effectiveWeekday,
    globalSkipReason: null,
    total: (listRes.docs || []).length,
    sent,
    skipped,
    pruned,
    skipReasons,
  });
}
