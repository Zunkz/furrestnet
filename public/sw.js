// Shows notifications while the site is closed. Only there for who turned them on
// (js/features/push.js); what they say comes from src/push.js.
self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("push", function (e) {
  var note = {};
  try {
    note = e.data.json();
  } catch (_) {}
  e.waitUntil(
    self.registration.showNotification(note.title || "The Furrest", {
      body: note.body || "",
      icon: note.icon || "/assets/icons/app-192.png",
      tag: note.tag || undefined,
      data: { url: note.url || "/notifications" },
    })
  );
});

self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var address = new URL(e.notification.data.url, self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (open) {
      // never in a page where something is being written
      var there = open.filter(function (one) {
        return one.url === address;
      })[0];
      return there ? there.focus() : self.clients.openWindow(address);
    })
  );
});
