// The Request button on /radio opens the request form in an overlay (the form itself is in request-form.js).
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

  function open() {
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
  }

  function close() {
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
  ov.addEventListener("mousedown", function (e) {
    if (e.target === ov) close();
  });
})();
