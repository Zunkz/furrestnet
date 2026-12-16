(function () {
  // Snow theme only: the Worker puts data-theme="snow" on <html> (admin panel > Theme). Any other theme: do nothing.
  if (document.documentElement.getAttribute("data-theme") !== "snow") return;
  var cv = document.createElement("canvas"),
    cx = cv.getContext && cv.getContext("2d");
  if (!cx) return;
  if (window.__lowfx && window.__lowfx()) return;

  cv.id = "snow";
  cv.setAttribute("aria-hidden", "true");
  document.body.appendChild(cv);

  // The radio page's album mosaic + veil live inside #radio's own stacking context, so a canvas on <body>
  // would sit behind them. While radio is shown, move the canvas into #radio, right after the veil:
  // above the gradient/albums, below every button, heading and panel (.up / .wrap are z-index 1).
  function place() {
    var r = document.getElementById("radio"),
      veil = r && r.querySelector(".veil");
    if (r && veil && r.classList.contains("on")) {
      if (cv.parentNode !== r) r.insertBefore(cv, veil.nextSibling);
    } else if (cv.parentNode !== document.body) {
      document.body.appendChild(cv);
    }
  }
  place();
  var radioEl = document.getElementById("radio");
  if (radioEl && window.MutationObserver)
    new MutationObserver(place).observe(radioEl, { attributes: true, attributeFilter: ["class"] });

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
      var f = flakes[i];
      f.y += f.v * dt;
      f.x += wind * (0.3 + f.r * 0.25) * dt;
      f.rot += f.rv * dt;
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
