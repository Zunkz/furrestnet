// Files tab of the admin panel: list the R2 bucket, preview / download a file, delete files.
// Data files (artists.json, text.json, ...) can be downloaded but never deleted here,
// and a picture that is still in use is refused with the name of what uses it.
import { logChange } from "./history.js";
import { GUARD } from "./guard.js";
import { ACCOUNTS } from "./accounts.js";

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

const MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  json: "application/json",
  mp3: "audio/mpeg",
};

const groupOf = (key) => (GROUPS.find((g) => key.startsWith(g[2])) || ["data"])[0];
// for the Usage tab, which counts the ones below too
const REST = [
  ["accounts/feed/", "Posts"],
  ["accounts/pics/", "Profile pictures"],
  ["accounts/", "Accounts"],
  ["guard/", "Try counters"],
];
export const groupName = (key) =>
  (GROUPS.find((g) => key.startsWith(g[2])) || [])[1] ||
  (REST.find((r) => key.startsWith(r[0])) || [])[1] ||
  "Site data";
// try counters and accounts, which have a tab of their own
const hidden = (key) => key.startsWith(GUARD) || key.startsWith(ACCOUNTS);
const deletable = (key) => !hidden(key) && groupOf(key) !== "data";
const lower = (s) => String(s).toLowerCase();

async function readText(env, key) {
  try {
    const obj = await env.ASSET_STORE.get(key);
    return obj ? await obj.text() : "";
  } catch (_) {
    return "";
  }
}

/* { "<r2 key>": "Artist name" | "Theme" | "Spotlight" } for every picture in use */
async function usage(env) {
  const inUse = {};
  const [saved, spot, ...theme] = await Promise.all(
    ["profiles.json", "spotlight.json", "themes.json", "theme.json"].map((k) => readText(env, k))
  );
  try {
    const profiles = JSON.parse(saved || "{}");
    for (const [name, profile] of Object.entries(profiles)) {
      const match =
        profile && profile.pic && /\/assets\/artists\/([a-z0-9]{8}\.\w+)$/.exec(profile.pic);
      if (match) inUse["o/assets/artists/" + match[1]] = name;
    }
  } catch (_) {}

  const themes = theme.join("");
  for (const match of themes.matchAll(/assets\/theme\/[\w.-]+/g)) inUse["o/" + match[0]] = "Theme";
  for (const match of spot.matchAll(/assets\/spotlight\/[\w.-]+/g))
    inUse["o/" + match[0]] = "Spotlight";
  return inUse;
}

/* GET /api/admin/files */
export async function listFiles(env) {
  const using = usage(env); // read alongside the list (never throws)
  const files = [];
  let cursor;
  let truncated = false;
  let pages = 0;
  do {
    const page = await env.ASSET_STORE.list({
      cursor,
      limit: 1000,
      include: ["httpMetadata", "customMetadata"],
    });

    for (const obj of page.objects) {
      if (hidden(obj.key)) continue;
      const meta = obj.customMetadata || {};
      files.push({
        key: obj.key,
        size: obj.size,
        at: obj.uploaded.toISOString(),
        group: groupOf(obj.key),
        del: deletable(obj.key),
        type: (obj.httpMetadata && obj.httpMetadata.contentType) || meta.type || "",
        name: meta.name || "",
      });
    }

    cursor = page.truncated ? page.cursor : undefined;
    if (cursor && ++pages >= MAX_PAGES) {
      truncated = true;
      break;
    }
  } while (cursor);

  const inUse = await using;
  for (const file of files) if (inUse[file.key]) file.use = inUse[file.key];
  return {
    files,
    truncated,
    groups: GROUPS.map((g) => ({ id: g[0], label: g[1] })).concat([
      { id: "data", label: "Site data" },
    ]),
  };
}

/* GET /api/admin/file?key=...&download=1 */
export async function serveFile(request, env) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key") || "";
  if (!key || key.length > 600) return new Response("Bad request", { status: 400 });
  if (hidden(key)) return new Response("Not found", { status: 404 });

  const obj = await env.ASSET_STORE.get(key);
  if (!obj) return new Response("Not found", { status: 404 });

  const ext = (/\.([a-z0-9]+)$/i.exec(key) || [])[1];
  const type =
    (obj.httpMetadata && obj.httpMetadata.contentType) ||
    MIME[lower(ext || "")] ||
    "application/octet-stream";
  const image = /^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(type);
  const download = url.searchParams.get("download") === "1" || !image;
  const base = key
    .split("/")
    .pop()
    .replace(/[^\w.-]/g, "_");
  const headers = {
    "content-type": type,
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "content-disposition": (download ? "attachment" : "inline") + '; filename="' + base + '"',
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  };

  return new Response(obj.body, { headers });
}

/* POST /api/admin/files/delete  { keys: [...] } -> { deleted, skipped: [{ key, why }] } */
export async function deleteFiles(env, body, from) {
  const keys = Array.isArray(body && body.keys)
    ? [...new Set(body.keys.map(String))].slice(0, 500)
    : [];
  if (!keys.length) return { error: "Nothing chosen.", status: 400 };

  const inUse = await usage(env);
  const removable = [];
  const skipped = [];
  for (const key of keys) {
    if (!deletable(key)) skipped.push({ key, why: "Site data can't be deleted here" });
    else if (inUse[key]) skipped.push({ key, why: "In use by " + inUse[key] });
    else removable.push(key);
  }

  for (let i = 0; i < removable.length; i += 100)
    await env.ASSET_STORE.delete(removable.slice(i, i + 100));
  if (removable.length)
    await logChange(env, {
      kind: "image",
      summary:
        "Deleted " +
        removable.length +
        (removable.length === 1 ? " file" : " files") +
        " from storage",
      details: removable.slice(0, 30),
      from,
    });

  return { ok: true, deleted: removable, skipped };
}
