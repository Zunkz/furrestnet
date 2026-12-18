(function () {
  var box = document.getElementById("request");
  if (!box) return;
  var name = box.querySelector("[data-req=name]"),
    ytm = box.querySelector("[data-req=ytmusic]"),
    spot = box.querySelector("[data-req=spotify]"),
    tid = box.querySelector("[data-req=tidal]"),
    trap = box.querySelector("[data-req=website]"),
    btn = box.querySelector("[data-req=send]"),
    msg = box.querySelector("[data-req=msg]");
  if (!name || !btn || !msg) return;
  blNote(name);
  var label = btn.textContent,
    busy = false,
    COOLDOWN = 30000,
    KEY = "furrest-req-last";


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

  function say(kind, t) {
    msg.className = "reqnote reqmsg " + kind;
    msg.textContent = t;
    msg.hidden = !t;
  }
  function wait() {
    var last = 0;
    try {
      last = +localStorage.getItem(KEY) || 0;
    } catch (_) {}
    return Math.max(0, COOLDOWN - (Date.now() - last));
  }
  function endpoint() {

    try {
      return new URL("api/request", document.baseURI).href;
    } catch (_) {
      return "/api/request";
    }
  }

  // other scripts check this to pause their effects while a pop-up is open; this form no longer has one
  window.__reqPopOpen = function () {
    return false;
  };

  var okTimer = null,
    showSent = false;
  // the button itself says "Sent \u2713" for a few seconds (no message above the form)
  function sent() {
    clearTimeout(okTimer);
    showSent = true;
    btn.textContent = T("js.req.sent", "Sent ✓");
    okTimer = setTimeout(function () {
      showSent = false;
      if (!busy) btn.textContent = label;
    }, 6000);
  }

  function send() {
    if (busy) return;
    var n = name.value.trim();
    if (!n) return say("err", T("js.req.e.name", "Please add your name.")), name.focus();
    var yv = ytm ? ytm.value.trim() : "", sv = spot ? spot.value.trim() : "", tv = tid ? tid.value.trim() : "";
    if (!yv && !sv && !tv) return say("err", T("js.req.e.link", "Please add a song link.")), (ytm || name).focus();
    var w = wait();
    if (w > 0) return say("err", T("js.req.e.wait", "Please wait {n}s before sending another request.", { n: Math.ceil(w / 1000) }));
    if (location.protocol === "file:") return say("err", T("js.req.e.file", "Requests only work on the live site."));
    clearTimeout(okTimer);
    showSent = false;
    busy = true;
    btn.disabled = true;
    btn.textContent = T("js.sending", "Sending...");
    say("", "");
    fetch(endpoint(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: n, ytmusic: yv, spotify: sv, tidal: tv, website: trap ? trap.value : "" }),
    })
      .then(function (r) {
        return r.json().catch(function () {
          return {};
        }).then(function (d) {
          if (r.ok && d.ok) {
            try {
              localStorage.setItem(KEY, String(Date.now()));
            } catch (_) {}

            name.value = "";
            if (ytm) ytm.value = "";
            if (spot) spot.value = "";
            if (tid) tid.value = "";
            if (trap) trap.value = "";
            say("ok", T("js.req.ok", "\u2713 Request sent!"));
            sent(true);
          } else say("err", d.error || T("js.req.e.later", "Couldn't send your request. Try again later."));
        });
      })
      .catch(function () {
        say("err", T("js.req.e.net", "Couldn't send your request. Check your connection and try again."));
      })
      .then(function () {
        busy = false;
        btn.disabled = false;
        if (!showSent) btn.textContent = label;
      });
  }
  // the "Request sent!" note stays until they start typing another request
  [name, ytm, spot, tid].forEach(function (i) {
    if (i) i.addEventListener("input", function () { if (msg.classList.contains("ok")) say("", ""); });
  });
  btn.addEventListener("click", send);
})();
