// Artist Index: add / remove / edit from the admin panel (Artists tab).
// The shipped list is public/js/data/artists.js. Edits are kept in R2 (artists.json) as
//   { added: [[name, genres, platforms, onRadio?, spotifyId?, links?, hidden?], ...], removed: ["name", ...] }
// and appended to artists.js as it is served.

import { track, cleanNote } from "./history.js";
import { blockChecker, withReason } from "./blocklist.js";

const KEY = "artists.json";

// { "lower-case name": ISO time } of the last change, for "Recently updated". Old ones: just the day.
const UPDATED_KEY = "artist-updated.json";

// { "lower-case name": "YYYY-MM-DD" } the artist was added, for the "New" tag
const DATES_KEY = "artist-dates.json";

export const PLATS = [
  "Bandcamp",
  "Spotify",
  "SoundCloud",
  "YouTube",
  "Apple Music",
  "Tidal",
  "Mixcloud",
];

// Social accounts on the profile pop-up, kept in the same "links" object as the platforms.
export const SOCIALS = ["Bluesky", "Twitter", "Instagram"];

/* These can be sent as just a username. Anything else (a link, say) comes back unchanged. */
const USERNAMES = {
  Bandcamp: [
    /^@?([A-Za-z0-9][A-Za-z0-9-]{0,62})$/,
    (u) => "https://" + u.toLowerCase() + ".bandcamp.com",
  ],
  SoundCloud: [/^@?([A-Za-z0-9_-]{2,40})$/, (u) => "https://soundcloud.com/" + u],
  YouTube: [/^@?([A-Za-z0-9._-]{3,30})$/, (u) => "https://www.youtube.com/@" + u],
  Mixcloud: [/^@?([A-Za-z0-9_-]{1,40})$/, (u) => "https://www.mixcloud.com/" + u],
};

export const USERNAME_PLATS = Object.keys(USERNAMES);

export function userLink(plat, raw) {
  const value = String(raw ?? "").trim();
  const rule = USERNAMES[plat];
  if (!rule || !value || /[\s/:]/.test(value)) return value;

  // looks like a web address (name.com), not a username
  if (value.includes(".") && !value.startsWith("@")) return value;
  const match = rule[0].exec(value);
  return match ? rule[1](match[1]) : value;
}

const IG_RESERVED = new Set([
  "p",
  "reel",
  "reels",
  "explore",
  "accounts",
  "stories",
  "tv",
  "direct",
  "about",
  "legal",
]);

/* Handle or link -> clean link, "" if blank, null if we can't make sense of it */
export const socialHint = (kind) => {
  if (kind === "Twitter") return "a Twitter handle (like @name) or a twitter.com / x.com link";
  if (kind === "Instagram") return "an Instagram handle (like @name) or an instagram.com link";
  return "a Bluesky handle (like name.bsky.social) or a bsky.app link";
};

export function cleanSocial(kind, raw) {
  const value = String(raw ?? "").trim();
  if (!value) return "";
  if (kind === "Instagram") {
    const match =
      /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/@?([A-Za-z0-9._]{1,30})(?:[/?#].*)?$/i.exec(
        value
      ) || /^@?([A-Za-z0-9._]{1,30})$/.exec(value);
    return match && !IG_RESERVED.has(match[1].toLowerCase())
      ? "https://www.instagram.com/" + match[1]
      : null;
  }

  if (kind === "Twitter") {
    const match =
      /^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/@?([A-Za-z0-9_]{1,15})(?:[/?#].*)?$/i.exec(
        value
      ) || /^@?([A-Za-z0-9_]{1,15})$/.exec(value);
    return match ? "https://x.com/" + match[1] : null;
  }

  const match =
    /^(?:https?:\/\/)?(?:www\.)?bsky\.app\/profile\/@?([A-Za-z0-9][A-Za-z0-9.:-]{0,250})(?:[/?#].*)?$/i.exec(
      value
    ) ||
    /^@?((?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,})$/.exec(value) ||
    /^(did:plc:[a-z0-9]{10,})$/.exec(value);

  return match ? "https://bsky.app/profile/" + match[1] : null;
}

/* The artist's own site, stored as links.Website. "name.com" gets https:// added.
   Returns "" (blank), the link, or null (not a web address). */
export function cleanWebsite(raw) {
  let link = String(raw ?? "").trim();
  if (!link) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(link)) link = "https://" + link;
  return link.length <= 400 && /^https?:\/\/[^\s\/?#@]+\.[^\s\/?#@]+(?:[\/?#]\S*)?$/i.test(link)
    ? link
    : null;
}

const ASSET_PATH = "/js/data/artists.js";
const MAX_ADDED = 3000;
const MAX_REMOVED = 6000;
const lower = (s) => String(s).toLowerCase();

const UNREAD = { error: "The artist list can't be read right now. Try again later.", status: 503 };

let cache = { at: 0, ed: null };

export async function loadArtists(env, force) {
  if (!env.ASSET_STORE) return { added: [], removed: [] };
  if (!force && cache.ed && Date.now() - cache.at < 15000) return cache.ed;
  let edits = { added: [], removed: [] };
  try {
    const obj = await env.ASSET_STORE.get(KEY);
    if (obj) {
      const raw = JSON.parse(await obj.text());
      if (Array.isArray(raw.added))
        edits.added = raw.added.filter((r) => Array.isArray(r) && typeof r[0] === "string");
      if (Array.isArray(raw.removed))
        edits.removed = raw.removed.filter((n) => typeof n === "string");
    }
  } catch (_) {
    // storage trouble: not the whole list, and never to be saved back
    edits = { ...(cache.ed || { ...edits, unread: true }), stale: true };
  }

  cache = { at: Date.now(), ed: edits };
  return edits;
}

/* One submitted artist -> { row } shaped like artists.js, or { error } */
export function cleanRow(r) {
  if (!r || typeof r !== "object") return { error: "Bad artist." };

  const name = String(r.name ?? r[0] ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!name) return { error: "Every artist needs a name." };
  if (name.length > 120) return { error: `"${name.slice(0, 30)}…" is too long a name.` };

  const rawGenres = r.genres ?? r[1] ?? "";
  const genres = [
    ...new Set(
      String(rawGenres)
        .split(",")
        .map((x) => x.replace(/\s+/g, " ").trim().toUpperCase())
        .filter(Boolean)
    ),
  ].join(", ");

  if (genres.length > 300) return { error: `Too many genres for ${name}.` };

  const rawPlatforms = r.platforms ?? r[2] ?? [];
  const list = Array.isArray(rawPlatforms) ? rawPlatforms : String(rawPlatforms).split(",");
  const wanted = list.map((x) => String(x).trim());
  const platforms = PLATS.filter((x) => wanted.includes(x)).join(",");
  const onRadio = !!(r.onRadio ?? r[3]);
  let spotify = String(r.spotify ?? r[4] ?? "").trim();
  if (spotify) {
    const match =
      /artist\/([A-Za-z0-9]{22})(?![A-Za-z0-9])/.exec(spotify) ||
      /^([A-Za-z0-9]{22})$/.exec(spotify);
    if (!match)
      return {
        error: `${name}: the Spotify artist needs to be a Spotify artist link or its 22-character ID.`,
      };
    spotify = match[1];
  }

  // direct links to the other platforms: { "Bandcamp": "https://..." }
  const links = {};
  const rawLinks = r.links ?? r[5];
  if (rawLinks && typeof rawLinks === "object") {
    for (const plat of PLATS) {
      const link = String(rawLinks[plat] ?? "").trim();
      if (!link) continue;
      if (plat === "Spotify") continue; // Spotify uses the artist link box above
      if (link.length > 400 || !/^https?:\/\/[^\s]+$/i.test(link))
        return {
          error: `${name}: the ${plat} link needs to be a full web address starting with https://`,
        };
      links[plat] = link;
    }

    for (const social of SOCIALS) {
      const link = cleanSocial(social, rawLinks[social]);
      if (link === null)
        return { error: `${name}: the ${social} box needs ${socialHint(social)}.` };
      if (link) links[social] = link;
    }

    const website = cleanWebsite(rawLinks.Website);
    if (website === null)
      return { error: `${name}: the website needs to be a web address, like https://example.com.` };
    if (website) links.Website = website;
  }

  const hasLinks = Object.keys(links).length > 0;

  // platforms switched off for this artist's "Find on…" menu
  const rawHidden = r.hidden ?? r[6];
  const hidden = Array.isArray(rawHidden)
    ? [...PLATS, ...SOCIALS, "Website"].filter((x) => rawHidden.includes(x))
    : [];
  const hasHidden = hidden.length > 0;
  const plats = PLATS.filter(
    (x) => platforms.split(",").includes(x) || links[x] || (x === "Spotify" && spotify)
  ).join(",");
  const row = [name, genres, plats];
  if (onRadio || spotify || hasLinks || hasHidden) row.push(onRadio ? 1 : 0);
  if (spotify || hasLinks || hasHidden) row.push(spotify);
  if (hasLinks || hasHidden) row.push(links);
  if (hasHidden) row.push(hidden);
  return { row };
}

let datesCache = { at: 0, map: {} };

export async function loadDates(env, force) {
  if (!env.ASSET_STORE) return {};
  if (!force && Date.now() - datesCache.at < 15000) return datesCache.map;
  let map = datesCache.map;
  try {
    const obj = await env.ASSET_STORE.get(DATES_KEY);
    map = {};
    if (obj) {
      const raw = JSON.parse(await obj.text());
      for (const name of Object.keys(raw || {}))
        if (/^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/.test(String(raw[name]))) map[name] = raw[name];
    }
  } catch (_) {}

  datesCache = { at: Date.now(), map };
  return map;
}

let updatedCache = { at: 0, map: {} };

export async function loadUpdated(env, force) {
  if (!env.ASSET_STORE) return {};
  if (!force && Date.now() - updatedCache.at < 15000) return updatedCache.map;
  let map = updatedCache.map;
  try {
    const obj = await env.ASSET_STORE.get(UPDATED_KEY);
    map = {};
    if (obj) {
      const raw = JSON.parse(await obj.text());
      for (const name of Object.keys(raw || {}))
        if (/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z)?$/.test(String(raw[name])))
          map[name] = raw[name];
    }
  } catch (_) {}

  updatedCache = { at: Date.now(), map };
  return map;
}

/* Stamps every row in `nextAdded` that is new or changed. Rows from one save get times 1 ms apart,
   in list order, so they don't tie. */
async function stampUpdated(env, prevAdded, nextAdded) {
  try {
    const prev = new Map(prevAdded.map((row) => [lower(row[0]), JSON.stringify(row)]));
    const map = { ...(await loadUpdated(env, true)) };
    const now = Date.now();
    let changed = 0;
    for (const row of nextAdded) {
      const name = lower(row[0]);
      if (prev.get(name) === JSON.stringify(row)) continue;
      map[name] = new Date(now + changed++).toISOString();
    }

    if (!changed) return;
    await env.ASSET_STORE.put(UPDATED_KEY, JSON.stringify(map), {
      httpMetadata: { contentType: "application/json" },
    });
    updatedCache = { at: Date.now(), map };
  } catch (_) {}
}

/* Dates every artist that is brand new: not in the shipped list or the previous edits.
   (Editing a shipped artist also moves it into "added", but that doesn't make it new.) */
async function stampNew(env, url, prevAdded, nextAdded) {
  try {
    const known = new Set((await baseList(env, url)).map((row) => lower(row[0])));
    for (const row of prevAdded) known.add(lower(row[0]));
    const dates = { ...(await loadDates(env, true)) };
    const today = new Date().toISOString().slice(0, 10);
    let changed = false;
    for (const row of nextAdded) {
      const name = lower(row[0]);
      if (known.has(name) || dates[name]) continue;
      dates[name] = today;
      changed = true;
    }

    if (!changed) return;
    await env.ASSET_STORE.put(DATES_KEY, JSON.stringify(dates), {
      httpMetadata: { contentType: "application/json" },
    });
    datesCache = { at: Date.now(), map: dates };
  } catch (_) {}
}

/* Adds the edits to the static artists.js text. */
function patched(base, edits, dates, updated) {
  const removed = [...new Set(edits.removed.map(lower))];
  return (
    base +
    "\n;(function () {\n  var rm = " +
    JSON.stringify(removed) +
    ", add = " +
    JSON.stringify(edits.added) +
    ", gone = {};\n" +
    "  rm.forEach(function (n) { gone[n] = 1; });\n" +
    "  var list = (window.FM_ARTISTS || []).filter(function (r) { return !gone[String(r[0]).toLowerCase()]; });\n" +
    "  window.FM_ARTISTS = list.concat(add);\n  window.FM_NEW = " +
    JSON.stringify(dates || {}) +
    ";\n  window.FM_UPDATED = " +
    JSON.stringify(updated || {}) +
    ";\n})();\n"
  );
}

async function sha(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/* GET /js/data/artists.js */
export async function serveArtists(request, env) {
  const [edits, dates, saved] = await Promise.all([
    loadArtists(env),
    loadDates(env),
    loadUpdated(env),
  ]);

  const updated = { ...saved };

  // Edits from before changes were dated: rank them by position, above the shipped list.
  edits.added.forEach((row, i) => {
    const name = lower(row[0]);
    if (!updated[name] && !dates[name]) updated[name] = "0-" + String(i).padStart(6, "0");
  });

  // untouched: the normal cached file
  if (!edits.added.length && !edits.removed.length) return env.ASSETS.fetch(request);

  const res = await env.ASSETS.fetch(
    new Request(new URL(ASSET_PATH, request.url), { method: "GET" })
  );
  if (!res.ok) return res;

  const body = patched(await res.text(), edits, dates, updated);
  const etag = '"' + (await sha(body)) + '"';
  const headers = {
    "content-type": "text/javascript; charset=utf-8",
    etag,
    "cache-control": "public, no-cache",
  };

  // compression turns the tag into W/"...", and that is what browsers send back
  if ((request.headers.get("if-none-match") || "").replace(/^W\//, "") === etag)
    return new Response(null, { status: 304, headers });
  return new Response(body, { headers });
}

/* ---- Admin API helpers ---- */

async function baseList(env, url) {
  const res = await env.ASSETS.fetch(new Request(new URL(ASSET_PATH, url), { method: "GET" }));
  const text = await res.text();
  const rows = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  return rows.map((row) => [
    row[0],
    row[1] || "",
    row[2] || "",
    ...(row.length > 3 ? [row[3] ? 1 : 0, row[4] || ""] : []),
    ...(row.length > 5 ? [row[5] || {}] : []),
    ...(row.length > 6 ? [row[6] || []] : []),
  ]);
}

/* Lower-case names of every artist on the site */
export async function liveNames(env, url) {
  const edits = await loadArtists(env);
  const gone = new Set(edits.removed.map(lower));
  const live = new Set();
  for (const row of await baseList(env, url)) if (!gone.has(lower(row[0]))) live.add(lower(row[0]));
  for (const row of edits.added) live.add(lower(row[0]));
  return live;
}

/* A row with every slot filled: [name, genres, platforms, onRadio, spotifyId, links, hidden] */
export const fullRow = (row) => [
  row[0],
  row[1] || "",
  row[2] || "",
  row[3] ? 1 : 0,
  row[4] || "",
  row[5] && typeof row[5] === "object" && !Array.isArray(row[5]) ? row[5] : {},
  Array.isArray(row[6]) ? row[6] : [],
];

/* Every artist on the site: lower-case name -> full row */
export async function liveRows(env, url) {
  const edits = await loadArtists(env);
  const gone = new Set(edits.removed.map(lower));
  const live = new Map();
  for (const row of await baseList(env, url))
    if (!gone.has(lower(row[0]))) live.set(lower(row[0]), fullRow(row));
  for (const row of edits.added) live.set(lower(row[0]), fullRow(row));
  return live;
}

/* The stored link: an artist id for Spotify, a full link for the rest, "" if none */
export const linkOf = (row, plat) =>
  plat === "Spotify" ? row[4] || "" : (row[5] && row[5][plat]) || "";

/* Without a direct link the "Find on…" menu only offers a search */
export const hasLink = (row, plat) => !!linkOf(row, plat);
export const missingPlats = (row) => PLATS.filter((plat) => !hasLink(row, plat));

/* Merges the links someone offered (a row holding only links) into an artist's current row.
   New links are added, different ones replaced, and hidden platforms that get a link are shown again.
   Returns { row, fresh: [changed platforms], replaced: [the ones that had a link], genres } or { error }. */
export function mergeOffered(cur, offered, clearGenres) {
  const [name, curGenres, plats, onRadio, curSpotify, curLinks, curHidden] = fullRow(cur);
  const offer = fullRow(offered);

  // genres: a non-empty offered list that differs from the current one replaces it
  const norm = (g) =>
    String(g || "")
      .split(",")
      .map((x) => x.trim().toUpperCase())
      .filter(Boolean);

  const newGenres = norm(offer[1]);
  const oldGenres = norm(curGenres);

  // an empty genre list means "no change" unless clearGenres is set
  const clearAll = !!clearGenres && !newGenres.length && oldGenres.length > 0;
  const genresChanged =
    clearAll ||
    (newGenres.length > 0 &&
      (newGenres.length !== oldGenres.length || newGenres.some((g) => !oldGenres.includes(g))));
  const genres = clearAll ? "" : genresChanged ? newGenres.join(", ") : curGenres;
  let spotify = curSpotify;
  const links = { ...curLinks };
  const fresh = [];
  const replaced = [];
  for (const plat of [...PLATS, "Website", ...SOCIALS]) {
    const link = linkOf(offer, plat);
    if (!link || link === linkOf(cur, plat)) continue;
    if (hasLink(cur, plat)) replaced.push(plat);
    fresh.push(plat);
    if (plat === "Spotify") spotify = link;
    else links[plat] = link;
  }

  if (!fresh.length && !genresChanged) return { row: cur, fresh, replaced, genres: false };

  const cleaned = cleanRow({
    name,
    genres,
    platforms: plats,
    onRadio,
    spotify,
    links,
    hidden: curHidden.filter((plat) => !fresh.includes(plat)),
  });

  return cleaned.error
    ? { error: cleaned.error }
    : { row: cleaned.row, fresh, replaced, genres: genresChanged };
}

/* Adds one artist to the saved edits (an approved submission) */
export async function addArtist(env, url, row, ctx) {
  const cleaned = cleanRow(row);
  if (cleaned.error) return { error: cleaned.error, status: 400 };

  const edits = await loadArtists(env, true);
  if (edits.stale) return UNREAD;
  const hit = (await blockChecker(env, true))(cleaned.row[0]);
  if (hit)
    return {
      error: `${cleaned.row[0]} is on the blacklist${withReason(hit)}. Remove it from the blacklist (Artists > Blacklist) first if you want to add it.`,
      status: 403,
    };

  if ((await liveNames(env, url)).has(lower(cleaned.row[0])))
    return { error: `${cleaned.row[0]} is already in the Artist Index.`, status: 409 };
  if (edits.added.length >= MAX_ADDED)
    return { error: "The list of added artists is full.", status: 400 };

  const next = { added: [...edits.added, cleaned.row], removed: edits.removed };
  await env.ASSET_STORE.put(KEY, JSON.stringify(next), {
    httpMetadata: { contentType: "application/json" },
  });
  cache = { at: Date.now(), ed: next };
  await stampNew(env, url, edits.added, next.added);
  await stampUpdated(env, edits.added, next.added);
  await track(
    env,
    "artists",
    next,
    { summary: "Approved a submission: " + cleaned.row[0], details: [] },
    (ctx && ctx.from) || "",
    edits,
    "submission"
  );

  return { ok: true };
}

/* Approves new links for an artist that is already in the index. `offered` is the queued row,
   `edited` (optional) the whole row as changed in the editor. A shipped artist goes into "removed"
   with its new row in "added"; a hand-added one is replaced in place. */
export async function updateArtist(env, url, offered, edited, ctx, clearGenres) {
  const edits = await loadArtists(env, true);
  if (edits.stale) return UNREAD;
  const cur = (await liveRows(env, url)).get(lower(offered[0]));
  if (!cur) return { error: `${offered[0]} isn't in the Artist Index any more.`, status: 404 };

  let row;
  let fresh;
  let replaced = [];
  let genresDone = false;
  if (edited) {
    const cleaned = cleanRow(edited);
    if (cleaned.error) return { error: cleaned.error, status: 400 };
    if (lower(cleaned.row[0]) !== lower(cur[0]))
      return {
        error:
          "Keep the artist's name as it is when adding links to an artist that is already listed.",
        status: 400,
      };

    row = cleaned.row;
    fresh = [...PLATS, "Website", ...SOCIALS].filter(
      (plat) => linkOf(fullRow(row), plat) && linkOf(fullRow(row), plat) !== linkOf(cur, plat)
    );
    replaced = fresh.filter((plat) => hasLink(cur, plat));
    genresDone = fullRow(row)[1] !== (cur[1] || "");
  } else {
    const merged = mergeOffered(cur, offered, clearGenres);
    if (merged.error) return { error: merged.error, status: 400 };
    if (!merged.fresh.length && !merged.genres)
      return { error: `${cur[0]} already has those changes.`, status: 409 };
    row = merged.row;
    genresDone = !!merged.genres;
    fresh = merged.fresh;
    replaced = merged.replaced;
  }

  const key = lower(cur[0]);
  const inAdded = edits.added.some((r) => lower(r[0]) === key);
  const added = inAdded
    ? edits.added.map((r) => (lower(r[0]) === key ? row : r))
    : [...edits.added, row];
  const removed =
    inAdded || edits.removed.some((n) => lower(n) === key)
      ? edits.removed
      : [...edits.removed, cur[0]];
  const next = { added, removed };
  await env.ASSET_STORE.put(KEY, JSON.stringify(next), {
    httpMetadata: { contentType: "application/json" },
  });
  cache = { at: Date.now(), ed: next };
  await stampUpdated(env, edits.added, next.added);
  const newOnes = fresh.filter((plat) => !replaced.includes(plat));
  const summary = fresh.length
    ? `Approved a request for ${cur[0]}:${newOnes.length ? " added " + newOnes.join(", ") : ""}${newOnes.length && replaced.length ? ";" : ""}${replaced.length ? " replaced " + replaced.join(", ") : ""}${genresDone ? (fresh.length ? "; " : " ") + "updated genres" : ""}`
    : genresDone
      ? `Approved a request for ${cur[0]}: updated genres`
      : `Approved a request: updated ${cur[0]}`;

  await track(
    env,
    "artists",
    next,
    { summary, details: [] },
    (ctx && ctx.from) || "",
    edits,
    "submission"
  );

  return { ok: true, fresh, replaced };
}

export async function describeArtists(env, url) {
  const [edits, base, updated] = await Promise.all([
    loadArtists(env, true),
    baseList(env, url),
    loadUpdated(env, true),
  ]);
  return { base, added: edits.added, removed: edits.removed, platforms: PLATS, updated };
}

export async function saveArtists(env, body, ctx, url) {
  if (!body || !Array.isArray(body.added) || !Array.isArray(body.removed))
    return { error: "Nothing to save.", status: 400 };
  if (body.added.length > MAX_ADDED || body.removed.length > MAX_REMOVED)
    return { error: "That's too many changes at once.", status: 400 };

  const added = [];
  const seen = new Set();
  for (const r of body.added) {
    const cleaned = cleanRow(r);
    if (cleaned.error) return { error: cleaned.error, status: 400 };
    const key = lower(cleaned.row[0]);
    if (seen.has(key)) return { error: `${cleaned.row[0]} is in the list twice.`, status: 400 };
    seen.add(key);
    added.push(cleaned.row);
  }

  const removed = [
    ...new Set(
      body.removed
        .filter((n) => typeof n === "string" && n.length <= 120)
        .map((n) => n.trim())
        .filter(Boolean)
    ),
  ];

  const edits = { added, removed };

  // kept as the first version if there is no history yet
  const prev = await loadArtists(env, true);

  // Only artists that are new in this save are checked, so one blacklisted later can't block saving.
  if (url && !(ctx && ctx.logKind === "restore")) {
    const isBlocked = await blockChecker(env, true);
    const known = new Set(prev.added.map((r) => lower(r[0])));
    for (const r of await baseList(env, url)) known.add(lower(r[0]));
    const bad = added
      .filter((r) => !known.has(lower(r[0])) && isBlocked(r[0]))
      .map((r) => r[0] + withReason(isBlocked(r[0])));
    if (bad.length)
      return {
        error: `Blacklisted, so not saved: ${bad.slice(0, 5).join(", ")}${bad.length > 5 ? " and " + (bad.length - 5) + " more" : ""}. Remove them from the list (or from the blacklist) and save again.`,
        status: 403,
      };
  }

  await env.ASSET_STORE.put(KEY, JSON.stringify(edits), {
    httpMetadata: { contentType: "application/json" },
  });
  cache = { at: Date.now(), ed: edits };
  if (url) await stampNew(env, url, prev.added, added);
  await stampUpdated(env, prev.added, added);
  const note = (ctx && ctx.note) || cleanNote(body, "Saved changes to the artist list");
  const version = await track(
    env,
    "artists",
    edits,
    note,
    (ctx && ctx.from) || "",
    prev,
    (ctx && ctx.logKind) || "artists"
  );

  return { ok: true, version };
}

/* Puts a kept version back, with the same checks as a normal save */
export async function restoreArtists(env, data, ctx) {
  return saveArtists(
    env,
    { added: (data && data.added) || [], removed: (data && data.removed) || [] },
    ctx,
    ctx && ctx.url
  );
}
