// Artist spotlight queue on the Radio page, edited in the admin panel (Spotlight tab).
// Saved in R2 as spotlight.json: { "tz": "America/Los_Angeles", "queue": [{ id, name, start, label, artist, picture }] }.
//   start    the day (YYYY-MM-DD, in tz) the artist goes live; it stays live until the next entry's day
//   label    optional: the text after "Artist spotlight ·" (blank = the month of start, e.g. "December 2026")
//   artist   optional: the Artist Index artist whose card the spotlight's button opens (the index's own spelling; blank = the name)
//   picture  (legacy, no longer chosen in the admin panel) a file kept in R2 at o/assets/spotlight/<name> (served by admin.js like any swapped file)
// The picture shown is the artist card's own picture (its custom picture link, else its Spotify picture), looked up by `artist` (or the name).
// With no entry live yet (nothing queued, or every entry starts in the future) the page shows the Spotlight texts from the Text tab.
import { logChange } from "./history.js";
import { liveRows } from "./artists.js";
import { loadProfiles } from "./profiles.js";
import { artistPathOf } from "./slug.js";

const KEY = "spotlight.json";
const ASSET_PREFIX = "o/"; // same prefix admin.js uses for swapped files
const MAX_ENTRIES = 60;
const MAX_NAME = 80;
const MAX_LABEL = 40;
const DEFAULT_TZ = "UTC";
export const IMAGE_KINDS = ["png", "jpg", "webp", "gif", "svg"];
export const IMAGE_MAX = 4 * 1024 * 1024;
const PIC_PATH = /^assets\/spotlight\/[a-z0-9-]+\.(png|jpg|webp|gif|svg)$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

const oneLine = (v, max) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function validDay(s) {
  const m = DAY.exec(String(s || ""));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

function validTz(tz) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return typeof tz === "string" && tz.length > 0 && tz.length < 60;
  } catch (_) {
    return false;
  }
}

/* Today's date (YYYY-MM-DD) where the site is run from. */
export function todayIn(tz, now) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: validTz(tz) ? tz : DEFAULT_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now || new Date());
}

function monthLabel(day) {
  const m = DAY.exec(day);
  return new Date(Date.UTC(+m[1], +m[2] - 1, 1)).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

// Keeps only complete entries, sorted by day, so a damaged file can never break the page.
function clean(raw) {
  const tz = raw && validTz(raw.tz) ? raw.tz : DEFAULT_TZ;
  const queue = [];
  for (const e of raw && Array.isArray(raw.queue) ? raw.queue : []) {
    const name = oneLine(e && e.name, MAX_NAME);
    if (!name || !validDay(e && e.start)) continue;
    queue.push({
      id: oneLine(e.id, 40) || crypto.randomUUID().slice(0, 8),
      name,
      start: e.start,
      label: oneLine(e.label, MAX_LABEL),
      artist: oneLine(e.artist, MAX_NAME),
      picture: PIC_PATH.test(String((e && e.picture) || "")) ? e.picture : "",
    });
  }
  queue.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  return { tz, queue: queue.slice(0, MAX_ENTRIES) };
}

async function read(env) {
  const obj = await env.ASSET_STORE.get(KEY);
  return obj ? clean(JSON.parse(await obj.text())) : { tz: DEFAULT_TZ, queue: [] };
}

let cache = { at: 0, data: null };
// Cached for 15 seconds per Worker instance, like the page text.
export async function loadSpotlight(env) {
  if (!env.ASSET_STORE) return { tz: DEFAULT_TZ, queue: [] };
  if (cache.data && Date.now() - cache.at < 15000) return cache.data;
  let data = cache.data || { tz: DEFAULT_TZ, queue: [] }; // R2 hiccup: keep what we had
  try {
    data = await read(env);
  } catch (_) {}
  cache = { at: Date.now(), data };
  return data;
}

/* The entry that is live today: the one with the latest start day that has already come. null = none yet. */
export function liveEntry(data, now) {
  const today = todayIn(data.tz, now);
  let live = null;
  for (const e of data.queue) if (e.start <= today) live = e;
  return live;
}

/* The entry typed into the admin panel's form, for the Preview button (?spprev=1&spname=&spstart=&splabel=&spartist=). null = no name typed. */
export function previewEntry(q) {
  const name = oneLine(q.get("spname"), MAX_NAME);
  if (!name) return null;
  const start = q.get("spstart");
  return { id: "preview", name, start: validDay(start) ? start : todayIn(DEFAULT_TZ), label: oneLine(q.get("splabel"), MAX_LABEL), artist: oneLine(q.get("spartist"), MAX_NAME), picture: "" };
}

/* The artist card's picture for an entry: custom picture link, else the Spotify picture. "" if the artist has none. */
function cardPicture(map, e) {
  const p = map[String(e.artist || e.name).trim().slice(0, 120).toLowerCase()];
  return (p && (p.pic || p.img)) || "";
}

/* Puts the live entry on the Radio page's spotlight card. Runs after the Text tab edits, so it wins over them. */
export async function applySpotlight(res, e, env) {
  let pic = "";
  try {
    pic = cardPicture(await loadProfiles(env), e);
  } catch (_) {}
  const rw = new HTMLRewriter()
    .on('[data-t="radio.spot.name"]', { element(el) { el.setInnerContent(esc(e.name), { html: true }); } })
    .on('[data-t="radio.spot.month"]', { element(el) { el.setInnerContent(esc(e.label || monthLabel(e.start)), { html: true }); } })
    .on("#spot", { element(el) { if (e.artist) el.setAttribute("data-artist", e.artist); } })
    .on('[data-l="radio.spot.card.url"]', { element(el) { el.setAttribute("href", artistPathOf(e.artist || e.name)); } });
  const src = pic || (e.picture ? "/" + e.picture : "");
  if (src) rw.on("#spot .spai img", { element(el) { el.setAttribute("src", src); el.setAttribute("referrerpolicy", "no-referrer"); } });
  const out = rw.transform(res);
  const headers = new Headers(out.headers);
  headers.delete("etag"); // the static file's etag no longer describes this body
  headers.set("cache-control", "public, no-cache");
  return new Response(out.body, { status: out.status, statusText: out.statusText, headers });
}

/* ---------------- admin API helpers (called from admin.js once the request is authenticated) ---------------- */

export async function describeSpotlight(env, url) {
  const data = await read(env);
  let rows = new Map();
  try {
    rows = await liveRows(env, url);
  } catch (_) {}
  let profiles = {};
  try {
    profiles = await loadProfiles(env, true);
  } catch (_) {}
  const now = new Date();
  const today = todayIn(data.tz, now);
  const live = liveEntry(data, now);
  return {
    tz: data.tz,
    today,
    max: MAX_ENTRIES,
    artists: [...rows.values()].map((r) => r[0]).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })),
    entries: data.queue.map((e) => ({ ...e, cardPic: cardPicture(profiles, e), status: live && e.id === live.id ? "live" : e.start > today ? "queued" : "past", artistMissing: !!e.artist && rows.size > 0 && !rows.has(e.artist.toLowerCase()) })),
  };
}

async function write(env, data, before) {
  await env.ASSET_STORE.put(KEY, JSON.stringify(data), { httpMetadata: { contentType: "application/json" } });
  cache = { at: Date.now(), data };
  // pictures nothing uses any more
  const used = new Set(data.queue.map((e) => e.picture).filter(Boolean));
  for (const e of before.queue) if (e.picture && !used.has(e.picture)) await env.ASSET_STORE.delete(ASSET_PREFIX + e.picture).catch(() => {});
}

export async function putSpotlightImage(env, buf, kind, mime, name) {
  const path = "assets/spotlight/" + crypto.randomUUID().slice(0, 8) + "." + kind;
  await env.ASSET_STORE.put(ASSET_PREFIX + path, buf, { httpMetadata: { contentType: mime }, customMetadata: { type: mime, name: name || "" } });
  return { path };
}

/* body: { action: "save", entry: { id?, name, start, label, artist, picture } }   (no id = a new entry)
      or { action: "delete", id }
      or { action: "tz", tz } */
export async function saveSpotlight(env, body, ctx) {
  const before = await read(env); // throws if R2 can't be read, so a save never overwrites what it couldn't see
  const next = { tz: before.tz, queue: before.queue.map((e) => ({ ...e })) };
  const action = body && body.action;
  let summary = "";
  const details = [];

  if (action === "tz") {
    if (!validTz(body.tz)) return { error: "That isn't a time zone.", status: 400 };
    next.tz = body.tz;
    summary = "Changed the spotlight time zone";
    details.push(body.tz);
  } else if (action === "delete") {
    const at = next.queue.findIndex((e) => e.id === body.id);
    if (at < 0) return { error: "That entry is already gone.", status: 404 };
    const [gone] = next.queue.splice(at, 1);
    summary = "Removed " + gone.name + " from the spotlight queue";
  } else if (action === "save") {
    const raw = body.entry || {};
    const name = oneLine(raw.name, MAX_NAME + 1);
    const label = oneLine(raw.label, MAX_LABEL + 1);
    const picture = String(raw.picture || "");
    let artist = oneLine(raw.artist, MAX_NAME + 1);
    if (artist) {
      const row = (await liveRows(env, ctx && ctx.url)).get(artist.toLowerCase());
      if (!row) return { error: "That artist isn't in the Artist Index.", status: 400 };
      artist = row[0];
    }
    if (!name) return { error: "The artist needs a name.", status: 400 };
    if (name.length > MAX_NAME) return { error: "The name is too long.", status: 400 };
    if (!validDay(raw.start)) return { error: "Pick the day it goes live.", status: 400 };
    if (label.length > MAX_LABEL) return { error: "The text is too long.", status: 400 };
    const id = typeof raw.id === "string" ? raw.id : "";
    const at = id ? next.queue.findIndex((e) => e.id === id) : -1;
    if (id && at < 0) return { error: "That entry no longer exists. Reload the tab.", status: 404 };
    if (next.queue.some((e, i) => i !== at && e.start === raw.start)) return { error: "Another artist already starts on that day.", status: 400 };
    // the picture comes from the artist card; only a legacy upload this entry already has is kept
    const keep = at >= 0 && PIC_PATH.test(picture) && next.queue[at].picture === picture ? picture : "";
    const entry = { id: at >= 0 ? id : crypto.randomUUID().slice(0, 8), name, start: raw.start, label, artist, picture: keep };
    if (at >= 0) next.queue[at] = entry;
    else {
      if (next.queue.length >= MAX_ENTRIES) return { error: "The queue is full. Remove some past artists.", status: 400 };
      next.queue.push(entry);
    }
    summary = (at >= 0 ? "Edited " : "Queued ") + name + " for the spotlight";
    details.push("Goes live " + raw.start);
    if (artist) details.push("Artist card: " + artist);
  } else {
    return { error: "Bad request", status: 400 };
  }

  const out = clean(next);
  await write(env, out, before);
  await logChange(env, { kind: "spotlight", summary, details, from: (ctx && ctx.from) || "" });
  return { ok: true };
}
