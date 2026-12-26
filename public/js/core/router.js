window.T = function (k, d, v) {
  var o = window.FURREST_TEXT, s = o && Object.prototype.hasOwnProperty.call(o, k) ? String(o[k]) : d;
  if (v) for (var n in v) s = s.split("{" + n + "}").join(v[n]);
  return s;
};
window.TA = function (k, d, v) { return window.T(k, d, v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); };
(function () {
  var views = ["home", "radio", "rules", "events", "music"];
  var fileMode = location.protocol === "file:";
  var parts = location.pathname.replace(/\/[^\/]*\.html?$/i, "").replace(/\/+$/, "").split("/");
  var onArtist = false;
  if (parts.length > 2 && parts[parts.length - 2].toLowerCase() === "artist") { parts.pop(); parts.pop(); onArtist = true; }
  if (parts.length > 1 && parts[parts.length - 1].toLowerCase() === "request" && parts[parts.length - 2].toLowerCase() === "music") parts.pop();
  if (parts.length > 2 && parts[parts.length - 1].toLowerCase() === "request" && parts[parts.length - 2].toLowerCase() === "index" && parts[parts.length - 3].toLowerCase() === "music") parts.pop();
  if (parts.length > 1 && parts[parts.length - 1].toLowerCase() === "index" && parts[parts.length - 2].toLowerCase() === "music") parts.pop();
  if (parts.length > 3 && /^\d+$/.test(parts[parts.length - 1]) && parts[parts.length - 2].toLowerCase() === "events" && parts[parts.length - 3].toLowerCase() === "music") parts.pop();
  if (parts.length > 2 && parts[parts.length - 1].toLowerCase() === "events" && parts[parts.length - 2].toLowerCase() === "music") parts.splice(-2);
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
    if (/^artist\/[^\/]+$/i.test(p)) return "music";
    if (p === "music" || p === "music/request") return "radio";
    if (p === "music/index" || p === "music/index/request") return "music";
    if (/^music\/events(\/\d+)?$/.test(p)) return "events";
    return p === "rules" ? p : "home";
  }
  function pathOf(v) {
    return v === "music" ? "music/index/" : v === "radio" ? "music" : v === "events" ? "music/events" : v;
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
    dropLayers();
    try {
      history.pushState(null, "", base + pathOf(v) + location.search);
    } catch (_) {
      location.href = base + pathOf(v);
      return;
    }
    window.dispatchEvent(new Event("hashchange"));
    hit(v);
  }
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
        if (pendingBack > 0) { pendingBack--; if (opts.open) history.replaceState(history.state, "", opts.open); }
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
  try {
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        var d = m.target;
        if (!d || d.tagName !== "DIALOG" || !d.classList.contains("mx-prof")) return;
        if (d.open && !d._lyr) {
          var sp = new URLSearchParams(location.search), keep = new URLSearchParams();
          sp.forEach(function (v, k) { if (k.toLowerCase() !== "artist") keep.append(k, v); });
          var tail = keep.toString(), pn = /(^|\/)artist\/[^\/]+\/?$/i.test(location.pathname) ? (window.__mxHome || base + "music/index/") : location.pathname, o = { base: pn + (tail ? "?" + tail : "") + location.hash, open: location.pathname + location.search + location.hash };
          d._lyr = window.__layer(function () { d._lyr = null; if (d.open) d.close(); }, o);
        }
        else if (!d.open && d._lyr) { var f = d._lyr; d._lyr = null; f(); }
      });
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["open"], subtree: true });
  } catch (_) {}
  function hit(v) {
    try { if (!fileMode && navigator.sendBeacon) navigator.sendBeacon("/api/hit?v=" + v); } catch (_) {}
  }
  if (!fileMode && !onArtist && route() === "music" && !/(\/|\.html?)$/i.test(location.pathname)) {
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
    if (popUsed) { popUsed = false; return; }
    window.dispatchEvent(new Event("hashchange")); hit(route());
  });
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
  document.addEventListener("pointerdown", function (e) {
    var m = menuEls();
    if (m.mb && m.pl && m.pl.contains(e.target) && getComputedStyle(m.mb).display !== "none") e.stopPropagation();
  }, true);

  function linkHit(e) {
    try {
      if (fileMode || !navigator.sendBeacon || (e.type === "auxclick" && e.button !== 1)) return;
      var a = e.target.closest && e.target.closest("a[href]");
      if (!a || !/^https?:/i.test(a.href) || a.hostname === location.hostname) return;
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
    var m = /^(home|music|rules|music\/events|music\/index)\/?$/.exec(a.getAttribute("href"));
    if (!m) return;
    e.preventDefault();
    var tv = m[1] === "music/index" ? "music" : m[1] === "music" ? "radio" : m[1] === "music/events" ? "events" : m[1];
    // Radio and the Index are one page: moving between them scrolls and leaves the address as it is
    if (!fileMode && window.__gateTo && route() === "radio" && tv === "music" && document.getElementById("music").classList.contains("on")) { window.__gateTo("index"); return; }
    if (!fileMode && tv === "events" && route() === "radio" && window.__glideEvents && window.__glideEvents()) return;
    go(tv);
  });
})();
