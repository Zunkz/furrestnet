(function () {
  var box = document.getElementById("request");
  if (!box) return;
  var name = box.querySelector("[data-req=name]"),
    bsky = box.querySelector("[data-req=bluesky]"),
    tw = box.querySelector("[data-req=twitter]"),
    ytm = box.querySelector("[data-req=ytmusic]"),
    spot = box.querySelector("[data-req=spotify]"),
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
        note.appendChild(document.createTextNode("Artist Blacklisted" + (d.reason ? " - Reason: " : "")));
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

  var okTimer = null;
  function sent() {
    clearTimeout(okTimer);
    say("ok", "Request sent! Thanks for the suggestion.");
    btn.textContent = "Sent \u2713";
    okTimer = setTimeout(function () {
      if (msg.classList.contains("ok")) say("", "");
      if (!busy) btn.textContent = label;
    }, 6000);
  }

  function send() {
    if (busy) return;
    var n = name.value.trim();
    if (!n) return say("err", "Please add your name."), name.focus();
    var yv = ytm ? ytm.value.trim() : "", sv = spot ? spot.value.trim() : "";
    if (!yv && !sv) return say("err", "Please add a song link."), (ytm || name).focus();
    var w = wait();
    if (w > 0) return say("err", "Please wait " + Math.ceil(w / 1000) + "s before sending another request.");
    if (location.protocol === "file:") return say("err", "Requests only work on the live site.");
    clearTimeout(okTimer);
    busy = true;
    btn.disabled = true;
    btn.textContent = "Sending...";
    say("", "");
    fetch(endpoint(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: n, bluesky: bsky ? bsky.value.trim() : "", twitter: tw ? tw.value.trim() : "", ytmusic: yv, spotify: sv, website: trap ? trap.value : "" }),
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
            if (bsky) bsky.value = "";
            if (tw) tw.value = "";
            if (ytm) ytm.value = "";
            if (spot) spot.value = "";
            if (trap) trap.value = "";
            say("", "");
            sent(true);
          } else say("err", d.error || "Couldn't send your request. Try again later.");
        });
      })
      .catch(function () {
        say("err", "Couldn't send your request. Check your connection and try again.");
      })
      .then(function () {
        busy = false;
        btn.disabled = false;
        if (!msg.classList.contains("ok")) btn.textContent = label;
      });
  }
  btn.addEventListener("click", send);
})();
