// Playlist buttons on the Radio page (Radio menus tab). Each one opens a menu of platform links.
// R2 menus.json: { playlists: [{ label, note, links: { spotify, ytm, tidal } }], buttons: [ids] }
//   no list        one "Furry Radio" playlist using the platform buttons' links
//   an empty list  no playlists, the platform buttons stay plain links
// A link of "default" is the platform button's own link. Older files had one list per platform.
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
const pickButtons = (ids) => MENUS.map((menu) => menu.id).filter((id) => ids.includes(id));
const MAX_ITEMS = 12;
const MAX_LABEL = 60;
const MAX_NOTE = 90;
const MAX_URL = 600;

const oneLine = (v) =>
  String(v == null ? "" : v)
    .replace(/\s+/g, " ")
    .trim();

const link = (v) => (v === "default" ? v : cleanLink(v || ""));

// the old per-platform lists, turned into playlists
function regroup(raw) {
  if (!MENUS.some((menu) => Array.isArray(raw[menu.id]))) return null;
  const byName = new Map();
  const add = (label, note, id, url) => {
    const key = label.toLowerCase();
    if (!byName.has(key)) byName.set(key, { label, note: "", links: {} });
    const playlist = byName.get(key);
    playlist.note = playlist.note || note;
    playlist.links[id] = url;
  };

  for (const menu of MENUS) {
    if (Array.isArray(raw[menu.id]))
      for (const item of raw[menu.id])
        add(oneLine(item && item.label), oneLine(item && item.note), menu.id, item && item.url);
    else add("Furry Radio", "", menu.id, "default");
  }

  return [...byName.values()];
}

// Keeps only complete playlists, so a damaged file can never break the page.
function clean(raw) {
  const picked = raw && Array.isArray(raw.buttons) ? { buttons: pickButtons(raw.buttons) } : {};
  const list = raw && (Array.isArray(raw.playlists) ? raw.playlists : regroup(raw));
  if (!list) return picked;
  const playlists = list.map((playlist) => {
    const links = {};
    for (const menu of MENUS) {
      const url = link(playlist && playlist.links && playlist.links[menu.id]);
      if (url) links[menu.id] = url;
    }
    return {
      label: oneLine(playlist && playlist.label).slice(0, MAX_LABEL),
      note: oneLine(playlist && playlist.note).slice(0, MAX_NOTE),
      links,
    };
  });

  return {
    ...picked,
    playlists: playlists.filter((playlist) => playlist.label && Object.keys(playlist.links).length),
  };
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

// Hands the playlists to js/features/radio-menus.js as data-playlists.
// URL-encoded so quotes and ampersands survive the HTML attribute.
export function applyMenus(res, menus) {
  const out = new HTMLRewriter()
    .on(".rlinks", {
      element(el) {
        if (menus.buttons) el.setAttribute("data-buttons", menus.buttons.join(" "));
        if (menus.playlists)
          el.setAttribute("data-playlists", encodeURIComponent(JSON.stringify(menus.playlists)));
      },
    })
    .transform(res);

  const headers = new Headers(out.headers);
  headers.delete("etag"); // the static file's etag no longer describes this body
  headers.set("cache-control", "public, no-cache");
  return new Response(out.body, { status: out.status, statusText: out.statusText, headers });
}

/* ---- Admin API ---- */

export async function describeMenus(env) {
  const saved = await read(env);
  return {
    max: MAX_ITEMS,
    platforms: MENUS,
    saved: !!saved.playlists,
    playlists: saved.playlists || [],
    buttons: saved.buttons || DEFAULT_BUTTONS,
  };
}

// body: { playlists: [items] | null, buttons?: [platform ids] }, null = back to the default
export async function saveMenus(env, body, ctx) {
  const list = body && body.playlists;
  if (list !== null && !Array.isArray(list)) return { error: "Nothing to save.", status: 400 };

  const next = {};

  // a save that does not mention the buttons keeps the ones already chosen
  const buttons = Array.isArray(body.buttons) ? body.buttons : (await read(env)).buttons;
  if (buttons) next.buttons = pickButtons(buttons);

  let details = ["Back to the default"];
  if (list) {
    if (list.length > MAX_ITEMS)
      return { error: "You can have up to " + MAX_ITEMS + " playlists.", status: 400 };
    next.playlists = [];
    for (let i = 0; i < list.length; i++) {
      const where = "Playlist " + (i + 1);
      const label = oneLine(list[i] && list[i].label);
      const note = oneLine(list[i] && list[i].note);
      if (!label) return { error: where + " needs a name.", status: 400 };
      if (label.length > MAX_LABEL || note.length > MAX_NOTE)
        return { error: where + " is too long.", status: 400 };

      const links = {};
      for (const menu of MENUS) {
        const url = String((list[i].links && list[i].links[menu.id]) || "").trim();
        if (!url) continue;
        if (url.length > MAX_URL || !link(url))
          return {
            error:
              where +
              ": the " +
              menu.label +
              " link needs a full web address starting with https://",
            status: 400,
          };

        links[menu.id] = url;
      }

      if (!Object.keys(links).length)
        return { error: where + " needs at least one link.", status: 400 };
      next.playlists.push({ label, note, links });
    }

    details = next.playlists.length
      ? next.playlists.map((playlist) => playlist.label)
      : ["Playlists turned off"];
  }

  if (next.buttons)
    details.push(
      "Buttons: " +
        (MENUS.filter((menu) => next.buttons.includes(menu.id))
          .map((menu) => menu.label)
          .join(", ") || "none")
    );

  await env.ASSET_STORE.put(KEY, JSON.stringify(next), {
    httpMetadata: { contentType: "application/json" },
  });
  cache = { at: Date.now(), menus: next };
  await logChange(env, {
    kind: "menus",
    summary: "Edited the Radio page menus",
    details,
    from: (ctx && ctx.from) || "",
  });

  return { ok: true };
}
