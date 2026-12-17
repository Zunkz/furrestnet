// The Request button on /radio opens the request form in an overlay (the form itself is in request-form.js).
// The panel has its own shareable link, /radio/request: the address bar shows it while the panel is open (and /radio when it closes),
// opening that link opens the panel, and Back / Forward open and close it.
(function () {
  var ov = document.getElementById("reqOv"),
    openBtn = document.getElementById("reqOpen"),
    box = document.getElementById("request");
  if (!ov || !openBtn || !box) return;
  var isOpen = false,
    prev = null,
    hideT = 0;

  // other scripts pause their effects while a pop-up is open (see request-form.js)
  var prevOpen = window.__reqPopOpen;
  window.__reqPopOpen = function () {
    return isOpen || (typeof prevOpen === "function" && prevOpen());
  };

  var REQ_RE = /\/radio\/request\/?$/i;
  function setUrl(on) {
    if (location.protocol === "file:") return;
    try {
      if (on === REQ_RE.test(location.pathname)) return;
      history.replaceState(history.state, "", new URL(on ? "radio/request/" : "radio", document.baseURI).pathname + location.search + location.hash);
    } catch (_) {}
  }

  function open() {
    if (isOpen) return;
    isOpen = true;
    setUrl(true);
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
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    setUrl(false);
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

  openBtn.addEventListener("click", open);
  // the address was changed from outside (Back, Forward, another link): follow it
  function follow() {
    var want = REQ_RE.test(location.pathname);
    if (want && !isOpen && (!window.__route || window.__route() === "radio")) open();
    else if (!want && isOpen) { isOpen = false; ov.classList.remove("in"); openBtn.setAttribute("aria-expanded", "false"); document.removeEventListener("keydown", onKey, true); ov.hidden = true; prev = null; }
  }
  window.addEventListener("popstate", follow);
  window.addEventListener("hashchange", follow);
  follow(); // /radio/request opened directly
  ov.addEventListener("mousedown", function (e) {
    if (e.target === ov) close();
  });
})();
