// Videos in posts: their picture, and the player once Play is pressed. feed.js uses
// window.__videos. "box" is for YouTube, its picture comes from this site (src/link-videos.js);
// the rest for uploaded ones (src/videos.js).
(function () {
  var A = window.__account;
  if (!A) return;
  var el = A.el;

  /* ---- The ones that were opened ---- */

  // { node, screen, film, at, on, seen }: the player, the button it took the place of, whether it
  // is an uploaded one, and for YouTube the second it is at and whether it plays
  var live = [];
  var TUBE = "https://www.youtube-nocookie.com";
  var FAR = "50%"; // of the window, from there on a video stops

  function postOf(node) {
    var media = node.closest("[data-of]");
    return media && media.dataset.of;
  }

  function stop(one) {
    if ((document.fullscreenElement || document.webkitFullscreenElement) === one.node) return;
    if (one.film) {
      if (document.pictureInPictureElement !== one.film) one.film.pause();
    } else if (one.on && one.node.contentWindow)
      one.node.contentWindow.postMessage(
        JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
        TUBE
      );
  }

  function follow(one) {
    one.post = postOf(one.screen);
    live = live.filter(function (had) {
      return had.node.isConnected || Date.now() - had.seen < 5000;
    });
    live.push(one);
    watch(one);
  }
  function watch(one) {
    if (one.eye) one.eye.disconnect();
    one.eye = new IntersectionObserver(
      function (list) {
        if (!list[list.length - 1].isIntersecting) stop(one);
      },
      { rootMargin: FAR + " 0px" }
    );
    one.eye.observe(one.node);
  }

  // YouTube says every moment where it is
  window.addEventListener("message", function (e) {
    if (e.origin !== TUBE || typeof e.data !== "string") return;
    live.forEach(function (one) {
      if (one.film || one.node.contentWindow !== e.source) return;
      try {
        var info = JSON.parse(e.data).info || {};
        if (typeof info.currentTime === "number") one.at = info.currentTime;
        if (typeof info.playerState === "number") one.on = /^(1|3)$/.test(info.playerState);
      } catch (_) {}
    });
  });

  // called before a page changes: what is open now may go on there
  function hold() {
    live.forEach(function (one) {
      if (one.node.isConnected) one.seen = Date.now();
    });
  }

  // the open video of a post goes on in the same post in "root"
  function carry(root) {
    root.querySelectorAll("[data-of] > .fv-box > button.fv-screen").forEach(function (button) {
      var one = live.filter(function (had) {
        return had.post === postOf(button) && Date.now() - (had.seen || 0) < 3000;
      })[0];
      if (!one) return;
      var from = one.node.parentNode;
      var into = button.parentNode;
      var plays = one.film ? !one.film.paused : one.on;
      if (from.isConnected && into.isConnected && into.moveBefore) {
        into.moveBefore(one.node, button); // nothing stops, where a browser can do this
        button.remove();
      } else if (one.film) {
        button.replaceWith(one.node);
        if (plays) one.play();
      } else {
        // moving one of these loads it again, so it starts where it was
        var next = one.make(Math.floor(one.at || 0), plays);
        one.node.remove();
        button.replaceWith(next);
        one.node = next;
      }
      from.insertBefore(one.screen, from.firstChild);
      one.screen = button;
      watch(one);
    });
  }

  // { url, video: { id or list, from, tall, name, by } }
  function box(link) {
    var video = link.video;
    var node = el("div", "fv-box" + (video.tall ? " fv-tall" : ""));
    var screen = el("button", "fv-screen");
    var img = new Image();
    var play = el("span", "fv-play");
    var words = el("a", "fv-words");

    screen.type = "button";
    screen.setAttribute("aria-label", "Play " + video.name);
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    if (video.id) img.src = "/api/feed/thumb?v=" + video.id;
    img.addEventListener("error", function () {
      img.remove();
    });
    play.appendChild(A.icon("play"));
    if (video.id) screen.appendChild(img);
    screen.appendChild(play);
    function make(from, plays) {
      var frame = el("iframe", "fv-screen");
      frame.src =
        TUBE +
        "/embed/" +
        (video.id ? video.id + "?" : "videoseries?list=" + video.list + "&") +
        (plays ? "autoplay=1&" : "") +
        "playsinline=1&enablejsapi=1" +
        (from ? "&start=" + from : "");
      frame.title = video.name;
      frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
      frame.allowFullscreen = true;
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      A.quiet(frame, 15); // percent
      return frame;
    }
    screen.addEventListener("click", function () {
      var one = {
        node: make(video.from, true),
        screen: screen,
        make: make,
        at: video.from,
        on: true,
      };
      follow(one);
      screen.replaceWith(one.node);
      one.node.focus();
    });

    words.href = link.url;
    words.target = "_blank";
    words.rel = "noopener noreferrer nofollow ugc";
    words.appendChild(el("strong", "", video.name));
    if (video.by) words.appendChild(el("span", "", video.by));
    node.appendChild(screen);
    node.appendChild(words);
    return node;
  }

  /* ---- Uploaded ones ---- */

  var LOUD = 0.15; // at first
  var TALL = 560; // pixels
  function time(seconds) {
    var parts = [Math.floor(seconds / 60), seconds % 60];
    if (parts[0] > 59) parts.splice(0, 1, Math.floor(parts[0] / 60), parts[0] % 60);
    return parts
      .map(function (n, at) {
        return at ? ("0" + n).slice(-2) : n;
      })
      .join(":");
  }

  // { src, pic, w, h, s }
  function own(video) {
    var node = el("div", "fv-box fv-own");
    var screen = el("button", "fv-screen");
    var play = el("span", "fv-play");
    node.style.width = "min(100%, " + Math.round((TALL * video.w) / video.h) + "px)";
    screen.style.aspectRatio = video.w + "/" + video.h;
    screen.type = "button";
    screen.setAttribute("aria-label", "Play video");
    if (video.pic) {
      var img = new Image();
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.src = video.pic;
      screen.appendChild(img);
    }
    play.appendChild(A.icon("play"));
    screen.appendChild(play);
    if (video.s) screen.appendChild(el("span", "fv-time", time(video.s)));
    screen.addEventListener("click", function () {
      var player = window.__player(video, LOUD);
      follow({ node: player.node, screen: screen, film: player.film, play: player.start });
      screen.replaceWith(player.node);
      player.node.focus({ preventScroll: true });
      player.start();
    });
    node.appendChild(screen);
    // the box lies in a post that opens on a click
    node.addEventListener("click", function (e) {
      e.stopPropagation();
    });
    return node;
  }

  function wrong(text) {
    return Promise.reject(new Error(text));
  }
  function part(file, from, to) {
    return new Response(file.slice(from, to)).arrayBuffer().then(function (buffer) {
      return new Uint8Array(buffer);
    });
  }
  function letters(bytes, at, length) {
    return String.fromCharCode.apply(null, bytes.subarray(at, at + length));
  }

  // An mp4 without the place it was filmed at. Phones write that next to the pictures' index,
  // so only that part is read. Gives { file, old }, "old" for a kind most browsers can't play.
  function withoutPlace(file) {
    var parts = [];
    var old = false;
    function step(at) {
      if (at + 8 > file.size) {
        parts.push(file.slice(at));
        return { file: new Blob(parts, { type: "video/mp4" }), old: old };
      }
      return part(file, at, at + 16).then(function (head) {
        var view = new DataView(head.buffer);
        var size = view.getUint32(0);
        var name = letters(head, 4, 4);
        if (size === 1 && head.length > 15)
          size = view.getUint32(8) * 4294967296 + view.getUint32(12);
        if (size === 0) size = file.size - at;
        if (size < 8) return wrong("That video can't be used.");
        if (["moov", "udta", "meta", "uuid"].indexOf(name) < 0 || size > 60e6) {
          parts.push(file.slice(at, at + size));
          return step(at + size);
        }
        return part(file, at, at + size).then(function (bytes) {
          var CHUNK = 32768;
          for (var i = 0; i < bytes.length; i += CHUNK) {
            var text = letters(bytes, i, CHUNK + 40); // one can lie across two pieces
            if (/hvc1|hev1|dvh1|dvhe/.test(text)) old = true;
            text.replace(/[+-]\d{1,3}\.\d{2,8}[+-]\d{1,3}\.\d{2,8}/g, function (all, spot) {
              for (var n = 0; n < all.length; n++) if (/\d/.test(all[n])) bytes[i + spot + n] = 48; // "0"
            });
            text.replace(/loci/g, function (all, spot) {
              var start = i + spot - 4;
              if (start < 0) return;
              var length = new DataView(bytes.buffer).getUint32(start);
              if (length > 8 && length < 1000 && start + length <= bytes.length)
                bytes.fill(0, start + 8, start + length);
            });
          }
          parts.push(bytes);
          return step(at + size);
        });
      });
    }
    return Promise.resolve(step(0));
  }

  // its size, length and a picture from the start, by playing it out of sight
  function measure(url) {
    return new Promise(function (ok, no) {
      var film = el("video");
      var late = setTimeout(function () {
        end(film.videoWidth ? null : new Error("That video can't be used."));
      }, 15000);
      var got = null;
      var over = false;
      function end(err) {
        if (over) return;
        over = true;
        clearTimeout(late);
        film.removeAttribute("src");
        film.load();
        if (err) no(err);
        else ok(got);
      }
      film.muted = true;
      film.playsInline = true;
      film.preload = "auto";
      film.addEventListener("error", function () {
        end(new Error("That video can't be used. Try an mp4."));
      });
      film.addEventListener("loadedmetadata", function () {
        if (!film.videoWidth) return end(new Error("That video can't be used. Try an mp4."));
        var length = isFinite(film.duration) ? film.duration : 0;
        got = { w: film.videoWidth, h: film.videoHeight, s: Math.round(length), poster: null };
        film.currentTime = Math.min(1, length / 4) || 0.01;
      });
      film.addEventListener("seeked", function () {
        if (over || !got) return;
        var sheet = el("canvas");
        var by = Math.min(1, 1280 / Math.max(got.w, got.h));
        sheet.width = Math.max(1, Math.round(got.w * by));
        sheet.height = Math.max(1, Math.round(got.h * by));
        try {
          sheet.getContext("2d").drawImage(film, 0, 0, sheet.width, sheet.height);
          sheet.toBlob(
            function (blob) {
              got.poster = blob;
              end();
            },
            "image/jpeg",
            0.85
          );
        } catch (_) {
          end();
        }
      });
      film.src = url;
      film.load();
    });
  }

  function isVideo(file) {
    return /^video\//.test(file.type) || /\.(mp4|m4v|mov|webm)$/i.test(file.name);
  }

  function size(bytes) {
    return Math.floor((bytes / 1048576) * 10) / 10 + " MB";
  }

  // a file next to this one, loaded once; "gives" is what it puts on the window
  function script(name, gives) {
    if (window[gives]) return Promise.resolve();
    return new Promise(function (ok, no) {
      var node = document.createElement("script");
      node.src = document
        .querySelector('script[src*="features/videos.js"]')
        .src.replace("videos.js", name);
      node.onload = ok;
      node.onerror = no;
      document.head.appendChild(node);
    });
  }

  // a smaller one of it (shrink-video.js), or null when that isn't needed or doesn't work here
  function smaller(file, limit, job) {
    if (!limit.shrink || !window.VideoDecoder) return Promise.resolve(null);
    return Promise.all([script("mediabunny.js", "Mediabunny"), script("h264-encoder.js", "HME")])
      .then(function () {
        return script("shrink-video.js", "__shrink");
      })
      .then(function () {
        return window.__shrink(file, limit, job);
      })
      .catch(function () {
        return null;
      });
  }

  // a picked file, ready to be sent: { file, type, url, w, h, s, poster }.
  // "limit": { max, seconds, shrink }, bytes and 0 for any length. "job": { tell(percent), stop },
  // "stop" ends the work on it
  function ready(file, limit, job) {
    return part(file, 0, 12)
      .then(function (head) {
        var webm = head[0] === 0x1a && head[1] === 0x45;
        if (!webm && letters(head, 4, 4) !== "ftyp") return wrong("Use an mp4, mov or webm video.");
        return smaller(file, limit, job).then(function (made) {
          var now = made || file;
          if (now.size > limit.max) return wrong("Videos can be " + size(limit.max) + " at most.");
          if (webm && !made) return { file: file, type: "webm" };
          return withoutPlace(now).then(function (got) {
            if (got.old)
              return wrong("That video is HEVC, which many browsers can't play. Use H.264.");
            return { file: got.file, type: "mp4" };
          });
        });
      })
      .then(function (video) {
        video.url = URL.createObjectURL(video.file);
        return measure(video.url).then(
          function (found) {
            if (!limit.seconds || found.s <= limit.seconds) return Object.assign(video, found);
            URL.revokeObjectURL(video.url);
            return wrong("Videos can be " + time(limit.seconds) + " long at most.");
          },
          function (err) {
            URL.revokeObjectURL(video.url);
            throw err;
          }
        );
      });
  }

  // "tell" gets the percent that is done
  function send(video, tell) {
    return new Promise(function (ok, no) {
      var ask = new XMLHttpRequest();
      ask.open("POST", "/api/feed/video?type=" + video.type);
      ask.setRequestHeader("X-Account", "1");
      ask.setRequestHeader("Content-Type", "application/octet-stream");
      ask.upload.onprogress = function (e) {
        if (e.lengthComputable) tell(Math.floor((e.loaded / e.total) * 100));
      };
      ask.onload = function () {
        var got = {};
        try {
          got = JSON.parse(ask.responseText);
        } catch (_) {}
        if (ask.status === 200 && got.id) return ok(got.id);
        var err = new Error(got.error || "Something went wrong.");
        err.status = ask.status;
        no(err);
      };
      ask.onerror = function () {
        no(new Error("The upload was cut off. Try again."));
      };
      ask.send(video.file);
    });
  }

  window.__videos = {
    hold: hold,
    carry: carry,
    box: box,
    own: own,
    is: isVideo,
    ready: ready,
    send: send,
    size: size,
  };
})();
