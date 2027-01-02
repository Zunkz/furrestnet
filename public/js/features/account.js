// Signing in, your own account, and the profile pages (/profile/<name>).
// The server puts data-login on the page for visitors who can use it; without it only the profiles work.
(function () {
  var offered = document.documentElement.getAttribute("data-login");
  var state = /[?&]account=(\w+)/.exec(location.search); // back from Discord or Google
  if (state) {
    var rest = location.search.replace(/([?&])account=\w+&?/, "$1").replace(/[?&]$/, "");
    history.replaceState(history.state, "", location.pathname + rest + location.hash);
  }

  var NAMES = { discord: "Discord", google: "Google", fluxer: "Fluxer" };
  var LOGIN_ICONS = {
    discord: "social-discord.svg",
    google: "login-google.png",
    fluxer: "social-fluxer.png",
  };
  var HINT = "furrest-account"; // "1" while signed in. Never the name: others may use this browser
  var ERRORS = {
    error: "That didn't work. Try again.",
    lost: "Your browser lost the login. Open furrest.net in Chrome or Safari and try again.",
    banned: "This account is banned.",
    wait: "Too many tries. Wait a few minutes.",
    used: "That login already has an account.",
    closed: "Accounts are closed right now.",
    invite: "This link was already used or has expired.",
  };

  // the reason in the address; a suspension comes with when it ends
  function reason(key) {
    var from = /^failed_(\w+)$/.exec(key);
    if (from) return (NAMES[from[1]] || "The login") + " didn't finish the login. Try again.";
    var ends = /^suspended_(\d+)$/.exec(key);
    if (!ends) return ERRORS[key];
    var until = Number(ends[1]);
    return (
      "This account is suspended" +
      (until
        ? " until " + new Date(until).toLocaleDateString("en-US", { dateStyle: "medium" })
        : "") +
      "."
    );
  }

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

  var who = ""; // your username, once the server said it

  function hint(on) {
    var was = hinted();
    asked = null;
    if (!on) {
      who = "";
      window.__look("", true);
    }
    try {
      if (on) localStorage.setItem(HINT, "1");
      else localStorage.removeItem(HINT);
    } catch (_) {}
    dropMenu(false);
    if (was !== hinted()) drawLabel();
  }

  function api(path, body) {
    var form = window.FormData && body instanceof FormData; // with pictures
    return fetch("/api/" + path, {
      method: body ? "POST" : "GET",
      cache: "no-store",
      headers: form
        ? { "X-Account": "1" }
        : body
          ? { "Content-Type": "application/json", "X-Account": "1" }
          : {},
      body: form ? body : body ? JSON.stringify(body) : undefined,
    }).then(function (res) {
      return res
        .json()
        .catch(function () {
          return {}; // an error page of the network
        })
        .then(function (data) {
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
    state = null;
    old.close();
    old.remove();
  }

  function close() {
    var finish = done;
    done = null;
    hide();
    if (finish) finish();
  }

  // the login window has an address of its own; "from" is the page it was opened on
  var LOGIN = "/login";
  var from = location.pathname;

  function onLogin() {
    return /^\/login\/?$/.test(location.pathname);
  }

  function loginCard(title) {
    return card(title, true);
  }

  // "stays": Back doesn't close it either
  function card(title, login, stays) {
    var box = pop;
    if (!box) {
      box = pop = el("dialog", "mx-prof acct");
      box.setAttribute("aria-labelledby", "acctTitle");
      box.addEventListener("click", function (e) {
        if (e.target === box && !box.dataset.keep) close();
      });
      var at = null; // what had the cursor before Escape
      box.addEventListener("cancel", function (e) {
        e.preventDefault();
        at = document.activeElement;
        if (!box.dataset.keep) close();
      });
      // however the browser closed it
      box.addEventListener("close", function () {
        if (pop !== box) return;
        // a second Escape closes it no matter what
        if (!box.dataset.keep) return close();
        box.showModal();
        if (at && box.contains(at)) at.focus(); // not on the x, where a space would close it
      });
      document.body.appendChild(box);
      box.showModal();
      if (window.__layer && !stays) {
        if (login) from = onLogin() ? "/" : location.pathname;
        // the server's title was the login window's
        if (login && onLogin())
          window.addEventListener(
            "popstate",
            function () {
              if (window.__pageTitle && !onLogin()) window.__pageTitle("");
            },
            { once: true }
          );
        done = window.__layer(
          function () {
            done = null;
            hide();
          },
          // opened by its address, closing it leads to the home page
          login ? { open: LOGIN, base: onLogin() ? "/" : undefined } : undefined
        );
      }
    }

    delete box.dataset.keep;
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
      box.querySelector(".acct-title").after(line);
    }
    line.textContent = text;
  }

  // the login buttons, without the ones already connected
  function logins(box, have, prefix) {
    var row = el("div", prefix ? "acct-row" : "acct-with");
    offered.split(" ").forEach(function (p) {
      if (!NAMES[p] || have.indexOf(NAMES[p]) > -1) return;
      var link = el("a", prefix ? "btn qbtn" : "", prefix ? prefix + NAMES[p] : "");
      if (!prefix) {
        var icon = el("img");
        icon.src = "/assets/icons/" + LOGIN_ICONS[p];
        icon.alt = NAMES[p];
        icon.title = NAMES[p];
        link.appendChild(icon);
      }
      link.href =
        "/login/" +
        p +
        "?to=" +
        encodeURIComponent(onLogin() ? from : location.pathname) +
        (prefix ? "&add" : "");
      row.appendChild(link);
    });
    if (row.firstChild) box.appendChild(row);
  }

  function artists(box, names, again, failed) {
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
            if (!closeSettings()) return;
            // after the closed card has left the history
            setTimeout(function () {
              window.__changeArtist(name);
            }, 60);
          })
        );
      }
      var drop = button("\u00d7", false, function () {
        if (!confirm("Stop managing " + name + "?")) return;
        api("account/unlink", { artist: name }).then(again, failed);
      });
      drop.classList.add("usr-x", "usr-red");
      drop.setAttribute("aria-label", "Stop managing " + name);
      row.appendChild(drop);
      list.appendChild(row);
    });
    box.appendChild(el("h3", "", "Artist profiles"));
    box.appendChild(list);
  }

  function linked(box, events) {
    if (!events.length) return;
    var list = el("div", "acct-artists");
    events.forEach(function (event) {
      var row = el("div");
      var link = el("a", "", event.title);
      var edit = el("a", "btn qbtn", "Edit");
      link.href = "/events/" + event.num;
      edit.href = "/events/request?edit=" + event.num;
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

  // asks for an artist that is in the index already: to manage it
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
          close();
          asked = null;
          say("Request sent.");
          if (editing) editing.lists();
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
      if (item[0] === "\u00d7") btn.classList.add("usr-x", "usr-red");
      if (item[2]) btn.setAttribute("aria-label", item[2]);
      row.appendChild(btn);
    });
    return row;
  }

  /* ---- Your account ---- */

  // opens next to the form, so nothing typed gets lost
  function privacyLink() {
    var link = el("a", "acct-priv", "Profile Privacy");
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
    box.dataset.keep = "1"; // only Done closes it
    box.querySelector(".mx-prof-x").remove();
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
    box.appendChild(el("p", "acct-once", "Save it now. It won't be shown again."));
    row.appendChild(copy);
    row.appendChild(button("Done", false, then));
    box.appendChild(row);
  }

  // the way in without Discord or Google
  function codeForm(box) {
    var form = el("form", "acct-pass");
    var send = button("Log in", true, function () {});
    var fields = [
      ["@username", "Username", "text", "username"],
      ["Recovery code", "Recovery code", "password", "current-password"],
    ].map(function (item) {
      var input = el("input");
      input.type = item[2];
      input.required = true;
      input.autocomplete = item[3];
      input.autocapitalize = "none";
      input.spellcheck = false;
      input.placeholder = item[0];
      input.setAttribute("aria-label", item[1]);
      form.appendChild(input);
      return input;
    });
    send.type = "submit";
    form.appendChild(send);
    box.appendChild(form);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      send.disabled = true;
      api("account/recover", { name: fields[0].value.trim(), code: fields[1].value }).then(
        function () {
          arrived();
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
    var box = loginCard(state && state[1] === "join" ? "Create account" : "Log in");
    if (!state || state[1] !== "join") {
      codeForm(box);
    }
    logins(box, [], "");
    box.appendChild(privacyLink());
    if (problem) message(box, problem);
  }

  var KINDS = { listener: "User", artist: "Musician" };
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

  // Which card someone who becomes an artist is on: { node, answer() }. The answer is a name, ""
  // when they aren't listed, or null while there is none.
  function whichCard() {
    var node = el("div", "usr-which");
    var none = button("Not listed", false, function () {
      set(none.getAttribute("aria-pressed") !== "true");
      if (none.getAttribute("aria-pressed") === "true") field.input.value = "";
    });
    var field = artistField(function () {
      if (field && field.input.value) set(false);
    });
    function set(on) {
      none.setAttribute("aria-pressed", String(on));
    }
    set(false);
    var row = el("div", "usr-whichrow");
    row.appendChild(field.input);
    row.appendChild(none);
    node.appendChild(el("span", "usr-ask", "Which artist card is yours?"));
    node.appendChild(row);
    node.appendChild(field.list);
    return {
      node: node,
      answer: function () {
        return none.getAttribute("aria-pressed") === "true" ? "" : field.known() || null;
      },
    };
  }
  var PICK_CARD = "Pick your artist card, or Not listed.";

  function birthday() {
    var row = el("label", "acct-age");
    var born = el("input");
    born.type = "date";
    born.required = true;
    born.min = "1900-01-01";
    born.max = new Date().toISOString().slice(0, 10);
    born.autocomplete = "bday";
    row.appendChild(el("span", "", "Birthday"));
    row.appendChild(born);
    return row;
  }

  // for accounts from before it was asked: nothing else goes until there is an answer
  function askBirthday() {
    if (pop) close();
    var box = card("Enter your birthday", false, true);
    var form = el("form");
    var row = birthday();
    var send = button("Continue", true, function () {});
    box.dataset.keep = "1";
    box.querySelector(".mx-prof-x").remove();
    send.type = "submit";
    form.appendChild(row);
    form.appendChild(send);
    box.appendChild(form);
    box.appendChild(smallRow([["Log out", leave]]));
    box.appendChild(privacyLink());
    row.lastChild.focus();

    function out() {
      hint(false);
      location.href = "/";
    }
    function leave() {
      api("account/logout", {}).then(out, function (err) {
        message(box, err.message);
      });
    }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      send.disabled = true;
      api("account/born", { born: row.lastChild.value }).then(close, function (err) {
        send.disabled = false;
        message(box, err.message);
        if (err.status === 401) return out();
        if (err.status !== 403) return;
        // too young, and logged out by now
        hint(false);
        var foot = el("div", "acct-row");
        foot.appendChild(button("Close", true, out));
        form.replaceWith(foot);
        box.querySelector(".acct-small").remove();
      });
    });
  }

  function showSignup() {
    var kind = "listener";
    var box = card("Pick a username");
    var form = el("form");
    var name = el("input");
    var age = birthday();
    var born = age.lastChild;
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
    send.type = "submit";
    var which = null;
    var type = kinds(kind, function (picked) {
      kind = picked;
      if (kind === "artist" && !which) type.after((which = whichCard()).node);
      if (which) which.node.hidden = kind !== "artist";
    });
    [name, type, age, send].forEach(function (node) {
      form.appendChild(node);
    });
    box.appendChild(form);
    box.appendChild(
      smallRow([
        [
          "Log in",
          function () {
            api("account/logout", {}).then(
              function () {
                showOut();
              },
              function (err) {
                message(box, err.message);
              }
            );
          },
        ],
      ])
    );
    box.appendChild(privacyLink());
    name.focus();

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var artist = kind === "artist" ? which.answer() : "";
      if (artist === null) return message(box, PICK_CARD);
      send.disabled = true;
      api("account/create", {
        name: name.value.trim(),
        kind: kind,
        artist: artist,
        born: born.value,
      }).then(
        function () {
          hint(true);
          location.href = "/profile/" + name.value.trim();
        },
        function (err) {
          send.disabled = false;
          if (err.status === 401) showOut(err.message);
          else message(box, err.message);
        }
      );
    });
  }

  // the lists in the editor: artists, events and what was asked for
  function accountLists(box, me, again, failed) {
    artists(box, me.artists, again, failed);
    linked(box, me.events);
    var waiting = me.asked;
    if (waiting.length) {
      box.appendChild(el("h3", "", "Requested"));
      box.appendChild(el("p", "acct-asked", waiting.join(", ")));
    }

    var row = el("div", "usr-asking");
    function add(text, run) {
      row.appendChild(button(text, false, run));
    }
    add("Request artist", function () {
      location.href = "/music/index/request/";
    });
    add("Request event", function () {
      location.href = "/events/request";
    });
    if (me.kind !== "listener") {
      add("Manage artist", function () {
        askArtist("Manage artist", "account/claim", me.artists.concat(me.asked));
      });
    }
    box.appendChild(row);
  }

  function leave(path, body, failed) {
    api(path, body).then(function () {
      hint(false);
      close();
      setting = null;
      closeSettings();
      window.dispatchEvent(new Event("furrest-account"));
      if (page) reload();
    }, failed);
  }

  // signed in: everything stays where it was
  function arrived() {
    var shown = page;
    hint(true);
    close();
    if (window.__markMine) window.__markMine();
    var fav = document.querySelector(".mx-fav[data-for]");
    if (fav && window.__heart) window.__heart(fav.dataset.for, fav);
    // the address is /login until closing has gone back
    var tell = function () {
      window.dispatchEvent(new Event("furrest-account"));
    };
    if (onLogin())
      window.addEventListener(
        "popstate",
        function () {
          setTimeout(tell, 0);
        },
        { once: true }
      );
    else tell();
    if (!page) return;
    if (!unsaved()) return void reload();
    // the session had run out while editing: go on, unless it is another account now
    api("account").then(function (me) {
      if (page && page === shown && me.name !== page.dataset.name) reload();
    });
  }

  // the way in: the login card, or when that isn't needed on to the profile, or to "settings"
  function show(problem, open) {
    // no need to ask first who it is; showUser notices when the session has run out
    if (open && !problem && !pop && who && hinted() && !onLogin()) return enter(who, open);
    if (!pop && !hinted()) loginCard("Log in");
    var shown = pop;
    api("account").then(
      function (me) {
        // the birthday goes first
        if (!open && pop && pop.dataset.keep) return;
        // closed before the answer was here
        if (shown && pop !== shown && !me.name) return;
        if (me.signup) showSignup();
        else if (me.out) showOut(problem);
        else if (problem) {
          hint(true);
          message(card(me.display), problem);
        } else if (open) {
          who = me.name;
          enter(who, open);
        } else arrived();
      },
      function (err) {
        if (shown && pop !== shown) return;
        message(pop || loginCard("Log in"), err.message);
      }
    );
  }

  function enter(name, open) {
    if (open === "settings" && !onLogin()) {
      hint(true);
      close();
      return openSettings();
    }
    if (!mayLeave()) return;
    hint(true);
    var home = "/profile/" + name;
    // or Back would lead here again and again
    if (onLogin()) location.replace(home);
    else if (page && page.dataset.name === name) {
      close();
      reload();
      window.scrollTo(0, 0);
    } else visit(home);
  }

  /* ---- Profile pages: /profile/<name> ---- */

  var music = document.getElementById("music");
  var page = null;

  function userName() {
    var match = /^\/profile\/([\w-]+)\/?$/.exec(location.pathname);
    return match ? match[1] : "";
  }

  // for people and artists without a picture, the same one an artist's card has
  function blank() {
    return '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#cbd5dc"/><path d="M50 18c-9 0-16 6-16 19 0 9 6 14 16 14s16-5 16-14c0-13-7-19-16-19z" fill="#677686"/><path d="M20 100c4-17 17-28 30-28s26 11 30 28z" fill="#677686"/></svg>';
  }

  // The border someone picked for their picture: the name of a theme color, a "#rrggbb", or "" for
  // the usual one. On the timeline and on their profile.
  function ring(frame, person) {
    var is = person.ring || "";
    if (/^#[0-9a-f]{6}$/i.test(is)) frame.style.setProperty("--ring", is);
    else if (/^[a-z0-9-]+$/.test(is)) frame.style.setProperty("--ring", "rgb(var(--tc-" + is + "))");
    else frame.style.removeProperty("--ring");
    return frame;
  }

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
    // your own don't blink when the page is drawn again
    var own = /^(usr-own|fn-face)$/.test(cls);
    img.decoding = own ? "sync" : "async";
    if (!own) img.loading = "lazy";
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
    open.appendChild(picture("usr-pic", artist.pic, blank()));
    text.appendChild(el("strong", "", artist.name));
    if (artist.genres.length) text.appendChild(genresOf(artist, 3));
    open.appendChild(text);
    box.appendChild(open);
    return box;
  }

  // Favorites are pictures, on a listener's page with their genres. While editing ("moved" gets
  // the names in their new order) they can be put in another order.
  function favoriteTiles(list, moved) {
    var box = el("div", "usr-wall" + (moved ? " usr-sort" : ""));
    var first = list.length > 14 && !moved ? 12 : list.length;
    function add(artist) {
      var tile = moved ? el("div", "usr-tile") : artistLink("usr-tile", artist.name);
      var text = el("span", "usr-cap");
      tile.appendChild(picture("usr-tilepic", artist.pic, blank()));
      text.appendChild(el("strong", "", artist.name));
      if (artist.genres.length) text.appendChild(genresOf(artist, 2));
      tile.appendChild(text);
      if (moved) {
        tile.dataset.name = artist.name;
        tile.tabIndex = 0;
        tile.setAttribute("role", "button");
        tile.setAttribute("aria-label", "Move " + artist.name);
        var grip = el("span", "usr-grip");
        grip.appendChild(icon("grip"));
        tile.appendChild(grip);
      }
      box.appendChild(tile);
      return tile;
    }
    list.slice(0, first).forEach(add);
    if (moved) sortable(box, moved);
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

  // Drag with the mouse, on a touch screen by the grip (the rest still scrolls), or arrow keys.
  function sortable(box, moved) {
    var held = null;
    var speed = 0; // scrolling along near the top and bottom of the window
    var at = null;

    function done() {
      moved(
        [].map.call(box.children, function (tile) {
          return tile.dataset.name;
        })
      );
    }

    function place() {
      var under = document.elementFromPoint(at[0], at[1]);
      var over = under && under.closest(".usr-tile");
      if (!over || over === held || over.parentNode !== box) return;
      var all = [].slice.call(box.children);
      box.insertBefore(held, all.indexOf(over) > all.indexOf(held) ? over.nextSibling : over);
    }

    function follow() {
      if (!held) return;
      if (speed) {
        window.scrollBy(0, speed);
        place();
      }
      requestAnimationFrame(follow);
    }

    box.addEventListener("pointerdown", function (e) {
      var tile = e.target.closest(".usr-tile");
      if (!tile || e.button || (e.pointerType !== "mouse" && !e.target.closest(".usr-grip")))
        return;
      e.preventDefault();
      tile.focus({ preventScroll: true });
      held = tile;
      at = [e.clientX, e.clientY];
      speed = 0;
      box.setPointerCapture(e.pointerId);
      tile.classList.add("usr-held");
      requestAnimationFrame(follow);
    });
    box.addEventListener("pointermove", function (e) {
      if (!held) return;
      at = [e.clientX, e.clientY];
      speed = e.clientY < 70 ? -9 : e.clientY > window.innerHeight - 70 ? 9 : 0;
      place();
    });
    ["pointerup", "pointercancel"].forEach(function (type) {
      box.addEventListener(type, function () {
        if (!held) return;
        held.classList.remove("usr-held");
        held = null;
        done();
      });
    });
    box.addEventListener("keydown", function (e) {
      var step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      var tile = e.target;
      if (!step || !tile.classList.contains("usr-tile")) return;
      e.preventDefault();
      var next = step < 0 ? tile.previousSibling : tile.nextSibling;
      if (!next) return;
      box.insertBefore(tile, step < 0 ? next : next.nextSibling);
      tile.focus();
      done();
    });
  }

  // the coming shows of all their artists, each one once
  function loadShows(user) {
    var names = user.artists.map(function (artist) {
      return artist.name;
    });
    if (!window.__artistEvents) return Promise.resolve({ rows: [] });
    return Promise.all(
      names.map(window.__artistEvents).concat(window.__numberedEvents(user.events))
    ).then(
      function (lists) {
        var seen = {};
        var rows = [].concat.apply([], lists).filter(function (event) {
          if (seen[event.num]) return false;
          return (seen[event.num] = true);
        });
        rows.sort(function (a, b) {
          return a.start - b.start;
        });
        // who hides their events hides them everywhere on the page
        return user.hidden.indexOf("events") > -1 && !user.mine ? { rows: [] } : { rows: rows };
      },
      function () {
        return { rows: [] };
      }
    );
  }

  /* ---- The pinned song ---- */

  // The player's address and height, or null when the site has none for this song. Nothing of it
  // is loaded before Play is pressed.
  function spotifyType(song) {
    return song.t === "album" || song.t === "playlist" ? song.t : "track";
  }

  function player(song) {
    if (song.id) {
      var type = spotifyType(song);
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
      if (/^[\w-]{6,20}$/.test(video)) return [tube + video + "?autoplay=1&enablejsapi=1", 0];
      if (/^[\w-]{10,60}$/.test(list))
        return [tube + "videoseries?autoplay=1&enablejsapi=1&list=" + list, 0];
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
    settings:
      '<g fill="none" stroke="currentColor" stroke-width="2.4"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/></g>',
    grip: '<path d="M8 5h.01M16 5h.01M8 12h.01M16 12h.01M8 19h.01M16 19h.01" stroke="currentColor" stroke-width="4" stroke-linecap="square"/>',
    plus: '<path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="4"/>',
    reply:
      '<path d="M4 4.5h16v11.5h-9l-5 4.5V16H4z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
    refresh:
      '<path d="M19.5 12a7.5 7.5 0 1 1-2.6-5.7L20 9M20 3.5V9h-5.5" fill="none" stroke="currentColor" stroke-width="2.4"/>',
    quote: '<path d="M5 6h6v7l-3 5H5l2-5H5zM14 6h6v7l-3 5h-3l2-5h-2z" fill="currentColor"/>',
    repost:
      '<path d="M4 12V7h13M14 3.5 17.5 7 14 10.5M20 12v5H7M10 13.5 6.5 17 10 20.5" fill="none" stroke="currentColor" stroke-width="2.2"/>',
    like: '<path d="M12 20.5 4.2 12.9a5 5 0 0 1 7.1-7.1l.7.7.7-.7a5 5 0 0 1 7.1 7.1z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
    link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3A4.5 4.5 0 0 0 13 4.6l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3A4.5 4.5 0 0 0 11 19.4l1-1" fill="none" stroke="currentColor" stroke-width="2.2"/>',
    save: '<path d="M6 4h12v16.5l-6-4.7-6 4.7z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
    dots: '<path d="M5 12h.01M12 12h.01M19 12h.01" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="square"/>',
    flag: '<path d="M6 21V4h12l-2.5 4L18 12H6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
    picture:
      '<path d="M3.5 4.5h17v15h-17zM4 17l5-5.5 4 4 3-3 4.5 4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><circle cx="15.5" cy="9" r="1.7" fill="currentColor"/>',
    place: '<path d="M12 21.5c-4.6-5-7-8.6-7-11.8a7 7 0 0 1 14 0c0 3.2-2.4 6.8-7 11.8zM12 7.6a2.2 2.2 0 1 0 .01 0z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
    date: '<path d="M4 6h16v14.5H4zM4 10.5h16M8 3v5M16 3v5" fill="none" stroke="currentColor" stroke-width="2.2"/>',
    poll: '<path d="M4 5h16M4 12h10M4 19h13" fill="none" stroke="currentColor" stroke-width="4"/>',
    trash:
      '<path d="M4 6.5h16M9 6V3.5h6V6M6 6.5 7 20.5h10l1-14M10 10.5v6M14 10.5v6" fill="none" stroke="currentColor" stroke-width="2"/>',
    ok: '<path d="m4.5 12.5 5 5 10-11" fill="none" stroke="currentColor" stroke-width="2.8"/>',
    person:
      '<path d="M4 20.5c.4-4.6 3.8-6 8-6s7.6 1.4 8 6z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><circle cx="12" cy="8" r="4.2" fill="none" stroke="currentColor" stroke-width="2.2"/>',
    pin: '<path d="M8 3.5h8M9.5 4v6.5L6 14.5h12l-3.5-4V4M12 14.5V21" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
    warn: '<path d="M12 4 2.8 20h18.4zM12 10v5M12 17.2v.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
    up: '<path d="m5 15 7-7 7 7" fill="none" stroke="currentColor" stroke-width="3"/>',
    down: '<path d="m5 9 7 7 7-7" fill="none" stroke="currentColor" stroke-width="3"/>',
  };

  function icon(name) {
    var box = el("span", "usr-i");
    box.setAttribute("aria-hidden", "true");
    box.innerHTML = '<svg viewBox="0 0 24 24">' + ICONS[name] + "</svg>";
    return box;
  }

  var SEAL =
    '<path d="M8.10 2.58A4.22 4.22 0 0 1 15.90 2.58A4.22 4.22 0 0 1 21.42 8.10A4.22 4.22 0 0 1 21.42 15.90A4.22 4.22 0 0 1 15.90 21.42A4.22 4.22 0 0 1 8.10 21.42A4.22 4.22 0 0 1 2.58 15.90A4.22 4.22 0 0 1 2.58 8.10A4.22 4.22 0 0 1 8.10 2.58Z"/>';

  // puts the check after a verified name, the shield after one of the staff and the note after a
  // musician's
  function check(node, person) {
    if (person.staff)
      sign(
        node,
        " ck-staff",
        "Staff",
        '<path d="M12 1.6 21 4.8v6.4c0 5.4-3.7 9.3-9 11.2-5.3-1.9-9-5.8-9-11.2V4.8z"/>' +
          '<path class="ck-c" d="m12 6.2 1.65 3.5 3.85.5-2.82 2.65.7 3.8L12 14.8l-3.38 1.85.7-3.8L6.5 10.2l3.85-.5z"/>'
      );
    else if (person.verified)
      sign(
        node,
        "",
        "Verified",
        SEAL + '<path class="ck-c" d="M6 12.6l1.7-1.7 2.6 2.6 5.6-6.1 1.7 1.6-7.3 7.9z"/>'
      );
    if (person.artist)
      sign(
        node,
        " ck-note",
        "Musician",
        '<path d="M9.3 7.4l7.6-1.7v8.6a2.4 2.2 0 1 1-1.7-2.1V9.1l-4.2.95v5.9a2.4 2.2 0 1 1-1.7-2.1z"/>',
        "5.2 5.3 13.4 13.4"
      );
    return node;
  }

  function sign(node, cls, name, shape, view) {
    var box = el("span", "ck" + cls);
    box.setAttribute("role", "img");
    box.setAttribute("aria-label", name);
    box.title = name;
    box.innerHTML =
      '<svg viewBox="' + (view || "0 0 24 24") + '" aria-hidden="true">' + shape + "</svg>";
    node.appendChild(document.createTextNode("\u00a0"));
    node.appendChild(box);
  }

  var LOUD = 4; // of 100

  // Turns a player down before it starts. Only YouTube and SoundCloud can be told; Spotify,
  // Apple Music, Tidal and Mixcloud have no way to do it.
  function quiet(frame, loud) {
    loud = loud || LOUD;
    var site = new URL(frame.src).origin;
    function tell(what) {
      if (frame.contentWindow) frame.contentWindow.postMessage(JSON.stringify(what), site);
    }
    function down() {
      if (/soundcloud/.test(site)) tell({ method: "setVolume", value: loud });
      else tell({ event: "command", func: "setVolume", args: [loud] });
    }
    if (!/soundcloud|youtube/.test(site)) return;
    // YouTube only answers once it has been asked
    frame.addEventListener("load", function () {
      tell({ event: "listening", id: 1, channel: "widget" });
      down();
    });
    window.addEventListener("message", function hear(e) {
      if (!frame.isConnected) return window.removeEventListener("message", hear);
      if (e.source !== frame.contentWindow || e.origin !== site) return;
      if (!/"(ready|onReady)"/.test(typeof e.data === "string" ? e.data : "")) return;
      down();
      // from here on it is up to whoever listens
      window.removeEventListener("message", hear);
    });
  }

  // Runs once "node" is scrolled out of sight, hidden or gone, also when the page is changed.
  function onceAway(node, run) {
    if (!window.IntersectionObserver) return;
    var seen = false;
    var eye = new IntersectionObserver(
      function (list) {
        var now = list[list.length - 1].isIntersecting;
        if (seen && !now) run();
        seen = now;
        if (!node.isConnected) eye.disconnect();
      },
      { rootMargin: "60px 0px" }
    );
    eye.observe(node);
    return eye;
  }

  // YouTube and SoundCloud can be told to pause. Gives false for the others.
  function pausePlayer(frame) {
    var site = new URL(frame.src).origin;
    if (!/soundcloud|youtube/.test(site)) return false;
    var what = /soundcloud/.test(site)
      ? { method: "pause" }
      : { event: "command", func: "pauseVideo", args: [] };
    if (frame.contentWindow) frame.contentWindow.postMessage(JSON.stringify(what), site);
    return true;
  }

  // "out": opens in a new tab instead of playing here
  function songBox(song, out) {
    var box = el("div", "usr-song");
    var text = el("div", "usr-songt");
    // from a link in a post it can be anyone, only artists of the index have a card
    var by = song.known === false ? el("span") : artistLink("", song.artist);
    var from = !out && player(song);
    var play;
    by.textContent = song.artist;
    text.appendChild(el("strong", "", song.name)).title = song.name; // long ones are cut off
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
        quiet(frame);
        box.appendChild(frame);
        box.classList.add("usr-playing");
        box.style.minHeight = "";
        frame.focus();
        var loaded = false;
        frame.addEventListener("load", function () {
          loaded = true;
        });
        var eye = onceAway(box, function () {
          if (document.fullscreenElement === frame) return;
          // one that is still loading would start out of sight
          if (loaded && pausePlayer(frame)) return;
          // the rest have no way to be paused, so back to the Play button. It keeps its height,
          // or everything under it would jump.
          if (eye) eye.disconnect();
          box.style.minHeight = box.offsetHeight ? box.offsetHeight + "px" : "";
          frame.remove();
          box.classList.remove("usr-playing");
          box.appendChild(play);
        });
      });
    } else {
      play = el("a", "btn qbtn btn-primary qbtn-lit", "Open");
      // Spotify songs only have their number
      play.href = song.id
        ? "https://open.spotify.com/" + spotifyType(song) + "/" + song.id
        : song.u;
      play.target = "_blank";
      play.rel = "noopener noreferrer";
    }
    play.insertBefore(icon("play"), play.firstChild);
    box.appendChild(play);
    return box;
  }

  /* ---- Their picture and banner ---- */

  var PICS = {
    icon: { w: 400, h: 400, out: 400, gif: 360, type: "image/jpeg", title: "Crop picture" },
    banner: { w: 1500, h: 500, out: 1500, gif: 1200, type: "image/jpeg", title: "Crop banner" },
  };
  var GIF_MAX = 2 * 1024 * 1024;

  // the crop of a GIF, still moving (gif-crop.js); null when it has only one picture
  function cropGif(file, crop, out) {
    return new Promise(function (ok, no) {
      var wrong = new Error("That GIF can't be used.");
      var from = document.querySelector('script[src*="features/account.js"]').src;
      var worker = new Worker(from.replace("account.js", "gif-crop.js"));
      worker.onmessage = function (e) {
        worker.terminate();
        if (e.data.gif) ok(e.data.gif);
        else if (e.data.still) ok(null);
        else no(wrong);
      };
      worker.onerror = function () {
        worker.terminate();
        no(wrong);
      };
      worker.postMessage({
        file: file,
        x: crop.x,
        y: crop.y,
        w: crop.w,
        h: crop.h,
        out: out,
        max: GIF_MAX,
      });
    });
  }

  // the still one is there first, and stays without animations
  function moving(box, src) {
    var img = box.querySelector("img");
    if (!img || !src || window.__lowfx()) return;
    if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var gif = new Image();
    gif.referrerPolicy = "no-referrer";
    gif.onload = function () {
      if (img.isConnected && !window.__lowfx()) img.src = src;
    };
    gif.src = src;
  }

  // a click on someone's picture or banner shows it as big as it is
  function large(box, what) {
    function show() {
      var img = box.querySelector("img");
      if (!img || !img.naturalWidth || !window.__feed) return;
      window.__feed.look([{ src: img.src, w: img.naturalWidth, h: img.naturalHeight }], 0);
    }
    box.classList.add("usr-large");
    box.tabIndex = 0;
    box.setAttribute("role", "button");
    box.setAttribute("aria-label", "Show " + what);
    box.addEventListener("click", show);
    box.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      show();
    });
  }

  // One of the two. While editing, "draft" holds what is new: a picked picture as a data: URL,
  // "" for a removed one. Nothing is sent before Save.
  var cropping = null; // the open banner crop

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
      if (src || kind === "icon") box.appendChild(picture("usr-own", src, blank()));
      if (draft && draft[kind] !== undefined) {
        if (draft.gifs && draft.gifs[kind]) preview(draft.gifs[kind]);
      } else if (!waits) moving(box, (user.gifs || {})[kind]);
      if (waits) box.appendChild(el("span", "usr-waits", "Waiting for approval"));
      if (!draft) {
        if (src) large(box, what);
        return;
      }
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
      var change = button("", false, function () {
        pick.click();
      });
      change.appendChild(icon("picture"));
      change.title = (src ? "Change " : "Add ") + what;
      change.setAttribute("aria-label", change.title);
      row.appendChild(change);
      if (src) {
        var remove = button("\u00d7", false, function () {
          draft[kind] = "";
          if (draft.gifs) delete draft.gifs[kind];
          show();
        });
        remove.classList.add("usr-x", "usr-red");
        remove.title = "Remove " + what;
        remove.setAttribute("aria-label", remove.title);
        row.appendChild(remove);
      }
      box.appendChild(row);
      // the whole picture is the button too
      box.onclick = function (e) {
        // the crop's own buttons are gone from the page by now
        if (!cropping && !row.contains(e.target) && !e.target.closest(".ev-crop-in")) pick.click();
      };
    }

    // once the crop is made
    function preview(job) {
      job.then(
        function (gif) {
          if (!gif || !draft.gifs || draft.gifs[kind] !== job) return;
          if (!job.url) job.url = URL.createObjectURL(gif);
          moving(box, job.url);
        },
        function (err) {
          if (draft.gifs && draft.gifs[kind] === job && box.isConnected) say(err.message);
        }
      );
    }

    function load(file) {
      // the file can have any size: only the crop is sent, and __crop keeps that under 1 MB
      var img = new Image();
      var url = URL.createObjectURL(file);
      say("");
      img.onload = function () {
        if (!box.isConnected) return URL.revokeObjectURL(url);
        // the banner is cropped right where it will be, the picture in a dialog
        var here = kind === "banner";
        var control = window.__crop(
          PICS[kind],
          img,
          function (result) {
            URL.revokeObjectURL(url);
            if (here) {
              cropping = null;
              page.classList.remove("usr-cropping");
            }
            if (!result) return;
            draft[kind] = result.out;
            draft.gifs = draft.gifs || {};
            delete draft.gifs[kind];
            if (file.type === "image/gif" && window.Worker)
              draft.gifs[kind] = cropGif(file, result.crop, PICS[kind].gif);
            show();
          },
          here ? box : null
        );
        if (!here) return;
        cropping = control;
        page.classList.add("usr-cropping");
        window.scrollTo(0, 0);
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
    var place = line.getBoundingClientRect();
    if (place.top < 0 || place.bottom > window.innerHeight)
      line.scrollIntoView({ block: "center" });
  }

  // for what else is on the page: the logo and the menu at the bottom on phones
  function turned() {
    window.dispatchEvent(new Event("furrest-profile"));
  }

  // on your own profile, Account is the lit button in the menu
  function markMine(on) {
    var root = document.documentElement;
    if (root.classList.contains("on-own") === !!on) return;
    root.classList.toggle("on-own", !!on);
    window.dispatchEvent(new Event("resize"));
    turned();
  }

  /* what isn't saved yet: in the editor, or in Settings */
  var editing = null; // { draft, start }
  var setting = null; // { look }

  function unsaved() {
    if (setting) return true;
    if (!page) return false;
    if (editing && cropping) return true;
    return !!editing && JSON.stringify(editing.draft) !== editing.start;
  }

  // true when it's fine to go on
  function mayLeave() {
    if (!unsaved()) return true;
    if (!confirm("Leave without saving?")) return false;
    editing = setting = null;
    return true;
  }

  window.addEventListener("beforeunload", function (e) {
    if (unsaved()) e.preventDefault();
  });
  document.addEventListener(
    "click",
    function (e) {
      var link = e.target.closest && e.target.closest("a[href]");
      if (!link || link.target === "_blank" || link.getAttribute("href") === "#") return;
      if (e.ctrlKey || e.metaKey || e.shiftKey || mayLeave()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true
  );

  // nothing can be pressed while something is being saved
  function busy(on) {
    if (!page) return;
    page.classList.toggle("usr-saving", on);
    page.inert = on;
  }

  // sends what changed, one after the other, and shows the profile again
  function saveProfile(user, draft) {
    if (page.inert) return;
    var artist = draft.which ? draft.which.answer() : "";
    if (artist === null) return say(PICK_CARD);
    if (cropping) cropping.use();
    var jobs = ["banner", "icon"]
      .filter(function (kind) {
        return draft[kind] !== undefined && (draft[kind] || user[kind] || user.waiting[kind]);
      })
      .map(function (kind) {
        var data = draft[kind];
        var job = data && draft.gifs && draft.gifs[kind];
        return function () {
          // the GIF is made before anything is sent
          return Promise.resolve(job).then(function (gif) {
            return api("account/picture", { kind: kind, data: data })
              .then(function (now) {
                user.waiting[kind] = "";
                user[kind] = now.url;
                user.gifs = user.gifs || {};
                user.gifs[kind] = "";
                if (!gif) return;
                var form = new FormData();
                form.append("kind", kind);
                form.append("v", new URL(now.url, location.origin).searchParams.get("v"));
                form.append("gif", gif, "a.gif");
                return api("account/gif", form).then(function (made) {
                  user.gifs[kind] = made.url;
                });
              })
              .then(function () {
                delete draft[kind];
                if (draft.gifs) delete draft.gifs[kind];
                if (kind === "icon") drawFace();
              });
          });
        };
      });
    var requested = false;
    if (draft.kind !== user.kind || (user.wanted && draft.touched)) {
      jobs.push(function () {
        return api("account/kind", { kind: draft.kind, artist: artist }).then(function (now) {
          user.kind = now.kind;
          user.wanted = now.wanted;
          requested = !!now.wanted;
        });
      });
    }
    var more = {};
    if (draft.display.trim() !== user.display) more.display = draft.display;
    if (draft.pronouns.trim() !== user.pronouns) more.pronouns = draft.pronouns;
    if (draft.bio.trim() !== (user.bio || "")) more.bio = draft.bio;
    if (draft.place.trim() !== (user.place || "")) more.place = draft.place;
    if (draft.web.trim() !== short(user.web)) more.web = draft.web;
    if (draft.links) more.links = draft.links;
    if (draft.favorites) more.favorites = draft.favorites;
    if (draft.pin !== undefined) more.pin = draft.pin;
    ["sections", "ring"].forEach(function (key) {
      if (draft[key] !== undefined) more[key] = draft[key];
    });
    if (Object.keys(more).length) {
      jobs.unshift(function () {
        return api("account/profile", more);
      });
    }
    say("");
    asked = null; // what was known about the account is old now
    busy(true);
    jobs
      .reduce(function (before, job) {
        return before.then(job).then(function () {
          draft.partly = true; // Cancel has to ask for the profile again
        });
      }, Promise.resolve())
      .then(
        function () {
          if (more.ring !== undefined) drawFace();
          var saved = Object.keys(more).length || user.old ? reload() : drawUser(user);
          return Promise.resolve(saved).then(function () {
            if (requested) say("Request sent.");
          });
        },
        function (err) {
          say(err.message);
        }
      )
      .then(function () {
        busy(false);
      });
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
        if (page !== shown) return;
        drawUser(user);
        window.__profileName = user.display;
        if (window.__pageTitle && userName()) window.__pageTitle(user.display);
      },
      function () {}
    );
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
    var box = card("Edit artist");
    artists(
      box,
      self.artists,
      function () {
        close();
        reload();
      },
      function (err) {
        message(box, err.message);
      }
    );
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
    var bars = el("ul", "usr-bars");
    names.forEach(function (name) {
      var bar = el("li");
      bar.style.setProperty("--part", count[name] / count[names[0]]);
      bar.appendChild(el("span", "", name));
      bar.appendChild(el("b", "", count[name]));
      bars.appendChild(bar);
    });
    return bars;
  }

  // each part of the page: fills "box", or leaves it empty when there is nothing to show
  var PARTS = {
    song: function (user, box, secret) {
      if (!user.song) return;
      box.appendChild(heading("Pinned song", 0, null, secret));
      box.appendChild(songBox(user.song, true));
    },

    artists: function (user, box, secret) {
      var own = user.mine && user.kind !== "listener";
      if (!user.artists.length) return;
      var buttons = [];
      if (own) {
        if (self.artists.length) buttons.push(button("Edit", false, editArtists));
        buttons.push(requestButton("/music/index/request/", "artist"));
      }
      var count = user.artists.length;
      var text = count > 1 ? "Artist profiles" : "Artist profile";
      box.appendChild(heading(text, count > 1 && count, buttons, secret));
      var grid = el("div", "usr-grid");
      user.artists.forEach(function (artist) {
        grid.appendChild(artistCard(artist));
      });
      box.appendChild(grid);
    },

    events: function (user, box, secret, shows) {
      var own = user.mine && user.kind !== "listener";
      var buttons = own ? [requestButton("/events/request", "event")] : [];
      shows.then(function (found) {
        if (!found.rows.length) return;
        box.appendChild(heading("Upcoming events", found.rows.length, buttons, secret));
        var list = el("div", "usr-events");
        box.appendChild(list);
        found.rows.slice(0, 12).forEach(function (event) {
          event.row(list);
        });
      });
    },

    favorites: function (user, box, secret, shows, draft) {
      if (!user.favorites.length) return;
      box.appendChild(heading("Favorite artists", user.favorites.length, null, secret));
      var moved =
        draft &&
        user.favorites.length > 1 &&
        function (names) {
          draft.favorites = names;
        };
      box.appendChild(favoriteTiles(user.favorites, moved));
      var bars = !draft && topGenres(user.favorites);
      if (!bars) return;
      var head = heading("Top genres");
      head.classList.add("usr-sub");
      box.appendChild(head);
      box.appendChild(bars);
    },

    posts: function (user, box, secret, shows, draft) {
      if (!window.__postsOf || draft) return null;
      var head = heading("Posts", 0, null, secret);
      return window.__postsOf(user.name).then(function (list) {
        if (!list || !list.count) return;
        box.appendChild(head);
        box.appendChild(list.node);
      });
    },

    // as public as the posts are
    replies: function (user, box, secret, shows, draft) {
      if (!window.__postsOf || draft) return null;
      var head = heading("Replies", 0, null, secret);
      return window.__postsOf(user.name, true).then(function (list) {
        if (!list || !list.count) return;
        box.appendChild(head);
        box.appendChild(list.node);
      });
    },
  };

  // what is in someone's posts: only asked whether there is any, the rest comes with the tab
  ["media", "audio"].forEach(function (kind) {
    PARTS[kind] = function (user, box, secret, shows, draft) {
      if (!window.__postsOf || draft) return null;
      user.kinds = user.kinds || api("feed?view=kinds&name=" + encodeURIComponent(user.name));
      return user.kinds.then(
        function (has) {
          if (!has[kind]) return;
          box.appendChild(heading(SECTIONS[kind], 0, null, secret));
          box.fill = function () {
            box.fill = null;
            var wait = box.appendChild(window.__feed.waiting(2));
            window.__postsOf(user.name, kind).then(function (list) {
              wait.remove();
              if (list && list.count) box.appendChild(list.node);
            });
          };
        },
        function () {}
      );
    };
  });

  // The open tab, so it stays open when the page is drawn again or someone comes Back to it.
  // Otherwise a profile opens with the first one.
  var tabbed = { user: "", name: "" };

  // Everything below the pinned song, one tab each. Tabs with nothing in them are left out, also
  // on your own page: the editor has the same buttons.
  function tabsOf(user, rest, shows, draft) {
    var row = el("div", "usr-tabs");
    var boxes = {};
    var names = user.order.filter(function (name) {
      // artists stand under the picture, where there is room for them
      return name !== "song" && name !== "artists";
    });
    names.splice(names.indexOf("posts") + 1, 0, "replies", "media", "audio");
    if (tabbed.user.toLowerCase() !== user.name.toLowerCase())
      tabbed = { user: user.name, name: "" };
    // the editor only has these to change, the open tab is left as it was
    var open = draft && user.favorites.length ? "favorites" : tabbed.name;

    function pick(name) {
      names.forEach(function (one) {
        boxes[one].hidden = one !== name;
      });
      if (name && boxes[name].fill) boxes[name].fill();
      row.querySelectorAll("button").forEach(function (btn) {
        btn.setAttribute("aria-pressed", String(btn.dataset.tab === name));
        // on a phone they don't all fit
        if (btn.dataset.tab === name && row.scrollWidth > row.clientWidth)
          row.scrollLeft = btn.offsetLeft - (row.clientWidth - btn.offsetWidth) / 2;
      });
    }

    function fill() {
      var some = names.filter(function (name) {
        return boxes[name].firstChild;
      });
      row.innerHTML = "";
      row.removeAttribute("aria-busy");
      row.hidden = !some.length;
      some.forEach(function (name) {
        var btn = el("button", "", name === "favorites" ? "Favorites" : SECTIONS[name]);
        btn.type = "button";
        btn.dataset.tab = name;
        btn.addEventListener("click", function () {
          open = name;
          if (!draft) {
            tabbed.name = name;
            history.replaceState(Object.assign({}, history.state, { tab: name }), "");
          }
          pick(name);
        });
        row.appendChild(btn);
      });
      pick(some.indexOf(open) > -1 ? open : some[0]);
    }

    var wait = window.__feed && window.__feed.waiting(3);
    row.setAttribute("aria-busy", "true");
    for (var i = 0; i < 3; i++) row.appendChild(el("i", "shine"));
    rest.appendChild(row);
    if (wait) rest.appendChild(wait);
    var posts = names.map(function (name) {
      var box = (boxes[name] = el("section", "usr-part usr-part-" + name));
      var like = /^(replies|media|audio)$/.test(name) ? "posts" : name;
      var secret = user.mine && user.hidden.indexOf(like) > -1;
      box.hidden = true;
      if (secret) box.classList.add("usr-hidden");
      rest.appendChild(box);
      // the favorites can be moved while editing, the rest is only looked at
      box.inert = !!draft && name !== "favorites";
      return PARTS[name](user, box, secret, shows, draft);
    });
    function ready() {
      if (wait) wait.remove();
      fill();
    }
    Promise.all(posts.concat(shows)).then(ready, ready);
    return fill;
  }

  /* ---- The editor's own fields ---- */

  // Bluesky, Twitter and so on are switched off for now, here and in src/accounts.js (SHOW_LINKS).
  // What people had filled in is kept.
  var SHOW_LINKS = false;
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
      input.placeholder = "@name or link";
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

  // An artist's songs to pick from. "pick" gets the choice and how to show it.
  function songList(name, pick) {
    var box = el("div", "acct-sug usr-songs");
    fetch("/api/artist?name=" + encodeURIComponent(name))
      .then(function (res) {
        return res.json();
      })
      .then(
        function (info) {
          var list = info.songs || [];
          if (!list.length) box.appendChild(el("p", "usr-none", "No songs yet."));
          list.forEach(function (song) {
            var btn = el("button", "", song.n);
            btn.type = "button";
            btn.addEventListener("click", function () {
              pick({ artist: name, song: song.id || song.u }, song.n + " \u00b7 " + name);
            });
            box.appendChild(btn);
          });
        },
        function () {}
      );
    return box;
  }

  // a box for an artist, then their songs
  function songPicker(pick) {
    var box = el("div", "usr-pin");
    var found = el("div");
    var last = "";
    var field = artistField(function (name) {
      if (name === last) return;
      last = name;
      found.innerHTML = "";
      if (name) found.appendChild(songList(name, pick));
    });
    [field.input, field.list, found].forEach(function (node) {
      box.appendChild(node);
    });
    return box;
  }

  // musicians have no pinned song, their artist card already leads to their music
  function pins(user) {
    return user.kind !== "artist" && !self.artists.length;
  }

  // saved with the rest of the editor
  function songField(user, draft) {
    var box = el("div");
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
      drop.classList.add("usr-x", "usr-red");
      drop.setAttribute("aria-label", "Remove pinned song");
      row.appendChild(change);
      row.appendChild(drop);
      box.appendChild(row);
    }

    function choose() {
      box.innerHTML = "";
      box.appendChild(
        songPicker(function (pin, text) {
          draft.pin = pin;
          chosen(text);
        })
      );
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

  function pronounField(user, draft) {
    var input = el("input", "usr-pron usr-in");
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = draft.pronouns;
    input.placeholder = "Pronouns";
    input.setAttribute("aria-label", "Pronouns");
    input.addEventListener("input", function () {
      var letters = Array.from(input.value);
      if (letters.length > 20) input.value = letters.slice(0, 20).join("");
      draft.pronouns = input.value;
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") saveProfile(user, draft);
    });
    return input;
  }

  function bioField(draft) {
    var MOST = 240;
    var box = el("div", "usr-bioedit");
    var text = el("textarea", "usr-bio usr-in");
    var left = el("span", "usr-left");
    text.rows = 1;
    text.value = draft.bio;
    text.placeholder = "Bio";
    text.setAttribute("aria-label", "Bio");
    function fit() {
      var letters = Array.from(text.value);
      if (letters.length > MOST) {
        var at = text.selectionStart;
        text.value = letters.slice(0, MOST).join("");
        text.selectionStart = text.selectionEnd = Math.min(at, text.value.length);
      }
      draft.bio = text.value;
      left.textContent = Math.min(letters.length, MOST) + " / " + MOST;
      text.style.height = "auto";
      text.style.height = text.scrollHeight + 4 + "px";
    }
    text.addEventListener("input", fit);
    requestAnimationFrame(fit);
    box.appendChild(text);
    box.appendChild(left);
    return box;
  }

  // what stands beside the name
  function signs(node, user) {
    check(node, {
      staff: user.kind === STAFF,
      verified: user.verified,
      artist: user.kind === "artist",
    });
  }

  // where they live and a page of theirs
  function factFields(user, draft) {
    var row = el("div", "usr-facts");
    [
      ["place", "Location", 30, "place"],
      ["web", "Link", 200, "link"],
    ].forEach(function (item) {
      var box = el("label", "usr-fact");
      var input = el("input", "usr-in");
      input.type = "text";
      input.maxLength = item[2];
      input.autocomplete = "off";
      input.spellcheck = false;
      if (item[0] === "web") input.autocapitalize = "none";
      input.value = draft[item[0]];
      input.placeholder = item[1];
      input.setAttribute("aria-label", item[1]);
      input.addEventListener("input", function () {
        draft[item[0]] = input.value;
      });
      input.addEventListener("keydown", function (e) {
        if (e.key === "Enter") saveProfile(user, draft);
      });
      box.appendChild(icon(item[3]));
      box.appendChild(input);
      row.appendChild(box);
    });
    row.appendChild(joined(user));
    return row;
  }

  function fact(sign, node) {
    var box = el("span", "usr-fact");
    box.appendChild(icon(sign));
    box.appendChild(node);
    return box;
  }

  function joined(user) {
    var month = new Date(user.joined + "-01T00:00:00Z").toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    return fact("date", el("span", "", "Joined " + month));
  }

  // an address the way it is typed
  function short(web) {
    return (web || "").replace(/^https:\/\//, "").replace(/^([^/]+)\/$/, "$1");
  }

  function facts(user) {
    var row = el("div", "usr-facts");
    if (user.place) row.appendChild(fact("place", el("span", "", user.place)));
    if (user.web) {
      var link = el("a", "", short(user.web).replace(/^(http:\/\/)?(www\.)?/, ""));
      link.href = user.web;
      link.target = "_blank";
      link.rel = "noopener noreferrer nofollow ugc";
      link.title = user.web;
      row.appendChild(fact("link", link));
    }
    row.appendChild(joined(user));
    return row;
  }

  // the head: name, @username, pronouns, bio, type and links. With a "draft" it is the editor.
  function titleOf(user, draft) {
    var title = el("div", "usr-title");
    var meta = el("div", "usr-meta");
    if (draft) {
      var row = el("h1");
      var name = el("input", "usr-name usr-in");
      name.type = "text";
      name.autocomplete = "off";
      name.spellcheck = false;
      name.value = draft.display;
      name.placeholder = user.name;
      name.setAttribute("aria-label", "Display name");
      var fit = function () {
        row.style.setProperty("--len", Math.max(Array.from(name.value).length, 6));
      };
      fit();
      name.addEventListener("input", function () {
        var letters = Array.from(name.value); // an emoji counts as one
        if (letters.length > 30) name.value = letters.slice(0, 30).join("");
        draft.display = name.value;
        fit();
      });
      name.addEventListener("keydown", function (e) {
        if (e.key === "Enter") saveProfile(user, draft);
      });
      row.appendChild(name);
      signs(row, user);
      title.appendChild(row);
      title.appendChild(meta);
      title.appendChild(bioField(draft));
      title.appendChild(factFields(user, draft));
      if (user.kind !== STAFF) {
        var which = null;
        var types = null;
        // only for who is less than that now
        var asks = function () {
          var ask = draft.touched && draft.kind === "artist" && user.kind === "listener";
          if (ask && !which) types.after((which = whichCard()).node);
          if (which) which.node.hidden = !ask;
          if (ask) draft.which = which;
          else delete draft.which;
        };
        title.appendChild(
          (types = kinds(
            draft.kind,
            function (kind) {
              draft.kind = kind;
              draft.touched = true;
              asks();
            },
            user.wanted
          ))
        );
        asks();
      }
    } else {
      var head = el("h1", "", user.display);
      head.style.setProperty("--len", Math.max(Array.from(user.display).length, 6));
      signs(head, user);
      title.appendChild(head);
      window.__copyLink(head, location.origin + "/profile/" + user.name, user.display);
    }
    meta.appendChild(el("span", "usr-at", "@" + user.name));
    if (draft) meta.appendChild(pronounField(user, draft));
    else if (user.pronouns) meta.appendChild(el("span", "usr-pron", user.pronouns));
    if ((!draft || user.kind === STAFF) && !user.blocked) {
      meta.appendChild(
        el(
          "span",
          "usr-type" + (user.kind === STAFF ? " usr-staff" : ""),
          user.kind === STAFF ? "Staff" : KINDS[user.kind]
        )
      );
    }
    if (!draft) title.appendChild(meta);
    if (!draft && user.bio) {
      // addresses and #words are links, like in a post
      var bio = window.__feed ? window.__feed.written(user.bio, {}) : el("p", "", user.bio);
      bio.className = "usr-bio";
      title.appendChild(bio);
    }
    if (!draft && user.joined) title.appendChild(facts(user));
    if (SHOW_LINKS && user.links.length && !draft) title.appendChild(links(user));
    if (!draft) title.appendChild(fans(user));
    return title;
  }

  function followButton(user) {
    var btn = button("", false, function () {
      if (!hinted()) return show();
      btn.disabled = true;
      api("feed/follow", { name: user.name, on: !user.followed })
        .then(
          function (now) {
            window.dispatchEvent(
              new CustomEvent("furrest-follow", { detail: { name: user.name, on: now.on } })
            );
          },
          function (err) {
            if (page && page.user === user) say(err.message);
          }
        )
        .then(function () {
          btn.disabled = false;
        });
    });
    function paint() {
      btn.textContent = user.followed ? "Following" : "Follow";
      btn.classList.toggle("btn-primary", !user.followed);
      btn.classList.toggle("qbtn-lit", !user.followed);
      btn.setAttribute("aria-pressed", String(!!user.followed));
    }
    paint();
    page.follow = paint;
    return btn;
  }

  // followed here or anywhere else on the page; by now another profile can be open
  window.addEventListener("furrest-follow", function (e) {
    var user = page && page.user;
    var now = e.detail;
    if (!now || !user || user.mine || user.blocked || !page.follow) return;
    if (user.name.toLowerCase() !== now.name.toLowerCase() || !!user.followed === now.on) return;
    user.followed = now.on;
    user.followers = Math.max(0, user.followers + (now.on ? 1 : -1));
    page.follow();
    page.querySelector(".usr-fans").replaceWith(fans(user));
  });

  function dotsButton(user) {
    var btn = button("", false, function () {});
    btn.className += " usr-gear";
    btn.setAttribute("aria-label", "More");
    btn.title = "More";
    btn.appendChild(icon("dots"));
    return window.__block.around(btn, function () {
      return window.__block.items(user, user.muted, function (err) {
        say(err.message);
      });
    });
  }

  // blocked or muted: the profile that is open looks different now
  window.addEventListener("furrest-hide", function (e) {
    var user = page && page.user;
    if (user && !user.mine && user.name.toLowerCase() === e.detail.name.toLowerCase()) reload();
  });

  function fans(user) {
    var box = el("div", "usr-fans");
    [
      ["following", user.following || 0, " following"],
      ["followers", user.followers || 0, user.followers === 1 ? " follower" : " followers"],
    ].forEach(function (item) {
      if (!item[1]) return;
      var btn = el("button");
      btn.appendChild(el("b", "", item[1].toLocaleString("en-US")));
      btn.appendChild(document.createTextNode(item[2]));
      btn.type = "button";
      btn.addEventListener("click", function () {
        window.__feed.people(user.name, item[0]);
      });
      box.appendChild(btn);
    });
    box.hidden = !box.firstChild;
    return box;
  }

  function drawUser(user, draft) {
    if (cropping) cropping.stop();
    editing = draft ? { draft: draft, start: JSON.stringify(draft), lists: function () {} } : null;
    page.user = user;
    markMine(user.mine);
    page.inert = false;
    page.innerHTML = "";
    page.className = "wrap usr-page usr-fan" + (draft ? " usr-editing" : "");
    page.dataset.name = user.name;
    ring(page, user);
    page.appendChild(own("banner", user, draft));

    var body = el("div", "usr-body");
    var head = el("div", "usr-head");
    var tools = el("div", "usr-tools");
    var rest = el("div", "usr-rest");
    var face = own("icon", user, draft);

    function saving(row) {
      row.appendChild(
        button("Save", true, function () {
          saveProfile(user, draft);
        })
      );
      row.appendChild(
        button("Cancel", false, function () {
          if (draft.partly || user.old) reload();
          else drawUser(user);
        })
      );
      return row;
    }

    if (draft) {
      saving(tools);
    } else if (user.mine) {
      tools.appendChild(
        button("Edit profile", true, function () {
          drawUser(user, {
            display: user.display,
            pronouns: user.pronouns,
            bio: user.bio || "",
            place: user.place || "",
            web: short(user.web),
            kind: user.kind,
          });
          window.scrollTo(0, 0);
          if (matchMedia("(hover: hover)").matches)
            page.querySelector(".usr-name").focus({ preventScroll: true });
        })
      );
      var gear = button("", false, openSettings);
      gear.className += " usr-gear";
      gear.setAttribute("aria-label", "Settings");
      gear.title = "Settings";
      gear.appendChild(icon("settings"));
      tools.appendChild(gear);
    } else if (user.blocked === "me") {
      tools.appendChild(
        button("Unblock", true, function () {
          window.__block.set(user.name, "block", false).catch(function (err) {
            say(err.message);
          });
        })
      );
    } else if (offered && !user.blocked) {
      tools.appendChild(followButton(user));
      if (hinted()) tools.appendChild(dotsButton(user));
    }

    var title = titleOf(user, draft);
    var side = el("div", "usr-side");
    var frame = el("div", "usr-card");
    frame.appendChild(face);
    side.appendChild(frame);
    var theirs = el("section", "usr-part usr-part-artists");
    var alone = user.mine && user.hidden.indexOf("artists") > -1;
    if (alone) theirs.classList.add("usr-hidden");
    theirs.inert = !!draft;
    if (!user.blocked) PARTS.artists(user, theirs, alone);
    // one or two artists stand beside the name and bio, more get a row of their own
    var duo = el("div", "usr-duo");
    if (theirs.firstChild && user.artists.length < 3) {
      theirs.classList.add("usr-beside");
      body.classList.add("usr-sided");
      side.appendChild(theirs);
    } else if (theirs.firstChild) duo.appendChild(theirs);
    side.appendChild(duo);
    body.appendChild(side);
    head.appendChild(title);
    if (tools.firstChild) head.appendChild(tools);
    body.appendChild(head);
    page.appendChild(body);
    if (user.blocked) {
      if (user.blocked === "them") body.appendChild(el("p", "usr-none", "Not available."));
      return;
    }

    if (draft) {
      var fields = el("div", "usr-fields");
      var types = title.querySelector(".usr-kinds");
      if (types) {
        fields.appendChild(heading("Account type"));
        fields.appendChild(types);
      }
      fields.appendChild(heading("Border color"));
      fields.appendChild(
        borderField(user.ring, function (color) {
          draft.ring = color;
          ring(page, { ring: color });
        })
      );
      if (SHOW_LINKS) {
        fields.appendChild(heading("Links"));
        fields.appendChild(linkFields(draft));
      }
      if (pins(user)) {
        fields.appendChild(heading("Pinned song"));
        fields.appendChild(songField(user, draft));
      }
      fields.appendChild(heading("Sections"));
      fields.appendChild(sectionField(user, draft));
      fields.appendChild(heading("Artists and events"));
      fields.appendChild(listField(user));
      body.appendChild(fields);
    }
    body.appendChild(rest);
    var shows = loadShows(user);
    if (!draft) {
      var song = el("section", "usr-part usr-part-song");
      var secret = user.mine && user.hidden.indexOf("song") > -1;
      if (secret) song.classList.add("usr-hidden");
      PARTS.song(user, song, secret);
      if (song.firstChild) duo.appendChild(song);
    }
    page.fill = tabsOf(user, rest, shows, draft);
    // the page is long, so once more at the end
    if (draft) body.appendChild(saving(el("div", "usr-last")));
  }

  /* ---- Settings ---- */

  var SECTIONS = {
    song: "Pinned song",
    artists: "Artist profiles",
    events: "Upcoming events",
    favorites: "Favorite artists",
    posts: "Posts",
    replies: "Replies",
    media: "Media",
    audio: "Audio",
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

  // theme colors to pick from, or a hex color of their own; "" is the border everyone has
  function borderField(now, pick) {
    var all = el("div", "usr-border");
    var box = el("div", "usr-colors");
    var row = el("label", "usr-site");
    var hex = el("input");
    hex.type = "text";
    hex.maxLength = 7;
    hex.autocomplete = "off";
    hex.spellcheck = false;
    hex.placeholder = "#A86BFF";
    hex.value = /^#/.test(now) ? now.toUpperCase() : "";
    hex.addEventListener("input", function () {
      var typed = hex.value.trim().replace(/^#/, "");
      if (/^[0-9a-f]{3}$/i.test(typed)) typed = typed.replace(/./g, "$&$&");
      // half a color is sent as it is, so that Save says what is wrong with it
      pick(typed ? "#" + typed.toLowerCase() : "");
      [].forEach.call(box.children, function (btn, at) {
        btn.setAttribute("aria-pressed", String(!typed && !at));
      });
    });
    row.appendChild(el("span", "", "Hex"));
    row.appendChild(hex);
    [""].concat(COLORS).forEach(function (name, at) {
      var btn = el("button");
      btn.type = "button";
      btn.style.setProperty("--one", "var(--tc-" + (name || "edge") + ")");
      btn.setAttribute("aria-pressed", String(name === now));
      btn.setAttribute("aria-label", "Border color " + (at + 1));
      btn.addEventListener("click", function () {
        hex.value = "";
        pick(name);
        [].forEach.call(box.children, function (other) {
          other.setAttribute("aria-pressed", String(other === btn));
        });
      });
      box.appendChild(btn);
    });
    all.appendChild(box);
    all.appendChild(row);
    return all;
  }

  // what is shown, and in which order
  function sectionField(user, draft) {
    // these have their own place on the page, so only the tabs can be moved
    function fixed(name) {
      return name === "song" || name === "artists";
    }
    var all = user.order.filter(function (name) {
      if (name === "song") return pins(user);
      return name !== "artists" || user.kind !== "listener";
    });
    var order = all.filter(fixed).concat(
      all.filter(function (name) {
        return !fixed(name);
      })
    );
    var hidden = user.hidden.slice();
    function changed() {
      draft.sections = { order: order, hidden: hidden };
    }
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
          btn.disabled = !order[at + item[1]] || fixed(order[at + item[1]]);
          if (fixed(name)) btn.style.visibility = "hidden";
          btn.addEventListener("click", function () {
            order[at] = order[at + item[1]];
            order[at + item[1]] = name;
            changed();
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
            changed();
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
    return list;
  }

  // These change right away, so only this list is drawn again: the rest of the editor stays.
  function listField(user) {
    var box = el("div", "usr-lists");
    function failed(err) {
      say(err.message);
    }
    function draw() {
      box.innerHTML = "";
      accountLists(box, self, again, failed);
    }
    function again() {
      asked = null;
      user.old = true; // the page under the editor still has what was there before
      api("account").then(function (me) {
        if (!box.isConnected || !me.name) return;
        self = me;
        draw();
      }, failed);
    }
    editing.lists = again;
    draw();
    return box;
  }

  /* ---- Settings, a popup over any page ---- */

  var sets = null; // { box, done, name, saved } while it is open

  function openSettings() {
    if (sets) return;
    var box = el("dialog", "mx-prof acct set-pop");
    sets = { box: box, name: who || (page && page.dataset.name) };
    box.setAttribute("aria-labelledby", "setTitle");
    box.addEventListener("click", function (e) {
      if (e.target === box) closeSettings();
    });
    box.addEventListener("cancel", function (e) {
      e.preventDefault();
      closeSettings();
    });
    // however the browser closed it
    box.addEventListener("close", function () {
      if (!sets || sets.box !== box) return;
      setting = null;
      closeSettings();
    });
    var x = el("button", "mx-prof-x", "\u00d7");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", closeSettings);
    var title = el("h2", "acct-title", "Settings");
    title.id = "setTitle";
    [el("div", "mx-prof-bg"), x, title, el("div", "set-body"), el("div", "set-foot")].forEach(
      function (node) {
        box.appendChild(node);
      }
    );
    document.body.appendChild(box);
    box.showModal();
    if (window.__layer) sets.done = window.__layer(hideSettings);
    drawSettings();
  }

  function hideSettings() {
    var was = sets;
    if (!was) return;
    sets = setting = null;
    window.__look(); // what was only tried out
    was.box.close();
    was.box.remove();
    if (!page || !page.user || !isMe(page.user.name)) return;
    if (was.saved && !editing) reload();
  }

  // false when there is something to save first
  function closeSettings() {
    if (!sets) return true;
    if (setting && !confirm("Close without saving?")) return false;
    var done = sets.done;
    hideSettings();
    if (done) done();
    return true;
  }

  function drawSettings(note) {
    if (!sets) return; // closed by now
    var now = sets;
    var kept = setting;
    now.box.classList.add("set-wait");
    load(now.name).then(
      function (user) {
        if (sets !== now) return;
        // logged out by now
        if (!user.mine) {
          setting = null;
          closeSettings();
          return show("");
        }
        now.box.classList.remove("set-wait");
        settings(user, kept);
        sayThere(note);
      },
      function (err) {
        if (sets !== now) return;
        now.box.classList.remove("set-wait");
        sayThere(err.message);
      }
    );
  }

  function sayThere(text) {
    if (!sets) return;
    var old = sets.box.querySelector(".usr-say");
    if (old) old.remove();
    if (!text) return;
    var line = el("p", "usr-say", text);
    line.setAttribute("role", "alert");
    var body = sets.box.querySelector(".set-body");
    body.prepend(line);
    body.scrollTop = 0;
  }

  var LOOKS = [
    ["", "Default"],
    ["dark", "Dark"],
    ["oled", "OLED"],
  ]; // css/themes.css

  // "kept" is what was changed here before the page had to be drawn again
  function settings(user, kept) {
    var look = kept ? kept.look : self.look;

    function changed() {
      save.disabled = false;
      setting = { look: look };
    }

    setting = null;
    var box = sets.box;
    var body = box.querySelector(".set-body");
    function busy(on) {
      box.classList.toggle("usr-saving", on);
    }
    function failed(err) {
      busy(false);
      sayThere(err.message);
    }
    busy(false);
    body.innerHTML = "";
    var save = button("Save", true, function () {
      busy(true);
      api("account/profile", { look: look }).then(function () {
        window.__look(look, true);
        setting = null;
        closeSettings();
      }, failed);
    });
    if (kept) changed();
    else save.disabled = true;
    var foot = box.querySelector(".set-foot");
    foot.innerHTML = "";
    foot.appendChild(button("Close", false, closeSettings));
    foot.appendChild(save);

    function group(name, nodes) {
      var box = el("section");
      box.appendChild(heading(name));
      nodes.forEach(function (node) {
        box.appendChild(node);
      });
      return box;
    }

    var looks = el("div", "usr-who usr-looks");
    LOOKS.forEach(function (one) {
      var btn = el("button", "", one[1]);
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(one[0] === look));
      btn.addEventListener("click", function () {
        look = one[0];
        window.__look(look);
        changed();
        [].forEach.call(looks.children, function (other) {
          other.setAttribute("aria-pressed", String(other === btn));
        });
      });
      looks.appendChild(btn);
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
      busy(true);
      api("account/rename", { name: name }).then(function (now) {
        asked = null;
        // an own profile behind it opens again under the new name once this is closed
        if (page && isMe(page.dataset.name)) page.dataset.name = now.name;
        who = now.name;
        drawFace();
        if (!sets) return;
        sets.name = now.name;
        sets.saved = true;
        drawSettings("Saved.");
      }, failed);
    });

    var ways = [];
    (offered || "").split(" ").forEach(function (p) {
      if (!NAMES[p]) return;
      if (self.logins.indexOf(NAMES[p]) < 0) {
        var add = el("a", "btn qbtn", "Add");
        add.href = "/login/" + p + "?add&to=" + encodeURIComponent("/profile/" + user.name);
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
      drop.disabled = self.logins.length < 2 && !self.code;
      ways.push(setRow(NAMES[p], [drop]));
    });
    ways.push(
      setRow("Recovery code", [
        button(self.code ? "New code" : "Create", false, function () {
          if (self.code && !confirm("Make a new code? The old one stops working.")) return;
          busy(true); // a second code would replace the one that is shown
          api("account/code", {}).then(function (now) {
            busy(false);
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
      button("Log out", false, function () {
        leave("account/logout", {}, failed);
      })
    );
    end.appendChild(
      button("Log out everywhere", false, function () {
        leave("account/logout", { all: true }, failed);
      })
    );
    var gone = button("Delete account", false, function () {
      if (!confirm("Delete your account? This can't be undone. Your artists stay listed.")) return;
      api("account/delete", {}).then(function () {
        hint(false);
        setting = null;
        location.href = "/";
      }, failed);
    });
    gone.classList.add("usr-red");
    end.appendChild(gone);

    var both = el("div", "usr-settings");
    var left = el("div");
    var right = el("div");
    left.appendChild(group("Site theme", [looks]));
    var alerts = window.__push && window.__push.button(user.name, failed);
    if (alerts) left.appendChild(group("Notifications", [setRow("This device", [alerts])]));
    // only there when someone is in them
    var hides = el("div");
    left.appendChild(hides);
    ["block", "mute"].forEach(function (name) {
      var spot = hides.appendChild(el("div"));
      window.__block.people(
        name,
        function (box) {
          if (!spot.firstChild)
            spot.appendChild(group(name === "block" ? "Blocked" : "Muted", [box]));
        },
        failed
      );
    });
    right.appendChild(group("Username", [form]));
    right.appendChild(group("Logins", ways));
    right.appendChild(end);
    both.appendChild(left);
    both.appendChild(right);
    body.appendChild(both);
  }

  var watch = null;

  // the shape of a profile until it has arrived
  function ghost() {
    var tiles = "";
    for (var i = 0; i < 8; i++) tiles += '<div class="usr-tile shine"></div>';
    return (
      '<div class="usr-cover"></div><div class="usr-body" aria-hidden="true">' +
      '<div class="usr-side"><div class="usr-card"><div class="usr-icon shine"></div></div>' +
      '</div><div class="usr-head"><div class="usr-title"><i class="shine usr-gname"></i>' +
      '<i class="shine usr-gat"></i></div></div><div class="usr-rest"><div class="usr-tabs"><i class="shine"></i><i class="shine"></i><i class="shine"></i></div>' +
      '<div class="usr-wall">' +
      tiles +
      "</div></div></div>"
    );
  }

  function isMe(name) {
    return !!who && name.toLowerCase() === who.toLowerCase();
  }

  function showUser(name, straight) {
    tabbed = { user: name, name: (history.state && history.state.tab) || "" };
    page = el("div", "wrap usr-page usr-fan usr-loading");
    page.setAttribute("aria-busy", "true");
    page.dataset.name = name;
    page.innerHTML = ghost();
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
    markMine(isMe(name)); // the menu shows it right away
    turned();

    var shown = page;
    load(name).then(
      function (user) {
        if (!page || page !== shown) return;
        if (!user.mine && isMe(user.name)) show("");
        page.removeAttribute("aria-busy");
        // an address from before they changed their username, or from the Settings button
        if (userName() && (userName() !== user.name || straight))
          history.replaceState(history.state, "", "/profile/" + user.name);
        drawUser(user);
        if (straight && user.mine) openSettings();
        window.__profileName = user.display;
        if (window.__pageTitle && userName()) window.__pageTitle(user.display);
      },
      function (err) {
        if (!page || page !== shown) return;
        page.classList.remove("usr-loading", "usr-fan");
        page.innerHTML = "";
        page.appendChild(
          el("p", "usr-none", err.status === 404 ? "This account doesn't exist." : err.message)
        );
      }
    );
  }

  function leaveUser() {
    if (watch) watch.disconnect();
    page.remove();
    page = null;
    music.classList.remove("usr-on");
    document.documentElement.classList.remove("on-profile");
    window.__profileName = "";
    window.__mxHome = "";
    editing = null;
    markMine(false);
    turned();
  }

  // an artist's card opens over the profile, anything else leaves it
  function follow() {
    var name = userName();
    var stays = name
      ? page && name.toLowerCase() === page.dataset.name.toLowerCase()
      : /^\/artist\//.test(location.pathname);
    if (page && !stays) leaveUser();
    if (!page && name) showUser(name, /[?&]settings\b/.test(location.search));
  }
  window.addEventListener("hashchange", follow);
  window.addEventListener("popstate", follow);

  /* ---- To a profile without loading the site again ---- */

  function visit(path) {
    close();
    closeMenu();
    // Back returns to the same spot
    var had = window.__leaveLayers();
    if (!had) history.replaceState(Object.assign({}, history.state, { y: window.pageYOffset }), "");
    if (page) leaveUser();
    history[had ? "replaceState" : "pushState"]({ fromHere: 1 }, "", path);
    window.dispatchEvent(new Event("hashchange"));
    window.__countView();
  }
  window.addEventListener("popstate", function (e) {
    var y = e.state && e.state.y;
    // used once, later the browser knows better
    if (y) history.replaceState(Object.assign({}, history.state, { y: 0 }), "");
    if (y && !e.popup)
      requestAnimationFrame(function () {
        window.scrollTo({ top: y, behavior: "instant" });
      });
  });
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var link = e.target.closest && e.target.closest('a[href*="/profile/"]');
    if (!link || link.target === "_blank" || link.closest(".mx-prof")) return;
    if (link.origin !== location.origin || !/^\/profile\/[\w-]+\/?$/.test(link.pathname)) return;
    e.preventDefault();
    if (page && link.pathname === location.pathname && !setting && !editing)
      return window.scrollTo({ top: 0, behavior: "smooth" });
    if (mayLeave()) visit(link.pathname);
  });

  // for the Feed (feed.js)
  window.__account = {
    api: api,
    artistCard: artistCard,
    artistField: artistField,
    artistLink: artistLink,
    blank: blank,
    button: button,
    check: check,
    close: close,
    dialog: card,
    el: el,
    hinted: hinted,
    icon: icon,
    offered: !!offered,
    onceAway: onceAway,
    picture: picture,
    quiet: quiet,
    ring: ring,
    show: show,
    songBox: songBox,
    songList: songList,
  };

  /* ---- The menu ---- */

  if (userName()) showUser(userName(), /[?&]settings\b/.test(location.search));
  else document.documentElement.classList.remove("on-profile");

  // someone who can't log in: at most the error they came back with
  if (!offered) {
    if (state && reason(state[1])) message(card("Log in"), reason(state[1]));
    return;
  }

  var label = el("a", "navlink nav-acct");
  var drop = el("div", "mx-menu acct-menu");
  var pill = document.getElementById("pill");
  label.href = "#";
  label.setAttribute("role", "button");
  drop.hidden = true;

  function dropMenu(on) {
    drop.hidden = !on;
    if (hinted()) label.setAttribute("aria-expanded", String(on));
    else label.removeAttribute("aria-expanded");
  }

  // "Log in", or your own picture
  function drawLabel() {
    var on = hinted();
    label.textContent = on ? "" : "Log in";
    label.classList.toggle("nav-me", on);
    if (on) {
      label.appendChild(el("span", "nav-face"));
      label.appendChild(el("span", "nav-word", "Account"));
      drawFace();
    }
    window.dispatchEvent(new Event("resize")); // the menu's highlight moves with the width
  }

  function drawFace() {
    if (!hinted()) return;
    var mine = api("account/me");
    window.__account.mine = mine;
    mine.then(
      function (me) {
        var face = label.querySelector(".nav-face");
        if (!face) return;
        if (me.out) return hint(false);
        if (!me.name) return;
        who = me.name;
        window.__look(setting ? setting.look : me.look, !setting);
        if (page && isMe(page.dataset.name)) markMine(true);
        if (me.ask) askBirthday();
        var shown = picture("usr-own", me.icon, blank());
        var img = shown.querySelector("img");
        if (img)
          img.onerror = function () {
            shown.replaceWith(picture("usr-own", "", blank()));
          };
        face.replaceChildren(shown);
      },
      function () {}
    );
  }

  // the menu on phones
  function closeMenu() {
    var menu = document.getElementById("menuBtn");
    if (menu && menu.getAttribute("aria-expanded") === "true") menu.click();
  }

  [
    [
      "Profile",
      function () {
        show("", true);
      },
    ],
    [
      "Bookmarks",
      function () {
        if (!window.__inPlace("/bookmarks")) location.href = "/bookmarks";
      },
    ],
    [
      "Settings",
      function () {
        show("", "settings");
      },
    ],
    [
      "Log out",
      function () {
        leave("account/logout", {}, function (err) {
          message(card("Log out"), err.message);
        });
      },
    ],
  ].forEach(function (item) {
    var link = el("a", "", item[0]);
    link.href = "#";
    link.setAttribute("role", "button");
    if (item[0] === "Profile") link.className = "acct-own"; // phones have it at the bottom
    if (item[0] === "Bookmarks") link.className = "acct-saved"; // only for phones
    link.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      dropMenu(false);
      closeMenu();
      item[1]();
    });
    drop.appendChild(link);
  });

  label.addEventListener("click", function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (hinted()) return dropMenu(drop.hidden);
    closeMenu();
    show("", true);
  });
  document.addEventListener("click", function () {
    dropMenu(false);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || drop.hidden) return;
    dropMenu(false);
    label.focus();
  });
  dropMenu(false);
  pill.appendChild(label);
  pill.appendChild(drop);
  drawLabel();

  if (state) show(reason(state[1]));
  else if (onLogin()) show("", true);

  // Forward to the login window
  window.addEventListener("popstate", function () {
    if (onLogin() && !pop) show("", true);
  });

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
    var shown = page;
    if (!shown || shown.dataset.name !== me.name || /usr-editing/.test(shown.className)) return;
    // only that part, so a song that plays goes on
    load(me.name).then(
      function (user) {
        var box = shown.querySelector(".usr-part-favorites");
        if (page !== shown || !box || editing) return;
        Object.assign(shown.user, user);
        box.innerHTML = "";
        var secret = user.hidden.indexOf("favorites") > -1;
        PARTS.favorites(user, box, secret);
        // not while the first ones are still on their way
        if (!shown.querySelector(".usr-tabs[aria-busy]")) shown.fill();
      },
      function () {}
    );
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
