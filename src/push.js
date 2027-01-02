// Notifications on phones and computers while the site is closed (Web Push). notices.js calls
// tellDevices() for each new notification, feed.js answers these with the rest:
//   GET  /api/feed/push    { key }: what a browser needs to sign up
//   POST /api/feed/push    { on, sub }: sub is the browser's own address for it
//
// In R2, neither is in a backup:
//   accounts/feed/push/key.json         the site's key pair, made the first time it is needed
//   accounts/feed/push/<account>.json   { list: [{ e: address, p, a: its keys, s: the login it was
//                                         turned on with }] }
// A device hears nothing once that login has ended.
import { change, json, loadUser, picUrl, readJson, SESSIONS, shownName } from "./accounts.js";
import { sidesOf } from "./blocks.js";

const PUSH = "accounts/feed/push/";
const KEY = PUSH + "key.json";
const DEVICES = 10; // for one account
const FRESH = 60000; // a like that was taken back and given again is an old notification
const TEXT = 140;

const enc = new TextEncoder();
const base64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const unbase = (text) =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const join = (...parts) => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
};

/* ---- The site's keys ---- */

async function siteKey(env) {
  const saved = await readJson(env, KEY);
  if (saved && saved.data.jwk) return saved.data;
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const pub = base64url(await crypto.subtle.exportKey("raw", pair.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  let now = null;
  await change(env, KEY, {}, (data) => {
    now = data;
    if (data.jwk) return false; // someone else was faster
    Object.assign(data, { pub, jwk });
  });
  return now;
}

// tells the push service who is sending
async function passFor(key, address) {
  const part = (data) => base64url(enc.encode(JSON.stringify(data)));
  const body =
    part({ typ: "JWT", alg: "ES256" }) +
    "." +
    part({
      aud: new URL(address).origin,
      exp: Math.floor(Date.now() / 1000) + 43200,
      sub: "https://furrest.net",
    });
  const signer = await crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: key.jwk.x, y: key.jwk.y, d: key.jwk.d },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  const sign = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signer,
    enc.encode(body)
  );
  return "vapid t=" + body + "." + base64url(sign) + ", k=" + key.pub;
}

/* ---- Locking a message so only the device can read it (RFC 8291) ---- */

const CURVE = { name: "ECDH", namedCurve: "P-256" };

async function derive(secret, salt, info, length) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8)
  );
}

/* "fixed" is only there to try it with known numbers */
export async function lock({ p, a }, bytes, fixed = {}) {
  const pair = fixed.pair || (await crypto.subtle.generateKey(CURVE, true, ["deriveBits"]));
  const salt = fixed.salt || crypto.getRandomValues(new Uint8Array(16));
  const theirs = unbase(p);
  const ours = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, CURVE, false, []) },
      pair.privateKey,
      256
    )
  );
  const info = join(enc.encode("WebPush: info\0"), theirs, ours);
  const secret = await derive(shared, unbase(a), info, 32);
  const lockKey = await derive(secret, salt, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await derive(secret, salt, enc.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", lockKey, "AES-GCM", false, ["encrypt"]);
  const locked = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce },
    aes,
    join(bytes, new Uint8Array([2]))
  );
  const size = new Uint8Array([0, 0, 16, 0]);
  return join(salt, size, new Uint8Array([ours.length]), ours, new Uint8Array(locked));
}

/* ---- Devices ---- */

const listKey = (id) => PUSH + id + ".json";

// only the push services of the browsers, so nobody can make the site call some other address
function goodAddress(raw) {
  try {
    const url = new URL(String(raw));
    return (
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      url.href.length <= 1000 &&
      /^(fcm\.googleapis\.com|web\.push\.apple\.com|([\w-]+\.)+(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))$/.test(
        url.hostname
      )
    );
  } catch (_) {
    return false;
  }
}

export const pushKey = async (env) => json({ key: (await siteKey(env)).pub });

/* session: the R2 key of the login, or "" */
export async function setDevice(env, me, body, session) {
  const sub = body.sub || {};
  const { p256dh, auth } = sub.keys || {};
  const on = body.on === true;
  if (!goodAddress(sub.endpoint)) return json({ error: "This browser can't be used for it." }, 400);
  if (on && !(/^B[\w-]{86}$/.test(p256dh || "") && /^[\w-]{22}$/.test(auth || "") && session))
    return json({ error: "Bad request." }, 400);
  const one = { e: sub.endpoint, p: p256dh, a: auth, s: session.slice(SESSIONS.length, -5) };
  await change(env, listKey(me.id), { list: [] }, (data) => {
    const rest = data.list.filter((each) => each.e !== sub.endpoint);
    if (!on && rest.length === data.list.length) return false;
    data.list = on ? [one, ...rest].slice(0, DEVICES) : rest;
  });
  return json({ ok: true, on });
}

export const forgetDevices = (env, id) => env.ASSET_STORE.delete(listKey(id));

async function send(env, key, device, bytes, tag) {
  const res = await fetch(device.e, {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
    headers: {
      authorization: await passFor(key, device.e),
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      ttl: "86400",
      urgency: "normal",
      ...(tag ? { topic: tag } : {}),
    },
    body: await lock(device, bytes),
  });
  if (res.body) await res.body.cancel().catch(() => {});
  return res.status !== 404 && res.status !== 410; // gone: turned off or removed there
}

/* ---- What it says ---- */

const DID = {
  like: "liked your post",
  repost: "reposted your post",
  follow: "followed you",
  quote: "quoted your post",
  reply: "replied to you",
  tag: "tagged you",
  in: "tagged you",
};

/* note: "<whose>/<id>", about: the same as in notices.js. Never fails. */
export async function tellDevices(env, note, about, madeAt) {
  try {
    if (Date.now() - madeAt > FRESH || !DID[about.k]) return;
    const whose = note.slice(0, note.indexOf("/"));
    const saved = await readJson(env, listKey(whose));
    const list = saved ? saved.data.list : [];
    if (!list.length) return;
    const [user, from, sides, post] = await Promise.all([
      loadUser(env, whose),
      loadUser(env, about.f),
      sidesOf(env, { id: whose }),
      readJson(env, "accounts/feed/posts/" + (about.p || about.o || "-") + ".json"),
    ]);
    if (!user || user.banned || !from || from.banned || sides.hidden.has(from.id)) return;
    const one = post && post.data;
    if (about.k !== "follow" && !one) return;
    const by = about.p ? from.name : user.name; // who wrote the post it is about
    const words = [...((one && one.text) || "").replace(/\s+/g, " ")];
    const tag = /^(like|repost)$/.test(about.k) ? about.k + about.o : note.slice(-13);
    const bytes = enc.encode(
      JSON.stringify({
        title: shownName(from) + " " + DID[about.k],
        body: words.slice(0, TEXT).join("") + (words.length > TEXT ? "\u2026" : ""),
        icon: picUrl(from, "icon") || "/assets/icons/app-192.png",
        url: one ? "/profile/" + by + "/status/" + one.num : "/profile/" + from.name,
        tag,
      })
    );
    const key = await siteKey(env);
    const gone = [];
    await Promise.all(
      list.map(async (device) => {
        const login = await readJson(env, SESSIONS + device.s + ".json");
        const there =
          login &&
          login.data.user === whose &&
          login.data.epoch === user.epoch &&
          login.data.until > Date.now();
        // a service that doesn't answer now may do so next time
        const ok = there && (await send(env, key, device, bytes, tag).catch(() => true));
        if (!ok) gone.push(device);
      })
    );
    if (gone.length)
      await change(env, listKey(whose), { list: [] }, (data) => {
        data.list = data.list.filter(
          (each) => !gone.some((one) => one.e === each.e && one.s === each.s)
        );
      });
  } catch (_) {}
}
