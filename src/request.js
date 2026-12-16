const MAX = {
  name: 64,
  text: 1800,
  links: 8,
  title: 80
};

function social(v, hosts, base) {
  v = clean(v, 100);
  if (!v) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : "https://" + v);
    if (u.protocol === "https:" && hosts.includes(u.hostname.replace(/^www\./i, "").toLowerCase()) && !/\s/.test(v)) return {
      text: v.replace(/^https?:\/\//i, "").replace(/\/$/, ""),
      url: u.href
    };
  } catch (_) {}
  const h = v.replace(/^@/, "");
  return {
    text: v,
    url: /^[A-Za-z0-9._-]{1,60}$/.test(h) ? base + h : ""
  };
}

function songLink(v, ok, name) {
  v = clean(v, 400);
  if (!v) return {
    url: ""
  };
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : "https://" + v);
    if (u.protocol === "https:" && !/\s/.test(v) && ok.test(u.hostname.replace(/^www\./i, "").toLowerCase())) return {
      url: u.href
    };
  } catch (_) {}
  return {
    error: "That doesn't look like a " + name + " link."
  };
}

import { queueTrack } from "./submissions.js";

import { blockChecker, blockMessage } from "./blocklist.js";

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status: status,
  headers: {
    "content-type": "application/json",
    "cache-control": "no-store"
  }
});

const clean = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, n);

const prettySlug = s => {
  try {
    s = decodeURIComponent(s);
  } catch (_) {}
  return s.replace(/[-_]+/g, " ").trim();
};

const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"']+|(?:open\.spotify\.com|youtu\.be|(?:m\.|music\.)?youtube\.com)\/[^\s<>"']+/gi;

function extractLinks(text) {
  const links = [];
  const seen = new Set;
  const rest = text.replace(URL_RE, raw => {
    const trimmed = raw.replace(/[.,;:!?)\]}]+$/, "");
    const tail = raw.slice(trimmed.length);
    try {
      const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : "https://" + trimmed);
      if (u.protocol === "http:" || u.protocol === "https:") {
        const key = u.href;
        if (!seen.has(key)) {
          seen.add(key);
          links.push(u);
        }
      }
    } catch (_) {
      return raw;
    }
    return tail ? " " + tail : " ";
  });
  return {
    links: links,
    rest: rest.replace(/[ \t]+([.,;:!?])/g, "$1").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim()
  };
}

const host = u => u.hostname.replace(/^www\./i, "").toLowerCase();

function youtubeId(u) {
  const h = host(u);
  if (h === "youtu.be") return u.pathname.split("/")[1] || "";
  if (/(^|\.)youtube\.com$/.test(h)) {
    if (u.pathname === "/watch") return u.searchParams.get("v") || "";
    const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{6,})/);
    if (m) return m[1];
  }
  return "";
}

function classify(u) {
  const h = host(u);
  const parts = u.pathname.split("/").filter(Boolean);
  if (h === "open.spotify.com") {
    while (parts[0] && (/^intl-/.test(parts[0]) || parts[0] === "embed")) parts.shift();
    const kind = parts[0] || "";
    const label = {
      track: "Spotify Track",
      album: "Spotify Album",
      artist: "Spotify Artist",
      playlist: "Spotify Playlist",
      episode: "Spotify Episode",
      show: "Spotify Show"
    }[kind] || "Spotify";
    return {
      platform: "spotify",
      label: label,
      fallback: label.replace("Spotify ", "") + " link"
    };
  }
  if (h === "youtu.be" || /(^|\.)youtube\.com$/.test(h)) {
    const id = youtubeId(u);
    if (id) return {
      platform: "youtube",
      id: id,
      label: h === "music.youtube.com" ? "YouTube Music" : "YouTube",
      fallback: "YouTube video"
    };
    const at = parts.find(p => p.startsWith("@"));
    return {
      platform: "other",
      label: "YouTube",
      fallback: at || (parts[1] ? prettySlug(parts[1]) : "YouTube")
    };
  }
  if (h === "x.com" || h === "twitter.com" || h === "mobile.twitter.com") return {
    platform: "other",
    label: "X",
    fallback: parts[0] ? "@" + parts[0] : "X"
  };
  if (h === "bsky.app") return {
    platform: "other",
    label: "Bluesky",
    fallback: parts[0] === "profile" && parts[1] ? "@" + parts[1] : "Bluesky"
  };
  if (h === "instagram.com") return {
    platform: "other",
    label: "Instagram",
    fallback: parts[0] ? "@" + parts[0] : "Instagram"
  };
  if (h === "tiktok.com") return {
    platform: "other",
    label: "TikTok",
    fallback: parts[0] || "TikTok"
  };
  if (h === "twitch.tv") return {
    platform: "other",
    label: "Twitch",
    fallback: parts[0] || "Twitch"
  };
  if (h === "soundcloud.com") return {
    platform: "other",
    label: "SoundCloud",
    fallback: parts.length ? parts.map(prettySlug).slice(0, 2).join(" - ") : "SoundCloud"
  };
  if (h.endsWith(".bandcamp.com")) return {
    platform: "other",
    label: "Bandcamp",
    fallback: parts[1] ? prettySlug(parts[1]) : h.split(".")[0]
  };
  if (h === "music.apple.com") return {
    platform: "other",
    label: "Apple Music",
    fallback: "Apple Music"
  };
  if (h === "tidal.com" || h === "listen.tidal.com") return {
    platform: "other",
    label: "Tidal",
    fallback: "Tidal"
  };
  if (h === "deezer.com") return {
    platform: "other",
    label: "Deezer",
    fallback: "Deezer"
  };
  if (h === "twitter.com") return {
    platform: "other",
    label: "X",
    fallback: "X"
  };
  if (h === "vrchat.com") return {
    platform: "other",
    label: "VRChat",
    fallback: "VRChat"
  };
  if (h === "furaffinity.net") return {
    platform: "other",
    label: "Fur Affinity",
    fallback: parts[1] || "Fur Affinity"
  };
  if (h === "t.me") return {
    platform: "other",
    label: "Telegram",
    fallback: parts[0] ? "@" + parts[0] : "Telegram"
  };
  if (h === "twitch.tv") return {
    platform: "other",
    label: "Twitch",
    fallback: parts[0] || "Twitch"
  };
  return {
    platform: "other",
    label: h,
    fallback: h
  };
}

async function lookup(u, info) {
  const get = async endpoint => {
    const r = await fetch(endpoint, {
      signal: AbortSignal.timeout(3e3),
      headers: {
        accept: "application/json"
      }
    });
    if (!r.ok) throw new Error("oembed " + r.status);
    return r.json();
  };
  try {
    if (info.platform === "spotify") {
      const d = await get("https://open.spotify.com/oembed?url=" + encodeURIComponent(u.href));
      return {
        title: d.title,
        thumb: d.thumbnail_url
      };
    }
    if (info.platform === "youtube") {
      const watch = "https://www.youtube.com/watch?v=" + info.id;
      const d = await get("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(watch));
      return {
        title: d.title,
        thumb: d.thumbnail_url || "https://i.ytimg.com/vi/" + info.id + "/hqdefault.jpg"
      };
    }
  } catch (_) {
    if (info.platform === "youtube") return {
      thumb: "https://i.ytimg.com/vi/" + info.id + "/hqdefault.jpg"
    };
  }
  return {};
}

export async function parseTrack(text) {
  const {links: links, rest: rest} = extractLinks(text);
  const shown = links.slice(0, MAX.links);
  const infos = shown.map(classify);
  const found = await Promise.all(shown.map((u, i) => lookup(u, infos[i])));
  return {
    rest: rest,
    more: links.length - shown.length,
    links: shown.map((u, i) => ({
      label: infos[i].label,
      title: clean(found[i].title || infos[i].fallback, MAX.title) || infos[i].fallback,
      url: u.href
    }))
  };
}

export async function onRequestPost({request: request, env: env}) {
  const origin = request.headers.get("origin");
  if (origin) {
    const own = new URL(request.url).host;
    const extra = String(env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
    let ok = false;
    try {
      const oh = new URL(origin).host;
      ok = oh === own || extra.includes(origin) || extra.includes(oh);
    } catch (_) {}
    if (!ok) return json({
      ok: false,
      error: "Not allowed."
    }, 403);
  }
  if (!/application\/json/i.test(request.headers.get("content-type") || "")) return json({
    ok: false,
    error: "Bad request."
  }, 415);
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({
      ok: false,
      error: "Bad request."
    }, 400);
  }
  if (body && body.website) return json({
    ok: true
  });
  const name = clean(body && body.name, MAX.name);
  const bluesky = social(body && body.bluesky, [ "bsky.app" ], "https://bsky.app/profile/");
  const twitter = social(body && body.twitter, [ "x.com", "twitter.com", "mobile.twitter.com" ], "https://x.com/");
  if (!name) return json({
    ok: false,
    error: "Please add your name."
  }, 400);
  const ym = songLink(body && body.ytmusic, /^(music\.youtube\.com|youtube\.com|m\.youtube\.com|youtu\.be)$/, "YouTube Music");
  const sp = songLink(body && body.spotify, /^(open\.spotify\.com|spotify\.link)$/, "Spotify");
  if (ym.error || sp.error) return json({
    ok: false,
    error: ym.error || sp.error
  }, 400);
  if (!ym.url && !sp.url) return json({
    ok: false,
    error: "Please add a song link."
  }, 400);
  if (!env.ASSET_STORE) {
    console.error("ASSET_STORE (R2 bucket) is not bound");
    return json({
      ok: false,
      error: "Requests are not set up yet."
    }, 500);
  }
  try {
    const hit = (await blockChecker(env))(name);
    if (hit) return json({
      ok: false,
      error: blockMessage(hit)
    }, 403);
  } catch (_) {}
  let info;
  try {
    info = await parseTrack([ ym.url, sp.url ].filter(Boolean).join("\n"));
  } catch (_) {
    info = {
      rest: "",
      links: [ ym.url && {
        label: "YouTube Music",
        title: "Link",
        url: ym.url
      }, sp.url && {
        label: "Spotify",
        title: "Link",
        url: sp.url
      } ].filter(Boolean),
      more: 0
    };
  }
  const r = await queueTrack(env, {
    id: crypto.randomUUID(),
    at: Date.now(),
    kind: "track",
    name: name,
    bluesky: bluesky,
    twitter: twitter,
    note: info.rest.slice(0, 1800),
    links: info.links,
    more: info.more
  });
  if (r.error) return json({
    ok: false,
    error: r.error
  }, r.status || 500);
  return json({
    ok: true
  });
}

export function onRequest() {
  return json({
    ok: false,
    error: "Method not allowed."
  }, 405);
}
