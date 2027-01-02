// Events calendar: music, conventions and meetups. Visitors request an event; once approved it shows on /events.
//   GET  /api/events                 approved events
//   POST /api/events                 public request (JSON)
//   GET  /api/events/banner?id=      an event's banner (admin only until the event is approved)
//   GET  /api/events/icon?id=        its icon, same rules
//   GET  /api/events/mine?num=       a linked event with everything in it, for its owner
//   POST /api/events/mine            { num, ...the request form }  saves it, live at once
//   GET  /api/admin/events           { pending, published }
//   POST /api/admin/events/approve   { id } or { tour }
//   POST /api/admin/events/remove    { id } or { tour }  rejects a request or takes it off the calendar
//   POST /api/admin/events/link      { id } or { tour }, { name }  the account that may edit it, "" for none
//   POST /api/admin/events/save      { id?, title, type, start, ... }  creates or edits an event
//   POST /api/admin/events/tour      { tour?, title, type, ..., dates: [{ id?, start, place, ... }] }
// "by" ({ id, name }) is the account an event is linked to (accounts.js). It never goes out here.
// A tour is one event per date. They share "tour" (its id, also used for its pictures) and
// "tourNum" (the number of its page).
import { sanitizeImage } from "./sanitize.js";
import { liveRows } from "./artists.js";
import { blockChecker, blockMessage } from "./blocklist.js";
import { queuePlaceholders } from "./submissions.js";
import { dropBanner } from "./banners.js";
import { accountOf, UNASKED, userNamed } from "./accounts.js";
import { logChange } from "./history.js";
import { sameSite, tooManyTries, tooManySends } from "./forms.js";

const KEY = "events.json";
const MAX_PENDING = 100;
const MAX_PUBLISHED = 500;

// an event can be several types at once, kept as "DJ set, Real World"
const TYPES = ["Convention", "Meetup", "DJ set", "Show", "Song release", "Tour", "Real World", "Virtual Reality"];
const MAX_DATES = 20; // in one tour
const MAX_DAYS = 14; // of a convention

const eventTypes = (v) => {
  const picked = String(v || "")
    .split(",")
    .map((t) => t.trim());
  return TYPES.filter((t) => picked.includes(t)).join(", ");
};

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

// The number in /events/<number>. Events from before numbers existed get one from their id.
const withNum = (event) =>
  event.num
    ? event
    : { ...event, num: 100000 + ((parseInt(String(event.id).slice(0, 8), 16) || 0) % 900000) };

const newNum = (data) => {
  const used = new Set(
    [...data.pending, ...data.published].flatMap((event) => [event.num, event.tourNum])
  );
  let num;
  do num = 100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
  while (used.has(num));
  return num;
};

// the request form shrinks pictures first, so anything bigger didn't come from it
const BANNER_MAX = 1024 * 1024;
const BODY_MAX = 2000000;
const picId = (event) => event.tour || event.id; // a tour's dates share its pictures
const imageKey = (kind, id) => "event-" + kind + "s/" + id; // kind: "banner" or "icon"

function readImage(dataUrl) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(String(dataUrl));
  if (!match) return null;

  let bin;
  try {
    bin = atob(match[2]);
  } catch (_) {
    return null;
  }

  if (bin.length > BANNER_MAX) return null;

  // only the rebuilt picture is kept, and it has to be the type it claims
  const clean = sanitizeImage(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  return clean && clean.type === match[1] ? clean : null;
}

async function dropImages(env, event) {
  // a tour's pictures go with its last date
  const { data } = event.tour ? await read(env) : { data: null };
  if (!data || !data.pending.concat(data.published).some((other) => other.tour === event.tour)) {
    for (const kind of ["banner", "icon"])
      if (event[kind]) await env.ASSET_STORE.delete(imageKey(kind, picId(event)));
  }
  await dropBanner(env, "event:" + event.id);
}

export async function serveEventImage(request, env, isAdmin) {
  const none = new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  if (!env.ASSET_STORE || (request.method !== "GET" && request.method !== "HEAD")) return none;

  const url = new URL(request.url);
  const id = url.searchParams.get("id") || "";
  const kind = url.pathname.endsWith("/icon") ? "icon" : "banner";

  // fetched alongside the list, but not used until the check below has passed
  const [{ data }, obj] = await Promise.all([
    read(env),
    /^[0-9a-f-]{36}$/.test(id) ? env.ASSET_STORE.get(imageKey(kind, id)) : null,
  ]);
  const live = data.published.some((event) => picId(event) === id && event[kind]);
  if (
    !live &&
    !(data.pending.some((event) => picId(event) === id && event[kind]) && (await isAdmin()))
  )
    return none;

  if (!obj) return none;

  // a replaced picture keeps its address, so browsers always ask and usually get a 304
  const tag = obj.httpEtag;
  const had = request.headers.get("if-none-match") || "";
  if (live && had.split(",").some((t) => t.trim().replace(/^W\//, "") === tag))
    return new Response(null, {
      status: 304,
      headers: { etag: tag, "cache-control": "public, no-cache" },
    });

  const pic = sanitizeImage(new Uint8Array(await obj.arrayBuffer()));
  if (!pic) return none;
  return new Response(pic.bytes, {
    headers: {
      "content-type": pic.type,
      "cache-control": live ? "public, no-cache" : "private, no-store",
      etag: tag,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}

const clean = (s, n) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .slice(0, n);

const cleanTags = (v) =>
  [...new Set((Array.isArray(v) ? v : []).map((t) => clean(t, 100)).filter(Boolean))].slice(0, 20);

// { artist: moment } for each tagged artist, within 36 hours of the event
const setTimes = (times, tags, start) =>
  Object.fromEntries(
    tags
      .map((name) => [
        name,
        times && typeof times === "object" && Object.hasOwn(times, name)
          ? Number(times[name])
          : NaN,
      ])
      .filter(([, at]) => Math.abs(at - start) <= 36 * 3600000)
  );

const keepTimes = (item, times) => {
  if (times && Object.keys(times).length && item.type.includes("DJ set")) item.times = times;
  else delete item.times;
};

// the zone picked for an in-person event whose address doesn't give it away (IANA name)
const cleanZone = (v) => {
  if (typeof v !== "string" || !/^[A-Za-z][A-Za-z0-9_+\/-]{1,39}$/.test(v)) return "";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: v });
    return v;
  } catch (_) {
    return "";
  }
};

const keepZone = (item, v) => {
  const zone = item.type.includes("Real World") && item.place ? cleanZone(v) : "";
  if (zone) item.zone = zone;
  else delete item.zone;
};

// how many days a convention lasts, only kept when it's more than one
const keepDays = (item, v) => {
  const days = Number(v);
  if (item.type.includes("Convention") && Number.isInteger(days) && days > 1 && days <= MAX_DAYS)
    item.days = days;
  else delete item.days;
};

// nobody has to play at these
const needsLineup = (type) => !/Convention|Meetup/.test(type);

const badLink = (s) => s && !/^https?:\/\/\S+$/i.test(s);

// The fields that differ per tour date. "tbd" = only the day is known, "start" is noon on it.
const tourDate = (raw) => {
  raw = raw && typeof raw === "object" ? raw : {};
  const tags = cleanTags(raw.tags);
  const start = Number(raw.start);
  const place = clean(raw.place, 120);
  const zone = place && cleanZone(raw.zone);
  return {
    start,
    place,
    ...(zone ? { zone } : {}),
    link: clean(raw.link, 300),
    artists: clean(raw.artists, 200),
    tags,
    times: setTimes(raw.times, tags, start),
    ...(raw.tbd ? { tbd: true } : {}),
  };
};

// a tour is always in person, never a song release or virtual
const tourType = (v) =>
  eventTypes(String(v || "").replace(/Song release|Virtual Reality|Convention|Meetup/g, "") + ",Tour,Real World");
const bothPlaces = (t) => t.includes("Real World") && t.includes("Virtual Reality");

const plainType = (v) =>
  eventTypes(v)
    .split(", ")
    .filter((t) => t !== "Tour")
    .join(", ");

async function read(env) {
  const obj = await env.ASSET_STORE.get(KEY);
  if (!obj) return { data: { pending: [], published: [] }, etag: null };
  const raw = JSON.parse(await obj.text()); // unreadable file: fail rather than overwrite it
  return {
    data: {
      pending: (raw.pending || []).map(withNum),
      published: (raw.published || []).map(withNum),
    },
    etag: obj.etag,
  };
}

async function mutate(env, fn) {
  for (let tries = 0; tries < 6; tries++) {
    const { data, etag } = await read(env);
    const result = fn(data);
    if (result.error) return result;
    const put = await env.ASSET_STORE.put(KEY, JSON.stringify(data), {
      onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: "*" },
    });
    if (put) return result;
  }
  return { error: "Busy. Try again.", status: 503 };
}

export async function onEvents(request, env, isAdmin) {
  if (!env.ASSET_STORE) return json({ error: "Events aren't set up yet." }, 500);
  if (request.method === "GET") {
    const { data } = await read(env);
    return json({ events: data.published.map(({ contact, by, ...event }) => event) });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  if (!sameSite(request, env)) return json({ error: "Not allowed." }, 403);
  if (!/application\/json/i.test(request.headers.get("content-type") || ""))
    return json({ error: "Bad request." }, 415);
  if (Number(request.headers.get("content-length") || 0) > BODY_MAX)
    return json({ error: "Too long." }, 413);

  const flood = await tooManyTries(request, env, "event", isAdmin);
  if (flood) return json({ error: flood }, 429);

  const text = await request.text();
  if (text.length > BODY_MAX) return json({ error: "Too long." }, 413);

  let body;
  try {
    body = JSON.parse(text);
  } catch (_) {}
  if (!body) return json({ error: "Bad request." }, 400);
  if (body.website) return json({ ok: true }); // honeypot

  const dates = Array.isArray(body.dates)
    ? body.dates
        .slice(0, MAX_DATES + 1)
        .map(tourDate)
        .sort((x, y) => x.start - y.start)
    : null;

  if (dates && dates.length < 2) return json({ error: "A tour needs at least two dates." }, 400);
  if (dates && dates.length > MAX_DATES)
    return json({ error: "A tour can have up to " + MAX_DATES + " dates." }, 400);

  const event = {
    id: crypto.randomUUID(),
    title: clean(body.title, 100),
    type: dates ? tourType(body.type) : plainType(body.type),
    artists: clean(body.artists, 200),
    tags: cleanTags(body.tags),
    start: Number(body.start),
    place: clean(body.place, 120),
    link: clean(body.link, 300),
    details: clean(body.details, 1000),
    contact: clean(body.contact, 100),
  };

  if (bothPlaces(event.type)) return json({ error: "Pick In-Person or Virtual, not both." }, 400);
  if (dates)
    dates.forEach((stop) => keepTimes(Object.assign(stop, { type: event.type }), stop.times));
  else {
    keepTimes(event, setTimes(body.times, event.tags, event.start));
    keepZone(event, body.zone);
    keepDays(event, body.days);
  }

  if (body.tbd && !dates && event.type !== "Song release") event.tbd = true;

  // for a tour, "event" stands for the whole thing and is split into one event per date on save
  const stops = dates || [event];
  if (
    !event.title ||
    !event.type ||
    (needsLineup(event.type) && !stops.every((stop) => stop.artists || stop.tags.length)) ||
    !event.contact
  )
    return json(
      {
        error: needsLineup(event.type)
          ? "Name, type, DJ or artists, and contact are required."
          : "Name, type and contact are required.",
      },
      400
    );

  const now = Date.now();
  if (!stops.every((stop) => stop.start > now - 864e5 && stop.start < now + 2 * 366 * 864e5))
    return json({ error: "Pick an upcoming date within two years." }, 400);
  if (stops.some((stop) => badLink(stop.link)))
    return json({ error: "Links must start with http:// or https://" }, 400);

  // tagged names the index doesn't have yet are artist requests
  let wanted = [];
  try {
    const live = await liveRows(env, request.url);
    const blocked = await blockChecker(env);
    wanted = [...new Set(stops.flatMap((stop) => stop.tags))].filter(
      (t) => !live.has(t.toLowerCase())
    );
    const hit = wanted.map((t) => blocked(t)).find(Boolean);
    if (hit) return json({ error: blockMessage(hit) }, 403);
  } catch (err) {
    console.error("artist request check failed: " + (err && err.message));
  }

  if (wanted.length > 8)
    return json({ error: "Please request 8 new artists or fewer at a time." }, 400);

  // a song release is shown by its cover art (stored as the icon) instead of a banner
  const release = event.type === "Song release";
  if (release && !body.icon && !body.banner) return json({ error: "Cover art is required." }, 400);
  if (!release && !body.banner) return json({ error: "A banner image is required." }, 400);

  const banner = body.banner ? readImage(body.banner) : null;
  if (body.banner && !banner)
    return json({ error: "That banner can't be used. Pick a JPG, PNG or WebP image." }, 400);

  const icon = body.icon ? readImage(body.icon) : null;
  if (body.icon && !icon)
    return json({ error: "That icon can't be used. Pick a JPG, PNG or WebP image." }, 400);

  const user = body.mine === true ? await accountOf(request, env, isAdmin) : null;
  if (user && !user.adult) return json({ error: UNASKED }, 403);

  const limit = await tooManySends(request, env, "event", isAdmin);
  if (limit) return json({ error: limit }, 429);

  if (user) event.by = { id: user.id, name: user.name };

  for (const [kind, img] of [
    ["banner", banner],
    ["icon", icon],
  ]) {
    if (!img) continue;
    await env.ASSET_STORE.put(imageKey(kind, event.id), img.bytes, {
      httpMetadata: { contentType: img.type },
    });
    event[kind] = true;
  }

  const result = await mutate(env, (data) => {
    if (new Set(data.pending.map(picId)).size >= MAX_PENDING)
      return { error: "Too many requests waiting. Try again later.", status: 429 };
    const num = newNum(data);
    if (!dates) data.pending.push({ ...event, num });
    else {
      const { id, ...shared } = event;
      const first = data.pending.length;
      for (const stop of dates)
        data.pending.push({ ...shared, ...stop, id: crypto.randomUUID(), tour: id, tourNum: num });
      for (const stop of data.pending.slice(first)) stop.num = newNum(data);
    }

    return {};
  });

  if (result.error) await dropImages(env, event);
  if (!result.error) await queuePlaceholders(env, wanted, event.title);
  return result.error ? json({ error: result.error }, result.status) : json({ ok: true });
}

/* One approved event by its number, for link previews (embed.js). "v" changes with its banner. */
export async function eventPreview(env, num) {
  if (!env.ASSET_STORE) return null;

  const list = (await read(env)).data.published;
  const stop = list.find((item) => item.num === num);
  const event = stop || list.find((item) => item.tourNum === num);
  if (!event) return null;

  const obj = event.banner ? await env.ASSET_STORE.head(imageKey("banner", picId(event))) : null;
  const v = obj
    ? String(obj.etag || "1")
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 24)
    : "";

  const { contact, by, ...safe } = event; // private
  return { ...safe, ...(stop ? {} : { id: event.tour, num: event.tourNum }), pic: picId(event), v };
}

/* What the panel needs to draw the link card of every approved event */
export async function eventCards(env) {
  if (!env.ASSET_STORE) return [];
  return Promise.all(
    (await read(env)).data.published.map(async (event) => {
      const pics = [];
      for (const kind of ["icon", "banner"]) {
        const obj = event[kind] ? await env.ASSET_STORE.head(imageKey(kind, picId(event))) : null;
        if (obj)
          pics.push(
            "/api/events/" +
              kind +
              "?id=" +
              encodeURIComponent(picId(event)) +
              "&v=" +
              String(obj.etag || "1").replace(/[^A-Za-z0-9]/g, "")
          );
      }
      return {
        id: event.id,
        title: event.title,
        type: event.type,
        place: event.place,
        ...(event.zone ? { zone: event.zone } : {}),
        start: event.start,
        tbd: !!event.tbd,
        pics,
      };
    })
  );
}

export async function describeEvents(env) {
  return env.ASSET_STORE ? (await read(env)).data : { pending: [], published: [] };
}

// Creates (no id) or edits an event. Looser than the public form: past dates are fine and
// pictures are optional.
export async function saveEvent(env, body) {
  if (!env.ASSET_STORE) return { error: "Storage isn't set up.", status: 500 };

  const id = String(body.id || "");
  const fields = {
    title: clean(body.title, 100),
    type: plainType(body.type),
    artists: clean(body.artists, 200),
    tags: cleanTags(body.tags),
    start: Number(body.start),
    place: clean(body.place, 120),
    link: clean(body.link, 300),
    details: clean(body.details, 1000),
    contact: clean(body.contact, 100),
  };

  if (!fields.title || !fields.type || !(fields.start > 0 && fields.start < 4e12))
    return { error: "Name, type and date are required." };
  if (bothPlaces(fields.type)) return { error: "Pick In-Person or Virtual, not both." };
  if (fields.link && !/^https?:\/\/\S+$/i.test(fields.link))
    return { error: "Links must start with http:// or https://" };

  const pics = {};
  for (const kind of ["banner", "icon"]) {
    if (!body[kind]) continue;
    if (!(pics[kind] = readImage(body[kind])))
      return { error: "That " + kind + " can't be used. Pick a JPG, PNG or WebP image." };
  }

  if (id) {
    const { data } = await read(env);
    if (!data.pending.concat(data.published).some((event) => event.id === id))
      return { error: "That event is gone.", status: 404 };
  }

  const key = id || crypto.randomUUID();
  for (const kind in pics)
    await env.ASSET_STORE.put(imageKey(kind, key), pics[kind].bytes, {
      httpMetadata: { contentType: pics[kind].type },
    });
  let gone = [];
  const result = await mutate(env, (data) => {
    gone = [];
    const list = data.pending.some((event) => event.id === key) ? "pending" : "published";
    let item = data[list].find((event) => event.id === key);
    if (id && !item) return { error: "That event is gone.", status: 404 };
    if (item && item.tour) return { error: "That event is part of a tour. Edit the tour instead." };
    if (!item) data[list].push((item = { id: key, num: newNum(data) }));
    Object.assign(item, fields);
    keepTimes(item, setTimes(body.times, fields.tags, fields.start));
    keepZone(item, body.zone);
    keepDays(item, body.days);
    if (body.tbd && fields.type !== "Song release") item.tbd = true;
    else delete item.tbd;

    for (const kind of ["banner", "icon"]) {
      if (pics[kind]) item[kind] = true;
      else if (kind === "icon" && body.removeIcon) delete item.icon;
    }
    data.published.sort((x, y) => x.start - y.start);
    gone = data.published.splice(0, Math.max(0, data.published.length - MAX_PUBLISHED));
    return { ok: true, title: fields.title };
  });

  if (result.error) {
    if (!id) await dropImages(env, { id: key, banner: true, icon: true });
  } else {
    if (id && body.removeIcon && !pics.icon) await env.ASSET_STORE.delete(imageKey("icon", key));
    for (const event of gone) await dropImages(env, event);
  }

  return result;
}

// Creates (no tour) or edits a tour. The dates sent replace the ones it had.
export async function saveTour(env, body) {
  if (!env.ASSET_STORE) return { error: "Storage isn't set up.", status: 500 };

  const tour = String(body.tour || "");
  const fields = {
    title: clean(body.title, 100),
    type: tourType(body.type),
    details: clean(body.details, 1000),
    contact: clean(body.contact, 100),
  };

  const dates = (Array.isArray(body.dates) ? body.dates : [])
    .slice(0, MAX_DATES + 1)
    .map((raw) => ({
      ...tourDate(raw),
      id: String((raw && raw.id) || ""),
      cancelled: !!(raw && raw.cancelled),
    }));

  if (!fields.title || !dates.length || !dates.every((stop) => stop.start > 0 && stop.start < 4e12))
    return { error: "A name and a date and time for every stop are required." };
  if (dates.length > MAX_DATES) return { error: "A tour can have up to " + MAX_DATES + " dates." };
  if (dates.some((stop) => badLink(stop.link)))
    return { error: "Links must start with http:// or https://" };

  const pics = {};
  for (const kind of ["banner", "icon"]) {
    if (!body[kind]) continue;
    if (!(pics[kind] = readImage(body[kind])))
      return { error: "That " + kind + " can't be used. Pick a JPG, PNG or WebP image." };
  }

  if (tour) {
    const { data } = await read(env);
    if (!data.pending.concat(data.published).some((event) => event.tour === tour))
      return { error: "That tour is gone.", status: 404 };
  }

  const key = tour || crypto.randomUUID();
  for (const kind in pics)
    await env.ASSET_STORE.put(imageKey(kind, key), pics[kind].bytes, {
      httpMetadata: { contentType: pics[kind].type },
    });
  let gone = [];
  const result = await mutate(env, (data) => {
    gone = [];
    const list = data.pending.some((event) => event.tour === key) ? "pending" : "published";
    const old = data[list].filter((event) => event.tour === key);
    if (tour && !old.length) return { error: "That tour is gone.", status: 404 };

    const had = old[0] || {};
    const shared = { ...fields, tour: key, tourNum: had.tourNum || newNum(data) };
    if (had.by) shared.by = had.by;
    for (const kind of ["banner", "icon"])
      if (pics[kind] || (had[kind] && !(kind === "icon" && body.removeIcon))) shared[kind] = true;
    data[list] = data[list].filter((event) => event.tour !== key);
    const kept = new Set();
    for (const { id, cancelled, ...stop } of dates) {
      const was = old.find((event) => event.id === id && !kept.has(id));
      if (was) kept.add(id);

      const item = {
        id: was ? was.id : crypto.randomUUID(),
        num: was ? was.num : 0,
        ...shared,
        ...stop,
      };

      keepTimes(item, stop.times);
      if (cancelled) item.cancelled = true;
      data[list].push(item);
      if (!item.num) item.num = newNum(data);
    }

    gone = old.filter((event) => !kept.has(event.id));
    data.published.sort((x, y) => x.start - y.start);
    gone = gone.concat(
      data.published.splice(0, Math.max(0, data.published.length - MAX_PUBLISHED))
    );
    return { ok: true, title: fields.title };
  });

  if (result.error) {
    if (!tour) for (const kind in pics) await env.ASSET_STORE.delete(imageKey(kind, key));
  } else {
    if (tour && body.removeIcon && !pics.icon) await env.ASSET_STORE.delete(imageKey("icon", key));
    for (const event of gone) await dropImages(env, event);
  }

  return result;
}

/* ---- Linked to an account ---- */

const isOwn = (user, num) => (event) =>
  !!event.by && event.by.id === user.id && (event.num === num || event.tourNum === num);

/* The approved events of an account, a tour once: { num, title, nums } */
export async function eventsOf(env, id) {
  if (!env.ASSET_STORE) return [];
  const mine = new Map();
  for (const event of (await read(env)).data.published) {
    if (!event.by || event.by.id !== id) continue;
    const num = event.tourNum || event.num;
    if (!mine.has(num)) mine.set(num, { num, title: event.title, nums: [] });
    mine.get(num).nums.push(event.num);
  }
  return [...mine.values()];
}

/* The username that stands with someone's events */
export const renameOwner = (env, id, name) =>
  mutate(env, (data) => {
    const theirs = data.pending
      .concat(data.published)
      .filter((event) => event.by && event.by.id === id);
    for (const event of theirs) event.by.name = name;
    return theirs.length ? {} : { error: "none" }; // nothing to save
  });

/* A deleted account's events stay, without the link */
export const forgetOwner = (env, id) =>
  mutate(env, (data) => {
    for (const event of data.pending.concat(data.published))
      if (event.by && event.by.id === id) delete event.by;
    return {};
  });

export async function linkEvent(env, id, tour, name) {
  const user = name ? await userNamed(env, name) : null;
  if (name && !user) return { error: "There's no account with that name.", status: 404 };
  return mutate(env, (data) => {
    const items = data.pending
      .concat(data.published)
      .filter((event) => (tour ? event.tour === tour : event.id === id));
    if (!items.length) return { error: "That event is gone.", status: 404 };
    for (const event of items) {
      if (user) event.by = { id: user.id, name: user.name };
      else delete event.by;
    }
    return { ok: true, title: items[0].title };
  });
}

export async function onMyEvents(request, env, isAdmin) {
  if (!env.ASSET_STORE) return json({ error: "Not found" }, 404);
  const user = await accountOf(request, env, isAdmin);
  if (!user) return json({ error: "Please log in." }, 401);

  if (request.method !== "GET" && !user.adult) return json({ error: UNASKED }, 403);
  if (request.method === "GET") {
    const num = Number(new URL(request.url).searchParams.get("num"));
    const items = (await read(env)).data.published.filter(isOwn(user, num));
    if (!items.length) return json({ error: "You can't edit this event." }, 404);
    const [first, ...rest] = items.map(({ by, ...event }) => event);
    return json(first.tour ? { ...first, stops: [first, ...rest] } : first);
  }

  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!sameSite(request, env)) return json({ error: "Not allowed." }, 403);
  const flood = await tooManyTries(request, env, "event", isAdmin);
  if (flood) return json({ error: flood }, 429);
  const text = await request.text();
  if (text.length > BODY_MAX) return json({ error: "Too long." }, 413);
  let body = null;
  try {
    body = JSON.parse(text);
  } catch (_) {}
  if (!body || typeof body !== "object") return json({ error: "Bad request." }, 400);

  const items = (await read(env)).data.published.filter(isOwn(user, Number(body.num)));
  if (!items.length) return json({ error: "You can't edit this event." }, 404);
  const result = await saveOwn(request, env, items, body, isAdmin);
  if (result.error) return json({ error: result.error }, result.status || 400);
  await logChange(env, {
    kind: "submission",
    summary: "@" + user.name + " edited " + (items[0].tour ? "tour: " : "event: ") + result.title,
    from: "@" + user.name,
  });
  return json({ ok: true });
}

// The same rules as for a request, then saved like an edit in the panel
async function saveOwn(request, env, items, body, isAdmin) {
  const was = items[0];
  const type = was.tour ? tourType(body.type) : plainType(body.type);
  const stops = was.tour
    ? (Array.isArray(body.dates) ? body.dates : []).slice(0, MAX_DATES + 1).map(tourDate)
    : [{ ...tourDate(body), link: clean(body.link, 300) }];

  if (!clean(body.title, 100) || !type || !clean(body.contact, 100) || !stops.length)
    return { error: "Name, type and contact are required." };
  if (needsLineup(type) && !stops.every((stop) => stop.artists || stop.tags.length))
    return { error: "DJ or artists are required." };

  // a date that is over may stay, but not be picked
  const now = Date.now();
  const had = new Set(items.map((event) => event.start));
  const fine = (at) => had.has(at) || (at > now - 864e5 && at < now + 2 * 366 * 864e5);
  if (!stops.every((stop) => fine(stop.start)))
    return { error: "Pick an upcoming date within two years." };

  const release = type === "Song release";
  if (release && !(was.icon || was.banner || body.icon)) return { error: "Cover art is required." };
  if (!release && !(was.banner || body.banner)) return { error: "A banner image is required." };

  // new names the index doesn't have yet are artist requests
  const known = new Set(items.flatMap((event) => event.tags || []));
  const live = await liveRows(env, request.url);
  const wanted = [...new Set(stops.flatMap((stop) => stop.tags))].filter(
    (tag) => !known.has(tag) && !live.has(tag.toLowerCase())
  );
  const blocked = await blockChecker(env);
  const hit = wanted.map((tag) => blocked(tag)).find(Boolean);
  if (hit) return { error: blockMessage(hit), status: 403 };
  if (wanted.length > 8) return { error: "Please request 8 new artists or fewer at a time." };

  const limit = await tooManySends(request, env, "own", isAdmin);
  if (limit) return { error: limit, status: 429 };

  const cancelled = new Set(items.filter((event) => event.cancelled).map((event) => event.id));
  const save = { ...body, removeIcon: false };
  const result = was.tour
    ? await saveTour(env, {
        ...save,
        tour: was.tour,
        dates: body.dates.map((stop) => ({
          ...stop,
          cancelled: cancelled.has(String((stop && stop.id) || "")),
        })),
      })
    : await saveEvent(env, { ...save, id: was.id });
  if (!result.error) await queuePlaceholders(env, wanted, result.title);
  return result;
}

// one event by its id, or with a tour's id every date of it
export async function changeEvent(env, action, id, tour) {
  if (!env.ASSET_STORE) return { error: "Storage isn't set up.", status: 500 };
  let gone = [];
  const result = await mutate(env, (data) => {
    gone = [];
    const mine = (event) => (tour ? event.tour === tour : event.id === id);
    const from = data.pending.some(mine) ? "pending" : "published";
    const items = data[from].filter(mine);
    const item = items[0];
    if (!item || (action === "approve" && from !== "pending"))
      return { error: "Already handled.", status: 404 };
    data[from] = data[from].filter((event) => !mine(event));
    if (action === "approve") {
      const all = data.published.concat(items).sort((a, b) => a.start - b.start);
      gone = all.slice(0, -MAX_PUBLISHED);
      data.published = all.slice(-MAX_PUBLISHED);
    } else gone = items;

    return { ok: true, title: item.title };
  });

  if (!result.error) for (const event of gone) await dropImages(env, event);
  return result;
}
