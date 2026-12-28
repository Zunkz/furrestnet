(function () {
  var $ = function (i) { return document.getElementById("ev-" + i); };
  /* VENUE-TIME-START: in-person events read in the venue's time zone, taken from the address */
  var VZ = { America_New_York: "CT DC DE FL GA IN MA MD ME MI NC NH NJ NY OH PA RI SC VA VT WV KY", America_Chicago: "AL AR IA IL KS LA MN MO MS ND NE OK SD TN TX WI", America_Denver: "CO MT NM UT WY ID", America_Phoenix: "AZ", America_Los_Angeles: "CA NV OR WA", America_Anchorage: "AK", Pacific_Honolulu: "HI" };
  // Other countries, by the name their address ends with: "zone|name|name". Those without a zone here are split up in VP.
  var VC = ("Europe/London|uk|united kingdom|great britain|gb|england|scotland|wales|northern ireland;Europe/Dublin|ireland|republic of ireland;Europe/Lisbon|portugal;Europe/Madrid|spain|espana;Europe/Paris|france;Europe/Berlin|germany|deutschland;" +
    "Europe/Amsterdam|netherlands|nederland;Europe/Brussels|belgium|belgique|belgie;Europe/Luxembourg|luxembourg;Europe/Zurich|switzerland|schweiz|suisse|svizzera;Europe/Vienna|austria|osterreich;Europe/Rome|italy|italia;Europe/Malta|malta;Europe/Monaco|monaco;" +
    "Europe/Andorra|andorra;Europe/Vaduz|liechtenstein;Europe/San_Marino|san marino;Europe/Copenhagen|denmark|danmark;Europe/Oslo|norway|norge;Europe/Stockholm|sweden|sverige;Europe/Helsinki|finland|suomi;Atlantic/Reykjavik|iceland|island;Europe/Tallinn|estonia;Europe/Riga|latvia;" +
    "Europe/Vilnius|lithuania;Europe/Warsaw|poland|polska;Europe/Prague|czechia|czech republic|cesko;Europe/Bratislava|slovakia|slovensko;Europe/Budapest|hungary|magyarorszag;Europe/Ljubljana|slovenia;Europe/Zagreb|croatia|hrvatska;Europe/Sarajevo|bosnia and herzegovina|bosnia;" +
    "Europe/Belgrade|serbia|kosovo;Europe/Podgorica|montenegro;Europe/Skopje|north macedonia|macedonia;Europe/Tirane|albania;Europe/Athens|greece;Europe/Sofia|bulgaria;Europe/Bucharest|romania;Europe/Chisinau|moldova;Europe/Kiev|ukraine;Europe/Minsk|belarus;Asia/Nicosia|cyprus;" +
    "Europe/Istanbul|turkey|turkiye;Asia/Tokyo|japan;Asia/Seoul|south korea|korea|republic of korea;Asia/Shanghai|china;Asia/Taipei|taiwan;Asia/Hong_Kong|hong kong;Asia/Macau|macau|macao;Asia/Singapore|singapore;Asia/Bangkok|thailand;Asia/Manila|philippines;Asia/Kuala_Lumpur|malaysia;" +
    "Asia/Brunei|brunei;Asia/Ho_Chi_Minh|vietnam|viet nam;Asia/Phnom_Penh|cambodia;Asia/Vientiane|laos;Asia/Yangon|myanmar;Asia/Kolkata|india;Asia/Kathmandu|nepal;Asia/Colombo|sri lanka;Asia/Dhaka|bangladesh;Asia/Karachi|pakistan;Asia/Almaty|kazakhstan;Asia/Tashkent|uzbekistan;Asia/Yerevan|armenia;" +
    "Asia/Baku|azerbaijan;Asia/Dubai|uae|united arab emirates|dubai;Asia/Qatar|qatar;Asia/Bahrain|bahrain;Asia/Kuwait|kuwait;Asia/Muscat|oman;Asia/Riyadh|saudi arabia;Asia/Jerusalem|israel;Asia/Amman|jordan;Asia/Beirut|lebanon;Africa/Cairo|egypt;Africa/Casablanca|morocco;Africa/Tunis|tunisia;Africa/Algiers|algeria;" +
    "Africa/Lagos|nigeria;Africa/Accra|ghana;Africa/Nairobi|kenya;Africa/Johannesburg|south africa;Pacific/Auckland|new zealand|nz|aotearoa;America/Argentina/Buenos_Aires|argentina;America/Santiago|chile;America/Bogota|colombia;America/Lima|peru;America/Guayaquil|ecuador;America/La_Paz|bolivia;" +
    "America/Caracas|venezuela;America/Montevideo|uruguay;America/Asuncion|paraguay;America/Costa_Rica|costa rica;America/Panama|panama;America/Guatemala|guatemala;America/El_Salvador|el salvador;America/Tegucigalpa|honduras;America/Managua|nicaragua;America/Santo_Domingo|dominican republic;America/Havana|cuba;" +
    "America/Puerto_Rico|puerto rico;America/Nassau|bahamas;America/Mexico_City|mexico city|ciudad de mexico|cdmx;Australia/Perth|western australia;Australia/Adelaide|south australia;" +
    "|canada;|australia;|mexico;|brazil|brasil;|indonesia;|russia|russian federation;|georgia;|jamaica").split(";").map(function (l) { return l.split("|"); });
  // countries with several zones: by state, province or main city (codes in capitals have to be typed that way)
  var VP = {
    canada: "America/St_Johns|NL|newfoundland|st. john's;America/Halifax|NS|NB|PE|nova scotia|new brunswick|prince edward island|halifax|moncton;America/Toronto|QC|ON|quebec|ontario|toronto|ottawa|montreal|mississauga|hamilton;America/Winnipeg|MB|manitoba|winnipeg;America/Regina|SK|saskatchewan|regina|saskatoon;America/Edmonton|AB|NT|alberta|northwest territories|calgary|edmonton;America/Vancouver|BC|british columbia|vancouver|victoria;America/Whitehorse|YT|yukon|whitehorse;America/Iqaluit|NU|nunavut",
    australia: "Australia/Sydney|NSW|ACT|new south wales|sydney|canberra|newcastle;Australia/Melbourne|VIC|victoria|melbourne|geelong;Australia/Hobart|TAS|tasmania|hobart;Australia/Brisbane|QLD|queensland|brisbane|gold coast|cairns;Australia/Adelaide|SA|south australia|adelaide;Australia/Perth|WA|western australia|perth|fremantle;Australia/Darwin|NT|northern territory|darwin",
    mexico: "America/Mexico_City|CDMX|mexico city|ciudad de mexico|guadalajara|jalisco|jal|zapopan|monterrey|nuevo leon|puebla|queretaro|leon|guanajuato|merida|yucatan|oaxaca|veracruz|toluca|puerto vallarta|acapulco|morelia|aguascalientes|san luis potosi|san miguel de allende;America/Cancun|cancun|quintana roo|playa del carmen|tulum|cozumel;America/Tijuana|tijuana|mexicali|ensenada|rosarito|baja california;America/Mazatlan|mazatlan|sinaloa|culiacan|cabo san lucas|san jose del cabo|los cabos|la paz|baja california sur;America/Hermosillo|sonora|hermosillo;America/Chihuahua|chihuahua",
    brazil: "America/Sao_Paulo|SP|RJ|MG|ES|PR|SC|RS|DF|GO|sao paulo|rio de janeiro|brasilia|curitiba|porto alegre|belo horizonte|florianopolis|goiania|campinas|vitoria;America/Bahia|BA|bahia|salvador;America/Recife|PE|recife|pernambuco;America/Fortaleza|CE|RN|PB|PI|MA|fortaleza|natal;America/Maceio|AL|SE|maceio;America/Belem|PA|AP|belem;America/Araguaina|TO;America/Manaus|AM|manaus;America/Porto_Velho|RO;America/Boa_Vista|RR;America/Cuiaba|MT|cuiaba;America/Campo_Grande|MS|campo grande;America/Rio_Branco|AC|rio branco",
    indonesia: "Asia/Jakarta|jakarta|java|jawa|bandung|surabaya|yogyakarta|semarang|bekasi|tangerang|medan|batam|sumatra;Asia/Makassar|bali|denpasar|ubud|lombok|makassar;Asia/Jayapura|papua|jayapura",
    russia: "Europe/Kaliningrad|kaliningrad;Europe/Moscow|moscow|moskva|saint petersburg|st. petersburg|st petersburg|kazan|sochi|krasnodar|voronezh|nizhny novgorod;Europe/Samara|samara;Asia/Yekaterinburg|yekaterinburg|ekaterinburg|chelyabinsk|ufa|perm;Asia/Omsk|omsk;Asia/Novosibirsk|novosibirsk;Asia/Krasnoyarsk|krasnoyarsk;Asia/Irkutsk|irkutsk;Asia/Vladivostok|vladivostok|khabarovsk",
    georgia: "Asia/Tbilisi|tbilisi|batumi|kutaisi", jamaica: "America/Jamaica|kingston|montego bay|negril|ocho rios",
    spain: "Atlantic/Canary|canarias|canary islands|las palmas|tenerife|gran canaria|lanzarote|fuerteventura", portugal: "Atlantic/Azores|azores|acores|ponta delgada;Atlantic/Madeira|madeira|funchal"
  };
  var VUS = /\b([A-Z]{2})\b[ ,]+(?:\d{5}(?:-\d{4})?\b|USA?\b|United States)/;
  var CA_POST = /\b([ABCEGHJ-NPR-TVXY])\d[A-Z] ?\d[A-Z]\d\b/i, UK_POST = /\b[A-Z]{1,2}\d[A-Z\d]? ?\d[ABD-HJLNP-UW-Z]{2}$/i;
  function venuePlain(s) { return s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  // the zone of the state or city named last in "text"
  function venuePart(key, text) {
    var best = "", end = -1;
    (VP[key] || "").split(";").forEach(function (l) {
      l.split("|").slice(1).forEach(function (n) {
        var re = new RegExp("(?:^|[^A-Za-z])" + n.replace(".", "\\.") + "(?![A-Za-z])", n === n.toUpperCase() ? "g" : "gi"), m;
        while ((m = re.exec(text))) if (m.index + m[0].length > end) { end = m.index + m[0].length; best = l.split("|")[0]; }
      });
    });
    return best;
  }
  // an address outside the US: { key: country, name: it as typed, parts: the address before it, zone }; null for any other
  var lands = {};
  function venueLand(place) {
    place = String(place || "").trim();
    if (place in lands) return lands[place];
    var parts = place.split(",").map(function (s) { return s.trim(); }).filter(Boolean), last = (parts[parts.length - 1] || "").replace(UK_POST, "").trim();
    var words = last.replace(/^[\d -]+ | [\d -]+$/g, "").split(/\s+/), row = null, name = "", n;
    for (n = Math.min(4, words.length); n && !row; n--) {
      var said = venuePlain(words.slice(-n).join(" ")).toLowerCase().replace(/\./g, "").replace(/^the /, "");
      // without a comma before it, it has to look like the end of an address and not like "New Mexico" or "Rue de France"
      if (n < words.length && (parts.length < 2 && !/\d/.test(last) || /^(new|north|south|east|west|little|old|port|de|di|da|du|del|della|of|the|rue|via|avenue|calle)$/i.test(words[words.length - n - 1]))) continue;
      row = VC.filter(function (l) { return l.indexOf(said, 1) > 0; })[0];
      if (row) { name = words.slice(-n).join(" "); parts.pop(); var rest = last.replace(name, "").trim(); if (rest) parts.push(rest); }
    }
    var text = venuePlain(place), key = row ? row[1] : "", post = CA_POST.exec(text), zone = "";
    if (!row && !VUS.test(place)) {
      if (post) key = "canada";
      else if (/\b(?:(?:NSW|VIC|TAS|ACT|QLD)[ ,]+\d{4}|SA[ ,]+5\d{3}|WA[ ,]+6\d{3}|NT[ ,]+0\d{3})(?!\d)/.test(text)) key = "australia";
      else if (UK_POST.test(text) && !/\d(st|nd|rd|th)$/.test(text)) key = "uk";
    }
    if (key === "canada" && post) {
      n = post[1].toUpperCase();
      zone = "America/" + (n === "X" ? /X0[ABC]/i.test(post[0]) ? "Iqaluit" : "Edmonton" : { A: "St_Johns", B: "Halifax", C: "Halifax", E: "Halifax", R: "Winnipeg", S: "Regina", T: "Edmonton", V: "Vancouver", Y: "Whitehorse" }[n] || "Toronto");
    } else if (key) zone = venuePart(key, venuePlain(parts.join(", "))) || (row ? row[0] : key === "uk" ? "Europe/London" : "");
    return (lands[place] = key ? { key: key, name: name, parts: parts, zone: zone } : null);
  }
  // the zone an address is in, "" if it doesn't say
  function placeZone(place) {
    var land = venueLand(place), m = VUS.exec(place || "");
    if (land && land.zone) return land.zone;
    var k = m && Object.keys(VZ).filter(function (z) { return VZ[z].split(" ").indexOf(m[1]) > -1; })[0];
    return k ? k.replace("_", "/") : "";
  }
  // a zone picked by hand ("zone") counts when the address doesn't say
  function venueZone(e) { return /Real World/i.test(e.type || "") ? placeZone(e.place) || goodZone(e.zone) : ""; }
  var clocks = {}; // making a formatter is slow, so each zone keeps its own
  function zoneClock(zone) { return clocks[zone] || (clocks[zone] = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })); }
  function goodZone(zone) { try { if (zone) zoneClock(zone); return zone || ""; } catch (_) { return ""; } }
  // the "Time zone" box that comes up under an address whose zone can't be worked out; "real" tells whether the event is in person
  var ZONES = "Pacific/Honolulu America/Anchorage America/Los_Angeles America/Phoenix America/Denver America/Chicago America/Mexico_City America/New_York America/Toronto America/Bogota America/Halifax America/Puerto_Rico America/Santiago America/St_Johns America/Sao_Paulo America/Argentina/Buenos_Aires Atlantic/Azores Atlantic/Reykjavik Europe/London Europe/Lisbon Africa/Lagos Europe/Paris Europe/Berlin Europe/Madrid Europe/Rome Africa/Johannesburg Europe/Athens Europe/Helsinki Africa/Cairo Asia/Jerusalem Europe/Istanbul Europe/Moscow Africa/Nairobi Asia/Dubai Asia/Karachi Asia/Kolkata Asia/Dhaka Asia/Bangkok Asia/Jakarta Asia/Singapore Asia/Hong_Kong Asia/Shanghai Asia/Manila Australia/Perth Asia/Tokyo Asia/Seoul Australia/Darwin Australia/Adelaide Australia/Brisbane Australia/Sydney Australia/Melbourne Pacific/Auckland";
  function zoneBox(place, real, saved) {
    var box = document.createElement("select"), timer, mine = goodZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    function add(z) { var o = document.createElement("option"); o.value = z; o.textContent = z.split("/").pop().replace(/_/g, " "); box.appendChild(o); }
    function pick(z) {
      if (!box.options.length) [mine].concat(ZONES.split(" ")).forEach(function (o, i) { if (o && (!i || o !== mine) && goodZone(o)) add(o); });
      box.value = z; if (box.value !== z) { add(z); box.value = z; }
    }
    function check() {
      clearTimeout(timer);
      var ask = real() && !!place.value.trim() && !placeZone(place.value);
      if (ask && !box.options.length) pick(mine || "UTC");
      box.hidden = !ask;
    }
    box.className = "field ev-zone"; box.title = "Time zone"; box.setAttribute("aria-label", "Time zone");
    if (goodZone(saved)) pick(saved);
    place.addEventListener("change", check);
    place.addEventListener("input", function () { clearTimeout(timer); if (placeZone(place.value)) check(); else timer = setTimeout(check, 700); });
    check();
    // read(): what was picked, "" while the box isn't needed
    return { box: box, check: check, read: function () { check(); return box.hidden ? "" : box.value; }, set: function (z) { if (goodZone(z)) pick(z); else box.textContent = ""; check(); } };
  }
  // a Date whose getDate(), getHours() and so on read as the clock at the venue (elsewhere: the visitor's clock)
  function venueDate(ms, zone) {
    if (!zone) return new Date(ms);
    var p = {};
    zoneClock(zone).formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = Number(x.value); });
    return new Date(p.year, p.month - 1, p.day, p.hour % 24, p.minute);
  }
  // the other way round: "2026-12-31T20:00" typed as venue time, to the real moment
  function venueStart(text, zone) {
    var typed = new Date(text).getTime();
    if (!zone || !typed) return typed;
    var ms = typed, i;
    for (i = 0; i < 2; i++) ms += typed - venueDate(ms, zone).getTime();
    return ms;
  }
  // set times: minutes from the start of the event's own day, so 12:30 AM comes after 11 PM ("begin": when the event starts, "" if not known)
  function setMinutes(time, begin) {
    var mins = function (t) { return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); };
    var first = begin ? mins(begin) - 180 : 360, m = mins(time);
    while (m < first) m += 1440;
    while (m >= first + 1440) m -= 1440;
    return m;
  }
  // { name: "23:30" } as typed for the event on "day", to { name: real moment }
  function setMoments(typed, names, day, begin, zone) {
    var out = {};
    if (day) names.forEach(function (n) {
      if (typed[n]) out[n] = venueStart(new Date(Date.parse(day + "T00:00Z") + setMinutes(typed[n], begin) * 60000).toISOString().slice(0, 16), zone);
    });
    return out;
  }
  /* VENUE-TIME-END */
  // the same words as date.toLocaleString(), from formatters that are kept instead of made again for every card
  var words = {};
  function say(date, locale, options) {
    var key = locale + JSON.stringify(options);
    return (words[key] || (words[key] = new Intl.DateTimeFormat(locale, options))).format(date);
  }
  // a song release with nothing to attend (no set, show, venue or world) is worded as a release, not an event
  // saved events keep the older names "Real World" and "Virtual Reality"; these are the words shown
  function typeName(t) { return { "Real World": "In-Person", "Virtual Reality": "Virtual" }[t] || t; }
  function isRelease(e) { return String(e.type || "") === "Song release"; }
  // an event counts as over six hours after it starts; with the time still to be decided ("tbd": it is kept as noon), when its day is over
  function over(e) { return e.start <= Date.now() - (e.tbd ? 12 : 6) * 3600000; }
  var events = [], now = new Date(), month = new Date(now.getFullYear(), now.getMonth(), 1), day = 0;
  function el(tag, text, parent) { var n = document.createElement(tag); n.textContent = text; parent.appendChild(n); return n; }
  // Tagged artists: names from the Artist Index, shown as cards that open the artist's pop-up
  var src = document.currentScript.src, vq = src.indexOf("?") > -1 ? src.slice(src.indexOf("?")) : "";
  var pics = {}, waiting = null;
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
  // when an artist plays, if it was given
  function setAt(e, name) { var t = (e.times || {})[name]; return typeof t === "number" ? t : 0; }
  // who plays first comes first; anyone without a time stays last
  function byTime(e) { return (e.tags || []).slice().sort(function (a, b) { return (setAt(e, a) || Infinity) - (setAt(e, b) || Infinity) || 0; }); }
  function clock(ms, zone) { return new Date(ms).toLocaleString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone || undefined }); }
  // with "DJ set" ticked, every tagged artist in the request form has a box for a set time
  var timed = false, lineups = [];
  function setTimed(on) { if (on !== timed) { timed = on; lineups.forEach(function (f) { f(); }); } }
  // A lineup box: tags artists from the Index as they are typed. The form has one, and a tour has one more for each date.
  function lineup(input, sug, chips) {
    var tags = [], prompted = "", times = Object.create(null), begin = function () { return ""; };
    function sortTags() {
      var key = function (t) { return times[t] ? setMinutes(times[t], begin()) : Infinity; };
      tags.sort(function (a, b) { return key(a) - key(b) || 0; });
    }
    function drawTags() {
      chips.innerHTML = "";
      chips.classList.toggle("ev-slots", timed);
      tags.forEach(function (t) {
        var parent = chips;
        if (timed) {
          parent = el("div", "", chips); parent.className = "ev-slot";
          var at = el("input", "", parent); at.type = "time"; at.className = "field"; at.title = "Set time"; at.setAttribute("aria-label", "Set time for " + t);
          at.value = times[t] || "";
          at.oninput = function () { times[t] = at.value; };
          // once the row is left, it moves to its place in the order
          parent.addEventListener("focusout", function (e) {
            if (parent.contains(e.relatedTarget)) return;
            sortTags();
            var on = [].slice.call(chips.children), row = parent, i = tags.indexOf(t), rest = on.filter(function (c) { return c !== row; });
            if (i > -1 && on.indexOf(row) !== i) setTimeout(function () { if (row.parentNode === chips) chips.insertBefore(row, rest[i] || null); });
          });
        }
        var b = el("button", t + (window.FM_ARTISTS && !find(t) ? " (requested)" : "") + " \u00d7", parent);
        b.type = "button";
        b.setAttribute("aria-label", "Remove " + t);
        b.onclick = function () { tags.splice(tags.indexOf(t), 1); delete times[t]; drawTags(); };
      });
    }
    lineups.push(drawTags);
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
    // the name being typed, when the Artist Index doesn't have it: it can be asked for
    function missing() {
      var n = parts().pop().trim().slice(0, 100);
      var taken = tags.some(function (t) { return t.toLowerCase() === n.toLowerCase(); });
      return window.FM_ARTISTS && n && !find(n) && !taken ? n : "";
    }
    // a name the Index doesn't have opens the artist request card; it is tagged once that is sent
    function request(name) {
      var form = $("dlg");
      close(); form.close();
      window.__requestArtist(name, function (sent) {
        if (window.__route && window.__route() !== "events") return;
        form.showModal();
        if (sent) {
          var p = parts(); p.pop();
          input.value = p.join(",").trim();
          add(sent); $("status").textContent = "";
        }
        input.focus();
      });
    }
    function pick(name) {
      if (!find(name) && window.__requestArtist) return request(name);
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
      var ask = missing();
      shownNames.forEach(function (n, i) {
        var b = el("button", "", sug);
        b.type = "button"; b.id = sug.id + "-opt-" + i; b.tabIndex = -1;
        b.setAttribute("role", "option");
        picture(find(n), b);
        el("span", n, b).className = "ev-name";
        b.onmousemove = function () { if (active !== i) highlight(i); };
        b.onclick = function () { pick(n); };
      });
      if (ask) {
        var i = shownNames.push(ask) - 1, b = el("button", "", sug);
        b.type = "button"; b.id = sug.id + "-opt-" + i; b.tabIndex = -1;
        b.setAttribute("role", "option");
        var plus = el("span", "+", b); plus.className = "ev-pic"; plus.setAttribute("aria-hidden", "true");
        el("span", "Not listed? Request \u201c" + ask + "\u201d for the Artist Index", b).className = "ev-name";
        b.onmousemove = function () { if (active !== i) highlight(i); };
        b.onclick = function () { pick(ask); };
      }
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
    return {
      tags: function () { return tags.slice(); },
      reset: function () { tags = []; times = Object.create(null); prompted = ""; input.value = ""; drawTags(); },
      // when the event these artists play starts, as typed
      startsAt: function (f) { begin = f; },
      moments: function (day, zone) { return timed ? setMoments(times, tags, day, begin(), zone) : {}; },
      // hands everyone in this box to another one
      give: function (to) { to.take(tags, input.value, times); this.reset(); },
      take: function (list, text, at) { tags = list.slice(); times = at; input.value = text; drawTags(); },
      // the first time, a typed name the index doesn't have brings up the offer to request it; true means stop and let them answer
      ask: function () {
        var unknown = window.FM_ARTISTS ? parts().map(function (s) { return s.trim(); }).filter(function (s) {
          return s && !find(s) && tags.indexOf(s) < 0;
        }) : [];
        if (!unknown.length || prompted === input.value) return false;
        prompted = input.value;
        // move that name to the end of the box, where the suggestions look
        input.value = parts().map(function (s) { return s.trim(); }).filter(function (s) { return s && s !== unknown[0]; }).concat(unknown[0]).join(", ");
        prompted = input.value;
        input.focus(); suggest();
        $("status").textContent = unknown[0] + " isn\u2019t in the Artist Index. Request them from the list, or press send again to keep the name as text.";
        return true;
      },
      // names typed in full without picking a suggestion are tagged too
      read: function () {
        var out = { tags: tags.slice() };
        out.artists = parts().map(function (s) { return s.trim(); }).filter(function (s) {
          var r = s && find(s);
          if (r && out.tags.indexOf(r[0]) < 0) out.tags.push(r[0]);
          return s && !r;
        }).join(", ");
        return out;
      }
    };
  }
  var cast = lineup($("artists"), $("sug"), $("tags"));
  // tells the stylesheet how long the longest word is, so it can shrink the text instead of breaking the word
  function longest(n) { n.style.setProperty("--len", Math.max.apply(null, n.textContent.split(/\s+/).map(function (w) { return w.length; }))); }
  function artistCard(name, parent) {
    var r = find(name), b = el(r ? "button" : "div", "", parent);
    b.className = "ev-art";
    if (r) picture(r, b); else el("span", name.charAt(0).toUpperCase(), b).className = "ev-pic";
    var text = el("span", "", b);
    longest(el("strong", r ? r[0] : name, text));
    if (!r) { el("small", "Not in the index yet", text); return; }
    b.type = "button";
    b.onclick = function () { if (window.__openArtist) window.__openArtist(r[0]); };
  }
  // the dates of a tour share its pictures
  function picId(e) { return encodeURIComponent(e.tour || e.id); }
  function iconOf(e, parent) {
    var im = el("img", "", parent); im.className = "ev-icon"; im.alt = ""; im.src = "api/events/icon?id=" + picId(e);
  }
  function head(e, parent) {
    var zone = venueZone(e), when = venueDate(e.start, zone), h = el("header", "", parent);
    var date = el("time", "", h); date.className = "ev-date"; date.dateTime = new Date(e.start).toISOString();
    el("span", say(when, "en", { month: "short" }), date);
    el("strong", when.getDate(), date);
    var info = el("div", "", h);
    el("h3", e.title, info);
    var meta = el("p", "", info); meta.className = "ev-meta";
    if (e.type) e.type.split(", ").forEach(function (t) { el("span", typeName(t), meta).className = "ev-type"; });
    if (e.cancelled) el("span", "Cancelled", meta).className = "ev-type ev-off";
    el("span", (isRelease(e) ? "Out " : "") + say(when, "en", { weekday: "long" }) + (e.tbd ? ", time TBD" : " at " + say(new Date(e.start), "en-US", zone ? { hour: "numeric", minute: "2-digit", timeZone: zone, timeZoneName: "short" } : { timeStyle: "short" })), meta);
    if (e.place && !isRelease(e)) el("p", e.place, info).className = "ev-place";
    if (e.icon) iconOf(e, h);
  }
  // One event has its own page, music/events/<number>, shown in place of the calendar and request form.
  var view = document.getElementById("events"), page = document.createElement("div"), shown1 = "", loaded = false, failed = false, listY = 0, title = "", left = null; // left: the calendar as it was when an event was opened from it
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
  function countdown(when, chip, tour, tbd) {
    chip.className = "ev-count";
    (function tick() {
      if (tbd) {
        // only the day is known, so only days are counted
        var day0 = function (t) { return new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime(); }, days = Math.round((day0(tbd) - day0(new Date())) / 864e5);
        chip.textContent = days > 0 ? (tour ? "Next in " : "Starts in ") + days + "d" : days === 0 ? "Today" : tour ? "Past tour" : "Past event";
        chip.classList.toggle("ev-past", days < 0);
        return;
      }
      var left = when - Date.now(), mins = Math.ceil(left / 60000);
      var d = Math.floor(mins / 1440), h = Math.floor(mins / 60) % 24, m = mins % 60;
      chip.textContent = left > 0 ? (tour ? "Next in " : "Starts in ") + (d ? d + "d " + h + "h" : h ? h + "h " + m + "m" : m + "m")
        : left > -6 * 3600000 ? "Started" : tour ? "Past tour" : "Past event";
      chip.classList.toggle("ev-past", left <= -6 * 3600000);
      if (left > 0) setTimeout(function () { if (chip.isConnected) tick(); }, left % 60000 || 60000);
    })();
  }
  // glossy placeholder blocks, shown where something is still loading
  function shell(cls, parent) { var n = el("i", "", parent); n.className = "ev-gloss " + cls; n.setAttribute("aria-hidden", "true"); return n; }
  function cardShell(list) {
    var c = el("div", "", list); c.className = "card ev-shell"; c.setAttribute("aria-hidden", "true");
    shell("ev-sh-date", c);
    var t = el("div", "", c); shell("ev-sh-title", t); shell("ev-sh-line", t);
  }
  // a lineup tile that is still loading: the picture's square and a line for the name
  function tileShell(box) {
    var t = el("div", "", box); t.className = "ev-art"; t.setAttribute("aria-hidden", "true");
    shell("ev-pic", t); shell("ev-sh-n", el("span", "", t));
  }
  // the event page before its event is here: the same layout, so nothing moves when it is filled in
  function pageShell(card) {
    card.setAttribute("aria-busy", "true"); card.classList.add("ev-loading");
    var part = function (cls, parent, tag) { var n = el(tag || "div", "", parent); n.className = cls; return n; };
    shell("ev-banner ev-own", card);
    var cols = part("ev-cols", part("ev-body", card));
    var top = part("ev-head", cols); shell("ev-icon", top);
    var words = part("ev-htext", top); shell("ev-sh-name", words);
    var chips = part("ev-chips", words); for (var i = 0; i < 3; i++) shell("ev-sh-chip", chips);
    var side = part("ev-side", cols, "aside"); shell("ev-sh-facts", side); shell("ev-sh-btn", part("ev-actions", side));
    var main = part("ev-main", cols); shell("ev-sh-h", main);
    var arts = part("ev-arts", main); for (i = 0; i < 7; i++) tileShell(arts);
  }
  // keeps the gloss over a picture until it has arrived (or failed)
  function until(img, holder) {
    holder.classList.add("ev-gloss");
    var done = function () { holder.classList.remove("ev-gloss"); };
    img.addEventListener("load", done); img.addEventListener("error", done);
  }
  // each border paints the panel's own blur, shifted so it lines up with the part of the panel it sits on
  function align(card) {
    var cs = getComputedStyle(card, "::before"), px = parseFloat(cs.left) || 0, py = parseFloat(cs.top) || 0;
    var w = card.clientWidth - px - (parseFloat(cs.right) || 0), h = card.clientHeight - py - (parseFloat(cs.bottom) || 0);
    var k = Math.max(w / 240, h / 80), bw = 240 * k, bh = 80 * k;
    // measure everything first, then write, so the page is laid out once
    [].map.call(card.querySelectorAll(".ev-type,.ev-count,.ev-link,.ev-art,.ev-facts,.ev-icon,h4"), function (n) {
      var x = 0, y = 0;
      for (var a = n; a && a !== card; a = a.offsetParent) {
        x += a.offsetLeft; y += a.offsetTop;
        if (a !== n) { x += a.clientLeft; y += a.clientTop; }
      }
      if (n.tagName === "H4") y += n.offsetHeight - 3;
      return [n, (px + (w - bw) / 2 - x) + "px " + (py + (h - bh) / 2 - y) + "px"];
    }).forEach(function (p) {
      p[0].style.setProperty("--bs", bw + "px " + bh + "px");
      p[0].style.setProperty("--bp", p[1]);
    });
  }
  // lines the borders up now, and again whenever the page's layout changes
  function keepAligned(card) {
    var again = function () { if (card.isConnected) align(card); };
    again();
    if (window.ResizeObserver) new ResizeObserver(again).observe(card);
    new MutationObserver(again).observe(card, { childList: true, subtree: true });
    if (document.fonts) document.fonts.ready.then(again);
  }
  // A blurred copy of the banner, made once by shrinking it right down, for the panel and its borders to paint with
  function tint(img, card) {
    try {
      var small = document.createElement("canvas"), out = document.createElement("canvas");
      small.width = 24; small.height = 8; out.width = 240; out.height = 80;
      small.getContext("2d").drawImage(img, 0, 0, 24, 8);
      var g = out.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(small, 0, 0, 240, 80);
      card.style.setProperty("--bn", "url(" + out.toDataURL("image/jpeg", 0.9) + ")");
      card.classList.add("ev-tinted");
      keepAligned(card);
    } catch (_) {}
  }
  var ICON_LINK = '<svg class="i-link" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.7-1.7"/></svg><svg class="i-ok" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  // the same little link button the artist cards have, after the title
  function copyButton(e, h) {
    var b = el("button", "", h), label = "Copy link to " + e.title;
    b.type = "button"; b.className = "mx-share"; b.title = "Copy link to this event"; b.setAttribute("aria-label", label);
    b.innerHTML = ICON_LINK;
    b.onclick = function () {
      var url = location.origin + home() + e.num;
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () {
        b.classList.add("mx-copied"); b.setAttribute("aria-label", "Link copied");
        setTimeout(function () { b.classList.remove("mx-copied"); b.setAttribute("aria-label", label); }, 1600);
      }).catch(function () { window.prompt("Copy this link:", url); });
    };
  }
  // days, hours and minutes until a release; "Out now" once it's out
  function releaseClock(when, box) {
    (function tick() {
      var left = when - Date.now(), mins = Math.ceil(left / 60000);
      box.innerHTML = "";
      box.classList.toggle("ev-is-out", left <= 0);
      if (left <= 0) return el("strong", "Out now", box);
      [[Math.floor(mins / 1440), "day"], [Math.floor(mins / 60) % 24, "hour"], [mins % 60, "min"]].forEach(function (p) {
        var cell = el("span", "", box);
        el("strong", p[0], cell); el("small", p[1] + (p[0] === 1 ? "" : "s"), cell);
      });
      setTimeout(function () { if (box.isConnected) tick(); }, left % 60000 || 60000);
    })();
  }
  // a song release has its own page: the cover art, who made it, when it's out and where to hear it
  function fillRelease(e, card) {
    card.classList.add("ev-release");
    var id = encodeURIComponent(e.id), art = e.icon ? "api/events/icon?id=" + id : e.banner ? "api/events/banner?id=" + id : "";
    if (art) {
      var bg = el("div", "", card); bg.className = "ev-card-bg"; bg.setAttribute("aria-hidden", "true");
      el("img", "", bg).src = art; bg.firstChild.alt = "";
    }
    var cover = el("div", "", card); cover.className = "ev-cover";
    var pic = el("img", "", cover); pic.alt = art ? "Cover art for " + e.title : ""; pic.src = art || "assets/icons/embed-logo.png";
    if (art) until(pic, cover); else cover.className += " ev-noart";
    var info = el("div", "", card); info.className = "ev-rinfo";
    var at = new Date(e.start), date = at.toLocaleDateString("en", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    el("p", "Song release", info).className = "ev-kicker";
    var heading = el("div", "", info); heading.className = "ev-htext";
    copyButton(e, el("h3", e.title, heading));
    if (e.artists || (e.tags && e.tags.length)) {
      if (e.artists) el("p", e.artists, info).className = "ev-with";
      if (e.tags && e.tags.length) {
        var box = el("div", "", info); box.className = "ev-arts";
        e.tags.forEach(function () { shell("ev-sh-art", box); });
        withArtists(function () { box.innerHTML = ""; e.tags.forEach(function (t) { artistCard(t, box); }); });
      }
    }
    var clock = el("div", "", info); clock.className = "ev-clock";
    releaseClock(e.start, clock);
    var time = el("time", (e.start > Date.now() ? "Out " : "Released ") + date + (e.start > Date.now() ? " at " + at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" }) : ""), info);
    time.dateTime = at.toISOString(); time.className = "ev-rdate";
    if (/^https?:/i.test(e.link)) {
      var side = el("div", "", info); side.className = "ev-side";
      var label = e.start <= Date.now() ? "Listen now" : /pre-?save|distrokid|ffm\.to/i.test(e.link) ? "Pre-save" : "Release page";
      var l = el("a", label, side); l.className = "ev-link ev-main-link"; l.insertAdjacentHTML("beforeend", ICON_LINK);
      l.title = l.href = e.link; l.rel = "noopener nofollow"; l.target = "_blank";
    }
    if (e.details) el("p", e.details, info).className = "ev-details";
  }
  function fill(e, message) {
    page.innerHTML = "";
    var back = el("a", "Back", page); back.className = "ev-back"; back.insertAdjacentHTML("afterbegin", '<span class="arw arw-l" aria-hidden="true"></span> '); back.href = "music/events/";
    var card = el("article", "", page); card.className = "card ev-full";
    card.appendChild(back);
    if (!e) {
      if (!loaded && !failed) pageShell(card); else el("p", message, card).className = "ev-body";
      return;
    }
    if (isRelease(e)) return fillRelease(e, card);
    var banner = el("div", "", card); banner.className = "ev-banner";
    var pic = el("img", "", banner); pic.alt = "";
    pic.src = e.banner ? "api/events/banner?id=" + picId(e) : "assets/icons/embed-logo.png";
    if (e.banner) {
      banner.className += " ev-own";
      pic.addEventListener("load", function () { tint(pic, card); });
      until(pic, banner);
    }
    var body = el("div", "", card); body.className = "ev-body";
    var when = new Date(e.start);
    // the banner's own colours, blurred, glow behind the panel
    if (e.banner) {
      var glow = el("img", "", page); glow.className = "ev-glow"; glow.alt = "";
      glow.setAttribute("aria-hidden", "true"); glow.src = pic.src;
    }
    var top = el("div", "", body); top.className = "ev-head";
    if (e.icon) { iconOf(e, top); until(top.lastChild, top.lastChild); }
    var heading = el("div", "", top); heading.className = "ev-htext";
    copyButton(e, el("h3", e.title, heading));
    var chips = el("div", "", heading); chips.className = "ev-chips";
    if (e.type) e.type.split(", ").forEach(function (t) { el("span", typeName(t), chips).className = "ev-type"; });
    if (e.cancelled) { var off = el("span", "Cancelled", chips); off.className = "ev-count ev-past"; }
    else countdown(when, el("span", "", chips), !!e.stops, e.tbd && venueDate(e.start, venueZone(e)));
    var cols = el("div", "", body); cols.className = "ev-cols";
    cols.appendChild(top);
    var side = el("aside", "", cols); side.className = "ev-side";
    // the description and the tour's nearest dates go right under the name, beside the date panel
    var near = e.tour && !e.stops ? around(e) : [];
    if (e.details || near.length) {
      var story = el("div", "", cols); story.className = "ev-story"; cols.classList.add("ev-told");
      if (e.details) el("p", e.details, story).className = "ev-details";
      if (near.length) nearby(near, e, story);
    }
    var main = el("div", "", cols); main.className = "ev-main";
    if (e.stops) { side.remove(); card.classList.add("ev-tourpage"); }
    var facts = el("div", "", side); facts.className = "ev-facts";
    var date = el("time", "", facts); date.className = "ev-day"; date.dateTime = when.toISOString();
    var zone = venueZone(e), at = venueDate(e.start, zone);
    el("span", at.toLocaleString("en", { month: "short" }), date);
    el("strong", String(at.getDate()), date);
    var info = el("div", "", facts);
    // the tile already shows month and day, so only the weekday (and the year, if it is another one) is added
    el("strong", at.toLocaleString("en", { weekday: "long" }) + (at.getFullYear() === new Date().getFullYear() ? "" : ", " + at.getFullYear()), info);
    el("span", e.tbd ? "Time TBD" : when.toLocaleString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone || undefined, timeZoneName: "short" }), info);
    if (e.place) {
      // a real-world address opens in a map
      var inPerson = /Real World/i.test(e.type || "");
      var pl = el(inPerson ? "a" : "span", e.place, info); pl.className = "ev-place";
      if (inPerson) { pl.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(e.place); pl.target = "_blank"; pl.rel = "noopener"; }
    }
    if (e.artists || (e.tags && e.tags.length)) el("h4", "Lineup", main);
    if (e.artists) el("p", e.artists, main).className = "ev-with";
    if (!e.stops && (e.tags || []).some(function (t) { return setAt(e, t); })) setList(e, zone, main);
    else if (e.tags && e.tags.length) {
      var box = el("div", "", main); box.className = "ev-arts";
      e.tags.forEach(function () { tileShell(box); });
      withArtists(function () { box.innerHTML = ""; e.tags.forEach(function (t) { artistCard(t, box); }); });
    }
    if (e.stops) dates(e.stops, main);
    var row = el("div", "", side); row.className = "ev-actions";
    if (/^https?:/i.test(e.link) && !e.cancelled) {
      // the button names the site it leads to; the full address is in the tooltip
      var host = e.link.replace(/^https?:\/\/(www\.)?/i, "").split(/[\/?#]/)[0];
      var tickets = /ticket|eventbrite|dice\.fm|posh\.vip/i.test(host);
      var l = el("a", tickets ? "Get tickets" : host, row);
      longest(l);
      l.className = "ev-link ev-main-link"; l.insertAdjacentHTML("beforeend", ICON_LINK); l.title = l.href = e.link; l.rel = "noopener nofollow"; l.target = "_blank";
    }
    if (!row.firstChild) row.remove();
  }
  // "1675 N Elston Ave, Chicago, IL 60642, US" reads as Chicago, IL with the street under it, "10 Rue X, 75011 Paris, France" as Paris, France; anything else stays as typed
  var POST_FIRST = /^(?:[A-Z]{1,2}-)?(?:\d{4} ?[A-Z]{2}|\d{3} \d{2}|\d{2}-\d{3}|\d{4,7}(?:-\d{3,4})?|[A-Z]\d{4}[A-Z]{0,3})(?:\s+|$)/, POST_LAST = /(?:^|\s+)(?:\d{3}-\d{4}|\d{5}-\d{3}|\d{3} \d{2,3}|\d{4,7}|[A-Z]\d[\dW] ?[\dA-Z]{4})$/;
  // parts of an address between the town and the country
  var SHORT = /^(?:[A-Z]{2,4}|[A-Z][a-z]{1,3}\.)$/, REGION = /^(?:.*(?:shire|sussex)|kent|surrey|essex|norfolk|suffolk|devon|cornwall|somerset|dorset|cumbria|merseyside|west midlands|tyne and wear|greater \w+|england|scotland|wales|northern ireland|co(?:unty|\.) .+|new south wales|victoria|queensland|tasmania|(?:south|western) australia|northern territory|ontario|quebec|alberta|british columbia|manitoba|saskatchewan|nova scotia|new brunswick|newfoundland.*|prince edward island|yukon|maharashtra|karnataka|tamil nadu|telangana|kerala|gujarat|rajasthan|west bengal|uttar pradesh|quintana roo|jalisco|nuevo leon|yucatan|baja california(?: sur)?|bali)$/i;
  function town(land) {
    var i, t, code = "", spare = "", at = 0, own = land.name || { uk: "UK", canada: "Canada", australia: "Australia" }[land.key];
    if (/^(singapore|hong kong|macau|monaco|dubai|mexico city)$/.test(land.key)) return { name: own, rest: land.parts.join(", ") };
    for (i = land.parts.length - 1; i >= 0; i--) {
      t = land.parts[i].replace(CA_POST, "").replace(UK_POST, "").trim().replace(POST_FIRST, "").replace(POST_LAST, "");
      var m = /^(.*?)[\s-]*\b([A-Z]{2,3})$/.exec(t);
      if (m && (m[1] || i)) { if (land.key === "canada") code = m[2]; t = m[1]; }
      if (i) t = t.replace(/ \d{1,2}$/, "");
      if (!t || /\d/.test(t)) continue;
      if (i && (SHORT.test(t) || REGION.test(venuePlain(t)))) { if (!spare) { spare = t; at = i; } continue; }
      spare = t; at = i; break;
    }
    return spare && { name: spare + ", " + (code || own), rest: land.parts.slice(0, at).join(", ") };
  }
  function city(place) {
    var land = venueLand(place), abroad = land && (land.zone || !VUS.test(place)) && town(land);
    if (abroad) return abroad;
    var m = /^(?:(.*?),\s*)?([^,]+),\s*([A-Z]{2})\b[^,]*(?:,[^,]*)?$/.exec(place || "");
    return m ? { name: m[2].trim() + ", " + m[3], rest: m[1] || "" } : { name: place || "To be announced", rest: "" };
  }
  // a lineup with set times: a row for each artist, first to last
  function setList(e, zone, parent) {
    var list = el("div", "", parent); list.className = "tr-list ev-sets";
    function draw() {
      list.innerHTML = "";
      byTime(e).forEach(function (t) {
        var r = find(t), row = el(r ? "button" : "div", "", list), at = setAt(e, t), parts = at ? clock(at, zone).split(/\s/) : ["TBD"];
        row.className = "tr-stop ev-set";
        var tile = el("time", "", row); tile.className = "ev-day"; if (at) tile.dateTime = new Date(at).toISOString();
        el("strong", parts[0], tile); if (parts[1]) el("span", parts[1], tile);
        if (r) picture(r, row); else el("span", t.charAt(0).toUpperCase(), row).className = "ev-pic";
        el("strong", r ? r[0] : t, row).className = "ev-set-name";
        if (r) { row.type = "button"; row.onclick = function () { if (window.__openArtist) window.__openArtist(r[0]); }; }
      });
    }
    draw(); if (!window.FM_ARTISTS) withArtists(draw);
  }
  // the three dates of the same tour closest to this one, in order
  function around(e) {
    return events.filter(function (s) { return s.tour === e.tour && s.id !== e.id && !s.cancelled; })
      .sort(function (a, b) { return Math.abs(a.start - e.start) - Math.abs(b.start - e.start); }).slice(0, 3)
      .sort(function (a, b) { return a.start - b.start; });
  }
  function dayTile(at, start, parent) {
    var date = el("time", "", parent); date.className = "ev-day"; date.dateTime = new Date(start).toISOString();
    el("span", say(at, "en", { month: "short" }), date);
    el("strong", String(at.getDate()), date);
  }
  function nearby(stops, e, parent) {
    var box = el("div", "", parent); box.className = "tr-near";
    stops.forEach(function (s) {
      var a = el("a", "", box); a.className = "tr-mini" + (over(s) ? " tr-off" : ""); a.href = "music/events/" + s.num;
      dayTile(venueDate(s.start, venueZone(s)), s.start, a);
      el("strong", city(s.place).name, a).className = "tr-town";
      follow(a, function () { visit(home() + s.num, { ev: 1 }); });
    });
    var all = el("a", "Tour dates", box); all.className = "tr-mini tr-all"; all.href = "music/events/" + e.tourNum;
    follow(all, function () { visit(home() + e.tourNum, { ev: 1 }); });
  }
  // every date of a tour, first to last; the next one has the bright button
  function dates(stops, parent) {
    el("h4", "Dates", parent);
    var list = el("div", "", parent), next = stops.filter(function (s) { return !s.cancelled && !over(s); })[0];
    list.className = "tr-list";
    stops.forEach(function (s) {
      var zone = venueZone(s), at = venueDate(s.start, zone), past = over(s), off = past || s.cancelled, where = city(s.place);
      var row = el("div", "", list);
      row.className = "tr-stop" + (s === next ? " tr-next" : "") + (off ? " tr-off" : "") + (s.cancelled ? " tr-gone" : "");
      dayTile(at, s.start, row);
      var a = el("a", "", row); a.className = "tr-at"; a.href = "music/events/" + s.num;
      el("strong", where.name, a);
      el("span", (s.tbd ? "Time TBD" : new Date(s.start).toLocaleString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone || undefined, timeZoneName: "short" })) + (where.rest ? " \u00b7 " + where.rest : ""), a);
      follow(a, function () { visit(home() + s.num, { ev: 1 }); });
      var who = el("div", "", row); who.className = "tr-who";
      withArtists(function () {
        byTime(s).forEach(function (t) {
          var r = find(t), b = el(r ? "button" : "span", "", who); b.className = "tr-artist"; b.title = r ? r[0] : t;
          if (r) { picture(r, b); b.type = "button"; b.onclick = function () { if (window.__openArtist) window.__openArtist(r[0]); }; }
          else el("span", t.charAt(0).toUpperCase(), b).className = "ev-pic";
          el("strong", r ? r[0] : t, b);
          if (setAt(s, t)) el("small", clock(setAt(s, t), zone), b);
        });
        if (s.artists) el("span", s.artists, who).className = "tr-names";
      });
      if (off) el("span", s.cancelled ? "Cancelled" : "Past", row).className = "tr-note";
      else if (/^https?:/i.test(s.link)) {
        var l = el("a", "Tickets", row); l.className = "tr-btn"; l.href = l.title = s.link; l.target = "_blank"; l.rel = "noopener nofollow";
      }
    });
  }
  // the tour behind a page number, put together from its dates: its lineup is everyone playing any of them
  function tourOf(num) {
    var stops = events.filter(function (v) { return String(v.tourNum) === num; }).sort(function (a, b) { return a.start - b.start; });
    if (!stops.length) return undefined;
    var on = stops.filter(function (s) { return !s.cancelled; }), next = on.filter(function (s) { return !over(s); })[0] || on[on.length - 1] || stops[0];
    var tags = [], names = [];
    stops.forEach(function (s) {
      (s.tags || []).forEach(function (t) { if (tags.indexOf(t) < 0) tags.push(t); });
      String(s.artists || "").split(",").forEach(function (n) { n = n.trim(); if (n && names.indexOf(n) < 0) names.push(n); });
    });
    return Object.assign({}, stops[0], { num: stops[0].tourNum, start: next.start, tbd: next.tbd, cancelled: !on.length, place: "", zone: venueZone(next), link: "", tags: tags, artists: names.join(", "), stops: stops });
  }
  // show whatever the address names: one event, or the calendar
  function sync() {
    var num = urlNum(), was = view.classList.contains("ev-one");
    if (!num) {
      if (!was) return;
      view.classList.remove("ev-one");
      page.innerHTML = ""; shown1 = ""; document.title = title;
      if (left) { month = left.month; day = left.day; draw(); $("list").scrollTop = left.top; left = null; }
      window.scrollTo(0, listY);
      return;
    }
    if (!was) { title = document.title; view.classList.add("ev-one"); window.scrollTo(0, 0); }
    var e = events.filter(function (v) { return String(v.num) === num; })[0] || tourOf(num);
    var message = e ? "" : loaded ? "That event isn\u2019t on the calendar." : failed ? "Couldn\u2019t load events." : "Loading\u2026";
    var key = num + (e ? JSON.stringify(e) : message);
    if (key === shown1) return;
    shown1 = key;
    if (e) { var d = venueDate(e.start, venueZone(e)); month = new Date(d.getFullYear(), d.getMonth(), 1); day = 0; draw(); document.title = e.title + " | The Furrest"; }
    else document.title = title;
    fill(e, message);
  }
  var drawn = false;
  function draw() {
    drawn = true;
    var y = month.getFullYear(), m = month.getMonth(), grid = $("grid"), list = $("list");
    // with types ticked, only events carrying at least one of them are shown; with none ticked, all are
    var want = [].map.call($("filter").querySelectorAll("input:checked"), function (c) { return c.value; });
    // with a city chosen, only events within the chosen distance of it
    var near = window.FMNear && window.FMNear.city(), reach = near ? window.FMNear.radius() : 0;
    var pool = !near ? events : events.filter(function (e) { var d = window.FMNear.distance(e); return d !== null && d <= reach; });
    var inMonth = pool.filter(function (e) {
      var d = venueDate(e.start, venueZone(e)), types = String(e.type || "").split(", ");
      return d.getFullYear() === y && d.getMonth() === m && (!want.length || want.some(function (t) { return types.indexOf(t) > -1; }));
    });
    var busy = {};
    inMonth.forEach(function (e) { busy[venueDate(e.start, venueZone(e)).getDate()] = 1; });
    $("month").textContent = month.toLocaleDateString("en", { month: "long", year: "numeric" });
    grid.innerHTML = list.innerHTML = "";
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach(function (d) { el("b", d, grid); });
    for (var i = 0; i < month.getDay(); i++) el("span", "", grid);
    for (var n = 1; n <= new Date(y, m + 1, 0).getDate(); n++) (function (n) {
      var b = el("button", n, grid);
      var has = !!busy[n];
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
    var shown = inMonth.filter(function (e) { return !day || venueDate(e.start, venueZone(e)).getDate() === day; });
    if (near && loaded) {
      var ticked = function (e) { var t = String(e.type || "").split(", "); return !want.length || want.some(function (w) { return t.indexOf(w) > -1; }); };
      var ahead = function (e) { return e.start >= Date.now() - 432e5; };
      // a search covers every upcoming month, soonest first; picking a day narrows it to that day
      if (!day) shown = pool.filter(function (e) { return ahead(e) && ticked(e); }).sort(function (a, b) { return a.start - b.start; });
    }
    if (!loaded && !failed) { cardShell(list); cardShell(list); }
    else if (!shown.length) el("p", !loaded ? "Couldn\u2019t load events." : near ? "No events near " + near.name + (day ? " that day." : ". Try a bigger distance.") : want.length ? "No matching events." : "No events.", list).className = "card";
    shown.forEach(function (e) {
      var card = el("article", "", list);
      card.className = "card ev-card" + (e.cancelled ? " ev-cancelled" : "");
      // the banner, blurred and dimmed behind the card (like the artist cards)
      if (e.banner || e.icon && isRelease(e)) {
        var bg = el("div", "", card); bg.className = "ev-card-bg"; bg.setAttribute("aria-hidden", "true");
        var im = el("img", "", bg); im.alt = ""; im.loading = "lazy"; im.src = "api/events/" + (e.banner ? "banner" : "icon") + "?id=" + picId(e);
      }
      var a = el("a", "", card);
      a.className = "ev-open"; a.href = "music/events/" + e.num;
      head(e, a);
      if (near) {
        var away = Math.round(window.FMNear.distance(e));
        el("span", away < 1 ? "In " + near.name : away + (away === 1 ? " mile from " : " miles from ") + near.name, a).className = "ev-dist";
      }
      follow(a, function () { listY = window.scrollY; left = { month: month, day: day, top: $("list").scrollTop }; visit(home() + e.num, { ev: 1 }); });
    });
    // the first draw runs before the list's scroll watcher is set up
    requestAnimationFrame(function () { $("list").dispatchEvent(new Event("scroll")); });
  }
  // the request form opens in a popup window; the X, Escape or a click outside closes it
  var dlg = $("dlg"), pressedOutside = false;
  // Requesting opens in the same window: a mock-up of the event page that is filled in place (#request).
  var making = /^#request(=|$)/.test(location.hash), readDates = function () { return null; }, placeZones = null;
  $("ask").onclick = function () {
    var date = $("form").elements.date.value;
    location.assign(home() + "#request" + (date ? "=" + date : ""));
  };
  // the page is set up as it loads, so going into or out of #request loads it again (Back button included)
  window.addEventListener("hashchange", function () { if (/^#request(=|$)/.test(location.hash) !== making) location.reload(); });
  $("close").onclick = function () { if (making) location.href = home(); else dlg.close(); };
  if (making) {
    view.classList.add("ev-making");
    document.title = "Request an event | The Furrest";
    dlg.setAttribute("open", "");
    $("close").className = "ev-back";
    $("form").appendChild($("close")); // inside the card, where the event page has it
    $("close").innerHTML = '<span class="arw arw-l" aria-hidden="true"></span> Back';
    var when = $("form").elements.date;
    var tile = function () {
      var d = when.value ? new Date(when.value + "T12:00") : null;
      $("m").textContent = d ? d.toLocaleString("en", { month: "short" }) : "Date";
      $("d").textContent = d ? d.getDate() : "?";
      var release = $("w").getAttribute("data-release");
      $("w").textContent = d ? (release ? "Out " : "") + d.toLocaleString("en", { weekday: "long" }) : release ? "Release date" : "Pick a date";
    };
    when.value = location.hash.split("=")[1] || "";
    tile();
    when.addEventListener("input", tile);
    // Ticking "Tour" swaps the date panel for a list of dates, each with its own time, place, link and lineup.
    // the TBD button next to a time: pressed, only the day is asked for
    var tbdButton = function (time, wrap) {
      var b = el("button", "TBD", wrap); b.type = "button"; b.className = "ev-tbd"; b.setAttribute("aria-label", "Time to be decided");
      time.setTbd = function (on) {
        time.tbd = on; time.disabled = on; if (on) time.value = "";
        b.setAttribute("aria-pressed", String(on));
      };
      b.onclick = function () { time.setTbd(!time.tbd); $("status").textContent = ""; };
      time.setTbd(false);
      return b;
    };
    var oneTime = $("form").elements.time, oneTbd = tbdButton(oneTime, oneTime.parentNode);
    oneTime.parentNode.classList.add("ev-when");
    cast.startsAt(function () { return oneTime.value; });
    placeZones = zoneBox($("form").elements.place, function () { return !!$("form").querySelector('input[value="Real World"]:checked'); });
    $("form").elements.place.after(placeZones.box);
    var touring = false, rows = [], seq = 0, datesBox = $("dates"), addDate = $("add-date");
    var cell = function (row, cls, type, label, max) {
      var i = el("input", "", row.box); i.className = "field " + cls; i.type = type; i.setAttribute("aria-label", label);
      if (type === "text" || type === "url") i.placeholder = label;
      if (max) i.maxLength = max;
      return i;
    };
    var dateRow = function (from) {
      var row = { box: el("div", "", datesBox) }, n = ++seq;
      row.box.className = "tr-row";
      var t = el("time", "", row.box); t.className = "ev-day";
      var mon = el("span", "Date", t), num = el("strong", "?", t);
      row.date = cell(row, "tr-date", "date", "Date"); row.time = cell(row, "tr-time", "time", "Time");
      var wrap = el("div", "", row.box); wrap.className = "ev-when tr-when"; wrap.appendChild(row.time); tbdButton(row.time, wrap);
      row.place = cell(row, "tr-place", "text", "Address", 120); row.link = cell(row, "tr-link", "url", "Ticket link", 300);
      row.place.title = "Street, city, state ZIP or country";
      var where = el("div", "", row.box); where.className = "tr-place"; row.place.classList.remove("tr-place"); row.box.insertBefore(where, row.link); where.appendChild(row.place);
      row.zone = zoneBox(row.place, function () { return true; }); where.appendChild(row.zone.box);
      row.date.required = row.time.required = true;
      Object.keys(from || {}).forEach(function (k) { row[k].value = from[k]; }); row.zone.check();
      var line = el("div", "", row.box); line.className = "tr-line fg";
      var chips = el("div", "", line); chips.className = "ev-tags";
      var box = el("input", "", line); box.className = "field"; box.type = "text"; box.maxLength = 200; box.autocomplete = "off"; box.placeholder = "Lineup for this date"; box.setAttribute("aria-label", "Lineup for this date");
      var sug = el("div", "", line); sug.className = "ev-sug"; sug.id = "ev-sug-" + n;
      row.cast = lineup(box, sug, chips);
      row.cast.startsAt(function () { return row.time.value; });
      var x = el("button", "\u00d7", row.box); x.type = "button"; x.className = "tr-x"; x.setAttribute("aria-label", "Remove this date");
      x.onclick = function () { rows.splice(rows.indexOf(row), 1); row.box.remove(); count(); addDate.focus(); };
      var show = function () {
        var d = row.date.value ? new Date(row.date.value + "T12:00") : null;
        mon.textContent = d ? d.toLocaleString("en", { month: "short" }) : "Date"; num.textContent = d ? d.getDate() : "?";
      };
      row.date.addEventListener("input", show); show();
      // once this date is left, it moves to its place in the order; dates still empty stay last
      row.box.addEventListener("focusout", function (e) { if (!e.relatedTarget || !row.box.contains(e.relatedTarget)) setTimeout(function () { settle(row); }); });
      rows.push(row); count();
      return row;
    };
    var at = function (row) { return row.date.value ? row.date.value + "T" + (row.time.tbd ? "12:00" : row.time.value || "00:00") : "9"; };
    var settle = function (row) {
      if (rows.indexOf(row) < 0 || row.box.contains(document.activeElement)) return;
      var others = rows.filter(function (r) { return r !== row; }), i = 0;
      while (i < others.length && at(others[i]) <= at(row)) i++;
      if (rows[i] === row) return;
      others.splice(i, 0, row); rows = others;
      datesBox.insertBefore(row.box, rows[i + 1] ? rows[i + 1].box : null);
    };
    var count = function () {
      addDate.hidden = rows.length >= 20;
      rows.forEach(function (r) { r.box.lastChild.disabled = rows.length < 3; });
    };
    addDate.onclick = function () { dateRow().date.focus(); };
    var tours = function (on) {
      var f = $("form"), one = ["date", "time", "place", "link"];
      touring = on;
      f.classList.toggle("ev-tour", on);
      f.elements.date.required = f.elements.time.required = !on;
      $("tour").disabled = !on; $("tour").hidden = !on;
      // what was already typed becomes the first date, and the first date goes back into the form when it stops being a tour
      if (!on) {
        if (rows.length) { one.forEach(function (k) { f.elements[k].value = rows[0][k].value; }); oneTime.setTbd(rows[0].time.tbd); placeZones.set(rows[0].zone.read()); rows[0].cast.give(cast); }
        return;
      }
      var from = {}, picked = placeZones.read(); one.forEach(function (k) { from[k] = f.elements[k].value; });
      if (rows.length) { one.forEach(function (k) { rows[0][k].value = from[k]; }); rows[0].time.setTbd(oneTime.tbd); rows[0].zone.set(picked); rows[0].date.dispatchEvent(new Event("input")); cast.give(rows[0].cast); return; }
      var first = dateRow(from); first.time.setTbd(oneTime.tbd); if (picked) first.zone.set(picked); cast.give(first.cast); dateRow();
    };
    $("form").addEventListener("reset", function () { rows = []; datesBox.innerHTML = ""; oneTime.setTbd(false); setTimeout(function () { placeZones.set(""); }); });
    readDates = function () {
      return !touring ? null : rows.map(function (r) {
        var picked = r.zone.read(), zone = venueZone({ type: "Real World", place: r.place.value, zone: picked });
        return Object.assign(r.cast.read(), { cast: r.cast, tbd: r.time.tbd, times: r.cast.moments(r.date.value, zone), start: venueStart(r.date.value + "T" + (r.time.tbd ? "12:00" : r.time.value), zone), place: r.place.value, zone: picked, link: r.link.value });
      });
    };
    // ticking only "Song release" turns the mock-up into a release page
    var word = function () {
      var f = $("form"), kinds = [].slice.call(f.querySelectorAll("input[name=type]")), on = kinds.filter(function (c) { return c.checked; });
      var release = on.some(isSong);
      function isSong(c) { return isRelease({ type: c.value }); }
      var has = function (v) { return on.some(function (c) { return c.value === v; }); }, tour = has("Tour") && !release, virtual = has("Virtual Reality") && !release;
      // a song release and an event don't mix, and neither do a tour and a virtual event: ticking one side puts the other away until it's unticked
      kinds.forEach(function (c) {
        var away = on.length > 0 && isSong(c) !== release || tour && c.value === "Virtual Reality" || virtual && !tour && c.value === "Tour";
        if (away) c.checked = false;
        c.parentNode.style.display = away ? "none" : "";
      });
      f.classList.toggle("ev-notrel", on.length > 0 && !release);
      f.classList.toggle("ev-virtual", virtual);
      setTimed(has("DJ set") && !release);
      if (tour !== touring) {
        // a tour is always in person
        if (tour) kinds.forEach(function (c) { if (c.value === "Real World") c.checked = true; });
        tours(tour);
      }
      var name = f.elements.title, date = f.elements.date;
      name.placeholder = release ? "Song title" : tour ? "Tour name" : "Event name";
      name.setAttribute("aria-label", release ? "Song title" : tour ? "Tour name" : "Event name");
      date.setAttribute("aria-label", release ? "Release date" : "Date");
      if (release && oneTime.tbd) oneTime.setTbd(false);
      oneTbd.hidden = release; // a release has its time
      f.elements.place.parentNode.style.display = release ? "none" : "";
      // a release asks for one big cover and no banner
      f.classList.toggle("ev-rel", release);
      f.elements.banner.required = !release;
      f.elements.icon.required = release;
      f.elements.link.placeholder = release ? "Listen or pre-save link" : "Ticket or event link";
      if (!f.elements.icon.files.length) $("icon-name").textContent = release ? "+ Cover" : "+ Icon";
      $("lineup").textContent = release ? "Artists" : "Lineup";
      $("w").setAttribute("data-release", release ? "1" : "");
      placeZones.check();
      tile();
    };
    $("form").addEventListener("change", function (e) {
      if (e.target.name !== "type") return;
      // in person or virtual, never both: picking one lets go of the other
      var where = e.target.closest(".ev-where");
      if (where && e.target.checked) [].forEach.call(where.querySelectorAll("input"), function (c) { c.checked = c === e.target; });
      word();
    });
    // a message about the last try goes away once something is changed (picking a picture sets its own)
    ["input", "change"].forEach(function (type) {
      $("form").addEventListener(type, function (e) { if (e.target.type !== "file") $("status").textContent = ""; });
    });
    $("form").addEventListener("reset", function () { setTimeout(word); });
    // take on the banner's colours, as the finished page does
    $("form").addEventListener("load", function (e) {
      if (e.target.closest(".ev-thumb-banner")) tint(e.target, $("form"));
    }, true);
    $("form").addEventListener("reset", function () { $("form").classList.remove("ev-tinted"); });
    $("form").addEventListener("reset", function () { setTimeout(tile); });
  }
  // only a press that starts and ends outside counts, so dragging a text selection out doesn't close it
  dlg.addEventListener("pointerdown", function (e) { pressedOutside = e.target === dlg; });
  dlg.addEventListener("click", function (e) { if (!making && pressedOutside && e.target === dlg) dlg.close(); });
  window.addEventListener("hashchange", function () { if (dlg.open && !making) dlg.close(); });
  // fades the top or bottom of the list while there are more events that way
  var listBox = $("list");
  function fade() {
    listBox.classList.toggle("above", listBox.scrollTop > 2);
    listBox.classList.toggle("more", listBox.scrollHeight - listBox.clientHeight - listBox.scrollTop > 2);
  }
  listBox.addEventListener("scroll", fade, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(fade).observe(listBox);
  function move(by) { month = new Date(month.getFullYear(), month.getMonth() + by, 1); day = 0; draw(); }
  $("filter").onchange = draw;
  if (window.FMNear) window.FMNear.onChange(draw);
  $("prev").onclick = function () { move(-1); };
  $("next").onclick = function () { move(1); };
  // on the other pages the calendar isn't on screen yet, so its first draw waits until the page has settled
  function firstDraw() { if (!drawn) draw(); }
  if (making || !window.__route || window.__route() === "events") draw();
  else addEventListener("load", function () { (window.requestIdleCallback || function (f) { setTimeout(f, 1500); })(firstDraw, { timeout: 4000 }); });
  function load() {
    firstDraw();
    fetch("/api/events").then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) { events = d.events; loaded = true; var top = $("list").scrollTop; draw(); $("list").scrollTop = top; sync(); })
      .catch(function () {
      failed = true;
      // framed like the "No events." message
        $("list").innerHTML = "";
        el("p", "Couldn\u2019t load events.", $("list")).className = "card";
        sync();
      });
  }
  // for the artist pop-up: what an artist is playing next, soonest first
  var asked = null;
  window.__artistEvents = function (name) {
    var n = String(name).trim().toLowerCase();
    if (!loaded && !asked) asked = fetch("/api/events").then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) { if (!loaded) events = d.events; }).catch(function () { asked = null; });
    return Promise.resolve(loaded ? null : asked).then(function () {
      return events.filter(function (e) {
        return !e.cancelled && !over(e) && (e.tags || []).concat(String(e.artists || "").split(",")).some(function (t) { return t.trim().toLowerCase() === n; });
      }).sort(function (a, b) { return a.start - b.start; }).map(function (e) {
        var zone = venueZone(e), tag = (e.tags || []).filter(function (t) { return t.toLowerCase() === n; })[0], set = setAt(e, tag);
        var where = isRelease(e) ? "" : /Real World/i.test(e.type || "") ? e.place && city(e.place).name : e.place;
        return {
          row: function (parent) {
            var a = el("a", "", parent); a.className = "mx-ev"; a.href = "music/events/" + e.num;
            dayTile(venueDate(e.start, zone), e.start, a);
            var text = el("span", "", a); text.className = "mx-ev-t";
            el("strong", e.title, text);
            el("small", [isRelease(e) ? "Song release" : e.tbd && !set ? "Time TBD" : new Date(set || e.start).toLocaleString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone || undefined, timeZoneName: "short" }), where].filter(Boolean).join(" \u00b7 "), text);
            return a;
          },
          go: function () { if (urlNum() !== String(e.num)) visit(home() + e.num, { ev: 1 }); }
        };
      });
    });
  };
  function maybeLoad() { if (window.__route && window.__route() === "events") load(); }
  window.__loadEvents = load; // fetched before the page glides up to Events
  window.addEventListener("hashchange", function () { sync(); maybeLoad(); });
  sync();
  maybeLoad();
  // Picked pictures are cropped before they're sent (redrawing also drops a photo's location and camera details).
  // The banner is cropped right where it sits in the form; the icon gets a small window.
  var crops = {}, inForm = null; // inForm: the banner crop that is open now
  var KINDS = {
    banner: { label: "file-name", w: 1500, h: 500, out: 1500, type: "image/jpeg", title: "Crop Banner" },
    icon: { label: "icon-name", w: 500, h: 500, out: 500, type: "image/png", title: "Crop Image" }
  };
  function cropper(kind, img, last, done) {
    var k = KINDS[kind], inline = kind === "banner", place = inline ? $("form").elements.banner.closest(".ev-l-banner") : document.body;
    var box = el(inline ? "div" : "dialog", "", place), panel = box;
    box.className = inline ? "ev-crop-in" : "ev-crop";
    box.setAttribute("aria-label", k.title);
    if (inline) { box.setAttribute("role", "group"); place.classList.add("ev-cropping"); }
    else { panel = el("div", "", box); panel.className = "ev-crop-panel"; el("h4", k.title, panel); }
    var stage = inline ? el("div", "", box) : panel;
    if (inline) { stage.className = "ev-crop-stage"; panel = el("div", "", box); panel.className = "ev-crop-bar"; }
    var c = el("canvas", "", stage); c.width = k.w; c.height = k.h; c.tabIndex = 0;
    c.setAttribute("aria-label", "Drag or use the arrow keys to position the picture");
    var bar = el("div", "", panel); bar.className = "ev-zoom";
    el("span", "\u2212", bar).setAttribute("aria-hidden", "true");
    var zoom = el("input", "", bar); zoom.type = "range"; zoom.min = 1; zoom.max = 4; zoom.step = 0.01;
    zoom.setAttribute("aria-label", "Zoom");
    el("span", "+", bar).setAttribute("aria-hidden", "true");
    var base = Math.max(k.w / img.naturalWidth, k.h / img.naturalHeight);
    // the middle of the crop, in the picture's own pixels
    var at = last ? { x: last.x, y: last.y } : { x: img.naturalWidth / 2, y: img.naturalHeight / 2 };
    zoom.value = last ? last.zoom : 1;
    var g = c.getContext("2d");
    function area() {
      var s = base * zoom.value, w = k.w / s, h = k.h / s;
      at.x = Math.min(Math.max(at.x, w / 2), img.naturalWidth - w / 2);
      at.y = Math.min(Math.max(at.y, h / 2), img.naturalHeight - h / 2);
      return { x: at.x - w / 2, y: at.y - h / 2, w: w, h: h, s: s };
    }
    function paint(ctx, w, h) {
      var r = area();
      ctx.fillStyle = "#1a145c"; ctx.fillRect(0, 0, w, h); // behind see-through parts
      ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, w, h);
    }
    function draw() { paint(g, k.w, k.h); }
    // dx and dy are how far the picture moves on screen, in canvas pixels
    function move(dx, dy) { var s = area().s; at.x -= dx / s; at.y -= dy / s; draw(); }
    function zoomTo(z) { zoom.value = z; draw(); }
    // one finger or the mouse moves the picture, two fingers zoom it
    var held = {};
    function spread() { var p = Object.keys(held).map(function (i) { return held[i]; }); return p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0; }
    c.onpointerdown = function (e) { held[e.pointerId] = { x: e.clientX, y: e.clientY }; c.setPointerCapture(e.pointerId); };
    c.onpointermove = function (e) {
      var p = held[e.pointerId];
      if (!p) return;
      var r = k.w / c.clientWidth, n = Object.keys(held).length, was = spread(), dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (was) zoomTo(zoom.value * spread() / was);
      move(dx * r / n, dy * r / n);
    };
    c.onpointerup = c.onpointercancel = function (e) { delete held[e.pointerId]; };
    c.addEventListener("wheel", function (e) { e.preventDefault(); zoomTo(zoom.value * Math.exp(-e.deltaY * (e.deltaMode ? 0.03 : 0.0015))); }, { passive: false });
    c.onkeydown = function (e) {
      var d = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
      if (d) { e.preventDefault(); move(d[0], d[1]); }
    };
    zoom.oninput = draw;
    var row = el("div", "", panel); row.className = "ev-actions";
    var cancel = el("button", "Cancel", row), use = el("button", "Crop", row);
    use.type = cancel.type = "button"; cancel.className = "qbtn qbtn-dark"; use.className = "qbtn qbtn-lit";
    function finish(result) { window.removeEventListener("popstate", stop); if (inline) { inForm = null; place.classList.remove("ev-cropping"); } else box.close(); box.remove(); done(result); }
    function stop() { finish(null); }
    use.onclick = function () {
      var r = area(), o = document.createElement("canvas"), out = "";
      var w = kind === "icon" ? k.out : Math.max(1, Math.round(Math.min(k.out, r.w)));
      for (; ; w = Math.round(w * 0.75)) {
        o.width = w; o.height = Math.max(1, Math.round(w * k.h / k.w));
        paint(o.getContext("2d"), o.width, o.height);
        out = o.toDataURL(k.type, 0.85);
        if (out.length < 1200000 || w < 200) break;
      }
      finish({ out: out, x: at.x, y: at.y, zoom: zoom.value });
    };
    cancel.onclick = stop;
    window.addEventListener("popstate", stop);
    draw();
    if (inline) {
      inForm = { use: use.onclick, stop: stop };
      box.onkeydown = function (e) {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); stop(); }
        else if (e.key === "Enter" && e.target === zoom) { e.preventDefault(); use.onclick(); }
      };
      c.focus({ preventScroll: true });
      return;
    }
    box.addEventListener("cancel", function (e) { e.preventDefault(); stop(); });
    box.showModal();
  }
  Object.keys(KINDS).forEach(function (kind) {
    var k = KINDS[kind], picker = $("form").elements[kind], label = $(k.label), none = label.textContent;
    var thumb = el("button", "", $(kind + "-size").parentNode); thumb.type = "button"; thumb.hidden = true;
    thumb.className = "ev-thumb ev-thumb-" + kind;
    var shown = el("img", "", thumb); shown.alt = "";
    el("span", "Crop", thumb);
    thumb.setAttribute("aria-label", "Crop the " + kind);
    // the picture covers the upload button, so it gets its own way to pick another
    var swap = el("button", "Change", thumb.parentNode); swap.type = "button"; swap.className = "ev-swap"; swap.hidden = true;
    swap.setAttribute("aria-label", "Change the " + kind);
    swap.onclick = function () { picker.click(); };
    function hand(file) { var keep = new DataTransfer(); keep.items.add(file); picker.files = keep.files; }
    function clear(message) {
      delete crops[kind]; picker.value = ""; thumb.hidden = swap.hidden = true;
      label.textContent = message || none; picker.parentNode.classList.remove("has-file");
    }
    // the new picture didn't work out: the one from before stays, if there was one
    function undo(before, message) {
      if (!before) return clear(message);
      crops[kind] = before; hand(before.file);
      if (message) $("status").textContent = message;
    }
    function open(file, before) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onerror = function () { URL.revokeObjectURL(url); undo(before, "Couldn\u2019t read that image"); };
      img.onload = function () {
        URL.revokeObjectURL(url);
        var last = crops[kind] && crops[kind].file === file ? crops[kind] : null;
        cropper(kind, img, last, function (result) {
          if (!result) { if (!last) undo(before); return; }
          result.file = file; crops[kind] = result;
          shown.src = result.out; thumb.hidden = swap.hidden = false;
          label.textContent = file.name; picker.parentNode.classList.add("has-file");
        });
      };
      img.src = url;
    }
    picker.onchange = function () {
      var f = picker.files[0], before = crops[kind];
      if (!f) return undo(before);
      if (f.size > 3 * 1024 * 1024) return undo(before, "Too big (3 MB max)");
      if (before) $("status").textContent = "";
      open(f, before);
    };
    thumb.onclick = function () { open(crops[kind].file); };
    $("form").addEventListener("reset", function () { if (kind === "banner" && inForm) inForm.stop(); clear(); });
  });
  $("form").onsubmit = function (ev) {
    ev.preventDefault();
    if (inForm) inForm.use(); // sent without pressing Crop: it goes as shown
    var f = ev.target, b = f.querySelector("button[type=submit], button:not([type])"), data = Object.fromEntries(new FormData(f));
    data.type = new FormData(f).getAll("type").join(", ");
    if (isRelease(data)) data.place = ""; // a venue typed before picking the type isn't sent
    if (!data.type) { $("status").textContent = "Pick at least one type."; return; }
    var stops = readDates();
    if (stops ? stops.some(function (t) { return t.cast.ask(); }) : cast.ask()) return;
    Object.assign(data, stops ? { tags: [], artists: "" } : cast.read());
    if (stops) {
      // each date has its own lineup; the tour's page puts them together
      data.dates = stops.map(function (t) { return { start: t.start, tbd: t.tbd, times: t.times, place: t.place, zone: t.zone || undefined, link: t.link, tags: t.tags, artists: t.artists }; });
      if (data.dates.some(function (t) { return !t.tags.length && !t.artists; })) { $("status").textContent = "Every date needs a lineup."; return; }
      data.link = data.place = "";
    }
    var release = isRelease(data);
    data.tbd = !!f.elements.time.tbd;
    if (!stops && placeZones && placeZones.read()) data.zone = placeZones.read();
    data.start = venueStart(data.date + "T" + (data.tbd ? "12:00" : data.time), venueZone(data));
    if (!stops) data.times = cast.moments(data.date, venueZone(data));
    b.disabled = true;
    var file = release ? null : f.elements.banner.files[0]; // a banner picked before ticking "Song release" isn't sent
    delete data.banner;
    var iconFile = f.elements.icon.files[0];
    delete data.icon;
    (file ? Promise.resolve().then(function () { return crops.banner.out; }).catch(function () { throw "Couldn\u2019t read that image."; }) : Promise.resolve(""))
      .then(function (banner) {
        if (banner) data.banner = banner;
        return iconFile ? Promise.resolve().then(function () { return crops.icon.out; }).catch(function () { throw "Couldn\u2019t read that icon."; }) : "";
      })
      .then(function (icon) {
        if (icon) data.icon = icon;
        return fetch("/api/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
      })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d.ok) { f.reset(); cast.reset(); } $("status").textContent = d.ok ? "Request sent." : d.error; })
      .catch(function (err) { $("status").textContent = typeof err === "string" ? err : "Couldn\u2019t send. Try again."; })
      .then(function () { b.disabled = false; });
  };
})();
