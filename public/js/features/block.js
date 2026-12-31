// Block and Mute: the "..." menu on posts and profiles, and the two lists in the settings.
// See src/blocks.js. Uses window.__account (account.js), which is there by the time it's needed.
(function () {
  var open = null; // { btn, node }

  function close(focus) {
    if (!open) return;
    var old = open;
    open = null;
    old.node.remove();
    old.btn.setAttribute("aria-expanded", "false");
    if (focus) old.btn.focus();
  }

  // items: [text, run], without "run" it can't be chosen
  // upwards when there is no room below; in a box that scrolls, when there is none in it
  function turn(node, btn) {
    var box = node.getBoundingClientRect();
    var around = node.closest(".fd-inside");
    var edge = around && around.getBoundingClientRect();
    if (
      edge
        ? box.bottom > Math.min(edge.bottom, innerHeight) - 6 &&
          btn.getBoundingClientRect().top - box.height > edge.top
        : box.bottom > innerHeight - 90
    )
      node.classList.add("fd-menu-up");
    return box;
  }

  function show(btn, items) {
    var was = open && open.btn === btn;
    close();
    if (was) return;
    var el = window.__account.el;
    var node = el("div", "mx-menu fd-menu bl-menu");
    node.setAttribute("role", "menu");
    items.forEach(function (item) {
      var link = el("a", item[2] || "", item[0]);
      link.setAttribute("role", "menuitem");
      link.href = "#";
      if (!item[1]) link.setAttribute("aria-disabled", "true");
      link.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (!item[1]) return;
        close(true);
        item[1]();
      });
      node.appendChild(link);
    });
    btn.setAttribute("aria-expanded", "true");
    btn.parentNode.appendChild(node);
    open = { btn: btn, node: node };
    var box = turn(node, btn);
    if (box.left < 8) node.classList.add("bl-left");
    if (btn.matches(":focus-visible")) node.firstChild.focus();
  }

  document.addEventListener("click", function (e) {
    if (open && !open.btn.contains(e.target)) close();
  });
  document.addEventListener("keydown", function (e) {
    if (!open) return;
    if (e.key === "Escape") return close(true);
    if (e.key === "Tab") return close();
    var step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    var links = [].slice.call(open.node.children);
    var at = links.indexOf(document.activeElement);
    links[
      at < 0 ? (step > 0 ? 0 : links.length - 1) : (at + step + links.length) % links.length
    ].focus();
  });

  // list: "block" or "mute". Everything that shows people hears of it.
  function set(name, list, on) {
    return window.__account.api("feed/" + list, { name: name, on: on }).then(function (now) {
      window.dispatchEvent(
        new CustomEvent("furrest-follow", {
          detail: list === "block" && now.on ? { name: name, on: false } : null,
        })
      );
      window.dispatchEvent(
        new CustomEvent("furrest-hide", { detail: { name: name, list: list, on: now.on } })
      );
      return now;
    });
  }

  // person: { name, kind }; failed(err)
  function items(person, muted, failed) {
    var at = "@" + person.name;
    var list = [
      [
        (muted ? "Unmute " : "Mute ") + at,
        function () {
          set(person.name, "mute", !muted).catch(failed);
        },
      ],
    ];
    if (person.kind !== "staff")
      list.push([
        "Block " + at,
        function () {
          if (confirm("Block " + at + "?")) set(person.name, "block", true).catch(failed);
        },
      ]);
    return list;
  }

  // puts the menu around a button; get() gives the items when it is pressed
  function around(btn, get) {
    var box = window.__account.el("span", "fd-around bl-around");
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");
    btn.addEventListener("click", function () {
      var list = get();
      if (list) show(btn, list);
    });
    box.appendChild(btn);
    return box;
  }

  /* ---- In the settings ---- */

  // the people in one list, or nothing when there are none; "put" gets the box once it is known
  function people(list, put, failed) {
    var A = window.__account;
    var el = A.el;
    var box = el("div", "bl-people");
    var word = list === "block" ? "Unblock" : "Unmute";
    var next = "";
    var more = A.button("More", false, load);

    function row(person) {
      var line = el("div", "fd-person");
      var link = el("a", "fd-who");
      link.href = "/profile/" + person.name;
      link.appendChild(A.picture("fd-pic", person.icon, A.cover(person.name)));
      link.appendChild(A.check(el("strong", "", person.display), person));
      link.appendChild(el("span", "", "@" + person.name));
      line.appendChild(link);
      var on = true;
      var btn = A.button(word, false, function () {
        btn.disabled = true;
        set(person.name, list, !on)
          .then(function (now) {
            on = now.on;
            btn.textContent = on ? word : word.slice(2, 3).toUpperCase() + word.slice(3);
            label();
          })
          .catch(failed)
          .then(function () {
            btn.disabled = false;
          });
      });
      function label() {
        btn.setAttribute("aria-label", btn.textContent + " @" + person.name);
      }
      label();
      line.appendChild(btn);
      return line;
    }

    function load() {
      more.disabled = true;
      A.api("feed/hidden?list=" + list + (next ? "&from=" + next : "")).then(
        function (got) {
          got.people.forEach(function (person) {
            box.insertBefore(row(person), more);
          });
          next = got.next;
          more.hidden = !next;
          more.disabled = false;
          if (box.children.length > 1 || next) put(box);
        },
        function (err) {
          more.disabled = false;
          if (box.isConnected) failed(err);
        }
      );
    }
    more.hidden = true;
    box.appendChild(more);
    load();
  }

  window.__block = { around: around, items: items, people: people, set: set, turn: turn };
})();
