// GET /embed/artist.png?artist=Name  ->  the artist's link-preview banner (1200 x 630 PNG), drawn on the fly:
// their cover art, name, genres and top songs on the site's starry background, with the logo. embed.js points og:image here.
// Layout: banner.js. Drawing: satori (layout -> SVG) and resvg (SVG -> PNG), both in vendor/ (no install step).
// Banners are cached (Cloudflare's cache, keyed by the whole URL, which carries a hash of what's on the banner), so each one is drawn once.
// If anything fails the request is sent on to the site's default preview image instead.
import renderSvg from "./vendor/satori.js";
import { Resvg, initWasm } from "./vendor/resvg.js";
import resvgWasm from "./vendor/resvg.wasm";
import { liveRows } from "./artists.js";
import { peekProfile } from "./profiles.js";
import { handleAsset } from "./admin.js";
import { bannerNode, bannerData, tidy, W, H, FONT } from "./banner.js";

export const BANNER_PATH = "/embed/artist.png";
export const BANNER_VERSION = 1; // bump when the layout in banner.js changes, so old banners are drawn again
const ACRONYMS = new Set(["EDM", "DNB", "IDM", "EBM", "DJ", "UK", "US", "OST", "VGM", "R&B", "LGBT", "NES"]);
const nice = (g) => g.toLowerCase().replace(/[a-z0-9&]+/g, (w) => (ACRONYMS.has(w.toUpperCase()) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)));
const HEX = /^[0-9a-f]{6}$/i;
const MAX_PIC = 6 * 1024 * 1024;
const PLACEHOLDER = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

let wasmReady;
const ensureWasm = () => (wasmReady = wasmReady || initWasm(resvgWasm));

const mix = (a, b, t) => {
  const p = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
};

function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// one of the site's own files (honours files swapped in the admin panel), as bytes
async function ownFile(request, env, path) {
  const r = await handleAsset(new Request(new URL(path, request.url), { method: "GET" }), env);
  if (!r.ok) throw new Error(path + " " + r.status);
  return new Uint8Array(await r.arrayBuffer());
}

let fontCache = null;
async function loadFont(request, env) {
  if (fontCache && Date.now() - fontCache.at < 3600e3) return fontCache.data;
  const data = (await ownFile(request, env, "/assets/fonts/Digitalt.woff")).buffer;
  fontCache = { at: Date.now(), data };
  return data;
}

// the cover: png / jpeg / gif only (resvg can't read webp); null when it can't be fetched or used
async function loadPic(url, origin) {
  try {
    const u = new URL(url, origin);
    if (u.protocol !== "https:" && u.origin !== origin) return null;
    const r = await fetch(u.href, { signal: AbortSignal.timeout(4000), headers: { accept: "image/png,image/jpeg,image/gif,image/*;q=0.5" } });
    if (!r.ok) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_PIC) return null;
    let mime = "";
    if (bytes[0] === 0x89 && bytes[1] === 0x50) mime = "image/png";
    else if (bytes[0] === 0xff && bytes[1] === 0xd8) mime = "image/jpeg";
    else if (bytes[0] === 0x47 && bytes[1] === 0x49) mime = "image/gif";
    return mime ? "data:" + mime + ";base64," + toBase64(bytes) : null;
  } catch (_) {
    return null;
  }
}

/* What the banner shows for an artist link, or null if there's no such artist / their name can't be drawn. Also used by embed.js to
   work out the banner's address, so it stays cheap (no pictures are fetched here). */
export async function bannerInfo(env, requestUrl, artist) {
  const q = tidy(artist).slice(0, 120);
  const row = (await liveRows(env, requestUrl)).get(q.toLowerCase());
  if (!row) return null;
  const p = env.ASSET_STORE ? await peekProfile(env, row[0]) : null;
  const d = bannerData(row[0], row[1], p && Array.isArray(p.songs) ? p.songs.map((s) => s && s.n) : [], nice);
  if (!d) return null;
  return { ...d, pics: p ? [p.pic, p.img].filter(Boolean) : [] };
}

/* The part of the banner's address that changes whenever what's on it changes, so chat apps fetch a fresh picture. */
export async function bannerKey(info, theme) {
  const s = JSON.stringify([BANNER_VERSION, info.name, info.genres, info.more, info.songs, info.pics, theme.bg, theme.accent]);
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function draw(request, env, info, theme) {
  await ensureWasm();
  const font = await loadFont(request, env);
  let pic = "";
  for (const u of info.pics) { pic = (await loadPic(u, new URL(request.url).origin)) || ""; if (pic) break; }
  let logo = "";
  try { logo = "data:image/png;base64," + toBase64(await ownFile(request, env, "/assets/icons/embed-logo.png")); } catch (_) {}
  const node = bannerNode({
    ...info, pic, logo, accent: "#" + theme.accent,
    bgTop: mix(theme.bg, theme.accent, 0.2), bg: "#" + theme.bg, bgLow: mix(theme.bg, "000000", 0.25),
  });
  const svg = await renderSvg(node, { width: W, height: H, fonts: [{ name: FONT, data: font, weight: 400, style: "normal" }] });
  return new Resvg(svg, { fitTo: { mode: "width", value: W } }).render().asPng();
}

export async function serveBanner(request, env, ctx) {
  const url = new URL(request.url);
  const fallback = () => Response.redirect(url.origin + "/assets/icons/embed.png", 302);
  try {
    if (request.method !== "GET") return new Response(null, { status: 405 });
    const bg = (url.searchParams.get("bg") || "").replace("#", ""), accent = (url.searchParams.get("ac") || "").replace("#", "");
    const theme = { bg: HEX.test(bg) ? bg : "140f43", accent: HEX.test(accent) ? accent : "7f1fea" };
    const cache = typeof caches !== "undefined" ? caches.default : null;
    const key = new Request(url.href, { method: "GET" });
    if (cache) { const hit = await cache.match(key).catch(() => null); if (hit) return hit; }
    const info = await bannerInfo(env, request.url, url.searchParams.get("artist") || "");
    if (!info) return fallback();
    const png = await draw(request, env, info, theme);
    const res = new Response(png, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
    if (cache) { const put = cache.put(key, res.clone()).catch(() => {}); ctx && ctx.waitUntil ? ctx.waitUntil(put) : await put; }
    return res;
  } catch (_) {
    return fallback();
  }
}
