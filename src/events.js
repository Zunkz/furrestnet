// Music events calendar (DJ sets and shows). Visitors request an event; it shows on /music/events once approved in the admin panel (Events tab).
//   GET  /api/events                 approved events
//   POST /api/events                 public request (JSON)
//   GET  /api/admin/events           { pending, published }
//   POST /api/admin/events/approve   { id }
//   POST /api/admin/events/remove    { id }  rejects a request or takes an event off the calendar
//   GET  /api/events/banner?id=      an event's banner; until the event is approved, only the admin can see it
//   GET  /api/events/icon?id=        its icon, the same way
const KEY = "events.json";
const MAX_PENDING = 100, MAX_PUBLISHED = 500;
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
  // the file has to start the way its type says
  const ok = m[1] === "image/jpeg" ? bin.startsWith("\xff\xd8\xff") : m[1] === "image/png" ? bin.startsWith("\x89PNG") : bin.startsWith("RIFF") && bin.slice(8, 12) === "WEBP";
  return ok ? { type: m[1], bytes: Uint8Array.from(bin, (c) => c.charCodeAt(0)) } : null;
}

async function dropImages(env, e) {
  for (const kind of ["banner", "icon"]) if (e[kind]) await env.ASSET_STORE.delete(imageKey(kind, e.id));
}

export async function serveEventImage(request, env, isAdmin) {
  const none = new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  if (!env.ASSET_STORE || (request.method !== "GET" && request.method !== "HEAD")) return none;
  const url = new URL(request.url), id = url.searchParams.get("id") || "";
  const kind = url.pathname.endsWith("/icon") ? "icon" : "banner";
  const { data } = await read(env);
  const live = data.published.some((e) => e.id === id && e[kind]);
  if (!live && !(data.pending.some((e) => e.id === id && e[kind]) && (await isAdmin()))) return none;
  const obj = await env.ASSET_STORE.get(imageKey(kind, id));
  if (!obj) return none;
  return new Response(obj.body, { headers: {
    "content-type": (obj.httpMetadata && obj.httpMetadata.contentType) || "application/octet-stream",
    "cache-control": live ? "public, max-age=300" : "private, no-store",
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
    type: ["DJ set", "Show"].includes(b.type) ? b.type : "",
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
  if (!b.banner) return json({ error: "A banner image is required." }, 400);
  const banner = readImage(b.banner);
  if (!banner) return json({ error: "That banner can't be used. Pick a JPG, PNG or WebP image." }, 400);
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
  return r.error ? json({ error: r.error }, r.status) : json({ ok: true });
}

export async function describeEvents(env) {
  return env.ASSET_STORE ? (await read(env)).data : { pending: [], published: [] };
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
