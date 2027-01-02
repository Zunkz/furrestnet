// The little card over a picture or name in the Feed: who it is, and Follow.
// Works for everything with data-person. Mouse only, asked for once the pointer has rested.
(function () {
  var A = window.__account;
  if (!A || !matchMedia("(hover: hover)").matches) return;

  var el = A.el;
  var kept = Object.create(null); // name -> { at, me }
  var card = null; // { node, by }
  var timer = 0;

  function close() {
    clearTimeout(timer);
    if (card) card.node.remove();
    card = null;
  }

  function forget() {
    kept = Object.create(null);
  }

  function ask(name) {
    var had = kept[name];
    if (had && Date.now() - had.at < 60000) return Promise.resolve(had.me);
    return A.api("feed/card?name=" + encodeURIComponent(name)).then(function (me) {
      kept[name] = { at: Date.now(), me: me };
      return me;
    });
  }

  function count(box, me, list, word) {
    var btn = el("button");
    btn.type = "button";
    btn.appendChild(el("strong", "", me[list].toLocaleString("en")));
    btn.appendChild(document.createTextNode(" " + word));
    btn.disabled = !me[list];
    btn.addEventListener("click", function () {
      close();
      window.__feed.people(me.name, list);
    });
    box.appendChild(btn);
  }

  function draw(node, me) {
    node.innerHTML = "";
    var path = "/profile/" + me.name;
    // the same banner as on the profile, or the usual colors without one
    var cover = el("a", "fc-cover");
    cover.href = path;
    cover.tabIndex = -1;
    cover.setAttribute("aria-hidden", "true");
    if (me.banner) cover.appendChild(A.picture("fc-banner", me.banner, ""));
    node.appendChild(cover);
    var top = el("div", "fc-top");
    var face = A.ring(el("a", "fd-face"), me);
    face.href = path;
    face.appendChild(A.picture("fd-pic", me.icon, A.blank()));
    top.appendChild(face);
    if (!me.mine) {
      var follow = A.button(me.followed ? "Following" : "Follow", !me.followed, function () {
        if (!A.hinted()) {
          close();
          return A.show();
        }
        follow.disabled = true;
        A.api("feed/follow", { name: me.name, on: !me.followed }).then(
          function (now) {
            forget();
            me.followers += now.on ? 1 : -1;
            me.followed = now.on;
            window.dispatchEvent(
              new CustomEvent("furrest-follow", { detail: { name: me.name, on: now.on } })
            );
            draw(node, me);
          },
          function (err) {
            follow.disabled = false;
            follow.title = err.message;
          }
        );
      });
      if (!me.followed) follow.insertBefore(A.icon("plus"), follow.firstChild);
      top.appendChild(follow);
    }
    node.appendChild(top);

    var name = A.check(el("a", "fc-name", me.display), me);
    name.href = path;
    node.appendChild(name);
    var line = el("p", "fc-at");
    line.appendChild(el("span", "", "@" + me.name));
    if (me.pronouns) line.appendChild(el("span", "", me.pronouns));
    node.appendChild(line);
    if (me.bio) node.appendChild(el("p", "fc-bio", me.bio));
    var numbers = el("p", "fc-count");
    count(numbers, me, "following", "following");
    count(numbers, me, "followers", me.followers === 1 ? "follower" : "followers");
    node.appendChild(numbers);
  }

  function open(by) {
    var name = by.dataset.person;
    ask(name).then(
      function (me) {
        if (!by.isConnected || !by.matches(":hover")) return;
        close();
        var node = el("div", "fd-card");
        draw(node, me);
        // in a dialog it has to be a part of it to be on top
        (by.closest("dialog") || document.body).appendChild(node);
        var at = by.getBoundingClientRect();
        var size = node.getBoundingClientRect();
        var under = at.bottom + 8 + size.height < innerHeight || at.top < size.height + 8;
        var top = under ? at.bottom + 8 : at.top - size.height - 8;
        node.style.top = Math.max(10, Math.min(top, innerHeight - size.height - 10)) + "px";
        node.style.left = Math.max(10, Math.min(at.left, innerWidth - size.width - 10)) + "px";
        card = { node: node, by: by };
      },
      function () {}
    );
  }

  document.addEventListener("pointerover", function (e) {
    if (e.pointerType !== "mouse" || !e.target.closest) return;
    if (card && card.node.contains(e.target)) return clearTimeout(timer);
    var by = e.target.closest("[data-person]");
    if (by && card && card.by === by) return clearTimeout(timer);
    clearTimeout(timer);
    if (by)
      timer = setTimeout(function () {
        open(by);
      }, 350);
    else if (card) timer = setTimeout(close, 180);
  });
  document.addEventListener(
    "click",
    function (e) {
      if (!card || !card.node.contains(e.target)) close();
    },
    true
  );
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") close();
  });
  window.addEventListener("scroll", close, { passive: true });
  window.addEventListener("hashchange", close);
  window.addEventListener("furrest-follow", forget);
  window.addEventListener("furrest-account", forget);
})();
