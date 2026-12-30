// The audio of a post as a video with a still picture. Discord and Fluxer only play video files in
// a link preview, so post-embed.js points them here.
//   GET /api/feed/clip/<sound id>.mp4
// Nothing is converted: the sound goes into an mp4 as it is. That works for mp3, aac and m4a; the
// others can't be in one, or don't play from it (canClip).
import { loadUser } from "./accounts.js";
import { FRAME, SETUP } from "./clip-cover.js";
import { SOUND_MAX, soundKey } from "./sounds.js";

export const CLIP_W = 640;
export const CLIP_H = 360;
const TICKS = 1000; // of the whole file and the picture, a second

/* Its address for the audio of a post, "" when it can't be made */
export async function clipOf(env, sound) {
  const file = await fileOf(env, sound.id);
  return file ? "/api/feed/clip/" + sound.id + ".mp4" : "";
}
export const canClip = (type) => /^audio\/(mpeg|aac|mp4)$/.test(type);

/* ---- Boxes ---- */

const text = (s) => new TextEncoder().encode(s);
const u16 = (...n) => n.flatMap((v) => [(v >>> 8) & 255, v & 255]);
const u32 = (...n) =>
  n.flatMap((v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
const zeros = (n) => new Uint8Array(n);
const unpack = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

function join(parts) {
  const out = new Uint8Array(parts.reduce((sum, one) => sum + one.length, 0));
  let at = 0;
  for (const one of parts) {
    out.set(one, at);
    at += one.length;
  }
  return out;
}
function box(name, ...parts) {
  const body = join(parts);
  return join([u32(body.length + 8), text(name), body]);
}
// one with a version and flags
const full = (name, flags, ...parts) => box(name, u32(flags), ...parts);

const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

const mvhd = (scale, length) =>
  full(
    "mvhd",
    0,
    u32(0, 0, scale, length, 0x10000),
    u16(0x100),
    zeros(10),
    MATRIX,
    zeros(24),
    u32(99)
  );

function track({ id, video, scale, length, total, media, entry, times, sizes, offsets, perChunk }) {
  const tables = box(
    "stbl",
    full("stsd", 0, u32(1), entry),
    full("stts", 0, u32(times.length), u32(...times.flat())),
    full("stsc", 0, u32(1, 1, perChunk, 1)),
    full("stsz", 0, u32(0, sizes.length), sizes32(sizes)),
    full("stco", 0, u32(offsets.length), u32(...offsets))
  );
  const kind = video ? full("vmhd", 1, zeros(8)) : full("smhd", 0, zeros(4));
  return box(
    "trak",
    full(
      "tkhd",
      3,
      u32(0, 0, id, 0, total, 0, 0),
      u16(0, 0, video ? 0 : 0x100, 0),
      MATRIX,
      u32(video ? CLIP_W << 16 : 0, video ? CLIP_H << 16 : 0)
    ),
    box(
      "mdia",
      full("mdhd", 0, u32(0, 0, scale, length), u16(0x55c4, 0)),
      full("hdlr", 0, u32(0), text(media), zeros(12), text("\0")),
      box("minf", kind, box("dinf", full("dref", 0, u32(1), full("url ", 1))), tables)
    )
  );
}
// thousands of them, too many for one call with "..."
function sizes32(list) {
  const out = new Uint8Array(list.length * 4);
  const view = new DataView(out.buffer);
  list.forEach((size, at) => view.setUint32(at * 4, size));
  return out;
}

// the picture once a second, always the same bytes, so jumping in the file works
function picture(id, scale, total, offset, frame) {
  const seconds = Math.max(1, Math.ceil(total / scale));
  const last = Math.max(1, total - (seconds - 1) * scale);
  const entry = box(
    "avc1",
    zeros(6),
    u16(1),
    zeros(16),
    u16(CLIP_W, CLIP_H),
    u32(0x480000, 0x480000, 0),
    u16(1),
    zeros(32),
    u16(24, 0xffff),
    box("avcC", unpack(SETUP))
  );
  return track({
    id,
    video: true,
    scale,
    length: total,
    total,
    media: "vide",
    entry,
    times:
      seconds > 1
        ? [
            [seconds - 1, scale],
            [1, last],
          ]
        : [[1, last]],
    sizes: Array(seconds).fill(frame.length),
    offsets: Array(seconds).fill(offset),
    perChunk: 1,
  });
}

/* ---- mp3 and aac: a row of frames ---- */

const RATES = [44100, 48000, 32000];
const KBPS = [
  [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
];

// { rate, channels, samples, from, size } or null where no frame starts
function mp3Frame(bytes, at) {
  if (at + 4 > bytes.length || bytes[at] !== 0xff || (bytes[at + 1] & 0xe6) !== 0xe2) return null;
  const version = (bytes[at + 1] >> 3) & 3; // 3: MPEG 1, 2: MPEG 2, 0: 2.5
  const kbps = KBPS[version === 3 ? 0 : 1][bytes[at + 2] >> 4];
  const base = RATES[(bytes[at + 2] >> 2) & 3];
  if (version === 1 || !kbps || !base) return null;
  const rate = version === 3 ? base : version === 2 ? base / 2 : base / 4;
  const samples = version === 3 ? 1152 : 576;
  const size = Math.floor(((samples / 8) * kbps * 1000) / rate) + ((bytes[at + 2] >> 1) & 1);
  return { rate, channels: bytes[at + 3] >> 6 === 3 ? 1 : 2, samples, from: at, size, version };
}

const AAC_RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350,
];
function aacFrame(bytes, at) {
  if (at + 7 > bytes.length || bytes[at] !== 0xff || (bytes[at + 1] & 0xf6) !== 0xf0) return null;
  const index = (bytes[at + 2] >> 2) & 15;
  const channels = ((bytes[at + 2] & 1) << 2) | (bytes[at + 3] >> 6);
  const whole = ((bytes[at + 3] & 3) << 11) | (bytes[at + 4] << 3) | (bytes[at + 5] >> 5);
  const head = bytes[at + 1] & 1 ? 7 : 9;
  if (!AAC_RATES[index] || !channels || whole <= head) return null;
  const kind = (bytes[at + 2] >> 6) + 1;
  const setup = u16((kind << 11) | (index << 7) | (channels << 3));
  return {
    rate: AAC_RATES[index],
    channels,
    samples: 1024,
    from: at + head,
    size: whole - head,
    whole,
    setup,
  };
}

function frames(bytes, read) {
  const found = [];
  let at = 0;
  let lost = 0;
  while (at < bytes.length && lost < 65536) {
    const one = read(bytes, at);
    const next = one && at + (one.whole || one.size);
    const first = found[0];
    // a real one is followed by another, or by the end
    const real =
      one &&
      next <= bytes.length &&
      (!first || (one.rate === first.rate && one.channels === first.channels)) &&
      (found.length || next + 4 > bytes.length || read(bytes, next));
    if (!real) {
      at++;
      lost++;
      continue;
    }
    // the first one of an mp3 can be a table of contents
    const tag =
      !first && !one.whole ? new TextDecoder("latin1").decode(bytes.subarray(at, at + 60)) : "";
    if (!/Xing|Info|VBRI/.test(tag)) found.push(one);
    at = next;
  }
  return found;
}

// how the sound is packed, for the player
function esds(kind, setup) {
  const part = (tag, ...body) => [tag, body.flat().length, ...body.flat()];
  const config = part(4, [kind, 0x15, 0, 0, 0], u32(0, 0), setup ? part(5, setup) : []);
  return full("esds", 0, part(3, u16(1), [0], config, part(6, [2])));
}

function fromFrames(bytes, type) {
  const list = frames(bytes, type === "audio/aac" ? aacFrame : mp3Frame);
  if (!list.length) return null;
  const { rate, channels, samples, setup, version } = list[0];
  const length = list.length * samples;
  const total = Math.round((length / rate) * TICKS);
  const frame = unpack(FRAME);
  const data = join([frame, ...list.map((one) => bytes.subarray(one.from, one.from + one.size))]);
  const entry = box(
    "mp4a",
    zeros(6),
    u16(1),
    zeros(8),
    u16(channels, 16, 0, 0),
    u32(rate * 65536),
    esds(setup ? 0x40 : version === 3 ? 0x6b : 0x69, setup)
  );
  const moov = (start) =>
    box(
      "moov",
      mvhd(TICKS, total),
      picture(1, TICKS, total, start, frame),
      track({
        id: 2,
        scale: rate,
        length,
        total,
        media: "soun",
        entry,
        times: [[list.length, samples]],
        sizes: list.map((one) => one.size),
        offsets: [start + frame.length],
        perChunk: list.length,
      })
    );
  return { moov, data: box("mdat", data) };
}

/* ---- m4a: an mp4 already, it only gets the picture ---- */

function* boxes(bytes, from, to) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  for (let at = from; at + 8 <= to;) {
    let size = view.getUint32(at);
    let head = 8;
    if (size === 1 && at + 16 <= to) {
      size = view.getUint32(at + 8) * 4294967296 + view.getUint32(at + 12);
      head = 16;
    }
    if (size === 0) size = to - at;
    if (size < head || at + size > to) return;
    yield {
      name: String.fromCharCode(...bytes.subarray(at + 4, at + 8)),
      at,
      from: at + head,
      to: at + size,
    };
    at += size;
  }
}
const inside = (bytes, one, name) =>
  [...boxes(bytes, one.from, one.to)].filter((b) => b.name === name);

function fromM4a(bytes) {
  const top = [...boxes(bytes, 0, bytes.length)];
  const moov = top.find((one) => one.name === "moov");
  const all = top.filter((one) => one.name === "mdat");
  if (!moov || !all.length || inside(bytes, moov, "mvex").length) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const trak = inside(bytes, moov, "trak").find((one) => {
    const [mdia] = inside(bytes, one, "mdia");
    const [hdlr] = mdia ? inside(bytes, mdia, "hdlr") : [];
    return hdlr && String.fromCharCode(...bytes.subarray(hdlr.from + 8, hdlr.from + 12)) === "soun";
  });
  const [head] = inside(bytes, moov, "mvhd");
  const [tkhd] = trak ? inside(bytes, trak, "tkhd") : [];
  if (!tkhd || !head) return null;
  const long = bytes[head.from] === 1 ? 20 : 12;
  const scale = view.getUint32(head.from + long);
  const total = view.getUint32(head.from + long + 4 + (long === 20 ? 4 : 0));
  if (!scale || !total || total / scale > 7200) return null;
  const id = view.getUint32(tkhd.from + (bytes[tkhd.from] === 1 ? 20 : 12)) === 1 ? 2 : 1;

  // where the sound's pieces are, all in the parts that are taken over
  const path = ["mdia", "minf", "stbl"].reduce(
    (one, name) => one && inside(bytes, one, name)[0],
    trak
  );
  const [stco] = path ? inside(bytes, path, "stco") : [];
  if (!stco) return null;
  const count = view.getUint32(stco.from + 4);
  if (stco.from + 8 + count * 4 > stco.to) return null;

  const frame = unpack(FRAME);
  const data = join([box("mdat", frame), ...all.map((one) => bytes.subarray(one.at, one.to))]);
  const make = (start) => {
    const copy = bytes.slice(trak.at, trak.to);
    const set = new DataView(copy.buffer);
    for (let i = 0; i < count; i++) {
      const at = stco.from + 8 + i * 4;
      const old = view.getUint32(at);
      let now = start + frame.length;
      const part = all.find((one) => {
        if (old >= one.at && old < one.to) return true;
        now += one.to - one.at;
        return false;
      });
      set.setUint32(at - trak.at, part ? now + old - part.at : 0);
    }
    return box("moov", mvhd(scale, total), picture(id, scale, total, start, frame), copy);
  };
  return { moov: make, data };
}

/* The mp4 of a sound, or null */
export function clip(bytes, type) {
  const made =
    type === "audio/mp4" ? fromM4a(bytes) : canClip(type) ? fromFrames(bytes, type) : null;
  if (!made) return null;
  const ftyp = box("ftyp", text("isom"), u32(512), text("isomiso2avc1mp41"));
  // its size doesn't depend on where the data starts
  const size = made.moov(0).length;
  return join([ftyp, made.moov(ftyp.length + size + 8), made.data]);
}

async function fileOf(env, id) {
  const obj = await env.ASSET_STORE.get(soundKey(id));
  const user = obj && (await loadUser(env, (obj.customMetadata || {}).b || ""));
  if (!user || user.banned || obj.size > SOUND_MAX) return null;
  try {
    return clip(new Uint8Array(await obj.arrayBuffer()), obj.httpMetadata.contentType);
  } catch (_) {
    return null;
  }
}

export async function serveClip(request, env, id) {
  const file = await fileOf(env, id);
  if (!file)
    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  const headers = {
    "content-type": "video/mp4",
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=86400",
    "x-content-type-options": "nosniff",
    "x-robots-tag": "noindex",
  };
  const wanted = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (!wanted || !(wanted[1] || wanted[2])) {
    headers["content-length"] = String(file.length);
    return new Response(request.method === "HEAD" ? null : file, { headers });
  }
  const from = wanted[1] ? Number(wanted[1]) : Math.max(0, file.length - Number(wanted[2]));
  const to =
    wanted[1] && wanted[2] ? Math.min(Number(wanted[2]), file.length - 1) : file.length - 1;
  if (from > to) return new Response(null, { status: 416 });
  headers["content-range"] = "bytes " + from + "-" + to + "/" + file.length;
  headers["content-length"] = String(to - from + 1);
  return new Response(request.method === "HEAD" ? null : file.subarray(from, to + 1), {
    status: 206,
    headers,
  });
}
