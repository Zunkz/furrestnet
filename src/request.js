

const MAX = { name: 64, username: 64, text: 1800, links: 8, title: 80 };
const COLOR = 0x7f1fea;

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

const escMd = (s) => s.replace(/([\\*_~`|>\[\]()#-])/g, "\\$1");

const prettySlug = (s) => {
  try {
    s = decodeURIComponent(s);
  } catch (_) {}
  return s.replace(/[-_]+/g, " ").trim();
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
  return { links, rest: rest.replace(/[ \t]+([.,;:!?])/g, "$1").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() };
}

const host = (u) => u.hostname.replace(/^www\./i, "").toLowerCase();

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
    const label = { track: "Spotify Track", album: "Spotify Album", artist: "Spotify Artist", playlist: "Spotify Playlist", episode: "Spotify Episode", show: "Spotify Show" }[kind] || "Spotify";
    return { platform: "spotify", label, fallback: label.replace("Spotify ", "") + " link" };
  }
  if (h === "youtu.be" || /(^|\.)youtube\.com$/.test(h)) {
    const id = youtubeId(u);
    if (id) return { platform: "youtube", id, label: h === "music.youtube.com" ? "YouTube Music" : "YouTube", fallback: "YouTube video" };
    const at = parts.find((p) => p.startsWith("@"));
    return { platform: "other", label: "YouTube", fallback: at || (parts[1] ? prettySlug(parts[1]) : "YouTube") };
  }
  if (h === "x.com" || h === "twitter.com" || h === "mobile.twitter.com")
    return { platform: "other", label: "X", fallback: parts[0] ? "@" + parts[0] : "X" };
  if (h === "bsky.app")
    return { platform: "other", label: "Bluesky", fallback: parts[0] === "profile" && parts[1] ? "@" + parts[1] : "Bluesky" };
  if (h === "instagram.com") return { platform: "other", label: "Instagram", fallback: parts[0] ? "@" + parts[0] : "Instagram" };
  if (h === "tiktok.com") return { platform: "other", label: "TikTok", fallback: parts[0] || "TikTok" };
  if (h === "twitch.tv") return { platform: "other", label: "Twitch", fallback: parts[0] || "Twitch" };
  if (h === "soundcloud.com")
    return { platform: "other", label: "SoundCloud", fallback: parts.length ? parts.map(prettySlug).slice(0, 2).join(" - ") : "SoundCloud" };
  if (h.endsWith(".bandcamp.com"))
    return { platform: "other", label: "Bandcamp", fallback: parts[1] ? prettySlug(parts[1]) : h.split(".")[0] };
  if (h === "music.apple.com") return { platform: "other", label: "Apple Music", fallback: "Apple Music" };
  if (h === "tidal.com" || h === "listen.tidal.com") return { platform: "other", label: "Tidal", fallback: "Tidal" };
  if (h === "deezer.com") return { platform: "other", label: "Deezer", fallback: "Deezer" };
  if (h === "twitter.com") return { platform: "other", label: "X", fallback: "X" };
  if (h === "vrchat.com") return { platform: "other", label: "VRChat", fallback: "VRChat" };
  if (h === "furaffinity.net") return { platform: "other", label: "Fur Affinity", fallback: parts[1] || "Fur Affinity" };
  if (h === "t.me") return { platform: "other", label: "Telegram", fallback: parts[0] ? "@" + parts[0] : "Telegram" };
  if (h === "twitch.tv") return { platform: "other", label: "Twitch", fallback: parts[0] || "Twitch" };
  return { platform: "other", label: h, fallback: h };
}

async function lookup(u, info) {
  const get = async (endpoint) => {
    const r = await fetch(endpoint, { signal: AbortSignal.timeout(3000), headers: { accept: "application/json" } });
    if (!r.ok) throw new Error("oembed " + r.status);
    return r.json();
  };
  try {
    if (info.platform === "spotify") {
      const d = await get("https://open.spotify.com/oembed?url=" + encodeURIComponent(u.href));
      return { title: d.title, thumb: d.thumbnail_url };
    }
    if (info.platform === "youtube") {
      const watch = "https://www.youtube.com/watch?v=" + info.id;
      const d = await get("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(watch));
      return { title: d.title, thumb: d.thumbnail_url || "https://i.ytimg.com/vi/" + info.id + "/hqdefault.jpg" };
    }
  } catch (_) {
    if (info.platform === "youtube") return { thumb: "https://i.ytimg.com/vi/" + info.id + "/hqdefault.jpg" };
  }
  return {};
}

const safeUrl = (u) => u.href.replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/</g, "%3C").replace(/>/g, "%3E");

export async function onRequestPost({ request, env }) {

  const hook = String(env.DISCORD_WEBHOOK_URL || "")
    .trim()
    .replace(/^["'\u201c\u2018]+|["'\u201d\u2019]+$/g, "")
    .trim();
  if (!hook) {
    console.error("DISCORD_WEBHOOK_URL is not set");
    return json({ ok: false, error: "Requests are not set up yet." }, 500);
  }
  let hookOk = false;
  try {
    const hu = new URL(hook);
    hookOk = hu.protocol === "https:" && /^(?:(?:ptb|canary)\.)?discord(?:app)?\.com$/.test(hu.hostname) && hu.pathname.indexOf("/api/webhooks/") === 0;
  } catch (_) {}
  if (!hookOk) {
    console.error("DISCORD_WEBHOOK_URL is set but is not a valid Discord webhook URL (it should start with https://discord.com/api/webhooks/)");
    return json({ ok: false, error: "Requests aren't set up correctly yet." }, 500);
  }

  const origin = request.headers.get("origin");
  if (origin) {
    const own = new URL(request.url).host;
    const extra = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    let ok = false;
    try {
      const oh = new URL(origin).host;
      ok = oh === own || extra.includes(origin) || extra.includes(oh);
    } catch (_) {}
    if (!ok) return json({ ok: false, error: "Not allowed." }, 403);
  }
  if (!/application\/json/i.test(request.headers.get("content-type") || "")) return json({ ok: false, error: "Bad request." }, 415);

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, error: "Bad request." }, 400);
  }

  if (body && body.website) return json({ ok: true });

  const name = clean(body && body.name, MAX.name);
  const username = clean(body && body.username, MAX.username);
  const text = clean(body && body.request, MAX.text);
  if (!name) return json({ ok: false, error: "Please add your name." }, 400);
  if (!text) return json({ ok: false, error: "Please add a track or a link." }, 400);

  const { links, rest } = extractLinks(text);
  const shown = links.slice(0, MAX.links);

  const infos = shown.map(classify);
  const found = await Promise.all(shown.map((u, i) => lookup(u, infos[i])));

  const lines = shown.map((u, i) => {
    const title = clean(found[i].title || infos[i].fallback, MAX.title).replace(/[\[\]]/g, "") || infos[i].fallback;
    return "**" + escMd(infos[i].label) + "** · [" + escMd(title) + "](" + safeUrl(u) + ")";
  });
  if (links.length > shown.length) lines.push("*+" + (links.length - shown.length) + " more link(s) not shown*");

  let thumb = "";
  for (let i = 0; i < shown.length; i++) {
    if ((infos[i].platform === "spotify" || infos[i].platform === "youtube") && found[i].thumb) {
      thumb = found[i].thumb;
      break;
    }
  }

  const fields = [
    { name: "Name", value: escMd(name) || "-", inline: true },
    { name: "Username", value: username ? escMd(username) : "-", inline: true },
  ];
  let chunk = "";
  let first = true;
  const flush = () => {
    if (chunk) fields.push({ name: first ? "Links" : "Links (cont.)", value: chunk, inline: false });
    first = false;
    chunk = "";
  };
  for (const l of lines) {
    if (chunk && (chunk + "\n" + l).length > 1000) flush();
    chunk = chunk ? chunk + "\n" + l : l.slice(0, 1000);
  }
  flush();

  const embed = {
    title: "New track request",
    description: rest ? escMd(rest).slice(0, 2000) : "*(no message, links only)*",
    color: COLOR,
    fields,
    footer: { text: "The Furrest · Track request" },
    timestamp: new Date().toISOString(),
  };
  if (thumb) embed.thumbnail = { url: thumb };

  let res;
  try {
    res = await fetch(hook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        username: "The Furrest Requests",
        embeds: [embed],
        allowed_mentions: { parse: [] } ,
      }),
    });
  } catch (e) {
    console.error("Discord fetch failed: " + (e && e.name));
    return json({ ok: false, error: "Couldn't reach Discord. Try again in a moment." }, 502);
  }
  if (res.status === 429) return json({ ok: false, error: "Lots of requests right now. Try again in a minute." }, 503);
  if (!res.ok) {
    console.error("Discord webhook answered " + res.status);
    return json({ ok: false, error: "Couldn't send your request. Try again later." }, 502);
  }
  return json({ ok: true });
}

export function onRequest() {
  return json({ ok: false, error: "Method not allowed." }, 405);
}
