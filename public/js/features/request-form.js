(function () {
  var box = document.getElementById("request");
  if (!box) return;
  var name = box.querySelector("[data-req=name]"),
    bsky = box.querySelector("[data-req=bluesky]"),
    tw = box.querySelector("[data-req=twitter]"),
    ytm = box.querySelector("[data-req=ytmusic]"),
    spot = box.querySelector("[data-req=spotify]"),
    text = box.querySelector("[data-req=text]"),
    trap = box.querySelector("[data-req=website]"),
    btn = box.querySelector("[data-req=send]"),
    msg = box.querySelector("[data-req=msg]");
  if (!name || !text || !btn || !msg) return;
  var label = btn.textContent,
    busy = false,
    COOLDOWN = 30000,
    KEY = "furrest-req-last";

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
    var n = name.value.trim(),
      t = text.value.trim();
    if (!n) return say("err", "Please add your name."), name.focus();
    var yv = ytm ? ytm.value.trim() : "", sv = spot ? spot.value.trim() : "";
    if (!t && !yv && !sv) return say("err", "Please add a song."), (ytm || text).focus();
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
      body: JSON.stringify({ name: n, bluesky: bsky ? bsky.value.trim() : "", twitter: tw ? tw.value.trim() : "", ytmusic: yv, spotify: sv, request: t, website: trap ? trap.value : "" }),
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
            text.value = "";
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
