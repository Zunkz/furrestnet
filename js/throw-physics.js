/* ============================================================
   Throw physics: drag a rule card or social icon far enough and it breaks free, bounces off the screen edges, then settles back.
   ============================================================ */

/* drag a rule card or a social icon far enough and it breaks free: it can be thrown, bounces off the screen edges, then settles back home */
(function () {
  var RAD = Math.PI / 180,
    HOLD_G = 2400 /* gravity while held: same pull as when flying, so the card hangs from the grab point */,
    UNLOCK = 170,
    bodies = [],
    raf = 0,
    last = 0,
    drag = null,
    root = document.documentElement,
    targets = [];
  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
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
  function sq(P) {
    return {
      x: (1 - P.qx) * (1 + P.qy * 0.6),
      y: (1 - P.qy) * (1 + P.qx * 0.6),
    };
  }
  function squish(P, dt, tx, ty) {
    var k = 320,
      c = 14;
    P.qvx += (-k * (P.qx - tx) - c * P.qvx) * dt;
    P.qx = clamp(P.qx + P.qvx * dt, -0.25, 0.5);
    P.qvy += (-k * (P.qy - ty) - c * P.qvy) * dt;
    P.qy = clamp(P.qy + P.qvy * dt, -0.25, 0.5);
  }
  function draw(P) {
    if (P.kt != null && P.k !== P.kt) {
      P.k += (P.kt - P.k) * 0.22;
      if (Math.abs(P.kt - P.k) < 0.003) P.k = P.kt;
    }
    var q = sq(P),
      k = (P.held && P.held.moved ? 1.05 : 1) * (P.k || 1),
      sx = q.x * k,
      sy = q.y * k,
      ox = 0,
      oy = 0,
      h = P.held;
    /* the squash is anchored at the grab point: that spot stays under the mouse while the rest of the card squashes around it */
    if (h && h.gx != null) {
      var a = P.th * RAD,
        c = Math.cos(a),
        s = Math.sin(a),
        rx = c * h.gx - s * h.gy,
        ry = s * h.gx + c * h.gy;
      ox = rx * (1 - sx);
      oy = ry * (1 - sy);
    }
    P.el.style.transform =
      "translate(" +
      (P.cx - P.hx + ox) +
      "px," +
      (P.cy - P.hy + oy) +
      "px) scale(" +
      sx +
      "," +
      sy +
      ") rotate(" +
      P.th +
      "deg)";
  }
  function view(P) {
    return P.el.closest(".view");
  }
  function noNav(el) {
    if (el.hasAttribute("href")) {
      el._href = el.getAttribute("href");
      el.removeAttribute("href");
    }
  }
  function reNav(el) {
    if (el._href != null) {
      el.setAttribute("href", el._href);
      el._href = null;
    }
  }
  function hold(P, frame) {
    var h = P.held,
      n = Math.max(1, Math.ceil(frame / 0.004)),
      dt = frame / n,
      I = (P.w * P.w + P.h * P.h) / 12,
      W = innerWidth,
      H = innerHeight,
      a0 = P.th * RAD,
      c0 = Math.cos(a0),
      s0 = Math.sin(a0),
      E = ext(P.hp, P.th),
      tcx = h.px - (c0 * h.gx - s0 * h.gy),
      tcy = h.py - (s0 * h.gx + c0 * h.gy),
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
      var a = P.th * RAD,
        c = Math.cos(a),
        s = Math.sin(a),
        rx = c * h.gx - s * h.gy,
        ry = s * h.gx + c * h.gy,
        om = P.om * RAD,
        fx = 900 * (h.px - (P.cx + rx)) - 36 * (P.vx - om * ry),
        fy = 900 * (h.py - (P.cy + ry)) - 36 * (P.vy + om * rx);
      P.vx += fx * dt;
      P.vy += (fy + HOLD_G) * dt;
      om += ((rx * fy - ry * fx) / I) * dt;
      om *= Math.exp(-5 * dt); /* swing settles quickly while held */
      om = clamp(om, -26, 26);
      P.cx += P.vx * dt;
      P.cy += P.vy * dt;
      P.th += (om / RAD) * dt;
      P.om = om / RAD;
      squish(P, dt, tx, ty);
      var q = sq(P),
        ax = rx * (1 - q.x),
        ay = ry * (1 - q.y),
        L = E.l * q.x - ax,
        R = E.r * q.x + ax,
        T = E.t * q.y - ay,
        B = E.b * q.y + ay;
      if (L + R > W) P.cx = (W + L - R) / 2;
      else if (P.cx < L) {
        P.cx = L;
        if (P.vx < 0) P.vx = 0;
      } else if (P.cx > W - R) {
        P.cx = W - R;
        if (P.vx > 0) P.vx = 0;
      }
      if (T + B > H) P.cy = (H + T - B) / 2;
      else if (P.cy < T) {
        P.cy = T;
        if (P.vy < 0) P.vy = 0;
      } else if (P.cy > H - B) {
        P.cy = H - B;
        if (P.vy > 0) P.vy = 0;
      }
    }
    draw(P);
  }
  function fly(P, dt) {
    var W = innerWidth,
      H = innerHeight,
      I = (P.w * P.w + P.h * P.h) / 12,
      floorHit = false,
      hp = P.hp;
    P.age += dt;
    P.vy += 2400 * dt;
    P.cx += P.vx * dt;
    P.cy += P.vy * dt;
    P.th += P.om * dt;
    P.om *= Math.exp(-0.25 * dt);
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
        a = P.th * RAD,
        c = Math.cos(a),
        s = Math.sin(a),
        pts = [],
        bd = 1e9,
        p;
      for (p = 0; p < hp.length; p++) {
        var rx = c * hp[p][0] - s * hp[p][1],
          ry = s * hp[p][0] + c * hp[p][1],
          d = (P.cx + rx) * nx + (P.cy + ry) * ny + off;
        pts.push({ x: rx, y: ry, d: d });
        if (d < bd) bd = d;
      }
      if (bd < 0) {
        P.cx -= bd * nx;
        P.cy -= bd * ny;
        for (p = 0; p < pts.length; p++) pts[p].d -= bd;
      }
      var con = pts.filter(function (q) {
        return q.d < 1.2;
      });
      if (!con.length) continue;
      if (k === 0) floorHit = true;
      for (var it = 0; it < 4; it++)
        for (p = 0; p < con.length; p++) {
          var om = P.om * RAD,
            rx = con[p].x,
            ry = con[p].y,
            vcx = P.vx - om * ry,
            vcy = P.vy + om * rx,
            vn = vcx * nx + vcy * ny;
          if (vn >= 0) continue;
          var e = it === 0 && vn < -120 ? 0.68 : 0,
            rn = rx * ny - ry * nx,
            j = (-(1 + e) * vn) / (1 + (rn * rn) / I);
          P.vx += j * nx;
          P.vy += j * ny;
          om += (j * rn) / I;
          vcx = P.vx - om * ry;
          vcy = P.vy + om * rx;
          var tx = -ny,
            ty = nx,
            vt = vcx * tx + vcy * ty,
            rt = rx * ty - ry * tx,
            jt = clamp(-vt / (1 + (rt * rt) / I), -0.45 * j, 0.45 * j);
          P.vx += jt * tx;
          P.vy += jt * ty;
          om += (jt * rt) / I;
          P.om = om / RAD;
          if (it === 0 && vn < -60) {
            window.__sfx && window.__sfx("hit", -vn);
            var kick = Math.min(-vn * 0.0035, 7);
            if (nx) P.qvx += kick;
            else P.qvy += kick;
          }
        }
    }
    var sp = Math.hypot(P.vx, P.vy);
    if (floorHit && sp < 150) {
      P.om *= Math.exp(-2.5 * dt);
      P.vx *= Math.exp(-2 * dt);
      sp = Math.hypot(P.vx, P.vy);
    } else if (sp < 90) {
      P.om *= Math.exp(-5 * dt);
      P.vx *= Math.exp(-3 * dt);
    }
    squish(P, dt, 0, 0);
    draw(P);
    if (
      (floorHit || P.kt != null) &&
      sp < (P.kt != null ? 70 : 20) &&
      Math.abs(P.om) < (P.kt != null ? 8 : 4)
    )
      P.restT += dt;
    else P.restT = 0;
    return P.restT > 0.9 || P.age > 12;
  }
  function fadeClone(el) {
    var m = el.parentNode;
    if (
      !m ||
      !el.animate ||
      matchMedia("(prefers-reduced-motion:reduce)").matches
    )
      return;
    var c = el.cloneNode(true),
      z = el.style.zIndex || 2;
    c.className = "mtile mclone tlift";
    c.style.cssText =
      "position:absolute;margin:0;left:" +
      el.style.left +
      ";top:" +
      el.style.top +
      ";width:" +
      el.style.width +
      ";height:" +
      el.style.height +
      ";z-index:" +
      z;
    m.appendChild(c);
    var a = c.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 420,
      easing: "ease-out",
    });
    a.onfinish = function () {
      c.remove();
    };
  }
  function cleanup(P, quiet) {
    var el = P.el;
    el.classList.remove("tnov", "tdrag", "tdret");
    el.style.removeProperty("--tp");
    el.style.removeProperty("--tq");
    el.style.removeProperty("--ta");
    el.style.removeProperty("--tc");
    if (P.tile) {
      var was = P.lifted;
      P.lifted = 0;
      if (was && !quiet) fadeClone(el);
      el.classList.remove("tlift");
    }
    el.style.zIndex = "";
    el.style.transition = "";
    el.style.transform = "";
    el.style.transformOrigin = "";
    el.classList.remove("thr-free");
    P.free = false;
    P.ret = false;
    P.held = null;
    P.k = 1;
    P.kt = null;
    var v = view(P);
    if (
      v &&
      !bodies.some(function (b) {
        return view(b) === v;
      })
    )
      v.classList.remove("thr");
  }
  function goHome(P) {
    var i = bodies.indexOf(P);
    if (i > -1) bodies.splice(i, 1);
    var el = P.el,
      t = (((P.th % 360) + 540) % 360) - 180;
    P.ret = true;
    var lf = P.liftT ? Math.min(1, (performance.now() - P.liftT) / 1800) : 1;
    if (
      P.tile &&
      el.classList.contains("tlift") &&
      lf < 1 &&
      !el.classList.contains("tnov")
    ) {
      var sm = lf * lf * (3 - 2 * lf),
        bd = Math.round(90 + 330 * lf);
      P.lifted = 0;
      el.style.zIndex = "1";
      el.style.setProperty("--t0", ((P.ta || 0.78) * (1 - sm)).toFixed(3));
      el.style.setProperty("--td", bd + "ms");
      el.classList.add("tback");
      setTimeout(function () {
        el.classList.remove("tlift", "tback");
        el.style.zIndex = "";
        el.style.removeProperty("--t0");
        el.style.removeProperty("--td");
        el.style.removeProperty("--ta");
        el.style.removeProperty("--tc");
      }, bd);
    } else if (P.tile) {
      P.lifted = 0;
      el.classList.remove("tlift");
      el.style.zIndex = "";
    }
    el.style.transition = "none";
    el.style.transform =
      "translate(" +
      (P.cx - P.hx) +
      "px," +
      (P.cy - P.hy) +
      "px) rotate(" +
      t +
      "deg) scale(" +
      (P.k || 1) +
      ")";
    void el.offsetWidth;
    el.style.transition = "transform .55s cubic-bezier(.3,1.25,.5,1)";
    el.style.transform = "translate(0px,0px) rotate(0deg) scale(1)";
    setTimeout(function () {
      if (P.ret) cleanup(P);
    }, 580);
  }
  /* body-vs-body: convex SAT on the same hulls used for the walls (circles for icons, boxes for rule cards), then an impulse with spin + friction. A held body acts as immovable. */
  function wpoly(P) {
    var a = P.th * RAD,
      c = Math.cos(a),
      s = Math.sin(a);
    return P.hp.map(function (p) {
      return [P.cx + c * p[0] - s * p[1], P.cy + s * p[0] + c * p[1]];
    });
  }
  function axesOf(poly, out) {
    for (var i = 0; i < poly.length; i++) {
      var j = (i + 1) % poly.length,
        ex = poly[j][0] - poly[i][0],
        ey = poly[j][1] - poly[i][1],
        l = Math.hypot(ex, ey) || 1;
      out.push([ey / l, -ex / l]);
    }
  }
  function proj(poly, n) {
    var mn = 1e9,
      mx = -1e9;
    for (var i = 0; i < poly.length; i++) {
      var d = poly[i][0] * n[0] + poly[i][1] * n[1];
      if (d < mn) mn = d;
      if (d > mx) mx = d;
    }
    return [mn, mx];
  }
  function sat(A, B) {
    var pa = wpoly(A),
      pb = wpoly(B),
      ax = [],
      i,
      best = 1e9,
      bn = null;
    axesOf(pa, ax);
    axesOf(pb, ax);
    for (i = 0; i < ax.length; i++) {
      var n = ax[i],
        ra = proj(pa, n),
        rb = proj(pb, n),
        ov = Math.min(ra[1] - rb[0], rb[1] - ra[0]);
      if (ov <= 0) return null;
      if (ov < best) {
        best = ov;
        bn = n;
      }
    }
    if (bn[0] * (B.cx - A.cx) + bn[1] * (B.cy - A.cy) < 0)
      bn = [-bn[0], -bn[1]];
    var ba = null,
      bb = null,
      da = -1e9,
      db = 1e9;
    for (i = 0; i < pa.length; i++) {
      var d = pa[i][0] * bn[0] + pa[i][1] * bn[1];
      if (d > da) {
        da = d;
        ba = pa[i];
      }
    }
    for (i = 0; i < pb.length; i++) {
      var e = pb[i][0] * bn[0] + pb[i][1] * bn[1];
      if (e < db) {
        db = e;
        bb = pb[i];
      }
    }
    return { n: bn, d: best, x: (ba[0] + bb[0]) / 2, y: (ba[1] + bb[1]) / 2 };
  }
  function invM(P) {
    return P.held ? 0 : 1 / (P.w * P.h);
  }
  function invI(P) {
    return P.held ? 0 : 12 / ((P.w * P.w + P.h * P.h) * P.w * P.h);
  }
  function hit(A, B) {
    var dx = B.cx - A.cx,
      dy = B.cy - A.cy;
    if (Math.hypot(dx, dy) > (Math.hypot(A.w, A.h) + Math.hypot(B.w, B.h)) / 2)
      return;
    var m = sat(A, B);
    if (!m) return;
    var mA = invM(A),
      mB = invM(B),
      iA = invI(A),
      iB = invI(B),
      tot = mA + mB;
    if (!tot) return;
    var n = m.n,
      corr = (Math.max(m.d - 1, 0) * 0.6) / tot;
    A.cx -= n[0] * corr * mA;
    A.cy -= n[1] * corr * mA;
    B.cx += n[0] * corr * mB;
    B.cy += n[1] * corr * mB;
    var rax = m.x - A.cx,
      ray = m.y - A.cy,
      rbx = m.x - B.cx,
      rby = m.y - B.cy,
      oA = A.om * RAD,
      oB = B.om * RAD,
      vx = B.vx - oB * rby - (A.vx - oA * ray),
      vy = B.vy + oB * rbx - (A.vy + oA * rax),
      vn = vx * n[0] + vy * n[1];
    if (vn >= 0) return;
    var e = vn < -150 ? 0.55 : 0,
      rnA = rax * n[1] - ray * n[0],
      rnB = rbx * n[1] - rby * n[0],
      j = (-(1 + e) * vn) / (tot + rnA * rnA * iA + rnB * rnB * iB);
    A.vx -= j * n[0] * mA;
    A.vy -= j * n[1] * mA;
    oA -= j * rnA * iA;
    B.vx += j * n[0] * mB;
    B.vy += j * n[1] * mB;
    oB += j * rnB * iB;
    vx = B.vx - oB * rby - (A.vx - oA * ray);
    vy = B.vy + oB * rbx - (A.vy + oA * rax);
    var tx = -n[1],
      ty = n[0],
      vt = vx * tx + vy * ty,
      rtA = rax * ty - ray * tx,
      rtB = rbx * ty - rby * tx,
      jt = clamp(
        -vt / (tot + rtA * rtA * iA + rtB * rtB * iB),
        -0.35 * j,
        0.35 * j,
      );
    A.vx -= jt * tx * mA;
    A.vy -= jt * ty * mA;
    oA -= jt * rtA * iA;
    B.vx += jt * tx * mB;
    B.vy += jt * ty * mB;
    oB += jt * rtB * iB;
    A.om = clamp(oA / RAD, -1500, 1500);
    B.om = clamp(oB / RAD, -1500, 1500);
    if (e > 0) {
      var kk = Math.min(-vn * 0.003, 6);
      if (!A.held) {
        A.qvx += kk * Math.abs(n[0]);
        A.qvy += kk * Math.abs(n[1]);
      }
      if (!B.held) {
        B.qvx += kk * Math.abs(n[0]);
        B.qvy += kk * Math.abs(n[1]);
      }
    }
  }
  /* anything that is moving wakes whatever it touches that is still resting at home, so everything can knock into everything */
  function circ(r) {
    var a = [],
      i;
    for (i = 0; i < 32; i++)
      a.push([
        r * Math.cos((i * Math.PI) / 16),
        r * Math.sin((i * Math.PI) / 16),
      ]);
    return a;
  }
  function virt(el) {
    var ic = el.querySelector(".sico"),
      img = ic || el,
      w = img.offsetWidth,
      h = img.offsetHeight;
    if (!w || !h) return null;
    var r = img.getBoundingClientRect();
    return {
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
      w: w,
      h: h,
      hp: ic
        ? circ(Math.max(w, h) / 2)
        : [
            [-w / 2, -h / 2],
            [w / 2, -h / 2],
            [w / 2, h / 2],
            [-w / 2, h / 2],
          ],
      th: 0,
      om: 0,
      vx: 0,
      vy: 0,
      qx: 0,
      qy: 0,
      qvx: 0,
      qvy: 0,
      held: null,
    };
  }
  function restingOk(el) {
    var p = el._p,
      t = el.style.transform;
    if (p && (p.free || p.ret)) return false;
    if (drag && drag.P && drag.P.el === el) return false;
    if (t && t !== "none") return false;
    return !!el.closest(".view.on");
  }
  function wake(el) {
    var P = (el._p = measure(el));
    P.free = true;
    P.cx = P.hx;
    P.cy = P.hy;
    P.vx = P.vy = P.om = P.th = P.age = P.restT = 0;
    P.qx = P.qy = P.qvx = P.qvy = 0;
    P.held = null;
    el.style.transformOrigin = P.ox + "px " + P.oy + "px";
    el.classList.add("thr-free");
    var v = view(P);
    if (v) v.classList.add("thr");
    bodies.push(P);
    run();
    return P;
  }
  function wakeHits(A) {
    for (var t = 0; t < targets.length; t++) {
      var el = targets[t];
      if (el === A.el || !restingOk(el)) continue;
      var V = virt(el);
      if (!V) continue;
      if (
        Math.hypot(V.cx - A.cx, V.cy - A.cy) >
          (Math.hypot(V.w, V.h) + Math.hypot(A.w, A.h)) / 2 ||
        !sat(A, V)
      )
        continue;
      hit(A, wake(el));
    }
  }
  /* rules and zero-tolerance chips sit on the page until something that is falling or flying (never something being held) touches them: that knocks them loose and they fall too */
  function wakeChips(A) {
    if (A.held) return;
    var va = view(A);
    for (var t = 0; t < targets.length; t++) {
      var el = targets[t];
      if (
        el === A.el ||
        !(el.classList.contains("nt") || el.classList.contains("rule")) ||
        !restingOk(el) ||
        el.closest(".view") !== va
      )
        continue;
      var V = virt(el);
      if (!V) continue;
      V.hp = rr(V.w, V.h, radiusOf(el, V.w, V.h));
      if (
        Math.hypot(V.cx - A.cx, V.cy - A.cy) >
          (Math.hypot(V.w, V.h) + Math.hypot(A.w, A.h)) / 2 ||
        !sat(A, V)
      )
        continue;
      hit(A, wake(el));
    }
  }
  function logoHits() {
    var f = window.__logoBody;
    if (!f) return;
    for (var i = 0; i < bodies.length; i++) {
      var L = f();
      if (!L) return;
      if (L.virtual) {
        if (
          Math.hypot(L.cx - bodies[i].cx, L.cy - bodies[i].cy) >
            (Math.hypot(L.w, L.h) + Math.hypot(bodies[i].w, bodies[i].h)) / 2 ||
          !sat(bodies[i], L)
        )
          continue;
      }
      hit(bodies[i], L);
    }
  }
  /* solid scenery for the small nav logo: every line of text, buttons/fields/badges, the nav pill, and any object still resting at home. Immovable, and it never wakes anything. */
  /* landing on scenery: every point of the logo that touches pushes back (like the screen edges do), so it can lie flat instead of spinning on one corner */
  function pin(poly, x, y, tol) {
    var cx = 0,
      cy = 0,
      i,
      n = poly.length;
    for (i = 0; i < n; i++) {
      cx += poly[i][0];
      cy += poly[i][1];
    }
    cx /= n;
    cy /= n;
    for (i = 0; i < n; i++) {
      var j = (i + 1) % n,
        ex = poly[j][0] - poly[i][0],
        ey = poly[j][1] - poly[i][1],
        l = Math.hypot(ex, ey) || 1,
        nx = ey / l,
        ny = -ex / l;
      if (nx * (poly[i][0] - cx) + ny * (poly[i][1] - cy) < 0) {
        nx = -nx;
        ny = -ny;
      }
      if (nx * (x - poly[i][0]) + ny * (y - poly[i][1]) > tol) return false;
    }
    return true;
  }
  function hitStatic(A, S) {
    if (
      Math.hypot(S.cx - A.cx, S.cy - A.cy) >
      (Math.hypot(A.w, A.h) + Math.hypot(S.w, S.h)) / 2
    )
      return;
    var m = sat(A, S);
    if (!m) return;
    var n0 = m.n[0],
      n1 = m.n[1],
      mA = invM(A) || 1 / (A.w * A.h),
      iA = invI(A) || 12 / ((A.w * A.w + A.h * A.h) * A.w * A.h);
    var corr = Math.max(m.d - 0.5, 0) * 0.9;
    A.cx -= n0 * corr;
    A.cy -= n1 * corr;
    var pa = wpoly(A),
      sp = wpoly(S),
      pts = [],
      i,
      it;
    for (i = 0; i < pa.length; i++)
      if (pin(sp, pa[i][0], pa[i][1], 2)) pts.push(pa[i]);
    if (!pts.length) pts.push([m.x, m.y]);
    for (it = 0; it < 4; it++)
      for (i = 0; i < pts.length; i++) {
        var rx = pts[i][0] - A.cx,
          ry = pts[i][1] - A.cy,
          oA = A.om * RAD,
          vcx = A.vx - oA * ry,
          vcy = A.vy + oA * rx,
          vn = -(vcx * n0 + vcy * n1);
        if (vn >= 0) continue;
        var e = it === 0 && vn < -150 ? 0.55 : 0,
          rn = rx * n1 - ry * n0,
          j = (-(1 + e) * vn) / (mA + rn * rn * iA);
        A.vx -= j * n0 * mA;
        A.vy -= j * n1 * mA;
        oA -= j * rn * iA;
        vcx = A.vx - oA * ry;
        vcy = A.vy + oA * rx;
        var tx = -n1,
          ty = n0,
          vt = -(vcx * tx + vcy * ty),
          rt = rx * ty - ry * tx,
          jt = clamp(-vt / (mA + rt * rt * iA), -0.45 * j, 0.45 * j);
        A.vx -= jt * tx * mA;
        A.vy -= jt * ty * mA;
        oA -= jt * rt * iA;
        A.om = clamp(oA / RAD, -1500, 1500);
        if (it === 0 && vn < -60) {
          var kk = Math.min(-vn * 0.003, 6);
          A.qvx += kk * Math.abs(n0);
          A.qvy += kk * Math.abs(n1);
        }
      }
    if (n1 > 0.6 && Math.hypot(A.vx, A.vy) < 150) {
      A.om *= 0.9;
      A.vx *= 0.985;
    }
  }
  function rr(w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    if (r < 1)
      return [
        [-w / 2, -h / 2],
        [w / 2, -h / 2],
        [w / 2, h / 2],
        [-w / 2, h / 2],
      ];
    var a = [],
      cs = [
        [w / 2 - r, -h / 2 + r, -90],
        [w / 2 - r, h / 2 - r, 0],
        [-w / 2 + r, h / 2 - r, 90],
        [-w / 2 + r, -h / 2 + r, 180],
      ],
      i,
      k;
    for (i = 0; i < 4; i++)
      for (k = 0; k <= 6; k++) {
        var t = (cs[i][2] + k * 15) * RAD;
        a.push([cs[i][0] + r * Math.cos(t), cs[i][1] + r * Math.sin(t)]);
      }
    return a;
  }
  function radiusOf(el, w, h) {
    var s = getComputedStyle(el).borderTopLeftRadius || "0",
      v = parseFloat(s) || 0;
    if (s.indexOf("%") > -1) v = (v / 100) * Math.min(w, h);
    return v;
  }
  function sbody(r, rad) {
    var w = r.width,
      h = r.height;
    return {
      cx: r.left + w / 2,
      cy: r.top + h / 2,
      w: w,
      h: h,
      hp: rr(w, h, rad || 0),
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
  }
  function obstacles() {
    var out = [],
      i,
      j,
      els,
      rg = document.createRange(),
      skip = ".rule,.chips,#socials,.mosaic,.veil,#logo,.form";
    els = document.querySelectorAll(
      ".view.on h1,.view.on h2,.view.on h3,.view.on h4,.view.on p,.view.on li,.view.on label,.view.on summary,.view.on small,.view.on figcaption,#pill .navlink",
    );
    for (i = 0; i < els.length; i++) {
      if (els[i].parentElement.closest(skip)) continue;
      rg.selectNodeContents(els[i]);
      var rs = rg.getClientRects();
      for (j = 0; j < rs.length; j++)
        if (rs[j].width > 2 && rs[j].height > 2)
          out.push(sbody(rs[j], Math.min(rs[j].height / 2, 12)));
    }
    els = document.querySelectorAll(
      ".view.on .form,.view.on .btn,.view.on .badge,.view.on .field,.view.on .nt,.view.on .sub,#pill",
    );
    for (i = 0; i < els.length; i++) {
      if (els[i].parentElement.closest(skip)) continue;
      var r = els[i].getBoundingClientRect();
      if (r.width > 2 && r.height > 2)
        out.push(sbody(r, radiusOf(els[i], r.width, r.height)));
    }
    for (i = 0; i < targets.length; i++) {
      if (!restingOk(targets[i])) continue;
      var V = virt(targets[i]);
      if (V) {
        V.held = true;
        if (!targets[i].querySelector(".sico"))
          V.hp = rr(V.w, V.h, radiusOf(targets[i], V.w, V.h));
        out.push(V);
      }
    }
    return out;
  }
  function collideAll() {
    var L = window.__logoBody && window.__logoBody();
    if (L && L.virtual) L = null;
    if (!bodies.length && !L) return;
    var S = L && L.mode === "nav" ? obstacles() : null;
    for (var it = 0; it < 2; it++) {
      for (var w = 0; w < bodies.length; w++) wakeChips(bodies[w]);
      for (var i = 0; i < bodies.length; i++)
        for (var k = i + 1; k < bodies.length; k++) {
          if (
            view(bodies[i]) !== view(bodies[k]) ||
            (bodies[i].vort && bodies[k].vort)
          )
            continue;
          hit(bodies[i], bodies[k]);
        }
      logoHits();
      if (L && L.mode === "hero") wakeHits(L);
      if (S) for (var q = 0; q < S.length; q++) hitStatic(L, S[q]);
    }
    bodies.forEach(draw);
    if (window.__logoDraw) window.__logoDraw();
  }
  window.__logoMoved = function () {
    if (!raf) {
      collideAll();
      if (bodies.length) run();
    }
  };
  function tick(t) {
    var frame = Math.min((t - last) / 1000, 0.05) || 0.016;
    last = t;
    for (var i = bodies.length - 1; i >= 0; i--) {
      var P = bodies[i];
      if (P.held) {
        hold(P, frame);
      } else if (fly(P, Math.min(frame, 0.033))) goHome(P);
    }
    collideAll();
    raf = bodies.length ? requestAnimationFrame(tick) : 0;
  }
  function run() {
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  }
  function measure(el) {
    var img = el.querySelector(".sico") || el,
      w = img.offsetWidth,
      h = img.offsetHeight,
      ox = img === el ? w / 2 : img.offsetLeft + w / 2,
      oy = img === el ? h / 2 : img.offsetTop + h / 2;
    el.style.transition = "none";
    el.style.transform = "none";
    var r = el.getBoundingClientRect();
    return {
      el: el,
      w: w,
      h: h,
      hx: r.left + ox,
      hy: r.top + oy,
      ox: ox,
      oy: oy,
      hp: el.querySelector(".sico")
        ? (function (r) {
            var a = [],
              i;
            for (i = 0; i < 32; i++)
              a.push([
                r * Math.cos((i * Math.PI) / 16),
                r * Math.sin((i * Math.PI) / 16),
              ]);
            return a;
          })(Math.max(w, h) / 2)
        : el.classList.contains("nt") || el.classList.contains("rule")
          ? rr(w, h, radiusOf(el, w, h))
          : [
              [-w / 2, -h / 2],
              [w / 2, -h / 2],
              [w / 2, h / 2],
              [-w / 2, h / 2],
            ],
      free: false,
      ret: false,
      cx: 0,
      cy: 0,
      vx: 0,
      vy: 0,
      th: 0,
      om: 0,
      age: 0,
      restT: 0,
      qx: 0,
      qy: 0,
      qvx: 0,
      qvy: 0,
      held: null,
      sup: false,
    };
  }
  function down(e) {
    var el = e.currentTarget;
    if (window.__lowfx() || e.button > 0 || drag) return;
    el.style.zIndex = window.__zTop = (window.__zTop || 1) + 1;
    var P = el._p;
    if (P && P.ret) return;
    if (P && P.free) {
      var r = el.getBoundingClientRect();
      P.vx = P.vy = P.om = 0;
      P.age = 0;
      P.restT = 0;
      var sx = e.clientX - P.cx,
        sy = e.clientY - P.cy,
        a = -P.th * RAD,
        c = Math.cos(a),
        s = Math.sin(a);
      P.held = {
        gx: c * sx - s * sy,
        gy: s * sx + c * sy,
        px: e.clientX,
        py: e.clientY,
        sx: e.clientX,
        sy: e.clientY,
        moved: false,
      };
      drag = { P: P, id: e.pointerId, sx: e.clientX, sy: e.clientY };
      root.classList.add("lg");
      run();
    } else {
      P = el._p = measure(el);
      el.style.transformOrigin = P.ox + "px " + P.oy + "px";
      drag = {
        P: P,
        id: e.pointerId,
        sx: e.clientX,
        sy: e.clientY,
        moved: false,
      };
    }
    try {
      el.setPointerCapture(e.pointerId);
    } catch (_) {}
  }
  window.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var P = drag.P;
    if (P.free) {
      var h = P.held;
      h.px = e.clientX;
      h.py = e.clientY;
      if (!h.moved && Math.hypot(e.clientX - h.sx, e.clientY - h.sy) > 6) {
        h.moved = true;
        noNav(P.el);
      }
      return;
    }
    var dx = e.clientX - drag.sx,
      dy = e.clientY - drag.sy,
      d = Math.hypot(dx, dy);
    if (d < 6 && !drag.moved) return;
    drag.moved = true;
    noNav(P.el);
    root.classList.add("lg");
    if (d < UNLOCK) {
      var ang = Math.atan2(dy, dx),
        s = d / UNLOCK;
      drag.ang = ang;
      if (P.tile && P.el.classList.contains("tdrag")) {
        P.el.style.setProperty("--tp", ((P.ta || 0.78) * (1 - s)).toFixed(3));
        P.el.style.setProperty("--tq", s.toFixed(3));
      }
      P.el.style.transform =
        "translate(" +
        dx * 0.5 +
        "px," +
        dy * 0.5 +
        "px) rotate(" +
        ang +
        "rad) scale(" +
        (1 + s * 0.55) +
        "," +
        (1 - s * 0.25) +
        ") rotate(" +
        -ang +
        "rad)";
      return;
    }
    /* far enough: unlock and let the spring pull it toward the pointer */
    window.__sfx && window.__sfx("pop");
    P.free = true;
    P.cx = P.hx + dx * 0.5;
    P.cy = P.hy + dy * 0.5;
    P.vx = P.vy = P.om = P.th = P.age = P.restT = 0;
    P.qx = P.qy = P.qvx = P.qvy = 0;
    P.held = {
      gx: drag.sx - P.hx,
      gy: drag.sy - P.hy,
      px: e.clientX,
      py: e.clientY,
      sx: e.clientX,
      sy: e.clientY,
      moved: true,
    };
    P.el.classList.add("thr-free");
    var v = view(P);
    if (v) v.classList.add("thr");
    bodies.push(P);
    run();
    if (P.tile) {
      lift(P);
      P.el.style.zIndex = window.__zTop = (window.__zTop || 1) + 1;
      if (!P.el.classList.contains("tdrag")) {
        P.el.classList.add("tdrag");
      }
      P.el.style.setProperty("--tp", "0");
      P.el.style.setProperty("--tq", "1");
      P.liftT = performance.now() - 1800;
    }
  });
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var P = drag.P,
      moved = drag.moved,
      drag_ang = drag.ang || 0;
    drag = null;
    root.classList.remove("lg");
    if (moved || (P.held && P.held.moved)) {
      P.sup = true;
      setTimeout(function () {
        P.sup = false;
        reNav(P.el);
      }, 500);
    }
    if (!P.free) {
      var el = P.el;
      el.style.transition = "transform .5s cubic-bezier(.3,1.6,.5,1)";
      var an = drag_ang;
      el.style.transform =
        "translate(0px,0px) rotate(" +
        an +
        "rad) scale(1,1) rotate(" +
        -an +
        "rad)";
      if (P.tile && el.classList.contains("tdrag")) {
        el.classList.add("tdret");
        el.style.setProperty("--tp", (P.ta || 0.78).toFixed(3));
        el.style.setProperty("--tq", "0");
      }
      setTimeout(function () {
        if (!P.free) cleanup(P, P.tile && el.classList.contains("tdrag"));
      }, 540);
      return;
    }
    var h = P.held;
    P.held = null;
    if (h && h.moved) {
      window.__sfx && window.__sfx("throw", Math.hypot(P.vx, P.vy));
      var k = Math.min(1, 3600 / (Math.hypot(P.vx, P.vy) || 1));
      P.vx *= k;
      P.vy *= k;
      P.om = clamp(P.om, -1500, 1500);
    }
  }
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
  function resetAll() {
    cancelAnimationFrame(raf);
    raf = 0;
    drag = null;
    root.classList.remove("lg");
    bodies.length = 0;
    targets.forEach(function (el) {
      if (el._p) {
        cleanup(el._p);
        el._p = null;
      }
    });
    document.querySelectorAll("#mosaic .mtile").forEach(function (el) {
      if (el._p) {
        cleanup(el._p, true);
        el._p = null;
      }
    });
    document.querySelectorAll("#mosaic .mclone").forEach(function (c) {
      c.remove();
    });
    document.querySelectorAll(".view.thr").forEach(function (v) {
      v.classList.remove("thr");
    });
    if (window.__wpUpdate) window.__wpUpdate();
  }
  window.addEventListener("hashchange", resetAll);
  window.addEventListener("resize", resetAll);
  /* low-effects mode just switched on: drop whatever is held or flying and put every object straight back home, no animation */
  window.addEventListener("fxlow", function () {
    var els = targets.concat(
      [].slice.call(document.querySelectorAll("#mosaic .mtile")),
    );
    resetAll();
    els.forEach(function (el) {
      el.style.transition = "none";
      el.getAnimations &&
        el.getAnimations().forEach(function (a) {
          a.cancel();
        });
    });
    void document.body.offsetWidth;
    els.forEach(function (el) {
      el.style.transition = "";
    });
  });
  document
    .querySelectorAll("#socials a.card,.rule,.chips .nt")
    .forEach(function (el) {
      targets.push(el);
      el.classList.add("thr-t");
      el.addEventListener("pointerdown", down);
      el.addEventListener("dragstart", function (e) {
        e.preventDefault();
      });
      el.addEventListener(
        "click",
        function (e) {
          if (el._p && el._p.sup) {
            e.preventDefault();
            e.stopPropagation();
          }
        },
        true,
      );
    });
  /* Radio album covers: grab one through the purple veil and it joins the same drag / throw physics. While it is held, flying or on its way home it is lifted above the veil, then it drops back under it. */
  var rd = document.getElementById("radio"),
    BLOCK =
      "a,button,input,textarea,select,label,summary,.form,.btn,.field,#pill,#logo,header,#npBox,#volBox,#spot,.seg",
    HOLD = 230,
    pend = null;
  function tileAt(x, y) {
    var ts = document.querySelectorAll("#mosaic .mtile"),
      f = null;
    for (var i = 0; i < ts.length; i++) {
      var t = ts[i];
      if (t.classList.contains("mclone")) continue;
      var r = t.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) f = t;
    }
    return f;
  }
  /* the purple a cover sits under at rest (the .mdim layer at .36 plus the .veil gradient at this height) as ONE colour + alpha, so a lifted cover can wear exactly that tint and hand over to the real overlay with no visible jump */
  function tintAt(el) {
    var vl = document.querySelector("#radio .veil"),
      r = el.getBoundingClientRect(),
      vr = vl ? vl.getBoundingClientRect() : null,
      f =
        vr && vr.height
          ? Math.max(
              0,
              Math.min(1, (r.top + r.height / 2 - vr.top) / vr.height),
            )
          : 0.5,
      S = [
        [0, 20, 15, 67, 0.48],
        [0.5, 22, 17, 78, 0.66],
        [1, 38, 32, 126, 0.88],
      ],
      i = f < 0.5 ? 0 : 1,
      a = S[i],
      b = S[i + 1],
      u = (f - a[0]) / (b[0] - a[0]),
      g = [1, 2, 3, 4].map(function (k) {
        return a[k] + (b[k] - a[k]) * u;
      }),
      v = g[3],
      M = [29, 24, 98],
      m = 0.36,
      al = 1 - (1 - m) * (1 - v),
      c = [0, 1, 2].map(function (k) {
        return Math.round((M[k] * m * (1 - v) + g[k] * v) / al);
      });
    return { a: al, c: "rgb(" + c.join(",") + ")" };
  }
  function lift(P) {
    if (P.lifted) return;
    P.lifted = 1;
    P.liftT = performance.now();
    var el = P.el;
    var tn = tintAt(el);
    P.ta = tn.a;
    el.style.setProperty("--ta", tn.a.toFixed(3));
    el.style.setProperty("--tc", tn.c);
    el.style.zIndex = P.free ? (window.__zTop = (window.__zTop || 1) + 1) : "1";
    el.classList.add("tlift");
    if (!P.free) {
      el.classList.add("tdrag");
      el.style.setProperty("--tp", tn.a.toFixed(3));
      el.style.setProperty("--tq", "0");
    }
  }
  function grab(el, e) {
    var wasFree = el._p && el._p.free;
    if (e.pointerType === "mouse") {
      var ae = document.activeElement;
      if (ae && ae !== document.body && ae.blur) ae.blur();
    }
    down({
      currentTarget: el,
      button: 0,
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
    });
    var P = el._p;
    if (!drag || !P || drag.P !== P) return;
    if (!P.rounded) {
      P.rounded = 1;
      P.hp = rr(P.w, P.h, 14);
    }
    P.tile = 1;
    if (wasFree) P.lifted = 1;
    else el.style.zIndex = "";
  }
  function pendClear() {
    if (pend) {
      clearTimeout(pend.t);
      pend = null;
    }
  }
  window.addEventListener(
    "pointerdown",
    function (e) {
      pendClear();
      if (
        window.__lowfx() ||
        e.button > 0 ||
        drag ||
        !rd ||
        !rd.classList.contains("on")
      )
        return;
      var tg = e.target && e.target.closest ? e.target : null;
      if (tg && tg.closest(BLOCK)) return;
      var el =
        (tg && tg.closest(".mtile.thr-free")) || tileAt(e.clientX, e.clientY);
      if (!el || (el._p && el._p.ret)) return;
      if (e.pointerType === "touch") {
        var id = e.pointerId;
        pend = {
          x: e.clientX,
          y: e.clientY,
          t: setTimeout(
            function () {
              var p = pend;
              pend = null;
              if (p && !drag)
                grab(el, {
                  pointerId: id,
                  clientX: p.x,
                  clientY: p.y,
                  pointerType: "touch",
                });
            },
            el._p && el._p.free ? 0 : HOLD,
          ),
        };
      } else {
        if (e.pointerType === "mouse") e.preventDefault();
        grab(el, e);
      }
    },
    true,
  );
  window.addEventListener(
    "pointermove",
    function (e) {
      if (pend && Math.hypot(e.clientX - pend.x, e.clientY - pend.y) > 8)
        pendClear();
      if (
        drag &&
        drag.P &&
        drag.P.tile &&
        e.pointerId === drag.id &&
        (drag.moved || (drag.P.held && drag.P.held.moved))
      )
        lift(drag.P);
    },
    true,
  );
  window.addEventListener("pointerup", pendClear, true);
  window.addEventListener("pointercancel", pendClear, true);
  window.addEventListener(
    "touchmove",
    function (e) {
      if (drag && drag.P && drag.P.tile && e.cancelable) e.preventDefault();
    },
    { passive: false },
  );
})();
