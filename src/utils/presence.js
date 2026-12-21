/**
 * src/utils/presence.js
 *
 * Ultra-light online presence heartbeat & pure formatting helpers.
 * Guardrails:
 * - Never writes when `document.visibilityState !== 'visible'` or offline
 * - Refreshes at most once every 2 minutes (120_000 ms) while active
 * - Throttles tab-resume writes to at most once every 30 seconds
 * - Waits 45s after tab hidden before marking offline (eliminates brief tab-switch flapping)
 * - Uses 4-minute (240_000 ms) online window and logs errors cleanly
 */

export const PRESENCE_HEARTBEAT_MS = 120_000;
export const PRESENCE_ONLINE_WINDOW_MS = 240_000;
export const PRESENCE_RESUME_THROTTLE_MS = 30_000;
export const PRESENCE_HIDDEN_GRACE_MS = 45_000;

export function parsePresenceMs(val) {
  if (!val) return 0;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.seconds === 'number') {
    const ns = typeof val.nanoseconds === 'number' ? val.nanoseconds : 0;
    return val.seconds * 1000 + Math.round(ns / 1e6);
  }
  const parsed = Date.parse(String(val));
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Pure check: returns true if lastSeenAt (or clientUpdatedAt fallback) is within
 * 4 minutes (240_000 ms) and state !== 'offline'.
 */
export function isUserOnline(presence, nowMs = Date.now()) {
  if (!presence || typeof presence !== 'object') return false;
  if (presence.state === 'offline') return false;
  const lastSeenMs =
    parsePresenceMs(presence.lastSeenAt) || parsePresenceMs(presence.clientUpdatedAt);
  if (!lastSeenMs) return false;
  const ageMs = nowMs - lastSeenMs;
  return ageMs <= PRESENCE_ONLINE_WINDOW_MS && ageMs >= -120_000;
}

/**
 * Pure label helper returning "Online now", "Active 5m ago", "Active 2h ago", or "Offline".
 */
export function formatLastSeen(presence, nowMs = Date.now()) {
  if (isUserOnline(presence, nowMs)) return 'Online now';
  const lastSeenMs =
    parsePresenceMs(presence?.lastSeenAt) || parsePresenceMs(presence?.clientUpdatedAt);
  if (!lastSeenMs) return 'Offline';
  const diffSec = Math.max(0, Math.floor((nowMs - lastSeenMs) / 1000));
  if (diffSec < 60) return 'Active just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Active ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Active ${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays <= 7) return `Active ${diffDays}d ago`;
  return 'Offline';
}

/**
 * Build clean 1-2 character avatar fallback initials (e.g. "Tejas Patel" -> "TP", "Karan" -> "K").
 */
export function getInitials(name = '') {
  const cleaned = String(name || '')
    .trim()
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ');
  if (!cleaned) return '?';
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return parts[0].slice(0, 1).toUpperCase();
}

/**
 * Wire a low-write visibility-aware presence heartbeat to Firestore.
 * Uses `makeTimestamp()` (e.g. Firestore `serverTimestamp`) alongside `clientUpdatedAt: Date.now()`
 * to prevent client clock skew from making active devices look offline.
 */
export function startPresenceHeartbeat({ writePresence, makeTimestamp = () => Date.now() }) {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof writePresence !== 'function') {
    return () => {};
  }

  let intervalId = null;
  let hiddenOfflineTimer = null;
  let lastOnlineWriteMs = 0;
  let disposed = false;

  const isVisible = () => document.visibilityState === 'visible';
  const isOnlineNet = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);

  const clearHiddenTimer = () => {
    if (hiddenOfflineTimer !== null) {
      window.clearTimeout(hiddenOfflineTimer);
      hiddenOfflineTimer = null;
    }
  };

  const sendOnline = (force = false) => {
    if (disposed || !isVisible() || !isOnlineNet()) return;
    const now = Date.now();
    if (!force && now - lastOnlineWriteMs < PRESENCE_RESUME_THROTTLE_MS) return;
    lastOnlineWriteMs = now;
    try {
      Promise.resolve(
        writePresence({
          state: 'online',
          lastSeenAt: makeTimestamp(),
          clientUpdatedAt: now,
        })
      ).catch((err) => {
        console.error('[presence] Failed to write online heartbeat:', err?.code || err?.message || err);
      });
    } catch (err) {
      console.error('[presence] Sync error writing online heartbeat:', err?.message || err);
    }
  };

  const sendOffline = () => {
    if (!isOnlineNet()) return;
    const now = Date.now();
    try {
      Promise.resolve(
        writePresence({
          state: 'offline',
          lastSeenAt: makeTimestamp(),
          clientUpdatedAt: now,
        })
      ).catch((err) => {
        console.error('[presence] Failed to write offline state:', err?.code || err?.message || err);
      });
    } catch (err) {
      console.error('[presence] Sync error writing offline state:', err?.message || err);
    }
  };

  const startInterval = () => {
    if (intervalId !== null || disposed) return;
    intervalId = window.setInterval(() => {
      if (isVisible() && isOnlineNet()) {
        sendOnline(true);
      }
    }, PRESENCE_HEARTBEAT_MS);
  };

  const stopInterval = () => {
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  };

  const handleVisibilityChange = () => {
    if (isVisible()) {
      clearHiddenTimer();
      sendOnline(false);
      startInterval();
    } else {
      stopInterval();
      clearHiddenTimer();
      // Grace period avoids flipping offline on quick tab switches or notification checks
      hiddenOfflineTimer = window.setTimeout(() => {
        hiddenOfflineTimer = null;
        if (!isVisible()) sendOffline();
      }, PRESENCE_HIDDEN_GRACE_MS);
    }
  };

  const handlePageHide = () => {
    clearHiddenTimer();
    stopInterval();
    sendOffline();
  };

  if (isVisible()) {
    sendOnline(true);
    startInterval();
  }

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pagehide', handlePageHide);

  return () => {
    disposed = true;
    clearHiddenTimer();
    stopInterval();
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('pagehide', handlePageHide);
    sendOffline();
  };
}
