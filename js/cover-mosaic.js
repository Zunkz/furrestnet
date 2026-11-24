/* ============================================================
   Cover mosaic: the grid of album covers behind the Radio page (covers come from js/data/covers.js).
   ============================================================ */

(function () {
  var rd = document.getElementById("radio"),
    m = document.getElementById("mosaic");
  if (!rd || !m) return;
  /* The covers live in a few sprite sheets (the "atlas", made by tools/make-atlas.py). A tile is a plain box whose background is a window onto one sheet: the sheet's width is set to (sheet width / cover size) x the tile's own width, and the window is placed with a percentage, so tiles of any size (and tiles that glide between sizes while the window is resized) always show exactly their cover with no per-tile maths. */
  var CFG = window.FURREST_ART,
    SH = (CFG && CFG.sheets) || [],
    SIZE = CFG ? CFG.size : 0,
    CELL = CFG ? CFG.size + 2 * CFG.pad : 0,
    ART = [], // ART[a] = { s: sheet number, p: background-position of cover a }
    tok = 0,
    GAP = 10,
    reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;
  /* background-position percentages: offset / (sheet size - cover size), so the cover's own pixels (past its pad) line up with the tile's edges */
  function pct(off, span) {
    return +((off / (span - SIZE || 1)) * 100).toFixed(4) + "%";
  }
  SH.forEach(function (sh, s) {
    for (var k = 0; k < sh.n; k++)
      ART.push({
        s: s,
        p:
          pct((k % CFG.cols) * CELL + CFG.pad, sh.w) +
          " " +
          pct(Math.floor(k / CFG.cols) * CELL + CFG.pad, sh.h),
      });
  });
  /* one rule per sheet: which file it is and how big it is drawn (written again if a download has to be retried) */
  var urlOf = SH.map(function (sh) {
      return sh.src;
    }),
    st = document.createElement("style");
  function writeCss() {
    var css = "";
    SH.forEach(function (sh, s) {
      css +=
        ".mosaic .mc.s" +
        s +
        '{background-image:url("' +
        urlOf[s] +
        '");background-size:' +
        (sh.w / SIZE) * 100 +
        "% " +
        (sh.h / SIZE) * 100 +
        "%}";
    });
    st.textContent = css;
  }
  if (ART.length) {
    writeCss();
    document.head.appendChild(st);
  }
  /* Sheets arrive one at a time. A page visit starts from one random sheet (so one request, and a different set of covers each time); the others are fetched quietly afterwards and only then do covers from them start swapping in. */
  var ready = [], // ready[s]: sheet s is downloaded and decoded, safe to show
    loading = [],
    cur = 0, // the sheet the current grid was built from
    preloading = false;
  function loadSheet(s) {
    if (ready[s]) return Promise.resolve(true);
    if (!loading[s])
      loading[s] = new Promise(function (res) {
        /* a failed download is retried (1 s, 3 s, 8 s later) under a fresh address, because the browser remembers a failed one and would keep the tiles blank */
        (function attempt(n) {
          var im = new Image();
          im.decoding = "async";
          im.onerror = function () {
            if (n >= 3) return res(false);
            setTimeout(
              function () {
                if (!/^data:/.test(SH[s].src))
                  urlOf[s] = SH[s].src + "?retry=" + (n + 1);
                writeCss();
                attempt(n + 1);
              },
              [1000, 3000, 8000][n],
            );
          };
          im.onload = function () {
            (im.decode ? im.decode() : Promise.resolve()).then(
              function () {
                res(true);
              },
              function () {
                res(true);
              },
            );
          };
          im.src = urlOf[s];
        })(0);
      }).then(function (ok) {
        if (ok) ready[s] = true;
        else loading[s] = 0; /* gave up: allow another try next time */
        return ok;
      });
    return loading[s];
  }
  function usable(a) {
    var s = ART[a].s;
    return !!ready[s] || s === cur;
  }
  function poolSize() {
    var n = 0,
      a;
    for (a = 0; a < ART.length; a++) if (usable(a)) n++;
    return n;
  }
  function preloadRest() {
    var c = navigator.connection;
    if (preloading || (c && c.saveData)) return;
    preloading = true;
    (function next(s) {
      /* the cheap-effects mode never swaps covers, so it never needs the other sheets */
      if (s >= SH.length || window.__lowfx() || !rd.classList.contains("on")) {
        preloading = false;
        return;
      }
      loadSheet(s).then(function () {
        setTimeout(function () {
          next(s + 1);
        }, 400);
      });
    })(0);
  }
  function show() {
    var t = ++tok;
    m.classList.remove("rdy");
    Promise.race([
      loadSheet(cur),
      new Promise(function (r) {
        setTimeout(r, 2500);
      }),
    ]).then(function () {
      if (t !== tok || !rd.classList.contains("on")) return;
      setTimeout(preloadRest, 1200);
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          if (t === tok) m.classList.add("rdy");
        });
      });
    });
  }
  /* Static grid of album covers (no drifting). Every so often one random tile crossfades to a different random cover that is not on screen anywhere else. */
  var tiles = [],
    inUse = {},
    size = 0,
    W = 0,
    H = 0,
    timer = 0,
    rt = 0,
    built = false;
  function pitch() {
    return size + GAP;
  }
  function pickSize(w, h) {
    var s,
      p,
      cap = Math.min(poolSize() - 6, 96);
    for (s = 140; s < 900; s += 10) {
      p = s + GAP;
      if (Math.ceil(h / p) * Math.ceil(w / p) <= cap) return s;
    }
    return 900;
  }
  function measure() {
    W = m.clientWidth;
    H = m.clientHeight;
    return W > 0 && H > 0;
  }
  function pick() {
    var free = [],
      i;
    for (i = 0; i < ART.length; i++) if (!inUse[i] && usable(i)) free.push(i);
    return free.length ? free[Math.floor(Math.random() * free.length)] : -1;
  }
  /* one cover: a box showing its window of the sheet (the sheet itself comes from the .s0 / .s1 / ... class, see the stylesheet written above) */
  function mkImg(a) {
    var im = document.createElement("div");
    im.className = "mc s" + ART[a].s;
    im.style.backgroundPosition = ART[a].p;
    return im;
  }
  function clear() {
    m.textContent = "";
    tiles = [];
    inUse = {};
  }
  var bt = 0,
    pendRe = 0,
    lastW = 0,
    lastH = 0;
  function layout(done) {
    if (!ART.length || !measure()) return false;
    var my = ++bt;
    /* a fresh grid starts from one sheet: a random one, or one that is already downloaded */
    var rs = [],
      s0;
    for (s0 = 0; s0 < SH.length; s0++) if (ready[s0]) rs.push(s0);
    cur = rs.length
      ? rs[Math.floor(Math.random() * rs.length)]
      : Math.floor(Math.random() * SH.length);
    loadSheet(cur);
    size = pickSize(W, H);
    clear();
    built = false;
    lastW = W;
    lastH = H;
    var p = pitch(),
      cols = Math.ceil(W / p),
      rows = Math.ceil(H / p),
      cells = [],
      r,
      c,
      i = 0;
    for (r = 0; r < rows; r++) for (c = 0; c < cols; c++) cells.push([r, c]);
    function chunk() {
      if (my !== bt) return;
      var end = Math.min(cells.length, i + 14),
        a,
        d,
        im;
      for (; i < end; i++) {
        a = pick();
        if (a < 0) continue;
        inUse[a] = 1;
        d = document.createElement("div");
        d.className = "mtile";
        d.style.width = d.style.height = size + "px";
        d.style.left = cells[i][1] * p + "px";
        d.style.top = cells[i][0] * p + "px";
        im = mkImg(a);
        d.appendChild(im);
        m.appendChild(d);
        tiles.push({ el: d, a: a, img: im, r: cells[i][0], c: cells[i][1] });
      }
      if (i < cells.length) {
        requestAnimationFrame(chunk);
        return;
      }
      built = true;
      if (pendRe) {
        pendRe = 0;
        relayout();
      }
      if (done) done();
    }
    chunk();
    return true;
  }
  function swap(t) {
    if (!t) return;
    var a = pick();
    if (a < 0 || t.busy) return;
    t.busy = 1;
    var im = mkImg(a);
    inUse[a] = 1;
    /* the sheet is already downloaded and decoded (pick() only returns covers from ready sheets), so the new cover can fade in straight away */
    if (!t.el.isConnected) {
      inUse[a] = 0;
      t.busy = 0;
      return;
    }
    im.classList.add("mf"); /* absolutely positioned on top, starts transparent */
    t.el.appendChild(im);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        im.style.opacity = "1";
      });
    });
    setTimeout(
      function () {
        if (!t.el.isConnected) return;
        var old = t.img;
        inUse[t.a] = 0;
        if (old.parentNode) old.remove();
        im.classList.remove("mf");
        im.style.opacity = "";
        t.img = im;
        t.a = a;
        t.busy = 0;
      },
      reduce ? 50 : 1900,
    );
  }
  var down = false,
    lg = document.getElementById("logo");
  addEventListener(
    "pointerdown",
    function () {
      down = true;
    },
    true,
  );
  addEventListener(
    "pointerup",
    function () {
      down = false;
    },
    true,
  );
  addEventListener(
    "pointercancel",
    function () {
      down = false;
    },
    true,
  );
  /* never compete with the drag/throw physics for frames: no cover swaps while anything is held, flying or tumbling */
  function busy() {
    return (
      down ||
      document.hidden ||
      !!window.__lowfx() ||
      !!document.querySelector(".thr-free") ||
      !!(lg && lg.style.transform)
    );
  }
  function loop() {
    timer = 0;
    if (!rd.classList.contains("on")) return;
    if (built && !busy()) {
      swap(randomVisible());
      if (Math.random() < 0.6)
        setTimeout(
          function () {
            swap(randomVisible());
          },
          100 + Math.random() * 350,
        );
    }
    timer = setTimeout(loop, reduce ? 3000 : 200 + Math.random() * 750);
  }
  function start() {
    if (!timer) timer = setTimeout(loop, 1500);
  }
  /* random swaps only pick covers that are actually on screen (at least ~60% inside the window) and not hidden behind the request form */
  function visible(t) {
    var r = t.el.getBoundingClientRect(),
      vw = innerWidth,
      vh = innerHeight,
      w = Math.min(r.right, vw) - Math.max(r.left, 0),
      h = Math.min(r.bottom, vh) - Math.max(r.top, 0);
    if (w <= 0 || h <= 0 || w * h < r.width * r.height * 0.6) return false;
    var f = document.querySelector("#radio .form");
    if (f) {
      var q = f.getBoundingClientRect(),
        fw = Math.min(r.right, q.right) - Math.max(r.left, q.left),
        fh = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
      if (fw > 0 && fh > 0 && fw * fh > r.width * r.height * 0.5) return false;
    }
    return true;
  }
  function randomVisible() {
    var v = tiles.filter(function (t) {
      return !t.busy && visible(t);
    });
    return v.length ? v[Math.floor(Math.random() * v.length)] : null;
  }
  /* resize: old tiles shrink away in a diagonal wave from the top-left, then the new grid blooms in with the same wave */
  function wave(list, from, to, dur, step, cap, done) {
    var n = list.length,
      fin = 0;
    if (!n || reduce || window.__lowfx()) {
      done && done();
      return;
    }
    list.forEach(function (t) {
      var d = Math.min(cap, (t.r + t.c) * step);
      var an = t.el.animate([from, to], {
        duration: dur,
        delay: d,
        easing: "cubic-bezier(.2,.7,.2,1)",
        fill: "both",
      });
      an.onfinish = function () {
        if (++fin === n && done) done();
      };
    });
  }
  function relayout() {
    rt = 0;
    if (!rd.classList.contains("on") || !measure()) return;
    if (!built) {
      pendRe = 1;
      return;
    }
    lastW = W;
    lastH = H;
    var ns = pickSize(W, H),
      old = size,
      p = ns + GAP,
      cols = Math.ceil(W / p),
      rows = Math.ceil(H / p),
      key = {},
      r,
      c,
      i,
      t,
      a,
      d,
      im,
      fresh = [],
      gone = [];
    size = ns;
    tiles.forEach(function (x) {
      key[x.r + "," + x.c] = x;
    });
    var keep = {};
    for (r = 0; r < rows; r++)
      for (c = 0; c < cols; c++) {
        t = key[r + "," + c];
        if (t) {
          keep[r + "," + c] = 1;
          if (ns !== old) {
            t.el.classList.add("mv");
            t.el.style.width = t.el.style.height = ns + "px";
            t.el.style.left = c * p + "px";
            t.el.style.top = r * p + "px";
          }
        } else {
          a = pick();
          if (a < 0) continue;
          inUse[a] = 1;
          d = document.createElement("div");
          d.className = "mtile";
          d.style.width = d.style.height = ns + "px";
          d.style.left = c * p + "px";
          d.style.top = r * p + "px";
          im = mkImg(a);
          d.appendChild(im);
          m.appendChild(d);
          t = { el: d, a: a, img: im, r: r, c: c };
          tiles.push(t);
          fresh.push(t);
        }
      }
    /* tiles that no longer fit leave quietly; everything that stays just keeps showing */
    tiles = tiles.filter(function (x) {
      if (keep[x.r + "," + x.c] || fresh.indexOf(x) >= 0) return true;
      gone.push(x);
      return false;
    });
    gone.forEach(function (x) {
      inUse[x.a] = 0;
      x.gone = 1;
      if (reduce || window.__lowfx()) {
        x.el.remove();
        return;
      }
      var an = x.el.animate(
        [
          { opacity: 1, transform: "scale(1)" },
          { opacity: 0, transform: "scale(.82)" },
        ],
        { duration: 300, easing: "ease-in", fill: "forwards" },
      );
      an.onfinish = function () {
        x.el.remove();
      };
    });
    if (ns !== old)
      setTimeout(function () {
        tiles.forEach(function (x) {
          x.el.classList.remove("mv");
        });
      }, 700);
    fresh.forEach(function (x) {
      x.el.style.opacity = "0";
    });
    wave(
      fresh,
      { opacity: 0, transform: "scale(.78)" },
      { opacity: 1, transform: "scale(1)" },
      520,
      34,
      420,
      function () {
        fresh.forEach(function (x) {
          x.el.getAnimations().forEach(function (a) {
            a.cancel();
          });
          x.el.style.opacity = "";
        });
      },
    );
  }
  addEventListener("resize", function () {
    if (rt) return;
    rt = requestAnimationFrame(relayout);
  });
  var ent = 0;
  function enter() {
    if (!rd.classList.contains("on")) return;
    if (built && measure() && W === lastW && H === lastH) {
      if (!m.classList.contains("rdy")) show();
      return;
    }
    layout(show);
  }
  new MutationObserver(function () {
    if (rd.classList.contains("on")) {
      if (!m.dataset.s) {
        m.dataset.s = "1";
        clearTimeout(ent);
        ent = setTimeout(enter, reduce || window.__lowfx() ? 0 : 300);
      }
      start();
    } else {
      delete m.dataset.s;
      clearTimeout(ent);
      tok++;
      if (!built) {
        bt++;
        m.classList.remove("rdy");
      }
    }
  }).observe(rd, { attributes: true, attributeFilter: ["class"] });
  if (rd.classList.contains("on")) {
    m.dataset.s = "1";
    ent = setTimeout(enter, 0);
    start();
  }
})();
