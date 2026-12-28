// Artist link-preview banners (1200 x 630 JPEGs). The admin panel draws them in the browser (Images & fonts tab -> "Artist link banners")
// and uploads them here; the Worker only stores and serves the saved pictures, which costs almost no CPU (drawing them in the Worker
// would blow through the Workers Free plan's 10 ms limit).
//   GET /embed/artist.jpg?artist=Name&v=<etag>   public: the saved banner (or the site's default preview image if there isn't one)
//   /api/admin/banners, /banner-data, /banner, /pic   used by the admin panel (see admin.js)
// R2: banners/<hash of the lower-cased name>.jpg with customMetadata { name, src }  (src = fingerprint of what was drawn, so the panel
// can tell which banners are out of date).
import { liveRows } from "./artists.js";
import { loadProfiles } from "./profiles.js";

export const BANNER_PATH = "/embed/artist.jpg";
const PREFIX = "banners/";
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_PIC = 8 * 1024 * 1024;
const lc = (s) => String(s).toLowerCase();
const squash = (s) => String(s || "").replace(/\s+/g, " ").trim();
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

async function keyFor(name) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(lc(squash(name))));
  return PREFIX + [...new Uint8Array(d)].slice(0, 10).map((b) => b.toString(16).padStart(2, "0")).join("") + ".jpg";
}

/* The saved banner's version stamp (changes whenever a new one is uploaded), or null if the artist has none. */
export async function bannerStamp(env, name) {
  try {
    if (!env.ASSET_STORE) return null;
    const o = await env.ASSET_STORE.head(await keyFor(name));
    return o ? String(o.etag || o.uploaded?.getTime?.() || "1").replace(/[^A-Za-z0-9]/g, "").slice(0, 24) : null;
  } catch (_) {
    return null;
  }
}

export async function dropBanner(env, name) {
  await env.ASSET_STORE.delete(await keyFor(name));
}

/* GET /embed/artist.jpg?artist=Name */
export async function serveBanner(request, env) {
  const url = new URL(request.url);
  const fallback = () => Response.redirect(url.origin + "/assets/icons/embed.png", 302);
  try {
    if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405 });
    const name = squash(url.searchParams.get("artist")).slice(0, 120);
    if (!name || !env.ASSET_STORE) return fallback();
    const o = await env.ASSET_STORE.get(await keyFor(name));
    if (!o) return fallback();
    return new Response(request.method === "HEAD" ? null : o.body, {
      headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400", etag: o.httpEtag, "x-content-type-options": "nosniff" },
    });
  } catch (_) {
    return fallback();
  }
}

/* GET /api/admin/banners -> { have: { "<lower-case name>": "<src fingerprint>" } } */
export async function describeBanners(env) {
  const have = {};
  let cursor;
  do {
    const l = await env.ASSET_STORE.list({ prefix: PREFIX, cursor, limit: 1000, include: ["customMetadata"] });
    for (const o of l.objects) {
      const m = o.customMetadata || {};
      if (m.name) have[lc(m.name)] = m.src || "";
    }
    cursor = l.truncated ? l.cursor : undefined;
  } while (cursor);
  return { have, count: Object.keys(have).length };
}

/* GET /api/admin/banner-data -> everything the panel needs to draw every artist's banner */
export async function bannerData(env, requestUrl) {
  const [rows, profiles] = await Promise.all([liveRows(env, requestUrl), loadProfiles(env, true)]);
  const artists = [];
  for (const row of rows.values()) {
    const p = profiles[lc(row[0])];
    artists.push({
      name: row[0],
      genres: String(row[1] || ""),
      songs: p && Array.isArray(p.songs) ? p.songs.map((s) => squash(s && s.n)).filter(Boolean).slice(0, 5) : [],
      pics: p ? [p.pic, p.img].filter(Boolean) : [],
    });
  }
  return { artists };
}

/* PUT /api/admin/banner?name=...&src=...  (body: the JPEG) */
export async function putBanner(request, env) {
  const u = new URL(request.url);
  const name = squash(u.searchParams.get("name")).slice(0, 120);
  const src = String(u.searchParams.get("src") || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
  if (!name) return json({ error: "Missing name" }, 400);
  if (Number(request.headers.get("content-length") || 0) > MAX_BYTES) return json({ error: "That picture is too big." }, 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_BYTES) return json({ error: "That picture is too big." }, 413);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return json({ error: "That isn't a JPEG." }, 400);
  await env.ASSET_STORE.put(await keyFor(name), bytes, { httpMetadata: { contentType: "image/jpeg" }, customMetadata: { name, src } });
  return json({ ok: true });
}

/* GET /api/admin/pic?url=https://...  -> the picture's bytes, from this site, so the panel can draw it on a canvas (other sites' pictures can't be read cross-origin) */
export async function proxyPic(request, env) {
  const raw = new URL(request.url).searchParams.get("url") || "";
  let u;
  try {
    u = new URL(raw);
  } catch (_) {
    return json({ error: "Bad link" }, 400);
  }
  if (u.protocol !== "https:") return json({ error: "Only https pictures" }, 400);
  // a picture uploaded in the admin panel is read straight from R2 (a Worker can't reliably fetch its own site)
  const own = u.host === new URL(request.url).host && /^\/assets\/artists\/[a-z0-9]{8}\.(png|jpg|webp|gif)$/.exec(u.pathname);
  if (own && env && env.ASSET_STORE) {
    const o = await env.ASSET_STORE.get("o" + u.pathname);
    if (!o) return json({ error: "Not a picture" }, 502);
    return new Response(o.body, { headers: { "content-type": (o.httpMetadata && o.httpMetadata.contentType) || "image/png", "cache-control": "private, max-age=600" } });
  }
  try {
    const r = await fetch(u.href, { signal: AbortSignal.timeout(8000), headers: { accept: "image/*" } });
    const type = r.headers.get("content-type") || "";
    if (!r.ok || !/^image\//i.test(type) || /svg/i.test(type)) return json({ error: "Not a picture" }, 502);
    const buf = await r.arrayBuffer();
    if (buf.byteLength > MAX_PIC) return json({ error: "Too big" }, 502);
    return new Response(buf, { headers: { "content-type": type, "cache-control": "private, max-age=600" } });
  } catch (_) {
    return json({ error: "Couldn't fetch the picture" }, 502);
  }
}
