// Artist profile data (picture + a couple of songs) for the Music Index profile pop-up.
// Stored in R2 as profiles.json: { "<lowercase artist name>": { sp, img, pic?, songs: [{ n, id, t } | { n, p, u }] } }.
//   img = the Spotify picture (tied to the artist's Spotify id); pic = a custom picture link set by hand (any https image), shown instead of img.
//   GET /api/artist?name=...   public, used by the pop-up (one artist at a time)
//   /api/admin/profiles        list what is stored (GET) / save fetched profiles (PUT), used by the Artists tab
import { logChange } from "./history.js";
import { playlistTracks } from "./lookup.js";

const KEY = "profiles.json";
const MAX = 6000;
const MAX_SONGS = 6; // the pop-up lists at most this many
const lc = (s) => String(s).toLowerCase();

/* Songs on the pop-up come from Spotify ({ n, id, t }, an id + "track", "album" or "playlist") or from any of these sites ({ n, p, u }, a plain https link). */
const SONG_HOSTS = [
  ["YouTube", /(^|\.)(youtube\.com|youtu\.be)$/i],
  ["Bandcamp", /(^|\.)bandcamp\.com$/i],
  ["SoundCloud", /(^|\.)soundcloud\.com$/i],
  ["Apple Music", /^music\.apple\.com$/i],
  ["Tidal", /(^|\.)tidal\.com$/i],
  ["Mixcloud", /(^|\.)mixcloud\.com$/i],
];
/* A YouTube watch / youtu.be / playlist / channel-id link -> the same thing on YouTube Music. Anything else (a @handle, say) comes back as it was. */
export function ytmLink(raw) {
  try {
    const u = new URL(raw), h = u.hostname.replace(/^(www|m)\./i, "").toLowerCase(), list = u.searchParams.get("list"), path = u.pathname;
    let id = "", m;
    if (h === "youtu.be") id = path.split("/")[1] || "";
    else if (h === "youtube.com") {
      if (path === "/watch") id = u.searchParams.get("v") || "";
      else if (path === "/playlist" && list) return "https://music.youtube.com/playlist?list=" + encodeURIComponent(list);
      else if ((m = path.match(/^\/(?:shorts|live)\/([\w-]{6,})/))) id = m[1];
      else if ((m = path.match(/^\/channel\/(UC[\w-]{10,})/))) return "https://music.youtube.com/channel/" + m[1];
    }
    return id ? "https://music.youtube.com/watch?v=" + encodeURIComponent(id) + (list ? "&list=" + encodeURIComponent(list) : "") : raw;
  } catch (_) {
    return raw;
  }
}
/* A song link from one of those sites -> { p: platform, u: link }, or null. */
export function songLink(raw) {
  const v = String(raw == null ? "" : raw).trim();
  if (!v || v.length > 300 || /[\s\u0000-\u001f\u007f]/.test(v)) return null;
  let u;
  try {
    u = new URL(v);
  } catch (_) {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  const hit = SONG_HOSTS.find((x) => x[1].test(u.hostname));
  if (!hit) return null;
  u.hash = "";
  return { p: hit[0], u: hit[0] === "YouTube" ? ytmLink(u.href) : u.href };
}
/* Uploaded artist pictures live in R2 at o/assets/artists/<id>.<ext> (served by admin.js like any swapped file); the profile's "pic" is the
   full https address of that file on this site, so every place that shows a custom picture treats it like any other link. */
export const PIC_KINDS = ["png", "jpg", "webp", "gif"];
export const PIC_MAX = 4 * 1024 * 1024;
const OWN_PIC = /^https:\/\/[^/\s]+\/assets\/artists\/([a-z0-9]{8}\.(?:png|jpg|webp|gif))$/;
export async function putArtistPicture(env, buf, kind, mime, name) {
  const path = "assets/artists/" + crypto.randomUUID().replace(/-/g, "").slice(0, 8) + "." + kind;
  await env.ASSET_STORE.put("o/" + path, buf, { httpMetadata: { contentType: mime }, customMetadata: { type: mime, name: name || "" } });
  return { path };
}
const json = (obj, status = 200, headers = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", ...headers } });

let cache = { at: 0, map: null, etag: "" };
export async function loadProfiles(env, force) {
  if (!env.ASSET_STORE) return {};
  if (!force && cache.map && Date.now() - cache.at < 15000) return cache.map;
  let map = {}, etag = "";
  try {
    // the file is big: when it hasn't changed since it was last read, R2 answers without it and the copy in memory stays
    const had = cache;
    const obj = await env.ASSET_STORE.get(KEY, had.etag ? { onlyIf: { etagDoesNotMatch: had.etag } } : undefined);
    if (obj && !obj.body) {
      map = had.map;
      etag = had.etag;
    } else if (obj) {
      const raw = JSON.parse(await obj.text());
      if (raw && typeof raw === "object" && !Array.isArray(raw)) map = raw;
      etag = obj.etag;
    }
  } catch (_) {
    map = cache.map || map;
  }
  cache = { at: Date.now(), map, etag };
  return map;
}

async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* GET /api/artist?name=... (public)
   Never served from a browser's or the CDN's cache without asking first: "no-cache" + an ETag means every visit checks with the
   Worker, which answers with a tiny 304 if nothing changed or the new songs / picture if the admin edited them. (It used to be
   "max-age=300", so anyone who had opened an artist in the last 5 minutes kept seeing the old songs and picture.) */
export async function servePublicProfile(request, env) {
  const name = (new URL(request.url).searchParams.get("name") || "").trim().slice(0, 120);
  const p = name ? (await loadProfiles(env))[lc(name)] : null;
  const body = JSON.stringify(p ? { sp: p.sp || "", img: p.img || "", pic: p.pic || "", songs: p.songs || [] } : {});
  const etag = '"' + (await sha(body)) + '"';
  const headers = { "content-type": "application/json", etag, "cache-control": "public, no-cache" };
  if ((request.headers.get("if-none-match") || "").replace(/^W\//, "") === etag) return new Response(null, { status: 304, headers });
  return new Response(body, { headers });
}

/* One artist's profile for the Worker's own use (link previews): cached like the public lookups. null if they have none. */
export async function peekProfile(env, name) {
  const p = (await loadProfiles(env))[lc(String(name).trim().slice(0, 120))];
  return p ? { sp: p.sp || "", img: p.img || "", pic: p.pic || "", songs: p.songs || [] } : null;
}

/* GET /api/admin/profile?name=... -> one artist's whole profile, for the song editor in the Artists tab */
export async function getProfile(env, name) {
  const p = (await loadProfiles(env, true))[lc(String(name).trim().slice(0, 120))];
  return p ? { sp: p.sp || "", img: p.img || "", pic: p.pic || "", songs: p.songs || [] } : {};
}

/* GET /api/admin/profiles -> which artists already have a profile (and the Spotify id it came from) */
export async function describeProfiles(env) {
  const map = await loadProfiles(env, true);
  const have = {};
  for (const k of Object.keys(map)) have[k] = map[k].sp || "";
  return { have, count: Object.keys(have).length };
}

function cleanProfile(name, p) {
  if (!name || name.length > 120 || !p || typeof p !== "object") return null;
  const sp = /^[A-Za-z0-9]{22}$/.test(String(p.sp || "")) ? String(p.sp) : "";
  let img = String(p.img || "");
  try {
    const u = new URL(img);
    if (u.protocol !== "https:" || !/(^|\.)scdn\.co$/i.test(u.hostname) || img.length > 300) img = "";
  } catch (_) {
    img = "";
  }
  // custom picture: any https image link, not tied to Spotify
  let pic = String(p.pic || "").trim();
  try {
    const u = new URL(pic);
    if (u.protocol !== "https:" || pic.length > 500 || /[\s\u0000-\u001f\u007f]/.test(pic)) pic = "";
  } catch (_) {
    pic = "";
  }
  const songs = [];
  for (const s of Array.isArray(p.songs) ? p.songs.slice(0, MAX_SONGS) : []) {
    const id = String((s && s.id) || "");
    const n = String((s && s.n) || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 150);
    if (!n) continue;
    if (/^[A-Za-z0-9]{22}$/.test(id)) songs.push({ n, id, t: (s.t === "album" || s.t === "playlist" ? s.t : "track") });
    else {
      const it = songLink(s && s.u);
      if (it) songs.push({ n, p: it.p, u: it.u });
    }
  }
  // songs added by hand don't need a Spotify artist id; the picture is the only part tied to it
  if (!img && !pic && !songs.length) return null;
  return pic ? { sp, img, pic, songs } : { sp, img, songs };
}

/* PUT /api/admin/profiles  body: { items: { "<name>": { sp, img, songs } }, remove?: ["<name>"], log?: <count>, logName?: "<name>" } */
export async function saveProfiles(env, body, from) {
  if (!body || typeof body !== "object") return { error: "Nothing to save.", status: 400 };
  const before = await loadProfiles(env, true);
  const map = { ...before };
  let n = 0;
  const kept = new Set();
  for (const [name, p] of Object.entries(body.items && typeof body.items === "object" ? body.items : {})) {
    // a save that doesn't mention "pic" (the bulk picture fetch) keeps the custom picture already set
    const key = lc(String(name).trim());
    const bulk = p && typeof p === "object" && !("pic" in p) && map[key];
    let q = bulk && map[key].pic ? { ...p, pic: map[key].pic } : p;
    // the same bulk fetch only brings Spotify songs: songs added from other sites stay, and the fetched ones fill the rest
    const other = bulk ? (Array.isArray(map[key].songs) ? map[key].songs : []).filter((s) => s && s.u) : [];
    if (other.length) q = { ...q, songs: (Array.isArray(p.songs) ? p.songs : []).slice(0, Math.max(0, MAX_SONGS - other.length)).concat(other) };
    const c = cleanProfile(String(name).trim(), q);
    if (c) { map[lc(String(name).trim())] = c; kept.add(lc(String(name).trim())); n++; }
  }
  // (a name saved in this same request is never removed by it, so a rename can't delete the new profile)
  for (const name of Array.isArray(body.remove) ? body.remove : []) if (!kept.has(lc(String(name).trim()))) delete map[lc(String(name).trim())];
  if (Object.keys(map).length > MAX) return { error: "That's too many profiles.", status: 400 };
  await env.ASSET_STORE.put(KEY, JSON.stringify(map), { httpMetadata: { contentType: "application/json" } });
  cache = { at: Date.now(), map };
  // an uploaded picture nobody uses any more (replaced or removed) is deleted from R2
  try {
    const used = new Set(Object.values(map).map((q) => q && q.pic).filter(Boolean));
    for (const q of Object.values(before)) {
      const m = q && q.pic && OWN_PIC.exec(q.pic);
      if (m && !used.has(q.pic)) await env.ASSET_STORE.delete("o/assets/artists/" + m[1]);
    }
  } catch (_) {}
  const one = typeof body.logName === "string" ? body.logName.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) : "";
  if (one) await logChange(env, { kind: "profiles", summary: "Edited the profile of " + one, from });
  else if (n && body.log) await logChange(env, { kind: "profiles", summary: "Fetched artist pictures and songs for " + body.log + (Number(body.log) === 1 ? " artist" : " artists"), from });
  return { ok: true, saved: n, count: Object.keys(map).length };
}

/* GET /api/playlist?id=...&type=album (public): the songs in a Spotify playlist or album that is on an artist's pop-up. Others are refused. */
export async function servePlaylist(request, env) {
  const q = new URL(request.url).searchParams, id = (q.get("id") || "").trim(), type = q.get("type") === "album" ? "album" : "playlist";
  const res = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": status === 200 ? "public, max-age=300" : "no-store" } });
  if (!/^[A-Za-z0-9]{22}$/.test(id)) return res({ error: "Bad request" }, 400);
  const map = await loadProfiles(env);
  const listed = Object.values(map).some((p) => p && Array.isArray(p.songs) && p.songs.some((s) => s && s.id === id && s.t === type));
  if (!listed) return res({ error: "Not found" }, 404);
  try {
    return res(await playlistTracks(env, id, type));
  } catch (e) {
    return res({ error: (e && e.message) || "Lookup failed" }, (e && e.status) || 502);
  }
}
