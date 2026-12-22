// Music events calendar (DJ sets and shows). Visitors request an event; it shows on /music/events once approved in the admin panel (Events tab).
//   GET  /api/events                 approved events
//   POST /api/events                 public request (JSON)
//   GET  /api/admin/events           { pending, published }
//   POST /api/admin/events/approve   { id }
//   POST /api/admin/events/remove    { id }  rejects a request or takes an event off the calendar
const KEY = "events.json";
const MAX_PENDING = 100, MAX_PUBLISHED = 500;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const clean = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, n);

async function read(env) {
  const obj = await env.ASSET_STORE.get(KEY);
  if (!obj) return { data: { pending: [], published: [] }, etag: null };
  const raw = JSON.parse(await obj.text()); // unreadable file: fail rather than overwrite it
  return { data: { pending: raw.pending || [], published: raw.published || [] }, etag: obj.etag };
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
  if (Number(request.headers.get("content-length") || 0) > 8192) return json({ error: "Too long." }, 413);
  let b;
  try { b = await request.json(); } catch (_) {}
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
  const r = await mutate(env, (d) => {
    if (d.pending.length >= MAX_PENDING) return { error: "Too many requests waiting. Try again later.", status: 429 };
    d.pending.push(e);
    return {};
  });
  return r.error ? json({ error: r.error }, r.status) : json({ ok: true });
}

export async function describeEvents(env) {
  return env.ASSET_STORE ? (await read(env)).data : { pending: [], published: [] };
}

export function changeEvent(env, action, id) {
  if (!env.ASSET_STORE) return { error: "Storage isn't set up.", status: 500 };
  return mutate(env, (d) => {
    const from = d.pending.some((e) => e.id === id) ? "pending" : "published";
    const item = d[from].find((e) => e.id === id);
    if (!item || (action === "approve" && from !== "pending")) return { error: "Already handled.", status: 404 };
    d[from] = d[from].filter((e) => e.id !== id);
    if (action === "approve") d.published = d.published.concat(item).sort((a, b) => a.start - b.start).slice(-MAX_PUBLISHED);
    return { ok: true, title: item.title };
  });
}
