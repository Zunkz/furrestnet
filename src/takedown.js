// Takedown requests: a visitor asks for an artist to be removed from the Music Index and has to say who and why.
// Proof of ownership (a screenshot or photo) can be attached.
//   POST /api/takedown                       public: multipart form { username, reason, proof (image, optional) }
//   GET  /api/admin/takedowns                the queue
//   GET  /api/admin/takedowns/proof?id=...   the attached image (admin only)
//   POST /api/admin/takedowns/dismiss        { id }  removes it from the queue and deletes its image
// The queue is one small file in R2 (takedowns.json), written conditionally on its etag like the artist submissions queue.
// Images are stored as takedown-proofs/<id>.<ext>. Only PNG, JPEG, WebP and GIF are accepted, checked by their first bytes.

const KEY = "takedowns.json";
const PROOF_DIR = "takedown-proofs/";
const MAX_PENDING = 100;
const MAX_IMAGE = 4 * 1024 * 1024;
const MAX_BODY = MAX_IMAGE + 64 * 1024;
const ID_RE = /^\d{13}-[a-z0-9]{1,6}$/;
const EXT_TYPE = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

const clean = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, n);
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const fail = (error, status) => json({ ok: false, error }, status);

function imageExt(b) {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  if (b.length > 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "gif";
  return "";
}

async function readQueue(env) {
  const obj = await env.ASSET_STORE.get(KEY);
  if (!obj) return { items: [], etag: null };
  let raw;
  try {
    raw = JSON.parse(await obj.text());
  } catch (_) {
    throw new Error("takedowns.json is unreadable");
  }
  const items = (Array.isArray(raw.items) ? raw.items : []).filter((s) => s && typeof s.id === "string" && ID_RE.test(s.id));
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
      put = q.etag ? null : await env.ASSET_STORE.put(KEY, body, opts);
    }
    if (put) return { ok: true, out: r.out };
  }
  return { error: "The queue is busy. Try again in a moment.", status: 503 };
}

/* ---------------- public: POST /api/takedown ---------------- */

export async function onTakedownPost({ request, env }) {
  if (!env.ASSET_STORE) return fail("Takedown requests aren't set up yet.", 500);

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
  if (!/multipart\/form-data/i.test(request.headers.get("content-type") || "")) return fail("Bad request.", 415);
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY) return fail("That image is too big (4 MB max).", 413);

  let form;
  try {
    form = await request.formData();
  } catch (_) {
    return fail("Bad request.", 400);
  }
  if (form.get("website")) return json({ ok: true }); // honeypot

  const username = clean(form.get("username"), 120).replace(/\s*\n\s*/g, " ");
  const reason = clean(form.get("reason"), 2000);
  if (!username) return fail("Please add a username.", 400);
  if (!reason) return fail("Please add a reason for the takedown.", 400);

  let bytes = null;
  let ext = "";
  const file = form.get("proof");
  if (file && typeof file === "object" && typeof file.arrayBuffer === "function" && file.size > 0) {
    if (file.size > MAX_IMAGE) return fail("That image is too big (4 MB max).", 413);
    bytes = new Uint8Array(await file.arrayBuffer());
    ext = imageExt(bytes);
    if (!ext) return fail("The proof has to be a PNG, JPG, WebP or GIF image.", 400);
  }

  const id = Date.now() + "-" + Math.random().toString(36).slice(2, 6).padEnd(4, "0");
  let proofKey = "";
  if (bytes) {
    proofKey = PROOF_DIR + id + "." + ext;
    await env.ASSET_STORE.put(proofKey, bytes, { httpMetadata: { contentType: EXT_TYPE[ext] } });
  }
  let full = false;
  const r = await mutateQueue(env, (items) => {
    if (items.length >= MAX_PENDING) { full = true; return { error: "Too many takedown requests are waiting right now. Please try again later.", status: 429 }; }
    return { items: items.concat([{ id, at: Date.now(), username, reason, proof: proofKey }]), out: id };
  });
  if (r.error) {
    if (proofKey) { try { await env.ASSET_STORE.delete(proofKey); } catch (_) {} }
    return fail(r.error, full ? 429 : r.status || 500);
  }
  return json({ ok: true });
}

export function onTakedownOther() {
  return new Response("Method not allowed", { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
}

/* ---------------- admin ---------------- */

export async function describeTakedowns(env) {
  if (!env.ASSET_STORE) return { items: [] };
  const q = await readQueue(env);
  return { items: q.items.map((s) => ({ id: s.id, at: s.at, username: s.username || "", reason: s.reason || "", proof: !!s.proof })) };
}

export async function takedownProof(env, id) {
  if (!env.ASSET_STORE || !ID_RE.test(String(id))) return new Response("Not found", { status: 404 });
  const q = await readQueue(env);
  const it = q.items.find((s) => s.id === id);
  if (!it || !it.proof || !it.proof.startsWith(PROOF_DIR)) return new Response("Not found", { status: 404 });
  const obj = await env.ASSET_STORE.get(it.proof);
  if (!obj) return new Response("Not found", { status: 404 });
  const type = EXT_TYPE[it.proof.split(".").pop()] || "application/octet-stream";
  return new Response(obj.body, { headers: { "content-type": type, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" } });
}

export async function dismissTakedown(env, id) {
  if (!env.ASSET_STORE) return { error: "Storage isn't set up.", status: 500 };
  if (!ID_RE.test(String(id))) return { error: "Bad request", status: 400 };
  let found = null;
  const r = await mutateQueue(env, (items) => {
    found = items.find((s) => s.id === id) || null;
    if (!found) return { error: "That request is already gone.", status: 404 };
    return { items: items.filter((s) => s.id !== id), out: found.username };
  });
  if (r.error) return r;
  if (found && found.proof && found.proof.startsWith(PROOF_DIR)) { try { await env.ASSET_STORE.delete(found.proof); } catch (_) {} }
  return { ok: true, username: found ? found.username : "" };
}
