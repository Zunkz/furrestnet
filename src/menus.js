// Dropdown menus on the Radio page's Spotify, YouTube Music and Tidal buttons, edited in the admin panel (Radio menus tab).
// Saved in R2 as menus.json: { "spotify": [{ label, note, url }], "ytm": [...], "tidal": [...] }.
//   no key for a button  -> the page shows one "Open playlist" item that uses the button's own link
//   an empty list        -> no dropdown, the button is a plain link again
import { cleanLink } from "./text.js";
import { logChange } from "./history.js";

const KEY = "menus.json";
export const MENUS = [
  { id: "spotify", label: "Spotify" },
  { id: "ytm", label: "YouTube Music" },
  { id: "tidal", label: "Tidal" },
];
const MAX_ITEMS = 12;
const MAX_LABEL = 60;
const MAX_NOTE = 90;
const MAX_URL = 600;

const oneLine = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim();

// Keeps only known buttons and complete items, so a damaged file can never break the page.
function clean(raw) {
  const out = {};
  for (const m of MENUS) {
    if (!raw || !Array.isArray(raw[m.id])) continue;
    out[m.id] = raw[m.id]
      .map((i) => ({ label: oneLine(i && i.label).slice(0, MAX_LABEL), note: oneLine(i && i.note).slice(0, MAX_NOTE), url: cleanLink((i && i.url) || "") }))
      .filter((i) => i.label && i.url)
      .slice(0, MAX_ITEMS);
  }
  return out;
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

// Puts each saved list on its button as data-menu; js/features/radio-menus.js builds the dropdown from it.
// URL-encoded so quotes and ampersands in a label or link survive the trip through an HTML attribute.
export function applyMenus(res, menus) {
  const out = new HTMLRewriter()
    .on("a[data-menu-id]", {
      element(el) {
        const list = menus[el.getAttribute("data-menu-id")];
        if (list) el.setAttribute("data-menu", encodeURIComponent(JSON.stringify(list)));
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
  return {
    max: MAX_ITEMS,
    menus: MENUS.map((m) => ({ id: m.id, label: m.label, saved: !!saved[m.id], items: saved[m.id] || [] })),
  };
}

// body: { menus: { "<id>": [items] | null } } where null goes back to the default.
export async function saveMenus(env, body, ctx) {
  const input = body && typeof body.menus === "object" && body.menus;
  if (!input) return { error: "Nothing to save.", status: 400 };
  const next = await read(env); // throws if R2 can't be read, so a save never overwrites what it couldn't see
  const details = [];
  for (const [id, list] of Object.entries(input)) {
    const menu = MENUS.find((m) => m.id === id);
    if (!menu) return { error: "Unknown button.", status: 400 };
    if (list === null) {
      delete next[id];
      details.push(menu.label + ": back to the default");
      continue;
    }
    if (!Array.isArray(list)) return { error: "Bad request", status: 400 };
    if (list.length > MAX_ITEMS) return { error: menu.label + " can have up to " + MAX_ITEMS + " options.", status: 400 };
    const items = [];
    for (let n = 0; n < list.length; n++) {
      const where = menu.label + " option " + (n + 1);
      const label = oneLine(list[n] && list[n].label);
      const note = oneLine(list[n] && list[n].note);
      const url = String((list[n] && list[n].url) || "").trim();
      if (!label) return { error: where + " needs a name.", status: 400 };
      if (label.length > MAX_LABEL || note.length > MAX_NOTE || url.length > MAX_URL) return { error: where + " is too long.", status: 400 };
      if (!cleanLink(url)) return { error: where + " needs a full web address starting with https://", status: 400 };
      items.push({ label, note, url });
    }
    next[id] = items;
    details.push(menu.label + ": " + (items.length ? items.map((i) => i.label).join(", ") : "dropdown turned off"));
  }
  await env.ASSET_STORE.put(KEY, JSON.stringify(next), { httpMetadata: { contentType: "application/json" } });
  cache = { at: Date.now(), menus: next };
  await logChange(env, { kind: "menus", summary: "Edited the Radio page menus", details, from: (ctx && ctx.from) || "" });
  return { ok: true };
}
