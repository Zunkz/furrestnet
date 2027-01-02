// Events page: the calendar, each event's own page and the request form.
(function () {
  var $ = function (id) {
    return document.getElementById("ev-" + id);
  };
  /* VENUE-TIME-START: in-person events read in the venue's time zone, taken from the address */
  var VZ = {
    America_New_York: "CT DC DE FL GA IN MA MD ME MI NC NH NJ NY OH PA RI SC VA VT WV KY",
    America_Chicago: "AL AR IA IL KS LA MN MO MS ND NE OK SD TN TX WI",
    America_Denver: "CO MT NM UT WY ID",
    America_Phoenix: "AZ",
    America_Los_Angeles: "CA NV OR WA",
    America_Anchorage: "AK",
    Pacific_Honolulu: "HI",
  };
  // Other countries, by the name their address ends with: "zone|name|name". Those without a zone here are split up in VP.
  var VC = (
    "Europe/London|uk|united kingdom|great britain|gb|england|scotland|wales|northern ireland;Europe/Dublin|ireland|republic of ireland;Europe/Lisbon|portugal;Europe/Madrid|spain|espana;Europe/Paris|france;Europe/Berlin|germany|deutschland;" +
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
    "|canada;|australia;|mexico;|brazil|brasil;|indonesia;|russia|russian federation;|georgia;|jamaica"
  )
    .split(";")
    .map(function (l) {
      return l.split("|");
    });
  // countries with several zones: by state, province or main city (codes in capitals have to be typed that way)
  var VP = {
    canada:
      "America/St_Johns|NL|newfoundland|st. john's;America/Halifax|NS|NB|PE|nova scotia|new brunswick|prince edward island|halifax|moncton;America/Toronto|QC|ON|quebec|ontario|toronto|ottawa|montreal|mississauga|hamilton;America/Winnipeg|MB|manitoba|winnipeg;America/Regina|SK|saskatchewan|regina|saskatoon;America/Edmonton|AB|NT|alberta|northwest territories|calgary|edmonton;America/Vancouver|BC|british columbia|vancouver|victoria;America/Whitehorse|YT|yukon|whitehorse;America/Iqaluit|NU|nunavut",
    australia:
      "Australia/Sydney|NSW|ACT|new south wales|sydney|canberra|newcastle;Australia/Melbourne|VIC|victoria|melbourne|geelong;Australia/Hobart|TAS|tasmania|hobart;Australia/Brisbane|QLD|queensland|brisbane|gold coast|cairns;Australia/Adelaide|SA|south australia|adelaide;Australia/Perth|WA|western australia|perth|fremantle;Australia/Darwin|NT|northern territory|darwin",
    mexico:
      "America/Mexico_City|CDMX|mexico city|ciudad de mexico|guadalajara|jalisco|jal|zapopan|monterrey|nuevo leon|puebla|queretaro|leon|guanajuato|merida|yucatan|oaxaca|veracruz|toluca|puerto vallarta|acapulco|morelia|aguascalientes|san luis potosi|san miguel de allende;America/Cancun|cancun|quintana roo|playa del carmen|tulum|cozumel;America/Tijuana|tijuana|mexicali|ensenada|rosarito|baja california;America/Mazatlan|mazatlan|sinaloa|culiacan|cabo san lucas|san jose del cabo|los cabos|la paz|baja california sur;America/Hermosillo|sonora|hermosillo;America/Chihuahua|chihuahua",
    brazil:
      "America/Sao_Paulo|SP|RJ|MG|ES|PR|SC|RS|DF|GO|sao paulo|rio de janeiro|brasilia|curitiba|porto alegre|belo horizonte|florianopolis|goiania|campinas|vitoria;America/Bahia|BA|bahia|salvador;America/Recife|PE|recife|pernambuco;America/Fortaleza|CE|RN|PB|PI|MA|fortaleza|natal;America/Maceio|AL|SE|maceio;America/Belem|PA|AP|belem;America/Araguaina|TO;America/Manaus|AM|manaus;America/Porto_Velho|RO;America/Boa_Vista|RR;America/Cuiaba|MT|cuiaba;America/Campo_Grande|MS|campo grande;America/Rio_Branco|AC|rio branco",
    indonesia:
      "Asia/Jakarta|jakarta|java|jawa|bandung|surabaya|yogyakarta|semarang|bekasi|tangerang|medan|batam|sumatra;Asia/Makassar|bali|denpasar|ubud|lombok|makassar;Asia/Jayapura|papua|jayapura",
    russia:
      "Europe/Kaliningrad|kaliningrad;Europe/Moscow|moscow|moskva|saint petersburg|st. petersburg|st petersburg|kazan|sochi|krasnodar|voronezh|nizhny novgorod;Europe/Samara|samara;Asia/Yekaterinburg|yekaterinburg|ekaterinburg|chelyabinsk|ufa|perm;Asia/Omsk|omsk;Asia/Novosibirsk|novosibirsk;Asia/Krasnoyarsk|krasnoyarsk;Asia/Irkutsk|irkutsk;Asia/Vladivostok|vladivostok|khabarovsk",
    georgia: "Asia/Tbilisi|tbilisi|batumi|kutaisi",
    jamaica: "America/Jamaica|kingston|montego bay|negril|ocho rios",
    spain:
      "Atlantic/Canary|canarias|canary islands|las palmas|tenerife|gran canaria|lanzarote|fuerteventura",
    portugal: "Atlantic/Azores|azores|acores|ponta delgada;Atlantic/Madeira|madeira|funchal",
  };
  var VUS = /\b([A-Z]{2})\b[ ,]+(?:\d{5}(?:-\d{4})?\b|USA?\b|United States)/;
  var CA_POST = /\b([ABCEGHJ-NPR-TVXY])\d[A-Z] ?\d[A-Z]\d\b/i,
    UK_POST = /\b[A-Z]{1,2}\d[A-Z\d]? ?\d[ABD-HJLNP-UW-Z]{2}$/i;
  function venuePlain(s) {
    return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }
  // the zone of the state or city named last in "text"
  function venuePart(key, text) {
    var best = "",
      end = -1;
    (VP[key] || "").split(";").forEach(function (l) {
      l.split("|")
        .slice(1)
        .forEach(function (n) {
          var re = new RegExp(
              "(?:^|[^A-Za-z])" + n.replace(".", "\\.") + "(?![A-Za-z])",
              n === n.toUpperCase() ? "g" : "gi"
            ),
            m;
          while ((m = re.exec(text)))
            if (m.index + m[0].length > end) {
              end = m.index + m[0].length;
              best = l.split("|")[0];
            }
        });
    });
    return best;
  }
  // an address outside the US: { key: country, name: it as typed, parts: the address before it, zone }; null for any other
  var lands = {};
  function venueLand(place) {
    place = String(place || "").trim();
    if (place in lands) return lands[place];
    var parts = place
        .split(",")
        .map(function (s) {
          return s.trim();
        })
        .filter(Boolean),
      last = (parts[parts.length - 1] || "").replace(UK_POST, "").trim();
    var words = last.replace(/^[\d -]+ | [\d -]+$/g, "").split(/\s+/),
      row = null,
      name = "",
      n;
    for (n = Math.min(4, words.length); n && !row; n--) {
      var said = venuePlain(words.slice(-n).join(" "))
        .toLowerCase()
        .replace(/\./g, "")
        .replace(/^the /, "");
      // without a comma before it, it has to look like the end of an address and not like "New Mexico" or "Rue de France"
      if (
        n < words.length &&
        ((parts.length < 2 && !/\d/.test(last)) ||
          /^(new|north|south|east|west|little|old|port|de|di|da|du|del|della|of|the|rue|via|avenue|calle)$/i.test(
            words[words.length - n - 1]
          ))
      )
        continue;
      row = VC.filter(function (l) {
        return l.indexOf(said, 1) > 0;
      })[0];
      if (row) {
        name = words.slice(-n).join(" ");
        parts.pop();
        var rest = last.replace(name, "").trim();
        if (rest) parts.push(rest);
      }
    }
    var text = venuePlain(place),
      key = row ? row[1] : "",
      post = CA_POST.exec(text),
      zone = "";
    if (!row && !VUS.test(place)) {
      if (post) key = "canada";
      else if (
        /\b(?:(?:NSW|VIC|TAS|ACT|QLD)[ ,]+\d{4}|SA[ ,]+5\d{3}|WA[ ,]+6\d{3}|NT[ ,]+0\d{3})(?!\d)/.test(
          text
        )
      )
        key = "australia";
      else if (UK_POST.test(text) && !/\d(st|nd|rd|th)$/.test(text)) key = "uk";
    }
    if (key === "canada" && post) {
      n = post[1].toUpperCase();
      zone =
        "America/" +
        (n === "X"
          ? /X0[ABC]/i.test(post[0])
            ? "Iqaluit"
            : "Edmonton"
          : {
              A: "St_Johns",
              B: "Halifax",
              C: "Halifax",
              E: "Halifax",
              R: "Winnipeg",
              S: "Regina",
              T: "Edmonton",
              V: "Vancouver",
              Y: "Whitehorse",
            }[n] || "Toronto");
    } else if (key)
      zone =
        venuePart(key, venuePlain(parts.join(", "))) ||
        (row ? row[0] : key === "uk" ? "Europe/London" : "");
    return (lands[place] = key ? { key: key, name: name, parts: parts, zone: zone } : null);
  }
  // the zone an address is in, "" if it doesn't say
  function placeZone(place) {
    var land = venueLand(place),
      m = VUS.exec(place || "");
    if (land && land.zone) return land.zone;
    var k =
      m &&
      Object.keys(VZ).filter(function (z) {
        return VZ[z].split(" ").indexOf(m[1]) > -1;
      })[0];
    return k ? k.replace("_", "/") : "";
  }
  // a zone picked by hand ("zone") counts when the address doesn't say
  function venueZone(e) {
    return /Real World/i.test(e.type || "") ? placeZone(e.place) || goodZone(e.zone) : "";
  }
  var clocks = {}; // making a formatter is slow, so each zone keeps its own
  function zoneClock(zone) {
    return (
      clocks[zone] ||
      (clocks[zone] = new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
      }))
    );
  }
  function goodZone(zone) {
    try {
      if (zone) zoneClock(zone);
      return zone || "";
    } catch (_) {
      return "";
    }
  }
  // the "Time zone" box that comes up under an address whose zone can't be worked out; "real" tells whether the event is in person
  var ZONES =
    "Pacific/Honolulu America/Anchorage America/Los_Angeles America/Phoenix America/Denver America/Chicago America/Mexico_City America/New_York America/Toronto America/Bogota America/Halifax America/Puerto_Rico America/Santiago America/St_Johns America/Sao_Paulo America/Argentina/Buenos_Aires Atlantic/Azores Atlantic/Reykjavik Europe/London Europe/Lisbon Africa/Lagos Europe/Paris Europe/Berlin Europe/Madrid Europe/Rome Africa/Johannesburg Europe/Athens Europe/Helsinki Africa/Cairo Asia/Jerusalem Europe/Istanbul Europe/Moscow Africa/Nairobi Asia/Dubai Asia/Karachi Asia/Kolkata Asia/Dhaka Asia/Bangkok Asia/Jakarta Asia/Singapore Asia/Hong_Kong Asia/Shanghai Asia/Manila Australia/Perth Asia/Tokyo Asia/Seoul Australia/Darwin Australia/Adelaide Australia/Brisbane Australia/Sydney Australia/Melbourne Pacific/Auckland";
  function zoneBox(place, real, saved) {
    var box = document.createElement("select"),
      timer,
      mine = goodZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    function add(z) {
      var o = document.createElement("option");
      o.value = z;
      o.textContent = z.split("/").pop().replace(/_/g, " ");
      box.appendChild(o);
    }
    function pick(z) {
      if (!box.options.length)
        [mine].concat(ZONES.split(" ")).forEach(function (o, i) {
          if (o && (!i || o !== mine) && goodZone(o)) add(o);
        });
      box.value = z;
      if (box.value !== z) {
        add(z);
        box.value = z;
      }
    }
    function check() {
      clearTimeout(timer);
      var ask = real() && !!place.value.trim() && !placeZone(place.value);
      if (ask && !box.options.length) pick(mine || "UTC");
      box.hidden = !ask;
    }
    box.className = "field ev-zone";
    box.title = "Time zone";
    box.setAttribute("aria-label", "Time zone");
    if (goodZone(saved)) pick(saved);
    place.addEventListener("change", check);
    place.addEventListener("input", function () {
      clearTimeout(timer);
      if (placeZone(place.value)) check();
      else timer = setTimeout(check, 700);
    });
    check();
    // read(): what was picked, "" while the box isn't needed
    return {
      box: box,
      check: check,
      read: function () {
        check();
        return box.hidden ? "" : box.value;
      },
      set: function (z) {
        if (goodZone(z)) pick(z);
        else box.textContent = "";
        check();
      },
    };
  }
  // the clock at the venue, as if it were UTC
  function venueClock(ms, zone) {
    var p = {};
    zoneClock(zone)
      .formatToParts(new Date(ms))
      .forEach(function (x) {
        p[x.type] = Number(x.value);
      });
    return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute);
  }
  // a Date whose getDate(), getHours() and so on read as the clock at the venue (elsewhere: the visitor's clock)
  function venueDate(ms, zone) {
    if (!zone) return new Date(ms);
    var at = new Date(venueClock(ms, zone));
    return new Date(
      at.getUTCFullYear(),
      at.getUTCMonth(),
      at.getUTCDate(),
      at.getUTCHours(),
      at.getUTCMinutes()
    );
  }
  // the other way round: "2026-12-31T20:00" typed as venue time, to the real moment
  function venueStart(text, zone) {
    var typed = new Date(zone ? text + "Z" : text).getTime(); // not the visitor's clock: it skips an hour in spring
    if (!zone || !typed) return typed;
    var ms = typed,
      i;
    for (i = 0; i < 2; i++) ms += typed - venueClock(ms, zone);
    return ms;
  }
  // set times: minutes from the start of the event's own day, so 12:30 AM comes after 11 PM ("begin": when the event starts, "" if not known)
  function setMinutes(time, begin) {
    var mins = function (t) {
      return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    };
    var first = begin ? mins(begin) - 180 : 360,
      m = mins(time);
    while (m < first) m += 1440;
    while (m >= first + 1440) m -= 1440;
    return m;
  }
  // { name: "23:30" } as typed for the event on "day", to { name: real moment }
  function setMoments(typed, names, day, begin, zone) {
    var out = {};
    if (day)
      names.forEach(function (n) {
        if (typed[n])
          out[n] = venueStart(
            new Date(Date.parse(day + "T00:00Z") + setMinutes(typed[n], begin) * 60000)
              .toISOString()
              .slice(0, 16),
            zone
          );
      });
    return out;
  }
  /* VENUE-TIME-END */

  // same output as date.toLocaleString(), but reuses the formatters (they're slow to create)
  var formats = {};
  function say(date, locale, options) {
    var key = locale + JSON.stringify(options);
    return (formats[key] || (formats[key] = new Intl.DateTimeFormat(locale, options))).format(date);
  }

  // saved events still use the old type names
  function typeName(type) {
    return { "Real World": "In-Person", "Virtual Reality": "Virtual" }[type] || type;
  }

  // only a song release, with nothing to attend
  function isRelease(event) {
    return String(event.type || "") === "Song release";
  }

  // over six hours after the start; a "tbd" event is stored as noon, so it lasts until its day ends
  function over(event) {
    return lastStart(event) <= Date.now() - (event.tbd || event.days ? 12 : 6) * 3600000;
  }

  // a convention can last several days ("days"), anything else is one day
  function lastStart(event) {
    return event.start + ((event.days || 1) - 1) * 864e5;
  }

  // every day it's on, by the venue's clock
  function daysOf(event) {
    var first = venueDate(event.start, venueZone(event));
    var all = [];
    for (var i = 0; i < (event.days || 1); i++)
      all.push(new Date(first.getFullYear(), first.getMonth(), first.getDate() + i, 12));
    return all;
  }

  // "Fri, Jan 15 \u2013 Sun, Jan 17"
  function daySpan(event) {
    var all = daysOf(event);
    return [all[0], all[all.length - 1]]
      .map(function (date) {
        return say(date, "en", { weekday: "short", month: "short", day: "numeric" });
      })
      .join(" \u2013 ");
  }

  var events = [];
  var now = new Date();
  var month = new Date(now.getFullYear(), now.getMonth(), 1);
  var day = 0;

  function el(tag, text, parent) {
    var node = document.createElement(tag);
    node.textContent = text;
    parent.appendChild(node);
    return node;
  }

  /* ---- Tagged artists ---- */

  // the ?v=... of this script is reused for the artist list
  var src = document.currentScript.src;
  var version = src.indexOf("?") > -1 ? src.slice(src.indexOf("?")) : "";
  var pics = {};
  var waiting = null;

  // loads the Artist Index the first time it's needed
  function withArtists(run) {
    if (window.FM_ARTISTS) return run();
    if (waiting) return waiting.push(run);

    waiting = [run];
    var script = document.createElement("script");
    script.src = "js/data/artists.js" + version;
    script.onload = function () {
      var queue = waiting;
      waiting = null;
      queue.forEach(function (callback) {
        callback();
      });
    };
    script.onerror = function () {
      waiting = null;
      script.remove();
    };
    document.head.appendChild(script);
  }

  function find(name) {
    var wanted = String(name).trim().toLowerCase();
    return (window.FM_ARTISTS || []).filter(function (artist) {
      return artist[0].toLowerCase() === wanted;
    })[0];
  }

  // shows the artist's initial until the picture arrives
  function picture(artist, parent) {
    var pic = el("span", artist[0].charAt(0).toUpperCase(), parent);
    pic.className = "ev-pic";
    pic.setAttribute("aria-hidden", "true");

    var key = artist[0].toLowerCase();
    if (!pics[key]) {
      pics[key] = fetch("/api/artist?name=" + encodeURIComponent(artist[0]) + "&quiet=1")
        .then(function (res) {
          return res.ok ? res.json() : null;
        })
        .then(function (data) {
          return (data && (data.pic || data.img)) || "";
        })
        .catch(function () {
          return "";
        });
    }

    pics[key].then(function (url) {
      if (!url) return;
      var img = new Image();
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.onload = function () {
        pic.textContent = "";
        pic.appendChild(img);
      };
      img.src = url;
    });
  }

  // an artist's set time, 0 if there isn't one
  function setAt(event, name) {
    var time = (event.times || {})[name];
    return typeof time === "number" ? time : 0;
  }

  // tags in playing order, artists without a time last
  function byTime(event) {
    return (event.tags || []).slice().sort(function (a, b) {
      return (setAt(event, a) || Infinity) - (setAt(event, b) || Infinity) || 0;
    });
  }

  function clock(ms, zone) {
    return new Date(ms).toLocaleString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: zone || undefined,
    });
  }

  /* ---- Lineup box in the request form ---- */

  // "DJ set" is ticked: every tagged artist gets a set time field
  var timed = false;
  var lineups = [];

  function setTimed(on) {
    if (on !== timed) {
      timed = on;
      lineups.forEach(function (redraw) {
        redraw();
      });
    }
  }

  // The form has one of these boxes, plus one per date for a tour.
  function lineup(input, menu, chips) {
    var tags = [];
    var prompted = "";
    var times = Object.create(null);
    var begin = function () {
      return "";
    };

    function sortTags() {
      var key = function (name) {
        return times[name] ? setMinutes(times[name], begin()) : Infinity;
      };
      tags.sort(function (a, b) {
        return key(a) - key(b) || 0;
      });
    }

    function drawTags() {
      chips.innerHTML = "";
      chips.classList.toggle("ev-slots", timed);

      tags.forEach(function (name) {
        var parent = chips;
        if (timed) {
          parent = el("div", "", chips);
          parent.className = "ev-slot";
          var time = el("input", "", parent);
          time.type = "time";
          time.className = "field";
          time.title = "Set time";
          time.setAttribute("aria-label", "Set time for " + name);
          time.value = times[name] || "";
          time.oninput = function () {
            times[name] = time.value;
          };

          // re-sort only once focus has left the row
          parent.addEventListener("focusout", function (e) {
            if (parent.contains(e.relatedTarget)) return;
            sortTags();
            var rows = [].slice.call(chips.children);
            var row = parent;
            var place = tags.indexOf(name);
            var rest = rows.filter(function (other) {
              return other !== row;
            });
            if (place > -1 && rows.indexOf(row) !== place) {
              setTimeout(function () {
                if (row.parentNode === chips) chips.insertBefore(row, rest[place] || null);
              });
            }
          });
        }

        var remove = el(
          "button",
          name + (window.FM_ARTISTS && !find(name) ? " (requested)" : "") + " \u00d7",
          parent
        );
        remove.type = "button";
        remove.setAttribute("aria-label", "Remove " + name);
        remove.onclick = function () {
          tags.splice(tags.indexOf(name), 1);
          delete times[name];
          drawTags();
        };
      });
    }
    lineups.push(drawTags);

    function add(name) {
      if (tags.indexOf(name) < 0 && tags.length < 20) tags.push(name);
      drawTags();
    }

    // several names can be typed with commas; suggestions are for the last one
    function parts() {
      return input.value.split(",");
    }

    function matches() {
      var typed = parts().pop().trim().toLowerCase();
      if (!typed) return [];
      return (window.FM_ARTISTS || [])
        .map(function (artist) {
          return artist[0];
        })
        .filter(function (name) {
          return name.toLowerCase().indexOf(typed) > -1 && tags.indexOf(name) < 0;
        })
        .sort(function (a, b) {
          return (
            a.toLowerCase().indexOf(typed) - b.toLowerCase().indexOf(typed) || a.length - b.length
          );
        })
        .slice(0, 6);
    }

    // the name being typed, if the Artist Index doesn't have it
    function missing() {
      var name = parts().pop().trim().slice(0, 100);
      var taken = tags.some(function (tag) {
        return tag.toLowerCase() === name.toLowerCase();
      });
      var unknown = window.FM_ARTISTS && name && !find(name) && !taken;
      return unknown ? name : "";
    }

    // swaps the form for the artist request card, and tags the artist once that's sent
    function request(name) {
      var form = $("dlg");
      close();
      form.close();
      window.__requestArtist(name, function (sent) {
        if (window.__route && window.__route() !== "events") return;
        form.showModal();
        if (sent) {
          var names = parts();
          names.pop();
          input.value = names.join(",").trim();
          add(sent);
          $("status").textContent = "";
        }
        input.focus();
      });
    }

    function pick(name) {
      if (!find(name) && window.__requestArtist) return request(name);

      var names = parts();
      names.pop();
      input.value = names.join(",").trim();
      add(name);
      close();
      input.focus();
    }

    // suggestions dropdown: arrows move, Enter picks, Escape closes
    var shownNames = [];
    var active = 0;
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", menu.id);
    input.setAttribute("aria-expanded", "false");
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-label", "Artists");

    function close() {
      menu.innerHTML = "";
      shownNames = [];
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
    }

    function highlight(index) {
      active = index;
      [].forEach.call(menu.children, function (option, i) {
        option.setAttribute("aria-selected", String(i === index));
      });
      input.setAttribute("aria-activedescendant", menu.children[index].id);
    }

    function suggest() {
      close();
      if (document.activeElement !== input) return;

      shownNames = matches();
      var ask = missing();
      shownNames.forEach(function (name, i) {
        var option = el("button", "", menu);
        option.type = "button";
        option.id = menu.id + "-opt-" + i;
        option.tabIndex = -1;
        option.setAttribute("role", "option");
        picture(find(name), option);
        el("span", name, option).className = "ev-name";
        option.onmousemove = function () {
          if (active !== i) highlight(i);
        };
        option.onclick = function () {
          pick(name);
        };
      });

      if (ask) {
        var i = shownNames.push(ask) - 1;
        var option = el("button", "", menu);
        option.type = "button";
        option.id = menu.id + "-opt-" + i;
        option.tabIndex = -1;
        option.setAttribute("role", "option");
        var plus = el("span", "+", option);
        plus.className = "ev-pic";
        plus.setAttribute("aria-hidden", "true");
        el(
          "span",
          "Not listed? Request \u201c" + ask + "\u201d for the Artist Index",
          option
        ).className = "ev-name";
        option.onmousemove = function () {
          if (active !== i) highlight(i);
        };
        option.onclick = function () {
          pick(ask);
        };
      }

      if (!shownNames.length) return;
      input.setAttribute("aria-expanded", "true");
      highlight(0);
    }

    // keep focus in the box, or its blur would close the list before the click
    menu.addEventListener("mousedown", function (e) {
      e.preventDefault();
    });
    input.addEventListener("focus", function () {
      withArtists(suggest);
    });
    input.addEventListener("input", function () {
      withArtists(suggest);
    });
    input.addEventListener("blur", close);
    input.addEventListener("keydown", function (e) {
      var count = shownNames.length;
      if (!count || e.isComposing) return;

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        highlight((active + (e.key === "ArrowDown" ? 1 : count - 1)) % count);
        menu.children[active].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        e.preventDefault();
        pick(shownNames[active]);
      } else if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    });

    return {
      tags: function () {
        return tags.slice();
      },
      reset: function () {
        tags = [];
        times = Object.create(null);
        prompted = "";
        input.value = "";
        drawTags();
      },
      // takes a function that returns the start time as typed
      startsAt: function (getStart) {
        begin = getStart;
      },
      moments: function (day, zone) {
        return timed ? setMoments(times, tags, day, begin(), zone) : {};
      },
      // moves everyone into another lineup box
      give: function (to) {
        to.take(tags, input.value, times);
        this.reset();
      },
      take: function (list, text, setTimes) {
        tags = list.slice();
        times = setTimes;
        input.value = text;
        drawTags();
      },
      // offers once to request an unknown name; true means hold off sending
      ask: function () {
        var unknown = window.FM_ARTISTS
          ? parts()
              .map(function (name) {
                return name.trim();
              })
              .filter(function (name) {
                return name && !find(name) && tags.indexOf(name) < 0;
              })
          : [];
        if (!unknown.length || prompted === input.value) return false;

        prompted = input.value;
        // suggestions only look at the last name, so move it to the end
        input.value = parts()
          .map(function (name) {
            return name.trim();
          })
          .filter(function (name) {
            return name && name !== unknown[0];
          })
          .concat(unknown[0])
          .join(", ");
        prompted = input.value;
        input.focus();
        suggest();
        $("status").textContent =
          unknown[0] +
          " isn\u2019t in the Artist Index. Request them from the list, or press send again to keep the name as text.";
        return true;
      },
      // also tags names that were typed in full but never picked
      read: function () {
        var result = { tags: tags.slice() };
        result.artists = parts()
          .map(function (name) {
            return name.trim();
          })
          .filter(function (name) {
            var artist = name && find(name);
            if (artist && result.tags.indexOf(artist[0]) < 0) result.tags.push(artist[0]);
            return name && !artist;
          })
          .join(", ");
        return result;
      },
    };
  }

  var cast = lineup($("artists"), $("sug"), $("tags"));

  /* ---- Calendar cards ---- */

  // gives the CSS the longest word's length, so it can shrink the text instead of breaking it
  function longest(node) {
    node.style.setProperty(
      "--len",
      Math.max.apply(
        null,
        node.textContent.split(/\s+/).map(function (word) {
          return word.length;
        })
      )
    );
  }

  function artistCard(name, parent) {
    var artist = find(name);
    var tile = el(artist ? "button" : "div", "", parent);
    tile.className = "ev-art";
    if (artist) picture(artist, tile);
    else el("span", name.charAt(0).toUpperCase(), tile).className = "ev-pic";

    var text = el("span", "", tile);
    longest(el("strong", artist ? artist[0] : name, text));
    if (!artist) {
      el("small", "Not in the index yet", text);
      return;
    }
    tile.type = "button";
    tile.onclick = function () {
      if (window.__openArtist) window.__openArtist(artist[0]);
    };
  }

  // all dates of a tour share the tour's pictures
  function picId(event) {
    return encodeURIComponent(event.tour || event.id);
  }

  function iconOf(event, parent) {
    var img = el("img", "", parent);
    img.className = "ev-icon";
    img.alt = "";
    img.src = "api/events/icon?id=" + picId(event);
  }

  function head(event, parent) {
    var zone = venueZone(event);
    var when = venueDate(event.start, zone);
    var header = el("header", "", parent);

    var date = el("time", "", header);
    date.className = "ev-date";
    date.dateTime = new Date(event.start).toISOString();
    var year = when.getFullYear();
    var far = year === new Date().getFullYear() ? "" : " \u2019" + String(year).slice(2);
    el("span", say(when, "en", { month: "short" }) + far, date);
    el("strong", when.getDate(), date);

    var info = el("div", "", header);
    el("h3", event.title, info);
    var meta = el("p", "", info);
    meta.className = "ev-meta";
    if (event.type) {
      event.type.split(", ").forEach(function (type) {
        el("span", typeName(type), meta).className = "ev-type";
      });
    }
    if (event.cancelled) el("span", "Cancelled", meta).className = "ev-type ev-off";
    el(
      "span",
      (isRelease(event) ? "Out " : "") +
        (event.days ? daySpan(event) : say(when, "en", { weekday: "long" })) +
        (event.days
          ? ""
          : event.tbd
          ? ", time TBD"
          : " at " +
            say(
              new Date(event.start),
              "en-US",
              zone
                ? { hour: "numeric", minute: "2-digit", timeZone: zone, timeZoneName: "short" }
                : { timeStyle: "short" }
            )),
      meta
    );

    if (event.place && !isRelease(event)) el("p", event.place, info).className = "ev-place";
    if (event.icon) iconOf(event, header);
  }

  /* ---- Single event page (events/<number>) ---- */

  // shown in place of the calendar and the request form
  var view = document.getElementById("events");
  var page = document.createElement("div");
  var shown1 = "";
  var loaded = false;
  var failed = false;
  var listY = 0;
  var left = null; // the calendar's state when an event was opened from it
  page.className = "wrap ev-page";
  view.appendChild(page);

  function home() {
    return new URL("events/", document.baseURI).pathname;
  }

  function urlNum() {
    var match = /\/events\/(\d+)\/?$/i.exec(location.pathname);
    return match ? match[1] : "";
  }

  function visit(path, state) {
    var had = window.__dropLayers(); // or closing the phone menu goes back from here
    history[had ? "replaceState" : "pushState"](state, "", path + location.search);
    window.dispatchEvent(new Event("hashchange"));
  }

  // only a plain left click is handled here; with a modifier key the browser opens a new tab
  function follow(link, go) {
    link.onclick = function (e) {
      if (
        e.button ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey ||
        location.protocol === "file:"
      )
        return;

      e.preventDefault();
      go();
    };
  }

  // updates every minute until the page is redrawn or left
  function countdown(when, chip, tour, tbd, days) {
    var runs = days ? (days - 1) * 24 + 12 : 6; // hours until it is over
    chip.className = "ev-count";
    (function tick() {
      if (tbd) {
        // no start time yet, so count whole days
        var midnight = function (date) {
          return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
        };
        var wait = Math.round((midnight(tbd) - midnight(new Date())) / 864e5);
        var past = wait <= -(days || 1);
        if (wait > 0) chip.textContent = (tour ? "Next in " : "Starts in ") + wait + "d";
        else if (past) chip.textContent = tour ? "Past tour" : "Past event";
        else chip.textContent = days ? "On now" : "Today";
        chip.classList.toggle("ev-past", past);
        return;
      }

      var left = when - Date.now();
      var mins = Math.ceil(left / 60000);
      var d = Math.floor(mins / 1440);
      var h = Math.floor(mins / 60) % 24;
      var m = mins % 60;
      if (left > 0) {
        chip.textContent =
          (tour ? "Next in " : "Starts in ") +
          (d ? d + "d " + h + "h" : h ? h + "h " + m + "m" : m + "m");
      } else if (left > -runs * 3600000) chip.textContent = days ? "On now" : "Started";
      else chip.textContent = tour ? "Past tour" : "Past event";
      chip.classList.toggle("ev-past", left <= -runs * 3600000);

      if (left > 0) {
        setTimeout(
          function () {
            if (chip.isConnected) tick();
          },
          left % 60000 || 60000
        );
      }
    })();
  }

  // glossy placeholder block for something still loading
  function shell(cls, parent) {
    var block = el("i", "", parent);
    block.className = "ev-gloss " + cls;
    block.setAttribute("aria-hidden", "true");
    return block;
  }

  function cardShell(list) {
    var card = el("div", "", list);
    card.className = "card ev-shell";
    card.setAttribute("aria-hidden", "true");
    shell("ev-sh-date", card);
    var text = el("div", "", card);
    shell("ev-sh-title", text);
    shell("ev-sh-line", text);
  }

  // placeholder lineup tile: picture and name
  function tileShell(box) {
    var tile = el("div", "", box);
    tile.className = "ev-art";
    tile.setAttribute("aria-hidden", "true");
    shell("ev-pic", tile);
    shell("ev-sh-n", el("span", "", tile));
  }

  // placeholder event page, laid out like the real one so nothing jumps when it fills in
  function pageShell(card) {
    card.setAttribute("aria-busy", "true");
    card.classList.add("ev-loading");
    var part = function (cls, parent, tag) {
      var node = el(tag || "div", "", parent);
      node.className = cls;
      return node;
    };

    shell("ev-banner ev-own", card);
    var cols = part("ev-cols", part("ev-body", card));
    var top = part("ev-head", cols);
    shell("ev-icon", top);
    var text = part("ev-htext", top);
    shell("ev-sh-name", text);
    var chips = part("ev-chips", text);
    for (var i = 0; i < 3; i++) shell("ev-sh-chip", chips);

    var side = part("ev-side", cols, "aside");
    shell("ev-sh-facts", side);
    shell("ev-sh-btn", part("ev-actions", side));

    var main = part("ev-main", cols);
    shell("ev-sh-h", main);
    var artists = part("ev-arts", main);
    for (i = 0; i < 7; i++) tileShell(artists);
  }

  // keeps the gloss over a picture until it loads or fails
  function until(img, holder) {
    holder.classList.add("ev-gloss");
    var done = function () {
      holder.classList.remove("ev-gloss");
    };
    img.addEventListener("load", done);
    img.addEventListener("error", done);
  }

  // borders paint the panel's blurred backdrop; shift each one to match the spot it sits on
  function align(card) {
    var style = getComputedStyle(card, "::before");
    var left = parseFloat(style.left) || 0;
    var top = parseFloat(style.top) || 0;
    var width = card.clientWidth - left - (parseFloat(style.right) || 0);
    var height = card.clientHeight - top - (parseFloat(style.bottom) || 0);
    var scale = Math.max(width / 240, height / 80);
    var bgWidth = 240 * scale;
    var bgHeight = 80 * scale;

    // measure everything before writing, so there's only one layout
    [].map
      .call(
        card.querySelectorAll(".ev-type,.ev-count,.ev-link,.ev-art,.ev-facts,.ev-icon,h4"),
        function (node) {
          var x = 0,
            y = 0;
          for (var box = node; box && box !== card; box = box.offsetParent) {
            x += box.offsetLeft;
            y += box.offsetTop;
            if (box !== node) {
              x += box.clientLeft;
              y += box.clientTop;
            }
          }
          if (node.tagName === "H4") y += node.offsetHeight - 3;
          return [
            node,
            left + (width - bgWidth) / 2 - x + "px " + (top + (height - bgHeight) / 2 - y) + "px",
          ];
        }
      )
      .forEach(function (item) {
        item[0].style.setProperty("--bs", bgWidth + "px " + bgHeight + "px");
        item[0].style.setProperty("--bp", item[1]);
      });
  }

  function keepAligned(card) {
    var again = function () {
      if (card.isConnected) align(card);
    };
    again();
    if (window.ResizeObserver) new ResizeObserver(again).observe(card);
    new MutationObserver(again).observe(card, { childList: true, subtree: true });
    if (document.fonts) document.fonts.ready.then(again);
  }

  // blurs the banner by shrinking it right down; the panel and its borders paint with the result
  function tint(img, card) {
    try {
      var small = document.createElement("canvas");
      var out = document.createElement("canvas");
      small.width = 24;
      small.height = 8;
      out.width = 240;
      out.height = 80;
      small.getContext("2d").drawImage(img, 0, 0, 24, 8);

      var ctx = out.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(small, 0, 0, 240, 80);
      card.style.setProperty("--bn", "url(" + out.toDataURL("image/jpeg", 0.9) + ")");
      card.classList.add("ev-tinted");
      keepAligned(card);
    } catch (_) {}
  }

  var ICON_LINK =
    '<svg class="i-link" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.7-1.7"/></svg><svg class="i-ok" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  // same link button as on the artist cards
  function copyButton(event, heading) {
    window.__copyLink(heading, location.origin + home() + event.num, event.title);
  }

  // the link icon next to a title, also on profiles (account.js)
  window.__copyLink = function (heading, url, title) {
    var button = el("button", "", heading);
    var label = "Copy link to " + title;
    button.type = "button";
    button.className = "mx-share";
    button.title = "Copy link";
    button.setAttribute("aria-label", label);
    button.innerHTML = ICON_LINK;
    button.onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject())
        .then(function () {
          button.classList.add("mx-copied");
          button.setAttribute("aria-label", "Link copied");
          setTimeout(function () {
            button.classList.remove("mx-copied");
            button.setAttribute("aria-label", label);
          }, 1600);
        })
        .catch(function () {
          window.prompt("Copy this link:", url);
        });
    };
  };

  function releaseClock(when, box) {
    (function tick() {
      var left = when - Date.now();
      var mins = Math.ceil(left / 60000);
      box.innerHTML = "";
      box.classList.toggle("ev-is-out", left <= 0);
      if (left <= 0) return el("strong", "Out now", box);

      [
        [Math.floor(mins / 1440), "day"],
        [Math.floor(mins / 60) % 24, "hour"],
        [mins % 60, "min"],
      ].forEach(function (part) {
        var cell = el("span", "", box);
        el("strong", part[0], cell);
        el("small", part[1] + (part[0] === 1 ? "" : "s"), cell);
      });
      setTimeout(
        function () {
          if (box.isConnected) tick();
        },
        left % 60000 || 60000
      );
    })();
  }

  // song releases get their own layout, built around the cover art
  function fillRelease(event, card) {
    card.classList.add("ev-release");
    var id = encodeURIComponent(event.id);
    var art = event.icon
      ? "api/events/icon?id=" + id
      : event.banner
        ? "api/events/banner?id=" + id
        : "";

    if (art) {
      var backdrop = el("div", "", card);
      backdrop.className = "ev-card-bg";
      backdrop.setAttribute("aria-hidden", "true");
      el("img", "", backdrop).src = art;
      backdrop.firstChild.alt = "";
    }

    var cover = el("div", "", card);
    cover.className = "ev-cover";
    var pic = el("img", "", cover);
    pic.alt = art ? "Cover art for " + event.title : "";
    pic.src = art || "assets/icons/embed-logo.png";
    if (art) until(pic, cover);
    else cover.className += " ev-noart";

    var info = el("div", "", card);
    info.className = "ev-rinfo";
    var at = new Date(event.start);
    var date = at.toLocaleDateString("en", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
    el("p", "Song release", info).className = "ev-kicker";
    var heading = el("div", "", info);
    heading.className = "ev-htext";
    copyButton(event, el("h3", event.title, heading));

    if (event.artists || (event.tags && event.tags.length)) {
      if (event.artists) el("p", event.artists, info).className = "ev-with";
      if (event.tags && event.tags.length) {
        var box = el("div", "", info);
        box.className = "ev-arts";
        event.tags.forEach(function () {
          shell("ev-sh-art", box);
        });
        withArtists(function () {
          box.innerHTML = "";
          event.tags.forEach(function (name) {
            artistCard(name, box);
          });
        });
      }
    }

    var clock = el("div", "", info);
    clock.className = "ev-clock";
    releaseClock(event.start, clock);

    var time = el(
      "time",
      (event.start > Date.now() ? "Out " : "Released ") +
        date +
        (event.start > Date.now()
          ? " at " +
            at.toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
              timeZoneName: "short",
            })
          : ""),
      info
    );
    time.dateTime = at.toISOString();
    time.className = "ev-rdate";

    if (/^https?:/i.test(event.link)) {
      var side = el("div", "", info);
      side.className = "ev-side";

      var label =
        event.start <= Date.now()
          ? "Listen now"
          : /pre-?save|distrokid|ffm\.to/i.test(event.link)
            ? "Pre-save"
            : "Release page";
      var link = el("a", label, side);
      link.className = "ev-link ev-main-link";
      link.insertAdjacentHTML("beforeend", ICON_LINK);
      link.title = link.href = event.link;
      link.rel = "noopener nofollow";
      link.target = "_blank";
    }
    if (event.details) el("p", event.details, info).className = "ev-details";
  }

  // the owner's button on an event's page; account.js knows whose it is
  window.__markMine = function () {
    var card = page.querySelector(".ev-full");
    var num = urlNum();
    if (!card || !num || !window.__myEvent) return;
    window.__myEvent(Number(num)).then(function (mine) {
      if (!mine || !card.isConnected || card.querySelector(".ev-edit")) return;
      var edit = el("a", "Edit", card);
      edit.className = "btn qbtn ev-edit";
      edit.href = home() + "request?edit=" + mine;
    });
  };

  function fill(e, message) {
    page.innerHTML = "";
    var back = el("a", "Back", page);
    back.className = "ev-back";
    back.insertAdjacentHTML("afterbegin", '<span class="arw arw-l" aria-hidden="true"></span> ');
    back.href = "events/";

    var card = el("article", "", page);
    card.className = "card ev-full";
    card.appendChild(back);
    if (!e) {
      if (!loaded && !failed) pageShell(card);
      else el("p", message, card).className = "ev-body";
      return;
    }
    if (isRelease(e)) return fillRelease(e, card);

    var banner = el("div", "", card);
    banner.className = "ev-banner";
    var pic = el("img", "", banner);
    pic.alt = "";
    pic.src = e.banner ? "api/events/banner?id=" + picId(e) : "assets/icons/embed-logo.png";
    if (e.banner) {
      banner.className += " ev-own";
      pic.addEventListener("load", function () {
        tint(pic, card);
      });
      until(pic, banner);
    }

    var body = el("div", "", card);
    body.className = "ev-body";
    var when = new Date(e.start);

    // blurred copy of the banner glowing behind the panel
    if (e.banner) {
      var glow = el("img", "", page);
      glow.className = "ev-glow";
      glow.alt = "";
      glow.setAttribute("aria-hidden", "true");
      glow.src = pic.src;
    }

    var top = el("div", "", body);
    top.className = "ev-head";
    if (e.icon) {
      iconOf(e, top);
      until(top.lastChild, top.lastChild);
    }
    var heading = el("div", "", top);
    heading.className = "ev-htext";
    copyButton(e, el("h3", e.title, heading));

    var chips = el("div", "", heading);
    chips.className = "ev-chips";
    if (e.type) {
      e.type.split(", ").forEach(function (type) {
        el("span", typeName(type), chips).className = "ev-type";
      });
    }
    if (e.cancelled) {
      var off = el("span", "Cancelled", chips);
      off.className = "ev-count ev-past";
    } else {
      countdown(
        when,
        el("span", "", chips),
        !!e.stops,
        e.tbd && venueDate(e.start, venueZone(e)),
        e.days
      );
    }

    var cols = el("div", "", body);
    cols.className = "ev-cols";
    cols.appendChild(top);
    var side = el("aside", "", cols);
    side.className = "ev-side";

    // description and the tour's nearest dates sit under the name, beside the date panel
    var near = e.tour && !e.stops ? around(e) : [];
    if (e.details || near.length) {
      var story = el("div", "", cols);
      story.className = "ev-story";
      cols.classList.add("ev-told");
      if (e.details) el("p", e.details, story).className = "ev-details";
      if (near.length) nearby(near, e, story);
    }

    var main = el("div", "", cols);
    main.className = "ev-main";
    if (e.stops) {
      side.remove();
      card.classList.add("ev-tourpage");
    }

    var facts = el("div", "", side);
    facts.className = "ev-facts";
    var date = el("time", "", facts);
    date.className = "ev-day";
    date.dateTime = when.toISOString();
    var zone = venueZone(e);
    var at = venueDate(e.start, zone);
    el("span", at.toLocaleString("en", { month: "short" }), date);
    el("strong", String(at.getDate()), date);

    // the tile has the month and day; add the weekday, and the year if it isn't this one
    var info = el("div", "", facts);
    el(
      "strong",
      (e.days ? daySpan(e) : at.toLocaleString("en", { weekday: "long" })) +
        (at.getFullYear() === new Date().getFullYear() ? "" : ", " + at.getFullYear()),
      info
    );
    el(
      "span",
      e.tbd
        ? "Time TBD"
        : when.toLocaleString("en-US", {
            hour: "numeric",
            minute: "2-digit",
            timeZone: zone || undefined,
            timeZoneName: "short",
          }),
      info
    );

    if (e.place) {
      // link real-world addresses to a map
      var inPerson = /Real World/i.test(e.type || "");
      var place = el(inPerson ? "a" : "span", e.place, info);
      place.className = "ev-place";
      if (inPerson) {
        place.href =
          "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(e.place);
        place.target = "_blank";
        place.rel = "noopener";
      }
    }

    if (e.artists || (e.tags && e.tags.length))
      el("h4", /Convention/.test(e.type || "") ? "Music" : "Lineup", main);
    if (e.artists) el("p", e.artists, main).className = "ev-with";
    if (
      !e.stops &&
      (e.tags || []).some(function (name) {
        return setAt(e, name);
      })
    ) {
      setList(e, zone, main);
    } else if (e.tags && e.tags.length) {
      var box = el("div", "", main);
      box.className = "ev-arts";
      e.tags.forEach(function () {
        tileShell(box);
      });
      withArtists(function () {
        box.innerHTML = "";
        e.tags.forEach(function (name) {
          artistCard(name, box);
        });
      });
    }
    if (e.stops) dates(e.stops, main);

    var actions = el("div", "", side);
    actions.className = "ev-actions";
    if (/^https?:/i.test(e.link) && !e.cancelled) {
      // the button shows the site's name, the tooltip the full address
      var host = e.link.replace(/^https?:\/\/(www\.)?/i, "").split(/[\/?#]/)[0];
      var tickets = /ticket|eventbrite|dice\.fm|posh\.vip/i.test(host);
      var link = el("a", tickets ? "Get tickets" : host, actions);
      longest(link);
      link.className = "ev-link ev-main-link";
      link.insertAdjacentHTML("beforeend", ICON_LINK);
      link.title = link.href = e.link;
      link.rel = "noopener nofollow";
      link.target = "_blank";
    }
    if (!actions.firstChild) actions.remove();
  }

  /* ---- City names from addresses ---- */

  // "1675 N Elston Ave, Chicago, IL 60642, US" -> "Chicago, IL"
  // "10 Rue X, 75011 Paris, France" -> "Paris, France"
  // anything else stays as typed
  var POST_FIRST =
    /^(?:[A-Z]{1,2}-)?(?:\d{4} ?[A-Z]{2}|\d{3} \d{2}|\d{2}-\d{3}|\d{4,7}(?:-\d{3,4})?|[A-Z]\d{4}[A-Z]{0,3})(?:\s+|$)/;
  var POST_LAST =
    /(?:^|\s+)(?:\d{3}-\d{4}|\d{5}-\d{3}|\d{3} \d{2,3}|\d{4,7}|[A-Z]\d[\dW] ?[\dA-Z]{4})$/;

  // address parts between the town and the country (states, counties, provinces)
  var SHORT = /^(?:[A-Z]{2,4}|[A-Z][a-z]{1,3}\.)$/;
  var REGION =
    /^(?:.*(?:shire|sussex)|kent|surrey|essex|norfolk|suffolk|devon|cornwall|somerset|dorset|cumbria|merseyside|west midlands|tyne and wear|greater \w+|england|scotland|wales|northern ireland|co(?:unty|\.) .+|new south wales|victoria|queensland|tasmania|(?:south|western) australia|northern territory|ontario|quebec|alberta|british columbia|manitoba|saskatchewan|nova scotia|new brunswick|newfoundland.*|prince edward island|yukon|maharashtra|karnataka|tamil nadu|telangana|kerala|gujarat|rajasthan|west bengal|uttar pradesh|quintana roo|jalisco|nuevo leon|yucatan|baja california(?: sur)?|bali)$/i;

  function town(land) {
    var i;
    var part;
    var code = "";
    var spare = "";
    var index = 0;
    var country = land.name || { uk: "UK", canada: "Canada", australia: "Australia" }[land.key];
    if (/^(singapore|hong kong|macau|monaco|dubai|mexico city)$/.test(land.key))
      return { name: country, rest: land.parts.join(", ") };

    // work back from the country; a region is only used if no town turns up
    for (i = land.parts.length - 1; i >= 0; i--) {
      part = land.parts[i]
        .replace(CA_POST, "")
        .replace(UK_POST, "")
        .trim()
        .replace(POST_FIRST, "")
        .replace(POST_LAST, "");

      var match = /^(.*?)[\s-]*\b([A-Z]{2,3})$/.exec(part);
      if (match && (match[1] || i)) {
        if (land.key === "canada") code = match[2];
        part = match[1];
      }
      if (i) part = part.replace(/ \d{1,2}$/, "");
      if (!part || /\d/.test(part)) continue;
      if (i && (SHORT.test(part) || REGION.test(venuePlain(part)))) {
        if (!spare) {
          spare = part;
          index = i;
        }
        continue;
      }
      spare = part;
      index = i;
      break;
    }

    return (
      spare && {
        name: spare + ", " + (code || country),
        rest: land.parts.slice(0, index).join(", "),
      }
    );
  }

  // "Town, ST" for the heading, and the rest of the address
  function city(place) {
    var land = venueLand(place);
    var abroad = land && (land.zone || !VUS.test(place)) && town(land);
    if (abroad) return abroad;
    var match = /^(?:(.*?),\s*)?([^,]+),\s*([A-Z]{2})\b[^,]*(?:,[^,]*)?$/.exec(place || "");
    if (match) return { name: match[2].trim() + ", " + match[3], rest: match[1] || "" };
    return { name: place || "To be announced", rest: "" };
  }

  // lineup with set times, one row per artist
  function setList(event, zone, parent) {
    var list = el("div", "", parent);
    list.className = "tr-list ev-sets";

    function draw() {
      list.innerHTML = "";
      byTime(event).forEach(function (name) {
        var artist = find(name);
        var row = el(artist ? "button" : "div", "", list);
        var at = setAt(event, name);
        var parts = at ? clock(at, zone).split(/\s/) : ["TBD"];

        row.className = "tr-stop ev-set";
        var tile = el("time", "", row);
        tile.className = "ev-day";
        if (at) tile.dateTime = new Date(at).toISOString();
        el("strong", parts[0], tile);
        if (parts[1]) el("span", parts[1], tile);
        if (artist) picture(artist, row);
        else el("span", name.charAt(0).toUpperCase(), row).className = "ev-pic";
        el("strong", artist ? artist[0] : name, row).className = "ev-set-name";
        if (artist) {
          row.type = "button";
          row.onclick = function () {
            if (window.__openArtist) window.__openArtist(artist[0]);
          };
        }
      });
    }

    draw();
    if (!window.FM_ARTISTS) withArtists(draw);
  }

  // the three tour dates closest to this one, in order
  function around(e) {
    return events
      .filter(function (stop) {
        return stop.tour === e.tour && stop.id !== e.id && !stop.cancelled;
      })
      .sort(function (a, b) {
        return Math.abs(a.start - e.start) - Math.abs(b.start - e.start);
      })
      .slice(0, 3)
      .sort(function (a, b) {
        return a.start - b.start;
      });
  }

  function dayTile(at, start, parent) {
    var date = el("time", "", parent);
    date.className = "ev-day";
    date.dateTime = new Date(start).toISOString();
    el("span", say(at, "en", { month: "short" }), date);
    el("strong", String(at.getDate()), date);
  }

  function nearby(stops, event, parent) {
    var box = el("div", "", parent);
    box.className = "tr-near";
    stops.forEach(function (stop) {
      var link = el("a", "", box);
      link.className = "tr-mini" + (over(stop) ? " tr-off" : "");
      link.href = "events/" + stop.num;
      dayTile(venueDate(stop.start, venueZone(stop)), stop.start, link);
      el("strong", city(stop.place).name, link).className = "tr-town";
      follow(link, function () {
        visit(home() + stop.num, { ev: 1 });
      });
    });

    var all = el("a", "Tour dates", box);
    all.className = "tr-mini tr-all";
    all.href = "events/" + event.tourNum;
    follow(all, function () {
      visit(home() + event.tourNum, { ev: 1 });
    });
  }

  // every date of a tour; the next one is highlighted
  function dates(stops, parent) {
    el("h4", "Dates", parent);
    var list = el("div", "", parent);
    var next = stops.filter(function (stop) {
      return !stop.cancelled && !over(stop);
    })[0];

    list.className = "tr-list";
    stops.forEach(function (stop) {
      var zone = venueZone(stop);
      var at = venueDate(stop.start, zone);
      var past = over(stop);
      var off = past || stop.cancelled;
      var where = city(stop.place);
      var row = el("div", "", list);

      row.className =
        "tr-stop" +
        (stop === next ? " tr-next" : "") +
        (off ? " tr-off" : "") +
        (stop.cancelled ? " tr-gone" : "");

      dayTile(at, stop.start, row);

      var link = el("a", "", row);
      link.className = "tr-at";
      link.href = "events/" + stop.num;
      el("strong", where.name, link);
      el(
        "span",
        (stop.tbd
          ? "Time TBD"
          : new Date(stop.start).toLocaleString("en-US", {
              hour: "numeric",
              minute: "2-digit",
              timeZone: zone || undefined,
              timeZoneName: "short",
            })) + (where.rest ? " \u00b7 " + where.rest : ""),
        link
      );
      follow(link, function () {
        visit(home() + stop.num, { ev: 1 });
      });

      var who = el("div", "", row);
      who.className = "tr-who";
      withArtists(function () {
        byTime(stop).forEach(function (name) {
          var artist = find(name);
          var chip = el(artist ? "button" : "span", "", who);
          chip.className = "tr-artist";
          chip.title = artist ? artist[0] : name;
          if (artist) {
            picture(artist, chip);
            chip.type = "button";
            chip.onclick = function () {
              if (window.__openArtist) window.__openArtist(artist[0]);
            };
          } else {
            el("span", name.charAt(0).toUpperCase(), chip).className = "ev-pic";
          }
          el("strong", artist ? artist[0] : name, chip);
          if (setAt(stop, name)) el("small", clock(setAt(stop, name), zone), chip);
        });
        if (stop.artists) el("span", stop.artists, who).className = "tr-names";
      });

      if (off) {
        el("span", stop.cancelled ? "Cancelled" : "Past", row).className = "tr-note";
      } else if (/^https?:/i.test(stop.link)) {
        var tickets = el("a", "Tickets", row);
        tickets.className = "tr-btn";
        tickets.href = tickets.title = stop.link;
        tickets.target = "_blank";
        tickets.rel = "noopener nofollow";
      }
    });
  }

  // builds a tour page from its dates; the lineup is everyone playing any of them
  function tourOf(num) {
    var stops = events
      .filter(function (event) {
        return String(event.tourNum) === num;
      })
      .sort(function (a, b) {
        return a.start - b.start;
      });

    if (!stops.length) return undefined;
    var active = stops.filter(function (stop) {
      return !stop.cancelled;
    });
    var next =
      active.filter(function (stop) {
        return !over(stop);
      })[0] ||
      active[active.length - 1] ||
      stops[0];
    var tags = [];
    var names = [];

    stops.forEach(function (stop) {
      (stop.tags || []).forEach(function (tag) {
        if (tags.indexOf(tag) < 0) tags.push(tag);
      });
      String(stop.artists || "")
        .split(",")
        .forEach(function (name) {
          name = name.trim();
          if (name && names.indexOf(name) < 0) names.push(name);
        });
    });

    return Object.assign({}, stops[0], {
      num: stops[0].tourNum,
      start: next.start,
      tbd: next.tbd,
      cancelled: !active.length,
      place: "",
      zone: venueZone(next),
      link: "",
      tags: tags,
      artists: names.join(", "),
      stops: stops,
    });
  }

  // show what the URL names: one event, or the calendar
  function sync() {
    var num = urlNum();
    var was = view.classList.contains("ev-one");

    // back to the calendar, the way it was left
    if (!num) {
      if (!was) return;
      view.classList.remove("ev-one");
      page.innerHTML = "";
      shown1 = "";
      window.__pageTitle("");
      if (left) {
        month = left.month;
        day = left.day;
        draw();
        $("list").scrollTop = left.top;
        left = null;
      }
      window.scrollTo(0, listY);
      return;
    }

    if (!was) {
      view.classList.add("ev-one");
      window.scrollTo(0, 0);
    }
    var event =
      events.filter(function (item) {
        return String(item.num) === num;
      })[0] || tourOf(num);

    var message = event
      ? ""
      : loaded
        ? "That event isn\u2019t on the calendar."
        : failed
          ? "Couldn\u2019t load events."
          : "Loading\u2026";

    var key = num + (event ? JSON.stringify(event) : message);
    if (key === shown1) return;
    shown1 = key;

    if (event) {
      var date = venueDate(event.start, venueZone(event));
      month = new Date(date.getFullYear(), date.getMonth(), 1);
      day = 0;
      draw();
      window.__pageTitle(event.title);
    } else if (loaded) {
      window.__pageTitle("");
    }
    fill(event, message);
    if (event) window.__markMine();
  }

  /* ---- Search by artist ---- */

  var artist = ""; // the one the calendar is showing

  function lineupOf(event) {
    return (event.tags || [])
      .concat(String(event.artists || "").split(","))
      .map(function (name) {
        return name.trim();
      })
      .filter(Boolean);
  }

  function plays(event, name) {
    name = name.toLowerCase();
    return lineupOf(event).some(function (other) {
      return other.toLowerCase() === name;
    });
  }

  (function () {
    var box = $("artist");
    var options = $("artist-sug");
    var clear = $("artist-clear");
    var shown = [];
    var active = 0;

    // only artists with something coming up, best matches first
    function matches() {
      var text = box.value.trim().toLowerCase();
      var seen = {};
      var names = [];
      if (!text) return names;
      events.forEach(function (event) {
        if (event.cancelled || over(event)) return;
        lineupOf(event).forEach(function (name) {
          var key = name.toLowerCase();
          if (seen[key] || key.indexOf(text) < 0) return;
          seen[key] = true;
          names.push(name);
        });
      });
      return names
        .sort(function (a, b) {
          return (
            a.toLowerCase().indexOf(text) - b.toLowerCase().indexOf(text) || a.localeCompare(b)
          );
        })
        .slice(0, 6);
    }

    function close() {
      options.innerHTML = "";
      shown = [];
      box.setAttribute("aria-expanded", "false");
      box.removeAttribute("aria-activedescendant");
    }

    function highlight(i) {
      active = i;
      [].forEach.call(options.children, function (option, at) {
        option.setAttribute("aria-selected", String(at === i));
      });
      box.setAttribute("aria-activedescendant", "ev-artist-" + i);
    }

    function choose(name) {
      artist = name;
      box.value = name;
      clear.hidden = !name;
      close();
      draw();
    }

    function open() {
      close();
      if (document.activeElement !== box || (artist && box.value === artist)) return;
      shown = matches();
      if (!shown.length) {
        if (box.value.trim() && loaded) el("small", "No events", options);
        return;
      }

      shown.forEach(function (name, i) {
        var option = el("button", "", options);
        option.type = "button";
        option.id = "ev-artist-" + i;
        option.tabIndex = -1;
        option.setAttribute("role", "option");
        var known = find(name);
        if (known) picture(known, option);
        else el("span", name.charAt(0).toUpperCase(), option).className = "ev-pic";
        el("span", name, option).className = "ev-name";

        option.onmousemove = function () {
          if (active !== i) highlight(i);
        };
        option.onclick = function () {
          choose(name);
          box.blur();
        };
      });
      box.setAttribute("aria-expanded", "true");
      highlight(0);
    }

    function typed() {
      if (!box.value.trim() && artist) choose("");
      else withArtists(open);
    }

    box.addEventListener("focus", function () {
      box.select();
      typed();
    });
    box.addEventListener("input", typed);
    box.addEventListener("blur", function () {
      close();
      box.value = artist;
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
      choose("");
    };
  })();

  /* ---- Calendar ---- */

  var drawn = false;

  function draw() {
    drawn = true;
    var year = month.getFullYear();
    var monthIndex = month.getMonth();
    var grid = $("grid");
    var list = $("list");

    // what is ticked in each dropdown; none means all
    var want = [].map
      .call($("filter").querySelectorAll(".ev-drop"), function (drop) {
        return [].map.call(drop.querySelectorAll("input:checked"), function (box) {
          return box.value;
        });
      })
      .filter(function (list) {
        return list.length;
      });
    // one from every dropdown that has something ticked
    function ticked(event) {
      var types = String(event.type || "").split(", ");
      return want.every(function (list) {
        return list.some(function (type) {
          return types.indexOf(type) > -1;
        });
      });
    }

    // near a chosen city
    var near = window.FMNear && window.FMNear.city();
    var reach = near ? window.FMNear.radius() : 0;
    var pool = events.filter(function (event) {
      if (artist && !plays(event, artist)) return false;
      if (!near) return true;
      var miles = window.FMNear.distance(event);
      return miles !== null && miles <= reach;
    });

    function here(date) {
      return date.getFullYear() === year && date.getMonth() === monthIndex;
    }
    var inMonth = pool.filter(function (event) {
      return daysOf(event).some(here) && ticked(event);
    });
    var busy = {};

    inMonth.forEach(function (event) {
      daysOf(event)
        .filter(here)
        .forEach(function (date) {
          busy[date.getDate()] = 1;
        });
    });
    $("month").textContent = month.toLocaleDateString("en", { month: "long", year: "numeric" });
    grid.innerHTML = list.innerHTML = "";

    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach(function (name) {
      el("b", name, grid);
    });
    for (var i = 0; i < month.getDay(); i++) el("span", "", grid);

    for (var num = 1; num <= new Date(year, monthIndex + 1, 0).getDate(); num++)
      (function (num) {
        var button = el("button", num, grid);
        var has = !!busy[num];
        button.type = "button";
        button.className = "btn qbtn " + (has ? "btn-primary qbtn-lit" : "btn-ghost qbtn-dark");
        if (num === day) button.className += " on";
        button.setAttribute("aria-pressed", num === day);

        button.onclick = function () {
          day = day === num ? 0 : num;

          // also fills the request form's date; a second click clears it
          var field = $("form").elements.date;
          var iso =
            year +
            "-" +
            String(monthIndex + 1).padStart(2, "0") +
            "-" +
            String(num).padStart(2, "0");
          if (day) field.value = iso;
          else if (field.value === iso) field.value = "";
          draw();
        };
      })(num);

    var shown = inMonth.filter(function (event) {
      return (
        !day ||
        daysOf(event).some(function (date) {
          return here(date) && date.getDate() === day;
        })
      );
    });
    if ((near || artist) && loaded) {
      var ahead = function (event) {
        return lastStart(event) >= Date.now() - 432e5;
      };
      // a search covers every upcoming month unless a day is picked
      if (!day)
        shown = pool
          .filter(function (event) {
            return ahead(event) && ticked(event);
          })
          .sort(function (a, b) {
            return a.start - b.start;
          });
    }

    if (!loaded && !failed) {
      cardShell(list);
      cardShell(list);
    } else if (!shown.length) {
      var empty;
      if (!loaded) empty = "Couldn\u2019t load events.";
      else if (near || artist)
        empty =
          "No events" +
          (artist ? " with " + artist : "") +
          (near ? " near " + near.name : "") +
          (day ? " that day." : ".");
      else if (want.length) empty = "No matching events.";
      else empty = "No events.";
      el("p", empty, list).className = "card";
    }

    shown.forEach(function (event) {
      var card = el("article", "", list);
      card.className = "card ev-card" + (event.cancelled ? " ev-cancelled" : "");

      // blurred banner behind the card, like the artist cards
      if (event.banner || (event.icon && isRelease(event))) {
        var bg = el("div", "", card);
        bg.className = "ev-card-bg";
        bg.setAttribute("aria-hidden", "true");
        var img = el("img", "", bg);
        img.alt = "";
        img.loading = "lazy";
        img.src = "api/events/" + (event.banner ? "banner" : "icon") + "?id=" + picId(event);
      }

      var link = el("a", "", card);
      link.className = "ev-open";
      link.href = "events/" + event.num;
      head(event, link);
      if (near) {
        var away = Math.round(window.FMNear.distance(event));
        el(
          "span",
          away < 1
            ? "In " + near.name
            : away + (away === 1 ? " mile from " : " miles from ") + near.name,
          link
        ).className = "ev-dist";
      }

      follow(link, function () {
        listY = window.scrollY;
        left = { month: month, day: day, top: $("list").scrollTop };
        visit(home() + event.num, { ev: 1 });
      });
    });
  }

  /* ---- Request form ---- */

  var dlg = $("dlg");
  var pressedOutside = false;
  // /events/request turns the page into a mock-up of an event page, filled in place
  function asking() {
    return /\/events\/request\/?$/i.test(location.pathname);
  }
  var making = asking();
  // the same form edits an event linked to your account: /events/request?edit=<number>
  var editing = making ? Number((/[?&]edit=(\d+)/.exec(location.search) || [])[1]) || 0 : 0;
  var editTour = false;

  // the form used to be at /events/#request
  if (/^#request(=|$)/.test(location.hash)) {
    var oldDate = location.hash.split("=")[1];
    location.replace(home() + "request" + (oldDate ? "?date=" + oldDate : ""));
  }
  var readDates = function () {
    return null;
  };
  var placeZones = null;

  $("ask").onclick = function () {
    var date = $("form").elements.date.value;
    location.assign(home() + "request" + (date ? "?date=" + date : ""));
  };

  // the form is only set up on load, so leaving it reloads
  window.addEventListener("hashchange", function () {
    if (asking() !== making) location.reload();
  });
  $("close").onclick = function () {
    if (making) location.href = home() + (editing || "");
    else dlg.close();
  };
  if (making) {
    view.classList.add("ev-making");
    document.title = (editing ? "Edit event" : "Request an event") + " | The Furrest";
    dlg.setAttribute("open", "");
    $("close").className = "ev-back";
    $("form").appendChild($("close")); // same spot as on the event page
    $("close").innerHTML = '<span class="arw arw-l" aria-hidden="true"></span> Back';

    var when = $("form").elements.date;

    var tile = function () {
      var until = $("form").elements.until;
      until.min = when.value;
      until.max = when.value
        ? new Date(Date.parse(when.value + "T00:00Z") + 13 * 864e5).toISOString().slice(0, 10)
        : "";
      var date = when.value ? new Date(when.value + "T12:00") : null;
      $("m").textContent = date ? date.toLocaleString("en", { month: "short" }) : "Date";
      $("d").textContent = date ? date.getDate() : "?";
      var release = $("w").getAttribute("data-release");
      $("w").textContent = date
        ? (release ? "Out " : "") + date.toLocaleString("en", { weekday: "long" })
        : release
          ? "Release date"
          : "Pick a date";
    };

    var picked = /[?&]date=([\d-]{10})/.exec(location.search);
    when.value = picked ? picked[1] : "";
    // or the date would stick to the next page's address
    if (picked) history.replaceState(history.state, "", location.pathname);
    tile();
    when.addEventListener("input", tile);

    // TBD button next to a time: when on, only the day is asked for
    var tbdButton = function (time, wrap) {
      var button = el("button", "TBD", wrap);
      button.type = "button";
      button.className = "ev-tbd";
      button.setAttribute("aria-label", "Time to be decided");

      time.setTbd = function (on) {
        time.tbd = on;
        time.disabled = on;
        if (on) time.value = "";
        button.setAttribute("aria-pressed", String(on));
      };

      button.onclick = function () {
        time.setTbd(!time.tbd);
        $("status").textContent = "";
      };
      time.setTbd(false);

      return button;
    };

    var oneTime = $("form").elements.time;
    var oneTbd = tbdButton(oneTime, oneTime.parentNode);
    oneTime.parentNode.classList.add("ev-when");
    cast.startsAt(function () {
      return oneTime.value;
    });
    placeZones = zoneBox($("form").elements.place, function () {
      return !!$("form").querySelector('input[value="Real World"]:checked');
    });
    $("form").elements.place.after(placeZones.box);

    // "Tour" swaps the date panel for a list of dates, each with its own details
    var touring = false;
    var rows = [];
    var seq = 0;
    var datesBox = $("dates");
    var addDate = $("add-date");

    var cell = function (row, cls, type, label, max) {
      var input = el("input", "", row.box);
      input.className = "field " + cls;
      input.type = type;
      input.setAttribute("aria-label", label);
      if (type === "text" || type === "url") input.placeholder = label;
      if (max) input.maxLength = max;

      return input;
    };

    var dateRow = function (from) {
      var row = { box: el("div", "", datesBox) };
      var id = ++seq;
      row.box.className = "tr-row";
      var panel = el("time", "", row.box);
      panel.className = "ev-day";
      var monthName = el("span", "Date", panel);
      var dayNum = el("strong", "?", panel);

      row.date = cell(row, "tr-date", "date", "Date");
      row.time = cell(row, "tr-time", "time", "Time");

      var wrap = el("div", "", row.box);
      wrap.className = "ev-when tr-when";
      wrap.appendChild(row.time);
      tbdButton(row.time, wrap);

      row.place = cell(row, "tr-place", "text", "Address", 120);
      row.link = cell(row, "tr-link", "url", "Ticket link", 300);
      row.place.title = "Street, city, state ZIP or country";

      var where = el("div", "", row.box);
      where.className = "tr-place";
      row.place.classList.remove("tr-place");
      row.box.insertBefore(where, row.link);
      where.appendChild(row.place);

      row.zone = zoneBox(row.place, function () {
        return true;
      });
      where.appendChild(row.zone.box);

      row.date.required = row.time.required = true;
      Object.keys(from || {}).forEach(function (key) {
        row[key].value = from[key];
      });
      row.zone.check();

      var line = el("div", "", row.box);
      line.className = "tr-line fg";
      var chips = el("div", "", line);
      chips.className = "ev-tags";

      var input = el("input", "", line);
      input.className = "field";
      input.type = "text";
      input.maxLength = 200;
      input.autocomplete = "off";
      input.placeholder = "Lineup for this date";
      input.setAttribute("aria-label", "Lineup for this date");

      var suggestions = el("div", "", line);
      suggestions.className = "ev-sug";
      suggestions.id = "ev-sug-" + id;
      row.cast = lineup(input, suggestions, chips);
      row.cast.startsAt(function () {
        return row.time.value;
      });

      var remove = el("button", "\u00d7", row.box);
      remove.type = "button";
      remove.className = "tr-x";
      remove.setAttribute("aria-label", "Remove this date");

      remove.onclick = function () {
        rows.splice(rows.indexOf(row), 1);
        row.box.remove();
        count();
        addDate.focus();
      };

      var show = function () {
        var date = row.date.value ? new Date(row.date.value + "T12:00") : null;
        monthName.textContent = date ? date.toLocaleString("en", { month: "short" }) : "Date";
        dayNum.textContent = date ? date.getDate() : "?";
      };

      row.date.addEventListener("input", show);
      show();

      // sort the row into place once focus leaves it; empty dates stay last
      row.box.addEventListener("focusout", function (e) {
        if (!e.relatedTarget || !row.box.contains(e.relatedTarget))
          setTimeout(function () {
            settle(row);
          });
      });
      rows.push(row);
      count();

      return row;
    };

    var sortKey = function (row) {
      return row.date.value
        ? row.date.value + "T" + (row.time.tbd ? "12:00" : row.time.value || "00:00")
        : "9";
    };

    var settle = function (row) {
      if (rows.indexOf(row) < 0 || row.box.contains(document.activeElement)) return;
      var others = rows.filter(function (other) {
        return other !== row;
      });
      var i = 0;
      while (i < others.length && sortKey(others[i]) <= sortKey(row)) i++;
      if (rows[i] === row) return;
      others.splice(i, 0, row);
      rows = others;
      datesBox.insertBefore(row.box, rows[i + 1] ? rows[i + 1].box : null);
    };

    var count = function () {
      addDate.hidden = rows.length >= 20;
      rows.forEach(function (row) {
        row.box.lastChild.disabled = rows.length < 3;
      });
    };

    addDate.onclick = function () {
      dateRow().date.focus();
    };

    var tours = function (on) {
      var form = $("form");
      var shared = ["date", "time", "place", "link"];
      touring = on;
      form.classList.toggle("ev-tour", on);
      form.elements.date.required = form.elements.time.required = !on;
      $("tour").disabled = !on;
      $("tour").hidden = !on;

      // carry what was typed over between the form and the first date
      if (!on) {
        if (rows.length) {
          shared.forEach(function (key) {
            form.elements[key].value = rows[0][key].value;
          });
          oneTime.setTbd(rows[0].time.tbd);
          placeZones.set(rows[0].zone.read());
          rows[0].cast.give(cast);
        }
        return;
      }

      var from = {};
      var picked = placeZones.read();
      shared.forEach(function (key) {
        from[key] = form.elements[key].value;
      });

      if (rows.length) {
        shared.forEach(function (key) {
          rows[0][key].value = from[key];
        });
        rows[0].time.setTbd(oneTime.tbd);
        rows[0].zone.set(picked);
        rows[0].date.dispatchEvent(new Event("input"));
        cast.give(rows[0].cast);
        return;
      }

      var first = dateRow(from);
      first.time.setTbd(oneTime.tbd);
      if (picked) first.zone.set(picked);
      cast.give(first.cast);
      dateRow();
    };

    $("form").addEventListener("reset", function () {
      rows = [];
      datesBox.innerHTML = "";
      oneTime.setTbd(false);
      setTimeout(function () {
        placeZones.set("");
      });
    });

    readDates = function () {
      return !touring
        ? null
        : rows.map(function (row) {
            var picked = row.zone.read();
            var zone = venueZone({ type: "Real World", place: row.place.value, zone: picked });
            return Object.assign(row.cast.read(), {
              id: row.id,
              cast: row.cast,
              tbd: row.time.tbd,
              times: row.cast.moments(row.date.value, zone),
              start: venueStart(
                row.date.value + "T" + (row.time.tbd ? "12:00" : row.time.value),
                zone
              ),
              place: row.place.value,
              zone: picked,
              link: row.link.value,
            });
          });
    };

    // match the form to the ticked types
    var word = function () {
      var form = $("form");
      var kinds = [].slice.call(form.querySelectorAll("input[name=type]"));
      var on = kinds.filter(function (box) {
        return box.checked;
      });
      var release = on.some(isSong);

      function isSong(box) {
        return isRelease({ type: box.value });
      }

      var has = function (value) {
        return on.some(function (box) {
          return box.value === value;
        });
      };

      // nobody has to play at these
      function plain(type) {
        return type === "Convention" || type === "Meetup";
      }
      var gathering = has("Convention") || has("Meetup");
      var tour = has("Tour") && !release && !gathering;
      var virtual = has("Virtual Reality") && !release;
      // releases don't mix with events, nor tours with virtual ones: hide the other side
      kinds.forEach(function (box) {
        var away =
          (on.length > 0 && isSong(box) !== release) ||
          (tour && plain(box.value)) ||
          (gathering && box.value === "Tour") ||
          (tour && box.value === "Virtual Reality") ||
          (virtual && !tour && box.value === "Tour") ||
          (editing && !editTour && box.value === "Tour");
        if (away) box.checked = false;
        box.parentNode.style.display = away ? "none" : "";
      });
      form.classList.toggle("ev-notrel", on.length > 0 && !release);
      form.classList.toggle("ev-virtual", virtual);
      setTimed(has("DJ set") && !release);

      if (tour !== touring) {
        // a tour is always in person
        if (tour)
          kinds.forEach(function (box) {
            if (box.value === "Real World") box.checked = true;
          });
        tours(tour);
      }

      var until = form.elements.until;
      until.parentNode.hidden = !has("Convention") || tour || release;
      if (until.parentNode.hidden) until.value = "";
      form.elements.artists.placeholder = has("Convention")
        ? "Musicians (optional)"
        : gathering
          ? "DJ or artists (optional)"
          : "DJ or artists";

      var name = form.elements.title;
      var date = form.elements.date;
      name.placeholder = release ? "Song title" : tour ? "Tour name" : "Event name";
      name.setAttribute("aria-label", release ? "Song title" : tour ? "Tour name" : "Event name");
      date.setAttribute("aria-label", release ? "Release date" : "Date");
      if (release && oneTime.tbd) oneTime.setTbd(false);
      oneTbd.hidden = release;
      form.elements.place.parentNode.style.display = release ? "none" : "";

      // a release has one big cover and no banner
      form.classList.toggle("ev-rel", release);
      form.elements.banner.required = !release;
      form.elements.icon.required = release;
      form.elements.link.placeholder = release ? "Listen or pre-save link" : "Ticket or event link";
      if (!form.elements.icon.files.length)
        $("icon-name").textContent = release ? "+ Cover" : "+ Icon";
      $("lineup").textContent = release ? "Artists" : has("Convention") ? "Music" : "Lineup";
      $("w").setAttribute("data-release", release ? "1" : "");
      placeZones.check();
      tile();
    };

    $("form").addEventListener("change", function (e) {
      if (e.target.name !== "type") return;
      if (editTour && e.target.value === "Tour") e.target.checked = true; // it stays a tour

      // in person or virtual, never both
      var where = e.target.closest(".ev-where");
      if (where && e.target.checked)
        [].forEach.call(where.querySelectorAll("input"), function (box) {
          box.checked = box === e.target;
        });
      word();
    });

    // clear the old status on any change (file inputs set their own)
    ["input", "change"].forEach(function (type) {
      $("form").addEventListener(type, function (e) {
        if (e.target.type !== "file") $("status").textContent = "";
      });
    });
    $("form").addEventListener("reset", function () {
      setTimeout(word);
    });

    // tint from the banner, like the finished page (load doesn't bubble, so capture)
    $("form").addEventListener(
      "load",
      function (e) {
        if (e.target.closest(".ev-thumb-banner")) tint(e.target, $("form"));
      },
      true
    );
    $("form").addEventListener("reset", function () {
      $("form").classList.remove("ev-tinted");
    });
    $("form").addEventListener("reset", function () {
      setTimeout(tile);
    });
  }

  // the press has to start outside too, or dragging a text selection out would close it
  dlg.addEventListener("pointerdown", function (e) {
    pressedOutside = e.target === dlg;
  });
  dlg.addEventListener("click", function (e) {
    if (!making && pressedOutside && e.target === dlg) dlg.close();
  });
  window.addEventListener("hashchange", function () {
    if (dlg.open && !making) dlg.close();
  });

  function move(by) {
    month = new Date(month.getFullYear(), month.getMonth() + by, 1);
    day = 0;
    draw();
  }

  /* the two dropdowns above the calendar */
  var drops = [].slice.call($("filter").querySelectorAll(".ev-drop"));

  function closeDrops(but) {
    drops.forEach(function (drop) {
      if (drop !== but) drop.open = false;
    });
  }

  // the button says what is picked
  function nameDrops() {
    drops.forEach(function (drop) {
      var picked = [].map.call(drop.querySelectorAll("input:checked + span"), function (name) {
        return name.textContent;
      });
      var button = drop.querySelector("summary");
      button.firstChild.textContent = picked.join(", ") || drop.dataset.name;
      button.classList.toggle("on", picked.length > 0);
      button.setAttribute(
        "aria-label",
        drop.querySelector(".ev-drop-list").getAttribute("aria-label") +
          (picked.length ? ": " + picked.join(", ") : "")
      );
    });
  }

  $("filter").onchange = function () {
    nameDrops();
    draw();
  };
  drops.forEach(function (drop) {
    drop.addEventListener("toggle", function () {
      if (drop.open) closeDrops(drop);
    });
    drop.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !drop.open) return;
      drop.open = false;
      drop.querySelector("summary").focus();
    });
    drop.addEventListener("focusout", function (e) {
      if (e.relatedTarget && !drop.contains(e.relatedTarget)) drop.open = false;
    });
  });
  document.addEventListener("pointerdown", function (e) {
    closeDrops(e.target.closest && e.target.closest(".ev-drop"));
  });
  nameDrops(); // the browser may bring ticks back
  if (window.FMNear) window.FMNear.onChange(draw);
  $("prev").onclick = function () {
    move(-1);
  };
  $("next").onclick = function () {
    move(1);
  };

  // on other pages the first draw waits until the page is idle
  function firstDraw() {
    if (!drawn) draw();
  }

  if (making || !window.__route || window.__route() === "events") draw();
  else
    addEventListener("load", function () {
      (
        window.requestIdleCallback ||
        function (run) {
          setTimeout(run, 1500);
        }
      )(firstDraw, { timeout: 4000 });
    });

  /* ---- Loading ---- */

  function load() {
    firstDraw();
    fetch("/api/events")
      .then(function (res) {
        if (!res.ok) throw 0;
        return res.json();
      })
      .then(function (data) {
        events = data.events;
        loaded = true;
        var top = $("list").scrollTop;
        draw();
        $("list").scrollTop = top;
        sync();
      })
      .catch(function () {
        failed = true;
        $("list").innerHTML = "";
        el("p", "Couldn\u2019t load events.", $("list")).className = "card";
        sync();
      });
  }

  // upcoming events for the artist pop-up, soonest first
  var asked = null;

  function fetchEvents() {
    if (!loaded && !asked)
      asked = fetch("/api/events")
        .then(function (res) {
          if (!res.ok) throw 0;
          return res.json();
        })
        .then(function (data) {
          if (!loaded) events = data.events;
        })
        .catch(function () {
          asked = null;
        });
    return Promise.resolve(loaded ? null : asked);
  }

  // when each artist plays next, by lowercase name
  window.__nextEvents = function () {
    return fetchEvents().then(function () {
      var next = {};
      events.forEach(function (event) {
        if (event.cancelled || over(event)) return;
        lineupOf(event).forEach(function (name) {
          var key = name.toLowerCase();
          if (!next[key] || event.start < next[key]) next[key] = event.start;
        });
      });
      return next;
    });
  };

  // one line for an event; with "wanted" (an artist) their own set time
  function eventRow(event, wanted) {
    var zone = venueZone(event);
    var tag = (event.tags || []).filter(function (tag) {
      return tag.toLowerCase() === wanted;
    })[0];
    var playsAt = setAt(event, tag);
    var where = isRelease(event)
      ? ""
      : /Real World/i.test(event.type || "")
        ? event.place && city(event.place).name
        : event.place;

    return {
      num: event.num,
      title: event.title,
      start: event.start,
      day: venueDate(event.start, zone),
      row: function (parent) {
        var link = el("a", "", parent);
        link.className = "mx-ev";
        link.href = "events/" + event.num;
        dayTile(venueDate(event.start, zone), event.start, link);

        var text = el("span", "", link);
        text.className = "mx-ev-t";
        el("strong", event.title, text);

        el(
          "small",
          [
            isRelease(event)
              ? "Song release"
              : event.days && !playsAt
                ? daySpan(event)
                : event.tbd && !playsAt
                ? "Time TBD"
                : new Date(playsAt || event.start).toLocaleString("en-US", {
                    hour: "numeric",
                    minute: "2-digit",
                    timeZone: zone || undefined,
                    timeZoneName: "short",
                  }),
            where,
          ]
            .filter(Boolean)
            .join(" \u00b7 "),
          text
        );

        return link;
      },
      go: function () {
        if (urlNum() !== String(event.num)) visit(home() + event.num, { ev: 1 });
      },
    };
  }

  // everything that is still to come, soonest first
  window.__comingEvents = function () {
    return fetchEvents().then(function () {
      return events
        .filter(function (event) {
          return !event.cancelled && !over(event);
        })
        .sort(function (a, b) {
          return a.start - b.start;
        })
        .map(function (event) {
          return eventRow(event);
        });
    });
  };

  window.__artistEvents = function (name) {
    var wanted = String(name).trim().toLowerCase();
    return fetchEvents().then(function () {
      return events
        .filter(function (event) {
          return !event.cancelled && !over(event) && plays(event, wanted);
        })
        .sort(function (a, b) {
          return a.start - b.start;
        })
        .map(function (event) {
          return eventRow(event, wanted);
        });
    });
  };

  function maybeLoad() {
    if (window.__route && window.__route() === "events") load();
  }

  window.addEventListener("hashchange", function () {
    sync();
    maybeLoad();
  });
  sync();
  maybeLoad();

  /* ---- Picture cropping ---- */

  // Redrawing on a canvas also strips the photo's location and camera data.
  // The banner is cropped in the form itself, the icon in a dialog.
  var crops = {};
  var keepers = {};
  var inForm = null; // the open banner crop
  var KINDS = {
    banner: {
      label: "file-name",
      w: 1500,
      h: 500,
      out: 1500,
      type: "image/jpeg",
      title: "Crop Banner",
    },
    icon: { label: "icon-name", w: 500, h: 500, out: 500, type: "image/png", title: "Crop Image" },
  };

  // also used for the pictures on profiles (account.js), with a "spec" of their own
  // In a dialog, or right in "place". Gives back { use, stop }.
  window.__crop = function (spec, img, done, place) {
    return cropper("own", img, null, done, spec, place);
  };

  function cropper(kind, img, last, done, own, ownPlace) {
    var spec = own || KINDS[kind];
    var inline = kind === "banner" || !!ownPlace;
    var place =
      ownPlace || (inline ? $("form").elements.banner.closest(".ev-l-banner") : document.body);
    var box = el(inline ? "div" : "dialog", "", place);
    var panel = box;

    box.className = inline ? "ev-crop-in" : "ev-crop";
    box.setAttribute("aria-label", spec.title);
    if (inline) {
      box.setAttribute("role", "group");
      place.classList.add("ev-cropping");
    } else {
      panel = el("div", "", box);
      panel.className = "ev-crop-panel";
      el("h4", spec.title, panel);
    }

    var stage = inline ? el("div", "", box) : panel;
    if (inline) {
      stage.className = "ev-crop-stage";
      panel = el("div", "", box);
      panel.className = "ev-crop-bar";
    }

    var canvas = el("canvas", "", stage);
    canvas.width = spec.w;
    canvas.height = spec.h;
    canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", "Drag or use the arrow keys to position the picture");

    var bar = el("div", "", panel);
    bar.className = "ev-zoom";
    el("span", "\u2212", bar).setAttribute("aria-hidden", "true");

    var zoom = el("input", "", bar);
    zoom.type = "range";
    zoom.min = 1;
    zoom.max = 4;
    zoom.step = 0.01;
    zoom.setAttribute("aria-label", "Zoom");
    el("span", "+", bar).setAttribute("aria-hidden", "true");

    var base = Math.max(spec.w / img.naturalWidth, spec.h / img.naturalHeight);
    // centre of the crop, in image pixels
    var at = last
      ? { x: last.x, y: last.y }
      : { x: img.naturalWidth / 2, y: img.naturalHeight / 2 };
    zoom.value = last ? last.zoom : 1;
    var ctx = canvas.getContext("2d");

    function area() {
      var scale = base * zoom.value;
      var w = spec.w / scale;
      var h = spec.h / scale;
      at.x = Math.min(Math.max(at.x, w / 2), img.naturalWidth - w / 2);
      at.y = Math.min(Math.max(at.y, h / 2), img.naturalHeight - h / 2);
      return { x: at.x - w / 2, y: at.y - h / 2, w: w, h: h, s: scale };
    }

    function paint(ctx, w, h) {
      var crop = area();
      ctx.fillStyle = "#1a145c";
      ctx.fillRect(0, 0, w, h); // shows through transparent parts
      ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
    }

    function draw() {
      paint(ctx, spec.w, spec.h);
      // thirds, only on the screen; a dark edge keeps them visible on a light picture
      var line = spec.w / (canvas.clientWidth || 360);
      [
        ["rgba(0, 0, 0, 0.35)", 3],
        ["rgba(255, 255, 255, 0.75)", 1],
      ].forEach(function (pen) {
        ctx.fillStyle = pen[0];
        for (var n = 1; n < 3; n++) {
          ctx.fillRect((spec.w * n) / 3 - (line * pen[1]) / 2, 0, line * pen[1], spec.h);
          ctx.fillRect(0, (spec.h * n) / 3 - (line * pen[1]) / 2, spec.w, line * pen[1]);
        }
      });
    }

    // dx, dy in canvas pixels
    function move(dx, dy) {
      var scale = area().s;
      at.x -= dx / scale;
      at.y -= dy / scale;
      draw();
    }

    function zoomTo(value) {
      zoom.value = value;
      draw();
    }

    // drag to move, pinch to zoom
    var held = {};

    function spread() {
      var points = Object.keys(held).map(function (id) {
        return held[id];
      });
      return points.length > 1
        ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)
        : 0;
    }

    canvas.onpointerdown = function (e) {
      held[e.pointerId] = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    };

    canvas.onpointermove = function (e) {
      var point = held[e.pointerId];
      if (!point) return;
      var ratio = spec.w / canvas.clientWidth;
      var fingers = Object.keys(held).length;
      var before = spread();
      var dx = e.clientX - point.x;
      var dy = e.clientY - point.y;

      point.x = e.clientX;
      point.y = e.clientY;
      if (before) zoomTo((zoom.value * spread()) / before);
      move((dx * ratio) / fingers, (dy * ratio) / fingers);
    };

    canvas.onpointerup = canvas.onpointercancel = function (e) {
      delete held[e.pointerId];
    };
    canvas.addEventListener(
      "wheel",
      function (e) {
        e.preventDefault();
        zoomTo(zoom.value * Math.exp(-e.deltaY * (e.deltaMode ? 0.03 : 0.0015)));
      },
      { passive: false }
    );

    canvas.onkeydown = function (e) {
      var step = {
        ArrowLeft: [-20, 0],
        ArrowRight: [20, 0],
        ArrowUp: [0, -20],
        ArrowDown: [0, 20],
      }[e.key];
      if (step) {
        e.preventDefault();
        move(step[0], step[1]);
      }
    };

    zoom.oninput = draw;

    var row = el("div", "", panel);
    row.className = "ev-actions";
    var use = el("button", own && !inline ? "Save" : "Crop", row);
    var cancel = el("button", "Cancel", row);
    use.type = cancel.type = "button";
    cancel.className = "qbtn qbtn-dark";
    use.className = "qbtn qbtn-lit";

    // Back closes the dialog on a profile, not the page
    var left =
      own && !inline && window.__layer
        ? window.__layer(function () {
            left = null;
            stop();
          })
        : null;

    function finish(result) {
      window.removeEventListener("popstate", stop);
      if (left) left();
      left = null;
      if (inline) {
        if (!own) inForm = null;
        place.classList.remove("ev-cropping");
      } else {
        box.close();
      }
      box.remove();
      done(result);
    }

    function stop() {
      finish(null);
    }

    use.onclick = function () {
      var crop = area();
      var sheet = document.createElement("canvas");
      var out = "";
      var width = kind === "icon" ? spec.out : Math.max(1, Math.round(Math.min(spec.out, crop.w)));

      for (; ; width = Math.round(width * 0.75)) {
        sheet.width = width;
        sheet.height = Math.max(1, Math.round((width * spec.h) / spec.w));
        paint(sheet.getContext("2d"), sheet.width, sheet.height);
        out = sheet.toDataURL(spec.type, 0.85);
        if (out.length < 1200000 || width < 200) break;
      }
      finish({ out: out, x: at.x, y: at.y, zoom: zoom.value, crop: crop });
    };

    cancel.onclick = stop;
    window.addEventListener("popstate", stop);
    draw();
    if (inline) {
      var control = { use: use.onclick, stop: stop };
      if (!own) inForm = control;

      box.onkeydown = function (e) {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          stop();
        } else if (e.key === "Enter" && e.target === zoom) {
          e.preventDefault();
          use.onclick();
        }
      };

      canvas.focus({ preventScroll: true });
      return control;
    }

    box.addEventListener("cancel", function (e) {
      e.preventDefault();
      stop();
    });
    box.showModal();
  }

  Object.keys(KINDS).forEach(function (kind) {
    var spec = KINDS[kind];
    var picker = $("form").elements[kind];
    var label = $(spec.label);
    var none = label.textContent;
    var thumb = el("button", "", $(kind + "-size").parentNode);

    thumb.type = "button";
    thumb.hidden = true;
    thumb.className = "ev-thumb ev-thumb-" + kind;

    var shown = el("img", "", thumb);
    shown.alt = "";
    el("span", "Crop", thumb);
    thumb.setAttribute("aria-label", "Crop the " + kind);

    // the thumbnail covers the upload button, so it needs its own
    var swap = el("button", "Change", thumb.parentNode);
    swap.type = "button";
    swap.className = "ev-swap";
    swap.hidden = true;
    swap.setAttribute("aria-label", "Change the " + kind);
    swap.onclick = function () {
      picker.click();
    };

    function hand(file) {
      var keep = new DataTransfer();
      keep.items.add(file);
      picker.files = keep.files;
    }

    function clear(message) {
      delete crops[kind];
      picker.value = "";
      thumb.hidden = swap.hidden = true;
      label.textContent = message || none;
      picker.parentNode.classList.remove("has-file");
    }

    // go back to the previous picture, if any
    function undo(before, message) {
      if (!before) return clear(message);
      crops[kind] = before;
      hand(before.file);
      if (message) $("status").textContent = message;
    }

    function open(file, before) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onerror = function () {
        URL.revokeObjectURL(url);
        undo(before, "Couldn\u2019t read that image");
      };

      img.onload = function () {
        URL.revokeObjectURL(url);
        var last =
          crops[kind] && crops[kind].file === file && !crops[kind].kept ? crops[kind] : null;
        cropper(kind, img, last, function (result) {
          if (!result) {
            if (!last) undo(before);
            return;
          }
          result.file = file;
          crops[kind] = result;
          shown.src = result.out;
          thumb.hidden = swap.hidden = false;
          label.textContent = file.name;
          picker.parentNode.classList.add("has-file");
        });
      };

      img.src = url;
    }

    picker.onchange = function () {
      var file = picker.files[0];
      var before = crops[kind];
      if (!file) return undo(before);
      if (file.size > 3 * 1024 * 1024) return undo(before, "Too big (3 MB max)");
      if (before) $("status").textContent = "";
      open(file, before);
    };

    thumb.onclick = function () {
      open(crops[kind].file, crops[kind]);
    };
    // the picture an event has already, while editing: only sent when it's cropped again
    keepers[kind] = function (blob, url) {
      var file = new File([blob], spec.title, { type: blob.type });
      crops[kind] = { file: file, kept: true };
      hand(file);
      shown.src = url;
      thumb.hidden = swap.hidden = false;
      picker.parentNode.classList.add("has-file");
    };
    $("form").addEventListener("reset", function () {
      if (kind === "banner" && inForm) inForm.stop();
      clear();
    });
  });

  /* ---- Sending a request ---- */

  $("form").onsubmit = function (e) {
    e.preventDefault();
    if (inForm) inForm.use(); // crop left open: send it as shown

    var form = e.target;
    var button = form.querySelector("button[type=submit], button:not([type])");
    var data = Object.fromEntries(new FormData(form));

    data.type = new FormData(form).getAll("type").join(", ");
    if (isRelease(data)) data.place = ""; // may be left over from before the type was picked

    if (!data.type) {
      $("status").textContent = "Pick at least one type.";
      return;
    }

    var stops = readDates();
    var asking = stops
      ? stops.some(function (stop) {
          return stop.cast.ask();
        })
      : cast.ask();
    if (asking) return;

    Object.assign(data, stops ? { tags: [], artists: "" } : cast.read());
    if (stops) {
      data.dates = stops.map(function (stop) {
        return {
          id: stop.id,
          start: stop.start,
          tbd: stop.tbd,
          times: stop.times,
          place: stop.place,
          zone: stop.zone || undefined,
          link: stop.link,
          tags: stop.tags,
          artists: stop.artists,
        };
      });

      if (
        data.dates.some(function (stop) {
          return !stop.tags.length && !stop.artists;
        })
      ) {
        $("status").textContent = "Every date needs a lineup.";
        return;
      }
      data.link = data.place = "";
    }

    var release = isRelease(data);
    data.tbd = !!form.elements.time.tbd;
    if (!stops && placeZones && placeZones.read()) data.zone = placeZones.read();
    data.start = venueStart(data.date + "T" + (data.tbd ? "12:00" : data.time), venueZone(data));
    if (data.until)
      data.days =
        Math.round((Date.parse(data.until + "T00:00Z") - Date.parse(data.date + "T00:00Z")) / 864e5) +
        1;
    delete data.until;
    if (!stops) data.times = cast.moments(data.date, venueZone(data));

    button.disabled = true;
    var file = release ? null : form.elements.banner.files[0]; // releases have no banner
    delete data.banner;
    var iconFile = form.elements.icon.files[0];
    if (file && crops.banner && crops.banner.kept) file = null;
    if (iconFile && crops.icon && crops.icon.kept) iconFile = null;
    data.mine = !!(form.elements.mine && form.elements.mine.checked);
    if (editing) data.num = editing;

    delete data.icon;
    (file
      ? Promise.resolve()
          .then(function () {
            return crops.banner.out;
          })
          .catch(function () {
            throw "Couldn\u2019t read that image.";
          })
      : Promise.resolve("")
    )
      .then(function (banner) {
        if (banner) data.banner = banner;
        return iconFile
          ? Promise.resolve()
              .then(function () {
                return crops.icon.out;
              })
              .catch(function () {
                throw "Couldn\u2019t read that icon.";
              })
          : "";
      })
      .then(function (icon) {
        if (icon) data.icon = icon;
        return fetch(editing ? "/api/events/mine" : "/api/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(data),
        });
      })
      .then(function (res) {
        return res.json();
      })
      .then(function (reply) {
        if (reply.ok && editing) {
          location.href = home() + editing;
          return;
        }
        if (reply.ok) {
          form.reset();
          cast.reset();
        }
        $("status").textContent = reply.ok ? "Request sent." : reply.error;
      })
      .catch(function (err) {
        $("status").textContent = typeof err === "string" ? err : "Couldn\u2019t send. Try again.";
      })
      .then(function () {
        button.disabled = false;
      });
  };

  /* ---- Linked to an account ---- */

  // "Link to my profile", for those who are signed in (account.js)
  if (making && !editing) {
    var signedIn = false;
    try {
      signedIn =
        !!document.documentElement.getAttribute("data-login") &&
        !!localStorage.getItem("furrest-account");
    } catch (_) {}
    if (signedIn) {
      var link = document.createElement("label");
      link.className = "ev-mine";
      link.innerHTML = '<input type="checkbox" name="mine" /><span>Link to my profile</span>';
      $("form").querySelector("button[type=submit]").before(link);
    }
  }

  function two(n) {
    return (n < 10 ? "0" : "") + n;
  }

  // the day and time as they were typed, on the venue's clock
  function clockOf(ms, zone) {
    if (zone) {
      var text = new Date(venueClock(ms, zone)).toISOString();
      return { date: text.slice(0, 10), time: text.slice(11, 16) };
    }
    var at = venueDate(ms, zone);
    return {
      date: at.getFullYear() + "-" + two(at.getMonth() + 1) + "-" + two(at.getDate()),
      time: two(at.getHours()) + ":" + two(at.getMinutes()),
    };
  }

  function slotsOf(event, zone) {
    var slots = Object.create(null);
    Object.keys(event.times || {}).forEach(function (name) {
      slots[name] = clockOf(event.times[name], zone).time;
    });
    return slots;
  }

  function putBack(event) {
    var form = $("form");
    editTour = !!event.stops;
    form.elements.title.value = event.title;
    form.elements.details.value = event.details || "";
    form.elements.contact.value = event.contact || "";
    [].forEach.call(form.querySelectorAll("input[name=type]"), function (box) {
      box.checked = event.type.split(", ").indexOf(box.value) > -1;
    });
    word();

    if (event.stops) {
      rows.forEach(function (row) {
        row.box.remove();
      });
      rows = [];
      event.stops
        .sort(function (a, b) {
          return a.start - b.start;
        })
        .forEach(function (stop) {
          var zone = venueZone(stop);
          var at = clockOf(stop.start, zone);
          var row = dateRow({
            date: at.date,
            time: stop.tbd ? "" : at.time,
            place: stop.place || "",
            link: stop.link || "",
          });
          row.id = stop.id;
          row.time.setTbd(!!stop.tbd);
          row.zone.set(stop.zone || "");
          row.cast.take(stop.tags || [], stop.artists || "", slotsOf(stop, zone));
        });
    } else {
      var zone = venueZone(event);
      var at = clockOf(event.start, zone);
      form.elements.date.value = at.date;
      form.elements.time.value = at.time;
      if (event.days)
        form.elements.until.value = new Date(
          Date.parse(at.date + "T00:00Z") + (event.days - 1) * 864e5
        )
          .toISOString()
          .slice(0, 10);
      oneTime.setTbd(!!event.tbd);
      form.elements.place.value = event.place || "";
      form.elements.link.value = event.link || "";
      placeZones.set(event.zone || "");
      cast.take(event.tags || [], event.artists || "", slotsOf(event, zone));
      tile();
    }
    withArtists(function () {
      lineups.forEach(function (redraw) {
        redraw();
      });
    });

    return Promise.all(
      ["banner", "icon"].map(function (kind) {
        if (!event[kind]) return null;
        var url = "api/events/" + kind + "?id=" + picId(event);
        return fetch(url).then(function (res) {
          if (!res.ok) throw 0;
          return res.blob().then(function (blob) {
            keepers[kind](blob, url);
          });
        });
      })
    );
  }

  if (editing) {
    var editForm = $("form");
    var saveButton = editForm.querySelector("button[type=submit]");
    saveButton.textContent = "Save";
    saveButton.disabled = true;
    editForm.classList.add("ev-filling");
    fetch("/api/events/mine?num=" + editing, { cache: "no-store" })
      .then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok) throw data.error;
          return putBack(data);
        });
      })
      .then(
        function () {
          saveButton.disabled = false;
          editForm.classList.remove("ev-filling");
        },
        function (err) {
          $("status").textContent =
            typeof err === "string" ? err : "Couldn\u2019t load the event. Try again.";
        }
      );
  }

  // events by their number, as rows for a profile
  window.__numberedEvents = function (nums) {
    return fetchEvents().then(function () {
      return events
        .filter(function (event) {
          return nums.indexOf(event.num) > -1 && !event.cancelled && !over(event);
        })
        .map(function (event) {
          return eventRow(event);
        });
    });
  };
})();
