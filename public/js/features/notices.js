// Notifications (/notifications): who followed, liked, reposted, quoted, replied or tagged.
// feed.js calls window.__notices. Uses the parts account.js shares in window.__account.
(function () {
  var A = window.__account;
  if (!A) return;

  var el = A.el;
  var api = A.api;
  var PERSON =
    '<svg viewBox="0 0 24 24"><g fill="currentColor"><circle cx="9.5" cy="7.5" r="4.7"/>' +
    '<path d="M1 21c0-5 3.6-7.6 8.5-7.6S18 16 18 21zM18.2 5.5h2.6v3h3v2.6h-3v3h-2.6v-3h-3V8.5h3z"/></g></svg>';
  var DID = { like: " liked your post", repost: " reposted your post", follow: " followed you" };

  // the words after the names
  function did(note) {
    if (note.kind !== "in") return DID[note.kind];
    return " tagged you in a " + (note.post.pics ? "picture" : "video");
  }

  /* ---- Parts feed.js has too ---- */

  function feed(name) {
    return (window.__feed && window.__feed[name]) || own[name];
  }

  var own = {
    visit: function (path) {
      location.href = path;
    },
    when: function (at) {
      var minutes = Math.floor((Date.now() - at) / 60000);
      if (minutes < 1) return "now";
      if (minutes < 60) return minutes + "m";
      if (minutes < 1440) return Math.floor(minutes / 60) + "h";
      if (minutes < 10080) return Math.floor(minutes / 1440) + "d";
      return new Date(at).toLocaleDateString("en", { month: "short", day: "numeric" });
    },
    none: function (text) {
      return el("p", "fd-none", text);
    },
    waiting: function (rows) {
      var box = el("div", "fd-list fd-wait");
      box.setAttribute("aria-hidden", "true");
      for (var i = 0; i < rows; i++) {
        var row = el("div", "fd-post");
        var lines = el("div", "fd-main");
        row.appendChild(el("span", "fd-face"));
        for (var n = 0; n < 3; n++) lines.appendChild(el("i"));
        row.appendChild(lines);
        box.appendChild(row);
      }
      return box;
    },
    postCard: function (post) {
      var card = el("article", "fd-post");
      var main = el("div", "fd-main");
      var head = el("div", "fd-head");
      var name = el("a", "fd-name");
      name.href = profile(post.by);
      name.dataset.person = post.by.name;
      name.appendChild(A.check(el("strong", "", post.by.display), post.by));
      name.appendChild(el("span", "", "@" + post.by.name));
      head.appendChild(name);
      head.appendChild(el("span", "fd-time", own.when(post.at)));
      main.appendChild(head);
      if (post.text) main.appendChild(el("p", "fd-text", post.text));
      card.appendChild(face(post.by, "fd-face"));
      card.appendChild(main);
      opens(card, status(post.by.name, post.num));
      return card;
    },
  };

  /* ---- Small pieces ---- */

  function profile(person) {
    return "/profile/" + person.name;
  }

  function status(name, num) {
    return profile({ name: name }) + "/status/" + num;
  }

  function face(person, cls) {
    var link = A.ring(el("a", cls), person);
    link.href = profile(person);
    link.dataset.person = person.name;
    link.setAttribute("aria-hidden", "true");
    link.tabIndex = -1;
    link.appendChild(A.picture("fd-pic", person.icon, A.blank()));
    return link;
  }

  function named(person) {
    var link = A.check(el("a", "nt-name", person.display), person);
    link.href = profile(person);
    link.dataset.person = person.name;
    return link;
  }

  function sign(kind) {
    var box = el("span", "nt-sign nt-" + kind);
    box.setAttribute("aria-hidden", "true");
    if (kind === "follow") box.innerHTML = PERSON;
    else box.appendChild(A.icon(kind === "in" ? "person" : kind));
    return box;
  }

  function ago(at) {
    var text = feed("when")(at);
    var time = el("time", "nt-time", /^\d+[mhd]$/.test(text) ? text + " ago" : text);
    time.dateTime = new Date(at).toISOString();
    time.title = new Date(at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
    return time;
  }

  // a click anywhere on it that isn't on something of its own
  function opens(node, path) {
    node.addEventListener("click", function (e) {
      if (e.target.closest("a, button, iframe")) return;
      if (String(window.getSelection())) return;
      if (/^\/profile\/[\w-]+\/status\//.test(path)) feed("visit")(path);
      else location.href = path;
    });
  }

  function say(node, text) {
    var old = node.querySelector(":scope > .fd-say");
    if (old) old.remove();
    if (!text) return;
    var line = el("p", "fd-say", text);
    line.setAttribute("role", "alert");
    node.appendChild(line);
  }

  /* ---- One notification ---- */

  // "A", "A and B", "A, B and 3 others"
  function sentence(note) {
    var line = el("p", "nt-line");
    var total = note.by.length + (note.more || 0);
    var shown = total > 2 ? note.by.slice(0, 2) : note.by;
    var others = total - shown.length;
    shown.forEach(function (person, at) {
      if (at)
        line.appendChild(
          document.createTextNode(at === shown.length - 1 && !others ? " and " : ", ")
        );
      line.appendChild(named(person));
    });
    if (others) {
      line.appendChild(document.createTextNode(" and "));
      line.appendChild(el("strong", "", others + (others === 1 ? " other" : " others")));
    }
    line.appendChild(document.createTextNode(did(note)));
    return line;
  }

  function followBack(person, main) {
    var on = false;
    var btn = A.button("Follow back", true, function () {
      btn.disabled = true;
      say(main, "");
      api("feed/follow", { name: person.name, on: !on })
        .then(
          function (now) {
            on = now.on;
            btn.textContent = on ? "Following" : "Follow back";
            btn.classList.toggle("btn-primary", !on);
            btn.classList.toggle("qbtn-lit", !on);
            window.dispatchEvent(
              new CustomEvent("furrest-follow", { detail: { name: person.name, on: now.on } })
            );
          },
          function (err) {
            say(main, err.message);
          }
        )
        .then(function () {
          btn.disabled = false;
        });
    });
    btn.classList.add("nt-back");
    return btn;
  }

  // everyone a line is about, folded in at first
  function people(note, faces) {
    var list = el("div", "nt-all");
    var fold = el("button", "nt-fold");
    fold.type = "button";
    fold.setAttribute("aria-label", "Show everyone");
    fold.setAttribute("aria-expanded", "false");
    fold.appendChild(A.icon("down"));
    fold.addEventListener("click", function () {
      var open = list.hidden;
      list.hidden = !open;
      fold.setAttribute("aria-expanded", String(open));
      if (window.__scrollFit) window.__scrollFit();
    });
    list.hidden = true;
    note.by.forEach(function (person) {
      var row = el("a", "nt-one");
      row.href = profile(person);
      row.dataset.person = person.name;
      row.appendChild(A.picture("fd-pic", person.icon, A.blank()));
      row.appendChild(A.check(el("strong", "", person.display), person));
      row.appendChild(el("span", "", "@" + person.name));
      list.appendChild(row);
    });
    if (note.more) list.appendChild(el("span", "nt-rest", "and " + note.more + " more"));
    faces.appendChild(fold);
    return list;
  }

  function grouped(note) {
    var row = el("article", "nt-row");
    var main = el("div", "nt-main");
    var total = note.by.length + (note.more || 0);
    var alone = note.kind === "follow" && total === 1;

    if (alone) {
      var who = el("div", "nt-who");
      who.appendChild(face(note.by[0], "fd-face"));
      who.appendChild(sign("follow"));
      row.appendChild(who);
    } else {
      var faces = el("div", "nt-faces");
      row.appendChild(sign(note.kind));
      note.by.slice(0, 3).forEach(function (person) {
        faces.appendChild(face(person, "fd-face"));
      });
      main.appendChild(faces);
      if (total > 1) main.appendChild(people(note, faces));
    }

    main.appendChild(sentence(note));
    var about = note.about;
    if (note.kind === "in")
      about = { name: note.post.by.name, num: note.post.num, text: note.post.text };
    if (about && (about.text || about.has))
      main.appendChild(el("p", "nt-about", about.text || about.has));
    main.appendChild(ago(note.at));
    row.appendChild(main);
    if (alone && !note.followed) row.appendChild(followBack(note.by[0], main));

    if (about) opens(row, status(about.name, about.num));
    else if (total === 1) opens(row, profile(note.by[0]));
    else {
      row.addEventListener("click", function (e) {
        if (!e.target.closest("a, button")) row.querySelector(".nt-fold").click();
      });
    }
    return row;
  }

  function line(note) {
    if (!DID[note.kind] && note.kind !== "in")
      return note.post ? feed("postCard")(note.post) : null;
    return note.by && note.by.length ? grouped(note) : null;
  }

  /* ---- The page ---- */

  var last = null; // what is drawn now; older answers are thrown away

  function draw(node) {
    var mine = (last = { next: "", busy: false, seen: -1 });
    node.innerHTML = "";
    var head = node.appendChild(el("div", "fd-title", "Notifications"));
    if (!A.hinted()) {
      var top = el("div", "fd-top");
      if (A.offered)
        top.appendChild(
          A.button("Log in", true, function () {
            A.show();
          })
        );
      node.appendChild(top);
      return;
    }

    // for when the site is closed; once it is on, the way to turn it off is in Settings
    if (window.__push && A.mine)
      A.mine.then(
        function (me) {
          if (!me.name || !head.isConnected) return;
          var btn = window.__push.button(
            me.name,
            function (err) {
              say(node, err.message);
            },
            function (on) {
              btn.hidden = on;
              if (on) say(node, "");
            }
          );
          if (!btn) return;
          btn.classList.add("nt-on");
          btn.hidden = true;
          head.appendChild(btn);
        },
        function () {}
      );

    var list = el("div", "nt-list");
    var more = A.button("More", false, function () {
      load();
    });
    more.classList.add("fd-more");
    more.hidden = true;
    node.appendChild(list);
    node.appendChild(more);
    if (window.IntersectionObserver)
      new IntersectionObserver(
        function (seen) {
          if (seen[0].isIntersecting && !more.hidden) load();
        },
        { rootMargin: "600px" }
      ).observe(more);

    var part = ""; // "Today" or "Earlier", whichever was written last

    function heading(at) {
      var name =
        new Date(at).toDateString() === new Date().toDateString() || at > Date.now()
          ? "Today"
          : "Earlier";
      if (name === part && list.firstChild) return;
      part = name;
      list.appendChild(el("h2", "nt-part", name));
    }

    function load() {
      if (mine.busy) return;
      mine.busy = true;
      var wait = list.firstChild ? null : feed("waiting")(5);
      if (wait) list.appendChild(wait);
      say(node, "");
      function stale() {
        return last !== mine;
      }
      api("feed/notes" + (mine.next ? "?before=" + mine.next : "")).then(
        function (got) {
          if (wait) wait.remove();
          if (stale()) return;
          mine.busy = false;
          if (got.off) return list.appendChild(feed("none")(got.error));
          // new is what came after the visit before this one
          if (mine.seen < 0) {
            mine.seen = got.seen || 0;
            seen(got.now);
          }
          got.notes.forEach(function (note) {
            var row = line(note);
            if (!row) return;
            heading(note.at);
            row.classList.toggle("nt-new", note.at > mine.seen);
            list.appendChild(row);
          });
          mine.next = got.next;
          more.hidden = !got.next;
          if (!list.firstChild && !got.next)
            list.appendChild(feed("none")("No notifications yet."));
          if (window.__scrollFit) requestAnimationFrame(window.__scrollFit);
        },
        function (err) {
          if (wait) wait.remove();
          if (stale()) return;
          mine.busy = false;
          if (err.status === 401) return A.show();
          say(node, err.message);
          more.hidden = false;
        }
      );
    }
    load();
  }

  /* ---- How many are new ---- */

  var told = null;
  var unread = 0;
  var reports; // how many wait, only for admins
  var timer = 0;
  var round = 0;
  var IDLE = 5 * 60000;
  var active = Date.now(); // when they last did something here
  var paused = false;

  function tell(count, waiting) {
    if (count === unread && waiting === reports) return;
    unread = count;
    reports = waiting;
    if (told) told(count, waiting);
  }

  function seen(at) {
    round++; // an answer that is still on its way is old now
    api("feed/seen", { at: at }).catch(function () {});
    tell(0, reports);
  }

  function ask() {
    clearTimeout(timer);
    if (!told || document.hidden || !A.hinted()) return;
    // nobody is there: asks again as soon as they are back
    paused = Date.now() - active > IDLE;
    if (paused) return;
    var now = ++round;
    timer = setTimeout(ask, 60000);
    api("feed/unread").then(
      function (got) {
        if (now === round) tell(got.count || 0, got.reports);
      },
      function () {}
    );
  }

  function here() {
    active = Date.now();
    if (paused) ask();
  }
  ["pointermove", "pointerdown", "keydown", "scroll"].forEach(function (type) {
    window.addEventListener(type, here, { passive: true });
  });
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) active = Date.now();
    ask();
  });
  window.addEventListener("furrest-account", function () {
    round++;
    tell(0);
    ask();
  });

  window.__notices = {
    draw: draw,
    count: function (cb) {
      told = cb;
      cb(unread, reports);
      ask();
    },
    reported: function (count) {
      tell(unread, count);
    },
  };
})();
