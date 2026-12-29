// Takedown requests: a visitor asks for an artist to be removed and has to say who and why.
//   POST /api/takedown                       public: form { username, reason, proof (image, optional) }
//   GET  /api/admin/takedowns                the queue
//   GET  /api/admin/takedowns/proof?id=...   the attached image (admin only)
//   POST /api/admin/takedowns/dismiss        { id }  drops it from the queue and deletes its image
// The queue is takedowns.json in R2, written conditionally on its etag like the submissions.
// Images go to takedown-proofs/<id>.<ext>: PNG, JPEG, WebP or GIF, checked by their first bytes.

import { sanitizeImage } from "./sanitize.js";

const KEY = "takedowns.json";
const PROOF_DIR = "takedown-proofs/";
const MAX_PENDING = 100;
const MAX_IMAGE = 4 * 1024 * 1024;
const MAX_BODY = MAX_IMAGE + 64 * 1024;
const ID_RE = /^\d{13}-[a-z0-9]{1,6}$/;
const EXT_TYPE = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

const clean = (s, n) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, n);

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const fail = (error, status) => json({ ok: false, error }, status);

async function readQueue(env) {
  const obj = await env.ASSET_STORE.get(KEY);
  if (!obj) return { items: [], etag: null };
  let raw;
  try {
    raw = JSON.parse(await obj.text());
  } catch (_) {
    throw new Error("takedowns.json is unreadable");
  }

  const items = (Array.isArray(raw.items) ? raw.items : []).filter(
    (item) => item && typeof item.id === "string" && ID_RE.test(item.id)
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
      put = queue.etag ? null : await env.ASSET_STORE.put(KEY, body, opts);
    }

    if (put) return { ok: true, out: result.out };
  }
  return { error: "The queue is busy. Try again in a moment.", status: 503 };
}

/* ---- Public: POST /api/takedown ---- */

export async function onTakedownPost({ request, env }) {
  if (!env.ASSET_STORE) return fail("Takedown requests aren't set up yet.", 500);

  const origin = request.headers.get("origin");
  if (origin) {
    const own = new URL(request.url).host;
    const extra = String(env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    let ok = false;
    try {
      const originHost = new URL(origin).host;
      ok = originHost === own || extra.includes(origin) || extra.includes(originHost);
    } catch (_) {}
    if (!ok) return fail("Not allowed.", 403);
  }

  if (!/multipart\/form-data/i.test(request.headers.get("content-type") || ""))
    return fail("Bad request.", 415);
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY)
    return fail("That image is too big (4 MB max).", 413);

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
    const pic = sanitizeImage(bytes); // strips metadata and anything tucked inside the file
    if (!pic) return fail("The proof has to be a PNG, JPG, WebP or GIF image.", 400);
    bytes = pic.bytes;
    ext = pic.ext;
  }

  const id = Date.now() + "-" + Math.random().toString(36).slice(2, 6).padEnd(4, "0");
  let proofKey = "";
  if (bytes) {
    proofKey = PROOF_DIR + id + "." + ext;
    await env.ASSET_STORE.put(proofKey, bytes, { httpMetadata: { contentType: EXT_TYPE[ext] } });
  }

  let full = false;
  const result = await mutateQueue(env, (items) => {
    if (items.length >= MAX_PENDING) {
      full = true;
      return {
        error: "Too many takedown requests are waiting right now. Please try again later.",
        status: 429,
      };
    }
    return {
      items: items.concat([{ id, at: Date.now(), username, reason, proof: proofKey }]),
      out: id,
    };
  });

  if (result.error) {
    if (proofKey) {
      try {
        await env.ASSET_STORE.delete(proofKey);
      } catch (_) {}
    }
    return fail(result.error, full ? 429 : result.status || 500);
  }

  return json({ ok: true });
}

export function onTakedownOther() {
  return new Response("Method not allowed", {
    status: 405,
    headers: { allow: "POST", "cache-control": "no-store" },
  });
}

/* ---- Admin ---- */

export async function describeTakedowns(env) {
  if (!env.ASSET_STORE) return { items: [] };
  const queue = await readQueue(env);
  return {
    items: queue.items.map((item) => ({
      id: item.id,
      at: item.at,
      username: item.username || "",
      reason: item.reason || "",
      proof: !!item.proof,
    })),
  };
}

export async function takedownProof(env, id) {
  if (!env.ASSET_STORE || !ID_RE.test(String(id)))
    return new Response("Not found", { status: 404 });

  const queue = await readQueue(env);
  const item = queue.items.find((s) => s.id === id);
  if (!item || !item.proof || !item.proof.startsWith(PROOF_DIR))
    return new Response("Not found", { status: 404 });

  const obj = await env.ASSET_STORE.get(item.proof);
  if (!obj) return new Response("Not found", { status: 404 });

  const type = EXT_TYPE[item.proof.split(".").pop()] || "application/octet-stream";
  return new Response(obj.body, {
    headers: {
      "content-type": type,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}

export async function dismissTakedown(env, id) {
  if (!env.ASSET_STORE) return { error: "Storage isn't set up.", status: 500 };
  if (!ID_RE.test(String(id))) return { error: "Bad request", status: 400 };

  let found = null;
  const result = await mutateQueue(env, (items) => {
    found = items.find((s) => s.id === id) || null;
    if (!found) return { error: "That request is already gone.", status: 404 };
    return { items: items.filter((s) => s.id !== id), out: found.username };
  });

  if (result.error) return result;
  if (found && found.proof && found.proof.startsWith(PROOF_DIR)) {
    try {
      await env.ASSET_STORE.delete(found.proof);
    } catch (_) {}
  }

  return { ok: true, username: found ? found.username : "" };
}
