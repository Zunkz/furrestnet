/* ============================================================
   Path routing: /home, /radio and /rules instead of #home, #radio, #rules.
   Works from the domain root or a sub-folder (e.g. /Furrest/).
   When the page is opened straight from disk (file://) it loads radio/index.html
   etc. instead, because browsers block URL changes there (no animation, no #).
   Must be the FIRST script in <head>: it sets <base> so relative assets load
   from the site folder even on /radio/ or /rules/. Exposes __route() and __go(view).
   ============================================================ */
(function () {
  var views = ["home", "radio", "rules"];
  var fileMode = location.protocol === "file:";
  var parts = location.pathname.replace(/\/[^\/]*\.html?$/i, "").replace(/\/+$/, "").split("/");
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
    return views.indexOf(p) > -1 ? p : "home";
  }
  function route() {
    return pathView();
  }
  function go(v) {
    if (views.indexOf(v) < 0) v = "home";
    if (fileMode) {
      /* opened from disk: browsers block URL changes, so load the real folder page (no #) */
      if (route() !== v) location.href = base + v + "/index.html";
      return;
    }
    try {
      history.pushState(null, "", base + v + location.search);
    } catch (_) {
      location.href = base + v;
      return;
    }
    window.dispatchEvent(new Event("hashchange"));
  }
  window.__route = route;
  window.__go = go;

  /* legacy links like /#radio -> /radio */
  var old = (location.hash || "").slice(1);
  if (!fileMode && views.indexOf(old) > -1) {
    try {
      history.replaceState(null, "", base + old + location.search);
    } catch (_) {}
  }

  window.addEventListener("popstate", function () {
    if (!fileMode) window.dispatchEvent(new Event("hashchange"));
  });

  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    var m = /^(home|radio|rules)$/.exec(a.getAttribute("href"));
    if (!m) return;
    e.preventDefault();
    go(m[1]);
  });
})();
