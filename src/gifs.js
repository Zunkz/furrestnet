// GIFs for posts, from KLIPY (docs.klipy.com). Off without the secret KLIPY_KEY.
//   GET /api/feed/gifs?q=&page=    { gifs, more }: what people look for, or what is liked now
// The key stays here. A GIF in the answer is signed, and a post is only taken with one that is:
// what the browser sends about it can't be changed on the way. KLIPY gets a hash, no names.
import { json } from "./accounts.js";
import { take, waitText } from "./guard.js";

const API = "https://api.klipy.com/api/v1/";
const HOSTS = ["static.klipy.com"]; // where the pictures are
const EACH = 24;
const PAGES = 20;
const KEEP = 5 * 60000; // answers are kept this long
const HEAVY = 5 * 1024 * 1024;
const SIDE = 4096;

export const gifsOn = (env) => !!env.KLIPY_KEY;

/* ---- Signing ---- */

const bytesOf = (text) => new TextEncoder().encode(text);
const hex = (buffer) =>
  [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");

const keyOf = (env) =>
  crypto.subtle.importKey(
    "raw",
    bytesOf("gifs|" + (env.ADMIN_SECRET || env.ADMIN_PASSWORD) + "|" + env.KLIPY_KEY),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
const sign = async (key, text) => hex(await crypto.subtle.sign("HMAC", key, bytesOf(text)));
const signed = (gif) =>
  "gif|" + JSON.stringify([gif.url, gif.still, gif.w, gif.h, gif.alt, gif.share || ""]);

/* ---- What KLIPY says ---- */

function media(raw) {
  try {
    const url = new URL(String((raw && raw.url) || ""));
    const [w, h] = [Math.round(Number(raw.width)), Math.round(Number(raw.height))];
    if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
    if (!HOSTS.includes(url.hostname) || url.href.length > 500) return null;
    if (!(w > 0 && h > 0 && w <= SIDE && h <= SIDE) || Number(raw.size) > HEAVY) return null;
    return { url: url.href, w, h };
  } catch (_) {
    return null;
  }
}

// the first of these sizes that is there and can be used
function first(file, sizes, types) {
  for (const size of sizes)
    for (const type of types) {
      const found = media(((file || {})[size] || {})[type]);
      if (found) return found;
    }
  return null;
}

const plain = (text) =>
  [...String(text || "").replace(/[\p{C}\s]+/gu, " ")].slice(0, 120).join("").trim();

// null for one that can't be shown
export function readGif(raw) {
  const file = raw && (raw.file || raw.files);
  const moving = first(file, ["md", "hd", "sm", "xs"], ["webp", "gif"]);
  const still = first(file, ["md", "hd", "sm", "xs"], ["jpg"]);
  if (!moving || !still) return null;
  const share = first(file, ["md", "sm", "xs"], ["gif"]); // for link previews
  const small = first(file, ["sm", "xs", "md"], ["webp", "gif"]) || moving;
  const quiet = first(file, ["sm", "xs", "md"], ["jpg"]) || still;
  return {
    url: moving.url,
    still: still.url,
    w: moving.w,
    h: moving.h,
    alt: plain(raw.title),
    share: share ? share.url : "",
    small: small.url,
    quiet: quiet.url,
  };
}

async function ask(env, me, key, q, page) {
  const who = (await sign(key, "who|" + me.id)).slice(0, 32);
  const url = new URL(
    API + encodeURIComponent(env.KLIPY_KEY) + "/gifs/" + (q ? "search" : "trending")
  );
  if (q) url.searchParams.set("q", q);
  url.searchParams.set("page", page);
  url.searchParams.set("per_page", EACH);
  url.searchParams.set("customer_id", who);
  url.searchParams.set("content_filter", "high");
  url.searchParams.set("format_filter", "webp,gif,jpg");
  const res = await fetch(url, {
    signal: AbortSignal.timeout(6000),
    headers: { accept: "application/json" },
  });
  if (!res.ok) throw new Error("status " + res.status);
  const got = await res.json();
  const data = (got && got.data) || {};
  const list = Array.isArray(data) ? data : Array.isArray(data.data) ? data.data : [];
  const gifs = list.slice(0, 50).map(readGif).filter(Boolean);
  for (const gif of gifs) gif.sig = await sign(key, signed(gif));
  return { gifs, more: data.has_next === true && page < PAGES };
}

/* ---- For the browser ---- */

const memory = new Map(); // "<page>|<words>": { at, answer }

export async function findGifs(request, env, url, me) {
  if (!gifsOn(env)) return json({ error: "Not found" }, 404);
  if (!me) return json({ error: "Please log in." }, 401);
  const q = plain(url.searchParams.get("q")).slice(0, 50).toLowerCase();
  const page = Math.min(PAGES, Math.max(1, Math.floor(Number(url.searchParams.get("page"))) || 1));
  const name = page + "|" + q;
  const had = memory.get(name);
  if (had && Date.now() - had.at < KEEP) return json(had.answer);

  // only what goes on to KLIPY is counted
  const tries = await take(env, request, "feed-gifs", { max: 200, minutes: 60 });
  if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  try {
    const answer = await ask(env, me, await keyOf(env), q, page);
    if (memory.size >= 200) memory.delete(memory.keys().next().value);
    memory.delete(name);
    memory.set(name, { at: Date.now(), answer });
    return json(answer);
  } catch (err) {
    // never the address: the key is in it
    console.error(
      "gifs: " +
        String((err && err.message) || "")
          .split(env.KLIPY_KEY)
          .join("***")
    );
    return json({ error: "GIFs can't be loaded right now." }, 502);
  }
}

/* What a post keeps of the GIF it was sent with, or null when it isn't one of ours */
export async function checkGif(env, raw) {
  if (!gifsOn(env) || !raw || typeof raw !== "object") return null;
  const { url, still, w, h, alt, sig, share = "" } = raw;
  if (![url, still, alt, sig, share].every((s) => typeof s === "string")) return null;
  const sound = [url, still, share || url].every((one) => media({ url: one, width: w, height: h }));
  if (!sound || !/^[0-9a-f]{64}$/.test(sig)) return null;
  const gif = { url, still, w, h, alt, ...(share ? { share } : {}) };
  const mark = Uint8Array.from(sig.match(/../g), (two) => parseInt(two, 16));
  const right = await crypto.subtle.verify("HMAC", await keyOf(env), mark, bytesOf(signed(gif)));
  return right ? gif : null;
}

/* Whether a picture that sanitizeImage() has rebuilt has more than one frame */
export function moves(bytes, type) {
  const name = (at) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (type === "image/webp") return name(12) === "VP8X" && !!(bytes[20] & 2);
  if (type !== "image/gif") return false;
  const table = (flags) => (flags & 0x80 ? 3 * (2 << (flags & 7)) : 0);
  let frames = 0;
  for (let at = 13 + table(bytes[10]); at < bytes.length && bytes[at] !== 0x3b;) {
    if (bytes[at] === 0x2c) {
      if (++frames > 1) return true;
      at += 11 + table(bytes[at + 9]);
    } else at += 2;
    while (at < bytes.length && bytes[at]) at += bytes[at] + 1;
    at++;
  }
  return false;
}
