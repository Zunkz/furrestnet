// Backup and restore of the R2 bucket (Files tab). The panel packs and unpacks the ZIP itself and
// moves one file per request, so the Worker never holds more than one.
//   GET  /api/admin/backup?cursor=   one page of the list
//   GET  /api/admin/backup/file      one file (?key=)
//   PUT  /api/admin/backup/file      puts one back
//   POST /api/admin/backup/check     which files of a backup can be put back
//   POST /api/admin/backup/done      notes a finished restore in the change log
import { GUARD } from "./guard.js";
import { INVITES, SESSIONS, sweepSessions } from "./accounts.js";
import { logChange } from "./history.js";
import { MB, TYPES } from "./limits.js";
import { namelessPoll, VOTED } from "./polls.js";
import { sanitizeImage } from "./sanitize.js";
import { soundType } from "./sounds.js";
import { videoType } from "./videos.js";

const MAX_KEY = 200;
const MAX_FILES = 60000; // a plain ZIP holds 65535
const JSON_MAX = 20 * MB;
const PICTURE = ["png", "jpg", "webp", "gif"];

const DATA =
  /^(artists|artist-updated|artist-dates|profiles|events|submissions|takedowns|spotlight|menus|text|theme|themes|blacklist|changelog)\.json$/;

// Everything the site stores. "clean": pictures from visitors, which go through sanitize.js again.
const FILES = [
  { is: DATA, json: true, max: JSON_MAX },
  { is: /^history\/(artists|text)\/\d{13}-[a-z0-9]{1,8}$/, json: true, max: JSON_MAX },
  { is: /^analytics\/\d{4}-\d\d-\d\d\.json$/, json: true, max: 2 * MB },
  {
    is: /^accounts\/(settings|owners|badges|kinds|claims|shown)\.json$/,
    json: true,
    max: JSON_MAX,
  },
  { is: /^accounts\/users\/[0-9a-f-]{36}\.json$/, json: true, max: 20000 },
  { is: /^accounts\/favs\/[0-9a-f-]{36}\.json$/, json: true, max: 100000 },
  {
    is: /^accounts\/pics\/[0-9a-f-]{36}-(icon|banner)(-[\w-]{16})?$/,
    kinds: ["jpg"],
    max: 2 * MB,
    clean: true,
  },
  {
    is: /^accounts\/pics\/[0-9a-f-]{36}-(icon|banner)-gif$/,
    kinds: ["gif"],
    max: 2 * MB + 1000,
    clean: true,
  },
  { is: /^accounts\/names\/[a-z0-9_-]{3,20}$/, json: true, max: 200 },
  { is: /^accounts\/logins\/(discord|google|fluxer)-\d{1,64}$/, json: true, max: 200 },
  {
    is: /^accounts\/feed\/((posts|polls)\/[0-9a-z]{13}|nums\/\d{8,12}|(follows|seen|blocks|pins|saved)\/[0-9a-f-]{36}|reports|settings|top)\.json$/,
    json: true,
    max: 2 * MB,
  },
  {
    is: /^accounts\/feed\/(all|(by|notes)\/[0-9a-f-]{36}|(threads|quotes)\/[0-9a-z]{13}|fans\/[0-9a-f-]{36})\/[0-9a-z-]{13,36}$/,
    json: true,
    max: 10,
  },
  {
    is: /^accounts\/feed\/pics\/[0-9a-z]{24}$/,
    kinds: PICTURE,
    max: (TYPES.pics.most + 1) * MB,
    clean: true,
    animated: true,
  },
  { is: /^accounts\/feed\/sounds\/[0-9a-z]{24}$/, sound: true, max: TYPES.audio.most * MB },
  {
    is: /^accounts\/feed\/videos\/[0-9a-z]{24}\.(mp4|webm)$/,
    video: true,
    max: TYPES.video.most * MB,
  },
  { is: /^banners\/[0-9a-f]{20}\.jpg$/, kinds: ["jpg"], max: 2 * MB },
  { is: /^event-(banner|icon)s\/[0-9a-f-]{36}$/, kinds: PICTURE, max: 2 * MB, clean: true },
  {
    is: /^takedown-proofs\/\d{13}-[a-z0-9]{1,6}\.(png|jpg|webp|gif)$/,
    kinds: PICTURE,
    max: 5 * MB,
    clean: true,
  },
  { is: /^o\/assets\/artists\/[a-z0-9]{8}\.(png|jpg|webp|gif)$/, kinds: PICTURE, max: 5 * MB },
  {
    is: /^o\/assets\/(theme|spotlight)\/[a-z0-9-]+\.(png|jpg|webp|gif|svg)$/,
    kinds: [...PICTURE, "svg"],
    max: 5 * MB,
  },
];

const META = [
  "type",
  "name",
  "src",
  "s",
  "f",
  "created",
  "logins",
  "banned",
  "until",
  "verified",
  "invited",
  "pics",
  "icon",
  "links",
  "waiting",
  "kind",
  "display",
  "pronouns",
  "bio",
  "b",
  "p",
  "r",
  "k",
  "o",
]; // the details the site keeps with a file
const META_MAX = 1000;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

// neither try counters nor sign-ins belong in a backup, nor who voted
const left = (key) => [GUARD, SESSIONS, INVITES, VOTED].some((skip) => key.startsWith(skip));

const unsafe = (key) =>
  typeof key !== "string" ||
  !key ||
  key.length > MAX_KEY ||
  left(key.toLowerCase()) ||
  /^\/|\\|[\u0000-\u001f\u007f]/.test(key) ||
  key.split("/").some((part) => part === "." || part === "..");

// what may be stored under a key, or null; "assets" are the swappable files of admin.js
function ruleFor(key, assets) {
  if (unsafe(key)) return null;
  const asset = key.startsWith("o/") && assets.get(key.slice(2));
  return asset || FILES.find((rule) => rule.is.test(key)) || null;
}

/* { files: [{ key, size, contentType, customMetadata }], cursor } */
export async function listBackup(env, cursor) {
  const page = await env.ASSET_STORE.list({
    cursor: cursor || undefined,
    limit: 1000,
    include: ["httpMetadata", "customMetadata"],
  });

  return {
    files: page.objects
      .filter((obj) => !left(obj.key))
      .map((obj) => ({
        key: obj.key,
        size: obj.size,
        contentType: (obj.httpMetadata && obj.httpMetadata.contentType) || "",
        customMetadata: obj.customMetadata || {},
      })),
    cursor: page.truncated ? page.cursor : "",
  };
}

export async function readBackupFile(env, key) {
  if (!key || left(key)) return json({ error: "Bad request" }, 400);
  const obj = await env.ASSET_STORE.get(key);
  if (!obj) return json({ error: "Not found" }, 404);
  const poll = await namelessPoll(obj);
  return new Response(poll || obj.body, {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": "attachment",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-size": String(poll ? poll.length : obj.size), // to notice a download that was cut off
    },
  });
}

/* { keys } -> { skip }: files that aren't the site's own. An unsafe name refuses the whole backup. */
export function checkBackup(body, assets) {
  const keys = body && body.keys;
  if (!Array.isArray(keys) || !keys.length || keys.length > MAX_FILES || keys.some(unsafe))
    return json({ error: "That backup can't be used." }, 400);
  return json({ skip: keys.filter((key) => !ruleFor(key, assets)) });
}

// sent as a header, so it is URL-encoded JSON
function readMeta(header) {
  const meta = {};
  try {
    const sent = JSON.parse(decodeURIComponent(header || "")) || {};
    for (const name of META)
      if (typeof sent[name] === "string") meta[name] = sent[name].slice(0, META_MAX);
  } catch (_) {}
  return meta;
}

function isData(bytes) {
  try {
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return !!data && typeof data === "object";
  } catch (_) {
    return false;
  }
}

/* typeOf(bytes, kinds) is the upload check of admin.js: the picture's type, or null */
export async function restoreFile(request, env, { assets, typeOf }) {
  const key = new URL(request.url).searchParams.get("key") || "";
  const rule = ruleFor(key, assets);
  if (!rule) return json({ error: "That file can't be restored." }, 400);

  const tooBig = () => json({ error: "That file is too big." }, 413);
  if (Number(request.headers.get("content-length") || 0) > rule.max) return tooBig();
  let bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > rule.max) return tooBig();
  if (!bytes.length) return json({ error: "Empty file." }, 400);

  // the type always comes from the content, never from the backup
  const type = rule.json
    ? isData(bytes) && "application/json"
    : rule.sound
      ? soundType(bytes)
      : rule.video
        ? videoType(bytes) && key.endsWith(videoType(bytes)) && "video/" + videoType(bytes)
        : typeOf(bytes, rule.kinds);
  if (!type) return json({ error: "That file is damaged." }, 415);

  // unchanged for every picture that was cleaned when it came in
  const clean = rule.clean && sanitizeImage(bytes, { animated: rule.animated });
  if (clean) bytes = clean.bytes;

  const customMetadata = readMeta(request.headers.get("x-meta"));
  if (customMetadata.type) customMetadata.type = type;
  await env.ASSET_STORE.put(key, bytes, { httpMetadata: { contentType: type }, customMetadata });
  return json({ ok: true });
}

export async function finishRestore(env, body, from) {
  const count = Math.floor(Number(body && body.count)) || 0;
  const date = /^\d{4}-\d\d-\d\d/.exec(String(body && body.date));
  if (count < 1 || !date) return json({ error: "Bad request" }, 400);
  // the words are gathered again from the posts that are there now
  const words = await env.ASSET_STORE.list({ prefix: "accounts/feed/search/" });
  if (words.objects.length) await env.ASSET_STORE.delete(words.objects.map((obj) => obj.key));
  await sweepSessions(env, true); // or logins that were ended would work again
  await logChange(env, {
    kind: "restore",
    summary:
      "Restored the backup from " + date[0] + " (" + count + (count === 1 ? " file)" : " files)"),
    from,
  });
  return json({ ok: true });
}
