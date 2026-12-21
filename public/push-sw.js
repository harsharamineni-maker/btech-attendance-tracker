/**
 * public/push-sw.js
 *
 * Lightweight Standard Web Push (VAPID) handler imported by Workbox generateSW.
 * Keeps offline precaching untouched while handling background push & click events.
 */

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    if (event.data) {
      payload = event.data.json();
    }
  } catch {
    try {
      payload = { body: event.data?.text() || '' };
    } catch {
      payload = {};
    }
  }

  const title = payload.title || 'Bunkly';
  const body = payload.body || "Time for a quick check-in on today's classes.";
  const rawIcon = typeof payload.icon === 'string' ? payload.icon.trim() : '';
  const rawBadge = typeof payload.badge === 'string' ? payload.badge.trim() : '';
  const icon =
    !rawIcon || rawIcon === '/icon-192.png' || rawIcon.endsWith('.svg')
      ? '/notif-icon.png'
      : rawIcon;
  const badge =
    !rawBadge || rawBadge === '/icon-192.png' || rawBadge.endsWith('.svg')
      ? '/notif-badge.png'
      : rawBadge;
  const tag = payload.tag || 'bunkly-daily-reminder';
  const url = payload.url || '/';
  const type = payload.type || 'reminder';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge,
      tag,
      renotify: true,
      data: { url, type },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          try {
            const clientUrl = new URL(client.url);
            if (clientUrl.origin === self.location.origin) {
              if (clientUrl.pathname !== targetUrl && 'navigate' in client) {
                client.navigate(targetUrl).catch(() => {});
              }
              return client.focus();
            }
          } catch {
            return client.focus();
          }
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
