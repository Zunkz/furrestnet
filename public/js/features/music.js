(function () {
  var root = document.getElementById("music");
  if (!root) return;
  function themed(p) { return (window.FURREST_ICONS && window.FURREST_ICONS[p]) || p; }
  var me = document.currentScript && document.currentScript.src,
    vq = me && me.indexOf("?") > -1 ? me.slice(me.indexOf("?")) : "",
    started = false;
  // The Index sits under the Radio hero on the Radio page (/music), and /music/index/ is the same page scrolled down to it
  function onMusic() { var r = typeof __route === "function" ? __route() : ""; return r === "music" || r === "radio"; }
  var INDEX_PARAMS = ["q", "genre", "platform", "radio", "new", "match", "sort", "artist"];
  // true when the page was opened for the Index itself: /music/index/, /artist/<name> or a link with filters in it
  function wantedNow() {
    if (typeof __route === "function" && __route() === "music") return true;
    var sp = new URLSearchParams(location.search), hit = false;
    sp.forEach(function (v, k) { if (INDEX_PARAMS.indexOf(k.toLowerCase()) > -1) hit = true; });
    return hit;
  }
  var dataCbs = null, dataReal = false;
  // Loads the artist list once; callers that arrive while it is loading wait for the same request. A quiet call (a warm-up) shows nothing if it fails.
  function loadData(cb, quiet) {
    if (window.FM_ARTISTS) return cb();
    if (!quiet) dataReal = true;
    if (dataCbs) { dataCbs.push(cb); return; }
    dataCbs = [cb];
    var sc = document.createElement("script");
    sc.src = "js/data/artists.js" + vq;
    sc.onload = function () { var l = dataCbs; dataCbs = null; l.forEach(function (f) { f(); }); };
    sc.onerror = function () {
      dataCbs = null; sc.remove();
      if (!dataReal) return;
      var c = document.getElementById("mxCount"); if (c) c.textContent = T("js.mx.loadfail", "Could not load the artist list."); hideSkeleton(); started = false;
    };
    document.head.appendChild(sc);
  }
  // Fetches the artist list ahead of time (when the page is idle, or when the pointer reaches the spotlight name) so opening the spotlight artist doesn't wait on the download.
  function warm() {
    if (window.FM_ARTISTS || dataCbs || !onMusic() || (navigator.connection && (navigator.connection.saveData || /(^|-)[23]g$/.test(navigator.connection.effectiveType || "")))) return;
    loadData(function () {}, true);
  }
  ["pointerover", "focusin", "touchstart"].forEach(function (ev) {
    document.addEventListener(ev, function (e) { if (e.target.closest && e.target.closest("#spot .spa")) warm(); }, { passive: true, capture: true });
  });
  function idleWarm() { (window.requestIdleCallback || function (f) { setTimeout(f, 1500); })(warm, { timeout: 4000 }); }
  if (document.readyState === "complete") idleWarm(); else addEventListener("load", idleWarm, { once: true });
  function showSkeleton() {
    var g = document.getElementById("mxGrid");
    if (!g || g.querySelector(".mx-skel")) return;
    var h = "";
    for (var i = 0; i < 24; i++) h += '<div class="mx-skel" aria-hidden="true"><i class="mx-skel-t"></i><span class="mx-skel-g"><i></i><i></i></span></div>';
    g.setAttribute("aria-busy", "true"); g.innerHTML = h;
  }
  function hideSkeleton() {
    var g = document.getElementById("mxGrid");
    if (!g) return;
    [].forEach.call(g.querySelectorAll(".mx-skel"), function (e) { e.remove(); });
    g.removeAttribute("aria-busy");
  }
  var near = false, scrolled = false;
  // The spotlight artist on the Radio page: its name opens that artist's card right there (loading the artist list first if it hasn't yet), without leaving the page or moving to the Index.
  var pendingOpen = "";
  window.__openArtist = function (name) {
    if (window.__mxOpen) return window.__mxOpen(name);
    pendingOpen = name; check(); return true;
  };
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("#spot .spa");
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !onMusic()) return;
    var seg = (a.getAttribute("href") || "").split(/[?#]/)[0].split("/").filter(Boolean).pop() || "", name;
    try { name = decodeURIComponent(seg); } catch (_) { name = seg; }
    if (!name) return;
    e.preventDefault(); e.stopPropagation();
    window.__openArtist(name);
  }, true);
  function check() {
    if (started || !(pendingOpen || (onMusic() && (near || wantedNow())))) return;
    started = true;
    var c = document.getElementById("mxCount");
    if (c) c.textContent = T("js.mx.loading", "Loading artists…");
    showSkeleton();
    loadData(init);
  }
  function init() {
  var $ = function (id) { return document.getElementById(id); };
  var q = $("mxQ"), count = $("mxCount"), grid = $("mxGrid"), barwrap = $("mxBar"), fbtn = $("mxFbtn"), fnum = $("mxFnum"),
    panel = $("mxFilters"), gp = $("mxGenres"), pp = $("mxPlats") || document.createElement("div"), rp = $("mxRadio"), act = $("mxActive"), gs = $("mxGs"), none = $("mxNone"),
    done = $("mxDone");
  var PLATS = ["Bandcamp", "Spotify", "SoundCloud", "YouTube", "Apple Music", "Tidal", "Mixcloud"], MINGEN = 5;
  var FIND = [
    ["Spotify", "https://open.spotify.com/search/"],
    ["YouTube", "https://www.youtube.com/results?search_query="],
    ["Apple Music", "https://music.apple.com/us/search?term="],
    ["Tidal", "https://tidal.com/search?q="],
    ["SoundCloud", "https://soundcloud.com/search?q="],
    ["Bandcamp", "https://bandcamp.com/search?q="],
    ["Mixcloud", "https://www.mixcloud.com/search/?mixcloud_query="],
  ];
  var ICON_LINK = '<svg class="i-link" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.7-1.7"/></svg><svg class="i-ok" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var np = rp, NEW_DAYS = 14, tn = 0;
  function isNew(name) {
    var d = window.FM_NEW && window.FM_NEW[String(name).toLowerCase()], age = d ? (Date.now() - Date.parse(d + "T00:00:00Z")) / 864e5 : NaN;
    return age >= -2 && age <= NEW_DAYS;
  }
  var cards = [], tg = {}, tp = {}, tr = 0, allG = Object.create(null), frag = document.createDocumentFragment();
  function sortKey(n) { return String(n).replace(/^[^\p{L}\p{N}]+/u, "") || String(n); }
  var sorted = window.FM_ARTISTS.slice().sort(function (a, b) {
    return sortKey(a[0]).localeCompare(sortKey(b[0]), undefined, { sensitivity: "base" }) || String(a[0]).localeCompare(String(b[0]));
  });
  sorted.forEach(function (r) {
    var el = document.createElement("article"), h = document.createElement("h3"), gb = document.createElement("div");
    el.className = "mx-card"; gb.className = "mx-genres";
    h.textContent = r[0];
    el._new = isNew(r[0]);
    if (el._new) {
      tn++;
      var nb = document.createElement("span");
      nb.className = "mx-new"; nb.textContent = T("js.mx.new", "New"); nb.title = T("js.mx.new.title", "Added recently"); h.appendChild(nb);
    }
    var sh = document.createElement("button");
    sh.type = "button"; sh.className = "mx-share"; sh.title = T("js.mx.share", "Copy link to this artist"); sh.setAttribute("aria-label", T("js.mx.share.aria", "Copy link to {name}", { name: r[0] }));
    sh.innerHTML = ICON_LINK; h.appendChild(sh);
    el._g = r[1] ? r[1].split(",").map(function (x) { return x.trim(); }).filter(Boolean) : [];
    el._p = r[2] ? r[2].split(",").map(function (x) { return x.trim(); }).filter(function (x) { return PLATS.indexOf(x) > -1; }) : [];
    if (r[4] && el._p.indexOf("Spotify") < 0) el._p.push("Spotify");
    el._sp = r[4] && /^[A-Za-z0-9]{22}$/.test(r[4]) ? r[4] : "";
    el._l = {};
    el._h = Array.isArray(r[6]) ? r[6].filter(function (x) { return PLATS.indexOf(x) > -1 || x === "Bluesky" || x === "Twitter" || x === "Instagram" || x === "Website"; }) : [];
    if (r[5] && typeof r[5] === "object") PLATS.forEach(function (p) {
      var u = r[5][p];
      if (typeof u === "string" && /^https?:\/\//i.test(u)) { el._l[p] = u; if (el._p.indexOf(p) < 0) el._p.push(p); }
    });
    el._w = r[5] && typeof r[5].Website === "string" && /^https?:\/\/[^\s]+$/i.test(r[5].Website) ? r[5].Website : "";
    el._s = {};
    if (r[5] && typeof r[5] === "object") {
      if (typeof r[5].Bluesky === "string" && /^https:\/\/bsky\.app\/profile\/[^\s]+$/i.test(r[5].Bluesky)) el._s.Bluesky = r[5].Bluesky;
      if (typeof r[5].Twitter === "string" && /^https:\/\/(x|twitter)\.com\/[A-Za-z0-9_]{1,15}$/i.test(r[5].Twitter)) el._s.Twitter = r[5].Twitter;
      if (typeof r[5].Instagram === "string" && /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}$/i.test(r[5].Instagram)) el._s.Instagram = r[5].Instagram;
    }
    el._q = (r[0] + " " + r[1]).toLowerCase();
    el._u = (window.FM_UPDATED && window.FM_UPDATED[String(r[0]).toLowerCase()]) || (window.FM_NEW && window.FM_NEW[String(r[0]).toLowerCase()]) || "";
    el._n = r[0]; el._gc = el._g.length; el._pc = el._p.length;
    el._g.forEach(function (g) { var s = document.createElement("span"); s.textContent = g; gb.appendChild(s); tg[g] = (tg[g] || 0) + 1; allG[g.toLowerCase()] = g; });
    el._p.forEach(function (p) { tp[p] = (tp[p] || 0) + 1; });
    el.appendChild(h); el.appendChild(gb);
    el._r = !!r[3]; if (el._r) tr++;
    if (r[3]) {
      var st = document.createElement("button");
      st.type = "button"; st.className = "mx-star"; st.setAttribute("aria-label", T("js.mx.radio", "Furry Radio")); st.setAttribute("aria-haspopup", "true");
      st.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z" fill="currentColor"/></svg>';
      el.classList.add("mx-hasstar"); el.appendChild(st);
    }
    cards.push(el); frag.appendChild(el);
  });
  var empty = document.createElement("p");
  empty.className = "mx-empty"; empty.textContent = T("js.mx.empty", "No artists match your search."); empty.hidden = true;
  frag.appendChild(empty);
  hideSkeleton();
  grid.appendChild(frag);
  // The spotlighted artist's card (the Worker puts their name on the spotlight section) gets the pop-up's look:
  // their picture blurred behind the card, and picture-coloured genre tags.
  var spotCard = null;
  (function () {
    var sp = document.getElementById("spot"), want = sp ? (sp.getAttribute("data-artist") || "").toLowerCase() : "";
    if (!want || location.protocol === "file:" || !window.fetch) return;
    var c = cards.filter(function (x) { return x._n.toLowerCase() === want; })[0];
    if (!c) return;
    spotCard = c; c._pin = true; grid.insertBefore(c, grid.firstChild);
    var sb = document.createElement("span");
    sb.className = "mx-spotbadge"; sb.textContent = T("js.mx.spot", "Spotlight");
    var h3 = c.querySelector("h3"); h3.insertBefore(sb, h3.querySelector(".mx-share"));
    var url = "", bg = null;
    function paint() {
      if (!url || !c.clientWidth) return;
      var cr = c.getBoundingClientRect();
      [].forEach.call(c.querySelectorAll(".mx-genres > span, .mx-genres > .mx-more"), function (h) {
        if (h.hidden) return;
        var l = h.querySelector(":scope > .mx-ringl"), im;
        if (!l) {
          l = document.createElement("i"); l.className = "mx-ringl"; l.setAttribute("aria-hidden", "true");
          im = new Image(); im.alt = ""; im.referrerPolicy = "no-referrer"; im.decoding = "async"; im.draggable = false; im.src = url; l.appendChild(im);
          h.insertBefore(l, h.firstChild);
        }
        im = l.firstChild;
        var r = h.getBoundingClientRect();
        im.style.left = (cr.left + c.clientLeft - r.left) + "px"; im.style.top = (cr.top + c.clientTop - r.top) + "px";
        im.style.width = c.clientWidth + "px"; im.style.height = c.clientHeight + "px";
      });
    }
    // quiet=1: this lookup is not an artist "open" in the analytics
    fetch("/api/artist?name=" + encodeURIComponent(c._n) + "&quiet=1", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (p) {
      if (!p) return;
      var u = p.sp && p.sp !== c._sp ? p.pic : (p.pic || p.img);
      if (!u) return;
      var im = new Image(); im.alt = ""; im.referrerPolicy = "no-referrer"; im.decoding = "async"; im.draggable = false;
      im.onload = function () {
        url = u;
        bg = document.createElement("div"); bg.className = "mx-card-bg"; bg.setAttribute("aria-hidden", "true");
        bg.appendChild(im); bg.appendChild(document.createElement("i"));
        c.insertBefore(bg, c.firstChild); c.classList.add("mx-themed", "mx-ringed");
        void bg.offsetWidth; bg.classList.add("on");
        paint();
        if (window.ResizeObserver) new ResizeObserver(function () { requestAnimationFrame(paint); }).observe(c);
        // the tags are re-laid-out (and the +N button rebuilt) when the card changes size: paint again after that
        if (window.MutationObserver) new MutationObserver(function () { requestAnimationFrame(paint); }).observe(c.querySelector(".mx-genres"), { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
        addEventListener("resize", function () { requestAnimationFrame(paint); });
      };
      im.src = u;
    }, function () {});
  })();
  var genPop = document.createElement("dialog"), genList = document.createElement("div"), genT = 0,
    radPop = document.createElement("dialog");
  genPop.className = "mx-pop mx-genpop"; genPop.setAttribute("aria-label", T("js.mx.moregenres", "More genres"));
  genPop.appendChild(genList);
  radPop.className = "mx-pop mx-radpop"; radPop.setAttribute("aria-label", T("js.mx.radio", "Furry Radio")); radPop.innerHTML = "<span>" + TA("js.mx.radio", "Furry Radio") + "</span>";
  document.body.appendChild(genPop); document.body.appendChild(radPop);
  function closePops() { clearTimeout(genT); if (genPop.open) genPop.close(); if (radPop.open) radPop.close(); }
  function openAt(dlg, btn) {
    var r = btn.getBoundingClientRect();
    closePops();
    dlg.show();
    var w = dlg.offsetWidth, h = dlg.offsetHeight, m = 8, gap = 6;
    dlg.style.left = Math.max(m, Math.min(r.left, innerWidth - w - m)) + "px";
    dlg.style.top = (r.bottom + gap + h + m > innerHeight && r.top - gap - h > m ? r.top - gap - h : r.bottom + gap) + "px";
  }
  function fillMenu(card, into) {
    var name = card._n;
    into.innerHTML = "";
    FIND.filter(function (p) { return card._h.indexOf(p[0]) < 0; }).forEach(function (p) {
      var a = document.createElement("a");
      a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = p[0];
      a.setAttribute("data-p", p[0]); a.setAttribute("data-artist", name);
      if (p[0] === "Spotify" && card._sp) {
        a.href = "https://open.spotify.com/artist/" + card._sp;
        a.className = "mx-direct";
        a.setAttribute("aria-label", T("js.mx.open.spotify", "Open {name} on Spotify", { name: name }));
      } else if (card._l[p[0]]) {
        a.href = p[0] === "YouTube" ? ytmUrl(card._l[p[0]]) : card._l[p[0]];
        a.className = "mx-direct";
        a.setAttribute("data-p", p[0]);
        a.setAttribute("aria-label", T("js.mx.open.other", "Open {name} on {platform}", { name: name, platform: p[0] }));
      } else a.href = p[1] + encodeURIComponent(name);
      into.appendChild(a);
    });
  }
  function openGenres(more) {
    clearTimeout(genT);
    if (genPop.open && genPop._for === more) return;
    var c = more.closest(".mx-card");
    genList.innerHTML = "";
    [].slice.call(c.querySelectorAll(".mx-genres > span[hidden]")).forEach(function (h) { var s = document.createElement("span"); s.textContent = h.textContent; genList.appendChild(s); });
    openAt(genPop, more); genPop._for = more;
  }
  function closeGenresSoon() { clearTimeout(genT); genT = setTimeout(function () { if (genPop.open) genPop.close(); }, 140); }
  genPop.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") clearTimeout(genT); });
  genPop.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") closeGenresSoon(); });
  grid.addEventListener("click", function (e) {
    var more = e.target.closest(".mx-more"), star = e.target.closest(".mx-star"), share = e.target.closest(".mx-share");
    if (share) {
      var sc = share.closest(".mx-card");
      copyLink(artistUrl(sc._n), share, T("js.mx.copied", "Link to {name} copied", { name: sc._n }));
    } else if (star) {
      openAt(radPop, star); e.stopPropagation();
    } else if (more) {
      if (genPop.open && genPop._for === more) { if (e.pointerType !== "mouse") closePops(); }
      else openGenres(more);
      e.stopPropagation();
    } else {
      var cc = e.target.closest(".mx-card");
      if (cc && !e.target.closest("a, button") && !String(getSelection() || "")) { closePops(); openProfile(cc); }
    }
  });
  grid.addEventListener("pointerover", function (e) {
    var mo = e.pointerType === "mouse" && e.target.closest(".mx-more");
    if (mo && !(e.relatedTarget && mo.contains(e.relatedTarget))) openGenres(mo);
    var star = e.pointerType === "mouse" && e.target.closest(".mx-star");
    if (star && !(e.relatedTarget && star.contains(e.relatedTarget))) openAt(radPop, star);
  });
  grid.addEventListener("pointerout", function (e) {
    var mo = e.pointerType === "mouse" && e.target.closest(".mx-more");
    if (mo && !(e.relatedTarget && (mo.contains(e.relatedTarget) || genPop.contains(e.relatedTarget)))) closeGenresSoon();
    var star = e.pointerType === "mouse" && e.target.closest(".mx-star");
    if (star && !(e.relatedTarget && star.contains(e.relatedTarget)) && radPop.open) radPop.close();
  });
  grid.addEventListener("focusin", function (e) { var star = e.target.closest && e.target.closest(".mx-star"); if (star) openAt(radPop, star); });
  grid.addEventListener("focusout", function (e) { if (e.target.closest && e.target.closest(".mx-star") && radPop.open) radPop.close(); });
  document.addEventListener("click", function (e) { if (!genPop.contains(e.target) && !radPop.contains(e.target)) closePops(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closePops(); });
  document.addEventListener("pointerdown", function (e) { if (!genPop.contains(e.target) && !radPop.contains(e.target) && !e.target.closest(".mx-more, .mx-star, .mx-share")) closePops(); });
  addEventListener("scroll", function (e) {
    var t = e.target;
    if (t && t.nodeType === 1 && (genPop.contains(t) || radPop.contains(t))) return;
    closePops();
  }, { passive: true, capture: true });
  addEventListener("wheel", function (e) { if (!genPop.contains(e.target)) closePops(); }, { passive: true });
  addEventListener("touchmove", function (e) { if (!genPop.contains(e.target)) closePops(); }, { passive: true });
  addEventListener("blur", closePops);
  addEventListener("hashchange", closePops);
  
  var prof = document.createElement("dialog"), profCard = null, profSeq = 0, profCache = {}, profAt = {};
  var AVATAR = '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#cbd5dc"/><path d="M50 18c-9 0-16 6-16 19 0 9 6 14 16 14s16-5 16-14c0-13-7-19-16-19z" fill="#677686"/><path d="M20 100c4-17 17-28 30-28s26 11 30 28z" fill="#677686"/></svg>';
  var ICON_GLOBE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.800-9S9.500 5.500 12 3z"/></svg>';
  prof.className = "mx-prof"; prof.setAttribute("aria-labelledby", "mxProfName");
  prof.innerHTML = '<button type="button" class="mx-prof-x" aria-label="' + TA("js.close", "Close") + '">×</button><div class="mx-prof-top"><div class="mx-prof-pic"></div><div class="mx-prof-main"><div class="mx-prof-namerow"><h2 id="mxProfName"></h2><button type="button" class="mx-share mx-prof-share" title="' + TA("js.mx.share", "Copy link to this artist") + '" aria-label="' + TA("js.mx.share", "Copy link to this artist") + '">' + ICON_LINK + '</button><a class="mx-web" target="_blank" rel="noopener noreferrer" data-p="Website" title="' + TA("js.mx.website", "Website") + '" hidden>' + ICON_GLOBE + '</a></div><div class="mx-menu mx-prof-links" role="group" aria-label="' + TA("js.mx.findon", "Find on") + '"></div><div class="mx-menu mx-prof-links mx-prof-socials" role="group" aria-label="' + TA("js.mx.social", "Social media") + '" hidden></div></div></div><div class="mx-genres"></div><div class="mx-prof-songs"></div>';
  var pBg = document.createElement("div"); pBg.className = "mx-prof-bg"; pBg.setAttribute("aria-hidden", "true"); prof.insertBefore(pBg, prof.firstChild);
  document.body.appendChild(prof);
  var pEvents = document.createElement("div"); pEvents.className = "mx-prof-songs mx-evs"; prof.insertBefore(pEvents, prof.querySelector(".mx-prof-songs"));
  (window.requestIdleCallback || setTimeout)(function () { if (window.__artistEvents) window.__artistEvents(""); }); // so the list is there when a card opens
  var pPic = prof.querySelector(".mx-prof-pic"), pName = prof.querySelector("h2"), pGen = prof.querySelector(".mx-genres"), pSongs = prof.querySelector(".mx-prof-songs:not(.mx-evs)"), pLinks = prof.querySelector(".mx-prof-links"), pSocials = prof.querySelector(".mx-prof-socials"), pShare = prof.querySelector(".mx-prof-share"), pWeb = prof.querySelector(".mx-web");
  function picBusy(on) { pPic.classList.toggle("mx-loading", !!on); pPic.setAttribute("aria-busy", on ? "true" : "false"); }
  function profBg(url) {
    var bg = new Image(); bg.alt = ""; bg.referrerPolicy = "no-referrer"; bg.decoding = "async"; bg.draggable = false; bg.src = url;
    var shade = document.createElement("i");
    pBg.innerHTML = ""; pBg.appendChild(bg); pBg.appendChild(shade); void pBg.offsetWidth; pBg.classList.add("on");
  }
  var ringUrl = "";
  // the picture behind the card covers all of a long card, not only the first screen of it
  function sizeBg() {
    pBg.style.height = "";
    if (prof.open && prof.scrollHeight > prof.clientHeight + 1) pBg.style.height = prof.scrollHeight + "px";
  }
  function paintRings() {
    sizeBg();
    var on = !!ringUrl && prof.open;
    prof.classList.toggle("mx-ringed", on);
    if (!on) { [].forEach.call(prof.querySelectorAll(".mx-ringl"), function (e) { e.remove(); }); return; }
    var pr = prof.getBoundingClientRect(), W = prof.clientWidth, H = prof.scrollHeight, sy = prof.scrollTop;
    [pPic, prof.querySelector(".mx-prof-namerow")].concat([].slice.call(pGen.children)).forEach(function (h) {
      if (!h) return;
      var l = h.querySelector(":scope > .mx-ringl"), im;
      if (!l) {
        l = document.createElement("i"); l.className = "mx-ringl"; l.setAttribute("aria-hidden", "true");
        im = new Image(); im.alt = ""; im.referrerPolicy = "no-referrer"; im.decoding = "async"; im.draggable = false; l.appendChild(im);
        h.insertBefore(l, h.firstChild);
      }
      im = l.firstChild;
      if (im.getAttribute("src") !== ringUrl) im.src = ringUrl;
      var r = h.getBoundingClientRect();
      im.style.left = (pr.left + prof.clientLeft - r.left) + "px"; im.style.top = (pr.top + prof.clientTop - sy - r.top) + "px";
      im.style.width = W + "px"; im.style.height = H + "px";
    });
  }
  var picTok = 0;
  function profPic(url) {
    var my = ++picTok;
    pPic.innerHTML = AVATAR;
    pBg.classList.remove("on"); pBg.innerHTML = ""; ringUrl = ""; paintRings();
    if (!url) { picBusy(false); return; }
    picBusy(true);
    var im = new Image();
    im.alt = ""; im.referrerPolicy = "no-referrer"; im.decoding = "async";
    im.onload = function () { if (my !== picTok) return; pPic.innerHTML = ""; pPic.appendChild(im); picBusy(false); profBg(url); ringUrl = url; paintRings(); };
    im.onerror = function () { if (my === picTok) picBusy(false); };
    im.src = url;
  }
  function measureSong(a) {
    var box = a.querySelector(".mx-song-t"), inn = box && box.firstChild; if (!inn) return;
    var over = Math.ceil(inn.scrollWidth - box.clientWidth);
    if (over > 1) { a.style.setProperty("--mx-shift", "-" + over + "px"); a.style.setProperty("--mx-dur", Math.max(1.4, over / 55).toFixed(2) + "s"); a.classList.add("mx-over"); }
    else { a.style.removeProperty("--mx-shift"); a.classList.remove("mx-over"); }
  }
  function polyPts(str) {
    var m = /polygon\((.*)\)\s*$/.exec(str || ""), out = [], d = 0, cur = "";
    if (!m) return out;
    for (var i = 0; i < m[1].length; i++) {
      var ch = m[1][i];
      if (ch === "(") d++; else if (ch === ")") d--;
      if (ch === "," && !d) { out.push(cur.trim()); cur = ""; } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  }
  function polyVal(expr, full) {
    var e = expr.replace(/calc/g, "").replace(/(-?[\d.]+)%/g, function (_, n) { return "(" + n + "*" + full + "/100)"; }).replace(/px/g, "");
    return /^[\d.\s+\-*\/()]+$/.test(e) ? Function("return " + e)() : 0;
  }
  function polyPair(pt, W, H) {
    var parts = [], d = 0, cur = "";
    for (var i = 0; i < pt.length; i++) {
      var ch = pt[i];
      if (ch === "(") d++; else if (ch === ")") d--;
      if (ch === " " && !d) { if (cur) parts.push(cur); cur = ""; } else cur += ch;
    }
    if (cur) parts.push(cur);
    return [polyVal(parts[0] || "0", W), polyVal(parts[1] || "0", H)];
  }
  function setSlants() {
    if (!prof.open) return;
    [].forEach.call(prof.querySelectorAll(".mx-prof-links a, .mx-prof-song, .mx-prof-namerow"), function (el) {
      var W = el.offsetWidth, H = el.offsetHeight, cs = getComputedStyle(el),
        pts = polyPts(cs.getPropertyValue("--q").trim() || cs.getPropertyValue("--pf-q").trim());
      if (!W || !H || pts.length < 2) return;
      var a = polyPair(pts[0], W, H), b = polyPair(pts[1], W, H);
      el.style.setProperty("--slant", (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI).toFixed(2) + "deg");
    });
  }
  function measureSongs() { [].forEach.call(pSongs.querySelectorAll(".mx-prof-song"), measureSong); setSlants(); }
  pSongs.addEventListener("mouseover", function (e) { var a = e.target.closest && e.target.closest(".mx-prof-song"); if (a && !a.contains(e.relatedTarget)) measureSong(a); });
  pSongs.addEventListener("focusin", function (e) { var a = e.target.closest && e.target.closest(".mx-prof-song"); if (a) measureSong(a); });
  var SONG_HOSTS = { YouTube: /(^|\.)(youtube\.com|youtu\.be)$/i, Bandcamp: /(^|\.)bandcamp\.com$/i, SoundCloud: /(^|\.)soundcloud\.com$/i, "Apple Music": /^music\.apple\.com$/i, Tidal: /(^|\.)tidal\.com$/i, Mixcloud: /(^|\.)mixcloud\.com$/i };
  var SONG_LOGOS = { Spotify: "assets/icons/logo-spotify.png", YouTube: "assets/icons/logo-ytmusic.png", Bandcamp: "assets/icons/logo-bandcamp.png", SoundCloud: "assets/icons/logo-soundcloud.png", Tidal: "assets/icons/logo-tidal.png", "Apple Music": "assets/icons/logo-apple-music.png" };
  function ytmUrl(href) {
    try {
      var u = new URL(href), h = u.hostname.replace(/^(www|m)\./i, "").toLowerCase(), id = "", m, l = u.searchParams.get("list");
      if (h === "youtu.be") id = u.pathname.split("/")[1] || "";
      else if (h === "youtube.com") {
        if (u.pathname === "/watch") id = u.searchParams.get("v") || "";
        else if ((m = u.pathname.match(/^\/(?:shorts|live)\/([\w-]{6,})/))) id = m[1];
        else if (u.pathname === "/playlist" && l) return "https://music.youtube.com/playlist?list=" + encodeURIComponent(l);
        else if ((m = u.pathname.match(/^\/channel\/(UC[\w-]{10,})/))) return "https://music.youtube.com/channel/" + m[1];
      }
      return id ? "https://music.youtube.com/watch?v=" + encodeURIComponent(id) + (l ? "&list=" + encodeURIComponent(l) : "") : href;
    } catch (_) { return href; }
  }
  function songKind(x, href) {
    if (x.t === "album") return "Album - ";
    if (x.t === "playlist") return "Playlist - ";
    try {
      var u = new URL(href), h = u.hostname.replace(/^(www|m|music|listen)\./i, "").toLowerCase(), path = u.pathname, list = u.searchParams.get("list") || "";
      if (h === "youtube.com") return path === "/playlist" ? (/^OLAK5uy/.test(list) ? "Album - " : "Playlist - ") : /^\/browse\/MPRE/.test(path) ? "Album - " : /^OLAK5uy/.test(list) && path === "/watch" ? "Album - " : "";
      if (h === "bandcamp.com" || /\.bandcamp\.com$/.test(h)) return /^\/album\//.test(path) ? "Album - " : "";
      if (h === "soundcloud.com") return /\/sets\//.test(path) ? "Playlist - " : "";
      if (h === "apple.com") return /^\/(?:[a-z]{2}\/)?album\//.test(path) ? (u.searchParams.get("i") ? "" : "Album - ") : /^\/(?:[a-z]{2}\/)?playlist\//.test(path) ? "Playlist - " : "";
      if (h === "tidal.com") return /^\/(?:browse\/)?album\/\d+\/?$/.test(path) ? "Album - " : /^\/(?:browse\/)?playlist\//.test(path) ? "Playlist - " : "";
    } catch (_) {}
    return "";
  }
  function songHref(x) {
    if (/^[A-Za-z0-9]{22}$/.test(x.id || "")) return ["Spotify", "https://open.spotify.com/" + (x.t === "album" || x.t === "playlist" ? x.t : "track") + "/" + x.id];
    try { var u = new URL(x.u); if (u.protocol === "https:" && !u.username && SONG_HOSTS[x.p] && SONG_HOSTS[x.p].test(u.hostname)) return [x.p, x.p === "YouTube" ? ytmUrl(u.href) : u.href]; } catch (_) {}
    return null;
  }
  // the artist's coming events, above the songs; nothing shows when there are none
  function profEvents(c, seq) {
    pEvents.innerHTML = "";
    if (!window.__artistEvents) return;
    window.__artistEvents(c._n).then(function (list) {
      if (seq !== profSeq || profCard !== c || !list.length) return;
      var h = document.createElement("h3"); h.textContent = "Upcoming events"; pEvents.appendChild(h);
      function add(ev) {
        var a = ev.row(pEvents);
        a.addEventListener("click", function (e) {
          if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || location.protocol === "file:") return;
          e.preventDefault();
          // closing takes its own step out of the history (router.js); the event opens after that, or it would be undone too
          if (history.state && history.state.layer) addEventListener("popstate", function () { setTimeout(ev.go); }, { once: true });
          else prof.addEventListener("close", function () { setTimeout(ev.go); }, { once: true });
          prof.close();
        });
        return a;
      }
      // three, and the rest on request
      var first = list.length > 4 ? 3 : 4;
      list.slice(0, first).forEach(add);
      if (list.length > first) {
        var more = document.createElement("button"); more.type = "button"; more.className = "mx-ev-more"; more.textContent = "Show all " + list.length;
        more.addEventListener("click", function () { more.remove(); list.slice(first).map(add)[0].focus({ preventScroll: true }); paintRings(); });
        pEvents.appendChild(more);
      }
      paintRings();
    });
  }
  function songsShell() {
    pSongs.setAttribute("aria-busy", "true");
    pSongs.innerHTML = '<h3 class="mx-prof-sk-h" aria-hidden="true"></h3>' + '<i class="mx-prof-sk" aria-hidden="true"></i>'.repeat(4);
  }
  function profSongs(p) {
    pSongs.removeAttribute("aria-busy");
    pSongs.innerHTML = "";
    if (!p || !p.songs || !p.songs.length) return;
    var h = document.createElement("h3");
    h.textContent = p.songs.every(function (x) { return x.t === "album"; }) ? T("js.mx.releases", "Latest releases") : T("js.mx.songs", "Top Songs");
    pSongs.appendChild(h);
    p.songs.slice(0, 6).forEach(function (x) {
      var h = songHref(x); if (!h) return;
      var a = document.createElement("a"), t = document.createElement("span"), ti = document.createElement("span"), sp = document.createElement("small");
      a.className = "mx-prof-song"; a.target = "_blank"; a.rel = "noopener noreferrer"; a.setAttribute("data-p", h[0]); a.setAttribute("data-artist", focusParam || "");
      a.href = h[1];
      if ((x.t === "playlist" || x.t === "album") && /^[A-Za-z0-9]{22}$/.test(x.id || "")) { a.setAttribute("data-pl", x.id); a.setAttribute("data-plt", x.t); a.setAttribute("data-pln", x.n); }
      a.setAttribute("aria-label", T("js.mx.open.spotify", "Open {name} on Spotify", { name: x.n }).replace("Spotify", h[0]));
      var kind = songKind(x, x.u || h[1]); a.title = kind + x.n; t.className = "mx-song-t"; ti.textContent = kind + x.n; t.appendChild(ti);
      if (SONG_LOGOS[h[0]]) { var lg = new Image(); lg.src = themed(SONG_LOGOS[h[0]]); lg.alt = ""; lg.width = 24; lg.height = 24; lg.draggable = false; lg.onerror = function () { sp.className = "mx-song-plat"; sp.textContent = h[0]; }; sp.appendChild(lg); }
      else { sp.className = "mx-song-plat"; sp.textContent = h[0]; }
      a.appendChild(t); a.appendChild(sp); pSongs.appendChild(a);
    });
    measureSongs();
  }
  var plBox = null, plTap = 0, plFor = null, plSeq = 0, plCache = {}, ARROW = '<svg class="rmenu-arrow" viewBox="96 96 1008 1008" aria-hidden="true"><path d="M120 480H648V288c0-20 23-31 39-19L1095 581c12 10 12 28 0 38L687 931c-16 12-39 1-39-19V720H120c-13 0-24-11-24-24V504c0-13 11-24 24-24Z" transform="rotate(-45 600 600)" style="fill:currentColor;stroke:none"/></svg>';
  function plItem(url, label, note) {
    var a = document.createElement("a"), l = document.createElement("span");
    a.className = "rmenu-item"; a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.setAttribute("role", "menuitem");
    l.className = "rmenu-label"; l.textContent = label; a.appendChild(l);
    if (note) { var n = document.createElement("span"); n.className = "rmenu-note"; n.textContent = note; a.appendChild(n); }
    a.insertAdjacentHTML("beforeend", ARROW);
    return a;
  }
  function plTheme(box) {
    var bg = document.createElement("div"), im = new Image(), shade = document.createElement("i");
    bg.className = "mx-prof-bg mx-pl-bg"; bg.setAttribute("aria-hidden", "true");
    im.alt = ""; im.referrerPolicy = "no-referrer"; im.decoding = "async"; im.draggable = false; im.src = ringUrl;
    bg.appendChild(im); bg.appendChild(shade); box.appendChild(bg);
    box.classList.add("mx-themed"); void bg.offsetWidth; bg.classList.add("on");
  }
  function plPlace() {
    if (!plBox || !plFor) return;
    var r = plFor.getBoundingClientRect(), list = plBox.firstChild;
    if (!r.width) return plClose();
    var vw = document.documentElement.clientWidth, vh = window.innerHeight, mob = vw <= 640, width = mob ? Math.min(vw - 32, 420) : Math.min(Math.max(r.width, 308), vw - 16);
    plBox.classList.toggle("mob", mob);
    plBox.style.width = width + "px";
    plBox.style.left = mob ? (vw - width) / 2 + "px" : Math.max(8, Math.min(r.left + (r.width - width) / 2, vw - width - 8)) + "px";
    list.style.maxHeight = "none";
    var below = vh - r.bottom - 16, above = r.top - 16, up = false;
    var rows = list.querySelectorAll(".rmenu-item, .mx-pl-sk"), cap = Infinity;
    if (rows.length > 4) cap = rows[3].getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop + rows[3].offsetHeight / 2;
    if (isFinite(cap)) list.style.maxHeight = cap + "px";
    up = !mob && plBox.offsetHeight > below - 16 && above > below;
    list.style.maxHeight = Math.min(cap, mob ? vh - 64 : Math.max(96, up ? above : below) - 16) + "px";
    plBox.classList.toggle("up", up);
    plBox.style.top = mob ? Math.max(16, (vh - plBox.offsetHeight) / 2) + "px" : up ? "auto" : r.bottom + 8 + "px";
    plBox.style.bottom = up ? vh - r.top + 8 + "px" : "auto"; // held by its lower edge: its height may still be changing
  }
  function plClose(refocus) {
    if (!plBox) return;
    var a = plFor;
    plBox.remove(); plBox = null; plFor = null; plSeq++;
    if (a) { a.removeAttribute("aria-expanded"); a.removeAttribute("aria-controls"); if (refocus) a.focus({ preventScroll: true }); }
  }
  function plRows(d, id, type) {
    var list = plBox.firstChild;
    list.removeAttribute("aria-busy"); list.innerHTML = "";
    var tr = d && Array.isArray(d.tracks) ? d.tracks : [];
    if (!tr.length) { var e = document.createElement("p"); e.className = "mx-pl-msg"; e.textContent = T("js.mx.pl.fail", type === "album" ? "Couldn't load this album." : "Couldn't load this playlist."); list.appendChild(e); }
    list.appendChild(plItem("https://open.spotify.com/" + type + "/" + id, T("js.mx.pl.open", "Open on Spotify"), ""));
    tr.forEach(function (t) { if (/^[A-Za-z0-9]{22}$/.test(t.id || "")) list.appendChild(plItem("https://open.spotify.com/track/" + t.id, t.n, t.by)); });
    plPlace();
  }
  function openPlaylist(id, name, from, focusFirst, type) {
    var same = plFor === from;
    plClose();
    if (same) return;
    type = type === "album" ? "album" : "playlist";
    var seq = ++plSeq, box = document.createElement("div"), list = document.createElement("div");
    box.className = "rmenu rmenu-pl"; box.id = "mxPlMenu"; box.setAttribute("role", "menu"); box.setAttribute("aria-label", name || "");
    list.className = "rmenu-list"; list.setAttribute("aria-busy", "true");
    for (var k = 0; k < 5; k++) { var sk = document.createElement("i"); sk.className = "mx-pl-sk"; sk.setAttribute("aria-hidden", "true"); list.appendChild(sk); }
    box.appendChild(list);
    prof.appendChild(box); // inside the pop-up (the pop-up blocks everything outside it), then lifted into the top layer so the card can't clip it
    try { box.setAttribute("popover", "manual"); box.showPopover(); } catch (_) { box.removeAttribute("popover"); }
    if (ringUrl) plTheme(box);
    plBox = box; plFor = from;
    var room = window.innerHeight - from.getBoundingClientRect().bottom - 16;
    if (room < 260 && from.getBoundingClientRect().top - 16 <= room && document.documentElement.clientWidth > 640) prof.scrollTop += 260 - room;
    from.setAttribute("aria-expanded", "true"); from.setAttribute("aria-controls", "mxPlMenu");
    plPlace();
    var done = function (d) {
      if (d && Array.isArray(d.tracks) && d.tracks.length) plCache[type + id] = d;
      if (seq !== plSeq || !plBox) return;
      plRows(d, id, type);
      if (focusFirst) { var f = plBox.querySelector("a"); if (f) f.focus({ preventScroll: true }); }
    };
    if (plCache[type + id]) done(plCache[type + id]);
    else if (location.protocol === "file:" || !window.fetch) done(null);
    else fetch("/api/playlist?id=" + id + (type === "album" ? "&type=album" : "")).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(done);
  }
  pSongs.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest(".mx-prof-song[data-pl]");
    if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openPlaylist(a.getAttribute("data-pl"), a.getAttribute("data-pln"), a, e.detail === 0, a.getAttribute("data-plt"));
  });
  document.addEventListener("pointerdown", function (e) {
    if (!plBox) return;
    var br = plBox.getBoundingClientRect(), onBackdrop = e.target === plBox && (e.clientX < br.left || e.clientX > br.right || e.clientY < br.top || e.clientY > br.bottom);
    if (onBackdrop || (!plBox.contains(e.target) && !(plFor && plFor.contains(e.target)))) {
      // on touch screens the tap that closes the list must not also press what is under it
      if (e.pointerType === "touch" || plBox.classList.contains("mob")) plTap = performance.now();
      plClose();
    }
  }, true);
  document.addEventListener("click", function (e) {
    if (plTap && performance.now() - plTap < 700) { e.preventDefault(); e.stopPropagation(); }
    plTap = 0;
  }, true);
  document.addEventListener("keydown", function (e) {
    if (!plBox) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); plClose(true); return; }
    if (e.key === "Tab") { plClose(); return; }
    var links = [].slice.call(plBox.querySelectorAll("a")), at = links.indexOf(document.activeElement);
    if (at < 0 && document.activeElement !== plFor) return;
    var to = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? links.length - 1 : null;
    if (to === null || !links.length) return;
    e.preventDefault();
    links[(to + links.length) % links.length].focus();
  }, true);
  prof.addEventListener("scroll", plPlace);
  addEventListener("resize", plPlace);
  addEventListener("hashchange", function () { plClose(); });
  prof.addEventListener("close", function () { plClose(); });
  function loadProfile(c) {
    var k = c._n.toLowerCase();
    if (profCache[k] && Date.now() - (profAt[k] || 0) < 60000) return Promise.resolve(profCache[k]);
    if (location.protocol === "file:" || !window.fetch) return Promise.resolve(null);
    return fetch("/api/artist?name=" + encodeURIComponent(c._n), { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (p) {
      if (p && !p.img && !p.pic && !(p.songs && p.songs.length)) p = null;
      if (p && p.sp && p.sp !== c._sp) p = { sp: p.sp, img: "", pic: p.pic, songs: p.songs };
      profCache[k] = p; profAt[k] = Date.now(); return p;
    }, function () { return null; });
  }
  function openProfile(c) {
    if (!/(?:^|\/)artist\/[^\/]+\/?$/i.test(location.pathname)) window.__mxHome = location.pathname;
    if (!c) return;
    var seq = ++profSeq; profCard = c;
    focusParam = c._n; cards.forEach(function (x) { x.classList.remove("mx-focus"); }); c.classList.add("mx-focus");
    pName.textContent = c._n;
    pGen.innerHTML = ""; c._g.forEach(function (g) { var s = document.createElement("span"); s.textContent = g; pGen.appendChild(s); });
    pGen.hidden = !c._g.length;
    fillMenu(c, pLinks);
        pSocials.innerHTML = "";
    [["Bluesky", themed("assets/icons/social-bluesky.png")], ["Twitter", themed("assets/icons/social-twitter.png")], ["Instagram", themed("assets/icons/social-instagram.png")]].forEach(function (x) {
      if (!c._s[x[0]] || c._h.indexOf(x[0]) > -1) return;
      var a = document.createElement("a"), im = new Image();
      a.href = c._s[x[0]]; a.target = "_blank"; a.rel = "noopener noreferrer"; a.setAttribute("data-s", x[0]);
      a.setAttribute("aria-label", T("js.mx.social.link", "{name} on {platform}", { name: c._n, platform: x[0] }));
      im.src = x[1]; im.alt = ""; im.width = 18; im.height = 16; im.draggable = false;
      a.appendChild(im); a.appendChild(document.createTextNode(x[0] === "Instagram" ? "Insta" : x[0])); pLinks.appendChild(a);
    });
    if (c._w && c._h.indexOf("Website") < 0) {
      pWeb.href = c._w; pWeb.setAttribute("data-artist", c._n);
      pWeb.setAttribute("aria-label", T("js.mx.web.aria", "{name}'s website", { name: c._n }));
      pWeb.hidden = false;
    } else { pWeb.removeAttribute("href"); pWeb.hidden = true; }
    pSocials.hidden = true; pLinks.hidden = !pLinks.children.length;
    pShare.setAttribute("aria-label", T("js.mx.share.aria", "Copy link to {name}", { name: c._n }));
    profPic(""); profSongs(null); profEvents(c, seq);
    if (location.protocol !== "file:" && window.fetch) songsShell();
    picBusy(location.protocol !== "file:" && !!window.fetch);
    if (!prof.open) { prof.showModal(); prof.setAttribute("tabindex", "-1"); prof.focus({ preventScroll: true }); setSlants(); }
    prof.scrollTop = 0; sizeBg();
    syncUrl();
    var settled = false;
    function settle(p) {
      if (settled || (seq !== profSeq && profCard !== c)) return;
      settled = true;
      try {
        if (!prof.open || !p) { picBusy(false); profSongs(null); sizeBg(); return; }
        profPic(p.pic || p.img); profSongs(p); paintRings();
      } catch (_) { picBusy(false); profSongs(null); }
    }
    loadProfile(c).then(settle, function () { settle(null); });
    setTimeout(function () { settle(null); }, 10000);
  }
  var tiltEls = [].slice.call(document.querySelectorAll("#mxBar .mx-fbtn, #mxBar .mx-count, #mxBar .mx-submit"));
  function setTilt(el) {
    var w = el.offsetWidth, h = el.offsetHeight, m = /polygon\(\s*([\d.]+)%?\s+([\d.]+)%?\s*,\s*([\d.]+)%?\s+([\d.]+)%?/.exec(getComputedStyle(el).getPropertyValue("--q"));
    if (!w || !h || !m) return;
    var a = Math.atan2((m[4] - m[2]) / 100 * h, (m[3] - m[1]) / 100 * w) * 180 / Math.PI;
    el.style.setProperty("--tilt", a.toFixed(2) + "deg");
  }
  if (window.ResizeObserver) { var tro = new ResizeObserver(function (es) { es.forEach(function (e) { setTilt(e.target); }); }); tiltEls.forEach(function (el) { tro.observe(el); }); }
  tiltEls.forEach(setTilt);
  var rand = $("mxRand");
  if (rand) rand.addEventListener("click", function () {
    var pool = cards.filter(function (c) { return !c.hidden && c !== profCard; });
    if (!pool.length) pool = cards.filter(function (c) { return c !== profCard; });
    if (!pool.length) return;
    closePops(); openProfile(pool[Math.floor(Math.random() * pool.length)]);
  });
  prof.addEventListener("close", function () {
    if (prof.open) return;
    ringUrl = ""; paintRings();
    var c = profCard; profCard = null; profSeq++; focusParam = ""; closePops();
    cards.forEach(function (x) { x.classList.remove("mx-focus"); });
    syncUrl(); quiet = false;
  });
  prof.addEventListener("click", function (e) {
    var pr = prof.getBoundingClientRect(), outside = e.clientX < pr.left || e.clientX > pr.right || e.clientY < pr.top || e.clientY > pr.bottom;
    if ((e.target === prof && outside) || e.target.closest(".mx-prof-x")) { prof.close(); return; }
    var sh = e.target.closest(".mx-prof-share");
    if (sh && profCard) copyLink(artistUrl(profCard._n), sh, T("js.mx.copied", "Link to {name} copied", { name: profCard._n }));
  });
  addEventListener("hashchange", function () { if (prof.open && !onMusic()) prof.close(); });
  addEventListener("resize", function () { if (prof.open) { measureSongs(); paintRings(); } });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (prof.open) measureSongs(); });
  var epoch = 0;
  // Fits each card's genre tags on one line (the rest go behind a "+N" button). Cards are done together, all the measuring then all the changing, so the page is laid out a few times instead of once per card.
  function fitCards(list) {
    // cards the browser is still skipping (content-visibility) would each need a layout of their own to be measured: bring them back together
    var skipped = list.filter(function (c) { return c.checkVisibility && !c.firstElementChild.checkVisibility({ contentVisibilityAuto: true }); });
    skipped.forEach(function (c) { c.style.contentVisibility = "visible"; });
    var info = list.map(function (c) {
      var box = c.querySelector(".mx-genres"), old = box.querySelector(".mx-more");
      if (old) old.remove();
      var tags = [].slice.call(box.children).filter(function (e) { return e.tagName === "SPAN"; });
      tags.forEach(function (s) { s.hidden = false; });
      return { box: box, tags: tags };
    }), todo = [];
    info.forEach(function (i) {
      if (i.tags.length < 2) return;
      i.top = i.tags[0].offsetTop;
      i.over = i.tags.filter(function (s) { return s.offsetTop > i.top + 2; }).length;
      if (i.over) { i.w = i.tags.map(function (s) { return s.offsetWidth; }); i.max = i.box.clientWidth; todo.push(i); }
    });
    // skips the counts that can't fit going by the widths (with some slack), so fewer tries need the page laid out again
    function skip(i, btnW) {
      for (var sum = 0, j = 0; j < i.k; j++) sum += i.w[j];
      while (i.k > 1 && sum + btnW - 6 > i.max) sum -= i.w[--i.k];
    }
    todo.forEach(function (i) {
      var btn = document.createElement("button");
      btn.type = "button"; btn.className = "mx-more"; i.box.appendChild(btn); i.btn = btn; i.k = i.tags.length - i.over; skip(i, 24);
    });
    while (todo.length) {
      todo.forEach(function (i) {
        for (var j = 0; j < i.tags.length; j++) i.tags[j].hidden = j >= i.k;
        i.btn.textContent = "+" + (i.tags.length - i.k); i.btn.setAttribute("aria-label", T("js.mx.showmore", "Show {n} more genres", { n: i.tags.length - i.k }));
      });
      todo = todo.filter(function (i) {
        if (i.k <= 1 || i.btn.offsetTop <= i.top + 2) return false;
        i.k--; skip(i, i.btn.offsetWidth); return true;
      });
    }
    skipped.forEach(function (c) { c.style.contentVisibility = ""; });
  }
  function fitCard(c) { fitCards([c]); }
  var io = "IntersectionObserver" in window && new IntersectionObserver(function (es) {
    var w = grid.clientWidth + ":" + epoch;
    var list = es.filter(function (e) { var c = e.target; return e.isIntersecting && !c.hidden && c._fw !== w; }).map(function (e) { return e.target; });
    if (!list.length) return;
    fitCards(list); list.forEach(function (c) { c._fw = w; io.unobserve(c); }); // fitted: nothing left to watch for until the width changes
  }, { rootMargin: "700px 0px" });
  function fitAll() {
    if (!grid.clientWidth) return;
    var w = grid.clientWidth + ":" + epoch;
    if (io) { io.disconnect(); cards.forEach(function (c) { if (!c.hidden && c._fw !== w) io.observe(c); }); return; }
    var list = cards.filter(function (c) { return !c.hidden && c._fw !== w; });
    fitCards(list); list.forEach(function (c) { c._fw = w; });
  }
  var rt; addEventListener("resize", function () { closePops(); clearTimeout(rt); rt = setTimeout(fitAll, 120); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { epoch++; fitAll(); });
  new MutationObserver(function () { if (root.classList.contains("on")) { fitAll(); stuck(); setTimeout(fitAll, 450); } }).observe(root, { attributes: true, attributeFilter: ["class"] });
  Object.keys(tg).forEach(function (g) { if (tg[g] < MINGEN) delete tg[g]; });
  function mk(box, tally, cls) {
    Object.keys(tally).sort(function (a, b) { return tally[b] - tally[a] || a.localeCompare(b); }).forEach(function (n) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "mx-gp " + cls; b.setAttribute("aria-pressed", "false"); b.dataset.n = n; b.dataset.k = cls;
      b.innerHTML = "<span></span><small>" + tally[n] + "</small>"; b.firstChild.textContent = n; box.appendChild(b);
    });
  }
  var ptally = {}; PLATS.forEach(function (p) { if (tp[p]) ptally[p] = tp[p]; });
  mk(pp, ptally, "plat"); mk(gp, tg, "gen");
  mk(rp, tr ? { "Furry Radio": tr } : {}, "radio");
  mk(np, tn ? { "New": tn } : {}, "new");
  if ($("mxSecR")) $("mxSecR").hidden = !(tr || tn);
  
  var SORTS = [["az", T("js.mx.sort.az", "Name A–Z")], ["za", T("js.mx.sort.za", "Name Z–A")], ["gen", T("js.mx.sort.gen", "Most genres")], ["genl", T("js.mx.sort.genl", "Fewest genres")], ["radio", T("js.mx.sort.radio", "Furry Radio first")], ["plat", T("js.mx.sort.plat", "Most platforms")], ["upd", T("js.mx.sort.upd", "Recently updated")]], sortBy = "az", sortBox = $("mxSort");
  function cmpName(a, b) { return sortKey(a._n).localeCompare(sortKey(b._n), undefined, { sensitivity: "base" }) || String(a._n).localeCompare(String(b._n)); }
  var CMP = {
    az: cmpName,
    za: function (a, b) { return cmpName(b, a); },
    gen: function (a, b) { return b._gc - a._gc || cmpName(a, b); },
    genl: function (a, b) { return a._gc - b._gc || cmpName(a, b); },
    radio: function (a, b) { return (b._r ? 1 : 0) - (a._r ? 1 : 0) || cmpName(a, b); },
    plat: function (a, b) { return b._pc - a._pc || cmpName(a, b); },
    upd: function (a, b) { return (a._u < b._u ? 1 : a._u > b._u ? -1 : 0) || cmpName(a, b); }
  };
  function applySort() {
    var f = document.createDocumentFragment();
    var list = cards.slice().sort(CMP[sortBy]);
    if (spotCard) {
      spotCard._pin = sortBy === "az" && unfiltered();
      if (spotCard._pin) list = [spotCard].concat(list.filter(function (x) { return x !== spotCard; }));
    }
    list.forEach(function (c) { f.appendChild(c); });
    grid.insertBefore(f, empty);
    epoch++; fitAll();
  }
  SORTS.forEach(function (s) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "mx-gp srt"; b.dataset.s = s[0]; b.textContent = s[1]; b.setAttribute("aria-pressed", s[0] === sortBy);
    sortBox.appendChild(b);
  });
  sortBox.addEventListener("click", function (e) {
    var b = e.target.closest("[data-s]");
    if (!b || b.dataset.s === sortBy) return;
    sortBy = b.dataset.s;
    [].forEach.call(sortBox.children, function (x) { x.setAttribute("aria-pressed", x === b); });
    applySort();
    syncUrl();
  });
  var selG = {}, selP = {}, selR = {}, selN = {}, mode = "any", t;
  function unfiltered() { return !q.value.trim() && !Object.keys(selG).length && !Object.keys(selP).length && !Object.keys(selR).length && !Object.keys(selN).length; }
  function passes(c) {
    var g = Object.keys(selG), p = Object.keys(selP), fn = mode === "all" ? "every" : "some";
    if (Object.keys(selR).length && !c._r) return false;
    if (Object.keys(selN).length && !c._new) return false;
    if (g.length && !g[fn](function (x) { return c._g.indexOf(x) > -1; })) return false;
    if (p.length && !p[fn](function (x) { return c._p.indexOf(x) > -1; })) return false;
    return true;
  }
  function run() {
    var terms = q.value.toLowerCase().split(/\s+/).filter(Boolean), n = 0, na = Object.keys(selG).length + Object.keys(selP).length + Object.keys(selR).length + Object.keys(selN).length;
    if (spotCard && spotCard._pin !== (sortBy === "az" && unfiltered())) applySort();
    cards.forEach(function (c) {
      var ok = terms.every(function (w) { return c._q.indexOf(w) > -1; }) && passes(c);
      c.hidden = !ok; if (ok) n++;
    });
    empty.hidden = n > 0;
    fitAll();
    count.textContent = terms.length || na ? T("js.mx.count.of", "{n} of {total}", { n: n, total: cards.length }) : T("js.mx.count.all", "{total} artists", { total: cards.length });
    fnum.textContent = na; fnum.hidden = !na;
    done.textContent = n === 1 ? T("js.mx.show.one", "Show {n} artist", { n: n }) : T("js.mx.show.many", "Show {n} artists", { n: n });
    act.innerHTML = ""; act.hidden = !na;
    [[selN, "new"], [selR, "radio"], [selG, "gen"], [selP, "plat"]].forEach(function (s) {
      Object.keys(s[0]).forEach(function (name) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "mx-ac"; b.dataset.n = name; b.dataset.k = s[1];
        b.setAttribute("aria-label", T("js.mx.removefilter", "Remove filter {name}", { name: name })); b.textContent = name; act.appendChild(b);
      });
    });
    syncUrl();
    window.dispatchEvent(new Event("resize"));
  }
  function toggle(name, kind, force) {
    var s = kind === "plat" ? selP : kind === "radio" ? selR : kind === "new" ? selN : selG, on = force === undefined ? !s[name] : force;
    if (on) s[name] = 1; else delete s[name];
    [].forEach.call((kind === "plat" ? pp : kind === "radio" ? rp : kind === "new" ? np : gp).children, function (b) { if (b.dataset.n === name) b.setAttribute("aria-pressed", !!on); });
    run();
  }
  
  var PC = matchMedia("(min-width: 821px) and (pointer: fine)");
  function sizePanel() {
    if (panel.hidden) return;
    var top = parseFloat(getComputedStyle(barwrap).top) || 0;
    // on PC the bar can sit lower than where it sticks: keep the panel's end (and its button) on screen
    if (PC.matches) top = Math.max(top, barwrap.getBoundingClientRect().top);
    panel.style.maxHeight = Math.max(160, Math.min(560, innerHeight - top - panel.offsetTop - 34)) + "px";
  }
  addEventListener("resize", sizePanel);
  addEventListener("scroll", function () { if (PC.matches) sizePanel(); }, { passive: true });
  panel.addEventListener("wheel", function (e) {
    if (e.ctrlKey) return;
    e.preventDefault();
    if (panel.scrollHeight <= panel.clientHeight + 1) return;
    var dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * panel.clientHeight : e.deltaY;
    panel.scrollTop += dy;
  }, { passive: false });
  var ty = 0;
  panel.addEventListener("touchstart", function (e) { ty = e.touches[0].clientY; }, { passive: true });
  panel.addEventListener("touchmove", function (e) {
    if (e.touches.length !== 1) return;
    var y = e.touches[0].clientY, d = y - ty, max = panel.scrollHeight - panel.clientHeight;
    ty = y;
    if (max <= 1 || (d > 0 && panel.scrollTop <= 0) || (d < 0 && panel.scrollTop >= max - 1)) { if (e.cancelable) e.preventDefault(); }
  }, { passive: false });
  var panelDone = null;
  function openPanel(o) {
    if (o && !panelDone && window.__layer) panelDone = window.__layer(function () { panelDone = null; openPanel(false); });
    else if (!o && panelDone) { var pd = panelDone; panelDone = null; pd(); }
    panel.hidden = !o; fbtn.setAttribute("aria-expanded", o); if (!o) lockPage(false); sizePanel(); window.dispatchEvent(new Event("resize")); if (o) showPanel(); }
  // on touch screens dragging the panel doesn't move the page, so bring all of it (and its button) on screen when it opens
  function showPanel() {
    if (!matchMedia("(max-width: 640px), (pointer: coarse)").matches) return;
    var over = panel.getBoundingClientRect().top + Math.min(parseFloat(panel.style.maxHeight), panel.scrollHeight + 6) + 12 - innerHeight, room = barwrap.getBoundingClientRect().top - (parseFloat(getComputedStyle(barwrap).top) || 0);
    if (over > 0 && room > 0) scrollBy({ top: Math.min(over, room), behavior: "instant" });
  }
  function lockPage(on) { document.documentElement.classList.toggle("mx-lock", !!on); }
  panel.addEventListener("mouseenter", function () { lockPage(true); });
  panel.addEventListener("mouseleave", function () { lockPage(false); });
  panel.addEventListener("touchstart", function () { lockPage(true); }, { passive: true });
  ["touchend", "touchcancel"].forEach(function (ev) { panel.addEventListener(ev, function () { lockPage(false); }, { passive: true }); });
  addEventListener("hashchange", function () { if (!panel.hidden) openPanel(false); });
  q.addEventListener("input", function () { clearTimeout(t); t = setTimeout(run, 80); });
  fbtn.addEventListener("click", function () { openPanel(panel.hidden); });
  done.addEventListener("click", function () {
    function go() { scrollTo({ top: Math.max(0, grid.getBoundingClientRect().top + pageYOffset - 150) }); }
    // closing the panel steps back in the history, and the browser then puts the old scroll position back: scroll again after that
    var at = performance.now();
    addEventListener("popstate", function () { if (performance.now() - at < 1000) setTimeout(go, 60); }, { once: true });
    openPanel(false); go();
  });
  function pick(e) { var b = e.target.closest("[data-n]"); if (b) toggle(b.dataset.n, b.dataset.k); }
  gp.addEventListener("click", pick); pp.addEventListener("click", pick); rp.addEventListener("click", pick); act.addEventListener("click", pick);
  $("mxClear").addEventListener("click", function () {
    Object.keys(selG).forEach(function (n) { toggle(n, "gen", false); });
    Object.keys(selP).forEach(function (n) { toggle(n, "plat", false); });
    Object.keys(selR).forEach(function (n) { toggle(n, "radio", false); });
    Object.keys(selN).forEach(function (n) { toggle(n, "new", false); });
  });
  [].forEach.call(panel.querySelectorAll(".mx-sg"), function (b) {
    b.addEventListener("click", function () {
      mode = b.dataset.m;
      [].forEach.call(panel.querySelectorAll(".mx-sg"), function (x) { var on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-pressed", on); });
      run();
    });
  });
  gs.addEventListener("input", function () {
    var w = gs.value.toLowerCase().trim(), shown = 0;
    [].forEach.call(panel.querySelectorAll(".mx-gp:not(.srt)"), function (b) { var m = !w || b.dataset.n.toLowerCase().indexOf(w) > -1; b.hidden = !m; if (m) shown++; });
    [$("mxSecR"), $("mxSecP"), $("mxSecG")].filter(Boolean).forEach(function (s) { s.hidden = !s.querySelector(".mx-gp:not([hidden])"); });
    none.hidden = shown > 0;
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) { openPanel(false); fbtn.focus(); } });
  document.addEventListener("click", function (e) { if (!panel.hidden && e.target.isConnected && !e.target.closest("#mxBar")) openPanel(false); });
  
  var PARAMS = ["q", "genre", "platform", "radio", "new", "match", "sort", "artist"], booting = true, quiet = false, focusParam = "", toastEl, toastT, toastH;
  function enc(list) { return list.map(encodeURIComponent).join(","); }
  function stateQuery() {
    var parts = [], text = q.value.trim().replace(/\s+/g, " "), g = Object.keys(selG), p = Object.keys(selP);
    if (focusParam) parts.push("artist=" + encodeURIComponent(focusParam));
    if (text) parts.push("q=" + encodeURIComponent(text));
    if (g.length) parts.push("genre=" + enc(g));
    if (p.length) parts.push("platform=" + enc(p));
    if (Object.keys(selR).length) parts.push("radio=1");
    if (Object.keys(selN).length) parts.push("new=1");
    if (mode === "all" && (g.length > 1 || p.length > 1)) parts.push("match=all");
    if (sortBy !== "az") parts.push("sort=" + sortBy);
    return parts.join("&");
  }
  function slugOf(n) { return String(n || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, ""); }
  // /artist/some-name; the exact name is used instead if it has no letters or digits, or another artist has the same readable form
  function artistSeg(name) {
    var s = slugOf(name);
    if (s && cards.every(function (c) { return c._n === name || slugOf(c._n) !== s; })) return s;
    return encodeURIComponent(name);
  }
  function artistUrl(name) { return new URL("artist/" + artistSeg(name), document.baseURI).href.split(/[?#]/)[0]; }
  function findCard(name) {
    var l = String(name || "").toLowerCase(), s = slugOf(name);
    var hit = cards.filter(function (c) { return c._n.toLowerCase() === l; });
    if (!hit.length && s) hit = cards.filter(function (c) { return slugOf(c._n) === s; });
    return hit;
  }
  function pageUrl(qs) { return new URL("music/index/", document.baseURI).href.split(/[?#]/)[0] + (qs ? "?" + qs : ""); }
  function otherParams() {
    var sp = new URLSearchParams(location.search);
    Array.from(sp.keys()).forEach(function (k) { if (PARAMS.indexOf(k.toLowerCase()) > -1) sp.delete(k); });
    return sp.toString();
  }
  function writeUrl(qs) {
    if (location.protocol === "file:") return;
    var rest = otherParams(), path = location.pathname;
    // an open artist is shown as /artist/<name>; with none open the page is the Music Index again
    if (/(?:^|\/)artist\/[^\/]+\/?$/i.test(path) || focusParam) {
      path = focusParam ? new URL("artist/" + artistSeg(focusParam), document.baseURI).pathname : (window.__mxHome || new URL("music/index/", document.baseURI).pathname);
      qs = qs.split("&").filter(function (x) { return x && x.slice(0, 7).toLowerCase() !== "artist="; }).join("&");
    }
    var all = [qs, rest].filter(Boolean).join("&");
    try { history.replaceState(history.state, "", path + (all ? "?" + all : "") + location.hash); } catch (_) {}
  }
  function syncUrl() {
    var qs = stateQuery();
    if (booting || quiet || !onMusic()) return;
    writeUrl(qs);
  }
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement("div"); toastEl.className = "mx-toast"; toastEl.setAttribute("role", "status"); toastEl.setAttribute("aria-live", "polite"); if (toastEl.showPopover) toastEl.setAttribute("popover", "manual"); document.body.appendChild(toastEl); }
    toastEl.textContent = "";
    clearTimeout(toastT); clearTimeout(toastH);
    // a popover sits in the top layer, so the message shows above an open artist card and its blur
    try { if (toastEl.showPopover) { if (toastEl.matches(":popover-open")) toastEl.hidePopover(); toastEl.showPopover(); } } catch (_) {}
    setTimeout(function () { toastEl.textContent = msg; toastEl.classList.add("on"); }, 20);
    toastT = setTimeout(function () {
      toastEl.classList.remove("on");
      toastH = setTimeout(function () { try { if (toastEl.matches(":popover-open")) toastEl.hidePopover(); } catch (_) {} }, 300);
    }, 2400);
  }
  function flash(btn) { btn.classList.add("mx-copied"); setTimeout(function () { btn.classList.remove("mx-copied"); }, 1600); }
  function copyLink(url, btn, msg) {
    function ok() { toast(msg); flash(btn); }
    function fallback() {
      var ta = document.createElement("textarea"), good = false;
      ta.value = url; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
      document.body.appendChild(ta); ta.select();
      try { good = document.execCommand("copy"); } catch (_) {}
      ta.remove(); try { btn.focus({ preventScroll: true }); } catch (_) {}
      if (good) ok(); else window.prompt("Copy this link:", url);
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(ok, fallback); else fallback();
  }
  function readParams() {
    var sp = new URLSearchParams(), focus = "";
    new URLSearchParams(location.search).forEach(function (v, k) { sp.append(k.toLowerCase(), v); });
    function list(k) { return (sp.get(k) || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean); }
    function mark(box, name) { [].forEach.call(box.children, function (b) { if (b.dataset.n === name) b.setAttribute("aria-pressed", "true"); }); }
    list("genre").forEach(function (g) { var n = allG[g.toLowerCase()]; if (n) { selG[n] = 1; mark(gp, n); } });
    list("platform").forEach(function (p) { PLATS.forEach(function (x) { if (x.toLowerCase() === p.toLowerCase() && tp[x]) { selP[x] = 1; mark(pp, x); } }); });
    if (/^(1|true|yes)$/i.test(sp.get("radio") || "") && tr) { selR["Furry Radio"] = 1; mark(rp, "Furry Radio"); }
    if (/^(1|true|yes)$/i.test(sp.get("new") || "") && tn) { selN["New"] = 1; mark(np, "New"); }
    var all = (sp.get("match") || "").trim().toLowerCase() === "all", m = panel.querySelector('.mx-sg[data-m="' + (all ? "all" : "any") + '"]');
    if (all && m) m.click();
    var s = (sp.get("sort") || "").trim().toLowerCase();
    if (s && s !== "az" && Object.prototype.hasOwnProperty.call(CMP, s)) { var sb = sortBox.querySelector('[data-s="' + s + '"]'); if (sb) sb.click(); }
    var pm = /(?:^|\/)artist\/([^\/]+)\/?$/i.exec(location.pathname), pa = "";
    if (pm) { try { pa = decodeURIComponent(pm[1]); } catch (_) { pa = pm[1]; } }
    var a = (pa || sp.get("artist") || "").trim().slice(0, 200), t = (sp.get("q") || "").trim().slice(0, 200);
    if (t) q.value = t;
    if (a) { focus = a.toLowerCase(); focusParam = a; }
    return focus;
  }
  function showFocus(name) {
    var hit = findCard(name), moved = false;
    hit.forEach(function (c) { c.classList.add("mx-focus"); });
    if (!hit.length) return;
    ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (ev) { addEventListener(ev, function () { moved = true; }, { passive: true, once: true }); });
    function go() {
      var c = hit[0];
      if (moved || c.hidden || !root.classList.contains("on")) return;
      scrollTo({ top: Math.max(0, c.getBoundingClientRect().top + pageYOffset - (parseFloat(getComputedStyle(barwrap).top) || 0) - barwrap.offsetHeight - 24), behavior: "instant" });
    }
    setTimeout(go, 400); setTimeout(go, 1300);
  }
  q.addEventListener("input", function () { if (focusParam) { focusParam = ""; cards.forEach(function (c) { c.classList.remove("mx-focus"); }); } });
  addEventListener("hashchange", function () { if (onMusic()) syncUrl(); else if (otherParamsChanged()) writeUrl(""); });
  function otherParamsChanged() { var sp = new URLSearchParams(location.search); return PARAMS.some(function (k) { return sp.has(k); }); }
  function stuck() { if (!root.classList.contains("on")) return barwrap.classList.remove("sc"); barwrap.classList.toggle("sc", barwrap.getBoundingClientRect().top <= parseFloat(getComputedStyle(barwrap).top) + 2); }
  var topBtn = document.getElementById("mxTop");
  function topVis() {
    if (!topBtn) return;
    var show = root.classList.contains("on") && root.getBoundingClientRect().top < -600 && !document.querySelector(".mx-prof[open]");
    topBtn.hidden = false; topBtn.classList.toggle("show", show); topBtn.tabIndex = show ? 0 : -1;
  }
  if (topBtn) topBtn.addEventListener("click", function () { scrollTo({ top: Math.round(root.getBoundingClientRect().top + pageYOffset), behavior: pageYOffset > innerHeight * 3 || matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); });
  var scrollRaf = 0;
  addEventListener("scroll", function () { if (scrollRaf) return; scrollRaf = requestAnimationFrame(function () { scrollRaf = 0; topVis(); stuck(); }); }, { passive: true });
  addEventListener("hashchange", topVis); topVis(); stuck();
  var focusName = readParams();
  run();
  booting = false;
  window.__mxOpen = function (name) { var c = findCard(name)[0]; if (!c) return false; quiet = true; openProfile(c); return true; };
  if (pendingOpen) { var po = pendingOpen; pendingOpen = ""; if (!focusName) window.__mxOpen(po); }
  if (focusName) showFocus(focusName);
  if (focusName) openProfile(findCard(focusName)[0]);
  }
  // The artists load when the Index comes close to the screen (scrolling down the Radio page), not when the page opens
  showSkeleton();
  if (window.IntersectionObserver) {
    // "near" = within 160px of the screen's bottom edge once the person has scrolled, or any part of it already on screen
    var close = false, top = 0;
    var seen = function () { near = close && (scrolled || top < innerHeight - 2); if (near) check(); };
    new IntersectionObserver(function (es) { es.forEach(function (e) { close = e.isIntersecting; top = e.boundingClientRect.top; seen(); }); }, { rootMargin: "0px 0px 160px 0px" }).observe(root);
    addEventListener("scroll", function () { if (!scrolled && pageYOffset > 0 && !window.__gliding && !(window.__route && window.__route() === "events")) { scrolled = true; seen(); } }, { passive: true });
  } else near = true;
  check();
  addEventListener("hashchange", check);
})();
