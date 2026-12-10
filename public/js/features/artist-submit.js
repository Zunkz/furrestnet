// "Submit your music" on the Music Index page: a form in a pop-up. It posts to /api/submit, and the entry
// waits in the approval queue in the admin panel (see src/submissions.js).
// If the name typed in is an artist that is already in the index, the form switches to "add missing links":
// genres are hidden, platforms that already have a link are locked, and only the missing ones can be filled in.
(function () {
  var btn = document.getElementById("mxSubmit");
  if (!btn) return;
  var PLATS = [
      ["Bandcamp", "https://yourname.bandcamp.com"],
      ["Spotify", "https://open.spotify.com/artist/…"],
      ["SoundCloud", "https://soundcloud.com/yourname"],
      ["YouTube", "https://www.youtube.com/@yourname"],
      ["Apple Music", "https://music.apple.com/…/artist/…"],
      ["Tidal", "https://tidal.com/artist/…"],
      ["Mixcloud", "https://www.mixcloud.com/yourname"]
    ],
    COOLDOWN = 30000,
    KEY = "furrest-sub-last",
    pop = null,
    popPrev = null,
    busy = false;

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

  function close() {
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
  // does this artist already have a direct link for the platform?
  function linked(r, plat) {
    if (plat === "Spotify") return !!r[4];
    return !!(r[5] && typeof r[5] === "object" && r[5][plat]);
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

  function open() {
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
    h.appendChild(el("span", "grad", "Request"));
    scroll.appendChild(h);
    var msg = el("div", "reqnote reqmsg sub-msg");
    msg.setAttribute("role", "status");
    msg.setAttribute("aria-live", "polite");
    msg.hidden = true;
    scroll.appendChild(msg);

    var name = field(scroll, "Artist name", input("text", 120), "subName");
    // shown under the name box (not above it) so the box doesn't jump while the name is being typed
    var info = el("div", "sub-existing");
    info.setAttribute("role", "status");
    info.setAttribute("aria-live", "polite");
    info.hidden = true;
    scroll.appendChild(info);
    var genres = field(scroll, "Genres (comma separated)", input("text", 200, "ELECTRONIC, AMBIENT"), "subGenres");
    var gl = genres.previousSibling;
    var links = {},
      wraps = {},
      cur = null; // the existing artist the name matches, if any
    var grid = el("div", "sub-links");
    PLATS.forEach(function (p, n) {
      var w = el("div", "sub-link");
      var i = input("url", 400, p[1]);
      i.setAttribute("aria-label", p[0] + " link");
      i.id = "subLink" + n;
      w.appendChild(el("span", "sub-lp", p[0]));
      w.appendChild(i);
      grid.appendChild(w);
      links[p[0]] = i;
      wraps[p[0]] = w;
    });
    scroll.appendChild(grid);
    var note = field(scroll, "Anything else? (optional)", el("textarea", "sub-f"), "subNote");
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
    var send = el("button", "btn btn-primary qbtn qbtn-lit", "Send");
    send.type = "button";
    var cancel = el("button", "btn btn-ghost qbtn qbtn-dark", "Cancel");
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
      genres.hidden = gl.hidden = !!r;
      var open = 0;
      PLATS.forEach(function (p) {
        var i = links[p[0]],
          lock = !!r && linked(r, p[0]);
        wraps[p[0]].classList.toggle("locked", lock);
        wraps[p[0]].firstChild.textContent = lock ? p[0] + " \u2713 already linked" : p[0];
        i.disabled = lock;
        if (lock) i.value = "";
        else open++;
      });
      info.hidden = !r;
      info.textContent = "";
      if (!r) return;
      info.appendChild(el("b", null, r[0]));
      info.appendChild(document.createTextNode(open ? " is already in the Music Index. Add links for the platforms it is missing and we will add them to its card." : " is already in the Music Index with a link for every platform, so there is nothing to add."));
      send.disabled = !open || busy;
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
      t.appendChild(document.createTextNode("Request "));
      t.appendChild(el("span", "grad", "sent!"));
      scroll.appendChild(t);
      scroll.appendChild(el("p", "sub-intro", cur ? "Thanks! We will have a look, and if everything checks out the new links will show up on " + cur[0] + "'s card in the Music Index." : "Thanks! We will have a look, and if everything checks out you will show up in the Music Index."));
      var b = el("div", "reqpop-btns sub-btns");
      var c = el("button", "btn btn-primary qbtn qbtn-lit", "Close");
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
        g = cur ? "" : genres.value.trim(),
        l = {},
        any = false,
        firstOpen = null;
      PLATS.forEach(function (p) {
        var i = links[p[0]],
          v = i.disabled ? "" : i.value.trim();
        if (!i.disabled && !firstOpen) firstOpen = i;
        if (v) {
          l[p[0]] = v;
          any = true;
        }
      });
      if (!n) return say("Please add your artist name."), name.focus();
      if (!cur && !g) return say("Please add at least one genre."), genres.focus();
      if (!any) return say(cur ? "Please add a link for at least one of the missing platforms." : "Please add at least one link to your music."), (firstOpen || name).focus();
      var w = wait();
      if (w > 0) return say("Please wait " + Math.ceil(w / 1000) + "s before sending another submission.");
      if (location.protocol === "file:") return say("Submissions only work on the live site.");
      busy = true;
      send.disabled = true;
      send.textContent = "Sending...";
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
              } else say(d.error || "Couldn't send your submission. Try again later.");
            });
        })
        .catch(function () {
          say("Couldn't send your submission. Check your connection and try again.");
        })
        .then(function () {
          busy = false;
          send.disabled = !!cur && PLATS.every(function (p) {
            return links[p[0]].disabled;
          });
          send.textContent = "Send";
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
    document.addEventListener("keydown", onKey, true);
    void pop.offsetWidth;
    pop.classList.add("in");
    name.focus({ preventScroll: true });
  }
  btn.addEventListener("click", open);
})();
