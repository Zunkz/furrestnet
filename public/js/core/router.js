// Texts that scripts put on the page: T("key", "original", { name: value }) gives the text edited in the admin panel (window.FURREST_TEXT, put on the page by the Worker) or the original; TA() is the same for use inside HTML attributes.
window.T = function (k, d, v) {
  var o = window.FURREST_TEXT, s = o && Object.prototype.hasOwnProperty.call(o, k) ? String(o[k]) : d;
  if (v) for (var n in v) s = s.split("{" + n + "}").join(v[n]);
  return s;
};
window.TA = function (k, d, v) { return window.T(k, d, v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); };
(function () {
  var views = ["home", "radio", "rules", "music"];
  var fileMode = location.protocol === "file:";
  var parts = location.pathname.replace(/\/[^\/]*\.html?$/i, "").replace(/\/+$/, "").split("/");
  // The Radio page lives at /music and the Music Index at /music/index (the views are still called "radio" and "music" inside the code).
  // /music/index/request is the Music Index page with its request form open
  // /music/request is the Radio page with its request panel open
  if (parts.length > 1 && parts[parts.length - 1].toLowerCase() === "request" && parts[parts.length - 2].toLowerCase() === "music") parts.pop();
  if (parts.length > 2 && parts[parts.length - 1].toLowerCase() === "request" && parts[parts.length - 2].toLowerCase() === "index" && parts[parts.length - 3].toLowerCase() === "music") parts.pop();
  if (parts.length > 1 && parts[parts.length - 1].toLowerCase() === "index" && parts[parts.length - 2].toLowerCase() === "music") parts.pop();
  if (["home", "music", "rules"].indexOf(parts[parts.length - 1].toLowerCase()) > -1) parts.pop();
  var base = parts.join("/") + "/";
  try {
    var b = document.createElement("base");
    b.href = base;
    document.head.insertBefore(b, document.head.firstChild);
  } catch (_) {}
  function pathView() {
    var p = location.pathname;
    if (p.indexOf(base) === 0) p = p.slice(base.length);
    p = p.replace(/(^|\/)[^\/]*\.html?$/i, "").replace(/^\/+|\/+$/g, "").toLowerCase();
    if (p === "music" || p === "music/request") return "radio";
    if (p === "music/index" || p === "music/index/request") return "music";
    return p === "rules" ? "rules" : "home";
  }
  function pathOf(v) {
    return v === "music" ? "music/index/" : v === "radio" ? "music" : v;
  }
  function route() {
    return pathView();
  }
  function go(v) {
    if (views.indexOf(v) < 0) v = "home";
    if (fileMode) {
      if (route() !== v) location.href = base + pathOf(v) + "/index.html";
      return;
    }
    dropLayers(); // popups closed by a page switch keep no history entry of their own
    try {
      history.pushState(null, "", base + pathOf(v) + location.search);
    } catch (_) {
      location.href = base + pathOf(v);
      return;
    }
    window.dispatchEvent(new Event("hashchange"));
    hit(v);
  }
  // Popups and panels are history layers: opening one adds a history entry, so the browser's Back button closes it,
  // and closing it by hand takes the entry away again.  var done = __layer(close, { base, open, adopt }); ... call done() when the popup closed by itself.
  //   close()  hides the popup (nothing else: no address or history work).
  //   base / open  the page address while it is closed / open (leave out when the popup has no address of its own).
  //   adopt  the history entry is already there (the popup was opened by Back / Forward).
  var layers = [], pendingBack = 0, backTimer = 0, ignorePop = 0, popUsed = false;
  var canPush = !fileMode && !!(window.history && history.pushState);
  function flushBack() {
    backTimer = 0;
    var n = pendingBack;
    pendingBack = 0;
    if (n && canPush) { ignorePop++; try { history.go(-n); } catch (_) { ignorePop--; } }
  }
  function dropLayers() { layers.forEach(function (l) { l.gone = true; }); layers.length = 0; pendingBack = 0; }
  window.__layer = function (close, opts) {
    opts = opts || {};
    var L = { close: close, pushed: false, gone: false };
    layers.push(L);
    if (canPush && !opts.adopt) {
      try {
        if (pendingBack > 0) { pendingBack--; if (opts.open) history.replaceState(history.state, "", opts.open); } // takes over the entry of a popup closed a moment ago
        else {
          if (opts.base) history.replaceState(history.state, "", opts.base);
          history.pushState({ layer: 1 }, "", opts.open || location.href);
        }
        L.pushed = true;
      } catch (_) {}
    } else if (opts.adopt) L.pushed = true;
    return function () {
      if (L.gone) return;
      L.gone = true;
      var i = layers.indexOf(L);
      if (i > -1) layers.splice(i, 1);
      if (L.pushed && canPush) { pendingBack++; if (!backTimer) backTimer = setTimeout(flushBack, 0); }
    };
  };
  window.addEventListener("popstate", function () {
    popUsed = false;
    if (ignorePop) { ignorePop--; popUsed = true; return; }
    var L = layers.pop();
    if (L) { L.gone = true; popUsed = true; try { L.close(); } catch (_) {} }
  });
  // the artist profile pop-up is a <dialog>: every time one opens it becomes a layer
  try {
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        var d = m.target;
        if (!d || d.tagName !== "DIALOG" || !d.classList.contains("mx-prof")) return;
        if (d.open && !d._lyr) {
          // the page address already names the artist; the entry before the pop-up should be the list without it
          var sp = new URLSearchParams(location.search), keep = new URLSearchParams();
          sp.forEach(function (v, k) { if (k.toLowerCase() !== "artist") keep.append(k, v); });
          var tail = keep.toString(), o = { base: location.pathname + (tail ? "?" + tail : "") + location.hash, open: location.pathname + location.search + location.hash };
          d._lyr = window.__layer(function () { d._lyr = null; if (d.open) d.close(); }, o);
        }
        else if (!d.open && d._lyr) { var f = d._lyr; d._lyr = null; f(); }
      });
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["open"], subtree: true });
  } catch (_) {}
  // In-app page switches never reload the page, so tell the Worker (for the admin Analytics tab). Full loads are counted there already.
  function hit(v) {
    try { if (!fileMode && navigator.sendBeacon) navigator.sendBeacon("/api/hit?v=" + v); } catch (_) {}
  }
  if (!fileMode && route() === "music" && !/(\/|\.html?)$/i.test(location.pathname)) {
    try {
      history.replaceState(null, "", location.pathname + "/" + location.search + location.hash);
    } catch (_) {}
  }
  window.__route = route;
  window.__go = go;
  var old = (location.hash || "").slice(1);
  if (!fileMode && views.indexOf(old) > -1) {
    try {
      history.replaceState(null, "", base + pathOf(old) + location.search);
    } catch (_) {}
  }
  window.addEventListener("popstate", function () {
    if (fileMode) return;
    if (popUsed) { popUsed = false; return; } // Back only closed a popup
    window.dispatchEvent(new Event("hashchange")); hit(route());
  });
  // Mobile menu: the nav links sit in a dropdown opened by #menuBtn (see css/mobile-menu.css). The button is hidden on wider screens.
  function menuEls() { return { mb: document.getElementById("menuBtn"), pl: document.getElementById("pill") }; }
  var menuDone = null;
  function setMenu(on) {
    var m = menuEls();
    if (!m.mb || !m.pl) return;
    if (on && !menuDone) menuDone = window.__layer(function () { menuDone = null; setMenu(false); });
    else if (!on && menuDone) { var d = menuDone; menuDone = null; d(); }
    m.pl.classList.toggle("open", on);
    m.mb.setAttribute("aria-expanded", String(on));
    m.mb.setAttribute("aria-label", on ? "Close menu" : "Open menu");
  }
  document.addEventListener("click", function (e) {
    var m = menuEls();
    if (!m.mb || !m.pl) return;
    if (m.mb.contains(e.target)) setMenu(!m.pl.classList.contains("open"));
    else if (m.pl.classList.contains("open") && (!m.pl.contains(e.target) || (e.target.closest && e.target.closest("a")))) setMenu(false);
  });
  document.addEventListener("keydown", function (e) {
    var m = menuEls();
    if (e.key === "Escape" && m.pl && m.pl.classList.contains("open")) { setMenu(false); m.mb.focus(); }
  });
  window.addEventListener("hashchange", function () { setMenu(false); });
  window.addEventListener("resize", function () { var m = menuEls(); if (m.mb && getComputedStyle(m.mb).display === "none") setMenu(false); });
  // In the dropdown the links are stacked, so the sideways "drag the highlight" gesture of the old bottom bar is switched off.
  document.addEventListener("pointerdown", function (e) {
    var m = menuEls();
    if (m.mb && m.pl && m.pl.contains(e.target) && getComputedStyle(m.mb).display !== "none") e.stopPropagation();
  }, true);

  // Outbound link clicks for the admin Analytics tab: artist links in the Music Index, and the buttons on the Radio page.
  function linkHit(e) {
    try {
      if (fileMode || !navigator.sendBeacon || (e.type === "auxclick" && e.button !== 1)) return;
      var a = e.target.closest && e.target.closest("a[href]");
      if (!a || !/^https?:/i.test(a.href) || a.hostname === location.hostname) return;
      // a plain click on a button with a dropdown only opens the menu; the option picked there is what gets counted
      if (a.hasAttribute("aria-haspopup") && e.type === "click" && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return;
      var artist = a.getAttribute("data-artist");
      if (artist) { navigator.sendBeacon("/api/hit?c=artist&n=" + encodeURIComponent(artist) + "&p=" + encodeURIComponent(a.getAttribute("data-p") || a.hostname)); return; }
      var main = a.closest("main.view");
      if ((main && main.id === "radio") || a.closest(".rmenu")) navigator.sendBeacon("/api/hit?c=radio&l=" + encodeURIComponent(a.getAttribute("data-l") || "") + "&h=" + encodeURIComponent(a.hostname));
    } catch (_) {}
  }
  document.addEventListener("click", linkHit, true);
  document.addEventListener("auxclick", linkHit, true);
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    var m = /^(home|music|rules|music\/index)\/?$/.exec(a.getAttribute("href"));
    if (!m) return;
    e.preventDefault();
    go(m[1] === "music/index" ? "music" : m[1] === "music" ? "radio" : m[1]);
  });
})();
