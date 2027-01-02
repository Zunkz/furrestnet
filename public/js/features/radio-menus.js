// The platform buttons on the Radio page and their playlist menus:
// a dropdown that opens on hover or click, or a popup on phones.
(function () {
  var row = document.querySelector(".rlinks");
  var platforms = Array.prototype.slice.call(document.querySelectorAll("a[data-menu-id]"));
  if (!row || !platforms.length) return;
  var open = null;
  var leaveTimer = 0;
  var dismissed = null; // closed by hand: stays closed until the mouse leaves the button
  var PHONE = window.matchMedia(
    "(max-width: 640px), (pointer: coarse) and (max-height: 500px), (pointer: coarse) and (min-width: 641px) and (max-width: 900px) and (min-aspect-ratio: 4/5) and (max-aspect-ratio: 5/4)"
  );

  function playlists() {
    var raw = row.getAttribute("data-playlists");
    if (raw != null) {
      try {
        return JSON.parse(decodeURIComponent(raw));
      } catch (_) {}
    }
    return [
      {
        label: "Furry Radio",
        note: "",
        links: {
          spotify: "default",
          ytm: "default",
          tidal: "default",
          applemusic: "default",
          soundcloud: "default",
        },
      },
    ];
  }

  // buttons switched on in the admin panel (Radio menus tab)
  var chosen = row.getAttribute("data-buttons");
  var enabled = (chosen === null ? "spotify ytm tidal" : chosen).split(" ");

  function hide(button) {
    button.hidden = true;
    button.style.setProperty("display", "none", "important");
  }

  platforms = platforms.filter(function (button) {
    if (enabled.indexOf(button.getAttribute("data-menu-id")) < 0) {
      hide(button);
      return false;
    }
    button.hidden = false;
    button.style.removeProperty("display");
    // no logo uploaded: show just the name
    var logo = button.querySelector(".rico-img img");

    function noLogo() {
      logo.parentNode.style.setProperty("display", "none", "important");
    }

    if (logo && logo.complete && !logo.naturalWidth) noLogo();
    else if (logo) logo.addEventListener("error", noLogo);
    return true;
  });

  // three to a row; leftovers get wider so every row is full
  function fitRow(list) {
    var count = list.length;
    list.forEach(function (button, i) {
      button.classList.toggle("wide", count === 2 || count === 4 || (count === 5 && i > 2));
      button.classList.toggle("full", count === 1);
    });
  }

  fitRow(platforms);

  var lists = playlists().filter(function (playlist) {
    return !/^\s*furry beats\b/i.test(playlist.label);
  });
  if (!lists.length) return;

  // a platform without playlists loses its button
  var buttons = [];
  platforms.forEach(function (button) {
    var id = button.getAttribute("data-menu-id");
    var own = button.getAttribute("href");
    var items = lists.reduce(function (found, playlist) {
      var url = playlist.links[id];
      if (url) {
        found.push({
          label: playlist.label,
          note: playlist.note,
          url: url === "default" ? own : url,
        });
      }
      return found;
    }, []);

    if (!items.length) {
      hide(button);
      return;
    }
    button.href = items[0].url;
    button.items = items;
    button.menuId = id;
    buttons.push(button);
  });

  fitRow(buttons);

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  function build(btn) {
    var id = btn.menuId;
    var box = el("div", "rmenu rmenu-" + id);
    box.id = "rmenu-" + id;
    box.setAttribute("role", "menu");
    box.setAttribute("aria-label", btn.textContent.trim());
    var list = el("div", "rmenu-list");
    box.appendChild(list);
    btn.items.forEach(function (item) {
      var link = el("a", "rmenu-item");
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.tabIndex = -1;
      link.setAttribute("role", "menuitem");
      link.setAttribute("data-l", "menu:" + btn.menuId + ":" + item.label);
      var label = el("span", "rmenu-label", item.label);
      if (item.note) label.appendChild(el("span", "rmenu-about", item.note));
      link.appendChild(label);
      link.insertAdjacentHTML(
        "beforeend",
        '<svg class="rmenu-arrow" viewBox="96 96 1008 1008" aria-hidden="true"><path d="M120 480H648V288c0-20 23-31 39-19L1095 581c12 10 12 28 0 38L687 931c-16 12-39 1-39-19V720H120c-13 0-24-11-24-24V504c0-13 11-24 24-24Z" transform="rotate(-45 600 600)" style="fill:currentColor;stroke:none"/></svg>'
      );
      link.addEventListener("click", function () {
        setTimeout(function () {
          close(true);
        }, 0);
      });

      list.appendChild(link);
    });

    return box;
  }

  function popup(btn, card) {
    var pop = el("dialog", "rpop");
    var head = el("div", "rmenu-head");
    var title = el("h3", "rmenu-title", btn.textContent.trim());
    title.id = card.id + "-title";
    head.appendChild(title);
    var closeBtn = el("button", "rmenu-x");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", T("js.close", "Close"));
    closeBtn.addEventListener("click", function () {
      close(true);
    });
    head.appendChild(closeBtn);
    card.insertBefore(head, card.firstChild);
    card.removeAttribute("role");
    card.removeAttribute("aria-label");
    card.tabIndex = -1;
    var list = card.querySelector(".rmenu-list");
    list.setAttribute("role", "menu");
    list.setAttribute("aria-labelledby", title.id);
    Array.prototype.forEach.call(list.querySelectorAll("a"), function (link) {
      link.tabIndex = 0;
    });
    pop.setAttribute("aria-labelledby", title.id);
    pop.appendChild(card);
    pop.addEventListener("click", function (e) {
      if (e.target === pop) close(true);
    });
    pop.addEventListener("cancel", function (e) {
      e.preventDefault();
      close(true);
    });
    return pop;
  }

  function place() {
    if (!open) return;
    if (open.popup !== PHONE.matches) return close();
    if (open.popup) return;
    var rect = open.btn.getBoundingClientRect();
    var box = open.box;
    var list = box.firstChild;
    if (!rect.width) return close();
    var viewW = document.documentElement.clientWidth;
    var viewH = window.innerHeight;
    var width = Math.min(Math.max(rect.width, 308), viewW - 16);
    box.style.width = width + "px";
    box.style.left =
      Math.max(8, Math.min(rect.left + (rect.width - width) / 2, viewW - width - 8)) + "px";
    list.style.maxHeight = "none";
    var need = box.offsetHeight;
    var below = viewH - rect.bottom - 16;
    var above = rect.top - 16;
    var openUp = need > below && above > below;
    var room = Math.max(96, openUp ? above : below);
    list.style.maxHeight = room - 16 + "px";
    box.classList.toggle("up", openUp);
    box.style.top = (openUp ? rect.top - 8 - box.offsetHeight : rect.bottom + 8) + "px";
  }

  function close(refocus) {
    clearTimeout(leaveTimer);
    if (!open) return;
    var btn = open.btn;
    var done = open.done;
    open.box.remove();
    open = null;
    if (done) done();
    btn.setAttribute("aria-expanded", "false");
    btn.removeAttribute("aria-controls");
    if (refocus) btn.focus({ preventScroll: true });
  }

  function show(btn, focusFirst, hovered) {
    close();
    var card = build(btn);
    var isPopup = PHONE.matches && typeof HTMLDialogElement === "function";
    var box = isPopup ? popup(btn, card) : card;
    document.body.appendChild(box);
    open = {
      btn: btn,
      box: box,
      popup: isPopup,
      hovered: !!hovered,
      // hovering shouldn't add steps to the browser's Back button
      done:
        window.__layer && !hovered
          ? window.__layer(function () {
              if (open && open.box === box) {
                open.done = null;
                close();
              }
            })
          : null,
    };

    btn.setAttribute("aria-expanded", "true");
    btn.setAttribute("aria-controls", card.id);
    if (isPopup) {
      box.showModal();
      if (!focusFirst) card.focus({ preventScroll: true });
    } else {
      place();
    }

    if (focusFirst) box.querySelector("a").focus({ preventScroll: true });
  }

  /* ---- Opening on hover (mouse only) ---- */

  // a short grace period, so the mouse can cross the gap between button and list
  function leave(e) {
    if (e.pointerType !== "mouse") return;
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(function () {
      if (open && open.hovered) close();
    }, 180);
  }

  function stay() {
    clearTimeout(leaveTimer);
  }

  function hoverable(btn) {
    btn.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse" || e.buttons || PHONE.matches) return;
      if (open && open.btn === btn) return stay();
      // the page moving under a still mouse doesn't count
      if (dismissed === btn || (!e.movementX && !e.movementY)) return;
      show(btn, false, true);
      open.box.addEventListener("pointerenter", stay);
      open.box.addEventListener("pointerleave", leave);
    });
    btn.addEventListener("pointerleave", function (e) {
      dismissed = null;
      leave(e);
    });
  }

  buttons.forEach(function (btn) {
    hoverable(btn);
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");
    var arrow = btn.querySelector(".rarr");
    if (arrow) {
      arrow.classList.add("rarr-menu");
      arrow.querySelector("path").setAttribute("transform", "rotate(90 600 600)");
    }
    btn.addEventListener("click", function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (!open || open.btn !== btn) return show(btn, e.detail === 0);
      // a click on a list opened by hovering keeps it open
      if (open.hovered) {
        open.hovered = false;
        return;
      }
      dismissed = btn;
      close();
    });

    btn.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowDown") return;
      e.preventDefault();
      e.stopPropagation(); // or the list moves on to its second line
      show(btn, true);
    });
  });

  document.addEventListener(
    "pointerdown",
    function (e) {
      if (open && !open.box.contains(e.target) && !open.btn.contains(e.target)) close();
    },
    true
  );

  document.addEventListener("keydown", function (e) {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      dismissed = open.btn;
      close(true);
      return;
    }

    if (e.key === "Tab" && open.popup) return;
    if (e.key === "Tab") {
      if (open.box.contains(document.activeElement)) close(true);
      else close();
      return;
    }

    var links = Array.prototype.slice.call(open.box.querySelectorAll("a"));
    var at = links.indexOf(document.activeElement);
    if (at < 0 && document.activeElement !== open.btn) return;

    var to =
      e.key === "ArrowDown"
        ? at + 1
        : e.key === "ArrowUp"
          ? (at < 0 ? links.length : at) - 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? links.length - 1
              : null;
    if (to === null) return;
    e.preventDefault();
    links[(to + links.length) % links.length].focus();
  });

  window.addEventListener("scroll", place, true);
  window.addEventListener("resize", place);
  window.addEventListener("hashchange", function () {
    close();
  });
})();
