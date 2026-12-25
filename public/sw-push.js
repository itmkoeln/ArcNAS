/* ArctisOS NAS v2.78.0 — PWA Web-Push Notification Handler */
self.addEventListener('push', (event) => {
  let payload = {
    title: 'ArctisOS NAS Alarm',
    body: 'Es liegt ein neues System-Ereignis vor.',
    tag: 'arctisos-alert',
    severity: 'warn',
    url: '/',
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = { ...payload, ...parsed };
      }
    }
  } catch {
    try {
      const text = event.data ? event.data.text() : '';
      if (text) payload.body = text;
    } catch {
      // Fallback to default payload
    }
  }

  const options = {
    body: String(payload.body || ''),
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: String(payload.tag || 'arctisos-alert'),
    renotify: payload.severity === 'crit',
    requireInteraction: payload.severity === 'crit',
    data: {
      url: typeof payload.url === 'string' && payload.url.startsWith('/') ? payload.url : '/',
      severity: payload.severity || 'warn',
      timestamp: Date.now(),
    },
  };

  event.waitUntil(self.registration.showNotification(String(payload.title || 'ArctisOS NAS'), options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/') || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
