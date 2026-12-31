// Pulling the Feed down at its top refreshes it, in the installed app. A browser does that itself.
// What it refreshes is in feed.js (window.__feed.again).
(function () {
  var A = window.__account;
  var app =
    navigator.standalone === true ||
    (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
  if (!A || !app) return;

  var FAR = 64; // how low the sign has to be when it is let go
  var root = document.documentElement;
  var sign = A.el("div", "fd-pull");
  var from = null; // where the finger went down
  var low = 0;
  var busy = false;
  root.classList.add("in-app"); // without the browser's own refresh, see feed.css
  sign.setAttribute("aria-hidden", "true");
  sign.appendChild(A.icon("refresh"));

  function put(to) {
    low = to;
    sign.style.transform = "translate(-50%, " + to + "px) rotate(" + to * 3 + "deg)";
    sign.style.opacity = Math.min(1, to / 40);
    sign.classList.toggle("fd-ready", to >= FAR);
  }

  function away() {
    sign.classList.remove("fd-held", "fd-spin");
    put(0);
  }

  function start(e) {
    from = null;
    if (busy || e.touches.length !== 1 || window.pageYOffset > 0) return;
    if (!window.__route || window.__route() !== "feed" || document.querySelector("dialog[open]"))
      return;
    if (e.target.closest && e.target.closest("textarea, input, #pill, .fn, .fd-tag")) return;
    from = { x: e.touches[0].clientX, y: e.touches[0].clientY, down: false };
  }

  function move(e) {
    if (!from) return;
    var x = e.touches[0].clientX - from.x;
    var y = e.touches[0].clientY - from.y;
    if (!from.down) {
      if (Math.abs(x) < 8 && Math.abs(y) < 8) return;
      // sideways, or up: not this
      if (y < Math.abs(x) * 1.5 || window.pageYOffset > 0) return void (from = null);
      from.down = true;
      document.body.appendChild(sign);
      sign.classList.add("fd-held");
    }
    put(Math.max(0, Math.min(96, (y - 8) * 0.5)));
  }

  function end(e) {
    if (!from || !from.down) return void (from = null);
    from = null;
    sign.classList.remove("fd-held");
    if (e.type === "touchcancel" || low < FAR) return away();
    busy = true;
    put(FAR);
    sign.classList.add("fd-spin");
    var since = Date.now();
    var working = window.__feed.again();
    (function wait() {
      var been = Date.now() - since;
      if (been < 600 || (working() && been < 12000)) return void setTimeout(wait, 100);
      busy = false;
      away();
    })();
  }

  document.addEventListener("touchstart", start, { passive: true });
  document.addEventListener("touchmove", move, { passive: true });
  document.addEventListener("touchend", end);
  document.addEventListener("touchcancel", end);
})();
