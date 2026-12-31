// Videos in posts: mp4 or webm. Who can post them, how large and how long: limits.js.
//   POST /api/feed/video            the file as it is, sent before the post; gives { id }
//   GET  /api/feed/video/<id>       the file, whole or a part of it (players ask for parts)
// In R2: accounts/feed/videos/<name>.<mp4|webm>; metadata: { b: <account> }. An "id" is both parts.
import { json } from "./accounts.js";
import { tooLarge, tooLong } from "./limits.js";
import { serveParts } from "./sounds.js";

const VIDEOS = "accounts/feed/videos/";
const ID = /^[0-9a-z]{24}\.(mp4|webm)$/;
const TYPES = { mp4: "video/mp4", webm: "video/webm" };

export const videoKey = (id) => VIDEOS + id;
export const videoAddress = (video) => "/api/feed/video/" + video.id;

/* What it is by its content, never by its name; "" for anything else */
export function videoType(bytes) {
  const text = (at, length) => String.fromCharCode(...bytes.subarray(at, at + length));
  if (text(4, 4) === "ftyp" && !/^(M4A|M4B|heic|heix|mif1|msf1|avif|avis)/.test(text(8, 4)))
    return "mp4";
  return text(0, 4) === "\x1a\x45\xdf\xa3" ? "webm" : "";
}

/* ---- How long it is, by the file itself ---- */

const partOf = async (env, id, offset, length) => {
  const got = await env.ASSET_STORE.get(videoKey(id), { range: { offset, length } });
  return new Uint8Array(got ? await got.arrayBuffer() : 0);
};
const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

const STEPS = 60; // boxes looked at

// where the first box with this name is: { from, to } of what is in it, or null
async function findBox(env, id, name, from, to) {
  for (let at = from, steps = 0; at + 8 <= to && steps < STEPS; steps++) {
    const head = await partOf(env, id, at, Math.min(16, to - at));
    let size = viewOf(head).getUint32(0);
    let start = 8;
    if (size === 1) {
      size = Number(viewOf(head).getBigUint64(8));
      start = 16;
    }
    if (size === 0) size = to - at;
    if (size < start) return null;
    if (String.fromCharCode(...head.subarray(4, 8)) === name)
      return { from: at + start, to: Math.min(to, at + size) };
    at += size;
  }
  return null;
}

async function mp4Seconds(env, id, size) {
  const moov = await findBox(env, id, "moov", 0, size);
  const mvhd = moov && (await findBox(env, id, "mvhd", moov.from, moov.to));
  if (!mvhd) return 0;
  const view = viewOf(await partOf(env, id, mvhd.from, 32));
  const long = view.getUint8(0) === 1; // its times take 8 bytes then
  const scale = view.getUint32(long ? 20 : 12);
  const length = long ? Number(view.getBigUint64(24)) : view.getUint32(16);
  // all ones: not known
  return scale && length < (long ? 2 ** 63 : 0xffffffff) ? length / scale : 0;
}

// a number of an EBML file: [value, how many bytes it takes]. An id keeps its first bit
function ebml(bytes, at, isId) {
  const size = Math.clz32(bytes[at]) - 23;
  let value = isId ? bytes[at] : bytes[at] & (0xff >> size);
  let open = value === 0xff >> size; // all ones: no end is given
  for (let i = 1; i < size; i++) {
    value = value * 256 + bytes[at + i];
    open = open && bytes[at + i] === 0xff;
  }
  return [open && !isId ? Infinity : value, size];
}

const SEGMENT = 0x18538067;
const INFO = 0x1549a966;
const CLUSTER = 0x1f43b675; // the pictures start here
const SCALE = 0x2ad7b1;
const DURATION = 0x4489;

async function webmSeconds(env, id, size) {
  const bytes = await partOf(env, id, 0, Math.min(size, 65536));
  const view = viewOf(bytes);
  let scale = 1000000; // nanoseconds
  let length = 0;
  for (let at = 0; at + 12 < bytes.length;) {
    const [name, idSize] = ebml(bytes, at, true);
    const [inside, sizeSize] = ebml(bytes, at + idSize, false);
    const from = at + idSize + sizeSize;
    if (name === CLUSTER || idSize > 4 || sizeSize > 8) break;
    if (name === SCALE)
      scale = bytes.subarray(from, from + inside).reduce((sum, one) => sum * 256 + one, 0);
    if (name === DURATION && from + inside <= bytes.length)
      length = inside === 4 ? view.getFloat32(from) : inside === 8 ? view.getFloat64(from) : 0;
    // these two are looked into, everything else is passed over
    at = name === SEGMENT || name === INFO ? from : from + inside;
  }
  return (length * scale) / 1e9;
}

// 0 when the file doesn't say
async function secondsOf(env, id, size) {
  try {
    const found = await (id.endsWith(".webm") ? webmSeconds : mp4Seconds)(env, id, size);
    return found > 0 && Number.isFinite(found) ? found : 0;
  } catch (_) {
    return 0;
  }
}

// What is wrong with a stored file, or "". "said" is the length the browser gave: it only counts
// when the file has none
async function problem(env, id, size, said, { max, seconds }) {
  if (size > max) return tooLarge("video", max);
  if (!seconds) return "";
  const length = Math.round((await secondsOf(env, id, size)) || said);
  return length > seconds ? tooLong(seconds) : "";
}

/* ---- Taking one ---- */

export const dropVideo = (env, { id }) => env.ASSET_STORE.delete(videoKey(id));

// It goes straight to the storage, it is too large to be held here. "limit": see limitsFor()
export async function takeVideo(request, env, me, name, limit) {
  const size = Number(request.headers.get("content-length"));
  const kind = new URL(request.url).searchParams.get("type") === "webm" ? "webm" : "mp4";
  if (!size || !request.body) return json({ error: "Bad request." }, 400);
  if (size > limit.max) return json({ error: tooLarge("video", limit.max) }, 413);
  const id = name + "." + kind;
  await env.ASSET_STORE.put(videoKey(id), request.body, {
    httpMetadata: { contentType: TYPES[kind] },
    customMetadata: { b: me.id },
  });
  const known = videoType(await partOf(env, id, 0, 16)) === kind;
  const error = known ? await problem(env, id, size, 0, limit) : "That video can't be used.";
  if (!error) return json({ id });
  await dropVideo(env, { id });
  return json({ error }, 400);
}

/* { video }: what a post keeps of it, { id, w, h, s }. Or { error }, and when the file is there but
   over the limit now, "refused": { id, at }, "at" is when it was sent */
export async function readVideo(env, me, raw, limit) {
  const { id, w, h, s } = raw || {};
  const no = { error: "That video can't be used." };
  const side = (n) => Number.isInteger(n) && n > 0 && n <= 8192;
  if (!ID.test(id || "") || !side(w) || !side(h)) return no;
  const file = await env.ASSET_STORE.head(videoKey(id));
  if (!file || (file.customMetadata || {}).b !== me.id) return no;
  const said = Math.min(86400, Math.max(0, Math.round(Number(s)) || 0));
  const error = await problem(env, id, file.size, said, limit);
  if (error) return { error, refused: { id, at: file.uploaded.getTime() } };
  return { video: { id, w, h, s: said } };
}

export const serveVideo = (request, env, id) =>
  serveParts(request, env, ID.test(id) ? videoKey(id) : "");
