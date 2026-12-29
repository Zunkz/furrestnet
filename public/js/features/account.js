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

  // asks for an artist that is in the index already
  function manage(me) {
    var box = card("Manage artist");
    var form = el("form");
    var input = el("input");
    var list = el("div", "acct-sug");
    var send = button("Request", true, function () {});
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = "Artist";
    input.setAttribute("aria-label", "Artist");
    send.type = "submit";
    send.disabled = true;

    // the name as the index has it, or ""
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
      send.disabled = !name || me.artists.indexOf(name) > -1 || me.asked.indexOf(name) > -1;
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
            send.focus();
          });
          list.appendChild(pick);
        });
    }

    input.addEventListener("input", suggest);
    [input, list, send].forEach(function (node) {
      form.appendChild(node);
    });
    box.appendChild(form);
    input.focus();
    if (window.__loadArtists) window.__loadArtists(suggest, true);

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var name = known();
      if (!name || send.disabled) return;
      send.disabled = true;
      api("account/claim", { artist: name }).then(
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

  /* ---- Your account ---- */

  function showOut(problem) {
    hint(false);
    var box = card(state && state[1] === "join" ? "Create account" : "Log in");
    logins(box, [], "");
    if (!state || state[1] !== "join") passwordForm(box);
    if (problem) message(box, problem);
  }

  var KINDS = { listener: "Listener", artist: "Artist", label: "Label" };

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

    var form = el("form", "acct-name");
    var input = el("input");
    var save = button("Save", false, function () {});
    input.type = "text";
    input.maxLength = 30;
    input.autocomplete = "off";
    input.placeholder = "Display name";
    input.setAttribute("aria-label", "Display name");
    input.value = me.display;
    save.type = "submit";
    save.disabled = true;
    input.addEventListener("input", function () {
      save.disabled = input.value.trim() === me.display;
    });
    form.appendChild(input);
    form.appendChild(save);
    box.appendChild(form);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (save.disabled) return;
      save.disabled = true;
      api("account/display", { display: input.value }).then(
        function (now) {
          me.display = input.value = now.display;
          document.getElementById("acctTitle").textContent = now.display;
          message(box, "Saved.");
          if (page && page.dataset.name === me.name) {
            page.querySelector("h1").firstChild.data = now.display;
            window.__profileName = now.display;
            if (window.__pageTitle && userName()) window.__pageTitle(now.display);
          }
        },
        function (err) {
          save.disabled = false;
          message(box, err.message);
        }
      );
    });
    artists(box, me.artists);
    linked(box, me.events);
    if (me.asked.length) {
      box.appendChild(el("h3", "", "Requested"));
      box.appendChild(el("p", "acct-asked", me.asked.join(", ")));
    }

    var row = el("div", "acct-row");
    row.appendChild(
      button("Request artist", true, function () {
        location.href = "/music/index/request/";
      })
    );
    row.appendChild(
      button("Request event", true, function () {
        location.href = "/music/events/request";
      })
    );
    if (me.kind !== "listener") {
      row.appendChild(
        button("Manage artist", false, function () {
          manage(me);
        })
      );
    }
    row.appendChild(
      button("View profile", false, function () {
        location.href = "/user/" + me.name;
      })
    );
    box.appendChild(row);
    logins(box, me.logins, "Add ");

    function leave(path, body) {
      api(path, body).then(
        function () {
          hint(false);
          close();
        },
        function (err) {
          message(box, err.message);
        }
      );
    }

    var small = el("div", "acct-small");
    [
      [
        "Log out",
        function () {
          leave("account/logout", {});
        },
      ],
      [
        "Log out everywhere",
        function () {
          leave("account/logout", { all: true });
        },
      ],
      [
        "Delete account",
        function () {
          if (confirm("Delete your account? This can't be undone. Your artists stay listed."))
            leave("account/delete", {});
        },
      ],
    ]
      .concat(me.password ? [["Change password", changePassword]] : [])
      .forEach(function (item) {
        var btn = el("button", "", item[0]);
        btn.type = "button";
        btn.addEventListener("click", item[1]);
        small.appendChild(btn);
      });
    box.appendChild(small);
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

  // an artist's picture, or the grey stand-in the artist cards have
  function picture(cls, src) {
    var box = el("div", cls);
    if (!src) {
      box.classList.add("usr-nopic");
      box.innerHTML =
        '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 18c-9 0-16 6-16 19 0 9 6 14 16 14s16-5 16-14c0-13-7-19-16-19z"/><path d="M20 100c4-17 17-28 30-28s26 11 30 28z"/></svg>';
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

  function artistCard(artist, mine) {
    var box = el("div", "usr-artist");
    var open = el("a", "usr-open");
    var text = el("span", "usr-text");
    var genres = el("span", "mx-genres");

    open.href = "/artist/" + encodeURIComponent(artist.name);
    open.addEventListener("click", function (e) {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (window.__openArtist && window.__openArtist(artist.name)) e.preventDefault();
    });
    open.appendChild(picture("usr-pic", artist.pic));
    text.appendChild(el("strong", "", artist.name));
    artist.genres.slice(0, 3).forEach(function (genre) {
      genres.appendChild(el("span", "", genre));
    });
    if (artist.genres.length) text.appendChild(genres);
    open.appendChild(text);
    box.appendChild(open);
    if (mine) {
      box.appendChild(
        button("Edit", false, function () {
          window.__changeArtist(artist.name);
        })
      );
    }
    return box;
  }

  // the coming shows of all their artists, each one once
  function events(names, nums, box) {
    if (!window.__artistEvents) return;
    Promise.all(names.map(window.__artistEvents).concat(window.__numberedEvents(nums))).then(
      function (lists) {
        var seen = {};
        var rows = [].concat.apply([], lists).filter(function (event) {
          if (seen[event.num]) return false;
          return (seen[event.num] = true);
        });
        rows.sort(function (a, b) {
          return a.start - b.start;
        });
        if (!rows.length || !page || !page.contains(box)) return;
        box.appendChild(el("h2", "", "Upcoming events"));
        var list = el("div", "usr-events");
        box.appendChild(list);
        rows.slice(0, 12).forEach(function (event) {
          event.row(list);
        });
      },
      function () {}
    );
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
      if (src || kind === "icon") box.appendChild(picture("usr-own", src));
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
    say("");
    asked = null; // what was known about the account is old now
    page.classList.add("usr-saving");
    jobs
      .reduce(function (before, job) {
        return before.then(job);
      }, Promise.resolve())
      .then(
        function () {
          if (page) drawUser(user, true);
          if (requested) say("Request sent.");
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

  // what only the owner is told about their profile
  function addPrivate(user, me) {
    if (me.name !== user.name) return;
    user.wanted = me.wanted;
    user.waiting = me.waiting;
  }

  // with a "draft" the page is its own editor
  function drawUser(user, mine, draft) {
    user.waiting = user.waiting || {};
    page.innerHTML = "";
    page.classList.toggle("usr-editing", !!draft);
    page.appendChild(own("banner", user, draft));

    var body = el("div", "usr-body");
    var head = el("div", "usr-head");
    var title = el("div", "usr-title");
    var tools = el("div", "usr-tools");
    head.appendChild(own("icon", user, draft));
    page.dataset.name = user.name;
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
    } else {
      var heading = el("h1", "", user.display);
      title.appendChild(heading);
      window.__copyLink(heading, location.origin + "/user/" + user.name, user.display);
    }
    if (draft) {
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
    title.appendChild(el("span", "usr-at", "@" + user.name));
    if (!draft) title.appendChild(el("span", "usr-count", KINDS[user.kind]));
    if (user.artists.length) {
      title.appendChild(
        el(
          "span",
          "usr-count",
          user.artists.length + (user.artists.length === 1 ? " artist" : " artists")
        )
      );
    }
    if (user.badges.length) title.appendChild(badges(user.badges));
    head.appendChild(title);

    var buttons = [];
    if (draft) {
      buttons = [
        button("Save", true, function () {
          saveProfile(user, draft);
        }),
        button("Cancel", false, function () {
          drawUser(user, true);
        }),
      ];
    } else if (mine) {
      buttons = [
        button("Request artist", true, function () {
          location.href = "/music/index/request/";
        }),
        button("Request event", true, function () {
          location.href = "/music/events/request";
        }),
        button("Account", false, function () {
          show();
        }),
        button("Edit profile", false, function () {
          drawUser(user, true, { display: user.display, kind: user.kind });
          window.scrollTo(0, 0);
          if (matchMedia("(hover: hover)").matches)
            page.querySelector(".usr-name").focus({ preventScroll: true });
        }),
      ];
    }
    buttons.forEach(function (node) {
      tools.appendChild(node);
    });
    head.appendChild(tools);
    body.appendChild(head);
    page.appendChild(body);

    // everything below is only looked at while editing
    var rest = el("div", "usr-rest");
    rest.inert = !!draft;
    body.appendChild(rest);

    if (user.artists.length) {
      var grid = el("div", "usr-grid");
      user.artists.forEach(function (artist) {
        grid.appendChild(artistCard(artist, mine));
      });
      rest.appendChild(el("h2", "", "Artists"));
      rest.appendChild(grid);
    } else if (!user.events.length && user.kind !== "listener")
      rest.appendChild(el("p", "usr-none", "No artists yet."));

    var shows = el("div");
    rest.appendChild(shows);

    if (user.favorites.length) {
      var favs = el("div", "usr-grid");
      user.favorites.forEach(function (artist) {
        favs.appendChild(artistCard(artist));
      });
      rest.appendChild(el("h2", "", "Favorite artists"));
      rest.appendChild(favs);
    }
    events(
      user.artists.map(function (artist) {
        return artist.name;
      }),
      user.events,
      shows
    );
  }

  function showUser(name) {
    page = el("div", "wrap usr-page usr-loading");
    page.setAttribute("aria-busy", "true");
    page.innerHTML =
      '<div class="usr-cover"></div><div class="usr-body"><div class="usr-head"><div class="usr-icon"></div></div></div>';
    music.appendChild(page);
    music.classList.add("usr-on");
    document.documentElement.classList.add("on-profile");
    window.scrollTo(0, 0);

    // is it your own? Only asked when this browser is signed in
    var me = hinted()
      ? api("account").catch(function () {
          return {};
        })
      : Promise.resolve({});
    Promise.all([api("user?name=" + encodeURIComponent(name)), me]).then(
      function (got) {
        if (!page) return;
        page.classList.remove("usr-loading");
        page.removeAttribute("aria-busy");
        addPrivate(got[0], got[1]);
        drawUser(got[0], !!got[1].name && got[1].name === got[0].name);
        window.__profileName = got[0].display;
        if (window.__pageTitle && userName()) window.__pageTitle(got[0].display);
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

  if (userName()) showUser(userName());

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
    if (!page || page.dataset.name !== me.name || page.classList.contains("usr-editing")) return;
    var shown = page;
    Promise.all([api("user?name=" + encodeURIComponent(me.name)), api("account")]).then(
      function (got) {
        addPrivate(got[0], got[1]);
        if (page === shown) drawUser(got[0], true);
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
