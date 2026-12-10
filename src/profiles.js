// Artist profile data (picture + a couple of songs) for the Music Index profile pop-up.
// Stored in R2 as profiles.json: { "<lowercase artist name>": { sp, img, songs: [{ n, id, t }] } }.
//   GET /api/artist?name=...   public, used by the pop-up (one artist at a time)
//   /api/admin/profiles        list what is stored (GET) / save fetched profiles (PUT), used by the Artists tab
import { logChange } from "./history.js";

const KEY = "profiles.json";
const MAX = 6000;
const MAX_SONGS = 5; // the pop-up lists at most this many
const lc = (s) => String(s).toLowerCase();
const json = (obj, status = 200, headers = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", ...headers } });

let cache = { at: 0, map: null };
export async function loadProfiles(env, force) {
  if (!env.ASSET_STORE) return {};
  if (!force && cache.map && Date.now() - cache.at < 15000) return cache.map;
  let map = {};
  try {
    const obj = await env.ASSET_STORE.get(KEY);
    if (obj) {
      const raw = JSON.parse(await obj.text());
      if (raw && typeof raw === "object" && !Array.isArray(raw)) map = raw;
    }
  } catch (_) {
    map = cache.map || map;
  }
  cache = { at: Date.now(), map };
  return map;
}

/* GET /api/artist?name=... (public) */
export async function servePublicProfile(request, env) {
  const name = (new URL(request.url).searchParams.get("name") || "").trim().slice(0, 120);
  const p = name ? (await loadProfiles(env))[lc(name)] : null;
  return json(p ? { sp: p.sp || "", img: p.img || "", songs: p.songs || [] } : {}, 200, { "cache-control": "public, max-age=300" });
}

/* GET /api/admin/profile?name=... -> one artist's whole profile, for the song editor in the Artists tab */
export async function getProfile(env, name) {
  const p = (await loadProfiles(env, true))[lc(String(name).trim().slice(0, 120))];
  return p ? { sp: p.sp || "", img: p.img || "", songs: p.songs || [] } : {};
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
  const songs = [];
  for (const s of Array.isArray(p.songs) ? p.songs.slice(0, MAX_SONGS) : []) {
    const id = String((s && s.id) || "");
    const n = String((s && s.n) || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 150);
    if (/^[A-Za-z0-9]{22}$/.test(id) && n) songs.push({ n, id, t: s.t === "album" ? "album" : "track" });
  }
  // songs added by hand don't need a Spotify artist id; the picture is the only part tied to it
  if (!img && !songs.length) return null;
  return { sp, img, songs };
}

/* PUT /api/admin/profiles  body: { items: { "<name>": { sp, img, songs } }, remove?: ["<name>"], log?: <count>, logName?: "<name>" } */
export async function saveProfiles(env, body, from) {
  if (!body || typeof body !== "object") return { error: "Nothing to save.", status: 400 };
  const map = { ...(await loadProfiles(env, true)) };
  let n = 0;
  const kept = new Set();
  for (const [name, p] of Object.entries(body.items && typeof body.items === "object" ? body.items : {})) {
    const c = cleanProfile(String(name).trim(), p);
    if (c) { map[lc(String(name).trim())] = c; kept.add(lc(String(name).trim())); n++; }
  }
  // (a name saved in this same request is never removed by it, so a rename can't delete the new profile)
  for (const name of Array.isArray(body.remove) ? body.remove : []) if (!kept.has(lc(String(name).trim()))) delete map[lc(String(name).trim())];
  if (Object.keys(map).length > MAX) return { error: "That's too many profiles.", status: 400 };
  await env.ASSET_STORE.put(KEY, JSON.stringify(map), { httpMetadata: { contentType: "application/json" } });
  cache = { at: Date.now(), map };
  const one = typeof body.logName === "string" ? body.logName.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) : "";
  if (one) await logChange(env, { kind: "profiles", summary: "Edited the profile songs of " + one, from });
  else if (n && body.log) await logChange(env, { kind: "profiles", summary: "Fetched artist pictures and songs for " + body.log + (Number(body.log) === 1 ? " artist" : " artists"), from });
  return { ok: true, saved: n, count: Object.keys(map).length };
}
