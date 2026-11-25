(function () {
  var box = document.getElementById("request");
  if (!box) return;
  var name = box.querySelector("[data-req=name]"),
    user = box.querySelector("[data-req=username]"),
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
  function send() {
    if (busy) return;
    var n = name.value.trim(),
      t = text.value.trim();
    if (!n) return say("err", "Please add your name."), name.focus();
    if (!t) return say("err", "Please add a track or a link."), text.focus();
    var w = wait();
    if (w > 0) return say("err", "Please wait " + Math.ceil(w / 1000) + "s before sending another request.");
    if (location.protocol === "file:") return say("err", "Requests only work on the live site.");
    busy = true;
    btn.disabled = true;
    btn.textContent = "Sending...";
    say("", "");
    fetch(endpoint(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: n, username: user ? user.value.trim() : "", request: t, website: trap ? trap.value : "" }),
    })
      .then(function (r) {
        return r.json().catch(function () {
          return {};
        }).then(function (d) {
          if (r.ok && d.ok) {
            try {
              localStorage.setItem(KEY, String(Date.now()));
            } catch (_) {}
            text.value = "";
            say("ok", "Request sent. Thank you!");
          } else say("err", d.error || "Couldn't send your request. Try again later.");
        });
      })
      .catch(function () {
        say("err", "Couldn't send your request. Check your connection and try again.");
      })
      .then(function () {
        busy = false;
        btn.disabled = false;
        btn.textContent = label;
      });
  }
  btn.addEventListener("click", send);
})();
