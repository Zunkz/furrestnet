// Falling snow for the snow theme.
(function () {
  if (document.documentElement.getAttribute("data-theme") !== "snow") return;
  var canvas = document.createElement("canvas");
  var ctx = canvas.getContext && canvas.getContext("2d");
  if (!ctx) return;
  if (window.__lowfx && window.__lowfx()) return;

  canvas.id = "snow";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);

  // on the radio page the snow goes inside it, above the veil
  function place() {
    var radio = document.getElementById("radio");
    var veil = radio && radio.querySelector(".veil");
    if (radio && veil && radio.classList.contains("on")) {
      if (canvas.parentNode !== radio) radio.insertBefore(canvas, veil.nextSibling);
    } else if (canvas.parentNode !== document.body) {
      document.body.appendChild(canvas);
    }
  }

  place();
  var radioEl = document.getElementById("radio");
  if (radioEl && window.MutationObserver) {
    new MutationObserver(place).observe(radioEl, { attributes: true, attributeFilter: ["class"] });
  }

  var reducedMotion = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  var TAU = Math.PI * 2;
  var flakes = [];
  var W = 0;
  var H = 0;
  var dpr = 1;
  var raf = 0;
  var last = 0;
  var time = 0;
  var wind = 0;
  var dead = false;
  var resizeTimer = 0;

  function reduced() {
    return !!(reducedMotion && reducedMotion.matches);
  }

  function make(initial) {
    var depth = Math.random();
    var radius = 0.7 + depth * depth * 2.6;
    return {
      x: Math.random() * W,
      y: initial ? Math.random() * H : -8 - Math.random() * 40,
      r: radius,
      v: 16 + depth * 46 + Math.random() * 10,
      ph: Math.random() * TAU,
      sw: 6 + Math.random() * 18,
      sf: 0.4 + Math.random() * 0.9,
      a: 0.35 + depth * 0.55,
      c: radius > 2.7 && Math.random() < 0.55,
      rot: Math.random() * TAU,
      rv: (Math.random() - 0.5) * 1.2,
    };
  }

  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = innerWidth;
    H = innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var coarse = matchMedia("(pointer:coarse)").matches;
    var count = Math.round((W * H) / (coarse ? 14000 : 9500));
    count = Math.max(36, Math.min(coarse ? 70 : 130, count));
    while (flakes.length < count) flakes.push(make(true));
    if (flakes.length > count) flakes.length = count;
    for (var i = 0; i < flakes.length; i++) {
      if (flakes[i].x > W) flakes[i].x = Math.random() * W;
      if (flakes[i].y > H) flakes[i].y = Math.random() * H;
    }
  }

  // the biggest flakes are drawn as six-armed crystals
  function crystal(flake, x, y) {
    var arm = flake.r * 1.7;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(flake.rot);
    ctx.beginPath();
    for (var i = 0; i < 3; i++) {
      var angle = (i * Math.PI) / 3;
      var dx = Math.cos(angle) * arm;
      var dy = Math.sin(angle) * arm;

      ctx.moveTo(-dx, -dy);
      ctx.lineTo(dx, dy);
    }

    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    var i, flake, x, y;
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    for (i = 0; i < flakes.length; i++) {
      flake = flakes[i];
      x = flake.x + Math.sin(time * flake.sf + flake.ph) * flake.sw * 0.5;
      y = flake.y;
      ctx.globalAlpha = flake.a;
      if (flake.c) {
        crystal(flake, x, y);
      } else {
        ctx.beginPath();
        ctx.arc(x, y, flake.r, 0, TAU);
        ctx.fill();
      }
    }

    ctx.globalAlpha = 1;
  }

  function step(now) {
    raf = 0;
    if (dead) return;
    if (window.__lowfx && window.__lowfx()) return stop();
    if (document.hidden) {
      last = 0;
      return;
    }
    var dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
    last = now;
    time += dt;
    wind = Math.sin(time * 0.17) * 14 + Math.sin(time * 0.41) * 6;
    for (var i = 0; i < flakes.length; i++) {
      var flake = flakes[i];
      flake.y += flake.v * dt;
      flake.x += wind * (0.3 + flake.r * 0.25) * dt;
      flake.rot += flake.rv * dt;
      if (flake.y > H + 10 || flake.x < -40 || flake.x > W + 40) {
        var fresh = make(false);
        if (flake.x < -40) fresh.x = W + 20;
        else if (flake.x > W + 40) fresh.x = -20;
        flakes[i] = fresh;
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
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
  }

  size();
  draw();
  start();

  addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (dead) return;
      size();
      if (reduced()) draw();
    }, 150);
  });

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) start();
  });
  addEventListener("fxlow", stop);

  if (reducedMotion && reducedMotion.addEventListener) {
    reducedMotion.addEventListener("change", function () {
      if (reduced()) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        draw();
      } else {
        start();
      }
    });
  }
})();
