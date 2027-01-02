// Scrolling between the Radio hero and the Music Index.
// Crossing an edge takes a fresh scroll that starts there.
(function () {
  var radio = document.getElementById("radio");
  var music = document.getElementById("music");
  if (!radio || !music) return;

  var NEED = 40; // px of scrolling before it moves on
  var NEED_TOUCH = 40;
  var GESTURE_GAP = 180; // ms of silence that separates two wheel gestures
  var HOLD = 120;

  var busy = false;
  var hold = 0;
  var pushed = 0;
  var lastWheel = 0;
  var lastTouch = 0;
  var startZone = "";
  var ty0 = null;
  var touchZone = "";
  var settleTimer = 0;
  var prevY = window.pageYOffset;
  var de = document.documentElement;
  var anchor = "";
  var pinTo = null;
  var pinUntil = 0;

  var mobileQuery =
    window.matchMedia && matchMedia(window.FURREST_MOBILE_MQ || "(max-width:640px)");
  var lock = "hero";

  function mobile() {
    return !!(mobileQuery && mobileQuery.matches);
  }

  // the trees are there while the Index is at the middle of the screen (css/main.css)
  if (window.IntersectionObserver)
    new IntersectionObserver(
      function (seen) {
        de.classList.toggle("on-index", seen[seen.length - 1].isIntersecting);
      },
      { rootMargin: "-50% 0px -49% 0px" }
    ).observe(music);

  // On phones Radio and the Index are separate screens, switched with a button.
  function applyLock() {
    de.classList.toggle("mlock-hero", mobile() && lock === "hero");
    de.classList.toggle("mlock-index", mobile() && lock === "index");
    if (window.__scrollFit) window.__scrollFit();
  }

  function mobGo(where) {
    lock = where;
    applyLock();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function routeLock() {
    lock = window.__route && window.__route() === "music" ? "index" : "hero";
  }

  function active() {
    if (mobile()) return false;
    if (/^\/profile\//.test(location.pathname)) return false; // a profile scrolls like any page
    if (!radio.classList.contains("on") || !music.classList.contains("on")) return false;
    var overlay = document.getElementById("reqOv");
    var pill = document.getElementById("pill");
    return (
      !document.querySelector("dialog[open]") &&
      !(overlay && !overlay.hidden) &&
      !(pill && pill.classList.contains("open"))
    );
  }

  function indexTop() {
    return Math.round(music.getBoundingClientRect().top + window.pageYOffset);
  }

  function heroMax() {
    return Math.max(0, radio.offsetHeight - window.innerHeight);
  }

  // hero / indexTop: resting on that edge. between: part-way.
  // heroscroll / index: free scrolling inside a page.
  function zone() {
    var y = window.pageYOffset;
    var heroEnd = heroMax();
    var top = indexTop();
    if (y < heroEnd - 2) return "heroscroll";
    if (y <= heroEnd + 2) return "hero";
    if (y < top - 2) return "between";
    if (y <= top + 2) return "indexTop";
    return "index";
  }

  function instant() {
    return window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  // touch-action none, so a new touch can't drag the page while it glides
  function setBusy(on) {
    busy = on;
    de.style.touchAction = on ? "none" : "";
  }

  // remember the edge the page rests on, so relayout() can keep it there
  function note() {
    var at = zone();
    if (at === "indexTop") {
      anchor = "index";
    } else if (at === "hero") {
      anchor = "hero";
    } else if (at !== "between") {
      anchor = "";
    }
  }

  // "to" can be a function, because the Index moves if the screen height changes mid-glide
  function snap(to) {
    var get =
      typeof to === "function"
        ? to
        : function () {
            return to;
          };

    setBusy(true);
    pushed = 0;
    var jump = instant();
    var start = performance.now();
    var top = get();
    var byTouch = performance.now() - lastTouch < 2000;
    window.scrollTo({ top: top, behavior: jump ? "instant" : "smooth" });
    (function wait() {
      var now = get();
      if (now !== top) {
        top = now;
        window.scrollTo({ top: top, behavior: jump ? "instant" : "smooth" });
      }
      if (jump || Math.abs(window.pageYOffset - top) <= 1 || performance.now() - start > 1000) {
        setTimeout(function () {
          setBusy(false);
          hold = performance.now() + (jump ? 0 : HOLD);
          note();
          // touch momentum can outlast the landing, so pin the page for a moment
          if (byTouch) {
            pinTo = get;
            pinUntil = performance.now() + 700;
          }
        }, 0);
        return;
      }
      requestAnimationFrame(wait);
    })();
  }

  window.__inIndex = function () {
    if (!radio.classList.contains("on") || !music.classList.contains("on")) return false;
    if (mobile()) return lock === "index";
    return music.getBoundingClientRect().top < window.innerHeight / 2;
  };

  window.__gateTo = function (where) {
    if (mobile()) {
      mobGo(where === "index" ? "index" : "hero");
      return;
    }
    snap(
      where === "index"
        ? indexTop
        : function () {
            return 0;
          }
    );
  };

  function skip(target) {
    return !!(
      target &&
      target.closest &&
      target.closest(".rmenu-list, .mx-menu, .mx-pop, input, textarea, select, [contenteditable]")
    );
  }

  window.addEventListener(
    "wheel",
    function (e) {
      if (e.ctrlKey || e.defaultPrevented || !active() || skip(e.target)) return;
      pinTo = null;
      var dy =
        e.deltaMode === 1
          ? e.deltaY * 16
          : e.deltaMode === 2
            ? e.deltaY * window.innerHeight
            : e.deltaY;

      if (!dy || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      var now = performance.now();
      var at = zone();
      if (now - lastWheel > GESTURE_GAP) {
        startZone = at;
        pushed = 0;
      }
      lastWheel = now;
      if (busy) {
        e.preventDefault();
        return;
      }
      if (at !== "hero" && at !== "indexTop") return;

      // leftovers of the gesture that just snapped
      if (now < hold) {
        e.preventDefault();
        lastWheel = now;
        return;
      }

      // momentum from a gesture that began elsewhere stops at the edge
      if (startZone !== at) {
        e.preventDefault();
        return;
      }

      var down = dy > 0;
      if (at === "hero" && down) {
        e.preventDefault();
        pushed += dy;
        if (pushed >= NEED) snap(indexTop);
      } else if (at === "indexTop" && !down) {
        e.preventDefault();
        pushed -= dy;
        if (pushed >= NEED) snap(heroMax);
      }
    },
    { passive: false }
  );

  /* ---- Touch ---- */

  // The page follows the finger; letting go either carries on to the other page or springs back.
  var dragging = false;
  var touchY = 0;
  var touchAt = 0;
  var speed = 0; // px/ms, positive = finger moving up
  var touchStartY = 0;
  var FLICK = 0.5;

  window.addEventListener(
    "touchstart",
    function (e) {
      lastTouch = performance.now();
      speed = 0;
      pinTo = null;
      ty0 = e.touches.length === 1 ? e.touches[0].clientY : null;
      touchZone = ty0 === null || !active() || skip(e.target) ? "" : zone();
      dragging = touchZone === "hero" || touchZone === "indexTop";
      touchY = touchStartY = ty0;
      touchAt = lastTouch;
    },
    { passive: true }
  );

  window.addEventListener(
    "touchmove",
    function (e) {
      var now = performance.now();
      lastTouch = now;
      if (!dragging || e.touches.length !== 1) return;
      var y = e.touches[0].clientY;
      if (now > touchAt) {
        speed = 0.6 * speed + 0.4 * ((touchY - y) / (now - touchAt));
        touchY = y;
        touchAt = now;
      }
    },
    { passive: true }
  );

  function release() {
    lastTouch = performance.now();
    var wasDragging = dragging;
    var from = touchZone;
    dragging = false;
    ty0 = null;
    if (!wasDragging || busy || !active()) return;
    // the finger had stopped before it lifted, so not a flick
    if (performance.now() - touchAt > 80) speed = 0;

    var heroEnd = heroMax();
    var top = indexTop();
    var y = window.pageYOffset;
    // the first swipe may only collapse the browser toolbar, so look at the finger's travel too
    var travel = touchStartY - touchY;
    if (from === "hero") {
      var down = y - heroEnd;
      if (down > 2) snap(down >= NEED_TOUCH || speed > FLICK ? indexTop : heroMax);
      else if (travel >= NEED_TOUCH || speed > FLICK) snap(indexTop);
    } else if (from === "indexTop") {
      var up = top - y;
      if (up > 2) snap(up >= NEED_TOUCH || speed < -FLICK ? heroMax : indexTop);
      else if (-travel >= NEED_TOUCH || speed < -FLICK) snap(heroMax);
    }
  }

  window.addEventListener("touchend", release, { passive: true });
  window.addEventListener("touchcancel", release, { passive: true });

  /* ---- Keyboard ---- */

  window.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || busy || !active())
      return;
    var target = e.target;
    var tag = target && target.tagName;
    if (skip(target) || ((tag === "BUTTON" || tag === "A" || tag === "SUMMARY") && e.key === " "))
      return;
    pinTo = null;
    var at = zone();
    if (
      at === "hero" &&
      (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " " || e.key === "End")
    ) {
      e.preventDefault();
      snap(indexTop);
    } else if (
      at === "indexTop" &&
      (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "Home")
    ) {
      e.preventDefault();
      snap(heroMax);
    }
  });

  /* ---- Settling ---- */

  // Any scroll that stops between the two pages (a flick, the scrollbar) goes to the nearer one.
  window.addEventListener(
    "scroll",
    function () {
      var y = window.pageYOffset;
      var now = performance.now();
      // stop momentum from carrying across the edge
      if (!busy && !dragging && active() && (now - lastWheel < 300 || now - lastTouch < 1500)) {
        var heroEnd = heroMax();
        var top = indexTop();
        if (prevY >= top - 2 && y < top - 2 && y > heroEnd + 2) {
          window.scrollTo({ top: top, behavior: "instant" });
          y = top;
        } else if (prevY <= heroEnd + 2 && y > heroEnd + 2 && y < top - 2) {
          window.scrollTo({ top: heroEnd, behavior: "instant" });
          y = heroEnd;
        }
      }

      if (pinTo && !busy && !dragging) {
        if (now < pinUntil) {
          var pinned = pinTo();
          if (Math.abs(y - pinned) > 1) {
            window.scrollTo({ top: pinned, behavior: "instant" });
            y = pinned;
          }
        } else {
          pinTo = null;
        }
      }

      prevY = y;
      clearTimeout(settleTimer);
      settleTimer = setTimeout(function () {
        if (busy || dragging || !active()) return;
        if (zone() !== "between") {
          note();
          return;
        }
        var heroEnd = heroMax();
        var top = indexTop();
        snap(window.pageYOffset > (heroEnd + top) / 2 ? indexTop : heroMax);
      }, 160);
    },
    { passive: true }
  );

  // a new screen height (browser toolbar, rotation) moves the Index: stay on its edge
  function relayout() {
    var focused = document.activeElement;
    var tag = focused && focused.tagName;
    if (
      busy ||
      dragging ||
      !active() ||
      anchor !== "index" ||
      tag === "INPUT" ||
      tag === "TEXTAREA"
    ) {
      return;
    }

    var top = indexTop();
    if (Math.abs(window.pageYOffset - top) > 1) window.scrollTo({ top: top, behavior: "instant" });
  }

  window.addEventListener("resize", relayout);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", relayout);

  function autoScroll() {
    try {
      history.scrollRestoration = "auto";
    } catch (_) {}
  }

  // a profile turns it back on itself (page-core.js)
  if (!de.classList.contains("on-profile")) autoScroll();
  window.addEventListener("popstate", function () {
    setTimeout(autoScroll, 0);
  });

  // The Index's loading placeholders only shimmer while they are near the screen.
  var grid = document.getElementById("mxGrid");
  if (grid && window.IntersectionObserver) {
    var still = document.createElement("style");
    still.textContent = "#mxGrid.mx-still .mx-skel i { animation-play-state: paused; }";
    document.head.appendChild(still);
    new IntersectionObserver(
      function (entries) {
        grid.classList.toggle("mx-still", !entries[entries.length - 1].isIntersecting);
      },
      { rootMargin: "200px 0px" }
    ).observe(grid);
  }

  note();
  routeLock();
  applyLock();
  window.addEventListener("hashchange", function () {
    routeLock();
    applyLock();
  });
  if (mobileQuery && mobileQuery.addEventListener)
    mobileQuery.addEventListener("change", applyLock);
})();
