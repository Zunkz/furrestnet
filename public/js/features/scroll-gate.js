(function () {
  var radio = document.getElementById("radio"), music = document.getElementById("music");
  if (!radio || !music) return;
  var NEED = 40, NEED_TOUCH = 40, GAP = 180, HOLD = 450, busy = false, hold = 0, acc = 0, lastW = 0, lastTouch = 0, gzone = "", ty0 = null, tz = "", settleT = 0, prevY = window.pageYOffset;

  function active() {
    if (!radio.classList.contains("on") || !music.classList.contains("on")) return false;
    var ov = document.getElementById("reqOv"), pill = document.getElementById("pill");
    return !document.querySelector("dialog[open]") && !(ov && !ov.hidden) && !(pill && pill.classList.contains("open"));
  }
  function indexTop() { return Math.round(music.getBoundingClientRect().top + window.pageYOffset); }
  function heroMax() { return Math.max(0, radio.offsetHeight - window.innerHeight); }
  // hero: resting on the Radio hero (its bottom edge on screen) | indexTop: resting at the top of the Index | between: part-way | else free scrolling inside either page
  function zone() {
    var y = window.pageYOffset, hm = heroMax(), it = indexTop();
    if (y < hm - 2) return "heroscroll";
    if (y <= hm + 2) return "hero";
    if (y < it - 2) return "between";
    if (y <= it + 2) return "indexTop";
    return "index";
  }
  function instant() { return (window.__lowfx && window.__lowfx()) || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function snap(top) {
    busy = true; acc = 0;
    var inst = instant(), t0 = performance.now();
    window.scrollTo({ top: top, behavior: inst ? "instant" : "smooth" });
    (function wait() {
      if (inst || Math.abs(window.pageYOffset - top) <= 1 || performance.now() - t0 > 1400) { setTimeout(function () { busy = false; hold = performance.now() + (inst ? 0 : HOLD); }, inst ? 0 : 120); return; }
      requestAnimationFrame(wait);
    })();
  }
  window.__gateTo = function (where) { snap(where === "index" ? indexTop() : 0); };
  function skip(t) { return !!(t && t.closest && t.closest(".rmenu-list, .mx-menu, .mx-pop, input, textarea, select, [contenteditable]")); }

  window.addEventListener("wheel", function (e) {
    if (e.ctrlKey || e.defaultPrevented || !active() || skip(e.target)) return;
    var dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * window.innerHeight : e.deltaY;
    if (!dy || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    var now = performance.now(), z = zone();
    if (now - lastW > GAP) { gzone = z; acc = 0; }   // a new scroll gesture: remember where it began
    lastW = now;
    if (busy) { e.preventDefault(); return; }
    if (z !== "hero" && z !== "indexTop") return;
    if (now < hold) { e.preventDefault(); lastW = now; return; } // trailing scroll from the gesture that just snapped
    if (gzone !== z) { e.preventDefault(); return; } // the gesture began elsewhere (momentum carrying on): it stops here
    var down = dy > 0;
    if (z === "hero" && down) {
      e.preventDefault(); acc += dy;
      if (acc >= NEED) snap(indexTop());
    } else if (z === "indexTop" && !down) {
      e.preventDefault(); acc -= dy;
      if (acc >= NEED) snap(heroMax());
    }
  }, { passive: false });

  // Touch: the page follows the finger past the lock; on release it goes on to the other page if it was dragged far enough (or flicked), else it springs back.
  var dragging = false, tY = 0, tT = 0, tV = 0, FLICK = 0.5; // tV: finger speed in px/ms, positive = finger moving up
  window.addEventListener("touchstart", function (e) {
    lastTouch = performance.now(); tV = 0;
    ty0 = e.touches.length === 1 ? e.touches[0].clientY : null;
    tz = ty0 === null || !active() || skip(e.target) ? "" : zone();
    dragging = tz === "hero" || tz === "indexTop";
    tY = ty0; tT = lastTouch;
  }, { passive: true });
  window.addEventListener("touchmove", function (e) {
    var now = performance.now(); lastTouch = now;
    if (busy) { if (e.cancelable) e.preventDefault(); return; }
    if (!dragging || e.touches.length !== 1) return;
    var y = e.touches[0].clientY;
    if (now > tT) { tV = 0.6 * tV + 0.4 * ((tY - y) / (now - tT)); tY = y; tT = now; }
  }, { passive: true });
  function release() {
    lastTouch = performance.now();
    var was = dragging, z0 = tz; dragging = false; ty0 = null;
    if (!was || busy || !active()) return;
    var hm = heroMax(), it = indexTop(), y = window.pageYOffset;
    if (z0 === "hero") {
      var down = y - hm;
      if (down > 2) snap(down >= NEED_TOUCH || tV > FLICK ? it : hm);
    } else if (z0 === "indexTop") {
      var up = it - y;
      if (up > 2) snap(up >= NEED_TOUCH || tV < -FLICK ? hm : it);
    }
  }
  window.addEventListener("touchend", release, { passive: true });
  window.addEventListener("touchcancel", release, { passive: true });

  window.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || busy || !active()) return;
    var t = e.target, tag = t && t.tagName;
    if (skip(t) || (tag === "BUTTON" || tag === "A" || tag === "SUMMARY") && e.key === " ") return;
    var z = zone();
    if (z === "hero" && (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " " || e.key === "End")) { e.preventDefault(); snap(indexTop()); }
    else if (z === "indexTop" && (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "Home")) { e.preventDefault(); snap(heroMax()); }
  });

  // Any other way of scrolling that stops between the two (a flick, dragging the scrollbar) settles on the nearer one.
  window.addEventListener("scroll", function () {
    var y = window.pageYOffset, now = performance.now();
    // a wheel or touch scroll that was already under way carries across the edge between the two pages: stop it at the edge
    if (!busy && !dragging && active() && (now - lastW < 300 || now - lastTouch < 1500)) {
      var hm = heroMax(), it = indexTop();
      if (prevY >= it - 2 && y < it - 2 && y > hm + 2) { window.scrollTo({ top: it, behavior: "instant" }); y = it; }
      else if (prevY <= hm + 2 && y > hm + 2 && y < it - 2) { window.scrollTo({ top: hm, behavior: "instant" }); y = hm; }
    }
    prevY = y;
    clearTimeout(settleT);
    settleT = setTimeout(function () {
      if (busy || dragging || !active() || zone() !== "between") return;
      var hm = heroMax(), it = indexTop();
      snap(window.pageYOffset > (hm + it) / 2 ? it : hm);
    }, 160);
  }, { passive: true });
})();
