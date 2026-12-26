(function () {
  var btn = document.getElementById("sfxBtn");
  if (!btn) return;
  var ac = null,
    master = null,
    on = false,
    lastHit = 0,
    nbuf = null;

  var WN = "furrest:";
  function wnRead() {
    try {
      if (window.name.indexOf(WN) === 0) return JSON.parse(window.name.slice(WN.length)) || {};
    } catch (_) {}
    return {};
  }
  function stGet(k) {
    var v = null;
    try {
      v = localStorage.getItem(k);
    } catch (_) {}
    if (v === null)
      try {
        v = sessionStorage.getItem(k);
      } catch (_) {}
    if (v === null) {
      var w = wnRead();
      if (w[k] !== undefined) v = String(w[k]);
    }
    return v;
  }
  function stSet(k, v) {
    v = String(v);
    try {
      localStorage.setItem(k, v);
    } catch (_) {}
    try {
      sessionStorage.setItem(k, v);
    } catch (_) {}
    try {
      if (!window.name || window.name.indexOf(WN) === 0) {
        var w = wnRead();
        w[k] = v;
        window.name = WN + JSON.stringify(w);
      }
    } catch (_) {}
  }
  on = stGet("furrest-sfx") === "1";
  function ctx() {
    if (ac) return ac;
    var A = window.AudioContext || window.webkitAudioContext;
    if (!A) return null;
    try {
      ac = new A();

      master = ac.createGain();
      master.gain.value = 0.14 * (typeof sfxMul === "function" ? sfxMul() : 1);
      var lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 4800;
      lp.Q.value = 0.4;
      var cp = ac.createDynamicsCompressor();
      cp.threshold.value = -18;
      cp.knee.value = 24;
      cp.ratio.value = 4;
      cp.attack.value = 0.004;
      cp.release.value = 0.2;
      master.connect(lp);
      lp.connect(cp);
      cp.connect(ac.destination);
      var n = ac.sampleRate * 1,
        b = ac.createBuffer(1, n, ac.sampleRate),
        d = b.getChannelData(0),
        y = 0;
      for (var i = 0; i < n; i++) {
        y = y * 0.6 + (Math.random() * 2 - 1) * 0.4;
        d[i] = y * 1.6;
      }
      nbuf = b;
    } catch (_) {
      ac = null;
    }
    return ac;
  }
  function paint() {
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    var t = on ? T("js.snd.on", "Throw sounds: on") : T("js.snd.off", "Throw sounds: off");
    btn.setAttribute("aria-label", t);
  }

  function env(g, t, att, vol, tau) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + att);
    g.gain.setTargetAtTime(0, t + att, tau);
  }
  function tone(type, f0, f1, dur, vol, delay, att) {
    var t = ac.currentTime + (delay || 0),
      o = ac.createOscillator(),
      g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    env(g, t, att || 0.012, vol, dur / 4);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + dur * 2 + 0.05);
  }
  function whoosh(f0, f1, dur, vol) {
    var t = ac.currentTime,
      s = ac.createBufferSource(),
      fl = ac.createBiquadFilter(),
      g = ac.createGain();
    s.buffer = nbuf;
    fl.type = "bandpass";
    fl.Q.value = 0.6;
    fl.frequency.setValueAtTime(f0, t);
    fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.4);
    g.gain.setTargetAtTime(0, t + dur * 0.4, dur * 0.22);
    s.connect(fl);
    fl.connect(g);
    g.connect(master);
    s.start(t);
    s.stop(t + dur * 1.6);
  }
  function jit(f) {
    return f * (1 + (Math.random() - 0.5) * 0.1);
  }
  window.__sfx = function (kind, v) {
    if (!on || !ac || ac.state !== "running" || document.hidden || !hasPlayer()) return;
    var now = performance.now();
    if (kind === "pop") {
      var f = jit(523);
      tone("sine", f, f * 1.2, 0.14, 0.12);
    } else if (kind === "hit") {

      if (v < 170 || now - lastHit < 100) return;
      lastHit = now;
      var k = Math.min(1, v / 1800),
        f = jit(190 + k * -30);
      tone("sine", f, f * 0.96, 0.07 + k * 0.05, 0.12 + k * 0.3, 0, 0.004);
      tone("sine", f * 2.3, f * 2.2, 0.04, 0.02 + k * 0.05, 0, 0.003);
    }
  };

  var MUSIC = {
    repo: "Zunkz/furrest-songs",
    branch: "main",
    folders: [""],
    first: document.documentElement.getAttribute("data-theme") === "snow" ? "the rack.mp3" : "RUDOLPH REINDEER BOY.mp3",
    vol: 0.06,
    fadeIn: 0.25,
    fadeOut: 0.7,
  };
  var VMAX = 0.6;
  var sv = parseFloat(stGet("furrest-vol2"));
  if (sv >= 0 && sv <= 100) MUSIC.vol = (sv / 100) * VMAX;
  function sfxMul() {
    return Math.min(3, MUSIC.vol / 0.06);
  }
  var rng = document.getElementById("volRng"),
    pc = document.getElementById("volPct"),
    bc = null;
  try {
    if (window.BroadcastChannel) bc = new BroadcastChannel("furrest-audio");
  } catch (_) {}
  function bcSend(m) {
    try {
      if (bc) bc.postMessage(m);
    } catch (_) {}
  }

  function showVol(v) {
    MUSIC.vol = (v / 100) * VMAX;
    if (rng) {
      rng.value = v;
      rng.style.setProperty("--p", v + "%");
      rng.setAttribute("aria-valuetext", v + "%");
    }
    if (pc) pc.textContent = v + "%";
    if (master) master.gain.value = 0.14 * sfxMul();
    if (sp && sp.gain && ac && spActive())
      sp.gain.gain.setTargetAtTime(MUSIC.vol, ac.currentTime, 0.05);
  }
  if (rng) {
    rng.value = Math.round((MUSIC.vol / VMAX) * 100);
    if (pc) pc.textContent = rng.value + "%";
    rng.style.setProperty("--p", rng.value + "%");
    rng.addEventListener("input", function () {
      var v = +rng.value;
      showVol(v);
      stSet("furrest-vol2", v);
      bcSend({ vol: v });
    });
  }
  var sp = {
    paused: false,
    a: null,
    gain: null,
    prev: null,
    pt: 0,
    list: [],
    i: 0,
    loading: false,
    want: false,
    g: 0,
    timer: 0,
    base: "",
    errs: 0,
  };
  // Sound, its button and its slider exist only where the music player does
  function hasPlayer() {
    var r = __route();
    return (r === "radio" || r === "music") && !(window.__inIndex && window.__inIndex());
  }
  function showControls() {
    document.documentElement.classList.toggle("no-audio", !hasPlayer());
  }
  window.addEventListener("hashchange", function () { setTimeout(showControls, 0); });
  setInterval(showControls, 200);
  function spActive() {
    return sp.want && !document.hidden && (__route() === "radio" || __route() === "music") && !(window.__inIndex && window.__inIndex());
  }
  function spShuffle() {
    var l = sp.list,
      j,
      t,
      i;
    for (i = l.length - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      t = l[i];
      l[i] = l[j];
      l[j] = t;
    }
  }
  function spNice(x) {
    x = x.replace(/\s+/g, " ").trim();
    return /^[a-z0-9 _.-]+$/.test(x)
      ? x
          .replace(/[-_]+/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .replace(/\b([a-z])/g, function (c) {
            return c.toUpperCase();
          })
      : x;
  }
  function spEntry(n) {
    var f,
      t = "",
      a = "",
      tag = false;
    if (typeof n === "string") f = n;
    else if (n && typeof n.file === "string") {
      f = n.file;
      t = n.title || "";
      a = n.artist || "";
      tag = !!(t && a);
    } else return null;
    if (!t) {
      var b = f
          .replace(/^.*\//, "")
          .replace(/\.[^.]+$/, "")
          .replace(/[\s_-]*[(\[]?\d{2,3}\s?k(?:bps)?[)\]]?$/i, "")
          .replace(/[\s_-]+$/, ""),
        m = /^(.+?)(?:\s+[-–—]\s+|\s+by\s+)(.+)$/i.exec(b);
      if (m) {
        a = a || m[1];
        b = m[2];
      }
      t = b;
    }
    return { f: f, t: spNice(t), a: spNice(a), tag: tag };
  }
  function spTags(e) {
    if (e.tag || e.tried) return e.pr || Promise.resolve();
    e.tried = true;
    e.pr = fetch(sp.base + encodeURIComponent(e.f).replace(/%2F/g, "/"), {
      headers: { Range: "bytes=0-32767" },
    })
      .then(function (r) {
        return r.arrayBuffer();
      })
      .then(function (buf) {
        var d = new Uint8Array(buf);
        if (d[0] !== 73 || d[1] !== 68 || d[2] !== 51) return;
        var v = d[3],
          flags = d[5],
          sz =
            ((d[6] & 127) << 21) |
            ((d[7] & 127) << 14) |
            ((d[8] & 127) << 7) |
            (d[9] & 127),
          p = 10,
          end = Math.min(d.length, 10 + sz),
          T = "",
          A = "";
        if (flags & 64) {
          var es =
            v === 4
              ? ((d[10] & 127) << 21) |
                ((d[11] & 127) << 14) |
                ((d[12] & 127) << 7) |
                (d[13] & 127)
              : ((d[10] << 24) | (d[11] << 16) | (d[12] << 8) | d[13]) + 4;
          p += es;
        }
        while (p + 10 < end) {
          var id = String.fromCharCode(d[p], d[p + 1], d[p + 2], d[p + 3]);
          if (!/^[A-Z0-9]{4}$/.test(id)) break;
          var fs =
            v === 4
              ? ((d[p + 4] & 127) << 21) |
                ((d[p + 5] & 127) << 14) |
                ((d[p + 6] & 127) << 7) |
                (d[p + 7] & 127)
              : (d[p + 4] << 24) |
                (d[p + 5] << 16) |
                (d[p + 6] << 8) |
                d[p + 7];
          if (fs <= 0 || p + 10 + fs > d.length) break;
          if (id === "TIT2" || id === "TPE1" || id === "TPE2") {
            var enc = d[p + 10],
              body = d.subarray(p + 11, p + 10 + fs),
              txt = "";
            try {
              txt = new TextDecoder(
                enc === 0
                  ? "iso-8859-1"
                  : enc === 1
                    ? "utf-16"
                    : enc === 2
                      ? "utf-16be"
                      : "utf-8",
              )
                .decode(body)
                .replace(/\0+$/, "")
                .replace(/\0.*/, "")
                .trim();
            } catch (_) {}
            if (id === "TIT2") T = txt;
            else if (id === "TPE1" || !A) A = txt;
          }
          p += 10 + fs;
        }
        if (T || A) {
          if (T) e.t = T;
          if (A) e.a = A;
          e.tag = true;
          if (sp.list[sp.i] === e) spNow();
          hRow(e);
        }
      })
      .catch(function () {});
    return e.pr;
  }
  var HIST = [],
    HCUR = null;
  function hCopy(txt, el) {
    function done() {
      el.classList.add("ok");
      setTimeout(function () {
        el.classList.remove("ok");
      }, 1200);
    }
    function fb() {
      try {
        var t = document.createElement("textarea");
        t.value = txt;
        t.style.cssText = "position:fixed;opacity:0;left:-999px";
        document.body.appendChild(t);
        t.select();
        document.execCommand("copy");
        t.remove();
        done();
      } catch (_) {}
    }
    if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(txt).then(done, fb);
    else fb();
  }
  function hRow(e) {
    var li = e._li;
    if (!li || !li.isConnected) return;
    var bt = li.firstChild,
      b = bt.querySelector("b"),
      a = bt.querySelector("span");
    if (b) b.textContent = e.t;
    if (e.a) {
      if (!a) {
        a = document.createElement("span");
        b.after(a);
      }
      a.textContent = e.a;
    }
  }
  var hIO = null,
    hQ = 0;
  function hLoadAll() {
    if (hQ) return;
    var q = sp.list.filter(function (e) {
      return !e.tag && !e.tried;
    });
    if (!q.length) return;
    hQ = 1;
    var n = 0;
    function nx() {
      var e = q.shift();
      if (!e) {
        if (--n === 0) hQ = 0;
        return;
      }
      spTags(e).then(nx, nx);
    }
    for (var i = 0; i < 4; i++) {
      n++;
      nx();
    }
  }
  function hDraw() {
    var l = document.getElementById("npHistList"),
      b = document.getElementById("npHistBtn"),
      nb = document.getElementById("npBox");
    if (!l) return;
    var all = sp.list.slice().sort(function (x, y) {
        return x.t.localeCompare(y.t, undefined, { sensitivity: "base" });
      }),
      q = "",
      last = HIST[0],
      cur = sp.list[sp.i],
      st = l.parentNode.scrollTop;
    if (b) b.hidden = !all.length;
    if (!all.length && nb) {
      nb.classList.remove("hist");
      if (b) b.setAttribute("aria-expanded", "false");
    }
    l.textContent = "";
    all.forEach(function (x) {
      var txt = (x.a ? x.a + " - " : "") + x.t;
      if (q && txt.toLowerCase().indexOf(q) < 0) return;
      var li = document.createElement("li"),
        bt = document.createElement("button"),
        t = document.createElement("b"),
        cp = document.createElement("button");
      li._e = x;
      x._li = li;
      li.className =
        "hrow" + (x === last ? " last" : "") + (x === cur ? " cur" : "");
      bt.type = "button";
      bt.className = "hplay";
      t.textContent = x.t;
      bt.appendChild(t);
      if (x.a) {
        var a = document.createElement("span");
        a.textContent = x.a;
        bt.appendChild(a);
      }
      if (x === last) {
        var tg = document.createElement("i");
        tg.className = "tag";
        tg.textContent = T("js.pl.last", "Last played");
        bt.appendChild(tg);
      }
      if (x === cur) {
        var tc = document.createElement("i");
        tc.className = "tag now";
        tc.textContent = T("js.pl.now", "Now playing");
        bt.appendChild(tc);
      }
      bt.addEventListener("click", function () {
        spPlay(x);
      });
      cp.type = "button";
      cp.className = "hcopy";
      cp.setAttribute("aria-label", T("js.pl.copy", "Copy song name"));
      cp.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/></svg>';
      cp.addEventListener("click", function (e) {
        e.stopPropagation();
        spTags(x).then(function () {
          hCopy((x.a ? x.a + " - " : "") + x.t, cp);
        });
      });
      li.appendChild(bt);
      li.appendChild(cp);
      l.appendChild(li);
      if (hIO && !x.tag && !x.tried) hIO.observe(li);
    });
    l.parentNode.scrollTop = st;
  }
  function hTrack(e) {
    if (HCUR && HCUR !== e) {
      HIST = HIST.filter(function (x) {
        return x !== HCUR && x !== e;
      });
      HIST.unshift(HCUR);
      if (HIST.length > 10) HIST.length = 10;
    }
    HCUR = e;
    var pv = document.getElementById("npPrev");
    if (pv) pv.disabled = !HIST.length;
    hDraw();
  }
  (function () {
    var b = document.getElementById("npHistBtn"),
      nb = document.getElementById("npBox");
    if (!b || !nb) return;
    function set(v) {
      nb.classList.toggle("hist", v);
      b.setAttribute("aria-expanded", v ? "true" : "false");
      if (v) {
        hDraw();
        hLoadAll();
        var h = document.querySelector("#npHistList .last");
        if (h) h.scrollIntoView({ block: "center" });
      }
    }
    if (window.IntersectionObserver) {
      hIO = new IntersectionObserver(
        function (en) {
          en.forEach(function (x) {
            if (x.isIntersecting) {
              hIO.unobserve(x.target);
              if (x.target._e) spTags(x.target._e);
            }
          });
        },
        { root: document.getElementById("npHistList") },
      );
    }
    // scrolling in the song list stays in the list: it never moves the page on to the Index
    var pn = document.getElementById("npHistPanel"),
      ls = document.getElementById("npHistList");
    if (pn && ls) {
      var room = function () { return ls.scrollHeight - ls.clientHeight; };
      pn.addEventListener("wheel", function (e) {
        if (e.ctrlKey) return;
        if (!ls.contains(e.target) || (e.deltaY < 0 && ls.scrollTop <= 0) || (e.deltaY > 0 && ls.scrollTop >= room() - 1)) e.preventDefault();
      }, { passive: false });
      pn.addEventListener("touchmove", function (e) {
        if (e.cancelable && (!ls.contains(e.target) || room() <= 0)) e.preventDefault();
      }, { passive: false });
      pn.addEventListener("keydown", function (e) {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === " " && e.target.tagName === "BUTTON") return;
        var page = ls.clientHeight,
          dy = { ArrowUp: -40, ArrowDown: 40, PageUp: -page, PageDown: page, Home: -ls.scrollHeight, End: ls.scrollHeight, " ": e.shiftKey ? -page : page }[e.key];
        if (!dy) return;
        e.preventDefault();
        ls.scrollTop += dy;
      });
    }
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      set(!nb.classList.contains("hist"));
    });
    document.addEventListener("click", function (e) {
      if (nb.classList.contains("hist") && !nb.contains(e.target)) set(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nb.classList.contains("hist")) {
        set(false);
        b.focus();
      }
    });
  })();
  function spPaused(v) {
    sp.paused = v;
    stSet("furrest-paused", v ? 1 : 0);
    var b = document.getElementById("npPause");
    if (b) {
      b.classList.toggle("isp", v);
      b.setAttribute("aria-label", v ? T("js.pl.play", "Play") : T("js.pl.pause", "Pause"));
    }
  }
  (function () {
    var b = document.getElementById("npPause"),
      pv = document.getElementById("npPrev");
    if (b)
      b.addEventListener("click", function () {
        if (!sp.a || !sp.list.length) return;
        if (sp.paused) {
          spPaused(false);
          if (spActive()) sp.a.play().catch(function () {});
        } else {
          spPaused(true);
          sp.a.pause();
        }
      });
    if (pv)
      pv.addEventListener("click", function () {
        if (HIST[0]) spPlay(HIST[0]);
      });
  })();
  var npTm = 0;
  function npSize(fn) {
    var nb = document.getElementById("npBox");
    if (
      !nb ||
      !nb.classList.contains("show") ||
      matchMedia("(prefers-reduced-motion:reduce)").matches ||
      (window.__lowfx && window.__lowfx())
    ) {
      fn();
      return;
    }
    clearTimeout(npTm);
    var w0 = nb.getBoundingClientRect().width;
    nb.style.width = "";
    fn();
    var w1 = nb.getBoundingClientRect().width;
    if (Math.abs(w0 - w1) < 1) return;
    nb.style.width = w0 + "px";
    void nb.offsetWidth;
    nb.style.width = w1 + "px";
    npTm = setTimeout(function () {
      nb.style.width = "";
    }, 420);
  }

  (function () {
    var nb = document.getElementById("npBox"),
      tx = document.getElementById("npTxt"),
      nl = document.getElementById("navLogo"),
      de = document.documentElement,
      mob = matchMedia(window.FURREST_MOBILE_MQ || "(max-width:640px)"),
      calm = matchMedia("(prefers-reduced-motion:reduce)"),
      els = [document.getElementById("npTitle"), document.getElementById("npArt")],
      tm = 0,
      PAUSE = 1400 ,
      SPEED = 0.035 ;
    if (!nb || !tx) return;
    function fit() {
      if (!nl) return;
      var r = nl.getBoundingClientRect();
      de.style.setProperty("--npl", Math.ceil(r.right + 12) + "px");
    }
    function stop(el) {
      if (el._mq) cancelAnimationFrame(el._mq);
      el._mq = 0;
      el.scrollLeft = 0;
      el.classList.remove("npe");
    }
    function run(el, d) {
      var t0 = performance.now(),
        mv = d / SPEED,
        cyc = 2 * (PAUSE + mv);
      function frame(now) {
        var k = (now - t0) % cyc,
          x;
        if (k < PAUSE) x = 0;
        else if (k < PAUSE + mv) x = (k - PAUSE) * SPEED;
        else if (k < 2 * PAUSE + mv) x = d;
        else x = d - (k - 2 * PAUSE - mv) * SPEED;
        el.scrollLeft = x;
        el._mq = requestAnimationFrame(frame);
      }
      el._mq = requestAnimationFrame(frame);
    }
    function update() {
      fit();
      els.forEach(function (el) {
        if (!el) return;
        stop(el);
        if (
          !mob.matches ||
          el.style.display === "none" ||
          !nb.classList.contains("show") ||
          !nb.classList.contains("open")
        )
          return;
        var d = el.scrollWidth - el.clientWidth;
        if (d <= 1) return;
        if (calm.matches || (window.__lowfx && window.__lowfx())) el.classList.add("npe");
        else run(el, d);
      });
    }
    function soon() {
      clearTimeout(tm);
      tm = setTimeout(update, 160);
    }
    if (window.ResizeObserver) new ResizeObserver(soon).observe(tx);
    if (window.MutationObserver) {
      new MutationObserver(soon).observe(tx, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["style"],
      });
      new MutationObserver(soon).observe(nb, { attributes: true, attributeFilter: ["class"] });
    }
    addEventListener("resize", soon);
    addEventListener("orientationchange", soon);
    addEventListener("popstate", soon);
    if (mob.addEventListener) mob.addEventListener("change", soon);
    fit();
  })();
  function spNow() {
    var e = sp.list[sp.i],
      T = document.getElementById("npTitle"),
      A = document.getElementById("npArt");
    if (!e || !T) return;
    npSize(function () {
      T.textContent = e.t;
      A.textContent = e.a;
      A.style.display = e.a ? "" : "none";
    });
    hTrack(e);
    spTags(e);
  }
  function spPlay(e) {
    var i = sp.list.indexOf(e);
    if (i < 0 || !sp.a) return;
    sp.i = i;
    sp.errs = 0;
    sp.a.src = sp.base + encodeURIComponent(e.f).replace(/%2F/g, "/");
    spNow();
    spPaused(false);
    if (sp.gain && ac && ac.state === "suspended") ac.resume();
    if (spActive()) sp.a.play().catch(function () {});
  }
  function spNext() {
    if (!sp.list.length) return;
    sp.i++;
    if (sp.i >= sp.list.length) {
      var last = sp.list[sp.list.length - 1];
      spShuffle();
      if (sp.list.length > 1 && sp.list[0] === last) {
        sp.list.push(sp.list.shift());
      }
      sp.i = 0;
    }
    sp.a.src =
      sp.base + encodeURIComponent(sp.list[sp.i].f).replace(/%2F/g, "/");
    spNow();
    spPaused(false);
    try {
      var nx = sp.list[(sp.i + 1) % sp.list.length];
      fetch(sp.base + encodeURIComponent(nx.f).replace(/%2F/g, "/")).catch(
        function () {},
      );
    } catch (_) {}
    if (spActive()) sp.a.play().catch(function () {});
  }
  function spRamp(up) {
    var g = sp.gain.gain,
      c = ac.currentTime,
      cur = g.value;
    g.cancelScheduledValues(c);
    g.setValueAtTime(cur, c);
    g.setTargetAtTime(
      up ? MUSIC.vol : 0,
      c,
      (up ? MUSIC.fadeIn : MUSIC.fadeOut) / 4,
    );
  }
  function spKick() {
    if (!sp.a || !sp.list.length || !spActive() || sp.paused) return;
    if (sp.gain && ac && ac.state === "suspended") ac.resume();
    if (sp.a.paused) sp.a.play().catch(function () {});
  }
  function spTick() {
    if (!sp.a) return;
    var act = spActive();
    if (act !== sp.prev) {
      sp.prev = act;
      clearTimeout(sp.pt);
      var nb = document.getElementById("npBox");
      if (nb) nb.classList.toggle("show", act);
      if (act) {
        if (sp.gain && ac.state === "suspended") ac.resume();
        if (sp.a.paused && !sp.paused) sp.a.play().catch(function () {});
        if (sp.gain) spRamp(true);
      } else {
        if (nb && nb.classList.contains("hist")) {
          nb.classList.remove("hist");
          var hb = document.getElementById("npHistBtn");
          if (hb) hb.setAttribute("aria-expanded", "false");
        }
        if (sp.gain) spRamp(false);
        sp.pt = setTimeout(
          function () {
            if (!spActive()) sp.a.pause();
          },
          MUSIC.fadeOut * 1000 * 1.3,
        );
      }
    }
    if (!sp.gain) {
      sp.g += ((act ? 1 : -1) * 0.1) / (act ? MUSIC.fadeIn : MUSIC.fadeOut);
      sp.g = Math.max(0, Math.min(1, sp.g));
      sp.a.volume = MUSIC.vol * sp.g;
      if (!act && sp.g === 0 && !sp.a.paused) sp.a.pause();
    }
    if (act && sp.a.paused && !sp.paused && sp.list.length)
      sp.a.play().catch(function () {});
  }
  function spPinFirst() {
    var want = String(MUSIC.first || "")
      .replace(/^.*\//, "")
      .toLowerCase();
    if (!want || sp.list.length < 2) return;
    for (var i = 0; i < sp.list.length; i++) {
      if (sp.list[i].f.replace(/^.*\//, "").toLowerCase() === want) {
        sp.list.unshift(sp.list.splice(i, 1)[0]);
        return;
      }
    }
  }
  function spInit(list, base) {
    sp.list = list.map(spEntry).filter(function (e) {
      return e && /\.(mp3|ogg|m4a|wav|opus|aac)$/i.test(e.f);
    });
    if (!sp.list.length) return;
    sp.base = base;
    spShuffle();
    spPinFirst();
    var a = new Audio();
    a.preload = "auto";
    a.crossOrigin = "anonymous";
    a.setAttribute("aria-hidden", "true");
    a.style.display = "none";
    document.body.appendChild(a);
    sp.a = a;
    try {
      var c = ctx();
      if (c) {
        sp.gain = c.createGain();
        sp.gain.gain.value = 0;
        c.createMediaElementSource(a).connect(sp.gain);
        sp.gain.connect(c.destination);
        if (c.state === "suspended") c.resume();
      }
    } catch (_) {
      sp.gain = null;
    }
    a.addEventListener("ended", function () {
      sp.errs = 0;
      spNext();
    });
    a.addEventListener("error", function () {
      try {
        console.warn("radio: failed to load", a.src, a.error && a.error.code);
      } catch (_) {}
      if (++sp.errs <= sp.list.length) spNext();
    });
    sp.i = -1;
    sp.timer = setInterval(spTick, 100);
    var wasPaused = stGet("furrest-paused") === "1";
    spNext();
    if (wasPaused) {
      spPaused(true);
      a.pause();
    }
    hDraw();
  }
  function spLoad() {
    if (sp.loading) return;
    sp.loading = true;
    var CDN =
        "https://cdn.jsdelivr.net/gh/" + MUSIC.repo + "@" + MUSIC.branch + "/",
      RAW =
        "https://raw.githubusercontent.com/" +
        MUSIC.repo +
        "/" +
        MUSIC.branch +
        "/",
      k = 0;
    (function tryNext() {
      if (k >= MUSIC.folders.length) {
        sp.loading = false;
        return;
      }
      var folder = MUSIC.folders[k++],
        base = CDN + folder;
      function getList(u) {
        return fetch(u, { cache: "no-store" }).then(function (r) {
          if (!r.ok) throw 0;
          return r.json();
        });
      }
      getList(RAW + folder + "playlist.json")
        .catch(function () {
          return getList(base + "playlist.json");
        })
        .then(function (l) {
          if (!Array.isArray(l) || !l.length) throw 0;
          spInit(l, base);
        })
        .catch(tryNext);
    })();
  }
  (function () {
    var c = document.getElementById("npCopy");
    if (c)
      c.addEventListener("click", function () {
        var e = sp.list[sp.i];
        if (!e) return;
        var txt = (e.a ? e.a + " - " : "") + e.t;
        function done() {
          c.classList.add("ok");
          setTimeout(function () {
            c.classList.remove("ok");
            0;
          }, 1400);
        }
        function fb() {
          try {
            var t = document.createElement("textarea");
            t.value = txt;
            t.style.cssText = "position:fixed;opacity:0;left:-999px";
            document.body.appendChild(t);
            t.select();
            document.execCommand("copy");
            t.remove();
            done();
          } catch (_) {}
        }
        if (navigator.clipboard && navigator.clipboard.writeText)
          navigator.clipboard.writeText(txt).then(done, fb);
        else fb();
      });
  })();
  (function () {
    var k = document.getElementById("npSkip");
    if (k)
      k.addEventListener("click", function () {
        if (sp.a && sp.list.length > 1) {
          sp.errs = 0;
          spNext();
        }
      });
  })();
  function spSet(v) {
    sp.want = v;
    if (!v) spPaused(false);
    if (v && !sp.loading) spLoad();
  }

  var LONGPRESS = 500,
    tch = { mode: false, fired: false, t: 0 },

    mobMq = matchMedia(window.FURREST_MOBILE_MQ || "(max-width:640px)");

  (function () {
    var box = document.getElementById("volBox");
    if (!box || !rng) return;
    var tm = 0,
      drag = false,
      hov = 0,
      dly = 200 ,
      pinned = false ;
    var nb = document.getElementById("npBox");
    function vis(v) {
      if (!v) pinned = false;
      box.classList.toggle("show", v);
      if (nb) nb.classList.toggle("shift", v);
    }
    function show() {
      if (!btn.classList.contains("on") && !pinned) return;
      clearTimeout(tm);
      vis(true);
    }
    function later() {
      clearTimeout(tm);
      tm = setTimeout(function () {
        if (drag || hov > 0) return;
        vis(false);
      }, dly);
    }

    function enter(e) {
      if (e && e.pointerType === "touch") return;
      hov++;
      show();
    }
    function leave(e) {
      if (e && e.pointerType === "touch") return;
      hov = Math.max(0, hov - 1);
      later();
    }
    addEventListener(
      "pointerdown",
      function (e) {
        dly = e.pointerType === "touch" ? 3000 : 200;

        if (e.target.closest && e.target.closest("#pill, .navlink")) {
          if (box.classList.contains("show")) {
            clearTimeout(tm);
            later();
          }
          return;
        }
        if (
          e.pointerType === "touch" &&
          box.classList.contains("show") &&
          !box.contains(e.target) &&
          !btn.contains(e.target)
        ) {
          clearTimeout(tm);
          vis(false);
        }

        if (
          nb &&
          mobMq.matches &&
          nb.classList.contains("open") &&
          !nb.contains(e.target) &&
          !box.contains(e.target) &&
          !btn.contains(e.target)
        ) {
          nb.classList.remove("open");
          clearTimeout(tm);
          vis(false);
        }
      },
      true,
    );
    [btn, box].forEach(function (el) {
      el.addEventListener("pointerenter", enter);
      el.addEventListener("pointerleave", leave);
    });
    rng.addEventListener("pointerdown", function () {
      drag = true;
      show();
    });
    addEventListener(
      "pointerup",
      function () {
        if (drag) {
          drag = false;
          later();
        }
      },
      true,
    );
    rng.addEventListener("input", function () {
      show();
      if (!drag && !hov) later();
    });
    rng.addEventListener("focus", show);
    rng.addEventListener("blur", later);
    btn.addEventListener("click", function () {
      if (tch.mode) {

        if (tch.fired) return;
        clearTimeout(tm);
        var isOpen = mobMq.matches ? nb && nb.classList.contains("open") : box.classList.contains("show");
        if (isOpen) {
          if (nb) nb.classList.remove("open");
          vis(false);
        } else {
          if (nb) nb.classList.add("open");
          pinned = true;
          vis(true);
          later();
        }
        return;
      }
      setTimeout(function () {
        if (btn.classList.contains("on")) {
          show();
          later();
        } else {
          clearTimeout(tm);
          vis(false);
        }
      }, 0);
    });
  })();
  function toggleSound() {
    on = !on;
    stSet("furrest-sfx", on ? "1" : "0");
    bcSend({ sfx: on ? 1 : 0 });
    if (on) {
      var a = ctx();
      if (a && a.state === "suspended") a.resume();
      setTimeout(function () {
        window.__sfx && window.__sfx("pop");
      }, 60);
    }
    spSet(on);
    paint();
    if (!on) {
      var npb = document.getElementById("npBox");
      if (npb) npb.classList.remove("open");
    }
  }
  btn.addEventListener("click", function () {

    if (!tch.mode) toggleSound();
  });
  btn.addEventListener("pointerdown", function (e) {
    tch.mode = e.pointerType === "touch" || mobMq.matches;
    tch.fired = false;
    clearTimeout(tch.t);
    if (!tch.mode) return;
    tch.t = setTimeout(function () {
      tch.fired = true;
      if (navigator.vibrate) navigator.vibrate(18);
      toggleSound();
    }, LONGPRESS);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) {
    btn.addEventListener(ev, function () {
      clearTimeout(tch.t);
    });
  });
  btn.addEventListener("keydown", function () {
    tch.mode = false;
  });

  btn.addEventListener("contextmenu", function (e) {
    if (tch.mode) e.preventDefault();
  });

  function wake() {
    if (on) {
      var a = ctx();
      if (a && a.state === "suspended") a.resume();
      if (!sp.want) spSet(true);
      spKick();
    }
  }
  ["pointerdown", "keydown", "touchstart"].forEach(function (ev) {
    addEventListener(ev, wake, { capture: true, passive: true });
  });

  function setOn(v) {
    if (v === on) return;
    on = v;
    if (on) {
      var a = ctx();
      if (a && a.state === "suspended") a.resume().catch(function () {});
    }
    spSet(on);
    paint();
    if (!on) {
      var npb = document.getElementById("npBox");
      if (npb) npb.classList.remove("open");
    }
  }
  function syncFromStore() {
    var v = parseFloat(stGet("furrest-vol2"));
    if (v >= 0 && v <= 100 && Math.abs(v - Math.round((MUSIC.vol / VMAX) * 100)) >= 1) showVol(v);
    var s = stGet("furrest-sfx");
    if (s !== null) setOn(s === "1");
  }
  if (bc)
    bc.onmessage = function (e) {
      var d = e.data || {};
      if (typeof d.vol === "number" && d.vol >= 0 && d.vol <= 100) {
        stSet("furrest-vol2", d.vol);
        showVol(d.vol);
      }
      if (d.sfx === 0 || d.sfx === 1) {
        stSet("furrest-sfx", d.sfx ? "1" : "0");
        setOn(!!d.sfx);
      }
    };
  addEventListener("storage", function (e) {
    if (!e.key || e.key === "furrest-vol2" || e.key === "furrest-sfx") syncFromStore();
  });
  addEventListener("pageshow", syncFromStore);
  addEventListener("focus", syncFromStore);
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) syncFromStore();
  });
  paint();
  if (on) spSet(true);
})();
