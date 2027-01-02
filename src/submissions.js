// Artist submissions from the Music Index form. They wait in a queue until the admin approves them.
//   POST /api/submit                       public
//   GET  /api/admin/submissions            the queue
//   POST /api/admin/submissions/approve    { id }  adds the artist and drops it from the queue
//   POST /api/admin/submissions/reject     { id }  drops it from the queue
// An artist that is already listed can be submitted too. That becomes an "update", which only
// changes what was sent.
// Sent while signed in (accounts.js), a new artist is linked to that account once approved. From
// then on what they send for that artist is applied right away.
// The queue is submissions.json in R2, written conditionally on its etag so two submissions
// arriving together can't overwrite each other.
import { blockChecker, blockMessage } from "./blocklist.js";
import { songLink, songKey, ytmLink, getProfile, saveProfiles, loadProfiles } from "./profiles.js";
import { songTitle } from "./songtitle.js";
import { spotifyItem } from "./lookup.js";
import { sameSite, tooManyTries, tooManySends } from "./forms.js";
import { accountOf, owns, setOwner, UNASKED } from "./accounts.js";
import { copyPicture } from "./picfind.js";
import {
  cleanRow,
  PLATS,
  SOCIALS,
  cleanSocial,
  socialHint,
  cleanWebsite,
  userLink,
  USERNAME_PLATS,
  liveRows,
  addArtist,
  updateArtist,
  mergeOffered,
  fullRow,
  linkOf,
} from "./artists.js";

// links a visitor can send
const OFFERABLE = [...PLATS, "Website", ...SOCIALS];

// Platforms without a link go in the row's "hidden" list (the admin can tick them back on).
// Older queue entries don't have that list yet, so it is worked out here.
function withHidden(row) {
  if (Array.isArray(row[6])) return row;
  const have = String(row[2] || "").split(",");
  const hidden = PLATS.filter((p) => !have.includes(p));
  if (!hidden.length) return row;
  return [
    row[0],
    row[1] || "",
    row[2] || "",
    row[3] ? 1 : 0,
    row[4] || "",
    row[5] && typeof row[5] === "object" ? row[5] : {},
    hidden,
  ];
}

const MAX_TRACK_LINKS = 4; // the "Song/Album" slots on the request form
const MAX_LISTED_LINKS = 6; // a listed artist can have more songs than there are slots
const KEY = "submissions.json";
const MAX_PENDING = 100;
const MAX_PLACEHOLDERS = 50; // events leave room for real submissions
const MAX_TRACKS = 200;
const MAX_BODY = 8 * 1024;
const lower = (s) => String(s).toLowerCase();

const clean = (s, n) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

// Where each link may point. Bandcamp is left out because artists use their own domains;
// the admin sees the address before approving.
const HOSTS = {
  Spotify: /(^|\.)spotify\.com$/,
  YouTube: /(^|\.)(youtube\.com|youtu\.be)$/,
  "Apple Music": /(^|\.)(music|itunes)\.apple\.com$/,
  SoundCloud: /(^|\.)soundcloud\.com$/,
  Tidal: /(^|\.)tidal\.com$/,
  Mixcloud: /(^|\.)mixcloud\.com$/,
};

/* ---- The queue ---- */

async function readQueue(env) {
  const obj = await env.ASSET_STORE.get(KEY);
  if (!obj) return { items: [], etag: null };
  let raw;
  try {
    raw = JSON.parse(await obj.text());
  } catch (_) {
    throw new Error("submissions.json is unreadable");
  }

  const items = (Array.isArray(raw.items) ? raw.items : []).filter(
    (item) =>
      item &&
      typeof item.id === "string" &&
      ((Array.isArray(item.row) && typeof item.row[0] === "string") || item.kind === "track")
  );

  return { items, etag: obj.etag };
}

// fn(items) returns { items: newItems, out } to save, or { error, status } to stop.
async function mutateQueue(env, fn) {
  for (let tries = 0; tries < 6; tries++) {
    const queue = await readQueue(env);
    const result = await fn(queue.items);
    if (result.error) return result;

    const body = JSON.stringify({ items: result.items });
    const opts = { httpMetadata: { contentType: "application/json" } };
    let put;
    try {
      put = await env.ASSET_STORE.put(KEY, body, {
        ...opts,
        onlyIf: queue.etag ? { etagMatches: queue.etag } : { etagDoesNotMatch: "*" },
      });
    } catch (_) {
      // conditional create not available: plain create
      put = queue.etag ? null : await env.ASSET_STORE.put(KEY, body, opts);
    }

    if (put) return { ok: true, out: result.out };
  }
  return { error: "The queue is busy. Try again in a moment.", status: 503 };
}

/* ---- Public: POST /api/submit ---- */

function fail(error, status) {
  return json({ ok: false, error }, status);
}

export async function onSubmitPost({ request, env, isAdmin }) {
  if (!env.ASSET_STORE) return fail("Submissions aren't set up yet.", 500);

  if (!sameSite(request, env)) return fail("Not allowed.", 403);

  if (!/application\/json/i.test(request.headers.get("content-type") || ""))
    return fail("Bad request.", 415);
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY)
    return fail("That's too much text.", 413);

  const flood = await tooManyTries(request, env, "submit", isAdmin);
  if (flood) return fail(flood, 429);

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

  // a listed artist can get missing links and/or a corrected genre list
  let live;
  try {
    live = await liveRows(env, request.url);
  } catch (_) {
    live = new Map();
  }

  const existing = live.get(lower(name)) || null;

  let genreList = [
    ...new Set(
      String(body.genres || "")
        .split(",")
        .map((g) => clean(g, 40).toUpperCase())
        .filter(Boolean)
    ),
  ];

  if (!existing && !genreList.length) return fail("Please add at least one genre.", 400);

  // for a listed artist, genres only count when they differ from the current ones
  let genresChanged = false;
  let clearAll = false;
  if (existing) {
    const current = String(existing[1] || "")
      .split(",")
      .map((g) => g.trim().toUpperCase())
      .filter(Boolean);
    // removing every genre leaves an empty list, so it needs its own flag
    clearAll = body.clearGenres === true && !genreList.length && current.length > 0;
    genresChanged =
      clearAll ||
      (genreList.length > 0 &&
        (genreList.length !== current.length || genreList.some((g) => !current.includes(g))));
    if (!genresChanged) genreList = [];
  }

  if (genreList.length > 8) return fail("Please keep it to 8 genres or fewer.", 400);

  const note = clean(body.note, 300);

  // links: { "Bandcamp": "https://...", ... }
  const given = body.links && typeof body.links === "object" ? body.links : {};
  const links = {};
  let spotify = "";
  for (const plat of PLATS) {
    const link = userLink(plat, clean(given[plat], 400));
    if (!link) continue;

    let parsed;
    try {
      parsed = new URL(link);
    } catch (_) {}
    if (!parsed || parsed.protocol !== "https:" || /\s/.test(link))
      return fail(
        USERNAME_PLATS.includes(plat)
          ? `The ${plat} box needs a username or a full web address starting with https://`
          : `The ${plat} link needs to be a full web address starting with https://`,
        400
      );

    if (HOSTS[plat] && !HOSTS[plat].test(parsed.hostname.toLowerCase()))
      return fail(`That doesn't look like a ${plat} link.`, 400);
    if (plat === "Spotify") spotify = link;
    else links[plat] = plat === "YouTube" ? ytmLink(link) : link;
  }

  // Bluesky / Twitter / Instagram: a handle or a link
  for (const social of SOCIALS) {
    const link = cleanSocial(social, clean(given[social], 300));
    if (link === null) return fail("The " + social + " box needs " + socialHint(social) + ".", 400);
    if (link) links[social] = link;
  }

  // their own website: "name.com" is fine, but like the other links it has to be https
  const website = cleanWebsite(clean(given.Website, 400));
  if (website === null || (website && !/^https:/i.test(website)))
    return fail("The Website box needs a web address starting with https://", 400);
  if (website) links.Website = website;

  // song or album links for the artist's pop-up
  const tracks = [];
  const most = existing && body.replaceTracks === true ? MAX_LISTED_LINKS : MAX_TRACK_LINKS;
  const sent = Array.isArray(body.tracks) ? body.tracks.slice(0, most) : [];
  for (let n = 0; n < sent.length; n++) {
    const raw = clean(sent[n], 300);
    if (!raw) continue;

    let link;
    try {
      link = new URL(raw);
    } catch (_) {}
    const match =
      link &&
      link.protocol === "https:" &&
      link.hostname.toLowerCase() === "open.spotify.com" &&
      /\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([A-Za-z0-9]{22})(?![A-Za-z0-9])/.exec(
        link.pathname
      );

    const song = match ? null : songLink(raw);
    if (!match && !song)
      return fail(
        `Track ${n + 1} needs to be a song, album or playlist link from Spotify, YouTube, Bandcamp, SoundCloud, Apple Music, Tidal or Mixcloud, starting with https://`,
        400
      );

    const track = match ? { p: "Spotify", t: match[1], id: match[2] } : { p: song.p, u: song.u };
    if (!tracks.some((x) => (x.id || x.u) === (track.id || track.u))) tracks.push(track);
  }

  // For a listed artist the slots are the whole song list, and approving replaces every song.
  const replace = !!existing && body.replaceTracks === true;

  // the picture picked on the card (from /api/picfind)
  let pic = clean(body.pic, 500);
  try {
    const url = new URL(pic);
    if (url.protocol !== "https:" || /\s/.test(pic)) pic = "";
  } catch (_) {
    pic = "";
  }

  const hasMusic = !!spotify || PLATS.some((plat) => links[plat]);

  // a new artist needs a music link; for a listed one any single change is enough
  if (
    !hasMusic &&
    !(
      existing &&
      (genresChanged ||
        tracks.length ||
        replace ||
        pic ||
        ["Website", ...SOCIALS].some((social) => links[social]))
    )
  )
    return fail("Please add at least one link to your music.", 400);

  // same checks as the admin panel; onRadio is never set from here
  const hidden = existing
    ? []
    : PLATS.filter((plat) => (plat === "Spotify" ? !spotify : !links[plat]));
  const cleaned = cleanRow({
    name: existing ? existing[0] : name,
    genres: genreList.join(", "),
    spotify,
    links,
    hidden,
  });

  if (cleaned.error) return fail(cleaned.error.replace(/^[^:]*: /, ""), 400);

  if (existing) {
    const offer = fullRow(cleaned.row);
    if (
      !genresChanged &&
      !tracks.length &&
      !replace &&
      !pic &&
      !OFFERABLE.some(
        (plat) => linkOf(offer, plat) && linkOf(offer, plat) !== linkOf(existing, plat)
      )
    )
      return fail(
        `${existing[0]} already has ${OFFERABLE.filter((plat) => linkOf(offer, plat)).length > 1 ? "those links" : "that link"}.`,
        409
      );
  }

  const entry = { id: crypto.randomUUID(), at: Date.now(), row: cleaned.row, note };
  if (existing) entry.update = true;
  if (clearAll) entry.clearGenres = true;
  if (replace) {
    entry.replaceTracks = true;
    entry.tracks = tracks;
  } else if (tracks.length) entry.tracks = tracks;
  if (pic) entry.pic = pic;

  const user = await accountOf(request, env, isAdmin);
  if (user && !user.adult) return fail(UNASKED, 403);
  if (existing && (await owns(env, user, existing[0]))) {
    const wait = await tooManySends(request, env, "own", isAdmin);
    if (wait) return fail(wait, 429);
    if (pic) {
      // a copy of our own: nobody checks it, and the original could be swapped later
      entry.pic = await copyPicture(env, pic, existing[0], request.url);
      entry.copied = true;
      if (!entry.pic) return fail("That picture can't be used. Pick another one.", 400);
    }
    const saved = await apply(env, request.url, entry, null, { from: "Account " + user.name });
    if (saved.error) return fail(saved.error, saved.status || 400);
    // the row as it is now, for the list the page has loaded
    const row = (await liveRows(env, request.url)).get(lower(existing[0]));
    return json({ ok: true, live: true, row });
  }
  if (user) entry.by = { id: user.id, name: user.name };

  let result;
  let limit = null;
  try {
    result = await mutateQueue(env, async (items) => {
      if (existing) {
        // the same links may already be waiting from someone else
        const pairs = (row, cleared) =>
          OFFERABLE.filter((plat) => linkOf(fullRow(row), plat))
            .map((plat) => plat + "|" + linkOf(fullRow(row), plat))
            .concat(row[1] ? ["genres|" + row[1]] : cleared ? ["genres|"] : []);
        const waiting = new Set(
          items
            .filter((s) => s.update && s.row && lower(s.row[0]) === lower(existing[0]))
            .flatMap((s) => pairs(s.row, s.clearGenres))
        );
        if (
          !tracks.length &&
          !replace &&
          !pic &&
          pairs(cleaned.row, clearAll).every((x) => waiting.has(x))
        )
          return {
            error: `Those changes for ${existing[0]} have already been sent and are waiting for review.`,
            status: 409,
          };
      } else if (
        items.some((s) => s.row && !s.update && !s.placeholder && lower(s.row[0]) === lower(name))
      )
        return {
          error: `${name} has already been submitted and is waiting for review.`,
          status: 409,
        };
      if (items.filter((s) => s.row).length >= MAX_PENDING)
        return {
          error: "We have a lot of submissions waiting right now. Please try again later.",
          status: 503,
        };

      // counted once, even if the save has to be tried again
      if (limit === null) limit = await tooManySends(request, env, "submit", isAdmin);
      if (limit) return { error: limit, status: 429 };

      // a real submission takes the place of a name-only request from an event
      return {
        items: [...items.filter((s) => !(s.placeholder && lower(s.row[0]) === lower(name))), entry],
      };
    });
  } catch (e) {
    console.error("submission queue failed: " + (e && e.message));
    return fail("Couldn't save your submission. Try again later.", 500);
  }

  if (result.error) return fail(result.error, result.status || 400);
  return json({ ok: true });
}

/* Artists tagged in an event request that the index doesn't have: queued by name only */
export async function queuePlaceholders(env, names, eventTitle) {
  const rows = names.map((n) => cleanRow({ name: n, hidden: PLATS }).row).filter(Boolean);
  if (!rows.length) return;
  try {
    await mutateQueue(env, (items) => {
      const have = new Set(items.filter((s) => s.row && !s.update).map((s) => lower(s.row[0])));
      const room = Math.max(
        0,
        Math.min(
          MAX_PENDING - items.filter((s) => s.row).length,
          MAX_PLACEHOLDERS - items.filter((s) => s.placeholder).length
        )
      );
      const fresh = rows
        .filter((r) => !have.has(lower(r[0])))
        .slice(0, room)
        .map((row) => ({
          id: crypto.randomUUID(),
          at: Date.now(),
          row,
          placeholder: true,
          note: clean("Requested for the event: " + eventTitle, 300),
        }));

      return { items: [...items, ...fresh] };
    });
  } catch (e) {
    console.error("placeholder queue failed: " + (e && e.message));
  }
}

/* A track request from the Radio page (request.js), in the same queue */
export async function queueTrack(env, entry) {
  try {
    return await mutateQueue(env, (items) => {
      if (items.filter((s) => s.kind === "track").length >= MAX_TRACKS)
        return {
          error: "We have a lot of requests waiting right now. Please try again later.",
          status: 503,
        };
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

/* ---- Admin API helpers ---- */

export async function describeSubmissions(env, url) {
  const [queue, rows, profiles] = await Promise.all([
    readQueue(env),
    liveRows(env, url).catch(() => new Map()),
    loadProfiles(env, true).catch(() => ({})),
  ]);

  const tracks = queue.items
    .filter((item) => item.kind === "track")
    .map((item) => ({
      id: item.id,
      at: item.at,
      name: item.name || "",
      bluesky: item.bluesky || null,
      twitter: item.twitter || null,
      instagram: item.instagram || null,
      note: item.note || "",
      genre: item.genre || "",
      links: Array.isArray(item.links) ? item.links : [],
      more: item.more || 0,
    }));

  const submissions = queue.items
    .filter((item) => item.row)
    .map((item) => {
      const songs = Array.isArray(item.tracks)
        ? item.tracks.map((song) => [
            song.p,
            song.id
              ? "https://open.spotify.com/" +
                (song.t === "album" || song.t === "playlist" ? song.t : "track") +
                "/" +
                song.id
              : song.u,
          ])
        : [];

      if (!item.update)
        return {
          id: item.id,
          at: item.at,
          tracks: songs,
          pic: item.pic || "",
          row: withHidden(item.row),
          contact: item.contact || "",
          note: item.note || "",
          by: (item.by && item.by.name) || "",
          dup: rows.has(lower(item.row[0])),
        };

      // an update: show the artist as it would be after approving, and which links are new
      const cur = rows.get(lower(item.row[0]));
      const offer = fullRow(item.row);
      const merged = cur
        ? mergeOffered(cur, item.row, item.clearGenres)
        : { row: offer, fresh: [] };
      const full = (row, plat) =>
        plat === "Spotify" ? "https://open.spotify.com/artist/" + row[4] : row[5][plat];

      // [platform, link, is it a change, the link it would replace ("" if none)]
      const offered = OFFERABLE.filter((plat) => linkOf(offer, plat)).map((plat) => [
        plat,
        full(offer, plat),
        !!cur && !merged.error && merged.fresh.includes(plat),
        cur && !merged.error && (merged.replaced || []).includes(plat) ? full(cur, plat) : "",
      ]);

      const genresNew = !!cur && !merged.error && !!merged.genres;
      const profile = profiles[lower(item.row[0])] || {};
      const oldSongs = (Array.isArray(profile.songs) ? profile.songs : [])
        .map((song) => [
          song.n || "",
          song.id
            ? "https://open.spotify.com/" +
              (song.t === "album" || song.t === "playlist" ? song.t : "track") +
              "/" +
              song.id
            : song.u || "",
        ])
        .filter((song) => song[1]);

      return {
        id: item.id,
        at: item.at,
        tracks: songs,
        replaceTracks: !!item.replaceTracks,
        oldRow: cur ? fullRow(cur) : null,
        pic: item.pic || "",
        oldPic: profile.pic || profile.img || "",
        oldSongs,
        update: true,
        gone: !cur,
        genresNew,
        oldGenres: genresNew ? cur[1] || "" : "",
        noop:
          !!cur &&
          !merged.error &&
          !merged.fresh.length &&
          !genresNew &&
          !songs.length &&
          !item.replaceTracks &&
          !item.pic,
        row: merged.error || !cur ? offer : merged.row,
        offered,
        contact: item.contact || "",
        note: item.note || "",
        by: (item.by && item.by.name) || "",
        dup: false,
      };
    });

  return { tracks, submissions, platforms: PLATS };
}

// Puts the sent tracks on the artist's pop-up, newest first. The title comes from the link's page,
// or from the last part of the link if that fails.
async function addTracks(env, name, tracks, from, replace) {
  if (!Array.isArray(tracks) || (!tracks.length && !replace)) return 0;

  const listed = (await getProfile(env, name)).songs || [];
  const fresh = [];
  for (const track of tracks) {
    // a song that is listed already keeps its title
    const same = listed.find((song) => songKey(song) === songKey(track));
    let title = same && same.n !== "Song/Album" ? same.n : "";
    try {
      if (title) {
        // nothing to look up
      } else if (track.id) title = (await spotifyItem(env, track.id, track.t)).n || "";
      else title = (await songTitle(track.u)).n || "";
    } catch (_) {}
    if (!title && track.u) {
      try {
        title = decodeURIComponent(new URL(track.u).pathname.split("/").filter(Boolean).pop() || "")
          .replace(/[-_+]+/g, " ")
          .trim();
      } catch (_) {}
    }

    fresh.push(
      track.id
        ? {
            n: title || "Song/Album",
            id: track.id,
            t: track.t === "album" || track.t === "playlist" ? track.t : "track",
          }
        : { n: title || "Song/Album", p: track.p, u: track.u }
    );
  }

  const cur = await getProfile(env, name);
  if (replace) {
    // the sent list is the whole list: songs already there go, admin-added ones too
    if (!fresh.length && !cur.img && !cur.pic) {
      await saveProfiles(env, { remove: [name] }, from);
      return 0;
    }
    const saved = await saveProfiles(
      env,
      {
        items: {
          [name]: { sp: cur.sp || "", img: cur.img || "", pic: cur.pic || "", songs: fresh },
        },
      },
      from
    );
    return saved && saved.ok ? fresh.length : 0;
  }

  const have = new Set((cur.songs || []).map((s) => s.id || s.u));
  const songs = fresh.filter((s) => !have.has(s.id || s.u)).concat(cur.songs || []);
  if (songs.length === (cur.songs || []).length) return 0;

  const saved = await saveProfiles(
    env,
    { items: { [name]: { sp: cur.sp || "", img: cur.img || "", pic: cur.pic || "", songs } } },
    from
  );

  return saved && saved.ok ? fresh.length : 0;
}

// Only an update may replace a custom picture that is already set.
async function addPic(env, name, pic, from, update) {
  if (!pic) return false;
  const cur = await getProfile(env, name);
  if (cur.pic && !update) return false;
  const saved = await saveProfiles(
    env,
    { items: { [name]: { sp: cur.sp || "", img: cur.img || "", pic, songs: cur.songs || [] } } },
    from
  );

  return !!(saved && saved.ok);
}

// Puts a submission into the index. `edited` (optional) is the row as changed in the editor.
async function apply(env, url, item, edited, ctx) {
  let result = item.update
    ? await updateArtist(env, url, item.row, edited, ctx, item.clearGenres)
    : await addArtist(env, url, edited ? edited : withHidden(item.row), ctx);
  if (
    result.error &&
    item.update &&
    result.status === 409 &&
    ((Array.isArray(item.tracks) && item.tracks.length) || item.replaceTracks || item.pic)
  )
    result = { ok: true }; // only tracks or a picture were sent

  if (result.error) return result;

  let added = 0;
  try {
    added = await addTracks(
      env,
      edited && edited[0] ? edited[0] : item.row[0],
      item.tracks,
      ctx && ctx.from,
      !!item.replaceTracks
    );
  } catch (err) {
    console.error("adding tracks failed: " + (err && err.message));
  }

  // in the editor the picture is saved from its own box
  if (!edited) {
    try {
      // our own copy, so visitors don't load it from whatever site was sent
      const pic = item.copied
        ? item.pic
        : item.pic && ((await copyPicture(env, item.pic, item.row[0], url)) || item.pic);
      await addPic(env, item.row[0], pic, ctx && ctx.from, !!item.update);
    } catch (err) {
      console.error("adding the picture failed: " + (err && err.message));
    }
  }

  return { ok: true, name: item.row[0], update: !!item.update, tracks: added };
}

export async function approveSubmission(env, url, id, edited, ctx) {
  const queue = await readQueue(env);
  const item = queue.items.find((i) => i.id === id && i.row);
  if (!item) return { error: "That submission is already gone.", status: 404 };

  const result = await apply(env, url, item, edited, ctx);
  if (result.error) return result;

  // a new artist goes to whoever asked for it, never to the owner of an older one with that name
  if (!item.update) {
    const name = edited && edited[0] ? edited[0] : item.row[0];
    const by = item.by && item.by.id;
    try {
      const linked = await setOwner(env, url, name, by);
      if (by && !linked) {
        await setOwner(env, url, name, "");
        result.unlinked = item.by.name || "the account";
      }
    } catch (err) {
      console.error("linking the artist failed: " + (err && err.message));
    }
  }

  const removed = await mutateQueue(env, (items) => ({ items: items.filter((i) => i.id !== id) }));
  return removed.error ? removed : result;
}

/* A deleted account's name goes from the requests that are still waiting */
export async function forgetSender(env, id) {
  await mutateQueue(env, (items) =>
    items.some((item) => item.by && item.by.id === id)
      ? { items: items.map(({ by, ...item }) => (by && by.id !== id ? { ...item, by } : item)) }
      : { error: "nothing to do" }
  );
}

export async function rejectSubmission(env, id) {
  let gone = null;
  const removed = await mutateQueue(env, (items) => {
    gone = items.find((i) => i.id === id) || null;
    return gone
      ? { items: items.filter((i) => i.id !== id) }
      : { error: "That submission is already gone.", status: 404 };
  });

  if (removed.error) return removed;
  return {
    ok: true,
    kind: gone && gone.kind === "track" ? "track" : "artist",
    name: gone ? (gone.kind === "track" ? gone.name : gone.row && gone.row[0]) || "" : "",
  };
}
