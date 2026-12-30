// GIFs in posts, and the panel to pick one from KLIPY. See src/gifs.js. feed.js uses window.__gifs.
(function () {
  var A = window.__account;
  if (!A) return;
  var el = A.el;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  // nothing moves by itself then
  function calm() {
    return (window.__lowfx && window.__lowfx()) || reduced.matches;
  }

  /* ---- In a post ---- */

  // the first frame of a picture from this site, or ""
  function frame(img) {
    var canvas = document.createElement("canvas");
    var scale = Math.min(1, 1040 / img.naturalWidth);
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    try {
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/webp", 0.9);
    } catch (_) {
      return "";
    }
  }

  // runs once, with the first frame of the picture
  function stillOf(img, run) {
    function loaded() {
      var still = frame(img);
      if (still) run(still);
    }
    if (img.complete && img.naturalWidth) loaded();
    else img.addEventListener("load", loaded, { once: true });
  }

  function freeze(img) {
    stillOf(img, function (still) {
      img.src = still;
    });
  }

  function label() {
    var mark = el("span", "fd-gifmark", "GIF");
    mark.setAttribute("aria-hidden", "true");
    return mark;
  }

  // on one of several pictures: a click still opens it large
  function mark(btn, img) {
    btn.classList.add("fd-gif");
    btn.appendChild(label());
    if (calm()) freeze(img);
  }

  // { url, still, w, h, alt } from KLIPY, or { src, w, h } for an uploaded one.
  // A click stops it and lets it go on.
  function box(gif) {
    var btn = el("button", "fd-shot fd-gif fd-gifone");
    var img = new Image();
    var moving = gif.url || gif.src;
    var still = gif.still || "";
    var plays = !calm();
    var shape = Math.min(4, Math.max(0.5, gif.w / gif.h));

    function paint() {
      btn.classList.toggle("fd-stopped", !plays);
      btn.setAttribute(
        "aria-label",
        (plays ? "Pause" : "Play") + " GIF" + (gif.alt ? ": " + gif.alt : "")
      );
      var src = plays || !still ? moving : still;
      if (img.getAttribute("src") !== src) img.src = src;
    }

    btn.type = "button";
    btn.style.aspectRatio = shape;
    btn.style.width =
      "min(100%, " + Math.round(Math.min(520 * shape, Math.max(gif.w, 200))) + "px)";
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.width = gif.w;
    img.height = gif.h;
    paint();
    if (!still)
      stillOf(img, function (first) {
        still = first;
        paint();
      });
    btn.appendChild(img);
    var corner = label();
    corner.insertBefore(A.icon("play"), corner.firstChild);
    btn.appendChild(corner);
    btn.addEventListener("click", function () {
      plays = !plays;
      paint();
    });
    return btn;
  }

  /* ---- Picking one ---- */

  // { btn, node, close() }. "picked" gets the GIF, "say" shows an error in a box.
  function panel(picked, say) {
    var btn = A.button("GIF", false, function () {
      if (node.hidden) open();
      else close(true);
    });
    var node = el("div", "fd-gifs");
    var input = el("input");
    var view = el("div", "fd-gifview");
    var grid = el("div", "fd-gifgrid");
    var more = A.button("More", false, function () {
      load();
    });
    var none = el("p", "fd-none", "No GIFs.");
    var words = "";
    var page = 0;
    var turn = 0; // answers to an older search are dropped
    var busy = false;
    var timer = 0;

    btn.classList.add("fd-gifbtn");
    btn.setAttribute("aria-label", "Add GIF");
    btn.setAttribute("aria-expanded", "false");
    node.hidden = true;
    node.setAttribute("role", "group");
    node.setAttribute("aria-label", "GIFs");
    input.type = "text";
    input.autocomplete = "off";
    input.maxLength = 50;
    input.enterKeyHint = "search";
    input.placeholder = "Search KLIPY";
    input.setAttribute("aria-label", "Search KLIPY");
    more.classList.add("fd-more");
    view.appendChild(grid);
    view.appendChild(none);
    view.appendChild(more);
    node.appendChild(input);
    node.appendChild(view);
    node.appendChild(el("p", "fd-gifby", "Powered by KLIPY"));

    function open() {
      node.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      input.focus();
      if (!page) search();
    }

    function close(focus) {
      node.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      if (focus) btn.focus();
    }

    function search() {
      clearTimeout(timer);
      words = input.value.trim();
      page = 0;
      turn++;
      busy = false;
      grid.innerHTML = "";
      view.scrollTop = 0;
      load();
    }

    function load() {
      if (busy) return;
      var mine = turn;
      busy = true;
      more.hidden = none.hidden = true;
      view.setAttribute("aria-busy", "true");
      say(node, "");
      A.api("feed/gifs?page=" + (page + 1) + "&q=" + encodeURIComponent(words)).then(
        function (got) {
          if (mine !== turn) return;
          page++;
          got.gifs.forEach(add);
          more.hidden = !got.more;
          none.hidden = !!grid.firstChild || got.more;
          done();
        },
        function (err) {
          if (mine !== turn) return;
          more.hidden = false;
          done();
          say(node, err.message);
        }
      );
    }

    function done() {
      busy = false;
      view.removeAttribute("aria-busy");
    }

    function add(gif) {
      var one = el("button", "fd-gifpick");
      var img = new Image();
      one.type = "button";
      one.tabIndex = grid.firstChild ? -1 : 0; // the arrows go through them
      one.setAttribute("aria-label", gif.alt || "GIF");
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.src = calm() ? gif.quiet : gif.small;
      one.appendChild(img);
      one.addEventListener("click", function () {
        close();
        picked({
          url: gif.url,
          still: gif.still,
          w: gif.w,
          h: gif.h,
          alt: gif.alt,
          sig: gif.sig,
        });
      });
      grid.appendChild(one);
    }

    function focusOn(one) {
      var was = grid.querySelector('[tabindex="0"]');
      if (was) was.tabIndex = -1;
      one.tabIndex = 0;
      one.focus();
    }

    view.addEventListener("scroll", function () {
      if (!more.hidden && view.scrollHeight - view.scrollTop - view.clientHeight < 300) load();
    });
    input.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (input.value.trim() !== words) search();
      }, 450);
    });
    node.addEventListener("keydown", function (e) {
      var all = [].slice.call(grid.children);
      var at = all.indexOf(document.activeElement);
      if (e.key === "Escape") close(true);
      else if (e.target === input && e.key === "Enter") {
        if (input.value.trim() !== words) search();
      } else if (e.target === input && e.key === "ArrowDown" && all[0]) focusOn(all[0]);
      else if (at > -1) {
        var wide = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
        var step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -wide, ArrowDown: wide }[e.key];
        if (!step) return;
        if (all[at + step]) focusOn(all[at + step]);
        else if (e.key === "ArrowUp") input.focus();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    });

    return { btn: btn, node: node, close: close };
  }

  window.__gifs = { box: box, freeze: freeze, mark: mark, panel: panel };
})();
