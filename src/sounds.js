// Audio files in posts: mp3, m4a, aac, ogg, wav or flac, 2 MB at most.
//   GET /api/feed/sound?id=   the file, whole or a part of it (players ask for parts)
// In R2: accounts/feed/sounds/<id>; metadata: { b: <account> }
import { loadUser } from "./accounts.js";

const SOUNDS = "accounts/feed/sounds/";
export const SOUND_MAX = 2 * 1024 * 1024;
const NAME = 60;

export const soundKey = (id) => SOUNDS + id;
export const soundOf = (sound) =>
  sound ? { src: "/api/feed/sound?id=" + sound.id, name: sound.name } : undefined;

const says = (bytes, at, text) =>
  [...text].every((letter, i) => bytes[at + i] === letter.charCodeAt(0));

/* What it is by its content, never by its name; "" for anything else */
export function soundType(bytes) {
  if (says(bytes, 0, "OggS")) return "audio/ogg";
  if (says(bytes, 0, "fLaC")) return "audio/flac";
  if (says(bytes, 0, "RIFF") && says(bytes, 8, "WAVE")) return "audio/wav";
  if (says(bytes, 4, "ftyp")) return "audio/mp4";
  let at = 0;
  while (at < 4096 && bytes[at] === 0) at++;
  if (bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) return "";
  if ((bytes[at + 1] & 0xf6) === 0xf0) return "audio/aac";
  return bytes[at + 1] & 0x06 && (bytes[at + 1] & 0x18) !== 0x08 ? "audio/mpeg" : "";
}

// The tags of an mp3 can hold names, comments and pictures, a phone recording where it was made
function withoutTags(bytes) {
  if (says(bytes, 0, "ID3")) {
    const [a, b, c, d] = bytes.slice(6, 10);
    const size = (a << 21) | (b << 14) | (c << 7) | d;
    bytes = bytes.subarray(10 + size + (bytes[5] & 0x10 ? 10 : 0));
  }
  if (bytes.length > 128 && says(bytes, bytes.length - 128, "TAG"))
    bytes = bytes.subarray(0, bytes.length - 128);
  if (!says(bytes, 4, "ftyp")) return bytes;
  const clean = bytes.slice();
  const look = 256 * 1024; // it is in the first or the last part
  for (const start of new Set([0, Math.max(0, clean.length - look)])) {
    const text = new TextDecoder("latin1").decode(clean.subarray(start, start + look));
    for (const match of text.matchAll(/[+-]\d\d\.\d{2,8}[+-]\d{3}\.\d{2,8}/g))
      for (let i = 0; i < match[0].length; i++)
        if (/\d/.test(match[0][i])) clean[start + match.index + i] = 48; // "0"
  }
  return clean;
}

/* { sound: { id, name, type, bytes } } or { error }. "clean" is the text clean-up of posts */
export async function readSound(file, id, clean) {
  if (file.size > SOUND_MAX) return { error: "Audio can be 2 MB at most." };
  const bytes = withoutTags(new Uint8Array(await file.arrayBuffer()));
  const type = bytes.length > 100 && soundType(bytes);
  if (!type) return { error: "That audio file can't be used." };
  const name = clean(String(file.name || "").replace(/\.[a-z0-9]{1,5}$/i, ""))
    .replace(/[\s_]+/g, " ")
    .trim();
  return { sound: { id, name: [...name].slice(0, NAME).join("") || "Audio", type, bytes } };
}

export const saveSound = (env, me, { id, type, bytes }) =>
  env.ASSET_STORE.put(soundKey(id), bytes, {
    httpMetadata: { contentType: type },
    customMetadata: { b: me.id },
  });

export const serveSound = (request, env, id) =>
  serveParts(request, env, /^[0-9a-z]{24}$/.test(id || "") ? soundKey(id) : "");

/* A stored file, or the part of it that is asked for; also for videos.js */
export async function serveParts(request, env, key) {
  const none = () =>
    new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  if (!key) return none();
  const wanted = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  const part = wanted && (wanted[1] || wanted[2]);
  let obj = null;
  try {
    obj = await env.ASSET_STORE.get(key, part ? { range: request.headers } : {});
  } catch (_) {
    return new Response(null, { status: 416 }); // a part that isn't there
  }
  const user = obj && (await loadUser(env, (obj.customMetadata || {}).b || ""));
  if (!user || user.banned) return none();
  const headers = {
    "content-type": obj.httpMetadata.contentType,
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
    "x-robots-tag": "noindex",
    "content-security-policy": "default-src 'none'; sandbox",
  };
  const bare = request.method === "HEAD";
  if (bare && obj.body) await obj.body.cancel();
  if (!part) {
    headers["content-length"] = String(obj.size);
    return new Response(bare ? null : obj.body, { headers });
  }
  const from = wanted[1] ? Number(wanted[1]) : Math.max(0, obj.size - Number(wanted[2]));
  const to = wanted[1] && wanted[2] ? Math.min(Number(wanted[2]), obj.size - 1) : obj.size - 1;
  if (from > to) return new Response(null, { status: 416 });
  headers["content-range"] = `bytes ${from}-${to}/${obj.size}`;
  headers["content-length"] = String(to - from + 1);
  return new Response(bare ? null : obj.body, { status: 206, headers });
}
