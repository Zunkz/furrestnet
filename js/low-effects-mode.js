/* ============================================================
   Low-effects mode: detects a slow device (no GPU acceleration / laggy) and adds the "lowfx" class to <html>,
   which the CSS and other scripts use to switch off heavy visuals. Runs first, in <head>.
   ============================================================ */

/* Low-effects mode: switched on when the browser has no hardware acceleration (software / missing WebGL) or when the page is clearly lagging.
   It turns off the draggable/throwable objects and the heaviest visuals.
   ?fx=low forces it, ?fx=high forces it off, ?fx=debug shows a small status box (mode, reason, GPU renderer, fps). */
(function () {
  var de = document.documentElement,
    on = false,
    q = /[?&]fx=(low|high|debug)/.exec(location.search),
    force = q && q[1],
    saved = null,
    info = { webgl: "?", renderer: "?" };
  window.__fxInfo = info;
  function set(r) {
    if (on) return;
    on = true;
    window.__lowfxWhy = r;
    de.classList.add("lowfx");
    try {
      sessionStorage.setItem("furrest-lowfx", r);
    } catch (_) {}
    try {
      dispatchEvent(new Event("fxlow"));
    } catch (_) {}
  }
  window.__lowfx = function () {
    return on;
  };
  window.__fxWatch = function () {};
  var SOFT =
    /swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen|microsoft basic|gdi generic/i;
  function rend(gl) {
    try {
      var x = gl.getExtension("WEBGL_debug_renderer_info");
      return String(
        x
          ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL)
          : gl.getParameter(gl.RENDERER),
      );
    } catch (_) {
      return "?";
    }
  }
  function detect() {
    /* 1) hardware acceleration: a WebGL context that is refused if it would be software-rendered, then the renderer name as a second opinion */
    try {
      var c = document.createElement("canvas"),
        o = { failIfMajorPerformanceCaveat: true },
        gl =
          c.getContext("webgl2", o) ||
          c.getContext("webgl", o) ||
          c.getContext("experimental-webgl", o);
      if (!gl) {
        info.webgl = "none";
        var g2 = document.createElement("canvas").getContext("webgl");
        info.renderer = g2 ? rend(g2) : "(no webgl)";
        return "no-gpu";
      }
      info.webgl = "ok";
      info.renderer = rend(gl);
      var bad = SOFT.test(info.renderer);
      var l = gl.getExtension("WEBGL_lose_context");
      if (l) l.loseContext();
      return bad ? "software-gl" : "";
    } catch (_) {
      info.webgl = "error";
      return "no-gpu";
    }
  }
  if (force === "high") {
    try {
      sessionStorage.removeItem("furrest-lowfx");
    } catch (_) {}
  } else if (force === "low") set("forced");
  else {
    try {
      saved = sessionStorage.getItem("furrest-lowfx");
    } catch (_) {}
    if (saved) set(saved);
    else {
      var r = detect();
      if (r) set(r);
    }
  }
  /* 2) lag: sample frame times for a few seconds after load and around every drag; two seconds in a row under ~25fps flips the switch */
  if (!on && force !== "high") {
    var raf = 0,
      endAt = 0,
      last = 0,
      n = 0,
      sum = 0,
      bad = 0,
      ws = 0;
    function frame(t) {
      raf = 0;
      if (on) return;
      if (document.hidden) {
        last = 0;
        ws = 0;
      } else {
        if (last) {
          var dt = t - last;
          if (dt < 400) {
            n++;
            sum += dt;
          }
        }
        last = t;
        if (!ws) ws = t;
        if (t - ws >= 1000) {
          if (n >= 4 && sum / n > 40) bad++;
          else bad = 0;
          n = 0;
          sum = 0;
          ws = t;
          if (bad >= 2) {
            set("lag");
            return;
          }
        }
      }
      if (t < endAt) raf = requestAnimationFrame(frame);
      else {
        last = 0;
        n = 0;
        sum = 0;
        bad = 0;
        ws = 0;
      }
    }
    window.__fxWatch = function (ms) {
      if (on) return;
      endAt = performance.now() + ms;
      if (!raf) {
        last = 0;
        n = 0;
        sum = 0;
        bad = 0;
        ws = 0;
        raf = requestAnimationFrame(frame);
      }
    };
    addEventListener("load", function () {
      setTimeout(function () {
        window.__fxWatch(10000);
      }, 1200);
    });
    [
      "pointerdown",
      "hashchange",
      "wheel",
      "touchstart",
      "keydown",
      "scroll",
    ].forEach(function (ev) {
      addEventListener(
        ev,
        function () {
          window.__fxWatch(7000);
        },
        { capture: true, passive: true },
      );
    });
  }
  if (force === "debug" || /[?&]fx=debug/.test(location.search)) {
    addEventListener("DOMContentLoaded", function () {
      var d = document.createElement("div");
      d.style.cssText =
        "position:fixed;left:8px;bottom:8px;z-index:99999;font:12px/1.35 monospace;color:#fff;background:rgba(0,0,0,.78);padding:8px 10px;border-radius:8px;pointer-events:none;white-space:pre";
      document.body.appendChild(d);
      var f = 0,
        t0 = performance.now(),
        fps = "…";
      (function tick(t) {
        f++;
        if (t - t0 >= 500) {
          fps = Math.round((f * 1000) / (t - t0));
          f = 0;
          t0 = t;
        }
        requestAnimationFrame(tick);
      })(t0);
      setInterval(function () {
        d.textContent =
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
