// "Log in", or your picture with its menu, on pages that don't have the rest of the site
// (/privacy). Everywhere else account.js makes it; its items lead there.
(function () {
  var pill = document.getElementById("pill");
  var HINT = "furrest-account"; // the same as in account.js
  if (!pill || !document.documentElement.getAttribute("data-login")) return;

  function hinted() {
    try {
      return !!localStorage.getItem(HINT);
    } catch (_) {
      return false;
    }
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  var label = pill.appendChild(el("a", "navlink nav-acct"));
  var drop = pill.appendChild(el("div", "mx-menu acct-menu"));

  function open(on) {
    drop.hidden = !on;
    if (hinted()) label.setAttribute("aria-expanded", String(on));
    else label.removeAttribute("aria-expanded");
  }

  function out() {
    try {
      localStorage.removeItem(HINT);
    } catch (_) {}
    window.__look("", true);
    draw();
  }

  function item(text, path, run) {
    var link = drop.appendChild(el("a", "", text));
    link.href = path;
    if (run)
      link.addEventListener("click", function (e) {
        e.preventDefault();
        run();
      });
    return link;
  }

  function face(icon) {
    var box = el("div", "usr-own");
    if (icon) {
      var img = box.appendChild(new Image());
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.onerror = function () {
        box.replaceWith(face(""));
      };
      img.src = icon;
      return box;
    }
    box.classList.add("usr-drawn");
    box.innerHTML =
      '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#cbd5dc"/><path d="M50 18c-9 0-16 6-16 19 0 9 6 14 16 14s16-5 16-14c0-13-7-19-16-19z" fill="#677686"/><path d="M20 100c4-17 17-28 30-28s26 11 30 28z" fill="#677686"/></svg>';
    return box;
  }

  function draw() {
    var on = hinted();
    label.textContent = on ? "" : "Log in";
    label.href = "/login";
    label.classList.toggle("nav-me", on);
    drop.innerHTML = "";
    open(false);
    if (!on) return void label.removeAttribute("role");
    label.setAttribute("role", "button");
    var spot = label.appendChild(el("span", "nav-face"));
    label.appendChild(el("span", "nav-word", "Account"));
    fetch("/api/account/me", { cache: "no-store" })
      .then(function (res) {
        return res.ok ? res.json() : {};
      })
      .then(
        function (me) {
          if (me.out) return out();
          if (!me.name) return;
          window.__look(me.look, true);
          spot.replaceChildren(face(me.icon));
          var own = "/profile/" + me.name;
          drop.innerHTML = "";
          item("Profile", own);
          item("Bookmarks", "/bookmarks").className = "acct-saved";
          item("Settings", own + "?settings");
          item("Log out", "#", function () {
            fetch("/api/account/logout", {
              method: "POST",
              headers: { "Content-Type": "application/json", "X-Account": "1" },
              body: "{}",
            }).then(
              function (res) {
                if (res.ok) out();
              },
              function () {}
            );
          });
        },
        function () {}
      );
  }

  label.addEventListener("click", function (e) {
    if (!hinted()) return;
    e.preventDefault();
    e.stopPropagation();
    open(drop.hidden);
  });
  document.addEventListener("click", function () {
    open(false);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || drop.hidden) return;
    open(false);
    label.focus();
  });
  draw();
})();
