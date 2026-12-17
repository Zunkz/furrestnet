(function () {
  var views = ["home", "radio", "rules", "music"];
  var fileMode = location.protocol === "file:";
  var parts = location.pathname.replace(/\/[^\/]*\.html?$/i, "").replace(/\/+$/, "").split("/");
  // /radio/index/request is the Music Index page with its request form open
  // /radio/request is the Radio page with its request panel open
  if (parts.length > 1 && parts[parts.length - 1].toLowerCase() === "request" && parts[parts.length - 2].toLowerCase() === "radio") parts.pop();
  if (parts.length > 2 && parts[parts.length - 1].toLowerCase() === "request" && parts[parts.length - 2].toLowerCase() === "index" && parts[parts.length - 3].toLowerCase() === "radio") parts.pop();
  if (parts.length > 1 && parts[parts.length - 1].toLowerCase() === "index" && parts[parts.length - 2].toLowerCase() === "radio") parts.pop();
  if (views.indexOf(parts[parts.length - 1].toLowerCase()) > -1) parts.pop();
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
    if (p === "radio/request") return "radio";
    if (p === "radio/index" || p === "radio/index/request") return "music";
    return views.indexOf(p) > -1 ? p : "home";
  }
  function pathOf(v) {
    return v === "music" ? "radio/index/" : v;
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
    try {
      history.pushState(null, "", base + pathOf(v) + location.search);
    } catch (_) {
      location.href = base + pathOf(v);
      return;
    }
    window.dispatchEvent(new Event("hashchange"));
    hit(v);
  }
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
    if (!fileMode) { window.dispatchEvent(new Event("hashchange")); hit(route()); }
  });
  // Mobile menu: the nav links sit in a dropdown opened by #menuBtn (see css/mobile-menu.css). The button is hidden on wider screens.
  function menuEls() { return { mb: document.getElementById("menuBtn"), pl: document.getElementById("pill") }; }
  function setMenu(on) {
    var m = menuEls();
    if (!m.mb || !m.pl) return;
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
    var m = /^(home|radio|rules|radio\/index)\/?$/.exec(a.getAttribute("href"));
    if (!m) return;
    e.preventDefault();
    go(m[1] === "radio/index" ? "music" : m[1]);
  });
})();
