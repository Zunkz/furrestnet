// Artist submissions: artists fill in a form on the Music Index page, the entry waits in a queue,
// and the admin panel (Submissions tab) adds it to the index with one click.
//   POST /api/submit                        public: put a submission in the queue
//   GET  /api/admin/submissions             the queue
//   POST /api/admin/submissions/approve     { id }  adds the artist to the Music Index and removes it from the queue
//   POST /api/admin/submissions/reject      { id }  removes it from the queue
// An artist that is already in the Music Index can be submitted too, to fill in platforms it has no link for yet, or to send a
// different link for one it has: that goes in the queue as an "update" (links only), and approving it puts those links on the artist.
// The queue is one small file in R2 (submissions.json). Writes are conditional on the file's etag, so two
// submissions arriving at the same moment can't overwrite each other.
import { blockChecker, blockMessage } from "./blocklist.js";
import { songLink, ytmLink, getProfile, saveProfiles, loadProfiles } from "./profiles.js";
import { songTitle } from "./songtitle.js";
import { spotifyItem } from "./lookup.js";
import { cleanRow, PLATS, SOCIALS, cleanSocial, socialHint, cleanWebsite, userLink, USERNAME_PLATS, liveRows, addArtist, updateArtist, mergeOffered, fullRow, linkOf } from "./artists.js";
const OFFERABLE = [...PLATS, "Website", ...SOCIALS]; // links a visitor can send: music platforms, their own website, then Bluesky / Twitter

// A submission only shows the platforms the artist gave a link for: the rest go in the row's "hidden" list
// (the admin can tick them back on while reviewing). Older queue entries without that list get it worked out here.
function withHidden(row) {
  if (Array.isArray(row[6])) return row;
  const have = String(row[2] || "").split(",");
  const hidden = PLATS.filter((p) => !have.includes(p));
  if (!hidden.length) return row;
  const r = [row[0], row[1] || "", row[2] || "", row[3] ? 1 : 0, row[4] || "", row[5] && typeof row[5] === "object" ? row[5] : {}, hidden];
  return r;
}

const MAX_TRACK_LINKS = 4; // the "Song/Album" slots on the request form
const KEY = "submissions.json";
const MAX_PENDING = 100;
const MAX_TRACKS = 200;
const MAX_BODY = 8 * 1024;
const lc = (s) => String(s).toLowerCase();
const clean = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// Where each platform's link may point. Bandcamp is open because artists use their own domains (the admin sees the address before approving).
const HOSTS = {
  Spotify: /(^|\.)spotify\.com$/,
  YouTube: /(^|\.)(youtube\.com|youtu\.be)$/,
  "Apple Music": /(^|\.)(music|itunes)\.apple\.com$/,
  SoundCloud: /(^|\.)soundcloud\.com$/,
  Tidal: /(^|\.)tidal\.com$/,
  Mixcloud: /(^|\.)mixcloud\.com$/,
};

/* ---------------- the queue ---------------- */

async function readQueue(env) {
  const obj = await env.ASSET_STORE.get(KEY);
  if (!obj) return { items: [], etag: null };
  let raw;
  try {
    raw = JSON.parse(await obj.text());
  } catch (_) {
    throw new Error("submissions.json is unreadable");
  }
  const items = (Array.isArray(raw.items) ? raw.items : []).filter((s) => s && typeof s.id === "string" && ((Array.isArray(s.row) && typeof s.row[0] === "string") || s.kind === "track"));
  return { items, etag: obj.etag };
}

// fn(items) returns { items: newItems, out } to save, or { error, status } to stop.
async function mutateQueue(env, fn) {
  for (let i = 0; i < 6; i++) {
    const q = await readQueue(env);
    const r = await fn(q.items);
    if (r.error) return r;
    const body = JSON.stringify({ items: r.items });
    const opts = { httpMetadata: { contentType: "application/json" } };
    let put;
    try {
      put = await env.ASSET_STORE.put(KEY, body, { ...opts, onlyIf: q.etag ? { etagMatches: q.etag } : { etagDoesNotMatch: "*" } });
    } catch (_) {
      put = q.etag ? null : await env.ASSET_STORE.put(KEY, body, opts); // conditional create not available: plain create
    }
    if (put) return { ok: true, out: r.out };
  }
  return { error: "The queue is busy. Try again in a moment.", status: 503 };
}

/* ---------------- public: POST /api/submit ---------------- */

function fail(error, status) {
  return json({ ok: false, error }, status);
}

export async function onSubmitPost({ request, env }) {
  if (!env.ASSET_STORE) return fail("Submissions aren't set up yet.", 500);

  const origin = request.headers.get("origin");
  if (origin) {
    const own = new URL(request.url).host;
    const extra = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    let ok = false;
    try {
      const oh = new URL(origin).host;
      ok = oh === own || extra.includes(origin) || extra.includes(oh);
    } catch (_) {}
    if (!ok) return fail("Not allowed.", 403);
  }
  if (!/application\/json/i.test(request.headers.get("content-type") || "")) return fail("Bad request.", 415);
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY) return fail("That's too much text.", 413);

  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return fail("That's too much text.", 413);
    body = JSON.parse(text);
  } catch (_) {
    return fail("Bad request.", 400);
  }
  if (!body || typeof body !== "object") return fail("Bad request.", 400);
  if (body.website) return json({ ok: true }); // honeypot

  const name = clean(body.name, 120);
  if (!name) return fail("Please add your artist name.", 400);
  // blacklisted names (admin panel > Artists > Blacklist) are never accepted
  try {
    const hit = (await blockChecker(env))(name);
    if (hit) return fail(blockMessage(hit), 403);
  } catch (_) {}

  // an artist that is already listed can get missing links and/or a corrected genre list
  let live;
  try {
    live = await liveRows(env, request.url);
  } catch (_) {
    live = new Map();
  }
  const existing = live.get(lc(name)) || null;

  let genreList = [...new Set(String(body.genres || "").split(",").map((g) => clean(g, 40).toUpperCase()).filter(Boolean))];
  if (!existing && !genreList.length) return fail("Please add at least one genre.", 400);
  // for a listed artist, genres only count when they differ from what the index has now
  let genresChanged = false, clearAll = false;
  if (existing) {
    const curG = String(existing[1] || "").split(",").map((g) => g.trim().toUpperCase()).filter(Boolean);
    // asking for every genre to be taken off is a change too (the list is empty, so it needs its own flag)
    clearAll = body.clearGenres === true && !genreList.length && curG.length > 0;
    genresChanged = clearAll || (genreList.length > 0 && (genreList.length !== curG.length || genreList.some((g) => !curG.includes(g))));
    if (!genresChanged) genreList = [];
  }
  if (genreList.length > 8) return fail("Please keep it to 8 genres or fewer.", 400);

  const note = clean(body.note, 300);

  // links: { "Bandcamp": "https://...", "Spotify": "https://open.spotify.com/artist/...", ... }
  const given = body.links && typeof body.links === "object" ? body.links : {};
  const links = {};
  let spotify = "";
  for (const p of PLATS) {
    const u = userLink(p, clean(given[p], 400));
    if (!u) continue;
    let parsed;
    try {
      parsed = new URL(u);
    } catch (_) {}
    if (!parsed || parsed.protocol !== "https:" || /\s/.test(u)) return fail(USERNAME_PLATS.includes(p) ? `The ${p} box needs a username or a full web address starting with https://` : `The ${p} link needs to be a full web address starting with https://`, 400);
    if (HOSTS[p] && !HOSTS[p].test(parsed.hostname.toLowerCase())) return fail(`That doesn't look like a ${p} link.`, 400);
    if (p === "Spotify") spotify = u;
    else links[p] = p === "YouTube" ? ytmLink(u) : u;
  }
  // Bluesky / Twitter / Instagram: a handle or a link
  for (const k of SOCIALS) {
    const u = cleanSocial(k, clean(given[k], 300));
    if (u === null) return fail("The " + k + " box needs " + socialHint(k) + ".", 400);
    if (u) links[k] = u;
  }
  // their own website: "name.com" is fine, but like the other links it has to be https
  const web = cleanWebsite(clean(given.Website, 400));
  if (web === null || (web && !/^https:/i.test(web))) return fail("The Website box needs a web address starting with https://", 400);
  if (web) links.Website = web;
  // recent tracks: up to 4 song or album links (any of the supported sites), shown on the artist's pop-up once approved
  const tracks = [];
  const gt = Array.isArray(body.tracks) ? body.tracks.slice(0, MAX_TRACK_LINKS) : [];
  for (let n = 0; n < gt.length; n++) {
    const raw = clean(gt[n], 300);
    if (!raw) continue;
    let u;
    try { u = new URL(raw); } catch (_) {}
    const m = u && u.protocol === "https:" && u.hostname.toLowerCase() === "open.spotify.com" && /\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([A-Za-z0-9]{22})(?![A-Za-z0-9])/.exec(u.pathname);
    const it = m ? null : songLink(raw);
    if (!m && !it) return fail(`Track ${n + 1} needs to be a song, album or playlist link from Spotify, YouTube, Bandcamp, SoundCloud, Apple Music, Tidal or Mixcloud, starting with https://`, 400);
    const t = m ? { p: "Spotify", t: m[1], id: m[2] } : { p: it.p, u: it.u };
    if (!tracks.some((x) => (x.id || x.u) === (t.id || t.u))) tracks.push(t);
  }
  // for an artist that is already listed, the four slots are the whole song list: when it changed, approving it replaces every song on the pop-up with exactly these (none = all removed)
  const replace = !!existing && body.replaceTracks === true;
  // the picture picked on the card (found by /api/picfind): an https link; the admin sees it before approving
  let pic = clean(body.pic, 500);
  try { const pu = new URL(pic); if (pu.protocol !== "https:" || /\s/.test(pic)) pic = ""; } catch (_) { pic = ""; }
  const hasMusic = !!spotify || PLATS.some((p) => links[p]);
  // a new artist needs a link to their music; for one that is already listed, a website, Bluesky or Twitter link on its own is fine
  if (!hasMusic && !(existing && (genresChanged || tracks.length || replace || pic || ["Website", ...SOCIALS].some((k) => links[k])))) return fail("Please add at least one link to your music.", 400);

  // same checks the admin panel uses when it adds an artist; onRadio is never set from here
  const hidden = existing ? [] : PLATS.filter((p) => (p === "Spotify" ? !spotify : !links[p]));
  const c = cleanRow({ name: existing ? existing[0] : name, genres: genreList.join(", "), spotify, links, hidden });
  if (c.error) return fail(c.error.replace(/^[^:]*: /, ""), 400);

  if (existing) {
    const f = fullRow(c.row);
    if (!genresChanged && !tracks.length && !replace && !pic && !OFFERABLE.some((p) => linkOf(f, p) && linkOf(f, p) !== linkOf(existing, p))) return fail(`${existing[0]} already has ${OFFERABLE.filter((p) => linkOf(f, p)).length > 1 ? "those links" : "that link"}.`, 409);
  }
  const entry = { id: crypto.randomUUID(), at: Date.now(), row: c.row, note };
  if (existing) entry.update = true;
  if (clearAll) entry.clearGenres = true;
  if (replace) { entry.replaceTracks = true; entry.tracks = tracks; }
  else if (tracks.length) entry.tracks = tracks;
  if (pic) entry.pic = pic;
  let r;
  try {
    r = await mutateQueue(env, (items) => {
      if (existing) {
        // the same links may already be waiting from someone else
        const pairs = (row, clr) => OFFERABLE.filter((p) => linkOf(fullRow(row), p)).map((p) => p + "|" + linkOf(fullRow(row), p)).concat(row[1] ? ["genres|" + row[1]] : clr ? ["genres|"] : []);
        const waiting = new Set(items.filter((s) => s.update && s.row && lc(s.row[0]) === lc(existing[0])).flatMap((s) => pairs(s.row, s.clearGenres)));
        if (!tracks.length && !replace && !pic && pairs(c.row, clearAll).every((x) => waiting.has(x))) return { error: `Those changes for ${existing[0]} have already been sent and are waiting for review.`, status: 409 };
      } else if (items.some((s) => s.row && !s.update && !s.placeholder && lc(s.row[0]) === lc(name))) return { error: `${name} has already been submitted and is waiting for review.`, status: 409 };
      if (items.filter((s) => s.row).length >= MAX_PENDING) return { error: "We have a lot of submissions waiting right now. Please try again later.", status: 503 };
      // a real submission takes the place of a name-only request from an event
      return { items: [...items.filter((s) => !(s.placeholder && lc(s.row[0]) === lc(name))), entry] };
    });
  } catch (e) {
    console.error("submission queue failed: " + (e && e.message));
    return fail("Couldn't save your submission. Try again later.", 500);
  }
  if (r.error) return fail(r.error, r.status || 400);
  return json({ ok: true });
}

/* Artists an event request asked for that the index doesn't have: queued by name only, for the admin to fill in. */
export async function queuePlaceholders(env, names, eventTitle) {
  const rows = names.map((n) => cleanRow({ name: n, hidden: PLATS }).row).filter(Boolean);
  if (!rows.length) return;
  try {
    await mutateQueue(env, (items) => {
      const have = new Set(items.filter((s) => s.row && !s.update).map((s) => lc(s.row[0])));
      const room = Math.max(0, MAX_PENDING - items.filter((s) => s.row).length);
      const fresh = rows.filter((r) => !have.has(lc(r[0]))).slice(0, room)
        .map((row) => ({ id: crypto.randomUUID(), at: Date.now(), row, placeholder: true, note: clean("Requested for the event: " + eventTitle, 300) }));
      return { items: [...items, ...fresh] };
    });
  } catch (e) {
    console.error("placeholder queue failed: " + (e && e.message));
  }
}

/* A track request from the radio page (see request.js). Waits in the same queue as artist submissions. */
export async function queueTrack(env, entry) {
  try {
    return await mutateQueue(env, (items) => {
      if (items.filter((s) => s.kind === "track").length >= MAX_TRACKS) return { error: "We have a lot of requests waiting right now. Please try again later.", status: 503 };
      return { items: [...items, entry] };
    });
  } catch (e) {
    console.error("track queue failed: " + (e && e.message));
    return { error: "Couldn't save your request. Try again later.", status: 500 };
  }
}

export function onSubmitOther() {
  return fail("Method not allowed.", 405);
}

/* ---------------- admin API helpers ---------------- */

export async function describeSubmissions(env, url) {
  const q = await readQueue(env);
  let rows = new Map();
  try {
    rows = await liveRows(env, url);
  } catch (_) {}
  let profs = {};
  try { profs = await loadProfiles(env, true); } catch (_) {}
  const tracks = q.items.filter((s) => s.kind === "track").map((s) => ({ id: s.id, at: s.at, name: s.name || "", bluesky: s.bluesky || null, twitter: s.twitter || null, instagram: s.instagram || null, note: s.note || "", links: Array.isArray(s.links) ? s.links : [], more: s.more || 0 }));
  const submissions = q.items.filter((s) => s.row).map((s) => {
    const tr = Array.isArray(s.tracks) ? s.tracks.map((x) => [x.p, x.id ? "https://open.spotify.com/" + (x.t === "album" || x.t === "playlist" ? x.t : "track") + "/" + x.id : x.u]) : [];
    if (!s.update) return { id: s.id, at: s.at, tracks: tr, pic: s.pic || "", row: withHidden(s.row), contact: s.contact || "", note: s.note || "", dup: rows.has(lc(s.row[0])) };
    // links for an artist that is already listed: show the artist as it would be after approving, and which links are the new ones
    const cur = rows.get(lc(s.row[0]));
    const o = fullRow(s.row);
    const m = cur ? mergeOffered(cur, s.row, s.clearGenres) : { row: o, fresh: [] };
    const full = (r, p) => (p === "Spotify" ? "https://open.spotify.com/artist/" + r[4] : r[5][p]);
    // [platform, link, is it a change, the link it would replace ("" if none)]
    const offered = OFFERABLE.filter((p) => linkOf(o, p)).map((p) => [p, full(o, p), !!cur && !m.error && m.fresh.includes(p), cur && !m.error && (m.replaced || []).includes(p) ? full(cur, p) : ""]);
    const genresNew = !!cur && !m.error && !!m.genres;
    const prof = profs[lc(s.row[0])] || {};
    const oldSongs = (Array.isArray(prof.songs) ? prof.songs : []).map((x) => [x.n || "", x.id ? "https://open.spotify.com/" + (x.t === "album" || x.t === "playlist" ? x.t : "track") + "/" + x.id : x.u || ""]).filter((x) => x[1]);
    return { id: s.id, at: s.at, tracks: tr, replaceTracks: !!s.replaceTracks, oldRow: cur ? fullRow(cur) : null, pic: s.pic || "", oldPic: prof.pic || prof.img || "", oldSongs, update: true, gone: !cur, genresNew, oldGenres: genresNew ? cur[1] || "" : "", noop: !!cur && !m.error && !m.fresh.length && !genresNew && !tr.length && !s.replaceTracks && !s.pic, row: m.error || !cur ? o : m.row, offered, contact: s.contact || "", note: s.note || "", dup: false };
  });
  return { tracks, submissions, platforms: PLATS };
}

// Puts the recent tracks someone sent on the artist's pop-up (newest first). The title is read from the link; if it can't be, the link's last part is used.
async function addTracks(env, name, tracks, from, replace) {
  if (!Array.isArray(tracks) || (!tracks.length && !replace)) return 0;
  const fresh = [];
  for (const x of tracks) {
    let n = "";
    try {
      if (x.id) n = (await spotifyItem(env, x.id, x.t)).n || "";
      else n = (await songTitle(x.u)).n || "";
    } catch (_) {}
    if (!n && x.u) {
      try { n = decodeURIComponent(new URL(x.u).pathname.split("/").filter(Boolean).pop() || "").replace(/[-_+]+/g, " ").trim(); } catch (_) {}
    }
    fresh.push(x.id ? { n: n || "Song/Album", id: x.id, t: (x.t === "album" || x.t === "playlist" ? x.t : "track") } : { n: n || "Song/Album", p: x.p, u: x.u });
  }
  const cur = await getProfile(env, name);
  if (replace) {
    // the request is the whole list: every song already on the pop-up (admin-added ones too) goes, and only these stay
    if (!fresh.length && !cur.img && !cur.pic) { const g = await saveProfiles(env, { remove: [name] }, from); return 0; }
    const w = await saveProfiles(env, { items: { [name]: { sp: cur.sp || "", img: cur.img || "", pic: cur.pic || "", songs: fresh } } }, from);
    return w && w.ok ? fresh.length : 0;
  }
  const have = new Set((cur.songs || []).map((s) => s.id || s.u));
  const songs = fresh.filter((s) => !have.has(s.id || s.u)).concat(cur.songs || []);
  if (songs.length === (cur.songs || []).length) return 0;
  const r = await saveProfiles(env, { items: { [name]: { sp: cur.sp || "", img: cur.img || "", pic: cur.pic || "", songs } } }, from);
  return r && r.ok ? fresh.length : 0;
}

// Puts the picture someone picked on the artist's card. A new artist's request never replaces a custom picture; an update request does.
async function addPic(env, name, pic, from, update) {
  if (!pic) return false;
  const cur = await getProfile(env, name);
  if (cur.pic && !update) return false;
  const r = await saveProfiles(env, { items: { [name]: { sp: cur.sp || "", img: cur.img || "", pic, songs: cur.songs || [] } } }, from);
  return !!(r && r.ok);
}

// `edited` (optional) is the row as the admin changed it in the editor before adding; otherwise the submitted row is used.
export async function approveSubmission(env, url, id, edited, ctx) {
  const q = await readQueue(env);
  const s = q.items.find((i) => i.id === id && i.row);
  if (!s) return { error: "That submission is already gone.", status: 404 };
  let r = s.update ? await updateArtist(env, url, s.row, edited, ctx, s.clearGenres) : await addArtist(env, url, edited ? edited : withHidden(s.row), ctx);
  if (r.error && s.update && r.status === 409 && ((Array.isArray(s.tracks) && s.tracks.length) || s.replaceTracks || s.pic)) r = { ok: true }; // only tracks or a picture were sent
  if (r.error) return r;
  let added = 0;
  try {
    added = await addTracks(env, edited && edited[0] ? edited[0] : s.row[0], s.tracks, ctx && ctx.from, !!s.replaceTracks);
  } catch (e) {
    console.error("adding tracks failed: " + (e && e.message));
  }
  // approved without the editor: the picture goes on as sent (in the editor the admin sees it in the picture box and saves it from there)
  if (!edited) {
    try {
      await addPic(env, s.row[0], s.pic, ctx && ctx.from, !!s.update);
    } catch (e) {
      console.error("adding the picture failed: " + (e && e.message));
    }
  }
  const d = await mutateQueue(env, (items) => ({ items: items.filter((i) => i.id !== id) }));
  if (d.error) return d;
  return { ok: true, name: s.row[0], update: !!s.update, tracks: added };
}

export async function rejectSubmission(env, id) {
  let gone = null;
  const d = await mutateQueue(env, (items) => {
    gone = items.find((i) => i.id === id) || null;
    return gone ? { items: items.filter((i) => i.id !== id) } : { error: "That submission is already gone.", status: 404 };
  });
  if (d.error) return d;
  return { ok: true, kind: gone && gone.kind === "track" ? "track" : "artist", name: gone ? (gone.kind === "track" ? gone.name : gone.row && gone.row[0]) || "" : "" };
}
