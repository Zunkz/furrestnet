// Emoji by their name while writing: ":fire" shows a list, ":fire:" turns into it.
// feed.js calls window.__emoji. The names (js/data/emoji.js) are only fetched at the first ":".
(function () {
  var A = window.__account;
  if (!A) return;

  var src = document.currentScript.src;
  var version = src.indexOf("?") > -1 ? src.slice(src.indexOf("?")) : "";
  var SHOWN = 20;
  var all = null; // [{ emoji, names, words }]
  var exact = null; // { "<name>": emoji }
  var waiting = null;

  function load(then) {
    if (all) return then();
    if (waiting) return void waiting.push(then);
    waiting = [then];
    var script = document.createElement("script");
    script.src = "js/data/emoji.js" + version;
    script.onload = function () {
      exact = Object.create(null);
      all = window.FURREST_EMOJI.split("|").map(function (line) {
        var parts = line.split(" ");
        var one = {
          emoji: parts[0],
          names: parts[1].split(","),
          words: parts[2] ? parts[2].split(",") : [],
        };
        one.names.forEach(function (name) {
          if (!exact[name]) exact[name] = one.emoji;
        });
        return one;
      });
      window.FURREST_EMOJI = null;
      var then = waiting;
      waiting = null;
      then.forEach(function (run) {
        run();
      });
    };
    script.onerror = function () {
      waiting = null; // the next letter tries again
    };
    document.head.appendChild(script);
  }

  // what is being typed: { name, done, length }, or null
  function at(before) {
    var match = /(?:^|[^\w:\/])(:([a-z0-9_+-]{2,40})(:?))$/i.exec(before);
    return match && { name: match[2].toLowerCase(), done: !!match[3], length: match[1].length };
  }

  // how well a word fits, the lower the better, 0 for not at all
  function fit(word, want) {
    if (word === want) return 1;
    var from = word.indexOf(want);
    if (from < 0) return 0;
    return from === 0 ? 2 : word[from - 1] === "_" ? 3 : 6;
  }

  function search(want) {
    var found = [];
    all.forEach(function (one, place) {
      var best = 0;
      var name = one.names[0];
      one.names.forEach(function (word) {
        var how = fit(word, want);
        if (how && (!best || how < best)) {
          best = how;
          name = word;
        }
      });
      one.words.forEach(function (word) {
        var how = word === want ? 4 : word.indexOf(want) === 0 ? 5 : 0;
        if (how && (!best || how < best)) {
          best = how;
          name = one.names[0];
        }
      });
      if (best) found.push({ emoji: one.emoji, name: name, best: best, place: place });
    });
    return found
      .sort(function (a, b) {
        return a.best - b.best || a.place - b.place;
      })
      .slice(0, SHOWN);
  }

  function row(one) {
    var node = A.el("div", "fd-who fd-emoji");
    node.setAttribute("role", "option");
    node.appendChild(A.el("b", "", one.emoji));
    node.appendChild(A.el("span", "", ":" + one.name + ":"));
    return node;
  }

  window.__emoji = {
    at: at,
    load: load,
    named: function (name) {
      return exact[name];
    },
    row: row,
    search: search,
  };
})();
