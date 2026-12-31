// Tagging people in the pictures or the video of a post. feed.js calls window.__mediaTags.
//   picker()        the button in the box to write in: { btn, room(media, soon), names() }
//   line(people)    who is in it, under the pictures of a post
// See src/media-tags.js.
(function () {
  var A = window.__account;
  if (!A) return;

  var el = A.el;
  var MOST = 10; // in one post

  function feed(name) {
    return window.__feed[name];
  }

  /* ---- Picking them ---- */

  function picker() {
    var chosen = [];
    var btn = A.button("", false, function () {
      choose(chosen, paint);
    });
    btn.classList.add("tg-btn");
    btn.setAttribute("aria-haspopup", "dialog");

    function paint() {
      var one = chosen.length === 1 && chosen[0].display;
      var text = one || (chosen.length ? chosen.length + " people" : "Tag people");
      btn.innerHTML = "";
      btn.appendChild(A.icon("person"));
      btn.appendChild(el("span", "tg-word", text));
      btn.setAttribute("aria-label", chosen.length ? "Tagged: " + text : text);
      btn.classList.toggle("fd-on", !!chosen.length);
    }
    paint();
    btn.hidden = true;
    return {
      btn: btn,
      // "media": there is a picture or video; "soon": one is still being looked at
      room: function (media, soon) {
        btn.hidden = !media;
        if (media || soon || !chosen.length) return;
        chosen.length = 0;
        paint();
      },
      names: function () {
        return chosen.map(function (person) {
          return person.name;
        });
      },
    };
  }

  var followed = null; // { at, people }: shown before anything is typed

  function ask(typed) {
    if (typed)
      return A.api("feed/search?in=people&q=" + encodeURIComponent(typed)).then(function (got) {
        return got.people || [];
      });
    if (followed && Date.now() - followed.at < 60000) return Promise.resolve(followed.people);
    return A.api("feed/people", { name: "" }).then(function (got) {
      followed = { at: Date.now(), people: got.people };
      return got.people;
    });
  }
  window.addEventListener("furrest-account", function () {
    followed = null;
  });

  // The window to pick them in. It lies over the one the post is written in, which stays open.
  function choose(chosen, changed) {
    var box = el("dialog", "mx-prof acct tg-box");
    var gone = null;
    var timer = 0;
    var round = 0;

    function close() {
      clearTimeout(timer);
      round++;
      box.close();
      box.remove();
      if (gone) gone();
      gone = null;
    }

    box.innerHTML = '<div class="mx-prof-bg" aria-hidden="true"></div>';
    var x = el("button", "mx-prof-x", "\u00d7");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", close);
    var title = el("h2", "acct-title", "Tag people");
    title.id = "tgTitle";
    box.setAttribute("aria-labelledby", "tgTitle");

    var bar = el("div", "tg-bar");
    var field = el("input");
    field.type = "text";
    field.maxLength = 60;
    field.autocomplete = "off";
    field.autocapitalize = "off";
    field.spellcheck = false;
    field.enterKeyHint = "search";
    field.placeholder = "Search people";
    field.setAttribute("aria-label", "Search people");
    bar.appendChild(field);
    bar.appendChild(A.button("Done", true, close));

    var picked = el("div", "tg-picked");
    var list = el("div", "tg-list");
    [x, title, bar, picked, list].forEach(function (part) {
      box.appendChild(part);
    });

    function at(person) {
      for (var i = 0; i < chosen.length; i++) if (chosen[i].name === person.name) return i;
      return -1;
    }

    function turn(person) {
      var had = at(person);
      if (had > -1) chosen.splice(had, 1);
      else if (chosen.length < MOST) chosen.push(person);
      changed();
      paint();
    }

    // the chosen ones on top, and which rows are on
    function paint() {
      picked.innerHTML = "";
      picked.hidden = !chosen.length;
      chosen.forEach(function (person, i) {
        var chip = A.button("", false, function () {
          turn(person);
          (picked.children[Math.min(i, chosen.length - 1)] || field).focus();
        });
        chip.classList.add("tg-chip");
        chip.setAttribute("aria-label", "Remove " + person.display);
        chip.appendChild(el("span", "tg-word", person.display));
        chip.appendChild(el("span", "tg-off", "\u00d7"));
        picked.appendChild(chip);
      });
      [].forEach.call(list.querySelectorAll(".tg-row"), function (row) {
        var on = at(row.person) > -1;
        row.setAttribute("aria-pressed", String(on));
        row.disabled = !on && chosen.length >= MOST;
      });
    }

    function rowOf(person) {
      var row = el("button", "fd-who tg-row");
      row.type = "button";
      row.person = person;
      row.appendChild(A.picture("fd-pic", person.icon, A.cover(person.name)));
      var words = row.appendChild(el("span", "tg-who"));
      words.appendChild(A.check(el("strong", "", person.display), person));
      words.appendChild(el("span", "", "@" + person.name));
      row.appendChild(el("span", "tg-tick")).appendChild(A.icon("ok"));
      row.addEventListener("click", function () {
        turn(person);
      });
      return row;
    }

    function find() {
      var typed = field.value.trim().replace(/^@/, "");
      var mine = ++round; // an answer to what was typed before is left out
      ask(typed).then(
        function (people) {
          if (mine !== round) return;
          feed("say")(box, "");
          list.innerHTML = "";
          list.scrollTop = 0;
          people.forEach(function (person) {
            list.appendChild(rowOf(person));
          });
          if (!people.length && typed) list.appendChild(feed("none")("No results."));
          paint();
        },
        function (err) {
          if (mine === round) feed("say")(box, err.message);
        }
      );
    }

    field.addEventListener("input", function () {
      round++;
      clearTimeout(timer);
      timer = setTimeout(find, 250);
    });
    field.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" || e.isComposing) return;
      e.preventDefault();
      var first = list.querySelector('.tg-row[aria-pressed="false"]:not(:disabled)');
      if (field.value.trim() && first && first === list.firstChild) first.click();
    });
    // up and down go through the field and the rows
    box.addEventListener("keydown", function (e) {
      var step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!step) return;
      var stops = [field].concat([].slice.call(list.querySelectorAll(".tg-row:not(:disabled)")));
      var from = stops.indexOf(document.activeElement);
      var next = from < 0 ? field : stops[from + step];
      if (!next) return;
      e.preventDefault();
      next.focus();
    });
    var pressed = false; // letters marked with the mouse can end beside the window
    box.addEventListener("pointerdown", function (e) {
      pressed = beside(e);
    });
    box.addEventListener("click", function (e) {
      if (pressed && beside(e)) close();
    });
    function beside(e) {
      var edge = box.getBoundingClientRect();
      return (
        e.target === box &&
        (e.clientX < edge.left ||
          e.clientX > edge.right ||
          e.clientY < edge.top ||
          e.clientY > edge.bottom)
      );
    }
    box.addEventListener("cancel", function (e) {
      e.preventDefault();
      close();
    });

    document.body.appendChild(box);
    box.showModal();
    if (window.__layer)
      gone = window.__layer(function () {
        gone = null;
        close();
      });
    field.focus();
    paint();
    find();
  }

  /* ---- Under a post ---- */

  // a profile opens without loading the page again, but not from another profile
  function opens(link, name, first) {
    link.href = "/profile/" + name;
    link.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)
        return;
      if (/^\/profile\/[\w-]+\/?$/.test(location.pathname)) return;
      e.preventDefault();
      if (first) first(link.pathname);
      else feed("visit")(link.pathname);
    });
  }

  function named(person) {
    var link = A.check(el("a", "", person.display), person);
    link.dataset.person = person.name;
    opens(link, person.name);
    return link;
  }

  // "A", "A and B", "A, B and 3 others"
  function line(people) {
    var box = el("p", "tg-line");
    var words = el("span");
    var shown = people.slice(0, 2);
    var others = people.length - shown.length;
    box.appendChild(A.icon("person"));
    box.appendChild(words);
    shown.forEach(function (person, i) {
      if (i) words.appendChild(document.createTextNode(others ? ", " : " and "));
      words.appendChild(named(person));
    });
    if (others) {
      words.appendChild(document.createTextNode(" and "));
      var more = el("button", "", others + (others === 1 ? " other" : " others"));
      more.type = "button";
      more.addEventListener("click", function () {
        all(people);
      });
      words.appendChild(more);
    }
    return box;
  }

  // everyone, like the window with the followers
  function all(people) {
    var box = A.dialog("Tagged people");
    var list = el("div", "fd-people");
    box.classList.add("fd-compose");
    people.forEach(function (person) {
      var row = feed("personRow")(person, box);
      opens(row.querySelector(".fd-who"), person.name, function (path) {
        // closing goes one step back in the history first
        window.addEventListener(
          "popstate",
          function () {
            feed("visit")(path);
          },
          { once: true }
        );
        A.close();
      });
      list.appendChild(row);
    });
    box.appendChild(list);
  }

  window.__mediaTags = { line: line, picker: picker };
})();
