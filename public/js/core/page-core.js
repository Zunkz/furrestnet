window.FURREST_MOBILE_MQ =
  "(max-width:640px), (pointer:coarse) and (min-width:641px) and (max-width:900px) and (min-aspect-ratio:4/5) and (max-aspect-ratio:5/4)";

(function () {
  var views = ["home", "radio", "rules", "events", "music"];
  function show() {
    var h = __route();
    var v = views.indexOf(h) > -1 ? h : "home";
    // The Radio page and the Music Index are one page: the Index sits under the Radio hero (/music/index/ is the same page, scrolled down to it).
    views.forEach(function (n) {
      document.getElementById(n).classList.toggle("on", n === v || (n === "music" && v === "radio") || (n === "radio" && v === "music"));
    });
    if (phys && phys.mode !== modeNow()) goHome();
    Array.prototype.forEach.call(
      document.querySelectorAll(".navlink"),
      function (a) {
        if (
          !a.hasAttribute("data-scroll") &&
          (a.getAttribute("data-v") || a.getAttribute("href")) === (v === "music" || v === "events" ? "radio" : v)
        )
          a.setAttribute("aria-current", "page");
        else a.removeAttribute("aria-current");
      },
    );
    if (v !== "home") contact = false;
    place(contact ? "contact" : v);
    placeLogo();
  }
  var logo = document.getElementById("logo");
  function pos(el) {
    var x = 0,
      y = 0;
    while (el && el !== document.body) {
      x += el.offsetLeft;
      y += el.offsetTop;
      el = el.offsetParent;
    }
    // offsets that end at the body already count from the top of the page, notch padding included
    return { x: x, y: y };
  }
  var mode = null,
    animT = null,
    topbar = document.querySelector(".top");
  function modeNow() {
    var n = document.getElementById("navLogo").getBoundingClientRect();
    if (document.getElementById("home").classList.contains("on")) {
      var h = document.getElementById("heroLogo"),
        q = pos(h);
      if (q.y - window.pageYOffset > n.top) return "hero";
    }
    return "nav";
  }
  function mobileLogo() { return !!(window.matchMedia && matchMedia(window.FURREST_MOBILE_MQ).matches); }
  function placeLogo(instant) {
    if (phys) return;
    if (window.__lowfx()) instant = true;
    var n = document.getElementById("navLogo").getBoundingClientRect(),
      m = "nav",
      t = { x: n.left, y: n.top, w: n.width };
    if (document.getElementById("home").classList.contains("on")) {
      var h = document.getElementById("heroLogo"),
        q = pos(h),
        hy = q.y - window.pageYOffset;
      if (hy > n.top) {
        m = "hero";
        t = { x: q.x - window.pageXOffset, y: hy, w: h.offsetWidth };
      }
    }
    topbar.classList.toggle("sc", window.pageYOffset > 8);
    var changed = mode !== null && m !== mode;
    // on phones the logo stays put in the top left once it is there; it only moves when going to or from the home page
    if (mobileLogo() && m === "nav" && !changed) instant = true;
    mode = m;
    logo.classList.add("grab");
    if (instant) {
      clearTimeout(animT);
      logo.classList.add("nt0");
    } else if (changed) {
      logo.classList.remove("nt0");
      clearTimeout(animT);
      animT = setTimeout(function () {
        logo.classList.add("nt0");
      }, 320);
    }
    logo.style.left = t.x + "px";
    logo.style.top = t.y + "px";
    logo.style.width = t.w + "px";
  }
  var bub = document.getElementById("bubble"),
    links = document.querySelectorAll(".navlink"),
    cur = "home",
    contact = false;
  function place(v) {
    cur = v;
    var pv = v === "music" || v === "events" ? "radio" : v;
    links.forEach(function (l) {
      var on = l.dataset.v === pv;
      l.classList.toggle("act", on);
      if (on && !drag) {
        bub.style.left = l.offsetLeft + "px";
        bub.style.width = l.offsetWidth + "px";
      }
    });
    bubKick();
  }
  function snap() {
    bub.classList.add("nt0");
    place(cur);
    placeLogo(true);
    void bub.offsetWidth;
    bub.classList.remove("nt0");
  }
  links.forEach(function (l) {
    l.addEventListener("click", function () {
      contact = l.dataset.v === "contact";
      place(contact ? "contact" : l.dataset.v);
    });
  });
  var pill = document.getElementById("pill"),
    down = false,
    drag = false,
    suppress = false,
    sx = 0,
    bw = 0,
    pid = null;
  function nearest() {
    var c = parseFloat(bub.style.left || 0) + bw / 2,
      best = null,
      d = 1e9;
    links.forEach(function (l) {
      var k = Math.abs(l.offsetLeft + l.offsetWidth / 2 - c);
      if (k < d) {
        d = k;
        best = l;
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
      if (Math.abs(e.clientX - sx) < 5) return;
      drag = true;
      pill.classList.add("drag");
      bub.classList.add("nt0");
      try {
        pill.setPointerCapture(pid);
      } catch (_) {}
    }
    var r = pill.getBoundingClientRect(),
      lo = 6,
      hi = r.width - bw - 6,
      want = e.clientX - r.left - bw / 2,
      over = want < lo ? lo - want : want > hi ? want - hi : 0,
      s = Math.min(over / (bw * 1.1), 0.42);
    bub.style.left =
      Math.max(lo, Math.min(hi, want)) +
      (want < lo ? -Math.min(over, lo) : want > hi ? Math.min(over, 6) : 0) +
      "px";
    bub.style.transition = "box-shadow .25s ease";
    if (over) {
      bTarget = s;
      bOrg = want < lo ? "0% 50%" : "100% 50%";
    } else bTarget = 0;
    bubKick();
    var nl = nearest(),
      vw = document.querySelector(".view.on");
    if (
      nl &&
      vw &&
      nl.dataset.v !== vw.id &&
      __route() !== nl.dataset.v
    )
      __go(nl.dataset.v);
  });
  function end() {
    if (!down) return;
    down = false;
    if (!drag) return;
    drag = false;
    pill.classList.remove("drag");
    suppress = true;
    setTimeout(function () {
      suppress = false;
    }, 60);
    var t = nearest();
    bTarget = 0;
    bub.style.transition =
      "none";
    setTimeout(function () {
      bub.style.transition = "";
    }, 300);
    bubKick();
    bub.classList.remove("nt0");
    void bub.offsetWidth;
    var v = t.dataset.v;
    place(v);
    if (__route() !== v)
      __go(v);
  }

  var bV = 0,
    bR = 0,
    bX = null,
    bT = 0,
    bRaf = 0,
    bBase = 1,
    bSo = 0,
    bSv = 0,
    bTarget = 0,
    bOrg = "50% 50%";

  function bubCalm() {
    if (bRaf) cancelAnimationFrame(bRaf);
    bRaf = 0;
    bV = bSo = bSv = 0;
    bBase = 1;
    bOrg = "50% 50%";
    bub.style.transform = "";
    bub.style.transformOrigin = "";
  }
  window.addEventListener("fxlow", bubCalm);
  function bubKick() {
    return;
    if (window.__lowfx()) return;
    if (!bRaf) {
      bX = null;
      bT = performance.now();
      bRaf = requestAnimationFrame(bubLoop);
    }
  }
  function bubLoop(t) {
    if (window.__lowfx()) {
      bubCalm();
      return;
    }
    var dt = Math.min((t - bT) / 1000, 0.05) || 0.016;
    bT = t;
    var dragging = pill.classList.contains("drag"),
      cs = getComputedStyle(bub),
      x = parseFloat(cs.left) || 0,
      xr = x + (parseFloat(cs.width) || 0);
    if (bX === null || (!dragging && bub.classList.contains("nt0"))) bV = 0;
    else {
      var vl = (x - bX) / dt,
        vr = (xr - bR) / dt,
        vv = Math.abs(vl) > Math.abs(vr) ? vl : vr;
      bV += (vv - bV) * Math.min(1, dt * 11);
    }
    bX = x;
    bR = xr;
    bBase += ((dragging ? 1.08 : 1) - bBase) * Math.min(1, dt * 26);
    bSv += (-900 * (bSo - bTarget) - 32 * bSv) * dt;
    bSo += bSv * dt;
    var av = Math.max(0, Math.abs(bV) - 140),
      sp = Math.min(av / 900, 0.6) * Math.min(1, av / 220),
      sx = 1 + sp * 0.9,
      sy = 1 - sp * 0.45,
      s = Math.max(-0.2, Math.min(0.45, bSo));
    var W = bub.offsetWidth || 1,
      Hh = bub.offsetHeight || 1,
      pw = pill.clientWidth,
      ph = pill.clientHeight,
      L0 = parseFloat(cs.left) || 0,
      cc = L0 + W / 2,
      ax = bBase * sx * (1 - s),
      ay = bBase * sy * (1 + s * 0.55);

    if (bOrg === "50% 50%")
      ax = Math.min(ax, Math.max(1, (2 * Math.min(cc, pw - cc) - 2) / W));
    else
      ax = Math.min(
        ax,
        bOrg === "0% 50%"
          ? Math.max(1, (pw - L0 - 1) / W)
          : Math.max(1, (L0 + W - 1) / W),
      );
    ay = Math.min(ay, Math.max(1, (ph - 2) / Hh));
    bub.style.transformOrigin = bOrg;
    bub.style.transform = "scale(" + ax.toFixed(3) + "," + ay.toFixed(3) + ")";
    if (
      !dragging &&
      Math.abs(bV) < 4 &&
      Math.abs(bSo) < 0.003 &&
      Math.abs(bSv) < 0.02 &&
      Math.abs(bBase - 1) < 0.002
    ) {
      bub.style.transform = "";
      bub.style.transformOrigin = "";
      bOrg = "50% 50%";
      bSo = bSv = 0;
      bRaf = 0;
      return;
    }
    bRaf = requestAnimationFrame(bubLoop);
  }
  pill.addEventListener("pointerup", end);
  pill.addEventListener("pointercancel", end);
  pill.addEventListener(
    "click",
    function (e) {
      if (suppress) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  var snapRaf = 0;
  window.addEventListener("resize", function () {
    if (snapRaf) return;
    snapRaf = requestAnimationFrame(function () {
      snapRaf = 0;
      snap();
    });
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(snap);

  var swapTok = 0,
    scrubbed = [];
  function clearScrub() {
    scrubbed.forEach(function (el) {
      el.style.opacity = "";
      el.style.transform = "";
    });
    scrubbed = [];
  }

  function bez(x1, y1, x2, y2) {
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var lo = 0,
        hi = 1,
        t = x,
        i;
      for (i = 0; i < 24; i++) {
        t = (lo + hi) / 2;
        var cx =
          3 * x1 * t * (1 - t) * (1 - t) + 3 * x2 * t * t * (1 - t) + t * t * t;
        if (cx < x) lo = t;
        else hi = t;
      }
      return (
        3 * y1 * t * (1 - t) * (1 - t) + 3 * y2 * t * t * (1 - t) + t * t * t
      );
    };
  }
  var barEase = bez(0.65, 0, 0.2, 1);

  function pageTransition(tok, v, dir, getP) {
    var old = document.querySelector(".view.on"),
      reduce =
        window.matchMedia &&
        matchMedia("(prefers-reduced-motion:reduce)").matches;
    function swapNow() {
      window.scrollTo({ top: 0, behavior: "instant" });
      show();
    }

    if (reduce || window.__lowfx() || !old || old.id === v) {
      swapNow();
      return;
    }
    var SL = 36,
      t0 = performance.now(),
      swapped = false,
      nv = null;
    scrubbed.push(old);
    old.style.animation = "none";
    function tick() {
      if (tok !== swapTok) return;
      var p = Math.max(0, Math.min(1, getP()));
      if (performance.now() - t0 > 900 || window.__lowfx()) p = 1;
      if (p < 0.5) {
        var q = p * 2;
        old.style.opacity = String(1 - q);
        old.style.transform =
          "translateX(" + (-dir * SL * q).toFixed(1) + "px)";
      } else {
        if (!swapped) {
          swapped = true;
          old.style.opacity = "";
          old.style.transform = "";
          swapNow();
          nv = document.querySelector(".view.on");
          if (nv) {
            nv.style.animation = "none";
            scrubbed.push(nv);
          }
        }
        if (nv) {
          var r = (p - 0.5) * 2;
          nv.style.opacity = String(r);
          nv.style.transform =
            r >= 1
              ? ""
              : "translateX(" + (dir * SL * (1 - r)).toFixed(1) + "px)";
        }
      }
      if (p >= 1) {
        if (nv) {
          nv.style.opacity = "";
          nv.style.transform = "";
        }
        scrubbed = [];
        return;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }
  window.addEventListener("hashchange", function () {
    var tok = ++swapTok,
      h = __route(),
      v = views.indexOf(h) > -1 ? h : "home";
    clearScrub();
    // scroll-gate has already glided there on screen: just switch, with no page animation
    if (window.__glided) { show(); return; }
    views.forEach(function (n) {
      var el = document.getElementById(n);
      if (!el.classList.contains("on")) el.style.animation = "";
    });
    var cur0 = document.querySelector(".view.on"),
      dirV = cur0 && views.indexOf(v) < views.indexOf(cur0.id) ? -1 : 1;
    // Radio <-> Music Index is the same page: no page swap, just scroll to the Index or back to the top.
    if (cur0 && (cur0.id === "radio" || cur0.id === "music") && (v === "radio" || v === "music")) {
      show();
      var mx = document.getElementById("music");
      if (window.__gateTo) window.__gateTo(v === "music" ? "index" : "hero");
      else if (v === "music" && mx) mx.scrollIntoView({ behavior: window.__lowfx() ? "instant" : "smooth" });
      else window.scrollTo({ top: 0, behavior: window.__lowfx() ? "instant" : "smooth" });
      return;
    }
    if (drag) {
      var td = performance.now();
      pageTransition(tok, v, dirV, function () {
        return barEase((performance.now() - td) / 400);
      });
      return;
    }
    var l = null;
    links.forEach(function (x) {
      if (x.dataset.v === (v === "music" || v === "events" ? "radio" : v)) l = x;
    });
    var start = parseFloat(getComputedStyle(bub).left) || 0;
    place(v);
    var target = l ? l.offsetLeft : start,
      dist = target - start;
    if (Math.abs(dist) < 2) {
      window.scrollTo({ top: 0, behavior: "instant" });
      show();
      return;
    }
    pageTransition(tok, v, dist > 0 ? 1 : -1, function () {
      var cur = parseFloat(getComputedStyle(bub).left) || 0;
      return (cur - start) / dist;
    });
  });
  window.addEventListener(
    "scroll",
    function () {
      placeLogo();
    },
    { passive: true },
  );
  document.addEventListener("click", function (e) {
    var a = e.target.closest("[data-scroll]");
    if (!a) return;
    e.preventDefault();
    var go = function () {
      var t = a.getAttribute("data-scroll");
      var el = t === "top" ? document.body : document.getElementById(t);
      if (el) el.scrollIntoView({ behavior: "smooth" });
    };
    var h = a.getAttribute("href").slice(1);
    if (__route() !== h) {
      __go(h);
      setTimeout(go, 60);
    } else go();
  });

  var phys = null,
    held = null,
    raf = 0,
    restT = 0,
    UNLOCK = 170,
    suppressLogo = false,
    HOLD_G = 2400 ,
    RAD = Math.PI / 180,
    MASK = null,
    HULL = [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ],
    root = document.documentElement;
  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function buildMask(src) {
    var im = new Image();
    var read = function (pic) {
      try {
        var mw = 280,
          mh = Math.max(
            1,
            Math.round((mw * im.naturalHeight) / im.naturalWidth),
          ),
          cv = document.createElement("canvas");
        cv.width = mw;
        cv.height = mh;
        var cx = cv.getContext("2d");
        cx.drawImage(pic, 0, 0, mw, mh);
        var d = cx.getImageData(0, 0, mw, mh).data,
          m = new Uint8Array(mw * mh),
          pts = [],
          x,
          y;
        for (y = 0; y < mh; y++) {
          var lo = -1,
            hi = -1;
          for (x = 0; x < mw; x++)
            if (d[(y * mw + x) * 4 + 3] > 40) {
              m[y * mw + x] = 1;
              if (lo < 0) lo = x;
              hi = x;
            }
          if (lo >= 0) {
            pts.push(
              [lo / mw - 0.5, y / mh - 0.5],
              [lo / mw - 0.5, (y + 1) / mh - 0.5],
              [(hi + 1) / mw - 0.5, y / mh - 0.5],
              [(hi + 1) / mw - 0.5, (y + 1) / mh - 0.5],
            );
          }
        }
        if (pts.length < 3) return;
        pts.sort(function (a, b) {
          return a[0] - b[0] || a[1] - b[1];
        });
        function cr(o, a, b) {
          return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
        }
        var lw = [],
          up = [],
          k;
        for (k = 0; k < pts.length; k++) {
          while (
            lw.length > 1 &&
            cr(lw[lw.length - 2], lw[lw.length - 1], pts[k]) <= 0
          )
            lw.pop();
          lw.push(pts[k]);
        }
        for (k = pts.length - 1; k >= 0; k--) {
          while (
            up.length > 1 &&
            cr(up[up.length - 2], up[up.length - 1], pts[k]) <= 0
          )
            up.pop();
          up.push(pts[k]);
        }
        lw.pop();
        up.pop();
        HULL = lw.concat(up);
        MASK = { m: m, w: mw, h: mh };
        if (phys) phys.hp = scaleHull(phys.w, phys.h);
      } catch (_) {}
    };
    // decoded in the background first, so reading its outline doesn't freeze the page while it opens
    im.onload = function () {
      if (!window.createImageBitmap || !window.fetch) return read(im);
      fetch(src).then(function (r) { return r.blob(); }).then(createImageBitmap).then(read, function () { read(im); });
    };
    im.src = src;
  }
  function scaleHull(w, h) {
    return HULL.map(function (p) {
      return [p[0] * w, p[1] * h];
    });
  }
  function ext(hp, th) {
    var a = th * RAD,
      c = Math.cos(a),
      s = Math.sin(a),
      l = 1e9,
      r = -1e9,
      t = 1e9,
      b = -1e9;
    for (var i = 0; i < hp.length; i++) {
      var x = c * hp[i][0] - s * hp[i][1],
        y = s * hp[i][0] + c * hp[i][1];
      if (x < l) l = x;
      if (x > r) r = x;
      if (y < t) t = y;
      if (y > b) b = y;
    }
    return { l: -l, r: r, t: -t, b: b };
  }
  function sq() {
    var K = 0.4,
      qx = phys.qx * K,
      qy = phys.qy * K;
    return { x: (1 - qx) * (1 + qy * 0.6), y: (1 - qy) * (1 + qx * 0.6) };
  }
  function squish(dt, tx, ty) {
    var k = 320,
      c = 14;
    phys.qvx += (-k * (phys.qx - tx) - c * phys.qvx) * dt;
    phys.qx = clamp(phys.qx + phys.qvx * dt, -0.25, 0.5);
    phys.qvy += (-k * (phys.qy - ty) - c * phys.qvy) * dt;
    phys.qy = clamp(phys.qy + phys.qvy * dt, -0.25, 0.5);
  }
  function draw() {
    var k = held && held.moved ? 1.02 : 1,
      q = sq();
    logo.style.left = phys.cx - phys.w / 2 + "px";
    logo.style.top = phys.cy - phys.h / 2 + "px";
    logo.style.transform =
      "scale(" + q.x * k + "," + q.y * k + ") rotate(" + phys.th + "deg)";
  }
  function endPhys() {
    cancelAnimationFrame(raf);
    phys = null;
    held = null;
    restT = 0;
    logo.classList.remove("held");
    root.classList.remove("lg");
    logo.style.transform = "";
  }
  function goHome() {
    if (phys) {
      var t = (((phys.th % 360) + 540) % 360) - 180;
      logo.style.transform = "rotate(" + t + "deg)";
      void logo.offsetWidth;
    }
    cancelAnimationFrame(raf);
    phys = null;
    held = null;
    restT = 0;
    logo.classList.remove("nt0", "held");
    logo.style.transform = "";
    clearTimeout(animT);
    animT = setTimeout(function () {
      logo.classList.add("nt0");
    }, 460);
    placeLogo();
  }

  function hitLogo(x, y) {
    var cx,
      cy,
      th = 0,
      sx = 1,
      sy = 1,
      w = logo.offsetWidth,
      h = logo.offsetHeight;
    if (phys) {
      cx = phys.cx;
      cy = phys.cy;
      th = phys.th;
      var q = sq();
      sx = q.x;
      sy = q.y;
      w = phys.w;
      h = phys.h;
    } else {
      var r = logo.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
    }
    var dx = x - cx,
      dy = y - cy,
      a = -th * RAD,
      c = Math.cos(a),
      s = Math.sin(a),
      u = (c * dx - s * dy) / sx / w + 0.5,
      v = (s * dx + c * dy) / sy / h + 0.5;
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    if (!MASK) return true;
    var px = Math.min(MASK.w - 1, (u * MASK.w) | 0),
      py = Math.min(MASK.h - 1, (v * MASK.h) | 0);
    for (var j = -1; j <= 1; j++)
      for (var i = -1; i <= 1; i++) {
        var X = px + i,
          Y = py + j;
        if (
          X >= 0 &&
          Y >= 0 &&
          X < MASK.w &&
          Y < MASK.h &&
          MASK.m[Y * MASK.w + X]
        )
          return true;
      }
    return false;
  }

  function holdStep(t) {
    if (!held || !phys) return;
    var frame = Math.min((t - holdStep.last) / 1000, 0.05) || 0.016;
    holdStep.last = t;
    var n = Math.max(1, Math.ceil(frame / 0.004)),
      dt = frame / n,
      I = (phys.w * phys.w + phys.h * phys.h) / 12,
      W = innerWidth,
      H = innerHeight,
      a0 = phys.th * RAD,
      c0 = Math.cos(a0),
      s0 = Math.sin(a0),
      E = ext(phys.hp, phys.th),
      tcx = held.px - (c0 * held.gx - s0 * held.gy),
      tcy = held.py - (s0 * held.gx + c0 * held.gy),
      tx = clamp(
        Math.max(E.l - tcx, tcx + E.r - W, 0) / (E.l + E.r || 1),
        0,
        0.45,
      ),
      ty = clamp(
        Math.max(E.t - tcy, tcy + E.b - H, 0) / (E.t + E.b || 1),
        0,
        0.45,
      );
    for (var i = 0; i < n; i++) {
      var a = phys.th * RAD,
        c = Math.cos(a),
        s = Math.sin(a),
        rx = c * held.gx - s * held.gy,
        ry = s * held.gx + c * held.gy,
        om = phys.om * RAD,
        fx = 900 * (held.px - (phys.cx + rx)) - 36 * (phys.vx - om * ry),
        fy = 900 * (held.py - (phys.cy + ry)) - 36 * (phys.vy + om * rx);
      phys.vx += fx * dt;
      phys.vy += (fy + HOLD_G) * dt;
      om += ((rx * fy - ry * fx) / I) * dt;
      om *= Math.exp(-5 * dt);
      om = clamp(om, -26, 26);
      phys.cx += phys.vx * dt;
      phys.cy += phys.vy * dt;
      phys.th += (om / RAD) * dt;
      phys.om = om / RAD;
      squish(dt, tx, ty);
      var q = sq(),
        L = E.l * q.x,
        R = E.r * q.x,
        T = E.t * q.y,
        B = E.b * q.y;
      if (L + R > W) phys.cx = (W + L - R) / 2;
      else if (phys.cx < L) {
        phys.cx = L;
        if (phys.vx < 0) phys.vx = 0;
      } else if (phys.cx > W - R) {
        phys.cx = W - R;
        if (phys.vx > 0) phys.vx = 0;
      }
      if (T + B > H) phys.cy = (H + T - B) / 2;
      else if (phys.cy < T) {
        phys.cy = T;
        if (phys.vy < 0) phys.vy = 0;
      } else if (phys.cy > H - B) {
        phys.cy = H - B;
        if (phys.vy > 0) phys.vy = 0;
      }
    }
    if (window.__logoMoved) window.__logoMoved();
    draw();
    raf = requestAnimationFrame(holdStep);
  }

  function step(t) {
    if (!phys || held) return;
    var dt = Math.min((t - step.last) / 1000, 0.05) || 0.016,
      W = innerWidth,
      H = innerHeight,
      w = phys.w,
      h = phys.h,
      I = (w * w + h * h) / 12,
      floorHit = false,
      hp = phys.hp;
    step.last = t;
    phys.age += dt;
    phys.vy += 2400 * dt;
    phys.cx += phys.vx * dt;
    phys.cy += phys.vy * dt;
    phys.th += phys.om * dt;
    phys.om *= Math.exp(-0.25 * dt);
    var walls = [
      [0, -1, H],
      [0, 1, 0],
      [1, 0, 0],
      [-1, 0, W],
    ];
    for (var k = 0; k < 4; k++) {
      var nx = walls[k][0],
        ny = walls[k][1],
        off = walls[k][2],
        a = phys.th * RAD,
        c = Math.cos(a),
        s = Math.sin(a),
        pts = [],
        bd = 1e9,
        p;
      for (p = 0; p < hp.length; p++) {
        var rx = c * hp[p][0] - s * hp[p][1],
          ry = s * hp[p][0] + c * hp[p][1],
          d = (phys.cx + rx) * nx + (phys.cy + ry) * ny + off;
        pts.push({ x: rx, y: ry, d: d });
        if (d < bd) bd = d;
      }
      if (bd < 0) {
        phys.cx -= bd * nx;
        phys.cy -= bd * ny;
        for (p = 0; p < pts.length; p++) pts[p].d -= bd;
      }
      var con = pts.filter(function (q) {
        return q.d < 1.2;
      });
      if (!con.length) continue;
      if (k === 0) floorHit = true;

      for (var it = 0; it < 4; it++)
        for (p = 0; p < con.length; p++) {
          var om = phys.om * RAD,
            rx = con[p].x,
            ry = con[p].y,
            vcx = phys.vx - om * ry,
            vcy = phys.vy + om * rx,
            vn = vcx * nx + vcy * ny;
          if (vn >= 0) continue;
          var e = it === 0 && vn < -120 ? 0.68 : 0,
            rn = rx * ny - ry * nx,
            j = (-(1 + e) * vn) / (1 + (rn * rn) / I);
          phys.vx += j * nx;
          phys.vy += j * ny;
          om += (j * rn) / I;
          vcx = phys.vx - om * ry;
          vcy = phys.vy + om * rx;
          var tx = -ny,
            ty = nx,
            vt = vcx * tx + vcy * ty,
            rt = rx * ty - ry * tx,
            jt = clamp(-vt / (1 + (rt * rt) / I), -0.45 * j, 0.45 * j);
          phys.vx += jt * tx;
          phys.vy += jt * ty;
          om += (jt * rt) / I;
          phys.om = om / RAD;
          if (it === 0 && vn < -60) {
            window.__sfx && window.__sfx("hit", -vn);
            var kick = Math.min(-vn * 0.0035, 7);
            if (nx) phys.qvx += kick;
            else phys.qvy += kick;
          }
        }
    }
    var sp = Math.hypot(phys.vx, phys.vy);
    if (floorHit && sp < 150) {
      phys.om *= Math.exp(-2.5 * dt);
      phys.vx *= Math.exp(-2 * dt);
      sp = Math.hypot(phys.vx, phys.vy);
    }
    squish(dt, 0, 0);
    draw();
    if (window.__logoMoved) window.__logoMoved();
    if (floorHit && sp < 20 && Math.abs(phys.om) < 4) {
      restT += dt;
    } else restT = 0;
    if (restT > 0.9 || phys.age > 12) {
      goHome();
      return;
    }
    raf = requestAnimationFrame(step);
  }
  function fly() {
    step.last = performance.now();
    raf = requestAnimationFrame(step);
  }

  window.addEventListener(
    "pointerdown",
    function (e) {
      if (e.target && e.target.closest && e.target.closest("#pill, #menuBtn")) return;
      if (document.querySelector("dialog[open]")) return;
      if (window.__lowfx() || mobileLogo()) {
        if (e.button <= 0 && !held && hitLogo(e.clientX, e.clientY)) {
          var tx0 = e.clientX,
            ty0 = e.clientY;
          e.preventDefault();
          e.stopPropagation();
          window.addEventListener(
            "pointerup",
            function f(u) {
              window.removeEventListener("pointerup", f, true);
              suppressLogo = true;
              setTimeout(function () {
                suppressLogo = false;
              }, 80);
              if (
                Math.hypot(u.clientX - tx0, u.clientY - ty0) < 8 &&
                __route() !== "home"
              )
                __go("home");
            },
            true,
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
      )
        return;
      var r = logo.getBoundingClientRect(),
        fresh = !phys;
      cancelAnimationFrame(raf);
      clearTimeout(animT);
      restT = 0;
      var gx = 0,
        gy = 0,
        snap = null;
      logo.style.transition = "";
      if (!phys) {
        snap = {
          cx: r.left + r.width / 2,
          cy: r.top + r.height / 2,
          w: logo.offsetWidth,
          h: logo.offsetHeight,
        };
        gx = e.clientX - snap.cx;
        gy = e.clientY - snap.cy;
      } else {
        phys.cx = r.left + r.width / 2;
        phys.cy = r.top + r.height / 2;
        phys.vx = phys.vy = phys.om = 0;
        phys.age = 0;
        var sx = e.clientX - phys.cx,
          sy = e.clientY - phys.cy,
          a = -phys.th * RAD,
          c = Math.cos(a),
          sn = Math.sin(a);
        gx = c * sx - sn * sy;
        gy = sn * sx + c * sy;
      }
      held = {
        gx: gx,
        gy: gy,
        px: e.clientX,
        py: e.clientY,
        sx: e.clientX,
        sy: e.clientY,
        moved: false,
        id: e.pointerId,
        fresh: fresh,
        unlocked: !fresh,
        snap: snap,
      };
      logo.classList.add("nt0");
      root.classList.add("lg");
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
  window.addEventListener("pointermove", function (e) {
    if (!held) {
      if (e.pointerType === "mouse")
        root.classList.toggle(
          "lh",
          !window.__lowfx() && hitLogo(e.clientX, e.clientY),
        );
      return;
    }
    if (e.pointerId !== held.id) return;
    held.px = e.clientX;
    held.py = e.clientY;
    var dx = e.clientX - held.sx,
      dy = e.clientY - held.sy,
      d = Math.hypot(dx, dy);
    if (!held.unlocked) {
      if (d < 6 && !held.moved) return;
      held.moved = true;

      if (d < UNLOCK) {
        var ang = Math.atan2(dy, dx),
          sc = d / UNLOCK;
        held.ang = ang;
        logo.style.transform =
          "translate(" +
          dx * 0.5 +
          "px," +
          dy * 0.5 +
          "px) rotate(" +
          ang +
          "rad) scale(" +
          (1 + sc * 0.22) +
          "," +
          (1 - sc * 0.1) +
          ") rotate(" +
          -ang +
          "rad)";
        return;
      }
      var sp0 = held.snap;
      phys = {
        cx: sp0.cx + dx * 0.5,
        cy: sp0.cy + dy * 0.5,
        w: sp0.w,
        h: sp0.h,
        hp: scaleHull(sp0.w, sp0.h),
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
      window.__sfx && window.__sfx("pop");
      logo.classList.add("held");
      holdStep.last = performance.now();
      raf = requestAnimationFrame(holdStep);
      return;
    }
    if (!held.moved) {
      if (d < 6) return;
      held.moved = true;
      logo.classList.add("held");
      holdStep.last = performance.now();
      raf = requestAnimationFrame(holdStep);
    }
  });
  function release(e) {
    if (!held || e.pointerId !== held.id) return;
    var h = held;
    held = null;
    cancelAnimationFrame(raf);
    logo.classList.remove("held");
    root.classList.remove("lg");
    suppressLogo = true;
    setTimeout(function () {
      suppressLogo = false;
    }, 80);
    if (h.moved && !phys) {
      var an = h.ang || 0;
      logo.style.setProperty(
        "transition",
        "transform .5s cubic-bezier(.3,1.6,.5,1)",
        "important",
      );
      logo.style.transform =
        "translate(0px,0px) rotate(" +
        an +
        "rad) scale(1,1) rotate(" +
        -an +
        "rad)";
      setTimeout(function () {
        if (!held && !phys) {
          logo.style.transition = "";
          logo.style.transform = "";
        }
      }, 540);
    } else if (h.moved) {
      window.__sfx && window.__sfx("throw", Math.hypot(phys.vx, phys.vy));
      var k = Math.min(1, 3600 / (Math.hypot(phys.vx, phys.vy) || 1));
      phys.vx *= k;
      phys.vy *= k;
      phys.om = clamp(phys.om, -1500, 1500);
      fly();
    } else if (h.fresh) {
      phys = null;
      logo.style.transform = "";
      if (__route() !== "home") __go("home");
    } else fly();
  }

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
    var r = logo.getBoundingClientRect(),
      w = logo.offsetWidth,
      h = logo.offsetHeight;
    if (!w) return null;
    return {
      virtual: true,
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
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
    var r = logo.getBoundingClientRect(),
      w = logo.offsetWidth,
      h = logo.offsetHeight;
    cancelAnimationFrame(raf);
    clearTimeout(animT);
    restT = 0;
    phys = {
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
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
    clearTimeout(animT);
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
    true,
  );

  window.addEventListener(
    "touchstart",
    function (e) {
      var t = e.touches[0];
      if (document.querySelector("dialog[open]")) return;
      if (e.target && e.target.closest && e.target.closest("#pill, #menuBtn")) return;
      if (t && e.touches.length === 1 && hitLogo(t.clientX, t.clientY))
        e.preventDefault();
    },
    { passive: false },
  );
  window.addEventListener(
    "touchmove",
    function (e) {
      if (held) e.preventDefault();
    },
    { passive: false },
  );
  var c = [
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
    ],
    s = 7;
  function r(n) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return Math.floor((s / 4294967296) * n);
  }
  var ART = window.FURREST_COVERS;
  window.FURREST_ART = ART;
  var L = window.FURREST_LOGO;
  Array.prototype.forEach.call(
    document.querySelectorAll("img[data-logo]"),
    function (i) {
      i.src = L;
    },
  );
  buildMask(L);
  show();
  if (__route() === "music") {
    var toIndex = function () { var mx = document.getElementById("music"); if (mx && __route() === "music" && window.pageYOffset < 4) window.scrollTo({ top: mx.getBoundingClientRect().top + window.pageYOffset, behavior: "instant" }); };
    toIndex();
    window.addEventListener("load", function () { toIndex(); setTimeout(toIndex, 300); });
  }
  void bub.offsetWidth;
  bub.classList.remove("nt0");
  snap();
  window.addEventListener("load", snap);
})();
