// The Request button on /radio opens the request form in an overlay (the form itself is in request-form.js).
// The panel has its own shareable link, /radio/request: the address bar shows it while the panel is open (and /radio when it closes),
// opening that link opens the panel, and Back / Forward open and close it.
(function () {
  var ov = document.getElementById("reqOv"),
    openBtn = document.getElementById("reqOpen"),
    box = document.getElementById("request");
  if (!ov || !openBtn || !box) return;

  // On phones the Request a track button sits to the right of Follow Artists (same row); elsewhere it stays under the spotlight card.
  var home = openBtn.parentNode,
    row = document.querySelector("#listen .rrow2"),
    phone = window.matchMedia("(max-width: 640px), (pointer: coarse) and (min-width: 641px) and (max-width: 900px) and (min-aspect-ratio: 4/5) and (max-aspect-ratio: 5/4)");
  function place() {
    if (!row) return;
    if (phone.matches) { if (openBtn.parentNode !== row) row.appendChild(openBtn); }
    else if (openBtn.parentNode !== home) home.appendChild(openBtn);
    home.hidden = phone.matches;
  }
  place();
  if (phone.addEventListener) phone.addEventListener("change", place); else if (phone.addListener) phone.addListener(place);
  var isOpen = false,
    prev = null,
    hideT = 0;

  // other scripts pause their effects while a pop-up is open (see request-form.js)
  var prevOpen = window.__reqPopOpen;
  window.__reqPopOpen = function () {
    return isOpen || (typeof prevOpen === "function" && prevOpen());
  };

  var REQ_RE = /\/radio\/request\/?$/i,
    done = null;
  function urls() {
    var tail = location.search + location.hash;
    return { base: new URL("radio", document.baseURI).pathname + tail, open: new URL("radio/request/", document.baseURI).pathname + tail };
  }

  function show(adopt) {
    if (isOpen) return;
    isOpen = true;
    clearTimeout(hideT);
    prev = document.activeElement;
    ov.hidden = false;
    openBtn.setAttribute("aria-expanded", "true");
    void ov.offsetWidth;
    ov.classList.add("in");
    document.addEventListener("keydown", onKey, true);
    var first = box.querySelector("[data-req=name]");
    try {
      (first || box).focus({ preventScroll: true });
    } catch (_) {}
    if (window.__layer) {
      var u = urls();
      done = window.__layer(hide, { base: u.base, open: u.open, adopt: adopt });
    }
  }

  // hides the panel (what Back does); close() is for the buttons, Escape and a click outside: it also takes the history entry away
  function hide() {
    if (!isOpen) return;
    isOpen = false;
    ov.classList.remove("in");
    openBtn.setAttribute("aria-expanded", "false");
    document.removeEventListener("keydown", onKey, true);
    hideT = setTimeout(function () {
      if (!isOpen) ov.hidden = true;
    }, 200);
    try {
      (prev && prev.focus ? prev : openBtn).focus({ preventScroll: true });
    } catch (_) {}
    prev = null;
  }
  function close() {
    var d = done;
    done = null;
    hide();
    if (d) d();
  }

  function onKey(e) {
    if (!isOpen) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      var items = ov.querySelectorAll("button:not([disabled]),input:not([tabindex='-1'])"),
        first = items[0],
        last = items[items.length - 1];
      if (!first) return;
      if (!ov.contains(document.activeElement) || document.activeElement === box) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  openBtn.addEventListener("click", function () { show(false); });
  ov.addEventListener("mousedown", function (e) {
    if (e.target === ov) close();
  });
  // the address was changed from outside (Forward, another link): follow it. (Back is handled by the layer.)
  function follow(adopt) {
    var want = REQ_RE.test(location.pathname);
    if (want && !isOpen && (!window.__route || window.__route() === "radio")) show(adopt);
    else if (!want && isOpen) { done = null; hide(); }
  }
  window.addEventListener("popstate", function () { follow(true); });
  window.addEventListener("hashchange", function () { follow(true); });
  follow(false); // /radio/request opened directly
})();
