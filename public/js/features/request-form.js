// The song request form on the Radio page.
(function () {
  var box = document.getElementById("request");
  if (!box) return;
  var name = box.querySelector("[data-req=name]");
  var ytmusic = box.querySelector("[data-req=ytmusic]");
  var spotify = box.querySelector("[data-req=spotify]");
  var tidal = box.querySelector("[data-req=tidal]");
  var genre = box.querySelector("[data-req=genre]");
  var trap = box.querySelector("[data-req=website]");
  var btn = box.querySelector("[data-req=send]");
  var msg = box.querySelector("[data-req=msg]");
  if (!name || !btn || !msg) return;

  blNote(name);
  var label = btn.textContent;
  var busy = false;
  var COOLDOWN = 30000;
  var sentAt = 0; // only until the page is reloaded; the server has its own limit
  try {
    localStorage.removeItem("furrest-req-last"); // from when it was kept in the browser
  } catch (_) {}

  // tells the visitor, while typing, that an artist is blacklisted
  function blNote(input) {
    var note = document.createElement("div");
    var timer = 0;
    var seq = 0;
    note.className = "bl-note";
    note.setAttribute("role", "status");
    note.hidden = true;
    input.insertAdjacentElement("afterend", note);

    function check() {
      var typed = input.value.trim();
      var current = ++seq;
      if (!typed) {
        note.hidden = true;
        return;
      }
      var url;
      try {
        url = new URL("api/blacklist", document.baseURI);
      } catch (_) {
        url = new URL("/api/blacklist", location.href);
      }

      url.searchParams.set("name", typed);
      fetch(url.href, { cache: "no-store" })
        .then(function (res) {
          return res.json();
        })
        .then(function (data) {
          if (current !== seq) return;
          note.textContent = "";
          note.hidden = !(data && data.blocked);
          if (!(data && data.blocked)) return;

          note.appendChild(
            document.createTextNode(
              data.reason
                ? T("js.blocked.reason", "Artist Blacklisted - Reason: ")
                : T("js.blocked", "Artist Blacklisted")
            )
          );

          String(data.reason || "")
            .split(/((?:https?:\/\/|www\.)[^\s<>"']+)/gi)
            .forEach(function (part, i) {
              // odd parts are the links
              if (i % 2 === 0) {
                if (part) note.appendChild(document.createTextNode(part));
                return;
              }
              var tail = (/[.,;:!?)\]}]+$/.exec(part) || [""])[0];
              var address = part.slice(0, part.length - tail.length);
              var link = document.createElement("a");
              link.href = /^www\./i.test(address) ? "https://" + address : address;
              link.textContent = address;
              link.target = "_blank";
              link.rel = "noopener noreferrer";
              note.appendChild(link);
              if (tail) note.appendChild(document.createTextNode(tail));
            });
        })
        .catch(function () {});
    }

    input.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(check, 350);
    });
    return note;
  }

  function say(kind, text) {
    msg.className = "reqnote reqmsg " + kind;
    msg.textContent = text;
    msg.hidden = !text;
  }

  function wait() {
    return Math.max(0, COOLDOWN - (Date.now() - sentAt));
  }

  function endpoint() {
    try {
      return new URL("api/request", document.baseURI).href;
    } catch (_) {
      return "/api/request";
    }
  }

  window.__reqPopOpen = function () {
    return false;
  };

  var okTimer = null;
  var showSent = false;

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
    var who = name.value.trim();
    if (!who) {
      say("err", T("js.req.e.name", "Please add your name."));
      return name.focus();
    }
    var ytmusicLink = ytmusic ? ytmusic.value.trim() : "";
    var spotifyLink = spotify ? spotify.value.trim() : "";
    var tidalLink = tidal ? tidal.value.trim() : "";
    if (!ytmusicLink && !spotifyLink && !tidalLink) {
      say("err", T("js.req.e.link", "Please add a song link."));
      return (ytmusic || name).focus();
    }
    var left = wait();
    if (left > 0) {
      return say(
        "err",
        T("js.req.e.wait", "Please wait {n}s before sending another request.", {
          n: Math.ceil(left / 1000),
        })
      );
    }

    if (location.protocol === "file:")
      return say("err", T("js.req.e.file", "Requests only work on the live site."));
    clearTimeout(okTimer);
    showSent = false;
    busy = true;
    btn.disabled = true;
    btn.textContent = T("js.sending", "Sending...");
    say("", "");
    fetch(endpoint(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: who,
        ytmusic: ytmusicLink,
        spotify: spotifyLink,
        tidal: tidalLink,
        genre: genre ? genre.value.trim() : "",
        website: trap ? trap.value : "",
      }),
    })
      .then(function (res) {
        return res
          .json()
          .catch(function () {
            return {};
          })
          .then(function (data) {
            if (res.ok && data.ok) {
              sentAt = Date.now();

              name.value = "";
              if (ytmusic) ytmusic.value = "";
              if (spotify) spotify.value = "";
              if (tidal) tidal.value = "";
              if (genre) genre.value = "";
              if (trap) trap.value = "";
              say("ok", T("js.req.ok", "\u2713 Request sent!"));
              sent(true);
            } else {
              say(
                "err",
                data.error || T("js.req.e.later", "Couldn't send your request. Try again later.")
              );
            }
          });
      })
      .catch(function () {
        say(
          "err",
          T("js.req.e.net", "Couldn't send your request. Check your connection and try again.")
        );
      })
      .then(function () {
        busy = false;
        btn.disabled = false;
        if (!showSent) btn.textContent = label;
      });
  }

  [name, ytmusic, spotify, tidal, genre].forEach(function (field) {
    if (field) {
      field.addEventListener("input", function () {
        if (!msg.hidden) say("", "");
      });
    }
  });

  btn.addEventListener("click", send);
})();
