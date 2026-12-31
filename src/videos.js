// Videos in posts: mp4 or webm, only from staff and the admin.
//   POST /api/feed/video            the file as it is, sent before the post; gives { id }
//   GET  /api/feed/video/<id>       the file, whole or a part of it (players ask for parts)
// In R2: accounts/feed/videos/<name>.<mp4|webm>; metadata: { b: <account> }. An "id" is both parts.
import { json, staff } from "./accounts.js";
import { serveParts } from "./sounds.js";

const VIDEOS = "accounts/feed/videos/";
// Cloudflare takes 100 MB in one request
export const VIDEO_MAX = 95 * 1024 * 1024;
const ID = /^[0-9a-z]{24}\.(mp4|webm)$/;
const TYPES = { mp4: "video/mp4", webm: "video/webm" };

export const videoKey = (id) => VIDEOS + id;
export const mayVideo = (me, admin) => !!me && (admin || staff(me));
export const videoAddress = (video) => "/api/feed/video/" + video.id;

/* What it is by its content, never by its name; "" for anything else */
export function videoType(bytes) {
  const text = (at, length) => String.fromCharCode(...bytes.subarray(at, at + length));
  if (text(4, 4) === "ftyp" && !/^(M4A|M4B|heic|heix|mif1|msf1|avif|avis)/.test(text(8, 4)))
    return "mp4";
  return text(0, 4) === "\x1a\x45\xdf\xa3" ? "webm" : "";
}

// It goes straight to the storage, it is too large to be held here
export async function takeVideo(request, env, me, name) {
  const size = Number(request.headers.get("content-length"));
  const kind = new URL(request.url).searchParams.get("type") === "webm" ? "webm" : "mp4";
  if (!size || !request.body) return json({ error: "Bad request." }, 400);
  if (size > VIDEO_MAX) return json({ error: "Videos can be 95 MB at most." }, 413);
  const id = name + "." + kind;
  await env.ASSET_STORE.put(videoKey(id), request.body, {
    httpMetadata: { contentType: TYPES[kind] },
    customMetadata: { b: me.id },
  });
  const start = await env.ASSET_STORE.get(videoKey(id), { range: { offset: 0, length: 16 } });
  if (!start || videoType(new Uint8Array(await start.arrayBuffer())) !== kind) {
    await env.ASSET_STORE.delete(videoKey(id));
    return json({ error: "That video can't be used." }, 400);
  }
  return json({ id });
}

/* What a post keeps of it: { id, w, h, s }, or null when it isn't there or someone else's */
export async function readVideo(env, me, raw) {
  const { id, w, h, s } = raw || {};
  const side = (n) => Number.isInteger(n) && n > 0 && n <= 8192;
  if (!ID.test(id || "") || !side(w) || !side(h)) return null;
  const file = await env.ASSET_STORE.head(videoKey(id));
  if (!file || (file.customMetadata || {}).b !== me.id) return null;
  return { id, w, h, s: Math.min(86400, Math.max(0, Math.round(Number(s)) || 0)) };
}

export const serveVideo = (request, env, id) =>
  serveParts(request, env, ID.test(id) ? videoKey(id) : "");
