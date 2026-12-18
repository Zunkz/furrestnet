// "Submit your music" on the Music Index page: a form in a pop-up. It posts to /api/submit, and the entry
// waits in the approval queue in the admin panel (see src/submissions.js).
// If the name typed in is an artist that is already in the index, the form switches to "add missing links":
// genres are hidden and platforms that already have a link are marked (they can still be filled in, to send a different link).
// Clicking the picture on the card looks for the artist's picture on the sites they gave links for (POST /api/picfind, see src/picfind.js);
// each further click shows the next one found. The picture on show goes in with the request.
(function () {
  var btn = document.getElementById("mxSubmit");
  if (!btn) return;
  var PLATS = [
      ["Bandcamp", T("js.sub.hint.user", "Username or link"), 1],
      ["Spotify", T("js.sub.hint.artist", "Artist link")],
      ["SoundCloud", T("js.sub.hint.user", "Username or link"), 1],
      ["YouTube", T("js.sub.hint.handle", "@handle or link"), 1],
      ["Apple Music", T("js.sub.hint.artist", "Artist link")],
      ["Tidal", T("js.sub.hint.artist", "Artist link")],
      ["Mixcloud", T("js.sub.hint.user", "Username or link"), 1]
    ],
    // the artist's own website: sits after the music platforms (it isn't one, so it doesn't count as a link to their music)
    WEB = [["Website", T("js.sub.hint.web", "yoursite.com")]],
    SOCS = [
      ["Bluesky", T("js.sub.hint.bsky", "name.bsky.social or link")],
      ["Twitter", T("js.sub.hint.handle", "@handle or link")],
      ["Instagram", T("js.sub.hint.handle", "@handle or link")]
    ],
    // recent tracks: four slots sharing one box; the button on the box switches slots and each slot keeps its own link
    TRACK_SLOTS = 4,
    // the sites a recent track can come from (same list as the songs on the artist's card), and the logos the card shows for them
    SONG_SITES = [["Spotify", /(^|\.)spotify\.com$/i], ["YouTube", /(^|\.)(youtube\.com|youtu\.be)$/i], ["Bandcamp", /(^|\.)bandcamp\.com$/i], ["SoundCloud", /(^|\.)soundcloud\.com$/i], ["Apple Music", /^music\.apple\.com$/i], ["Tidal", /(^|\.)tidal\.com$/i], ["Mixcloud", /(^|\.)mixcloud\.com$/i]],
    SONG_LOGOS = { Spotify: "assets/icons/logo-spotify.png", YouTube: "assets/icons/logo-ytmusic.png", Bandcamp: "assets/icons/logo-bandcamp.png", SoundCloud: "assets/icons/logo-soundcloud.png", Tidal: "assets/icons/logo-tidal.png", "Apple Music": "assets/icons/logo-apple-music.png" },
    AVATAR = '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#cbd5dc"/><path d="M50 18c-9 0-16 6-16 19 0 9 6 14 16 14s16-5 16-14c0-13-7-19-16-19z" fill="#677686"/><path d="M20 100c4-17 17-28 30-28s26 11 30 28z" fill="#677686"/></svg>',
    COOLDOWN = 30000,
    KEY = "furrest-sub-last",
    pop = null,
    popPrev = null,
    busy = false;


  // tells a blacklisted name so under the name box (GET /api/blacklist), small red text
  function blNote(input, anchor) {
    var note = document.createElement("div"), t = 0, seq = 0;
    note.className = "bl-note";
    note.setAttribute("role", "status");
    note.hidden = true;
    (anchor || input).insertAdjacentElement("afterend", note);
    function check() {
      var v = input.value.trim(), n = ++seq;
      if (!v) { note.hidden = true; return; }
      var u;
      try { u = new URL("api/blacklist", document.baseURI); } catch (_) { u = new URL("/api/blacklist", location.href); }
      u.searchParams.set("name", v);
      fetch(u.href, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
        if (n !== seq) return;
        note.textContent = "";
        note.hidden = !(d && d.blocked);
        if (!(d && d.blocked)) return;
        note.appendChild(document.createTextNode(d.reason ? T("js.blocked.reason", "Artist Blacklisted - Reason: ") : T("js.blocked", "Artist Blacklisted")));
        // links in the reason are clickable (http(s) and www. only)
        String(d.reason || "").split(/((?:https?:\/\/|www\.)[^\s<>"']+)/gi).forEach(function (part, k) {
          if (k % 2 === 0) { if (part) note.appendChild(document.createTextNode(part)); return; }
          var tail = (/[.,;:!?)\]}]+$/.exec(part) || [""])[0], url = part.slice(0, part.length - tail.length);
          var a = document.createElement("a");
          a.href = /^www\./i.test(url) ? "https://" + url : url;
          a.textContent = url;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          note.appendChild(a);
          if (tail) note.appendChild(document.createTextNode(tail));
        });
      }).catch(function () {});
    }
    input.addEventListener("input", function () { clearTimeout(t); t = setTimeout(check, 350); });
    return note;
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function endpoint() {
    try {
      return new URL("api/submit", document.baseURI).href;
    } catch (_) {
      return "/api/submit";
    }
  }
  function wait() {
    var last = 0;
    try {
      last = +localStorage.getItem(KEY) || 0;
    } catch (_) {}
    return Math.max(0, COOLDOWN - (Date.now() - last));
  }

  // other scripts pause their effects while a pop-up is open (see request-form.js)
  var prevOpen = window.__reqPopOpen;
  window.__reqPopOpen = function () {
    return !!pop || (typeof prevOpen === "function" && prevOpen());
  };

  // The form has its own shareable link: /music/index/request. It opens the Music Index with the form already open,
  // and the address bar shows that link while the form is open (and goes back to /music/index/ when it closes).
  var REQ_RE = /\/music\/index\/request\/?$/i;
  var done = null;
  function urls() {
    var tail = location.search + location.hash;
    return { base: new URL("music/index/", document.baseURI).pathname + tail, open: new URL("music/index/request/", document.baseURI).pathname + tail };
  }

  // close() is for the buttons, Escape and a click outside: it also takes the history entry away. hide() is what Back does.
  function close() {
    var d = done;
    done = null;
    hide();
    if (d) d();
  }
  function hide() {
    if (!pop) return;
    var p = pop;
    pop = null;
    document.removeEventListener("keydown", onKey, true);
    p.classList.remove("in");
    setTimeout(function () {
      if (p.parentNode) p.parentNode.removeChild(p);
    }, 200);
    try {
      if (popPrev && popPrev.focus) popPrev.focus({ preventScroll: true });
    } catch (_) {}
    popPrev = null;
  }
  function onKey(e) {
    if (!pop) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      var items = [].filter.call(pop.querySelectorAll("a[href],button:not([disabled]),input:not([tabindex='-1']),textarea"), function (x) { return x.offsetParent; }),
        first = items[0],
        last = items[items.length - 1];
      if (!pop.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && (document.activeElement === first || document.activeElement === pop.firstChild.firstChild)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  // The artist list is the one the Music Index shows (window.FM_ARTISTS). Looked up by name, ignoring case and extra spaces.
  var byName = null,
    byLen = -1;
  function norm(n) {
    return String(n || "").replace(/\s+/g, " ").trim().toLowerCase();
  }
  function findArtist(n) {
    var list = window.FM_ARTISTS;
    if (!n || !list || !list.length) return null;
    if (!byName || byLen !== list.length) {
      byName = {};
      byLen = list.length;
      list.forEach(function (r) {
        byName[norm(r[0])] = r;
      });
    }
    return byName[norm(n)] || null;
  }
  // the link this artist already has for the platform ("" if none)
  function linked(r, plat) {
    if (plat === "Spotify") return r[4] ? "https://open.spotify.com/artist/" + r[4] : "";
    return (r[5] && typeof r[5] === "object" && r[5][plat]) || "";
  }

  function field(wrap, label, node, id) {
    var l = el("label", "sub-l", label);
    l.setAttribute("for", id);
    node.id = id;
    wrap.appendChild(l);
    wrap.appendChild(node);
    return node;
  }
  function input(type, max, ph) {
    var i = el("input", "sub-f");
    i.type = type;
    i.maxLength = max;
    i.placeholder = ph || "";
    i.autocomplete = "off";
    i.setAttribute("data-lpignore", "true");
    i.setAttribute("data-1p-ignore", "");
    i.setAttribute("data-bwignore", "");
    i.setAttribute("data-form-type", "other");
    i.setAttribute("data-protonpass-ignore", "true");
    return i;
  }

  function open(adopt) {
    if (pop) return;
    popPrev = document.activeElement;
    pop = el("div", "reqpop subpop");
    // the card is the artist profile card (.mx-prof): same frame, picture, name plate, link buttons, genre tags and song plates; "open" keeps the profile styles from hiding it
    var card = el("div", "reqpop-card mx-prof");
    card.setAttribute("open", "");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "subT");
    card.tabIndex = -1;
    var scroll = el("div", "sub-scroll");
    // "Request" sits above the window and Send / Cancel below it, both outside the card
    var h = el("h3", "sub-title");
    h.id = "subT";
    h.appendChild(el("span", "grad", T("js.sub.title", "Request")));
    var msg = el("div", "reqnote reqmsg sub-msg");
    msg.setAttribute("role", "status");
    msg.setAttribute("aria-live", "polite");
    msg.hidden = true;
    scroll.appendChild(msg);

    // The form is drawn as the artist's card: picture, name plate, link buttons, genre tags, songs. Each part is clicked to fill it in.
    var links = {}, wraps = {}, cur = null; // links: social/website inputs; wraps: their buttons; cur: the existing artist the name matches, if any
    var top = el("div", "mx-prof-top"), pic = el("div", "mx-prof-pic sub-pic"), main = el("div", "mx-prof-main");
    pic.setAttribute("role", "button");
    pic.tabIndex = 0;
    pic.setAttribute("aria-label", T("js.sub.pic.find", "Find a picture from your links"));
    // the picture shows the same silhouette as the profile card; for an artist that is already listed it shows their picture, and the card gets the same blurred picture background as the artist profile card
    var pimg = el("img"), bg = el("div", "mx-prof-bg"), bgi = new Image(), picSeq = 0, psvg;
    pimg.alt = "";
    pimg.hidden = true;
    pimg.draggable = false;
    bgi.alt = "";
    bg.setAttribute("aria-hidden", "true");
    bg.appendChild(bgi);
    bg.appendChild(el("i"));
    card.insertBefore(bg, card.firstChild);
    pic.innerHTML = AVATAR;
    psvg = pic.firstChild;
    pic.appendChild(pimg);
    var picked = "", cands = [], candAt = -1, candKey = "", finding = false, findSeq = 0;
    function showPic(u) {
      pimg.hidden = !u;
      psvg.style.display = u ? "none" : "";
      if (u) { pimg.src = u; bgi.src = u; } else { pimg.removeAttribute("src"); bgi.removeAttribute("src"); }
      bg.classList.toggle("on", !!u);
    }
    pimg.addEventListener("error", function () { showPic(""); picked = ""; });
    // the name is typed straight into the name plate
    var namerow = el("div", "mx-prof-namerow");
    var name = input("text", 120, T("js.sub.name", "Artist name"));
    name.className = "sub-name";
    name.id = "subName";
    name.setAttribute("aria-label", T("js.sub.name", "Artist name"));
    namerow.appendChild(name);
    main.appendChild(namerow);
    // shown under the name plate (not above it) so the plate doesn't jump while the name is being typed
    blNote(name, namerow);
    // genres: tags on the card. The comma separated text lives in `genres` (hidden store); the tags are drawn from it.
    var genres = input("text", 200);
    var chips = el("div", "sub-chips"), gAdd = input("text", 60, T("js.sub.genre.add", "+ Genre"));
    gAdd.className = "sub-chip-in";
    gAdd.size = 7;
    gAdd.id = "subGenres";
    gAdd.setAttribute("aria-label", T("js.sub.genres", "Genres (separate with commas)"));
    function gList() { return genres.value.split(",").map(function (x) { return x.trim(); }).filter(Boolean); }
    function renderChips() {
      chips.textContent = "";
      gList().forEach(function (g, n) {
        var c = el("button", "sub-chip", g);
        c.type = "button";
        c.setAttribute("aria-label", g + " \u00d7");
        c.addEventListener("click", function () { var l = gList(); l.splice(n, 1); genres.value = l.join(", "); renderChips(); });
        chips.appendChild(c);
      });
      chips.appendChild(gAdd);
    }
    function gCommit() {
      var add = gAdd.value.split(",").map(function (x) { return x.trim(); }).filter(Boolean), l = gList();
      gAdd.value = "";
      add.forEach(function (g) { if (!l.some(function (x) { return x.toLowerCase() === g.toLowerCase(); })) l.push(g); });
      genres.value = l.join(", ");
      renderChips();
    }
    gAdd.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === ",") { e.preventDefault(); gCommit(); gAdd.focus({ preventScroll: true }); }
      else if (e.key === "Backspace" && !gAdd.value) { var l = gList(); if (l.length) { l.pop(); genres.value = l.join(", "); renderChips(); gAdd.focus({ preventScroll: true }); } }
    });
    gAdd.addEventListener("blur", function () { if (gAdd.value.trim()) gCommit(); });
    gAdd.addEventListener("input", function () { gAdd.size = Math.max(7, gAdd.value.length + 1); });
    renderChips();
    top.appendChild(pic);
    top.appendChild(main);
    scroll.appendChild(top);
    scroll.appendChild(chips);

    // The buttons are the same elements and classes as the link buttons on the artist profile card (.mx-menu.mx-prof-links a), so they look exactly like them
    function mkb(text) {
      var a = el("a", "sub-pb", text);
      a.href = "#";
      a.setAttribute("role", "button");
      return a;
    }
    function mkrow() { return el("div", "sub-row mx-menu mx-prof-links"); }
    // A row of buttons with one shared strip under it: a click on a button shows that button's box in the strip (a second click closes it).
    // `rows` holds every row's close function, so opening a box in one row closes the other row's box (both rows share the one spot under the music links)
    var rows = [];
    function bindRow(items, strip) {
      var active = null;
      function show(it) {
        if (it) rows.forEach(function (c) { if (c !== close) c(); });
        active = it;
        strip.hidden = !it;
        items.forEach(function (x) { x.n.hidden = x !== it; x.b.setAttribute("aria-pressed", x === it ? "true" : "false"); });
        if (it) it.n.focus({ preventScroll: true });
      }
      function close() { if (active) show(null); }
      rows.push(close);
      items.forEach(function (it) {
        it.n.hidden = true;
        strip.appendChild(it.n);
        it.b.setAttribute("aria-pressed", "false");
        it.b.addEventListener("click", function (e) { e.preventDefault(); show(active === it ? null : it); });
        it.b.addEventListener("keydown", function (e) { if (e.key === " ") { e.preventDefault(); show(active === it ? null : it); } });
      });
    }

    // music links: one button per platform; a link typed in now just turns the button to colour
    var plRow = mkrow(), plStrip = el("div", "sub-strip"), plItems = [], pin = {}, pbtn = {}, pvals = {};
    plStrip.hidden = true;
    function have(plat) { return cur ? linked(cur, plat) : ""; }
    function linkUI() {
      PLATS.forEach(function (p) {
        var q = p[0], h = have(q), t = !!pvals[q].trim();
        pbtn[q].textContent = q;
        pbtn[q].classList.toggle("typed", t);
        pbtn[q].classList.toggle("empty", !h && !t); // greyed out until the platform has a link
        pbtn[q].setAttribute("aria-label", q + (h ? ", already in the Music Index" : "") + (t ? ", new link added" : ""));
        pin[q].placeholder = h || p[1];
      });
    }
    PLATS.forEach(function (p) {
      var q = p[0], b = mkb(q), i = input("text", 400, p[1]);
      b.setAttribute("data-p", q);
      pvals[q] = "";
      i.className = "sub-f";
      i.setAttribute("aria-label", q + (p[2] ? " username or link" : " link"));
      i.addEventListener("input", function () { pvals[q] = i.value; linkUI(); });
      pin[q] = i;
      pbtn[q] = b;
      plRow.appendChild(b);
      plItems.push({ b: b, n: i });
    });
    bindRow(plItems, plStrip);
    main.appendChild(plRow);
    main.appendChild(plStrip);

    // social accounts and the website
    var scRow = mkrow(), scStrip = el("div", "sub-strip"), scItems = [];
    scStrip.hidden = true;
    var GLOBE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/></svg>';
    function shown(n) { return n === "Instagram" ? "Insta" : n; } // the label on the button; the platform stays "Instagram" everywhere else
    function themed(path) { return (window.FURREST_ICONS && window.FURREST_ICONS[path]) || path; }
    SOCS.concat(WEB).forEach(function (p) {
      var b = mkb(), i = input("text", p[0] === "Website" ? 400 : 300, p[0]);
      b.setAttribute("data-s", p[0]);
      if (p[0] === "Website") {
        b.innerHTML = GLOBE;
        i.setAttribute("aria-label", T("js.sub.web", "Website address (optional)"));
        i.id = "subWebsite";
      } else {
        var im = new Image();
        im.src = themed("assets/icons/social-" + p[0].toLowerCase() + ".png");
        im.alt = "";
        im.width = 18;
        im.height = 16;
        im.draggable = false;
        b.appendChild(im);
        i.setAttribute("aria-label", p[0] + " handle or link");
      }
      b.appendChild(document.createTextNode(shown(p[0])));
      i.className = "sub-f";
      // socials and website: grey until there is a link, typed in now or already in the index
      b.classList.add("empty");
      i.addEventListener("input", function () {
        var t = !!i.value.trim();
        b.classList.toggle("typed", t);
        b.classList.toggle("empty", !t && !(cur && linked(cur, p[0])));
      });
      links[p[0]] = i;
      wraps[p[0]] = b;
      scRow.appendChild(b);
      scItems.push({ b: b, n: i });
    });
    bindRow(scItems, scStrip);
    main.insertBefore(scStrip, plStrip.nextSibling);
    main.appendChild(scRow);

    // the links to look at: what is typed in the form, or else the ones the index already has for this artist
    function picLinks() {
      var out = {};
      ["Bandcamp", "Spotify", "SoundCloud", "YouTube", "Apple Music", "Tidal", "Mixcloud"].forEach(function (q) { var v = (pvals[q] || "").trim() || have(q); if (v) out[q] = v; });
      ["Bluesky", "Website"].forEach(function (q) { var v = links[q].value.trim() || (cur ? linked(cur, q) : ""); if (v) out[q] = v; });
      return out;
    }
    function findPic() {
      if (finding) return;
      var l = picLinks(), key = JSON.stringify(l);
      if (!Object.keys(l).length) return say(T("js.sub.pic.none", "Add a link first.")), (pic.focus && pic.focus({ preventScroll: true }));
      if (key === candKey && cands.length) { // same links as the last search: the next picture found
        candAt = (candAt + 1) % cands.length;
        picked = cands[candAt];
        showPic(picked);
        return;
      }
      if (location.protocol === "file:" || !window.fetch) return say(T("js.sub.e.file", "Submissions only work on the live site."));
      var sq = ++findSeq;
      finding = true;
      say("");
      pic.classList.add("mx-loading");
      fetch(new URL("api/picfind", document.baseURI).href, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ links: l }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (x) {
          if (sq !== findSeq) return;
          var ps = x.ok && x.d && Array.isArray(x.d.pictures) ? x.d.pictures.map(function (p) { return p && p.url; }).filter(Boolean) : [];
          if (!ps.length) { say(x.ok ? T("js.sub.pic.empty", "No picture found.") : (x.d && x.d.error) || T("js.sub.pic.fail", "Couldn't look for a picture. Try again later.")); return; }
          cands = ps; candAt = 0; candKey = key; picked = ps[0];
          showPic(picked);
        })
        .catch(function () { if (sq === findSeq) say(T("js.sub.pic.fail", "Couldn't look for a picture. Try again later.")); })
        .then(function () { finding = false; pic.classList.remove("mx-loading"); });
    }
    pic.addEventListener("click", findPic);
    pic.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); findPic(); } });

    // recent tracks: four song plates like the songs on the artist's card; a plate takes the colour and logo of the site its link is from
    var tvals = [], tins = [], tlabs = [], tsms = [], exist = [], i;
    function plate(n, s) {
      var lab = tlabs[n], sm = tsms[n];
      if (s) lab.setAttribute("data-p", s); else lab.removeAttribute("data-p");
      sm.textContent = "";
      sm.className = "";
      if (s && SONG_LOGOS[s]) {
        var lg = new Image();
        lg.src = themed(SONG_LOGOS[s]);
        lg.alt = "";
        lg.width = 24;
        lg.height = 24;
        lg.draggable = false;
        sm.appendChild(lg);
      } else if (s) { sm.className = "mx-song-plat"; sm.textContent = s; }
    }
    // the songs the index already has for this artist show in the plates (grey, replaced by typing a link in)
    function showExisting() {
      tins.forEach(function (t, n) {
        var x = exist[n];
        t.placeholder = x && x.n ? x.n : T("js.sub.hint.track", "Recent track");
        if (!tvals[n].trim()) plate(n, x ? (x.id ? "Spotify" : x.p || "") : "");
      });
    }
    var songs = el("div", "mx-prof-songs sub-songs");
    function siteOf(v) {
      var u;
      if (!v) return "";
      try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : "https://" + v); } catch (_) { return ""; }
      for (var k = 0; k < SONG_SITES.length; k++) if (SONG_SITES[k][1].test(u.hostname)) return SONG_SITES[k][0];
      return "";
    }
    for (i = 0; i < TRACK_SLOTS; i++) {
      (function (n) {
        var lab = el("label", "mx-prof-song sub-song"), tw = el("span", "mx-song-t"), sm = el("small"), t = input("url", 300, T("js.sub.hint.track", "Recent track"));
        tvals.push("");
        t.className = "sub-song-in";
        if (n === 0) t.id = "subTrack";
        t.setAttribute("aria-label", T("js.sub.tracks", "Recent tracks (optional)") + " #" + (n + 1));
        t.addEventListener("input", function () {
          var s = siteOf(t.value.trim());
          tvals[n] = t.value;
          if (!s && !t.value.trim() && exist[n]) s = exist[n].id ? "Spotify" : exist[n].p || "";
          plate(n, s);
        });
        tlabs.push(lab);
        tsms.push(sm);
        tins.push(t);
        tw.appendChild(t);
        lab.appendChild(tw);
        lab.appendChild(sm);
        songs.appendChild(lab);
      })(i);
    }
    linkUI();
    scroll.appendChild(songs);
    var trap = el("div", "req-trap");
    trap.setAttribute("aria-hidden", "true");
    var tl = el("label", null, "Leave this empty ");
    var ti = input("text", 100);
    ti.tabIndex = -1;
    tl.appendChild(ti);
    trap.appendChild(tl);
    scroll.appendChild(trap);

    var btns = el("div", "reqpop-btns sub-btns");
    var send = el("button", "btn btn-primary qbtn qbtn-lit", T("js.sub.send", "Send"));
    send.type = "button";
    var cancel = el("button", "btn btn-ghost qbtn qbtn-dark", T("js.sub.cancel", "Cancel"));
    cancel.type = "button";
    btns.appendChild(send);
    btns.appendChild(cancel);
    card.appendChild(scroll);
    var wrap = el("div", "sub-wrap");
    wrap.appendChild(h);
    wrap.appendChild(card);
    wrap.appendChild(btns);
    pop.appendChild(wrap);

    // Match the typed name against the index and switch between "new artist" and "add missing links".
    function sync() {
      var r = findArtist(name.value);
      if (r === cur) return;
      cur = r;
      var sq = ++picSeq;
      picked = ""; cands = []; candAt = -1; candKey = ""; finding = false; findSeq++; pic.classList.remove("mx-loading");
      showPic("");
      exist = [];
      showExisting();
      if (r && location.protocol !== "file:" && window.fetch) {
        fetch("/api/artist?name=" + encodeURIComponent(r[0]), { cache: "no-cache" })
          .then(function (res) { return res.ok ? res.json() : null; })
          .then(function (d) {
            if (sq !== picSeq || !d) return;
            exist = Array.isArray(d.songs) ? d.songs : [];
            showExisting();
            // like the profile card: a Spotify picture only counts while the artist's Spotify ID is still the same one
            showPic(d.pic || (!d.sp || d.sp === r[4] ? d.img : "") || "");
          })
          .catch(function () {});
      }
      // an artist that is already listed shows its current genres, which can be corrected
      if (r) { genres.value = r[1] || ""; genres.dataset.orig = r[1] || ""; renderChips(); }
      else if (genres.dataset.orig !== undefined) { if (genres.value === genres.dataset.orig) genres.value = ""; delete genres.dataset.orig; renderChips(); }
      linkUI();
      WEB.concat(SOCS).forEach(function (p) {
        var i = links[p[0]],
          has = r ? linked(r, p[0]) : "";
        i.placeholder = has ? p[0] + " " + has : p[0]; // the platform, plus the link we have now
        wraps[p[0]].lastChild.nodeValue = shown(p[0]);
        wraps[p[0]].classList.toggle("empty", !has && !i.value.trim());
      });
    }

    function say(t) {
      msg.textContent = t;
      msg.hidden = !t;
      if (t) msg.scrollIntoView({ block: "nearest" });
    }
    // any button pressed in the form (platforms, picture, Send, Cancel...) clears the message first; if that press has something to say, it says it again right after
    pop.addEventListener("click", function (e) {
      if (!msg.hidden && e.target.closest && e.target.closest('a, button, [role="button"]')) say("");
    }, true);
    function showSent() {
      scroll.innerHTML = "";
      wrap.classList.add("sub-sent");
      btns.parentNode.removeChild(btns);
      h.parentNode.removeChild(h);
      var ck = el("div", "sub-check", "\u2713");
      ck.setAttribute("aria-hidden", "true");
      scroll.appendChild(ck);
      var t = el("h3");
      t.id = "subT";
      t.setAttribute("role", "status");
      t.appendChild(document.createTextNode(T("js.sub.done.a", "Request ")));
      t.appendChild(el("span", "grad", T("js.sub.done.b", "sent!")));
      scroll.appendChild(t);
      scroll.appendChild(el("p", "sub-intro", cur ? T("js.sub.done.edit", "Thanks! We will have a look, and if everything checks out the changes will show up on {name}'s card in the Music Index.", { name: cur[0] }) : T("js.sub.done.new", "Thanks! We will have a look, and if everything checks out you will show up in the Music Index.")));
      var b = el("div", "reqpop-btns sub-btns");
      var c = el("button", "btn btn-primary qbtn qbtn-lit", T("js.close", "Close"));
      c.type = "button";
      c.addEventListener("click", close);
      b.appendChild(c);
      wrap.appendChild(b);
      c.focus({ preventScroll: true });
    }
    function submit() {
      if (busy) return;
      sync();
      gCommit();
      var n = name.value.trim(),
        g = genres.value.trim(),
        gChanged = !!cur && !!g && g.toUpperCase().split(",").map(function (x) { return x.trim(); }).filter(Boolean).sort().join() !== String(cur[1] || "").toUpperCase().split(",").map(function (x) { return x.trim(); }).filter(Boolean).sort().join(),
        clearAll = !!cur && !g && !!String(cur[1] || "").trim(), // an artist that has genres, with every one taken off
        l = {},
        any = false,
        firstOpen = null;
      if (clearAll) gChanged = true;
      PLATS.concat(WEB, SOCS).forEach(function (p, n) {
        var i = links[p[0]],
          v = n < PLATS.length ? pvals[p[0]].trim() : i.disabled ? "" : i.value.trim();
        if (v) {
          l[p[0]] = v;
          // a new artist needs a link to their music; for an artist that is already listed, a website, Bluesky or Twitter link on its own is fine
          if (n < PLATS.length || cur) any = true;
        }
      });
      var tr = tvals.map(function (v) { return v.trim(); }).filter(Boolean), anyTr = tr.length > 0;
      if (!n) return say(T("js.sub.e.name", "Please add your artist name.")), name.focus();
      if (!cur && !g) return say(T("js.sub.e.genre", "Please add at least one genre.")), genres.focus();
      if (!any && !gChanged && !(cur && (anyTr || picked))) return say(cur ? T("js.sub.e.link.edit", "Please add a link or change the genres.") : T("js.sub.e.link", "Please add at least one link to your music.")), (firstOpen || name).focus();
      var w = wait();
      if (w > 0) return say(T("js.sub.e.wait", "Please wait {n}s before sending another submission.", { n: Math.ceil(w / 1000) }));
      if (location.protocol === "file:") return say(T("js.sub.e.file", "Submissions only work on the live site."));
      busy = true;
      send.disabled = true;
      send.textContent = T("js.sending", "Sending...");
      say("");
      fetch(endpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: n, genres: g, clearGenres: clearAll, links: l, tracks: tr, pic: picked, note: "", website: ti.value })
      })
        .then(function (r) {
          return r
            .json()
            .catch(function () {
              return {};
            })
            .then(function (d) {
              if (r.ok && d.ok) {
                try {
                  localStorage.setItem(KEY, String(Date.now()));
                } catch (_) {}
                showSent();
              } else say(d.error || T("js.sub.e.later", "Couldn't send your submission. Try again later."));
            });
        })
        .catch(function () {
          say(T("js.sub.e.net", "Couldn't send your submission. Check your connection and try again."));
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
    pop.addEventListener("mousedown", function (e) {
      if (e.target === pop) close();
    });
    document.body.appendChild(pop);
    if (window.__layer) { var u = urls(); done = window.__layer(hide, { base: u.base, open: u.open, adopt: adopt === true }); }
    document.addEventListener("keydown", onKey, true);
    void pop.offsetWidth;
    pop.classList.add("in");
    name.focus({ preventScroll: true });
  }
  btn.addEventListener("click", function () { open(false); });
  // Forward to the form's address opens it again
  window.addEventListener("popstate", function () { if (REQ_RE.test(location.pathname) && !pop) open(true); });
  if (REQ_RE.test(location.pathname)) {
    // opened from the shared link: wait until the page has loaded so the pop-up animates in over the Music Index
    if (document.readyState === "complete") setTimeout(function () { open(false); }, 0);
    else window.addEventListener("load", function () { setTimeout(function () { open(false); }, 0); });
  }
})();
