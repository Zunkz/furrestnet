import { blockChecker, blockMessage } from "./blocklist.js";

import { cleanRow, PLATS, SOCIALS, cleanSocial, socialHint, cleanWebsite, userLink, USERNAME_PLATS, liveRows, addArtist, updateArtist, mergeOffered, fullRow, linkOf } from "./artists.js";

const OFFERABLE = [ ...PLATS, "Website", ...SOCIALS ];

function withHidden(row) {
  if (Array.isArray(row[6])) return row;
  const have = String(row[2] || "").split(",");
  const hidden = PLATS.filter(p => !have.includes(p));
  if (!hidden.length) return row;
  const r = [ row[0], row[1] || "", row[2] || "", row[3] ? 1 : 0, row[4] || "", row[5] && typeof row[5] === "object" ? row[5] : {}, hidden ];
  return r;
}

const KEY = "submissions.json";

const MAX_PENDING = 100;

const MAX_TRACKS = 200;

const MAX_BODY = 8 * 1024;

const lc = s => String(s).toLowerCase();

const clean = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status: status,
  headers: {
    "content-type": "application/json",
    "cache-control": "no-store"
  }
});

const HOSTS = {
  Spotify: /(^|\.)spotify\.com$/,
  YouTube: /(^|\.)(youtube\.com|youtu\.be)$/,
  "Apple Music": /(^|\.)(music|itunes)\.apple\.com$/,
  SoundCloud: /(^|\.)soundcloud\.com$/,
  Tidal: /(^|\.)tidal\.com$/,
  Mixcloud: /(^|\.)mixcloud\.com$/
};

async function readQueue(env) {
  const obj = await env.ASSET_STORE.get(KEY);
  if (!obj) return {
    items: [],
    etag: null
  };
  let raw;
  try {
    raw = JSON.parse(await obj.text());
  } catch (_) {
    throw new Error("submissions.json is unreadable");
  }
  const items = (Array.isArray(raw.items) ? raw.items : []).filter(s => s && typeof s.id === "string" && (Array.isArray(s.row) && typeof s.row[0] === "string" || s.kind === "track"));
  return {
    items: items,
    etag: obj.etag
  };
}

async function mutateQueue(env, fn) {
  for (let i = 0; i < 6; i++) {
    const q = await readQueue(env);
    const r = await fn(q.items);
    if (r.error) return r;
    const body = JSON.stringify({
      items: r.items
    });
    const opts = {
      httpMetadata: {
        contentType: "application/json"
      }
    };
    let put;
    try {
      put = await env.ASSET_STORE.put(KEY, body, {
        ...opts,
        onlyIf: q.etag ? {
          etagMatches: q.etag
        } : {
          etagDoesNotMatch: "*"
        }
      });
    } catch (_) {
      put = q.etag ? null : await env.ASSET_STORE.put(KEY, body, opts);
    }
    if (put) return {
      ok: true,
      out: r.out
    };
  }
  return {
    error: "The queue is busy. Try again in a moment.",
    status: 503
  };
}

function fail(error, status) {
  return json({
    ok: false,
    error: error
  }, status);
}

export async function onSubmitPost({request: request, env: env}) {
  if (!env.ASSET_STORE) return fail("Submissions aren't set up yet.", 500);
  const origin = request.headers.get("origin");
  if (origin) {
    const own = new URL(request.url).host;
    const extra = String(env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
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
  if (body.website) return json({
    ok: true
  });
  const name = clean(body.name, 120);
  if (!name) return fail("Please add your artist name.", 400);
  try {
    const hit = (await blockChecker(env))(name);
    if (hit) return fail(blockMessage(hit), 403);
  } catch (_) {}
  let live;
  try {
    live = await liveRows(env, request.url);
  } catch (_) {
    live = new Map;
  }
  const existing = live.get(lc(name)) || null;
  let genreList = [ ...new Set(String(body.genres || "").split(",").map(g => clean(g, 40).toUpperCase()).filter(Boolean)) ];
  if (!existing && !genreList.length) return fail("Please add at least one genre.", 400);
  let genresChanged = false;
  if (existing) {
    const curG = String(existing[1] || "").split(",").map(g => g.trim().toUpperCase()).filter(Boolean);
    genresChanged = genreList.length > 0 && (genreList.length !== curG.length || genreList.some(g => !curG.includes(g)));
    if (!genresChanged) genreList = [];
  }
  if (genreList.length > 8) return fail("Please keep it to 8 genres or fewer.", 400);
  const note = clean(body.note, 300);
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
    if (p === "Spotify") spotify = u; else links[p] = u;
  }
  for (const k of SOCIALS) {
    const u = cleanSocial(k, clean(given[k], 300));
    if (u === null) return fail("The " + k + " box needs " + socialHint(k) + ".", 400);
    if (u) links[k] = u;
  }
  const web = cleanWebsite(clean(given.Website, 400));
  if (web === null || web && !/^https:/i.test(web)) return fail("The Website box needs a web address starting with https://", 400);
  if (web) links.Website = web;
  const hasMusic = !!spotify || PLATS.some(p => links[p]);
  if (!hasMusic && !(existing && (genresChanged || [ "Website", ...SOCIALS ].some(k => links[k])))) return fail("Please add at least one link to your music.", 400);
  const hidden = existing ? [] : PLATS.filter(p => p === "Spotify" ? !spotify : !links[p]);
  const c = cleanRow({
    name: existing ? existing[0] : name,
    genres: genreList.join(", "),
    spotify: spotify,
    links: links,
    hidden: hidden
  });
  if (c.error) return fail(c.error.replace(/^[^:]*: /, ""), 400);
  if (existing) {
    const f = fullRow(c.row);
    if (!genresChanged && !OFFERABLE.some(p => linkOf(f, p) && linkOf(f, p) !== linkOf(existing, p))) return fail(`${existing[0]} already has ${OFFERABLE.filter(p => linkOf(f, p)).length > 1 ? "those links" : "that link"}.`, 409);
  }
  const entry = {
    id: crypto.randomUUID(),
    at: Date.now(),
    row: c.row,
    note: note
  };
  if (existing) entry.update = true;
  let r;
  try {
    r = await mutateQueue(env, items => {
      if (existing) {
        const pairs = row => OFFERABLE.filter(p => linkOf(fullRow(row), p)).map(p => p + "|" + linkOf(fullRow(row), p)).concat(row[1] ? [ "genres|" + row[1] ] : []);
        const waiting = new Set(items.filter(s => s.update && s.row && lc(s.row[0]) === lc(existing[0])).flatMap(s => pairs(s.row)));
        if (pairs(c.row).every(x => waiting.has(x))) return {
          error: `Those changes for ${existing[0]} have already been sent and are waiting for review.`,
          status: 409
        };
      } else if (items.some(s => s.row && !s.update && lc(s.row[0]) === lc(name))) return {
        error: `${name} has already been submitted and is waiting for review.`,
        status: 409
      };
      if (items.filter(s => s.row).length >= MAX_PENDING) return {
        error: "We have a lot of submissions waiting right now. Please try again later.",
        status: 503
      };
      return {
        items: [ ...items, entry ]
      };
    });
  } catch (e) {
    console.error("submission queue failed: " + (e && e.message));
    return fail("Couldn't save your submission. Try again later.", 500);
  }
  if (r.error) return fail(r.error, r.status || 400);
  return json({
    ok: true
  });
}

export async function queueTrack(env, entry) {
  try {
    return await mutateQueue(env, items => {
      if (items.filter(s => s.kind === "track").length >= MAX_TRACKS) return {
        error: "We have a lot of requests waiting right now. Please try again later.",
        status: 503
      };
      return {
        items: [ ...items, entry ]
      };
    });
  } catch (e) {
    console.error("track queue failed: " + (e && e.message));
    return {
      error: "Couldn't save your request. Try again later.",
      status: 500
    };
  }
}

export function onSubmitOther() {
  return fail("Method not allowed.", 405);
}

export async function describeSubmissions(env, url) {
  const q = await readQueue(env);
  let rows = new Map;
  try {
    rows = await liveRows(env, url);
  } catch (_) {}
  const tracks = q.items.filter(s => s.kind === "track").map(s => ({
    id: s.id,
    at: s.at,
    name: s.name || "",
    bluesky: s.bluesky || null,
    twitter: s.twitter || null,
    note: s.note || "",
    links: Array.isArray(s.links) ? s.links : [],
    more: s.more || 0
  }));
  const submissions = q.items.filter(s => s.row).map(s => {
    if (!s.update) return {
      id: s.id,
      at: s.at,
      row: withHidden(s.row),
      contact: s.contact || "",
      note: s.note || "",
      dup: rows.has(lc(s.row[0]))
    };
    const cur = rows.get(lc(s.row[0]));
    const o = fullRow(s.row);
    const m = cur ? mergeOffered(cur, s.row) : {
      row: o,
      fresh: []
    };
    const full = (r, p) => p === "Spotify" ? "https://open.spotify.com/artist/" + r[4] : r[5][p];
    const offered = OFFERABLE.filter(p => linkOf(o, p)).map(p => [ p, full(o, p), !!cur && !m.error && m.fresh.includes(p), cur && !m.error && (m.replaced || []).includes(p) ? full(cur, p) : "" ]);
    const genresNew = !!cur && !m.error && !!m.genres;
    return {
      id: s.id,
      at: s.at,
      update: true,
      gone: !cur,
      genresNew: genresNew,
      oldGenres: genresNew ? cur[1] || "" : "",
      noop: !!cur && !m.error && !m.fresh.length && !genresNew,
      row: m.error || !cur ? o : m.row,
      offered: offered,
      contact: s.contact || "",
      note: s.note || "",
      dup: false
    };
  });
  return {
    tracks: tracks,
    submissions: submissions,
    platforms: PLATS
  };
}

export async function approveSubmission(env, url, id, edited, ctx) {
  const q = await readQueue(env);
  const s = q.items.find(i => i.id === id && i.row);
  if (!s) return {
    error: "That submission is already gone.",
    status: 404
  };
  const r = s.update ? await updateArtist(env, url, s.row, edited, ctx) : await addArtist(env, url, edited ? edited : withHidden(s.row), ctx);
  if (r.error) return r;
  const d = await mutateQueue(env, items => ({
    items: items.filter(i => i.id !== id)
  }));
  if (d.error) return d;
  return {
    ok: true,
    name: s.row[0],
    update: !!s.update
  };
}

export async function rejectSubmission(env, id) {
  let gone = null;
  const d = await mutateQueue(env, items => {
    gone = items.find(i => i.id === id) || null;
    return gone ? {
      items: items.filter(i => i.id !== id)
    } : {
      error: "That submission is already gone.",
      status: 404
    };
  });
  if (d.error) return d;
  return {
    ok: true,
    kind: gone && gone.kind === "track" ? "track" : "artist",
    name: gone ? (gone.kind === "track" ? gone.name : gone.row && gone.row[0]) || "" : ""
  };
}
