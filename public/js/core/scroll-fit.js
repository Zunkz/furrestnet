// Hides the page scrollbar when everything fits in the window.
(function () {
  var root = document.documentElement;

  // stops measuring once something reaches past "enough"
  function contentHeight(view, enough) {
    var top = view.getBoundingClientRect().top;
    var lowest = 0;
    var stack = [view];
    var node, child, bottom;

    while (stack.length) {
      node = stack.pop();
      for (child = node.firstElementChild; child; child = child.nextElementSibling) {
        if (child.classList.contains("mosaic") || child.classList.contains("veil")) continue;
        bottom = child.getBoundingClientRect().bottom;
        if (bottom > lowest) lowest = bottom;
        if (bottom - top > enough) return lowest - top;
        stack.push(child);
      }
    }

    return lowest - top + parseFloat(getComputedStyle(view).paddingBottom);
  }

  function fit() {
    var shown = Array.prototype.filter.call(document.querySelectorAll(".view.on"), function (view) {
      return view.getClientRects().length;
    });
    if (!shown.length) return;

    var first = shown[0];
    var last = shown[shown.length - 1];

    // the Music Index sits under the Radio page, so measure to the last view
    var above = last.getBoundingClientRect().top - first.getBoundingClientRect().top;
    var total = contentHeight(last, window.innerHeight + 1 - above) + above;

    root.style.overflowY = total > window.innerHeight + 1 ? "auto" : "hidden";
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
