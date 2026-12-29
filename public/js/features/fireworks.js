// Background fireworks, on when <html> has data-fireworks (set by the Worker or the theme editor).
// Off for reduced motion and low-effects mode.
(function () {
  var root = document.documentElement;
  var reducedMotion = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  var TAU = Math.PI * 2;
  var GRAVITY = 70;
  var canvas = null;
  var copy = null;
  var ctx = null;
  var rockets = [];
  var sparks = [];
  var flashes = [];
  var W = 0;
  var H = 0;
  var raf = 0;
  var last = 0;
  var wait = 0;
  var clock = 0;
  var yearAt = 6;
  var shots = 0;
  var nextPicture = 0;

  function wanted() {
    return (
      root.hasAttribute("data-fireworks") &&
      !(reducedMotion && reducedMotion.matches) &&
      !(window.__lowfx && window.__lowfx())
    );
  }

  function rand(a, b) {
    return a + Math.random() * (b - a);
  }

  // well separated hues, so neighbouring bursts never look alike
  var HUES = [
    "#ff4d5e",
    "#ff8a3d",
    "#ffd23f",
    "#b6ff5c",
    "#3dffa0",
    "#35e8ff",
    "#4d9bff",
    "#8b6bff",
    "#d65cff",
    "#ff5cc8",
    "#ff9ecb",
    "#fff3d6",
  ];

  var GOLD = "#ffc14d";
  var WHITE = "#ffffff";
  var glows = {};
  var lastHue = 0;

  // a different colour from the one before
  function hue() {
    lastHue = (lastHue + 1 + ((Math.random() * (HUES.length - 1)) | 0)) % HUES.length;
    return HUES[lastHue];
  }

  // a soft dot, drawn once per colour and reused
  function glow(colour) {
    if (glows[colour]) return glows[colour];

    var dot = document.createElement("canvas");
    var dotCtx = dot.getContext("2d");
    var value = parseInt(colour.slice(1), 16);
    var rgb = (value >> 16) + "," + ((value >> 8) & 255) + "," + (value & 255);
    var gradient = dotCtx.createRadialGradient(32, 32, 0, 32, 32, 32);

    dot.width = dot.height = 64;
    gradient.addColorStop(0, "rgba(" + rgb + ",1)");
    gradient.addColorStop(0.25, "rgba(" + rgb + ",0.45)");
    gradient.addColorStop(1, "rgba(" + rgb + ",0)");
    dotCtx.fillStyle = gradient;
    dotCtx.fillRect(0, 0, 64, 64);
    return (glows[colour] = dot);
  }

  function stamp(colour, x, y, radius, alpha) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(glow(colour), x - radius, y - radius, radius * 2, radius * 2);
  }

  // the radio page's backdrop covers the first canvas, so it gets a copy of its own
  function place() {
    if (!canvas) return;
    var stars = document.getElementById("stars");
    if (!canvas.parentNode) {
      document.body.insertBefore(canvas, stars ? stars.nextSibling : document.body.firstChild);
    }
    var radioPage = document.getElementById("radio");
    var veil = radioPage && radioPage.querySelector(".veil");
    if (!veil) return;
    if (!copy) {
      copy = document.createElement("canvas");
      copy.id = "fireworksRadio";
      copy.setAttribute("aria-hidden", "true");
    }

    // under the snow, when that is in the radio page too
    var snow = document.getElementById("snow");
    var before = snow && snow.parentNode === radioPage ? snow : veil.nextSibling;
    if (before !== copy && copy.nextSibling !== before) radioPage.insertBefore(copy, before);
  }

  // keeps the copy lined up with the screen while the radio page scrolls
  function mirror() {
    var radioPage = copy && copy.parentNode;
    if (!radioPage) return;
    var box = radioPage.getBoundingClientRect();
    if (!box.height || box.bottom <= 0 || box.top >= H) return;
    var top = Math.max(0, -box.top);
    var target = copy.getContext("2d");
    copy.style.top = top + "px";
    target.clearRect(0, 0, copy.width, copy.height);
    target.drawImage(canvas, 0, Math.round((-(box.top + top) * canvas.height) / H));
  }

  function size() {
    if (!canvas) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = innerWidth;
    H = innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    if (copy) {
      copy.width = canvas.width;
      copy.height = canvas.height;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function launch() {
    var x = rand(W * 0.08, W * 0.92);
    var top = rand(H * 0.12, H * 0.48);
    var rise = H - top;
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
    var dot = {
      x: x,
      y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      t: life,
      life: life,
      c: colour,
      width: 3,
      gravity: GRAVITY,
      drag: 0.22,
      keep: 8,
      trail: [],
    };
    for (var key in extra) dot[key] = extra[key];
    sparks.push(dot);
  }

  // sparks evenly round a circle; round = true fills it in raggedly, like a real shell
  function shell(x, y, count, speed, colour, round, life, extra) {
    var turn = rand(0, TAU);
    for (var i = 0; i < count; i++) {
      var angle = turn + (i / count) * TAU + rand(-0.07, 0.07);
      var sparkSpeed = speed * (round ? Math.sqrt(Math.random()) * 0.7 + 0.35 : rand(0.95, 1.02));
      spark(
        x,
        y,
        angle,
        sparkSpeed,
        typeof colour === "function" ? colour(i) : colour,
        rand(life * 0.75, life * 1.15),
        extra
      );
    }
  }

  function burst(x, y) {
    var scale = W < 700 ? 0.65 : 1;
    var scaled = function (count) {
      return Math.round(count * scale);
    };
    var speed = rand(230, 350) * (W < 700 ? 0.65 : 1);
    var mainColour = hue();
    var otherColour = hue();
    var kind = (Math.random() * 6) | 0;

    flashes.push({ x: x, y: y, c: mainColour, t: 0.45, r: speed * 0.55 });
    if (kind === 0) {
      // two colours, with a white-hot heart
      shell(
        x,
        y,
        scaled(120),
        speed,
        function (i) {
          return i % 2 ? mainColour : otherColour;
        },
        true,
        1.7
      );

      shell(x, y, scaled(18), speed * 0.3, WHITE, true, 0.8, { width: 1.6 });
    } else if (kind === 1) {
      // ring inside a ring
      shell(x, y, scaled(72), speed, mainColour, false, 1.6);
      shell(x, y, scaled(44), speed * 0.55, otherColour, false, 1.5);
    } else if (kind === 2) {
      // golden willow: slow, long, drooping
      shell(x, y, scaled(70), speed * 0.8, GOLD, true, 2.7, {
        gravity: 55,
        drag: 0.3,
        keep: 18,
        width: 1.8,
      });

      shell(x, y, scaled(20), speed * 0.35, mainColour, true, 1.4);
    } else if (kind === 3) {
      // glitter: the sparks twinkle as they fade
      shell(x, y, scaled(120), speed, mainColour, true, 2, { glitter: true, keep: 4 });
    } else if (kind === 4) {
      // rainbow
      var turn = (Math.random() * HUES.length) | 0;
      var count = scaled(128);
      shell(
        x,
        y,
        count,
        speed,
        function (i) {
          return HUES[(turn + Math.floor((i / count) * 8)) % HUES.length];
        },
        true,
        1.7
      );
    } else {
      // palm: a few thick arms
      var arms = 9;
      var first = rand(0, TAU);
      for (var i = 0; i < arms; i++) {
        for (var j = 0; j < scaled(6); j++) {
          spark(
            x,
            y,
            first + (i / arms) * TAU + rand(-0.04, 0.04),
            speed * (0.55 + j * 0.11),
            j > 3 ? otherColour : mainColour,
            rand(1.5, 1.9),
            { width: 3, keep: 12 }
          );
        }
      }
    }
  }

  /* ---- Picture shells ---- */

  // drawn as lines in a box of about -1..1; emoji would look different on every device
  var PICTURES = ["paw", "cocktail", "champagne", "cheers", "popper"];

  // "2027": each digit is its outline, then its holes; 2 units tall, centred on 0,0
  var YEAR = [
    [
      [
        [-3.012, -0.932],
        [-2.947, -0.39],
        [-2.712, -0.489],
        [-2.535, -0.52],
        [-2.368, -0.503],
        [-2.313, -0.465],
        [-2.3, -0.417],
        [-2.378, -0.336],
        [-2.634, -0.213],
        [-2.804, -0.104],
        [-2.923, 0.012],
        [-2.988, 0.107],
        [-3.06, 0.325],
        [-3.049, 0.963],
        [-2.985, 0.983],
        [-2.426, 0.997],
        [-1.758, 0.986],
        [-1.748, 0.472],
        [-1.761, 0.441],
        [-2.412, 0.417],
        [-2.409, 0.342],
        [-2.368, 0.288],
        [-1.976, 0.056],
        [-1.877, -0.032],
        [-1.782, -0.172],
        [-1.741, -0.295],
        [-1.727, -0.462],
        [-1.744, -0.615],
        [-1.799, -0.765],
        [-1.84, -0.823],
        [-1.942, -0.908],
        [-2.078, -0.963],
        [-2.228, -0.99],
        [-2.589, -1.0],
      ],
    ],
    [
      [
        [-0.968, -0.99],
        [-1.118, -0.949],
        [-1.264, -0.867],
        [-1.397, -0.738],
        [-1.489, -0.584],
        [-1.547, -0.424],
        [-1.588, -0.203],
        [-1.595, 0.114],
        [-1.56, 0.414],
        [-1.516, 0.564],
        [-1.438, 0.714],
        [-1.359, 0.806],
        [-1.23, 0.898],
        [-0.957, 0.983],
        [-0.838, 0.997],
        [-0.552, 0.983],
        [-0.416, 0.939],
        [-0.256, 0.836],
        [-0.147, 0.714],
        [-0.051, 0.53],
        [0.003, 0.329],
        [0.027, 0.114],
        [0.027, -0.128],
        [-0.01, -0.428],
        [-0.055, -0.574],
        [-0.123, -0.707],
        [-0.296, -0.877],
        [-0.412, -0.935],
        [-0.559, -0.976],
        [-0.777, -1.0],
      ],
      [
        [-0.821, -0.431],
        [-0.736, -0.421],
        [-0.688, -0.37],
        [-0.647, -0.162],
        [-0.661, 0.298],
        [-0.702, 0.4],
        [-0.77, 0.434],
        [-0.831, 0.428],
        [-0.882, 0.38],
        [-0.923, 0.186],
        [-0.91, -0.308],
        [-0.876, -0.397],
      ],
    ],
    [
      [
        [0.235, -0.932],
        [0.3, -0.394],
        [0.535, -0.489],
        [0.712, -0.52],
        [0.879, -0.503],
        [0.934, -0.465],
        [0.947, -0.414],
        [0.869, -0.336],
        [0.613, -0.213],
        [0.457, -0.114],
        [0.337, -0.005],
        [0.256, 0.114],
        [0.211, 0.22],
        [0.184, 0.353],
        [0.198, 0.966],
        [0.262, 0.983],
        [0.818, 0.997],
        [1.496, 0.983],
        [1.499, 0.462],
        [1.486, 0.441],
        [0.835, 0.421],
        [0.838, 0.342],
        [0.896, 0.274],
        [1.261, 0.063],
        [1.366, -0.029],
        [1.445, -0.135],
        [1.489, -0.233],
        [1.516, -0.363],
        [1.503, -0.615],
        [1.448, -0.765],
        [1.404, -0.826],
        [1.305, -0.908],
        [1.169, -0.963],
        [1.019, -0.99],
        [0.658, -1.0],
      ],
    ],
    [
      [
        [3.039, -0.976],
        [1.612, -0.969],
        [1.622, -0.438],
        [2.337, -0.411],
        [2.068, 0.043],
        [1.888, 0.458],
        [1.853, 0.578],
        [1.853, 0.949],
        [1.871, 0.976],
        [2.15, 0.99],
        [2.579, 0.976],
        [2.593, 0.363],
        [2.743, -0.029],
        [3.056, -0.612],
        [3.056, -0.959],
      ],
    ],
  ];

  // dots every `gap` along a path; gap is in box units
  function path(out, points, colour, gap) {
    var left = 0;
    for (var i = 1; i < points.length; i++) {
      var from = points[i - 1];
      var dx = points[i][0] - from[0];
      var dy = points[i][1] - from[1];
      var len = Math.sqrt(dx * dx + dy * dy);

      for (var at = left; at < len; at += gap) {
        out.push([from[0] + (dx * at) / len, from[1] + (dy * at) / len, colour]);
      }
      left = at - len;
    }

    var end = points[points.length - 1];
    out.push([end[0], end[1], colour]);
  }

  function oval(x, y, rx, ry, tilt) {
    var out = [];
    var cos = Math.cos(tilt || 0);
    var sin = Math.sin(tilt || 0);

    for (var i = 0; i < 40; i++) {
      var u = Math.cos((i / 40) * TAU) * rx;
      var v = Math.sin((i / 40) * TAU) * ry;
      out.push([x + u * cos - v * sin, y + u * sin + v * cos]);
    }

    return out;
  }

  // rounds off a closed outline (Catmull-Rom through its points)
  function smooth(points) {
    var out = [];
    var count = points.length;
    for (var i = 0; i < count; i++) {
      for (var step = 0; step < 6; step++) {
        var t = step / 6;
        var near = [
          points[(i + count - 1) % count],
          points[i],
          points[(i + 1) % count],
          points[(i + 2) % count],
        ];
        out.push(
          [0, 1].map(function (axis) {
            return (
              0.5 *
              (2 * near[1][axis] +
                (near[2][axis] - near[0][axis]) * t +
                (2 * near[0][axis] - 5 * near[1][axis] + 4 * near[2][axis] - near[3][axis]) *
                  t *
                  t +
                (3 * near[1][axis] - near[0][axis] - 3 * near[2][axis] + near[3][axis]) * t * t * t)
            );
          })
        );
      }
    }

    return out;
  }

  // each design is a list of lines: { c: colour, p: points, open: true when the ends don't join }
  function picture(name) {
    if (name === "paw") {
      var colour = ["#ff9ecb", "#ff8a3d", "#35e8ff", "#d65cff"][(Math.random() * 4) | 0];
      return [
        {
          c: colour,
          p: smooth([
            [0, -0.1],
            [0.34, 0.08],
            [0.62, 0.5],
            [0.56, 0.86],
            [0.3, 0.96],
            [0, 0.84],
            [-0.3, 0.96],
            [-0.56, 0.86],
            [-0.62, 0.5],
            [-0.34, 0.08],
          ]),
        },
        { c: colour, p: oval(-0.78, -0.08, 0.19, 0.28, -0.45) },
        { c: colour, p: oval(-0.3, -0.62, 0.21, 0.32, -0.12) },
        { c: colour, p: oval(0.3, -0.62, 0.21, 0.32, 0.12) },
        { c: colour, p: oval(0.78, -0.08, 0.19, 0.28, 0.45) },
      ];
    }

    if (name === "cocktail") {
      var glass = "#cfefff";
      return [
        {
          c: glass,
          p: [
            [-0.92, -0.6],
            [0.92, -0.6],
            [0.08, 0.26],
            [0.08, 0.82],
            [0.5, 0.88],
            [0.5, 1],
            [-0.5, 1],
            [-0.5, 0.88],
            [-0.08, 0.82],
            [-0.08, 0.26],
          ],
        },
        {
          c: "#ff5cc8",
          p: [
            [-0.62, -0.38],
            [0.62, -0.38],
            [0, 0.25],
          ],
        },
        // the stick: up out of the glass, with an olive on it
        {
          c: "#ffd23f",
          open: true,
          p: [
            [0.02, -0.38],
            [0.24, -0.62],
          ],
        },
        {
          c: "#ffd23f",
          open: true,
          p: [
            [0.46, -0.84],
            [0.66, -1.05],
          ],
        },
        { c: "#b6ff5c", p: oval(0.35, -0.73, 0.17, 0.15, -0.8) },
      ];
    }

    if (name === "cheers") {
      // two flutes tipped together, with a clink above them
      var lines = [];
      [-1, 1].forEach(function (side) {
        var cos = Math.cos(-side * 0.3);
        var sin = Math.sin(-side * 0.3);
        var place = function (point) {
          return [
            point[0] * cos - point[1] * sin + side * 0.48,
            point[0] * sin + point[1] * cos + 0.15,
          ];
        };
        lines.push(
          {
            c: "#cfefff",
            p: [
              [-0.27, -0.78],
              [0.27, -0.78],
              [0.23, -0.2],
              [0.12, 0.08],
              [0.04, 0.16],
              [0.04, 0.72],
              [0.28, 0.78],
              [0.28, 0.86],
              [-0.28, 0.86],
              [-0.28, 0.78],
              [-0.04, 0.72],
              [-0.04, 0.16],
              [-0.12, 0.08],
              [-0.23, -0.2],
            ].map(place),
          },
          {
            c: "#ffd23f",
            open: true,
            p: [
              [-0.24, -0.46],
              [0.24, -0.46],
            ].map(place),
          }
        );
      });

      [
        [
          [0, -0.82],
          [0, -1.08],
        ],
        [
          [-0.13, -0.78],
          [-0.28, -0.98],
        ],
        [
          [0.13, -0.78],
          [0.28, -0.98],
        ],
      ].forEach(function (points) {
        lines.push({ c: "#fff3d6", open: true, p: points });
      });

      return lines;
    }

    if (name === "popper") {
      var out = [
        {
          c: "#ffd23f",
          p: [
            [-0.95, 0.95],
            [-0.48, -0.2],
            [0.2, 0.48],
          ],
        },
        {
          c: "#ff5cc8",
          open: true,
          p: [
            [-0.72, 0.39],
            [-0.39, 0.72],
          ],
        },
        { c: "#ffd23f", p: oval(-0.14, 0.14, 0.48, 0.14, Math.PI / 4) },
      ];
      // three curly streamers out of the mouth
      [
        ["#35e8ff", -1.85, 1.15],
        ["#ff5cc8", -0.8, 1.35],
        ["#b6ff5c", 0.12, 1.15],
      ].forEach(function (streamer) {
        var points = [];
        var dx = Math.cos(streamer[1]);
        var dy = Math.sin(streamer[1]);

        for (var at = 0.22; at <= streamer[2]; at += 0.04) {
          var wave = Math.sin((at - 0.22) * 13) * 0.085;
          points.push([-0.1 + dx * at - dy * wave, 0.1 + dy * at + dx * wave]);
        }
        out.push({ c: streamer[0], open: true, p: points });
      });

      [
        ["#ff8a3d", 0.02, -0.98],
        ["#d65cff", 0.74, -0.52],
        ["#35e8ff", 0.86, 0.5],
        ["#ffd23f", -0.72, -0.72],
      ].forEach(function (dot) {
        out.push({ c: dot[0], p: oval(dot[1], dot[2], 0.065, 0.065) });
      });

      return out;
    }

    // champagne: the bottle leans to the right and the cork has just popped
    var cos = Math.cos(0.6);
    var sin = Math.sin(0.6);
    var turn = function (point) {
      return [point[0] * cos - point[1] * sin - 0.28, point[0] * sin + point[1] * cos + 0.24];
    };
    var green = "#3dffa0";
    var gold = "#ffd23f";
    return [
      {
        c: green,
        p: [
          [-0.12, -0.66],
          [0.12, -0.66],
          [0.12, -0.26],
          [0.19, -0.1],
          [0.29, 0.06],
          [0.31, 0.2],
          [0.31, 0.84],
          [0.25, 0.92],
          [-0.25, 0.92],
          [-0.31, 0.84],
          [-0.31, 0.2],
          [-0.29, 0.06],
          [-0.19, -0.1],
          [-0.12, -0.26],
        ].map(turn),
      },
      {
        c: gold,
        open: true,
        p: [
          [-0.31, 0.32],
          [0.31, 0.32],
        ].map(turn),
      },
      {
        c: gold,
        open: true,
        p: [
          [-0.31, 0.66],
          [0.31, 0.66],
        ].map(turn),
      },
      {
        c: gold,
        open: true,
        p: [
          [-0.12, -0.45],
          [0.12, -0.45],
        ].map(turn),
      },
      {
        c: "#ffb27a",
        p: smooth([
          [0.68, -1.02],
          [0.9, -1.06],
          [0.92, -0.9],
          [0.83, -0.86],
          [0.84, -0.74],
          [0.72, -0.73],
          [0.72, -0.85],
          [0.65, -0.88],
        ]),
      },
      { c: "#fff3d6", p: oval(0.33, -0.68, 0.08, 0.08) },
      { c: "#fff3d6", p: oval(0.3, -0.98, 0.055, 0.055) },
      { c: "#fff3d6", p: oval(0.56, -0.55, 0.06, 0.06) },
      { c: "#fff3d6", p: oval(0.84, -0.46, 0.045, 0.045) },
    ];
  }

  // a shell that bursts into the design, hangs for a moment and crumbles away
  function paintLines(x, y, lines, size, life) {
    var gap = Math.max(0.055, 5 / size);
    flashes.push({ x: x, y: y, c: lines[0].c, t: 0.45, r: size * 1.5 });
    lines.forEach(function (line) {
      var dots = [];
      path(dots, line.open ? line.p : line.p.concat([line.p[0]]), line.c, gap);
      dots.forEach(function (dot) {
        var time = life * rand(0.7, 1.1);
        sparks.push({
          x: x,
          y: y,
          ox: x,
          oy: y,
          dx: (dot[0] + rand(-0.018, 0.018)) * size,
          dy: (dot[1] + rand(-0.018, 0.018)) * size,
          age: 0,
          t: time,
          life: time,
          c: dot[2],
          width: rand(0.8, 2),
          drift: rand(-9, 9),
          drop: rand(12, 45),
          glitter: true,
          keep: 9,
          trail: [],
        });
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
    rockets.push({
      x: x,
      y: H + 4,
      vx: 0,
      vy: -Math.sqrt(2 * GRAVITY * 3 * (H - top)),
      trail: [],
      c: hue(),
      shell: shell,
    });
  }

  // the middle is usually covered: pictures go to the sides, or the bottom on tall screens
  function tall() {
    return W < H * 0.8;
  }

  function launchPicture(name) {
    var size = pictureSize();
    var margin = size * 1.15;
    var x = tall()
      ? rand(margin, Math.max(margin, W - margin))
      : Math.max(margin, W * rand(0.1, 0.2));
    var y = tall() ? H - size * 1.25 : Math.max(size * 1.25, H * rand(0.2, 0.36));

    if (!tall() && Math.random() < 0.5) x = W - x;
    launchAt(x, y, function (x, y) {
      paintLines(x, y, picture(name), size, 3.2);
    });
  }

  // one rocket per digit, side by side, all bursting at the same moment
  function launchYear() {
    var half = Math.min(H * 0.1, W * 0.145);
    var top = tall() ? H - half * 1.6 : Math.max(half * 1.2, H * 0.165);
    YEAR.forEach(function (rings) {
      var xs = rings[0].map(function (point) {
        return point[0];
      });
      var mid = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2;
      var lines = rings.map(function (ring) {
        return {
          c: WHITE,
          p: ring.map(function (point) {
            return [point[0] - mid, point[1]];
          }),
        };
      });
      launchAt(W / 2 + mid * half, top, function (x, y) {
        paintLines(x, y, lines, half, 3.8);
      });
    });
  }

  // picks what goes up next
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

  /* ---- Drawing ---- */

  // thin, faint tail and a brighter, thicker front half
  function streak(dot, colour, alpha, width) {
    var len = dot.trail.length;
    if (!len) return;
    var mid = len >> 1;
    ctx.strokeStyle = colour;
    for (var half = 0; half < 2; half++) {
      var from = half ? mid : 0;
      var to = half ? len : mid;
      ctx.globalAlpha = alpha * (half ? 1 : 0.35);
      ctx.lineWidth = width * (half ? 1 : 0.5);
      ctx.beginPath();
      ctx.moveTo(dot.trail[from][0], dot.trail[from][1]);
      for (var i = from + 1; i <= to; i++) {
        var point = i < len ? dot.trail[i] : [dot.x, dot.y];
        ctx.lineTo(point[0], point[1]);
      }
      ctx.stroke();
    }
  }

  function move(dot, dt, gravity, drag, keep) {
    dot.trail.push([dot.x, dot.y]);
    if (dot.trail.length > keep) dot.trail.shift();
    dot.vx *= drag;
    dot.vy = dot.vy * drag + gravity * dt;
    dot.x += dot.vx * dt;
    dot.y += dot.vy * dt;
  }

  function step(now) {
    raf = 0;
    if (!canvas) return;
    if (!wanted()) return sync();
    if (document.hidden) {
      last = 0;
      return;
    }
    var dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
    var i, dot;
    last = now;
    wait -= dt;
    clock += dt;
    if (wait <= 0) show();
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (i = flashes.length - 1; i >= 0; i--) {
      dot = flashes[i];
      dot.t -= dt;
      if (dot.t <= 0) flashes.splice(i, 1);
      else stamp(dot.c, dot.x, dot.y, dot.r, (dot.t / 0.45) * 0.3);
    }

    for (i = rockets.length - 1; i >= 0; i--) {
      dot = rockets[i];
      move(dot, dt, GRAVITY * 3, 1, 9);
      streak(dot, GOLD, 0.7, 2.2);
      stamp(dot.c, dot.x, dot.y, 9, 0.9);
      if (dot.vy >= -25) {
        (dot.shell || burst)(dot.x, dot.y);
        rockets.splice(i, 1);
      }
    }

    for (i = sparks.length - 1; i >= 0; i--) {
      dot = sparks[i];
      dot.t -= dt;
      if (dot.t <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      if (dot.dx === undefined) {
        move(dot, dt, dot.gravity, Math.pow(dot.drag, dt), dot.keep);
      } else {
        dot.trail.push([dot.x, dot.y]);
        if (dot.trail.length > dot.keep) dot.trail.shift();
        dot.age += dt;

        // fast out of the blast, then slowing and starting to fall
        var out = 1 - Math.exp(-dot.age * 3.4);
        dot.x = dot.ox + dot.dx * out;
        dot.y = dot.oy + dot.dy * out + 2 * dot.age * dot.age;

        // then each spark drops away at its own pace
        var sag = Math.max(0, dot.age - 1.7);
        dot.x += dot.drift * sag;
        dot.y += dot.drop * sag * sag;
      }

      var left = dot.t / dot.life;
      var alpha = Math.min(1, left * 1.8);
      if (dot.dx !== undefined) alpha *= dot.age > 0.5 && Math.random() < 0.3 ? rand(0.2, 0.6) : 1;
      else if (dot.glitter && left < 0.65) alpha *= Math.random() < 0.5 ? 0.15 : 1;
      streak(dot, dot.c, alpha, dot.width);
      stamp(dot.c, dot.x, dot.y, dot.width * 3.5, alpha * 0.85);

      // the odd white crackle
      if (dot.dx !== undefined && Math.random() < 0.025) {
        stamp(WHITE, dot.x, dot.y, dot.width * 4, alpha);
      }
      // white-hot just after the burst
      if (left > 0.8) stamp(WHITE, dot.x, dot.y, dot.width * 1.8, (left - 0.8) * 4);
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    mirror();
    raf = requestAnimationFrame(step);
  }

  /* ---- Start and stop ---- */

  function start() {
    if (canvas && !raf && !document.hidden) {
      last = 0;
      raf = requestAnimationFrame(step);
    }
  }

  // creates or removes the canvas to match the current setting
  function sync() {
    if (wanted()) {
      if (!canvas) {
        canvas = document.createElement("canvas");
        ctx = canvas.getContext && canvas.getContext("2d");
        if (!ctx) {
          canvas = null;
          return;
        }
        canvas.id = "fireworks";
        canvas.setAttribute("aria-hidden", "true");
        place();
        size();
        wait = 0.4;
        clock = shots = nextPicture = 0;
        yearAt = 6;
      }

      start();
    } else if (canvas) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      [canvas, copy].forEach(function (el) {
        if (el && el.parentNode) el.parentNode.removeChild(el);
      });
      canvas = ctx = copy = null;
      rockets = [];
      sparks = [];
      flashes = [];
    }
  }

  if (window.MutationObserver) {
    new MutationObserver(sync).observe(root, {
      attributes: true,
      attributeFilter: ["data-fireworks"],
    });

    var radio = document.getElementById("radio");
    if (radio) {
      new MutationObserver(place).observe(radio, { attributes: true, attributeFilter: ["class"] });
    }
  }

  var resizeTimer = 0;

  addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(size, 150);
  });

  document.addEventListener("visibilitychange", start);
  addEventListener("fxlow", sync);
  if (reducedMotion && reducedMotion.addEventListener) {
    reducedMotion.addEventListener("change", sync);
  }
  sync();
})();
