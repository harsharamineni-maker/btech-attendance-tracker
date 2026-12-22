/**
 * src/utils/pushNotifications.js
 *
 * Client-side Standard Web Push (VAPID) helpers (never imports server `web-push`).
 * Degrades cleanly when push APIs or VAPID keys are missing (e.g., iOS Safari non-standalone).
 */
import { DAYS_MON_SAT, addDays, eachDateInRange, getTodayLocal } from './dateUtils.js';
import { getFriendlyFirstName } from './companionMemory.js';
import { calculateAttendanceStreak } from './attendanceMath.js';

const _lastSyncedHashByUid = new Map();

/**
 * Compute a deterministic JSON hash of a push-subscribe payload so redundant
 * back-to-back calls (reload, logging unchanged counts) are skipped cleanly.
 */
export function computePushPayloadHash(payload) {
  if (!payload || typeof payload !== 'object') return '';
  const canonical = {
    uid: String(payload.uid || ''),
    action: String(payload.action || 'upsert'),
    endpoint: String(payload.subscription?.endpoint || ''),
    enabled: Boolean(payload.enabled),
    permissionState: String(payload.permissionState || ''),
    disabledReason: String(payload.disabledReason || ''),
    frequency: payload.frequency === '3x' ? '3x' : '2x',
    lockScreenStyle: payload.lockScreenStyle === 'discreet' ? 'discreet' : 'companion',
    companionId: payload.companionId === 'boy' ? 'boy' : 'girl',
    companionMode: payload.companionMode === 'quiet' ? 'quiet' : 'flirty',
    friendlyName: String(payload.friendlyName || ''),
    weekdayClassCounts: payload.weekdayClassCounts || {},
    weekdayFirstClass: payload.weekdayFirstClass || {},
    dangerSubject: payload.dangerSubject || null,
    presentStreak: Number(payload.presentStreak || 0),
    userHolidayDates: Array.isArray(payload.userHolidayDates) ? [...payload.userHolidayDates].sort() : [],
    lastCompletedDate: payload.lastCompletedDate || null,
  };
  return JSON.stringify(canonical);
}

export function shouldSkipPushSync(hash, lastHash, force = false) {
  if (force) return false;
  return Boolean(hash && lastHash && hash === lastHash);
}

export function resetPushSyncDedupe(uid = null) {
  if (uid) {
    _lastSyncedHashByUid.delete(String(uid));
  } else {
    _lastSyncedHashByUid.clear();
  }
}

function formatClock12h(hhmm) {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return '';
  let hh = Number(m[1]);
  const mm = m[2];
  if (Number.isNaN(hh) || hh < 0 || hh > 23) return '';
  const suffix = hh >= 12 ? 'PM' : 'AM';
  hh = hh % 12 || 12;
  return `${hh}:${mm} ${suffix}`;
}

function buildWeekdayFirstClassMap(state) {
  const slots = Array.isArray(state?.timeSlots) ? state.timeSlots : [];
  const slotMap = Object.fromEntries(slots.map((s, idx) => [s.id, { ...s, idx }]));
  const subjectMap = Object.fromEntries((state?.subjects || []).map((s) => [s.id, s]));
  const out = {};

  DAYS_MON_SAT.forEach((day) => {
    const entries = Array.isArray(state?.timetable?.[day]) ? state.timetable[day] : [];
    if (entries.length === 0) return;
    const sorted = [...entries].sort((a, b) => {
      const idxA = slotMap[a?.slotId]?.idx ?? 99;
      const idxB = slotMap[b?.slotId]?.idx ?? 99;
      return idxA - idxB;
    });
    const first = sorted[0];
    const sub = subjectMap[first?.subjectId];
    const slot = slotMap[first?.slotId];
    const code = String(sub?.code || sub?.name || '').trim().slice(0, 18);
    const timeStr = formatClock12h(first?.startTime || slot?.startTime || '');
    if (code && timeStr) out[day] = `${code} at ${timeStr}`;
    else if (code) out[day] = code;
    else if (timeStr) out[day] = `first class at ${timeStr}`;
  });

  return out;
}

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isIosNonStandalone() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  return !standalone;
}

export function getVapidPublicKey() {
  return String(import.meta.env?.VITE_VAPID_PUBLIC_KEY || '').trim();
}

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getActivePushSubscription() {
  if (!isPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeToPush() {
  if (!isPushSupported()) {
    return { ok: false, reason: 'unsupported' };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return { ok: false, reason: 'permission_denied', permission };
  }

  const vapidKey = getVapidPublicKey();
  if (!vapidKey) {
    return { ok: false, reason: 'missing_vapid', permission };
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
    }
    return { ok: true, subscription: sub.toJSON(), permission };
  } catch (err) {
    return { ok: false, reason: err?.message || 'subscribe_failed', permission };
  }
}

export async function unsubscribeFromPush() {
  try {
    const sub = await getActivePushSubscription();
    if (sub) await sub.unsubscribe();
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/**
 * Build minimal privacy-safe metadata stored in `pushSubscriptions/{uid}`
 * (never sends full attendance logs).
 */
export function buildPushMetadata({
  state,
  subjectSummary = null,
  user = null,
  lastCompletedDate = null,
  streak = null,
}) {
  const weekdayClassCounts = {};
  DAYS_MON_SAT.forEach((d) => {
    weekdayClassCounts[d] = Array.isArray(state?.timetable?.[d]) ? state.timetable[d].length : 0;
  });
  weekdayClassCounts.Sun = 0;

  const weekdayFirstClass = buildWeekdayFirstClassMap(state);

  const dangerSubjectsSummary = (subjectSummary?.dangerSubjects || [])
    .slice(0, 3)
    .map(({ subject, stats }) => ({
      code: String(subject?.code || '').slice(0, 20),
      pct: Math.round(Number(stats?.percentage ?? 0)),
    }))
    .filter((d) => d.code);

  const lowestDanger = (subjectSummary?.dangerSubjects || [])[0] || null;
  const dangerSubject = lowestDanger?.subject
    ? {
        name: String(lowestDanger.subject.code || lowestDanger.subject.name || '').slice(0, 28),
        code: String(lowestDanger.subject.code || '').slice(0, 20),
        percentage: Math.max(0, Math.min(100, Math.round(Number(lowestDanger.stats?.percentage ?? 0)))),
        mustAttendHours: Math.max(
          0,
          Math.round(Number(lowestDanger.stats?.mustAttendHours ?? lowestDanger.stats?.mustAttendSessions ?? 0))
        ),
      }
    : null;

  const todayIso = getTodayLocal();
  const hasSubjects = Array.isArray(state?.subjects) && state.subjects.length > 0;
  if (!hasSubjects) {
    DAYS_MON_SAT.forEach((d) => {
      weekdayClassCounts[d] = 0;
    });
  }

  const resolvedStreak =
    streak !== null && Number.isFinite(Number(streak))
      ? Math.max(0, Math.round(Number(streak)))
      : calculateAttendanceStreak(state?.logs || {}, todayIso);

  const windowStart = addDays(todayIso, -2);
  const windowEnd = addDays(todayIso, 60);
  const offDateSet = new Set();
  (state?.holidays || []).forEach((h) => {
    if (h?.startDate && h?.endDate && h.endDate >= windowStart && h.startDate <= windowEnd) {
      const clampedStart = h.startDate > windowStart ? h.startDate : windowStart;
      const clampedEnd = h.endDate < windowEnd ? h.endDate : windowEnd;
      eachDateInRange(clampedStart, clampedEnd, 65).forEach((d) => offDateSet.add(d));
    }
  });
  // Also include dates where every scheduled class was marked Cancelled / No Class
  Object.entries(state?.logs || {}).forEach(([dateIso, entries]) => {
    if (dateIso < windowStart || dateIso > windowEnd) return;
    if (!Array.isArray(entries) || entries.length === 0) return;
    const allCancelled = entries.every(
      (e) => String(e?.status || '').toLowerCase() === 'cancelled'
    );
    if (allCancelled) offDateSet.add(dateIso);
  });
  const userHolidayDates = [...offDateSet].sort().slice(0, 62);

  const notif = state?.notifications || {};
  return {
    enabled: Boolean(notif.enabled),
    frequency: notif.frequency === '3x' ? '3x' : '2x',
    lockScreenStyle: notif.lockScreenStyle === 'discreet' ? 'discreet' : 'companion',
    companionId: state?.profile?.companionId === 'boy' ? 'boy' : 'girl',
    companionMode: state?.profile?.companionMode === 'quiet' ? 'quiet' : 'flirty',
    friendlyName: getFriendlyFirstName(
      state?.studentProfile?.name || state?.profile?.studentName,
      user?.displayName
    ),
    weekdayClassCounts,
    weekdayFirstClass,
    dangerSubjectsSummary,
    dangerSubject,
    presentStreak: resolvedStreak,
    holidayDates: userHolidayDates,
    userHolidayDates,
    lastCompletedDate: lastCompletedDate || notif.lastCompletedDate || null,
  };
}

export async function syncPushSubscription({
  uid,
  subscription,
  metadata,
  action = 'upsert',
  force = false,
  fetchImpl = null,
}) {
  if (!uid) return { ok: false, reason: 'missing_uid' };
  const safeUid = String(uid).trim();
  const payload = {
    uid: safeUid,
    action,
    subscription,
    ...(metadata || {}),
  };
  const hash = `${safeUid}:${computePushPayloadHash(payload)}`;
  const prevHash = _lastSyncedHashByUid.get(safeUid) || '';
  const isForced = force || action === 'delete';
  if (shouldSkipPushSync(hash, prevHash, isForced)) {
    return { ok: true, skipped: true, reason: 'deduplicated' };
  }
  const doFetch = fetchImpl || fetch;
  try {
    const resp = await doFetch('/api/push-subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await resp.json().catch(() => null)) || { ok: false };
    if (json?.ok && action !== 'delete') {
      _lastSyncedHashByUid.set(safeUid, hash);
    } else if (action === 'delete') {
      _lastSyncedHashByUid.delete(safeUid);
    }
    return json;
  } catch {
    return { ok: false, reason: 'network_error' };
  }
}

/**
 * Check real browser notification permission + PushManager subscription status and
 * sync transitions (`denied` or `missing_subscription`) cleanly with per-uid deduplication.
 * Never creates unnecessary docs for `default` users who never enabled push.
 */
export async function syncPushPermissionState({
  uid,
  previouslyEnabled = false,
  fetchImpl = null,
} = {}) {
  if (!uid || typeof window === 'undefined') return { ok: false, skipped: true, reason: 'no_user' };
  const permissionState =
    'Notification' in window ? String(Notification.permission || 'default') : 'unsupported';

  if (permissionState === 'denied') {
    return syncPushSubscription({
      uid,
      action: 'permission',
      subscription: null,
      metadata: {
        enabled: false,
        permissionState: 'denied',
        disabledReason: 'blocked_in_browser',
      },
      fetchImpl,
    });
  }

  if (permissionState === 'granted' && previouslyEnabled) {
    const activeSub = await getActivePushSubscription();
    if (!activeSub) {
      return syncPushSubscription({
        uid,
        action: 'permission',
        subscription: null,
        metadata: {
          enabled: false,
          permissionState: 'missing_subscription',
          disabledReason: 'subscription_lost',
        },
        fetchImpl,
      });
    }
  }

  return { ok: true, skipped: true, reason: 'no_transition', permissionState };
}

export async function sendTestPushNotification({
  uid,
  state,
  subjectSummary = null,
  user = null,
}) {
  const metadata = buildPushMetadata({ state, subjectSummary, user });
  const sub = await getActivePushSubscription();

  if (sub && getVapidPublicKey()) {
    try {
      const resp = await fetch('/api/push-subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test',
          uid: uid || 'local',
          subscription: sub.toJSON(),
          ...metadata,
        }),
      });
      const json = await resp.json().catch(() => null);
      if (json?.ok) return { ok: true, mode: 'server' };
    } catch {
      // Fallback to local notification below
    }
  }

  // Graceful local fallback when VAPID / server push isn't configured yet
  if (typeof window !== 'undefined' && 'Notification' in window) {
    let perm = Notification.permission;
    if (perm === 'default') perm = await Notification.requestPermission();
    if (perm === 'granted') {
      const title = metadata.lockScreenStyle === 'discreet' ? 'Bunkly' : 'Bunkly Check-In';
      const body =
        metadata.lockScreenStyle === 'discreet'
          ? 'Test reminder: 2 classes left to log today.'
          : metadata.companionMode === 'quiet'
          ? 'Test reminder: your daily attendance notifications are ready.'
          : `Test ping! Your ${metadata.frequency} daily reminders are all set, ${metadata.friendlyName}.`;
      try {
        const reg = await navigator.serviceWorker?.ready;
        if (reg?.showNotification) {
          await reg.showNotification(title, {
            body,
            icon: '/notif-icon.png',
            badge: '/notif-badge.png',
            tag: 'bunkly-test',
          });
          return { ok: true, mode: 'local_sw' };
        }
      } catch {
        // Fallback to Notification constructor
      }
      new Notification(title, { body, icon: '/notif-icon.png', badge: '/notif-badge.png' });
      return { ok: true, mode: 'local' };
    }
    return { ok: false, reason: 'permission_denied' };
  }

  return { ok: false, reason: 'unsupported' };
}
