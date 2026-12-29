// Artist link-preview banners (1200 x 630 JPEGs). The admin panel draws them in the browser and
// uploads them; drawing them here would blow the Workers Free plan's 10 ms CPU limit.
//   GET /embed/artist.jpg?artist=Name&v=<etag>   public: the banner, or the default preview image
//   /api/admin/banners, /banner-data, /banner, /pic   for the panel, see admin.js
// R2: banners/<hash of the lower-cased name>.jpg with customMetadata { name, src }.
// src is a fingerprint of what was drawn, so the panel can tell which ones are out of date.
import { liveRows } from "./artists.js";
import { loadProfiles } from "./profiles.js";

export const BANNER_PATH = "/embed/artist.jpg";
const PREFIX = "banners/";
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_PIC = 8 * 1024 * 1024;
const lower = (s) => String(s).toLowerCase();

const squash = (s) =>
  String(s || "")
    .replace(/\s+/g, " ")
    .trim();

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

async function keyFor(name) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(lower(squash(name)))
  );
  return (
    PREFIX +
    [...new Uint8Array(digest)]
      .slice(0, 10)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("") +
    ".jpg"
  );
}

/* Changes whenever a new banner is uploaded. null if there is none. */
export async function bannerStamp(env, name) {
  try {
    if (!env.ASSET_STORE) return null;
    const obj = await env.ASSET_STORE.head(await keyFor(name));
    return obj
      ? String(obj.etag || obj.uploaded?.getTime?.() || "1")
          .replace(/[^A-Za-z0-9]/g, "")
          .slice(0, 24)
      : null;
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
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response(null, { status: 405 });
    const name = squash(url.searchParams.get("artist")).slice(0, 120);
    if (!name || !env.ASSET_STORE) return fallback();
    const obj = await env.ASSET_STORE.get(await keyFor(name));
    if (!obj) return fallback();
    return new Response(request.method === "HEAD" ? null : obj.body, {
      headers: {
        "content-type": "image/jpeg",
        "cache-control": "public, max-age=86400",
        etag: obj.httpEtag,
        "x-content-type-options": "nosniff",
      },
    });
  } catch (_) {
    return fallback();
  }
}

/* GET /api/admin/banners -> { have: { "<lower-case name>": "<src>" }, count } */
export async function describeBanners(env) {
  const have = {};
  let cursor;
  do {
    const page = await env.ASSET_STORE.list({
      prefix: PREFIX,
      cursor,
      limit: 1000,
      include: ["customMetadata"],
    });
    for (const obj of page.objects) {
      const meta = obj.customMetadata || {};
      if (meta.name) have[lower(meta.name)] = meta.src || "";
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  return { have, count: Object.keys(have).length };
}

/* GET /api/admin/banner-data -> what the panel needs to draw every banner */
export async function bannerData(env, requestUrl) {
  const [rows, profiles] = await Promise.all([liveRows(env, requestUrl), loadProfiles(env, true)]);
  const artists = [];
  for (const row of rows.values()) {
    const profile = profiles[lower(row[0])];
    artists.push({
      name: row[0],
      genres: String(row[1] || ""),
      songs:
        profile && Array.isArray(profile.songs)
          ? profile.songs
              .map((song) => squash(song && song.n))
              .filter(Boolean)
              .slice(0, 5)
          : [],
      pics: profile ? [profile.pic, profile.img].filter(Boolean) : [],
    });
  }

  return { artists };
}

/* PUT /api/admin/banner?name=...&src=...  (body: the JPEG) */
export async function putBanner(request, env) {
  const url = new URL(request.url);
  const name = squash(url.searchParams.get("name")).slice(0, 120);
  const src = String(url.searchParams.get("src") || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 40);
  if (!name) return json({ error: "Missing name" }, 400);
  if (Number(request.headers.get("content-length") || 0) > MAX_BYTES)
    return json({ error: "That picture is too big." }, 413);

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_BYTES) return json({ error: "That picture is too big." }, 413);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8)
    return json({ error: "That isn't a JPEG." }, 400);
  await env.ASSET_STORE.put(await keyFor(name), bytes, {
    httpMetadata: { contentType: "image/jpeg" },
    customMetadata: { name, src },
  });
  return json({ ok: true });
}

/* GET /api/admin/pic?url=https://... -> the picture, from this site. The panel draws it on a
   canvas, which can't read pictures from other sites. */
export async function proxyPic(request, env) {
  const raw = new URL(request.url).searchParams.get("url") || "";
  let url;
  try {
    url = new URL(raw);
  } catch (_) {
    return json({ error: "Bad link" }, 400);
  }

  if (url.protocol !== "https:") return json({ error: "Only https pictures" }, 400);

  // our own uploads come straight from R2: a Worker can't reliably fetch its own site
  const own =
    url.host === new URL(request.url).host &&
    /^\/assets\/artists\/[a-z0-9]{8}\.(png|jpg|webp|gif)$/.exec(url.pathname);
  if (own && env && env.ASSET_STORE) {
    const obj = await env.ASSET_STORE.get("o" + url.pathname);
    if (!obj) return json({ error: "Not a picture" }, 502);
    return new Response(obj.body, {
      headers: {
        "content-type": (obj.httpMetadata && obj.httpMetadata.contentType) || "image/png",
        "cache-control": "private, max-age=600",
      },
    });
  }

  try {
    const res = await fetch(url.href, {
      signal: AbortSignal.timeout(8000),
      headers: { accept: "image/*" },
    });
    const type = res.headers.get("content-type") || "";
    if (!res.ok || !/^image\//i.test(type) || /svg/i.test(type))
      return json({ error: "Not a picture" }, 502);
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_PIC) return json({ error: "Too big" }, 502);
    return new Response(buf, {
      headers: { "content-type": type, "cache-control": "private, max-age=600" },
    });
  } catch (_) {
    return json({ error: "Couldn't fetch the picture" }, 502);
  }
}
