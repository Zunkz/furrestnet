/* ============================================================
   Scroll fit: turns page scrolling on only when the current view is taller than the window.
   ============================================================ */

(function () {
  var de = document.documentElement;
  function need(v) {
    var t = v.getBoundingClientRect().top,
      m = 0,
      st = [v],
      n,
      c,
      b;
    while (st.length) {
      n = st.pop();
      for (c = n.firstElementChild; c; c = c.nextElementSibling) {
        if (c.classList.contains("mosaic") || c.classList.contains("veil"))
          continue;
        b = c.getBoundingClientRect().bottom;
        if (b > m) m = b;
        st.push(c);
      }
    }
    return m - t + parseFloat(getComputedStyle(v).paddingBottom);
  }
  function fit() {
    var v = document.querySelector(".view.on");
    if (!v) return;
    de.style.overflowY = need(v) > window.innerHeight + 1 ? "auto" : "hidden";
  }
  window.addEventListener("hashchange", function () {
    setTimeout(fit, 0);
    setTimeout(fit, 420);
  });
  var fitRaf = 0;
  window.addEventListener("resize", function () {
    if (fitRaf) return;
    fitRaf = requestAnimationFrame(function () {
      fitRaf = 0;
      fit();
    });
  });
  window.addEventListener("load", function () {
    fit();
    setTimeout(fit, 500);
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  fit();
})();
