// Reports in the Feed (/reports): posts people have reported, only for admins. See src/feed.js.
// feed.js calls window.__reports; what it needs from there is in window.__feed.
(function () {
  var node = document.getElementById("fdReports");
  var A = window.__account;
  if (!node || !A) return;

  var el = A.el;
  var round = 0;

  function ban(account) {
    return fetch("/api/admin/accounts/ban", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Admin": "1" },
      body: JSON.stringify({ id: account, banned: true }),
    }).then(function (res) {
      if (!res.ok) throw new Error("Something went wrong.");
    });
  }

  function row(post, done) {
    var card = window.__feed.postCard(post, {});
    var main = card.querySelector(".fd-main");
    var bar = el("div", "rp-do");

    function add(text, ask, run, gone) {
      bar.appendChild(
        A.button(text, false, function () {
          if (ask && !confirm(ask)) return;
          bar.inert = true;
          window.__feed.say(main, "");
          run().then(
            function () {
              done(gone);
            },
            function (err) {
              bar.inert = false;
              window.__feed.say(main, err.message);
            }
          );
        })
      );
    }
    var mine = function (one) {
      return one === post;
    };
    add(
      post.held ? "Unhide" : "Keep",
      "",
      function () {
        return A.api("feed/keep", { id: post.id });
      },
      mine
    );
    add(
      "Delete",
      "Delete this post by @" + post.by.name + "?",
      function () {
        return A.api("feed/delete", { id: post.id });
      },
      mine
    );
    if (!post.mine)
      add(
        "Ban",
        "Ban @" + post.by.name + "? Their posts won't show any more.",
        function () {
          return ban(post.account);
        },
        function (one) {
          return one.account === post.account;
        }
      );
    if (post.reasons.length) {
      var why = main.appendChild(el("ul", "rp-why"));
      post.reasons.forEach(function (one) {
        var line = why.appendChild(el("li"));
        if (one.kind) line.appendChild(el("strong", "", one.kind));
        if (one.text) line.appendChild(el("span", "", one.text));
      });
    }
    bar.children[1].classList.add("rp-red");
    if (bar.children[2]) bar.children[2].classList.add("rp-red");
    main.appendChild(bar);
    return card;
  }

  function draw() {
    var now = ++round;
    if (window.__pageTitle) window.__pageTitle("Reports");
    node.innerHTML = "";
    node.appendChild(el("div", "fd-title", "Reports"));
    var list = node.appendChild(el("div", "fd-list"));
    var wait = node.appendChild(window.__feed.waiting(3));
    A.api("feed/reports").then(
      function (got) {
        if (now !== round) return;
        wait.remove();
        if (got.off) return list.appendChild(window.__feed.none(got.error));
        var left = [];

        function count() {
          if (window.__notices) window.__notices.reported(left.length);
          if (!left.length) list.appendChild(window.__feed.none("No reports."));
          window.__feed.fit();
        }
        left = got.posts.map(function (post) {
          var one = { post: post };
          one.node = row(post, function (gone) {
            left = left.filter(function (other) {
              if (!gone(other.post)) return true;
              other.node.remove();
              return false;
            });
            count();
          });
          list.appendChild(one.node);
          return one;
        });
        count();
      },
      function (err) {
        if (now !== round) return;
        wait.remove();
        list.appendChild(window.__feed.none(err.message));
      }
    );
  }

  window.__reports = { draw: draw };
})();
