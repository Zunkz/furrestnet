// Signing in, your own account, and other people's profiles (/user/<name>).
// The server puts data-login on the page for visitors who can use it; without it none of this runs.
(function () {
  var offered = document.documentElement.getAttribute("data-login");
  var state = /[?&]account=(\w+)/.exec(location.search); // back from Discord or Google
  if (state) {
    var rest = location.search.replace(/([?&])account=\w+&?/, "$1").replace(/[?&]$/, "");
    history.replaceState(history.state, "", location.pathname + rest + location.hash);
  }
  if (!offered) return;

  var NAMES = { discord: "Discord", google: "Google" };
  var HINT = "furrest-account"; // "1" while signed in. Never the name: others may use this browser
  var ERRORS = {
    error: "That didn't work. Try again.",
    banned: "This account is banned.",
    wait: "Too many tries. Wait a few minutes.",
    used: "That login already has an account.",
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

  function hint(on) {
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

  // the login buttons, without the ones already connected
  function logins(box, have, prefix) {
    var row = el("div", "acct-row");
    offered.split(" ").forEach(function (p) {
      if (have.indexOf(NAMES[p]) > -1) return;
      var link = el("a", "btn qbtn" + (prefix ? "" : " btn-primary qbtn-lit"), prefix + NAMES[p]);
      link.href =
        "/login/" + p + "?to=" + encodeURIComponent(location.pathname) + (prefix ? "&add" : "");
      row.appendChild(link);
    });
    if (row.firstChild) box.appendChild(row);
  }

  function artists(box, names, mine) {
    if (!names.length) return;
    var list = el("div", "acct-artists");
    names.forEach(function (name) {
      var row = el("div");
      var link = el("a", "", name);
      link.href = "/artist/" + encodeURIComponent(name);
      row.appendChild(link);
      if (mine && window.__changeArtist) {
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
      list.appendChild(row);
    });
    box.appendChild(el("h3", "", mine ? "Your artists" : "Artists"));
    box.appendChild(list);
  }

  /* ---- Your account ---- */

  function showOut(problem) {
    hint(false);
    var box = card("Log in");
    logins(box, [], "");
    if (problem) message(box, problem);
  }

  function showSignup() {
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
    name.placeholder = "Everyone can see this";
    name.setAttribute("aria-label", "Username");
    old.type = "checkbox";
    age.appendChild(old);
    age.appendChild(document.createTextNode("I'm 13 or older"));
    send.type = "submit";
    [name, age, send].forEach(function (node) {
      form.appendChild(node);
    });
    box.appendChild(form);
    name.focus();

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      send.disabled = true;
      api("account/create", { name: name.value.trim(), old: old.checked }).then(
        function () {
          show();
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
    var box = card(me.name);
    artists(box, me.artists, true);

    var row = el("div", "acct-row");
    row.appendChild(
      button("Request artist", true, function () {
        location.href = "/music/index/request/";
      })
    );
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
    ].forEach(function (item) {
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

  /* ---- Someone's profile ---- */

  function showUser(name) {
    // closing leads to the page below it
    history.replaceState(null, "", "/music/index/");
    card(name);
    api("user?name=" + encodeURIComponent(name)).then(
      function (user) {
        if (!pop) return;
        artists(card(user.name), user.artists, false);
        history.replaceState(history.state, "", "/user/" + user.name);
      },
      function (err) {
        if (pop) message(pop, err.status === 404 ? "This account doesn't exist." : err.message);
      }
    );
  }

  /* ---- The menu ---- */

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

  var user = /^\/user\/([\w-]+)\/?$/.exec(location.pathname);
  if (state) show(ERRORS[state[1]]);
  else if (user) showUser(user[1]);
})();
