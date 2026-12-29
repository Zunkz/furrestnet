// Debug button that lists how much data the page downloaded. Off unless SHOW_DEBUG_BUTTON is true.
(function () {
  var SHOW_DEBUG_BUTTON = false;
  if (!SHOW_DEBUG_BUTTON || !window.PerformanceObserver) return;

  try {
    performance.setResourceTimingBufferSize(5000);
  } catch (_) {}
  var seen = [];
  var CATEGORIES = [
    ["page", "Page & code"],
    ["img", "Images"],
    ["font", "Fonts"],
    ["music", "Music & song info"],
    ["other", "Other"],
  ];

  function categoryOf(entry) {
    var url = entry.name.split("?")[0].toLowerCase();
    var type = entry.initiatorType;
    if (/\.(mp3|ogg|m4a|wav|opus|aac)$/.test(url) || type === "audio" || type === "video") {
      return "music";
    }
    if (/playlist\.json$/.test(url)) return "music";
    if (/\.(woff2?|ttf|otf)$/.test(url) || /fonts\.(googleapis|gstatic)\.com/.test(entry.name)) {
      return "font";
    }
    if (type === "img" || /\.(png|jpe?g|webp|gif|svg|ico|avif)$/.test(url)) return "img";
    if (
      type === "script" ||
      type === "link" ||
      type === "css" ||
      type === "navigation" ||
      /\.(js|css|html?)$/.test(url)
    ) {
      return "page";
    }

    return "other";
  }

  function record(entry) {
    var received = entry.transferSize || 0;
    var body = entry.encodedBodySize || 0;
    seen.push({
      url: entry.name,
      cat: entry.entryType === "navigation" ? "page" : categoryOf(entry),
      bytes: received,
      cached: received === 0 && body > 0,
      hidden: received === 0 && body === 0,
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

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1048576) return (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + " KB";
    return (bytes / 1048576).toFixed(2) + " MB";
  }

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
      var total = 0;
      var byCategory = {};
      var cached = 0;
      var hidden = 0;
      var cachedCount = 0;

      seen.forEach(function (file) {
        byCategory[file.cat] = byCategory[file.cat] || { b: 0, n: 0 };
        byCategory[file.cat].n++;
        byCategory[file.cat].b += file.bytes;
        total += file.bytes;
        if (file.cached) cachedCount++;
        if (file.hidden) hidden++;
      });

      document.getElementById("dbgTotal").textContent = formatBytes(total);
      document.getElementById("dbgRows").innerHTML = CATEGORIES.filter(function (category) {
        return byCategory[category[0]];
      })
        .map(function (category) {
          return (
            "<li><span>" +
            category[1] +
            " <small>(" +
            byCategory[category[0]].n +
            ")</small></span><b>" +
            formatBytes(byCategory[category[0]].b) +
            "</b></li>"
          );
        })
        .join("");

      var note = [];
      if (location.protocol === "file:") {
        note.push("Opened from disk, so sizes read 0. Open through a web server for real numbers.");
      } else {
        if (cachedCount) {
          note.push(
            cachedCount + " file" + (cachedCount > 1 ? "s" : "") + " came from cache (not counted)."
          );
        }

        if (hidden) {
          note.push(hidden + " request" + (hidden > 1 ? "s" : "") + " did not report a size.");
        }
      }

      document.getElementById("dbgNote").textContent = note.join(" ");
    }

    function setOpen(open) {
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
      setOpen(!panel.classList.contains("show"));
    });
    document.addEventListener("click", function (e) {
      if (panel.classList.contains("show") && !panel.contains(e.target)) setOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && panel.classList.contains("show")) {
        setOpen(false);
        btn.focus();
      }
    });
  }

  if (document.body) build();
  else document.addEventListener("DOMContentLoaded", build);
})();
