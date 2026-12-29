// Save history + change log for the admin panel.
//   Versions:    saving artists.json / text.json also keeps a copy at history/<kind>/<time>-<id>.
//                Only the newest KEEP stay. The History tab can put one back.
//   Change log:  changelog.json, one entry per change.
// Nothing in here may break a save, so errors are swallowed.

const KEEP = 10; // versions kept per file (artists, text)
const LOG_KEY = "changelog.json";
const LOG_MAX = 300; // entries kept in the change log
const KINDS = ["artists", "text"];
const prefix = (kind) => "history/" + kind + "/";

const clean = (s, n) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);

export const isKind = (k) => KINDS.includes(k);

function newId() {
  return String(Date.now()).padStart(13, "0") + "-" + Math.random().toString(36).slice(2, 6);
}

/* There is a single password, so "who" is only country + browser + system */
export function whoFrom(request) {
  try {
    const ua = request.headers.get("user-agent") || "";
    const browser = /Edg\//.test(ua)
      ? "Edge"
      : /OPR\/|Opera/.test(ua)
        ? "Opera"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Chrome\//.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : "";

    const os = /Windows/.test(ua)
      ? "Windows"
      : /Android/.test(ua)
        ? "Android"
        : /iPhone|iPad/.test(ua)
          ? "iOS"
          : /Mac OS X/.test(ua)
            ? "macOS"
            : /Linux/.test(ua)
              ? "Linux"
              : "";

    const country = (request.cf && request.cf.country) || request.headers.get("cf-ipcountry") || "";
    return clean(
      [country, [browser, os].filter(Boolean).join(" on ")].filter(Boolean).join(" · "),
      60
    );
  } catch (_) {
    return "";
  }
}

/* Cleans the summary + detail lines the panel sends along with a save. */
export function cleanNote(body, fallback) {
  const summary = clean(body && body.summary, 300) || fallback;
  const details = Array.isArray(body && body.details)
    ? body.details
        .map((d) => clean(d, 160))
        .filter(Boolean)
        .slice(0, 30)
    : [];
  return { summary, details };
}

/* ---- Versions ---- */

async function listRaw(env, kind) {
  const out = [];
  let cursor;
  do {
    const page = await env.ASSET_STORE.list({
      prefix: prefix(kind),
      cursor,
      include: ["customMetadata"],
    });
    out.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  out.sort((a, b) => (a.key < b.key ? -1 : 1));
  return out;
}

/* Keeps a copy of what was just saved. `prev` is what was live before: with no history yet it is
   kept first, so the very first save can be undone too. */
export async function recordVersion(env, kind, data, note, from, prev) {
  if (!env.ASSET_STORE || !isKind(kind)) return null;

  const body = JSON.stringify(data);
  let existing = await listRaw(env, kind);
  if (existing.length) {
    const last = await env.ASSET_STORE.get(existing[existing.length - 1].key);
    // saving the same thing again: nothing new to keep
    if (last && (await last.text()) === body) return null;
  } else if (prev !== undefined) {
    const baseId = String(Date.now() - 1).padStart(13, "0") + "-base";
    await env.ASSET_STORE.put(prefix(kind) + baseId, JSON.stringify(prev), {
      httpMetadata: { contentType: "application/json" },
      customMetadata: { s: "Before the first tracked change", f: "" },
    });
  }

  const id = newId();
  await env.ASSET_STORE.put(prefix(kind) + id, body, {
    httpMetadata: { contentType: "application/json" },
    customMetadata: { s: clean(note && note.summary, 200), f: clean(from, 60) },
  });
  existing = await listRaw(env, kind);
  const extra = existing.length - KEEP;
  if (extra > 0) await env.ASSET_STORE.delete(existing.slice(0, extra).map((o) => o.key));
  return id;
}

/* Newest first. */
export async function listVersions(env, kind) {
  const objs = await listRaw(env, kind);
  return objs
    .map((obj) => {
      const id = obj.key.slice(prefix(kind).length);
      const ms = Number(id.split("-")[0]);
      const meta = obj.customMetadata || {};
      return {
        id,
        at: new Date(ms).toISOString(),
        summary: meta.s || "Saved",
        from: meta.f || "",
        size: obj.size,
      };
    })
    .reverse();
}

export async function getVersion(env, kind, id) {
  if (!isKind(kind) || !/^\d{13}-[a-z0-9]{1,6}$/.test(String(id))) return null;
  const obj = await env.ASSET_STORE.get(prefix(kind) + id);
  if (!obj) return null;
  try {
    const meta = (await listVersions(env, kind)).find((v) => v.id === id);
    return {
      id,
      at: meta ? meta.at : null,
      summary: meta ? meta.summary : "",
      data: JSON.parse(await obj.text()),
    };
  } catch (_) {
    return null;
  }
}

/* ---- Change log ---- */

export async function readLog(env) {
  try {
    const obj = await env.ASSET_STORE.get(LOG_KEY);
    if (!obj) return [];
    const raw = JSON.parse(await obj.text());
    return Array.isArray(raw) ? raw.filter((e) => e && typeof e.at === "string") : [];
  } catch (_) {
    return [];
  }
}

/* entry: { kind, summary, details?, from?, version? } */
export async function logChange(env, entry) {
  if (!env.ASSET_STORE) return;
  try {
    const log = await readLog(env);
    const record = {
      at: new Date().toISOString(),
      kind: clean(entry.kind, 20),
      summary: clean(entry.summary, 300),
      from: clean(entry.from, 60),
    };

    if (Array.isArray(entry.details) && entry.details.length)
      record.details = entry.details
        .map((d) => clean(d, 160))
        .filter(Boolean)
        .slice(0, 30);

    if (entry.version) record.version = String(entry.version);
    log.push(record);
    await env.ASSET_STORE.put(LOG_KEY, JSON.stringify(log.slice(-LOG_MAX)), {
      httpMetadata: { contentType: "application/json" },
    });
  } catch (_) {}
}

/* Runs recordVersion + logChange together; never throws. */
export async function track(env, kind, data, note, from, prev, logKind) {
  let version = null;
  try {
    version = await recordVersion(env, kind, data, note, from, prev);
  } catch (_) {}
  await logChange(env, {
    kind: logKind || kind,
    summary: note.summary,
    details: note.details,
    from,
    version,
  });

  return version;
}
