// The wall of album covers behind the Radio page. Covers come from sprite sheets and swap at random.
(function () {
  var radioPage = document.getElementById("radio");
  var mosaic = document.getElementById("mosaic");
  if (!radioPage || !mosaic) return;

  var covers = window.FURREST_ART;
  var sheets = (covers && covers.sheets) || [];
  var SIZE = covers ? covers.size : 0;
  var CELL = covers ? covers.size + 2 * covers.pad : 0;
  var ART = []; // every cover: sheet number and background position
  var showId = 0;
  var GAP = 10;
  var reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;

  function percent(off, span) {
    return +((off / (span - SIZE || 1)) * 100).toFixed(4) + "%";
  }

  sheets.forEach(function (sheet, index) {
    for (var k = 0; k < sheet.n; k++) {
      ART.push({
        s: index,
        p:
          percent((k % covers.cols) * CELL + covers.pad, sheet.w) +
          " " +
          percent(Math.floor(k / covers.cols) * CELL + covers.pad, sheet.h),
      });
    }
  });

  var urlOf = sheets.map(function (sheet) {
    return sheet.src;
  });
  var style = document.createElement("style");

  function writeCss() {
    var css = "";
    sheets.forEach(function (sheet, index) {
      css +=
        ".mosaic .mc.s" +
        index +
        '{background-image:url("' +
        urlOf[index] +
        '");background-size:' +
        (sheet.w / SIZE) * 100 +
        "% " +
        (sheet.h / SIZE) * 100 +
        "%}";
    });

    style.textContent = css;
  }

  if (ART.length) {
    writeCss();
    document.head.appendChild(style);
  }

  var ready = [];
  var loading = [];
  var currentSheet = 0;
  var preloading = false;

  function loadSheet(index) {
    if (ready[index]) return Promise.resolve(true);
    if (!loading[index]) {
      loading[index] = new Promise(function (resolve) {
        (function attempt(tries) {
          var img = new Image();
          img.decoding = "async";
          img.onerror = function () {
            if (tries >= 3) return resolve(false);
            setTimeout(function () {
              if (!/^data:/.test(sheets[index].src)) {
                urlOf[index] = sheets[index].src + "?retry=" + (tries + 1);
              }
              writeCss();
              attempt(tries + 1);
            }, [1000, 3000, 8000][tries]);
          };

          img.onload = function () {
            (img.decode ? img.decode() : Promise.resolve()).then(
              function () {
                resolve(true);
              },
              function () {
                resolve(true);
              }
            );
          };

          img.src = urlOf[index];
        })(0);
      }).then(function (ok) {
        if (ok) ready[index] = true;
        else loading[index] = 0;
        return ok;
      });
    }

    return loading[index];
  }

  function usable(art) {
    var sheet = ART[art].s;
    return !!ready[sheet] || sheet === currentSheet;
  }

  function poolSize() {
    var count = 0;
    var a;
    for (a = 0; a < ART.length; a++) if (usable(a)) count++;
    return count;
  }

  // fetches the other sheets early, but not on slow or metered connections
  function preloadRest() {
    var connection = navigator.connection;
    if (
      preloading ||
      (connection && (connection.saveData || /(^|-)[23]g$/.test(connection.effectiveType || "")))
    ) {
      return;
    } // the other sheets are fetched ahead of time only on a fast, unmetered-looking connection

    preloading = true;
    (function next(index) {
      if (index >= sheets.length || window.__lowfx() || !radioPage.classList.contains("on")) {
        preloading = false;
        return;
      }
      loadSheet(index).then(function () {
        setTimeout(function () {
          next(index + 1);
        }, 400);
      });
    })(0);
  }

  function show() {
    var id = ++showId;
    mosaic.classList.remove("rdy");
    Promise.race([
      loadSheet(currentSheet),
      new Promise(function (resolve) {
        setTimeout(resolve, 2500);
      }),
    ]).then(function () {
      if (id !== showId || !radioPage.classList.contains("on")) return;
      setTimeout(preloadRest, 1200);
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          if (id === showId) mosaic.classList.add("rdy");
        });
      });
    });
  }

  /* ---- Tiles ---- */

  var tiles = [];
  var inUse = {};
  var size = 0;
  var W = 0;
  var H = 0;
  var timer = 0;
  var resizeRaf = 0;
  var built = false;

  function pitch() {
    return size + GAP;
  }

  function pickSize(w, h) {
    var tileSize, step;
    var cap = Math.min(poolSize() - 6, 96);
    for (tileSize = 140; tileSize < 900; tileSize += 10) {
      step = tileSize + GAP;
      if (Math.ceil(h / step) * Math.ceil(w / step) <= cap) return tileSize;
    }
    return 900;
  }

  function measure() {
    W = mosaic.clientWidth;
    H = mosaic.clientHeight;
    return W > 0 && H > 0;
  }

  function pick() {
    var free = [];
    var i;
    for (i = 0; i < ART.length; i++) if (!inUse[i] && usable(i)) free.push(i);
    return free.length ? free[Math.floor(Math.random() * free.length)] : -1;
  }

  function makeImage(art) {
    var img = document.createElement("div");
    img.className = "mc s" + ART[art].s;
    img.style.backgroundPosition = ART[art].p;
    return img;
  }

  function clear() {
    mosaic.textContent = "";
    tiles = [];
    inUse = {};
  }

  var buildId = 0;
  var relayoutPending = 0;
  var lastW = 0;
  var lastH = 0;

  // builds the tiles in small batches, one per frame
  function layout(done) {
    if (!ART.length || !measure()) return false;

    var id = ++buildId;

    var loaded = [];
    var sheet;

    for (sheet = 0; sheet < sheets.length; sheet++) if (ready[sheet]) loaded.push(sheet);
    currentSheet = loaded.length
      ? loaded[Math.floor(Math.random() * loaded.length)]
      : Math.floor(Math.random() * sheets.length);
    loadSheet(currentSheet);
    size = pickSize(W, H);
    clear();
    built = false;
    lastW = W;
    lastH = H;

    var spacing = pitch();
    var cols = Math.ceil(W / spacing);
    var rows = Math.ceil(H / spacing);
    var cells = [];
    var row, col;
    var i = 0;

    for (row = 0; row < rows; row++) for (col = 0; col < cols; col++) cells.push([row, col]);

    function chunk() {
      if (id !== buildId) return;
      var end = Math.min(cells.length, i + 14);
      var art, tile, img;
      for (; i < end; i++) {
        art = pick();
        if (art < 0) continue;
        inUse[art] = 1;
        tile = document.createElement("div");
        tile.className = "mtile";
        tile.style.width = tile.style.height = size + "px";
        tile.style.left = cells[i][1] * spacing + "px";
        tile.style.top = cells[i][0] * spacing + "px";
        img = makeImage(art);
        tile.appendChild(img);
        mosaic.appendChild(tile);
        tiles.push({ el: tile, a: art, img: img, r: cells[i][0], c: cells[i][1] });
      }

      if (i < cells.length) {
        requestAnimationFrame(chunk);
        return;
      }
      built = true;
      if (relayoutPending) {
        relayoutPending = 0;
        relayout();
      }
      if (done) done();
    }

    chunk();
    return true;
  }

  /* ---- Swapping covers ---- */

  function swap(tile) {
    if (!tile) return;
    var art = pick();
    if (art < 0 || tile.busy) return;
    tile.busy = 1;
    var img = makeImage(art);
    inUse[art] = 1;

    if (!tile.el.isConnected) {
      inUse[art] = 0;
      tile.busy = 0;
      return;
    }

    img.classList.add("mf");
    tile.el.appendChild(img);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        img.style.opacity = "1";
      });
    });

    setTimeout(
      function () {
        if (tile.gone) inUse[art] = 0;
        if (tile.gone || !tile.el.isConnected) return;
        var old = tile.img;
        inUse[tile.a] = 0;
        if (old.parentNode) old.remove();
        img.classList.remove("mf");
        img.style.opacity = "";
        tile.img = img;
        tile.a = art;
        tile.busy = 0;
      },
      reduce ? 50 : 1900
    );
  }

  var down = false;
  var logo = document.getElementById("logo");

  addEventListener(
    "pointerdown",
    function () {
      down = true;
    },
    true
  );

  addEventListener(
    "pointerup",
    function () {
      down = false;
    },
    true
  );

  addEventListener(
    "pointercancel",
    function () {
      down = false;
    },
    true
  );

  function busy() {
    return (
      down ||
      document.hidden ||
      !!window.__lowfx() ||
      !!document.querySelector(".thr-free") ||
      !!(logo && logo.style.transform)
    );
  }

  function loop() {
    timer = 0;
    if (!radioPage.classList.contains("on")) return;
    if (built && !busy()) {
      swap(randomVisible());
      if (Math.random() < 0.6) {
        setTimeout(
          function () {
            swap(randomVisible());
          },
          100 + Math.random() * 350
        );
      }
    }

    timer = setTimeout(loop, reduce ? 3000 : 200 + Math.random() * 750);
  }

  function start() {
    if (!timer) timer = setTimeout(loop, 1500);
  }

  function visible(tile) {
    var box = tile.el.getBoundingClientRect();
    var vw = innerWidth;
    var vh = innerHeight;
    var w = Math.min(box.right, vw) - Math.max(box.left, 0);
    var h = Math.min(box.bottom, vh) - Math.max(box.top, 0);
    if (w <= 0 || h <= 0 || w * h < box.width * box.height * 0.6) return false;
    var form = document.querySelector("#radio .form");
    if (form) {
      var formBox = form.getBoundingClientRect();
      var coveredW = Math.min(box.right, formBox.right) - Math.max(box.left, formBox.left);
      var coveredH = Math.min(box.bottom, formBox.bottom) - Math.max(box.top, formBox.top);
      if (coveredW > 0 && coveredH > 0 && coveredW * coveredH > box.width * box.height * 0.5) {
        return false;
      }
    }

    return true;
  }

  function randomVisible() {
    if (radioPage.getBoundingClientRect().bottom <= 0) return null; // scrolled away
    var candidates = tiles.filter(function (tile) {
      return !tile.busy && visible(tile);
    });
    return candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : null;
  }

  /* ---- Resizing ---- */

  function wave(list, from, to, duration, step, cap, done) {
    var count = list.length;
    var finished = 0;
    if (!count || reduce || window.__lowfx()) {
      if (done) done();
      return;
    }
    list.forEach(function (tile) {
      var delay = Math.min(cap, (tile.r + tile.c) * step);
      var anim = tile.el.animate([from, to], {
        duration: duration,
        delay: delay,
        easing: "cubic-bezier(.2,.7,.2,1)",
        fill: "both",
      });
      anim.onfinish = function () {
        if (++finished === count && done) done();
      };
    });
  }

  function relayout() {
    resizeRaf = 0;
    if (!radioPage.classList.contains("on") || !measure()) return;
    if (!built) {
      relayoutPending = 1;
      return;
    }
    lastW = W;
    lastH = H;

    var newSize = pickSize(W, H);
    var oldSize = size;
    var spacing = newSize + GAP;
    var cols = Math.ceil(W / spacing);
    var rows = Math.ceil(H / spacing);
    var byCell = {};
    var row, col, i, tile, art, el, img;
    var fresh = [];
    var gone = [];

    size = newSize;
    tiles.forEach(function (tile) {
      byCell[tile.r + "," + tile.c] = tile;
    });
    var keep = {};
    for (row = 0; row < rows; row++) {
      for (col = 0; col < cols; col++) {
        tile = byCell[row + "," + col];
        if (tile) {
          keep[row + "," + col] = 1;
          if (newSize !== oldSize) {
            tile.el.classList.add("mv");
            tile.el.style.width = tile.el.style.height = newSize + "px";
            tile.el.style.left = col * spacing + "px";
            tile.el.style.top = row * spacing + "px";
          }
        } else {
          art = pick();
          if (art < 0) continue;
          inUse[art] = 1;
          el = document.createElement("div");
          el.className = "mtile";
          el.style.width = el.style.height = newSize + "px";
          el.style.left = col * spacing + "px";
          el.style.top = row * spacing + "px";
          img = makeImage(art);
          el.appendChild(img);
          mosaic.appendChild(el);
          tile = { el: el, a: art, img: img, r: row, c: col };
          tiles.push(tile);
          fresh.push(tile);
        }
      }
    }

    tiles = tiles.filter(function (tile) {
      if (keep[tile.r + "," + tile.c] || fresh.indexOf(tile) >= 0) return true;
      gone.push(tile);
      return false;
    });

    gone.forEach(function (tile) {
      inUse[tile.a] = 0;
      tile.gone = 1;
      if (reduce || window.__lowfx()) {
        tile.el.remove();
        return;
      }
      var anim = tile.el.animate(
        [
          { opacity: 1, transform: "scale(1)" },
          { opacity: 0, transform: "scale(.82)" },
        ],
        { duration: 300, easing: "ease-in", fill: "forwards" }
      );
      anim.onfinish = function () {
        tile.el.remove();
      };
    });

    if (newSize !== oldSize) {
      setTimeout(function () {
        tiles.forEach(function (tile) {
          tile.el.classList.remove("mv");
        });
      }, 700);
    }

    fresh.forEach(function (tile) {
      tile.el.style.opacity = "0";
    });
    wave(
      fresh,
      { opacity: 0, transform: "scale(.78)" },
      { opacity: 1, transform: "scale(1)" },
      520,
      34,
      420,
      function () {
        fresh.forEach(function (tile) {
          if (tile.gone) return; // it's fading out and takes itself away
          tile.el.getAnimations().forEach(function (anim) {
            anim.cancel();
          });
          tile.el.style.opacity = "";
        });
      }
    );
  }

  addEventListener("resize", function () {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(relayout);
  });

  /* ---- Showing and hiding ---- */

  var enterTimer = 0;

  function enter() {
    if (!radioPage.classList.contains("on")) return;
    if (built && measure() && W === lastW && H === lastH) {
      if (!mosaic.classList.contains("rdy")) show();
      return;
    }
    layout(show);
  }

  new MutationObserver(function () {
    if (radioPage.classList.contains("on")) {
      if (!mosaic.dataset.s) {
        mosaic.dataset.s = "1";
        clearTimeout(enterTimer);
        enterTimer = setTimeout(enter, reduce || window.__lowfx() ? 0 : 300);
      }

      start();
    } else {
      delete mosaic.dataset.s;
      clearTimeout(enterTimer);
      showId++;
      if (!built) {
        buildId++;
        mosaic.classList.remove("rdy");
      }
    }
  }).observe(radioPage, { attributes: true, attributeFilter: ["class"] });

  if (radioPage.classList.contains("on")) {
    mosaic.dataset.s = "1";
    enterTimer = setTimeout(enter, 0);
    start();
  }
})();
