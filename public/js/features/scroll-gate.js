(function () {
  var radio = document.getElementById("radio"), music = document.getElementById("music");
  if (!radio || !music) return;
  var NEED = 40, NEED_TOUCH = 40, GAP = 180, HOLD = 120, busy = false, hold = 0, acc = 0, lastW = 0, lastTouch = 0, gzone = "", ty0 = null, tz = "", settleT = 0, prevY = window.pageYOffset, de = document.documentElement, anchor = "", pinTo = null, pinUntil = 0;

  var mobMq = window.matchMedia && matchMedia(window.FURREST_MOBILE_MQ || "(max-width:640px)"), lock = "hero";
  function mobile() { return !!(mobMq && mobMq.matches); }
  // on phones Radio and the Index are separate screens: the one not in use is hidden, so there is nothing to scroll into, and a button switches between them
  function applyLock() {
    de.classList.toggle("mlock-hero", mobile() && lock === "hero");
    de.classList.toggle("mlock-index", mobile() && lock === "index");
    if (window.__scrollFit) window.__scrollFit();
  }
  function mobGo(where) { lock = where; applyLock(); window.scrollTo({ top: 0, behavior: "instant" }); }
  function routeLock() { lock = window.__route && window.__route() === "music" ? "index" : "hero"; }

  function active() {
    if (mobile()) return false;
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
  function instant() { return (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function setBusy(v) { busy = v; de.style.touchAction = v ? "none" : ""; } // a new touch can't start dragging the page while it glides
  // remember which edge the page is resting on, so a change of screen height (browser toolbar, rotation) can keep it there
  function note() {
    var z = zone();
    if (z === "indexTop") anchor = "index"; else if (z === "hero") anchor = "hero"; else if (z !== "between") anchor = "";
  }
  // to: a number, or a function giving the target (the Index moves when the screen height changes while gliding)
  function snap(to) {
    var get = typeof to === "function" ? to : function () { return to; };
    setBusy(true); acc = 0;
    var inst = instant(), t0 = performance.now(), top = get(), byTouch = performance.now() - lastTouch < 2000;
    window.scrollTo({ top: top, behavior: inst ? "instant" : "smooth" });
    (function wait() {
      var now = get();
      if (now !== top) { top = now; window.scrollTo({ top: top, behavior: inst ? "instant" : "smooth" }); }
      if (inst || Math.abs(window.pageYOffset - top) <= 1 || performance.now() - t0 > 1000) {
        setTimeout(function () {
          setBusy(false); hold = performance.now() + (inst ? 0 : HOLD); note();
          // the finger's own momentum can carry on after landing: hold the page on its target for a moment
          if (byTouch) { pinTo = get; pinUntil = performance.now() + 700; }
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
  window.__gateTo = function (where) { if (mobile()) { mobGo(where === "index" ? "index" : "hero"); return; } snap(where === "index" ? indexTop : function () { return 0; }); };
  function skip(t) { return !!(t && t.closest && t.closest(".rmenu-list, .mx-menu, .mx-pop, #npHistPanel, input, textarea, select, [contenteditable]")); }

  window.addEventListener("wheel", function (e) {
    if (e.ctrlKey || e.defaultPrevented || !active() || skip(e.target)) return;
    pinTo = null;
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
      if (acc >= NEED) snap(indexTop);
    } else if (z === "indexTop" && !down) {
      e.preventDefault(); acc -= dy;
      if (acc >= NEED) snap(heroMax);
    }
  }, { passive: false });

  // Touch: the page follows the finger past the lock; on release it goes on to the other page if it was dragged far enough (or flicked), else it springs back.
  var dragging = false, tY = 0, tT = 0, tV = 0, tSY = 0, FLICK = 0.5; // tV: finger speed in px/ms, positive = finger moving up
  window.addEventListener("touchstart", function (e) {
    lastTouch = performance.now(); tV = 0; pinTo = null;
    ty0 = e.touches.length === 1 ? e.touches[0].clientY : null;
    tz = ty0 === null || !active() || skip(e.target) ? "" : zone();
    dragging = tz === "hero" || tz === "indexTop";
    tY = tSY = ty0; tT = lastTouch;
  }, { passive: true });
  window.addEventListener("touchmove", function (e) {
    var now = performance.now(); lastTouch = now;
    if (!dragging || e.touches.length !== 1) return;
    var y = e.touches[0].clientY;
    if (now > tT) { tV = 0.6 * tV + 0.4 * ((tY - y) / (now - tT)); tY = y; tT = now; }
  }, { passive: true });
  function release() {
    lastTouch = performance.now();
    var was = dragging, z0 = tz; dragging = false; ty0 = null;
    if (!was || busy || !active()) return;
    if (performance.now() - tT > 80) tV = 0; // the finger had stopped before it lifted: not a flick
    var hm = heroMax(), it = indexTop(), y = window.pageYOffset;
    // the first swipe after the browser toolbar shows only collapses it, so the page may not have moved yet: go by the finger's travel too
    var travel = tSY - tY;
    if (z0 === "hero") {
      var down = y - hm;
      if (down > 2) snap(down >= NEED_TOUCH || tV > FLICK ? indexTop : heroMax);
      else if (travel >= NEED_TOUCH || tV > FLICK) snap(indexTop);
    } else if (z0 === "indexTop") {
      var up = it - y;
      if (up > 2) snap(up >= NEED_TOUCH || tV < -FLICK ? heroMax : indexTop);
      else if (-travel >= NEED_TOUCH || tV < -FLICK) snap(heroMax);
    }
  }
  window.addEventListener("touchend", release, { passive: true });
  window.addEventListener("touchcancel", release, { passive: true });

  window.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || busy || !active()) return;
    var t = e.target, tag = t && t.tagName;
    if (skip(t) || (tag === "BUTTON" || tag === "A" || tag === "SUMMARY") && e.key === " ") return;
    pinTo = null;
    var z = zone();
    if (z === "hero" && (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " " || e.key === "End")) { e.preventDefault(); snap(indexTop); }
    else if (z === "indexTop" && (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "Home")) { e.preventDefault(); snap(heroMax); }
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
    if (pinTo && !busy && !dragging) {
      if (now < pinUntil) { var pt = pinTo(); if (Math.abs(y - pt) > 1) { window.scrollTo({ top: pt, behavior: "instant" }); y = pt; } }
      else pinTo = null;
    }
    prevY = y;
    clearTimeout(settleT);
    settleT = setTimeout(function () {
      if (busy || dragging || !active()) return;
      if (zone() !== "between") { note(); return; }
      var hm = heroMax(), it = indexTop();
      snap(window.pageYOffset > (hm + it) / 2 ? indexTop : heroMax);
    }, 160);
  }, { passive: true });

  // A change of screen height (the phone's browser toolbar sliding away, turning the phone) moves the Index: stay on its top edge.
  function relayout() {
    var a = document.activeElement, tag = a && a.tagName;
    if (busy || dragging || !active() || anchor !== "index" || tag === "INPUT" || tag === "TEXTAREA") return;
    var it = indexTop();
    if (Math.abs(window.pageYOffset - it) > 1) window.scrollTo({ top: it, behavior: "instant" });
  }
  window.addEventListener("resize", relayout);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", relayout);
  // Scrolling up again at the very top of the Radio page goes to Events. It takes a fresh gesture that starts at the top,
  // so scrolling back up from further down stops there first.
  var UP_WHEEL = 40, UP_TOUCH = 70, upAcc = 0, upOk = false, upLast = 0, upStart = null;
  function canUp(t) {
    var ov = document.getElementById("reqOv"), pill = document.getElementById("pill");
    if (busy || performance.now() < hold || window.pageYOffset > 1 || !radio.classList.contains("on") || (mobile() && lock === "index")) return false;
    if (document.querySelector("dialog[open]") || (ov && !ov.hidden) || (pill && pill.classList.contains("open")) || skip(t)) return false;
    for (; t && t !== document.body && t !== de; t = t.parentElement) if (t.scrollTop > 0) return false; // a list of its own still has room to scroll up
    return true;
  }
  function toEvents() { upOk = false; upAcc = 0; upStart = null; glide("events"); }

  // Events sits above the Radio page the way the Index sits below it: both are shown while the page glides between them,
  // then the address changes and the one left behind is hidden.
  var events = document.getElementById("events");
  if (events) radio.parentNode.insertBefore(events, radio);
  function glide(to) {
    if (!events || location.protocol === "file:") { window.__go(to); return; }
    var up = to === "events", from = window.__route();
    if (up && window.__loadEvents) window.__loadEvents();
    setBusy(true); acc = 0; pinTo = null; anchor = "";
    (up ? [events] : [radio, music]).forEach(function (v) { v.style.animation = "none"; v.classList.add("on"); });
    var span = function () { return Math.round(radio.getBoundingClientRect().top - events.getBoundingClientRect().top); };
    if (up) window.scrollTo({ top: span(), behavior: "instant" });
    var target = up ? function () { return 0; } : span, inst = instant() || (window.__lowfx && window.__lowfx()), t0 = performance.now(), top = target();
    window.scrollTo({ top: top, behavior: inst ? "instant" : "smooth" });
    (function wait() {
      // the address was changed some other way while gliding (Back, a tab): leave it to that
      if (window.__route() !== from) { setBusy(false); return; }
      var now = target();
      if (now !== top) { top = now; window.scrollTo({ top: top, behavior: inst ? "instant" : "smooth" }); }
      if (inst || Math.abs(window.pageYOffset - top) <= 1 || performance.now() - t0 > 1000) {
        window.__glided = true;
        window.__go(to);
        window.__glided = false;
        window.scrollTo({ top: 0, behavior: "instant" });
        setBusy(false); prevY = 0; gzone = ""; lastW = performance.now(); hold = lastW + (inst ? 0 : HOLD); note();
        return;
      }
      requestAnimationFrame(wait);
    })();
  }

  // Scrolling down at the bottom of Events goes back to the Radio page, again with a fresh gesture that starts there.
  var downAcc = 0, downOk = false, downLast = 0, downStart = null;
  function canDown(t) {
    var pill = document.getElementById("pill");
    if (/\/events\/\d+\/?$/i.test(location.pathname)) return false; // a single event's page stays put
    if (busy || !events || window.__route() !== "events" || window.pageYOffset < de.scrollHeight - window.innerHeight - 2) return false;
    if (document.querySelector("dialog[open]") || (pill && pill.classList.contains("open")) || skip(t)) return false;
    for (; t && t !== document.body && t !== de; t = t.parentElement) // a list of its own still has room to scroll down
      if (t.scrollHeight - t.clientHeight - t.scrollTop > 1 && /auto|scroll/.test(getComputedStyle(t).overflowY)) return false;
    return true;
  }
  function toRadio() { downOk = false; downAcc = 0; downStart = null; glide("radio"); }
  window.addEventListener("wheel", function (e) {
    var now = performance.now(), fresh = now - downLast > GAP;
    downLast = now;
    if (busy) { if (window.__route() === "events") e.preventDefault(); return; }
    if (fresh) { downAcc = 0; downOk = canDown(e.target); }
    if (!downOk || e.ctrlKey || e.defaultPrevented || e.deltaY <= 0 || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !canDown(e.target)) return;
    downAcc += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
    if (downAcc >= NEED) toRadio();
  }, { passive: false });
  window.addEventListener("touchstart", function (e) {
    downStart = e.touches.length === 1 && canDown(e.target) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  window.addEventListener("touchend", function (e) {
    if (!downStart || !canDown(e.target)) return;
    var c = e.changedTouches[0], dy = downStart.y - c.clientY;
    if (dy >= NEED_TOUCH && dy > Math.abs(c.clientX - downStart.x) * 1.5) toRadio();
  }, { passive: true });
  window.addEventListener("keydown", function (e) {
    var k = e.key, tag = e.target && e.target.tagName;
    if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (k !== "ArrowDown" && k !== "PageDown" && k !== " ") || !canDown(e.target)) return;
    if (k === " " && (tag === "BUTTON" || tag === "A" || tag === "SUMMARY")) return;
    e.preventDefault(); toRadio();
  });
  window.addEventListener("wheel", function (e) {
    var now = performance.now(), fresh = now - upLast > GAP;
    upLast = now;
    if (busy) { if (radio.classList.contains("on") && events && events.classList.contains("on")) e.preventDefault(); return; }
    if (fresh) { upAcc = 0; upOk = canUp(e.target); }
    if (!upOk || e.ctrlKey || e.defaultPrevented || e.deltaY >= 0 || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !canUp(e.target)) return;
    upAcc -= e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
    if (upAcc >= UP_WHEEL) toEvents();
  }, { passive: false });
  window.addEventListener("touchstart", function (e) {
    upStart = e.touches.length === 1 && canUp(e.target) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  window.addEventListener("touchend", function (e) {
    if (!upStart || !canUp(e.target)) return;
    var c = e.changedTouches[0], dy = c.clientY - upStart.y;
    if (dy >= UP_TOUCH && dy > Math.abs(c.clientX - upStart.x) * 1.5) toEvents();
  }, { passive: true });
  window.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== "ArrowUp" && e.key !== "PageUp") || !canUp(e.target)) return;
    e.preventDefault(); toEvents();
  });
  note();
  routeLock(); applyLock();
  window.addEventListener("hashchange", function () { routeLock(); applyLock(); });
  if (mobMq && mobMq.addEventListener) mobMq.addEventListener("change", applyLock);
})();
