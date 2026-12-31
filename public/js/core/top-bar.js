// On phones the top goes away with the page. Scrolling up brings it back over the page, until the
// next scroll down (mobile-menu.css). page-core.js calls it; pages without that listen here.
(function () {
  var de = document.documentElement;
  var lastY = 0;

  // "on": this is a phone
  window.__topBar = function (on) {
    var y = Math.max(0, window.pageYOffset);
    var by = y - lastY;
    var menu = document.getElementById("pill").classList.contains("open");
    var back = de.classList.contains("top-back");
    if (!on || y < (back ? 1 : 106)) {
      de.classList.remove("top-far", "top-back", "top-out", "bar-down");
      // pulled down further than the top, everything moves but this
      de.classList.toggle("top-pin", !!on && y === 0);
      lastY = y;
      return;
    }
    de.classList.remove("top-pin");
    de.classList.add("top-far");
    if (menu || (by < 6 && by > -10)) return; // a finger is never quite still
    lastY = y;
    if (by < 0) {
      de.classList.add("top-back");
      de.classList.remove("top-out", "bar-down");
      return;
    }
    if (back) {
      de.classList.remove("top-back");
      de.classList.add("top-out");
    }
    // the bar at the bottom too, but not when Back jumps to where the page was
    if (by < 400) de.classList.add("bar-down");
  };

  if (document.getElementById("logo")) return;
  function look() {
    window.__topBar(getComputedStyle(document.getElementById("menuBtn")).display !== "none");
  }
  window.addEventListener("scroll", look, { passive: true });
  window.addEventListener("resize", look);
  look();
})();
