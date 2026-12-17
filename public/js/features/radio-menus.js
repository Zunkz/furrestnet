// Dropdowns on the Radio page's Spotify, YouTube Music and Tidal buttons.
// The options come from the button's data-menu (put there by the Worker from the admin panel, see src/menus.js).
// Without it there is one option that uses the button's own link; an empty list leaves the button as a plain link.
(function () {
  var buttons = Array.prototype.slice.call(document.querySelectorAll("a[data-menu-id]"));
  if (!buttons.length) return;
  var open = null; // { btn, box, popup } while a menu is showing
  // Phones (upright or sideways) and unfolded foldables get a popup window; bigger screens get the dropdown.
  var PHONE = window.matchMedia("(max-width: 640px), (pointer: coarse) and (max-height: 500px), (pointer: coarse) and (min-width: 641px) and (max-width: 900px) and (min-aspect-ratio: 4/5) and (max-aspect-ratio: 5/4)");

  function itemsFor(btn) {
    var raw = btn.getAttribute("data-menu");
    if (raw != null) {
      try { return JSON.parse(decodeURIComponent(raw)); } catch (_) {}
    }
    return [{ label: T("js.menu.open", "Open playlist"), note: "", url: btn.getAttribute("href") }];
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function build(btn, items) {
    var id = btn.getAttribute("data-menu-id");
    var box = el("div", "rmenu rmenu-" + id);
    box.id = "rmenu-" + id;
    box.setAttribute("role", "menu");
    box.setAttribute("aria-label", btn.textContent.trim());
    var list = el("div", "rmenu-list");
    box.appendChild(list);
    items.forEach(function (item) {
      var a = el("a", "rmenu-item");
      a.href = item.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.tabIndex = -1;
      a.setAttribute("role", "menuitem");
      a.setAttribute("data-l", "menu:" + id + ":" + item.label);
      a.appendChild(el("span", "rmenu-label", item.label));
      if (item.note) a.appendChild(el("span", "rmenu-note", item.note));
      a.insertAdjacentHTML("beforeend", '<svg class="rmenu-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>');
      // closing a moment later lets the browser follow the link first
      a.addEventListener("click", function () { setTimeout(function () { close(true); }, 0); });
      list.appendChild(a);
    });
    return box;
  }

  // The popup window: the same card with a title and a close button, centred over a dimmed page.
  // <dialog> keeps focus inside it and stops the page behind from being tapped.
  function popup(btn, card) {
    var pop = el("dialog", "rpop");
    var head = el("div", "rmenu-head");
    var logo = btn.querySelector(".rico img");
    if (logo) head.appendChild(logo.cloneNode());
    var title = el("h3", "rmenu-title", btn.textContent.trim());
    title.id = card.id + "-title";
    head.appendChild(title);
    var x = el("button", "rmenu-x");
    x.type = "button";
    x.setAttribute("aria-label", T("js.close", "Close"));
    x.addEventListener("click", function () { close(true); });
    head.appendChild(x);
    card.insertBefore(head, card.firstChild);
    card.removeAttribute("role");
    card.removeAttribute("aria-label");
    card.tabIndex = -1;
    var list = card.querySelector(".rmenu-list");
    list.setAttribute("role", "menu");
    list.setAttribute("aria-labelledby", title.id);
    Array.prototype.forEach.call(list.children, function (a) { a.tabIndex = 0; });
    pop.setAttribute("aria-labelledby", title.id);
    pop.appendChild(card);
    // a tap on the dimmed page around the card closes it
    pop.addEventListener("click", function (e) { if (e.target === pop) close(true); });
    pop.addEventListener("cancel", function (e) { e.preventDefault(); close(true); });
    return pop;
  }

  // Under the button, or above it when there is more room there. Position is fixed, so no parent can clip it.
  function place() {
    if (!open) return;
    if (open.popup !== PHONE.matches) return close(); // turned or resized into the other layout
    if (open.popup) return; // the popup is centred by CSS
    var r = open.btn.getBoundingClientRect(), box = open.box, list = box.firstChild;
    if (!r.width) return close();
    var vw = document.documentElement.clientWidth, vh = window.innerHeight;
    var width = Math.min(Math.max(r.width, 308), vw - 16);
    box.style.width = width + "px";
    box.style.left = Math.max(8, Math.min(r.left + (r.width - width) / 2, vw - width - 8)) + "px";
    list.style.maxHeight = "none";
    var need = box.offsetHeight, below = vh - r.bottom - 16, above = r.top - 16;
    var up = need > below && above > below;
    var room = Math.max(96, up ? above : below);
    list.style.maxHeight = room - 16 + "px";
    box.classList.toggle("up", up);
    box.style.top = (up ? r.top - 8 - box.offsetHeight : r.bottom + 8) + "px";
  }

  function close(refocus) {
    if (!open) return;
    var btn = open.btn, d = open.done;
    open.box.remove();
    open = null;
    if (d) d();
    btn.setAttribute("aria-expanded", "false");
    btn.removeAttribute("aria-controls");
    if (refocus) btn.focus({ preventScroll: true });
  }

  function show(btn, focusFirst) {
    close();
    var card = build(btn, itemsFor(btn));
    var isPopup = PHONE.matches && typeof HTMLDialogElement === "function";
    var box = isPopup ? popup(btn, card) : card;
    document.body.appendChild(box);
    open = { btn: btn, box: box, popup: isPopup, done: window.__layer ? window.__layer(function () { if (open && open.box === box) { open.done = null; close(); } }) : null };
    btn.setAttribute("aria-expanded", "true");
    btn.setAttribute("aria-controls", card.id);
    if (isPopup) {
      box.showModal();
      // focus the card, not the first option, so nothing looks pre-selected after a tap
      if (!focusFirst) card.focus({ preventScroll: true });
    } else place();
    if (focusFirst) box.querySelector("a").focus({ preventScroll: true });
  }

  buttons.forEach(function (btn) {
    if (!itemsFor(btn).length) return;
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");
    var arrow = btn.querySelector(".rarr");
    if (arrow) {
      arrow.classList.add("rarr-menu");
      arrow.querySelector("path").setAttribute("d", "M6 9l6 6 6-6");
    }
    btn.addEventListener("click", function (e) {
      // ctrl / cmd / shift click still opens the button's own link in a new tab
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      // detail is 0 when the "click" came from the keyboard
      if (open && open.btn === btn) close();
      else show(btn, e.detail === 0);
    });
    btn.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowDown") return;
      e.preventDefault();
      show(btn, true);
    });
  });

  document.addEventListener("pointerdown", function (e) {
    if (open && !open.box.contains(e.target) && !open.btn.contains(e.target)) close();
  }, true);

  document.addEventListener("keydown", function (e) {
    if (!open) return;
    if (e.key === "Escape") { e.preventDefault(); close(true); return; }
    if (e.key === "Tab" && open.popup) return; // the dialog keeps Tab inside itself
    // focus goes back to the button first, so Tab carries on from there
    if (e.key === "Tab") { if (open.box.contains(document.activeElement)) close(true); else close(); return; }
    var links = Array.prototype.slice.call(open.box.querySelectorAll("a"));
    var at = links.indexOf(document.activeElement);
    if (at < 0 && document.activeElement !== open.btn) return;
    var to = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? links.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    links[(to + links.length) % links.length].focus();
  });

  window.addEventListener("scroll", place, true);
  window.addEventListener("resize", place);
  window.addEventListener("hashchange", function () { close(); }); // switching pages
})();
