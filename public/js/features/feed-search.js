// Search in the Feed (/search?q=...&in=people): posts and people. See src/search.js.
// feed.js calls window.__search; what it needs from there is in window.__feed.
(function () {
  var node = document.getElementById("fdSearch");
  var A = window.__account;
  if (!node || !A) return;

  var el = A.el;
  var api = A.api;
  var box = null; // the field
  var tabs = null;
  var list = null;
  var more = null;
  var now = null; // what is shown: { key, q, kind, next, busy, spot }
  var timer = 0;

  /* ---- The address ---- */

  function asked() {
    var params = new URLSearchParams(location.search);
    return {
      // never half an emoji at the end, no address can be made of that
      q: (params.get("q") || "")
        .trim()
        .slice(0, 100)
        .replace(/[\uD800-\uDBFF]$/, ""),
      kind: params.get("in") === "people" ? "people" : "posts",
    };
  }

  function keyOf(want) {
    return want.kind + " " + want.q;
  }

  // the search is always in the address, so it is still there after Back
  function keep(want) {
    var query = [];
    if (want.q) query.push("q=" + encodeURIComponent(want.q));
    if (want.kind === "people") query.push("in=people");
    history.replaceState(
      history.state,
      "",
      location.pathname + (query.length ? "?" + query.join("&") : "")
    );
  }

  /* ---- The page ---- */

  function build() {
    var form = el("form", "fd-title fs-bar");
    form.setAttribute("role", "search");
    var sign = el("span", "fs-i");
    sign.setAttribute("aria-hidden", "true");
    sign.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="10.5" cy="10.5" ' +
      'r="6.3" stroke-width="2.4"/><path d="m15.5 15.5 5 5" stroke-width="3"/></svg>';
    box = el("input", "fs-q");
    box.type = "search";
    box.maxLength = 100;
    box.placeholder = "Search";
    box.autocomplete = "off";
    box.enterKeyHint = "search";
    box.setAttribute("aria-label", "Search posts and people");
    box.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(typed, 400);
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      typed();
    });
    form.appendChild(sign);
    form.appendChild(box);

    tabs = el("div", "fd-title fd-tabs fs-tabs");
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "Search in");
    [
      ["posts", "Posts"],
      ["people", "People"],
    ].forEach(function (item) {
      var btn = el("button", "", item[1]);
      btn.type = "button";
      btn.dataset.kind = item[0];
      btn.addEventListener("click", function () {
        typed(item[0]);
      });
      tabs.appendChild(btn);
    });

    list = el("div");
    more = A.button("More", false, load);
    more.classList.add("fd-more");
    more.hidden = true;
    [form, tabs, list, more].forEach(function (part) {
      node.appendChild(part);
    });
    if (window.IntersectionObserver)
      new IntersectionObserver(
        function (seen) {
          if (seen[0].isIntersecting && !more.hidden) load();
        },
        { rootMargin: "600px" }
      ).observe(more);
  }

  function onPage() {
    return /\/search\/?$/.test(location.pathname);
  }

  // what is in the field; "kind" when a tab was pressed
  function typed(kind) {
    clearTimeout(timer);
    if (!onPage()) return;
    keep({ q: box.value.trim(), kind: kind || (now && now.kind) || "posts" });
    start();
  }

  function start() {
    var want = asked();
    if (now && now.key === keyOf(want)) return;
    now = {
      key: keyOf(want),
      q: want.q,
      kind: want.kind,
      next: "",
      busy: false,
      spot: 0,
      empty: 0,
    };
    tabs.querySelectorAll("button").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.dataset.kind === want.kind));
    });
    if (box.value.trim() !== want.q) box.value = want.q;
    list.innerHTML = "";
    list.className = want.kind === "people" ? "fs-people" : "fd-list";
    more.hidden = true;
    window.__feed.say(node, "");
    if (want.q) load();
    else window.__feed.fit();
  }

  function load() {
    var mine = now;
    var F = window.__feed;
    if (mine.busy) return;
    mine.busy = true;
    more.disabled = true;
    var wait = list.firstChild ? null : F.waiting(5);
    if (wait) list.appendChild(wait);
    list.setAttribute("aria-busy", "true");
    F.say(node, "");
    api(
      "feed/search?in=" +
        mine.kind +
        "&q=" +
        encodeURIComponent(mine.q) +
        (mine.next ? "&before=" + mine.next : "")
    )
      .then(
        function (got) {
          if (now !== mine) return; // something else was typed
          if (wait) wait.remove();
          mine.busy = false;
          if (got.off) {
            list.appendChild(F.none(got.error));
            more.hidden = true;
            return;
          }
          var found = mine.kind === "people" ? got.people : got.posts;
          found.forEach(function (one) {
            list.appendChild(mine.kind === "people" ? person(one) : F.postCard(one));
          });
          mine.next = got.next;
          more.hidden = !got.next;
          // none on this stretch: look on, but not forever
          mine.empty = found.length ? 0 : mine.empty + 1;
          if (got.next && !list.firstChild && mine.empty < 10) return void setTimeout(again, 0);
          if (!list.firstChild && !got.next) list.appendChild(F.none("No results."));
        },
        function (err) {
          if (now !== mine) return;
          if (wait) wait.remove();
          mine.busy = false;
          more.hidden = false;
          F.say(node, err.message);
        }
      )
      .then(function () {
        if (now !== mine) return;
        more.disabled = false;
        list.removeAttribute("aria-busy");
        F.fit();
      });

    function again() {
      if (now === mine) load();
    }
  }

  // like the rows under Followers
  function person(one) {
    var line = el("div", "fd-person");
    var link = el("a", "fd-who");
    link.href = "/profile/" + one.name;
    link.dataset.person = one.name;
    link.appendChild(A.picture("fd-pic", one.icon, A.cover(one.name)));
    link.appendChild(A.check(el("strong", "", one.display), one));
    link.appendChild(el("span", "", "@" + one.name));
    line.appendChild(link);
    if (one.mine) return line;
    var btn = A.button("", false, function () {
      if (!A.hinted()) return A.show();
      btn.disabled = true;
      window.__feed.say(node, "");
      api("feed/follow", { name: one.name, on: !one.followed })
        .then(
          function (got) {
            one.followed = got.on;
            window.dispatchEvent(
              new CustomEvent("furrest-follow", { detail: { name: one.name, on: got.on } })
            );
          },
          function (err) {
            window.__feed.say(node, err.message);
          }
        )
        .then(function () {
          btn.disabled = false;
          paint();
        });
    });
    function paint() {
      btn.textContent = one.followed ? "Following" : "Follow";
    }
    paint();
    line.appendChild(btn);
    return line;
  }

  // someone else is looking now
  window.addEventListener("furrest-account", function () {
    now = null;
  });

  window.__search = {
    // back from a post everything is still there, and where it was
    draw: function () {
      if (window.__pageTitle) window.__pageTitle("Search");
      if (!box) build();
      var spot = now && now.key === keyOf(asked()) ? now.spot : 0;
      start();
      if (spot) window.scrollTo({ top: spot, behavior: "instant" });
      if (!now.q && document.activeElement === document.body) this.focus();
    },
    leave: function () {
      clearTimeout(timer);
      if (now && !onPage()) now.spot = window.pageYOffset;
    },
    focus: function () {
      if (!box) return;
      window.scrollTo({ top: 0, behavior: "instant" });
      box.focus({ preventScroll: true });
      box.select();
    },
  };
})();
