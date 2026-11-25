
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
