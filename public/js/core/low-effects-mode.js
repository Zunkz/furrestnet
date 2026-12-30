// Low-effects mode: turned on for weak or software graphics, or when frames start to lag.
// ?fx=low, ?fx=high and ?fx=debug override it.
(function () {
  var root = document.documentElement;
  var on = false;
  var param = /[?&]fx=(low|high|debug)/.exec(location.search);
  var force = param && param[1];
  var saved = null;
  var info = { webgl: "?", renderer: "?" };

  window.__fxInfo = info;

  // what scripts move jumps to its end; the styles are in main.css
  function noMotion() {
    var animate = Element.prototype.animate;
    if (animate)
      Element.prototype.animate = function (frames, timing) {
        var fill = timing && timing.fill;
        return animate.call(this, frames, { duration: 0, fill: fill || "none" });
      };
    [
      [window, "scrollTo"],
      [window, "scrollBy"],
      [Element.prototype, "scrollTo"],
      [Element.prototype, "scrollBy"],
      [Element.prototype, "scrollIntoView"],
    ].forEach(function (item) {
      var was = item[0][item[1]];
      if (!was) return;
      item[0][item[1]] = function (where) {
        if (where && where.behavior === "smooth")
          return was.call(this, Object.assign({}, where, { behavior: "instant" }));
        return was.apply(this, arguments);
      };
    });
  }

  function turnOn(reason) {
    if (on) return;
    on = true;
    noMotion();
    window.__lowfxWhy = reason;
    root.classList.add("lowfx");
    try {
      sessionStorage.setItem("furrest-lowfx", reason);
    } catch (_) {}
    try {
      dispatchEvent(new Event("fxlow"));
    } catch (_) {}
  }

  window.__lowfx = function () {
    return on;
  };
  window.__fxWatch = function () {};
  var SOFTWARE_GPU =
    /swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen|microsoft basic|gdi generic/i;

  function rendererName(gl) {
    try {
      var debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
      return String(
        debugInfo
          ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
          : gl.getParameter(gl.RENDERER)
      );
    } catch (_) {
      return "?";
    }
  }

  function detect() {
    try {
      var canvas = document.createElement("canvas");
      var options = { failIfMajorPerformanceCaveat: true };
      var gl =
        canvas.getContext("webgl2", options) ||
        canvas.getContext("webgl", options) ||
        canvas.getContext("experimental-webgl", options);

      if (!gl) {
        info.webgl = "none";
        var plain = document.createElement("canvas").getContext("webgl");
        info.renderer = plain ? rendererName(plain) : "(no webgl)";
        return "no-gpu";
      }

      info.webgl = "ok";
      info.renderer = rendererName(gl);
      var software = SOFTWARE_GPU.test(info.renderer);
      var release = gl.getExtension("WEBGL_lose_context");
      if (release) release.loseContext();
      return software ? "software-gl" : "";
    } catch (_) {
      info.webgl = "error";
      return "no-gpu";
    }
  }

  if (force === "high") {
    try {
      sessionStorage.removeItem("furrest-lowfx");
    } catch (_) {}
  } else if (force === "low") {
    turnOn("forced");
  } else {
    try {
      saved = sessionStorage.getItem("furrest-lowfx");
    } catch (_) {}

    if (saved) {
      turnOn(saved);
    } else {
      var reason = detect();
      if (reason) turnOn(reason);
    }
  }

  // measures frame times for a while after any activity; two slow seconds in a row switch it on
  if (!on && force !== "high") {
    var raf = 0;
    var endAt = 0;
    var lastFrame = 0;
    var frames = 0;
    var totalMs = 0;
    var slowSeconds = 0;
    var windowStart = 0;

    function frame(now) {
      raf = 0;
      if (on) return;
      if (document.hidden) {
        lastFrame = 0;
        windowStart = 0;
      } else {
        if (lastFrame) {
          var dt = now - lastFrame;
          if (dt < 400) {
            frames++;
            totalMs += dt;
          }
        }

        lastFrame = now;
        if (!windowStart) windowStart = now;
        if (now - windowStart >= 1000) {
          if (frames >= 4 && totalMs / frames > 40) slowSeconds++;
          else slowSeconds = 0;
          frames = 0;
          totalMs = 0;
          windowStart = now;
          if (slowSeconds >= 2) {
            turnOn("lag");
            return;
          }
        }
      }

      if (now < endAt) {
        raf = requestAnimationFrame(frame);
      } else {
        lastFrame = 0;
        frames = 0;
        totalMs = 0;
        slowSeconds = 0;
        windowStart = 0;
      }
    }

    window.__fxWatch = function (ms) {
      if (on) return;
      endAt = performance.now() + ms;
      if (!raf) {
        lastFrame = 0;
        frames = 0;
        totalMs = 0;
        slowSeconds = 0;
        windowStart = 0;
        raf = requestAnimationFrame(frame);
      }
    };

    addEventListener("load", function () {
      setTimeout(function () {
        window.__fxWatch(10000);
      }, 1200);
    });

    ["pointerdown", "hashchange", "wheel", "touchstart", "keydown", "scroll"].forEach(
      function (type) {
        addEventListener(
          type,
          function () {
            window.__fxWatch(7000);
          },
          { capture: true, passive: true }
        );
      }
    );
  }

  if (force === "debug" || /[?&]fx=debug/.test(location.search)) {
    addEventListener("DOMContentLoaded", function () {
      var panel = document.createElement("div");
      panel.style.cssText =
        "position:fixed;left:8px;bottom:8px;z-index:99999;font:12px/1.35 monospace;color:#fff;background:rgba(0,0,0,.78);padding:8px 10px;border-radius:8px;pointer-events:none;white-space:pre";
      document.body.appendChild(panel);

      var frames = 0;
      var since = performance.now();
      var fps = "…";

      (function tick(now) {
        frames++;
        if (now - since >= 500) {
          fps = Math.round((frames * 1000) / (now - since));
          frames = 0;
          since = now;
        }

        requestAnimationFrame(tick);
      })(since);

      setInterval(function () {
        panel.textContent =
          "fx mode: " +
          (on ? "LOW (" + window.__lowfxWhy + ")" : "normal") +
          "\nwebgl: " +
          info.webgl +
          "\nrenderer: " +
          info.renderer +
          "\nfps: " +
          fps;
      }, 300);
    });
  }
})();
