// The request card in the Music Index: add a new artist, or change a listed one.
(function () {
  var btn = document.getElementById("mxSubmit");
  if (!btn) return;

  // name, placeholder, 1 = also takes a username
  var PLATS = [
    ["Bandcamp", T("js.sub.hint.user", "Username or link"), 1],
    ["Spotify", T("js.sub.hint.artist", "Artist link")],
    ["SoundCloud", T("js.sub.hint.user", "Username or link"), 1],
    ["YouTube", T("js.sub.hint.handle", "@handle or link"), 1],
    ["Apple Music", T("js.sub.hint.artist", "Artist link")],
    ["Tidal", T("js.sub.hint.artist", "Artist link")],
    ["Mixcloud", T("js.sub.hint.user", "Username or link"), 1],
  ];

  var WEB = [["Website", T("js.sub.hint.web", "yoursite.com")]];
  var SOCS = [
    ["Bluesky", T("js.sub.hint.bsky", "name.bsky.social or link")],
    ["Twitter", T("js.sub.hint.handle", "@handle or link")],
    ["Instagram", T("js.sub.hint.handle", "@handle or link")],
  ];

  var TRACK_SLOTS = 4;
  var SONG_SITES = [
    ["Spotify", /(^|\.)spotify\.com$/i],
    ["YouTube", /(^|\.)(youtube\.com|youtu\.be)$/i],
    ["Bandcamp", /(^|\.)bandcamp\.com$/i],
    ["SoundCloud", /(^|\.)soundcloud\.com$/i],
    ["Apple Music", /^music\.apple\.com$/i],
    ["Tidal", /(^|\.)tidal\.com$/i],
    ["Mixcloud", /(^|\.)mixcloud\.com$/i],
  ];

  var SONG_LOGOS = {
    Spotify: "assets/icons/logo-spotify.png",
    YouTube: "assets/icons/logo-ytmusic.png",
    Bandcamp: "assets/icons/logo-bandcamp.png",
    SoundCloud: "assets/icons/logo-soundcloud.png",
    Tidal: "assets/icons/logo-tidal.png",
    "Apple Music": "assets/icons/logo-apple-music.png",
  };

  var AVATAR =
    '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#cbd5dc"/><path d="M50 18c-9 0-16 6-16 19 0 9 6 14 16 14s16-5 16-14c0-13-7-19-16-19z" fill="#677686"/><path d="M20 100c4-17 17-28 30-28s26 11 30 28z" fill="#677686"/></svg>';
  var COOLDOWN = 30000;
  var sentAt = 0; // only until the page is reloaded; the server has its own limit
  try {
    localStorage.removeItem("furrest-sub-last"); // from when it was kept in the browser
  } catch (_) {}
  var popup = null;
  var popPrev = null;
  var busy = false;

  // tells the visitor, while typing, that an artist is blacklisted
  function blNote(input, anchor) {
    var note = document.createElement("div");
    var timer = 0;
    var seq = 0;
    note.className = "bl-note";
    note.setAttribute("role", "status");
    note.hidden = true;
    (anchor || input).insertAdjacentElement("afterend", note);

    function check() {
      var typed = input.value.trim();
      var current = ++seq;
      if (!typed) {
        note.hidden = true;
        return;
      }
      var url;
      try {
        url = new URL("api/blacklist", document.baseURI);
      } catch (_) {
        url = new URL("/api/blacklist", location.href);
      }

      url.searchParams.set("name", typed);
      fetch(url.href, { cache: "no-store" })
        .then(function (res) {
          return res.json();
        })
        .then(function (data) {
          if (current !== seq) return;
          note.textContent = "";
          note.hidden = !(data && data.blocked);
          if (!(data && data.blocked)) return;

          note.appendChild(
            document.createTextNode(
              data.reason
                ? T("js.blocked.reason", "Artist Blacklisted - Reason: ")
                : T("js.blocked", "Artist Blacklisted")
            )
          );

          String(data.reason || "")
            .split(/((?:https?:\/\/|www\.)[^\s<>"']+)/gi)
            .forEach(function (part, i) {
              // odd parts are the links
              if (i % 2 === 0) {
                if (part) note.appendChild(document.createTextNode(part));
                return;
              }
              var tail = (/[.,;:!?)\]}]+$/.exec(part) || [""])[0];
              var address = part.slice(0, part.length - tail.length);
              var link = document.createElement("a");
              link.href = /^www\./i.test(address) ? "https://" + address : address;
              link.textContent = address;
              link.target = "_blank";
              link.rel = "noopener noreferrer";
              note.appendChild(link);
              if (tail) note.appendChild(document.createTextNode(tail));
            });
        })
        .catch(function () {});
    }

    input.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(check, 350);
    });
    return note;
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function endpoint() {
    try {
      return new URL("api/submit", document.baseURI).href;
    } catch (_) {
      return "/api/submit";
    }
  }

  function wait() {
    return Math.max(0, COOLDOWN - (Date.now() - sentAt));
  }

  var prevOpen = window.__reqPopOpen;
  window.__reqPopOpen = function () {
    return !!popup || (typeof prevOpen === "function" && prevOpen());
  };

  var REQ_RE = /\/music\/index\/request\/?$/i;
  var done = null;

  function urls() {
    var query = location.search + location.hash;
    var here = location.pathname;
    var onRadio = /\/music\/?$/i.test(here);
    return {
      base: (onRadio ? here : new URL("music/index/", document.baseURI).pathname) + query,
      open: new URL("music/index/request/", document.baseURI).pathname + query,
    };
  }

  function close() {
    var finish = done;
    done = null;
    hide();
    if (finish) finish();
  }

  function hide() {
    if (!popup) return;
    var closing = popup;
    popup = null;
    document.removeEventListener("keydown", onKey, true);
    closing.classList.remove("in");
    setTimeout(function () {
      if (closing.parentNode) closing.parentNode.removeChild(closing);
    }, 200);
    try {
      if (popPrev && popPrev.focus) popPrev.focus({ preventScroll: true });
    } catch (_) {}
    popPrev = null;
    var then = after;
    after = null;
    if (then) then(sent);
  }

  // Lets another form open this card for a name; "then" gets what was sent once it closes.
  var after = null;
  var sent = "";
  window.__requestArtist = function (name, then) {
    if (popup) return;
    after = then;
    sent = "";
    open(false, name);
  };

  function onKey(e) {
    if (!popup) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      var items = [].filter.call(
        popup.querySelectorAll(
          "a[href],button:not([disabled]),input:not([tabindex='-1']),textarea"
        ),
        function (item) {
          return item.offsetParent;
        }
      );
      var first = items[0];
      var last = items[items.length - 1];
      if (!popup.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (
        e.shiftKey &&
        (document.activeElement === first || document.activeElement === popup.firstChild.firstChild)
      ) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  var byName = null;
  var byLen = -1;

  function norm(text) {
    return String(text || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function findArtist(wanted) {
    var list = window.FM_ARTISTS;
    if (!wanted || !list || !list.length) return null;
    if (!byName || byLen !== list.length) {
      byName = {};
      byLen = list.length;
      list.forEach(function (artist) {
        byName[norm(artist[0])] = artist;
      });
    }
    return byName[norm(wanted)] || null;
  }

  // an artist is a row of FM_ARTISTS: 0 name, 1 genres, 4 Spotify id, 5 other links
  function linked(artist, platform) {
    if (platform === "Spotify")
      return artist[4] ? "https://open.spotify.com/artist/" + artist[4] : "";
    return (artist[5] && typeof artist[5] === "object" && artist[5][platform]) || "";
  }

  function input(type, max, hint) {
    var box = el("input", "sub-f");
    box.type = type;
    box.maxLength = max;
    box.placeholder = hint || "";
    box.autocomplete = "off";
    box.setAttribute("data-lpignore", "true");
    box.setAttribute("data-1p-ignore", "");
    box.setAttribute("data-bwignore", "");
    box.setAttribute("data-form-type", "other");
    box.setAttribute("data-protonpass-ignore", "true");
    return box;
  }

  function open(adopt, ask) {
    if (popup) return;
    popPrev = document.activeElement;
    popup = el("div", "reqpop subpop");
    var card = el("div", "reqpop-card mx-prof");
    card.setAttribute("open", "");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "subT");
    card.tabIndex = -1;

    var scroll = el("div", "sub-scroll");
    var title = el("h3", "sub-title");
    title.id = "subT";
    title.appendChild(el("span", "grad", T("js.sub.title", "Request")));

    var msg = el("div", "reqnote reqmsg sub-msg");
    msg.setAttribute("role", "status");
    msg.setAttribute("aria-live", "polite");
    msg.hidden = true;
    scroll.appendChild(msg);

    /* ---- Picture ---- */

    var siteInputs = {};
    var siteButtons = {};
    var artist = null;
    var top = el("div", "mx-prof-top");
    var picBox = el("div", "mx-prof-pic sub-pic");
    var main = el("div", "mx-prof-main");
    picBox.setAttribute("role", "button");
    picBox.tabIndex = 0;
    picBox.setAttribute("aria-label", T("js.sub.pic.find", "Find a picture from your links"));
    var picImg = el("img");
    var bg = el("div", "mx-prof-bg");
    var bgImg = new Image();
    var picSeq = 0;
    var picBlank;
    picImg.alt = "";
    picImg.hidden = true;
    picImg.draggable = false;
    bgImg.alt = "";
    bg.setAttribute("aria-hidden", "true");
    bg.appendChild(bgImg);
    bg.appendChild(el("i"));
    card.insertBefore(bg, card.firstChild);
    picBox.innerHTML = AVATAR;
    picBlank = picBox.firstChild;
    picBox.appendChild(picImg);
    var picked = "";
    var candidates = [];
    var candAt = -1;
    var candKey = "";
    var finding = false;
    var findSeq = 0;

    function showPic(url) {
      picImg.hidden = !url;
      picBlank.style.display = url ? "none" : "";
      if (url) {
        picImg.src = url;
        bgImg.src = url;
      } else {
        picImg.removeAttribute("src");
        bgImg.removeAttribute("src");
      }
      bg.classList.toggle("on", !!url);
    }

    picImg.addEventListener("error", function () {
      showPic("");
      picked = "";
    });

    /* ---- Name and genres ---- */

    var namerow = el("div", "mx-prof-namerow");
    var name = input("text", 120, T("js.sub.name", "Artist name"));
    name.className = "sub-name";
    name.id = "subName";
    name.setAttribute("aria-label", T("js.sub.name", "Artist name"));
    namerow.appendChild(name);
    main.appendChild(namerow);
    blNote(name, namerow);
    var genres = input("text", 200);
    var chips = el("div", "sub-chips");
    var genreInput = input("text", 60, T("js.sub.genre.add", "+ Genre"));
    genreInput.className = "sub-chip-in";
    genreInput.size = 7;
    genreInput.id = "subGenres";
    genreInput.setAttribute("aria-label", T("js.sub.genres", "Genres (separate with commas)"));

    function genreList() {
      return genres.value
        .split(",")
        .map(function (genre) {
          return genre.trim();
        })
        .filter(Boolean);
    }

    function renderChips() {
      chips.textContent = "";
      genreList().forEach(function (genre, i) {
        var chip = el("button", "sub-chip", genre);
        chip.type = "button";
        chip.setAttribute("aria-label", genre + " \u00d7");
        chip.addEventListener("click", function () {
          var current = genreList();
          current.splice(i, 1);
          genres.value = current.join(", ");
          renderChips();
        });

        chips.appendChild(chip);
      });
      chips.appendChild(genreInput);
    }

    function addGenres() {
      var added = genreInput.value
        .split(",")
        .map(function (genre) {
          return genre.trim();
        })
        .filter(Boolean);

      var current = genreList();
      genreInput.value = "";
      added.forEach(function (genre) {
        if (
          !current.some(function (existing) {
            return existing.toLowerCase() === genre.toLowerCase();
          })
        ) {
          current.push(genre);
        }
      });

      genres.value = current.join(", ");
      renderChips();
    }

    genreInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === ",") {
        e.preventDefault();
        addGenres();
        genreInput.focus({ preventScroll: true });
      } else if (e.key === "Backspace" && !genreInput.value) {
        var current = genreList();
        if (current.length) {
          current.pop();
          genres.value = current.join(", ");
          renderChips();
          genreInput.focus({ preventScroll: true });
        }
      }
    });

    genreInput.addEventListener("blur", function () {
      if (genreInput.value.trim()) addGenres();
    });
    genreInput.addEventListener("input", function () {
      genreInput.size = Math.max(7, genreInput.value.length + 1);
    });
    renderChips();
    top.appendChild(picBox);
    top.appendChild(main);
    scroll.appendChild(top);
    scroll.appendChild(chips);

    /* ---- Links ---- */

    // each pill opens its own text box in the strip below
    function pillButton(text) {
      var pill = el("a", "sub-pb", text);
      pill.href = "#";
      pill.setAttribute("role", "button");
      return pill;
    }

    function pillRow() {
      return el("div", "sub-row mx-menu mx-prof-links");
    }

    var rows = [];

    function bindRow(items, strip) {
      var active = null;

      function show(item) {
        if (item) {
          rows.forEach(function (closeRow) {
            if (closeRow !== close) closeRow();
          });
        }

        active = item;
        strip.hidden = !item;
        items.forEach(function (other) {
          other.n.hidden = other !== item;
          other.b.setAttribute("aria-pressed", other === item ? "true" : "false");
        });
        if (item) item.n.focus({ preventScroll: true });
      }

      function close() {
        if (active) show(null);
      }

      rows.push(close);
      items.forEach(function (item) {
        item.n.hidden = true;
        strip.appendChild(item.n);
        item.b.setAttribute("aria-pressed", "false");
        item.b.addEventListener("click", function (e) {
          e.preventDefault();
          show(active === item ? null : item);
        });
        item.b.addEventListener("keydown", function (e) {
          if (e.key === " ") {
            e.preventDefault();
            show(active === item ? null : item);
          }
        });
      });
    }

    var platformRow = pillRow();
    var platformStrip = el("div", "sub-strip");
    var platformItems = [];
    var linkInputs = {};
    var linkButtons = {};
    var linkValues = {};
    platformStrip.hidden = true;

    function knownLink(platform) {
      return artist ? linked(artist, platform) : "";
    }

    function linkUI() {
      PLATS.forEach(function (row) {
        var platform = row[0];
        var known = knownLink(platform);
        var typed = !!linkValues[platform].trim();
        linkButtons[platform].textContent = platform;
        linkButtons[platform].classList.toggle("typed", typed);
        linkButtons[platform].classList.toggle("empty", !known && !typed);
        linkButtons[platform].setAttribute(
          "aria-label",
          platform +
            (known ? ", already in the Artist Index" : "") +
            (typed ? ", new link added" : "")
        );

        linkInputs[platform].placeholder = known || row[1];
      });
    }

    PLATS.forEach(function (row) {
      var platform = row[0];
      var button = pillButton(platform);
      var box = input("text", 400, row[1]);
      button.setAttribute("data-p", platform);
      linkValues[platform] = "";
      box.className = "sub-f";
      box.setAttribute("aria-label", platform + (row[2] ? " username or link" : " link"));
      box.addEventListener("input", function () {
        linkValues[platform] = box.value;
        linkUI();
      });
      linkInputs[platform] = box;
      linkButtons[platform] = button;
      platformRow.appendChild(button);
      platformItems.push({ b: button, n: box });
    });

    bindRow(platformItems, platformStrip);
    main.appendChild(platformRow);
    main.appendChild(platformStrip);

    var socialRow = pillRow();
    var socialStrip = el("div", "sub-strip");
    var socialItems = [];
    socialStrip.hidden = true;
    var GLOBE =
      '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/></svg>';

    function shown(site) {
      return site === "Instagram" ? "Insta" : site;
    }

    function themed(path) {
      return (window.FURREST_ICONS && window.FURREST_ICONS[path]) || path;
    }

    SOCS.concat(WEB).forEach(function (row) {
      var button = pillButton();
      var box = input("text", row[0] === "Website" ? 400 : 300, row[0]);
      button.setAttribute("data-s", row[0]);
      if (row[0] === "Website") {
        button.innerHTML = GLOBE;
        box.setAttribute("aria-label", T("js.sub.web", "Website address (optional)"));
        box.id = "subWebsite";
      } else {
        var icon = new Image();
        icon.src = themed("assets/icons/social-" + row[0].toLowerCase() + ".png");
        icon.alt = "";
        icon.width = 18;
        icon.height = 16;
        icon.draggable = false;
        button.appendChild(icon);
        box.setAttribute("aria-label", row[0] + " handle or link");
      }

      button.appendChild(document.createTextNode(shown(row[0])));
      box.className = "sub-f";
      button.classList.add("empty");
      box.addEventListener("input", function () {
        var typed = !!box.value.trim();
        button.classList.toggle("typed", typed);
        button.classList.toggle("empty", !typed && !(artist && linked(artist, row[0])));
      });

      siteInputs[row[0]] = box;
      siteButtons[row[0]] = button;
      socialRow.appendChild(button);
      socialItems.push({ b: button, n: box });
    });

    bindRow(socialItems, socialStrip);
    main.insertBefore(socialStrip, platformStrip.nextSibling);
    main.appendChild(socialRow);

    /* ---- Finding a picture ---- */

    function picLinks() {
      var found = {};
      ["Bandcamp", "Spotify", "SoundCloud", "YouTube", "Apple Music", "Tidal", "Mixcloud"].forEach(
        function (platform) {
          var link = (linkValues[platform] || "").trim() || knownLink(platform);
          if (link) found[platform] = link;
        }
      );
      ["Bluesky", "Website"].forEach(function (site) {
        var link = siteInputs[site].value.trim() || (artist ? linked(artist, site) : "");
        if (link) found[site] = link;
      });
      return found;
    }

    function findPic() {
      if (finding) return;
      var sources = picLinks();
      var key = JSON.stringify(sources);
      if (!Object.keys(sources).length) {
        say(T("js.sub.pic.none", "Add a link first."));
        return picBox.focus && picBox.focus({ preventScroll: true });
      }

      if (key === candKey && candidates.length) {
        candAt = (candAt + 1) % candidates.length;
        picked = candidates[candAt];
        showPic(picked);
        return;
      }

      if (location.protocol === "file:" || !window.fetch)
        return say(T("js.sub.e.file", "Submissions only work on the live site."));
      var seq = ++findSeq;
      finding = true;
      say("");
      picBox.classList.add("mx-loading");
      fetch(new URL("api/picfind", document.baseURI).href, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ links: sources }),
      })
        .then(function (res) {
          return res
            .json()
            .catch(function () {
              return {};
            })
            .then(function (data) {
              return { ok: res.ok, d: data };
            });
        })
        .then(function (reply) {
          if (seq !== findSeq) return;

          var pictures =
            reply.ok && reply.d && Array.isArray(reply.d.pictures)
              ? reply.d.pictures
                  .map(function (picture) {
                    return picture && picture.url;
                  })
                  .filter(Boolean)
              : [];

          if (!pictures.length) {
            say(
              reply.ok
                ? T("js.sub.pic.empty", "No picture found.")
                : (reply.d && reply.d.error) ||
                    T("js.sub.pic.fail", "Couldn't look for a picture. Try again later.")
            );
            return;
          }

          candidates = pictures;
          candAt = 0;
          candKey = key;
          picked = pictures[0];
          showPic(picked);
        })
        .catch(function () {
          if (seq === findSeq)
            say(T("js.sub.pic.fail", "Couldn't look for a picture. Try again later."));
        })
        .then(function () {
          if (seq !== findSeq) return;
          finding = false;
          if (!picImg.hidden && picImg.getAttribute("src") && !picImg.complete) {
            var settled = function () {
              picImg.removeEventListener("load", settled);
              picImg.removeEventListener("error", settled);
              if (seq === findSeq) picBox.classList.remove("mx-loading");
            };
            picImg.addEventListener("load", settled);
            picImg.addEventListener("error", settled);
          } else {
            picBox.classList.remove("mx-loading");
          }
        });
    }

    picBox.addEventListener("click", findPic);
    picBox.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        findPic();
      }
    });

    /* ---- Songs ---- */

    var trackValues = [];
    var trackInputs = [];
    var trackLabels = [];
    var trackLogos = [];
    var currentSongs = [];
    var songsLoaded = false;
    var i;

    function plate(i, site) {
      var label = trackLabels[i];
      var small = trackLogos[i];
      if (site) label.setAttribute("data-p", site);
      else label.removeAttribute("data-p");
      small.textContent = "";
      small.className = "";
      if (site && SONG_LOGOS[site]) {
        var logo = new Image();
        logo.src = themed(SONG_LOGOS[site]);
        logo.alt = "";
        logo.width = 24;
        logo.height = 24;
        logo.draggable = false;
        logo.onerror = function () {
          if (logo.parentNode !== small) return;
          small.className = "mx-song-plat";
          small.textContent = site;
        };

        small.appendChild(logo);
      } else if (site) {
        small.className = "mx-song-plat";
        small.textContent = site;
      }
    }

    var prefilled = [];

    function songUrl(song) {
      if (!song) return "";
      if (!song.id) return song.u || "";
      var kind = song.t === "album" || song.t === "playlist" ? song.t : "track";
      return "https://open.spotify.com/" + kind + "/" + song.id;
    }

    function showExisting() {
      // the slots start with the current songs, and what is in them on sending is the whole list
      trackInputs.forEach(function (box, i) {
        var url = songUrl(currentSongs[i]);
        if (box.value === (prefilled[i] || "")) {
          box.value = url;
          trackValues[i] = url;
          prefilled[i] = url;
        }
        plate(i, siteOf(box.value.trim()));
      });
    }

    var songs = el("div", "mx-prof-songs sub-songs");

    function siteOf(text) {
      var url;
      if (!text) return "";
      try {
        url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : "https://" + text);
      } catch (_) {
        return "";
      }

      for (var i = 0; i < SONG_SITES.length; i++) {
        if (SONG_SITES[i][1].test(url.hostname)) return SONG_SITES[i][0];
      }
      return "";
    }

    for (i = 0; i < TRACK_SLOTS; i++) {
      (function (slot) {
        var label = el("label", "mx-prof-song sub-song");
        var title = el("span", "mx-song-t");
        var small = el("small");
        var box = input("url", 300, T("js.sub.hint.track", "Song/Album"));
        trackValues.push("");
        box.className = "sub-song-in";
        if (slot === 0) box.id = "subTrack";
        box.setAttribute(
          "aria-label",
          T("js.sub.tracks", "Song/Album (optional)") + " #" + (slot + 1)
        );
        box.addEventListener("input", function () {
          var site = siteOf(box.value.trim());
          trackValues[slot] = box.value;
          plate(slot, site);
        });

        trackLabels.push(label);
        trackLogos.push(small);
        trackInputs.push(box);
        title.appendChild(box);
        label.appendChild(title);
        label.appendChild(small);
        songs.appendChild(label);
      })(i);
    }

    linkUI();
    scroll.appendChild(songs);

    // honeypot
    var trap = el("div", "req-trap");
    trap.setAttribute("aria-hidden", "true");
    var trapLabel = el("label", null, "Leave this empty ");
    var trapInput = input("text", 100);
    trapInput.tabIndex = -1;
    trapLabel.appendChild(trapInput);
    trap.appendChild(trapLabel);
    scroll.appendChild(trap);

    /* ---- Buttons and sending ---- */

    var btns = el("div", "reqpop-btns sub-btns");
    var send = el("button", "btn btn-primary qbtn qbtn-lit", T("js.sub.send", "Send"));
    send.type = "button";
    var cancel = el("button", "btn btn-ghost qbtn qbtn-dark", T("js.sub.cancel", "Cancel"));
    cancel.type = "button";
    btns.appendChild(send);
    btns.appendChild(cancel);
    card.appendChild(scroll);
    var wrap = el("div", "sub-wrap");
    wrap.appendChild(title);
    wrap.appendChild(card);
    wrap.appendChild(btns);
    popup.appendChild(wrap);

    function sync() {
      var match = findArtist(name.value);
      if (match === artist) return;
      artist = match;
      var seq = ++picSeq;
      picked = "";
      candidates = [];
      candAt = -1;
      candKey = "";
      finding = false;
      findSeq++;
      picBox.classList.remove("mx-loading");
      showPic("");
      currentSongs = [];
      songsLoaded = false;
      showExisting();
      if (match && location.protocol !== "file:" && window.fetch) {
        fetch("/api/artist?name=" + encodeURIComponent(match[0]), { cache: "no-cache" })
          .then(function (res) {
            return res.ok ? res.json() : null;
          })
          .then(function (data) {
            if (seq !== picSeq || !data) return;
            currentSongs = Array.isArray(data.songs) ? data.songs : [];
            songsLoaded = true;
            showExisting();
            showPic(data.pic || (!data.sp || data.sp === match[4] ? data.img : "") || "");
          })
          .catch(function () {});
      }

      if (match) {
        genres.value = match[1] || "";
        genres.dataset.orig = match[1] || "";
        renderChips();
      } else if (genres.dataset.orig !== undefined) {
        if (genres.value === genres.dataset.orig) genres.value = "";
        delete genres.dataset.orig;
        renderChips();
      }

      linkUI();
      WEB.concat(SOCS).forEach(function (row) {
        var box = siteInputs[row[0]];
        var known = match ? linked(match, row[0]) : "";
        box.placeholder = known ? row[0] + " " + known : row[0];
        siteButtons[row[0]].lastChild.nodeValue = shown(row[0]);
        siteButtons[row[0]].classList.toggle("empty", !known && !box.value.trim());
      });
    }

    function say(text) {
      msg.textContent = text;
      msg.hidden = !text;
      if (text) msg.scrollIntoView({ block: "nearest" });
    }

    popup.addEventListener(
      "click",
      function (e) {
        if (!msg.hidden && e.target.closest && e.target.closest('a, button, [role="button"]'))
          say("");
      },
      true
    );

    popup.addEventListener("input", function () {
      if (!msg.hidden) say("");
    });

    // "live": your own artist, so the changes are on the card already (see account.js)
    function showSent(live) {
      scroll.innerHTML = "";
      wrap.classList.add("sub-sent");
      btns.parentNode.removeChild(btns);
      title.parentNode.removeChild(title);
      var check = el("div", "sub-check", "\u2713");
      check.setAttribute("aria-hidden", "true");
      scroll.appendChild(check);
      var heading = el("h3");
      heading.id = "subT";
      heading.setAttribute("role", "status");
      heading.appendChild(
        document.createTextNode(live ? "Changes " : T("js.sub.done.a", "Request "))
      );
      heading.appendChild(el("span", "grad", live ? "saved!" : T("js.sub.done.b", "sent!")));
      scroll.appendChild(heading);
      if (!live)
        scroll.appendChild(
          el(
            "p",
            "sub-intro",
            artist
              ? T(
                  "js.sub.done.edit",
                  "Thanks, if everything checks out the changes will show up on {name}'s card!",
                  { name: artist[0] }
                )
              : T(
                  "js.sub.done.new",
                  "Thanks, if everything checks out you'll be added to the index!"
                )
          )
        );

      var row = el("div", "reqpop-btns sub-btns");
      var ok = el("button", "btn btn-primary qbtn qbtn-lit", T("js.close", "Close"));
      ok.type = "button";
      ok.addEventListener("click", close);
      row.appendChild(ok);
      wrap.appendChild(row);
      ok.focus({ preventScroll: true });
    }

    function submit() {
      if (busy) return;
      sync();
      addGenres();
      var artistName = name.value.trim();
      var genreText = genres.value.trim();
      var genresChanged =
        !!artist &&
        !!genreText &&
        genreText
          .toUpperCase()
          .split(",")
          .map(function (genre) {
            return genre.trim();
          })
          .filter(Boolean)
          .sort()
          .join() !==
          String(artist[1] || "")
            .toUpperCase()
            .split(",")
            .map(function (genre) {
              return genre.trim();
            })
            .filter(Boolean)
            .sort()
            .join();

      var clearAll = !!artist && !genreText && !!String(artist[1] || "").trim();

      var links = {};
      var hasLink = false;
      if (clearAll) genresChanged = true;

      PLATS.concat(WEB, SOCS).forEach(function (row, i) {
        var box = siteInputs[row[0]];
        var value =
          i < PLATS.length ? linkValues[row[0]].trim() : box.disabled ? "" : box.value.trim();
        if (value) {
          links[row[0]] = value;
          if (i < PLATS.length || artist) hasLink = true;
        }
      });

      var tracks = trackValues
        .map(function (track) {
          return track.trim();
        })
        .filter(Boolean);

      var before = prefilled
        .map(function (track) {
          return String(track || "").trim();
        })
        .filter(Boolean);

      var songsChanged =
        !!artist &&
        songsLoaded &&
        (tracks.length !== before.length ||
          tracks.some(function (track, i) {
            return track !== before[i];
          }));
      var newSongs = songsChanged;

      // songs that never had a slot stay in the list
      if (songsChanged) {
        currentSongs.map(songUrl).forEach(function (url) {
          if (url && prefilled.indexOf(url) < 0 && tracks.indexOf(url) < 0) tracks.push(url);
        });
      }

      if (!artistName) {
        say(T("js.sub.e.name", "Please add your artist name."));
        return name.focus();
      }
      if (!artist && !genreText) {
        say(T("js.sub.e.genre", "Please add at least one genre."));
        return genreInput.focus();
      }

      if (!hasLink && !genresChanged && !(artist && (newSongs || picked))) {
        say(
          artist
            ? T("js.sub.e.link.edit", "Please add a link or change the genres.")
            : T("js.sub.e.link", "Please add at least one link to your music.")
        );
        return name.focus();
      }

      var left = wait();
      if (left > 0) {
        return say(
          T("js.sub.e.wait", "Please wait {n}s before sending another submission.", {
            n: Math.ceil(left / 1000),
          })
        );
      }

      if (location.protocol === "file:")
        return say(T("js.sub.e.file", "Submissions only work on the live site."));

      busy = true;
      send.disabled = true;
      send.textContent = T("js.sending", "Sending...");
      say("");
      fetch(endpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: artistName,
          genres: artist && !genresChanged ? "" : genreText,
          clearGenres: clearAll,
          links: links,
          tracks: artist && songsLoaded && !songsChanged ? [] : tracks,
          replaceTracks: songsChanged,
          pic: picked,
          note: "",
          website: trapInput.value,
        }),
      })
        .then(function (res) {
          return res
            .json()
            .catch(function () {
              return {};
            })
            .then(function (data) {
              if (res.ok && data.ok) {
                sentAt = Date.now();
                sent = artistName;
                // the loaded list gets the new row, so opening this again starts from it
                if (data.row && artist)
                  data.row.forEach(function (part, at) {
                    artist[at] = part;
                  });
                showSent(data.live);
              } else if (res.status === 409 && !artist) {
                sent = artistName;
                say(data.error);
              } else {
                say(
                  data.error ||
                    T("js.sub.e.later", "Couldn't send your submission. Try again later.")
                );
              }
            });
        })
        .catch(function () {
          say(
            T("js.sub.e.net", "Couldn't send your submission. Check your connection and try again.")
          );
        })
        .then(function () {
          busy = false;
          send.disabled = false;
          send.textContent = T("js.sub.send", "Send");
        });
    }

    send.addEventListener("click", submit);
    cancel.addEventListener("click", close);
    name.addEventListener("input", sync);
    name.addEventListener("change", sync);
    popup.addEventListener("mousedown", function (e) {
      if (e.target === popup) close();
    });
    document.body.appendChild(popup);
    if (window.__layer && ask) done = window.__layer(hide);
    else if (window.__layer) {
      var paths = urls();
      done = window.__layer(hide, { base: paths.base, open: paths.open, adopt: adopt === true });
    }
    document.addEventListener("keydown", onKey, true);
    void popup.offsetWidth; // so the fade-in runs
    popup.classList.add("in");
    if (ask) {
      name.value = ask;
      sync();
    }
    name.focus({ preventScroll: true });

    // Only the music page has the artist list already. Without it the form can't tell
    // that an artist exists, so fetch it and look again.
    if (!window.FM_ARTISTS && window.__loadArtists) {
      var form = popup;
      window.__loadArtists(function () {
        if (popup === form && name.value) sync();
      }, true);
    }
  }

  window.addEventListener("popstate", function () {
    if (after) close();
  });
  btn.addEventListener("click", function () {
    open(false);
  });
  ["popstate", "hashchange"].forEach(function (type) {
    window.addEventListener(type, function () {
      if (REQ_RE.test(location.pathname) && !popup) open(true);
    });
  });
  window.__changeArtist = function (name) {
    open(false, name);
  };
  if (REQ_RE.test(location.pathname)) {
    if (document.readyState === "complete") {
      setTimeout(function () {
        open(false);
      }, 0);
    } else {
      window.addEventListener("load", function () {
        setTimeout(function () {
          open(false);
        }, 0);
      });
    }
  }
})();
