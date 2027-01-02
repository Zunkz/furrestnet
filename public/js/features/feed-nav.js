// The Feed's own menu (left of the column, at the bottom on phones).
// feed.js calls window.__feedNav; what it needs from there is in window.__feed.
(function () {
  var root = document.getElementById("feed");
  var A = window.__account;
  if (!root || !A) return;

  var el = A.el;

  // [plain, for the page you are on]
  var LINE = '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>';
  var FULL =
    '" fill="currentColor" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>';
  var HOUSE = '<path d="M4 11 12 4l8 7v9.5h-5.5V14h-5v6.5H4z';
  var BELL = "M5.5 16.5V11a6.5 6.5 0 0 1 13 0v5.5l1.5 1.5H4z";
  var RING = '<path d="M9.5 21h5" fill="none" stroke="currentColor" stroke-width="2.2"/>';
  var HEAD = '<circle cx="12" cy="8" r="4.2';
  var BODY = '<path d="M4 20.5c.4-4.6 3.8-6 8-6s7.6 1.4 8 6z';
  var LENS = '<circle cx="10.5" cy="10.5" r="6.3';
  var STICK = '<path d="m15.5 15.5 5 5" fill="none" stroke="currentColor" stroke-width="2.8"/>';
  var SHEET = '<path d="M4 6h16v14.5H4z';
  var TOP = '<path d="M4 10.5h16M8 3v5M16 3v5" fill="none" stroke="currentColor" stroke-width="2.2"/>';
  var ICONS = {
    events: [SHEET + LINE + TOP, SHEET + LINE + TOP + '<path d="M4 10.5h16v10H4z' + FULL],
    home: [HOUSE + LINE, HOUSE + FULL],
    notes: ['<path d="' + BELL + LINE + RING, '<path d="' + BELL + FULL + RING],
    profile: [HEAD + LINE + BODY + LINE, HEAD + FULL + BODY + FULL],
    reports: [
      '<path d="M6 21V4h12l-2.5 4L18 12H6' + LINE,
      '<path d="M6 21V4h12l-2.5 4L18 12H6' + FULL,
    ],
    saved: [
      '<path d="M6 4h12v16.5l-6-4.7-6 4.7z' + LINE,
      '<path d="M6 4h12v16.5l-6-4.7-6 4.7z' + FULL,
    ],
    search: [LENS + LINE + STICK, LENS + FULL + STICK],
    write: ['<path d="m4 20 1.2-4.7L16.3 4.2l3.5 3.5L8.7 18.8zM13.5 7l3.5 3.5' + LINE],
  };

  function icon(name, full) {
    var box = el("span", "fn-i");
    box.setAttribute("aria-hidden", "true");
    box.innerHTML = '<svg viewBox="0 0 24 24">' + (ICONS[name][full ? 1 : 0] || "") + "</svg>";
    return box;
  }

  /* ---- The menu ---- */

  var bar = root.appendChild(el("nav", "fn"));
  // or its links and pictures come along with the mouse
  bar.addEventListener("dragstart", function (e) {
    e.preventDefault();
  });
  // a drag from the menu or the empty space around it would select the posts
  var beside = false;
  document.addEventListener("mousedown", function (e) {
    var here =
      root.classList.contains("on") || document.documentElement.classList.contains("on-profile");
    beside = here && (bar.contains(e.target) || /^(HTML|BODY|MAIN)$/.test(e.target.tagName));
  });
  window.addEventListener("mouseup", function () {
    beside = false;
  });
  document.addEventListener("selectstart", function (e) {
    if (beside) e.preventDefault();
  });
  var write = null;
  // the same links as in the phone menu
  var social = document.querySelector("#pill .soc").cloneNode(true);
  // they are drawn from a mask, so the pictures themselves aren't needed
  social.querySelectorAll("img").forEach(function (img) {
    img.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E";
  });
  var unread = 0;
  var reports; // how many wait, only for admins
  var shown = "";
  bar.setAttribute("aria-label", "Feed");

  function badge() {
    [
      [".fn-notes", "Notifications", unread, " new"],
      [".fn-reports", "Reports", reports, " waiting"],
    ].forEach(function (item) {
      var link = bar.querySelector(item[0]);
      if (!link) return;
      var n = item[2];
      link.querySelector(".fn-count").textContent = n > 99 ? "99+" : n || "";
      link.setAttribute("aria-label", item[1] + (n ? ", " + n + item[3] : ""));
    });
  }

  // a plain click stays on the page
  function entry(name, text, path, here, run) {
    var link = el("a", "fn-to fn-" + name);
    link.href = path;
    link.appendChild(icon(name, here));
    link.appendChild(el("span", "fn-word", text));
    link.setAttribute("aria-label", text);
    if (here) link.setAttribute("aria-current", "page");
    link.addEventListener("click", function (e) {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (run) run();
      else window.__feed.visit(path);
    });
    bar.appendChild(link);
    return link;
  }

  var html = document.documentElement;

  function onEvents() {
    return window.__route() === "events";
  }

  function events() {
    entry("events", "Events", "/events", shown === "events", function () {
      if (/^\/events\/?$/.test(location.pathname)) window.scrollTo({ top: 0, behavior: "smooth" });
      else if (!window.__inPlace("/events")) location.href = "/events";
    });
  }

  // "page": home, search, notes, saved, events, profile for your own, or "" for a post or someone's profile
  function draw(page) {
    shown = page;
    var member = A.hinted() && A.offered;
    var there = html.classList.contains("on-profile");
    // the Feed is out of sight there
    (there || page === "events" ? document.body : root).appendChild(bar);
    bar.classList.toggle("fn-events-on", page === "events");
    bar.innerHTML = "";
    entry("home", "Home", "/", page === "home", function () {
      if (page === "home") window.__feed.refresh();
      else window.__feed.visit("/");
    });
    entry("search", "Search", "/search", page === "search", function () {
      if (page === "search") window.__search.focus();
      else window.__feed.visit("/search");
    });
    root.classList.toggle("fn-guest", !member);
    if (!member) {
      events();
      return void bar.appendChild(social);
    }

    var notes = entry("notes", "Notifications", "/notifications", page === "notes", function () {
      if (page === "notes") window.__feed.renew();
      else window.__feed.visit("/notifications");
    });
    notes.querySelector(".fn-i").appendChild(el("b", "fn-count"));
    events();
    // on phones it is in the menu at the top
    entry("saved", "Bookmarks", "/bookmarks", page === "saved", function () {
      if (page === "saved") window.__feed.renew();
      else window.__feed.visit("/bookmarks");
    });
    if (reports !== undefined)
      entry("reports", "Reports", "/reports", page === "reports", function () {
        if (page === "reports") window.__reports.draw();
        else window.__feed.visit("/reports");
      })
        .querySelector(".fn-i")
        .appendChild(el("b", "fn-count"));
    badge();

    var profile = entry("profile", "Profile", "/login", page === "profile", function () {
      if (page === "profile") window.scrollTo({ top: 0, behavior: "smooth" });
      else A.show("", true);
    });
    // the way there, and on phones the picture, once it is known who it is
    if (A.mine)
      A.mine.then(
        function (me) {
          if (!me.name || !profile.isConnected) return;
          profile.href = "/profile/" + me.name;
          var face = A.picture("fn-face", me.icon, A.blank());
          profile.insertBefore(face, profile.firstChild);
        },
        function () {}
      );

    write = A.button("New post", true, function () {
      window.__feed.fresh();
    });
    write.classList.add("fn-new");
    write.setAttribute("aria-label", "New post");
    write.textContent = "";
    write.appendChild(icon("write"));
    write.appendChild(el("span", "fn-word", "New post"));
    bar.appendChild(write);
    bar.appendChild(social);
  }

  window.addEventListener("load", function () {
    if (window.__notices && window.__notices.count)
      window.__notices.count(function (n, waiting) {
        var other = (waiting === undefined) !== (reports === undefined);
        unread = n;
        reports = waiting;
        if (other) draw(shown);
        badge();
      });
  });

  // on a profile, and on Events for phones
  function elsewhere() {
    if (onEvents()) draw("events");
    else if (html.classList.contains("on-profile"))
      draw(html.classList.contains("on-own") ? "profile" : "");
    else root.appendChild(bar);
  }
  window.addEventListener("furrest-profile", elsewhere);
  window.addEventListener("furrest-account", elsewhere);
  window.addEventListener("hashchange", function () {
    if (onEvents() || shown === "events") elsewhere();
  });
  elsewhere();

  window.__feedNav = { draw: draw };
})();
