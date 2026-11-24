/* ============================================================
   Request form: the "Request a track" form, validation and sending.
   ============================================================ */

(function () {
  var K = "furrest",
    ENDPOINT = (function () {
      try {
        var b = atob(
            "DgEGAhZJW0kRGwEGHAYCWxEdCFwVFhxdBQARHAkaGQFKQkFRQUFCVUBDX0FLSlRGQldEQV0qBSAcMBoaJxkBAzwdGFBHRhA8GSo3Ag05Hys4IBIHKx0cAFEnI1ZDFhkVATsgRjA1VUYiElgxMCgRAQ8wNj5XFzE3IQ==",
          ),
          o = "",
          i;
        for (i = 0; i < b.length; i++)
          o += String.fromCharCode(
            b.charCodeAt(i) ^ K.charCodeAt(i % K.length),
          );
        return o;
      } catch (_) {
        return "";
      }
    })(),
    btn = document.getElementById("rrSend"),
    msg = document.getElementById("rrMsg"),
    md = document.getElementById("rrModal"),
    f = {
      n: document.getElementById("rr-name"),
      u: document.getElementById("rr-user"),
      l: document.getElementById("rr-links"),
    };
  if (!btn || !md) return;
  function err(t) {
    msg.textContent = t;
    msg.style.display = t ? "block" : "none";
  }
  function open() {
    md.classList.add("on");
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        md.classList.add("show");
      });
    });
    var c = document.getElementById("rrClose");
    if (c) c.focus({ preventScroll: true });
  }
  function close() {
    md.classList.remove("show");
    setTimeout(function () {
      md.classList.remove("on");
    }, 260);
  }
  document.getElementById("rrClose").addEventListener("click", close);
  md.addEventListener("click", function (e) {
    if (e.target === md) close();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && md.classList.contains("on")) close();
  });
  /* keep the cover-drag physics from reacting to clicks on the popup */
  ["pointerdown", "touchstart", "mousedown"].forEach(function (ev) {
    md.addEventListener(ev, function (e) {
      e.stopPropagation();
    });
  });
  /* metadata for Spotify / YouTube links (song name, uploader, cover image); every lookup is cached, times out after a few seconds, and just returns null on failure */
  var MC = {};
  function jf(u) {
    var c = window.AbortController ? new AbortController() : null,
      t = setTimeout(function () {
        if (c) c.abort();
      }, 3500);
    return fetch(u, c ? { signal: c.signal } : {})
      .then(function (r) {
        clearTimeout(t);
        if (!r.ok) throw 0;
        return r.json();
      })
      .catch(function () {
        clearTimeout(t);
        return null;
      });
  }
  function spN(u) {
    return u.replace(/\/intl-[a-z-]+\//i, "/");
  }
  function ytId(u) {
    var x =
      /youtu\.be\/([\w-]{11})/i.exec(u) ||
      /[?&]v=([\w-]{11})/i.exec(u) ||
      /youtube\.com\/(?:shorts|embed|live)\/([\w-]{11})/i.exec(u);
    return x ? x[1] : "";
  }
  function meta(e) {
    var k = e.url;
    if (MC[k]) return MC[k];
    var p;
    if (e.kind === "spotify")
      p = jf(
        "https://open.spotify.com/oembed?url=" + encodeURIComponent(spN(e.url)),
      ).then(function (d) {
        return d
          ? { title: d.title || "", thumb: d.thumbnail_url || "" }
          : null;
      });
    else if (e.kind === "yt") {
      var id = ytId(e.url);
      p = jf(
        "https://www.youtube.com/oembed?format=json&url=" +
          encodeURIComponent(e.url),
      ).then(function (d) {
        var th = id
          ? "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg"
          : (d && d.thumbnail_url) || "";
        return d || id
          ? {
              title: d ? d.title || "" : "",
              by: d ? d.author_name || "" : "",
              thumb: th,
            }
          : null;
      });
    } else if (e.kind === "bsky" && e.h)
      p = jf(
        "https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=" +
          encodeURIComponent(e.h),
      ).then(function (d) {
        return d && d.displayName ? { title: d.displayName } : null;
      });
    else p = Promise.resolve(null);
    return (MC[k] = p);
  }
  function thumb(g) {
    var f = g.all.filter(function (e) {
      return e.kind === "spotify" || e.kind === "yt";
    })[0];
    return f
      ? meta(f).then(function (d) {
          return (d && d.thumb) || "";
        })
      : Promise.resolve("");
  }
  function enrich(g) {
    return Promise.all(
      g.all.map(function (e) {
        return meta(e).then(function (d) {
          if (!d) return;
          if (e.kind === "bsky") {
            if (d.title) e.text = d.title + " (@" + e.h + ")";
            return;
          }
          if (d.title) e.text = d.title + (d.by ? " — " + d.by : "");
        });
      }),
    );
  }
  /* pull every link out of the text and sort it into one list with a clean label (service + song / profile name where it can be worked out); whatever is left over becomes Notes */
  var PL = [
    [/(?:^|\.)open\.spotify\.com$/, "Spotify", 1, "spotify"],
    [/(?:^|\.)music\.youtube\.com$/, "YouTube Music", 1, "yt"],
    [/(?:^|\.)(?:youtube\.com|youtu\.be)$/, "YouTube", 1, "yt"],
    [/(?:^|\.)bandcamp\.com$/, "Bandcamp", 1, "bc"],
    [/(?:^|\.)soundcloud\.com$/, "SoundCloud", 1, "sc"],
    [/(?:^|\.)music\.apple\.com$/, "Apple Music", 1],
    [
      /(?:^|\.)(?:tidal\.com|deezer\.com|song\.link|album\.link|odesli\.co)$/,
      "Streaming",
      1,
    ],
    [/(?:^|\.)bsky\.app$/, "Bluesky", 0, "bsky"],
    [/(?:^|\.)(?:twitter\.com|x\.com)$/, "X", 0, "tw"],
    [/(?:^|\.)instagram\.com$/, "Instagram", 0, "ig"],
    [/(?:^|\.)tiktok\.com$/, "TikTok", 0, "tt"],
    [/(?:^|\.)(?:fluxer\.gg|discord\.gg|discord\.com)$/, "Discord", 0],
    [/(?:^|\.)twitch\.tv$/, "Twitch", 0, "twitch"],
    [/(?:^|\.)furaffinity\.net$/, "Fur Affinity", 0, "fa"],
    [/(?:^|\.)toyhou\.se$/, "Toyhouse", 0, "th"],
    [/(?:^|\.)carrd\.co$/, "Carrd", 0, "carrd"],
  ];
  function pn(v) {
    try {
      return decodeURIComponent(v);
    } catch (_) {
      return v;
    }
  }
  function sc(v) {
    return pn(v)
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, function (c) {
        return c.toUpperCase();
      });
  }
  function who(kind, u, h) {
    var U;
    try {
      U = new URL(u);
    } catch (_) {
      return {};
    }
    var p = U.pathname.split("/").filter(Boolean),
      a = p[0] || "",
      R =
        /^(i|home|intent|share|search|explore|p|reel|reels|stories|hashtag|watch|settings|login|about)$/i;
    if (kind === "bsky" && p[0] === "profile" && p[1])
      return { h: pn(p[1]), text: "@" + pn(p[1]) };
    if (
      (kind === "tw" || kind === "ig" || kind === "twitch") &&
      a &&
      !R.test(a)
    )
      return { text: "@" + pn(a) };
    if (kind === "tt" && a.charAt(0) === "@") return { text: pn(a) };
    if (kind === "fa" && p[0] === "user" && p[1]) return { text: pn(p[1]) };
    if (kind === "th" && a && !/^(world|browse|\.)/i.test(a))
      return { text: pn(a) };
    if (kind === "carrd" && h.split(".").length > 2)
      return { text: h.split(".")[0] };
    if (kind === "bc" && h.split(".").length > 2) {
      var t = h.split(".")[0],
        sl = p[1] ? sc(p[1]) : "";
      return { text: sl ? sl + " — " + t : t };
    }
    if (kind === "sc" && a)
      return { text: p[1] ? sc(p[1]) + " — " + sc(a) : sc(a) };
    return {};
  }
  function fmt(txt) {
    var re = /https?:\/\/[^\s<>"')\]]+/g,
      seen = {},
      u,
      h,
      i,
      lab,
      all = [],
      notes = txt
        .replace(re, " ")
        .replace(/[ \t]+/g, " ")
        .replace(/\s*\n\s*/g, "\n")
        .trim(),
      m = txt.match(re) || [];
    for (var k = 0; k < m.length && all.length < 12; k++) {
      u = m[k].replace(/[.,;!?]+$/, "");
      if (seen[u]) continue;
      seen[u] = 1;
      try {
        h = new URL(u).hostname.toLowerCase();
      } catch (_) {
        continue;
      }
      lab = null;
      for (i = 0; i < PL.length; i++)
        if (PL[i][0].test(h)) {
          lab = PL[i];
          break;
        }
      var label = lab ? lab[1] : h.replace(/^www\./, ""),
        kind = (lab && lab[3]) || "",
        w = who(kind, u, h),
        mu;
      if (kind === "spotify") {
        mu = /\/(track|album|playlist|artist|episode|show)\//i.exec(u);
        if (mu) label += " " + mu[1].toLowerCase();
      } else if (
        kind === "yt" &&
        /[?&]list=|\/playlist/i.test(u) &&
        !/[?&]v=/.test(u)
      )
        label += " playlist";
      all.push({
        url: u,
        label: label,
        text: w.text || label,
        kind: kind,
        h: w.h,
        music: lab ? lab[2] : 0,
      });
    }
    var ms = all.filter(function (e) {
        return e.music;
      }),
      so = all.filter(function (e) {
        return !e.music;
      });
    return { all: ms.concat(so), notes: notes };
  }
  function lines(g) {
    g.all.forEach(function (e) {
      var t = String(e.text).replace(/[\[\]]/g, function (c) {
          return c === "[" ? "(" : ")";
        }),
        uu = e.url.replace(/\(/g, "%28").replace(/\)/g, "%29");
      e.line =
        e.text === e.label
          ? "• [" + t + "](" + uu + ")"
          : "• " + e.label + " · [" + t + "](" + uu + ")";
    });
  }
  function jn(a) {
    var o = "",
      i;
    for (i = 0; i < a.length; i++) {
      if ((o + a[i].line + "\n").length > 1000) break;
      o += a[i].line + "\n";
    }
    return o.trim();
  }
  function cut(v, n) {
    v = String(v).trim();
    return v.length > n ? v.slice(0, n - 1) + "\u2026" : v;
  }
  btn.addEventListener("click", function () {
    err("");
    var n = f.n.value.trim(),
      u = f.u.value.trim(),
      l = f.l.value.trim();
    if (!n || !u || !l) {
      err("Please fill in all three boxes.");
      (!n ? f.n : !u ? f.u : f.l).focus();
      return;
    }
    try {
      var t = +localStorage.getItem("furrest-rr");
      if (t && Date.now() - t < 30000) {
        err("Please wait a few seconds before sending another request.");
        return;
      }
    } catch (_) {}
    btn.disabled = true;
    var old = btn.textContent;
    btn.textContent = "Sending\u2026";
    var g = fmt(l);
    Promise.all([enrich(g), thumb(g)])
      .then(function (rs) {
        var img = rs[1];
        lines(g);
        var fl = [
            { name: "Requested by", value: cut(n, 200) || "-", inline: true },
            { name: "Discord/Fluxer", value: cut(u, 200) || "-", inline: true },
          ],
          em;
        if (g.all.length) fl.push({ name: "LINKS", value: jn(g.all) });
        if (g.notes) fl.push({ name: "NOTES", value: cut(g.notes, 1000) });
        if (!g.all.length && !g.notes)
          fl.push({ name: "Request", value: cut(l, 1000) });
        em = {
          title: "\uD83C\uDFB6 New track request",
          color: 0x7f1fea,
          fields: fl,
          footer: { text: "Furrest Radio" },
          timestamp: new Date().toISOString(),
        };
        if (img) em.thumbnail = { url: img };
        return fetch(ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: "Furrest Radio Requests",
            allowed_mentions: { parse: [] },
            embeds: [em],
          }),
        });
      })
      .then(function (r) {
        if (!r.ok) throw new Error("http " + r.status);
        try {
          localStorage.setItem("furrest-rr", String(Date.now()));
        } catch (_) {}
        f.n.value = f.u.value = f.l.value = "";
        open();
      })
      .catch(function (x) {
        var c = /http (\d+)/.exec((x && x.message) || "");
        try {
          console.error("request failed", x);
        } catch (_) {}
        err(
          "Could not send your request" +
            (c ? " (error " + c[1] + ")" : " (network blocked)") +
            ".\nPlease try again in a moment.",
        );
      })
      .then(function () {
        btn.disabled = false;
        btn.textContent = old;
      });
  });
})();
