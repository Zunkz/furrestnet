// The audio of a post as a video with a still picture. Discord and Fluxer only play video files in
// a link preview, so post-embed.js points them here.
//   GET /api/feed/clip/<sound id>-<LOOK>.mp4
// Nothing is converted: the sound goes into an mp4 as it is. That works for mp3, aac and m4a; the
// others can't be in one, or don't play from it (canClip).
import { loadUser } from "./accounts.js";
import { FRAMES, SETUP, SIZES } from "./clip-cover.js";
import { soundKey } from "./sounds.js";

export const CLIP_W = 640;
export const CLIP_H = 144; // a strip, so it looks like a player
const TICKS = 1000; // of the whole file and the picture, a second
const RATE = 5; // frames a second
const KEEP = 3600; // seconds
const MOST = 8 * 1024 * 1024; // a larger one takes too much memory: no player for it then
const LOOK = 2; // counts up when the files change: apps keep the ones they know

/* Its address for the audio of a post, "" when it can't be made */
export async function clipOf(env, sound, origin) {
  return (await fileOf(env, sound.id, origin)) ? addressOf(sound.id) : "";
}
const addressOf = (id) => "/api/feed/clip/" + id + "-" + LOOK + ".mp4";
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

// "samples": [size, ticks] of each, "chunks": how many are together, and where
function track({ id, video, scale, total, entry, samples, chunks, keys }) {
  const length = samples.reduce((sum, [, ticks]) => sum + ticks, 0);
  const times = [];
  for (const [, ticks] of samples) {
    const last = times[times.length - 1];
    if (last && last[1] === ticks) last[0]++;
    else times.push([1, ticks]);
  }
  const groups = [];
  chunks.forEach(({ count }, at) => {
    const last = groups[groups.length - 1];
    if (!last || last[1] !== count) groups.push([at + 1, count, 1]);
  });
  const tables = box(
    "stbl",
    full("stsd", 0, u32(1), entry),
    full("stts", 0, u32(times.length), list32(times.flat())),
    ...(keys ? [full("stss", 0, u32(keys.length), list32(keys))] : []),
    full("stsc", 0, u32(groups.length), list32(groups.flat())),
    full("stsz", 0, u32(0, samples.length), list32(samples.map(([size]) => size))),
    full("stco", 0, u32(chunks.length), list32(chunks.map(({ at }) => at)))
  );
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
      full("hdlr", 0, u32(0), text(video ? "vide" : "soun"), zeros(12), text("\0")),
      box(
        "minf",
        video ? full("vmhd", 1, zeros(8)) : full("smhd", 0, zeros(4)),
        box("dinf", full("dref", 0, u32(1), full("url ", 1))),
        tables
      )
    )
  );
}
// thousands of them, too many for one call with "..."
function list32(list) {
  const out = new Uint8Array(list.length * 4);
  const view = new DataView(out.buffer);
  list.forEach((one, at) => view.setUint32(at * 4, one));
  return out;
}

const picture = () =>
  box(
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

/* The whole file. "sound": { scale, entry, samples: [{ from, size, ticks }] }, places in "bytes".
   Every second is together, first its frames, then its sound: so a player never has to jump. */
function mux(bytes, { scale, entry, samples }) {
  const cover = unpack(FRAMES);
  const starts = SIZES.map((_, at) => SIZES.slice(0, at).reduce((sum, size) => sum + size, 0));
  const length = samples.reduce((sum, one) => sum + one.ticks, 0);
  const total = Math.max(1, Math.round((length / scale) * TICKS));
  const count = Math.max(1, Math.ceil((total / TICKS) * RATE));
  const frames = Array.from({ length: count }, (_, at) => at % SIZES.length);
  const parts = [];
  const video = [];
  const audio = [];
  let place = 0;
  let next = 0;
  let time = 0;
  const put = (chunks, list) => {
    if (!list.length) return;
    chunks.push({ at: place, count: list.length });
    for (const one of list) {
      parts.push(one);
      place += one.length;
    }
  };
  for (let second = 0; second * RATE < count || next < samples.length; second++) {
    put(
      video,
      frames
        .slice(second * RATE, (second + 1) * RATE)
        .map((at) => cover.subarray(starts[at], starts[at] + SIZES[at]))
    );
    const now = [];
    while (next < samples.length && time < (second + 1) * scale) {
      const { from, size, ticks } = samples[next++];
      now.push(bytes.subarray(from, from + size));
      time += ticks;
    }
    put(audio, now);
  }
  const step = TICKS / RATE;
  const moov = (start) => {
    const moved = (chunks) => chunks.map((one) => ({ ...one, at: one.at + start }));
    return box(
      "moov",
      mvhd(TICKS, total),
      track({
        id: 1,
        video: true,
        scale: TICKS,
        total,
        entry: picture(),
        samples: frames.map((at, i) => [
          SIZES[at],
          i < count - 1 ? step : Math.max(1, total - i * step),
        ]),
        chunks: moved(video),
        keys: frames.flatMap((at, i) => (at ? [] : [i + 1])),
      }),
      track({
        id: 2,
        scale,
        total,
        entry,
        samples: samples.map((one) => [one.size, one.ticks]),
        chunks: moved(audio),
      })
    );
  };
  const ftyp = box("ftyp", text("isom"), u32(512), text("isomiso2avc1mp41"));
  // its size doesn't depend on where the data starts
  const size = moov(0).length;
  return join([ftyp, moov(ftyp.length + size + 8), box("mdat", ...parts)]);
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
  const entry = box(
    "mp4a",
    zeros(6),
    u16(1),
    zeros(8),
    u16(channels, 16, 0, 0),
    u32(rate * 65536),
    esds(setup ? 0x40 : version === 3 ? 0x6b : 0x69, setup)
  );
  return mux(bytes, {
    scale: rate,
    entry,
    samples: list.map(({ from, size }) => ({ from, size, ticks: samples })),
  });
}

/* ---- m4a: an mp4 already, its sound is taken out ---- */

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
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const moov = [...boxes(bytes, 0, bytes.length)].find((one) => one.name === "moov");
  if (!moov || inside(bytes, moov, "mvex").length) return null;
  const down = (from, ...names) =>
    names.reduce((one, name) => one && inside(bytes, one, name)[0], from);
  const mdia = inside(bytes, moov, "trak")
    .map((one) => down(one, "mdia"))
    .find((one) => {
      const hdlr = down(one, "hdlr");
      return (
        hdlr && String.fromCharCode(...bytes.subarray(hdlr.from + 8, hdlr.from + 12)) === "soun"
      );
    });
  const table = down(mdia, "minf", "stbl");
  const [mdhd, stsd, stts, stsc, stsz, stco, co64] = [
    down(mdia, "mdhd"),
    ...["stsd", "stts", "stsc", "stsz", "stco", "co64"].map((name) => down(table, name)),
  ];
  if (!mdhd || !stsd || !stts || !stsc || !stsz || !(stco || co64)) return null;

  const scale = view.getUint32(mdhd.from + (bytes[mdhd.from] === 1 ? 20 : 12));
  const same = view.getUint32(stsz.from + 4);
  const count = view.getUint32(stsz.from + 8);
  if (!scale || !count || count > 500000) return null;
  const lengths = [];
  for (let i = 0; i < view.getUint32(stts.from + 4) && lengths.length < count; i++) {
    const many = view.getUint32(stts.from + 8 + i * 8);
    const ticks = view.getUint32(stts.from + 12 + i * 8);
    for (let n = 0; n < many && lengths.length < count; n++) lengths.push(ticks);
  }
  const samples = [];
  const places = view.getUint32((stco || co64).from + 4);
  const groups = view.getUint32(stsc.from + 4);
  for (let chunk = 1, group = 0; chunk <= places && samples.length < count; chunk++) {
    while (group + 1 < groups && view.getUint32(stsc.from + 8 + (group + 1) * 12) <= chunk) group++;
    let from = stco
      ? view.getUint32(stco.from + 4 + chunk * 4)
      : view.getUint32(co64.from + chunk * 8) * 4294967296 +
        view.getUint32(co64.from + 4 + chunk * 8);
    const many = view.getUint32(stsc.from + 12 + group * 12);
    for (let n = 0; n < many && samples.length < count; n++) {
      const size = same || view.getUint32(stsz.from + 12 + samples.length * 4);
      if (from + size > bytes.length) return null;
      samples.push({ from, size, ticks: lengths[samples.length] || 1024 });
      from += size;
    }
  }
  const [entry] = boxes(bytes, stsd.from + 8, stsd.to);
  if (!entry || !samples.length) return null;
  return mux(bytes, { scale, entry: bytes.subarray(entry.at, entry.to), samples });
}

/* The mp4 of a sound, or null */
export function clip(bytes, type) {
  if (type === "audio/mp4") return fromM4a(bytes);
  return canClip(type) ? fromFrames(bytes, type) : null;
}

// Made once and kept by Cloudflare for an hour: an app asks for it in parts, several times
async function fileOf(env, id, origin) {
  const kept = typeof caches === "undefined" ? null : caches.default;
  const key = origin + addressOf(id);
  const had = kept && (await kept.match(key).catch(() => null));
  if (had) return new Uint8Array(await had.arrayBuffer());
  const file = await make(env, id);
  if (file && kept)
    await kept
      .put(
        key,
        new Response(file, {
          headers: { "content-type": "video/mp4", "cache-control": "public, max-age=" + KEEP },
        })
      )
      .catch(() => {});
  return file;
}

async function make(env, id) {
  const obj = await env.ASSET_STORE.get(soundKey(id));
  const user = obj && (await loadUser(env, (obj.customMetadata || {}).b || ""));
  if (!user || user.banned || obj.size > MOST) return null;
  try {
    return clip(new Uint8Array(await obj.arrayBuffer()), obj.httpMetadata.contentType);
  } catch (_) {
    return null;
  }
}

export async function serveClip(request, env, id) {
  const file = await fileOf(env, id, new URL(request.url).origin);
  if (!file)
    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  const headers = {
    "content-type": "video/mp4",
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=" + KEEP,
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
