(function () {
  var views = ["home", "radio", "rules", "music"];
  var fileMode = location.protocol === "file:";
  var parts = location.pathname.replace(/\/[^\/]*\.html?$/i, "").replace(/\/+$/, "").split("/");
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
    if (p === "radio/index") return "music";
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
    if (!fileMode) window.dispatchEvent(new Event("hashchange"));
  });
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
