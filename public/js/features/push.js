// Notifications while the site is closed: turned on in Settings or on the notifications page.
// The worker that shows them is sw.js, what sends them src/push.js. Nothing of it loads before
// someone turns it on. Uses the parts account.js shares in window.__account.
(function () {
  var A = window.__account;
  if (!A) return;

  var KEPT = "furrest-push"; // who turned it on in this browser
  var can = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  var agent = navigator.userAgent;
  var apple =
    /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
  var app = navigator.standalone || matchMedia("(display-mode: standalone)").matches;

  function kept() {
    try {
      return localStorage.getItem(KEPT) || "";
    } catch (_) {
      return "";
    }
  }
  function keep(name) {
    try {
      if (name) localStorage.setItem(KEPT, name);
      else localStorage.removeItem(KEPT);
    } catch (_) {}
  }

  function bytes(text) {
    var plain = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(plain, function (c) {
      return c.charCodeAt(0);
    });
  }

  function here() {
    return navigator.serviceWorker.getRegistration("/").then(function (worker) {
      return worker ? worker.pushManager.getSubscription() : null;
    });
  }

  // true while this browser gets them for this account
  function isOn(name) {
    if (!can || Notification.permission !== "granted" || kept() !== name)
      return Promise.resolve(false);
    return here().then(Boolean, function () {
      return false;
    });
  }

  function signUp(key) {
    return navigator.serviceWorker
      .register("/sw.js")
      .then(function () {
        return navigator.serviceWorker.ready;
      })
      .then(function (worker) {
        var how = { userVisibleOnly: true, applicationServerKey: bytes(key) };
        return worker.pushManager.subscribe(how).catch(function (err) {
          // made with another key
          if (err.name !== "InvalidStateError") throw err;
          return worker.pushManager
            .getSubscription()
            .then(function (old) {
              return old.unsubscribe();
            })
            .then(function () {
              return worker.pushManager.subscribe(how);
            });
        });
      })
      .then(function (sub) {
        return A.api("feed/push", { on: true, sub: sub.toJSON() });
      });
  }

  function steps() {
    var box = A.dialog("Notifications");
    var rows = A.el("ol", "in-steps");
    [
      "Tap Share",
      "Tap Add to Home Screen",
      "Open Furrest from there",
      "Turn notifications on in Settings",
    ].forEach(function (step) {
      rows.appendChild(A.el("li", "", step));
    });
    box.appendChild(rows);
  }

  function turnOn(name) {
    // has to come first: it only works right after a press
    return Notification.requestPermission()
      .then(function (said) {
        if (said !== "granted") throw new Error("Allow notifications in your browser first.");
        return A.api("feed/push");
      })
      .then(function (got) {
        return signUp(got.key);
      })
      .then(
        function () {
          keep(name);
          return true;
        },
        function (err) {
          if (err.name === "AbortError" || err.name === "NotAllowedError")
            throw new Error("This browser didn\u2019t allow it.");
          throw err;
        }
      );
  }

  function turnOff() {
    keep("");
    return here().then(function (sub) {
      if (!sub) return false;
      return A.api("feed/push", { on: false, sub: sub.toJSON() })
        .catch(function () {})
        .then(function () {
          return sub.unsubscribe();
        })
        .then(function () {
          return false;
        });
    });
  }

  // The button for it, or null where it isn't possible. "failed" gets what went wrong,
  // "changed" whether it is on now.
  function button(name, failed, changed) {
    if (!can && !(apple && !app)) return null;
    var on = false;
    var btn = A.button("Turn on", false, function () {
      if (!can) return steps();
      btn.disabled = true;
      (on ? turnOff() : turnOn(name))
        .then(paint, failed)
        .then(function () {
          btn.disabled = false;
        });
    });
    function paint(now) {
      on = now;
      btn.textContent = on ? "Turn off" : "Turn on";
      btn.setAttribute("aria-label", btn.textContent + " notifications");
      if (changed) changed(on);
    }
    btn.setAttribute("aria-label", "Turn on notifications");
    isOn(name).then(paint);
    return btn;
  }

  // Once a day the address is sent again: browsers change it, and it belongs to one login
  function renew() {
    if (!can || !kept() || !A.hinted() || !A.mine) return;
    A.mine.then(
      function (me) {
        if (!me.name) return;
        isOn(me.name).then(function (on) {
          var day = new Date().toDateString();
          var mark = KEPT + "-at";
          try {
            if (!on || localStorage.getItem(mark) === day + me.name) return;
            A.api("feed/push")
              .then(function (got) {
                return signUp(got.key);
              })
              .then(
                function () {
                  localStorage.setItem(mark, day + me.name);
                },
                function () {}
              );
          } catch (_) {}
        });
      },
      function () {}
    );
  }
  window.addEventListener("furrest-account", function () {
    try {
      localStorage.removeItem(KEPT + "-at"); // another login
    } catch (_) {}
    setTimeout(renew, 0);
  });
  renew();

  window.__push = { button: button };
})();
