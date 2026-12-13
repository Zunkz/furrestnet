// Site themes. The theme chosen in the admin panel (Theme tab) is kept in R2 as one small JSON file, and the Worker applies it
// to every page as it is served: <html data-theme="..."> (which switches the colour variables in css/themes.css and turns the
// Snow animation on), the browser / link-preview accent colours, and the theme's own logo file.
// Standard is the default, and a Standard page is served exactly as it is in the static files (nothing is rewritten).
//
// To add a theme: add its colours to css/themes.css, add an entry to THEMES below, then see docs/themes.md.
import { logChange } from "./history.js";

const KEY = "theme.json"; // R2 object: { "theme": "snow", "at": "<ISO time>" }
export const DEFAULT_THEME = "standard";

export const THEMES = {
  standard: {
    label: "Standard",
    blurb: "The classic indigo and violet look.",
    themeColor: "#140F43", // browser address bar tint (<meta name="theme-color">)
    embedColor: "#7f1fea", // the stripe on link-preview cards (<meta name="embed-color">)
    logoScript: null, // null = the page's own js/data/logo.js
    embedLogo: "assets/icons/embed-logo.png", // logo drawn on artist link banners (swappable in Images & fonts)
    banner: { bg: "#140f43", accent: "#7f1fea", cyan: "#2bc8d7", soft: "#c6ccf5" }, // colours the artist link banners are drawn with
    swatch: ["#140f43", "#201b68", "#7f1fea", "#4f6bf0", "#2bc8d7"],
    extras: [],
  },
  snow: {
    label: "Snow",
    blurb: "Icy blue, with snow falling over every page.",
    themeColor: "#0A1235",
    embedColor: "#3f6cf2",
    logoScript: "logo-snow.js", // swapped in for js/data/logo.js
    embedLogo: "assets/icons/embed-logo-snow.png",
    banner: { bg: "#0a1235", accent: "#3f6cf2", cyan: "#4fd6ec", soft: "#c6dcf5" },
    swatch: ["#0a1235", "#13286a", "#3f6cf2", "#1f8fcf", "#4fd6ec"],
    extras: ["Falling snow", "Blue logo", "Different first song"],
  },
};

export const isTheme = (name) => typeof name === "string" && Object.prototype.hasOwnProperty.call(THEMES, name);

let cache = { at: 0, name: DEFAULT_THEME };

/* The theme in use. Cached for 15 seconds per Worker instance (a save updates the instance that handled it straight away). */
export async function loadTheme(env, force) {
  if (!env.ASSET_STORE) return DEFAULT_THEME;
  if (!force && cache.at && Date.now() - cache.at < 15000) return cache.name;
  let name = DEFAULT_THEME;
  try {
    const obj = await env.ASSET_STORE.get(KEY);
    if (obj) {
      const raw = JSON.parse(await obj.text());
      if (raw && isTheme(raw.theme)) name = raw.theme;
    }
  } catch (_) {
    name = cache.at ? cache.name : DEFAULT_THEME; // R2 hiccup: keep what we had
  }
  cache = { at: Date.now(), name };
  return name;
}

/* Puts the theme on an HTML page (from the static files). Standard needs nothing, so it is returned untouched. */
export function applyTheme(res, name) {
  const t = THEMES[name];
  if (!t || name === DEFAULT_THEME) return res;
  const rw = new HTMLRewriter()
    .on("html", { element(el) { el.setAttribute("data-theme", name); } })
    .on('meta[name="theme-color"]', { element(el) { el.setAttribute("content", t.themeColor); } })
    .on('meta[name="embed-color"]', { element(el) { el.setAttribute("content", t.embedColor); } })
    .on("script[src]", {
      element(el) {
        // the page loads js/data/logo.js; a theme with its own logo loads that file instead (same ?v= stamp)
        const src = el.getAttribute("src") || "";
        if (t.logoScript && /^js\/data\/logo\.js(\?|$)/.test(src)) el.setAttribute("src", src.replace("logo.js", t.logoScript));
      },
    });
  const out = rw.transform(res);
  const headers = new Headers(out.headers);
  headers.delete("etag"); // the static file's etag no longer describes this body
  headers.set("cache-control", "public, no-cache");
  return new Response(out.body, { status: out.status, statusText: out.statusText, headers });
}

/* ---------------- admin API helpers (called from admin.js once the request is authenticated) ---------------- */

export async function describeTheme(env) {
  const current = await loadTheme(env, true);
  return {
    current,
    themes: Object.keys(THEMES).map((id) => {
      const t = THEMES[id];
      return { id, label: t.label, blurb: t.blurb, swatch: t.swatch, extras: t.extras, embedLogo: t.embedLogo, banner: t.banner };
    }),
  };
}

/* body: { theme: "snow" }. ctx: { from } for the change log. */
export async function saveTheme(env, body, ctx) {
  const name = body && body.theme;
  if (!isTheme(name)) return { error: "Unknown theme.", status: 400 };
  const before = await loadTheme(env, true);
  await env.ASSET_STORE.put(KEY, JSON.stringify({ theme: name, at: new Date().toISOString() }), { httpMetadata: { contentType: "application/json" } });
  cache = { at: Date.now(), name };
  if (before !== name) await logChange(env, { kind: "theme", summary: "Switched the site theme to " + THEMES[name].label, details: ["Was: " + THEMES[before].label], from: (ctx && ctx.from) || "" });
  return { ok: true };
}
