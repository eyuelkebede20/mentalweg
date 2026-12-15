/* Imported into the Workbox-generated service worker (see vite.config.ts importScripts). */
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { title: 'Appointment update', body: event.data ? event.data.text() : '' };
  }
  const title = payload.title || 'Appointment update';
  const data = payload.data || {};
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || '',
      icon: '/adminme/pwa-192x192.png',
      badge: '/adminme/pwa-192x192.png',
      tag: data.sessionId ? `session-${data.sessionId}` : undefined,
      data,
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/adminme/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin + '/adminme') && 'focus' in client) {
          client.navigate(target).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});

// Clear the offline data copy when the app signs out.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CLEAR_ADMIN_CACHE') {
    event.waitUntil(caches.delete('admin-api-snapshot'));
  }
});
