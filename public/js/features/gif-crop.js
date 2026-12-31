// Runs as a worker, only when someone picks a GIF for their profile (account.js): cuts the crop
// out of every picture in the GIF and makes a new GIF of at most "max" bytes.
// In: { file, x, y, w, h (the crop), out (widest it gets), max }. Out: { gif } or { error }.
(function () {
  var BACK = [0x1a, 0x14, 0x5c]; // shows through transparent parts, like in the crop

  /* ---- Reading ---- */

  function skip(b, i) {
    while (i < b.length && b[i]) i += b[i] + 1;
    return i + 1;
  }

  // where each picture is and how it is shown; nothing is unpacked yet
  function read(b) {
    if (b[0] !== 0x47 || b[1] !== 0x49 || b[2] !== 0x46) return null;
    var gif = { w: b[6] | (b[7] << 8), h: b[8] | (b[9] << 8), frames: [] };
    var table = function (flags) {
      return flags & 0x80 ? 2 << (flags & 7) : 0;
    };
    var shared = table(b[10]);
    var i = 13 + shared * 3;
    var next = { delay: 10, clear: -1, after: 0 };
    while (i < b.length && b[i] !== 0x3b) {
      if (b[i] === 0x21) {
        if (b[i + 1] === 0xf9)
          next = {
            delay: b[i + 4] | (b[i + 5] << 8),
            clear: b[i + 3] & 1 ? b[i + 6] : -1,
            after: (b[i + 3] >> 2) & 7,
          };
        i = skip(b, i + 2);
      } else if (b[i] === 0x2c) {
        var flags = b[i + 9];
        var own = table(flags);
        next.x = b[i + 1] | (b[i + 2] << 8);
        next.y = b[i + 3] | (b[i + 4] << 8);
        next.w = b[i + 5] | (b[i + 6] << 8);
        next.h = b[i + 7] | (b[i + 8] << 8);
        next.rows = flags & 0x40;
        next.colors = own ? i + 10 : 13;
        next.count = own || shared;
        next.data = i + 10 + own * 3;
        i = skip(b, next.data + 1);
        if (i > b.length) break;
        gif.frames.push(next);
        next = { delay: 10, clear: -1, after: 0 };
      } else break;
    }
    return gif.frames.length && gif.w && gif.h ? gif : null;
  }

  // the numbers of one picture's colors
  function unpack(b, frame) {
    var size = frame.w * frame.h;
    var out = new Uint8Array(size);
    var first = b[frame.data];
    var clear = 1 << first;
    var bits = first + 1;
    var free = clear + 2;
    var from = new Uint16Array(4097);
    var last = new Uint8Array(4097);
    var long = new Uint16Array(4097);
    var old = -1;
    var hold = 0;
    var held = 0;
    var i = frame.data + 1;
    var left = b[i++];
    var at = 0;
    var n;
    for (n = 0; n < clear; n++) {
      last[n] = n;
      long[n] = 1;
    }
    while (at < size) {
      while (held < bits) {
        if (!left) {
          left = b[i++];
          if (!left) return out;
        }
        hold |= b[i++] << held;
        held += 8;
        left--;
      }
      var code = hold & ((1 << bits) - 1);
      hold >>>= bits;
      held -= bits;
      if (code === clear) {
        bits = first + 1;
        free = clear + 2;
        old = -1;
        continue;
      }
      if (code === clear + 1 || code > free || (old < 0 && code > clear)) break;
      var is = code < free ? code : old;
      var length = long[is];
      var spot = at + length - 1;
      for (n = is; spot >= at; spot--) {
        if (spot < size) out[spot] = last[n];
        n = from[n];
      }
      var start = out[at];
      at += length;
      if (code === free && at < size) out[at++] = start;
      if (old >= 0 && free < 4096) {
        from[free] = old;
        last[free] = start;
        long[free] = long[old] + 1;
        free++;
        if (free === 1 << bits && bits < 12) bits++;
      }
      old = code;
    }
    return out;
  }

  // calls then(rgb of the crop at that size, delay, last) for each picture
  function play(b, gif, crop, width, height, step, then) {
    var W = gif.w;
    var sheet = new Uint8Array(W * gif.h * 3);
    var kept = null;
    var i;
    for (i = 0; i < sheet.length; i += 3) sheet.set(BACK, i);
    var waited = 0;
    for (var f = 0; f < gif.frames.length; f++) {
      var one = gif.frames[f];
      if (one.after === 3) kept = sheet.slice();
      var px = unpack(b, one);
      var n = 0;
      var starts = one.rows ? [0, 4, 2, 1] : [0];
      var steps = one.rows ? [8, 8, 4, 2] : [1];
      for (var pass = 0; pass < starts.length; pass++)
        for (var y = starts[pass]; y < one.h; y += steps[pass])
          for (var x = 0; x < one.w; x++) {
            var color = px[n++];
            if (color === one.clear || x + one.x >= W || y + one.y >= gif.h) continue;
            var to = ((y + one.y) * W + x + one.x) * 3;
            var c = one.colors + (color < one.count ? color : 0) * 3;
            sheet[to] = b[c];
            sheet[to + 1] = b[c + 1];
            sheet[to + 2] = b[c + 2];
          }
      // browsers show anything shorter as a tenth of a second
      waited += one.delay < 2 ? 10 : one.delay;
      var end = f === gif.frames.length - 1;
      if (f % step === 0) var ready = shrink(sheet, W, gif.h, crop, width, height);
      if (f % step === step - 1 || end) {
        if (then(ready, waited, end) === false) return;
        waited = 0;
      }
      if (one.after === 2) {
        for (y = one.y; y < Math.min(one.y + one.h, gif.h); y++)
          for (x = one.x; x < Math.min(one.x + one.w, W); x++) sheet.set(BACK, (y * W + x) * 3);
      } else if (one.after === 3) sheet = kept;
    }
  }

  // the middle color of what each new dot covers
  function shrink(sheet, W, H, crop, width, height) {
    var out = new Uint8Array(width * height * 3);
    var sx = crop.w / width;
    var sy = crop.h / height;
    var to = 0;
    for (var y = 0; y < height; y++) {
      var y0 = Math.min(H - 1, Math.floor(crop.y + y * sy));
      var y1 = Math.min(H, Math.max(y0 + 1, Math.floor(crop.y + (y + 1) * sy)));
      for (var x = 0; x < width; x++) {
        var x0 = Math.min(W - 1, Math.floor(crop.x + x * sx));
        var x1 = Math.min(W, Math.max(x0 + 1, Math.floor(crop.x + (x + 1) * sx)));
        var r = 0;
        var g = 0;
        var b = 0;
        for (var v = y0; v < y1; v++)
          for (var at = (v * W + x0) * 3, stop = (v * W + x1) * 3; at < stop; at += 3) {
            r += sheet[at];
            g += sheet[at + 1];
            b += sheet[at + 2];
          }
        var all = (y1 - y0) * (x1 - x0);
        out[to++] = r / all;
        out[to++] = g / all;
        out[to++] = b / all;
      }
    }
    return out;
  }

  /* ---- Colors ---- */

  // at most "most" colors for the dots that changed: { colors: [r, g, b, ...], of(r, g, b) }
  function pick(rgb, changed, most) {
    var seen = new Map();
    var i;
    for (i = 0; i < changed.length; i++) {
      if (!changed[i]) continue;
      var key = (rgb[i * 3] << 16) | (rgb[i * 3 + 1] << 8) | rgb[i * 3 + 2];
      if (!seen.has(key)) {
        if (seen.size >= most) break;
        seen.set(key, seen.size);
      }
    }
    if (i === changed.length) {
      var exact = [];
      seen.forEach(function (_, key) {
        exact.push(key >> 16, (key >> 8) & 255, key & 255);
      });
      return {
        colors: exact,
        of: function (r, g, b) {
          return seen.get((r << 16) | (g << 8) | b);
        },
      };
    }

    // too many: alike ones together (5 bits each), then boxes that are split in the middle
    var sums = new Float64Array(32768 * 4);
    for (i = 0; i < changed.length; i++) {
      if (!changed[i]) continue;
      var r = rgb[i * 3];
      var g = rgb[i * 3 + 1];
      var b = rgb[i * 3 + 2];
      var bin = (((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)) * 4;
      sums[bin] += r;
      sums[bin + 1] += g;
      sums[bin + 2] += b;
      sums[bin + 3]++;
    }
    var points = [];
    for (i = 0; i < sums.length; i += 4)
      if (sums[i + 3])
        points.push([
          sums[i] / sums[i + 3],
          sums[i + 1] / sums[i + 3],
          sums[i + 2] / sums[i + 3],
          sums[i + 3],
        ]);
    function box(list) {
      var low = [255, 255, 255];
      var high = [0, 0, 0];
      var count = 0;
      list.forEach(function (p) {
        count += p[3];
        for (var a = 0; a < 3; a++) {
          low[a] = Math.min(low[a], p[a]);
          high[a] = Math.max(high[a], p[a]);
        }
      });
      var spans = [high[0] - low[0], (high[1] - low[1]) * 1.2, (high[2] - low[2]) * 0.8];
      var axis = spans.indexOf(Math.max.apply(null, spans));
      return {
        list: list,
        count: count,
        axis: axis,
        worth: list.length > 1 ? spans[axis] * Math.sqrt(count) : 0,
      };
    }
    var boxes = [box(points)];
    while (boxes.length < most) {
      var best = 0;
      for (i = 1; i < boxes.length; i++) if (boxes[i].worth > boxes[best].worth) best = i;
      var it = boxes[best];
      if (!it.worth) break;
      it.list.sort(function (p, q) {
        return p[it.axis] - q[it.axis];
      });
      var sum = 0;
      for (i = 0; i < it.list.length - 2 && sum + it.list[i][3] < it.count / 2; i++)
        sum += it.list[i][3];
      boxes.splice(best, 1, box(it.list.slice(0, i + 1)), box(it.list.slice(i + 1)));
    }
    var colors = [];
    boxes.forEach(function (one) {
      for (var a = 0; a < 3; a++) {
        var total = 0;
        one.list.forEach(function (p) {
          total += p[a] * p[3];
        });
        colors.push(Math.round(total / one.count));
      }
    });
    var known = new Int16Array(32768).fill(-1);
    return {
      colors: colors,
      of: function (r, g, b) {
        var bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        if (known[bin] >= 0) return known[bin];
        var near = 1e9;
        var found = 0;
        for (var c = 0; c < colors.length; c += 3) {
          var dr = r - colors[c];
          var dg = g - colors[c + 1];
          var db = b - colors[c + 2];
          var far = 2 * dr * dr + 4 * dg * dg + db * db;
          if (far < near) {
            near = far;
            found = c / 3;
          }
        }
        return (known[bin] = found);
      },
    };
  }

  /* ---- Writing ---- */

  function Bytes(max) {
    this.list = new Uint8Array(max + 70000);
    this.at = 0;
  }
  Bytes.prototype.add = function () {
    for (var i = 0; i < arguments.length; i++) this.list[this.at++] = arguments[i];
  };

  // false when it no longer fits
  function pack(out, px, first, max) {
    var clear = 1 << first;
    var bits = first + 1;
    var free = clear + 2;
    var SIZE = 16384;
    var keys = new Int32Array(SIZE).fill(-1);
    var codes = new Uint16Array(SIZE);
    var hold = 0;
    var held = 0;
    out.add(first);
    var mark = out.at++;

    function byte(value) {
      out.list[out.at++] = value;
      if (out.at - mark === 256) {
        out.list[mark] = 255;
        mark = out.at++;
      }
    }
    function put(code) {
      hold |= code << held;
      held += bits;
      while (held >= 8) {
        byte(hold & 255);
        hold >>>= 8;
        held -= 8;
      }
    }

    put(clear);
    var now = px[0];
    for (var i = 1; i < px.length; i++) {
      var key = (now << 8) | px[i];
      var spot = (key * 40503) & (SIZE - 1);
      while (keys[spot] >= 0 && keys[spot] !== key) spot = (spot + 1) & (SIZE - 1);
      if (keys[spot] === key) {
        now = codes[spot];
        continue;
      }
      put(now);
      if (out.at > max) return false;
      if (free < 4096) {
        keys[spot] = key;
        codes[spot] = free;
        if (free === 1 << bits) bits++;
        free++;
      } else {
        put(clear);
        keys.fill(-1);
        bits = first + 1;
        free = clear + 2;
      }
      now = px[i];
    }
    put(now);
    put(clear + 1);
    if (held) byte(hold & 255);
    // an empty block is the end mark already
    if (out.at - mark > 1) {
      out.list[mark] = out.at - mark - 1;
      out.add(0);
    } else out.list[mark] = 0;
    return out.at <= max;
  }

  // the whole GIF at that size, or { over: how many times too big it would be }
  function write(b, gif, crop, width, height, step, alike, max) {
    var out = new Bytes(max);
    var shown = new Uint8Array(width * height * 3);
    var done = 0;
    var total = Math.ceil(gif.frames.length / step);
    var over = 0;
    out.add(0x47, 0x49, 0x46, 0x38, 0x39, 0x61);
    out.add(width & 255, width >> 8, height & 255, height >> 8, 0x70, 0, 0);
    out.add(0x21, 0xff, 11);
    "NETSCAPE2.0".split("").forEach(function (letter) {
      out.add(letter.charCodeAt(0));
    });
    out.add(3, 1, 0, 0, 0);

    play(b, gif, crop, width, height, step, function (rgb, delay) {
      var changed = new Uint8Array(width * height);
      var left = width;
      var top = height;
      var right = -1;
      var bottom = -1;
      var x;
      var y;
      for (y = 0; y < height; y++)
        for (x = 0; x < width; x++) {
          var i = (y * width + x) * 3;
          var far =
            Math.abs(rgb[i] - shown[i]) +
            Math.abs(rgb[i + 1] - shown[i + 1]) +
            Math.abs(rgb[i + 2] - shown[i + 2]);
          if (done && far <= alike) continue;
          changed[i / 3] = 1;
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
          bottom = y;
        }
      if (right < 0) left = right = top = bottom = 0; // nothing moved, only time goes by
      var w = right - left + 1;
      var h = bottom - top + 1;
      var made = pick(rgb, changed, 255);
      var none = made.colors.length / 3;
      var first = 2;
      while (1 << first < none + 1) first++;
      out.add(0x21, 0xf9, 4, (1 << 2) | 1, delay & 255, (delay >> 8) & 255, none, 0);
      out.add(0x2c, left & 255, left >> 8, top & 255, top >> 8);
      out.add(w & 255, w >> 8, h & 255, h >> 8, 0x80 | (first - 1));
      for (x = 0; x < 3 << first; x++) out.add(made.colors[x] || 0);
      var px = new Uint8Array(w * h);
      for (y = 0; y < h; y++)
        for (x = 0; x < w; x++) {
          var at = (y + top) * width + x + left;
          if (!changed[at]) {
            px[y * w + x] = none;
            continue;
          }
          var c = made.of(rgb[at * 3], rgb[at * 3 + 1], rgb[at * 3 + 2]);
          px[y * w + x] = c;
          shown[at * 3] = made.colors[c * 3];
          shown[at * 3 + 1] = made.colors[c * 3 + 1];
          shown[at * 3 + 2] = made.colors[c * 3 + 2];
        }
      done++;
      if (!pack(out, px, first, max - 1)) {
        over = Math.max(1.15, total / done);
        return false;
      }
    });
    if (over) return { over: over };
    out.add(0x3b);
    return { bytes: out.list.slice(0, out.at) };
  }

  function make(b, want) {
    var gif = read(b);
    if (!gif || gif.w * gif.h > 16e6) return { error: "read" };
    if (gif.frames.length < 2) return { still: true };
    var ratio = want.h / want.w;
    var step = Math.ceil(gif.frames.length / 600);
    var width = Math.min(want.out, Math.round(want.w));
    var least = Math.min(width, want.out / 4);
    var alike = 9;
    for (var tries = 0; tries < 12; tries++) {
      var frames = Math.ceil(gif.frames.length / step);
      width = Math.max(1, Math.floor(Math.min(width, Math.sqrt(140e6 / frames / ratio))));
      var got = write(
        b,
        gif,
        want,
        width,
        Math.max(1, Math.round(width * ratio)),
        step,
        alike,
        want.max
      );
      if (got.bytes) return got;
      // smaller first, and when it gets too small fewer pictures
      alike = Math.min(30, alike + 7);
      var next = width * Math.max(0.5, Math.sqrt(1 / got.over) * 0.95);
      if (next < least) {
        step *= 2;
        next = Math.min(width, next * 1.4);
      }
      width = next;
    }
    return { error: "big" };
  }

  if (typeof self !== "undefined")
    self.onmessage = function (e) {
      var want = e.data;
      want.file.arrayBuffer().then(
        function (buffer) {
          var got;
          try {
            got = make(new Uint8Array(buffer), want);
          } catch (_) {
            got = { error: "read" };
          }
          self.postMessage(got.bytes ? { gif: new Blob([got.bytes], { type: "image/gif" }) } : got);
        },
        function () {
          self.postMessage({ error: "read" });
        }
      );
    };
})();
