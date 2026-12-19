// Finds an artist's picture on the other sites they are listed on, for the "Find on their other sites" button on the artist form.
// POST /api/admin/picfind  { links: { Bluesky, Bandcamp, SoundCloud, YouTube, "Apple Music", Tidal, Mixcloud, Website } }  (whatever is typed in the form)
//   -> { pictures: [ { source, url } ], notes: [ "Tidal: no picture found" ] }
// Bluesky is asked through its public API. The other sites are asked for their page, and the picture they put in the link preview (og:image) is used.
// Nothing is saved here: the admin picks one and it goes in the "custom profile picture link" box, which is saved with the profile as before.
// The Music Index request form has a public version: POST /api/picfind { links }  ->  { pictures: [ { source, url } ] }  (clicking the picture on the card).
import { userLink, cleanSocial, cleanWebsite } from "./artists.js";
import { spotifyArtistImage } from "./lookup.js";

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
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

/* An https link to a public web address (a name with a dot: no IP numbers, no localhost), or null. */
export function publicUrl(raw, hostRule) {
  let u;
  try {
    u = new URL(String(raw || "").trim());
  } catch (_) {
    return null;
  }
  const h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || u.href.length > 400) return null;
  if (!h.includes(".") || /^[\d.]+$/.test(h) || h.includes(":") || /(^|\.)(localhost|local|internal|lan)$/.test(h)) return null;
  if (hostRule && !hostRule.test(h)) return null;
  return u;
}

const decode = (s) => s.replace(/&amp;/gi, "&").replace(/&#0*38;/g, "&").replace(/&quot;/gi, '"').replace(/&#0*39;|&#x27;/gi, "'");

/* The link-preview picture named in a page's <meta> tags, as an https link (or ""). */
export function metaImage(html, base) {
  const tags = String(html).match(/<meta\b[^>]*>/gi) || [];
  for (const want of ["og:image:secure_url", "og:image", "twitter:image", "twitter:image:src"]) {
    for (const tag of tags) {
      const key = /(?:property|name)\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
      if (!key || (key[1] || key[2] || "").toLowerCase() !== want) continue;
      const c = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
      const v = c ? decode((c[1] || c[2] || "").trim()) : "";
      if (!v) continue;
      try {
        const u = new URL(v, base);
        if (u.protocol === "https:" && u.href.length <= MAX_URL) return u.href;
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

async function fromPage(source, u) {
  const res = await fetch(u.href, { redirect: "follow", signal: AbortSignal.timeout(7000), headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml", "accept-language": "en" } });
  if (!res.ok) throw new Error("the page answered " + res.status);
  const end = publicUrl(res.url || u.href, HOSTS[source]); // a redirect has to stay on a public address (and on the right site)
  if (!end) throw new Error("the page moved somewhere else");
  return metaImage(await readCapped(res, MAX_HTML), end.href);
}

async function fromBluesky(link) {
  const m = /^https:\/\/bsky\.app\/profile\/([^/?#]+)/.exec(link);
  if (!m) throw new Error("not a Bluesky profile link");
  const res = await fetch("https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=" + encodeURIComponent(m[1]), { signal: AbortSignal.timeout(7000), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(res.status === 400 ? "that account wasn't found" : "Bluesky answered " + res.status);
  const j = await res.json();
  const a = j && typeof j.avatar === "string" ? j.avatar : "";
  return /^https:\/\//.test(a) && a.length <= MAX_URL ? a : "";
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
    let v = String(raw).trim().slice(0, 400);
    if (source === "Spotify") {
      const m = /artist\/([A-Za-z0-9]{22})/.exec(v) || /^([A-Za-z0-9]{22})$/.exec(v);
      if (m) jobs.push([source, () => spotifyArtistImage(env, m[1])]);
      else notes.push(source + ": that isn't a Spotify artist link");
      continue;
    }
    v = source === "Website" ? cleanWebsite(v) || "" : userLink(source, v);
    const u = publicUrl(v, HOSTS[source]);
    if (u) jobs.push([source, () => fromPage(source, u)]);
    else notes.push(source + ": that isn't a web address I can open");
  }
  const settled = await Promise.allSettled(jobs.map(([, fn]) => fn()));
  const pictures = [];
  const seen = new Set();
  settled.forEach((r, i) => {
    const source = jobs[i][0];
    if (r.status === "rejected") notes.push(source + ": " + ((r.reason && r.reason.message) || "couldn't be read"));
    else if (!r.value) notes.push(source + ": no picture found");
    else if (!seen.has(r.value)) { seen.add(r.value); pictures.push({ source, url: r.value }); }
  });
  return { pictures, notes };
}

/* ---------------- public: POST /api/picfind (the picture on the Music Index request form) ---------------- */

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// one search every few seconds per visitor (best effort: it uses the edge cache, which isn't shared between locations)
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
    const extra = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    let ok = false;
    try {
      const oh = new URL(origin).host;
      ok = oh === own || extra.includes(origin) || extra.includes(oh);
    } catch (_) {}
    if (!ok) return json({ error: "Not allowed." }, 403);
  }
  if (!/application\/json/i.test(request.headers.get("content-type") || "")) return json({ error: "Bad request." }, 415);
  if (Number(request.headers.get("content-length") || 0) > 4096) return json({ error: "That's too much text." }, 413);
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
  for (const k of PIC_SOURCES) if (body.links && typeof body.links[k] === "string") links[k] = body.links[k].slice(0, 400);
  const r = await findPictures(links, env);
  return json({ pictures: r.pictures });
}
