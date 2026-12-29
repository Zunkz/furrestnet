// Colours the artist spotlight with a copy of the artist's picture.
(function () {
  var spot = document.getElementById("spot");
  var pic = spot && spot.querySelector(".spai img");
  if (!pic || !window.Image) return;

  var url = "";
  var backdrop = null;
  var avatar = spot.querySelector(".spai");
  var btn = spot.querySelector(".qbtn");
  var name = spot.querySelector(".spn");

  // adds the picture layer to an element, or returns the one it has
  function ringHost(host) {
    var layer = host.querySelector(":scope > .mx-ringl");
    var img;
    if (!layer) {
      layer = document.createElement("i");
      layer.className = "mx-ringl";
      layer.setAttribute("aria-hidden", "true");
      img = new Image();
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.decoding = "async";
      img.draggable = false;
      img.src = url;
      layer.appendChild(img);
      host.insertBefore(layer, host.firstChild);
    }

    return layer;
  }

  function offsetIn(node) {
    var x = 0;
    var y = 0;
    while (node && node !== spot) {
      x += node.offsetLeft;
      y += node.offsetTop;
      node = node.offsetParent;
    }

    return { x: x, y: y };
  }

  // lines every layer up, so together they show one picture
  function paint() {
    if (!url || !spot.clientWidth) return;
    [spot, avatar, name, btn].forEach(function (host) {
      if (!host) return;

      var layer = ringHost(host);
      var img = layer.firstChild;
      var offset = offsetIn(layer);

      img.style.left = -offset.x + "px";
      img.style.top = -offset.y + "px";
      img.style.width = spot.clientWidth + "px";
      img.style.height = spot.clientHeight + "px";
    });
  }

  function theme() {
    url = pic.currentSrc || pic.src;
    if (!url) return;
    var img = new Image();
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    img.decoding = "async";
    img.draggable = false;
    img.onload = function () {
      backdrop = document.createElement("div");
      backdrop.className = "sp-bg";
      backdrop.setAttribute("aria-hidden", "true");
      backdrop.appendChild(img);
      backdrop.appendChild(document.createElement("i"));
      spot.insertBefore(backdrop, spot.firstChild);
      spot.classList.add("sp-themed");
      void backdrop.offsetWidth;
      backdrop.classList.add("on");
      paint();
      if (window.ResizeObserver) {
        new ResizeObserver(function () {
          requestAnimationFrame(paint);
        }).observe(spot);
      }

      addEventListener("resize", function () {
        requestAnimationFrame(paint);
      });
      addEventListener("load", function () {
        requestAnimationFrame(paint);
      });
    };

    img.src = url;
  }

  if (pic.complete && pic.naturalWidth) theme();
  else pic.addEventListener("load", theme, { once: true });
})();
