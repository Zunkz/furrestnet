// "Submit your music" on the Music Index page: a form in a pop-up. It posts to /api/submit, and the entry
// waits in the approval queue in the admin panel (see src/submissions.js).
(function () {
  var btn = document.getElementById("mxSubmit");
  if (!btn) return;
  var PLATS = [
      ["Bandcamp", "https://yourname.bandcamp.com"],
      ["Spotify", "https://open.spotify.com/artist/…"],
      ["SoundCloud", "https://soundcloud.com/yourname"],
      ["YouTube", "https://www.youtube.com/@yourname"],
      ["Apple Music", "https://music.apple.com/…/artist/…"],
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
    h.appendChild(document.createTextNode("Submit your "));
    h.appendChild(el("span", "grad", "music"));
    scroll.appendChild(h);
    scroll.appendChild(el("p", "sub-intro", "Tell us about your music and we will review it. Approved artists are added to the Music Index."));
    var msg = el("div", "reqnote reqmsg sub-msg");
    msg.setAttribute("role", "status");
    msg.setAttribute("aria-live", "polite");
    msg.hidden = true;
    scroll.appendChild(msg);

    var name = field(scroll, "Artist name", input("text", 120), "subName");
    var genres = field(scroll, "Genres (comma separated)", input("text", 200, "ELECTRONIC, AMBIENT"), "subGenres");
    scroll.appendChild(el("div", "sub-l", "Where to find you (at least one)"));
    var links = {};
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
    });
    scroll.appendChild(grid);
    var contact = field(scroll, "Discord / Fluxer username (so we can check it's you)", input("text", 100), "subContact");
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
      t.appendChild(document.createTextNode("Submission "));
      t.appendChild(el("span", "grad", "sent!"));
      scroll.appendChild(t);
      scroll.appendChild(el("p", "sub-intro", "Thanks! We will have a look, and if everything checks out you will show up in the Music Index."));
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
      var n = name.value.trim(),
        g = genres.value.trim(),
        c = contact.value.trim(),
        l = {},
        any = false;
      PLATS.forEach(function (p) {
        var v = links[p[0]].value.trim();
        if (v) {
          l[p[0]] = v;
          any = true;
        }
      });
      if (!n) return say("Please add your artist name."), name.focus();
      if (!g) return say("Please add at least one genre."), genres.focus();
      if (!any) return say("Please add at least one link to your music."), links.Bandcamp.focus();
      if (!c) return say("Please add a Discord/Fluxer username or another way to reach you."), contact.focus();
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
        body: JSON.stringify({ name: n, genres: g, links: l, contact: c, note: note.value.trim(), website: ti.value })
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
          send.disabled = false;
          send.textContent = "Send";
        });
    }
    send.addEventListener("click", submit);
    cancel.addEventListener("click", close);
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
