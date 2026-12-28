// File manager for the admin panel's Files tab: lists everything in the R2 bucket, serves a file for preview / download, deletes files.
// Settings and data files (artists.json, profiles.json, text.json, ...) are listed and can be downloaded, but never deleted from here.
// A picture that is still in use (an artist's custom picture, a theme picture, a spotlight picture) is refused with the name of what uses it.
import { logChange } from "./history.js";

const GROUPS = [
  ["pics", "Artist pictures", "o/assets/artists/"],
  ["theme", "Theme pictures", "o/assets/theme/"],
  ["spot", "Spotlight pictures", "o/assets/spotlight/"],
  ["swap", "Swapped site files", "o/"],
  ["banner", "Artist banners", "banners/"],
  ["hist", "Saved versions", "history/"],
  ["stats", "Analytics", "analytics/"],
];
const MAX_PAGES = 20; // 1000 files a page
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", json: "application/json", mp3: "audio/mpeg" };

const groupOf = (key) => (GROUPS.find((g) => key.startsWith(g[2])) || ["data"])[0];
const deletable = (key) => groupOf(key) !== "data";
const lc = (s) => String(s).toLowerCase();

async function readText(env, key) {
  try {
    const o = await env.ASSET_STORE.get(key);
    return o ? await o.text() : "";
  } catch (_) {
    return "";
  }
}

/* What still uses each uploaded picture: { "<r2 key>": "Artist name" | "Theme" | "Spotlight" } */
async function usage(env) {
  const use = {};
  const [saved, spot, ...theme] = await Promise.all(["profiles.json", "spotlight.json", "themes.json", "theme.json"].map((k) => readText(env, k)));
  try {
    const profiles = JSON.parse(saved || "{}");
    for (const [name, p] of Object.entries(profiles)) {
      const m = p && p.pic && /\/assets\/artists\/([a-z0-9]{8}\.\w+)$/.exec(p.pic);
      if (m) use["o/assets/artists/" + m[1]] = name;
    }
  } catch (_) {}
  const themes = theme.join("");
  for (const m of themes.matchAll(/assets\/theme\/[\w.-]+/g)) use["o/" + m[0]] = "Theme";
  for (const m of spot.matchAll(/assets\/spotlight\/[\w.-]+/g)) use["o/" + m[0]] = "Spotlight";
  return use;
}

/* GET /api/admin/files */
export async function listFiles(env) {
  const using = usage(env); // read alongside the list (never throws)
  const files = [];
  let cursor, truncated = false, pages = 0;
  do {
    const l = await env.ASSET_STORE.list({ cursor, limit: 1000, include: ["httpMetadata", "customMetadata"] });
    for (const o of l.objects) {
      const m = o.customMetadata || {};
      files.push({
        key: o.key, size: o.size, at: o.uploaded.toISOString(), group: groupOf(o.key), del: deletable(o.key),
        type: (o.httpMetadata && o.httpMetadata.contentType) || m.type || "", name: m.name || "",
      });
    }
    cursor = l.truncated ? l.cursor : undefined;
    if (cursor && ++pages >= MAX_PAGES) { truncated = true; break; }
  } while (cursor);
  const use = await using;
  for (const f of files) if (use[f.key]) f.use = use[f.key];
  return { files, truncated, groups: GROUPS.map((g) => ({ id: g[0], label: g[1] })).concat([{ id: "data", label: "Site data" }]) };
}

/* GET /api/admin/file?key=...&download=1 */
export async function serveFile(request, env) {
  const u = new URL(request.url);
  const key = u.searchParams.get("key") || "";
  if (!key || key.length > 600) return new Response("Bad request", { status: 400 });
  const o = await env.ASSET_STORE.get(key);
  if (!o) return new Response("Not found", { status: 404 });
  const ext = (/\.([a-z0-9]+)$/i.exec(key) || [])[1];
  const type = (o.httpMetadata && o.httpMetadata.contentType) || MIME[lc(ext || "")] || "application/octet-stream";
  const image = /^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(type);
  const dl = u.searchParams.get("download") === "1" || !image;
  const base = key.split("/").pop().replace(/[^\w.-]/g, "_");
  const headers = {
    "content-type": type, "cache-control": "private, no-store", "x-content-type-options": "nosniff",
    "content-disposition": (dl ? "attachment" : "inline") + '; filename="' + base + '"',
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  };
  return new Response(o.body, { headers });
}

/* POST /api/admin/files/delete  body: { keys: [...] }  -> { deleted, skipped: [{ key, why }] } */
export async function deleteFiles(env, body, from) {
  const keys = Array.isArray(body && body.keys) ? [...new Set(body.keys.map(String))].slice(0, 500) : [];
  if (!keys.length) return { error: "Nothing chosen.", status: 400 };
  const use = await usage(env);
  const ok = [], skipped = [];
  for (const key of keys) {
    if (!deletable(key)) skipped.push({ key, why: "Site data can't be deleted here" });
    else if (use[key]) skipped.push({ key, why: "In use by " + use[key] });
    else ok.push(key);
  }
  for (let i = 0; i < ok.length; i += 100) await env.ASSET_STORE.delete(ok.slice(i, i + 100));
  if (ok.length) await logChange(env, { kind: "image", summary: "Deleted " + ok.length + (ok.length === 1 ? " file" : " files") + " from storage", details: ok.slice(0, 30), from });
  return { ok: true, deleted: ok, skipped };
}
