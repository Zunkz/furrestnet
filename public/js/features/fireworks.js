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
    wait = 0,
    clock = 0,
    yearAt = 6,
    shots = 0,
    nextPicture = 0;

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

  // ---- picture shells: a paw, a cocktail, a champagne bottle and the year ----
  // Designs are lines in a box of about -1..1, so they look the same on every device (emoji fonts don't).
  var PICTURES = ["paw", "cocktail", "champagne", "cheers", "popper"],
    // "2027" in chunky lettering: each digit is its outline, then its holes. The whole word is 2 units tall, centred on 0,0.
    YEAR = [[[[-3.012,-0.932],[-2.947,-0.39],[-2.712,-0.489],[-2.535,-0.52],[-2.368,-0.503],[-2.313,-0.465],[-2.3,-0.417],[-2.378,-0.336],[-2.634,-0.213],[-2.804,-0.104],[-2.923,0.012],[-2.988,0.107],[-3.06,0.325],[-3.049,0.963],[-2.985,0.983],[-2.426,0.997],[-1.758,0.986],[-1.748,0.472],[-1.761,0.441],[-2.412,0.417],[-2.409,0.342],[-2.368,0.288],[-1.976,0.056],[-1.877,-0.032],[-1.782,-0.172],[-1.741,-0.295],[-1.727,-0.462],[-1.744,-0.615],[-1.799,-0.765],[-1.84,-0.823],[-1.942,-0.908],[-2.078,-0.963],[-2.228,-0.99],[-2.589,-1.0]]],[[[-0.968,-0.99],[-1.118,-0.949],[-1.264,-0.867],[-1.397,-0.738],[-1.489,-0.584],[-1.547,-0.424],[-1.588,-0.203],[-1.595,0.114],[-1.56,0.414],[-1.516,0.564],[-1.438,0.714],[-1.359,0.806],[-1.23,0.898],[-0.957,0.983],[-0.838,0.997],[-0.552,0.983],[-0.416,0.939],[-0.256,0.836],[-0.147,0.714],[-0.051,0.53],[0.003,0.329],[0.027,0.114],[0.027,-0.128],[-0.01,-0.428],[-0.055,-0.574],[-0.123,-0.707],[-0.296,-0.877],[-0.412,-0.935],[-0.559,-0.976],[-0.777,-1.0]],[[-0.821,-0.431],[-0.736,-0.421],[-0.688,-0.37],[-0.647,-0.162],[-0.661,0.298],[-0.702,0.4],[-0.77,0.434],[-0.831,0.428],[-0.882,0.38],[-0.923,0.186],[-0.91,-0.308],[-0.876,-0.397]]],[[[0.235,-0.932],[0.3,-0.394],[0.535,-0.489],[0.712,-0.52],[0.879,-0.503],[0.934,-0.465],[0.947,-0.414],[0.869,-0.336],[0.613,-0.213],[0.457,-0.114],[0.337,-0.005],[0.256,0.114],[0.211,0.22],[0.184,0.353],[0.198,0.966],[0.262,0.983],[0.818,0.997],[1.496,0.983],[1.499,0.462],[1.486,0.441],[0.835,0.421],[0.838,0.342],[0.896,0.274],[1.261,0.063],[1.366,-0.029],[1.445,-0.135],[1.489,-0.233],[1.516,-0.363],[1.503,-0.615],[1.448,-0.765],[1.404,-0.826],[1.305,-0.908],[1.169,-0.963],[1.019,-0.99],[0.658,-1.0]]],[[[3.039,-0.976],[1.612,-0.969],[1.622,-0.438],[2.337,-0.411],[2.068,0.043],[1.888,0.458],[1.853,0.578],[1.853,0.949],[1.871,0.976],[2.15,0.99],[2.579,0.976],[2.593,0.363],[2.743,-0.029],[3.056,-0.612],[3.056,-0.959]]]];

  // dots every `gap` along a path; gap is in box units
  function path(out, points, colour, gap) {
    var left = 0;
    for (var i = 1; i < points.length; i++) {
      var a = points[i - 1],
        dx = points[i][0] - a[0],
        dy = points[i][1] - a[1],
        len = Math.sqrt(dx * dx + dy * dy);
      for (var d = left; d < len; d += gap) out.push([a[0] + (dx * d) / len, a[1] + (dy * d) / len, colour]);
      left = d - len;
    }
    var end = points[points.length - 1];
    out.push([end[0], end[1], colour]);
  }

  function oval(x, y, rx, ry, tilt) {
    var out = [],
      cos = Math.cos(tilt || 0),
      sin = Math.sin(tilt || 0);
    for (var i = 0; i < 40; i++) {
      var u = Math.cos((i / 40) * TAU) * rx,
        v = Math.sin((i / 40) * TAU) * ry;
      out.push([x + u * cos - v * sin, y + u * sin + v * cos]);
    }
    return out;
  }

  // rounds off a closed outline (Catmull-Rom through its points)
  function smooth(q) {
    var out = [],
      n = q.length;
    for (var i = 0; i < n; i++)
      for (var k = 0; k < 6; k++) {
        var t = k / 6,
          p = [q[(i + n - 1) % n], q[i], q[(i + 1) % n], q[(i + 2) % n]];
        out.push(
          [0, 1].map(function (j) {
            return 0.5 * (2 * p[1][j] + (p[2][j] - p[0][j]) * t + (2 * p[0][j] - 5 * p[1][j] + 4 * p[2][j] - p[3][j]) * t * t + (3 * p[1][j] - p[0][j] - 3 * p[2][j] + p[3][j]) * t * t * t);
          })
        );
      }
    return out;
  }

  // each design is a list of lines: { c: colour, p: points, open: true when the ends don't join }
  function picture(name) {
    if (name === "paw") {
      var c = ["#ff9ecb", "#ff8a3d", "#35e8ff", "#d65cff"][(Math.random() * 4) | 0];
      return [
        { c: c, p: smooth([[0, -0.1], [0.34, 0.08], [0.62, 0.5], [0.56, 0.86], [0.3, 0.96], [0, 0.84], [-0.3, 0.96], [-0.56, 0.86], [-0.62, 0.5], [-0.34, 0.08]]) },
        { c: c, p: oval(-0.78, -0.08, 0.19, 0.28, -0.45) },
        { c: c, p: oval(-0.3, -0.62, 0.21, 0.32, -0.12) },
        { c: c, p: oval(0.3, -0.62, 0.21, 0.32, 0.12) },
        { c: c, p: oval(0.78, -0.08, 0.19, 0.28, 0.45) },
      ];
    }
    if (name === "cocktail") {
      var glass = "#cfefff";
      return [
        { c: glass, p: [[-0.92, -0.6], [0.92, -0.6], [0.08, 0.26], [0.08, 0.82], [0.5, 0.88], [0.5, 1], [-0.5, 1], [-0.5, 0.88], [-0.08, 0.82], [-0.08, 0.26]] },
        { c: "#ff5cc8", p: [[-0.62, -0.38], [0.62, -0.38], [0, 0.25]] },
        // the stick: up out of the glass, with an olive on it
        { c: "#ffd23f", open: true, p: [[0.02, -0.38], [0.24, -0.62]] },
        { c: "#ffd23f", open: true, p: [[0.46, -0.84], [0.66, -1.05]] },
        { c: "#b6ff5c", p: oval(0.35, -0.73, 0.17, 0.15, -0.8) },
      ];
    }
    if (name === "cheers") {
      // two flutes tipped together, with a clink above them
      var lines = [];
      [-1, 1].forEach(function (side) {
        var c = Math.cos(-side * 0.3),
          n = Math.sin(-side * 0.3),
          place = function (q) {
            return [q[0] * c - q[1] * n + side * 0.48, q[0] * n + q[1] * c + 0.15];
          };
        lines.push(
          { c: "#cfefff", p: [[-0.27, -0.78], [0.27, -0.78], [0.23, -0.2], [0.12, 0.08], [0.04, 0.16], [0.04, 0.72], [0.28, 0.78], [0.28, 0.86], [-0.28, 0.86], [-0.28, 0.78], [-0.04, 0.72], [-0.04, 0.16], [-0.12, 0.08], [-0.23, -0.2]].map(place) },
          { c: "#ffd23f", open: true, p: [[-0.24, -0.46], [0.24, -0.46]].map(place) }
        );
      });
      [[[0, -0.82], [0, -1.08]], [[-0.13, -0.78], [-0.28, -0.98]], [[0.13, -0.78], [0.28, -0.98]]].forEach(function (p) {
        lines.push({ c: "#fff3d6", open: true, p: p });
      });
      return lines;
    }
    if (name === "popper") {
      var out = [
        { c: "#ffd23f", p: [[-0.95, 0.95], [-0.48, -0.2], [0.2, 0.48]] },
        { c: "#ff5cc8", open: true, p: [[-0.72, 0.39], [-0.39, 0.72]] },
        { c: "#ffd23f", p: oval(-0.14, 0.14, 0.48, 0.14, Math.PI / 4) },
      ];
      // three curly streamers out of the mouth
      [["#35e8ff", -1.85, 1.15], ["#ff5cc8", -0.8, 1.35], ["#b6ff5c", 0.12, 1.15]].forEach(function (a) {
        var p = [],
          dx = Math.cos(a[1]),
          dy = Math.sin(a[1]);
        for (var d = 0.22; d <= a[2]; d += 0.04) {
          var w = Math.sin((d - 0.22) * 13) * 0.085;
          p.push([-0.1 + dx * d - dy * w, 0.1 + dy * d + dx * w]);
        }
        out.push({ c: a[0], open: true, p: p });
      });
      [["#ff8a3d", 0.02, -0.98], ["#d65cff", 0.74, -0.52], ["#35e8ff", 0.86, 0.5], ["#ffd23f", -0.72, -0.72]].forEach(function (d) {
        out.push({ c: d[0], p: oval(d[1], d[2], 0.065, 0.065) });
      });
      return out;
    }
    // champagne: the bottle leans to the right and the cork has just popped
    var cos = Math.cos(0.6),
      sin = Math.sin(0.6),
      turn = function (q) {
        return [q[0] * cos - q[1] * sin - 0.28, q[0] * sin + q[1] * cos + 0.24];
      },
      green = "#3dffa0",
      gold = "#ffd23f";
    return [
      { c: green, p: [[-0.12, -0.66], [0.12, -0.66], [0.12, -0.26], [0.19, -0.1], [0.29, 0.06], [0.31, 0.2], [0.31, 0.84], [0.25, 0.92], [-0.25, 0.92], [-0.31, 0.84], [-0.31, 0.2], [-0.29, 0.06], [-0.19, -0.1], [-0.12, -0.26]].map(turn) },
      { c: gold, open: true, p: [[-0.31, 0.32], [0.31, 0.32]].map(turn) },
      { c: gold, open: true, p: [[-0.31, 0.66], [0.31, 0.66]].map(turn) },
      { c: gold, open: true, p: [[-0.12, -0.45], [0.12, -0.45]].map(turn) },
      { c: "#ffb27a", p: smooth([[0.68, -1.02], [0.9, -1.06], [0.92, -0.9], [0.83, -0.86], [0.84, -0.74], [0.72, -0.73], [0.72, -0.85], [0.65, -0.88]]) },
      { c: "#fff3d6", p: oval(0.33, -0.68, 0.08, 0.08) },
      { c: "#fff3d6", p: oval(0.3, -0.98, 0.055, 0.055) },
      { c: "#fff3d6", p: oval(0.56, -0.55, 0.06, 0.06) },
      { c: "#fff3d6", p: oval(0.84, -0.46, 0.045, 0.045) },
    ];
  }

  // a shell that bursts into the design: uneven, twinkling sparks that hang for a moment and then crumble away
  function paintLines(x, y, lines, size, life) {
    var gap = Math.max(0.055, 5 / size);
    flashes.push({ x: x, y: y, c: lines[0].c, t: 0.45, r: size * 1.5 });
    lines.forEach(function (line) {
      var dots = [];
      path(dots, line.open ? line.p : line.p.concat([line.p[0]]), line.c, gap);
      dots.forEach(function (d) {
        var t = life * rand(0.7, 1.1);
        sparks.push({ x: x, y: y, ox: x, oy: y, dx: (d[0] + rand(-0.018, 0.018)) * size, dy: (d[1] + rand(-0.018, 0.018)) * size, age: 0, t: t, life: t, c: d[2], width: rand(0.8, 2), drift: rand(-9, 9), drop: rand(12, 45), glitter: true, keep: 9, trail: [] });
      });
    });
    // loose sparks flying through and past the shape
    shell(x, y, 36, size * 2, lines[0].c, true, 1.1, { width: 1.3, keep: 12 });
    shell(x, y, 16, size * 1.1, WHITE, true, 0.7, { width: 1 });
  }

  function pictureSize() {
    return Math.min(W * 0.24, H * 0.17);
  }

  function launchAt(x, top, shell) {
    rockets.push({ x: x, y: H + 4, vx: 0, vy: -Math.sqrt(2 * GRAVITY * 3 * (H - top)), trail: [], c: hue(), shell: shell });
  }

  // the middle of the screen is usually covered, so pictures open in clear sky: the sides on wide screens, the foot of tall ones
  function tall() {
    return W < H * 0.8;
  }

  function launchPicture(name) {
    var size = pictureSize(),
      margin = size * 1.15,
      x = tall() ? rand(margin, Math.max(margin, W - margin)) : Math.max(margin, W * rand(0.1, 0.2)),
      y = tall() ? H - size * 1.25 : Math.max(size * 1.25, H * rand(0.2, 0.36));
    if (!tall() && Math.random() < 0.5) x = W - x;
    launchAt(x, y, function (x, y) {
      paintLines(x, y, picture(name), size, 3.2);
    });
  }

  // one rocket per digit, side by side, all bursting at the same moment
  function launchYear() {
    var half = Math.min(H * 0.1, W * 0.145),
      top = tall() ? H - half * 1.6 : Math.max(half * 1.2, H * 0.165);
    YEAR.forEach(function (rings) {
      var xs = rings[0].map(function (q) { return q[0]; }),
        mid = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2;
      var lines = rings.map(function (ring) {
        return { c: WHITE, p: ring.map(function (q) { return [q[0] - mid, q[1]]; }) };
      });
      launchAt(W / 2 + mid * half, top, function (x, y) {
        paintLines(x, y, lines, half, 3.8);
      });
    });
  }

  // decides what goes up next: mostly ordinary shells, a picture now and then, the year every so often
  function show() {
    if (clock >= yearAt) {
      launchYear();
      yearAt = clock + 24;
      wait = 5; // leave the sky clear while it can be read
    } else if (++shots % 3 === 0) {
      launchPicture(PICTURES[nextPicture++ % PICTURES.length]);
      wait = rand(1.8, 2.4);
    } else {
      launch();
      if (Math.random() < 0.25) launch();
      wait = rand(0.7, 1.7);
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
    clock += dt;
    if (wait <= 0) show();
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
        (p.shell || burst)(p.x, p.y);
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
      if (p.dx === undefined) move(p, dt, p.gravity, Math.pow(p.drag, dt), p.keep);
      else {
        p.trail.push([p.x, p.y]);
        if (p.trail.length > p.keep) p.trail.shift();
        p.age += dt;
        // fast out of the blast, slowing, still spreading and starting to fall
        var out = 1 - Math.exp(-p.age * 3.4);
        p.x = p.ox + p.dx * out;
        p.y = p.oy + p.dy * out + 2 * p.age * p.age;
        // after hanging in place, each spark drops away at its own pace
        var sag = Math.max(0, p.age - 1.7);
        p.x += p.drift * sag;
        p.y += p.drop * sag * sag;
      }
      var left = p.t / p.life,
        a = Math.min(1, left * 1.8);
      if (p.dx !== undefined) a *= p.age > 0.5 && Math.random() < 0.3 ? rand(0.2, 0.6) : 1;
      else if (p.glitter && left < 0.65) a *= Math.random() < 0.5 ? 0.15 : 1;
      streak(p, p.c, a, p.width);
      stamp(p.c, p.x, p.y, p.width * 3.5, a * 0.85);
      // the odd white crackle
      if (p.dx !== undefined && Math.random() < 0.025) stamp(WHITE, p.x, p.y, p.width * 4, a);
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
        clock = shots = nextPicture = 0;
        yearAt = 6;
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
