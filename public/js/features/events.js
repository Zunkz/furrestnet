(function () {
  var $ = function (i) { return document.getElementById("ev-" + i); };
  var events = [], now = new Date(), month = new Date(now.getFullYear(), now.getMonth(), 1), day = 0;
  function el(tag, text, parent) { var n = document.createElement(tag); n.textContent = text; parent.appendChild(n); return n; }
  // Tagged artists: names from the Music Index, shown as cards that open the artist's pop-up
  var src = document.currentScript.src, vq = src.indexOf("?") > -1 ? src.slice(src.indexOf("?")) : "";
  var tags = [], pics = {}, waiting = null;
  var input = $("artists"), sug = $("sug"), chips = $("tags");
  function withArtists(cb) {
    if (window.FM_ARTISTS) return cb();
    if (waiting) return waiting.push(cb);
    waiting = [cb];
    var s = document.createElement("script");
    s.src = "js/data/artists.js" + vq;
    s.onload = function () { var l = waiting; waiting = null; l.forEach(function (f) { f(); }); };
    s.onerror = function () { waiting = null; s.remove(); };
    document.head.appendChild(s);
  }
  function find(name) {
    var l = String(name).trim().toLowerCase();
    return (window.FM_ARTISTS || []).filter(function (r) { return r[0].toLowerCase() === l; })[0];
  }
  function drawTags() {
    chips.innerHTML = "";
    tags.forEach(function (t) {
      var b = el("button", t + " \u00d7", chips);
      b.type = "button";
      b.setAttribute("aria-label", "Remove " + t);
      b.onclick = function () { tags.splice(tags.indexOf(t), 1); drawTags(); };
    });
  }
  function add(name) { if (tags.indexOf(name) < 0 && tags.length < 20) tags.push(name); drawTags(); }
  // the box can hold several names with commas; suggestions follow the last one
  function parts() { return input.value.split(","); }
  function matches() {
    var q = parts().pop().trim().toLowerCase();
    if (!q) return [];
    return (window.FM_ARTISTS || []).map(function (r) { return r[0]; })
      .filter(function (n) { return n.toLowerCase().indexOf(q) > -1 && tags.indexOf(n) < 0; })
      .sort(function (a, b) { return (a.toLowerCase().indexOf(q) - b.toLowerCase().indexOf(q)) || a.length - b.length; })
      .slice(0, 6);
  }
  function pick(name) {
    var p = parts(); p.pop();
    input.value = p.join(",").trim();
    add(name); sug.innerHTML = ""; input.focus();
  }
  function suggest() {
    sug.innerHTML = "";
    matches().forEach(function (n) {
      var b = el("button", n, sug);
      b.type = "button";
      b.onclick = function () { pick(n); };
    });
  }
  input.addEventListener("focus", function () { withArtists(suggest); });
  input.addEventListener("input", function () { withArtists(suggest); });
  input.addEventListener("keydown", function (e) {
    var m = e.key === "Enter" && matches()[0];
    if (m) { e.preventDefault(); pick(m); }
  });
  function artistCard(name, parent) {
    var r = find(name), b = el(r ? "button" : "div", "", parent);
    b.className = "ev-art";
    var pic = el("span", "", b); pic.className = "ev-pic";
    var text = el("span", "", b);
    el("strong", r ? r[0] : name, text);
    if (!r) return;
    b.type = "button";
    if (r[1]) el("small", r[1].split(",").slice(0, 3).join(" \u00b7 "), text);
    b.onclick = function () { if (window.__openArtist) window.__openArtist(r[0]); };
    var key = r[0].toLowerCase();
    if (!pics[key]) pics[key] = fetch("/api/artist?name=" + encodeURIComponent(r[0]) + "&quiet=1")
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (p) { return (p && (p.pic || p.img)) || ""; })
      .catch(function () { return ""; });
    pics[key].then(function (u) {
      if (!u) return;
      var im = new Image(); im.alt = ""; im.referrerPolicy = "no-referrer"; im.src = u; pic.appendChild(im);
    });
  }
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
      b.onclick = function () {
        day = day === n ? 0 : n;
        // the clicked day also fills the request form's date; clicking it again clears it
        var date = $("form").elements.date, iso = y + "-" + String(m + 1).padStart(2, "0") + "-" + String(n).padStart(2, "0");
        if (day) date.value = iso; else if (date.value === iso) date.value = "";
        draw();
      };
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
      if (e.tags && e.tags.length) {
        var box = el("div", "", a); box.className = "ev-arts";
        withArtists(function () { e.tags.forEach(function (t) { artistCard(t, box); }); });
      }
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
    // names typed in full without picking a suggestion are tagged too
    data.tags = tags.slice();
    data.artists = parts().map(function (s) { return s.trim(); }).filter(function (s) {
      var r = s && find(s);
      if (r && data.tags.indexOf(r[0]) < 0) data.tags.push(r[0]);
      return s && !r;
    }).join(", ");
    data.start = new Date(data.date + "T" + data.time).getTime();
    b.disabled = true;
    fetch("/api/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d.ok) { f.reset(); tags = []; drawTags(); sug.innerHTML = ""; } $("status").textContent = d.ok ? "Request sent." : d.error; })
      .catch(function () { $("status").textContent = "Couldn\u2019t send. Try again."; })
      .then(function () { b.disabled = false; });
  };
})();
