/* ============================================================
   Spotlight / Request switch: the pill that flips between the artist spotlight and the request form (drag, snap, slide).
   ============================================================ */

/* Spotlight / Request switch: same jelly bubble, drag, snap and slide as the nav pill.
   Desktop: the bar sits under the card and everything runs left/right. Phones (max-width:640px): the bar stands up on the right of the card and the screens swipe up/down. */
(function () {
  var seg = document.getElementById("seg"),
    bub = document.getElementById("segBubble"),
    sp = document.getElementById("spot"),
    rq = document.getElementById("request");
  if (!seg || !bub || !sp || !rq) return;
  var btns = Array.prototype.slice.call(seg.querySelectorAll(".segbtn")),
    panels = { spot: sp, request: rq },
    order = ["spot", "request"],
    cur = "spot",
    down = false,
    drag = false,
    suppress = false,
    sx = 0,
    bw = 0,
    pid = null,
    tok = 0,
    reduceMq =
      window.matchMedia &&
      matchMedia("(prefers-reduced-motion:reduce)").matches,
    /* instant panel switches when the user asks for reduced motion OR low-effects mode is on (checked live: it can switch on at any time) */
    lite = function () {
      return reduceMq || window.__lowfx();
    },
    mq = window.matchMedia
      ? matchMedia("(max-width:640px)")
      : { matches: false };
  /* axis helpers: one set of code, run along x on desktop and along y on phones */
  function V() {
    return mq.matches;
  }
  function pk() {
    return V() ? "top" : "left";
  }
  function sk() {
    return V() ? "height" : "width";
  }
  function oP(el) {
    return V() ? el.offsetTop : el.offsetLeft;
  }
  function oS(el) {
    return V() ? el.offsetHeight : el.offsetWidth;
  }
  function tr(px) {
    return (V() ? "translateY(" : "translateX(") + px + "px)";
  }
  function cl(e) {
    return V() ? e.clientY : e.clientX;
  }
  function ORG(o) {
    var v = V();
    return o === "start"
      ? v
        ? "50% 0%"
        : "0% 50%"
      : o === "end"
        ? v
          ? "50% 100%"
          : "100% 50%"
        : "50% 50%";
  }
  function btnOf(v) {
    return btns.filter(function (b) {
      return b.getAttribute("data-p") === v;
    })[0];
  }
  function paint(v) {
    btns.forEach(function (b) {
      var on = b.getAttribute("data-p") === v;
      b.classList.toggle("act", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  var lastSwap = 0,
    stage = seg.parentNode.querySelector(".stage"),
    sW = 1,
    GAP = 28,
    pend = null,
    lastQ = 0;
  /* the screens sit on one strip (slot i = i*step apart). settle() glides the whole strip so screen nv ends up in view; ms/curve match the switch bubble's own timing (400ms for clicks, 260ms for a drag release) so they land together */
  function rub(px) {
    return (px * 0.5) / (1 + px / 220);
  }
  function settle(nv, ms, curve) {
    var step = sW + GAP,
      my = ++tok,
      ni = order.indexOf(nv),
      ease =
        "transform " + ms + "ms " + curve + ",opacity " + ms + "ms " + curve;
    lastSwap = performance.now();
    function done() {
      if (my !== tok) return;
      if (pend === done) pend = null;
      stage.classList.remove("clip");
      order.forEach(function (k) {
        var el = panels[k];
        el.style.cssText = "";
        if (k !== nv) el.classList.add("off");
      });
    }
    pend = done;
    cur = nv;
    order.forEach(function (k, i) {
      var el = panels[k];
      if (i !== ni && el.classList.contains("off")) return;
      if (el.classList.contains("off")) {
        el.style.transition = "none";
        el.classList.remove("off");
        el.style.transform = tr(((i - lastQ) * step).toFixed(1));
        el.style.opacity = "0";
        void el.offsetWidth;
      }
      el.style.transition = ease;
      el.style.transform = tr((i - ni) * step);
      el.style.opacity = i === ni ? "1" : "0";
    });
    setTimeout(done, ms + 30);
  }
  function swap(from, to, dir) {
    var my = ++tok;
    lastSwap = performance.now();
    if (lite()) {
      from.classList.add("off");
      to.classList.remove("off");
      return;
    }
    from.style.transition = "opacity .2s ease,transform .2s ease";
    from.style.opacity = "0";
    from.style.transform = tr(-dir * 36);
    setTimeout(function () {
      if (my !== tok) return;
      from.classList.add("off");
      from.style.cssText = "";
      to.style.transition = "none";
      to.style.opacity = "0";
      to.style.transform = tr(dir * 36);
      to.classList.remove("off");
      void to.offsetWidth;
      to.style.transition = "opacity .2s ease,transform .2s ease";
      to.style.opacity = "";
      to.style.transform = "";
      setTimeout(function () {
        if (my === tok) to.style.cssText = "";
      }, 240);
    }, 200);
  }
  function setPanel(v) {
    if (v === cur) return;
    if (lite() || !stage) {
      var dir = order.indexOf(v) > order.indexOf(cur) ? 1 : -1,
        from = panels[cur];
      cur = v;
      swap(from, panels[v], dir);
      return;
    }
    if (pend) pend();
    var i0 = order.indexOf(cur),
      step,
      from = panels[cur],
      to = panels[v];
    sW = oS(from) || 1;
    step = sW + GAP;
    lastQ = i0;
    stage.classList.add("clip");
    order.forEach(function (k, i) {
      var el = panels[k];
      if (k !== cur && k !== v) return;
      el.style.transition = "none";
      el.classList.remove("off");
      el.style.transform = tr((i - i0) * step);
      el.style.opacity = k === cur ? "1" : "0";
    });
    void to.offsetWidth;
    settle(v, 400, "cubic-bezier(.65,0,.2,1)");
  }
  function place(v) {
    paint(v);
    var b = btnOf(v);
    if (b && !drag && oS(b)) {
      var vt = V();
      bub.style[pk()] = oP(b) + "px";
      bub.style[sk()] = oS(b) + "px";
      bub.style[vt ? "left" : "top"] = "";
      bub.style[vt ? "width" : "height"] = "";
    }
    kick();
  }
  function go(v) {
    setPanel(v);
    place(v);
  }
  function snap() {
    bub.classList.add("nt0");
    place(cur);
    void bub.offsetWidth;
    bub.classList.remove("nt0");
  }
  btns.forEach(function (b) {
    b.addEventListener("click", function () {
      go(b.getAttribute("data-p"));
    });
  });
  seg.addEventListener("keydown", function (e) {
    var k = e.key;
    if (
      k === "ArrowRight" ||
      k === "ArrowLeft" ||
      k === "ArrowDown" ||
      k === "ArrowUp"
    ) {
      e.preventDefault();
      go(cur === "spot" ? "request" : "spot");
      btnOf(cur).focus();
    }
  });
  function nearest() {
    var c = parseFloat(bub.style[pk()] || 0) + bw / 2,
      best = null,
      d = 1e9;
    btns.forEach(function (l) {
      var k = Math.abs(oP(l) + oS(l) / 2 - c);
      if (k < d) {
        d = k;
        best = l;
      }
    });
    return best;
  }
  seg.addEventListener("dragstart", function (e) {
    e.preventDefault();
  });
  seg.addEventListener("pointerdown", function (e) {
    /* low-effects mode: no dragging the pill, clicks only */
    if (e.button > 0 || window.__lowfx()) return;
    down = true;
    drag = false;
    sx = cl(e);
    pid = e.pointerId;
    bw = oS(bub);
  });
  seg.addEventListener("pointermove", function (e) {
    if (!down) return;
    if (!drag) {
      if (Math.abs(cl(e) - sx) < 5) return;
      drag = true;
      seg.classList.add("drag");
      bub.classList.add("nt0");
      try {
        seg.setPointerCapture(pid);
      } catch (_) {}
    }
    var r = seg.getBoundingClientRect(),
      vt = V(),
      L = vt ? r.top : r.left,
      Z = vt ? r.height : r.width,
      lo = 6,
      hi = Z - bw - 6,
      want = cl(e) - L - bw / 2,
      over = want < lo ? lo - want : want > hi ? want - hi : 0,
      s = Math.min(over / (bw * 1.1), 0.42);
    bub.style[pk()] =
      Math.max(lo, Math.min(hi, want)) +
      (want < lo ? -Math.min(over, lo) : want > hi ? Math.min(over, 6) : 0) +
      "px";
    bub.style.transition = "box-shadow .25s ease";
    if (over) {
      bTarget = s;
      bOrg = want < lo ? "start" : "end";
    } else bTarget = 0;
    kick();
    var nl = nearest();
    if (nl) {
      var v = nl.getAttribute("data-p");
      if (v !== cur) {
        paint(v);
        setPanel(v);
      }
    }
  });
  function end() {
    if (!down) return;
    down = false;
    if (!drag) return;
    drag = false;
    seg.classList.remove("drag");
    suppress = true;
    setTimeout(function () {
      suppress = false;
    }, 60);
    var t = nearest(),
      cv = "cubic-bezier(.3,.9,.25,1)";
    bTarget = 0;
    bub.style.transition = pk() + " .26s " + cv + "," + sk() + " .26s " + cv;
    setTimeout(function () {
      bub.style.transition = "";
    }, 300);
    kick();
    bub.classList.remove("nt0");
    void bub.offsetWidth;
    go(t.getAttribute("data-p"));
  }
  seg.addEventListener("pointerup", end);
  seg.addEventListener("pointercancel", end);
  seg.addEventListener(
    "click",
    function (e) {
      if (suppress) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  /* jelly bubble: stretches along its motion, squashes against the ends, wobbles back (bOrg: which end it is pinned to: 'start' | 'end' | 'mid') */
  var bV = 0,
    bR = 0,
    bX = null,
    bT = 0,
    bRaf = 0,
    bBase = 1,
    bSo = 0,
    bSv = 0,
    bTarget = 0,
    bOrg = "mid";
  /* low-effects mode: no jelly physics, the bubble just slides */
  function calm() {
    if (bRaf) cancelAnimationFrame(bRaf);
    bRaf = 0;
    bV = bSo = bSv = 0;
    bBase = 1;
    bOrg = "mid";
    bub.style.transform = "";
    bub.style.transformOrigin = "";
  }
  addEventListener("fxlow", calm);
  function kick() {
    if (window.__lowfx()) return;
    if (!bRaf) {
      bX = null;
      bT = performance.now();
      bRaf = requestAnimationFrame(loop);
    }
  }
  function loop(t) {
    if (window.__lowfx()) {
      calm();
      return;
    }
    var dt = Math.min((t - bT) / 1000, 0.05) || 0.016;
    bT = t;
    var vt = V(),
      dragging = seg.classList.contains("drag"),
      cs = getComputedStyle(bub),
      x = parseFloat(cs[vt ? "top" : "left"]) || 0,
      xr = x + (parseFloat(cs[vt ? "height" : "width"]) || 0);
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
      spd = Math.min(av / 900, 0.6) * Math.min(1, av / 220),
      sa = 1 + spd * 0.9,
      sc = 1 - spd * 0.45,
      s = Math.max(-0.2, Math.min(0.45, bSo));
    var W = (vt ? bub.offsetHeight : bub.offsetWidth) || 1,
      Hh = (vt ? bub.offsetWidth : bub.offsetHeight) || 1,
      pw = vt ? seg.clientHeight : seg.clientWidth,
      ph = vt ? seg.clientWidth : seg.clientHeight,
      L0 = x,
      cc = L0 + W / 2,
      ax = bBase * sa * (1 - s),
      ay = bBase * sc * (1 + s * 0.55);
    if (bOrg === "mid")
      ax = Math.min(ax, Math.max(1, (2 * Math.min(cc, pw - cc) - 2) / W));
    else
      ax = Math.min(
        ax,
        bOrg === "start"
          ? Math.max(1, (pw - L0 - 1) / W)
          : Math.max(1, (L0 + W - 1) / W),
      );
    ay = Math.min(ay, Math.max(1, (ph - 2) / Hh));
    bub.style.transformOrigin = ORG(bOrg);
    bub.style.transform = vt
      ? "scale(" + ay.toFixed(3) + "," + ax.toFixed(3) + ")"
      : "scale(" + ax.toFixed(3) + "," + ay.toFixed(3) + ")";
    if (
      !dragging &&
      Math.abs(bV) < 4 &&
      Math.abs(bSo) < 0.003 &&
      Math.abs(bSv) < 0.02 &&
      Math.abs(bBase - 1) < 0.002
    ) {
      bub.style.transform = "";
      bub.style.transformOrigin = "";
      bOrg = "mid";
      bSo = bSv = 0;
      bRaf = 0;
      return;
    }
    bRaf = requestAnimationFrame(loop);
  }
  var sr = 0;
  function again() {
    if (sr) return;
    sr = requestAnimationFrame(function () {
      sr = 0;
      snap();
    });
  }
  /* switching between the phone and desktop layouts: put every screen back at rest and re-seat the bubble */
  function relayout() {
    ++tok;
    pend = null;
    if (stage) stage.classList.remove("clip", "swiping");
    order.forEach(function (k) {
      var el = panels[k];
      el.style.cssText = "";
      if (k !== cur) el.classList.add("off");
      else el.classList.remove("off");
    });
    bub.style.cssText = "";
    again();
  }
  if (mq.addEventListener) mq.addEventListener("change", relayout);
  else if (mq.addListener) mq.addListener(relayout);
  addEventListener("resize", again);
  addEventListener("hashchange", function () {
    setTimeout(again, 60);
    setTimeout(again, 400);
  });
  if (window.ResizeObserver) new ResizeObserver(again).observe(seg);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(again);
  /* drag (or swipe) the panel itself to swap: left/right on desktop, up/down on phones. The whole strip follows the finger, the bubble glides in step, and past either end (even after crossing into the other screen) it rubber-bands and the bubble squashes against that end */
  if (stage) {
    var sd = false,
      sdrag = false,
      sx0 = 0,
      sy0 = 0,
      sdx = 0,
      spid = null,
      sT0 = 0,
      sclick = false,
      i0 = 0;
    stage.addEventListener("dragstart", function (e) {
      e.preventDefault();
    });
    stage.addEventListener("pointerdown", function (e) {
      /* low-effects mode: no swiping the panel */
      if (
        e.button > 0 ||
        window.__lowfx() ||
        e.target.closest("input,textarea,select") ||
        performance.now() - lastSwap < 460
      )
        return;
      sd = true;
      sdrag = false;
      sx0 = e.clientX;
      sy0 = e.clientY;
      sdx = 0;
      spid = e.pointerId;
      sT0 = performance.now();
    });
    stage.addEventListener("pointermove", function (e) {
      if (!sd) return;
      var vt = V(),
        dx = vt ? e.clientY - sy0 : e.clientX - sx0,
        dy = vt ? e.clientX - sx0 : e.clientY - sy0;
      if (!sdrag) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) {
          if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) sd = false;
          return;
        }
        sdrag = true;
        ++tok;
        sW = oS(panels[cur]) || 1;
        i0 = order.indexOf(cur);
        stage.classList.add("swiping", "clip");
        try {
          stage.setPointerCapture(spid);
        } catch (_) {}
        try {
          getSelection().removeAllRanges();
        } catch (_) {}
        seg.classList.add("drag");
        bub.classList.add("nt0");
        bub.style.transition = "box-shadow .25s ease";
      }
      var n = order.length,
        hi = n - 1,
        step = sW + GAP,
        q,
        qe,
        ex = 0;
      sdx = dx;
      q = i0 - dx / step;
      if (q < 0) {
        ex = -q;
        qe = -rub(ex * step) / step;
      } else if (q > hi) {
        ex = q - hi;
        qe = hi + rub(ex * step) / step;
      } else qe = q;
      lastQ = qe;
      order.forEach(function (k, i) {
        var el = panels[k],
          d = i - qe,
          ad = Math.abs(d);
        if (ad >= 1) {
          if (!el.classList.contains("off")) {
            el.classList.add("off");
            el.style.cssText = "";
          }
          return;
        }
        el.classList.remove("off");
        el.style.transition = "none";
        el.style.transform = tr((d * step).toFixed(1));
        el.style.opacity = String(Math.pow(1 - ad, 0.8));
      });
      var qc = Math.max(0, Math.min(hi, qe)),
        lo = Math.floor(qc),
        up = Math.min(hi, lo + 1),
        t = qc - lo,
        A = btnOf(order[lo]),
        B = btnOf(order[up]),
        l = oP(A) + (oP(B) - oP(A)) * t,
        w = oS(A) + (oS(B) - oS(A)) * t;
      bub.style[pk()] = l + "px";
      bub.style[sk()] = w + "px";
      bTarget = ex ? (0.42 * (ex * step)) / (ex * step + 220) : 0;
      /* same curve as rub(): the screen and the squish both reach their max together */ bOrg =
        ex ? (q < 0 ? "start" : "end") : "mid";
      paint(order[Math.round(qc)]);
      kick();
    });
    function sEnd() {
      if (!sd) return;
      sd = false;
      if (!sdrag) return;
      sdrag = false;
      sclick = true;
      setTimeout(function () {
        sclick = false;
      }, 60);
      var n = order.length,
        step = sW + GAP,
        dt = Math.max(1, performance.now() - sT0),
        fast = Math.abs(sdx) / dt > 0.5 && Math.abs(sdx) > 30,
        cv = "cubic-bezier(.3,.9,.25,1)",
        commit = Math.abs(sdx) > 70 || fast,
        tgt = commit
          ? Math.max(
              0,
              Math.min(
                n - 1,
                i0 +
                  (sdx < 0 ? 1 : -1) *
                    Math.max(1, Math.round(Math.abs(sdx) / step)),
              ),
            )
          : i0,
        nv = order[tgt];
      lastSwap = performance.now();
      stage.classList.remove("swiping");
      seg.classList.remove("drag");
      bTarget = 0;
      bub.style.transition = pk() + " .26s " + cv + "," + sk() + " .26s " + cv;
      setTimeout(function () {
        bub.style.transition = "";
      }, 300);
      bub.classList.remove("nt0");
      void bub.offsetWidth;
      if (lite()) {
        ++tok;
        cur = nv;
        order.forEach(function (k) {
          var el = panels[k];
          el.style.cssText = "";
          if (k !== nv) el.classList.add("off");
          else el.classList.remove("off");
        });
        stage.classList.remove("clip");
        place(nv);
        return;
      }
      settle(nv, 260, cv);
      place(nv);
    }
    stage.addEventListener("pointerup", sEnd);
    stage.addEventListener("pointercancel", sEnd);
    stage.addEventListener(
      "click",
      function (e) {
        if (sclick) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true,
    );
  }
  addEventListener("load", again);
  setTimeout(again, 200);
  snap();
})();
