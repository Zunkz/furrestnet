// Music page: the artist index under the Radio hero, the artist pop-up and its song lists.
// The artist list itself (js/data/artists.js) is only loaded when it's needed.
(function () {
  var root = document.getElementById("music");
  if (!root) return;

  function themed(path) {
    return (window.FURREST_ICONS && window.FURREST_ICONS[path]) || path;
  }

  // reuse this script's ?v=... so the data file is cached per version too
  var me = document.currentScript && document.currentScript.src;
  var vq = me && me.indexOf("?") > -1 ? me.slice(me.indexOf("?")) : "";
  var started = false;

  // /music and /music/index/ are the same page, the second one just scrolls to the Index
  function onMusic() {
    var route = typeof __route === "function" ? __route() : "";
    return route === "music" || route === "radio";
  }

  var INDEX_PARAMS = ["q", "genre", "platform", "radio", "new", "match", "sort", "artist"];

  // was the page opened for the Index itself? (/music/index/, /artist/<name> or a link with filters)
  function wantedNow() {
    if (typeof __route === "function" && __route() === "music") return true;
    var params = new URLSearchParams(location.search);
    var hit = false;
    params.forEach(function (value, key) {
      if (INDEX_PARAMS.indexOf(key.toLowerCase()) > -1) hit = true;
    });
    return hit;
  }

  /* ---- Loading the artist list ---- */

  var dataCbs = null;
  var dataReal = false;

  // Loaded once, later callers wait for the same request. A quiet call shows no error.
  function loadData(cb, quiet) {
    if (window.FM_ARTISTS) return cb();
    if (!quiet) dataReal = true;
    if (dataCbs) {
      dataCbs.push(cb);
      return;
    }
    dataCbs = [cb];

    var script = document.createElement("script");
    script.src = "js/data/artists.js" + vq;
    script.onload = function () {
      var waiting = dataCbs;
      dataCbs = null;
      waiting.forEach(function (fn) {
        fn();
      });
    };
    script.onerror = function () {
      dataCbs = null;
      script.remove();
      if (!dataReal) return;
      var count = document.getElementById("mxCount");
      if (count) count.textContent = T("js.mx.loadfail", "Could not load the artist list.");
      hideSkeleton();
      started = false;
      pendingOpen = "";
    };
    document.head.appendChild(script);
  }

  window.__loadArtists = loadData;

  // Fetch the list early so opening the spotlight artist feels instant (not on slow or metered data)
  function warm() {
    if (window.FM_ARTISTS || dataCbs || !onMusic()) return;
    if (
      navigator.connection &&
      (navigator.connection.saveData ||
        /(^|-)[23]g$/.test(navigator.connection.effectiveType || ""))
    ) {
      return;
    }
    loadData(function () {}, true);
  }

  ["pointerover", "focusin", "touchstart"].forEach(function (ev) {
    document.addEventListener(
      ev,
      function (e) {
        if (e.target.closest && e.target.closest("#spot .spa")) warm();
      },
      { passive: true, capture: true }
    );
  });

  function idleWarm() {
    (
      window.requestIdleCallback ||
      function (fn) {
        setTimeout(fn, 1500);
      }
    )(warm, { timeout: 4000 });
  }

  if (document.readyState === "complete") idleWarm();
  else addEventListener("load", idleWarm, { once: true });

  function showSkeleton() {
    var grid = document.getElementById("mxGrid");
    if (!grid || grid.querySelector(".mx-skel")) return;
    var html = "";
    for (var i = 0; i < 24; i++) {
      html +=
        '<div class="mx-skel" aria-hidden="true"><i class="mx-skel-t"></i><span class="mx-skel-g"><i></i><i></i></span></div>';
    }
    grid.setAttribute("aria-busy", "true");
    grid.innerHTML = html;
  }

  function hideSkeleton() {
    var grid = document.getElementById("mxGrid");
    if (!grid) return;
    [].forEach.call(grid.querySelectorAll(".mx-skel"), function (el) {
      el.remove();
    });
    grid.removeAttribute("aria-busy");
  }

  var near = false;
  var scrolled = false;

  // The spotlight name opens that artist's pop-up in place, loading the list first if needed
  var pendingOpen = "";
  window.__openArtist = function (name) {
    if (window.__mxOpen) return window.__mxOpen(name);
    pendingOpen = name;
    check();
    return true;
  };

  document.addEventListener(
    "click",
    function (e) {
      var link = e.target.closest && e.target.closest("#spot .spa");
      if (
        !link ||
        e.defaultPrevented ||
        e.button ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey ||
        !onMusic()
      ) {
        return;
      }

      var path = (link.getAttribute("href") || "").split(/[?#]/)[0];
      var last = path.split("/").filter(Boolean).pop() || "";
      var name;
      try {
        name = decodeURIComponent(last);
      } catch (_) {
        name = last;
      }
      if (!name) return;

      e.preventDefault();
      e.stopPropagation();
      window.__openArtist(name);
    },
    true
  );

  function check() {
    if (started) return;
    if (!pendingOpen && !(onMusic() && (near || wantedNow()))) return;
    started = true;
    var count = document.getElementById("mxCount");
    if (count) count.textContent = T("js.mx.loading", "Loading artists…");
    showSkeleton();
    loadData(init);
  }

  function init() {
    var $ = function (id) {
      return document.getElementById(id);
    };
    var q = $("mxQ"),
      count = $("mxCount"),
      grid = $("mxGrid"),
      barwrap = $("mxBar"),
      fbtn = $("mxFbtn"),
      fnum = $("mxFnum"),
      panel = $("mxFilters"),
      gp = $("mxGenres"),
      pp = $("mxPlats") || document.createElement("div"),
      rp = $("mxRadio"),
      act = $("mxActive"),
      gs = $("mxGs"),
      none = $("mxNone"),
      done = $("mxDone");

    var PLATS = [
      "Bandcamp",
      "Spotify",
      "SoundCloud",
      "YouTube",
      "Apple Music",
      "Tidal",
      "Mixcloud",
    ];
    var MINGEN = 5;
    var FIND = [
      ["Spotify", "https://open.spotify.com/search/"],
      ["YouTube", "https://www.youtube.com/results?search_query="],
      ["Apple Music", "https://music.apple.com/us/search?term="],
      ["Tidal", "https://tidal.com/search?q="],
      ["SoundCloud", "https://soundcloud.com/search?q="],
      ["Bandcamp", "https://bandcamp.com/search?q="],
      ["Mixcloud", "https://www.mixcloud.com/search/?mixcloud_query="],
    ];
    var ICON_LINK =
      '<svg class="i-link" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.7-1.7"/></svg><svg class="i-ok" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

    /* ---- Artist cards ---- */

    var np = rp;
    var NEW_DAYS = 14;
    var tn = 0;

    function isNew(name) {
      var added = window.FM_NEW && window.FM_NEW[String(name).toLowerCase()];
      var age = added ? (Date.now() - Date.parse(added + "T00:00:00Z")) / 864e5 : NaN;
      return age >= -2 && age <= NEW_DAYS;
    }

    // totals per genre and platform, and how many are on the radio
    var cards = [];
    var tg = {};
    var tp = {};
    var tr = 0;
    var allG = Object.create(null);
    var frag = document.createDocumentFragment();

    // sort by the first letter or digit, so names like "~foo" don't all end up on top
    function sortKey(name) {
      return String(name).replace(/^[^\p{L}\p{N}]+/u, "") || String(name);
    }

    // one collator for the whole list is many times faster than localeCompare on each pair
    var loose = new Intl.Collator(undefined, { sensitivity: "base" }).compare;
    var exact = new Intl.Collator().compare;
    var sorted = window.FM_ARTISTS.map(function (row) {
      return [sortKey(row[0]), String(row[0]), row];
    })
      .sort(function (a, b) {
        return loose(a[0], b[0]) || exact(a[1], b[1]);
      })
      .map(function (item) {
        return item[2];
      });

    // What's on a card. It's made when the card comes near the screen, the rest when the browser
    // has nothing to do: all of them at once froze slow phones for a moment.
    function build(el) {
      if (el._built) return;
      el._built = true;
      var title = document.createElement("h3");
      var genres = document.createElement("div");
      genres.className = "mx-genres";
      title.textContent = el._n;
      if (el._new) {
        var badge = document.createElement("span");
        badge.className = "mx-new";
        badge.textContent = T("js.mx.new", "New");
        badge.title = T("js.mx.new.title", "Added recently");
        title.appendChild(badge);
      }
      var share = document.createElement("button");
      share.type = "button";
      share.className = "mx-share";
      share.title = T("js.mx.share", "Copy link to this artist");
      share.setAttribute(
        "aria-label",
        T("js.mx.share.aria", "Copy link to {name}", { name: el._n })
      );
      share.innerHTML = ICON_LINK;
      title.appendChild(share);

      el._g.forEach(function (genre) {
        var tag = document.createElement("span");
        tag.textContent = genre;
        genres.appendChild(tag);
      });
      el.appendChild(title);
      el.appendChild(genres);
      if (el._r) {
        var star = document.createElement("button");
        star.type = "button";
        star.className = "mx-star";
        star.setAttribute("aria-label", T("js.mx.radio", "Furry Radio"));
        star.setAttribute("aria-haspopup", "true");
        star.innerHTML =
          '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z" fill="currentColor"/></svg>';
        el.appendChild(star);
      }
    }

    function buildRest() {
      var at = 0;
      var idle =
        window.requestIdleCallback ||
        function (fn) {
          return setTimeout(fn, 60);
        };
      function some(time) {
        var end = performance.now() + (time ? Math.min(time.timeRemaining(), 8) : 4);
        while (at < cards.length && performance.now() < end) build(cards[at++]);
        if (at < cards.length) idle(some);
      }
      idle(some);
    }

    // row = [name, genres, platforms, on the radio, Spotify id, links, hidden links]
    sorted.forEach(function (row) {
      var el = document.createElement("article");
      el.className = "mx-card";

      el._new = isNew(row[0]);
      if (el._new) {
        tn++;
      }

      el._g = row[1]
        ? row[1]
            .split(",")
            .map(function (item) {
              return item.trim();
            })
            .filter(Boolean)
        : [];
      el._p = row[2]
        ? row[2]
            .split(",")
            .map(function (item) {
              return item.trim();
            })
            .filter(function (item) {
              return PLATS.indexOf(item) > -1;
            })
        : [];
      if (row[4] && el._p.indexOf("Spotify") < 0) el._p.push("Spotify");
      el._sp = row[4] && /^[A-Za-z0-9]{22}$/.test(row[4]) ? row[4] : "";

      el._l = {};
      el._h = Array.isArray(row[6])
        ? row[6].filter(function (item) {
            return (
              PLATS.indexOf(item) > -1 ||
              item === "Bluesky" ||
              item === "Twitter" ||
              item === "Instagram" ||
              item === "Website"
            );
          })
        : [];
      if (row[5] && typeof row[5] === "object") {
        PLATS.forEach(function (plat) {
          var url = row[5][plat];
          if (typeof url === "string" && /^https?:\/\//i.test(url)) {
            el._l[plat] = url;
            if (el._p.indexOf(plat) < 0) el._p.push(plat);
          }
        });
      }
      el._w =
        row[5] && typeof row[5].Website === "string" && /^https?:\/\/[^\s]+$/i.test(row[5].Website)
          ? row[5].Website
          : "";

      el._s = {};
      if (row[5] && typeof row[5] === "object") {
        if (
          typeof row[5].Bluesky === "string" &&
          /^https:\/\/bsky\.app\/profile\/[^\s]+$/i.test(row[5].Bluesky)
        ) {
          el._s.Bluesky = row[5].Bluesky;
        }
        if (
          typeof row[5].Twitter === "string" &&
          /^https:\/\/(x|twitter)\.com\/[A-Za-z0-9_]{1,15}$/i.test(row[5].Twitter)
        ) {
          el._s.Twitter = row[5].Twitter;
        }
        if (
          typeof row[5].Instagram === "string" &&
          /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}$/i.test(row[5].Instagram)
        ) {
          el._s.Instagram = row[5].Instagram;
        }
      }

      el._q = (row[0] + " " + row[1]).toLowerCase();
      el._u =
        (window.FM_UPDATED && window.FM_UPDATED[String(row[0]).toLowerCase()]) ||
        (window.FM_NEW && window.FM_NEW[String(row[0]).toLowerCase()]) ||
        "";
      el._n = row[0];
      el._gc = el._g.length;
      el._pc = el._p.length;

      el._g.forEach(function (genre) {
        tg[genre] = (tg[genre] || 0) + 1;
        allG[genre.toLowerCase()] = genre;
      });
      el._p.forEach(function (plat) {
        tp[plat] = (tp[plat] || 0) + 1;
      });

      el._r = !!row[3];
      if (el._r) tr++;
      if (el._r) el.classList.add("mx-hasstar");

      el._az = cards.push(el); // its place from A to Z
      frag.appendChild(el);
    });

    var empty = document.createElement("p");
    empty.className = "mx-empty";
    empty.textContent = T("js.mx.empty", "No artists match your search.");
    empty.hidden = true;
    frag.appendChild(empty);
    hideSkeleton();
    grid.appendChild(frag);
    buildRest();

    // The spotlighted artist's card looks like the pop-up: blurred picture behind it, coloured tags.
    // Their name comes from data-artist on #spot, filled in by the Worker.
    var spotCard = null;
    (function () {
      var spot = document.getElementById("spot");
      var want = spot ? (spot.getAttribute("data-artist") || "").toLowerCase() : "";
      if (!want || location.protocol === "file:" || !window.fetch) return;

      var card = cards.filter(function (el) {
        return el._n.toLowerCase() === want;
      })[0];
      if (!card) return;
      spotCard = card;
      build(card);
      card._pin = true;
      grid.insertBefore(card, grid.firstChild);

      var badge = document.createElement("span");
      badge.className = "mx-spotbadge";
      badge.textContent = T("js.mx.spot", "Spotlight");
      var title = card.querySelector("h3");
      title.insertBefore(badge, title.querySelector(".mx-share"));

      var url = "";
      var bg = null;

      // each tag holds its own copy of the picture, lined up with the card's edges
      function paint() {
        if (!url || !card.clientWidth) return;
        var cardBox = card.getBoundingClientRect();
        [].forEach.call(
          card.querySelectorAll(".mx-genres > span, .mx-genres > .mx-more"),
          function (tag) {
            if (tag.hidden) return;
            var layer = tag.querySelector(":scope > .mx-ringl");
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
              tag.insertBefore(layer, tag.firstChild);
            }
            img = layer.firstChild;
            var box = tag.getBoundingClientRect();
            img.style.left = cardBox.left + card.clientLeft - box.left + "px";
            img.style.top = cardBox.top + card.clientTop - box.top + "px";
            img.style.width = card.clientWidth + "px";
            img.style.height = card.clientHeight + "px";
          }
        );
      }

      // quiet=1: this lookup is not an artist "open" in the analytics
      fetch("/api/artist?name=" + encodeURIComponent(card._n) + "&quiet=1", { cache: "no-cache" })
        .then(function (res) {
          return res.ok ? res.json() : null;
        })
        .then(
          function (info) {
            if (!info) return;
            var pic = info.sp && info.sp !== card._sp ? info.pic : info.pic || info.img;
            if (!pic) return;
            var img = new Image();
            img.alt = "";
            img.referrerPolicy = "no-referrer";
            img.decoding = "async";
            img.draggable = false;
            img.onload = function () {
              url = pic;
              bg = document.createElement("div");
              bg.className = "mx-card-bg";
              bg.setAttribute("aria-hidden", "true");
              bg.appendChild(img);
              bg.appendChild(document.createElement("i"));
              card.insertBefore(bg, card.firstChild);
              card.classList.add("mx-themed", "mx-ringed");
              void bg.offsetWidth;
              bg.classList.add("on");
              paint();
              if (window.ResizeObserver) {
                new ResizeObserver(function () {
                  requestAnimationFrame(paint);
                }).observe(card);
              }
              // the tags get laid out again when the card changes size, so repaint after that
              if (window.MutationObserver) {
                new MutationObserver(function () {
                  requestAnimationFrame(paint);
                }).observe(card.querySelector(".mx-genres"), {
                  childList: true,
                  subtree: true,
                  attributes: true,
                  attributeFilter: ["hidden"],
                });
              }
              addEventListener("resize", function () {
                requestAnimationFrame(paint);
              });
            };
            img.src = pic;
          },
          function () {}
        );
    })();

    /* ---- Small pop-ups on a card: more genres, Furry Radio ---- */

    var genPop = document.createElement("dialog");
    var genList = document.createElement("div");
    var radPop = document.createElement("dialog");
    genPop.className = "mx-pop mx-genpop";
    genPop.setAttribute("aria-label", T("js.mx.moregenres", "More genres"));
    genPop.appendChild(genList);
    radPop.className = "mx-pop mx-radpop";
    radPop.setAttribute("aria-label", T("js.mx.radio", "Furry Radio"));
    radPop.innerHTML = "<span>" + TA("js.mx.radio", "Furry Radio") + "</span>";
    document.body.appendChild(genPop);
    document.body.appendChild(radPop);

    function closePops() {
      if (genPop.open) genPop.close();
      if (radPop.open) radPop.close();
    }

    function openAt(dlg, btn) {
      var at = btn.getBoundingClientRect();
      closePops();
      dlg.show();

      var w = dlg.offsetWidth;
      var h = dlg.offsetHeight;
      var margin = 8;
      var gap = 6;
      dlg.style.left = Math.max(margin, Math.min(at.left, innerWidth - w - margin)) + "px";
      // below the button, or above it if it only fits there
      dlg.style.top =
        (at.bottom + gap + h + margin > innerHeight && at.top - gap - h > margin
          ? at.top - gap - h
          : at.bottom + gap) + "px";
    }

    function fillMenu(card, into) {
      var name = card._n;
      into.innerHTML = "";
      FIND.filter(function (site) {
        return card._h.indexOf(site[0]) < 0;
      }).forEach(function (site) {
        var link = document.createElement("a");
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = site[0];
        link.setAttribute("data-p", site[0]);
        link.setAttribute("data-artist", name);
        if (site[0] === "Spotify" && card._sp) {
          link.href = "https://open.spotify.com/artist/" + card._sp;
          link.className = "mx-direct";
          link.setAttribute(
            "aria-label",
            T("js.mx.open.spotify", "Open {name} on Spotify", { name: name })
          );
        } else if (card._l[site[0]]) {
          link.href = site[0] === "YouTube" ? ytmUrl(card._l[site[0]]) : card._l[site[0]];
          link.className = "mx-direct";
          link.setAttribute("data-p", site[0]);
          link.setAttribute(
            "aria-label",
            T("js.mx.open.other", "Open {name} on {platform}", { name: name, platform: site[0] })
          );
        } else {
          link.href = site[1] + encodeURIComponent(name);
        }
        into.appendChild(link);
      });
    }

    function openGenres(more) {
      if (genPop.open && genPop._for === more) return;
      var card = more.closest(".mx-card");
      genList.innerHTML = "";
      [].slice.call(card.querySelectorAll(".mx-genres > span[hidden]")).forEach(function (hidden) {
        var tag = document.createElement("span");
        tag.textContent = hidden.textContent;
        genList.appendChild(tag);
      });
      openAt(genPop, more);
      genPop._for = more;
    }

    grid.addEventListener("click", function (e) {
      var more = e.target.closest(".mx-more"),
        star = e.target.closest(".mx-star"),
        share = e.target.closest(".mx-share");
      if (share) {
        var card = share.closest(".mx-card");
        copyLink(
          artistUrl(card._n),
          share,
          T("js.mx.copied", "Link to {name} copied", { name: card._n })
        );
      } else if (star) {
        openAt(radPop, star);
        e.stopPropagation();
      } else if (more) {
        if (genPop.open && genPop._for === more) {
          closePops();
        } else {
          openGenres(more);
        }
        e.stopPropagation();
      } else {
        var clicked = e.target.closest(".mx-card");
        if (clicked && !e.target.closest("a, button") && !String(getSelection() || "")) {
          closePops();
          openProfile(clicked);
        }
      }
    });

    grid.addEventListener("pointerover", function (e) {
      var star = e.pointerType === "mouse" && e.target.closest(".mx-star");
      if (star && !(e.relatedTarget && star.contains(e.relatedTarget))) openAt(radPop, star);
    });

    grid.addEventListener("pointerout", function (e) {
      var star = e.pointerType === "mouse" && e.target.closest(".mx-star");
      if (star && !(e.relatedTarget && star.contains(e.relatedTarget)) && radPop.open) {
        radPop.close();
      }
    });

    grid.addEventListener("focusin", function (e) {
      var star = e.target.closest && e.target.closest(".mx-star");
      if (star) openAt(radPop, star);
    });
    grid.addEventListener("focusout", function (e) {
      if (e.target.closest && e.target.closest(".mx-star") && radPop.open) radPop.close();
    });

    document.addEventListener("click", function (e) {
      if (!genPop.contains(e.target) && !radPop.contains(e.target)) closePops();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closePops();
    });
    document.addEventListener("pointerdown", function (e) {
      if (
        !genPop.contains(e.target) &&
        !radPop.contains(e.target) &&
        !e.target.closest(".mx-more, .mx-star, .mx-share")
      ) {
        closePops();
      }
    });

    addEventListener(
      "scroll",
      function (e) {
        var target = e.target;
        if (
          target &&
          target.nodeType === 1 &&
          (genPop.contains(target) || radPop.contains(target))
        ) {
          return;
        }
        closePops();
      },
      { passive: true, capture: true }
    );
    addEventListener(
      "wheel",
      function (e) {
        if (!genPop.contains(e.target)) closePops();
      },
      { passive: true }
    );
    addEventListener(
      "touchmove",
      function (e) {
        if (!genPop.contains(e.target)) closePops();
      },
      { passive: true }
    );
    addEventListener("blur", closePops);
    addEventListener("hashchange", closePops);

    /* ---- Artist pop-up ---- */

    var prof = document.createElement("dialog");
    var profCard = null;
    var profSeq = 0;
    var profCache = {};
    var profAt = {};
    var AVATAR =
      '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#cbd5dc"/><path d="M50 18c-9 0-16 6-16 19 0 9 6 14 16 14s16-5 16-14c0-13-7-19-16-19z" fill="#677686"/><path d="M20 100c4-17 17-28 30-28s26 11 30 28z" fill="#677686"/></svg>';
    var ICON_GLOBE =
      '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.800-9S9.500 5.500 12 3z"/></svg>';

    prof.className = "mx-prof";
    prof.setAttribute("aria-labelledby", "mxProfName");
    prof.innerHTML =
      '<button type="button" class="mx-prof-x" aria-label="' +
      TA("js.close", "Close") +
      '">×</button><div class="mx-prof-top"><div class="mx-prof-pic"></div><div class="mx-prof-main"><div class="mx-prof-namerow"><h2 id="mxProfName"></h2><button type="button" class="mx-share mx-prof-share" title="' +
      TA("js.mx.share", "Copy link to this artist") +
      '" aria-label="' +
      TA("js.mx.share", "Copy link to this artist") +
      '">' +
      ICON_LINK +
      '</button><a class="mx-web" target="_blank" rel="noopener noreferrer" data-p="Website" title="' +
      TA("js.mx.website", "Website") +
      '" hidden>' +
      ICON_GLOBE +
      '</a></div><div class="mx-menu mx-prof-links" role="group" aria-label="' +
      TA("js.mx.findon", "Find on") +
      '"></div><div class="mx-menu mx-prof-links mx-prof-socials" role="group" aria-label="' +
      TA("js.mx.social", "Social media") +
      '" hidden></div></div></div><div class="mx-genres"></div><div class="mx-prof-songs"></div>';

    var pBg = document.createElement("div");
    pBg.className = "mx-prof-bg";
    pBg.setAttribute("aria-hidden", "true");
    prof.insertBefore(pBg, prof.firstChild);
    document.body.appendChild(prof);

    // the heart is filled in and hidden or shown by account.js
    var pHeart = document.createElement("button");
    pHeart.type = "button";
    pHeart.className = "mx-fav";
    pHeart.hidden = true;
    pHeart.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5 4.2 12.9a5 5 0 0 1 7.1-7.1l.7.7.7-.7a5 5 0 0 1 7.1 7.1z"/></svg>';
    prof.querySelector(".mx-prof-x").after(pHeart);

    // to the profile that manages this artist
    var pUser = document.createElement("a");
    pUser.className = "mx-who";
    pUser.hidden = true;
    pUser.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4.2"/><path d="M4 20.5c.8-4.4 4-6.3 8-6.3s7.2 1.9 8 6.3z"/></svg>';
    pHeart.after(pUser);

    // phones: Copy link stands with these two, left of the heart
    var pCopy = prof.querySelector(".mx-prof-share");
    var narrow = matchMedia("(max-width: 640px)");
    function placeCopy() {
      if (narrow.matches) pUser.after(pCopy);
      else prof.querySelector("h2").after(pCopy);
    }
    placeCopy();
    narrow.addEventListener("change", placeCopy);

    var pEvents = document.createElement("div");
    pEvents.className = "mx-prof-songs mx-evs";
    prof.querySelector(".mx-prof-songs").after(pEvents);
    // warm up the events list so it's there when a card opens
    (window.requestIdleCallback || setTimeout)(function () {
      if (window.__artistEvents) window.__artistEvents("");
    });

    var pPic = prof.querySelector(".mx-prof-pic"),
      pName = prof.querySelector("h2"),
      pGen = prof.querySelector(".mx-genres"),
      pSongs = prof.querySelector(".mx-prof-songs:not(.mx-evs)"),
      pLinks = prof.querySelector(".mx-prof-links"),
      pSocials = prof.querySelector(".mx-prof-socials"),
      pShare = prof.querySelector(".mx-prof-share"),
      pWeb = prof.querySelector(".mx-web");

    function picBusy(on) {
      pPic.classList.toggle("mx-loading", !!on);
      pPic.setAttribute("aria-busy", on ? "true" : "false");
    }

    function profBg(url) {
      var bg = new Image();
      bg.alt = "";
      bg.referrerPolicy = "no-referrer";
      bg.decoding = "async";
      bg.draggable = false;
      bg.src = url;
      var shade = document.createElement("i");
      pBg.innerHTML = "";
      pBg.appendChild(bg);
      pBg.appendChild(shade);
      void pBg.offsetWidth;
      pBg.classList.add("on");
    }

    var ringUrl = "";
    var CPU = { willReadFrequently: true }; // these canvases are tiny, so the graphics card only slows them down
    var softCopy = null; // tiny blurred copy of the picture, shared by all the frames

    // Shrinking the picture blurs it for free. It's cropped like the background: cover, 1.6x.
    function soften(img, width, height) {
      var ratio = Math.max(width / img.naturalWidth, height / img.naturalHeight) * 1.6;
      var cropW = width / ratio;
      var cropH = height / ratio;
      var from = img;
      var box = [(img.naturalWidth - cropW) / 2, (img.naturalHeight - cropH) / 2, cropW, cropH];
      [128, 64, 28].forEach(function (size) {
        var step = document.createElement("canvas");
        step.width = size;
        step.height = Math.max(8, Math.round((size * height) / width));
        var ctx = step.getContext("2d", CPU);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(from, box[0], box[1], box[2], box[3], 0, 0, step.width, step.height);
        from = step;
        box = [0, 0, step.width, step.height];
      });

      // average each pixel with its neighbors a few times, to match the background's 26px blur
      var ctx = from.getContext("2d", CPU);
      var copy = document.createElement("canvas");
      copy.width = from.width;
      copy.height = from.height;
      for (var pass = 0; pass < 6; pass++) {
        var across = pass % 2 ? 0 : 1;
        copy.getContext("2d", CPU).drawImage(from, 0, 0);
        ctx.globalAlpha = 1 / 2;
        ctx.drawImage(copy, across, 1 - across);
        ctx.globalAlpha = 1 / 3;
        ctx.drawImage(copy, -across, across - 1);
      }

      // a little more color, as the background has
      ctx.globalAlpha = 1;
      if ("filter" in ctx) {
        copy.getContext("2d", CPU).drawImage(from, 0, 0);
        ctx.filter = "saturate(1.25)";
        ctx.drawImage(copy, 0, 0);
      }
      return from;
    }

    // the picture has to cover the whole scroll height of a long card, not just the visible part
    function sizeBg() {
      pBg.style.height = "";
      if (prof.open && prof.scrollHeight > prof.clientHeight + 1) {
        pBg.style.height = prof.scrollHeight + "px";
      }
    }

    // same trick as the spotlight card: picture, name and tags each get their own copy
    function paintRings() {
      sizeBg();
      var on = !!ringUrl && prof.open;
      prof.classList.toggle("mx-ringed", on);
      if (!on) {
        softCopy = null;
        [].forEach.call(prof.querySelectorAll(".mx-ringl"), function (el) {
          el.remove();
        });
        return;
      }

      var profBox = prof.getBoundingClientRect(),
        width = prof.clientWidth,
        height = prof.scrollHeight,
        scrolledBy = prof.scrollTop;
      var picture = pPic.querySelector(":scope > img");
      if (!picture) return;
      if (!softCopy) softCopy = soften(picture, width, height);
      var scaleX = softCopy.width / width;
      var scaleY = softCopy.height / height;

      // Measure, then add, then draw. Mixing them makes the browser lay out the page every time.
      [pPic, prof.querySelector(".mx-prof-namerow")]
        .concat([].slice.call(pGen.children))
        .concat([].slice.call(prof.querySelectorAll(".mx-ev, .mx-ev-more")))
        .filter(Boolean)
        .map(function (host) {
          return { host: host, box: host.getBoundingClientRect() };
        })
        .map(function (frame) {
          var host = frame.host;
          var layer = host.querySelector(":scope > .mx-ringl");
          if (!layer) {
            layer = document.createElement("i");
            layer.className = "mx-ringl";
            layer.setAttribute("aria-hidden", "true");
            layer.appendChild(document.createElement("canvas"));
            host.insertBefore(layer, host.firstChild);
          }
          return { box: frame.box, part: layer.firstChild };
        })
        .forEach(function (frame) {
          // the piece of the background right behind this frame
          var box = frame.box;
          var part = frame.part;
          part.width = Math.max(1, Math.ceil(box.width / 4));
          part.height = Math.max(1, Math.ceil(box.height / 4));
          part
            .getContext("2d", CPU)
            .drawImage(
              softCopy,
              (box.left - profBox.left - prof.clientLeft) * scaleX,
              (box.top - profBox.top - prof.clientTop + scrolledBy) * scaleY,
              box.width * scaleX,
              box.height * scaleY,
              0,
              0,
              part.width,
              part.height
            );
        });
    }

    var picTok = 0;

    function showPic(img, url) {
      pPic.innerHTML = "";
      pPic.appendChild(img);
      picBusy(false);
      profBg(url);
      ringUrl = url;
      softCopy = null;
      paintRings();
    }

    function profPic(url, ready) {
      var token = ++picTok;
      pPic.innerHTML = AVATAR;
      pBg.classList.remove("on");
      pBg.innerHTML = "";
      ringUrl = "";
      paintRings();
      if (!url) {
        picBusy(false);
        return;
      }
      if (ready) {
        showPic(ready, url);
        return;
      }
      picBusy(true);
      picture(url).then(function (img) {
        if (token !== picTok) return;
        if (img) showPic(img, url);
        else picBusy(false);
      });
    }

    /* ---- Song rows: scrolling long titles, slanted edges ---- */

    // a title that doesn't fit slides on hover, by exactly the part that's cut off
    function measureSong(song) {
      var box = song.querySelector(".mx-song-t");
      var inner = box && box.firstChild;
      if (!inner) return;
      var over = Math.ceil(inner.scrollWidth - box.clientWidth);
      if (over > 1) {
        song.style.setProperty("--mx-shift", "-" + over + "px");
        song.style.setProperty("--mx-dur", Math.max(1.4, over / 55).toFixed(2) + "s");
        song.classList.add("mx-over");
      } else {
        song.style.removeProperty("--mx-shift");
        song.classList.remove("mx-over");
      }
    }

    // the points of a CSS polygon(), split on the commas that aren't inside calc()
    function polyPts(str) {
      var match = /polygon\((.*)\)\s*$/.exec(str || "");
      var out = [];
      var depth = 0;
      var cur = "";
      if (!match) return out;

      for (var i = 0; i < match[1].length; i++) {
        var ch = match[1][i];
        if (ch === "(") depth++;
        else if (ch === ")") depth--;
        if (ch === "," && !depth) {
          out.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      out.push(cur.trim());
      return out;
    }

    // works out a simple px / % calc(), only digits and operators ever get evaluated
    function polyVal(expr, full) {
      var sum = expr
        .replace(/calc/g, "")
        .replace(/(-?[\d.]+)%/g, function (_, n) {
          return "(" + n + "*" + full + "/100)";
        })
        .replace(/px/g, "");
      return /^[\d.\s+\-*\/()]+$/.test(sum) ? Function("return " + sum)() : 0;
    }

    function polyPair(pt, W, H) {
      var parts = [];
      var depth = 0;
      var cur = "";
      for (var i = 0; i < pt.length; i++) {
        var ch = pt[i];
        if (ch === "(") depth++;
        else if (ch === ")") depth--;
        if (ch === " " && !depth) {
          if (cur) parts.push(cur);
          cur = "";
        } else {
          cur += ch;
        }
      }
      if (cur) parts.push(cur);
      return [polyVal(parts[0] || "0", W), polyVal(parts[1] || "0", H)];
    }

    // tells the CSS the angle of each slanted top edge
    function setSlants() {
      if (!prof.open) return;
      [].forEach.call(
        prof.querySelectorAll(".mx-prof-links a, .mx-prof-song, .mx-prof-namerow"),
        function (el) {
          var W = el.offsetWidth;
          var H = el.offsetHeight;
          var style = getComputedStyle(el);
          var pts = polyPts(
            style.getPropertyValue("--q").trim() || style.getPropertyValue("--pf-q").trim()
          );
          if (!W || !H || pts.length < 2) return;
          var from = polyPair(pts[0], W, H);
          var to = polyPair(pts[1], W, H);
          el.style.setProperty(
            "--slant",
            ((Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI).toFixed(2) + "deg"
          );
        }
      );
    }

    function measureSongs() {
      [].forEach.call(pSongs.querySelectorAll(".mx-prof-song"), measureSong);
      setSlants();
    }

    pSongs.addEventListener("mouseover", function (e) {
      var song = e.target.closest && e.target.closest(".mx-prof-song");
      if (song && !song.contains(e.relatedTarget)) measureSong(song);
    });
    pSongs.addEventListener("focusin", function (e) {
      var song = e.target.closest && e.target.closest(".mx-prof-song");
      if (song) measureSong(song);
    });

    /* ---- Song links ---- */

    var SONG_HOSTS = {
      YouTube: /(^|\.)(youtube\.com|youtu\.be)$/i,
      Bandcamp: /(^|\.)bandcamp\.com$/i,
      SoundCloud: /(^|\.)soundcloud\.com$/i,
      "Apple Music": /^music\.apple\.com$/i,
      Tidal: /(^|\.)tidal\.com$/i,
      Mixcloud: /(^|\.)mixcloud\.com$/i,
    };
    var SONG_LOGOS = {
      Spotify: "assets/icons/logo-spotify.png",
      YouTube: "assets/icons/logo-ytmusic.png",
      Bandcamp: "assets/icons/logo-bandcamp.png",
      SoundCloud: "assets/icons/logo-soundcloud.png",
      Tidal: "assets/icons/logo-tidal.png",
      "Apple Music": "assets/icons/logo-apple-music.png",
    };

    // YouTube links open in YouTube Music
    function ytmUrl(href) {
      try {
        var url = new URL(href);
        var host = url.hostname.replace(/^(www|m)\./i, "").toLowerCase();
        var id = "";
        var match;
        var list = url.searchParams.get("list");
        if (host === "youtu.be") {
          id = url.pathname.split("/")[1] || "";
        } else if (host === "youtube.com") {
          if (url.pathname === "/watch") {
            id = url.searchParams.get("v") || "";
          } else if ((match = url.pathname.match(/^\/(?:shorts|live)\/([\w-]{6,})/))) {
            id = match[1];
          } else if (url.pathname === "/playlist" && list) {
            return "https://music.youtube.com/playlist?list=" + encodeURIComponent(list);
          } else if ((match = url.pathname.match(/^\/channel\/(UC[\w-]{10,})/))) {
            return "https://music.youtube.com/channel/" + match[1];
          }
        }
        return id
          ? "https://music.youtube.com/watch?v=" +
              encodeURIComponent(id) +
              (list ? "&list=" + encodeURIComponent(list) : "")
          : href;
      } catch (_) {
        return href;
      }
    }

    // "Album - " or "Playlist - " in front of the title, nothing for a single track
    function songKind(song, href) {
      if (song.t === "album") return "Album - ";
      if (song.t === "playlist") return "Playlist - ";
      try {
        var url = new URL(href);
        var host = url.hostname.replace(/^(www|m|music|listen)\./i, "").toLowerCase();
        var path = url.pathname;
        var list = url.searchParams.get("list") || "";

        if (host === "youtube.com") {
          // OLAK5uy lists and MPRE pages are albums
          if (path === "/playlist") return /^OLAK5uy/.test(list) ? "Album - " : "Playlist - ";
          if (/^\/browse\/MPRE/.test(path)) return "Album - ";
          return /^OLAK5uy/.test(list) && path === "/watch" ? "Album - " : "";
        }
        if (host === "bandcamp.com" || /\.bandcamp\.com$/.test(host)) {
          return /^\/album\//.test(path) ? "Album - " : "";
        }
        if (host === "soundcloud.com") return /\/sets\//.test(path) ? "Playlist - " : "";
        if (host === "apple.com") {
          // ?i= points at one track of the album
          if (/^\/(?:[a-z]{2}\/)?album\//.test(path)) {
            return url.searchParams.get("i") ? "" : "Album - ";
          }
          return /^\/(?:[a-z]{2}\/)?playlist\//.test(path) ? "Playlist - " : "";
        }
        if (host === "tidal.com") {
          if (/^\/(?:browse\/)?album\/\d+\/?$/.test(path)) return "Album - ";
          return /^\/(?:browse\/)?playlist\//.test(path) ? "Playlist - " : "";
        }
      } catch (_) {}
      return "";
    }

    // [platform, link], or null when the link isn't on that platform's own site
    function songHref(song) {
      if (/^[A-Za-z0-9]{22}$/.test(song.id || "")) {
        var type = song.t === "album" || song.t === "playlist" ? song.t : "track";
        return ["Spotify", "https://open.spotify.com/" + type + "/" + song.id];
      }
      try {
        var url = new URL(song.u);
        if (
          url.protocol === "https:" &&
          !url.username &&
          SONG_HOSTS[song.p] &&
          SONG_HOSTS[song.p].test(url.hostname)
        ) {
          return [song.p, song.p === "YouTube" ? ytmUrl(url.href) : url.href];
        }
      } catch (_) {}
      return null;
    }

    /* ---- Pop-up contents: events and songs ---- */

    function profEvents(card, list) {
      pEvents.innerHTML = "";
      if (list && list.length) {
        var title = document.createElement("h3");
        title.textContent = "Upcoming events";
        pEvents.appendChild(title);

        function add(ev) {
          var row = ev.row(pEvents);
          row.addEventListener("click", function (e) {
            if (
              e.button ||
              e.metaKey ||
              e.ctrlKey ||
              e.shiftKey ||
              e.altKey ||
              location.protocol === "file:"
            ) {
              return;
            }
            e.preventDefault();

            // Closing goes one step back in the history (router.js), so open the event after
            // that or it would be undone too
            if (history.state && history.state.layer) {
              addEventListener(
                "popstate",
                function () {
                  setTimeout(ev.go);
                },
                { once: true }
              );
            } else {
              prof.addEventListener(
                "close",
                function () {
                  setTimeout(ev.go);
                },
                { once: true }
              );
            }
            prof.close();
          });
          return row;
        }

        // show three and a "Show all" button, unless there are only four
        var first = list.length > 4 ? 3 : 4;
        list.slice(0, first).forEach(add);
        if (list.length > first) {
          var more = document.createElement("button");
          more.type = "button";
          more.className = "mx-ev-more";
          more.textContent = "Show all " + list.length;
          more.addEventListener("click", function () {
            more.remove();
            list.slice(first).map(add)[0].focus({ preventScroll: true });
            paintRings();
          });
          pEvents.appendChild(more);
        }
        paintRings();
      }
    }

    function songsShell() {
      pSongs.setAttribute("aria-busy", "true");
      pSongs.innerHTML =
        '<h3 class="mx-prof-sk-h" aria-hidden="true"></h3>' +
        '<i class="mx-prof-sk" aria-hidden="true"></i>'.repeat(2);
    }

    function profSongs(info) {
      pSongs.removeAttribute("aria-busy");
      pSongs.innerHTML = "";
      if (!info || !info.songs || !info.songs.length) return;

      var title = document.createElement("h3");
      title.textContent = info.songs.every(function (song) {
        return song.t === "album";
      })
        ? T("js.mx.releases", "Latest releases")
        : T("js.mx.songs", "Top Songs");
      pSongs.appendChild(title);

      info.songs.slice(0, 6).forEach(function (song) {
        var link = songHref(song);
        if (!link) return;
        var a = document.createElement("a");
        var box = document.createElement("span");
        var text = document.createElement("span");
        var plat = document.createElement("small");
        a.className = "mx-prof-song";
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.setAttribute("data-p", link[0]);
        a.setAttribute("data-artist", focusParam || "");
        a.href = link[1];
        if (
          (song.t === "playlist" || song.t === "album") &&
          /^[A-Za-z0-9]{22}$/.test(song.id || "")
        ) {
          a.setAttribute("data-pl", song.id);
          a.setAttribute("data-plt", song.t);
          a.setAttribute("data-pln", song.n);
        }
        a.setAttribute(
          "aria-label",
          T("js.mx.open.spotify", "Open {name} on Spotify", { name: song.n }).replace(
            "Spotify",
            link[0]
          )
        );

        var kind = songKind(song, song.u || link[1]);
        a.title = kind + song.n;
        box.className = "mx-song-t";
        text.textContent = kind + song.n;
        box.appendChild(text);

        if (SONG_LOGOS[link[0]]) {
          var logo = new Image();
          logo.src = themed(SONG_LOGOS[link[0]]);
          logo.alt = "";
          logo.width = 24;
          logo.height = 24;
          logo.draggable = false;
          logo.onerror = function () {
            plat.className = "mx-song-plat";
            plat.textContent = link[0];
          };
          plat.appendChild(logo);
        } else {
          plat.className = "mx-song-plat";
          plat.textContent = link[0];
        }
        a.appendChild(box);
        a.appendChild(plat);
        pSongs.appendChild(a);
      });
      measureSongs();
    }

    /* ---- Track list of a playlist or album ---- */

    var plBox = null;
    var plTap = 0;
    var plFor = null;
    var plSeq = 0;
    var plCache = {};
    var ARROW =
      '<svg class="rmenu-arrow" viewBox="96 96 1008 1008" aria-hidden="true"><path d="M120 480H648V288c0-20 23-31 39-19L1095 581c12 10 12 28 0 38L687 931c-16 12-39 1-39-19V720H120c-13 0-24-11-24-24V504c0-13 11-24 24-24Z" transform="rotate(-45 600 600)" style="fill:currentColor;stroke:none"/></svg>';

    function plItem(url, label, note) {
      var a = document.createElement("a");
      var text = document.createElement("span");
      a.className = "rmenu-item";
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.setAttribute("data-artist", focusParam);
      a.setAttribute("data-p", "Spotify");
      a.setAttribute("role", "menuitem");
      text.className = "rmenu-label";
      text.textContent = label;
      a.appendChild(text);
      if (note) {
        var small = document.createElement("span");
        small.className = "rmenu-note";
        small.textContent = note;
        a.appendChild(small);
      }
      a.insertAdjacentHTML("beforeend", ARROW);
      return a;
    }

    // the artist's picture behind the list
    function plTheme(box) {
      var bg = document.createElement("div");
      var img = new Image();
      var shade = document.createElement("i");
      bg.className = "mx-prof-bg mx-pl-bg";
      bg.setAttribute("aria-hidden", "true");
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.decoding = "async";
      img.draggable = false;
      img.src = ringUrl;
      bg.appendChild(img);
      bg.appendChild(shade);
      box.appendChild(bg);
      box.classList.add("mx-themed");
      void bg.offsetWidth;
      bg.classList.add("on");
    }

    // Under the song, or above it when there's more room there. Centred on phones.
    function plPlace() {
      if (!plBox || !plFor) return;
      var at = plFor.getBoundingClientRect();
      var list = plBox.firstChild;
      if (!at.width) return plClose();

      var vw = document.documentElement.clientWidth;
      var vh = window.innerHeight;
      var mob = vw <= 640;
      var width = mob ? Math.min(vw - 32, 420) : Math.min(Math.max(at.width, 308), vw - 16);
      plBox.classList.toggle("mob", mob);
      plBox.style.width = width + "px";
      plBox.style.left = mob
        ? (vw - width) / 2 + "px"
        : Math.max(8, Math.min(at.left + (at.width - width) / 2, vw - width - 8)) + "px";
      list.style.maxHeight = "none";

      var below = vh - at.bottom - 16;
      var above = at.top - 16;
      var up = false;

      // stop halfway the fourth row, so it's clear the list scrolls
      var rows = list.querySelectorAll(".rmenu-item, .mx-pl-sk");
      var cap = Infinity;
      if (rows.length > 4) {
        cap =
          rows[3].getBoundingClientRect().top -
          list.getBoundingClientRect().top +
          list.scrollTop +
          rows[3].offsetHeight / 2;
      }
      if (isFinite(cap)) list.style.maxHeight = cap + "px";

      up = !mob && plBox.offsetHeight > below - 16 && above > below;
      list.style.maxHeight =
        Math.min(cap, mob ? vh - 64 : Math.max(96, up ? above : below) - 16) + "px";
      plBox.classList.toggle("up", up);

      if (mob) plBox.style.top = Math.max(16, (vh - plBox.offsetHeight) / 2) + "px";
      else plBox.style.top = up ? "auto" : at.bottom + 8 + "px";
      // when it opens upwards, pin the bottom edge: the height can still change
      plBox.style.bottom = up ? vh - at.top + 8 + "px" : "auto";
    }

    function plClose(refocus) {
      if (!plBox) return;
      var opener = plFor;
      plBox.remove();
      plBox = null;
      plFor = null;
      plSeq++;
      if (opener) {
        opener.removeAttribute("aria-expanded");
        opener.removeAttribute("aria-controls");
        if (refocus) opener.focus({ preventScroll: true });
      }
    }

    function plRows(data, id, type) {
      var list = plBox.firstChild;
      list.removeAttribute("aria-busy");
      list.innerHTML = "";

      var tracks = data && Array.isArray(data.tracks) ? data.tracks : [];
      if (!tracks.length) {
        var msg = document.createElement("p");
        msg.className = "mx-pl-msg";
        msg.textContent = T(
          "js.mx.pl.fail",
          type === "album" ? "Couldn't load this album." : "Couldn't load this playlist."
        );
        list.appendChild(msg);
      }

      list.appendChild(
        plItem(
          "https://open.spotify.com/" + type + "/" + id,
          T("js.mx.pl.open", "Open on Spotify"),
          ""
        )
      );
      tracks.forEach(function (track) {
        if (/^[A-Za-z0-9]{22}$/.test(track.id || "")) {
          list.appendChild(plItem("https://open.spotify.com/track/" + track.id, track.n, track.by));
        }
      });
      plPlace();
    }

    // opens the list under a song; a second click on the same song just closes it
    function openPlaylist(id, name, from, focusFirst, type) {
      var same = plFor === from;
      plClose();
      if (same) return;
      type = type === "album" ? "album" : "playlist";

      var seq = ++plSeq;
      var box = document.createElement("div");
      var list = document.createElement("div");
      box.className = "rmenu rmenu-pl";
      box.id = "mxPlMenu";
      box.setAttribute("role", "menu");
      box.setAttribute("aria-label", name || "");
      list.className = "rmenu-list";
      list.setAttribute("aria-busy", "true");
      for (var i = 0; i < 5; i++) {
        var bone = document.createElement("i");
        bone.className = "mx-pl-sk";
        bone.setAttribute("aria-hidden", "true");
        list.appendChild(bone);
      }
      box.appendChild(list);

      // Has to be inside the dialog (everything outside is inert), and a popover so the card
      // can't clip it
      prof.appendChild(box);
      try {
        box.setAttribute("popover", "manual");
        box.showPopover();
      } catch (_) {
        box.removeAttribute("popover");
      }

      if (ringUrl) plTheme(box);
      plBox = box;
      plFor = from;

      // make some room below the song if neither side has enough
      var room = window.innerHeight - from.getBoundingClientRect().bottom - 16;
      if (
        room < 260 &&
        from.getBoundingClientRect().top - 16 <= room &&
        document.documentElement.clientWidth > 640
      ) {
        prof.scrollTop += 260 - room;
      }
      from.setAttribute("aria-expanded", "true");
      from.setAttribute("aria-controls", "mxPlMenu");
      plPlace();

      var done = function (data) {
        if (data && Array.isArray(data.tracks) && data.tracks.length) plCache[type + id] = data;
        if (seq !== plSeq || !plBox) return;
        plRows(data, id, type);
        if (focusFirst) {
          var first = plBox.querySelector("a");
          if (first) first.focus({ preventScroll: true });
        }
      };

      if (plCache[type + id]) {
        done(plCache[type + id]);
      } else if (location.protocol === "file:" || !window.fetch) {
        done(null);
      } else {
        fetch("/api/playlist?id=" + id + (type === "album" ? "&type=album" : ""))
          .then(function (res) {
            return res.ok ? res.json() : null;
          })
          .catch(function () {
            return null;
          })
          .then(done);
      }
    }

    pSongs.addEventListener("click", function (e) {
      var link = e.target.closest && e.target.closest(".mx-prof-song[data-pl]");
      if (
        !link ||
        e.defaultPrevented ||
        e.button ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.altKey
      )
        return;
      e.preventDefault();
      openPlaylist(
        link.getAttribute("data-pl"),
        link.getAttribute("data-pln"),
        link,
        e.detail === 0,
        link.getAttribute("data-plt")
      );
    });

    document.addEventListener(
      "pointerdown",
      function (e) {
        if (!plBox) return;
        var rect = plBox.getBoundingClientRect();
        var onBackdrop =
          e.target === plBox &&
          (e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom);
        if (onBackdrop || (!plBox.contains(e.target) && !(plFor && plFor.contains(e.target)))) {
          // on touch, the tap that closes the list must not also press what is under it
          if (e.pointerType === "touch" || plBox.classList.contains("mob"))
            plTap = performance.now();
          plClose();
        }
      },
      true
    );

    document.addEventListener(
      "click",
      function (e) {
        if (plTap && performance.now() - plTap < 700) {
          e.preventDefault();
          e.stopPropagation();
        }
        plTap = 0;
      },
      true
    );

    document.addEventListener(
      "keydown",
      function (e) {
        if (!plBox) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          plClose(true);
          return;
        }
        if (e.key === "Tab") {
          plClose();
          return;
        }
        var links = [].slice.call(plBox.querySelectorAll("a"));
        var at = links.indexOf(document.activeElement);
        if (at < 0 && document.activeElement !== plFor) return;
        var to =
          e.key === "ArrowDown"
            ? at + 1
            : e.key === "ArrowUp"
              ? (at < 0 ? links.length : at) - 1
              : e.key === "Home"
                ? 0
                : e.key === "End"
                  ? links.length - 1
                  : null;
        if (to === null || !links.length) return;
        e.preventDefault();
        links[(to + links.length) % links.length].focus();
      },
      true
    );

    prof.addEventListener("scroll", plPlace);
    addEventListener("resize", plPlace);
    addEventListener("hashchange", function () {
      plClose();
    });
    prof.addEventListener("close", function () {
      plClose();
    });

    /* ---- Artist pop-up ---- */

    // the artist's info if it was loaded in the last minute
    function knownProfile(card) {
      var key = card._n.toLowerCase();
      return Date.now() - (profAt[key] || 0) < 60000 ? { data: profCache[key] } : null;
    }

    function loadProfile(card) {
      var key = card._n.toLowerCase();
      if (location.protocol === "file:" || !window.fetch) return Promise.resolve(null);
      var url = "/api/artist?name=" + encodeURIComponent(card._n);
      var known = knownProfile(card);
      if (known) return Promise.resolve(known.data);
      if (profWait[key]) return profWait[key];

      profWait[key] = fetch(url, { cache: "no-cache" })
        .then(function (res) {
          return res.ok ? res.json() : null;
        })
        .then(
          function (data) {
            if (data && !data.img && !data.pic && !data.by && !(data.songs && data.songs.length))
              data = null;
            if (data && data.sp && data.sp !== card._sp)
              data = { sp: data.sp, img: "", pic: data.pic, songs: data.songs, by: data.by };
            profCache[key] = data;
            profAt[key] = Date.now();
            delete profWait[key];
            return data;
          },
          function () {
            delete profWait[key];
            return null;
          }
        );
      return profWait[key];
    }

    var profWait = {};

    // decoded pictures of the last few artists; null if one can't be loaded
    var pictures = [];
    function findPicture(url) {
      return pictures.filter(function (entry) {
        return entry.url === url;
      })[0];
    }

    function loadedPicture(url) {
      var entry = findPicture(url);
      return entry && entry.img;
    }

    function picture(url) {
      var known = findPicture(url);
      if (known) return known.ready;

      var img = new Image();
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.src = url;
      var loaded = img.decode
        ? img.decode()
        : new Promise(function (resolve, reject) {
            img.onload = resolve;
            img.onerror = reject;
          });
      var ready = loaded.then(
        function () {
          entry.img = img;
          return img;
        },
        function () {
          pictures = pictures.filter(function (entry) {
            return entry.url !== url;
          });
          return null;
        }
      );
      var entry = { url: url, ready: ready };
      pictures.push(entry);
      if (pictures.length > 12) pictures.shift();
      return ready;
    }

    // changes what's in the card; if that changes its height, it glides to the new size
    var still = matchMedia("(prefers-reduced-motion: reduce)");
    function refill(change) {
      var before = prof.offsetHeight;
      change();
      var after = prof.offsetHeight;
      if (still.matches || !prof.animate || Math.abs(after - before) < 3) return;
      prof.animate(
        [
          { height: before + "px", overflow: "hidden" },
          { height: after + "px", overflow: "hidden" },
        ],
        { duration: 240, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" }
      );
    }

    function openProfile(artist) {
      if (!/(?:^|\/)artist\/[^\/]+\/?$/i.test(location.pathname))
        window.__mxHome = location.pathname;
      if (!artist) return;
      var seq = ++profSeq;
      profCard = artist;
      focusParam = artist._n;
      cards.forEach(function (other) {
        other.classList.remove("mx-focus");
      });
      artist.classList.add("mx-focus");
      pName.textContent = artist._n;
      pHeart.dataset.for = artist._n;
      if (window.__heart) window.__heart(artist._n, pHeart);
      pUser.hidden = true;
      pGen.innerHTML = "";
      artist._g.forEach(function (genre) {
        var tag = document.createElement("span");
        tag.textContent = genre;
        pGen.appendChild(tag);
      });
      pGen.hidden = !artist._g.length;

      fillMenu(artist, pLinks);

      pSocials.innerHTML = "";
      [
        ["Bluesky", themed("assets/icons/social-bluesky.png")],
        ["Twitter", themed("assets/icons/social-twitter.png")],
        ["Instagram", themed("assets/icons/social-instagram.png")],
      ].forEach(function (social) {
        if (!artist._s[social[0]] || artist._h.indexOf(social[0]) > -1) return;
        var link = document.createElement("a");
        var icon = new Image();
        link.href = artist._s[social[0]];
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.setAttribute("data-s", social[0]);
        link.setAttribute(
          "aria-label",
          T("js.mx.social.link", "{name} on {platform}", { name: artist._n, platform: social[0] })
        );
        icon.src = social[1];
        icon.alt = "";
        icon.width = 18;
        icon.height = 16;
        icon.draggable = false;
        link.appendChild(icon);
        link.appendChild(document.createTextNode(social[0] === "Instagram" ? "Insta" : social[0]));
        pLinks.appendChild(link);
      });

      if (artist._w && artist._h.indexOf("Website") < 0) {
        pWeb.href = artist._w;
        pWeb.setAttribute("data-artist", artist._n);
        pWeb.setAttribute(
          "aria-label",
          T("js.mx.web.aria", "{name}'s website", { name: artist._n })
        );
        pWeb.hidden = false;
      } else {
        pWeb.removeAttribute("href");
        pWeb.hidden = true;
      }
      pSocials.hidden = true;
      pLinks.hidden = !pLinks.children.length;
      pShare.setAttribute(
        "aria-label",
        T("js.mx.share.aria", "Copy link to {name}", { name: artist._n })
      );

      prof.classList.remove("mx-ready");
      profPic("");
      profSongs(null);
      profEvents(artist, null);

      function current() {
        return seq === profSeq && profCard === artist;
      }

      function show() {
        if (prof.open) return;
        prof.showModal();
        prof.setAttribute("tabindex", "-1");
        prof.focus({ preventScroll: true });
        setSlants();
        prof.scrollTop = 0;
        sizeBg();
        syncUrl();
      }

      // opens right in the click; whatever is already here goes in first
      var online = location.protocol !== "file:" && !!window.fetch;
      var known = knownProfile(artist);
      var painted = false;

      function fill(data) {
        var url = data && (data.pic || data.img);
        if (data && data.by) {
          pUser.href = "/profile/" + data.by;
          pUser.title = "@" + data.by;
          pUser.setAttribute("aria-label", "Profile of @" + data.by);
          pUser.hidden = false;
        }
        profSongs(data);
        if (url) profPic(url, loadedPicture(url));
        else picBusy(false);
      }

      // a change before the card is on screen needs no glide
      function update(change) {
        if (painted) refill(change);
        else change();
      }

      if (known) {
        prof.classList.add("mx-ready");
        fill(known.data);
      } else if (online) {
        songsShell();
        picBusy(true);
      }
      show();

      // the card is still fading in, so let it appear before drawing the frames
      requestAnimationFrame(function () {
        painted = true;
        setTimeout(function () {
          if (!known || !current() || !prof.open) return;
          measureSongs();
          paintRings();
        });
      });

      if (!known) {
        var filled = false;
        var finish = function (data) {
          if (filled || !current() || !prof.open) return;
          filled = true;
          update(function () {
            fill(data);
          });
        };
        loadProfile(artist).then(finish);
        setTimeout(finish, 10000);
      }

      if (window.__artistEvents) {
        window.__artistEvents(artist._n).then(
          function (list) {
            if (!list.length || !current() || !prof.open) return;
            update(function () {
              profEvents(artist, list);
            });
          },
          function () {}
        );
      }
    }

    /* ---- Tilted bar buttons ---- */

    var tiltEls = [].slice.call(
      document.querySelectorAll("#mxBar .mx-fbtn, #mxBar .mx-count, #mxBar .mx-submit")
    );

    function setTilt(el) {
      var w = el.offsetWidth;
      var h = el.offsetHeight;
      var points = /polygon\(\s*([\d.]+)%?\s+([\d.]+)%?\s*,\s*([\d.]+)%?\s+([\d.]+)%?/.exec(
        getComputedStyle(el).getPropertyValue("--q")
      );
      if (!w || !h || !points) return;
      var angle =
        (Math.atan2(((points[4] - points[2]) / 100) * h, ((points[3] - points[1]) / 100) * w) *
          180) /
        Math.PI;
      el.style.setProperty("--tilt", angle.toFixed(2) + "deg");
    }

    if (window.ResizeObserver) {
      var tiltWatcher = new ResizeObserver(function (entries) {
        entries.forEach(function (entry) {
          setTilt(entry.target);
        });
      });
      tiltEls.forEach(function (el) {
        tiltWatcher.observe(el);
      });
    }
    tiltEls.forEach(setTilt);

    /* ---- Random artist ---- */

    var rand = $("mxRand");
    if (rand) {
      rand.addEventListener("click", function () {
        var pool = cards.filter(function (card) {
          return !card.hidden && card !== profCard;
        });
        // nobody else matches the filters: pick from everyone
        if (!pool.length) {
          pool = cards.filter(function (card) {
            return card !== profCard;
          });
        }
        if (!pool.length) return;
        closePops();
        openProfile(pool[Math.floor(Math.random() * pool.length)]);
      });
    }

    prof.addEventListener("close", function () {
      if (prof.open) return;
      ringUrl = "";
      paintRings();
      profCard = null;
      profSeq++;
      focusParam = "";
      closePops();
      cards.forEach(function (card) {
        card.classList.remove("mx-focus");
      });
      syncUrl();
      quiet = false;
    });

    prof.addEventListener("click", function (e) {
      var rect = prof.getBoundingClientRect();
      var outside =
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom;
      if ((e.target === prof && outside) || e.target.closest(".mx-prof-x")) {
        prof.close();
        return;
      }
      var shareBtn = e.target.closest(".mx-prof-share");
      if (shareBtn && profCard) {
        copyLink(
          artistUrl(profCard._n),
          shareBtn,
          T("js.mx.copied", "Link to {name} copied", { name: profCard._n })
        );
      }
    });
    addEventListener("hashchange", function () {
      if (prof.open && !onMusic()) prof.close();
    });
    addEventListener("resize", function () {
      if (prof.open) {
        measureSongs();
        paintRings();
      }
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        if (prof.open) measureSongs();
      });
    }

    /* ---- Genre tags on the cards ---- */

    var epoch = 0;
    // Fits the genre tags on one line and puts the rest behind a "+N" button.
    // All cards are measured first and changed after, to save on layouts.
    function fitCards(list) {
      list.forEach(build);
      // content-visibility skips far-off cards; bring them back in one go, not one layout each
      var skipped = list.filter(function (card) {
        return (
          card.checkVisibility &&
          !card.firstElementChild.checkVisibility({ contentVisibilityAuto: true })
        );
      });
      skipped.forEach(function (card) {
        card.style.contentVisibility = "visible";
      });

      var info = list.map(function (card) {
        var box = card.querySelector(".mx-genres");
        var old = box.querySelector(".mx-more");
        if (old) old.remove();
        var tags = [].slice.call(box.children).filter(function (el) {
          return el.tagName === "SPAN";
        });
        tags.forEach(function (tag) {
          tag.hidden = false;
        });
        return { box: box, tags: tags };
      });
      var todo = [];
      // over = tags past the first line, w = tag widths, k = how many to show

      info.forEach(function (item) {
        if (item.tags.length < 2) return;
        item.top = item.tags[0].offsetTop;
        item.over = item.tags.filter(function (tag) {
          return tag.offsetTop > item.top + 2;
        }).length;
        if (item.over) {
          item.w = item.tags.map(function (tag) {
            return tag.offsetWidth;
          });
          item.max = item.box.clientWidth;
          todo.push(item);
        }
      });

      // rule out counts that clearly can't fit by width, so there are fewer layouts to try
      function skip(item, btnW) {
        var sum = 0;
        for (var j = 0; j < item.k; j++) sum += item.w[j];
        while (item.k > 1 && sum + btnW - 6 > item.max) sum -= item.w[--item.k];
      }
      todo.forEach(function (item) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "mx-more";
        item.box.appendChild(btn);
        item.btn = btn;
        item.k = item.tags.length - item.over;
        skip(item, 24);
      });

      while (todo.length) {
        todo.forEach(function (item) {
          for (var j = 0; j < item.tags.length; j++) item.tags[j].hidden = j >= item.k;
          item.btn.textContent = "+" + (item.tags.length - item.k);
          item.btn.setAttribute(
            "aria-label",
            T("js.mx.showmore", "Show {n} more genres", { n: item.tags.length - item.k })
          );
        });
        todo = todo.filter(function (item) {
          if (item.k <= 1 || item.btn.offsetTop <= item.top + 2) return false;
          item.k--;
          skip(item, item.btn.offsetWidth);
          return true;
        });
      }

      skipped.forEach(function (card) {
        card.style.contentVisibility = "";
      });
    }

    function fitCard(card) {
      fitCards([card]);
    }

    var io =
      "IntersectionObserver" in window &&
      new IntersectionObserver(
        function (entries) {
          var fitKey = grid.clientWidth + ":" + epoch;
          var list = entries
            .filter(function (entry) {
              var card = entry.target;
              return entry.isIntersecting && !card.hidden && card._fw !== fitKey;
            })
            .map(function (entry) {
              return entry.target;
            });
          if (!list.length) return;
          fitCards(list);
          list.forEach(function (card) {
            card._fw = fitKey;
            io.unobserve(card);
          });
        },
        { rootMargin: "700px 0px" }
      );

    function fitAll() {
      if (!grid.clientWidth) return;
      var fitKey = grid.clientWidth + ":" + epoch;
      if (io) {
        io.disconnect();
        cards.forEach(function (card) {
          if (!card.hidden && card._fw !== fitKey) io.observe(card);
        });
        return;
      }
      var list = cards.filter(function (card) {
        return !card.hidden && card._fw !== fitKey;
      });
      fitCards(list);
      list.forEach(function (card) {
        card._fw = fitKey;
      });
    }

    var resizeTimer;
    addEventListener("resize", function () {
      closePops();
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(fitAll, 120);
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        epoch++;
        fitAll();
      });
    }

    new MutationObserver(function () {
      if (root.classList.contains("on")) {
        fitAll();
        stuck();
        setTimeout(fitAll, 450);
      }
    }).observe(root, { attributes: true, attributeFilter: ["class"] });

    /* ---- Filter buttons ---- */

    Object.keys(tg).forEach(function (genre) {
      if (tg[genre] < MINGEN) delete tg[genre];
    });

    function addPills(box, tally, cls) {
      Object.keys(tally)
        .sort(function (a, b) {
          return tally[b] - tally[a] || a.localeCompare(b);
        })
        .forEach(function (name) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "mx-gp " + cls;
          btn.setAttribute("aria-pressed", "false");
          btn.dataset.n = name;
          btn.dataset.k = cls;
          btn.innerHTML = "<span></span><small>" + tally[name] + "</small>";
          btn.firstChild.textContent = name;
          box.appendChild(btn);
        });
    }

    var ptally = {};
    PLATS.forEach(function (plat) {
      if (tp[plat]) ptally[plat] = tp[plat];
    });
    addPills(pp, ptally, "plat");
    addPills(gp, tg, "gen");
    addPills(rp, tr ? { "Furry Radio": tr } : {}, "radio");
    addPills(np, tn ? { New: tn } : {}, "new");
    if ($("mxSecR")) $("mxSecR").hidden = !(tr || tn);

    /* ---- Sorting ---- */

    var SORTS = [
      ["az", T("js.mx.sort.az", "Name A–Z")],
      ["za", T("js.mx.sort.za", "Name Z–A")],
      ["gen", T("js.mx.sort.gen", "Most genres")],
      ["genl", T("js.mx.sort.genl", "Fewest genres")],
      ["radio", T("js.mx.sort.radio", "Furry Radio first")],
      ["plat", T("js.mx.sort.plat", "Most platforms")],
      ["upd", T("js.mx.sort.upd", "Recently updated")],
      ["ev", T("js.mx.sort.ev", "Upcoming events")],
    ];
    var sortBy = "az";
    var nextEvent = {}; // when each artist plays next, by lowercase name
    var sortBox = $("mxSort");

    function cmpName(a, b) {
      return a._az - b._az;
    }

    var CMP = {
      az: cmpName,
      za: function (a, b) {
        return cmpName(b, a);
      },
      gen: function (a, b) {
        return b._gc - a._gc || cmpName(a, b);
      },
      genl: function (a, b) {
        return a._gc - b._gc || cmpName(a, b);
      },
      radio: function (a, b) {
        return (b._r ? 1 : 0) - (a._r ? 1 : 0) || cmpName(a, b);
      },
      plat: function (a, b) {
        return b._pc - a._pc || cmpName(a, b);
      },
      upd: function (a, b) {
        return (a._u < b._u ? 1 : a._u > b._u ? -1 : 0) || cmpName(a, b);
      },
      // soonest first, then everyone without events
      ev: function (a, b) {
        var first = nextEvent[a._n.toLowerCase()] || Infinity;
        var second = nextEvent[b._n.toLowerCase()] || Infinity;
        return first === second ? cmpName(a, b) : first - second;
      },
    };

    function applySort() {
      var frag = document.createDocumentFragment();
      var list = cards.slice().sort(CMP[sortBy]);
      if (spotCard) {
        spotCard._pin = sortBy === "az" && unfiltered();
        if (spotCard._pin) {
          list = [spotCard].concat(
            list.filter(function (card) {
              return card !== spotCard;
            })
          );
        }
      }
      list.forEach(function (card) {
        frag.appendChild(card);
      });
      grid.insertBefore(frag, empty);
      fitAll();
    }

    SORTS.forEach(function (option) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mx-gp srt";
      btn.dataset.s = option[0];
      btn.textContent = option[1];
      btn.setAttribute("aria-pressed", option[0] === sortBy);
      sortBox.appendChild(btn);
    });

    sortBox.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-s]");
      if (!btn || btn.dataset.s === sortBy) return;
      sortBy = btn.dataset.s;
      [].forEach.call(sortBox.children, function (other) {
        other.setAttribute("aria-pressed", other === btn);
      });
      applySort();
      syncUrl();
      if (sortBy === "ev" && window.__nextEvents) {
        window.__nextEvents().then(function (next) {
          nextEvent = next;
          if (sortBy === "ev") applySort();
        });
      }
    });

    /* ---- Filtering ---- */

    var selG = {};
    var selP = {};
    var selR = {};
    var selN = {};
    var mode = "any";
    var searchTimer;

    function unfiltered() {
      return (
        !q.value.trim() &&
        !Object.keys(selG).length &&
        !Object.keys(selP).length &&
        !Object.keys(selR).length &&
        !Object.keys(selN).length
      );
    }

    function passes(card) {
      var genres = Object.keys(selG);
      var plats = Object.keys(selP);
      var test = mode === "all" ? "every" : "some";
      if (Object.keys(selR).length && !card._r) return false;
      if (Object.keys(selN).length && !card._new) return false;

      function hasGenre(genre) {
        return card._g.indexOf(genre) > -1;
      }
      function hasPlat(plat) {
        return card._p.indexOf(plat) > -1;
      }
      if (genres.length && !genres[test](hasGenre)) return false;
      if (plats.length && !plats[test](hasPlat)) return false;
      return true;
    }

    function run() {
      var terms = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      var shown = 0;
      var active =
        Object.keys(selG).length +
        Object.keys(selP).length +
        Object.keys(selR).length +
        Object.keys(selN).length;
      if (spotCard && spotCard._pin !== (sortBy === "az" && unfiltered())) applySort();

      cards.forEach(function (card) {
        var ok =
          terms.every(function (term) {
            return card._q.indexOf(term) > -1;
          }) && passes(card);
        card.hidden = !ok;
        if (ok) shown++;
      });

      empty.hidden = shown > 0;
      fitAll();
      count.textContent =
        terms.length || active
          ? T("js.mx.count.of", "{n} of {total}", { n: shown, total: cards.length })
          : T("js.mx.count.all", "{total} artists", { total: cards.length });
      fnum.textContent = active;
      fnum.hidden = !active;
      done.textContent =
        shown === 1
          ? T("js.mx.show.one", "Show {n} artist", { n: shown })
          : T("js.mx.show.many", "Show {n} artists", { n: shown });

      act.innerHTML = "";
      act.hidden = !active;
      [
        [selN, "new"],
        [selR, "radio"],
        [selP, "plat"],
        [selG, "gen"],
      ].forEach(function (group) {
        Object.keys(group[0]).forEach(function (name) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "mx-ac";
          btn.dataset.n = name;
          btn.dataset.k = group[1];
          btn.setAttribute(
            "aria-label",
            T("js.mx.removefilter", "Remove filter {name}", { name: name })
          );
          btn.textContent = name;
          act.appendChild(btn);
        });
      });

      syncUrl();
      window.dispatchEvent(new Event("resize"));
    }

    function toggle(name, kind, force) {
      var picked = kind === "plat" ? selP : kind === "radio" ? selR : kind === "new" ? selN : selG;
      var on = force === undefined ? !picked[name] : force;
      if (on) picked[name] = 1;
      else delete picked[name];
      [].forEach.call(
        (kind === "plat" ? pp : kind === "radio" ? rp : kind === "new" ? np : gp).children,
        function (btn) {
          if (btn.dataset.n === name) btn.setAttribute("aria-pressed", !!on);
        }
      );
      run();
    }

    /* ---- Filter panel ---- */

    var PC = matchMedia("(min-width: 821px) and (pointer: fine)");

    function sizePanel() {
      if (panel.hidden) return;
      var top = parseFloat(getComputedStyle(barwrap).top) || 0;
      // the bar can sit lower than its sticky spot: keep the end of the panel on screen
      if (PC.matches) top = Math.max(top, barwrap.getBoundingClientRect().top);
      panel.style.maxHeight =
        Math.max(160, Math.min(560, innerHeight - top - panel.offsetTop - 34)) + "px";
    }

    addEventListener("resize", sizePanel);
    addEventListener(
      "scroll",
      function () {
        if (PC.matches) sizePanel();
      },
      { passive: true }
    );
    panel.addEventListener(
      "wheel",
      function (e) {
        if (e.ctrlKey) return;
        e.preventDefault();
        if (panel.scrollHeight <= panel.clientHeight + 1) return;
        // deltaMode 1 counts lines, 2 counts pages
        var dy =
          e.deltaMode === 1
            ? e.deltaY * 16
            : e.deltaMode === 2
              ? e.deltaY * panel.clientHeight
              : e.deltaY;
        panel.scrollTop += dy;
      },
      { passive: false }
    );

    var touchY = 0;
    panel.addEventListener(
      "touchstart",
      function (e) {
        touchY = e.touches[0].clientY;
      },
      { passive: true }
    );
    panel.addEventListener(
      "touchmove",
      function (e) {
        if (e.touches.length !== 1) return;
        var y = e.touches[0].clientY;
        var dy = y - touchY;
        var max = panel.scrollHeight - panel.clientHeight;
        touchY = y;
        if (
          max <= 1 ||
          (dy > 0 && panel.scrollTop <= 0) ||
          (dy < 0 && panel.scrollTop >= max - 1)
        ) {
          if (e.cancelable) e.preventDefault();
        }
      },
      { passive: false }
    );

    var panelDone = null;

    function openPanel(open) {
      if (open && !panelDone && window.__layer) {
        panelDone = window.__layer(function () {
          panelDone = null;
          openPanel(false);
          setTimeout(syncUrl, 0);
        });
      } else if (!open && panelDone) {
        var finish = panelDone;
        panelDone = null;
        // the step back brings the address from before the filters
        addEventListener(
          "popstate",
          function () {
            setTimeout(syncUrl, 0);
          },
          { once: true }
        );
        finish();
      }
      panel.hidden = !open;
      fbtn.setAttribute("aria-expanded", open);
      if (!open) lockPage(false);
      sizePanel();
      window.dispatchEvent(new Event("resize"));
      if (open) showPanel();
    }

    // dragging the panel on touch doesn't move the page, so scroll all of it into view
    function showPanel() {
      if (!matchMedia("(max-width: 640px), (pointer: coarse)").matches) return;
      var over =
        panel.getBoundingClientRect().top +
        Math.min(parseFloat(panel.style.maxHeight), panel.scrollHeight + 6) +
        12 -
        innerHeight;
      var room =
        barwrap.getBoundingClientRect().top - (parseFloat(getComputedStyle(barwrap).top) || 0);
      if (over > 0 && room > 0) scrollBy({ top: Math.min(over, room), behavior: "instant" });
    }

    function lockPage(on) {
      document.documentElement.classList.toggle("mx-lock", !!on);
    }

    panel.addEventListener("mouseenter", function () {
      lockPage(true);
    });
    panel.addEventListener("mouseleave", function () {
      lockPage(false);
    });
    panel.addEventListener(
      "touchstart",
      function () {
        lockPage(true);
      },
      { passive: true }
    );
    ["touchend", "touchcancel"].forEach(function (type) {
      panel.addEventListener(
        type,
        function () {
          lockPage(false);
        },
        { passive: true }
      );
    });
    addEventListener("hashchange", function () {
      if (!panel.hidden) openPanel(false);
    });

    /* ---- Search box and filter clicks ---- */

    q.addEventListener("input", function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(run, 80);
    });
    fbtn.addEventListener("click", function () {
      openPanel(panel.hidden);
    });

    done.addEventListener("click", function () {
      function go() {
        scrollTo({ top: Math.max(0, grid.getBoundingClientRect().top + pageYOffset - 150) });
      }
      // closing steps back in history and the browser restores the old scroll: go again after that
      var at = performance.now();
      addEventListener(
        "popstate",
        function () {
          if (performance.now() - at < 1000) setTimeout(go, 60);
        },
        { once: true }
      );
      openPanel(false);
      go();
    });

    function pick(e) {
      var btn = e.target.closest("[data-n]");
      if (btn) toggle(btn.dataset.n, btn.dataset.k);
    }

    gp.addEventListener("click", pick);
    pp.addEventListener("click", pick);
    rp.addEventListener("click", pick);
    act.addEventListener("click", pick);

    $("mxClear").addEventListener("click", function () {
      Object.keys(selG).forEach(function (name) {
        toggle(name, "gen", false);
      });
      Object.keys(selP).forEach(function (name) {
        toggle(name, "plat", false);
      });
      Object.keys(selR).forEach(function (name) {
        toggle(name, "radio", false);
      });
      Object.keys(selN).forEach(function (name) {
        toggle(name, "new", false);
      });
    });

    [].forEach.call(panel.querySelectorAll(".mx-sg"), function (btn) {
      btn.addEventListener("click", function () {
        mode = btn.dataset.m;
        [].forEach.call(panel.querySelectorAll(".mx-sg"), function (other) {
          var on = other === btn;
          other.classList.toggle("on", on);
          other.setAttribute("aria-pressed", on);
        });
        run();
      });
    });

    gs.addEventListener("input", function () {
      var term = gs.value.toLowerCase().trim();
      var shown = 0;
      [].forEach.call(panel.querySelectorAll(".mx-gp:not(.srt)"), function (btn) {
        var match = !term || btn.dataset.n.toLowerCase().indexOf(term) > -1;
        btn.hidden = !match;
        if (match) shown++;
      });
      [$("mxSecR"), $("mxSecP"), $("mxSecG")].filter(Boolean).forEach(function (section) {
        section.hidden = !section.querySelector(".mx-gp:not([hidden])");
      });
      none.hidden = shown > 0;
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !panel.hidden) {
        openPanel(false);
        fbtn.focus();
      }
    });
    document.addEventListener("click", function (e) {
      if (!panel.hidden && e.target.isConnected && !e.target.closest("#mxBar")) openPanel(false);
    });

    /* ---- Address bar ---- */

    var PARAMS = ["q", "genre", "platform", "radio", "new", "match", "sort", "artist"];
    var booting = true;
    var quiet = false;
    var focusParam = "";
    var toastEl;
    var toastTimer;
    var toastHideTimer;

    function encodeList(list) {
      return list.map(encodeURIComponent).join(",");
    }

    function stateQuery() {
      var parts = [];
      var text = q.value.trim().replace(/\s+/g, " ");
      var genres = Object.keys(selG);
      var plats = Object.keys(selP);
      if (focusParam) parts.push("artist=" + encodeURIComponent(focusParam));
      if (text) parts.push("q=" + encodeURIComponent(text));
      if (genres.length) parts.push("genre=" + encodeList(genres));
      if (plats.length) parts.push("platform=" + encodeList(plats));
      if (Object.keys(selR).length) parts.push("radio=1");
      if (Object.keys(selN).length) parts.push("new=1");
      if (mode === "all" && (genres.length > 1 || plats.length > 1)) parts.push("match=all");
      if (sortBy !== "az") parts.push("sort=" + sortBy);
      return parts.join("&");
    }

    function slugOf(name) {
      return String(name || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, "-")
        .replace(/^-+|-+$/g, "");
    }

    // Falls back to the exact name when the slug is empty or another artist shares it
    function artistSeg(name) {
      var slug = slugOf(name);
      if (
        slug &&
        cards.every(function (card) {
          return card._n === name || slugOf(card._n) !== slug;
        })
      )
        return slug;
      return encodeURIComponent(name);
    }

    function artistUrl(name) {
      return new URL("artist/" + artistSeg(name), document.baseURI).href.split(/[?#]/)[0];
    }

    function findCard(name) {
      var lower = String(name || "").toLowerCase();
      var slug = slugOf(name);
      var hit = cards.filter(function (card) {
        return card._n.toLowerCase() === lower;
      });
      if (!hit.length && slug) {
        hit = cards.filter(function (card) {
          return slugOf(card._n) === slug;
        });
      }
      return hit;
    }

    function pageUrl(qs) {
      return new URL("music/index/", document.baseURI).href.split(/[?#]/)[0] + (qs ? "?" + qs : "");
    }

    function otherParams() {
      var params = new URLSearchParams(location.search);
      Array.from(params.keys()).forEach(function (key) {
        if (PARAMS.indexOf(key.toLowerCase()) > -1) params.delete(key);
      });
      return params.toString();
    }

    function writeUrl(qs) {
      if (location.protocol === "file:") return;
      var rest = otherParams();
      var path = location.pathname;
      // an open artist lives at /artist/<name>, otherwise this is the Music Index
      if (/(?:^|\/)artist\/[^\/]+\/?$/i.test(path) || focusParam) {
        path = focusParam
          ? new URL("artist/" + artistSeg(focusParam), document.baseURI).pathname
          : window.__mxHome || new URL("music/index/", document.baseURI).pathname;
        qs = qs
          .split("&")
          .filter(function (part) {
            return part && part.slice(0, 7).toLowerCase() !== "artist=";
          })
          .join("&");
      }
      // the filters belong to the Index, not to a profile
      if (/(?:^|\/)profile\/[^\/]+\/?$/i.test(path)) qs = "";
      var all = [qs, rest].filter(Boolean).join("&");
      try {
        history.replaceState(history.state, "", path + (all ? "?" + all : "") + location.hash);
      } catch (_) {}
      var open = focusParam && findCard(focusParam)[0];
      if (window.__pageTitle) window.__pageTitle(open ? open._n : window.__profileName || "");
    }

    function syncUrl() {
      var qs = stateQuery();
      if (booting || quiet || !onMusic()) return;
      writeUrl(qs);
    }

    /* ---- Copy link and toast ---- */

    function toast(msg) {
      if (!toastEl) {
        toastEl = document.createElement("div");
        toastEl.className = "mx-toast";
        toastEl.setAttribute("role", "status");
        toastEl.setAttribute("aria-live", "polite");
        if (toastEl.showPopover) toastEl.setAttribute("popover", "manual");
        document.body.appendChild(toastEl);
      }

      toastEl.textContent = "";
      clearTimeout(toastTimer);
      clearTimeout(toastHideTimer);
      // a popover is in the top layer, so it shows above an open artist card
      try {
        if (toastEl.showPopover) {
          if (toastEl.matches(":popover-open")) toastEl.hidePopover();
          toastEl.showPopover();
        }
      } catch (_) {}
      setTimeout(function () {
        toastEl.textContent = msg;
        toastEl.classList.add("on");
      }, 20);

      toastTimer = setTimeout(function () {
        toastEl.classList.remove("on");
        toastHideTimer = setTimeout(function () {
          try {
            if (toastEl.matches(":popover-open")) toastEl.hidePopover();
          } catch (_) {}
        }, 300);
      }, 2400);
    }

    function flash(btn) {
      btn.classList.add("mx-copied");
      setTimeout(function () {
        btn.classList.remove("mx-copied");
      }, 1600);
    }

    function copyLink(url, btn, msg) {
      function ok() {
        toast(msg);
        flash(btn);
      }
      function fallback() {
        var area = document.createElement("textarea");
        var copied = false;
        area.value = url;
        area.setAttribute("readonly", "");
        area.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
        // outside an open card nothing can be selected
        (btn.closest("dialog[open]") || document.body).appendChild(area);
        area.select();
        try {
          copied = document.execCommand("copy");
        } catch (_) {}
        area.remove();
        try {
          btn.focus({ preventScroll: true });
        } catch (_) {}
        if (copied) ok();
        else window.prompt("Copy this link:", url);
      }

      if (navigator.clipboard && window.isSecureContext)
        navigator.clipboard.writeText(url).then(ok, fallback);
      else fallback();
    }

    /* ---- Filters from the address ---- */

    function readParams() {
      var params = new URLSearchParams();
      var focus = "";
      // "q" on the search page is not ours
      new URLSearchParams(onMusic() ? location.search : "").forEach(function (value, key) {
        params.append(key.toLowerCase(), value);
      });

      function list(key) {
        return (params.get(key) || "")
          .split(",")
          .map(function (item) {
            return item.trim();
          })
          .filter(Boolean);
      }
      function mark(box, name) {
        [].forEach.call(box.children, function (btn) {
          if (btn.dataset.n === name) btn.setAttribute("aria-pressed", "true");
        });
      }

      list("genre").forEach(function (wanted) {
        var name = allG[wanted.toLowerCase()];
        if (name) {
          selG[name] = 1;
          mark(gp, name);
        }
      });
      list("platform").forEach(function (wanted) {
        PLATS.forEach(function (plat) {
          if (plat.toLowerCase() === wanted.toLowerCase() && tp[plat]) {
            selP[plat] = 1;
            mark(pp, plat);
          }
        });
      });

      if (/^(1|true|yes)$/i.test(params.get("radio") || "") && tr) {
        selR["Furry Radio"] = 1;
        mark(rp, "Furry Radio");
      }
      if (/^(1|true|yes)$/i.test(params.get("new") || "") && tn) {
        selN["New"] = 1;
        mark(np, "New");
      }

      var all = (params.get("match") || "").trim().toLowerCase() === "all";
      var modeBtn = panel.querySelector('.mx-sg[data-m="' + (all ? "all" : "any") + '"]');
      if (all && modeBtn) modeBtn.click();

      var sort = (params.get("sort") || "").trim().toLowerCase();
      if (sort && sort !== "az" && Object.prototype.hasOwnProperty.call(CMP, sort)) {
        var sortBtn = sortBox.querySelector('[data-s="' + sort + '"]');
        if (sortBtn) sortBtn.click();
      }

      var pathMatch = /(?:^|\/)artist\/([^\/]+)\/?$/i.exec(location.pathname);
      var pathName = "";
      if (pathMatch) {
        try {
          pathName = decodeURIComponent(pathMatch[1]);
        } catch (_) {
          pathName = pathMatch[1];
        }
      }

      var artist = (pathName || params.get("artist") || "").trim().slice(0, 200);
      var text = (params.get("q") || "").trim().slice(0, 200);
      if (text) q.value = text;
      if (artist) {
        focus = artist.toLowerCase();
        focusParam = artist;
      }
      return focus;
    }

    function showFocus(name) {
      var hit = findCard(name);
      var moved = false;
      hit.forEach(function (card) {
        card.classList.add("mx-focus");
      });
      if (!hit.length) return;
      ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (type) {
        addEventListener(
          type,
          function () {
            moved = true;
          },
          { passive: true, once: true }
        );
      });
      function go() {
        var card = hit[0];
        if (moved || card.hidden || !root.classList.contains("on")) return;
        scrollTo({
          top: Math.max(
            0,
            card.getBoundingClientRect().top +
              pageYOffset -
              (parseFloat(getComputedStyle(barwrap).top) || 0) -
              barwrap.offsetHeight -
              24
          ),
          behavior: "instant",
        });
      }

      setTimeout(go, 400);
      setTimeout(go, 1300);
    }
    q.addEventListener("input", function () {
      if (focusParam) {
        focusParam = "";
        cards.forEach(function (card) {
          card.classList.remove("mx-focus");
        });
      }
    });
    // Forward to an artist's card that was closed; router.js calls this before the address changes
    window.__reopenArtist = function () {
      var match = /(?:^|\/)artist\/([^\/]+)\/?$/i.exec(location.pathname);
      if (!match) return;
      var name = match[1];
      try {
        name = decodeURIComponent(name);
      } catch (_) {}
      setTimeout(function () {
        if (!document.querySelector("dialog[open]")) openProfile(findCard(name)[0]);
      }, 0);
    };
    addEventListener("hashchange", function () {
      if (onMusic()) syncUrl();
      else if (otherParamsChanged()) writeUrl("");
    });

    function otherParamsChanged() {
      if (/\/search\/?$/i.test(location.pathname)) return false; // its own "q"
      var params = new URLSearchParams(location.search);
      return PARAMS.some(function (key) {
        return params.has(key);
      });
    }

    /* ---- Sticky bar and back to top ---- */

    function stuck() {
      if (!root.classList.contains("on")) return barwrap.classList.remove("sc");
      barwrap.classList.toggle(
        "sc",
        barwrap.getBoundingClientRect().top <= parseFloat(getComputedStyle(barwrap).top) + 2
      );
    }

    var topBtn = document.getElementById("mxTop");

    function topVis() {
      if (!topBtn) return;
      var show =
        root.classList.contains("on") &&
        root.getBoundingClientRect().top < -600 &&
        !document.querySelector(".mx-prof[open]");
      topBtn.hidden = false;
      topBtn.classList.toggle("show", show);
      topBtn.tabIndex = show ? 0 : -1;
    }
    if (topBtn) {
      topBtn.addEventListener("click", function () {
        scrollTo({
          top: Math.round(root.getBoundingClientRect().top + pageYOffset),
          behavior:
            pageYOffset > innerHeight * 3 || matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "instant"
              : "smooth",
        });
      });
    }

    var scrollRaf = 0;
    addEventListener(
      "scroll",
      function () {
        if (scrollRaf) return;
        scrollRaf = requestAnimationFrame(function () {
          scrollRaf = 0;
          topVis();
          stuck();
        });
      },
      { passive: true }
    );

    addEventListener("hashchange", topVis);
    topVis();
    stuck();

    /* ---- Start ---- */

    var focusName = readParams();
    // nobody by that name: don't bring the address back on the next page
    if (focusName && !findCard(focusName).length) focusParam = "";
    run();
    booting = false;

    window.__mxOpen = function (name) {
      var card = findCard(name)[0];
      if (!card) return false;
      quiet = true;
      openProfile(card);
      return true;
    };

    // a spotlight click that came in before the list had loaded
    if (pendingOpen) {
      var wanted = pendingOpen;
      pendingOpen = "";
      // not in the list: go where the link leads
      if (!focusName && !window.__mxOpen(wanted))
        location.href = new URL("artist/" + encodeURIComponent(wanted), document.baseURI).href;
    }
    if (focusName) showFocus(focusName);
    if (focusName) openProfile(findCard(focusName)[0]);
  }

  // Load the artists when the Index gets close to the screen, not on page load
  showSkeleton();
  if (window.IntersectionObserver) {
    // near: within 160px below the screen after a scroll, or already partly visible
    var close = false;
    var top = 0;
    var seen = function () {
      near = close && (scrolled || top < innerHeight - 2);
      if (near) check();
    };
    new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          close = entry.isIntersecting;
          top = entry.boundingClientRect.top;
          seen();
        });
      },
      { rootMargin: "0px 0px 160px 0px" }
    ).observe(root);
    addEventListener(
      "scroll",
      function () {
        if (
          !scrolled &&
          pageYOffset > 0 &&
          !(window.__route && window.__route() === "events")
        ) {
          scrolled = true;
          seen();
        }
      },
      { passive: true }
    );
  } else {
    near = true;
  }
  check();
  addEventListener("hashchange", check);
})();
