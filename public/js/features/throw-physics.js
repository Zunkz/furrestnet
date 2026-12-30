// Lets the social cards, rules, chips and radio covers be dragged, thrown and bounced off each other.
// Works together with the logo in page-core.js.
(function () {
  var RAD = Math.PI / 180;
  var HOLD_GRAVITY = 2400;
  var UNLOCK = 170;
  var bodies = [];
  var raf = 0;
  var last = 0;
  var drag = null;
  var root = document.documentElement;
  var targets = [];

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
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

  function squashScale(body) {
    return {
      x: (1 - body.qx) * (1 + body.qy * 0.6),
      y: (1 - body.qy) * (1 + body.qx * 0.6),
    };
  }

  function squish(body, dt, targetX, targetY) {
    var stiffness = 320;
    var damping = 14;
    body.qvx += (-stiffness * (body.qx - targetX) - damping * body.qvx) * dt;
    body.qx = clamp(body.qx + body.qvx * dt, -0.25, 0.5);
    body.qvy += (-stiffness * (body.qy - targetY) - damping * body.qvy) * dt;
    body.qy = clamp(body.qy + body.qvy * dt, -0.25, 0.5);
  }

  function draw(body, dry) {
    if (body.kt != null && body.k !== body.kt) {
      body.k += (body.kt - body.k) * 0.22;
      if (Math.abs(body.kt - body.k) < 0.003) body.k = body.kt;
    }
    if (dry) return; // collideAll() draws it later this frame

    var scale = squashScale(body);
    var zoom = (body.held && body.held.moved ? 1.05 : 1) * (body.k || 1);
    var scaleX = scale.x * zoom;
    var scaleY = scale.y * zoom;
    var offX = 0;
    var offY = 0;
    var grab = body.held;

    if (grab && grab.gx != null) {
      var rad = body.th * RAD;
      var cos = Math.cos(rad);
      var sin = Math.sin(rad);
      var armX = cos * grab.gx - sin * grab.gy;
      var armY = sin * grab.gx + cos * grab.gy;

      offX = armX * (1 - scaleX);
      offY = armY * (1 - scaleY);
    }

    body.el.style.transform =
      "translate(" +
      (body.cx - body.hx + offX) +
      "px," +
      (body.cy - body.hy + offY) +
      "px) scale(" +
      scaleX +
      "," +
      scaleY +
      ") rotate(" +
      body.th +
      "deg)";
  }

  function viewOf(body) {
    return body.el.closest(".view");
  }

  function disableLink(el) {
    if (el.hasAttribute("href")) {
      el._href = el.getAttribute("href");
      el.removeAttribute("href");
    }
  }

  function restoreLink(el) {
    if (el._href != null) {
      el.setAttribute("href", el._href);
      el._href = null;
    }
  }

  // in the hand: a spring pulls the grabbed point to the pointer
  function holdStep(body, frame) {
    var grab = body.held;
    var steps = Math.max(1, Math.ceil(frame / 0.004));
    var dt = frame / steps;
    var inertia = (body.w * body.w + body.h * body.h) / 12;
    var W = innerWidth;
    var H = innerHeight;
    var startRad = body.th * RAD;
    var startCos = Math.cos(startRad);
    var startSin = Math.sin(startRad);
    var edges = extents(body.hp, body.th);
    var wantX = grab.px - (startCos * grab.gx - startSin * grab.gy);
    var wantY = grab.py - (startSin * grab.gx + startCos * grab.gy);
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
      var rad = body.th * RAD;
      var cos = Math.cos(rad);
      var sin = Math.sin(rad);
      var armX = cos * grab.gx - sin * grab.gy;
      var armY = sin * grab.gx + cos * grab.gy;
      var spin = body.om * RAD;
      var forceX = 900 * (grab.px - (body.cx + armX)) - 36 * (body.vx - spin * armY);
      var forceY = 900 * (grab.py - (body.cy + armY)) - 36 * (body.vy + spin * armX);

      body.vx += forceX * dt;
      body.vy += (forceY + HOLD_GRAVITY) * dt;
      spin += ((armX * forceY - armY * forceX) / inertia) * dt;
      spin *= Math.exp(-5 * dt);
      spin = clamp(spin, -26, 26);
      body.cx += body.vx * dt;
      body.cy += body.vy * dt;
      body.th += (spin / RAD) * dt;
      body.om = spin / RAD;
      squish(body, dt, pressX, pressY);

      var scale = squashScale(body);
      var shiftX = armX * (1 - scale.x);
      var shiftY = armY * (1 - scale.y);
      var left = edges.l * scale.x - shiftX;
      var right = edges.r * scale.x + shiftX;
      var top = edges.t * scale.y - shiftY;
      var bottom = edges.b * scale.y + shiftY;

      if (left + right > W) {
        body.cx = (W + left - right) / 2;
      } else if (body.cx < left) {
        body.cx = left;
        if (body.vx < 0) body.vx = 0;
      } else if (body.cx > W - right) {
        body.cx = W - right;
        if (body.vx > 0) body.vx = 0;
      }

      if (top + bottom > H) {
        body.cy = (H + top - bottom) / 2;
      } else if (body.cy < top) {
        body.cy = top;
        if (body.vy < 0) body.vy = 0;
      } else if (body.cy > H - bottom) {
        body.cy = H - bottom;
        if (body.vy > 0) body.vy = 0;
      }
    }

    draw(body, true);
  }

  // in the air: gravity and the window edges; returns true once it has come to rest
  function flyStep(body, dt) {
    var W = innerWidth;
    var H = innerHeight;
    var inertia = (body.w * body.w + body.h * body.h) / 12;
    var floorHit = false;
    var hull = body.hp;

    body.age += dt;
    if (body.lg === undefined) {
      var label = body.el.getAttribute && body.el.getAttribute("aria-label");
      body.lg = label === "Bluesky" || label === "Twitter";
    }
    body.vy += (body.lg ? 800 : 2400) * dt;
    body.cx += body.vx * dt;
    body.cy += body.vy * dt;
    body.th += body.om * dt;
    body.om *= Math.exp(-0.25 * dt);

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
      var rad = body.th * RAD;
      var cos = Math.cos(rad);
      var sin = Math.sin(rad);
      var points = [];
      var deepest = 1e9;
      var p;

      for (p = 0; p < hull.length; p++) {
        var armX = cos * hull[p][0] - sin * hull[p][1];
        var armY = sin * hull[p][0] + cos * hull[p][1];
        var dist = (body.cx + armX) * nx + (body.cy + armY) * ny + offset;

        points.push({ x: armX, y: armY, d: dist });
        if (dist < deepest) deepest = dist;
      }

      if (deepest < 0) {
        body.cx -= deepest * nx;
        body.cy -= deepest * ny;
        for (p = 0; p < points.length; p++) points[p].d -= deepest;
      }

      var touching = points.filter(function (point) {
        return point.d < 1.2;
      });
      if (!touching.length) continue;
      if (side === 0) floorHit = true;
      for (var pass = 0; pass < 4; pass++) {
        for (p = 0; p < touching.length; p++) {
          var spin = body.om * RAD;
          var armX = touching[p].x;
          var armY = touching[p].y;
          var contactVx = body.vx - spin * armY;
          var contactVy = body.vy + spin * armX;
          var normalSpeed = contactVx * nx + contactVy * ny;

          if (normalSpeed >= 0) continue;

          var bounce = pass === 0 && normalSpeed < -120 ? 0.68 : 0;
          var normalArm = armX * ny - armY * nx;
          var impulse = (-(1 + bounce) * normalSpeed) / (1 + (normalArm * normalArm) / inertia);

          body.vx += impulse * nx;
          body.vy += impulse * ny;
          spin += (impulse * normalArm) / inertia;
          contactVx = body.vx - spin * armY;
          contactVy = body.vy + spin * armX;

          var tangentX = -ny;
          var tangentY = nx;
          var slideSpeed = contactVx * tangentX + contactVy * tangentY;
          var tangentArm = armX * tangentY - armY * tangentX;
          var friction = clamp(
            -slideSpeed / (1 + (tangentArm * tangentArm) / inertia),
            -0.45 * impulse,
            0.45 * impulse
          );

          body.vx += friction * tangentX;
          body.vy += friction * tangentY;
          spin += (friction * tangentArm) / inertia;
          body.om = spin / RAD;
          if (pass === 0 && normalSpeed < -60) {
            if (window.__sfx) window.__sfx("hit", -normalSpeed);
            var kick = Math.min(-normalSpeed * 0.0035, 7);
            if (nx) body.qvx += kick;
            else body.qvy += kick;
          }
        }
      }
    }

    var speed = Math.hypot(body.vx, body.vy);
    if (floorHit && speed < 150) {
      body.om *= Math.exp(-2.5 * dt);
      body.vx *= Math.exp(-2 * dt);
      speed = Math.hypot(body.vx, body.vy);
    } else if (speed < 90) {
      body.om *= Math.exp(-5 * dt);
      body.vx *= Math.exp(-3 * dt);
    }

    squish(body, dt, 0, 0);
    if (
      (floorHit || body.kt != null) &&
      speed < (body.kt != null ? 70 : 20) &&
      Math.abs(body.om) < (body.kt != null ? 8 : 4)
    ) {
      body.restT += dt;
    } else {
      body.restT = 0;
    }

    var done = body.restT > 0.9 || body.age > 12;
    draw(body, !done);
    return done;
  }

  function fadeClone(el) {
    var parent = el.parentNode;
    if (!parent || !el.animate || matchMedia("(prefers-reduced-motion:reduce)").matches) return;
    var clone = el.cloneNode(true);
    var zIndex = el.style.zIndex || 2;
    clone.className = "mtile mclone tlift";
    clone.style.cssText =
      "position:absolute;margin:0;left:" +
      el.style.left +
      ";top:" +
      el.style.top +
      ";width:" +
      el.style.width +
      ";height:" +
      el.style.height +
      ";z-index:" +
      zIndex;

    parent.appendChild(clone);
    var fade = clone.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 420,
      easing: "ease-out",
    });
    fade.onfinish = function () {
      clone.remove();
    };
  }

  function cleanup(body, quiet) {
    var el = body.el;
    el.classList.remove("tnov", "tdrag", "tdret");
    el.style.removeProperty("--tp");
    el.style.removeProperty("--tq");
    el.style.removeProperty("--ta");
    el.style.removeProperty("--tc");
    if (body.tile) {
      var wasLifted = body.lifted;
      body.lifted = 0;
      if (wasLifted && !quiet) fadeClone(el);
      el.classList.remove("tlift");
    }

    el.style.zIndex = "";
    el.style.transition = "";
    el.style.transform = "";
    el.style.transformOrigin = "";
    el.classList.remove("thr-free");
    body.free = false;
    body.ret = false;
    body.held = null;
    body.k = 1;
    body.kt = null;
    var page = viewOf(body);
    if (
      page &&
      !bodies.some(function (other) {
        return viewOf(other) === page;
      })
    ) {
      page.classList.remove("thr");
    }
  }

  function goHome(body) {
    var index = bodies.indexOf(body);
    if (index > -1) bodies.splice(index, 1);
    var el = body.el;
    var angle = (((body.th % 360) + 540) % 360) - 180;
    body.ret = true;
    var liftAge = body.liftT ? Math.min(1, (performance.now() - body.liftT) / 1800) : 1;
    if (
      body.tile &&
      el.classList.contains("tlift") &&
      liftAge < 1 &&
      !el.classList.contains("tnov")
    ) {
      var eased = liftAge * liftAge * (3 - 2 * liftAge);
      var duration = Math.round(90 + 330 * liftAge);
      body.lifted = 0;
      el.style.zIndex = "1";
      el.style.setProperty("--t0", ((body.ta || 0.78) * (1 - eased)).toFixed(3));
      el.style.setProperty("--td", duration + "ms");
      el.classList.add("tback");
      setTimeout(function () {
        el.classList.remove("tlift", "tback");
        el.style.zIndex = "";
        el.style.removeProperty("--t0");
        el.style.removeProperty("--td");
        el.style.removeProperty("--ta");
        el.style.removeProperty("--tc");
      }, duration);
    } else if (body.tile) {
      body.lifted = 0;
      el.classList.remove("tlift");
      el.style.zIndex = "";
    }

    el.style.transition = "none";
    el.style.transform =
      "translate(" +
      (body.cx - body.hx) +
      "px," +
      (body.cy - body.hy) +
      "px) rotate(" +
      angle +
      "deg) scale(" +
      (body.k || 1) +
      ")";

    void el.offsetWidth;
    el.style.transition = "transform .55s cubic-bezier(.3,1.25,.5,1)";
    el.style.transform = "translate(0px,0px) rotate(0deg) scale(1)";
    setTimeout(function () {
      if (body.ret) cleanup(body);
    }, 580);
  }

  /* ---- Collisions ---- */

  function worldPolygon(body) {
    var rad = body.th * RAD;
    var cos = Math.cos(rad);
    var sin = Math.sin(rad);
    return body.hp.map(function (point) {
      return [body.cx + cos * point[0] - sin * point[1], body.cy + sin * point[0] + cos * point[1]];
    });
  }

  function axesOf(poly, out) {
    for (var i = 0; i < poly.length; i++) {
      var next = (i + 1) % poly.length;
      var edgeX = poly[next][0] - poly[i][0];
      var edgeY = poly[next][1] - poly[i][1];
      var len = Math.hypot(edgeX, edgeY) || 1;

      out.push([edgeY / len, -edgeX / len]);
    }
  }

  function project(poly, axis) {
    var min = 1e9;
    var max = -1e9;
    for (var i = 0; i < poly.length; i++) {
      var dist = poly[i][0] * axis[0] + poly[i][1] * axis[1];
      if (dist < min) min = dist;
      if (dist > max) max = dist;
    }

    return [min, max];
  }

  // separating axis test: null when apart, otherwise the contact point, normal and depth
  function overlap(a, b) {
    var polyA = worldPolygon(a);
    var polyB = worldPolygon(b);
    var axes = [];
    var i;
    var best = 1e9;
    var normal = null;

    axesOf(polyA, axes);
    axesOf(polyB, axes);
    for (i = 0; i < axes.length; i++) {
      var axis = axes[i];
      var spanA = project(polyA, axis);
      var spanB = project(polyB, axis);
      var depth = Math.min(spanA[1] - spanB[0], spanB[1] - spanA[0]);
      if (depth <= 0) return null;
      if (depth < best) {
        best = depth;
        normal = axis;
      }
    }

    if (normal[0] * (b.cx - a.cx) + normal[1] * (b.cy - a.cy) < 0) {
      normal = [-normal[0], -normal[1]];
    }

    var pointA = null;
    var pointB = null;
    var farthest = -1e9;
    var nearest = 1e9;

    for (i = 0; i < polyA.length; i++) {
      var distA = polyA[i][0] * normal[0] + polyA[i][1] * normal[1];
      if (distA > farthest) {
        farthest = distA;
        pointA = polyA[i];
      }
    }

    for (i = 0; i < polyB.length; i++) {
      var distB = polyB[i][0] * normal[0] + polyB[i][1] * normal[1];
      if (distB < nearest) {
        nearest = distB;
        pointB = polyB[i];
      }
    }

    return { n: normal, d: best, x: (pointA[0] + pointB[0]) / 2, y: (pointA[1] + pointB[1]) / 2 };
  }

  function inverseMass(body) {
    return body.held ? 0 : 1 / (body.w * body.h);
  }

  function inverseInertia(body) {
    return body.held ? 0 : 12 / ((body.w * body.w + body.h * body.h) * body.w * body.h);
  }

  function collide(a, b) {
    var dx = b.cx - a.cx;
    var dy = b.cy - a.cy;
    if (Math.hypot(dx, dy) > (Math.hypot(a.w, a.h) + Math.hypot(b.w, b.h)) / 2) return;
    var contact = overlap(a, b);
    if (!contact) return;

    var invMassA = inverseMass(a);
    var invMassB = inverseMass(b);
    var invInertiaA = inverseInertia(a);
    var invInertiaB = inverseInertia(b);
    var invMass = invMassA + invMassB;
    if (!invMass) return;
    var normal = contact.n;
    var push = (Math.max(contact.d - 1, 0) * 0.6) / invMass;
    a.cx -= normal[0] * push * invMassA;
    a.cy -= normal[1] * push * invMassA;
    b.cx += normal[0] * push * invMassB;
    b.cy += normal[1] * push * invMassB;

    var armAx = contact.x - a.cx;
    var armAy = contact.y - a.cy;
    var armBx = contact.x - b.cx;
    var armBy = contact.y - b.cy;
    var spinA = a.om * RAD;
    var spinB = b.om * RAD;
    var vx = b.vx - spinB * armBy - (a.vx - spinA * armAy);
    var vy = b.vy + spinB * armBx - (a.vy + spinA * armAx);
    var normalSpeed = vx * normal[0] + vy * normal[1];
    if (normalSpeed >= 0) return;

    var bounce = normalSpeed < -150 ? 0.55 : 0;
    var normalArmA = armAx * normal[1] - armAy * normal[0];
    var normalArmB = armBx * normal[1] - armBy * normal[0];
    var impulse =
      (-(1 + bounce) * normalSpeed) /
      (invMass + normalArmA * normalArmA * invInertiaA + normalArmB * normalArmB * invInertiaB);

    a.vx -= impulse * normal[0] * invMassA;
    a.vy -= impulse * normal[1] * invMassA;
    spinA -= impulse * normalArmA * invInertiaA;
    b.vx += impulse * normal[0] * invMassB;
    b.vy += impulse * normal[1] * invMassB;
    spinB += impulse * normalArmB * invInertiaB;
    vx = b.vx - spinB * armBy - (a.vx - spinA * armAy);
    vy = b.vy + spinB * armBx - (a.vy + spinA * armAx);

    var tangentX = -normal[1];
    var tangentY = normal[0];
    var slideSpeed = vx * tangentX + vy * tangentY;
    var tangentArmA = armAx * tangentY - armAy * tangentX;
    var tangentArmB = armBx * tangentY - armBy * tangentX;
    var friction = clamp(
      -slideSpeed /
        (invMass +
          tangentArmA * tangentArmA * invInertiaA +
          tangentArmB * tangentArmB * invInertiaB),
      -0.35 * impulse,
      0.35 * impulse
    );

    a.vx -= friction * tangentX * invMassA;
    a.vy -= friction * tangentY * invMassA;
    spinA -= friction * tangentArmA * invInertiaA;
    b.vx += friction * tangentX * invMassB;
    b.vy += friction * tangentY * invMassB;
    spinB += friction * tangentArmB * invInertiaB;
    a.om = clamp(spinA / RAD, -1500, 1500);
    b.om = clamp(spinB / RAD, -1500, 1500);
    if (bounce > 0) {
      var kick = Math.min(-normalSpeed * 0.003, 6);
      if (!a.held) {
        a.qvx += kick * Math.abs(normal[0]);
        a.qvy += kick * Math.abs(normal[1]);
      }
      if (!b.held) {
        b.qvx += kick * Math.abs(normal[0]);
        b.qvy += kick * Math.abs(normal[1]);
      }
    }
  }

  function circlePoints(radius) {
    var points = [];
    var i;
    for (i = 0; i < 32; i++) {
      points.push([radius * Math.cos((i * Math.PI) / 16), radius * Math.sin((i * Math.PI) / 16)]);
    }
    return points;
  }

  function restingBody(el) {
    var icon = el.querySelector(".sico");
    var img = icon || el;
    var w = img.offsetWidth;
    var h = img.offsetHeight;
    if (!w || !h) return null;
    var box = img.getBoundingClientRect();
    return {
      cx: box.left + box.width / 2,
      cy: box.top + box.height / 2,
      w: w,
      h: h,
      hp: icon
        ? circlePoints(Math.max(w, h) / 2)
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
    var body = el._p;
    var transform = el.style.transform;
    if (body && (body.free || body.ret)) return false;
    if (drag && drag.P && drag.P.el === el) return false;
    if (transform && transform !== "none") return false;
    return !!el.closest(".view.on");
  }

  function wakeUp(el) {
    var body = (el._p = measure(el));
    body.free = true;
    body.cx = body.hx;
    body.cy = body.hy;
    body.vx = body.vy = body.om = body.th = body.age = body.restT = 0;
    body.qx = body.qy = body.qvx = body.qvy = 0;
    body.held = null;
    el.style.transformOrigin = body.ox + "px " + body.oy + "px";
    el.classList.add("thr-free");
    var page = viewOf(body);
    if (page) page.classList.add("thr");
    bodies.push(body);
    startLoop();
    return body;
  }

  function wakeHits(body) {
    for (var i = 0; i < targets.length; i++) {
      var el = targets[i];
      if (el === body.el || !restingOk(el)) continue;
      var resting = restingBody(el);
      if (!resting) continue;
      if (
        Math.hypot(resting.cx - body.cx, resting.cy - body.cy) >
          (Math.hypot(resting.w, resting.h) + Math.hypot(body.w, body.h)) / 2 ||
        !overlap(body, resting)
      ) {
        continue;
      }

      collide(body, wakeUp(el));
    }
  }

  function logoHits() {
    var getLogo = window.__logoBody;
    if (!getLogo) return;
    for (var i = 0; i < bodies.length; i++) {
      var logo = getLogo();
      if (!logo) return;
      if (logo.virtual) {
        if (
          Math.hypot(logo.cx - bodies[i].cx, logo.cy - bodies[i].cy) >
            (Math.hypot(logo.w, logo.h) + Math.hypot(bodies[i].w, bodies[i].h)) / 2 ||
          !overlap(bodies[i], logo)
        ) {
          continue;
        }
      }

      collide(bodies[i], logo);
    }
  }

  function pointInside(poly, x, y, slack) {
    var centreX = 0;
    var centreY = 0;
    var i;
    var count = poly.length;

    for (i = 0; i < count; i++) {
      centreX += poly[i][0];
      centreY += poly[i][1];
    }
    centreX /= count;
    centreY /= count;
    for (i = 0; i < count; i++) {
      var next = (i + 1) % count;
      var edgeX = poly[next][0] - poly[i][0];
      var edgeY = poly[next][1] - poly[i][1];
      var len = Math.hypot(edgeX, edgeY) || 1;
      var nx = edgeY / len;
      var ny = -edgeX / len;

      if (nx * (poly[i][0] - centreX) + ny * (poly[i][1] - centreY) < 0) {
        nx = -nx;
        ny = -ny;
      }
      if (nx * (x - poly[i][0]) + ny * (y - poly[i][1]) > slack) return false;
    }

    return true;
  }

  function collideStatic(body, obstacle) {
    if (
      Math.hypot(obstacle.cx - body.cx, obstacle.cy - body.cy) >
      (Math.hypot(body.w, body.h) + Math.hypot(obstacle.w, obstacle.h)) / 2
    ) {
      return;
    }

    var contact = overlap(body, obstacle);
    if (!contact) return;

    var normalX = contact.n[0];
    var normalY = contact.n[1];
    var invMass = inverseMass(body) || 1 / (body.w * body.h);
    var invInertia =
      inverseInertia(body) || 12 / ((body.w * body.w + body.h * body.h) * body.w * body.h);
    var push = Math.max(contact.d - 0.5, 0) * 0.9;

    body.cx -= normalX * push;
    body.cy -= normalY * push;

    var poly = worldPolygon(body);
    var obstaclePoly = worldPolygon(obstacle);
    var points = [];
    var i, pass;

    for (i = 0; i < poly.length; i++) {
      if (pointInside(obstaclePoly, poly[i][0], poly[i][1], 2)) points.push(poly[i]);
    }
    if (!points.length) points.push([contact.x, contact.y]);
    for (pass = 0; pass < 4; pass++) {
      for (i = 0; i < points.length; i++) {
        var armX = points[i][0] - body.cx;
        var armY = points[i][1] - body.cy;
        var spin = body.om * RAD;
        var contactVx = body.vx - spin * armY;
        var contactVy = body.vy + spin * armX;
        var normalSpeed = -(contactVx * normalX + contactVy * normalY);

        if (normalSpeed >= 0) continue;

        var bounce = pass === 0 && normalSpeed < -150 ? 0.55 : 0;
        var normalArm = armX * normalY - armY * normalX;
        var impulse =
          (-(1 + bounce) * normalSpeed) / (invMass + normalArm * normalArm * invInertia);

        body.vx -= impulse * normalX * invMass;
        body.vy -= impulse * normalY * invMass;
        spin -= impulse * normalArm * invInertia;
        contactVx = body.vx - spin * armY;
        contactVy = body.vy + spin * armX;

        var tangentX = -normalY;
        var tangentY = normalX;
        var slideSpeed = -(contactVx * tangentX + contactVy * tangentY);
        var tangentArm = armX * tangentY - armY * tangentX;
        var friction = clamp(
          -slideSpeed / (invMass + tangentArm * tangentArm * invInertia),
          -0.45 * impulse,
          0.45 * impulse
        );

        body.vx -= friction * tangentX * invMass;
        body.vy -= friction * tangentY * invMass;
        spin -= friction * tangentArm * invInertia;
        body.om = clamp(spin / RAD, -1500, 1500);
        if (pass === 0 && normalSpeed < -60) {
          var kick = Math.min(-normalSpeed * 0.003, 6);
          body.qvx += kick * Math.abs(normalX);
          body.qvy += kick * Math.abs(normalY);
        }
      }
    }

    if (normalY > 0.6 && Math.hypot(body.vx, body.vy) < 150) {
      body.om *= 0.9;
      body.vx *= 0.985;
    }
  }

  function roundedRect(w, h, radius) {
    radius = Math.min(radius, w / 2, h / 2);
    if (radius < 1) {
      return [
        [-w / 2, -h / 2],
        [w / 2, -h / 2],
        [w / 2, h / 2],
        [-w / 2, h / 2],
      ];
    }

    var points = [];
    var corners = [
      [w / 2 - radius, -h / 2 + radius, -90],
      [w / 2 - radius, h / 2 - radius, 0],
      [-w / 2 + radius, h / 2 - radius, 90],
      [-w / 2 + radius, -h / 2 + radius, 180],
    ];
    var i, step;

    for (i = 0; i < 4; i++) {
      for (step = 0; step <= 6; step++) {
        var rad = (corners[i][2] + step * 15) * RAD;
        points.push([
          corners[i][0] + radius * Math.cos(rad),
          corners[i][1] + radius * Math.sin(rad),
        ]);
      }
    }

    return points;
  }

  function radiusOf(el, w, h) {
    var css = getComputedStyle(el).borderTopLeftRadius || "0";
    var radius = parseFloat(css) || 0;
    if (css.indexOf("%") > -1) radius = (radius / 100) * Math.min(w, h);
    return radius;
  }

  function staticBody(rect, radius) {
    var w = rect.width;
    var h = rect.height;
    return {
      cx: rect.left + w / 2,
      cy: rect.top + h / 2,
      w: w,
      h: h,
      hp: roundedRect(w, h, radius || 0),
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

  // everything on the page the thrown logo can bounce off
  function obstacles() {
    var out = [];
    var i, j, els;
    var range = document.createRange();
    var skip = ".rule,.chips,#socials,.mosaic,.veil,#logo,.form";

    // the logo never leaves the screen
    function offScreen(box) {
      return box.bottom < -200 || box.top > innerHeight + 200;
    }

    els = [].slice.call(
      document.querySelectorAll(
        ".view.on :is(h1,h2,h3,h4,p,li,label,summary,small,figcaption):not(.mx-card *),#pill .navlink"
      )
    );

    // the Index has a lot of cards, so only take the ones on screen
    var cards = document.querySelectorAll(".view.on .mx-card");
    for (i = 0; i < cards.length; i++) {
      var cardBox = cards[i].getBoundingClientRect();
      if (!cardBox.height || cardBox.bottom < -200) continue;
      if (offScreen(cardBox)) break;
      els.push.apply(
        els,
        cards[i].querySelectorAll("h1,h2,h3,h4,p,li,label,summary,small,figcaption")
      );
    }

    for (i = 0; i < els.length; i++) {
      if (els[i].parentElement.closest(skip)) continue;
      range.selectNodeContents(els[i]);
      var rects = range.getClientRects();
      for (j = 0; j < rects.length; j++) {
        if (rects[j].width > 2 && rects[j].height > 2 && !offScreen(rects[j])) {
          out.push(staticBody(rects[j], Math.min(rects[j].height / 2, 12)));
        }
      }
    }

    els = document.querySelectorAll(
      ".view.on .form,.view.on .btn,.view.on .badge,.view.on .field,.view.on .nt,.view.on .sub,#pill"
    );
    for (i = 0; i < els.length; i++) {
      if (els[i].parentElement.closest(skip)) continue;
      var box = els[i].getBoundingClientRect();
      if (box.width > 2 && box.height > 2 && !offScreen(box)) {
        out.push(staticBody(box, radiusOf(els[i], box.width, box.height)));
      }
    }

    for (i = 0; i < targets.length; i++) {
      if (!restingOk(targets[i])) continue;
      var resting = restingBody(targets[i]);
      if (resting) {
        resting.held = true;
        if (!targets[i].querySelector(".sico")) {
          resting.hp = roundedRect(
            resting.w,
            resting.h,
            radiusOf(targets[i], resting.w, resting.h)
          );
        }

        out.push(resting);
      }
    }

    return out;
  }

  // finding obstacles is slow: only redo it after a scroll, a page change or 150 ms
  var cachedObstacles = null;
  var cacheKey = "";
  var cachedAt = 0;

  function obstaclesNow() {
    var now = performance.now();
    var key =
      pageYOffset +
      "|" +
      innerWidth +
      "|" +
      innerHeight +
      "|" +
      bodies.length +
      "|" +
      location.pathname;
    if (!cachedObstacles || key !== cacheKey || now - cachedAt > 150) {
      cachedObstacles = obstacles();
      cacheKey = key;
      cachedAt = now;
    }

    return cachedObstacles;
  }

  function collideAll() {
    var logo = window.__logoBody && window.__logoBody();
    if (logo && logo.virtual) logo = null;
    if (!bodies.length && !logo) return;
    var solids = logo && logo.mode === "nav" ? obstaclesNow() : null;
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < bodies.length; i++) {
        for (var j = i + 1; j < bodies.length; j++) {
          if (viewOf(bodies[i]) !== viewOf(bodies[j]) || (bodies[i].vort && bodies[j].vort)) {
            continue;
          }
          collide(bodies[i], bodies[j]);
        }
      }

      logoHits();
      if (logo && logo.mode === "hero") wakeHits(logo);
      if (solids) {
        for (var s = 0; s < solids.length; s++) collideStatic(logo, solids[s]);
      }
    }

    // forEach would pass its index on as "dry", and only the first one would be drawn
    bodies.forEach(function (body) {
      draw(body);
    });
    if (window.__logoDraw) window.__logoDraw();
  }

  window.__logoMoved = function () {
    if (!raf) {
      collideAll();
      if (bodies.length) startLoop();
    }
  };

  function tick(now) {
    var frame = Math.min((now - last) / 1000, 0.05) || 0.016;
    last = now;
    for (var i = bodies.length - 1; i >= 0; i--) {
      var body = bodies[i];
      if (body.held) {
        holdStep(body, frame);
      } else if (flyStep(body, Math.min(frame, 0.033))) {
        goHome(body);
      }
    }

    collideAll();
    raf = bodies.length ? requestAnimationFrame(tick) : 0;
  }

  function startLoop() {
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  }

  function measure(el) {
    var img = el.querySelector(".sico") || el;
    var w = img.offsetWidth;
    var h = img.offsetHeight;
    var originX = img === el ? w / 2 : img.offsetLeft + w / 2;
    var originY = img === el ? h / 2 : img.offsetTop + h / 2;

    el.style.transition = "none";
    el.style.transform = "none";
    var box = el.getBoundingClientRect();
    return {
      el: el,
      w: w,
      h: h,
      hx: box.left + originX,
      hy: box.top + originY,
      ox: originX,
      oy: originY,
      hp: el.querySelector(".sico")
        ? (function (radius) {
            var points = [];
            var i;
            for (i = 0; i < 32; i++) {
              points.push([
                radius * Math.cos((i * Math.PI) / 16),
                radius * Math.sin((i * Math.PI) / 16),
              ]);
            }

            return points;
          })(Math.max(w, h) / 2)
        : el.classList.contains("nt") || el.classList.contains("rule")
          ? roundedRect(w, h, radiusOf(el, w, h))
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

  /* ---- Dragging ---- */

  // album art can't be grabbed on phones and tablets
  function grabBlocked(e) {
    return (
      (e && e.pointerType === "touch") ||
      !!(
        window.matchMedia &&
        window.FURREST_MOBILE_MQ &&
        matchMedia(window.FURREST_MOBILE_MQ).matches
      )
    );
  }

  function onDown(e) {
    var el = e.currentTarget;
    if (e.pointerType === "touch" && el.classList.contains("rule")) return;

    if (
      grabBlocked(e) ||
      document.querySelector("dialog[open]") ||
      window.__lowfx() ||
      e.button > 0 ||
      drag ||
      (window.__reqPopOpen && window.__reqPopOpen())
    ) {
      return;
    }

    if (window.__logoHeld && window.__logoHeld()) return;
    el.style.zIndex = window.__zTop = (window.__zTop || 1) + 1;
    var body = el._p;
    if (body && body.ret) return;
    if (body && body.free) {
      var box = el.getBoundingClientRect();
      body.vx = body.vy = body.om = 0;
      body.age = 0;
      body.restT = 0;

      var offX = e.clientX - body.cx;
      var offY = e.clientY - body.cy;
      var rad = -body.th * RAD;
      var cos = Math.cos(rad);
      var sin = Math.sin(rad);

      body.held = {
        gx: cos * offX - sin * offY,
        gy: sin * offX + cos * offY,
        px: e.clientX,
        py: e.clientY,
        sx: e.clientX,
        sy: e.clientY,
        moved: false,
      };

      drag = { P: body, id: e.pointerId, sx: e.clientX, sy: e.clientY };
      root.classList.add("lg");
      startLoop();
    } else {
      body = el._p = measure(el);
      el.style.transformOrigin = body.ox + "px " + body.oy + "px";
      drag = {
        P: body,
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
    var body = drag.P;
    if (body.free) {
      var grab = body.held;
      grab.px = e.clientX;
      grab.py = e.clientY;
      if (!grab.moved && Math.hypot(e.clientX - grab.sx, e.clientY - grab.sy) > 6) {
        grab.moved = true;
        disableLink(body.el);
      }
      return;
    }

    var dx = e.clientX - drag.sx;
    var dy = e.clientY - drag.sy;
    var dist = Math.hypot(dx, dy);
    if (dist < 6 && !drag.moved) return;
    drag.moved = true;
    disableLink(body.el);
    root.classList.add("lg");
    if (dist < UNLOCK) {
      var angle = Math.atan2(dy, dx);
      var pull = dist / UNLOCK;
      drag.ang = angle;
      if (body.tile && body.el.classList.contains("tdrag")) {
        body.el.style.setProperty("--tp", ((body.ta || 0.78) * (1 - pull)).toFixed(3));
        body.el.style.setProperty("--tq", pull.toFixed(3));
      }
      body.el.style.transform =
        "translate(" +
        dx * 0.5 +
        "px," +
        dy * 0.5 +
        "px) rotate(" +
        angle +
        "rad) scale(" +
        (1 + pull * 0.55) +
        "," +
        (1 - pull * 0.25) +
        ") rotate(" +
        -angle +
        "rad)";

      return;
    }

    if (window.__sfx) window.__sfx("pop");
    body.free = true;
    body.cx = body.hx + dx * 0.5;
    body.cy = body.hy + dy * 0.5;
    body.vx = body.vy = body.om = body.th = body.age = body.restT = 0;
    body.qx = body.qy = body.qvx = body.qvy = 0;
    body.held = {
      gx: drag.sx - body.hx,
      gy: drag.sy - body.hy,
      px: e.clientX,
      py: e.clientY,
      sx: e.clientX,
      sy: e.clientY,
      moved: true,
    };

    body.el.classList.add("thr-free");
    var page = viewOf(body);
    if (page) page.classList.add("thr");
    bodies.push(body);
    startLoop();
    if (body.tile) {
      lift(body);
      body.el.style.zIndex = window.__zTop = (window.__zTop || 1) + 1;
      if (!body.el.classList.contains("tdrag")) {
        body.el.classList.add("tdrag");
      }
      body.el.style.setProperty("--tp", "0");
      body.el.style.setProperty("--tq", "1");
      body.liftT = performance.now() - 1800;
    }
  });

  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return;

    var body = drag.P;
    var moved = drag.moved;
    var dragAngle = drag.ang || 0;

    drag = null;
    root.classList.remove("lg");
    if (moved || (body.held && body.held.moved)) {
      body.sup = true;
      setTimeout(function () {
        body.sup = false;
        restoreLink(body.el);
      }, 500);
    }

    if (!body.free) {
      var el = body.el;
      el.style.transition = "transform .5s cubic-bezier(.3,1.6,.5,1)";
      var angle = dragAngle;
      el.style.transform =
        "translate(0px,0px) rotate(" + angle + "rad) scale(1,1) rotate(" + -angle + "rad)";
      if (body.tile && el.classList.contains("tdrag")) {
        el.classList.add("tdret");
        el.style.setProperty("--tp", (body.ta || 0.78).toFixed(3));
        el.style.setProperty("--tq", "0");
      }

      setTimeout(function () {
        if (!body.free) cleanup(body, body.tile && el.classList.contains("tdrag"));
      }, 540);
      return;
    }

    var grab = body.held;
    body.held = null;
    if (grab && grab.moved) {
      if (window.__sfx) window.__sfx("throw", Math.hypot(body.vx, body.vy));
      var limit = Math.min(1, 3600 / (Math.hypot(body.vx, body.vy) || 1));
      body.vx *= limit;
      body.vy *= limit;
      body.om = clamp(body.om, -1500, 1500);
    }
  }

  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);

  function resetAll() {
    cancelAnimationFrame(raf);
    raf = 0;
    // dropped by this, so onUp won't do it
    if (drag) setTimeout(restoreLink.bind(null, drag.P.el), 500);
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

    document.querySelectorAll("#mosaic .mclone").forEach(function (clone) {
      clone.remove();
    });
    document.querySelectorAll(".view.thr").forEach(function (page) {
      page.classList.remove("thr");
    });
    if (window.__wpUpdate) window.__wpUpdate();
  }

  window.addEventListener("hashchange", resetAll);
  window.addEventListener("resize", resetAll);

  window.addEventListener("fxlow", function () {
    var els = targets.concat([].slice.call(document.querySelectorAll("#mosaic .mtile")));
    resetAll();
    els.forEach(function (el) {
      el.style.transition = "none";
      if (el.getAnimations) {
        el.getAnimations().forEach(function (anim) {
          anim.cancel();
        });
      }
    });

    void document.body.offsetWidth;
    els.forEach(function (el) {
      el.style.transition = "";
    });
  });

  document.querySelectorAll("#socials a.card,.rule,.chips .nt").forEach(function (el) {
    if (
      el.classList.contains("rule") &&
      matchMedia("(hover: none) and (pointer: coarse)").matches
    ) {
      return;
    }

    targets.push(el);
    el.classList.add("thr-t");
    el.addEventListener("pointerdown", onDown);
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
      true
    );
  });

  /* ---- Radio covers ---- */

  var radioPage = document.getElementById("radio");
  var NOT_FROM =
    "a,button,input,textarea,select,label,summary,.form,.btn,.field,#pill,#logo,header,#spot";
  var TOUCH_HOLD = 230;
  var pending = null;

  function tileAt(x, y) {
    var tiles = document.querySelectorAll("#mosaic .mtile");
    var found = null;
    for (var i = 0; i < tiles.length; i++) {
      var tile = tiles[i];
      if (tile.classList.contains("mclone")) continue;
      var box = tile.getBoundingClientRect();
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) found = tile;
    }

    return found;
  }

  // the veil's colour behind a tile, so a lifted cover starts out equally dimmed
  function tintAt(el) {
    var veil = document.querySelector("#radio .veil");
    var box = el.getBoundingClientRect();
    var veilBox = veil ? veil.getBoundingClientRect() : null;
    var depth =
      veilBox && veilBox.height
        ? Math.max(0, Math.min(1, (box.top + box.height / 2 - veilBox.top) / veilBox.height))
        : 0.5;
    var stops = [
      [0, 20, 15, 67, 0.48],
      [0.5, 22, 17, 78, 0.66],
      [1, 38, 32, 126, 0.88],
    ];
    var i = depth < 0.5 ? 0 : 1;
    var from = stops[i];
    var to = stops[i + 1];
    var mix = (depth - from[0]) / (to[0] - from[0]);
    var veilColor = [1, 2, 3, 4].map(function (k) {
      return from[k] + (to[k] - from[k]) * mix;
    });
    var veilAlpha = veilColor[3];
    var tint = [29, 24, 98];
    var tintAlpha = 0.36;
    var alpha = 1 - (1 - tintAlpha) * (1 - veilAlpha);
    var rgb = [0, 1, 2].map(function (k) {
      return Math.round((tint[k] * tintAlpha * (1 - veilAlpha) + veilColor[k] * veilAlpha) / alpha);
    });
    return { a: alpha, c: "rgb(" + rgb.join(",") + ")" };
  }

  function lift(body) {
    if (body.lifted) return;
    body.lifted = 1;
    body.liftT = performance.now();
    var el = body.el;
    var tint = tintAt(el);
    body.ta = tint.a;
    el.style.setProperty("--ta", tint.a.toFixed(3));
    el.style.setProperty("--tc", tint.c);
    el.style.zIndex = body.free ? (window.__zTop = (window.__zTop || 1) + 1) : "1";
    el.classList.add("tlift");
    if (!body.free) {
      el.classList.add("tdrag");
      el.style.setProperty("--tp", tint.a.toFixed(3));
      el.style.setProperty("--tq", "0");
    }
  }

  function grab(el, e) {
    var wasFree = el._p && el._p.free;
    if (e.pointerType === "mouse") {
      var focused = document.activeElement;
      if (focused && focused !== document.body && focused.blur) focused.blur();
    }
    onDown({
      currentTarget: el,
      button: 0,
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
    });

    var body = el._p;
    if (!drag || !body || drag.P !== body) return;
    if (!body.rounded) {
      body.rounded = 1;
      body.hp = roundedRect(body.w, body.h, 14);
    }
    body.tile = 1;
    if (wasFree) body.lifted = 1;
    else el.style.zIndex = "";
  }

  window.__thrHeld = function () {
    return !!drag;
  };

  function clearPending() {
    if (pending) {
      clearTimeout(pending.t);
      pending = null;
    }
  }

  window.addEventListener(
    "pointerdown",
    function (e) {
      clearPending();
      if (
        grabBlocked(e) ||
        document.querySelector("dialog[open]") ||
        window.__lowfx() ||
        e.button > 0 ||
        drag ||
        (window.__reqPopOpen && window.__reqPopOpen()) ||
        !radioPage ||
        !radioPage.classList.contains("on")
      ) {
        return;
      }

      if (
        (window.__logoHeld && window.__logoHeld()) ||
        (window.__logoHit && window.__logoHit(e.clientX, e.clientY))
      ) {
        return;
      }

      var target = e.target && e.target.closest ? e.target : null;
      if (target && target.closest(NOT_FROM)) return;
      var el = (target && target.closest(".mtile.thr-free")) || tileAt(e.clientX, e.clientY);
      if (!el || (el._p && el._p.ret)) return;
      if (e.pointerType === "touch") {
        var pointerId = e.pointerId;
        pending = {
          x: e.clientX,
          y: e.clientY,
          t: setTimeout(
            function () {
              var start = pending;
              pending = null;
              if (start && !drag && !(window.__logoHeld && window.__logoHeld())) {
                grab(el, {
                  pointerId: pointerId,
                  clientX: start.x,
                  clientY: start.y,
                  pointerType: "touch",
                });
              }
            },
            el._p && el._p.free ? 0 : TOUCH_HOLD
          ),
        };
      } else {
        if (e.pointerType === "mouse") e.preventDefault();
        grab(el, e);
      }
    },
    true
  );

  window.addEventListener(
    "pointermove",
    function (e) {
      if (pending && Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > 8) clearPending();
      if (
        drag &&
        drag.P &&
        drag.P.tile &&
        e.pointerId === drag.id &&
        (drag.moved || (drag.P.held && drag.P.held.moved))
      ) {
        lift(drag.P);
      }
    },
    true
  );

  window.addEventListener("pointerup", clearPending, true);
  window.addEventListener("pointercancel", clearPending, true);

  window.addEventListener(
    "touchmove",
    function (e) {
      if (drag && drag.P && drag.P.tile && e.cancelable) e.preventDefault();
    },
    { passive: false }
  );
})();
