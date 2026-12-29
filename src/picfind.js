// "Find on their other sites" on the artist form: an artist's picture on the sites they are listed on.
//   POST /api/admin/picfind  { links: { Bluesky, Bandcamp, SoundCloud, ..., Website } }
//     -> { pictures: [{ source, url }], notes: ["Tidal: no picture found"] }
//   POST /api/picfind        public version for the request form, without the notes
// Bluesky has a public API; for the others we read the page's og:image. Nothing is saved here.
import { userLink, cleanSocial, cleanWebsite } from "./artists.js";
import { spotifyArtistImage } from "./lookup.js";

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const MAX_URL = 500; // the profile's picture link can't be longer (see profiles.js)
const MAX_HTML = 400 * 1024;

const HOSTS = {
  Spotify: null, // asked through the Spotify app, not the page
  SoundCloud: /(^|\.)soundcloud\.com$/i,
  YouTube: /(^|\.)(youtube\.com|youtu\.be)$/i,
  "Apple Music": /(^|\.)music\.apple\.com$/i,
  Tidal: /(^|\.)tidal\.com$/i,
  Mixcloud: /(^|\.)mixcloud\.com$/i,
  Bandcamp: null, // artists can have their own domain
  Website: null,
};

export const PIC_SOURCES = ["Bluesky", ...Object.keys(HOSTS)];

/* SSRF guard: only https links to a public host name (no IP numbers, no localhost), else null */
export function publicUrl(raw, hostRule) {
  let url;
  try {
    url = new URL(String(raw || "").trim());
  } catch (_) {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || url.href.length > 400)
    return null;
  if (
    !host.includes(".") ||
    /^[\d.]+$/.test(host) ||
    host.includes(":") ||
    /(^|\.)(localhost|local|internal|lan)$/.test(host)
  )
    return null;

  if (hostRule && !hostRule.test(host)) return null;
  return url;
}

const decode = (s) =>
  s
    .replace(/&amp;/gi, "&")
    .replace(/&#0*38;/g, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&#x27;/gi, "'");

/* The page's link-preview picture as an https link, or "" */
export function metaImage(html, base) {
  const tags = String(html).match(/<meta\b[^>]*>/gi) || [];
  for (const want of ["og:image:secure_url", "og:image", "twitter:image", "twitter:image:src"]) {
    for (const tag of tags) {
      const key = /(?:property|name)\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
      if (!key || (key[1] || key[2] || "").toLowerCase() !== want) continue;
      const content = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
      const link = content ? decode((content[1] || content[2] || "").trim()) : "";
      if (!link) continue;
      try {
        const url = new URL(link, base);
        if (url.protocol === "https:" && url.href.length <= MAX_URL) return url.href;
      } catch (_) {}
    }
  }
  return "";
}

export async function readCapped(res, max) {
  const reader = res.body && res.body.getReader();
  if (!reader) return (await res.text()).slice(0, max);

  const dec = new TextDecoder();
  let out = "";
  while (out.length < max) {
    const { done, value } = await reader.read();
    if (done) break;
    out += dec.decode(value, { stream: true });
  }

  reader.cancel().catch(() => {});
  return out;
}

async function fromPage(source, url) {
  const res = await fetch(url.href, {
    redirect: "follow",
    signal: AbortSignal.timeout(7000),
    headers: {
      "user-agent": UA,
      accept: "text/html,application/xhtml+xml",
      "accept-language": "en",
    },
  });

  if (!res.ok) throw new Error("the page answered " + res.status);

  // a redirect has to stay on a public address, and on the right site
  const end = publicUrl(res.url || url.href, HOSTS[source]);
  if (!end) throw new Error("the page moved somewhere else");
  return metaImage(await readCapped(res, MAX_HTML), end.href);
}

async function fromBluesky(link) {
  const match = /^https:\/\/bsky\.app\/profile\/([^/?#]+)/.exec(link);
  if (!match) throw new Error("not a Bluesky profile link");

  const res = await fetch(
    "https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=" +
      encodeURIComponent(match[1]),
    { signal: AbortSignal.timeout(7000), headers: { accept: "application/json" } }
  );

  if (!res.ok)
    throw new Error(
      res.status === 400 ? "that account wasn't found" : "Bluesky answered " + res.status
    );

  const profile = await res.json();
  const avatar = profile && typeof profile.avatar === "string" ? profile.avatar : "";
  return /^https:\/\//.test(avatar) && avatar.length <= MAX_URL ? avatar : "";
}

export async function findPictures(links, env) {
  const jobs = [];
  const notes = [];
  const given = links && typeof links === "object" ? links : {};
  const bsky = cleanSocial("Bluesky", given.Bluesky);
  if (bsky) jobs.push(["Bluesky", () => fromBluesky(bsky)]);

  for (const source of Object.keys(HOSTS)) {
    const raw = given[source];
    if (!raw || typeof raw !== "string") continue;

    let link = String(raw).trim().slice(0, 400);
    if (source === "Spotify") {
      const match = /artist\/([A-Za-z0-9]{22})/.exec(link) || /^([A-Za-z0-9]{22})$/.exec(link);
      if (match) jobs.push([source, () => spotifyArtistImage(env, match[1])]);
      else notes.push(source + ": that isn't a Spotify artist link");
      continue;
    }

    link = source === "Website" ? cleanWebsite(link) || "" : userLink(source, link);
    const url = publicUrl(link, HOSTS[source]);
    if (url) jobs.push([source, () => fromPage(source, url)]);
    else notes.push(source + ": that isn't a web address I can open");
  }

  const settled = await Promise.allSettled(jobs.map(([, fn]) => fn()));
  const pictures = [];
  const seen = new Set();
  settled.forEach((result, i) => {
    const source = jobs[i][0];
    if (result.status === "rejected")
      notes.push(source + ": " + ((result.reason && result.reason.message) || "couldn't be read"));
    else if (!result.value) notes.push(source + ": no picture found");
    else if (!seen.has(result.value)) {
      seen.add(result.value);
      pictures.push({ source, url: result.value });
    }
  });

  return { pictures, notes };
}

/* ---- Public: POST /api/picfind ---- */

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

// One search every few seconds per visitor. Best effort: the edge cache is per location.
async function tooSoon(request) {
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (!ip || typeof caches === "undefined" || !caches.default) return false;
  const key = new Request("https://picfind.invalid/" + encodeURIComponent(ip));
  try {
    if (await caches.default.match(key)) return true;
    await caches.default.put(key, new Response("1", { headers: { "cache-control": "max-age=4" } }));
  } catch (_) {}
  return false;
}

export async function onPublicPicfind({ request, env }) {
  const origin = request.headers.get("origin");
  if (origin) {
    const own = new URL(request.url).host;
    const extra = String(env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    let ok = false;
    try {
      const originHost = new URL(origin).host;
      ok = originHost === own || extra.includes(origin) || extra.includes(originHost);
    } catch (_) {}
    if (!ok) return json({ error: "Not allowed." }, 403);
  }

  if (!/application\/json/i.test(request.headers.get("content-type") || ""))
    return json({ error: "Bad request." }, 415);
  if (Number(request.headers.get("content-length") || 0) > 4096)
    return json({ error: "That's too much text." }, 413);

  let body;
  try {
    const text = await request.text();
    if (text.length > 4096) return json({ error: "That's too much text." }, 413);
    body = JSON.parse(text);
  } catch (_) {
    return json({ error: "Bad request." }, 400);
  }

  if (!body || typeof body !== "object") return json({ error: "Bad request." }, 400);
  if (await tooSoon(request)) return json({ error: "Please wait a moment and try again." }, 429);

  const links = {};
  for (const source of PIC_SOURCES)
    if (body.links && typeof body.links[source] === "string")
      links[source] = body.links[source].slice(0, 400);
  const found = await findPictures(links, env);
  return json({ pictures: found.pictures });
}
