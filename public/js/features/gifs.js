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

  /* ---- Leaving the page ---- */

  // What is still loading then is cut off. If the browser shows the page again as it was (Back),
  // it isn't a GIF that can't be played: it starts over.
  var leaving = false;
  var boxes = [];
  window.addEventListener("pagehide", function () {
    leaving = true;
  });
  window.addEventListener("pageshow", function (e) {
    leaving = false;
    if (!e.persisted) return;
    boxes = boxes.filter(function (one) {
      return one.btn.isConnected;
    });
    boxes.forEach(function (one) {
      one.again();
    });
  });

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

  // Plays an animation picture by picture, so it can stop on any of them. "node" is a canvas.
  // failed() when the browser can't do that (older Safari) or the file can't be read.
  function player(src, began, failed) {
    var node = document.createElement("canvas");
    var brush = node.getContext("2d");
    var file = null; // { data, type }
    var decoder = null;
    var asked = false;
    var at = 0; // the next one
    var due = 0; // when it is its turn
    var stuck = 0; // rounds that broke off right away
    var timer = 0;
    var guard = 0;
    var ending = 0;
    var turn = 0; // of the decoder that counts
    var busy = false;
    var on = false;
    var self = { node: node };

    function draw(frame) {
      if (!node.dataset.drawn) {
        var scale = Math.min(1, 1040 / frame.displayWidth);
        node.width = Math.max(1, Math.round(frame.displayWidth * scale));
        node.height = Math.max(1, Math.round(frame.displayHeight * scale));
        node.dataset.drawn = "1";
        began();
      }
      brush.clearRect(0, 0, node.width, node.height);
      brush.drawImage(frame, 0, 0, node.width, node.height);
    }

    function count() {
      return decoder.tracks.selectedTrack.frameCount;
    }

    // Every round gets a new decoder: Firefox can't go back to the first picture with the old one
    function round() {
      var made;
      var mine = ++turn;
      clearTimeout(guard);
      if (decoder) decoder.close();
      decoder = null;
      busy = false;
      at = 0;
      try {
        made = new window.ImageDecoder(file);
      } catch (_) {
        return stop();
      }
      Promise.all([made.completed, made.tracks.ready])
        .then(function () {
          if (mine !== turn) return made.close();
          decoder = made;
          if (count() < 2) return stop(); // the browser may still know better
          next();
        })
        .catch(function () {
          if (mine === turn) stop();
        });
    }

    function next() {
      clearTimeout(timer);
      if (on) timer = setTimeout(step, Math.max(0, due - performance.now()));
      else step();
    }

    // also when stopped, if there is nothing to see yet
    function step() {
      var mine = decoder;
      timer = 0;
      if (!mine || busy || (!on && node.dataset.drawn)) return;

      // no answer, or no such picture: that was the end
      function over() {
        if (mine !== decoder) return;
        stuck = at < 2 ? stuck + 1 : 0;
        if (stuck > 2) stop();
        else round();
      }

      busy = true;
      guard = setTimeout(over, 3000);
      mine
        .decode({ frameIndex: at })
        .then(function (got) {
          var wait = (got.image.duration || 0) / 1000;
          if (mine !== decoder) return got.image.close();
          clearTimeout(guard);
          busy = false;
          if (on || !node.dataset.drawn) {
            draw(got.image);
            at++;
            due = Math.max(due, performance.now() - 50) + (wait > 10 ? wait : 100); // as browsers do
          }
          got.image.close();
          if (at >= count()) round();
          else if (on) next();
        })
        .catch(over);
    }

    function stop() {
      clearTimeout(guard);
      clearTimeout(timer);
      if (decoder) decoder.close();
      decoder = null;
      busy = false;
      turn++;
      // not when the page is being left, which can come a moment later
      ending = setTimeout(function () {
        if (!leaving) failed();
      }, 250);
    }

    self.again = function () {
      clearTimeout(ending);
      clearTimeout(timer);
      stuck = 0;
      if (file) round();
      else asked = false;
    };

    self.load = function () {
      if (asked) return;
      asked = true;
      if (!window.ImageDecoder) return stop();
      var mine = ++turn;
      fetch(src, { referrerPolicy: "no-referrer" })
        .then(function (res) {
          var type = (res.headers.get("content-type") || "").split(";")[0];
          if (!res.ok || !type) throw 0;
          return Promise.all([res.arrayBuffer(), type, window.ImageDecoder.isTypeSupported(type)]);
        })
        .then(function (got) {
          if (mine !== turn) return;
          if (!got[2]) throw 0;
          file = { data: got[0], type: got[1] };
          round();
        })
        .catch(function () {
          if (mine === turn) stop();
        });
    };

    self.run = function (now) {
      if (on === now) return;
      on = now;
      clearTimeout(timer);
      timer = 0;
      if (!on) return;
      self.load();
      step();
    };
    return self;
  }

  // { url, still, w, h, alt } from KLIPY, or { src, w, h } for an uploaded one.
  // A click stops it and lets it go on.
  function box(gif) {
    var btn = el("button", "fd-shot fd-gif fd-gifone");
    var img = new Image();
    var moving = gif.url || gif.src;
    var still = gif.still || "";
    var plays = !calm();
    var seen = false;
    var misses = 0;
    var old = false; // without the player: the picture itself moves, and stops on its first frame
    var film = player(
      moving,
      function () {
        img.replaceWith(film.node);
      },
      function () {
        old = true;
        if (film.node.isConnected) film.node.replaceWith(img);
        if (!still)
          stillOf(img, function (first) {
            still = first;
            paint();
          });
        paint();
      }
    );
    var shape = Math.min(4, Math.max(0.5, gif.w / gif.h));

    function paint() {
      btn.classList.toggle("fd-stopped", !plays);
      btn.setAttribute(
        "aria-label",
        (plays ? "Pause" : "Play") + " GIF" + (gif.alt ? ": " + gif.alt : "")
      );
      // nothing of KLIPY's animation is loaded before it plays
      if (seen && !still && !old) film.load();
      film.run(plays && seen && !old);
      var src = old && (plays || !still) ? moving : still;
      if (src && img.getAttribute("src") !== src) img.src = src;
    }

    img.addEventListener("error", function () {
      if (leaving || ++misses > 2) return;
      setTimeout(function () {
        img.removeAttribute("src");
        paint();
      }, 800);
    });
    boxes.push({
      btn: btn,
      again: function () {
        old = false;
        misses = 0;
        img.removeAttribute("src");
        film.again();
        paint();
      },
    });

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
    // out of sight it rests
    new IntersectionObserver(
      function (list) {
        seen = list[list.length - 1].isIntersecting;
        paint();
      },
      { rootMargin: "200px" }
    ).observe(btn);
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
          share: gif.share,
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
