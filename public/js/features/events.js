(function () {
  var $ = function (i) { return document.getElementById("ev-" + i); };
  var events = [], now = new Date(), month = new Date(now.getFullYear(), now.getMonth(), 1), day = 0;
  function el(tag, text, parent) { var n = document.createElement(tag); n.textContent = text; parent.appendChild(n); return n; }
  function draw() {
    var y = month.getFullYear(), m = month.getMonth(), grid = $("grid"), list = $("list");
    var inMonth = events.filter(function (e) { var d = new Date(e.start); return d.getFullYear() === y && d.getMonth() === m; });
    $("month").textContent = month.toLocaleDateString("en", { month: "long", year: "numeric" });
    grid.innerHTML = list.innerHTML = "";
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach(function (d) { el("b", d, grid); });
    for (var i = 0; i < month.getDay(); i++) el("span", "", grid);
    for (var n = 1; n <= new Date(y, m + 1, 0).getDate(); n++) (function (n) {
      var b = el("button", n, grid);
      var has = inMonth.some(function (e) { return new Date(e.start).getDate() === n; });
      b.type = "button";
      b.className = "btn qbtn " + (has ? "btn-primary qbtn-lit" : "btn-ghost qbtn-dark");
      if (n === day) b.className += " on";
      b.setAttribute("aria-pressed", n === day);
      b.onclick = function () { day = day === n ? 0 : n; draw(); };
    })(n);
    var shown = inMonth.filter(function (e) { return !day || new Date(e.start).getDate() === day; });
    if (!shown.length) el("p", "No events.", list).className = "card";
    shown.forEach(function (e) {
      var a = el("article", "", list);
      a.className = "card";
      el("h3", e.title, a);
      el("div", [e.type, e.artists].filter(Boolean).join(" · "), a);
      el("div", new Date(e.start).toLocaleString("en", { dateStyle: "full", timeStyle: "short" }), a);
      if (e.place) el("div", e.place, a);
      if (e.details) el("p", e.details, a);
      if (/^https?:/i.test(e.link)) { var l = el("a", e.link, a); l.href = e.link; l.rel = "noopener nofollow"; l.target = "_blank"; }
    });
  }
  function move(by) { month = new Date(month.getFullYear(), month.getMonth() + by, 1); day = 0; draw(); }
  $("prev").onclick = function () { move(-1); };
  $("next").onclick = function () { move(1); };
  draw();
  function load() {
    fetch("/api/events").then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) { events = d.events; draw(); })
      .catch(function () {
      // framed like the "No events." message
        $("list").innerHTML = "";
        el("p", "Couldn\u2019t load events.", $("list")).className = "card";
      });
  }
  function maybeLoad() { if (window.__route && window.__route() === "events") load(); }
  window.__loadEvents = load; // fetched before the page glides up to Events
  window.addEventListener("hashchange", maybeLoad);
  maybeLoad();
  $("form").onsubmit = function (ev) {
    ev.preventDefault();
    var f = ev.target, b = f.querySelector("button[type=submit], button:not([type])"), data = Object.fromEntries(new FormData(f));
    data.start = new Date(data.date + "T" + data.time).getTime();
    b.disabled = true;
    fetch("/api/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d.ok) f.reset(); $("status").textContent = d.ok ? "Request sent." : d.error; })
      .catch(function () { $("status").textContent = "Couldn\u2019t send. Try again."; })
      .then(function () { b.disabled = false; });
  };
})();
