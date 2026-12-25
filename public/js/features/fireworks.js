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
    flashes = [],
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

  // bright, well separated hues, so neighbouring bursts never look alike
  var HUES = ["#ff4d5e", "#ff8a3d", "#ffd23f", "#b6ff5c", "#3dffa0", "#35e8ff", "#4d9bff", "#8b6bff", "#d65cff", "#ff5cc8", "#ff9ecb", "#fff3d6"],
    GOLD = "#ffc14d",
    WHITE = "#ffffff",
    glows = {},
    lastHue = 0;

  // a different colour from the one before
  function hue() {
    lastHue = (lastHue + 1 + ((Math.random() * (HUES.length - 1)) | 0)) % HUES.length;
    return HUES[lastHue];
  }

  // a soft dot of one colour, drawn once and stamped wherever a glow is needed
  function glow(colour) {
    if (glows[colour]) return glows[colour];
    var c = document.createElement("canvas"),
      g = c.getContext("2d"),
      n = parseInt(colour.slice(1), 16),
      rgb = (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255),
      grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    c.width = c.height = 64;
    grad.addColorStop(0, "rgba(" + rgb + ",1)");
    grad.addColorStop(0.25, "rgba(" + rgb + ",0.45)");
    grad.addColorStop(1, "rgba(" + rgb + ",0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return (glows[colour] = c);
  }

  function stamp(colour, x, y, radius, alpha) {
    cx.globalAlpha = alpha;
    cx.drawImage(glow(colour), x - radius, y - radius, radius * 2, radius * 2);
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
      c: hue(),
    });
  }

  function spark(x, y, angle, speed, colour, life, extra) {
    var p = { x: x, y: y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, t: life, life: life, c: colour, width: 3, gravity: GRAVITY, drag: 0.22, keep: 8, trail: [] };
    for (var k in extra) p[k] = extra[k];
    sparks.push(p);
  }

  // n sparks evenly round a circle; round() gives the ragged, filled look of a real shell
  function shell(x, y, n, speed, colour, round, life, extra) {
    var turn = rand(0, TAU);
    for (var i = 0; i < n; i++) {
      var a = turn + (i / n) * TAU + rand(-0.07, 0.07),
        v = speed * (round ? Math.sqrt(Math.random()) * 0.7 + 0.35 : rand(0.95, 1.02));
      spark(x, y, a, v, typeof colour === "function" ? colour(i) : colour, rand(life * 0.75, life * 1.15), extra);
    }
  }

  function burst(x, y) {
    var scale = W < 700 ? 0.65 : 1,
      n = function (k) {
        return Math.round(k * scale);
      },
      speed = rand(230, 350) * (W < 700 ? 0.65 : 1),
      a = hue(),
      b = hue(),
      kind = (Math.random() * 6) | 0;
    flashes.push({ x: x, y: y, c: a, t: 0.45, r: speed * 0.55 });
    if (kind === 0) {
      // two colours, with a white-hot heart
      shell(x, y, n(120), speed, function (i) { return i % 2 ? a : b; }, true, 1.7);
      shell(x, y, n(18), speed * 0.3, WHITE, true, 0.8, { width: 1.6 });
    } else if (kind === 1) {
      // ring inside a ring
      shell(x, y, n(72), speed, a, false, 1.6);
      shell(x, y, n(44), speed * 0.55, b, false, 1.5);
    } else if (kind === 2) {
      // golden willow: slow, long, drooping
      shell(x, y, n(70), speed * 0.8, GOLD, true, 2.7, { gravity: 55, drag: 0.3, keep: 18, width: 1.8 });
      shell(x, y, n(20), speed * 0.35, a, true, 1.4);
    } else if (kind === 3) {
      // glitter: the sparks twinkle as they fade
      shell(x, y, n(120), speed, a, true, 2, { glitter: true, keep: 4 });
    } else if (kind === 4) {
      // rainbow
      var turn = (Math.random() * HUES.length) | 0, count = n(128);
      shell(x, y, count, speed, function (i) { return HUES[(turn + Math.floor((i / count) * 8)) % HUES.length]; }, true, 1.7);
    } else {
      // palm: a few thick arms
      var arms = 9, first = rand(0, TAU);
      for (var i = 0; i < arms; i++)
        for (var j = 0; j < n(6); j++)
          spark(x, y, first + (i / arms) * TAU + rand(-0.04, 0.04), speed * (0.55 + j * 0.11), j > 3 ? b : a, rand(1.5, 1.9), { width: 3, keep: 12 });
    }
  }

  // thin, faint tail and a brighter, thicker front half
  function streak(p, colour, alpha, width) {
    var len = p.trail.length;
    if (!len) return;
    var mid = len >> 1;
    cx.strokeStyle = colour;
    for (var half = 0; half < 2; half++) {
      var from = half ? mid : 0,
        to = half ? len : mid;
      cx.globalAlpha = alpha * (half ? 1 : 0.35);
      cx.lineWidth = width * (half ? 1 : 0.5);
      cx.beginPath();
      cx.moveTo(p.trail[from][0], p.trail[from][1]);
      for (var i = from + 1; i <= to; i++) {
        var q = i < len ? p.trail[i] : [p.x, p.y];
        cx.lineTo(q[0], q[1]);
      }
      cx.stroke();
    }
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
      if (Math.random() < 0.25) launch();
      wait = rand(0.7, 1.7);
    }
    cx.clearRect(0, 0, W, H);
    cx.globalCompositeOperation = "lighter";
    cx.lineCap = "round";
    cx.lineJoin = "round";
    for (i = flashes.length - 1; i >= 0; i--) {
      p = flashes[i];
      p.t -= dt;
      if (p.t <= 0) flashes.splice(i, 1);
      else stamp(p.c, p.x, p.y, p.r, (p.t / 0.45) * 0.3);
    }
    for (i = rockets.length - 1; i >= 0; i--) {
      p = rockets[i];
      move(p, dt, GRAVITY * 3, 1, 9);
      streak(p, GOLD, 0.7, 2.2);
      stamp(p.c, p.x, p.y, 9, 0.9);
      if (p.vy >= -25) {
        burst(p.x, p.y);
        rockets.splice(i, 1);
      }
    }
    for (i = sparks.length - 1; i >= 0; i--) {
      p = sparks[i];
      p.t -= dt;
      if (p.t <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      move(p, dt, p.gravity, Math.pow(p.drag, dt), p.keep);
      var left = p.t / p.life,
        a = Math.min(1, left * 1.8);
      if (p.glitter && left < 0.65) a *= Math.random() < 0.5 ? 0.15 : 1;
      streak(p, p.c, a, p.width);
      stamp(p.c, p.x, p.y, p.width * 4, a * 0.85);
      // white-hot just after the burst
      if (left > 0.8) stamp(WHITE, p.x, p.y, p.width * 1.8, (left - 0.8) * 4);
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
      flashes = [];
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
