const MAX = { name: 64, genre: 60, text: 1800, links: 8, title: 80, body: 8 * 1024 };
// Song requests from the Radio page (POST /api/request). They wait in the admin queue.

// One of the song link boxes -> { url } on the right site, or { error }
function songLink(link, allowed, name) {
  link = clean(link, 400);
  if (!link) return { url: "" };
  try {
    const url = new URL(/^https?:\/\//i.test(link) ? link : "https://" + link);
    if (
      url.protocol === "https:" &&
      !/\s/.test(link) &&
      allowed.test(url.hostname.replace(/^www\./i, "").toLowerCase())
    )
      return { url: ytmLink(url.href) };
  } catch (_) {}

  return { error: "That doesn't look like a " + name + " link." };
}

import { queueTrack } from "./submissions.js";
import { ytmLink } from "./profiles.js";
import { blockChecker, blockMessage } from "./blocklist.js";
import { sameSite, tooManyTries, tooManySends } from "./forms.js";

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const clean = (s, n) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, n);

const prettySlug = (slug) => {
  try {
    slug = decodeURIComponent(slug);
  } catch (_) {}
  return slug.replace(/[-_]+/g, " ").trim();
};

const URL_RE =
  /(?:https?:\/\/|www\.)[^\s<>"']+|(?:open\.spotify\.com|youtu\.be|(?:m\.|music\.)?youtube\.com)\/[^\s<>"']+/gi;

function extractLinks(text) {
  const links = [];
  const seen = new Set();
  const rest = text.replace(URL_RE, (raw) => {
    const trimmed = raw.replace(/[.,;:!?)\]}]+$/, "");
    const tail = raw.slice(trimmed.length);
    try {
      const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : "https://" + trimmed);
      if (url.protocol === "http:" || url.protocol === "https:") {
        const key = url.href;
        if (!seen.has(key)) {
          seen.add(key);
          links.push(url);
        }
      }
    } catch (_) {
      return raw;
    }

    return tail ? " " + tail : " ";
  });

  return {
    links,
    rest: rest
      .replace(/[ \t]+([.,;:!?])/g, "$1")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  };
}

const host = (url) => url.hostname.replace(/^www\./i, "").toLowerCase();

function youtubeId(url) {
  const site = host(url);
  if (site === "youtu.be") return url.pathname.split("/")[1] || "";
  if (/(^|\.)youtube\.com$/.test(site)) {
    if (url.pathname === "/watch") return url.searchParams.get("v") || "";
    const match = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{6,})/);
    if (match) return match[1];
  }

  return "";
}

function classify(url) {
  const site = host(url);
  const parts = url.pathname.split("/").filter(Boolean);

  if (site === "open.spotify.com") {
    while (parts[0] && (/^intl-/.test(parts[0]) || parts[0] === "embed")) parts.shift();
    const kind = parts[0] || "";
    const label =
      {
        track: "Spotify Track",
        album: "Spotify Album",
        artist: "Spotify Artist",
        playlist: "Spotify Playlist",
        episode: "Spotify Episode",
        show: "Spotify Show",
      }[kind] || "Spotify";

    return { platform: "spotify", label, fallback: label.replace("Spotify ", "") + " link" };
  }

  if (site === "youtu.be" || /(^|\.)youtube\.com$/.test(site)) {
    const id = youtubeId(url);
    if (id)
      return {
        platform: "youtube",
        id,
        label: site === "music.youtube.com" ? "YouTube Music" : "YouTube",
        fallback: "YouTube video",
      };

    const at = parts.find((p) => p.startsWith("@"));
    return {
      platform: "other",
      label: "YouTube",
      fallback: at || (parts[1] ? prettySlug(parts[1]) : "YouTube"),
    };
  }

  if (site === "x.com" || site === "twitter.com" || site === "mobile.twitter.com")
    return { platform: "other", label: "X", fallback: parts[0] ? "@" + parts[0] : "X" };
  if (site === "bsky.app")
    return {
      platform: "other",
      label: "Bluesky",
      fallback: parts[0] === "profile" && parts[1] ? "@" + parts[1] : "Bluesky",
    };

  if (site === "instagram.com")
    return {
      platform: "other",
      label: "Instagram",
      fallback: parts[0] ? "@" + parts[0] : "Instagram",
    };

  if (site === "tiktok.com")
    return { platform: "other", label: "TikTok", fallback: parts[0] || "TikTok" };
  if (site === "twitch.tv")
    return { platform: "other", label: "Twitch", fallback: parts[0] || "Twitch" };
  if (site === "soundcloud.com")
    return {
      platform: "other",
      label: "SoundCloud",
      fallback: parts.length ? parts.map(prettySlug).slice(0, 2).join(" - ") : "SoundCloud",
    };

  if (site.endsWith(".bandcamp.com"))
    return {
      platform: "other",
      label: "Bandcamp",
      fallback: parts[1] ? prettySlug(parts[1]) : site.split(".")[0],
    };

  if (site === "music.apple.com")
    return { platform: "other", label: "Apple Music", fallback: "Apple Music" };
  if (site === "tidal.com" || site === "listen.tidal.com" || site === "link.tidal.com") {
    const type = (parts[0] === "browse" ? parts[1] : parts[0]) || "";
    const kind = {
      track: "Track",
      album: "Album",
      playlist: "Playlist",
      video: "Video",
      mix: "Mix",
      artist: "Artist",
    }[type];
    return { platform: "other", label: "Tidal", fallback: kind ? kind + " link" : "Tidal link" };
  }

  if (site === "deezer.com") return { platform: "other", label: "Deezer", fallback: "Deezer" };
  if (site === "twitter.com") return { platform: "other", label: "X", fallback: "X" };
  if (site === "vrchat.com") return { platform: "other", label: "VRChat", fallback: "VRChat" };
  if (site === "furaffinity.net")
    return { platform: "other", label: "Fur Affinity", fallback: parts[1] || "Fur Affinity" };
  if (site === "t.me")
    return {
      platform: "other",
      label: "Telegram",
      fallback: parts[0] ? "@" + parts[0] : "Telegram",
    };

  if (site === "twitch.tv")
    return { platform: "other", label: "Twitch", fallback: parts[0] || "Twitch" };
  return { platform: "other", label: site, fallback: site };
}

async function lookup(url, info) {
  const get = async (endpoint) => {
    const res = await fetch(endpoint, {
      signal: AbortSignal.timeout(3000),
      headers: { accept: "application/json" },
    });
    if (!res.ok) throw new Error("oembed " + res.status);
    return res.json();
  };
  try {
    if (info.platform === "spotify") {
      const data = await get("https://open.spotify.com/oembed?url=" + encodeURIComponent(url.href));
      return { title: data.title, thumb: data.thumbnail_url };
    }
    if (info.platform === "youtube") {
      const watch = "https://www.youtube.com/watch?v=" + info.id;
      const data = await get(
        "https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(watch)
      );
      return {
        title: data.title,
        thumb: data.thumbnail_url || "https://i.ytimg.com/vi/" + info.id + "/hqdefault.jpg",
      };
    }
  } catch (_) {
    if (info.platform === "youtube")
      return { thumb: "https://i.ytimg.com/vi/" + info.id + "/hqdefault.jpg" };
  }
  return {};
}

/* Splits a request into its links (with titles) and the remaining text */
export async function parseTrack(text) {
  const { links, rest } = extractLinks(text);
  const shown = links.slice(0, MAX.links);
  const infos = shown.map(classify);
  const found = await Promise.all(shown.map((url, i) => lookup(url, infos[i])));
  return {
    rest,
    more: links.length - shown.length,
    links: shown.map((url, i) => ({
      label: infos[i].label,
      title: clean(found[i].title || infos[i].fallback, MAX.title) || infos[i].fallback,
      url: ytmLink(url.href),
    })),
  };
}

export async function onRequestPost({ request, env, isAdmin }) {
  if (!sameSite(request, env)) return json({ ok: false, error: "Not allowed." }, 403);

  if (!/application\/json/i.test(request.headers.get("content-type") || ""))
    return json({ ok: false, error: "Bad request." }, 415);
  if (Number(request.headers.get("content-length") || 0) > MAX.body)
    return json({ ok: false, error: "That's too much text." }, 413);

  const flood = await tooManyTries(request, env, "request", isAdmin);
  if (flood) return json({ ok: false, error: flood }, 429);

  let body;
  try {
    const text = await request.text();
    if (text.length > MAX.body) return json({ ok: false, error: "That's too much text." }, 413);
    body = JSON.parse(text);
  } catch (_) {
    return json({ ok: false, error: "Bad request." }, 400);
  }

  if (body && body.website) return json({ ok: true });

  const name = clean(body && body.name, MAX.name);
  if (!name) return json({ ok: false, error: "Please add your name." }, 400);

  const youtube = songLink(
    body && body.ytmusic,
    /^(music\.youtube\.com|youtube\.com|m\.youtube\.com|youtu\.be)$/,
    "YouTube Music"
  );

  const spotify = songLink(body && body.spotify, /^(open\.spotify\.com|spotify\.link)$/, "Spotify");
  const tidal = songLink(
    body && body.tidal,
    /^(tidal\.com|listen\.tidal\.com|link\.tidal\.com)$/,
    "Tidal"
  );

  if (youtube.error || spotify.error || tidal.error)
    return json({ ok: false, error: youtube.error || spotify.error || tidal.error }, 400);
  if (!youtube.url && !spotify.url && !tidal.url)
    return json({ ok: false, error: "Please add a song link." }, 400);

  if (!env.ASSET_STORE) {
    console.error("ASSET_STORE (R2 bucket) is not bound");
    return json({ ok: false, error: "Requests are not set up yet." }, 500);
  }

  try {
    const hit = (await blockChecker(env))(name);
    if (hit) return json({ ok: false, error: blockMessage(hit) }, 403);
  } catch (_) {}

  const limit = await tooManySends(request, env, "request", isAdmin);
  if (limit) return json({ ok: false, error: limit }, 429);

  let info;
  try {
    info = await parseTrack([youtube.url, spotify.url, tidal.url].filter(Boolean).join("\n"));
  } catch (_) {
    info = {
      rest: "",
      links: [
        youtube.url && { label: "YouTube Music", title: "Link", url: youtube.url },
        spotify.url && { label: "Spotify", title: "Link", url: spotify.url },
        tidal.url && { label: "Tidal", title: "Link", url: tidal.url },
      ].filter(Boolean),
      more: 0,
    };
  }

  const genre = clean(body && body.genre, MAX.genre).replace(/\s+/g, " ");
  const result = await queueTrack(env, {
    id: crypto.randomUUID(),
    at: Date.now(),
    kind: "track",
    name,
    note: info.rest.slice(0, 1800),
    links: info.links,
    more: info.more,
    ...(genre ? { genre } : {}),
  });

  if (result.error) return json({ ok: false, error: result.error }, result.status || 500);
  return json({ ok: true });
}

export function onRequest() {
  return json({ ok: false, error: "Method not allowed." }, 405);
}
