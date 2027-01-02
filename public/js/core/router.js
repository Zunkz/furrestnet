// Site texts, page addresses, the back button for popups, the phone menu and link counting.

// looks up a text by key and fills in {placeholders}
window.T = function (key, fallback, values) {
  var texts = window.FURREST_TEXT;
  var text =
    texts && Object.prototype.hasOwnProperty.call(texts, key) ? String(texts[key]) : fallback;
  if (values) {
    for (var name in values) text = text.split("{" + name + "}").join(values[name]);
  }
  return text;
};

// same, safe to put in an attribute
window.TA = function (key, fallback, values) {
  return window
    .T(key, fallback, values)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
};

(function () {
  var views = ["radio", "feed", "rules", "events", "music"];
  var fileMode = location.protocol === "file:";
  // strip the page's own part of the address to find the folder the site lives in
  var parts = location.pathname
    .replace(/\/[^\/]*\.html?$/i, "")
    .replace(/\/+$/, "")
    .split("/");

  var onArtist = false;

  // /artist/<name> and /profile/<name> open over the Artist Index
  if (parts.length > 2 && /^(artist|profile)$/i.test(parts[parts.length - 2])) {
    // keeps the Artist Index out of sight until account.js has the profile
    if (/^profile$/i.test(parts[parts.length - 2])) {
      document.documentElement.classList.add("on-profile");
    }
    parts.pop();
    parts.pop();
    onArtist = true;
  }

  if (
    parts.length > 1 &&
    parts[parts.length - 1].toLowerCase() === "request" &&
    parts[parts.length - 2].toLowerCase() === "music"
  ) {
    parts.pop();
  }

  if (
    parts.length > 2 &&
    parts[parts.length - 1].toLowerCase() === "request" &&
    parts[parts.length - 2].toLowerCase() === "index" &&
    parts[parts.length - 3].toLowerCase() === "music"
  ) {
    parts.pop();
  }

  if (
    parts.length > 1 &&
    parts[parts.length - 1].toLowerCase() === "index" &&
    parts[parts.length - 2].toLowerCase() === "music"
  ) {
    parts.pop();
  }

  if (
    parts.length > 3 &&
    /^(\d+|request)$/i.test(parts[parts.length - 1]) &&
    parts[parts.length - 2].toLowerCase() === "events" &&
    parts[parts.length - 3].toLowerCase() === "music"
  ) {
    parts.pop();
  }

  if (
    parts.length > 2 &&
    parts[parts.length - 1].toLowerCase() === "events" &&
    parts[parts.length - 2].toLowerCase() === "music"
  ) {
    parts.splice(-2);
  }

  // /profile/<name>/status/<number>: a post, with /quotes or /reposts who shared it
  if (/\/status\/\d+\/(quotes|reposts)$/.test(parts.join("/"))) parts.pop();
  var post = /(^|\/)profile\/([\w-]+\/)?status\/[1-9]\d{7,11}$/.exec(parts.join("/"));
  if (post) parts.splice(post[2] ? -4 : -3);

  if (
    ["home", "music", "feed", "notifications", "search", "reports", "rules", "login"].indexOf(
      parts[parts.length - 1].toLowerCase()
    ) > -1
  )
    parts.pop();
  var base = parts.join("/") + "/";

  try {
    var baseEl = document.createElement("base");
    baseEl.href = base;
    document.head.insertBefore(baseEl, document.head.firstChild);
  } catch (_) {}

  function pathView() {
    var path = location.pathname;
    if (path.indexOf(base) === 0) path = path.slice(base.length);
    path = path
      .replace(/(^|\/)[^\/]*\.html?$/i, "")
      .replace(/^\/+|\/+$/g, "")
      .toLowerCase();
    if (/^(artist|profile)\/[^\/]+$/i.test(path)) return "music";
    if (path === "music" || path === "music/request") return "radio";
    if (path === "music/index" || path === "music/index/request") return "music";
    if (/^music\/events(\/(\d+|request))?$/.test(path)) return "events";
    return path === "rules" ? path : "feed"; // the Feed is the first page
  }

  function pathOf(view) {
    if (view === "feed") return "";
    if (view === "music") return "music/index/";
    if (view === "radio") return "music";
    if (view === "events") return "music/events";
    return view;
  }

  function route() {
    return pathView();
  }

  function go(view) {
    if (views.indexOf(view) < 0) view = "feed";
    if (fileMode) {
      if (route() !== view)
        location.href = base + (pathOf(view) + "/index.html").replace(/^\/+/, "");
      return;
    }
    // already there: like Home in the menu beside it
    if (view === "feed" && location.pathname === base && window.__feed) {
      window.__feed.refresh();
      return;
    }
    // already there: no second step in the history
    if (location.pathname.replace(/\/$/, "") === (base + pathOf(view)).replace(/\/$/, "")) {
      window.dispatchEvent(new Event("hashchange"));
      countView(view);
      return;
    }
    var had = dropLayers();
    try {
      // what was searched for stays behind
      var query = /\/search\/?$/.test(location.pathname) ? "" : location.search;
      history[had ? "replaceState" : "pushState"](null, "", base + pathOf(view) + query);
    } catch (_) {
      location.href = base + pathOf(view);
      return;
    }

    window.dispatchEvent(new Event("hashchange"));
    countView(view);
  }

  /* ---- Links to this site in a post ---- */

  var OURS = /^(www\.)?furr(est\.net|yradio\.com)$/i;

  // the address a link has on the site that is open, "" when it leads to another one
  window.__ownPath = function (link) {
    if (link.host !== location.host && !OURS.test(link.hostname)) return "";
    var path = link.pathname.replace(/^\/radio(?=\/|$)/i, "/music");
    // the first page of furryradio.com is Music
    if (path === "/" && /^(www\.)?furryradio\.com$/i.test(link.hostname)) path = "/music";
    return path + link.search + link.hash;
  };

  // opens such an address like the site's own buttons do, false when it has to be loaded
  window.__inPlace = function (address) {
    if (fileMode || base !== "/" || /#|\?(?!q=)/.test(address)) return false;
    var path = address.split("?")[0].replace(/(.)\/+$/, "$1");
    var artist = /^\/artist\/([^\/]+)$/i.exec(path);
    if (artist) {
      try {
        return !!window.__openArtist && window.__openArtist(decodeURIComponent(artist[1]));
      } catch (_) {
        return false;
      }
    }
    if (/^\/search$/i.test(path)) path = address;
    else if (address !== address.split("?")[0]) return false;
    else if (/^\/(home|feed)?$/i.test(path)) {
      go("feed");
      return true;
    } else if (/^\/music\/index$/i.test(path)) path += "/";
    else if (
      !/^\/(music(\/request|\/index\/request|\/events(\/\d+)?)?|rules|notifications|reports|profile\/[\w-]+(\/status\/\d+(\/(quotes|reposts))?)?)$/i.test(
        path
      )
    )
      return false;

    var had = window.__leaveLayers();
    if (!had) history.replaceState(Object.assign({}, history.state, { y: window.pageYOffset }), "");
    // closing a request form leaves the page it belongs to
    var under = /^(\/music(\/index)?)\/request$/i.exec(path);
    if (under) {
      history[had ? "replaceState" : "pushState"](null, "", under[1] + (under[2] ? "/" : ""));
      had = false;
      restoreScroll("manual");
    }
    history[had ? "replaceState" : "pushState"]({ fromHere: 1 }, "", path);
    restoreScroll("auto");
    window.dispatchEvent(new Event("hashchange"));
    countView(route());
    return true;
  };

  /* ---- Page title ---- */

  // The server sends the first page's title and address (src/sitemap.js), this follows from there.
  // "name" is the open artist or event.
  window.__pageTitle = function (name) {
    var view = route();
    var pages = {
      radio: ["Furry Radio", "music/"],
      feed: ["", ""],
      rules: ["Community Rules", "rules/"],
      events: ["Furry Music Events", "music/events/"],
      music: ["Furry Artist Index", "music/index/"],
    };
    var site = document.querySelector('meta[property="og:site_name"]');
    var link = document.querySelector('link[rel="canonical"]');
    var own = name || pages[view][0];
    document.title = (own ? own + " | " : "") + ((site && site.content) || "The Furrest");
    if (link) {
      link.href = "https://furrest.net" + (name ? location.pathname : base + pages[view][1]);
    }
  };

  // before the pages hear about it, so an open event can put its own name in
  window.addEventListener("hashchange", function () {
    window.__pageTitle("");
  });

  /* ---- Popups and the back button ---- */

  var layers = [];
  var pendingBack = 0;
  var backTimer = 0;
  var ignorePop = 0;
  var popUsed = false;
  var under = ""; // the address below the newest popup
  var canPush = !fileMode && !!(window.history && history.pushState);

  function flushBack() {
    backTimer = 0;
    var count = pendingBack;
    pendingBack = 0;
    if (count && canPush) {
      ignorePop++;
      keepScroll();
      try {
        history.go(-count);
      } catch (_) {
        ignorePop--;
      }
    }
  }

  // closing a popup leaves the page where it is
  function keepScroll() {
    var top = window.pageYOffset;
    window.addEventListener(
      "popstate",
      function () {
        var page = location.href;
        function stay() {
          if (location.href !== page || Math.abs(window.pageYOffset - top) < 2) return;
          window.scrollTo({ top: top, behavior: "instant" });
        }
        stay();
        requestAnimationFrame(stay);
      },
      { once: true }
    );
  }

  function restoreScroll(mode) {
    try {
      history.scrollRestoration = mode;
    } catch (_) {}
  }

  // true when the history still has a popup's step on top, for the next page to replace
  function dropLayers() {
    var had = pendingBack > 0;
    layers.forEach(function (layer) {
      if (layer.pushed) had = true;
      layer.gone = true;
    });
    layers.length = 0;
    pendingBack = 0;
    return had;
  }
  window.__dropLayers = dropLayers;
  window.__hasLayers = function () {
    return layers.length > 0;
  };

  // on to another page from inside a popup: closes them all, true when the history has one on top
  window.__leaveLayers = function () {
    var open = layers.slice().reverse();
    var had = dropLayers();
    open.forEach(function (layer) {
      try {
        layer.close();
      } catch (_) {}
    });
    return had;
  };

  // registers an open popup, so Back closes it; returns a function to call when it closes itself
  window.__layer = function (close, opts) {
    opts = opts || {};
    var layer = { close: close, pushed: false, gone: false };
    layers.push(layer);
    if (canPush && !opts.adopt) {
      try {
        if (pendingBack > 0) {
          pendingBack--;
          if (opts.open) history.replaceState(history.state, "", opts.open);
        } else {
          // with its place, for Back from a page opened out of the popup
          history.replaceState(
            Object.assign({}, history.state, { y: window.pageYOffset }),
            "",
            opts.base || location.href
          );
          under = location.href;
          // or the browser scrolls back to where the page was when the popup opened
          restoreScroll("manual");
          history.pushState({ layer: 1 }, "", opts.open || location.href);
          restoreScroll("auto");
        }

        layer.pushed = true;
        layer.under = under;
      } catch (_) {}
    } else if (opts.adopt) {
      layer.pushed = true;
    }

    return function () {
      if (layer.gone) return;
      layer.gone = true;
      var index = layers.indexOf(layer);
      if (index > -1) layers.splice(index, 1);
      if (layer.pushed && canPush) {
        pendingBack++;
        if (!backTimer) backTimer = setTimeout(flushBack, 0);
      }
    };
  };

  window.addEventListener("popstate", function (e) {
    popUsed = false;
    if (ignorePop) {
      ignorePop--;
      popUsed = e.popup = true;
      return;
    }

    // more than one step at once: to another page, not just out of the popup
    var top = layers[layers.length - 1];
    if (top && top.under && top.under !== location.href) {
      window.__leaveLayers();
      return;
    }

    var layer = layers.pop();
    if (layer) {
      layer.gone = true;
      popUsed = e.popup = true;
      try {
        layer.close();
      } catch (_) {}
    }
  });

  // artist profiles (dialog.mx-prof) become layers when they open
  try {
    new MutationObserver(function (list) {
      list.forEach(function (change) {
        var dialog = change.target;
        if (!dialog || dialog.tagName !== "DIALOG" || !dialog.classList.contains("mx-prof")) return;
        if (dialog.classList.contains("acct")) return; // account.js takes care of its own
        if (dialog.open && !dialog._lyr) {
          var params = new URLSearchParams(location.search);
          var keep = new URLSearchParams();
          params.forEach(function (value, key) {
            if (key.toLowerCase() !== "artist") keep.append(key, value);
          });

          var tail = keep.toString();
          var page = /(^|\/)artist\/[^\/]+\/?$/i.test(location.pathname)
            ? window.__mxHome || base + "music/index/"
            : location.pathname;
          var urls = {
            base: page + (tail ? "?" + tail : "") + location.hash,
            open: location.pathname + location.search + location.hash,
          };

          dialog._lyr = window.__layer(function () {
            dialog._lyr = null;
            if (dialog.open) dialog.close();
          }, urls);
        } else if (!dialog.open && dialog._lyr) {
          var removeLayer = dialog._lyr;
          dialog._lyr = null;
          removeLayer();
        }
      });
    }).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["open"],
      subtree: true,
    });
  } catch (_) {}

  window.__countView = function () {
    countView(route());
  };
  function countView(view) {
    try {
      if (!fileMode && navigator.sendBeacon) navigator.sendBeacon("/api/hit?v=" + view);
    } catch (_) {}
  }

  // where the first page was before
  if (!fileMode && /^(home|feed)\/?$/i.test(location.pathname.slice(base.length))) {
    try {
      history.replaceState(null, "", base + location.search + location.hash);
    } catch (_) {}
  }

  if (!fileMode && !onArtist && route() === "music" && !/(\/|\.html?)$/i.test(location.pathname)) {
    try {
      history.replaceState(null, "", location.pathname + "/" + location.search + location.hash);
    } catch (_) {}
  }

  window.__route = route;
  window.__go = go;
  var oldHash = (location.hash || "").slice(1);

  if (!fileMode && (oldHash === "home" || views.indexOf(oldHash) > -1)) {
    try {
      history.replaceState(
        null,
        "",
        base + pathOf(oldHash === "home" ? "feed" : oldHash) + location.search
      );
    } catch (_) {}
  }

  window.addEventListener("popstate", function () {
    if (fileMode) return;
    if (popUsed) {
      popUsed = false;
      return;
    }
    if (window.__reopenArtist) window.__reopenArtist();
    window.dispatchEvent(new Event("hashchange"));
    countView(route());
  });

  /* ---- Phone menu ---- */

  function menuParts() {
    return { mb: document.getElementById("menuBtn"), pl: document.getElementById("pill") };
  }

  var menuDone = null;

  function setMenu(on) {
    var menu = menuParts();
    if (!menu.mb || !menu.pl) return;
    if (on && !menuDone) {
      menuDone = window.__layer(function () {
        menuDone = null;
        setMenu(false);
      });
    } else if (!on && menuDone) {
      var removeLayer = menuDone;
      menuDone = null;
      removeLayer();
    }

    menu.pl.classList.toggle("open", on);
    menu.mb.setAttribute("aria-expanded", String(on));
    menu.mb.setAttribute("aria-label", on ? "Close menu" : "Open menu");
  }

  document.addEventListener("click", function (e) {
    var menu = menuParts();
    if (!menu.mb || !menu.pl) return;
    if (menu.mb.contains(e.target)) {
      setMenu(!menu.pl.classList.contains("open"));
    } else if (
      menu.pl.classList.contains("open") &&
      (!menu.pl.contains(e.target) || (e.target.closest && e.target.closest("a")))
    ) {
      setMenu(false);
    }
  });

  document.addEventListener("keydown", function (e) {
    var menu = menuParts();
    if (e.key === "Escape" && menu.pl && menu.pl.classList.contains("open")) {
      setMenu(false);
      menu.mb.focus();
    }
  });

  window.addEventListener("hashchange", function () {
    setMenu(false);
  });

  window.addEventListener("resize", function () {
    var menu = menuParts();
    if (menu.mb && getComputedStyle(menu.mb).display === "none") setMenu(false);
  });

  document.addEventListener(
    "pointerdown",
    function (e) {
      var menu = menuParts();
      if (
        menu.mb &&
        menu.pl &&
        menu.pl.contains(e.target) &&
        getComputedStyle(menu.mb).display !== "none"
      ) {
        e.stopPropagation();
      }
    },
    true
  );

  /* ---- Links ---- */

  function countLinkClick(e) {
    try {
      if (fileMode || !navigator.sendBeacon || (e.type === "auxclick" && e.button !== 1)) return;
      var link = e.target.closest && e.target.closest("a[href]");
      if (!link || !/^https?:/i.test(link.href) || link.hostname === location.hostname) return;
      if (
        link.hasAttribute("aria-haspopup") &&
        e.type === "click" &&
        !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
      ) {
        return;
      }

      var artist = link.getAttribute("data-artist");
      if (artist) {
        navigator.sendBeacon(
          "/api/hit?c=artist&n=" +
            encodeURIComponent(artist) +
            "&p=" +
            encodeURIComponent(link.getAttribute("data-p") || link.hostname)
        );

        return;
      }

      var main = link.closest("main.view");
      if ((main && main.id === "radio") || link.closest(".rmenu")) {
        navigator.sendBeacon(
          "/api/hit?c=radio&l=" +
            encodeURIComponent(link.getAttribute("data-l") || "") +
            "&h=" +
            encodeURIComponent(link.hostname)
        );
      }
    } catch (_) {}
  }

  document.addEventListener("click", countLinkClick, true);
  document.addEventListener("auxclick", countLinkClick, true);

  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var link = e.target.closest && e.target.closest("a[href]");
    if (!link) return;
    var match = /^(feed|music|rules|music\/events|music\/index)\/?$/.exec(
      link.getAttribute("href")
    );
    if (!match) return;
    e.preventDefault();
    var view =
      match[1] === "music/index"
        ? "music"
        : match[1] === "music"
          ? "radio"
          : match[1] === "music/events"
            ? "events"
            : match[1];

    // Radio and the Index are one page, so just scroll and leave the address alone
    if (
      !fileMode &&
      window.__gateTo &&
      route() === "radio" &&
      view === "music" &&
      // on phones they are two screens, so Back has to work
      !matchMedia(window.FURREST_MOBILE_MQ || "(max-width:640px)").matches &&
      document.getElementById("music").classList.contains("on")
    ) {
      window.__gateTo("index");
      return;
    }

    if (
      !fileMode &&
      view === "events" &&
      route() === "radio" &&
      window.__glideEvents &&
      window.__glideEvents()
    ) {
      return;
    }

    go(view);
  });
})();
