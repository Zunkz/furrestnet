// Site themes. The admin panel (Theme tab) picks the live theme and can create, edit and delete themes. Both live in R2:
// theme.json says which one is live, themes.json holds the custom themes and any colour edits to the built-in ones.
// The Worker applies the live theme to every page as it is served: <html data-theme="..."> (the style the theme is built on),
// the browser / link-preview accent colours, the logo file, and a <style> with the colours that differ from that style.
// An unedited Standard page is served exactly as it is in the static files (nothing is rewritten).
//
// The colours of the two built-in themes are read from css/themes.css, so that file stays the one place they are written down.
import { logChange } from "./history.js";

const KEY = "theme.json"; // R2 object: { "theme": "<id>", "at": "<ISO time>" }
const STORE_KEY = "themes.json"; // R2 object: { "themes": { "<id>": { label, blurb, base, colors: { "<name>": "#rrggbb" }, fireworks?: true } } }
export const DEFAULT_THEME = "standard";
const MAX_CUSTOM = 30;

// Pictures a theme can replace. "path" is the file the pages use; the Furrest logo has none (it comes from js/data/logo.js).
// A replacement is uploaded from the theme editor and kept in R2 at o/assets/theme/<name> (so /assets/theme/<name> serves it, see admin.js).
export const SLOTS = [
  { id: "logo", label: "Furrest logo", where: "Top left of every page and the title on the Home page. A wide picture, about 1400x613." },
  { id: "fluxer", label: "Fluxer", where: "Home page social button.", path: "assets/icons/social-fluxer.png" },
  { id: "bluesky", label: "Bluesky", where: "Home page social button and the Follow artists button.", path: "assets/icons/social-bluesky.png" },
  { id: "vrchat", label: "VRChat", where: "Home page social button.", path: "assets/icons/social-vrchat.png" },
  { id: "twitter", label: "Twitter / X", where: "Home page social button.", path: "assets/icons/social-twitter.png" },
  { id: "discord", label: "Discord", where: "Home page social button.", path: "assets/icons/social-discord.svg" },
  { id: "spotify", label: "Spotify", where: "Radio page Spotify button.", path: "assets/icons/logo-spotify.png" },
  { id: "ytmusic", label: "YouTube Music", where: "Radio page YouTube Music button.", path: "assets/icons/logo-ytmusic.png" },
  { id: "spotlight", label: "Artist spotlight picture", where: "Radio page.", path: "assets/icons/spotlight-avatar.webp" },
  { id: "applemusic", label: "Apple Music", where: "Radio page Apple Music button.", path: "assets/icons/logo-apple-music.png" },
  { id: "soundcloud", label: "SoundCloud", where: "Radio page SoundCloud button.", path: "assets/icons/logo-soundcloud.png" },
  { id: "tidal", label: "Tidal", where: "Radio page Tidal button.", path: "assets/icons/logo-tidal.png" },
];
const SLOT_IDS = new Set(SLOTS.map((x) => x.id));
export const IMAGE_KINDS = ["png", "jpg", "webp", "gif", "svg"];
export const IMAGE_MAX = 4 * 1024 * 1024;
const IMG_PATH = /^assets\/theme\/[a-z0-9-]+\.(png|jpg|webp|gif|svg)$/;
const ASSET_PREFIX = "o/"; // same prefix admin.js uses for swapped files

// The built-in themes. A custom theme is built on one of them: that decides its snow, logo and first song.
const BUILTIN = {
  standard: {
    label: "Standard",
    blurb: "The classic indigo and violet look.",
    logoScript: null, // null = the page's own js/data/logo.js
    embedLogo: "assets/icons/embed-logo.png", // logo drawn on artist link banners (swappable in Images & fonts)
    extras: [],
  },
  wordmark: {
    label: "Wordmark",
    blurb: "Deep violet with the Furry Radio logo's pink-lavender to periwinkle gradient.",
    logoScript: null,
    embedLogo: "assets/icons/embed-logo.png",
    extras: [],
  },
  snow: {
    label: "Snow",
    blurb: "Icy blue, with snow falling over every page.",
    logoScript: "logo-snow.js", // swapped in for js/data/logo.js
    embedLogo: "assets/icons/embed-logo-snow.png",
    extras: ["Falling snow", "Blue logo", "Different first song"],
  },
};

const own = (o, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);
const HEX = /^#[0-9a-f]{6}$/i;
const hex = (r, g, b) => "#" + [r, g, b].map((n) => Number(n).toString(16).padStart(2, "0")).join("");
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(", ");
const oneLine = (v, max) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);

let palettes = null;

/* { standard: { night: "#140f43", ... }, snow: { ... } } from css/themes.css */
async function loadPalettes(env) {
  if (palettes) return palettes;
  const res = await env.ASSETS.fetch(new Request("https://assets.local/css/themes.css"));
  if (!res.ok) throw new Error("css/themes.css could not be read");
  const css = (await res.text()).replace(/\/\*[\s\S]*?\*\//g, "");
  const read = (selector) => {
    const at = css.indexOf(selector);
    const out = {};
    if (at < 0) return out;
    const block = css.slice(at, css.indexOf("}", at));
    for (const m of block.matchAll(/--tc-([a-z0-9-]+):\s*(\d+),\s*(\d+),\s*(\d+)/g)) out[m[1]] = hex(m[2], m[3], m[4]);
    return out;
  };
  const standard = read(":root");
  if (!standard.night) throw new Error("css/themes.css has no colours");
  palettes = { standard, snow: { ...standard, ...read('html[data-theme="snow"]') }, wordmark: { ...standard, ...read('html[data-theme="wordmark"]') } };
  return palettes;
}

/* The saved custom themes and edits. Throws if R2 can't be read, so a save never overwrites what it couldn't see. */
async function readStore(env) {
  const obj = await env.ASSET_STORE.get(STORE_KEY);
  if (!obj) return {};
  const raw = JSON.parse(await obj.text());
  return raw && raw.themes && typeof raw.themes === "object" ? raw.themes : {};
}

const writeStore = (env, themes) => env.ASSET_STORE.put(STORE_KEY, JSON.stringify({ themes }), { httpMetadata: { contentType: "application/json" } });

async function readCurrent(env) {
  const obj = await env.ASSET_STORE.get(KEY);
  const raw = obj ? JSON.parse(await obj.text()) : null;
  return raw && typeof raw.theme === "string" ? raw.theme : DEFAULT_THEME;
}

const exists = (themes, id) => own(BUILTIN, id) || (own(themes, id) && own(BUILTIN, themes[id].base));

/* A theme with everything filled in: its style (base), name and the colours it changes. */
function resolve(themes, id) {
  if (!exists(themes, id)) id = DEFAULT_THEME;
  const saved = own(themes, id) ? themes[id] : {};
  const base = own(BUILTIN, id) ? id : saved.base;
  const colors = {};
  for (const [k, v] of Object.entries(saved.colors || {})) if (/^[a-z0-9-]+$/.test(k) && HEX.test(v)) colors[k] = v.toLowerCase();
  const images = {};
  for (const [k, v] of Object.entries(saved.images || {})) if (SLOT_IDS.has(k) && typeof v === "string" && IMG_PATH.test(v)) images[k] = v;
  return {
    id,
    base,
    images,
    fireworks: saved.fireworks === true,
    builtin: own(BUILTIN, id),
    edited: own(BUILTIN, id) && own(themes, id),
    label: saved.label || BUILTIN[base].label,
    blurb: saved.blurb != null ? saved.blurb : BUILTIN[base].blurb,
    colors,
  };
}

let cache = { at: 0, theme: resolve({}, DEFAULT_THEME) };

/* The theme in use. Cached for 15 seconds per Worker instance (a save updates the instance that handled it straight away). */
export async function loadTheme(env, force) {
  if (!env.ASSET_STORE) return resolve({}, DEFAULT_THEME);
  if (!force && cache.at && Date.now() - cache.at < 15000) return cache.theme;
  let theme = cache.theme; // R2 hiccup: keep what we had
  try {
    theme = resolve(await readStore(env), await readCurrent(env));
  } catch (_) {}
  cache = { at: Date.now(), theme };
  return theme;
}

/* True when pages have to be changed for this theme (anything but an unedited Standard). */
export const changesPages = (t) => t.base !== DEFAULT_THEME || t.fireworks || Object.keys(t.colors).length > 0 || Object.keys(t.images).length > 0;

/* Puts the theme on an HTML page (from the static files). */
export function applyTheme(res, t) {
  if (!changesPages(t)) return res;
  const style = BUILTIN[t.base];
  const { night, accent } = t.colors;
  const set = (value) => ({ element(el) { el.setAttribute("content", value); } });
  const rw = new HTMLRewriter();
  if (t.base !== DEFAULT_THEME) rw.on("html", { element(el) { el.setAttribute("data-theme", t.base); } });
  // js/features/fireworks.js (and the radio page layering in css/main.css) look for this
  if (t.fireworks) rw.on("html", { element(el) { el.setAttribute("data-fireworks", "on"); } });
  // the browser address bar tint and the stripe on link-preview cards
  const themeColor = night || (palettes && palettes[t.base].night);
  const embedColor = accent || (palettes && palettes[t.base].accent);
  if (themeColor) rw.on('meta[name="theme-color"]', set(themeColor));
  if (embedColor) rw.on('meta[name="embed-color"]', set(embedColor));
  // appended last in <head>, so it wins over css/themes.css. Names and values are checked in resolve().
  const vars = Object.entries(t.colors).map(([k, v]) => "--tc-" + k + ":" + rgb(v) + ";").join("");
  if (vars) rw.on("head", { element(el) { el.append('<style id="custom-theme">html:root{' + vars + "}</style>", { html: true }); } });
  if (style.logoScript) {
    rw.on("script[src]", {
      element(el) {
        // the page loads js/data/logo.js; a style with its own logo loads that file instead (same ?v= stamp)
        const src = el.getAttribute("src") || "";
        if (/^js\/data\/logo\.js(\?|$)/.test(src)) el.setAttribute("src", src.replace("logo.js", style.logoScript));
      },
    });
  }
  // pictures this theme replaces (names were checked in resolve())
  const icons = {};
  for (const slot of SLOTS) {
    const file = t.images[slot.id];
    if (!file || !slot.path) continue;
    icons[slot.path] = "/" + file;
    rw.on('img[src*="' + slot.path + '"]', { element(el) { el.setAttribute("src", "/" + file); } });
  }
  if (Object.keys(icons).length) rw.on("head", { element(el) { el.append("<script>window.FURREST_ICONS=" + JSON.stringify(icons) + "</script>", { html: true }); } }); // for icons that scripts draw
  if (t.images.logo) {
    rw.on("script[src]", {
      element(el) {
        // runs right after the logo script and replaces the picture it set
        if (/^js\/data\/logo(-snow)?\.js(\?|$)/.test(el.getAttribute("src") || "")) el.after("<script>window.FURREST_LOGO=" + JSON.stringify("/" + t.images.logo) + "</script>", { html: true });
      },
    });
  }
  const out = rw.transform(res);
  const headers = new Headers(out.headers);
  headers.delete("etag"); // the static file's etag no longer describes this body
  headers.set("cache-control", "public, no-cache");
  return new Response(out.body, { status: out.status, statusText: out.statusText, headers });
}

/* ---------------- admin API helpers (called from admin.js once the request is authenticated) ---------------- */

export async function describeTheme(env) {
  const bases = await loadPalettes(env);
  const saved = await readStore(env);
  const current = (await loadTheme(env, true)).id;
  const ids = Object.keys(BUILTIN).concat(Object.keys(saved).filter((id) => !own(BUILTIN, id) && exists(saved, id)));
  return {
    current,
    bases,
    slots: SLOTS.map(({ id, label, where, path }) => ({ id, label, where, path: path || "" })),
    themes: ids.map((id) => {
      const t = resolve(saved, id);
      const style = BUILTIN[t.base];
      const c = { ...bases[t.base], ...t.colors };
      return {
        id, label: t.label, blurb: t.blurb, base: t.base, builtin: t.builtin, edited: t.edited, colors: c, images: t.images, fireworks: t.fireworks,
        swatch: [c.night, c.surface, c.accent, c.accent2, c.cyan],
        extras: t.fireworks ? style.extras.concat("Fireworks") : style.extras,
        embedLogo: style.embedLogo,
        banner: { bg: c.night, accent: c.accent, cyan: c.cyan, soft: c.soft, edge: c.edge, panel: c.panel },
      };
    }),
  };
}

async function setLive(env, id) {
  await env.ASSET_STORE.put(KEY, JSON.stringify({ theme: id, at: new Date().toISOString() }), { httpMetadata: { contentType: "application/json" } });
}

const log = (env, ctx, summary, details) => logChange(env, { kind: "theme", summary, details, from: (ctx && ctx.from) || "" });

/* Make a theme live. body: { theme: "<id>" }. ctx: { from } for the change log. */
export async function saveTheme(env, body, ctx) {
  await loadPalettes(env);
  const id = body && body.theme;
  const saved = await readStore(env);
  if (typeof id !== "string" || !exists(saved, id)) return { error: "Unknown theme.", status: 400 };
  const before = await loadTheme(env, true);
  await setLive(env, id);
  const after = await loadTheme(env, true);
  if (before.id !== after.id) await log(env, ctx, "Switched the site theme to " + after.label, ["Was: " + before.label]);
  return { ok: true };
}

/* Keeps an uploaded theme picture (already checked by admin.js) and returns its path, e.g. "assets/theme/fluxer-1a2b3c4d.png". */
export async function putThemeImage(env, slot, buf, kind, mime, name) {
  if (!SLOT_IDS.has(slot)) return { error: "Unknown picture.", status: 400 };
  const path = "assets/theme/" + slot + "-" + crypto.randomUUID().slice(0, 8) + "." + kind;
  await env.ASSET_STORE.put(ASSET_PREFIX + path, buf, { httpMetadata: { contentType: mime }, customMetadata: { type: mime, name: name || "" } });
  return { path };
}

/* Deletes pictures that no theme uses any more (a copied theme shares its pictures with the original until one is changed). */
async function dropUnused(env, themes, before) {
  const used = new Set();
  for (const id of Object.keys(themes)) for (const v of Object.values(resolve(themes, id).images)) used.add(v);
  for (const v of before) if (!used.has(v)) await env.ASSET_STORE.delete(ASSET_PREFIX + v).catch(() => {});
}

/* Create, edit, delete or reset a theme.
   body: { action: "save", id? (none = new), label, blurb, base, colors: { name: "#rrggbb" }, images: { slot: "assets/theme/..." }, fireworks: true|false } or { action: "delete", id }.
   Deleting a built-in theme's id only removes the edits made to it. */
export async function editTheme(env, body, ctx) {
  const bases = await loadPalettes(env);
  const themes = await readStore(env);
  const id = body && typeof body.id === "string" ? body.id : "";
  if (id && !exists(themes, id)) return { error: "That theme no longer exists. Reload the Theme tab.", status: 404 };
  const builtin = own(BUILTIN, id);

  if (body && body.action === "delete") {
    if (!id || !own(themes, id)) return { error: "Nothing to delete.", status: 400 };
    const gone = resolve(themes, id);
    // a live theme that is deleted falls back to the built-in style it was made from
    if (!builtin && (await readCurrent(env)) === id) await setLive(env, gone.base);
    delete themes[id];
    await writeStore(env, themes);
    await dropUnused(env, themes, Object.values(gone.images));
    await loadTheme(env, true);
    await log(env, ctx, (builtin ? "Reset the theme " : "Deleted the theme ") + gone.label);
    return { ok: true, id: builtin ? id : "" };
  }

  if (!body || body.action !== "save") return { error: "Bad request", status: 400 };
  const base = builtin ? id : body.base;
  if (!own(BUILTIN, base)) return { error: "Pick a style for the theme.", status: 400 };
  const label = oneLine(body.label, 30);
  if (!label) return { error: "Give the theme a name.", status: 400 };
  const taken = Object.keys(BUILTIN).concat(Object.keys(themes)).some((k) => k !== id && exists(themes, k) && resolve(themes, k).label.toLowerCase() === label.toLowerCase());
  if (taken) return { error: "Another theme already has that name.", status: 400 };
  const colors = {};
  for (const [k, v] of Object.entries(body.colors || {})) {
    if (!own(bases[base], k) || typeof v !== "string" || !HEX.test(v)) return { error: "Unknown colour or bad value: " + oneLine(k, 30), status: 400 };
    if (v.toLowerCase() !== bases[base][k]) colors[k] = v.toLowerCase(); // only what differs is kept
  }
  if (!id && Object.keys(themes).filter((k) => !own(BUILTIN, k)).length >= MAX_CUSTOM) return { error: "That's the limit of " + MAX_CUSTOM + " custom themes. Delete one first.", status: 400 };
  const images = {};
  for (const [k, v] of Object.entries(body.images || {})) {
    if (!SLOT_IDS.has(k) || typeof v !== "string" || !IMG_PATH.test(v)) return { error: "Bad picture: " + oneLine(k, 30), status: 400 };
    if (!(await env.ASSET_STORE.head(ASSET_PREFIX + v))) return { error: "A picture you uploaded is no longer there. Upload it again.", status: 400 };
    images[k] = v;
  }
  const oldImages = id ? Object.values(resolve(themes, id).images) : [];
  const newId = id || "c-" + crypto.randomUUID().slice(0, 8);
  themes[newId] = { label, blurb: oneLine(body.blurb, 120), base, colors };
  if (Object.keys(images).length) themes[newId].images = images;
  if (body.fireworks === true) themes[newId].fireworks = true;
  await writeStore(env, themes);
  await dropUnused(env, themes, oldImages);
  await loadTheme(env, true);
  await log(env, ctx, (id ? "Edited the theme " : "Created the theme ") + label);
  return { ok: true, id: newId };
}
