// Rebuilds an uploaded picture from only the parts needed to show it, which drops metadata
// (location, camera, comments) and anything hidden between or after them. Not a virus scanner.
const MAX_SIDE = 12000;
const MAX_PIXELS = 50e6; // tiny files can unpack into enormous pictures

const ascii = (bytes, at, count) => String.fromCharCode(...bytes.subarray(at, at + count));

const sized = (width, height) =>
  width > 0 &&
  height > 0 &&
  width <= MAX_SIDE &&
  height <= MAX_SIDE &&
  width * height <= MAX_PIXELS;

function join(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// the one piece of photo data worth keeping: which way up it goes
function orientation(segment) {
  if (ascii(segment, 0, 6) !== "Exif\0\0" || segment.length < 14) return 1;

  const view = new DataView(segment.buffer, segment.byteOffset + 6, segment.length - 6);
  const little = view.getUint16(0) === 0x4949;
  const dir = view.getUint32(4, little);
  if (dir + 2 > view.byteLength) return 1;
  for (
    let n = view.getUint16(dir, little), at = dir + 2;
    n > 0 && at + 12 <= view.byteLength;
    n--, at += 12
  )
    if (view.getUint16(at, little) === 0x0112) {
      const turn = view.getUint16(at + 8, little);
      return turn >= 1 && turn <= 8 ? turn : 1;
    }

  return 1;
}

const orientationOnly = (turn) =>
  // prettier-ignore
  new Uint8Array([
    0xff, 0xe1, 0, 34, // marker, length
    69, 120, 105, 102, 0, 0, // "Exif"
    77, 77, 0, 42, 0, 0, 0, 8, 0, 1, // big-endian TIFF header, one entry
    1, 18, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, // the orientation tag
    0, 0, 0, 0,
  ]);

function jpeg(bytes) {
  const parts = [bytes.subarray(0, 2)];
  let i = 2;
  let frame = false;
  let scan = false;
  let turn = 1;
  while (i + 1 < bytes.length) {
    if (bytes[i] !== 0xff) return null;

    const marker = bytes[i + 1];
    if (marker === 0xff) {
      i++;
      continue;
    }
    if (marker === 0xd9) {
      if (!frame || !scan) return null;
      if (turn > 1) parts.splice(1, 0, orientationOnly(turn));
      parts.push(bytes.subarray(i, i + 2));
      return join(parts);
    }

    const end = i + 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
    if (end < i + 4 || end > bytes.length) return null;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (
        end < i + 9 ||
        !sized((bytes[i + 7] << 8) | bytes[i + 8], (bytes[i + 5] << 8) | bytes[i + 6])
      )
        return null;
      frame = true;
    }

    if (marker === 0xe1) turn = Math.max(turn, orientation(bytes.subarray(i + 4, end)));
    if ((marker >= 0xc0 && marker <= 0xcf) || (marker >= 0xda && marker <= 0xdd))
      parts.push(bytes.subarray(i, end));
    else if (marker === 0xee && end - i === 16 && ascii(bytes, i + 4, 5) === "Adobe")
      parts.push(bytes.subarray(i, end)); // says how colours are stored
    i = end;
    if (marker === 0xda) {
      // the picture data runs until the next real marker
      scan = true;
      while (
        i + 1 < bytes.length &&
        !(
          bytes[i] === 0xff &&
          bytes[i + 1] !== 0 &&
          !(bytes[i + 1] >= 0xd0 && bytes[i + 1] <= 0xd7)
        )
      )
        i++;
      parts.push(bytes.subarray(end, i));
    }
  }

  return null;
}

function png(bytes) {
  const parts = [bytes.subarray(0, 8)];
  const keep = ["IHDR", "PLTE", "tRNS", "gAMA", "cHRM", "sRGB", "IDAT", "IEND"];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let data = false;
  for (let i = 8; i + 12 <= bytes.length;) {
    const len = view.getUint32(i);
    const name = ascii(bytes, i + 4, 4);
    const end = i + 12 + len;
    if (end > bytes.length) return null;
    if (
      i === 8 &&
      (name !== "IHDR" || len !== 13 || !sized(view.getUint32(16), view.getUint32(20)))
    )
      return null;

    if (keep.includes(name)) parts.push(bytes.subarray(i, end));
    if (name === "IDAT") data = true;
    if (name === "IEND") return data ? join(parts) : null;
    i = end;
  }

  return null;
}

// one picture of an animation: its place and time, then the picture itself
function webpFrame(chunk) {
  const view = new DataView(chunk.buffer, chunk.byteOffset, chunk.length);
  const parts = [chunk.slice(0, 24)];
  let data = false;
  for (let i = 24; i + 8 <= chunk.length;) {
    const name = ascii(chunk, i, 4);
    const len = view.getUint32(i + 4, true);
    const end = i + 8 + len + (len & 1);
    if (end > chunk.length) return null;
    if (name === "VP8 " || name === "VP8L") data = true;
    if (data || name === "ALPH") parts.push(chunk.subarray(i, end));
    if (data) break;
    i = end;
  }
  if (!data) return null;
  const frame = join(parts);
  new DataView(frame.buffer).setUint32(4, frame.length - 8, true);
  return frame;
}

function webp(bytes, animated) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const parts = [];
  const stop = view.getUint32(4, true) + 8;
  if (stop > bytes.length) return null;

  let data = false;
  for (let i = 12; i + 8 <= stop;) {
    const name = ascii(bytes, i, 4);
    const len = view.getUint32(i + 4, true);
    const end = i + 8 + len + (len & 1);
    if (end > stop) return null;

    const chunk = bytes.slice(i, end);
    const chunkView = new DataView(chunk.buffer);
    if (name === "VP8X") {
      if (len !== 10 || (chunk[8] & 2 && !animated)) return null;
      chunk[8] &= 0x12; // keep only "has see-through parts" and "moves"
      if (
        !sized(
          1 + (chunkView.getUint32(12, true) & 0xffffff),
          1 + (chunkView.getUint32(14, true) >>> 8)
        )
      )
        return null;

      parts.push(chunk);
    } else if (name === "VP8 ") {
      if (
        len < 10 ||
        !sized(chunkView.getUint16(14, true) & 0x3fff, chunkView.getUint16(16, true) & 0x3fff)
      )
        return null;
      parts.push(chunk);
      data = true;
    } else if (name === "VP8L") {
      const bits = len >= 5 ? chunkView.getUint32(9, true) : 0;
      if (len < 5 || !sized(1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff))) return null;
      parts.push(chunk);
      data = true;
    } else if (name === "ALPH") parts.push(chunk);
    else if (name === "ANIM" && animated && len >= 6) {
      chunk[12] = chunk[13] = 0; // without end
      parts.push(chunk);
    } else if (name === "ANMF" && animated) {
      const frame = len >= 24 && webpFrame(chunk);
      if (!frame) return null;
      parts.push(frame);
      data = true;
    }

    i = end;
  }

  if (!data) return null;

  const body = join(parts);
  const head = bytes.slice(0, 12);
  new DataView(head.buffer).setUint32(4, body.length + 4, true);
  return join([head, body]);
}

// the part of a gif that says it starts over, without end
const FOREVER = new Uint8Array([
  0x21,
  0xff,
  11,
  ...new TextEncoder().encode("NETSCAPE2.0"),
  3,
  1,
  0,
  0,
  0,
]);

function gif(bytes) {
  if (bytes.length < 14 || !sized(bytes[6] | (bytes[7] << 8), bytes[8] | (bytes[9] << 8)))
    return null;

  const table = (flags) => (flags & 0x80 ? 3 * (2 << (flags & 7)) : 0);
  const skip = (i) => {
    while (i < bytes.length && bytes[i]) i += bytes[i] + 1;
    return i + 1;
  }; // past a run of sub-blocks
  let i = 13 + table(bytes[10]);
  let pictures = 0;
  const parts = [bytes.subarray(0, i), FOREVER];
  while (i < bytes.length) {
    const start = i;
    if (bytes[i] === 0x3b) {
      parts.push(bytes.subarray(i, i + 1));
      return pictures ? join(parts) : null;
    }
    if (bytes[i] === 0x2c) {
      i = skip(i + 10 + table(bytes[i + 9]) + 1);
      pictures++;
      if (i > bytes.length) return null;
      parts.push(bytes.subarray(start, i));
    } else if (bytes[i] === 0x21) {
      const label = bytes[i + 1];
      i = skip(i + 2);
      if (i > bytes.length) return null;
      if (label === 0xf9) parts.push(bytes.subarray(start, i));
    } else return null;
  }

  return null;
}

// [width, height] of a picture that sanitizeImage has rebuilt, the way it is shown
export function imageSize(bytes, type) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (type === "image/png") return [view.getUint32(16), view.getUint32(20)];
  if (type === "image/gif") return [view.getUint16(6, true), view.getUint16(8, true)];
  if (type === "image/webp") {
    const first = ascii(bytes, 12, 4);
    if (first === "VP8X")
      return [1 + (view.getUint32(24, true) & 0xffffff), 1 + (view.getUint32(26, true) >>> 8)];
    if (first === "VP8 ")
      return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff];
    const bits = view.getUint32(21, true);
    return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
  }
  // a jpeg on its side says so right at the start (see orientationOnly)
  const turned = bytes[3] === 0xe1 && bytes[31] > 4;
  for (let at = 2; at + 9 < bytes.length; at += 2 + view.getUint16(at + 2)) {
    const mark = bytes[at + 1];
    if (mark < 0xc0 || mark > 0xcf || mark === 0xc4 || mark === 0xc8 || mark === 0xcc) continue;
    const size = [view.getUint16(at + 7), view.getUint16(at + 5)];
    return turned ? size.reverse() : size;
  }
  return null;
}

// Whether a rebuilt picture is light enough to be shown many times on one page: a small file can
// unpack into a lot. "size" is what imageSize() says.
export function isLight(bytes, type, [width, height]) {
  if (width > 8192 || height > 8192 || width * height > 4096 * 4096) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let frames = 0;
  const fits = (left, top, w, h) => left + w <= width && top + h <= height;

  if (type === "image/webp") {
    const three = (at) => view.getUint32(at, true) & 0xffffff;
    for (let at = 12; at + 8 <= bytes.length;) {
      const len = view.getUint32(at + 4, true);
      if (ascii(bytes, at, 4) === "ANMF") {
        frames++;
        if (!fits(2 * three(at + 8), 2 * three(at + 11), 1 + three(at + 14), 1 + three(at + 17)))
          return false;
      }
      at += 8 + len + (len & 1);
    }
  }
  if (type === "image/gif") {
    const table = (flags) => (flags & 0x80 ? 3 * (2 << (flags & 7)) : 0);
    for (let at = 13 + table(bytes[10]); at < bytes.length && bytes[at] !== 0x3b;) {
      if (bytes[at] === 0x2c) {
        frames++;
        const side = (n) => view.getUint16(at + n, true);
        if (!fits(side(1), side(3), side(5), side(7))) return false;
        at += 11 + table(bytes[at + 9]);
      } else at += 2;
      while (at < bytes.length && bytes[at]) at += bytes[at] + 1;
      at++;
    }
  }
  return frames <= 600 && frames * width * height <= 150e6;
}

// { type, ext, bytes } for a picture that could be rebuilt, or null.
// A webp that moves is only taken with { animated: true }.
export function sanitizeImage(bytes, { animated } = {}) {
  const kind =
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      ? ["image/jpeg", "jpg", jpeg]
      : ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n"
        ? ["image/png", "png", png]
        : ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP"
          ? ["image/webp", "webp", webp]
          : ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a"
            ? ["image/gif", "gif", gif]
            : null;

  if (!kind) return null;
  let clean = null;
  try {
    clean = kind[2](bytes, animated);
  } catch (_) {}
  return clean && { type: kind[0], ext: kind[1], bytes: clean };
}
