// "Submit your music" on the Music Index page: a form in a pop-up. It posts to /api/submit, and the entry
// waits in the approval queue in the admin panel (see src/submissions.js).
// If the name typed in is an artist that is already in the index, the form switches to "add missing links":
// genres are hidden and platforms that already have a link are marked (they can still be filled in, to send a different link).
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
    COOLDOWN = 30000,
    KEY = "furrest-sub-last",
    pop = null,
    popPrev = null,
    busy = false;


  // tells a blacklisted name so under the name box (GET /api/blacklist), small red text
  function blNote(input) {
    var note = document.createElement("div"), t = 0, seq = 0;
    note.className = "bl-note";
    note.setAttribute("role", "status");
    note.hidden = true;
    input.insertAdjacentElement("afterend", note);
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
      var items = pop.querySelectorAll("a[href],button:not([disabled]),input:not([tabindex='-1']),textarea"),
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
    var card = el("div", "reqpop-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "subT");
    card.tabIndex = -1;
    var scroll = el("div", "sub-scroll");
    var h = el("h3");
    h.id = "subT";
    h.appendChild(el("span", "grad", T("js.sub.title", "Request")));
    scroll.appendChild(h);
    var msg = el("div", "reqnote reqmsg sub-msg");
    msg.setAttribute("role", "status");
    msg.setAttribute("aria-live", "polite");
    msg.hidden = true;
    scroll.appendChild(msg);

    var name = field(scroll, T("js.sub.name", "Artist name"), input("text", 120), "subName");
    // shown under the name box (not above it) so the box doesn't jump while the name is being typed
    blNote(name);
    var info = el("div", "sub-existing");
    info.setAttribute("role", "status");
    info.setAttribute("aria-live", "polite");
    info.hidden = true;
    scroll.appendChild(info);
    var genres = field(scroll, T("js.sub.genres", "Genres (separate with commas)"), input("text", 200, T("js.sub.genres.ph", "e.g. Electronic, Ambient")), "subGenres");
    var gl = genres.previousSibling;
    var links = {},
      wraps = {},
      cur = null; // the existing artist the name matches, if any
    scroll.appendChild(el("div", "sub-l", T("js.sub.links", "Music links")));
    var grid = el("div", "sub-links");
    PLATS.forEach(function (p, n) {
      var w = el("div", "sub-link");
      var i = input(p[2] ? "text" : "url", 400, p[0]); // a username is fine for the platforms marked 1
      i.setAttribute("aria-label", p[0] + (p[2] ? " username or link" : " link"));
      i.id = "subLink" + n;
      w.appendChild(i);
      grid.appendChild(w);
      links[p[0]] = i;
      wraps[p[0]] = w;
    });
    WEB.forEach(function (p) {
      var w = el("div", "sub-link");
      var i = input("text", 400, p[0]);
      i.setAttribute("aria-label", T("js.sub.web", "Website address (optional)"));
      i.id = "subWebsite";
      w.appendChild(i);
      grid.appendChild(w);
      links[p[0]] = i;
      wraps[p[0]] = w;
    });
    scroll.appendChild(grid);
    var sl = el("label", "sub-l", T("js.sub.social", "Social media (optional)"));
    scroll.appendChild(sl);
    var sgrid = el("div", "sub-links");
    SOCS.forEach(function (p, n) {
      var w = el("div", "sub-link");
      var i = input("text", 300, p[0]);
      i.setAttribute("aria-label", p[0] + " handle or link");
      i.id = "subSocial" + n;
      w.appendChild(i);
      sgrid.appendChild(w);
      links[p[0]] = i;
      wraps[p[0]] = w;
    });
    scroll.appendChild(sgrid);
    var note = field(scroll, T("js.sub.note", "Anything else? (optional)"), el("textarea", "sub-f"), "subNote");
    note.rows = 2;
    note.maxLength = 300;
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
    card.appendChild(btns);
    pop.appendChild(card);

    // Match the typed name against the index and switch between "new artist" and "add missing links".
    function sync() {
      var r = findArtist(name.value);
      if (r === cur) return;
      cur = r;
      // an artist that is already listed shows its current genres, which can be corrected
      if (r) { genres.value = r[1] || ""; genres.dataset.orig = r[1] || ""; }
      else if (genres.dataset.orig !== undefined) { if (genres.value === genres.dataset.orig) genres.value = ""; delete genres.dataset.orig; }
      PLATS.concat(WEB, SOCS).forEach(function (p) {
        var i = links[p[0]],
          has = r ? linked(r, p[0]) : "";
        wraps[p[0]].classList.toggle("has", !!has);
        i.placeholder = has ? p[0] + " \u2713 " + has : p[0]; // the platform, plus the link we have now
      });
      info.hidden = !r;
      info.textContent = "";
      if (!r) return;
      info.appendChild(el("b", null, r[0]));
      info.appendChild(document.createTextNode(" is already in the Music Index. Add links for the platforms it is missing, or correct its genres. If a platform marked \u2713 has the wrong link, send the right one and we will check it."));
    }

    function say(t) {
      msg.textContent = t;
      msg.hidden = !t;
      if (t) msg.scrollIntoView({ block: "nearest" });
    }
    function done() {
      scroll.innerHTML = "";
      btns.parentNode.removeChild(btns);
      var t = el("h3");
      t.id = "subT";
      t.appendChild(document.createTextNode(T("js.sub.done.a", "Request ")));
      t.appendChild(el("span", "grad", T("js.sub.done.b", "sent!")));
      scroll.appendChild(t);
      scroll.appendChild(el("p", "sub-intro", cur ? T("js.sub.done.edit", "Thanks! We will have a look, and if everything checks out the changes will show up on {name}'s card in the Music Index.", { name: cur[0] }) : T("js.sub.done.new", "Thanks! We will have a look, and if everything checks out you will show up in the Music Index.")));
      var b = el("div", "reqpop-btns sub-btns");
      var c = el("button", "btn btn-primary qbtn qbtn-lit", T("js.close", "Close"));
      c.type = "button";
      c.addEventListener("click", close);
      b.appendChild(c);
      card.appendChild(b);
      c.focus({ preventScroll: true });
    }
    function submit() {
      if (busy) return;
      sync();
      var n = name.value.trim(),
        g = genres.value.trim(),
        gChanged = !!cur && !!g && g.toUpperCase().split(",").map(function (x) { return x.trim(); }).filter(Boolean).sort().join() !== String(cur[1] || "").toUpperCase().split(",").map(function (x) { return x.trim(); }).filter(Boolean).sort().join(),
        l = {},
        any = false,
        firstOpen = null;
      PLATS.concat(WEB, SOCS).forEach(function (p, n) {
        var i = links[p[0]],
          v = i.disabled ? "" : i.value.trim();
        if (!i.disabled && !firstOpen && n < PLATS.length) firstOpen = i;
        if (v) {
          l[p[0]] = v;
          // a new artist needs a link to their music; for an artist that is already listed, a website, Bluesky or Twitter link on its own is fine
          if (n < PLATS.length || cur) any = true;
        }
      });
      if (!n) return say(T("js.sub.e.name", "Please add your artist name.")), name.focus();
      if (!cur && !g) return say(T("js.sub.e.genre", "Please add at least one genre.")), genres.focus();
      if (!any && !gChanged) return say(cur ? T("js.sub.e.link.edit", "Please add a link or change the genres.") : T("js.sub.e.link", "Please add at least one link to your music.")), (firstOpen || name).focus();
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
        body: JSON.stringify({ name: n, genres: g, links: l, note: note.value.trim(), website: ti.value })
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
                done();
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
