// public/sw.js
self.addEventListener('push', function (event) {
  if (!event.data) return;

  try {
    const data = event.data.json();
    
    const options = {
      body: data.body || 'You have a new pickup mission available!',
      icon: '/assets/aistudio/logo_2d1c7cab.jpeg',
      badge: '/assets/aistudio/logo_2d1c7cab.jpeg',
      vibrate: [200, 100, 200, 100, 200, 100, 400],
      data: {
        url: data.url || '/'
      },
      actions: [
        { action: 'open', title: 'OPEN DASHBOARD' }
      ],
      tag: 'new-mission-alert',
      requireInteraction: true
    };

    event.waitUntil(
      self.registration.showNotification(data.title || 'ZAMDEY MISSION', options)
    );
  } catch (err) {
    console.error('Push handling failed:', err);
  }
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});