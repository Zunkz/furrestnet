// Music events calendar (DJ sets and shows). Visitors request an event; it shows on /music/events once approved in the admin panel (Events tab).
//   GET  /api/events                 approved events
//   POST /api/events                 public request (JSON)
//   GET  /api/admin/events           { pending, published }
//   POST /api/admin/events/approve   { id }
//   POST /api/admin/events/remove    { id }  rejects a request or takes an event off the calendar
//   POST /api/admin/events/save      { id?, title, type, start, ... }  creates an event (straight onto the calendar) or edits one
//   GET  /api/events/banner?id=      an event's banner; until the event is approved, only the admin can see it
//   GET  /api/events/icon?id=        its icon, the same way
import { sanitizeImage } from "./sanitize.js";
import { liveRows } from "./artists.js";
import { blockChecker, blockMessage } from "./blocklist.js";
import { queuePlaceholders } from "./submissions.js";
import { dropBanner } from "./banners.js";
const KEY = "events.json";
const MAX_PENDING = 100, MAX_PUBLISHED = 500;
// an event can be several types at once, kept as "DJ set, Real World"
const TYPES = ["DJ set", "Show", "Song release", "Real World", "Virtual Reality"];
const eventTypes = (v) => {
  const picked = String(v || "").split(",").map((t) => t.trim());
  return TYPES.filter((t) => picked.includes(t)).join(", ");
};
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
// The number in an event's address (/music/events/<number>). Events saved before numbers existed get one worked out from their id, so it never changes.
const withNum = (e) => (e.num ? e : { ...e, num: 100000 + (parseInt(String(e.id).slice(0, 8), 16) || 0) % 900000 });
const newNum = (d) => {
  const used = new Set([...d.pending, ...d.published].map((x) => x.num));
  let n;
  do n = 100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000; while (used.has(n));
  return n;
};
// Banners: the request form shrinks the picture first, so anything bigger than this didn't come from it.
const BANNER_MAX = 1024 * 1024, BODY_MAX = 2000000;
const imageKey = (kind, id) => "event-" + kind + "s/" + id; // kind: "banner" or "icon"
function readImage(s) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(String(s));
  if (!m) return null;
  let bin;
  try { bin = atob(m[2]); } catch (_) { return null; }
  if (bin.length > BANNER_MAX) return null;
  // only the rebuilt picture is kept, and it has to be the type it claims
  const clean = sanitizeImage(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  return clean && clean.type === m[1] ? clean : null;
}

async function dropImages(env, e) {
  for (const kind of ["banner", "icon"]) if (e[kind]) await env.ASSET_STORE.delete(imageKey(kind, e.id));
  await dropBanner(env, "event:" + e.id);
}

export async function serveEventImage(request, env, isAdmin) {
  const none = new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  if (!env.ASSET_STORE || (request.method !== "GET" && request.method !== "HEAD")) return none;
  const url = new URL(request.url), id = url.searchParams.get("id") || "";
  const kind = url.pathname.endsWith("/icon") ? "icon" : "banner";
  // the picture is fetched alongside the list, but only used once the check below has passed
  const [{ data }, obj] = await Promise.all([read(env), /^[0-9a-f-]{36}$/.test(id) ? env.ASSET_STORE.get(imageKey(kind, id)) : null]);
  const live = data.published.some((e) => e.id === id && e[kind]);
  if (!live && !(data.pending.some((e) => e.id === id && e[kind]) && (await isAdmin()))) return none;
  if (!obj) return none;
  // a replaced picture keeps its address, so browsers ask every time and get a short 304 while it is unchanged
  const tag = obj.httpEtag, had = request.headers.get("if-none-match") || "";
  if (live && had.split(",").some((t) => t.trim().replace(/^W\//, "") === tag)) return new Response(null, { status: 304, headers: { etag: tag, "cache-control": "public, no-cache" } });
  const pic = sanitizeImage(new Uint8Array(await obj.arrayBuffer()));
  if (!pic) return none;
  return new Response(pic.bytes, { headers: {
    "content-type": pic.type,
    "cache-control": live ? "public, no-cache" : "private, no-store",
    etag: tag,
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
  } });
}

const clean = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, n);

async function read(env) {
  const obj = await env.ASSET_STORE.get(KEY);
  if (!obj) return { data: { pending: [], published: [] }, etag: null };
  const raw = JSON.parse(await obj.text()); // unreadable file: fail rather than overwrite it
  return { data: { pending: (raw.pending || []).map(withNum), published: (raw.published || []).map(withNum) }, etag: obj.etag };
}

async function mutate(env, fn) {
  for (let i = 0; i < 6; i++) {
    const { data, etag } = await read(env);
    const r = fn(data);
    if (r.error) return r;
    const put = await env.ASSET_STORE.put(KEY, JSON.stringify(data), { onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: "*" } });
    if (put) return r;
  }
  return { error: "Busy. Try again.", status: 503 };
}

export async function onEvents(request, env) {
  if (!env.ASSET_STORE) return json({ error: "Events aren't set up yet." }, 500);
  if (request.method === "GET") {
    const { data } = await read(env);
    return json({ events: data.published.map(({ contact, ...e }) => e) });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const origin = request.headers.get("origin");
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim());
  if (origin && origin !== new URL(request.url).origin && !allowed.includes(origin)) return json({ error: "Not allowed." }, 403);
  if (Number(request.headers.get("content-length") || 0) > BODY_MAX) return json({ error: "Too long." }, 413);
  const body = await request.text();
  if (body.length > BODY_MAX) return json({ error: "Too long." }, 413);
  let b;
  try { b = JSON.parse(body); } catch (_) {}
  if (!b) return json({ error: "Bad request." }, 400);
  if (b.website) return json({ ok: true }); // honeypot
  const e = {
    id: crypto.randomUUID(),
    title: clean(b.title, 100),
    type: eventTypes(b.type),
    artists: clean(b.artists, 200),
    tags: [...new Set((Array.isArray(b.tags) ? b.tags : []).map((t) => clean(t, 100)).filter(Boolean))].slice(0, 20),
    start: Number(b.start),
    place: clean(b.place, 120),
    link: clean(b.link, 300),
    details: clean(b.details, 1000),
    contact: clean(b.contact, 100),
  };
  if (!e.title || !e.type || !(e.artists || e.tags.length) || !e.contact) return json({ error: "Name, type, DJ or artists, and contact are required." }, 400);
  const now = Date.now();
  if (!(e.start > now - 864e5 && e.start < now + 2 * 366 * 864e5)) return json({ error: "Pick an upcoming date within two years." }, 400);
  if (e.link && !/^https?:\/\/\S+$/i.test(e.link)) return json({ error: "Links must start with http:// or https://" }, 400);
  // tagged names the index doesn't have yet are artist requests
  let wanted = [];
  try {
    const live = await liveRows(env, request.url), blocked = await blockChecker(env);
    wanted = e.tags.filter((t) => !live.has(t.toLowerCase()));
    const hit = wanted.map((t) => blocked(t)).find(Boolean);
    if (hit) return json({ error: blockMessage(hit) }, 403);
  } catch (err) {
    console.error("artist request check failed: " + (err && err.message));
  }
  if (wanted.length > 8) return json({ error: "Please request 8 new artists or fewer at a time." }, 400);
  // a song release is shown by its square cover art (stored as the icon), so it needs that instead of a banner
  const release = e.type === "Song release";
  if (release && !b.icon && !b.banner) return json({ error: "Cover art is required." }, 400);
  if (!release && !b.banner) return json({ error: "A banner image is required." }, 400);
  const banner = b.banner ? readImage(b.banner) : null;
  if (b.banner && !banner) return json({ error: "That banner can't be used. Pick a JPG, PNG or WebP image." }, 400);
  const icon = b.icon ? readImage(b.icon) : null;
  if (b.icon && !icon) return json({ error: "That icon can't be used. Pick a JPG, PNG or WebP image." }, 400);
  for (const [kind, img] of [["banner", banner], ["icon", icon]]) {
    if (!img) continue;
    await env.ASSET_STORE.put(imageKey(kind, e.id), img.bytes, { httpMetadata: { contentType: img.type } });
    e[kind] = true;
  }
  const r = await mutate(env, (d) => {
    if (d.pending.length >= MAX_PENDING) return { error: "Too many requests waiting. Try again later.", status: 429 };
    e.num = newNum(d);
    d.pending.push(e);
    return {};
  });
  if (r.error) await dropImages(env, e);
  if (!r.error) await queuePlaceholders(env, wanted, e.title);
  return r.error ? json({ error: r.error }, r.status) : json({ ok: true });
}

/* One approved event by the number in its address, for its link preview (embed.js). "v" changes when its banner is replaced. */
export async function eventPreview(env, num) {
  if (!env.ASSET_STORE) return null;
  const e = (await read(env)).data.published.find((x) => x.num === num);
  if (!e) return null;
  const o = e.banner ? await env.ASSET_STORE.head(imageKey("banner", e.id)) : null;
  const v = o ? String(o.etag || "1").replace(/[^A-Za-z0-9]/g, "").slice(0, 24) : "";
  const { contact, ...safe } = e; // the contact is private
  return { ...safe, v };
}

/* What the admin panel needs to draw the link card of every approved event. Each picture's address changes when the picture does. */
export async function eventCards(env) {
  if (!env.ASSET_STORE) return [];
  return Promise.all((await read(env)).data.published.map(async (e) => {
    const pics = [];
    for (const kind of ["icon", "banner"]) {
      const o = e[kind] ? await env.ASSET_STORE.head(imageKey(kind, e.id)) : null;
      if (o) pics.push("/api/events/" + kind + "?id=" + encodeURIComponent(e.id) + "&v=" + String(o.etag || "1").replace(/[^A-Za-z0-9]/g, ""));
    }
    return { id: e.id, title: e.title, type: e.type, place: e.place, start: e.start, pics };
  }));
}

export async function describeEvents(env) {
  return env.ASSET_STORE ? (await read(env)).data : { pending: [], published: [] };
}

// Create (no id) or edit an event from the admin panel. Looser than the public form: past dates are fine and pictures are optional.
export async function saveEvent(env, b) {
  if (!env.ASSET_STORE) return { error: "Storage isn't set up.", status: 500 };
  const id = String(b.id || "");
  const f = {
    title: clean(b.title, 100),
    type: eventTypes(b.type),
    artists: clean(b.artists, 200),
    tags: [...new Set((Array.isArray(b.tags) ? b.tags : []).map((t) => clean(t, 100)).filter(Boolean))].slice(0, 20),
    start: Number(b.start),
    place: clean(b.place, 120),
    link: clean(b.link, 300),
    details: clean(b.details, 1000),
    contact: clean(b.contact, 100),
  };
  if (!f.title || !f.type || !(f.start > 0 && f.start < 4e12)) return { error: "Name, type and date are required." };
  if (f.link && !/^https?:\/\/\S+$/i.test(f.link)) return { error: "Links must start with http:// or https://" };
  const pics = {};
  for (const kind of ["banner", "icon"]) {
    if (!b[kind]) continue;
    if (!(pics[kind] = readImage(b[kind]))) return { error: "That " + kind + " can't be used. Pick a JPG, PNG or WebP image." };
  }
  if (id) {
    const { data } = await read(env);
    if (!data.pending.concat(data.published).some((e) => e.id === id)) return { error: "That event is gone.", status: 404 };
  }
  const key = id || crypto.randomUUID();
  for (const kind in pics) await env.ASSET_STORE.put(imageKey(kind, key), pics[kind].bytes, { httpMetadata: { contentType: pics[kind].type } });
  let gone = [];
  const r = await mutate(env, (d) => {
    gone = [];
    const list = d.pending.some((e) => e.id === key) ? "pending" : "published";
    let item = d[list].find((e) => e.id === key);
    if (id && !item) return { error: "That event is gone.", status: 404 };
    if (!item) d[list].push((item = { id: key, num: newNum(d) }));
    Object.assign(item, f);
    for (const kind of ["banner", "icon"]) {
      if (pics[kind]) item[kind] = true;
      else if (kind === "icon" && b.removeIcon) delete item.icon;
    }
    d.published.sort((x, y) => x.start - y.start);
    gone = d.published.splice(0, Math.max(0, d.published.length - MAX_PUBLISHED));
    return { ok: true, title: f.title };
  });
  if (r.error) {
    if (!id) await dropImages(env, { id: key, banner: true, icon: true });
  } else {
    if (id && b.removeIcon && !pics.icon) await env.ASSET_STORE.delete(imageKey("icon", key));
    for (const e of gone) await dropImages(env, e);
  }
  return r;
}

export async function changeEvent(env, action, id) {
  if (!env.ASSET_STORE) return { error: "Storage isn't set up.", status: 500 };
  let gone = [];
  const r = await mutate(env, (d) => {
    gone = [];
    const from = d.pending.some((e) => e.id === id) ? "pending" : "published";
    const item = d[from].find((e) => e.id === id);
    if (!item || (action === "approve" && from !== "pending")) return { error: "Already handled.", status: 404 };
    d[from] = d[from].filter((e) => e.id !== id);
    if (action === "approve") {
      const all = d.published.concat(item).sort((a, b) => a.start - b.start);
      gone = all.slice(0, -MAX_PUBLISHED);
      d.published = all.slice(-MAX_PUBLISHED);
    } else gone = [item];
    return { ok: true, title: item.title };
  });
  if (!r.error) for (const e of gone) await dropImages(env, e);
  return r;
}
