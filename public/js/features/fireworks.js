// Background fireworks, on when the live theme has them (<html data-fireworks>, set by the Worker; the theme editor toggles it on its preview).
// One canvas just above the stars and below the page. Off for reduced motion and low-effects mode.
(function () {
  var root = document.documentElement,
    rm = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null,
    TAU = Math.PI * 2,
    GRAVITY = 70,
    cv = null,
    copy = null,
    cx = null,
    rockets = [],
    sparks = [],
    W = 0,
    H = 0,
    raf = 0,
    last = 0,
    wait = 0;

  function wanted() {
    return root.hasAttribute("data-fireworks") && !(rm && rm.matches) && !(window.__lowfx && window.__lowfx());
  }

  function rand(a, b) {
    return a + Math.random() * (b - a);
  }

  // theme colours first, plus two warm ones so a burst stands out against the blue / violet page
  function colours() {
    var cs = getComputedStyle(root),
      out = ["#ffd36b", "#ff8fc7", "#ffffff"];
    ["accent2", "cyan", "lav"].forEach(function (k) {
      var v = cs.getPropertyValue("--tc-" + k).trim();
      if (v) out.push("rgb(" + v + ")");
    });
    return out;
  }

  // The radio page covers the body with its own backdrop, so it gets a second canvas inside it that copies the first.
  // (A canvas inside the radio page can't also reach the Music Index below it, hence two.)
  function place() {
    if (!cv) return;
    var stars = document.getElementById("stars");
    if (!cv.parentNode) document.body.insertBefore(cv, stars ? stars.nextSibling : document.body.firstChild);
    var r = document.getElementById("radio"),
      veil = r && r.querySelector(".veil");
    if (!veil) return;
    if (!copy) {
      copy = document.createElement("canvas");
      copy.id = "fireworksRadio";
      copy.setAttribute("aria-hidden", "true");
    }
    // under the snow, when that is in the radio page too
    var snow = document.getElementById("snow"),
      before = snow && snow.parentNode === r ? snow : veil.nextSibling;
    if (before !== copy && copy.nextSibling !== before) r.insertBefore(copy, before);
  }

  // keeps the copy lined up with the screen while the radio page scrolls
  function mirror() {
    var r = copy && copy.parentNode;
    if (!r) return;
    var box = r.getBoundingClientRect();
    if (!box.height || box.bottom <= 0 || box.top >= H) return;
    var top = Math.max(0, -box.top),
      to = copy.getContext("2d");
    copy.style.top = top + "px";
    to.clearRect(0, 0, copy.width, copy.height);
    to.drawImage(cv, 0, Math.round((-(box.top + top) * cv.height) / H));
  }

  function size() {
    if (!cv) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = innerWidth;
    H = innerHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    if (copy) {
      copy.width = cv.width;
      copy.height = cv.height;
    }
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function launch() {
    var x = rand(W * 0.08, W * 0.92),
      top = rand(H * 0.12, H * 0.48),
      rise = H - top;
    rockets.push({
      x: x,
      y: H + 4,
      vx: rand(-18, 18),
      vy: -Math.sqrt(2 * GRAVITY * 3 * rise),
      trail: [],
    });
  }

  function burst(x, y) {
    var list = colours(),
      c = list[(Math.random() * list.length) | 0],
      c2 = Math.random() < 0.35 ? list[(Math.random() * list.length) | 0] : c,
      small = W < 700,
      n = small ? 46 : 76,
      speed = rand(95, small ? 140 : 190),
      ring = Math.random() < 0.25;
    for (var i = 0; i < n; i++) {
      var a = (i / n) * TAU + rand(-0.08, 0.08),
        v = speed * (ring ? rand(0.94, 1) : Math.sqrt(Math.random()) * 0.85 + 0.2),
        life = rand(1.1, 1.9);
      sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: life, life: life, c: i % 2 ? c2 : c, trail: [] });
    }
  }

  function streak(p, colour, alpha, width) {
    var from = p.trail[0];
    if (!from) return;
    cx.globalAlpha = alpha;
    cx.strokeStyle = colour;
    cx.lineWidth = width;
    cx.beginPath();
    cx.moveTo(from[0], from[1]);
    for (var i = 1; i < p.trail.length; i++) cx.lineTo(p.trail[i][0], p.trail[i][1]);
    cx.lineTo(p.x, p.y);
    cx.stroke();
  }

  function move(p, dt, gravity, drag, keep) {
    p.trail.push([p.x, p.y]);
    if (p.trail.length > keep) p.trail.shift();
    p.vx *= drag;
    p.vy = p.vy * drag + gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }

  function step(ts) {
    raf = 0;
    if (!cv) return;
    if (!wanted()) return sync();
    if (document.hidden) {
      last = 0;
      return;
    }
    var dt = last ? Math.min((ts - last) / 1000, 0.05) : 0.016,
      i,
      p;
    last = ts;
    wait -= dt;
    if (wait <= 0) {
      launch();
      if (Math.random() < 0.18) launch();
      wait = rand(0.8, 2);
    }
    cx.clearRect(0, 0, W, H);
    cx.globalCompositeOperation = "lighter";
    cx.lineCap = "round";
    for (i = rockets.length - 1; i >= 0; i--) {
      p = rockets[i];
      move(p, dt, GRAVITY * 3, 1, 7);
      streak(p, "#ffe9b8", 0.55, 1.8);
      if (p.vy >= -25) {
        burst(p.x, p.y);
        rockets.splice(i, 1);
      }
    }
    var drag = Math.pow(0.22, dt);
    for (i = sparks.length - 1; i >= 0; i--) {
      p = sparks[i];
      p.t -= dt;
      if (p.t <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      move(p, dt, GRAVITY, drag, 6);
      var a = Math.min(1, (p.t / p.life) * 1.5);
      streak(p, p.c, a * 0.85, 2);
    }
    cx.globalAlpha = 1;
    cx.globalCompositeOperation = "source-over";
    mirror();
    raf = requestAnimationFrame(step);
  }

  function start() {
    if (cv && !raf && !document.hidden) {
      last = 0;
      raf = requestAnimationFrame(step);
    }
  }

  // creates or removes the canvas to match the current setting
  function sync() {
    if (wanted()) {
      if (!cv) {
        cv = document.createElement("canvas");
        cx = cv.getContext && cv.getContext("2d");
        if (!cx) {
          cv = null;
          return;
        }
        cv.id = "fireworks";
        cv.setAttribute("aria-hidden", "true");
        place();
        size();
        wait = 0.4;
      }
      start();
    } else if (cv) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      [cv, copy].forEach(function (el) {
        if (el && el.parentNode) el.parentNode.removeChild(el);
      });
      cv = cx = copy = null;
      rockets = [];
      sparks = [];
    }
  }

  if (window.MutationObserver) {
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ["data-fireworks"] });
    var radio = document.getElementById("radio");
    if (radio) new MutationObserver(place).observe(radio, { attributes: true, attributeFilter: ["class"] });
  }
  var resizeT = 0;
  addEventListener("resize", function () {
    clearTimeout(resizeT);
    resizeT = setTimeout(size, 150);
  });
  document.addEventListener("visibilitychange", start);
  addEventListener("fxlow", sync);
  if (rm && rm.addEventListener) rm.addEventListener("change", sync);
  sync();
})();
