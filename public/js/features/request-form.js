(function () {
  var box = document.getElementById("request");
  if (!box) return;
  var name = box.querySelector("[data-req=name]"),
    bsky = box.querySelector("[data-req=bluesky]"),
    tw = box.querySelector("[data-req=twitter]"),
    text = box.querySelector("[data-req=text]"),
    trap = box.querySelector("[data-req=website]"),
    btn = box.querySelector("[data-req=send]"),
    msg = box.querySelector("[data-req=msg]");
  if (!name || !text || !btn || !msg) return;
  var label = btn.textContent,
    busy = false,
    COOLDOWN = 30000,
    KEY = "furrest-req-last",
    INVITE = "https://discord.gg/YJfU7mBxf9",
    pop = null,
    popPrev = null;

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

  window.__reqPopOpen = function () {
    return !!pop;
  };

  function closePop() {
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
      closePop();
    } else if (e.key === "Tab") {
      var items = pop.querySelectorAll("a[href],button"),
        first = items[0],
        last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === pop.firstChild)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (!pop.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    }
  }
  function openPop() {
    if (pop) return;
    popPrev = document.activeElement;
    pop = document.createElement("div");
    pop.className = "reqpop";
    pop.innerHTML =
      '<div class="reqpop-card" role="dialog" aria-modal="true" aria-labelledby="reqpopT" aria-describedby="reqpopD" tabindex="-1">' +
      '<h3 id="reqpopT">Request <span class="grad">sent!</span></h3>' +
      '<p id="reqpopD">Your request was sent to the team. Thanks for the suggestion!</p>' +
      '<div class="reqpop-btns">' +
      '<a class="btn btn-primary qbtn qbtn-lit" data-pop="join" target="_blank" rel="noopener noreferrer">Join server</a>' +
      '<button class="btn btn-ghost qbtn qbtn-dark" data-pop="close" type="button">Close</button>' +
      "</div></div>";
    pop.querySelector("[data-pop=join]").href = INVITE;
    pop.addEventListener("mousedown", function (e) {
      if (e.target === pop) closePop();
    });
    pop.querySelector("[data-pop=close]").addEventListener("click", closePop);
    document.body.appendChild(pop);
    document.addEventListener("keydown", onKey, true);
    void pop.offsetWidth;
    pop.classList.add("in");
    pop.firstChild.focus({ preventScroll: true });
  }

  function send() {
    if (busy) return;
    var n = name.value.trim(),
      t = text.value.trim();
    if (!n) return say("err", "Please add your name."), name.focus();
    if (!t) return say("err", "Please add a track."), text.focus();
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
      body: JSON.stringify({ name: n, bluesky: bsky ? bsky.value.trim() : "", twitter: tw ? tw.value.trim() : "", request: t, website: trap ? trap.value : "" }),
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
            if (trap) trap.value = "";
            say("", "");
            openPop();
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
