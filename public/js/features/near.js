// Events near a city. The city list (js/data/cities.js) is only fetched when someone uses the box, and nothing typed leaves the browser.
(function () {
  var src = document.currentScript.src, vq = src.indexOf("?") > -1 ? src.slice(src.indexOf("?")) : "";
  var list = null, byName = null, waiting = null;
  // lower case, without accents or punctuation, so "St. Louis" and "st louis" are the same
  function plain(s) {
    s = String(s);
    if (/^[A-Za-z]+$/.test(s)) { s = s.toLowerCase(); return s === "saint" ? "st" : s === "ft" ? "fort" : s; } // most city names: nothing to clean up
    return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\bsaint\b/g, "st").replace(/\bft\b/g, "fort").replace(/[^a-z0-9,]+/g, " ").trim();
  }
  var STATES = {};
  "Alabama AL,Alaska AK,Arizona AZ,Arkansas AR,California CA,Colorado CO,Connecticut CT,Delaware DE,Florida FL,Georgia GA,Hawaii HI,Idaho ID,Illinois IL,Indiana IN,Iowa IA,Kansas KS,Kentucky KY,Louisiana LA,Maine ME,Maryland MD,Massachusetts MA,Michigan MI,Minnesota MN,Mississippi MS,Missouri MO,Montana MT,Nebraska NE,Nevada NV,New Hampshire NH,New Jersey NJ,New Mexico NM,New York NY,North Carolina NC,North Dakota ND,Ohio OH,Oklahoma OK,Oregon OR,Pennsylvania PA,Rhode Island RI,South Carolina SC,South Dakota SD,Tennessee TN,Texas TX,Utah UT,Vermont VT,Virginia VA,Washington WA,West Virginia WV,Wisconsin WI,Wyoming WY,District of Columbia DC,Ontario ON,Quebec QC,British Columbia BC,Alberta AB,Manitoba MB,Saskatchewan SK,Nova Scotia NS,New Brunswick NB"
    .split(",").forEach(function (p) { var i = p.lastIndexOf(" "); STATES[plain(p.slice(0, i))] = p.slice(i + 1); });
  var CODES = Object.keys(STATES).map(function (k) { return STATES[k]; });
  var COUNTRIES = { uk: "GB", "united kingdom": "GB", england: "GB", scotland: "GB", wales: "GB", usa: "US", us: "US", "united states": "US", canada: "CA", germany: "DE", france: "FR", netherlands: "NL", australia: "AU", "new zealand": "NZ", japan: "JP", mexico: "MX", brazil: "BR", sweden: "SE", poland: "PL", spain: "ES", italy: "IT" };

  function load(cb) {
    if (list) return cb(true);
    if (waiting) return waiting.push(cb);
    waiting = [cb];
    var s = document.createElement("script");
    function done() { var l = waiting; waiting = null; l.forEach(function (f) { f(!!list); }); }
    s.src = "js/data/cities.js" + vq;
    s.onload = function () {
      byName = Object.create(null);
      var rows = window.FM_CITIES.split("\n"), all = [], i = 0;
      window.FM_CITIES = null;
      function read(line) {
        var p = line.split("|");
        var c = { name: p[0], region: p[1], country: p[2], lat: +p[3], lon: +p[4], key: plain(p[0]), label: "" };
        (byName[c.key] || (byName[c.key] = [])).push(c);
        all.push(c);
      }
      // a few thousand at a time, so typing doesn't freeze while the list is read
      (function part() {
        for (var end = Math.min(i + 2500, rows.length); i < end; i++) read(rows[i]);
        if (i < rows.length) return setTimeout(part, 0);
        list = all;
        done();
      })();
    };
    s.onerror = function () { s.remove(); done(); };
    document.head.appendChild(s);
  }
  // suggestions for what is being typed: "tam", "tampa, fl", "portland or"
  function suggest(text) {
    var bits = plain(text).split(",").map(function (b) { return b.trim(); }), name = bits[0], where = bits[1] || "";
    if (!list || name.length < 2) return [];
    var tail = !where && /^(.+) ([a-z]{2})$/.exec(name);
    if (tail && !list.some(function (c) { return c.key.startsWith(name); })) { name = tail[1]; where = tail[2]; }
    var out = [], code = (STATES[where] || COUNTRIES[where] || where).toUpperCase();
    for (var i = 0; i < list.length && out.length < 6; i++) {
      var c = list[i];
      if (c.key.startsWith(name) && (!code || c.region.indexOf(code) === 0 || c.country.indexOf(code) === 0)) {
        c.label = c.name + ", " + (c.region || c.country);
        out.push(c);
      }
    }
    return out;
  }
  // Which city a typed address is in. With a state: the city named closest before it. Without: a part of the address that is exactly a city.
  var found = Object.create(null);
  function locate(address) {
    if (!list || !address) return null;
    if (address in found) return found[address];
    var city = null, state = "", head = "", m, re = /(^|[ ,])([A-Z]{2})(?=$|[ ,.])/g;
    var parts = plain(address).split(",").map(function (p) { return p.trim(); }).filter(Boolean);
    while ((m = re.exec(address))) if (CODES.indexOf(m[2]) > -1) { state = m[2]; head = address.slice(0, m.index); }
    // a state written out in full, as in "Orlando, Florida"
    for (var j = parts.length - 1; j > 0 && !state; j--) {
      var s = STATES[parts[j].replace(/( \d{4,5})+$/, "")];
      if (s) { state = s; head = parts.slice(0, j).join(","); }
    }
    if (state) {
      var words = plain(head).replace(/,/g, " , ").split(/ +/);
      for (var end = words.length; end > 0 && !city; end--)
        for (var start = Math.max(0, end - 5); start < end && !city; start++)
          city = (byName[words.slice(start, end).join(" ")] || []).filter(function (c) { return c.region === state; })[0] || null;
    } else {
      var country = COUNTRIES[parts[parts.length - 1]];
      for (var i = parts.length - (country && parts.length > 1 ? 2 : 1); i >= 0 && !city; i--) {
        var key = parts[i].replace(/^\d{4,6} | \d{4,6}$/g, "");
        city = (byName[key] || []).filter(function (c) { return !country || c.country === country; })[0] || null;
      }
    }
    return (found[address] = city);
  }
  function miles(a, b) {
    var r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2), y = Math.sin((b.lon - a.lon) * r / 2);
    return 7917.5 * Math.asin(Math.sqrt(x * x + Math.cos(a.lat * r) * Math.cos(b.lat * r) * y * y));
  }

  /* the box above the calendar */
  var box = document.getElementById("ev-near"), sug = document.getElementById("ev-near-sug"), radius = document.getElementById("ev-near-radius");
  var clear = document.getElementById("ev-near-clear"), note = document.getElementById("ev-near-note");
  var city = null, shown = [], active = 0, changed = function () {};
  function save() { try { if (city) localStorage.setItem("fm-near", JSON.stringify([city.label, radius.value])); else localStorage.removeItem("fm-near"); } catch (_) {} }
  function close() { sug.innerHTML = ""; shown = []; box.setAttribute("aria-expanded", "false"); box.removeAttribute("aria-activedescendant"); }
  function highlight(i) {
    active = i;
    [].forEach.call(sug.querySelectorAll("button"), function (b, n) { b.setAttribute("aria-selected", String(n === i)); });
    box.setAttribute("aria-activedescendant", "ev-near-" + i);
  }
  function choose(c) {
    city = c; box.value = c ? c.label : ""; clear.hidden = !c;
    close(); save(); changed();
  }
  function open() {
    close();
    if (document.activeElement !== box || city && box.value === city.label) return;
    shown = suggest(box.value);
    if (!shown.length) return;
    shown.forEach(function (c, i) {
      var b = document.createElement("button");
      b.type = "button"; b.id = "ev-near-" + i; b.tabIndex = -1; b.setAttribute("role", "option");
      b.textContent = c.label + (c.region ? ", " + c.country : "");
      b.onmousemove = function () { if (active !== i) highlight(i); };
      b.onclick = function () { choose(c); box.blur(); };
      sug.appendChild(b);
    });
    var by = document.createElement("small"); by.textContent = "City data: GeoNames, CC BY 4.0"; sug.appendChild(by);
    box.setAttribute("aria-expanded", "true");
    highlight(0);
  }
  function typed() {
    if (!list) note.textContent = "Loading cities\u2026";
    load(function (ok) {
      if (!ok) { note.textContent = "Couldn\u2019t load the city list."; return; }
      if (note.textContent === "Loading cities\u2026") note.textContent = "";
      open();
    });
  }
  box.addEventListener("focus", function () { box.select(); typed(); });
  box.addEventListener("input", function () { if (!box.value.trim() && city) choose(null); else typed(); });
  box.addEventListener("blur", function () { close(); box.value = city ? city.label : ""; });
  box.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { close(); return; }
    if (!shown.length || e.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); highlight((active + (e.key === "ArrowDown" ? 1 : shown.length - 1)) % shown.length); }
    else if (e.key === "Enter") { e.preventDefault(); choose(shown[active]); box.blur(); }
  });
  sug.addEventListener("mousedown", function (e) { e.preventDefault(); }); // keeps focus in the box while picking
  clear.onclick = function () { choose(null); };
  radius.onchange = function () { save(); changed(); };

  window.FMNear = {
    onChange: function (f) {
      changed = f;
      var saved;
      try { saved = JSON.parse(localStorage.getItem("fm-near")); } catch (_) {}
      if (!saved) return;
      radius.value = saved[1];
      if (!radius.value) radius.value = "100";
      var restore = function () {
        // the city list is only worth fetching once someone is on the events page
        if (window.__route && window.__route() !== "events") return;
        window.removeEventListener("hashchange", restore);
        load(function (ok) { var c = ok && suggest(saved[0]).filter(function (x) { return x.label === saved[0]; })[0]; if (c) choose(c); });
      };
      window.addEventListener("hashchange", restore);
      restore();
    },
    city: function () { return city; },
    radius: function () { return +radius.value; },
    // miles from the chosen city; null for online-only events and addresses that can't be found
    distance: function (e) {
      if (!city || e.type === "Song release" || !/Real World/i.test(e.type || "") && /Virtual Reality/i.test(e.type || "")) return null;
      var at = locate(e.place);
      return at ? miles(city, at) : null;
    }
  };
})();
