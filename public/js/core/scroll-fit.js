(function () {
  var de = document.documentElement;
  // stops as soon as something reaches past "enough": only "taller than the window" matters
  function need(v, enough) {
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
        if (b - t > enough) return m - t;
        st.push(c);
      }
    }
    return m - t + parseFloat(getComputedStyle(v).paddingBottom);
  }
  function fit() {
    var vs = Array.prototype.filter.call(document.querySelectorAll(".view.on"), function (n) { return n.getClientRects().length; });
    if (!vs.length) return;
    var v = vs[0], last = vs[vs.length - 1];
    // the Radio page has the Music Index under it, so the page height runs to the last view
    var above = last.getBoundingClientRect().top - v.getBoundingClientRect().top;
    var total = need(last, window.innerHeight + 1 - above) + above;
    de.style.overflowY = total > window.innerHeight + 1 ? "auto" : "hidden";
  }
  window.__scrollFit = fit;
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
