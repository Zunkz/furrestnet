/* The player for an audio file in a post. Nothing is loaded before Play. Styles: css/sounds.css */
(function () {
  "use strict";
  var LEVEL = 0.2; // the slider, quiet at first; the player gets the square of it, so 4%
  var ICONS = {
    play: '<path d="M7 4v16l13-8z" fill="currentColor"/>',
    pause: '<path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z" fill="currentColor"/>',
    loud: '<path d="M4 9v6h4l6 5V4L8 9z" fill="currentColor"/><path d="M17.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="2.2"/>',
  };
  var playing = null;
  var context = null; // one for all, browsers only allow a few

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function icon(name) {
    var box = el("span", "fa-i");
    box.setAttribute("aria-hidden", "true");
    box.innerHTML = '<svg viewBox="0 0 24 24">' + ICONS[name] + "</svg>";
    return box;
  }

  function time(seconds) {
    var whole = Math.max(0, Math.floor(seconds || 0));
    return Math.floor(whole / 60) + ":" + ("0" + (whole % 60)).slice(-2);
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

  /* sound: { src, name } */
  function box(sound) {
    var node = el("div", "fa-box");
    var btn = el("button", "qbtn pri fa-play");
    var words = el("div", "fa-words");
    var line = el("div", "fa-line");
    var seek = range("fa-seek", "Position", 1000);
    var clock = el("span", "fa-time", "0:00");
    var volume = el("label", "fa-vol");
    var loud = range("", "Volume", 1);
    var audio = null;
    var watched = false;
    var gain = null; // iPhones don't let a page turn a player down, this does
    var held = false;
    var later = 0; // picked before the length was known: how far in, 0 to 1
    var level = LEVEL; // each player has its own

    function show() {
      var on = !!audio && !audio.paused;
      btn.innerHTML = "";
      btn.appendChild(icon(on ? "pause" : "play"));
      btn.setAttribute("aria-label", (on ? "Pause " : "Play ") + sound.name);
    }

    function turn() {
      loud.value = level;
      fill(loud);
      if (!audio) return;
      if (gain) gain.gain.value = level * level;
      else audio.volume = level * level;
    }

    function move() {
      // gone, or the page was changed
      if (audio && !audio.paused && !node.offsetParent) audio.pause();
      var length = (audio && isFinite(audio.duration) && audio.duration) || 0;
      if (!held) seek.value = length ? (audio.currentTime / length) * 1000 : 0;
      fill(seek);
      clock.textContent = length
        ? time(held ? (seek.value / 1000) * length : audio.currentTime) + " / " + time(length)
        : "0:00";
    }

    function make() {
      // it only plays while it's in sight
      if (!watched && window.__account)
        window.__account.onceAway(node, function () {
          if (audio && !audio.paused) audio.pause();
        });
      watched = true;
      audio = new Audio();
      audio.preload = "auto";
      audio.volume = 0.5;
      var Context = window.AudioContext || window.webkitAudioContext;
      if (audio.volume !== 0.5 && Context) {
        context = context || new Context();
        gain = context.createGain();
        context.createMediaElementSource(audio).connect(gain);
        gain.connect(context.destination);
        audio.addEventListener("play", function () {
          context.resume();
        });
      }
      ["play", "pause", "ended"].forEach(function (name) {
        audio.addEventListener(name, show);
      });
      audio.addEventListener("loadedmetadata", function () {
        if (later && isFinite(audio.duration)) audio.currentTime = later * audio.duration;
        later = 0;
      });
      ["timeupdate", "loadedmetadata", "ended"].forEach(function (name) {
        audio.addEventListener(name, move);
      });
      audio.addEventListener("error", function () {
        audio = gain = null; // the next click tries again
        show();
        clock.textContent = "Can't be played.";
      });
      turn();
      audio.src = sound.src;
    }

    btn.type = "button";
    btn.addEventListener("click", function () {
      if (!audio) make();
      if (!audio.paused) return audio.pause();
      if (playing && playing !== audio) playing.pause();
      playing = audio;
      var started = audio.play();
      if (started) started.catch(function () {});
    });
    seek.addEventListener("input", function () {
      held = true;
      if (!audio) make();
      move();
    });
    seek.addEventListener("change", function () {
      held = false;
      if (audio && isFinite(audio.duration))
        audio.currentTime = (seek.value / 1000) * audio.duration;
      else later = seek.value / 1000;
      move();
    });
    loud.addEventListener("input", function () {
      level = Number(loud.value);
      turn();
    });

    words.appendChild(el("strong", "", sound.name));
    line.appendChild(seek);
    line.appendChild(clock);
    words.appendChild(line);
    volume.appendChild(icon("loud"));
    volume.appendChild(loud);
    [btn, words, volume].forEach(function (part) {
      node.appendChild(part);
    });
    // the box lies in a post that opens on a click
    node.addEventListener("click", function (e) {
      e.stopPropagation();
    });
    show();
    turn();
    fill(seek);
    return node;
  }

  window.__sounds = { box: box };
})();
