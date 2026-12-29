// Signing in, your own account, and the profile pages (/user/<name>).
// The server puts data-login on the page for visitors who can use it; without it only the profiles work.
(function () {
  var offered = document.documentElement.getAttribute("data-login");
  var state = /[?&]account=(\w+)/.exec(location.search); // back from Discord or Google
  if (state) {
    var rest = location.search.replace(/([?&])account=\w+&?/, "$1").replace(/[?&]$/, "");
    history.replaceState(history.state, "", location.pathname + rest + location.hash);
  }

  var NAMES = { discord: "Discord", google: "Google" };
  var HINT = "furrest-account"; // "1" while signed in. Never the name: others may use this browser
  var ERRORS = {
    error: "That didn't work. Try again.",
    banned: "This account is banned.",
    wait: "Too many tries. Wait a few minutes.",
    used: "That login already has an account.",
    closed: "Accounts are closed right now.",
    invite: "This link was already used or has expired.",
  };
  var pop = null;
  var done = null;

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function hinted() {
    try {
      return !!localStorage.getItem(HINT);
    } catch (_) {
      return false;
    }
  }

  var asked = null; // your account, asked for once an artist card is opened

  function hint(on) {
    asked = null;
    try {
      if (on) localStorage.setItem(HINT, "1");
      else localStorage.removeItem(HINT);
    } catch (_) {}
    label.textContent = on ? "Account" : "Log in";
    window.dispatchEvent(new Event("resize")); // the menu's highlight moves with the width
  }

  function api(path, body) {
    return fetch("/api/" + path, {
      method: body ? "POST" : "GET",
      cache: "no-store",
      headers: body ? { "Content-Type": "application/json", "X-Account": "1" } : {},
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (res) {
      return res.json().then(function (data) {
        if (res.ok) return data;
        var err = new Error(data.error || "Something went wrong.");
        err.status = res.status;
        throw err;
      });
    });
  }

  /* ---- The card ---- */

  function hide() {
    if (!pop) return;
    var old = pop;
    pop = null;
    old.close();
    old.remove();
  }

  function close() {
    var finish = done;
    done = null;
    hide();
    if (finish) finish();
  }

  function card(title) {
    var box = pop;
    if (!box) {
      box = pop = el("dialog", "mx-prof acct");
      box.setAttribute("aria-labelledby", "acctTitle");
      box.addEventListener("click", function (e) {
        if (e.target === box) close();
      });
      box.addEventListener("cancel", function (e) {
        e.preventDefault();
        close();
      });
      document.body.appendChild(box);
      box.showModal();
      if (window.__layer) {
        done = window.__layer(function () {
          done = null;
          hide();
        });
      }
    }

    box.innerHTML = '<div class="mx-prof-bg" aria-hidden="true"></div>';
    var x = el("button", "mx-prof-x", "\u00d7");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", close);
    box.appendChild(x);
    var heading = el("h2", "acct-title", title);
    heading.id = "acctTitle";
    box.appendChild(heading);
    return box;
  }

  function button(text, lit, run) {
    var btn = el("button", "btn qbtn" + (lit ? " btn-primary qbtn-lit" : ""), text);
    btn.type = "button";
    btn.addEventListener("click", run);
    return btn;
  }

  function message(box, text) {
    var line = box.querySelector(".acct-say");
    if (!line) {
      line = el("p", "acct-say");
      line.setAttribute("role", "alert");
      box.appendChild(line);
    }
    line.textContent = text;
  }

  // name and password, for accounts made in the admin panel
  function passwordForm(box) {
    var form = el("form");
    var name = el("input");
    var word = el("input");
    var send = button("Log in", true, function () {});
    name.type = "text";
    name.autocomplete = "username";
    name.autocapitalize = "none";
    name.spellcheck = false;
    name.required = true;
    name.placeholder = "@username";
    name.setAttribute("aria-label", "Username");
    word.type = "password";
    word.autocomplete = "current-password";
    word.required = true;
    word.placeholder = "Password";
    word.setAttribute("aria-label", "Password");
    send.type = "submit";
    [name, word, send].forEach(function (node) {
      form.appendChild(node);
    });
    box.appendChild(form);
    form.className = "acct-pass";
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      send.disabled = true;
      api("account/login", { name: name.value.trim(), password: word.value }).then(
        function () {
          hint(true);
          if (window.__markMine) window.__markMine();
          show();
        },
        function (err) {
          send.disabled = false;
          message(box, err.message);
        }
      );
    });
  }

  function changePassword() {
    var box = card("Change password");
    var form = el("form");
    var fields = [
      ["Current password", "current-password"],
      ["New password", "new-password"],
    ].map(function (item) {
      var input = el("input");
      input.type = "password";
      input.autocomplete = item[1];
      input.required = true;
      input.placeholder = item[0];
      input.setAttribute("aria-label", item[0]);
      form.appendChild(input);
      return input;
    });
    var send = button("Save", true, function () {});
    send.type = "submit";
    form.appendChild(send);
    box.appendChild(form);
    fields[0].focus();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      send.disabled = true;
      api("account/password", { old: fields[0].value, password: fields[1].value }).then(
        function () {
          show("Password changed.");
        },
        function (err) {
          send.disabled = false;
          message(box, err.message);
        }
      );
    });
  }

  // the login buttons, without the ones already connected
  function logins(box, have, prefix) {
    var row = el("div", "acct-row");
    offered.split(" ").forEach(function (p) {
      if (!NAMES[p] || have.indexOf(NAMES[p]) > -1) return;
      var link = el("a", "btn qbtn" + (prefix ? "" : " btn-primary qbtn-lit"), prefix + NAMES[p]);
      link.href =
        "/login/" + p + "?to=" + encodeURIComponent(location.pathname) + (prefix ? "&add" : "");
      row.appendChild(link);
    });
    if (row.firstChild) box.appendChild(row);
  }

  function artists(box, names) {
    if (!names.length) return;
    var list = el("div", "acct-artists");
    names.forEach(function (name) {
      var row = el("div");
      var link = el("a", "", name);
      link.href = "/artist/" + encodeURIComponent(name);
      row.appendChild(link);
      if (window.__changeArtist) {
        row.appendChild(
          button("Edit", false, function () {
            close();
            // after the closed card has left the history
            setTimeout(function () {
              window.__changeArtist(name);
            }, 60);
          })
        );
      }
      var drop = button("\u00d7", false, function () {
        if (!confirm("Stop managing " + name + "?")) return;
        api("account/unlink", { artist: name }).then(
          function () {
            show();
          },
          function (err) {
            message(box, err.message);
          }
        );
      });
      drop.setAttribute("aria-label", "Stop managing " + name);
      row.appendChild(drop);
      list.appendChild(row);
    });
    box.appendChild(el("h3", "", "Your artists"));
    box.appendChild(list);
  }

  function linked(box, events) {
    if (!events.length) return;
    var list = el("div", "acct-artists");
    events.forEach(function (event) {
      var row = el("div");
      var link = el("a", "", event.title);
      var edit = el("a", "btn qbtn", "Edit");
      link.href = "/music/events/" + event.num;
      edit.href = "/music/events/request?edit=" + event.num;
      edit.setAttribute("aria-label", "Edit " + event.title);
      row.appendChild(link);
      row.appendChild(edit);
      list.appendChild(row);
    });
    box.appendChild(el("h3", "", "Your events"));
    box.appendChild(list);
  }

  // A box to type an artist in, with suggestions. "change" gets the name as the index has it, or "".
  function artistField(change) {
    var input = el("input");
    var list = el("div", "acct-sug");
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = "Artist";
    input.setAttribute("aria-label", "Artist");

    function known() {
      var typed = input.value.trim().toLowerCase();
      var hit = (window.FM_ARTISTS || []).filter(function (artist) {
        return artist[0].toLowerCase() === typed;
      })[0];
      return hit ? hit[0] : "";
    }

    function suggest() {
      var typed = input.value.trim().toLowerCase();
      var name = known();
      list.innerHTML = "";
      change(name);
      if (!typed || name) return;
      (window.FM_ARTISTS || [])
        .map(function (artist) {
          return artist[0];
        })
        .filter(function (other) {
          return other.toLowerCase().indexOf(typed) > -1;
        })
        .sort(function (a, b) {
          return (
            a.toLowerCase().indexOf(typed) - b.toLowerCase().indexOf(typed) || a.length - b.length
          );
        })
        .slice(0, 5)
        .forEach(function (other) {
          var pick = el("button", "", other);
          pick.type = "button";
          pick.addEventListener("click", function () {
            input.value = other;
            suggest();
          });
          list.appendChild(pick);
        });
    }

    input.addEventListener("input", suggest);
    if (window.__loadArtists) window.__loadArtists(suggest, true);
    return { input: input, list: list, known: known };
  }

  // asks for an artist that is in the index already: to manage it, or only to show it as a label
  function askArtist(title, path, taken) {
    var box = card(title);
    var form = el("form");
    var send = button("Request", true, function () {});
    var field = artistField(function (name) {
      send.disabled = !name || taken.indexOf(name) > -1;
    });
    send.type = "submit";
    send.disabled = true;
    [field.input, field.list, send].forEach(function (node) {
      form.appendChild(node);
    });
    box.appendChild(form);
    field.input.focus();

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var name = field.known();
      if (!name || send.disabled) return;
      send.disabled = true;
      api(path, { artist: name }).then(
        function () {
          show("Request sent.");
        },
        function (err) {
          send.disabled = false;
          message(box, err.message);
        }
      );
    });
  }

  // A row with a name and buttons. Each button is [text, what it does, its spoken name].
  function listRow(text, buttons, href) {
    var row = el("div");
    var link = el(href ? "a" : "span", "", text);
    if (href) link.href = href;
    row.appendChild(link);
    buttons.forEach(function (item) {
      var btn = button(item[0], false, item[1]);
      if (item[2]) btn.setAttribute("aria-label", item[2]);
      row.appendChild(btn);
    });
    return row;
  }

  // the labels that show, or want to show, one of your artists
  function labelRows(me, only, done, fail) {
    var list = el("div", "acct-artists");
    function send(path, one, ok) {
      api(path, { artist: one.artist, label: one.label, ok: ok }).then(done, fail);
    }
    me.labels.filter(only).forEach(function (one) {
      var no = function () {
        if (!one.ok) send("account/allow", one, false);
        else if (confirm("Take " + one.artist + " off the page of @" + one.label + "?"))
          send("account/unshow", one);
      };
      list.appendChild(
        listRow(
          one.artist + " \u00b7 @" + one.label,
          one.ok
            ? [["\u00d7", no, "Take " + one.artist + " off the page of " + one.label]]
            : [
                [
                  "Allow",
                  function () {
                    send("account/allow", one, true);
                  },
                ],
                ["Decline", no],
              ],
          "/user/" + one.label
        )
      );
    });
    return list;
  }

  /* ---- Your account ---- */

  // opens next to the form, so nothing typed gets lost
  function privacyLink() {
    var link = el("a", "acct-priv", "Privacy: what we see");
    link.href = "/privacy";
    link.target = "_blank";
    link.rel = "noopener";
    return link;
  }

  function smallRow(items) {
    var small = el("div", "acct-small");
    items.forEach(function (item) {
      var btn = el("button", "", item[0]);
      btn.type = "button";
      btn.addEventListener("click", item[1]);
      small.appendChild(btn);
    });
    return small;
  }

  // the code is only ever shown here
  function showCode(code, then) {
    var box = card("Recovery code");
    var row = el("div", "acct-row");
    var copy = button("Copy", true, function () {
      navigator.clipboard.writeText(code).then(
        function () {
          copy.textContent = "Copied";
        },
        function () {}
      );
    });
    box.appendChild(el("p", "acct-code", code));
    box.appendChild(el("p", "acct-once", "Save it now. It works once."));
    row.appendChild(copy);
    row.appendChild(button("Done", false, then));
    box.appendChild(row);
  }

  function showRecover() {
    var box = card("Recovery code");
    var form = el("form");
    var send = button("Log in", true, function () {});
    var fields = ["@username", "Recovery code"].map(function (text) {
      var input = el("input");
      input.type = "text";
      input.required = true;
      input.autocomplete = "off";
      input.autocapitalize = "none";
      input.spellcheck = false;
      input.placeholder = text;
      input.setAttribute("aria-label", text.replace("@u", "U"));
      form.appendChild(input);
      return input;
    });
    send.type = "submit";
    form.appendChild(send);
    box.appendChild(form);
    fields[0].focus();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      send.disabled = true;
      api("account/recover", { name: fields[0].value.trim(), code: fields[1].value }).then(
        function (now) {
          hint(true);
          if (window.__markMine) window.__markMine();
          // the old one is used up
          showCode(now.code, function () {
            show();
          });
        },
        function (err) {
          send.disabled = false;
          message(box, err.message);
        }
      );
    });
  }

  function showOut(problem) {
    hint(false);
    var box = card(state && state[1] === "join" ? "Create account" : "Log in");
    logins(box, [], "");
    if (!state || state[1] !== "join") {
      passwordForm(box);
      box.appendChild(smallRow([["Recovery code", showRecover]]));
    }
    box.appendChild(privacyLink());
    if (problem) message(box, problem);
  }

  var KINDS = { listener: "Listener", artist: "Artist", label: "Label" };
  // the admin gives this one, so it is never among the ones to pick
  var STAFF = "staff";

  // the three account types to pick from
  function kinds(now, pick, wanted) {
    var row = el("div", "usr-kinds");
    row.setAttribute("role", "radiogroup");
    row.setAttribute("aria-label", "Account type");
    Object.keys(KINDS).forEach(function (kind) {
      var label = el("label");
      var input = el("input");
      input.type = "radio";
      input.name = "kind";
      input.checked = kind === now;
      input.addEventListener("change", function () {
        pick(kind);
      });
      label.appendChild(input);
      if (kind === wanted) label.className = "usr-wanted";
      label.appendChild(el("span", "", KINDS[kind] + (kind === wanted ? " \u00b7 Requested" : "")));
      row.appendChild(label);
    });
    return row;
  }

  function showSignup() {
    var kind = "listener";
    var box = card("Pick a username");
    var form = el("form");
    var name = el("input");
    var age = el("label", "acct-age");
    var old = el("input");
    var send = button("Create account", true, function () {});

    name.type = "text";
    name.maxLength = 20;
    name.autocomplete = "off";
    name.spellcheck = false;
    name.placeholder = "@username";
    name.setAttribute("aria-label", "Username");
    name.addEventListener("input", function () {
      var plain = name.value.replace(/[^a-z0-9_]/gi, "");
      if (plain !== name.value) name.value = plain;
    });
    old.type = "checkbox";
    age.appendChild(old);
    age.appendChild(document.createTextNode("I'm 13 or older"));
    send.type = "submit";
    var type = kinds(kind, function (picked) {
      kind = picked;
    });
    [name, type, age, send].forEach(function (node) {
      form.appendChild(node);
    });
    box.appendChild(form);
    box.appendChild(privacyLink());
    name.focus();

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      send.disabled = true;
      api("account/create", { name: name.value.trim(), kind: kind, old: old.checked }).then(
        function () {
          show(kind === "listener" ? "" : "Request sent.");
        },
        function (err) {
          send.disabled = false;
          if (err.status === 401) showOut(err.message);
          else message(box, err.message);
        }
      );
    });
  }

  function showMe(me) {
    hint(true);
    var box = card(me.display);
    box.appendChild(el("p", "acct-at", "@" + me.name));

    function failed(err) {
      message(box, err.message);
    }
    function again() {
      show();
    }

    function labels(title, only) {
      if (!me.labels.some(only)) return;
      box.appendChild(el("h3", "", title));
      box.appendChild(labelRows(me, only, again, failed));
    }
    labels("Labels asking", function (one) {
      return !one.ok;
    });
    artists(box, me.artists);
    labels("On a label's page", function (one) {
      return one.ok;
    });
    if (me.shows.length) {
      var list = el("div", "acct-artists");
      me.shows.forEach(function (name) {
        list.appendChild(
          listRow(
            name,
            [
              [
                "\u00d7",
                function () {
                  if (!confirm("Take " + name + " off your page?")) return;
                  api("account/unshow", { artist: name }).then(again, failed);
                },
                "Take " + name + " off your page",
              ],
            ],
            "/artist/" + encodeURIComponent(name)
          )
        );
      });
      box.appendChild(el("h3", "", "On your page"));
      box.appendChild(list);
    }
    linked(box, me.events);
    var waiting = me.asked.concat(me.showAsks);
    if (waiting.length) {
      box.appendChild(el("h3", "", "Requested"));
      box.appendChild(el("p", "acct-asked", waiting.join(", ")));
    }

    var row = el("div", "acct-row");
    function add(text, lit, run) {
      row.appendChild(button(text, lit, run));
    }
    function to(path) {
      return function () {
        location.href = path;
      };
    }
    add("View profile", true, to("/user/" + me.name));
    add("Settings", false, function () {
      if (page && page.dataset.name === me.name) {
        close();
        drawSettings();
      } else location.href = "/user/" + me.name + "?settings";
    });
    add("Request artist", false, to("/music/index/request/"));
    add("Request event", false, to("/music/events/request"));
    if (me.kind !== "listener") {
      add("Manage artist", false, function () {
        askArtist("Manage artist", "account/claim", me.artists.concat(me.asked));
      });
    }
    if (me.kind === "label") {
      add("Show artist", false, function () {
        askArtist("Show artist", "account/show", me.artists.concat(me.shows, me.showAsks));
      });
    }
    box.appendChild(row);
    box.appendChild(
      smallRow([
        [
          "Log out",
          function () {
            leave("account/logout", {}, failed);
          },
        ],
      ])
    );
  }

  function leave(path, body, failed) {
    api(path, body).then(function () {
      hint(false);
      close();
      if (page) reload();
    }, failed);
  }

  function show(problem) {
    if (!pop) card(hinted() ? "Account" : "Log in");
    api("account").then(
      function (me) {
        if (!pop) return;
        if (me.signup) showSignup();
        else if (me.out) showOut(problem);
        else {
          showMe(me);
          if (problem) message(pop, problem);
        }
      },
      function (err) {
        if (pop) message(pop, err.message);
      }
    );
  }

  /* ---- Profile pages: /user/<name> ---- */

  var music = document.getElementById("music");
  var page = null;

  function userName() {
    var match = /^\/user\/([\w-]+)\/?$/.exec(location.pathname);
    return match ? match[1] : "";
  }

  function tint(name) {
    return 'style="fill:rgb(var(--tc-' + name + '))"';
  }

  // Patterns for artists without a picture. Which one is drawn follows from the name.
  var COVERS = [
    '<circle cx="64" cy="32" r="18" F(ice)/><path d="M0 78 24 46l22 28 22-34 32 40v20H0z" F(c05)/><path d="m0 90 34-26 26 24 22-22 18 18v16H0z" F(night)/>',
    '<circle cx="50" cy="48" r="40" F(c05)/><circle cx="50" cy="48" r="30" F(surface)/><circle cx="50" cy="48" r="21" F(cyan)/><circle cx="50" cy="48" r="11" F(surface)/><circle cx="50" cy="48" r="4" F(hi)/>',
    '<path d="M6 0h9l-40 100h-9zM42 0h9L11 100H2zM78 0h9L47 100h-9zM114 0h9L83 100h-9z" F(lav)/><path d="M24 0h9L-7 100h-9zM60 0h9L29 100h-9zM96 0h9L65 100h-9z" F(c05)/>',
    '<path d="M10 46h8v28h-8zM34 38h8v36h-8zM46 14h8v60h-8zM70 22h8v52h-8zM82 52h8v22h-8z" F(hi)/><path d="M22 28h8v46h-8zM58 34h8v40h-8z" F(cyan)/>',
    '<path d="m50 12 38 64H12z" F(cyan)/><path d="m50 32 22 38H28z" F(surface)/><circle cx="50" cy="59" r="7" F(hi)/>',
    '<path d="m0 24 16-12 17 12 17-12 17 12 17-12 16 12v8L84 20 67 32 50 20 33 32 16 20 0 32z" F(c05)/><path d="m0 46 16-12 17 12 17-12 17 12 17-12 16 12v8L84 42 67 54 50 42 33 54 16 42 0 54z" F(lav)/><path d="m0 68 16-12 17 12 17-12 17 12 17-12 16 12v8L84 64 67 76 50 64 33 76 16 64 0 76z" F(ice)/>',
    '<path d="M18 16h40v40H18z" F(lav)/><path d="M40 34h40v40H40z" F(cyan)/>',
    '<path d="M50 8c28 18 28 48 0 64-28-16-28-46 0-64z" F(cyan)/><path d="M48 20h4v80h-4zM50 40l16-12v6L50 47zM50 56l18-12v6L50 63zM50 40v7L34 34v-6zM50 56v7L32 50v-6z" F(surface)/>',
    '<path d="m50 8 12 30 32 2-25 20 9 32-28-18-28 18 9-32L6 40l32-2z" F(hi)/>',
    '<path d="m50 10 40 40-40 40-40-40z" F(ice)/><path d="m50 32 18 18-18 18-18-18z" F(surface)/>',
  ];
  var COVER_BACKS = ["c14", "surface", "c07", "c13", "accent-dk", "c04"];

  function cover(name) {
    var sum = 7;
    for (var i = 0; i < name.length; i++) sum = (sum * 31 + name.charCodeAt(i)) % 9973;
    return (
      '<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d="M0 0h100v100H0z" ' +
      tint(COVER_BACKS[(sum >> 4) % COVER_BACKS.length]) +
      "/>" +
      COVERS[sum % COVERS.length].replace(/F\(([\w-]+)\)/g, function (all, color) {
        return tint(color);
      }) +
      "</svg>"
    );
  }

  // for an account without a picture
  var FOX =
    '<svg viewBox="0 0 100 100" aria-hidden="true"><path opacity=".7" d="M8 100c4-18 20-24 42-24s38 6 42 24z" ' +
    tint("surface") +
    '/><path d="M20 12 40 29q10-3 20 0l20-17 3 34q-4 16-33 36-29-20-33-36z" ' +
    tint("hi") +
    '/><path d="m25 22 10 9-11 10zM75 22l-10 9 11 10zM31 46l10 4-7 3zM69 46l-10 4 7 3z" ' +
    tint("surface") +
    '/><path d="M17 46q16 1 26 14l7 22Q21 62 17 46zM83 46q-16 1-26 14l-7 22q29-20 33-36z" fill="#fff"/><path d="M45 75h10l-5 7z" ' +
    tint("surface") +
    "/></svg>";

  // a picture, or the drawing that stands in for it
  function picture(cls, src, instead) {
    var box = el("div", cls);
    if (!src) {
      box.classList.add("usr-drawn");
      box.innerHTML = instead;
      return box;
    }
    var img = new Image();
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    img.decoding = "async";
    img.loading = "lazy";
    img.src = src;
    box.appendChild(img);
    return box;
  }

  // goes to an artist's card
  function artistLink(cls, name) {
    var open = el("a", cls);
    open.href = "/artist/" + encodeURIComponent(name);
    open.addEventListener("click", function (e) {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (window.__openArtist && window.__openArtist(name)) e.preventDefault();
    });
    return open;
  }

  function genresOf(artist, most) {
    var genres = el("span", "mx-genres");
    artist.genres.slice(0, most).forEach(function (genre) {
      genres.appendChild(el("span", "", genre));
    });
    return genres;
  }

  function artistCard(artist) {
    var box = el("div", "usr-artist");
    var open = artistLink("usr-open", artist.name);
    var text = el("span", "usr-text");
    open.appendChild(picture("usr-pic", artist.pic, cover(artist.name)));
    text.appendChild(el("strong", "", artist.name));
    if (artist.genres.length) text.appendChild(genresOf(artist, 3));
    open.appendChild(text);
    box.appendChild(open);
    return box;
  }

  // favorites are square pictures; on a listener's page with their genres, the newest one big
  function favoriteTiles(list, wall) {
    var box = el("div", wall ? "usr-wall" : "usr-tiles");
    var first = list.length > 14 ? (wall ? 13 : 12) : list.length;
    function add(artist) {
      var tile = artistLink("usr-tile", artist.name);
      var text = el("span", "usr-cap");
      tile.appendChild(picture("usr-tilepic", artist.pic, cover(artist.name)));
      text.appendChild(el("strong", "", artist.name));
      if (wall && artist.genres.length) text.appendChild(genresOf(artist, 2));
      tile.appendChild(text);
      box.appendChild(tile);
      return tile;
    }
    list.slice(0, first).forEach(add);
    var all = el("div");
    all.appendChild(box);
    if (list.length > first) {
      var more = button("Show all " + list.length, false, function () {
        more.remove();
        list.slice(first).map(add)[0].focus({ preventScroll: true });
      });
      more.classList.add("usr-more");
      all.appendChild(more);
    }
    return all;
  }

  // the coming shows of all their artists, each one once, and per artist the first
  function loadShows(user) {
    var names = user.artists.map(function (artist) {
      return artist.name;
    });
    if (!window.__artistEvents) return Promise.resolve({ rows: [], next: {} });
    return Promise.all(
      names.map(window.__artistEvents).concat(window.__numberedEvents(user.events))
    ).then(
      function (lists) {
        var seen = {};
        var next = {};
        names.forEach(function (name, at) {
          if (lists[at].length) next[name] = lists[at][0];
        });
        var rows = [].concat.apply([], lists).filter(function (event) {
          if (seen[event.num]) return false;
          return (seen[event.num] = true);
        });
        rows.sort(function (a, b) {
          return a.start - b.start;
        });
        // who hides their events hides them everywhere on the page
        return user.hidden.indexOf("events") > -1 && !user.mine
          ? { rows: [], next: {} }
          : { rows: rows, next: next };
      },
      function () {
        return { rows: [], next: {} };
      }
    );
  }

  // a label's artists as a festival poster: who plays next comes first and biggest
  function lineup(user, next) {
    var box = el("div", "usr-lineup");
    var order = user.artists.slice().sort(function (a, b) {
      var one = next[a.name] ? next[a.name].start : Infinity;
      var two = next[b.name] ? next[b.name].start : Infinity;
      return one === two ? a.name.localeCompare(b.name) : one - two;
    });
    [order.slice(0, 3), order.slice(3, 7), order.slice(7)].forEach(function (artists, at) {
      if (!artists.length) return;
      var line = el("div", "usr-line usr-line" + (at + 1));
      artists.forEach(function (artist) {
        var link = artistLink("", artist.name);
        var show = next[artist.name];
        link.appendChild(el("strong", "", artist.name));
        if (show) {
          link.appendChild(
            el(
              "small",
              "",
              show.day.toLocaleDateString("en-US", { month: "short", day: "numeric" })
            )
          );
        }
        line.appendChild(link);
      });
      box.appendChild(line);
    });
    return box;
  }

  /* ---- The pinned song ---- */

  // The player's address and height, or null when the site has none for this song. Nothing of it
  // is loaded before Play is pressed.
  function player(song) {
    if (song.id) {
      var type = song.t === "album" || song.t === "playlist" ? song.t : "track";
      return [
        "https://open.spotify.com/embed/" + type + "/" + song.id,
        type === "track" ? 152 : 352,
      ];
    }
    var url;
    try {
      url = new URL(song.u);
    } catch (_) {
      return null;
    }
    var path = url.pathname;
    var match;
    if (song.p === "YouTube") {
      var video = url.searchParams.get("v") || "";
      var list = url.searchParams.get("list") || "";
      var tube = "https://www.youtube-nocookie.com/embed/";
      if (/^[\w-]{6,20}$/.test(video)) return [tube + video + "?autoplay=1", 0];
      if (/^[\w-]{10,60}$/.test(list)) return [tube + "videoseries?autoplay=1&list=" + list, 0];
    }
    if (song.p === "SoundCloud" && url.hostname !== "on.soundcloud.com")
      return [
        "https://w.soundcloud.com/player/?auto_play=true&url=" + encodeURIComponent(song.u),
        166,
      ];
    if (song.p === "Apple Music")
      return [
        "https://embed.music.apple.com" + path + url.search,
        /[?&]i=/.test(url.search) || /\/song\//.test(path) ? 175 : 450,
      ];
    if (song.p === "Tidal" && (match = /\/(track|album|playlist)\/([\w-]+)/.exec(path)))
      return [
        "https://embed.tidal.com/" + match[1] + "s/" + match[2],
        match[1] === "track" ? 120 : 400,
      ];
    if (song.p === "Mixcloud")
      return [
        "https://player-widget.mixcloud.com/widget/iframe/?hide_cover=1&autoplay=1&feed=" +
          encodeURIComponent(path),
        120,
      ];
    return null;
  }

  var ICONS = {
    play: '<path d="M7 4v16l13-8z" fill="currentColor"/>',
    note: '<path d="M9 5l12-2v14a3.5 3.5 0 1 1-2-3.2V7.5l-8 1.3V19a3.5 3.5 0 1 1-2-3.2z" fill="currentColor"/>',
    paw: '<g fill="currentColor"><circle cx="4.5" cy="11" r="2.3"/><circle cx="9" cy="6" r="2.4"/><circle cx="15" cy="6" r="2.4"/><circle cx="19.5" cy="11" r="2.3"/><path d="M12 10.5c4 0 7 4.5 6.3 7.7-.7 2.7-3.8 1.7-6.3 1.7s-5.6 1-6.3-1.7C5 15 8 10.5 12 10.5z"/></g>',
    star: '<path d="m12 2 3 7 7.5.6-5.7 5 1.7 7.4-6.5-4-6.5 4 1.7-7.4-5.7-5L9 9z" fill="currentColor"/>',
    heart:
      '<path d="M12 21C5 15.5 2.5 12 2.5 8.5a5 5 0 0 1 9.5-2 5 5 0 0 1 9.5 2C21.5 12 19 15.5 12 21z" fill="currentColor"/>',
    moon: '<path d="M15 2.5A10 10 0 1 0 21.5 15 8.5 8.5 0 0 1 15 2.5z" fill="currentColor"/>',
    bolt: '<path d="M14 1.5 4 14h6.5L9 22.5 20 9.5h-7z" fill="currentColor"/>',
    settings:
      '<g fill="none" stroke="currentColor" stroke-width="2.4"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/></g>',
    plus: '<path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="4"/>',
    up: '<path d="m5 15 7-7 7 7" fill="none" stroke="currentColor" stroke-width="3"/>',
    down: '<path d="m5 9 7 7 7-7" fill="none" stroke="currentColor" stroke-width="3"/>',
  };

  function icon(name) {
    var box = el("span", "usr-i");
    box.setAttribute("aria-hidden", "true");
    box.innerHTML = '<svg viewBox="0 0 24 24">' + ICONS[name] + "</svg>";
    return box;
  }

  function songBox(song) {
    var box = el("div", "usr-song");
    var text = el("div", "usr-songt");
    var by = artistLink("", song.artist);
    var from = player(song);
    var play;
    by.textContent = song.artist;
    text.appendChild(el("strong", "", song.name));
    text.appendChild(by);
    box.appendChild(icon("note"));
    box.appendChild(text);
    if (from) {
      play = button("Play", true, function () {
        var frame = el("iframe", "usr-player");
        frame.src = from[0];
        frame.title = song.name;
        frame.allow = "autoplay; encrypted-media; fullscreen";
        frame.referrerPolicy = "strict-origin-when-cross-origin";
        if (from[1]) frame.style.height = from[1] + "px";
        else frame.classList.add("usr-video");
        play.remove();
        box.appendChild(frame);
        box.classList.add("usr-playing");
        frame.focus();
      });
    } else {
      play = el("a", "btn qbtn btn-primary qbtn-lit", "Open");
      play.href = song.u;
      play.target = "_blank";
      play.rel = "noopener noreferrer";
    }
    play.insertBefore(icon("play"), play.firstChild);
    box.appendChild(play);
    return box;
  }

  /* ---- Stamps ---- */

  // only the admin, on a staff account, can put them on or take them off
  var STAMPS = ["paw", "star", "heart", "note", "moon", "bolt"];

  function stamps(user) {
    var box = el("div", "usr-stamps");
    STAMPS.forEach(function (name) {
      var on = user.stamps.indexOf(name) > -1;
      if (!on && !user.stamping) return;
      var one = el(user.stamping ? "button" : "span", "usr-stamp");
      one.appendChild(icon(name));
      if (user.stamping) {
        one.type = "button";
        one.setAttribute("aria-pressed", String(on));
        one.setAttribute("aria-label", "Stamp: " + name);
        one.addEventListener("click", function () {
          one.disabled = true;
          api("account/stamp", { name: user.name, stamp: name }).then(
            function () {
              on = !on;
              one.disabled = false;
              one.setAttribute("aria-pressed", String(on));
              user.stamps = user.stamps
                .filter(function (had) {
                  return had !== name;
                })
                .concat(on ? name : []);
            },
            function (err) {
              one.disabled = false;
              say(err.message);
            }
          );
        });
      } else {
        one.setAttribute("role", "img");
        one.setAttribute("aria-label", name);
      }
      box.appendChild(one);
    });
    return box;
  }

  /* ---- Their picture and banner ---- */

  var PICS = {
    icon: { w: 500, h: 500, out: 500, type: "image/jpeg", title: "Crop picture" },
    banner: { w: 1600, h: 400, out: 1600, type: "image/jpeg", title: "Crop banner" },
  };

  // One of the two. While editing, "draft" holds what is new: a picked picture as a data: URL,
  // "" for a removed one. Nothing is sent before Save.
  function own(kind, user, draft) {
    var box = el("div", "usr-" + (kind === "icon" ? "icon" : "cover"));
    var what = kind === "icon" ? "picture" : "banner";

    function show() {
      var waits = user.waiting[kind];
      var src = waits || user[kind];
      if (draft && draft[kind] !== undefined) {
        src = draft[kind];
        waits = "";
      }
      box.innerHTML = "";
      if (src || kind === "icon") box.appendChild(picture("usr-own", src, FOX));
      if (waits) box.appendChild(el("span", "usr-waits", "Waiting for approval"));
      if (!draft) return;
      var row = el("div", "usr-edit");
      var pick = el("input");
      pick.type = "file";
      pick.accept = "image/*";
      pick.hidden = true;
      pick.addEventListener("change", function () {
        if (pick.files[0]) load(pick.files[0]);
        pick.value = "";
      });
      row.appendChild(pick);
      var change = button(src ? "Change" : "Add", false, function () {
        pick.click();
      });
      change.setAttribute("aria-label", (src ? "Change " : "Add ") + what);
      row.appendChild(change);
      if (src) {
        var remove = button("\u00d7", false, function () {
          draft[kind] = "";
          show();
        });
        remove.setAttribute("aria-label", "Remove " + what);
        row.appendChild(remove);
      }
      box.appendChild(row);
      // the whole picture is the button too
      box.onclick = function (e) {
        if (!row.contains(e.target)) pick.click();
      };
    }

    function load(file) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      say("");
      img.onload = function () {
        window.__crop(PICS[kind], img, function (result) {
          URL.revokeObjectURL(url);
          if (!result) return;
          draft[kind] = result.out;
          show();
        });
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        say("Couldn't read that picture.");
      };
      img.src = url;
    }

    show();
    return box;
  }

  // a line under the head of the profile, "" to clear it
  function say(text) {
    var old = page && page.querySelector(".usr-say");
    if (old) old.remove();
    if (!text || !page) return;
    var line = el("p", "usr-say", text);
    line.setAttribute("role", "alert");
    page.querySelector(".usr-head").after(line);
  }

  // sends what changed, one after the other, and shows the profile again
  function saveProfile(user, draft) {
    var jobs = ["banner", "icon"]
      .filter(function (kind) {
        return draft[kind] !== undefined && (draft[kind] || user[kind] || user.waiting[kind]);
      })
      .map(function (kind) {
        return function () {
          return api("account/picture", { kind: kind, data: draft[kind] }).then(function (now) {
            user.waiting[kind] = now.waiting ? now.url : "";
            if (!now.waiting) user[kind] = now.url;
            delete draft[kind];
          });
        };
      });
    if (draft.display.trim() !== user.display) {
      jobs.unshift(function () {
        return api("account/display", { display: draft.display }).then(function (now) {
          user.display = draft.display = window.__profileName = now.display;
          if (window.__pageTitle && userName()) window.__pageTitle(now.display);
        });
      });
    }
    var requested = false;
    if (draft.kind !== user.kind || (user.wanted && draft.touched)) {
      jobs.push(function () {
        return api("account/kind", { kind: draft.kind }).then(function (now) {
          user.kind = now.kind;
          user.wanted = now.wanted;
          requested = !!now.wanted;
        });
      });
    }
    var more = {};
    if (draft.links) more.links = draft.links;
    if (draft.pin !== undefined) more.pin = draft.pin;
    if (Object.keys(more).length) {
      jobs.push(function () {
        return api("account/profile", more);
      });
    }
    say("");
    asked = null; // what was known about the account is old now
    page.classList.add("usr-saving");
    jobs
      .reduce(function (before, job) {
        return before.then(job);
      }, Promise.resolve())
      .then(
        function () {
          var saved = Object.keys(more).length ? reload() : drawUser(user);
          return Promise.resolve(saved).then(function () {
            if (requested) say("Request sent.");
          });
        },
        function (err) {
          say(err.message);
        }
      )
      .then(function () {
        if (page) page.classList.remove("usr-saving");
      });
  }

  // given out by the admin; the message shows on hover, focus or tap
  function badges(list) {
    var row = el("div", "usr-badges");
    list.forEach(function (badge) {
      var node = el(badge.note ? "button" : "span", "usr-badge", badge.text);
      node.style.setProperty("--badge", badge.color);
      if (badge.note) {
        node.type = "button";
        node.addEventListener("click", function () {
          node.focus(); // Safari doesn't focus a clicked button
        });
      }
      row.appendChild(node);
      if (badge.note) {
        var note = el("span", "usr-note", badge.note);
        note.setAttribute("role", "tooltip");
        note.id = "usrNote" + row.childNodes.length;
        node.setAttribute("aria-describedby", note.id);
        row.appendChild(note);
      }
    });
    return row;
  }

  /* ---- Drawing the page ---- */

  // Everything a profile page is made from. "self" is your own account, {} when signed out.
  var self = {};

  function load(name) {
    // is it your own? Only asked when this browser is signed in
    var me = hinted()
      ? api("account").catch(function () {
          return {};
        })
      : Promise.resolve({});
    return Promise.all([api("user?name=" + encodeURIComponent(name)), me]).then(function (got) {
      var user = got[0];
      self = got[1].name ? got[1] : {};
      user.mine = self.name === user.name;
      user.wanted = user.mine ? self.wanted : "";
      user.waiting = user.mine ? self.waiting : {};
      return user;
    });
  }

  function reload() {
    var shown = page;
    return load(page.dataset.name).then(
      function (user) {
        if (page === shown) drawUser(user);
      },
      function () {}
    );
  }

  function look(user) {
    return user.kind === "label" ? "poster" : user.kind === "artist" ? "plain" : "fan";
  }

  // a heading with a count, and on your own page with buttons
  function heading(text, count, buttons, secret) {
    var row = el("div", "usr-hd");
    row.appendChild(el("h2", "", text));
    if (count) row.appendChild(el("b", "", count));
    if (secret) row.appendChild(el("span", "usr-secret", "Only me"));
    if (buttons && buttons.length) {
      var box = el("span", "usr-hb");
      buttons.forEach(function (btn) {
        box.appendChild(btn);
      });
      row.appendChild(box);
    }
    return row;
  }

  function requestButton(path, what) {
    var btn = button("Request", false, function () {
      location.href = path;
    });
    btn.insertBefore(icon("plus"), btn.firstChild);
    btn.setAttribute("aria-label", "Request " + what);
    return btn;
  }

  // one artist opens right away, with more there is a list to pick from
  function editArtists() {
    if (self.artists.length === 1) return window.__changeArtist(self.artists[0]);
    artists(card("Edit artist"), self.artists);
  }

  function topGenres(list) {
    var count = {};
    list.forEach(function (artist) {
      artist.genres.forEach(function (genre) {
        count[genre] = (count[genre] || 0) + 1;
      });
    });
    var names = Object.keys(count)
      .sort(function (a, b) {
        return count[b] - count[a] || a.localeCompare(b);
      })
      .slice(0, 5);
    if (!names.length) return null;
    var box = el("div", "usr-top");
    var bars = el("ul", "usr-bars");
    box.appendChild(heading("Top genres"));
    names.forEach(function (name) {
      var bar = el("li");
      bar.style.setProperty("--part", count[name] / count[names[0]]);
      bar.appendChild(el("span", "", name));
      bar.appendChild(el("b", "", count[name]));
      bars.appendChild(bar);
    });
    box.appendChild(bars);
    return box;
  }

  // each part of the page: fills "box", or leaves it empty when there is nothing to show
  var PARTS = {
    song: function (user, box, secret) {
      if (!user.song) return;
      box.appendChild(heading("Pinned song", 0, null, secret));
      box.appendChild(songBox(user.song));
    },

    artists: function (user, box, secret, shows) {
      var own = user.mine && user.kind !== "listener";
      var empty = !user.artists.length && (user.kind === "artist" || user.kind === "label");
      if (!user.artists.length && !own && !(empty && !user.events.length)) return;
      var buttons = [];
      if (own) {
        if (self.artists.length) buttons.push(button("Edit", false, editArtists));
        buttons.push(requestButton("/music/index/request/", "artist"));
      }
      if (look(user) !== "poster") {
        box.appendChild(heading("Artists", user.artists.length, buttons, secret));
        var grid = el("div", "usr-grid");
        user.artists.forEach(function (artist) {
          grid.appendChild(artistCard(artist));
        });
        box.appendChild(grid);
        if (empty) box.appendChild(el("p", "usr-none", "No artists yet."));
        return;
      }
      if (own || secret) box.appendChild(heading("Artists", user.artists.length, buttons, secret));
      if (empty) box.appendChild(el("p", "usr-none", "No artists yet."));
      if (!user.artists.length) return;
      shows.then(function (found) {
        box.appendChild(lineup(user, found.next));
      });
    },

    events: function (user, box, secret, shows) {
      var own = user.mine && user.kind !== "listener";
      var buttons = own ? [requestButton("/music/events/request", "event")] : [];
      shows.then(function (found) {
        if (!found.rows.length && !own) return;
        box.appendChild(heading("Upcoming events", found.rows.length, buttons, secret));
        var list = el("div", look(user) === "poster" ? "usr-events usr-tickets" : "usr-events");
        box.appendChild(list);
        found.rows.slice(0, 12).forEach(function (event) {
          event.row(list);
        });
      });
    },

    favorites: function (user, box, secret) {
      if (!user.favorites.length) return;
      box.appendChild(heading("Favorite artists", user.favorites.length, null, secret));
      box.appendChild(favoriteTiles(user.favorites, look(user) === "fan"));
    },

    stamps: function (user, box, secret) {
      if (!user.stamps.length && !user.stamping) return;
      box.appendChild(heading("Stamps", user.stamps.length, null, secret));
      box.appendChild(stamps(user));
    },
  };

  /* ---- The editor's own fields ---- */

  var SITES = [
    "Bluesky",
    "Telegram",
    "Twitter",
    "Instagram",
    "FurAffinity",
    "Twitch",
    "YouTube",
    "SoundCloud",
  ];

  function linkFields(draft) {
    var box = el("div", "usr-sites");
    SITES.forEach(function (site) {
      var row = el("label", "usr-site");
      var input = el("input");
      var had = self.links.filter(function (link) {
        return link.site === site;
      })[0];
      input.type = "text";
      input.maxLength = 200;
      input.autocomplete = "off";
      input.autocapitalize = "none";
      input.spellcheck = false;
      input.placeholder = "@name";
      input.value = had ? had.name : "";
      input.addEventListener("input", function () {
        draft.links = [].map
          .call(box.querySelectorAll("input"), function (one, at) {
            return { site: SITES[at], name: one.value.trim() };
          })
          .filter(function (link) {
            return link.name;
          });
      });
      row.appendChild(el("span", "", site));
      row.appendChild(input);
      box.appendChild(row);
    });
    return box;
  }

  // an artist, then one of their songs
  function songField(user, draft) {
    var box = el("div", "usr-pin");
    var now = user.song;

    function chosen(text) {
      box.innerHTML = "";
      var row = el("div", "usr-pinned");
      row.appendChild(icon("note"));
      row.appendChild(el("span", "", text));
      var change = button("Change", false, choose);
      var drop = button("\u00d7", false, function () {
        draft.pin = null;
        choose();
      });
      drop.setAttribute("aria-label", "Remove pinned song");
      row.appendChild(change);
      row.appendChild(drop);
      box.appendChild(row);
    }

    function choose() {
      var songs = el("div", "acct-sug usr-songs");
      var last = "";
      var field = artistField(function (name) {
        if (name === last) return;
        last = name;
        songs.innerHTML = "";
        if (!name) return;
        fetch("/api/artist?name=" + encodeURIComponent(name))
          .then(function (res) {
            return res.json();
          })
          .then(
            function (info) {
              if (last !== name) return;
              var list = info.songs || [];
              if (!list.length) songs.appendChild(el("p", "usr-none", "No songs yet."));
              list.forEach(function (song) {
                var pick = el("button", "", song.n);
                pick.type = "button";
                pick.addEventListener("click", function () {
                  draft.pin = { artist: name, song: song.id || song.u };
                  chosen(song.n + " \u00b7 " + name);
                });
                songs.appendChild(pick);
              });
            },
            function () {}
          );
      });
      box.innerHTML = "";
      box.appendChild(field.input);
      box.appendChild(field.list);
      box.appendChild(songs);
    }

    if (now) chosen(now.name + " \u00b7 " + now.artist);
    else choose();
    return box;
  }

  function links(user) {
    var row = el("div", "usr-links");
    user.links.forEach(function (link) {
      var node = el("a", "", link.site);
      node.href = link.url;
      node.target = "_blank";
      node.rel = "noopener noreferrer nofollow";
      row.appendChild(node);
    });
    return row;
  }

  // the head: name, @username, type, badges and links. With a "draft" it is the editor.
  function titleOf(user, draft) {
    var title = el("div", "usr-title");
    var meta = el("div", "usr-meta");
    if (draft) {
      var name = el("input", "usr-name");
      name.type = "text";
      name.maxLength = 30;
      name.autocomplete = "off";
      name.spellcheck = false;
      name.value = draft.display;
      name.placeholder = user.name;
      name.setAttribute("aria-label", "Display name");
      name.addEventListener("input", function () {
        draft.display = name.value;
      });
      name.addEventListener("keydown", function (e) {
        if (e.key === "Enter") saveProfile(user, draft);
      });
      title.appendChild(name);
      if (user.kind !== STAFF) {
        title.appendChild(
          kinds(
            draft.kind,
            function (kind) {
              draft.kind = kind;
              draft.touched = true;
            },
            user.wanted
          )
        );
      }
    } else {
      var head = el("h1", "", user.display);
      head.style.setProperty("--len", Math.max([].concat(Array.from(user.display)).length, 6));
      title.appendChild(head);
      window.__copyLink(head, location.origin + "/user/" + user.name, user.display);
    }
    meta.appendChild(el("span", "usr-at", "@" + user.name));
    if (!draft || user.kind === STAFF) {
      meta.appendChild(
        el(
          "span",
          "usr-type" + (user.kind === STAFF ? " usr-staff" : ""),
          user.kind === STAFF ? "Staff" : KINDS[user.kind]
        )
      );
    }
    title.appendChild(meta);
    if (user.badges.length && look(user) !== "fan") meta.appendChild(badges(user.badges));
    if (user.links.length && !draft) title.appendChild(links(user));
    return title;
  }

  // labels that want to show one of your artists
  function asks(user) {
    var waits = function (one) {
      return !one.ok;
    };
    if (!user.mine || !self.labels.some(waits)) return null;
    var box = el("div", "usr-asks");
    box.appendChild(heading("Labels asking"));
    box.appendChild(
      labelRows(self, waits, reload, function (err) {
        say(err.message);
      })
    );
    return box;
  }

  function setColor(name) {
    page.style.setProperty("--usr", "var(--tc-" + name + ")");
  }

  function drawUser(user, draft) {
    var style = look(user);
    page.innerHTML = "";
    page.className = "wrap usr-page usr-" + style + (draft ? " usr-editing" : "");
    page.dataset.name = user.name;
    setColor(user.color);
    page.appendChild(own("banner", user, draft));

    var body = el("div", "usr-body");
    var head = el("div", "usr-head");
    var tools = el("div", "usr-tools");
    var rest = el("div", "usr-rest");
    var face = own("icon", user, draft);

    if (draft) {
      tools.appendChild(
        button("Save", true, function () {
          saveProfile(user, draft);
        })
      );
      tools.appendChild(
        button("Cancel", false, function () {
          drawUser(user);
        })
      );
    } else if (user.mine) {
      tools.appendChild(
        button("Edit profile", true, function () {
          drawUser(user, { display: user.display, kind: user.kind });
          window.scrollTo(0, 0);
          if (matchMedia("(hover: hover)").matches)
            page.querySelector(".usr-name").focus({ preventScroll: true });
        })
      );
      var gear = button("", false, function () {
        drawSettings();
      });
      gear.className += " usr-gear";
      gear.setAttribute("aria-label", "Settings");
      gear.title = "Settings";
      gear.appendChild(icon("settings"));
      tools.appendChild(gear);
    }

    var title = titleOf(user, draft);
    if (style === "fan") {
      // the picture with type and badges stands to the left of everything
      var side = el("div", "usr-side");
      var frame = el("div", "usr-card");
      frame.appendChild(face);
      frame.appendChild(
        user.kind === STAFF
          ? el("div", "usr-bar usr-bar-staff", "Staff")
          : el("div", "usr-bar", KINDS[user.kind])
      );
      if (user.badges.length) frame.appendChild(badges(user.badges));
      side.appendChild(frame);
      var genres = topGenres(user.favorites);
      if (genres) side.appendChild(genres);
      body.appendChild(side);
    } else head.appendChild(face);
    head.appendChild(title);
    if (tools.firstChild) head.appendChild(tools);
    body.appendChild(head);
    page.appendChild(body);

    if (draft) {
      var fields = el("div", "usr-fields");
      fields.appendChild(heading("Links"));
      fields.appendChild(linkFields(draft));
      fields.appendChild(heading("Pinned song"));
      fields.appendChild(songField(user, draft));
      body.appendChild(fields);
    }
    var waiting = !draft && asks(user);
    if (waiting) body.appendChild(waiting);

    // everything below is only looked at while editing
    rest.inert = !!draft;
    body.appendChild(rest);
    var shows = loadShows(user);
    user.order.forEach(function (name) {
      if (draft && name === "song") return;
      var box = el("section", "usr-part usr-part-" + name);
      var secret = user.mine && user.hidden.indexOf(name) > -1;
      if (secret) box.classList.add("usr-hidden");
      rest.appendChild(box);
      PARTS[name](user, box, secret, shows);
    });
  }

  /* ---- Settings ---- */

  var SECTIONS = {
    song: "Pinned song",
    artists: "Artists",
    events: "Upcoming events",
    favorites: "Favorite artists",
    stamps: "Stamps",
  };
  var COLORS = ["hi", "cyan", "accent", "accent2", "grad-mid", "ice"];

  function setRow(text, nodes) {
    var row = el("div", "usr-set");
    row.appendChild(el("strong", "", text));
    nodes.forEach(function (node) {
      row.appendChild(node);
    });
    return row;
  }

  function drawSettings(note) {
    var shown = page;
    page.classList.add("usr-saving");
    load(page.dataset.name).then(
      function (user) {
        if (page !== shown) return;
        if (!user.mine) return drawUser(user);
        settings(user);
        if (note) say(note);
        else window.scrollTo(0, 0);
      },
      function (err) {
        page.classList.remove("usr-saving");
        say(err.message);
      }
    );
  }

  function settings(user) {
    var order = user.order.filter(function (name) {
      if (name === "stamps") return user.hasStamps;
      return name !== "artists" || user.kind !== "listener";
    });
    var hidden = user.hidden.slice();
    var color = user.color;

    page.innerHTML = "";
    page.className = "wrap usr-page usr-setting";
    page.dataset.name = user.name;
    setColor(color);
    var body = el("div", "usr-body");
    var head = el("div", "usr-head");
    var face = el("div", "usr-icon");
    var title = el("div", "usr-title");
    var tools = el("div", "usr-tools");
    var save = button("Save", true, function () {
      page.classList.add("usr-saving");
      api("account/profile", {
        sections: { order: order, hidden: hidden },
        color: color,
      }).then(reload, failed);
    });
    save.disabled = true;
    face.appendChild(picture("usr-own", user.waiting.icon || user.icon, FOX));
    title.appendChild(el("h1", "", "Settings"));
    title.appendChild(el("span", "usr-at", "@" + user.name));
    tools.appendChild(save);
    tools.appendChild(
      button("Back", false, function () {
        drawUser(user);
      })
    );
    [face, title, tools].forEach(function (node) {
      head.appendChild(node);
    });
    body.appendChild(head);

    function failed(err) {
      page.classList.remove("usr-saving");
      say(err.message);
    }
    function group(name, nodes) {
      var box = el("section");
      box.appendChild(heading(name));
      nodes.forEach(function (node) {
        box.appendChild(node);
      });
      return box;
    }

    /* what is shown, and in which order */
    var list = el("div");
    function drawSections(focus) {
      list.innerHTML = "";
      order.forEach(function (name, at) {
        var moves = [
          ["up", -1],
          ["down", 1],
        ].map(function (item) {
          var btn = el("button", "usr-move");
          btn.type = "button";
          btn.appendChild(icon(item[0]));
          btn.setAttribute("aria-label", "Move " + SECTIONS[name] + " " + item[0]);
          btn.disabled = !order[at + item[1]];
          btn.addEventListener("click", function () {
            order[at] = order[at + item[1]];
            order[at + item[1]] = name;
            save.disabled = false;
            drawSections([name, item[0]]);
          });
          btn.dataset.move = name + " " + item[0];
          return btn;
        });
        var who = el("span", "usr-who");
        ["Everyone", "Only me"].forEach(function (text, secret) {
          var btn = el("button", "", text);
          btn.type = "button";
          btn.setAttribute("aria-pressed", String(hidden.indexOf(name) > -1 === !!secret));
          btn.setAttribute("aria-label", SECTIONS[name] + ": " + text);
          btn.addEventListener("click", function () {
            hidden = hidden.filter(function (one) {
              return one !== name;
            });
            if (secret) hidden.push(name);
            save.disabled = false;
            [].forEach.call(who.children, function (other) {
              other.setAttribute("aria-pressed", String(other === btn));
            });
          });
          who.appendChild(btn);
        });
        var row = setRow(SECTIONS[name], [who]);
        row.insertBefore(moves[1], row.firstChild);
        row.insertBefore(moves[0], row.firstChild);
        list.appendChild(row);
      });
      if (!focus) return;
      var same = list.querySelector('[data-move="' + focus.join(" ") + '"]');
      if (same.disabled) same = same.parentNode.querySelector(".usr-move:not(:disabled)");
      if (same) same.focus({ preventScroll: true });
    }
    drawSections();

    var colors = el("div", "usr-colors");
    COLORS.forEach(function (name, at) {
      var btn = el("button");
      btn.type = "button";
      btn.style.setProperty("--one", "var(--tc-" + name + ")");
      btn.setAttribute("aria-pressed", String(name === color));
      btn.setAttribute("aria-label", "Color " + (at + 1));
      btn.addEventListener("click", function () {
        color = name;
        setColor(name);
        save.disabled = false;
        [].forEach.call(colors.children, function (other) {
          other.setAttribute("aria-pressed", String(other === btn));
        });
      });
      colors.appendChild(btn);
    });

    /* the account itself */
    var form = el("form", "usr-rename");
    var input = el("input");
    var change = button("Change", false, function () {});
    input.type = "text";
    input.maxLength = 20;
    input.autocomplete = "off";
    input.autocapitalize = "none";
    input.spellcheck = false;
    input.value = user.name;
    input.setAttribute("aria-label", "Username");
    input.addEventListener("input", function () {
      var plain = input.value.replace(/[^a-z0-9_]/gi, "");
      if (plain !== input.value) input.value = plain;
      change.disabled = plain === user.name || plain.length < 3;
    });
    change.type = "submit";
    change.disabled = true;
    form.appendChild(el("span", "usr-at", "@"));
    form.appendChild(input);
    form.appendChild(change);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (change.disabled) return;
      var name = input.value;
      if (!confirm("Change to @" + name + "? You can change it again in 30 days.")) return;
      page.classList.add("usr-saving");
      api("account/rename", { name: name }).then(function (now) {
        asked = null;
        page.dataset.name = now.name;
        history.replaceState(history.state, "", "/user/" + now.name);
        drawSettings("Saved.");
      }, failed);
    });

    var ways = [];
    (offered || "").split(" ").forEach(function (p) {
      if (!NAMES[p]) return;
      if (self.logins.indexOf(NAMES[p]) < 0) {
        var add = el("a", "btn qbtn", "Add");
        add.href = "/login/" + p + "?add&to=" + encodeURIComponent("/user/" + user.name);
        add.setAttribute("aria-label", "Add " + NAMES[p]);
        ways.push(setRow(NAMES[p], [add]));
        return;
      }
      var drop = button("Remove", false, function () {
        if (!confirm("Stop logging in with " + NAMES[p] + "?")) return;
        api("account/unlogin", { p: p }).then(function () {
          drawSettings(NAMES[p] + " removed.");
        }, failed);
      });
      drop.classList.add("usr-red");
      drop.setAttribute("aria-label", "Remove " + NAMES[p]);
      drop.disabled = self.logins.length < 2 && !self.password;
      ways.push(setRow(NAMES[p], [drop]));
    });
    if (self.password) ways.push(setRow("Password", [button("Change", false, changePassword)]));
    ways.push(
      setRow("Recovery code", [
        button(self.code ? "New code" : "Create", false, function () {
          if (self.code && !confirm("Make a new code? The old one stops working.")) return;
          api("account/code", {}).then(function (now) {
            showCode(now.code, function () {
              close();
              drawSettings("Saved.");
            });
          }, failed);
        }),
      ])
    );

    var end = el("div", "usr-end");
    end.appendChild(
      button("Log out everywhere", false, function () {
        leave("account/logout", { all: true }, failed);
      })
    );
    var gone = button("Delete account", false, function () {
      if (!confirm("Delete your account? This can't be undone. Your artists stay listed.")) return;
      api("account/delete", {}).then(function () {
        hint(false);
        location.href = "/";
      }, failed);
    });
    gone.classList.add("usr-red");
    end.appendChild(gone);

    var both = el("div", "usr-settings");
    var left = el("div");
    var right = el("div");
    left.appendChild(group("Sections", [list]));
    left.appendChild(group("Color", [colors]));
    right.appendChild(group("Username", [form]));
    right.appendChild(group("Logins", ways));
    right.appendChild(end);
    both.appendChild(left);
    both.appendChild(right);
    body.appendChild(both);
    page.appendChild(body);
  }

  var watch = null;

  function showUser(name, straight) {
    page = el("div", "wrap usr-page usr-loading");
    page.setAttribute("aria-busy", "true");
    page.dataset.name = name;
    page.innerHTML =
      '<div class="usr-cover"></div><div class="usr-body"><div class="usr-head"><div class="usr-icon"></div></div></div>';
    music.appendChild(page);
    // the page gets longer once everything has arrived, or while it is edited
    if (window.ResizeObserver && window.__scrollFit) {
      if (watch) watch.disconnect();
      watch = new ResizeObserver(function () {
        requestAnimationFrame(window.__scrollFit);
      });
      watch.observe(page);
    }
    music.classList.add("usr-on");
    document.documentElement.classList.add("on-profile");
    window.scrollTo(0, 0);

    load(name).then(
      function (user) {
        if (!page) return;
        page.removeAttribute("aria-busy");
        // an address from before they changed their username, or from the Settings button
        if (userName() && (userName() !== user.name || straight))
          history.replaceState(history.state, "", "/user/" + user.name);
        if (straight && user.mine) settings(user);
        else drawUser(user);
        window.__profileName = user.display;
        if (window.__pageTitle && userName()) window.__pageTitle(user.display);
      },
      function (err) {
        if (!page) return;
        page.classList.remove("usr-loading");
        page.innerHTML = "";
        page.appendChild(
          el("p", "usr-none", err.status === 404 ? "This account doesn't exist." : err.message)
        );
      }
    );
  }

  // an artist's card opens over the profile, anything else leaves it
  function follow() {
    var name = userName();
    if (page && !name && !/^\/artist\//.test(location.pathname)) {
      if (watch) watch.disconnect();
      page.remove();
      page = null;
      music.classList.remove("usr-on");
      document.documentElement.classList.remove("on-profile");
      window.__profileName = "";
      window.__mxHome = "";
    } else if (!page && name) showUser(name);
  }
  window.addEventListener("hashchange", follow);
  window.addEventListener("popstate", follow);

  /* ---- The menu ---- */

  if (userName()) showUser(userName(), /[?&]settings\b/.test(location.search));

  // someone who can't log in: at most the error they came back with
  if (!offered) {
    if (state && ERRORS[state[1]]) message(card("Log in"), ERRORS[state[1]]);
    return;
  }

  var label = el("a", "navlink nav-acct", hinted() ? "Account" : "Log in");
  label.href = "#";
  label.setAttribute("role", "button");
  label.addEventListener("click", function (e) {
    e.preventDefault();
    e.stopPropagation();
    var menu = document.getElementById("menuBtn");
    if (menu && menu.getAttribute("aria-expanded") === "true") menu.click();
    show();
  });
  document.getElementById("pill").appendChild(label);
  window.dispatchEvent(new Event("resize"));

  if (state) show(ERRORS[state[1]]);

  /* ---- Your own events ---- */

  // the number to edit an event by when it's yours (a tour's own for one of its dates), or 0
  window.__myEvent = function (num) {
    if (!hinted()) return Promise.resolve(0);
    asked = asked || api("account");
    return asked.then(
      function (me) {
        var mine = (me.events || []).filter(function (event) {
          return event.num === num || event.nums.indexOf(num) > -1;
        })[0];
        return mine ? mine.num : 0;
      },
      function () {
        asked = null;
        return 0;
      }
    );
  };
  if (window.__markMine) window.__markMine();

  /* ---- The heart on an artist's card ---- */

  // draws an own profile again when a favorite changed while it is open
  function refresh(me) {
    if (page && page.dataset.name === me.name && !/usr-(editing|setting)/.test(page.className))
      reload();
  }

  window.__heart = function (name, btn) {
    btn.hidden = !offered;
    btn.disabled = false;

    function paint(on) {
      btn.setAttribute("aria-pressed", String(on));
      btn.title = on ? "Remove from favorites" : "Add to favorites";
      btn.setAttribute("aria-label", btn.title);
    }
    paint(false);
    btn.onclick = function () {
      show();
    };
    if (!offered || !hinted()) return;
    asked = asked || api("account");
    asked.then(
      function (me) {
        if (!me.name || btn.dataset.for !== name) return;
        var at = me.favorites.indexOf(name);
        paint(at > -1);
        btn.onclick = function () {
          var on = me.favorites.indexOf(name) < 0;
          paint(on);
          btn.disabled = true;
          api("account/favorite", { artist: name, on: on })
            .then(
              function () {
                if (on) me.favorites.unshift(name);
                else me.favorites.splice(me.favorites.indexOf(name), 1);
                refresh(me);
              },
              function (err) {
                if (btn.dataset.for !== name) return;
                paint(!on);
                btn.title = err.message;
              }
            )
            .then(function () {
              if (btn.dataset.for === name) btn.disabled = false;
            });
        };
      },
      function () {
        asked = null;
      }
    );
  };

  // a card that was open before this file had loaded
  var early = document.querySelector(".mx-fav[data-for]");
  if (early) window.__heart(early.dataset.for, early);
})();
