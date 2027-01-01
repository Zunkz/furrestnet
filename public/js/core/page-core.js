// Switching pages, the nav bubble and the logo (including picking it up and throwing it).

// phones, plus unfolded foldables
window.FURREST_MOBILE_MQ =
  "(max-width:640px), (pointer:coarse) and (min-width:641px) and (max-width:900px) and (min-aspect-ratio:4/5) and (max-aspect-ratio:5/4)";

(function () {
  var views = ["radio", "feed", "rules", "events", "music"];

  function show() {
    var route = __route();
    var view = views.indexOf(route) > -1 ? route : "feed";

    // Radio and the Music Index are one page, with the Index under the Radio hero
    views.forEach(function (name) {
      document
        .getElementById(name)
        .classList.toggle(
          "on",
          name === view ||
            (name === "music" && view === "radio") ||
            (name === "radio" && view === "music")
        );
    });

    if (phys && phys.mode !== modeNow()) goHome();
    Array.prototype.forEach.call(document.querySelectorAll(".navlink"), function (link) {
      if (
        !link.hasAttribute("data-scroll") &&
        (link.getAttribute("data-v") || link.getAttribute("href")) === tabOf(view)
      ) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });

    moveBubble(view);
    placeLogo();
    // once everything has its new place
    menuDue = true;
    requestAnimationFrame(function () {
      placeMenu(true);
    });
  }

  // The pictures of the Music page wait until someone is about to go there
  function warm(e) {
    var link = e.target.closest && e.target.closest("a[href]");
    if (!link || !/^(music|\/music)(\/|$)/.test(link.getAttribute("href"))) return;
    ["pointerover", "pointerdown", "focusin"].forEach(function (type) {
      document.removeEventListener(type, warm);
    });
    document.querySelectorAll("#radio img[loading=lazy]").forEach(function (img) {
      img.loading = "eager";
    });
  }
  ["pointerover", "pointerdown", "focusin"].forEach(function (type) {
    document.addEventListener(type, warm, { passive: true });
  });

  /* ---- Logo position ---- */

  var logo = document.getElementById("logo");

  var mode = null;
  var logoTimer = null;
  var slidesTo = 0;
  var topbar = document.querySelector(".top");

  // on the feed and on profiles it is right above the menu there, when that has room for words (feed-nav.css)
  function overMenu() {
    return (
      tabOf(window.__route()) === "feed" &&
      !mobileLogo() &&
      matchMedia("(min-width: 1200px) and (min-height: 501px)").matches
    );
  }

  function modeNow() {
    return overMenu() ? "feed" : "nav";
  }

  function mobileLogo() {
    return !!(window.matchMedia && matchMedia(window.FURREST_MOBILE_MQ).matches);
  }

  function placeLogo(instant) {
    if (phys) return;
    if (window.__lowfx()) instant = true;
    var still = mobileLogo();
    window.__topBar(still);

    var nav = document.getElementById("navLogo").getBoundingClientRect();
    var newMode = "nav";
    var spot = { x: nav.left, y: nav.top, w: nav.width };

    if (overMenu()) {
      newMode = "feed";
      spot.x = document.documentElement.clientWidth / 2 - 582;
    }
    // on phones it goes away with the page there (mobile-menu.css)
    logo.classList.toggle("logo-still", still);
    if (still) {
      var far = document.documentElement.classList.contains("top-far");
      // from the bar, which can be on its way in or out
      if (far)
        spot.y +=
          (parseFloat(getComputedStyle(topbar).top) || 0) - topbar.getBoundingClientRect().top;
      else if (!document.documentElement.classList.contains("top-pin"))
        spot.y += window.pageYOffset;
    }

    topbar.classList.toggle("sc", window.pageYOffset > 8);
    var changed = mode !== null && newMode !== mode;

    if (mobileLogo()) instant = true;
    // what else happens on the way doesn't cut it short
    if (instant && !changed && !still && Date.now() < slidesTo) instant = false;
    if (changed && !instant) slidesTo = Date.now() + 320;
    mode = newMode;
    logo.classList.add("grab");
    if (instant) {
      clearTimeout(logoTimer);
      logo.classList.add("nt0");
    } else if (changed) {
      logo.classList.remove("nt0");
      clearTimeout(logoTimer);
      logoTimer = setTimeout(function () {
        logo.classList.add("nt0");
      }, 320);
    }

    logo.style.left = spot.x + "px";
    logo.style.top = spot.y + "px";
    logo.style.width = spot.w + "px";
  }

  /* ---- The menu beside it ---- */

  var menuAt = null; // its left side when it was last looked at
  var menuSlide = null;
  var menuDue = false;

  // On the feed and on profiles it stands beside the page, elsewhere at the edge. "slides": the
  // page was changed, so it goes there like the logo.
  function placeMenu(slides) {
    if (menuDue && !slides) return;
    menuDue = false;
    var from = menuAt;
    if (menuSlide) {
      if (!slides && menuSlide.playState === "running") return;
      if (menuSlide.playState === "running") from = pill.getBoundingClientRect().left;
      menuSlide.cancel();
      menuSlide = null;
    }
    menuAt = pill.getBoundingClientRect().left;
    if (!slides || from === null || Math.abs(from - menuAt) < 2) return;
    if (mobileLogo() || window.__lowfx() || !pill.animate) return;
    menuSlide = pill.animate(
      [{ transform: "translateX(" + (from - menuAt) + "px)" }, { transform: "none" }],
      { duration: 280, easing: "cubic-bezier(0.25, 0.8, 0.25, 1)" }
    );
  }

  /* ---- Nav bubble ---- */

  var bubble = document.getElementById("bubble");
  var links = document.querySelectorAll(".navlink");
  var currentPage = "feed";

  // the button a page belongs to: someone's profile to the Feed, also under an artist's card
  function tabOf(page) {
    var path = location.pathname;
    if (
      page === "music" &&
      (/\/profile\/[\w-]+\/?$/.test(path) ||
        (/\/artist\//.test(path) && document.documentElement.classList.contains("on-profile")))
    )
      return "feed";
    return page === "music" || page === "events" ? "radio" : page;
  }

  function moveBubble(page) {
    currentPage = page;
    var tab = tabOf(page);
    var own =
      page !== "feed" && page !== "rules" && document.documentElement.classList.contains("on-own");
    document.querySelectorAll(".navlink").forEach(function (link) {
      var on = own ? link.classList.contains("nav-acct") : link.dataset.v === tab;
      link.classList.toggle("act", on);
      if (own && on) link.setAttribute("aria-current", "page");
      else if (own) link.removeAttribute("aria-current");
      if (on && !drag) {
        bubble.style.left = link.offsetLeft + "px";
        bubble.style.width = link.offsetWidth + "px";
      }
    });

    wakeBubble();
  }

  function snapAll() {
    bubble.classList.add("nt0");
    moveBubble(currentPage);
    placeLogo(true);
    void bubble.offsetWidth;
    bubble.classList.remove("nt0");
  }

  links.forEach(function (link) {
    link.addEventListener("click", function () {
      moveBubble(link.dataset.v);
    });
  });

  var pill = document.getElementById("pill");
  var down = false;
  var drag = false;
  var suppress = false;
  var dragStartX = 0;
  var bubbleWidth = 0;
  var pointerId = null;

  function nearest() {
    var centre = parseFloat(bubble.style.left || 0) + bubbleWidth / 2;
    var best = null;
    var bestDist = 1e9;

    links.forEach(function (link) {
      var dist = Math.abs(link.offsetLeft + link.offsetWidth / 2 - centre);
      if (dist < bestDist) {
        bestDist = dist;
        best = link;
      }
    });

    return best;
  }

  pill.addEventListener("dragstart", function (e) {
    e.preventDefault();
  });
  pill.addEventListener("pointerdown", function () {});

  pill.addEventListener("pointermove", function (e) {
    if (!down) return;
    if (!drag) {
      if (Math.abs(e.clientX - dragStartX) < 5) return;
      drag = true;
      pill.classList.add("drag");
      bubble.classList.add("nt0");
      try {
        pill.setPointerCapture(pointerId);
      } catch (_) {}
    }

    var box = pill.getBoundingClientRect();
    var min = 6;
    var max = box.width - bubbleWidth - 6;
    var want = e.clientX - box.left - bubbleWidth / 2;
    var over = want < min ? min - want : want > max ? want - max : 0;
    var squeeze = Math.min(over / (bubbleWidth * 1.1), 0.42);

    bubble.style.left =
      Math.max(min, Math.min(max, want)) +
      (want < min ? -Math.min(over, min) : want > max ? Math.min(over, 6) : 0) +
      "px";
    bubble.style.transition = "box-shadow .25s ease";
    if (over) {
      squashTarget = squeeze;
      squashOrigin = want < min ? "0% 50%" : "100% 50%";
    } else {
      squashTarget = 0;
    }

    wakeBubble();
    var link = nearest();
    var shown = document.querySelector(".view.on");
    if (link && shown && link.dataset.v !== shown.id && __route() !== link.dataset.v) {
      __go(link.dataset.v);
    }
  });

  function endDrag() {
    if (!down) return;
    down = false;
    if (!drag) return;
    drag = false;
    pill.classList.remove("drag");
    suppress = true;
    setTimeout(function () {
      suppress = false;
    }, 60);
    var link = nearest();
    squashTarget = 0;
    bubble.style.transition = "none";
    setTimeout(function () {
      bubble.style.transition = "";
    }, 300);
    wakeBubble();
    bubble.classList.remove("nt0");
    void bubble.offsetWidth;
    var page = link.dataset.v;
    moveBubble(page);
    if (__route() !== page) __go(page);
  }

  var speedX = 0;
  var lastRight = 0;
  var lastLeft = null;
  var lastTime = 0;
  var bubbleRaf = 0;
  var grabScale = 1;
  var squash = 0;
  var squashSpeed = 0;
  var squashTarget = 0;
  var squashOrigin = "50% 50%";

  function calmBubble() {
    if (bubbleRaf) cancelAnimationFrame(bubbleRaf);
    bubbleRaf = 0;
    speedX = squash = squashSpeed = 0;
    grabScale = 1;
    squashOrigin = "50% 50%";
    bubble.style.transform = "";
    bubble.style.transformOrigin = "";
  }

  window.addEventListener("fxlow", calmBubble);

  // the stretch effect is switched off
  function wakeBubble() {
    return;
    if (window.__lowfx()) return;
    if (!bubbleRaf) {
      lastLeft = null;
      lastTime = performance.now();
      bubbleRaf = requestAnimationFrame(bubbleStep);
    }
  }

  function bubbleStep(now) {
    if (window.__lowfx()) {
      calmBubble();
      return;
    }
    var dt = Math.min((now - lastTime) / 1000, 0.05) || 0.016;
    lastTime = now;

    var dragging = pill.classList.contains("drag");
    var style = getComputedStyle(bubble);
    var left = parseFloat(style.left) || 0;
    var right = left + (parseFloat(style.width) || 0);

    if (lastLeft === null || (!dragging && bubble.classList.contains("nt0"))) {
      speedX = 0;
    } else {
      var leftSpeed = (left - lastLeft) / dt;
      var rightSpeed = (right - lastRight) / dt;
      var fastest = Math.abs(leftSpeed) > Math.abs(rightSpeed) ? leftSpeed : rightSpeed;
      speedX += (fastest - speedX) * Math.min(1, dt * 11);
    }

    lastLeft = left;
    lastRight = right;
    grabScale += ((dragging ? 1.08 : 1) - grabScale) * Math.min(1, dt * 26);
    squashSpeed += (-900 * (squash - squashTarget) - 32 * squashSpeed) * dt;
    squash += squashSpeed * dt;

    var extra = Math.max(0, Math.abs(speedX) - 140);
    var stretch = Math.min(extra / 900, 0.6) * Math.min(1, extra / 220);
    var stretchX = 1 + stretch * 0.9;
    var stretchY = 1 - stretch * 0.45;
    var squeeze = Math.max(-0.2, Math.min(0.45, squash));
    var width = bubble.offsetWidth || 1;
    var height = bubble.offsetHeight || 1;
    var pillWidth = pill.clientWidth;
    var pillHeight = pill.clientHeight;
    var edge = parseFloat(style.left) || 0;
    var centre = edge + width / 2;
    var scaleX = grabScale * stretchX * (1 - squeeze);
    var scaleY = grabScale * stretchY * (1 + squeeze * 0.55);

    if (squashOrigin === "50% 50%") {
      scaleX = Math.min(
        scaleX,
        Math.max(1, (2 * Math.min(centre, pillWidth - centre) - 2) / width)
      );
    } else {
      scaleX = Math.min(
        scaleX,
        squashOrigin === "0% 50%"
          ? Math.max(1, (pillWidth - edge - 1) / width)
          : Math.max(1, (edge + width - 1) / width)
      );
    }

    scaleY = Math.min(scaleY, Math.max(1, (pillHeight - 2) / height));
    bubble.style.transformOrigin = squashOrigin;
    bubble.style.transform = "scale(" + scaleX.toFixed(3) + "," + scaleY.toFixed(3) + ")";
    if (
      !dragging &&
      Math.abs(speedX) < 4 &&
      Math.abs(squash) < 0.003 &&
      Math.abs(squashSpeed) < 0.02 &&
      Math.abs(grabScale - 1) < 0.002
    ) {
      bubble.style.transform = "";
      bubble.style.transformOrigin = "";
      squashOrigin = "50% 50%";
      squash = squashSpeed = 0;
      bubbleRaf = 0;
      return;
    }

    bubbleRaf = requestAnimationFrame(bubbleStep);
  }

  pill.addEventListener("pointerup", endDrag);
  pill.addEventListener("pointercancel", endDrag);

  pill.addEventListener(
    "click",
    function (e) {
      if (suppress) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );

  var snapRaf = 0;

  // a profile opened or closed (account.js)
  window.addEventListener("furrest-profile", function () {
    if (mode !== modeNow()) placeLogo(true);
  });

  window.addEventListener("resize", function () {
    if (snapRaf) return;
    snapRaf = requestAnimationFrame(function () {
      snapRaf = 0;
      snapAll();
      placeMenu();
    });
  });

  // feed.js gives it its place then
  window.addEventListener("load", function () {
    setTimeout(placeMenu, 0);
  });

  if (document.fonts && document.fonts.ready)
    document.fonts.ready.then(function () {
      snapAll();
      placeMenu();
    });

  /* ---- Page transitions ---- */

  var swapId = 0;
  var scrubbed = [];

  function clearScrub() {
    scrubbed.forEach(function (el) {
      el.style.opacity = "";
      el.style.transform = "";
    });
    scrubbed = [];
  }

  function bezier(x1, y1, x2, y2) {
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;

      var lo = 0;
      var hi = 1;
      var t = x;
      var i;

      for (i = 0; i < 24; i++) {
        t = (lo + hi) / 2;
        var curveX = 3 * x1 * t * (1 - t) * (1 - t) + 3 * x2 * t * t * (1 - t) + t * t * t;
        if (curveX < x) lo = t;
        else hi = t;
      }

      return 3 * y1 * t * (1 - t) * (1 - t) + 3 * y2 * t * t * (1 - t) + t * t * t;
    };
  }

  var barEase = bezier(0.65, 0, 0.2, 1);

  // at the top of the page that just came in; the Index is further down on the Music page
  function land() {
    show();
    var index = __route() === "music" && !/^\/profile\//.test(location.pathname);
    if (
      index &&
      window.__gateTo &&
      matchMedia(window.FURREST_MOBILE_MQ || "(max-width:640px)").matches
    )
      return window.__gateTo("index");
    window.scrollTo({ top: 0, behavior: "instant" });
    if (index)
      window.scrollTo({
        top: document.getElementById("music").getBoundingClientRect().top + window.pageYOffset,
        behavior: "instant",
      });
  }

  function pageTransition(id, page, dir, getProgress) {
    var oldView = document.querySelector(".view.on");
    var reducedMotion = window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches;

    if (reducedMotion || window.__lowfx() || !oldView || oldView.id === page) {
      land();
      return;
    }

    var SLIDE = 36;
    var started = performance.now();
    var swapped = false;
    var newView = null;

    scrubbed.push(oldView);
    oldView.style.animation = "none";

    function tick() {
      if (id !== swapId) return;
      var progress = Math.max(0, Math.min(1, getProgress()));
      if (performance.now() - started > 900 || window.__lowfx()) progress = 1;
      if (progress < 0.5) {
        var gone = progress * 2;
        oldView.style.opacity = String(1 - gone);
        oldView.style.transform = "translateX(" + (-dir * SLIDE * gone).toFixed(1) + "px)";
      } else {
        if (!swapped) {
          swapped = true;
          oldView.style.opacity = "";
          oldView.style.transform = "";
          land();
          newView = document.getElementById(page);
          if (newView) {
            newView.style.animation = "none";
            scrubbed.push(newView);
          }
        }

        if (newView) {
          var shown = (progress - 0.5) * 2;
          newView.style.opacity = String(shown);
          newView.style.transform =
            shown >= 1 ? "" : "translateX(" + (dir * SLIDE * (1 - shown)).toFixed(1) + "px)";
        }
      }

      if (progress >= 1) {
        if (newView) {
          newView.style.opacity = "";
          newView.style.transform = "";
        }
        scrubbed = [];
        return;
      }

      requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
  }

  window.addEventListener("hashchange", function () {
    var id = ++swapId;
    var route = __route();
    var page = views.indexOf(route) > -1 ? route : "feed";

    clearScrub();

    // scroll-gate already glided there, so skip the animation
    if (window.__glided) {
      show();
      return;
    }
    views.forEach(function (name) {
      var el = document.getElementById(name);
      if (!el.classList.contains("on")) el.style.animation = "";
    });
    var oldView = document.querySelector(".view.on");
    var dir = oldView && views.indexOf(page) < views.indexOf(oldView.id) ? -1 : 1;

    // Radio <-> Music Index is the same page, so only scroll
    if (
      oldView &&
      (oldView.id === "radio" || oldView.id === "music") &&
      (page === "radio" || page === "music")
    ) {
      show();
      var music = document.getElementById("music");
      if (window.__gateTo) {
        window.__gateTo(page === "music" ? "index" : "hero");
      } else if (page === "music" && music) {
        music.scrollIntoView({ behavior: window.__lowfx() ? "instant" : "smooth" });
      } else {
        window.scrollTo({ top: 0, behavior: window.__lowfx() ? "instant" : "smooth" });
      }

      return;
    }

    if (drag) {
      var started = performance.now();
      pageTransition(id, page, dir, function () {
        return barEase((performance.now() - started) / 400);
      });
      return;
    }

    var link = null;
    links.forEach(function (item) {
      if (item.dataset.v === tabOf(page)) link = item;
    });
    var start = parseFloat(getComputedStyle(bubble).left) || 0;
    moveBubble(page);
    var target = link ? link.offsetLeft : start;
    var dist = target - start;
    // a profile and the Feed are one page to the eye: only what is in the middle changes
    var one = page === "feed" && document.documentElement.classList.contains("on-profile");
    if (one || Math.abs(dist) < 2) {
      if (one) document.getElementById("feed").style.animation = "none";
      land();
      return;
    }

    pageTransition(id, page, dist > 0 ? 1 : -1, function () {
      var left = parseFloat(getComputedStyle(bubble).left) || 0;
      return (left - start) / dist;
    });
  });

  window.addEventListener(
    "scroll",
    function () {
      placeLogo();
    },
    { passive: true }
  );

  document.addEventListener("click", function (e) {
    var link = e.target.closest("[data-scroll]");
    if (!link) return;
    e.preventDefault();
    var go = function () {
      var target = link.getAttribute("data-scroll");
      var el = target === "top" ? document.body : document.getElementById(target);
      if (el) el.scrollIntoView({ behavior: "smooth" });
    };
    var page = link.getAttribute("href").slice(1);
    if (__route() !== page) {
      __go(page);
      setTimeout(go, 60);
    } else {
      go();
    }
  });

  /* ---- Throwing the logo ---- */

  var phys = null;
  var held = null;
  var raf = 0;
  var restTime = 0;
  var UNLOCK = 170;
  var suppressLogo = false;
  var HOLD_GRAVITY = 2400;
  var RAD = Math.PI / 180;
  var MASK = null;
  var HULL = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ];

  var root = document.documentElement;

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  // reads the logo's pixels: MASK for hit tests, HULL (its convex outline) for collisions
  function buildMask(src) {
    var img = new Image();
    var read = function (pic) {
      try {
        var width = 280;
        var height = Math.max(1, Math.round((width * img.naturalHeight) / img.naturalWidth));
        var canvas = document.createElement("canvas");

        canvas.width = width;
        canvas.height = height;
        var ctx = canvas.getContext("2d");
        ctx.drawImage(pic, 0, 0, width, height);

        var pixels = ctx.getImageData(0, 0, width, height).data;
        var solid = new Uint8Array(width * height);
        var points = [];
        var x, y;

        for (y = 0; y < height; y++) {
          var left = -1;
          var right = -1;
          for (x = 0; x < width; x++) {
            if (pixels[(y * width + x) * 4 + 3] > 40) {
              solid[y * width + x] = 1;
              if (left < 0) left = x;
              right = x;
            }
          }

          if (left >= 0) {
            points.push(
              [left / width - 0.5, y / height - 0.5],
              [left / width - 0.5, (y + 1) / height - 0.5],
              [(right + 1) / width - 0.5, y / height - 0.5],
              [(right + 1) / width - 0.5, (y + 1) / height - 0.5]
            );
          }
        }

        if (points.length < 3) return;
        points.sort(function (a, b) {
          return a[0] - b[0] || a[1] - b[1];
        });

        function cross(o, a, b) {
          return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
        }

        var lower = [];
        var upper = [];
        var k;

        for (k = 0; k < points.length; k++) {
          while (
            lower.length > 1 &&
            cross(lower[lower.length - 2], lower[lower.length - 1], points[k]) <= 0
          ) {
            lower.pop();
          }

          lower.push(points[k]);
        }

        for (k = points.length - 1; k >= 0; k--) {
          while (
            upper.length > 1 &&
            cross(upper[upper.length - 2], upper[upper.length - 1], points[k]) <= 0
          ) {
            upper.pop();
          }

          upper.push(points[k]);
        }

        lower.pop();
        upper.pop();
        HULL = lower.concat(upper);
        MASK = { m: solid, w: width, h: height };
        if (phys) phys.hp = scaleHull(phys.w, phys.h);
      } catch (_) {}
    };

    // decode in the background first, or reading the pixels freezes the page
    img.onload = function () {
      if (!window.createImageBitmap || !window.fetch) return read(img);
      fetch(src)
        .then(function (res) {
          return res.blob();
        })
        .then(createImageBitmap)
        .then(read, function () {
          read(img);
        });
    };

    img.src = src;
  }

  function scaleHull(w, h) {
    return HULL.map(function (point) {
      return [point[0] * w, point[1] * h];
    });
  }

  // how far the turned hull reaches from its centre, per side
  function extents(hull, angle) {
    var rad = angle * RAD;
    var cos = Math.cos(rad);
    var sin = Math.sin(rad);
    var minX = 1e9;
    var maxX = -1e9;
    var minY = 1e9;
    var maxY = -1e9;

    for (var i = 0; i < hull.length; i++) {
      var x = cos * hull[i][0] - sin * hull[i][1];
      var y = sin * hull[i][0] + cos * hull[i][1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    return { l: -minX, r: maxX, t: -minY, b: maxY };
  }

  function squashScale() {
    var strength = 0.4;
    var qx = phys.qx * strength;
    var qy = phys.qy * strength;
    return { x: (1 - qx) * (1 + qy * 0.6), y: (1 - qy) * (1 + qx * 0.6) };
  }

  function squish(dt, targetX, targetY) {
    var stiffness = 320;
    var damping = 14;
    phys.qvx += (-stiffness * (phys.qx - targetX) - damping * phys.qvx) * dt;
    phys.qx = clamp(phys.qx + phys.qvx * dt, -0.25, 0.5);
    phys.qvy += (-stiffness * (phys.qy - targetY) - damping * phys.qvy) * dt;
    phys.qy = clamp(phys.qy + phys.qvy * dt, -0.25, 0.5);
  }

  function draw() {
    var zoom = held && held.moved ? 1.02 : 1;
    var scale = squashScale();
    logo.style.left = phys.cx - phys.w / 2 + "px";
    logo.style.top = phys.cy - phys.h / 2 + "px";
    logo.style.transform =
      "scale(" + scale.x * zoom + "," + scale.y * zoom + ") rotate(" + phys.th + "deg)";
  }

  function endPhys() {
    cancelAnimationFrame(raf);
    phys = null;
    held = null;
    restTime = 0;
    logo.classList.remove("held");
    root.classList.remove("lg");
    logo.style.transform = "";
  }

  function goHome() {
    if (phys) {
      var angle = (((phys.th % 360) + 540) % 360) - 180;
      logo.style.transform = "rotate(" + angle + "deg)";
      void logo.offsetWidth;
    }

    cancelAnimationFrame(raf);
    phys = null;
    held = null;
    restTime = 0;
    logo.classList.remove("nt0", "held");
    logo.style.transform = "";
    clearTimeout(logoTimer);
    logoTimer = setTimeout(function () {
      logo.classList.add("nt0");
    }, 460);
    placeLogo();
  }

  function hitLogo(x, y) {
    var cx, cy;
    var angle = 0;
    var scaleX = 1;
    var scaleY = 1;
    var w = logo.offsetWidth;
    var h = logo.offsetHeight;

    if (phys) {
      cx = phys.cx;
      cy = phys.cy;
      angle = phys.th;
      var scale = squashScale();
      scaleX = scale.x;
      scaleY = scale.y;
      w = phys.w;
      h = phys.h;
    } else {
      var box = logo.getBoundingClientRect();
      cx = box.left + box.width / 2;
      cy = box.top + box.height / 2;
    }

    var dx = x - cx;
    var dy = y - cy;
    var rad = -angle * RAD;
    var cos = Math.cos(rad);
    var sin = Math.sin(rad);
    var u = (cos * dx - sin * dy) / scaleX / w + 0.5;
    var v = (sin * dx + cos * dy) / scaleY / h + 0.5;
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    if (!MASK) return true;
    var maskX = Math.min(MASK.w - 1, (u * MASK.w) | 0);
    var maskY = Math.min(MASK.h - 1, (v * MASK.h) | 0);
    for (var j = -1; j <= 1; j++) {
      for (var i = -1; i <= 1; i++) {
        var col = maskX + i;
        var row = maskY + j;
        if (col >= 0 && row >= 0 && col < MASK.w && row < MASK.h && MASK.m[row * MASK.w + col]) {
          return true;
        }
      }
    }

    return false;
  }

  // logo in the hand: a spring pulls the grabbed point to the pointer
  function holdStep(now) {
    if (!held || !phys) return;
    var frame = Math.min((now - holdStep.last) / 1000, 0.05) || 0.016;
    holdStep.last = now;

    var steps = Math.max(1, Math.ceil(frame / 0.004));
    var dt = frame / steps;
    var inertia = (phys.w * phys.w + phys.h * phys.h) / 12;
    var W = innerWidth;
    var H = innerHeight;
    var startRad = phys.th * RAD;
    var startCos = Math.cos(startRad);
    var startSin = Math.sin(startRad);
    var edges = extents(phys.hp, phys.th);
    var wantX = held.px - (startCos * held.gx - startSin * held.gy);
    var wantY = held.py - (startSin * held.gx + startCos * held.gy);
    var pressX = clamp(
      Math.max(edges.l - wantX, wantX + edges.r - W, 0) / (edges.l + edges.r || 1),
      0,
      0.45
    );
    var pressY = clamp(
      Math.max(edges.t - wantY, wantY + edges.b - H, 0) / (edges.t + edges.b || 1),
      0,
      0.45
    );

    for (var i = 0; i < steps; i++) {
      var rad = phys.th * RAD;
      var cos = Math.cos(rad);
      var sin = Math.sin(rad);
      var armX = cos * held.gx - sin * held.gy;
      var armY = sin * held.gx + cos * held.gy;
      var spin = phys.om * RAD;
      var forceX = 900 * (held.px - (phys.cx + armX)) - 36 * (phys.vx - spin * armY);
      var forceY = 900 * (held.py - (phys.cy + armY)) - 36 * (phys.vy + spin * armX);

      phys.vx += forceX * dt;
      phys.vy += (forceY + HOLD_GRAVITY) * dt;
      spin += ((armX * forceY - armY * forceX) / inertia) * dt;
      spin *= Math.exp(-5 * dt);
      spin = clamp(spin, -26, 26);
      phys.cx += phys.vx * dt;
      phys.cy += phys.vy * dt;
      phys.th += (spin / RAD) * dt;
      phys.om = spin / RAD;
      squish(dt, pressX, pressY);

      var scale = squashScale();
      var left = edges.l * scale.x;
      var right = edges.r * scale.x;
      var top = edges.t * scale.y;
      var bottom = edges.b * scale.y;

      if (left + right > W) {
        phys.cx = (W + left - right) / 2;
      } else if (phys.cx < left) {
        phys.cx = left;
        if (phys.vx < 0) phys.vx = 0;
      } else if (phys.cx > W - right) {
        phys.cx = W - right;
        if (phys.vx > 0) phys.vx = 0;
      }

      if (top + bottom > H) {
        phys.cy = (H + top - bottom) / 2;
      } else if (phys.cy < top) {
        phys.cy = top;
        if (phys.vy < 0) phys.vy = 0;
      } else if (phys.cy > H - bottom) {
        phys.cy = H - bottom;
        if (phys.vy > 0) phys.vy = 0;
      }
    }

    if (window.__logoMoved) window.__logoMoved();
    draw();
    raf = requestAnimationFrame(holdStep);
  }

  // logo in the air: gravity, and bouncing off the window edges
  function step(now) {
    if (!phys || held) return;

    var dt = Math.min((now - step.last) / 1000, 0.05) || 0.016;
    var W = innerWidth;
    var H = innerHeight;
    var w = phys.w;
    var h = phys.h;
    var inertia = (w * w + h * h) / 12;
    var floorHit = false;
    var hull = phys.hp;

    step.last = now;
    phys.age += dt;
    phys.vy += 2400 * dt;
    phys.cx += phys.vx * dt;
    phys.cy += phys.vy * dt;
    phys.th += phys.om * dt;
    phys.om *= Math.exp(-0.25 * dt);

    // normal x, normal y, offset; the floor comes first
    var walls = [
      [0, -1, H],
      [0, 1, 0],
      [1, 0, 0],
      [-1, 0, W],
    ];
    for (var side = 0; side < 4; side++) {
      var nx = walls[side][0];
      var ny = walls[side][1];
      var offset = walls[side][2];
      var rad = phys.th * RAD;
      var cos = Math.cos(rad);
      var sin = Math.sin(rad);
      var points = [];
      var deepest = 1e9;
      var p;

      for (p = 0; p < hull.length; p++) {
        var armX = cos * hull[p][0] - sin * hull[p][1];
        var armY = sin * hull[p][0] + cos * hull[p][1];
        var dist = (phys.cx + armX) * nx + (phys.cy + armY) * ny + offset;

        points.push({ x: armX, y: armY, d: dist });
        if (dist < deepest) deepest = dist;
      }

      if (deepest < 0) {
        phys.cx -= deepest * nx;
        phys.cy -= deepest * ny;
        for (p = 0; p < points.length; p++) points[p].d -= deepest;
      }

      var touching = points.filter(function (point) {
        return point.d < 1.2;
      });
      if (!touching.length) continue;
      if (side === 0) floorHit = true;

      for (var pass = 0; pass < 4; pass++) {
        for (p = 0; p < touching.length; p++) {
          var spin = phys.om * RAD;
          var armX = touching[p].x;
          var armY = touching[p].y;
          var contactVx = phys.vx - spin * armY;
          var contactVy = phys.vy + spin * armX;
          var normalSpeed = contactVx * nx + contactVy * ny;

          if (normalSpeed >= 0) continue;

          var bounce = pass === 0 && normalSpeed < -120 ? 0.68 : 0;
          var normalArm = armX * ny - armY * nx;
          var impulse = (-(1 + bounce) * normalSpeed) / (1 + (normalArm * normalArm) / inertia);

          phys.vx += impulse * nx;
          phys.vy += impulse * ny;
          spin += (impulse * normalArm) / inertia;
          contactVx = phys.vx - spin * armY;
          contactVy = phys.vy + spin * armX;

          var tangentX = -ny;
          var tangentY = nx;
          var slideSpeed = contactVx * tangentX + contactVy * tangentY;
          var tangentArm = armX * tangentY - armY * tangentX;
          var friction = clamp(
            -slideSpeed / (1 + (tangentArm * tangentArm) / inertia),
            -0.45 * impulse,
            0.45 * impulse
          );

          phys.vx += friction * tangentX;
          phys.vy += friction * tangentY;
          spin += (friction * tangentArm) / inertia;
          phys.om = spin / RAD;
          if (pass === 0 && normalSpeed < -60) {
            if (window.__sfx) window.__sfx("hit", -normalSpeed);
            var kick = Math.min(-normalSpeed * 0.0035, 7);
            if (nx) phys.qvx += kick;
            else phys.qvy += kick;
          }
        }
      }
    }

    var speed = Math.hypot(phys.vx, phys.vy);
    if (floorHit && speed < 150) {
      phys.om *= Math.exp(-2.5 * dt);
      phys.vx *= Math.exp(-2 * dt);
      speed = Math.hypot(phys.vx, phys.vy);
    }

    squish(dt, 0, 0);
    draw();
    if (window.__logoMoved) window.__logoMoved();
    if (floorHit && speed < 20 && Math.abs(phys.om) < 4) {
      restTime += dt;
    } else {
      restTime = 0;
    }

    if (restTime > 0.9 || phys.age > 12) {
      goHome();
      return;
    }
    raf = requestAnimationFrame(step);
  }

  // a request form lies over the page
  function reqOpen() {
    return !!window.__reqPopOpen && window.__reqPopOpen();
  }

  function fly() {
    step.last = performance.now();
    raf = requestAnimationFrame(step);
  }

  window.addEventListener(
    "pointerdown",
    function (e) {
      if (e.target && e.target.closest && e.target.closest("#pill, #menuBtn")) return;
      if (document.querySelector("dialog[open]") || reqOpen()) return;
      if (window.__lowfx() || mobileLogo()) {
        if (e.button <= 0 && !held && hitLogo(e.clientX, e.clientY)) {
          var downX = e.clientX;
          var downY = e.clientY;
          e.preventDefault();
          e.stopPropagation();
          window.addEventListener(
            "pointerup",
            function onUp(up) {
              window.removeEventListener("pointerup", onUp, true);
              suppressLogo = true;
              setTimeout(function () {
                suppressLogo = false;
              }, 80);
              if (Math.hypot(up.clientX - downX, up.clientY - downY) < 8) {
                __go("feed");
              }
            },
            true
          );
        }

        return;
      }

      if (
        e.button > 0 ||
        held ||
        (window.__reqPopOpen && window.__reqPopOpen()) ||
        (window.__thrHeld && window.__thrHeld()) ||
        !hitLogo(e.clientX, e.clientY)
      ) {
        return;
      }

      var box = logo.getBoundingClientRect();
      var fresh = !phys;
      cancelAnimationFrame(raf);
      clearTimeout(logoTimer);
      restTime = 0;

      var grabX = 0;
      var grabY = 0;
      var start = null;

      logo.style.transition = "";
      if (!phys) {
        start = {
          cx: box.left + box.width / 2,
          cy: box.top + box.height / 2,
          w: logo.offsetWidth,
          h: logo.offsetHeight,
        };

        grabX = e.clientX - start.cx;
        grabY = e.clientY - start.cy;
      } else {
        phys.cx = box.left + box.width / 2;
        phys.cy = box.top + box.height / 2;
        phys.vx = phys.vy = phys.om = 0;
        phys.age = 0;

        var offX = e.clientX - phys.cx;
        var offY = e.clientY - phys.cy;
        var rad = -phys.th * RAD;
        var cos = Math.cos(rad);
        var sin = Math.sin(rad);

        grabX = cos * offX - sin * offY;
        grabY = sin * offX + cos * offY;
      }

      held = {
        gx: grabX,
        gy: grabY,
        px: e.clientX,
        py: e.clientY,
        sx: e.clientX,
        sy: e.clientY,
        moved: false,
        id: e.pointerId,
        fresh: fresh,
        unlocked: !fresh,
        snap: start,
      };

      logo.classList.add("nt0");
      root.classList.add("lg");
      e.preventDefault();
      e.stopPropagation();
    },
    true
  );

  window.addEventListener("pointermove", function (e) {
    if (!held) {
      if (e.pointerType === "mouse") {
        root.classList.toggle("lh", !window.__lowfx() && hitLogo(e.clientX, e.clientY));
      }
      return;
    }

    if (e.pointerId !== held.id) return;
    held.px = e.clientX;
    held.py = e.clientY;

    var dx = e.clientX - held.sx;
    var dy = e.clientY - held.sy;
    var dist = Math.hypot(dx, dy);

    if (!held.unlocked) {
      if (dist < 6 && !held.moved) return;
      held.moved = true;

      if (dist < UNLOCK) {
        var angle = Math.atan2(dy, dx);
        var pull = dist / UNLOCK;
        held.ang = angle;
        logo.style.transform =
          "translate(" +
          dx * 0.5 +
          "px," +
          dy * 0.5 +
          "px) rotate(" +
          angle +
          "rad) scale(" +
          (1 + pull * 0.22) +
          "," +
          (1 - pull * 0.1) +
          ") rotate(" +
          -angle +
          "rad)";

        return;
      }

      var start = held.snap;
      phys = {
        cx: start.cx + dx * 0.5,
        cy: start.cy + dy * 0.5,
        w: start.w,
        h: start.h,
        hp: scaleHull(start.w, start.h),
        mode: mode,
        vx: 0,
        vy: 0,
        th: 0,
        om: 0,
        age: 0,
        qx: 0,
        qy: 0,
        qvx: 0,
        qvy: 0,
      };

      held.unlocked = true;
      if (window.__sfx) window.__sfx("pop");
      logo.classList.add("held");
      holdStep.last = performance.now();
      raf = requestAnimationFrame(holdStep);
      return;
    }

    if (!held.moved) {
      if (dist < 6) return;
      held.moved = true;
      logo.classList.add("held");
      holdStep.last = performance.now();
      raf = requestAnimationFrame(holdStep);
    }
  });

  function release(e) {
    if (!held || e.pointerId !== held.id) return;
    var grab = held;
    held = null;
    cancelAnimationFrame(raf);
    logo.classList.remove("held");
    root.classList.remove("lg");
    suppressLogo = true;
    setTimeout(function () {
      suppressLogo = false;
    }, 80);
    if (grab.moved && !phys) {
      var angle = grab.ang || 0;
      logo.style.setProperty("transition", "transform .5s cubic-bezier(.3,1.6,.5,1)", "important");
      logo.style.transform =
        "translate(0px,0px) rotate(" + angle + "rad) scale(1,1) rotate(" + -angle + "rad)";
      setTimeout(function () {
        if (!held && !phys) {
          logo.style.transition = "";
          logo.style.transform = "";
        }
      }, 540);
    } else if (grab.moved) {
      if (window.__sfx) window.__sfx("throw", Math.hypot(phys.vx, phys.vy));
      var limit = Math.min(1, 3600 / (Math.hypot(phys.vx, phys.vy) || 1));
      phys.vx *= limit;
      phys.vy *= limit;
      phys.om = clamp(phys.om, -1500, 1500);
      fly();
    } else if (grab.fresh) {
      phys = null;
      logo.style.transform = "";
      __go("feed");
    } else {
      fly();
    }
  }

  /* ---- Used by throw-physics.js ---- */

  window.__logoHeld = function () {
    return !!held;
  };
  window.__logoHit = hitLogo;

  window.__logoBody = function () {
    if (phys) {
      phys.held = held || null;
      return phys;
    }
    if (held) return null;

    var box = logo.getBoundingClientRect();
    var w = logo.offsetWidth;
    var h = logo.offsetHeight;
    if (!w) return null;
    return {
      virtual: true,
      cx: box.left + box.width / 2,
      cy: box.top + box.height / 2,
      w: w,
      h: h,
      hp: scaleHull(w, h),
      th: 0,
      om: 0,
      vx: 0,
      vy: 0,
      qx: 0,
      qy: 0,
      qvx: 0,
      qvy: 0,
      held: true,
    };
  };

  window.__logoWake = function () {
    if (phys) return phys;

    var box = logo.getBoundingClientRect();
    var w = logo.offsetWidth;
    var h = logo.offsetHeight;

    cancelAnimationFrame(raf);
    clearTimeout(logoTimer);
    restTime = 0;
    phys = {
      cx: box.left + box.width / 2,
      cy: box.top + box.height / 2,
      w: w,
      h: h,
      hp: scaleHull(w, h),
      mode: mode,
      vx: 0,
      vy: 0,
      th: 0,
      om: 0,
      age: 0,
      qx: 0,
      qy: 0,
      qvx: 0,
      qvy: 0,
    };

    logo.classList.add("nt0");
    fly();
    return phys;
  };

  window.__logoDraw = function () {
    if (phys) draw();
  };

  window.addEventListener("fxlow", function () {
    endPhys();
    clearTimeout(logoTimer);
    logo.style.setProperty("transition", "none", "important");
    placeLogo(true);
    void logo.offsetWidth;
    logo.style.removeProperty("transition");
  });

  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);

  window.addEventListener(
    "click",
    function (e) {
      if (suppressLogo) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );

  window.addEventListener(
    "touchstart",
    function (e) {
      var touch = e.touches[0];
      if (document.querySelector("dialog[open]") || reqOpen()) return;
      if (e.target && e.target.closest && e.target.closest("#pill, #menuBtn")) return;
      if (touch && e.touches.length === 1 && hitLogo(touch.clientX, touch.clientY)) {
        e.preventDefault();
      }
    },
    { passive: false }
  );

  window.addEventListener(
    "touchmove",
    function (e) {
      if (held) e.preventDefault();
    },
    { passive: false }
  );

  /* ---- Start-up ---- */

  var COLORS = [
    "#7F1FEA",
    "#665CFF",
    "#201B68",
    "#463CE2",
    "#2BC8D7",
    "#C9F6FE",
    "#BFC0F8",
    "#292485",
    "#6653E4",
    "#322DA3",
  ];

  var seed = 7;

  function random(n) {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return Math.floor((seed / 4294967296) * n);
  }

  var ART = window.FURREST_COVERS;
  window.FURREST_ART = ART;
  var logoSrc = window.FURREST_LOGO;
  Array.prototype.forEach.call(document.querySelectorAll("img[data-logo]"), function (img) {
    img.src = logoSrc;
  });
  buildMask(logoSrc);
  show();

  if (/^\/profile\//.test(location.pathname) && __route() === "music") {
    // a profile opens at its top, also after a refresh; Back keeps its place
    var opened = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
    if (!opened || opened.type !== "back_forward") {
      try {
        history.scrollRestoration = "manual";
      } catch (_) {}
      window.scrollTo({ top: 0, behavior: "instant" });
      window.addEventListener("load", function () {
        setTimeout(function () {
          history.scrollRestoration = "auto";
        }, 300);
      });
    }
  } else if (__route() === "music") {
    var toIndex = function () {
      var music = document.getElementById("music");
      if (music && __route() === "music" && window.pageYOffset < 4) {
        window.scrollTo({
          top: music.getBoundingClientRect().top + window.pageYOffset,
          behavior: "instant",
        });
      }
    };

    toIndex();

    window.addEventListener("load", function () {
      toIndex();
      setTimeout(toIndex, 300);
    });
  }

  void bubble.offsetWidth;
  bubble.classList.remove("nt0");
  snapAll();
  window.addEventListener("load", snapAll);
})();
