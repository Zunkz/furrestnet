// Polls in the posts of the Feed: the answers, the results, and the fields to make one. See src/polls.js.
// feed.js uses window.__feedPoll.
(function () {
  var A = window.__account;
  if (!A) return;

  var el = A.el;
  var MOST = 4;
  var LETTERS = 40;
  var lists = 0;

  function many(count, word) {
    return count + " " + word + (count === 1 ? "" : "s");
  }

  function timeLeft(ends) {
    var minutes = Math.ceil((ends - Date.now()) / 60000);
    if (minutes < 1) return "Ended";
    if (minutes < 60) return many(minutes, "minute") + " left";
    if (minutes < 1440) return many(Math.floor(minutes / 60), "hour") + " left";
    return many(Math.round(minutes / 1440), "day") + " left";
  }

  // tools: stranger() and tell() of feed.js. Gives { node, paint(fresh) }.
  function box(post, tools) {
    var node = el("div", "fp-poll");
    var busy = false;
    node.setAttribute("role", "group");
    node.tabIndex = -1;

    function choose(place) {
      if (busy || tools.stranger()) return;
      busy = true;
      node.setAttribute("aria-busy", "true");
      warn("");
      A.api("feed/vote", { id: post.id, answer: place })
        .then(
          function (got) {
            var here = node.contains(document.activeElement);
            tools.tell(post.id, function (one) {
              one.post.poll = got.poll;
              if (one.poll) one.poll.paint(true);
            });
            if (here) node.focus({ preventScroll: true });
          },
          function (err) {
            if (err.status === 401) A.show();
            warn(err.message);
          }
        )
        .then(function () {
          busy = false;
          node.removeAttribute("aria-busy");
        });
    }

    function warn(text) {
      var old = node.querySelector(".fd-say");
      if (old) old.remove();
      if (!text) return;
      var line = el("p", "fd-say", text);
      line.setAttribute("role", "alert");
      node.appendChild(line);
    }

    function result(text, place) {
      var poll = post.poll;
      var share = poll.total ? Math.round((poll.counts[place] / poll.total) * 100) : 0;
      var row = el("li", "fp-row");
      var bar = el("i");
      bar.style.width = share + "%";
      row.appendChild(bar);
      row.appendChild(el("span", "fp-text", text));
      if (poll.voted === place) {
        var tick = A.icon("ok");
        tick.removeAttribute("aria-hidden");
        tick.setAttribute("role", "img");
        tick.setAttribute("aria-label", "Your vote");
        tick.title = "Your vote";
        row.classList.add("fp-mine");
        row.appendChild(tick);
      }
      row.appendChild(el("strong", "", share + "%"));
      if (poll.counts[place] && poll.counts[place] === Math.max.apply(null, poll.counts))
        row.classList.add("fp-most");
      return row;
    }

    function answer(text, place) {
      var btn = el("button", "fp-row");
      btn.type = "button";
      btn.appendChild(el("span", "fp-text", text));
      btn.addEventListener("click", function () {
        choose(place);
      });
      return btn;
    }

    function paint(fresh) {
      var poll = post.poll;
      var over = Date.now() >= poll.ends;
      var list = el(poll.counts ? "ul" : "div", "fp-list");
      node.innerHTML = "";
      node.classList.toggle("fp-fresh", !!fresh);
      node.setAttribute("aria-label", poll.counts ? "Poll results" : "Poll");
      poll.answers.forEach(function (text, place) {
        list.appendChild((poll.counts ? result : answer)(text, place));
      });
      if (poll.counts) {
        list.id = "fp" + ++lists;
        list.setAttribute("role", "list");
        node.setAttribute("aria-describedby", list.id);
      }
      node.appendChild(list);
      node.appendChild(
        el(
          "p",
          "fp-foot",
          many(poll.total, "vote") +
            " \u00b7 " +
            (over && poll.counts ? "Final results" : timeLeft(poll.ends))
        )
      );
    }

    paint();
    return { node: node, paint: paint };
  }

  // The fields of a new poll: { node, poll: { answers, days } }, kept up to date. "changed" runs after.
  function form(changed) {
    var node = el("div", "fd-pick fp-form");
    var rows = el("div", "fp-fields");
    var poll = { answers: [], days: 1 };

    function read() {
      poll.answers = [].map
        .call(rows.querySelectorAll("input"), function (input) {
          return input.value.trim();
        })
        .filter(Boolean);
      changed();
    }

    // numbers, and an x only while there are more than two
    function count() {
      [].forEach.call(rows.children, function (row, at) {
        var input = row.firstChild;
        input.placeholder = "Answer " + (at + 1);
        input.setAttribute("aria-label", "Answer " + (at + 1));
        row.lastChild.setAttribute("aria-label", "Remove answer " + (at + 1));
        row.lastChild.hidden = rows.children.length < 3;
      });
      more.hidden = rows.children.length >= MOST;
      read();
    }

    function add() {
      var row = el("div", "fp-field");
      var input = el("input");
      input.type = "text";
      input.maxLength = LETTERS;
      input.autocomplete = "off";
      input.addEventListener("input", read);
      row.appendChild(input);
      row.appendChild(
        A.button("\u00d7", false, function () {
          row.remove();
          count();
          rows.lastChild.firstChild.focus();
        })
      );
      row.lastChild.classList.add("fp-x");
      rows.appendChild(row);
      return input;
    }

    var more = A.button("Add answer", false, function () {
      var input = add();
      count();
      input.focus();
    });
    var bar = el("div", "fp-bar");
    var days = el("div", "fp-days");
    days.setAttribute("role", "group");
    days.setAttribute("aria-label", "Length");
    [1, 3, 7].forEach(function (length) {
      var btn = el("button", "", many(length, "day"));
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(length === poll.days));
      btn.addEventListener("click", function () {
        poll.days = length;
        [].forEach.call(days.children, function (one) {
          one.setAttribute("aria-pressed", String(one === btn));
        });
      });
      days.appendChild(btn);
    });
    more.classList.add("fp-more");
    add();
    add();
    bar.appendChild(days);
    bar.appendChild(more);
    node.appendChild(rows);
    node.appendChild(bar);
    count();
    return { node: node, poll: poll };
  }

  window.__feedPoll = { box: box, form: form };
})();
