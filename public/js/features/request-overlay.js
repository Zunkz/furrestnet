// Opens and closes the song request panel, and keeps it in step with /music/request/.
(function () {
  var overlay = document.getElementById("reqOv");
  var openBtn = document.getElementById("reqOpen");
  var box = document.getElementById("request");
  if (!overlay || !openBtn || !box) return;

  var home = openBtn.parentNode;
  var row = document.querySelector("#listen .rrow2");

  function place() {
    if (!row) return;
    if (openBtn.parentNode !== row) row.insertBefore(openBtn, row.firstChild);
    home.hidden = true;
  }

  place();

  var isOpen = false;
  var before = null;
  var hideT = 0;

  var prevOpen = window.__reqPopOpen;
  window.__reqPopOpen = function () {
    return isOpen || (typeof prevOpen === "function" && prevOpen());
  };

  var REQ_RE = /\/music\/request\/?$/i;
  var done = null;

  function urls() {
    var query = location.search + location.hash;
    return {
      base: new URL("music", document.baseURI).pathname + query,
      open: new URL("music/request/", document.baseURI).pathname + query,
    };
  }

  function show(adopt) {
    if (isOpen) return;
    isOpen = true;
    clearTimeout(hideT);
    before = document.activeElement;
    overlay.hidden = false;
    openBtn.setAttribute("aria-expanded", "true");
    void overlay.offsetWidth; // so the fade-in runs
    overlay.classList.add("in");
    document.addEventListener("keydown", onKey, true);
    var first = box.querySelector("[data-req=name]");
    try {
      (first || box).focus({ preventScroll: true });
    } catch (_) {}
    if (window.__layer) {
      var paths = urls();
      done = window.__layer(hide, { base: paths.base, open: paths.open, adopt: adopt });
    }
  }

  function hide() {
    if (!isOpen) return;
    isOpen = false;
    overlay.classList.remove("in");
    openBtn.setAttribute("aria-expanded", "false");
    document.removeEventListener("keydown", onKey, true);
    hideT = setTimeout(function () {
      if (!isOpen) overlay.hidden = true;
    }, 200);
    try {
      (before && before.focus ? before : openBtn).focus({ preventScroll: true });
    } catch (_) {}
    before = null;
  }

  function close() {
    var finish = done;
    done = null;
    hide();
    if (finish) finish();
  }

  function onKey(e) {
    if (!isOpen) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      var items = overlay.querySelectorAll("button:not([disabled]),input:not([tabindex='-1'])");
      var first = items[0];
      var last = items[items.length - 1];
      if (!first) return;

      if (!overlay.contains(document.activeElement) || document.activeElement === box) {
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

  openBtn.addEventListener("click", function () {
    show(false);
  });
  overlay.addEventListener("mousedown", function (e) {
    if (e.target === overlay) close();
  });

  function follow(adopt) {
    var want = REQ_RE.test(location.pathname);
    if (want && !isOpen && (!window.__route || window.__route() === "radio")) {
      show(adopt);
    } else if (!want && isOpen) {
      done = null;
      hide();
    }
  }

  window.addEventListener("popstate", function () {
    follow(true);
  });
  window.addEventListener("hashchange", function () {
    follow(true);
  });
  follow(false);
})();
