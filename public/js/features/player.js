// The player for an uploaded video. videos.js uses window.__player(video, loud), video is
// { src, pic, w, h }, loud the volume it starts with, 0 to 1. Styles: css/player.css
(function () {
  "use strict";
  var REST = 2500; // ms until the controls go while it plays
  var STEP = 5; // seconds, for the arrow keys
  var SPEEDS = [1, 1.25, 1.5, 2, 0.5, 0.75];
  var ICONS = {
    play: '<path d="M7 4v16l13-8z" fill="currentColor"/>',
    pause: '<path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z" fill="currentColor"/>',
    again:
      '<path d="M5 12a7 7 0 1 0 2.4-5.3" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M8.5 1.8v6.4H2.2z" fill="currentColor"/>',
    loud: '<path d="M4 9v6h4l6 5V4L8 9z" fill="currentColor"/><path d="M17.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="2.2"/>',
    mute: '<path d="M4 9v6h4l6 5V4L8 9z" fill="currentColor"/><path d="M17 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="2.2"/>',
    big: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="2.4"/>',
    small:
      '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" fill="none" stroke="currentColor" stroke-width="2.4"/>',
    pip: '<path d="M3 5h18v14H3z" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 12h7v5h-7z" fill="currentColor"/>',
  };
  var playing = null;

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function time(seconds) {
    var whole = Math.max(0, Math.floor(seconds || 0));
    var two = function (n) {
      return ("0" + n).slice(-2);
    };
    var hours = Math.floor(whole / 3600);
    var minutes = Math.floor(whole / 60) % 60;
    return (hours ? hours + ":" + two(minutes) : minutes) + ":" + two(whole % 60);
  }

  function player(video, loud) {
    var node = el("div", "vp");
    var film = el("video");
    var spin = el("span", "vp-spin");
    var bar = el("div", "vp-bar");
    var row = el("div", "vp-row");
    var line = el("div", "vp-line");
    var had = el("span", "vp-had"); // what is loaded
    var tip = el("span", "vp-tip");
    var clock = el("span", "vp-time", "0:00");
    var length = 0;
    var held = false; // the position is being dragged
    var after = false; // it played before that
    var level = loud;
    var quiet = false;
    var gain = null; // iPhones don't let a page turn a video down, this does
    var timer = 0;

    function button(name, label, run) {
      var btn = el("button", "vp-btn");
      btn.type = "button";
      btn.addEventListener("click", run);
      face(btn, name, label);
      return btn;
    }
    function face(btn, name, label) {
      if (btn.dataset.face !== name) {
        btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + "</svg>";
        btn.dataset.face = name;
      }
      btn.setAttribute("aria-label", label);
      btn.title = label;
    }
    function range(cls, label, max) {
      var input = el("input", "fa-range " + cls);
      input.type = "range";
      input.min = 0;
      input.max = max;
      input.step = "any";
      input.value = 0;
      input.setAttribute("aria-label", label);
      return input;
    }
    function fill(input) {
      input.style.setProperty("--at", (input.value / input.max) * 100 + "%");
    }

    /* ---- Playing ---- */

    function start() {
      if (playing && playing !== film) playing.pause();
      playing = film;
      var started = film.play();
      if (started) started.catch(function () {});
    }
    function toggle() {
      if (film.paused) start();
      else film.pause();
    }
    function go(seconds) {
      film.currentTime = Math.min(length || 0, Math.max(0, seconds));
      move();
      wake();
    }

    function show() {
      var name = film.ended ? "again" : film.paused ? "play" : "pause";
      var label = film.ended ? "Play again" : film.paused ? "Play" : "Pause";
      face(play, name, label);
      node.classList.toggle("vp-paused", film.paused);
      wake();
    }

    function move() {
      // the page was changed
      if (!film.paused && !node.offsetParent && !isBig() && !isSmall()) return film.pause();
      if (!held) seek.value = length ? (film.currentTime / length) * 1000 : 0;
      fill(seek);
      var at = held ? (seek.value / 1000) * length : film.currentTime;
      clock.textContent = time(at) + " / " + time(length);
      seek.setAttribute("aria-valuetext", time(at) + " of " + time(length));
      var end = 0;
      for (var i = 0; i < film.buffered.length; i++)
        if (film.buffered.start(i) <= film.currentTime + 0.5) end = film.buffered.end(i);
      had.style.width = length ? Math.min(100, (end / length) * 100) + "%" : 0;
    }

    /* ---- Volume ---- */

    // the ear hears the square of it as half
    function turn() {
      var now = quiet ? 0 : level;
      sound.value = Math.sqrt(now);
      fill(sound);
      if (gain) gain.gain.value = now;
      else film.volume = now;
      film.muted = quiet;
      face(hush, now ? "loud" : "mute", now ? "Mute" : "Unmute");
    }
    function louder(by) {
      level = Math.pow(Math.min(1, Math.max(0, Math.sqrt(level) + by)), 2);
      quiet = !level;
      turn();
      wake();
    }
    function mute() {
      quiet = !quiet;
      if (!quiet && !level) level = loud;
      turn();
      wake();
    }

    /* ---- The whole screen ---- */

    function isBig() {
      return (document.fullscreenElement || document.webkitFullscreenElement) === node;
    }
    function isSmall() {
      return document.pictureInPictureElement === film;
    }
    function screen() {
      var ask = node.requestFullscreen || node.webkitRequestFullscreen;
      if (isBig()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else if (ask) {
        var asked = ask.call(node);
        if (asked && asked.catch) asked.catch(function () {});
      } else if (film.webkitEnterFullscreen) film.webkitEnterFullscreen(); // iPhones
    }
    function sized() {
      if (!node.isConnected) {
        document.removeEventListener("fullscreenchange", sized);
        return document.removeEventListener("webkitfullscreenchange", sized);
      }
      face(whole, isBig() ? "small" : "big", isBig() ? "Exit full screen" : "Full screen");
      wake();
    }
    document.addEventListener("fullscreenchange", sized);
    document.addEventListener("webkitfullscreenchange", sized);

    /* ---- The controls come and go ---- */

    function wake() {
      clearTimeout(timer);
      node.classList.remove("vp-idle");
      if (!film.paused) timer = setTimeout(rest, REST);
    }
    function rest() {
      if (film.paused || held || bar.querySelector(":focus-visible")) return;
      node.classList.add("vp-idle");
    }

    /* ---- Putting it together ---- */

    var play = button("play", "Play", toggle);
    var seek = range("vp-seek", "Position", 1000);
    var hush = button("loud", "Mute", mute);
    var sound = range("", "Volume", 1);
    var speed = el("button", "vp-btn vp-speed", "1\u00d7");
    var whole = button("big", "Full screen", screen);
    var volume = el("div", "vp-vol");

    speed.type = "button";
    speed.title = "Speed";
    speed.setAttribute("aria-label", "Speed, 1");
    speed.addEventListener("click", function () {
      var next = SPEEDS[(SPEEDS.indexOf(film.playbackRate) + 1) % SPEEDS.length];
      film.playbackRate = next;
      speed.textContent = next + "\u00d7";
      speed.setAttribute("aria-label", "Speed, " + next);
    });

    seek.addEventListener("input", function () {
      if (!held) after = !film.paused;
      held = true;
      if (after) film.pause();
      film.currentTime = (seek.value / 1000) * length;
      move();
    });
    seek.addEventListener("change", function () {
      held = false;
      film.currentTime = (seek.value / 1000) * length;
      if (after) start();
      after = false;
      move();
    });
    line.addEventListener("pointermove", function (e) {
      if (e.pointerType === "touch" || !length) return;
      var box = seek.getBoundingClientRect();
      var part = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
      tip.textContent = time(part * length);
      tip.style.left = part * 100 + "%";
    });
    sound.addEventListener("input", function () {
      level = Math.pow(Number(sound.value), 2);
      quiet = !level;
      turn();
    });

    film.playsInline = true;
    film.preload = "auto";
    film.controls = false;
    film.disableRemotePlayback = true;
    if (video.pic) film.poster = video.pic;
    film.volume = 0.5;
    var Context = window.AudioContext || window.webkitAudioContext;
    if (film.volume !== 0.5 && Context) {
      var context = new Context();
      gain = context.createGain();
      context.createMediaElementSource(film).connect(gain);
      gain.connect(context.destination);
      film.addEventListener("play", function () {
        context.resume();
      });
    }
    ["play", "pause", "ended"].forEach(function (name) {
      film.addEventListener(name, show);
    });
    ["timeupdate", "progress", "seeked", "ended"].forEach(function (name) {
      film.addEventListener(name, move);
    });
    ["loadedmetadata", "durationchange"].forEach(function (name) {
      film.addEventListener(name, function () {
        length = isFinite(film.duration) ? film.duration : 0;
        move();
      });
    });
    ["waiting", "seeking"].forEach(function (name) {
      film.addEventListener(name, function () {
        node.classList.add("vp-waits");
      });
    });
    ["playing", "canplay", "seeked", "error"].forEach(function (name) {
      film.addEventListener(name, function () {
        node.classList.remove("vp-waits");
      });
    });
    film.addEventListener("error", function () {
      node.classList.add("vp-broken");
      if (!node.querySelector(".fv-wrong"))
        node.appendChild(el("p", "fv-wrong", "This video can't be played here."));
    });

    // a mouse plays and stops with a click; a finger brings the controls first
    var touched = false;
    film.addEventListener("pointerup", function (e) {
      touched = e.pointerType === "touch";
    });
    film.addEventListener("click", function () {
      node.focus({ preventScroll: true });
      if (!touched) return toggle();
      if (film.paused) return start();
      if (node.classList.contains("vp-idle")) wake();
      else rest();
    });
    film.addEventListener("dblclick", function () {
      if (!touched) screen();
    });
    ["pointermove", "focusin"].forEach(function (name) {
      node.addEventListener(name, function (e) {
        if (e.pointerType !== "touch") wake();
      });
    });
    node.addEventListener("pointerleave", function (e) {
      if (e.pointerType !== "touch") rest();
    });
    bar.addEventListener("click", wake);

    node.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      var slider = e.target.type === "range";
      if (key === " " && e.target.tagName === "BUTTON") return;
      if (slider && e.target === sound && /^Arrow|Home|End/.test(key)) return;
      if (key === " " || key === "k") toggle();
      else if (key === "ArrowLeft") go(film.currentTime - STEP);
      else if (key === "ArrowRight") go(film.currentTime + STEP);
      else if (key === "ArrowUp") louder(0.1);
      else if (key === "ArrowDown") louder(-0.1);
      else if (key === "Home") go(0);
      else if (key === "m") mute();
      else if (key === "f") screen();
      else return;
      e.preventDefault();
      e.stopPropagation();
    });

    node.tabIndex = 0;
    node.setAttribute("role", "group");
    node.setAttribute("aria-label", "Video player");
    line.appendChild(had);
    line.appendChild(seek);
    line.appendChild(tip);
    volume.appendChild(hush);
    volume.appendChild(sound);
    [play, volume, clock, el("span", "vp-gap"), speed].forEach(function (part) {
      row.appendChild(part);
    });
    if (document.pictureInPictureEnabled && film.requestPictureInPicture)
      row.appendChild(
        button("pip", "Picture in picture", function () {
          var asked = isSmall() ? document.exitPictureInPicture() : film.requestPictureInPicture();
          asked.catch(function () {});
        })
      );
    row.appendChild(whole);
    bar.appendChild(line);
    bar.appendChild(row);
    [film, spin, bar].forEach(function (part) {
      node.appendChild(part);
    });
    node.style.aspectRatio = video.w + "/" + video.h;
    turn();
    show();
    film.src = video.src;
    return { node: node, film: film, start: start };
  }

  window.__player = player;
})();
