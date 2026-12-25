// Rebuilds an uploaded picture from only the parts needed to show it. Metadata (location, camera, comments,
// text) and anything hidden between the parts or after the end is left behind. Not a virus scanner.
const MAX_SIDE = 12000, MAX_PIXELS = 50e6; // tiny files can unpack into enormous pictures

const ascii = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));
const sized = (w, h) => w > 0 && h > 0 && w <= MAX_SIDE && h <= MAX_SIDE && w * h <= MAX_PIXELS;
function join(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// the one piece of photo data worth keeping: which way up it goes
function orientation(s) {
  if (ascii(s, 0, 6) !== "Exif\0\0" || s.length < 14) return 1;
  const v = new DataView(s.buffer, s.byteOffset + 6, s.length - 6), le = v.getUint16(0) === 0x4949;
  const dir = v.getUint32(4, le);
  if (dir + 2 > v.byteLength) return 1;
  for (let n = v.getUint16(dir, le), at = dir + 2; n > 0 && at + 12 <= v.byteLength; n--, at += 12)
    if (v.getUint16(at, le) === 0x0112) { const o = v.getUint16(at + 8, le); return o >= 1 && o <= 8 ? o : 1; }
  return 1;
}
const orientationOnly = (o) => new Uint8Array([0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0, 77, 77, 0, 42, 0, 0, 0, 8,
  0, 1, 1, 18, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);

function jpeg(b) {
  const parts = [b.subarray(0, 2)];
  let i = 2, frame = false, scan = false, turn = 1;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xd9) {
      if (!frame || !scan) return null;
      if (turn > 1) parts.splice(1, 0, orientationOnly(turn));
      parts.push(b.subarray(i, i + 2));
      return join(parts);
    }
    const end = i + 2 + ((b[i + 2] << 8) | b[i + 3]);
    if (end < i + 4 || end > b.length) return null;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      if (end < i + 9 || !sized((b[i + 7] << 8) | b[i + 8], (b[i + 5] << 8) | b[i + 6])) return null;
      frame = true;
    }
    if (m === 0xe1) turn = Math.max(turn, orientation(b.subarray(i + 4, end)));
    if ((m >= 0xc0 && m <= 0xcf) || (m >= 0xda && m <= 0xdd)) parts.push(b.subarray(i, end));
    else if (m === 0xee && end - i === 16 && ascii(b, i + 4, 5) === "Adobe") parts.push(b.subarray(i, end)); // says how colours are stored
    i = end;
    if (m === 0xda) { // the picture data runs until the next real marker
      scan = true;
      while (i + 1 < b.length && !(b[i] === 0xff && b[i + 1] !== 0 && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7))) i++;
      parts.push(b.subarray(end, i));
    }
  }
  return null;
}

function png(b) {
  const parts = [b.subarray(0, 8)], keep = ["IHDR", "PLTE", "tRNS", "gAMA", "cHRM", "sRGB", "IDAT", "IEND"];
  const v = new DataView(b.buffer, b.byteOffset, b.length);
  let data = false;
  for (let i = 8; i + 12 <= b.length;) {
    const len = v.getUint32(i), name = ascii(b, i + 4, 4), end = i + 12 + len;
    if (end > b.length) return null;
    if (i === 8 && (name !== "IHDR" || len !== 13 || !sized(v.getUint32(16), v.getUint32(20)))) return null;
    if (keep.includes(name)) parts.push(b.subarray(i, end));
    if (name === "IDAT") data = true;
    if (name === "IEND") return data ? join(parts) : null;
    i = end;
  }
  return null;
}

function webp(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.length), parts = [], stop = v.getUint32(4, true) + 8;
  if (stop > b.length) return null;
  let data = false;
  for (let i = 12; i + 8 <= stop;) {
    const name = ascii(b, i, 4), len = v.getUint32(i + 4, true), end = i + 8 + len + (len & 1);
    if (end > stop) return null;
    const c = b.slice(i, end), d = new DataView(c.buffer);
    if (name === "VP8X") {
      if (len !== 10 || c[8] & 2) return null; // no animations
      c[8] &= 0x10; // keep only "has see-through parts"
      if (!sized(1 + (d.getUint32(12, true) & 0xffffff), 1 + (d.getUint32(14, true) >>> 8))) return null;
      parts.push(c);
    } else if (name === "VP8 ") {
      if (len < 10 || !sized(d.getUint16(14, true) & 0x3fff, d.getUint16(16, true) & 0x3fff)) return null;
      parts.push(c); data = true;
    } else if (name === "VP8L") {
      const bits = len >= 5 ? d.getUint32(9, true) : 0;
      if (len < 5 || !sized(1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff))) return null;
      parts.push(c); data = true;
    } else if (name === "ALPH") parts.push(c);
    i = end;
  }
  if (!data) return null;
  const body = join(parts), head = b.slice(0, 12);
  new DataView(head.buffer).setUint32(4, body.length + 4, true);
  return join([head, body]);
}

function gif(b) {
  if (b.length < 14 || !sized(b[6] | (b[7] << 8), b[8] | (b[9] << 8))) return null;
  const table = (flags) => (flags & 0x80 ? 3 * (2 << (flags & 7)) : 0);
  const skip = (i) => { while (i < b.length && b[i]) i += b[i] + 1; return i + 1; }; // past a run of sub-blocks
  let i = 13 + table(b[10]), pictures = 0;
  const parts = [b.subarray(0, i)];
  while (i < b.length) {
    const start = i;
    if (b[i] === 0x3b) { parts.push(b.subarray(i, i + 1)); return pictures ? join(parts) : null; }
    if (b[i] === 0x2c) {
      i = skip(i + 10 + table(b[i + 9]) + 1);
      pictures++;
      if (i > b.length) return null;
      parts.push(b.subarray(start, i));
    } else if (b[i] === 0x21) {
      const label = b[i + 1], loop = label === 0xff && ascii(b, i + 3, 11) === "NETSCAPE2.0";
      i = skip(i + 2);
      if (i > b.length) return null;
      if (label === 0xf9 || loop) parts.push(b.subarray(start, i));
    } else return null;
  }
  return null;
}

// { type, ext, bytes } for a picture that could be rebuilt, or null
export function sanitizeImage(b) {
  const kind = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? ["image/jpeg", "jpg", jpeg]
    : ascii(b, 0, 8) === "\x89PNG\r\n\x1a\n" ? ["image/png", "png", png]
    : ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP" ? ["image/webp", "webp", webp]
    : ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a" ? ["image/gif", "gif", gif] : null;
  if (!kind) return null;
  let bytes = null;
  try { bytes = kind[2](b); } catch (_) {}
  return bytes && { type: kind[0], ext: kind[1], bytes };
}
