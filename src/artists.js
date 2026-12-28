// Artist Index artists: add / remove / edit from the admin panel (Artists tab).
// The shipped list stays in public/js/data/artists.js. Edits are kept in R2 (artists.json) as
//   { added: [ [name, genres, platforms, onRadio?, spotifyId?], ... ], removed: [ "artist name", ... ] }
// and the Worker appends a few lines to artists.js as it serves it, so the page sees the edited list straight away.

import { track, cleanNote } from "./history.js";
import { blockChecker, withReason } from "./blocklist.js";

const KEY = "artists.json";
const UPDATED_KEY = "artist-updated.json"; // { "lower-case name": "YYYY-MM-DDTHH:MM:SS.mmmZ" }: when each artist's entry was last added or changed (drives "Recently updated" sorting). Older entries may be just "YYYY-MM-DD".
const DATES_KEY = "artist-dates.json"; // { "lower-case name": "YYYY-MM-DD" }: the day each artist was added (drives the "New" tag on the Artist Index)
export const PLATS = ["Bandcamp", "Spotify", "SoundCloud", "YouTube", "Apple Music", "Tidal", "Mixcloud"];
// Social accounts shown on the artist's profile pop-up. They live in the same "links" object as the platform links ({ "Bluesky": "https://bsky.app/profile/...", "Twitter": "https://x.com/...", "Instagram": "https://www.instagram.com/..." }).
export const SOCIALS = ["Bluesky", "Twitter", "Instagram"];
/* Bandcamp, SoundCloud, YouTube and Mixcloud links can be sent as just a username. Anything that isn't a plain username (a link, say) is returned as it came. */
const USERNAMES = {
  Bandcamp: [/^@?([A-Za-z0-9][A-Za-z0-9-]{0,62})$/, (u) => "https://" + u.toLowerCase() + ".bandcamp.com"],
  SoundCloud: [/^@?([A-Za-z0-9_-]{2,40})$/, (u) => "https://soundcloud.com/" + u],
  YouTube: [/^@?([A-Za-z0-9._-]{3,30})$/, (u) => "https://www.youtube.com/@" + u],
  Mixcloud: [/^@?([A-Za-z0-9_-]{1,40})$/, (u) => "https://www.mixcloud.com/" + u],
};
export const USERNAME_PLATS = Object.keys(USERNAMES);
export function userLink(plat, raw) {
  const v = String(raw ?? "").trim();
  const rule = USERNAMES[plat];
  if (!rule || !v || /[\s/:]/.test(v)) return v;
  if (v.includes(".") && !v.startsWith("@")) return v; // looks like a web address (name.com), not a username
  const m = rule[0].exec(v);
  return m ? rule[1](m[1]) : v;
}
const IG_RESERVED = new Set(["p", "reel", "reels", "explore", "accounts", "stories", "tv", "direct", "about", "legal"]);
/* A handle or link in, a clean link out. Returns "" (blank), the link, or null (not something we understand). */
export const socialHint = (k) => (k === "Twitter" ? "a Twitter handle (like @name) or a twitter.com / x.com link" : k === "Instagram" ? "an Instagram handle (like @name) or an instagram.com link" : "a Bluesky handle (like name.bsky.social) or a bsky.app link");
export function cleanSocial(kind, raw) {
  const v = String(raw ?? "").trim();
  if (!v) return "";
  if (kind === "Instagram") {
    const m = /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/@?([A-Za-z0-9._]{1,30})(?:[/?#].*)?$/i.exec(v) || /^@?([A-Za-z0-9._]{1,30})$/.exec(v);
    return m && !IG_RESERVED.has(m[1].toLowerCase()) ? "https://www.instagram.com/" + m[1] : null;
  }
  if (kind === "Twitter") {
    const m = /^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/@?([A-Za-z0-9_]{1,15})(?:[/?#].*)?$/i.exec(v) || /^@?([A-Za-z0-9_]{1,15})$/.exec(v);
    return m ? "https://x.com/" + m[1] : null;
  }
  const m =
    /^(?:https?:\/\/)?(?:www\.)?bsky\.app\/profile\/@?([A-Za-z0-9][A-Za-z0-9.:-]{0,250})(?:[/?#].*)?$/i.exec(v) ||
    /^@?((?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,})$/.exec(v) ||
    /^(did:plc:[a-z0-9]{10,})$/.exec(v);
  return m ? "https://bsky.app/profile/" + m[1] : null;
}
/* The artist's own website (the globe next to their name). It sits in the "links" object as "Website"; it is not a music platform.
   "name.com" gets https:// added. Returns "" (blank), the link, or null (not a web address). */
export function cleanWebsite(raw) {
  let v = String(raw ?? "").trim();
  if (!v) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = "https://" + v;
  return v.length <= 400 && /^https?:\/\/[^\s\/?#@]+\.[^\s\/?#@]+(?:[\/?#]\S*)?$/i.test(v) ? v : null;
}
const ASSET_PATH = "/js/data/artists.js";
const MAX_ADDED = 3000;
const MAX_REMOVED = 6000;
const lc = (s) => String(s).toLowerCase();

let cache = { at: 0, ed: null };
export async function loadArtists(env, force) {
  if (!env.ASSET_STORE) return { added: [], removed: [] };
  if (!force && cache.ed && Date.now() - cache.at < 15000) return cache.ed;
  let ed = { added: [], removed: [] };
  try {
    const obj = await env.ASSET_STORE.get(KEY);
    if (obj) {
      const raw = JSON.parse(await obj.text());
      if (Array.isArray(raw.added)) ed.added = raw.added.filter((r) => Array.isArray(r) && typeof r[0] === "string");
      if (Array.isArray(raw.removed)) ed.removed = raw.removed.filter((n) => typeof n === "string");
    }
  } catch (_) {
    ed = cache.ed || ed;
  }
  cache = { at: Date.now(), ed };
  return ed;
}

/* Turns one submitted artist into a row of the same shape as artists.js, or returns { error }. */
export function cleanRow(r) {
  if (!r || typeof r !== "object") return { error: "Bad artist." };
  const name = String(r.name ?? r[0] ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!name) return { error: "Every artist needs a name." };
  if (name.length > 120) return { error: `"${name.slice(0, 30)}…" is too long a name.` };
  const g = r.genres ?? r[1] ?? "";
  const genres = [...new Set(String(g).split(",").map((x) => x.replace(/\s+/g, " ").trim().toUpperCase()).filter(Boolean))].join(", ");
  if (genres.length > 300) return { error: `Too many genres for ${name}.` };
  const p = r.platforms ?? r[2] ?? [];
  const list = Array.isArray(p) ? p : String(p).split(",");
  const wanted = list.map((x) => String(x).trim());
  const platforms = PLATS.filter((x) => wanted.includes(x)).join(",");
  const onRadio = !!(r.onRadio ?? r[3]);
  let sp = String(r.spotify ?? r[4] ?? "").trim();
  if (sp) {
    const m = /artist\/([A-Za-z0-9]{22})(?![A-Za-z0-9])/.exec(sp) || /^([A-Za-z0-9]{22})$/.exec(sp);
    if (!m) return { error: `${name}: the Spotify artist needs to be a Spotify artist link or its 22-character ID.` };
    sp = m[1];
  }
  // direct links to the other platforms: { "Bandcamp": "https://..." }
  const links = {};
  const rawLinks = r.links ?? r[5];
  if (rawLinks && typeof rawLinks === "object") {
    for (const pl of PLATS) {
      const u = String(rawLinks[pl] ?? "").trim();
      if (!u) continue;
      if (pl === "Spotify") continue; // Spotify uses the artist link box above
      if (u.length > 400 || !/^https?:\/\/[^\s]+$/i.test(u)) return { error: `${name}: the ${pl} link needs to be a full web address starting with https://` };
      links[pl] = u;
    }
    for (const sc of SOCIALS) {
      const u = cleanSocial(sc, rawLinks[sc]);
      if (u === null) return { error: `${name}: the ${sc} box needs ${socialHint(sc)}.` };
      if (u) links[sc] = u;
    }
    const web = cleanWebsite(rawLinks.Website);
    if (web === null) return { error: `${name}: the website needs to be a web address, like https://example.com.` };
    if (web) links.Website = web;
  }
  const hasLinks = Object.keys(links).length > 0;
  // platforms switched off for this artist (left out of their "Find on…" menu); everything else shows
  const rawHidden = r.hidden ?? r[6];
  const hidden = Array.isArray(rawHidden) ? [...PLATS, ...SOCIALS, "Website"].filter((x) => rawHidden.includes(x)) : [];
  const hasHidden = hidden.length > 0;
  const plats = PLATS.filter((x) => platforms.split(",").includes(x) || links[x] || (x === "Spotify" && sp)).join(",");
  const row = [name, genres, plats];
  if (onRadio || sp || hasLinks || hasHidden) row.push(onRadio ? 1 : 0);
  if (sp || hasLinks || hasHidden) row.push(sp);
  if (hasLinks || hasHidden) row.push(links);
  if (hasHidden) row.push(hidden);
  return { row };
}

let dcache = { at: 0, map: {} };
export async function loadDates(env, force) {
  if (!env.ASSET_STORE) return {};
  if (!force && Date.now() - dcache.at < 15000) return dcache.map;
  let map = dcache.map;
  try {
    const obj = await env.ASSET_STORE.get(DATES_KEY);
    map = {};
    if (obj) {
      const raw = JSON.parse(await obj.text());
      for (const k of Object.keys(raw || {})) if (/^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/.test(String(raw[k]))) map[k] = raw[k];
    }
  } catch (_) {}
  dcache = { at: Date.now(), map };
  return map;
}

let ucache = { at: 0, map: {} };
export async function loadUpdated(env, force) {
  if (!env.ASSET_STORE) return {};
  if (!force && Date.now() - ucache.at < 15000) return ucache.map;
  let map = ucache.map;
  try {
    const obj = await env.ASSET_STORE.get(UPDATED_KEY);
    map = {};
    if (obj) {
      const raw = JSON.parse(await obj.text());
      for (const k of Object.keys(raw || {})) if (/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z)?$/.test(String(raw[k]))) map[k] = raw[k];
    }
  } catch (_) {}
  ucache = { at: Date.now(), map };
  return map;
}

/* Stamps the time on every artist in `nextAdded` that is new or whose saved row differs from the one in `prevAdded`.
   Rows changed by the same save get times one millisecond apart, in list order, so they don't tie. */
async function stampUpdated(env, prevAdded, nextAdded) {
  try {
    const prev = new Map(prevAdded.map((r) => [lc(r[0]), JSON.stringify(r)]));
    const map = { ...(await loadUpdated(env, true)) };
    const now = Date.now();
    let n = 0;
    for (const r of nextAdded) {
      const k = lc(r[0]);
      if (prev.get(k) === JSON.stringify(r)) continue;
      map[k] = new Date(now + n++).toISOString();
    }
    if (!n) return;
    await env.ASSET_STORE.put(UPDATED_KEY, JSON.stringify(map), { httpMetadata: { contentType: "application/json" } });
    ucache = { at: Date.now(), map };
  } catch (_) {}
}

/* Gives today's date to every artist in `nextAdded` that is brand new: not in the shipped list and not in the previous saved edits.
   (Editing a shipped artist moves it into "added" too, but its name is in the shipped list, so it doesn't count as new.) */
async function stampNew(env, url, prevAdded, nextAdded) {
  try {
    const known = new Set((await baseList(env, url)).map((r) => lc(r[0])));
    for (const r of prevAdded) known.add(lc(r[0]));
    const dates = { ...(await loadDates(env, true)) };
    const today = new Date().toISOString().slice(0, 10);
    let changed = false;
    for (const r of nextAdded) {
      const k = lc(r[0]);
      if (known.has(k) || dates[k]) continue;
      dates[k] = today;
      changed = true;
    }
    if (!changed) return;
    await env.ASSET_STORE.put(DATES_KEY, JSON.stringify(dates), { httpMetadata: { contentType: "application/json" } });
    dcache = { at: Date.now(), map: dates };
  } catch (_) {}
}

/* Adds the edits to the static artists.js text. */
function patched(base, ed, dates, updated) {
  const rm = [...new Set(ed.removed.map(lc))];
  return (
    base +
    "\n;(function () {\n  var rm = " + JSON.stringify(rm) + ", add = " + JSON.stringify(ed.added) + ", gone = {};\n" +
    "  rm.forEach(function (n) { gone[n] = 1; });\n" +
    "  var list = (window.FM_ARTISTS || []).filter(function (r) { return !gone[String(r[0]).toLowerCase()]; });\n" +
    "  window.FM_ARTISTS = list.concat(add);\n  window.FM_NEW = " + JSON.stringify(dates || {}) + ";\n  window.FM_UPDATED = " + JSON.stringify(updated || {}) + ";\n})();\n"
  );
}

async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* GET /js/data/artists.js */
export async function serveArtists(request, env) {
  const [ed, dates, upd] = await Promise.all([loadArtists(env), loadDates(env), loadUpdated(env)]);
  const updated = { ...upd };
  // Entries edited before changes were being dated have no date. Rank them by their place in the edits (later = more recent), above the untouched shipped list, so "Recently updated" never falls back to A-Z for them.
  ed.added.forEach((r, i) => {
    const k = lc(r[0]);
    if (!updated[k] && !dates[k]) updated[k] = "0-" + String(i).padStart(6, "0");
  });
  if (!ed.added.length && !ed.removed.length) return env.ASSETS.fetch(request); // untouched: the normal cached file
  const res = await env.ASSETS.fetch(new Request(new URL(ASSET_PATH, request.url), { method: "GET" }));
  if (!res.ok) return res;
  const body = patched(await res.text(), ed, dates, updated);
  const etag = '"' + (await sha(body)) + '"';
  const headers = { "content-type": "text/javascript; charset=utf-8", etag, "cache-control": "public, no-cache" };
  // (compression on the way out turns the tag into W/"...", which is what browsers then send back)
  if ((request.headers.get("if-none-match") || "").replace(/^W\//, "") === etag) return new Response(null, { status: 304, headers });
  return new Response(body, { headers });
}

/* ---------------- admin API helpers ---------------- */

async function baseList(env, url) {
  const res = await env.ASSETS.fetch(new Request(new URL(ASSET_PATH, url), { method: "GET" }));
  const s = await res.text();
  const rows = JSON.parse(s.slice(s.indexOf("["), s.lastIndexOf("]") + 1));
  return rows.map((r) => [r[0], r[1] || "", r[2] || "", ...(r.length > 3 ? [r[3] ? 1 : 0, r[4] || ""] : []), ...(r.length > 5 ? [r[5] || {}] : []), ...(r.length > 6 ? [r[6] || []] : [])]);
}

/* Lower-case names of every artist currently shown on the site (shipped list minus removed, plus added). */
export async function liveNames(env, url) {
  const ed = await loadArtists(env);
  const gone = new Set(ed.removed.map(lc));
  const live = new Set();
  for (const r of await baseList(env, url)) if (!gone.has(lc(r[0]))) live.add(lc(r[0]));
  for (const r of ed.added) live.add(lc(r[0]));
  return live;
}

/* A row with every slot filled in: [name, genres, platforms, onRadio, spotifyId, links, hidden]. */
export const fullRow = (r) => [r[0], r[1] || "", r[2] || "", r[3] ? 1 : 0, r[4] || "", r[5] && typeof r[5] === "object" && !Array.isArray(r[5]) ? r[5] : {}, Array.isArray(r[6]) ? r[6] : []];

/* Every artist currently shown on the site, as lower-case name -> full row (shipped list minus removed, plus added). */
export async function liveRows(env, url) {
  const ed = await loadArtists(env);
  const gone = new Set(ed.removed.map(lc));
  const live = new Map();
  for (const r of await baseList(env, url)) if (!gone.has(lc(r[0]))) live.set(lc(r[0]), fullRow(r));
  for (const r of ed.added) live.set(lc(r[0]), fullRow(r));
  return live;
}

/* The stored link for a platform: the Spotify artist id for Spotify, the full link for the rest ("" if none). */
export const linkOf = (row, p) => (p === "Spotify" ? row[4] || "" : (row[5] && row[5][p]) || "");
/* Does this artist have a direct link for the platform? (Without one, the "Find on…" menu only offers a search.) */
export const hasLink = (row, p) => !!linkOf(row, p);
export const missingPlats = (row) => PLATS.filter((p) => !hasLink(row, p));

/* Puts the links someone offered (an artists.js-shaped row holding only links) into an artist's current row.
   A platform with no link gets it; a platform that already has a different link is replaced (the admin sees both before approving).
   A platform that gets a link is switched back on if it had been hidden.
   Returns { row, fresh: [platforms that changed], replaced: [the ones that had a link before] } or { error }. */
export function mergeOffered(cur, offered, clearGenres) {
  const [name, genres0, plats, onRadio, sp0, links0, hidden0] = fullRow(cur);
  const o = fullRow(offered);
  // genres: a non-empty offered list that differs from the current one replaces it
  const norm = (g) => String(g || "").split(",").map((x) => x.trim().toUpperCase()).filter(Boolean);
  const og = norm(o[1]), cg = norm(genres0);
  // clearGenres: the artist asked for every genre to be taken off (an empty offered list otherwise means "no change")
  const clearAll = !!clearGenres && !og.length && cg.length > 0;
  const genresChanged = clearAll || (og.length > 0 && (og.length !== cg.length || og.some((g) => !cg.includes(g))));
  const genres = clearAll ? "" : genresChanged ? og.join(", ") : genres0;
  let sp = sp0;
  const links = { ...links0 };
  const fresh = [];
  const replaced = [];
  for (const p of [...PLATS, "Website", ...SOCIALS]) {
    const nu = linkOf(o, p);
    if (!nu || nu === linkOf(cur, p)) continue;
    if (hasLink(cur, p)) replaced.push(p);
    fresh.push(p);
    if (p === "Spotify") sp = nu;
    else links[p] = nu;
  }
  if (!fresh.length && !genresChanged) return { row: cur, fresh, replaced, genres: false };
  const c = cleanRow({ name, genres, platforms: plats, onRadio, spotify: sp, links, hidden: hidden0.filter((p) => !fresh.includes(p)) });
  return c.error ? { error: c.error } : { row: c.row, fresh, replaced, genres: genresChanged };
}

/* Adds one artist (an artists.js-shaped row) to the saved edits. Used when a submission is approved. */
export async function addArtist(env, url, row, ctx) {
  const c = cleanRow(row);
  if (c.error) return { error: c.error, status: 400 };
  const ed = await loadArtists(env, true);
  const hit = (await blockChecker(env, true))(c.row[0]);
  if (hit) return { error: `${c.row[0]} is on the blacklist${withReason(hit)}. Remove it from the blacklist (Artists > Blacklist) first if you want to add it.`, status: 403 };
  if ((await liveNames(env, url)).has(lc(c.row[0]))) return { error: `${c.row[0]} is already in the Artist Index.`, status: 409 };
  if (ed.added.length >= MAX_ADDED) return { error: "The list of added artists is full.", status: 400 };
  const next = { added: [...ed.added, c.row], removed: ed.removed };
  await env.ASSET_STORE.put(KEY, JSON.stringify(next), { httpMetadata: { contentType: "application/json" } });
  cache = { at: Date.now(), ed: next };
  await stampNew(env, url, ed.added, next.added);
  await stampUpdated(env, ed.added, next.added);
  await track(env, "artists", next, { summary: "Approved a submission: " + c.row[0], details: [] }, (ctx && ctx.from) || "", ed, "submission");
  return { ok: true };
}

/* Approves a request to add links to an artist that is already in the index. `offered` is the queued row (links only);
   `edited` (optional) is the whole row as the admin changed it in the editor. Saved like any other edit of an artist:
   a shipped artist goes in "removed" with its new row in "added"; one that was added by hand is replaced in place. */
export async function updateArtist(env, url, offered, edited, ctx, clearGenres) {
  const ed = await loadArtists(env, true);
  const cur = (await liveRows(env, url)).get(lc(offered[0]));
  if (!cur) return { error: `${offered[0]} isn't in the Artist Index any more.`, status: 404 };
  let row, fresh, replaced = [], genresDone = false;
  if (edited) {
    const c = cleanRow(edited);
    if (c.error) return { error: c.error, status: 400 };
    if (lc(c.row[0]) !== lc(cur[0])) return { error: "Keep the artist's name as it is when adding links to an artist that is already listed.", status: 400 };
    row = c.row;
    fresh = [...PLATS, "Website", ...SOCIALS].filter((p) => linkOf(fullRow(row), p) && linkOf(fullRow(row), p) !== linkOf(cur, p));
    replaced = fresh.filter((p) => hasLink(cur, p));
    genresDone = fullRow(row)[1] !== (cur[1] || "");
  } else {
    const m = mergeOffered(cur, offered, clearGenres);
    if (m.error) return { error: m.error, status: 400 };
    if (!m.fresh.length && !m.genres) return { error: `${cur[0]} already has those changes.`, status: 409 };
    row = m.row;
    genresDone = !!m.genres;
    fresh = m.fresh;
    replaced = m.replaced;
  }
  const k = lc(cur[0]);
  const inAdded = ed.added.some((r) => lc(r[0]) === k);
  const added = inAdded ? ed.added.map((r) => (lc(r[0]) === k ? row : r)) : [...ed.added, row];
  const removed = inAdded || ed.removed.some((n) => lc(n) === k) ? ed.removed : [...ed.removed, cur[0]];
  const next = { added, removed };
  await env.ASSET_STORE.put(KEY, JSON.stringify(next), { httpMetadata: { contentType: "application/json" } });
  cache = { at: Date.now(), ed: next };
  await stampUpdated(env, ed.added, next.added);
  const newOnes = fresh.filter((p) => !replaced.includes(p));
  const summary = fresh.length ? `Approved a request for ${cur[0]}:${newOnes.length ? " added " + newOnes.join(", ") : ""}${newOnes.length && replaced.length ? ";" : ""}${replaced.length ? " replaced " + replaced.join(", ") : ""}${genresDone ? (fresh.length ? "; " : " ") + "updated genres" : ""}` : genresDone ? `Approved a request for ${cur[0]}: updated genres` : `Approved a request: updated ${cur[0]}`;
  await track(env, "artists", next, { summary, details: [] }, (ctx && ctx.from) || "", ed, "submission");
  return { ok: true, fresh, replaced };
}

export async function describeArtists(env, url) {
  const [ed, base, updated] = await Promise.all([loadArtists(env, true), baseList(env, url), loadUpdated(env, true)]);
  return { base, added: ed.added, removed: ed.removed, platforms: PLATS, updated };
}

export async function saveArtists(env, body, ctx, url) {
  if (!body || !Array.isArray(body.added) || !Array.isArray(body.removed)) return { error: "Nothing to save.", status: 400 };
  if (body.added.length > MAX_ADDED || body.removed.length > MAX_REMOVED) return { error: "That's too many changes at once.", status: 400 };
  const added = [], seen = new Set();
  for (const r of body.added) {
    const c = cleanRow(r);
    if (c.error) return { error: c.error, status: 400 };
    const k = lc(c.row[0]);
    if (seen.has(k)) return { error: `${c.row[0]} is in the list twice.`, status: 400 };
    seen.add(k);
    added.push(c.row);
  }
  const removed = [...new Set(body.removed.filter((n) => typeof n === "string" && n.length <= 120).map((n) => n.trim()).filter(Boolean))];
  const ed = { added, removed };
  const prev = await loadArtists(env, true); // what was live until now (kept as the first version if there is no history yet)
  // Blacklisted names can't be newly added. Artists that were already in the list (shipped or saved) are left alone, so a later save never gets stuck on them.
  if (url && !(ctx && ctx.logKind === "restore")) {
    const isBlocked = await blockChecker(env, true);
    const known = new Set(prev.added.map((r) => lc(r[0])));
    for (const r of await baseList(env, url)) known.add(lc(r[0]));
    const bad = added.filter((r) => !known.has(lc(r[0])) && isBlocked(r[0])).map((r) => r[0] + withReason(isBlocked(r[0])));
    if (bad.length) return { error: `Blacklisted, so not saved: ${bad.slice(0, 5).join(", ")}${bad.length > 5 ? " and " + (bad.length - 5) + " more" : ""}. Remove them from the list (or from the blacklist) and save again.`, status: 403 };
  }
  await env.ASSET_STORE.put(KEY, JSON.stringify(ed), { httpMetadata: { contentType: "application/json" } });
  cache = { at: Date.now(), ed };
  if (url) await stampNew(env, url, prev.added, added);
  await stampUpdated(env, prev.added, added);
  const note = (ctx && ctx.note) || cleanNote(body, "Saved changes to the artist list");
  const version = await track(env, "artists", ed, note, (ctx && ctx.from) || "", prev, (ctx && ctx.logKind) || "artists");
  return { ok: true, version };
}

/* Puts a kept version back (see history.js); goes through the same checks as a normal save. */
export async function restoreArtists(env, data, ctx) {
  return saveArtists(env, { added: (data && data.added) || [], removed: (data && data.removed) || [] }, ctx, ctx && ctx.url);
}
