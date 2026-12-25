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
    add(name); close(); input.focus();
  }
  // the dropdown under the box: arrows move, Enter picks, Escape closes
  var shownNames = [], active = 0;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", sug.id);
  input.setAttribute("aria-expanded", "false");
  sug.setAttribute("role", "listbox");
  sug.setAttribute("aria-label", "Artists");
  // the artist's picture goes over their initial, once it arrives
  function picture(r, parent) {
    var pic = el("span", r[0].charAt(0).toUpperCase(), parent); pic.className = "ev-pic";
    pic.setAttribute("aria-hidden", "true");
    var key = r[0].toLowerCase();
    if (!pics[key]) pics[key] = fetch("/api/artist?name=" + encodeURIComponent(r[0]) + "&quiet=1")
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (p) { return (p && (p.pic || p.img)) || ""; })
      .catch(function () { return ""; });
    pics[key].then(function (u) {
      if (!u) return;
      var im = new Image(); im.alt = ""; im.referrerPolicy = "no-referrer";
      im.onload = function () { pic.textContent = ""; pic.appendChild(im); };
      im.src = u;
    });
  }
  function close() {
    sug.innerHTML = ""; shownNames = [];
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function highlight(i) {
    active = i;
    [].forEach.call(sug.children, function (o, n) { o.setAttribute("aria-selected", String(n === i)); });
    input.setAttribute("aria-activedescendant", sug.children[i].id);
  }
  function suggest() {
    close();
    if (document.activeElement !== input) return;
    shownNames = matches();
    shownNames.forEach(function (n, i) {
      var b = el("button", "", sug);
      b.type = "button"; b.id = "ev-opt-" + i; b.tabIndex = -1;
      b.setAttribute("role", "option");
      picture(find(n), b);
      el("span", n, b).className = "ev-name";
      b.onmousemove = function () { if (active !== i) highlight(i); };
      b.onclick = function () { pick(n); };
    });
    if (!shownNames.length) return;
    input.setAttribute("aria-expanded", "true");
    highlight(0);
  }
  // pressing on the list must not take focus from the box, which would close it
  sug.addEventListener("mousedown", function (e) { e.preventDefault(); });
  input.addEventListener("focus", function () { withArtists(suggest); });
  input.addEventListener("input", function () { withArtists(suggest); });
  input.addEventListener("blur", close);
  input.addEventListener("keydown", function (e) {
    var count = shownNames.length;
    if (!count || e.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      highlight((active + (e.key === "ArrowDown" ? 1 : count - 1)) % count);
      sug.children[active].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") { e.preventDefault(); pick(shownNames[active]); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
  });
  function artistCard(name, parent) {
    var r = find(name), b = el(r ? "button" : "div", "", parent);
    b.className = "ev-art";
    if (r) picture(r, b); else el("span", "", b).className = "ev-pic";
    var text = el("span", "", b);
    el("strong", r ? r[0] : name, text);
    if (!r) return;
    b.type = "button";
    b.onclick = function () { if (window.__openArtist) window.__openArtist(r[0]); };
  }
  function iconOf(e, parent) {
    var im = el("img", "", parent); im.className = "ev-icon"; im.alt = ""; im.src = "api/events/icon?id=" + encodeURIComponent(e.id);
  }
  function head(e, parent) {
    var when = new Date(e.start), h = el("header", "", parent);
    var date = el("time", "", h); date.className = "ev-date"; date.dateTime = when.toISOString();
    el("span", when.toLocaleDateString("en", { month: "short" }), date);
    el("strong", when.getDate(), date);
    var info = el("div", "", h);
    el("h3", e.title, info);
    var meta = el("p", "", info); meta.className = "ev-meta";
    if (e.type) el("span", e.type, meta).className = "ev-type";
    el("span", when.toLocaleDateString("en", { weekday: "long" }) + " at " + when.toLocaleTimeString("en", { timeStyle: "short" }), meta);
    if (e.place) el("p", e.place, info).className = "ev-place";
    if (e.icon) iconOf(e, h);
  }
  // One event has its own page, music/events/<number>, shown in place of the calendar and request form.
  var view = document.getElementById("events"), page = document.createElement("div"), shown1 = "", loaded = false, failed = false, listY = 0, title = "";
  page.className = "wrap ev-page";
  view.appendChild(page);
  function home() { return new URL("music/events/", document.baseURI).pathname; }
  function urlNum() { var m = /\/music\/events\/(\d+)\/?$/i.exec(location.pathname); return m ? m[1] : ""; }
  function visit(path, state) {
    history.pushState(state, "", path + location.search);
    window.dispatchEvent(new Event("hashchange"));
  }
  // a plain left click stays on the site; with a modifier key the browser opens a new tab as usual
  function follow(a, go) {
    a.onclick = function (ev) {
      if (ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || location.protocol === "file:") return;
      ev.preventDefault();
      go();
    };
  }
  // ticks once a minute until the page is redrawn or left
  function countdown(when, chip) {
    chip.className = "ev-count";
    (function tick() {
      var left = when - Date.now(), mins = Math.ceil(left / 60000);
      var d = Math.floor(mins / 1440), h = Math.floor(mins / 60) % 24, m = mins % 60;
      chip.textContent = left > 0 ? "Starts in " + (d ? d + "d " + h + "h" : h ? h + "h " + m + "m" : m + "m")
        : left > -6 * 3600000 ? "Started" : "Past event";
      if (left > 0) setTimeout(function () { if (chip.isConnected) tick(); }, left % 60000 || 60000);
    })();
  }
  function fill(e, message) {
    page.innerHTML = "";
    var back = el("a", "All events", page); back.className = "ev-link ev-back"; back.href = "music/events/";
    // Back returns to the calendar as it was left; someone who arrived by link has no calendar behind them
    follow(back, function () { if (history.state && history.state.ev) history.back(); else visit(home(), null); });
    var card = el("article", "", page); card.className = "card ev-full";
    if (!e) { el("p", message, card).className = "ev-body"; return; }
    var banner = el("div", "", card); banner.className = "ev-banner";
    var pic = el("img", "", banner); pic.alt = "";
    pic.src = e.banner ? "api/events/banner?id=" + encodeURIComponent(e.id) : "assets/icons/embed-logo.png";
    if (e.banner) banner.className += " ev-own";
    var body = el("div", "", card); body.className = "ev-body";
    var when = new Date(e.start);
    // the banner's own colours, blurred, glow behind the panel
    if (e.banner) {
      var glow = el("img", "", page); glow.className = "ev-glow"; glow.alt = "";
      glow.setAttribute("aria-hidden", "true"); glow.src = pic.src;
    }
    var top = el("div", "", body); top.className = "ev-head";
    if (e.icon) iconOf(e, top);
    var chips = el("div", "", top); chips.className = "ev-chips";
    if (e.type) el("span", e.type, chips).className = "ev-type";
    countdown(when, el("span", "", chips));
    el("h3", e.title, body);
    var facts = el("div", "", body); facts.className = "ev-facts";
    var date = el("time", "", facts); date.className = "ev-day"; date.dateTime = when.toISOString();
    el("span", when.toLocaleString("en", { month: "short" }), date);
    el("strong", String(when.getDate()), date);
    var info = el("div", "", facts);
    el("strong", when.toLocaleString("en", { weekday: "long", month: "long", day: "numeric", year: "numeric" }), info);
    el("span", when.toLocaleString("en", { hour: "numeric", minute: "2-digit", timeZoneName: "short" }), info);
    if (e.place) el("span", e.place, info).className = "ev-place";
    if (e.details) el("p", e.details, body).className = "ev-details";
    if (e.artists || (e.tags && e.tags.length)) el("h4", "Lineup", body);
    if (e.artists) el("p", e.artists, body).className = "ev-with";
    if (e.tags && e.tags.length) {
      var box = el("div", "", body); box.className = "ev-arts";
      withArtists(function () { e.tags.forEach(function (t) { artistCard(t, box); }); });
    }
    var row = el("div", "", body); row.className = "ev-actions";
    if (/^https?:/i.test(e.link)) {
      // the button names the site it leads to; the full address is in the tooltip
      var l = el("a", e.link.replace(/^https?:\/\/(www\.)?/i, "").split(/[\/?#]/)[0], row);
      l.className = "ev-link"; l.title = l.href = e.link; l.rel = "noopener nofollow"; l.target = "_blank";
    }
    var copy = el("button", "Copy link", row); copy.type = "button"; copy.className = "ev-link";
    copy.onclick = function () {
      var url = location.origin + home() + e.num;
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject())
        .then(function () { copy.textContent = "Link copied"; })
        .catch(function () { copy.textContent = url; });
    };
  }
  // show whatever the address names: one event, or the calendar
  function sync() {
    var num = urlNum(), was = view.classList.contains("ev-one");
    if (!num) {
      if (!was) return;
      view.classList.remove("ev-one");
      page.innerHTML = ""; shown1 = ""; document.title = title;
      window.scrollTo(0, listY);
      return;
    }
    if (!was) { title = document.title; view.classList.add("ev-one"); window.scrollTo(0, 0); }
    var e = events.filter(function (v) { return String(v.num) === num; })[0];
    var message = e ? "" : loaded ? "That event isn\u2019t on the calendar." : failed ? "Couldn\u2019t load events." : "Loading\u2026";
    var key = num + (e ? JSON.stringify(e) : message);
    if (key === shown1) return;
    shown1 = key;
    if (e) { var d = new Date(e.start); month = new Date(d.getFullYear(), d.getMonth(), 1); day = 0; draw(); document.title = e.title + " | The Furrest"; }
    fill(e, message);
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
      var card = el("article", "", list);
      card.className = "card ev-card";
      var a = el("a", "", card);
      a.className = "ev-open"; a.href = "music/events/" + e.num;
      head(e, a);
      follow(a, function () { listY = window.scrollY; visit(home() + e.num, { ev: 1 }); });
    });
  }
  function move(by) { month = new Date(month.getFullYear(), month.getMonth() + by, 1); day = 0; draw(); }
  $("prev").onclick = function () { move(-1); };
  $("next").onclick = function () { move(1); };
  draw();
  function load() {
    fetch("/api/events").then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) { events = d.events; loaded = true; draw(); sync(); })
      .catch(function () {
      failed = true;
      // framed like the "No events." message
        $("list").innerHTML = "";
        el("p", "Couldn\u2019t load events.", $("list")).className = "card";
        sync();
      });
  }
  function maybeLoad() { if (window.__route && window.__route() === "events") load(); }
  window.__loadEvents = load; // fetched before the page glides up to Events
  window.addEventListener("hashchange", function () { sync(); maybeLoad(); });
  sync();
  maybeLoad();
  // Shrinks a picked picture to banner size before it's sent (which also drops the photo's location and camera details).
  function shrink(file) {
    return new Promise(function (ok, no) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onerror = function () { URL.revokeObjectURL(url); no(); };
      img.onload = function () {
        URL.revokeObjectURL(url);
        var c = document.createElement("canvas"), w = Math.min(1600, img.naturalWidth), out = "";
        for (; w > 200; w = Math.round(w * 0.75)) {
          c.width = w; c.height = Math.max(1, Math.round(img.naturalHeight * w / img.naturalWidth));
          var g = c.getContext("2d");
          g.fillStyle = "#1a145c"; g.fillRect(0, 0, c.width, c.height); // behind see-through parts
          g.drawImage(img, 0, 0, c.width, c.height);
          out = c.toDataURL("image/jpeg", 0.85);
          if (out.length < 1200000) return ok(out);
        }
        no();
      };
      img.src = url;
    });
  }
  // each upload button shows the picked file's name
  ["banner:file-name", "icon:icon-name"].forEach(function (pair) {
    var picker = $("form").elements[pair.split(":")[0]], label = $(pair.split(":")[1]), none = label.textContent;
    picker.onchange = function () {
      var f = picker.files[0], big = f && f.size > 3 * 1024 * 1024;
      if (big) { picker.value = ""; f = null; }
      label.textContent = big ? "Over 3 MB" : f ? f.name : none;
    };
    $("form").addEventListener("reset", function () { label.textContent = none; });
  });
  // Shrinks a picked picture to banner size before it's sent (which also drops the photo's location and camera details).
  function shrink(file) {
    return new Promise(function (ok, no) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onerror = function () { URL.revokeObjectURL(url); no(); };
      img.onload = function () {
        URL.revokeObjectURL(url);
        var c = document.createElement("canvas"), w = Math.min(1600, img.naturalWidth), out = "";
        for (; w > 200; w = Math.round(w * 0.75)) {
          c.width = w; c.height = Math.max(1, Math.round(img.naturalHeight * w / img.naturalWidth));
          var g = c.getContext("2d");
          g.fillStyle = "#1a145c"; g.fillRect(0, 0, c.width, c.height); // behind see-through parts
          g.drawImage(img, 0, 0, c.width, c.height);
          out = c.toDataURL("image/jpeg", 0.85);
          if (out.length < 1200000) return ok(out);
        }
        no();
      };
      img.src = url;
    });
  }
  // the banner box shows the picked file's name
  var picker = $("form").elements.banner, fileName = $("file-name"), noFile = fileName.textContent;
  picker.onchange = function () {
    var f = picker.files[0], big = f && f.size > 3 * 1024 * 1024;
    if (big) { picker.value = ""; f = null; }
    fileName.textContent = big ? "Over 3 MB, pick another" : f ? f.name : noFile;
    picker.parentNode.classList.toggle("has-file", !!f);
  };
  $("form").addEventListener("reset", function () { fileName.textContent = noFile; picker.parentNode.classList.remove("has-file"); });
  function squareIcon(file) {
    return new Promise(function (ok, no) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onerror = function () { URL.revokeObjectURL(url); no(); };
      img.onload = function () {
        URL.revokeObjectURL(url);
        var c = document.createElement("canvas"), side = Math.min(img.naturalWidth, img.naturalHeight);
        c.width = c.height = 256;
        c.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
        ok(c.toDataURL("image/png"));
      };
      img.src = url;
    });
  }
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
    var file = f.elements.banner.files[0];
    delete data.banner;
    var iconFile = f.elements.icon.files[0];
    delete data.icon;
    (file ? shrink(file).catch(function () { throw "Couldn\u2019t read that image."; }) : Promise.resolve(""))
      .then(function (banner) {
        if (banner) data.banner = banner;
        return iconFile ? squareIcon(iconFile).catch(function () { throw "Couldn\u2019t read that icon."; }) : "";
      })
      .then(function (icon) {
        if (icon) data.icon = icon;
        return fetch("/api/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
      })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d.ok) { f.reset(); tags = []; drawTags(); close(); } $("status").textContent = d.ok ? "Request sent." : d.error; })
      .catch(function (err) { $("status").textContent = typeof err === "string" ? err : "Couldn\u2019t send. Try again."; })
      .then(function () { b.disabled = false; });
  };
})();
