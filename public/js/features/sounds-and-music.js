// Throw sounds, the radio's music player, its song list and the volume slider.
(function () {
  var btn = document.getElementById("sfxBtn");
  if (!btn) return;

  var audio = null;
  var master = null;
  var on = false;
  var lastHit = 0;
  var noise = null;

  /* ---- Saved settings ---- */

  var NAME_PREFIX = "furrest:";

  // window.name is the fallback when storage is blocked
  function readWindowName() {
    try {
      if (window.name.indexOf(NAME_PREFIX) === 0) {
        return JSON.parse(window.name.slice(NAME_PREFIX.length)) || {};
      }
    } catch (_) {}

    return {};
  }

  function loadSetting(key) {
    var value = null;
    try {
      value = localStorage.getItem(key);
    } catch (_) {}
    if (value === null) {
      try {
        value = sessionStorage.getItem(key);
      } catch (_) {}
    }

    if (value === null) {
      var stored = readWindowName();
      if (stored[key] !== undefined) value = String(stored[key]);
    }
    return value;
  }

  function saveSetting(key, value) {
    value = String(value);
    try {
      localStorage.setItem(key, value);
    } catch (_) {}
    try {
      sessionStorage.setItem(key, value);
    } catch (_) {}
    try {
      if (!window.name || window.name.indexOf(NAME_PREFIX) === 0) {
        var stored = readWindowName();
        stored[key] = value;
        window.name = NAME_PREFIX + JSON.stringify(stored);
      }
    } catch (_) {}
  }

  on = loadSetting("furrest-sfx") === "1";

  /* ---- Throw sounds ---- */

  function getAudio() {
    if (audio) return audio;
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      audio = new AudioCtx();

      master = audio.createGain();
      master.gain.value = 0.14 * (typeof effectsVolume === "function" ? effectsVolume() : 1);
      var lowpass = audio.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.value = 4800;
      lowpass.Q.value = 0.4;
      var compressor = audio.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 24;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.2;
      master.connect(lowpass);
      lowpass.connect(compressor);
      compressor.connect(audio.destination);

      var length = audio.sampleRate * 1;
      var buffer = audio.createBuffer(1, length, audio.sampleRate);
      var samples = buffer.getChannelData(0);
      var level = 0;

      for (var i = 0; i < length; i++) {
        level = level * 0.6 + (Math.random() * 2 - 1) * 0.4;
        samples[i] = level * 1.6;
      }
      noise = buffer;
    } catch (_) {
      audio = null;
    }

    return audio;
  }

  function paintButton() {
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    var label = on ? T("js.snd.on", "Throw sounds: on") : T("js.snd.off", "Throw sounds: off");
    btn.setAttribute("aria-label", label);
  }

  function envelope(node, start, attack, volume, decay) {
    node.gain.setValueAtTime(0, start);
    node.gain.linearRampToValueAtTime(volume, start + attack);
    node.gain.setTargetAtTime(0, start + attack, decay);
  }

  function tone(type, from, to, length, volume, delay, attack) {
    var start = audio.currentTime + (delay || 0);
    var osc = audio.createOscillator();
    var gain = audio.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), start + length);
    envelope(gain, start, attack || 0.012, volume, length / 4);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + length * 2 + 0.05);
  }

  function whoosh(from, to, length, volume) {
    var start = audio.currentTime;
    var source = audio.createBufferSource();
    var filter = audio.createBiquadFilter();
    var gain = audio.createGain();

    source.buffer = noise;
    filter.type = "bandpass";
    filter.Q.value = 0.6;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + length * 0.4);
    gain.gain.setTargetAtTime(0, start + length * 0.4, length * 0.22);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(start);
    source.stop(start + length * 1.6);
  }

  function jitter(freq) {
    return freq * (1 + (Math.random() - 0.5) * 0.1);
  }

  window.__sfx = function (kind, strength) {
    if (!on || !audio || audio.state !== "running" || document.hidden || !hasPlayer()) return;
    var now = performance.now();
    if (kind === "pop") {
      var freq = jitter(523);
      tone("sine", freq, freq * 1.2, 0.14, 0.12);
    } else if (kind === "hit") {
      if (strength < 170 || now - lastHit < 100) return;
      lastHit = now;
      var force = Math.min(1, strength / 1800);
      var freq = jitter(190 + force * -30);
      tone("sine", freq, freq * 0.96, 0.07 + force * 0.05, 0.12 + force * 0.3, 0, 0.004);
      tone("sine", freq * 2.3, freq * 2.2, 0.04, 0.02 + force * 0.05, 0, 0.003);
    }
  };

  /* ---- Volume ---- */

  var MUSIC = {
    repo: "Zunkz/furrest-songs",
    branch: "main",
    folders: [""],
    first:
      document.documentElement.getAttribute("data-theme") === "snow"
        ? "the rack.mp3"
        : "RUDOLPH REINDEER BOY.mp3",
    vol: 0.06,
    fadeIn: 0.25,
    fadeOut: 0.7,
  };

  var MAX_VOLUME = 0.6;
  var savedVolume = parseFloat(loadSetting("furrest-vol2"));

  if (savedVolume >= 0 && savedVolume <= 100) MUSIC.vol = (savedVolume / 100) * MAX_VOLUME;

  function effectsVolume() {
    return Math.min(3, MUSIC.vol / 0.06);
  }

  var slider = document.getElementById("volRng");
  var volumeLabel = document.getElementById("volPct");
  var channel = null;

  try {
    if (window.BroadcastChannel) channel = new BroadcastChannel("furrest-audio");
  } catch (_) {}

  function broadcast(message) {
    try {
      if (channel) channel.postMessage(message);
    } catch (_) {}
  }

  function setVolume(value) {
    MUSIC.vol = (value / 100) * MAX_VOLUME;
    if (slider) {
      slider.value = value;
      slider.style.setProperty("--p", value + "%");
      slider.setAttribute("aria-valuetext", value + "%");
    }

    if (volumeLabel) volumeLabel.textContent = value + "%";
    if (master) master.gain.value = 0.14 * effectsVolume();
    if (player && player.gain && audio && shouldPlay()) {
      player.gain.gain.setTargetAtTime(MUSIC.vol, audio.currentTime, 0.05);
    }
  }

  if (slider) {
    slider.value = Math.round((MUSIC.vol / MAX_VOLUME) * 100);
    if (volumeLabel) volumeLabel.textContent = slider.value + "%";
    slider.style.setProperty("--p", slider.value + "%");

    slider.addEventListener("input", function () {
      var value = +slider.value;
      setVolume(value);
      saveSetting("furrest-vol2", value);
      broadcast({ vol: value });
    });
  }

  /* ---- Player ---- */

  var player = {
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

  // sound and its controls only exist where the player is
  function hasPlayer() {
    var route = __route();
    return (route === "radio" || route === "music") && !(window.__inIndex && window.__inIndex());
  }

  function showControls() {
    document.documentElement.classList.toggle("no-audio", !hasPlayer());
  }

  window.addEventListener("hashchange", function () {
    setTimeout(showControls, 0);
  });
  setInterval(showControls, 200);

  function shouldPlay() {
    return (
      player.want &&
      !document.hidden &&
      (__route() === "radio" || __route() === "music") &&
      !(window.__inIndex && window.__inIndex())
    );
  }

  function shuffle() {
    var list = player.list;
    var j, other, i;
    for (i = list.length - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      other = list[i];
      list[i] = list[j];
      list[j] = other;
    }
  }

  function tidyName(name) {
    name = name.replace(/\s+/g, " ").trim();
    return /^[a-z0-9 _.-]+$/.test(name)
      ? name
          .replace(/[-_]+/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .replace(/\b([a-z])/g, function (letter) {
            return letter.toUpperCase();
          })
      : name;
  }

  function songEntry(item) {
    var file;
    var title = "";
    var artist = "";
    var tagged = false;

    if (typeof item === "string") {
      file = item;
    } else if (item && typeof item.file === "string") {
      file = item.file;
      title = item.title || "";
      artist = item.artist || "";
      tagged = !!(title && artist);
    } else {
      return null;
    }

    if (!title) {
      var name = file
        .replace(/^.*\//, "")
        .replace(/\.[^.]+$/, "")
        .replace(/[\s_-]*[(\[]?\d{2,3}\s?k(?:bps)?[)\]]?$/i, "")
        .replace(/[\s_-]+$/, "");
      var parts = /^(.+?)(?:\s+[-–—]\s+|\s+by\s+)(.+)$/i.exec(name);
      if (parts) {
        artist = artist || parts[1];
        name = parts[2];
      }
      title = name;
    }

    return { f: file, t: tidyName(title), a: tidyName(artist), tag: tagged };
  }

  // reads title and artist from the ID3 tag at the start of the file
  function readTags(song) {
    if (song.tag || song.tried) return song.pr || Promise.resolve();
    song.tried = true;
    song.pr = fetch(player.base + encodeURIComponent(song.f).replace(/%2F/g, "/"), {
      headers: { Range: "bytes=0-32767" },
    })
      .then(function (res) {
        return res.arrayBuffer();
      })
      .then(function (buffer) {
        var bytes = new Uint8Array(buffer);
        if (bytes[0] !== 73 || bytes[1] !== 68 || bytes[2] !== 51) return;

        var version = bytes[3];
        var flags = bytes[5];
        var size =
          ((bytes[6] & 127) << 21) |
          ((bytes[7] & 127) << 14) |
          ((bytes[8] & 127) << 7) |
          (bytes[9] & 127);
        var pos = 10;
        var end = Math.min(bytes.length, 10 + size);
        var title = "";
        var artist = "";

        if (flags & 64) {
          var extSize =
            version === 4
              ? ((bytes[10] & 127) << 21) |
                ((bytes[11] & 127) << 14) |
                ((bytes[12] & 127) << 7) |
                (bytes[13] & 127)
              : ((bytes[10] << 24) | (bytes[11] << 16) | (bytes[12] << 8) | bytes[13]) + 4;
          pos += extSize;
        }

        while (pos + 10 < end) {
          var id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
          if (!/^[A-Z0-9]{4}$/.test(id)) break;
          var frameSize =
            version === 4
              ? ((bytes[pos + 4] & 127) << 21) |
                ((bytes[pos + 5] & 127) << 14) |
                ((bytes[pos + 6] & 127) << 7) |
                (bytes[pos + 7] & 127)
              : (bytes[pos + 4] << 24) |
                (bytes[pos + 5] << 16) |
                (bytes[pos + 6] << 8) |
                bytes[pos + 7];
          if (frameSize <= 0 || pos + 10 + frameSize > bytes.length) break;
          if (id === "TIT2" || id === "TPE1" || id === "TPE2") {
            var encoding = bytes[pos + 10];
            var body = bytes.subarray(pos + 11, pos + 10 + frameSize);
            var text = "";

            try {
              var charset;
              if (encoding === 0) charset = "iso-8859-1";
              else if (encoding === 1) charset = "utf-16";
              else if (encoding === 2) charset = "utf-16be";
              else charset = "utf-8";

              text = new TextDecoder(charset)
                .decode(body)
                .replace(/\0+$/, "")
                .replace(/\0.*/, "")
                .trim();
            } catch (_) {}

            if (id === "TIT2") title = text;
            else if (id === "TPE1" || !artist) artist = text;
          }

          pos += 10 + frameSize;
        }

        if (title || artist) {
          if (title) song.t = title;
          if (artist) song.a = artist;
          song.tag = true;
          if (player.list[player.i] === song) showCurrent();
          updateRow(song);
        }
      })
      .catch(function () {});

    return song.pr;
  }

  /* ---- Song list ---- */

  var played = [];
  var playing = null;

  function copyText(text, el) {
    function done() {
      el.classList.add("ok");
      setTimeout(function () {
        el.classList.remove("ok");
      }, 1200);
    }

    function fallback() {
      try {
        var area = document.createElement("textarea");
        area.value = text;
        area.style.cssText = "position:fixed;opacity:0;left:-999px";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        area.remove();
        done();
      } catch (_) {}
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  function updateRow(song) {
    var row = song._li;
    if (!row || !row.isConnected) return;

    var button = row.firstChild;
    var title = button.querySelector("b");
    var artist = button.querySelector("span");

    if (title) title.textContent = song.t;
    if (song.a) {
      if (!artist) {
        artist = document.createElement("span");
        title.after(artist);
      }
      artist.textContent = song.a;
    }
  }

  var rowObserver = null;
  var loadingTags = 0;

  function loadAllTags() {
    if (loadingTags) return;
    var queue = player.list.filter(function (song) {
      return !song.tag && !song.tried;
    });
    if (!queue.length) return;
    loadingTags = 1;
    var running = 0;

    function next() {
      var song = queue.shift();
      if (!song) {
        if (--running === 0) loadingTags = 0;
        return;
      }
      readTags(song).then(next, next);
    }

    for (var i = 0; i < 4; i++) {
      running++;
      next();
    }
  }

  function drawList() {
    var list = document.getElementById("npHistList");
    var button = document.getElementById("npHistBtn");
    var box = document.getElementById("npBox");
    if (!list) return;

    var songs = player.list.slice().sort(function (a, b) {
      return a.t.localeCompare(b.t, undefined, { sensitivity: "base" });
    });
    var query = "";
    var last = played[0];
    var current = player.list[player.i];
    var scroll = list.parentNode.scrollTop;

    if (button) button.hidden = !songs.length;
    if (!songs.length && box) {
      box.classList.remove("hist");
      if (button) button.setAttribute("aria-expanded", "false");
    }
    list.textContent = "";
    songs.forEach(function (song) {
      var text = (song.a ? song.a + " - " : "") + song.t;
      if (query && text.toLowerCase().indexOf(query) < 0) return;

      var row = document.createElement("li");
      var playBtn = document.createElement("button");
      var title = document.createElement("b");
      var copyBtn = document.createElement("button");

      row._e = song;
      song._li = row;
      row.className = "hrow" + (song === last ? " last" : "") + (song === current ? " cur" : "");
      playBtn.type = "button";
      playBtn.className = "hplay";
      title.textContent = song.t;
      playBtn.appendChild(title);
      if (song.a) {
        var artist = document.createElement("span");
        artist.textContent = song.a;
        playBtn.appendChild(artist);
      }

      if (song === last) {
        var lastTag = document.createElement("i");
        lastTag.className = "tag";
        lastTag.textContent = T("js.pl.last", "Last played");
        playBtn.appendChild(lastTag);
      }

      if (song === current) {
        var nowTag = document.createElement("i");
        nowTag.className = "tag now";
        nowTag.textContent = T("js.pl.now", "Now playing");
        playBtn.appendChild(nowTag);
      }

      playBtn.addEventListener("click", function () {
        playSong(song);
      });
      copyBtn.type = "button";
      copyBtn.className = "hcopy";
      copyBtn.setAttribute("aria-label", T("js.pl.copy", "Copy song name"));
      copyBtn.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/></svg>';
      copyBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        readTags(song).then(function () {
          copyText((song.a ? song.a + " - " : "") + song.t, copyBtn);
        });
      });

      row.appendChild(playBtn);
      row.appendChild(copyBtn);
      list.appendChild(row);
      if (rowObserver && !song.tag && !song.tried) rowObserver.observe(row);
    });

    list.parentNode.scrollTop = scroll;
  }

  function trackPlayed(song) {
    if (playing && playing !== song) {
      played = played.filter(function (other) {
        return other !== playing && other !== song;
      });
      played.unshift(playing);
      if (played.length > 10) played.length = 10;
    }

    playing = song;
    var prevBtn = document.getElementById("npPrev");
    if (prevBtn) prevBtn.disabled = !played.length;
    drawList();
  }

  (function () {
    var button = document.getElementById("npHistBtn");
    var box = document.getElementById("npBox");
    if (!button || !box) return;

    function setOpen(open) {
      box.classList.toggle("hist", open);
      button.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        drawList();
        loadAllTags();
        var lastRow = document.querySelector("#npHistList .last");
        if (lastRow) lastRow.scrollIntoView({ block: "center" });
      }
    }

    if (window.IntersectionObserver) {
      rowObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              rowObserver.unobserve(entry.target);
              if (entry.target._e) readTags(entry.target._e);
            }
          });
        },
        { root: document.getElementById("npHistList") }
      );
    }

    // keep scrolling inside the list, so it never moves the page on to the Index
    var panel = document.getElementById("npHistPanel");
    var list = document.getElementById("npHistList");
    if (panel && list) {
      var room = function () {
        return list.scrollHeight - list.clientHeight;
      };
      panel.addEventListener(
        "wheel",
        function (e) {
          if (e.ctrlKey) return;
          if (
            !list.contains(e.target) ||
            (e.deltaY < 0 && list.scrollTop <= 0) ||
            (e.deltaY > 0 && list.scrollTop >= room() - 1)
          ) {
            e.preventDefault();
          }
        },
        { passive: false }
      );

      panel.addEventListener(
        "touchmove",
        function (e) {
          if (e.cancelable && (!list.contains(e.target) || room() <= 0)) e.preventDefault();
        },
        { passive: false }
      );

      panel.addEventListener("keydown", function (e) {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === " " && e.target.tagName === "BUTTON") return;
        var page = list.clientHeight;
        var amount = {
          ArrowUp: -40,
          ArrowDown: 40,
          PageUp: -page,
          PageDown: page,
          Home: -list.scrollHeight,
          End: list.scrollHeight,
          " ": e.shiftKey ? -page : page,
        }[e.key];
        if (!amount) return;
        e.preventDefault();
        list.scrollTop += amount;
      });
    }

    button.addEventListener("click", function (e) {
      e.stopPropagation();
      setOpen(!box.classList.contains("hist"));
    });
    document.addEventListener("click", function (e) {
      if (box.classList.contains("hist") && !box.contains(e.target)) setOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && box.classList.contains("hist")) {
        setOpen(false);
        button.focus();
      }
    });
  })();

  /* ---- Now playing ---- */

  function setPaused(paused) {
    player.paused = paused;
    saveSetting("furrest-paused", paused ? 1 : 0);
    var button = document.getElementById("npPause");
    if (button) {
      button.classList.toggle("isp", paused);
      button.setAttribute(
        "aria-label",
        paused ? T("js.pl.play", "Play") : T("js.pl.pause", "Pause")
      );
    }
  }

  (function () {
    var pauseBtn = document.getElementById("npPause");
    var prevBtn = document.getElementById("npPrev");
    if (pauseBtn) {
      pauseBtn.addEventListener("click", function () {
        if (!player.a || !player.list.length) return;
        if (player.paused) {
          setPaused(false);
          if (shouldPlay()) player.a.play().catch(function () {});
        } else {
          setPaused(true);
          player.a.pause();
        }
      });
    }

    if (prevBtn) {
      prevBtn.addEventListener("click", function () {
        if (played[0]) playSong(played[0]);
      });
    }
  })();

  var resizeTimer = 0;

  // runs change() and animates the box to its new width
  function resizeBox(change) {
    var box = document.getElementById("npBox");
    if (
      !box ||
      !box.classList.contains("show") ||
      matchMedia("(prefers-reduced-motion:reduce)").matches ||
      (window.__lowfx && window.__lowfx())
    ) {
      change();
      return;
    }

    clearTimeout(resizeTimer);
    var oldWidth = box.getBoundingClientRect().width;
    box.style.width = "";
    change();
    var newWidth = box.getBoundingClientRect().width;
    if (Math.abs(oldWidth - newWidth) < 1) return;
    box.style.width = oldWidth + "px";
    void box.offsetWidth;
    box.style.width = newWidth + "px";
    resizeTimer = setTimeout(function () {
      box.style.width = "";
    }, 420);
  }

  // on phones, scroll a title that doesn't fit back and forth
  (function () {
    var box = document.getElementById("npBox");
    var text = document.getElementById("npTxt");
    var logo = document.getElementById("navLogo");
    var root = document.documentElement;
    var narrow = matchMedia(window.FURREST_MOBILE_MQ || "(max-width:640px)");
    var calm = matchMedia("(prefers-reduced-motion:reduce)");
    var els = [document.getElementById("npTitle"), document.getElementById("npArt")];
    var timer = 0;
    var PAUSE = 1400;
    var SPEED = 0.035;
    if (!box || !text) return;

    function fit() {
      if (!logo) return;
      var logoBox = logo.getBoundingClientRect();
      root.style.setProperty("--npl", Math.ceil(logoBox.right + 12) + "px");
    }

    function stop(el) {
      if (el._mq) cancelAnimationFrame(el._mq);
      el._mq = 0;
      el.scrollLeft = 0;
      el.classList.remove("npe");
    }

    function run(el, distance) {
      var started = performance.now();
      var travel = distance / SPEED;
      var cycle = 2 * (PAUSE + travel);

      function frame(now) {
        var phase = (now - started) % cycle;
        var x;
        if (phase < PAUSE) x = 0;
        else if (phase < PAUSE + travel) x = (phase - PAUSE) * SPEED;
        else if (phase < 2 * PAUSE + travel) x = distance;
        else x = distance - (phase - 2 * PAUSE - travel) * SPEED;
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
          !narrow.matches ||
          el.style.display === "none" ||
          !box.classList.contains("show") ||
          !box.classList.contains("open")
        ) {
          return;
        }

        var overflow = el.scrollWidth - el.clientWidth;
        if (overflow <= 1) return;
        if (calm.matches || (window.__lowfx && window.__lowfx())) el.classList.add("npe");
        else run(el, overflow);
      });
    }

    function soon() {
      clearTimeout(timer);
      timer = setTimeout(update, 160);
    }

    if (window.ResizeObserver) new ResizeObserver(soon).observe(text);
    if (window.MutationObserver) {
      new MutationObserver(soon).observe(text, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["style"],
      });

      new MutationObserver(soon).observe(box, { attributes: true, attributeFilter: ["class"] });
    }

    addEventListener("resize", soon);
    addEventListener("orientationchange", soon);
    addEventListener("popstate", soon);
    if (narrow.addEventListener) narrow.addEventListener("change", soon);
    fit();
  })();

  function showCurrent() {
    var song = player.list[player.i];
    var title = document.getElementById("npTitle");
    var artist = document.getElementById("npArt");
    if (!song || !title) return;
    resizeBox(function () {
      title.textContent = song.t;
      artist.textContent = song.a;
      artist.style.display = song.a ? "" : "none";
    });

    trackPlayed(song);
    readTags(song);
  }

  function playSong(song) {
    var index = player.list.indexOf(song);
    if (index < 0 || !player.a) return;
    player.i = index;
    player.errs = 0;
    player.a.src = player.base + encodeURIComponent(song.f).replace(/%2F/g, "/");
    showCurrent();
    setPaused(false);
    if (player.gain && audio && audio.state === "suspended") audio.resume();
    if (shouldPlay()) player.a.play().catch(function () {});
  }

  function nextSong() {
    if (!player.list.length) return;
    player.i++;
    if (player.i >= player.list.length) {
      var last = player.list[player.list.length - 1];
      shuffle();
      if (player.list.length > 1 && player.list[0] === last) {
        player.list.push(player.list.shift());
      }
      player.i = 0;
    }

    player.a.src = player.base + encodeURIComponent(player.list[player.i].f).replace(/%2F/g, "/");
    showCurrent();
    setPaused(false);
    try {
      var next = player.list[(player.i + 1) % player.list.length];
      fetch(player.base + encodeURIComponent(next.f).replace(/%2F/g, "/")).catch(function () {});
    } catch (_) {}
    if (shouldPlay()) player.a.play().catch(function () {});
  }

  function fadeMusic(up) {
    var gain = player.gain.gain;
    var now = audio.currentTime;
    var level = gain.value;

    gain.cancelScheduledValues(now);
    gain.setValueAtTime(level, now);
    gain.setTargetAtTime(up ? MUSIC.vol : 0, now, (up ? MUSIC.fadeIn : MUSIC.fadeOut) / 4);
  }

  function resumePlay() {
    if (!player.a || !player.list.length || !shouldPlay() || player.paused) return;
    if (player.gain && audio && audio.state === "suspended") audio.resume();
    if (player.a.paused) player.a.play().catch(function () {});
  }

  function tick() {
    if (!player.a) return;
    var active = shouldPlay();
    if (active !== player.prev) {
      player.prev = active;
      clearTimeout(player.pt);
      var box = document.getElementById("npBox");
      if (box) box.classList.toggle("show", active);
      if (active) {
        if (player.gain && audio.state === "suspended") audio.resume();
        if (player.a.paused && !player.paused) player.a.play().catch(function () {});
        if (player.gain) fadeMusic(true);
      } else {
        if (box && box.classList.contains("hist")) {
          box.classList.remove("hist");
          var listBtn = document.getElementById("npHistBtn");
          if (listBtn) listBtn.setAttribute("aria-expanded", "false");
        }

        if (player.gain) fadeMusic(false);
        player.pt = setTimeout(
          function () {
            if (!shouldPlay()) player.a.pause();
          },
          MUSIC.fadeOut * 1000 * 1.3
        );
      }
    }

    if (!player.gain) {
      player.g += ((active ? 1 : -1) * 0.1) / (active ? MUSIC.fadeIn : MUSIC.fadeOut);
      player.g = Math.max(0, Math.min(1, player.g));
      player.a.volume = MUSIC.vol * player.g;
      if (!active && player.g === 0 && !player.a.paused) player.a.pause();
    }

    if (active && player.a.paused && !player.paused && player.list.length) {
      player.a.play().catch(function () {});
    }
  }

  function pinFirst() {
    var want = String(MUSIC.first || "")
      .replace(/^.*\//, "")
      .toLowerCase();
    if (!want || player.list.length < 2) return;
    for (var i = 0; i < player.list.length; i++) {
      if (player.list[i].f.replace(/^.*\//, "").toLowerCase() === want) {
        player.list.unshift(player.list.splice(i, 1)[0]);
        return;
      }
    }
  }

  function initPlayer(list, base) {
    player.list = list.map(songEntry).filter(function (song) {
      return song && /\.(mp3|ogg|m4a|wav|opus|aac)$/i.test(song.f);
    });
    if (!player.list.length) return;
    player.base = base;
    shuffle();
    pinFirst();
    var el = new Audio();
    el.preload = "auto";
    el.crossOrigin = "anonymous";
    el.setAttribute("aria-hidden", "true");
    el.style.display = "none";
    document.body.appendChild(el);
    player.a = el;
    try {
      var context = getAudio();
      if (context) {
        player.gain = context.createGain();
        player.gain.gain.value = 0;
        context.createMediaElementSource(el).connect(player.gain);
        player.gain.connect(context.destination);
        if (context.state === "suspended") context.resume();
      }
    } catch (_) {
      player.gain = null;
    }

    el.addEventListener("ended", function () {
      player.errs = 0;
      nextSong();
    });
    el.addEventListener("error", function () {
      try {
        console.warn("radio: failed to load", el.src, el.error && el.error.code);
      } catch (_) {}
      if (++player.errs <= player.list.length) nextSong();
    });

    player.i = -1;
    player.timer = setInterval(tick, 100);
    var wasPaused = loadSetting("furrest-paused") === "1";
    nextSong();
    if (wasPaused) {
      setPaused(true);
      el.pause();
    }
    drawList();
  }

  function loadPlaylist() {
    if (player.loading) return;
    player.loading = true;

    var CDN = "https://cdn.jsdelivr.net/gh/" + MUSIC.repo + "@" + MUSIC.branch + "/";
    var RAW = "https://raw.githubusercontent.com/" + MUSIC.repo + "/" + MUSIC.branch + "/";
    var next = 0;

    (function tryNext() {
      if (next >= MUSIC.folders.length) {
        player.loading = false;
        return;
      }
      var folder = MUSIC.folders[next++];
      var base = CDN + folder;

      function getList(url) {
        return fetch(url, { cache: "no-store" }).then(function (res) {
          if (!res.ok) throw 0;
          return res.json();
        });
      }

      getList(RAW + folder + "playlist.json")
        .catch(function () {
          return getList(base + "playlist.json");
        })
        .then(function (songs) {
          if (!Array.isArray(songs) || !songs.length) throw 0;
          initPlayer(songs, base);
        })
        .catch(tryNext);
    })();
  }

  (function () {
    var copyBtn = document.getElementById("npCopy");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var song = player.list[player.i];
        if (!song) return;
        var text = (song.a ? song.a + " - " : "") + song.t;

        function done() {
          copyBtn.classList.add("ok");
          setTimeout(function () {
            copyBtn.classList.remove("ok");
          }, 1400);
        }

        function fallback() {
          try {
            var area = document.createElement("textarea");
            area.value = text;
            area.style.cssText = "position:fixed;opacity:0;left:-999px";
            document.body.appendChild(area);
            area.select();
            document.execCommand("copy");
            area.remove();
            done();
          } catch (_) {}
        }

        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, fallback);
        } else {
          fallback();
        }
      });
    }
  })();

  (function () {
    var skipBtn = document.getElementById("npSkip");
    if (skipBtn) {
      skipBtn.addEventListener("click", function () {
        if (player.a && player.list.length > 1) {
          player.errs = 0;
          nextSong();
        }
      });
    }
  })();

  function setWanted(wanted) {
    player.want = wanted;
    if (!wanted) setPaused(false);
    if (wanted && !player.loading) loadPlaylist();
  }

  /* ---- Sound button and volume slider ---- */

  var LONGPRESS = 500;
  var touch = { mode: false, fired: false, t: 0 };
  var mobile = matchMedia(window.FURREST_MOBILE_MQ || "(max-width:640px)");

  (function () {
    var box = document.getElementById("volBox");
    if (!box || !slider) return;

    var timer = 0;
    var drag = false;
    var hovering = 0;
    var hideDelay = 200;
    var pinned = false;
    var nowPlaying = document.getElementById("npBox");

    function setVisible(visible) {
      if (!visible) pinned = false;
      box.classList.toggle("show", visible);
      if (nowPlaying) nowPlaying.classList.toggle("shift", visible);
    }

    function show() {
      if (!btn.classList.contains("on") && !pinned) return;
      clearTimeout(timer);
      setVisible(true);
    }

    function later() {
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (drag || hovering > 0) return;
        setVisible(false);
      }, hideDelay);
    }

    function enter(e) {
      if (e && e.pointerType === "touch") return;
      hovering++;
      show();
    }

    function leave(e) {
      if (e && e.pointerType === "touch") return;
      hovering = Math.max(0, hovering - 1);
      later();
    }

    addEventListener(
      "pointerdown",
      function (e) {
        hideDelay = e.pointerType === "touch" ? 3000 : 200;

        if (e.target.closest && e.target.closest("#pill, .navlink")) {
          if (box.classList.contains("show")) {
            clearTimeout(timer);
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
          clearTimeout(timer);
          setVisible(false);
        }

        if (
          nowPlaying &&
          mobile.matches &&
          nowPlaying.classList.contains("open") &&
          !nowPlaying.contains(e.target) &&
          !box.contains(e.target) &&
          !btn.contains(e.target)
        ) {
          nowPlaying.classList.remove("open");
          clearTimeout(timer);
          setVisible(false);
        }
      },
      true
    );

    [btn, box].forEach(function (el) {
      el.addEventListener("pointerenter", enter);
      el.addEventListener("pointerleave", leave);
    });
    slider.addEventListener("pointerdown", function () {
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
      true
    );

    slider.addEventListener("input", function () {
      show();
      if (!drag && !hovering) later();
    });
    slider.addEventListener("focus", show);
    slider.addEventListener("blur", later);
    btn.addEventListener("click", function () {
      if (touch.mode) {
        if (touch.fired) return;
        clearTimeout(timer);
        var isOpen = mobile.matches
          ? nowPlaying && nowPlaying.classList.contains("open")
          : box.classList.contains("show");
        if (isOpen) {
          if (nowPlaying) nowPlaying.classList.remove("open");
          setVisible(false);
        } else {
          if (nowPlaying) nowPlaying.classList.add("open");
          pinned = true;
          setVisible(true);
          later();
        }

        return;
      }

      setTimeout(function () {
        if (btn.classList.contains("on")) {
          show();
          later();
        } else {
          clearTimeout(timer);
          setVisible(false);
        }
      }, 0);
    });
  })();

  function toggleSound() {
    on = !on;
    saveSetting("furrest-sfx", on ? "1" : "0");
    broadcast({ sfx: on ? 1 : 0 });
    if (on) {
      var context = getAudio();
      if (context && context.state === "suspended") context.resume();
      setTimeout(function () {
        if (window.__sfx) window.__sfx("pop");
      }, 60);
    }

    setWanted(on);
    paintButton();
    if (!on) {
      var box = document.getElementById("npBox");
      if (box) box.classList.remove("open");
    }
  }

  btn.addEventListener("click", function () {
    if (!touch.mode) toggleSound();
  });

  btn.addEventListener("pointerdown", function (e) {
    touch.mode = e.pointerType === "touch" || mobile.matches;
    touch.fired = false;
    clearTimeout(touch.t);
    if (!touch.mode) return;
    touch.t = setTimeout(function () {
      touch.fired = true;
      if (navigator.vibrate) navigator.vibrate(18);
      toggleSound();
    }, LONGPRESS);
  });

  ["pointerup", "pointercancel", "pointerleave"].forEach(function (type) {
    btn.addEventListener(type, function () {
      clearTimeout(touch.t);
    });
  });

  btn.addEventListener("keydown", function () {
    touch.mode = false;
  });

  btn.addEventListener("contextmenu", function (e) {
    if (touch.mode) e.preventDefault();
  });

  function wake() {
    if (on) {
      var context = getAudio();
      if (context && context.state === "suspended") context.resume();
      if (!player.want) setWanted(true);
      resumePlay();
    }
  }

  ["pointerdown", "keydown", "touchstart"].forEach(function (type) {
    addEventListener(type, wake, { capture: true, passive: true });
  });

  /* ---- Keeping tabs in sync ---- */

  function setOn(turnOn) {
    if (turnOn === on) return;
    on = turnOn;
    if (on) {
      var context = getAudio();
      if (context && context.state === "suspended") context.resume().catch(function () {});
    }
    setWanted(on);
    paintButton();
    if (!on) {
      var box = document.getElementById("npBox");
      if (box) box.classList.remove("open");
    }
  }

  function syncFromStore() {
    var volume = parseFloat(loadSetting("furrest-vol2"));
    if (
      volume >= 0 &&
      volume <= 100 &&
      Math.abs(volume - Math.round((MUSIC.vol / MAX_VOLUME) * 100)) >= 1
    ) {
      setVolume(volume);
    }

    var sound = loadSetting("furrest-sfx");
    if (sound !== null) setOn(sound === "1");
  }

  if (channel) {
    channel.onmessage = function (e) {
      var data = e.data || {};
      if (typeof data.vol === "number" && data.vol >= 0 && data.vol <= 100) {
        saveSetting("furrest-vol2", data.vol);
        setVolume(data.vol);
      }
      if (data.sfx === 0 || data.sfx === 1) {
        saveSetting("furrest-sfx", data.sfx ? "1" : "0");
        setOn(!!data.sfx);
      }
    };
  }

  addEventListener("storage", function (e) {
    if (!e.key || e.key === "furrest-vol2" || e.key === "furrest-sfx") syncFromStore();
  });
  addEventListener("pageshow", syncFromStore);
  addEventListener("focus", syncFromStore);
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) syncFromStore();
  });
  paintButton();
  if (on) setWanted(true);
})();
