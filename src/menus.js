// The playlist buttons on the Radio page, edited in the admin panel (Radio menus tab). Each playlist opens a menu of platform links.
// Saved in R2 as menus.json: { "playlists": [{ label, note, links: { spotify, ytm, tidal } }] }.
//   no file / no list  -> one "Furry Radio" playlist using the links from the three platform buttons
//   an empty list      -> no playlists, the platform buttons stay as plain links
// A link of "default" means that platform button's own link. Older files (one list per platform) are regrouped by playlist name.
import { cleanLink } from "./text.js";
import { logChange } from "./history.js";

const KEY = "menus.json";
export const MENUS = [
  { id: "spotify", label: "Spotify" },
  { id: "ytm", label: "YouTube Music" },
  { id: "tidal", label: "Tidal" },
  { id: "applemusic", label: "Apple Music" },
  { id: "soundcloud", label: "SoundCloud" },
];
// Which platform buttons show on the Radio page until the admin picks otherwise.
const DEFAULT_BUTTONS = ["spotify", "ytm", "tidal"];
// keeps known ids only, in the page's order
const pickButtons = (v) => MENUS.map((m) => m.id).filter((id) => v.includes(id));
const MAX_ITEMS = 12;
const MAX_LABEL = 60;
const MAX_NOTE = 90;
const MAX_URL = 600;

const oneLine = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim();
const link = (v) => (v === "default" ? v : cleanLink(v || ""));

// the old per-platform lists, turned into playlists
function regroup(raw) {
  if (!MENUS.some((m) => Array.isArray(raw[m.id]))) return null;
  const byName = new Map();
  const add = (label, note, id, url) => {
    const key = label.toLowerCase();
    if (!byName.has(key)) byName.set(key, { label, note: "", links: {} });
    const p = byName.get(key);
    p.note = p.note || note;
    p.links[id] = url;
  };
  for (const m of MENUS) {
    if (Array.isArray(raw[m.id])) for (const i of raw[m.id]) add(oneLine(i && i.label), oneLine(i && i.note), m.id, i && i.url);
    else add("Furry Radio", "", m.id, "default");
  }
  return [...byName.values()];
}

// Keeps only complete playlists, so a damaged file can never break the page.
function clean(raw) {
  const picked = raw && Array.isArray(raw.buttons) ? { buttons: pickButtons(raw.buttons) } : {};
  const list = raw && (Array.isArray(raw.playlists) ? raw.playlists : regroup(raw));
  if (!list) return picked;
  const playlists = list.map((p) => {
    const links = {};
    for (const m of MENUS) {
      const url = link(p && p.links && p.links[m.id]);
      if (url) links[m.id] = url;
    }
    return { label: oneLine(p && p.label).slice(0, MAX_LABEL), note: oneLine(p && p.note).slice(0, MAX_NOTE), links };
  });
  return { ...picked, playlists: playlists.filter((p) => p.label && Object.keys(p.links).length) };
}

async function read(env) {
  const obj = await env.ASSET_STORE.get(KEY);
  return obj ? clean(JSON.parse(await obj.text())) : {};
}

let cache = { at: 0, menus: null };
// Cached for 15 seconds per Worker instance, like the page text.
export async function loadMenus(env) {
  if (!env.ASSET_STORE) return {};
  if (cache.menus && Date.now() - cache.at < 15000) return cache.menus;
  let menus = cache.menus || {}; // R2 hiccup: keep what we had
  try {
    menus = await read(env);
  } catch (_) {}
  cache = { at: Date.now(), menus };
  return menus;
}

// Puts the saved playlists on the button row as data-playlists; js/features/radio-menus.js builds the buttons from it.
// URL-encoded so quotes and ampersands in a name or link survive the trip through an HTML attribute.
export function applyMenus(res, menus) {
  const out = new HTMLRewriter()
    .on(".rlinks", {
      element(el) {
        if (menus.buttons) el.setAttribute("data-buttons", menus.buttons.join(" "));
        if (menus.playlists) el.setAttribute("data-playlists", encodeURIComponent(JSON.stringify(menus.playlists)));
      },
    })
    .transform(res);
  const headers = new Headers(out.headers);
  headers.delete("etag"); // the static file's etag no longer describes this body
  headers.set("cache-control", "public, no-cache");
  return new Response(out.body, { status: out.status, statusText: out.statusText, headers });
}

/* ---------------- admin API helpers (called from admin.js once the request is authenticated) ---------------- */

export async function describeMenus(env) {
  const saved = await read(env);
  return { max: MAX_ITEMS, platforms: MENUS, saved: !!saved.playlists, playlists: saved.playlists || [], buttons: saved.buttons || DEFAULT_BUTTONS };
}

// body: { playlists: [items] | null, buttons?: [platform ids] } where null playlists goes back to the default.
export async function saveMenus(env, body, ctx) {
  const list = body && body.playlists;
  if (list !== null && !Array.isArray(list)) return { error: "Nothing to save.", status: 400 };
  const next = {};
  // a save that does not mention the buttons keeps the ones already chosen
  const buttons = Array.isArray(body.buttons) ? body.buttons : (await read(env)).buttons;
  if (buttons) next.buttons = pickButtons(buttons);
  let details = ["Back to the default"];
  if (list) {
    if (list.length > MAX_ITEMS) return { error: "You can have up to " + MAX_ITEMS + " playlists.", status: 400 };
    next.playlists = [];
    for (let n = 0; n < list.length; n++) {
      const where = "Playlist " + (n + 1);
      const label = oneLine(list[n] && list[n].label);
      const note = oneLine(list[n] && list[n].note);
      if (!label) return { error: where + " needs a name.", status: 400 };
      if (label.length > MAX_LABEL || note.length > MAX_NOTE) return { error: where + " is too long.", status: 400 };
      const links = {};
      for (const m of MENUS) {
        const url = String((list[n].links && list[n].links[m.id]) || "").trim();
        if (!url) continue;
        if (url.length > MAX_URL || !link(url)) return { error: where + ": the " + m.label + " link needs a full web address starting with https://", status: 400 };
        links[m.id] = url;
      }
      if (!Object.keys(links).length) return { error: where + " needs at least one link.", status: 400 };
      next.playlists.push({ label, note, links });
    }
    details = next.playlists.length ? next.playlists.map((p) => p.label) : ["Playlists turned off"];
  }
  if (next.buttons) details.push("Buttons: " + (MENUS.filter((m) => next.buttons.includes(m.id)).map((m) => m.label).join(", ") || "none"));
  await env.ASSET_STORE.put(KEY, JSON.stringify(next), { httpMetadata: { contentType: "application/json" } });
  cache = { at: Date.now(), menus: next };
  await logChange(env, { kind: "menus", summary: "Edited the Radio page menus", details, from: (ctx && ctx.from) || "" });
  return { ok: true };
}
