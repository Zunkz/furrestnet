(function () {
  var spot = document.getElementById("spot");
  var pic = spot && spot.querySelector(".spai img");
  if (!pic || !window.Image) return;
  var url = "", bg = null, spai = spot.querySelector(".spai"), btn = spot.querySelector(".qbtn"), nm = spot.querySelector(".spn");

  function ringHost(host) {
    var l = host.querySelector(":scope > .mx-ringl"), im;
    if (!l) {
      l = document.createElement("i"); l.className = "mx-ringl"; l.setAttribute("aria-hidden", "true");
      im = new Image(); im.alt = ""; im.referrerPolicy = "no-referrer"; im.decoding = "async"; im.draggable = false; im.src = url; l.appendChild(im);
      host.insertBefore(l, host.firstChild);
    }
    return l;
  }
  function offsetIn(node) {
    var x = 0, y = 0;
    while (node && node !== spot) { x += node.offsetLeft; y += node.offsetTop; node = node.offsetParent; }
    return { x: x, y: y };
  }
  function paint() {
    if (!url || !spot.clientWidth) return;
    [spot, spai, nm, btn].forEach(function (h) {
      if (!h) return;
      var l = ringHost(h), im = l.firstChild, o = offsetIn(l);
      im.style.left = -o.x + "px"; im.style.top = -o.y + "px";
      im.style.width = spot.clientWidth + "px"; im.style.height = spot.clientHeight + "px";
    });
  }

  function theme() {
    url = pic.currentSrc || pic.src;
    if (!url) return;
    var im = new Image(); im.alt = ""; im.referrerPolicy = "no-referrer"; im.decoding = "async"; im.draggable = false;
    im.onload = function () {
      bg = document.createElement("div"); bg.className = "sp-bg"; bg.setAttribute("aria-hidden", "true");
      bg.appendChild(im); bg.appendChild(document.createElement("i"));
      spot.insertBefore(bg, spot.firstChild); spot.classList.add("sp-themed");
      void bg.offsetWidth; bg.classList.add("on");
      paint();
      if (window.ResizeObserver) new ResizeObserver(function () { requestAnimationFrame(paint); }).observe(spot);
      addEventListener("resize", function () { requestAnimationFrame(paint); });
      addEventListener("load", function () { requestAnimationFrame(paint); });
    };
    im.src = url;
  }
  if (pic.complete && pic.naturalWidth) theme(); else pic.addEventListener("load", theme, { once: true });
})();
