/* ============================================================
   Debug: download counter.
   A small button in the corner opens a panel showing how much data this page has downloaded since you opened it.
   To remove it: set SHOW_DEBUG_BUTTON to false (or delete this file and its <script> tag in index.html).
   Notes:
   - Sizes come from the browser's Performance API, so they are "bytes over the network" (compressed).
   - Files opened straight from disk (file://) report 0, so open the site through a web server to see real numbers.
   - Songs are streamed; a song is counted once its request finishes or is cut off.
   ============================================================ */
(function () {
  var SHOW_DEBUG_BUTTON = true;
  if (!SHOW_DEBUG_BUTTON || !window.PerformanceObserver) return;

  /* ---------- collect every request (the browser's own list is capped, so we keep our own tally) ---------- */
  try {
    performance.setResourceTimingBufferSize(5000);
  } catch (_) {}
  var seen = []; // { url, type, bytes, cached, hidden }
  var CATEGORIES = [
    ["page", "Page & code"],
    ["img", "Images"],
    ["font", "Fonts"],
    ["music", "Music & song info"],
    ["other", "Other"],
  ];

  function categoryOf(e) {
    var u = e.name.split("?")[0].toLowerCase(),
      t = e.initiatorType;
    if (/\.(mp3|ogg|m4a|wav|opus|aac)$/.test(u) || t === "audio" || t === "video") return "music";
    if (/playlist\.json$/.test(u)) return "music";
    if (/\.(woff2?|ttf|otf)$/.test(u) || /fonts\.(googleapis|gstatic)\.com/.test(e.name)) return "font";
    if (t === "img" || /\.(png|jpe?g|webp|gif|svg|ico|avif)$/.test(u)) return "img";
    if (t === "script" || t === "link" || t === "css" || t === "navigation" || /\.(js|css|html?)$/.test(u)) return "page";
    return "other";
  }

  function record(e) {
    var net = e.transferSize || 0,
      body = e.encodedBodySize || 0;
    seen.push({
      url: e.name,
      cat: e.entryType === "navigation" ? "page" : categoryOf(e),
      bytes: net,
      cached: net === 0 && body > 0, // served from the browser cache: nothing downloaded
      hidden: net === 0 && body === 0, // the browser did not tell us the size (cross-site, or file://)
    });
  }

  try {
    new PerformanceObserver(function (list) {
      list.getEntries().forEach(record);
    }).observe({ type: "resource", buffered: true });
    new PerformanceObserver(function (list) {
      list.getEntries().forEach(record);
    }).observe({ type: "navigation", buffered: true });
  } catch (_) {
    return;
  }

  function fmt(n) {
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
    return (n / 1048576).toFixed(2) + " MB";
  }

  /* ---------- the button + panel (built once the page exists) ---------- */
  function build() {
    var btn = document.createElement("button");
    btn.id = "dbgBtn";
    btn.type = "button";
    btn.setAttribute("aria-label", "Debug: data downloaded");
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>';

    var panel = document.createElement("div");
    panel.id = "dbgPanel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Data downloaded");
    panel.innerHTML =
      '<div class="dh">Downloaded this visit</div><div class="dt" id="dbgTotal">0 B</div><ul id="dbgRows"></ul><p class="dn" id="dbgNote"></p>';

    document.body.appendChild(panel);
    document.body.appendChild(btn);

    var timer = 0;

    function draw() {
      var tot = 0,
        by = {},
        cached = 0,
        hidden = 0,
        cachedN = 0;
      seen.forEach(function (r) {
        by[r.cat] = by[r.cat] || { b: 0, n: 0 };
        by[r.cat].n++;
        by[r.cat].b += r.bytes;
        tot += r.bytes;
        if (r.cached) cachedN++;
        if (r.hidden) hidden++;
      });
      document.getElementById("dbgTotal").textContent = fmt(tot);
      document.getElementById("dbgRows").innerHTML = CATEGORIES.filter(function (c) {
        return by[c[0]];
      })
        .map(function (c) {
          return "<li><span>" + c[1] + " <small>(" + by[c[0]].n + ")</small></span><b>" + fmt(by[c[0]].b) + "</b></li>";
        })
        .join("");
      var note = [];
      if (location.protocol === "file:") note.push("Opened from disk, so sizes read 0. Open through a web server for real numbers.");
      else {
        if (cachedN) note.push(cachedN + " file" + (cachedN > 1 ? "s" : "") + " came from cache (not counted).");
        if (hidden) note.push(hidden + " request" + (hidden > 1 ? "s" : "") + " did not report a size.");
      }
      document.getElementById("dbgNote").textContent = note.join(" ");
    }

    function set(open) {
      panel.classList.toggle("show", open);
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      clearInterval(timer);
      if (open) {
        draw();
        timer = setInterval(draw, 1000);
      }
    }

    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      set(!panel.classList.contains("show"));
    });
    document.addEventListener("click", function (e) {
      if (panel.classList.contains("show") && !panel.contains(e.target)) set(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && panel.classList.contains("show")) {
        set(false);
        btn.focus();
      }
    });
  }

  if (document.body) build();
  else document.addEventListener("DOMContentLoaded", build);
})();
