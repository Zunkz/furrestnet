// Throw sounds and the button that turns them on.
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
      master.gain.value = 0.14;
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
    if (!on || !audio || audio.state !== "running" || document.hidden || !onRadio()) return;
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

  // the button and the sounds are only on the radio page
  function onRadio() {
    var route = __route();
    return (route === "radio" || route === "music") && !(window.__inIndex && window.__inIndex());
  }

  function showButton() {
    document.documentElement.classList.toggle("no-audio", !onRadio());
  }

  window.addEventListener("hashchange", function () {
    setTimeout(showButton, 0);
  });
  setInterval(showButton, 200);

  /* ---- Sound button ---- */

  function resume() {
    var context = getAudio();
    if (context && context.state === "suspended") context.resume().catch(function () {});
  }

  btn.addEventListener("click", function () {
    on = !on;
    saveSetting("furrest-sfx", on ? "1" : "0");
    if (on) {
      resume();
      setTimeout(function () {
        window.__sfx("pop");
      }, 60);
    }
    paintButton();
  });

  // browsers only allow sound after a press
  ["pointerdown", "keydown", "touchstart"].forEach(function (type) {
    addEventListener(
      type,
      function () {
        if (on) resume();
      },
      { capture: true, passive: true }
    );
  });

  /* ---- Keeping tabs in sync ---- */

  function syncFromStore() {
    var saved = loadSetting("furrest-sfx");
    if (saved === null || (saved === "1") === on) return;
    on = saved === "1";
    if (on) resume();
    paintButton();
  }

  addEventListener("storage", function (e) {
    if (!e.key || e.key === "furrest-sfx") syncFromStore();
  });
  addEventListener("pageshow", syncFromStore);
  addEventListener("focus", syncFromStore);
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) syncFromStore();
  });
  paintButton();
})();
