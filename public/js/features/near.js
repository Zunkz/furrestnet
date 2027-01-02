// Events near a city. The city list (js/data/cities.js) is only fetched when the box is used,
// and nothing typed leaves the browser.
(function () {
  var src = document.currentScript.src;
  var version = src.indexOf("?") > -1 ? src.slice(src.indexOf("?")) : "";
  var list = null;
  var byName = null;
  var waiting = null;

  // so that "St. Louis" and "st louis" are the same
  function plain(text) {
    text = String(text);
    // most city names are one plain word
    if (/^[A-Za-z]+$/.test(text)) {
      text = text.toLowerCase();
      if (text === "saint") return "st";
      return text === "ft" ? "fort" : text;
    }
    return text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\bsaint\b/g, "st")
      .replace(/\bft\b/g, "fort")
      .replace(/[^a-z0-9,]+/g, " ")
      .trim();
  }

  var STATES = {};
  "Alabama AL,Alaska AK,Arizona AZ,Arkansas AR,California CA,Colorado CO,Connecticut CT,Delaware DE,Florida FL,Georgia GA,Hawaii HI,Idaho ID,Illinois IL,Indiana IN,Iowa IA,Kansas KS,Kentucky KY,Louisiana LA,Maine ME,Maryland MD,Massachusetts MA,Michigan MI,Minnesota MN,Mississippi MS,Missouri MO,Montana MT,Nebraska NE,Nevada NV,New Hampshire NH,New Jersey NJ,New Mexico NM,New York NY,North Carolina NC,North Dakota ND,Ohio OH,Oklahoma OK,Oregon OR,Pennsylvania PA,Rhode Island RI,South Carolina SC,South Dakota SD,Tennessee TN,Texas TX,Utah UT,Vermont VT,Virginia VA,Washington WA,West Virginia WV,Wisconsin WI,Wyoming WY,District of Columbia DC,Ontario ON,Quebec QC,British Columbia BC,Alberta AB,Manitoba MB,Saskatchewan SK,Nova Scotia NS,New Brunswick NB"
    .split(",")
    .forEach(function (entry) {
      var space = entry.lastIndexOf(" ");
      STATES[plain(entry.slice(0, space))] = entry.slice(space + 1);
    });

  STATES["d c"] = "DC";

  var CODES = Object.keys(STATES).map(function (state) {
    return STATES[state];
  });
  var COUNTRIES = {
    uk: "GB",
    "united kingdom": "GB",
    england: "GB",
    scotland: "GB",
    wales: "GB",
    usa: "US",
    us: "US",
    "united states": "US",
    canada: "CA",
    germany: "DE",
    france: "FR",
    netherlands: "NL",
    australia: "AU",
    "new zealand": "NZ",
    japan: "JP",
    mexico: "MX",
    brazil: "BR",
    sweden: "SE",
    poland: "PL",
    spain: "ES",
    italy: "IT",
  };

  function load(done) {
    if (list) return done(true);
    if (waiting) return waiting.push(done);
    waiting = [done];
    var script = document.createElement("script");

    function finish() {
      var callbacks = waiting;
      waiting = null;
      callbacks.forEach(function (callback) {
        callback(!!list);
      });
    }

    script.src = "js/data/cities.js" + version;
    script.onload = function () {
      byName = Object.create(null);
      var rows = window.FM_CITIES.split("\n");
      var all = [];
      var i = 0;
      window.FM_CITIES = null;

      function read(line) {
        var fields = line.split("|");
        var city = {
          name: fields[0],
          region: fields[1],
          country: fields[2],
          lat: +fields[3],
          lon: +fields[4],
          key: plain(fields[0]),
          label: "",
        };
        // addresses say "New York, NY" and "Washington, DC"
        if (city.key === "washington, d c") city.key = "washington";
        if (city.key === "new york city") byName["new york"] = [city];
        (byName[city.key] || (byName[city.key] = [])).push(city);
        all.push(city);
      }

      // in batches, so typing doesn't freeze while the list is read
      (function part() {
        for (var end = Math.min(i + 2500, rows.length); i < end; i++) read(rows[i]);
        if (i < rows.length) return setTimeout(part, 0);
        list = all;
        finish();
      })();
    };

    script.onerror = function () {
      script.remove();
      finish();
    };
    document.head.appendChild(script);
  }

  // takes "tam", "tampa, fl" or "portland or"
  function suggest(text) {
    var parts = plain(text)
      .split(",")
      .map(function (part) {
        return part.trim();
      });

    var name = parts[0];
    var where = parts[1] || "";
    if (!list || name.length < 2) return [];
    var tail = !where && /^(.+) ([a-z]{2})$/.exec(name);
    if (
      tail &&
      !list.some(function (city) {
        return city.key.startsWith(name);
      })
    ) {
      name = tail[1];
      where = tail[2];
    }

    var out = [];
    var code = (STATES[where] || COUNTRIES[where] || where).toUpperCase();
    for (var i = 0; i < list.length && out.length < 6; i++) {
      var city = list[i];
      if (
        city.key.startsWith(name) &&
        (!code || city.region.indexOf(code) === 0 || city.country.indexOf(code) === 0)
      ) {
        city.label = city.name + ", " + (city.region || city.country);
        out.push(city);
      }
    }

    return out;
  }

  // Which city an address is in. With a state: the closest city name before it.
  // Without one: a part of the address that is exactly a city.
  var found = Object.create(null);

  function locate(address) {
    if (!list || !address) return null;
    if (address in found) return found[address];
    var city = null;
    var state = "";
    var head = "";
    var match;
    var codeRe = /(^|[ ,])([A-Z]{2})(?=$|[ ,.])/g; // "FL"
    var parts = plain(address)
      .split(",")
      .map(function (part) {
        return part.trim();
      })
      .filter(Boolean);

    var country = COUNTRIES[parts[parts.length - 1]];
    var abroad = country && country !== "US" && country !== "CA"; // "WA" is in Australia then

    while (!abroad && (match = codeRe.exec(address))) {
      if (CODES.indexOf(match[2]) > -1) {
        state = match[2];
        head = address.slice(0, match.index);
      }
    }

    // "Orlando, Florida"
    for (var j = parts.length - 1; j > 0 && !state; j--) {
      var code = STATES[parts[j].replace(/( \d{4,5})+$/, "")];
      if (code) {
        state = code;
        head = parts.slice(0, j).join(",");
      }
    }

    if (state) {
      var words = plain(head).replace(/,/g, " , ").split(/ +/);
      for (var end = words.length; end > 0 && !city; end--) {
        for (var start = Math.max(0, end - 5); start < end && !city; start++) {
          city =
            (byName[words.slice(start, end).join(" ")] || []).filter(function (candidate) {
              return candidate.region === state;
            })[0] || null;
        }
      }
    } else {
      for (var i = parts.length - (country && parts.length > 1 ? 2 : 1); i >= 0 && !city; i--) {
        var key = parts[i]
          .replace(country === "NL" ? /^\d{4} ?[a-z]{2} / : /^\d{2,3} \d{2,3} /, "")
          .replace(country === "GB" ? / [a-z]{1,2}\d[a-z\d]? ?\d[a-z]{2}$/ : / \d{3} \d{4}$/, "")
          .replace(/^\d{4,6} | \d{4,6}$/g, "")
          .replace(country === "AU" ? / (nsw|act|vic|tas|qld|sa|wa|nt)$/ : "", "");
        city =
          (byName[key] || []).filter(function (candidate) {
            return !country || candidate.country === country;
          })[0] || null;
      }
    }

    return (found[address] = city);
  }

  function miles(a, b) {
    var rad = Math.PI / 180;
    var x = Math.sin(((b.lat - a.lat) * rad) / 2);
    var y = Math.sin(((b.lon - a.lon) * rad) / 2);
    return (
      7917.5 * Math.asin(Math.sqrt(x * x + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * y * y))
    );
  }

  /* ---- The box above the calendar ---- */

  var box = document.getElementById("ev-near");
  var options = document.getElementById("ev-near-sug");
  var RADIUS = 100; // miles
  var clear = document.getElementById("ev-near-clear");
  var note = document.getElementById("ev-near-note");
  var city = null;
  var shown = [];
  var active = 0;
  var changed = function () {};

  function save() {
    try {
      if (city) localStorage.setItem("fm-near", JSON.stringify([city.label]));
      else localStorage.removeItem("fm-near");
    } catch (_) {}
  }

  function close() {
    options.innerHTML = "";
    shown = [];
    box.setAttribute("aria-expanded", "false");
    box.removeAttribute("aria-activedescendant");
  }

  function highlight(i) {
    active = i;
    [].forEach.call(options.querySelectorAll("button"), function (button, at) {
      button.setAttribute("aria-selected", String(at === i));
    });
    box.setAttribute("aria-activedescendant", "ev-near-" + i);
  }

  function choose(picked) {
    city = picked;
    box.value = picked ? picked.label : "";
    clear.hidden = !picked;
    close();
    save();
    changed();
  }

  function open() {
    close();
    if (document.activeElement !== box || (city && box.value === city.label)) return;
    shown = suggest(box.value);
    if (!shown.length) return;

    shown.forEach(function (option, i) {
      var button = document.createElement("button");
      button.type = "button";
      button.id = "ev-near-" + i;
      button.tabIndex = -1;
      button.setAttribute("role", "option");
      button.textContent = option.label + (option.region ? ", " + option.country : "");
      button.onmousemove = function () {
        if (active !== i) highlight(i);
      };
      button.onclick = function () {
        choose(option);
        box.blur();
      };
      options.appendChild(button);
    });

    var credit = document.createElement("small");
    credit.textContent = "City data: GeoNames, CC BY 4.0";
    options.appendChild(credit);
    box.setAttribute("aria-expanded", "true");
    highlight(0);
  }

  function typed() {
    if (!list) note.textContent = "Loading cities\u2026";
    load(function (ok) {
      if (!ok) {
        note.textContent = "Couldn\u2019t load the city list.";
        return;
      }
      if (note.textContent === "Loading cities\u2026") note.textContent = "";
      open();
    });
  }

  box.addEventListener("focus", function () {
    box.select();
    typed();
  });
  box.addEventListener("input", function () {
    if (!box.value.trim() && city) choose(null);
    else typed();
  });
  box.addEventListener("blur", function () {
    close();
    box.value = city ? city.label : "";
  });
  box.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      close();
      return;
    }
    if (!shown.length || e.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      highlight((active + (e.key === "ArrowDown" ? 1 : shown.length - 1)) % shown.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(shown[active]);
      box.blur();
    }
  });

  // keeps focus in the box while picking
  options.addEventListener("mousedown", function (e) {
    e.preventDefault();
  });
  clear.onclick = function () {
    choose(null);
  };

  window.FMNear = {
    onChange: function (callback) {
      changed = callback;
      var saved;
      try {
        saved = JSON.parse(localStorage.getItem("fm-near"));
      } catch (_) {}
      if (!saved) return;

      var restore = function () {
        // no need for the city list until someone is on the events page
        if (window.__route && window.__route() !== "events") return;
        window.removeEventListener("hashchange", restore);
        load(function (ok) {
          var match =
            ok &&
            suggest(saved[0]).filter(function (option) {
              return option.label === saved[0];
            })[0];
          if (match) choose(match);
        });
      };

      window.addEventListener("hashchange", restore);
      restore();
    },
    city: function () {
      return city;
    },
    radius: function () {
      return RADIUS;
    },
    // in miles; null for online-only events and addresses that can't be found
    distance: function (e) {
      if (
        !city ||
        e.type === "Song release" ||
        (!/Real World/i.test(e.type || "") && /Virtual Reality/i.test(e.type || ""))
      ) {
        return null;
      }
      var at = locate(e.place);
      return at ? miles(city, at) : null;
    },
  };
})();
