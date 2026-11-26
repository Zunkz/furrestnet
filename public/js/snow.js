(function () {
  var cv = document.createElement("canvas"),
    cx = cv.getContext && cv.getContext("2d");
  if (!cx) return;
  if (window.__lowfx && window.__lowfx()) return;

  cv.id = "snow";
  cv.setAttribute("aria-hidden", "true");
  document.body.appendChild(cv);

  var rm = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null,
    TAU = Math.PI * 2,
    flakes = [],
    W = 0,
    H = 0,
    dpr = 1,
    raf = 0,
    last = 0,
    t = 0,
    wind = 0,
    px = -9999,
    py = -9999,
    dead = false,
    resizeT = 0;

  function reduced() {
    return !!(rm && rm.matches);
  }

  function make(initial) {
    var z = Math.random(),
      r = 0.7 + z * z * 2.6;
    return {
      x: Math.random() * W,
      y: initial ? Math.random() * H : -8 - Math.random() * 40,
      r: r,
      v: 16 + z * 46 + Math.random() * 10,
      ph: Math.random() * TAU,
      sw: 6 + Math.random() * 18,
      sf: 0.4 + Math.random() * 0.9,
      a: 0.35 + z * 0.55,
      c: r > 2.7 && Math.random() < 0.55,
      rot: Math.random() * TAU,
      rv: (Math.random() - 0.5) * 1.2,
    };
  }

  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = innerWidth;
    H = innerHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var coarse = matchMedia("(pointer:coarse)").matches,
      n = Math.round((W * H) / (coarse ? 14000 : 9500));
    n = Math.max(36, Math.min(coarse ? 70 : 130, n));
    while (flakes.length < n) flakes.push(make(true));
    if (flakes.length > n) flakes.length = n;
    for (var i = 0; i < flakes.length; i++) {
      if (flakes[i].x > W) flakes[i].x = Math.random() * W;
      if (flakes[i].y > H) flakes[i].y = Math.random() * H;
    }
  }

  function crystal(f, x, y) {
    var R = f.r * 1.7;
    cx.save();
    cx.translate(x, y);
    cx.rotate(f.rot);
    cx.beginPath();
    for (var k = 0; k < 3; k++) {
      var a = (k * Math.PI) / 3,
        dx = Math.cos(a) * R,
        dy = Math.sin(a) * R;
      cx.moveTo(-dx, -dy);
      cx.lineTo(dx, dy);
    }
    cx.stroke();
    cx.restore();
  }

  function draw() {
    cx.clearRect(0, 0, W, H);
    var i, f, x, y;
    cx.fillStyle = "#fff";
    cx.strokeStyle = "#fff";
    cx.lineWidth = 1;
    for (i = 0; i < flakes.length; i++) {
      f = flakes[i];
      x = f.x + Math.sin(t * f.sf + f.ph) * f.sw * 0.5;
      y = f.y;
      cx.globalAlpha = f.a;
      if (f.c) crystal(f, x, y);
      else {
        cx.beginPath();
        cx.arc(x, y, f.r, 0, TAU);
        cx.fill();
      }
    }
    cx.globalAlpha = 1;
  }

  function step(ts) {
    raf = 0;
    if (dead) return;
    if (window.__lowfx && window.__lowfx()) return stop();
    if (document.hidden) {
      last = 0;
      return;
    }
    var dt = last ? Math.min((ts - last) / 1000, 0.05) : 0.016;
    last = ts;
    t += dt;
    wind = Math.sin(t * 0.17) * 14 + Math.sin(t * 0.41) * 6;
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i],
        dx = f.x - px,
        dy = f.y - py,
        d2 = dx * dx + dy * dy;
      f.y += f.v * dt;
      f.x += wind * (0.3 + f.r * 0.25) * dt;
      f.rot += f.rv * dt;
      if (d2 < 9000 && d2 > 1) {
        var d = Math.sqrt(d2),
          push = (1 - d / 95) * 140 * dt;
        f.x += (dx / d) * push;
        f.y += (dy / d) * push * 0.5;
      }
      if (f.y > H + 10 || f.x < -40 || f.x > W + 40) {
        var n = make(false);
        if (f.x < -40) n.x = W + 20;
        else if (f.x > W + 40) n.x = -20;
        flakes[i] = n;
      }
    }
    draw();
    raf = requestAnimationFrame(step);
  }

  function start() {
    if (dead || raf) return;
    if (reduced()) {
      draw();
      return;
    }
    last = 0;
    raf = requestAnimationFrame(step);
  }

  function stop() {
    dead = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (cv.parentNode) cv.parentNode.removeChild(cv);
  }

  size();
  draw();
  start();

  addEventListener("resize", function () {
    clearTimeout(resizeT);
    resizeT = setTimeout(function () {
      if (dead) return;
      size();
      if (reduced()) draw();
    }, 150);
  });
  addEventListener(
    "pointermove",
    function (e) {
      if (e.pointerType === "mouse") {
        px = e.clientX;
        py = e.clientY;
      }
    },
    { passive: true },
  );
  document.addEventListener("pointerleave", function () {
    px = py = -9999;
  });
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) start();
  });
  addEventListener("fxlow", stop);
  if (rm && rm.addEventListener)
    rm.addEventListener("change", function () {
      if (reduced()) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        draw();
      } else start();
    });
})();
