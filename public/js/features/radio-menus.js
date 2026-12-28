(function () {
  var row = document.querySelector(".rlinks");
  var platforms = Array.prototype.slice.call(document.querySelectorAll("a[data-menu-id]"));
  if (!row || !platforms.length) return;
  var open = null;
  var PHONE = window.matchMedia("(max-width: 640px), (pointer: coarse) and (max-height: 500px), (pointer: coarse) and (min-width: 641px) and (max-width: 900px) and (min-aspect-ratio: 4/5) and (max-aspect-ratio: 5/4)");

  function playlists() {
    var raw = row.getAttribute("data-playlists");
    if (raw != null) {
      try { return JSON.parse(decodeURIComponent(raw)); } catch (_) {}
    }
    return [{ label: "Furry Radio", note: "", links: { spotify: "default", ytm: "default", tidal: "default", applemusic: "default", soundcloud: "default" } }];
  }

  // platform buttons switched on in the admin panel (Radio menus tab)
  var chosen = row.getAttribute("data-buttons");
  var on = (chosen === null ? "spotify ytm tidal" : chosen).split(" ");
  function hide(a) { a.hidden = true; a.style.setProperty("display", "none", "important"); }
  platforms = platforms.filter(function (a) {
    if (on.indexOf(a.getAttribute("data-menu-id")) < 0) { hide(a); return false; }
    a.hidden = false;
    a.style.removeProperty("display");
    // a logo that is not uploaded leaves just the name
    var logo = a.querySelector(".rico-img img");
    function noLogo() { logo.parentNode.style.setProperty("display", "none", "important"); }
    if (logo && logo.complete && !logo.naturalWidth) noLogo();
    else if (logo) logo.addEventListener("error", noLogo);
    return true;
  });
  // platform buttons sit three to a row; one, two or four of them (and the last two of five) are wider, so every row is full
  function fitRow(list) {
    var n = list.length;
    list.forEach(function (a, i) { a.classList.toggle("wide", n === 2 || n === 4 || (n === 5 && i > 2)); a.classList.toggle("full", n === 1); });
  }
  fitRow(platforms);

  var lists = playlists().filter(function (p) { return !/^\s*furry beats\b/i.test(p.label); });
  if (!lists.length) return;

  // The platform buttons: each opens a dropdown of its playlists; with none, the button is hidden.
  var buttons = [];
  platforms.forEach(function (a) {
    var id = a.getAttribute("data-menu-id"), own = a.getAttribute("href");
    var items = lists.reduce(function (out, p) {
      var url = p.links[id];
      if (url) out.push({ label: p.label, note: p.note, url: url === "default" ? own : url });
      return out;
    }, []);
    if (!items.length) { hide(a); return; }
    a.href = items[0].url;
    a.items = items;
    a.menuId = id;
    buttons.push(a);
  });
  fitRow(buttons);

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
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
      var a = el("a", "rmenu-item");
      a.href = item.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.tabIndex = -1;
      a.setAttribute("role", "menuitem");
      a.setAttribute("data-l", "menu:" + btn.menuId + ":" + item.label);
      var label = el("span", "rmenu-label", item.label);
      if (item.note) label.appendChild(el("span", "rmenu-about", item.note));
      a.appendChild(label);
      a.insertAdjacentHTML("beforeend", '<svg class="rmenu-arrow" viewBox="96 96 1008 1008" aria-hidden="true"><path d="M120 480H648V288c0-20 23-31 39-19L1095 581c12 10 12 28 0 38L687 931c-16 12-39 1-39-19V720H120c-13 0-24-11-24-24V504c0-13 11-24 24-24Z" transform="rotate(-45 600 600)" style="fill:currentColor;stroke:none"/></svg>');
      a.addEventListener("click", function () { setTimeout(function () { close(true); }, 0); });
      list.appendChild(a);
    });
    return box;
  }

  function popup(btn, card) {
    var pop = el("dialog", "rpop");
    var head = el("div", "rmenu-head");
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
    Array.prototype.forEach.call(list.querySelectorAll("a"), function (a) { a.tabIndex = 0; });
    pop.setAttribute("aria-labelledby", title.id);
    pop.appendChild(card);
    pop.addEventListener("click", function (e) { if (e.target === pop) close(true); });
    pop.addEventListener("cancel", function (e) { e.preventDefault(); close(true); });
    return pop;
  }

  function place() {
    if (!open) return;
    if (open.popup !== PHONE.matches) return close();
    if (open.popup) return;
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
    var card = build(btn);
    var isPopup = PHONE.matches && typeof HTMLDialogElement === "function";
    var box = isPopup ? popup(btn, card) : card;
    document.body.appendChild(box);
    open = { btn: btn, box: box, popup: isPopup, done: window.__layer ? window.__layer(function () { if (open && open.box === box) { open.done = null; close(); } }) : null };
    btn.setAttribute("aria-expanded", "true");
    btn.setAttribute("aria-controls", card.id);
    if (isPopup) {
      box.showModal();
      if (!focusFirst) card.focus({ preventScroll: true });
    } else place();
    if (focusFirst) box.querySelector("a").focus({ preventScroll: true });
  }

  buttons.forEach(function (btn) {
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
    if (e.key === "Tab" && open.popup) return;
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
  window.addEventListener("hashchange", function () { close(); });
})();
