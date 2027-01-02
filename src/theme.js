// Site themes (Theme tab). In R2, theme.json says which one is live and themes.json holds the
// custom themes and any colour edits to the built-in ones.
// The live theme is applied as pages are served: <html data-theme>, the accent colours, the logo
// and a <style> with the changed colours. An unedited Standard page is served untouched.
// The built-in colours are read from css/themes.css, the one place they are written down.
import { logChange } from "./history.js";

const KEY = "theme.json"; // R2 object: { "theme": "<id>", "at": "<ISO time>" }

// { "themes": { "<id>": { label, blurb, base, colors: { "<name>": "#rrggbb" }, images?, fireworks?, trees? } } }
const STORE_KEY = "themes.json";
export const DEFAULT_THEME = "inmark"; // when none has been picked in the Theme tab
const PLAIN = "standard"; // what the files look like without any changes
const MAX_CUSTOM = 30;

// Pictures a theme can replace. "path" is the file the pages use (the Furrest logo has none, it
// comes from js/data/logo.js). Replacements are kept in R2 at o/assets/theme/<name>.
export const SLOTS = [
  {
    id: "logo",
    label: "Furrest logo",
    where: "Top left of every page and the title on the Home page. A wide picture, about 1400x613.",
  },
  {
    id: "fluxer",
    label: "Fluxer",
    where: "Social button in the menu.",
    path: "assets/icons/social-fluxer.png",
  },
  {
    id: "bluesky",
    label: "Bluesky",
    where: "Social button in the menu.",
    path: "assets/icons/social-bluesky.png",
  },
  {
    id: "vrchat",
    label: "VRChat",
    where: "Social button in the menu.",
    path: "assets/icons/social-vrchat.png",
  },
  {
    id: "twitter",
    label: "Twitter / X",
    where: "Social button in the menu.",
    path: "assets/icons/social-twitter.png",
  },
  {
    id: "discord",
    label: "Discord",
    where: "Social button in the menu.",
    path: "assets/icons/social-discord.svg",
  },
  {
    id: "spotify",
    label: "Spotify",
    where: "Radio page Spotify button.",
    path: "assets/icons/logo-spotify.png",
  },
  {
    id: "ytmusic",
    label: "YouTube Music",
    where: "Radio page YouTube Music button.",
    path: "assets/icons/logo-ytmusic.png",
  },
  {
    id: "spotlight",
    label: "Artist spotlight picture",
    where: "Radio page.",
    path: "assets/icons/spotlight-avatar.webp",
  },
  {
    id: "applemusic",
    label: "Apple Music",
    where: "Radio page Apple Music button.",
    path: "assets/icons/logo-apple-music.png",
  },
  {
    id: "soundcloud",
    label: "SoundCloud",
    where: "Radio page SoundCloud button.",
    path: "assets/icons/logo-soundcloud.png",
  },
  {
    id: "tidal",
    label: "Tidal",
    where: "Radio page Tidal button.",
    path: "assets/icons/logo-tidal.png",
  },
];

const SLOT_IDS = new Set(SLOTS.map((x) => x.id));
export const IMAGE_KINDS = ["png", "jpg", "webp", "gif", "svg"];
export const IMAGE_MAX = 4 * 1024 * 1024;
const IMG_PATH = /^assets\/theme\/[a-z0-9-]+\.(png|jpg|webp|gif|svg)$/;
const ASSET_PREFIX = "o/"; // same prefix admin.js uses for swapped files

// A custom theme is built on one of these, which decides its snow, logo and first song.
const BUILTIN = {
  inmark: {
    label: "Inmark",
    blurb: "",
    logoScript: "logo-inmark.js",
    embedLogo: "assets/icons/embed-logo-inmark.png",
    extras: [],
    fireworks: true,
    trees: true,
  },
  standard: {
    label: "Standard",
    blurb: "The classic indigo and violet look.",
    logoScript: null, // null = the page's own js/data/logo.js
    // logo drawn on artist link banners (swappable in Images & fonts)
    embedLogo: "assets/icons/embed-logo.png",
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
const hex = (r, g, b) =>
  "#" + [r, g, b].map((n) => Number(n).toString(16).padStart(2, "0")).join("");
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(", ");

const oneLine = (v, max) =>
  String(v == null ? "" : v)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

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
    for (const m of block.matchAll(/--tc-([a-z0-9-]+):\s*(\d+),\s*(\d+),\s*(\d+)/g))
      out[m[1]] = hex(m[2], m[3], m[4]);
    return out;
  };

  const standard = read(":root");
  if (!standard.night) throw new Error("css/themes.css has no colours");
  palettes = {
    standard,
    snow: { ...standard, ...read('html[data-theme="snow"]') },
    wordmark: { ...standard, ...read('html[data-theme="wordmark"]') },
    inmark: { ...standard, ...read('html[data-theme="inmark"]') },
  };

  return palettes;
}

/* Throws if R2 can't be read, so a save never overwrites what it couldn't see */
async function readStore(env) {
  const obj = await env.ASSET_STORE.get(STORE_KEY);
  if (!obj) return {};
  const raw = JSON.parse(await obj.text());
  return raw && raw.themes && typeof raw.themes === "object" ? raw.themes : {};
}

const writeStore = (env, themes) =>
  env.ASSET_STORE.put(STORE_KEY, JSON.stringify({ themes }), {
    httpMetadata: { contentType: "application/json" },
  });

async function readCurrent(env) {
  const obj = await env.ASSET_STORE.get(KEY);
  const raw = obj ? JSON.parse(await obj.text()) : null;
  return raw && typeof raw.theme === "string" ? raw.theme : DEFAULT_THEME;
}

const exists = (themes, id) =>
  own(BUILTIN, id) || (own(themes, id) && own(BUILTIN, themes[id].base));

/* A theme with everything filled in. Unknown ids give the default theme. */
function resolve(themes, id) {
  if (!exists(themes, id)) id = DEFAULT_THEME;

  const saved = own(themes, id) ? themes[id] : {};
  const base = own(BUILTIN, id) ? id : saved.base;
  // a built-in theme can come with these on
  const extra = (name) =>
    typeof saved[name] === "boolean" ? saved[name] : own(BUILTIN, id) && BUILTIN[id][name] === true;
  const colors = {};
  for (const [name, value] of Object.entries(saved.colors || {}))
    if (/^[a-z0-9-]+$/.test(name) && HEX.test(value)) colors[name] = value.toLowerCase();
  const images = {};
  for (const [name, value] of Object.entries(saved.images || {}))
    if (SLOT_IDS.has(name) && typeof value === "string" && IMG_PATH.test(value))
      images[name] = value;
  return {
    id,
    base,
    images,
    fireworks: extra("fireworks"),
    trees: extra("trees"),
    builtin: own(BUILTIN, id),
    edited: own(BUILTIN, id) && own(themes, id),
    label: saved.label || BUILTIN[base].label,
    blurb: saved.blurb != null ? saved.blurb : BUILTIN[base].blurb,
    colors,
  };
}

let cache = { at: 0, theme: resolve({}, DEFAULT_THEME) };

/* The live theme, cached for 15 seconds per Worker instance */
export async function loadTheme(env, force) {
  await loadPalettes(env).catch(() => {}); // for the colours in the <meta> tags
  if (!env.ASSET_STORE) return resolve({}, DEFAULT_THEME);
  if (!force && cache.at && Date.now() - cache.at < 15000) return cache.theme;
  let theme = cache.theme; // R2 hiccup: keep what we had
  try {
    theme = resolve(...(await Promise.all([readStore(env), readCurrent(env)])));
  } catch (_) {}
  cache = { at: Date.now(), theme };
  return theme;
}

/* The colour around the page: the address bar, and the app on a phone while it opens */
export const barColor = (theme) =>
  theme.colors.night || (palettes && palettes[theme.base].night) || "#140F43";

/* False only for an unedited Standard */
export const changesPages = (theme) =>
  theme.base !== PLAIN ||
  theme.fireworks ||
  theme.trees ||
  Object.keys(theme.colors).length > 0 ||
  Object.keys(theme.images).length > 0;

// The light site theme (html[data-look="light"]) uses the theme's own colours, darkened until they
// can be read on a light page
const ON_LIGHT = {
  ...{ soft: 7, mute: 4.9, lav: 4.9, "lav-alt": 4.9, cyan: 4.6, ice: 6, hi: 4.9, hi2: 4.9 },
  ...{ "hi-alt": 4.9, c29: 7, edge: 3, "grad-start": 3.4, "grad-mid": 3.4, "grad-end": 3.4 },
};
const LIGHT = [245, 245, 247];

const bright = (c) => {
  const [r, g, b] = c.map((v) =>
    (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

function darken(color, wanted) {
  const from = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const grey = (Math.max(...from) + Math.min(...from)) / 2;
  let c = from;
  for (let k = 1; k > 0 && (bright(LIGHT) + 0.05) / (bright(c) + 0.05) < wanted; k -= 0.02)
    // darker, and a little stronger so that pastels keep their colour
    c = from.map((v) =>
      Math.round(Math.max(0, Math.min(255, (grey + (v - grey) * (1 + (1 - k) * 1.2)) * k)))
    );
  return c.join(", ");
}

const lightVars = (theme) => {
  const all = { ...(palettes && palettes[theme.base]), ...theme.colors };
  return Object.entries(ON_LIGHT)
    .filter(([name]) => all[name])
    .map(([name, wanted]) => "--tc-" + name + ":" + darken(all[name], wanted) + ";")
    .join("");
};

/* Puts the theme on an HTML page (from the static files). */
export function applyTheme(res, theme) {
  if (!changesPages(theme)) return res;

  const style = BUILTIN[theme.base];
  const { night, accent } = theme.colors;
  const set = (value) => ({
    element(el) {
      el.setAttribute("content", value);
    },
  });

  const rewriter = new HTMLRewriter();
  if (theme.base !== PLAIN)
    rewriter.on("html", {
      element(el) {
        el.setAttribute("data-theme", theme.base);
      },
    });

  // js/features/fireworks.js and css/main.css look for this
  if (theme.fireworks)
    rewriter.on("html", {
      element(el) {
        el.setAttribute("data-fireworks", "on");
      },
    });

  // the pine forest in css/main.css
  if (theme.trees)
    rewriter.on("html", {
      element(el) {
        el.setAttribute("data-trees", "on");
      },
    });

  // the browser address bar tint and the stripe on link-preview cards
  const themeColor = night || (palettes && palettes[theme.base].night);
  const embedColor = accent || (palettes && palettes[theme.base].accent);
  if (themeColor) rewriter.on('meta[name="theme-color"]', set(themeColor));
  if (embedColor) rewriter.on('meta[name="embed-color"]', set(embedColor));

  // last in <head>, so it wins over css/themes.css. Names and values were checked in resolve().
  const vars = Object.entries(theme.colors)
    .map(([name, value]) => "--tc-" + name + ":" + rgb(value) + ";")
    .join("");
  rewriter.on("head", {
    element(el) {
      if (vars)
        el.append('<style id="custom-theme">html:root{' + vars + "}</style>", { html: true });
      el.append(
        '<style id="light-theme">html:root[data-look="light"]{' + lightVars(theme) + "}</style>",
        { html: true }
      );
    },
  });

  if (style.logoScript) {
    rewriter.on("script[src]", {
      element(el) {
        // swap in the style's own logo file, keeping the ?v= stamp
        const src = el.getAttribute("src") || "";
        if (/^\/?js\/data\/logo\.js(\?|$)/.test(src))
          el.setAttribute("src", src.replace("logo.js", style.logoScript));
      },
    });
  }

  // pictures this theme replaces (names were checked in resolve())
  const icons = {};
  for (const slot of SLOTS) {
    const file = theme.images[slot.id];
    if (!file || !slot.path) continue;
    icons[slot.path] = "/" + file;
    rewriter.on('img[src*="' + slot.path + '"]', {
      element(el) {
        el.setAttribute("src", "/" + file);
      },
    });
  }

  if (Object.keys(icons).length)
    rewriter.on("head", {
      element(el) {
        el.append("<script>window.FURREST_ICONS=" + JSON.stringify(icons) + "</script>", {
          html: true,
        });
      },
    }); // for icons that scripts draw

  if (theme.images.logo) {
    rewriter.on("script[src]", {
      element(el) {
        // runs right after the logo script and replaces the picture it set
        if (/^\/?js\/data\/logo(-snow|-inmark)?\.js(\?|$)/.test(el.getAttribute("src") || ""))
          el.after(
            "<script>window.FURREST_LOGO=" + JSON.stringify("/" + theme.images.logo) + "</script>",
            { html: true }
          );
      },
    });
  }

  const out = rewriter.transform(res);
  const headers = new Headers(out.headers);
  headers.delete("etag"); // the static file's etag no longer describes this body
  headers.set("cache-control", "public, no-cache");
  return new Response(out.body, { status: out.status, statusText: out.statusText, headers });
}

/* ---- Admin API ---- */

export async function describeTheme(env) {
  const bases = await loadPalettes(env);
  const [saved, { id: current }] = await Promise.all([readStore(env), loadTheme(env, true)]);
  const ids = Object.keys(BUILTIN).concat(
    Object.keys(saved).filter((id) => !own(BUILTIN, id) && exists(saved, id))
  );
  return {
    current,
    bases,
    slots: SLOTS.map(({ id, label, where, path }) => ({ id, label, where, path: path || "" })),
    themes: ids.map((id) => {
      const theme = resolve(saved, id);
      const style = BUILTIN[theme.base];
      const colors = { ...bases[theme.base], ...theme.colors };
      return {
        id,
        label: theme.label,
        blurb: theme.blurb,
        base: theme.base,
        builtin: theme.builtin,
        edited: theme.edited,
        colors,
        images: theme.images,
        fireworks: theme.fireworks,
        trees: theme.trees,
        swatch: [colors.night, colors.surface, colors.accent, colors.accent2, colors.cyan],
        extras: style.extras.concat(theme.fireworks ? "Fireworks" : [], theme.trees ? "Trees" : []),
        embedLogo: style.embedLogo,
        banner: {
          bg: colors.night,
          accent: colors.accent,
          cyan: colors.cyan,
          soft: colors.soft,
          edge: colors.edge,
          panel: colors.panel,
        },
      };
    }),
  };
}

async function setLive(env, id) {
  await env.ASSET_STORE.put(KEY, JSON.stringify({ theme: id, at: new Date().toISOString() }), {
    httpMetadata: { contentType: "application/json" },
  });
}

const log = (env, ctx, summary, details) =>
  logChange(env, { kind: "theme", summary, details, from: (ctx && ctx.from) || "" });

/* Make a theme live. body: { theme: "<id>" }. ctx: { from } for the change log. */
export async function saveTheme(env, body, ctx) {
  await loadPalettes(env);
  const id = body && body.theme;
  const saved = await readStore(env);
  if (typeof id !== "string" || !exists(saved, id)) return { error: "Unknown theme.", status: 400 };

  const before = await loadTheme(env, true);
  await setLive(env, id);
  const after = await loadTheme(env, true);
  if (before.id !== after.id)
    await log(env, ctx, "Switched the site theme to " + after.label, ["Was: " + before.label]);
  return { ok: true };
}

/* Stores a theme picture (already checked by admin.js) -> { path: "assets/theme/fluxer-1a2b3c4d.png" } */
export async function putThemeImage(env, slot, buf, kind, mime, name) {
  if (!SLOT_IDS.has(slot)) return { error: "Unknown picture.", status: 400 };
  const path = "assets/theme/" + slot + "-" + crypto.randomUUID().slice(0, 8) + "." + kind;
  await env.ASSET_STORE.put(ASSET_PREFIX + path, buf, {
    httpMetadata: { contentType: mime },
    customMetadata: { type: mime, name: name || "" },
  });
  return { path };
}

/* Deletes pictures no theme uses any more. A copied theme can share them with the original. */
async function dropUnused(env, themes, before) {
  const used = new Set();
  for (const id of Object.keys(themes))
    for (const path of Object.values(resolve(themes, id).images)) used.add(path);
  for (const path of before)
    if (!used.has(path)) await env.ASSET_STORE.delete(ASSET_PREFIX + path).catch(() => {});
}

/* Creates, edits, deletes or resets a theme.
   body: { action: "save", id? (none = new), label, blurb, base, colors, images, fireworks, trees }
      or { action: "delete", id }   (for a built-in theme: only drops the edits made to it) */
export async function editTheme(env, body, ctx) {
  const bases = await loadPalettes(env);
  const themes = await readStore(env);
  const id = body && typeof body.id === "string" ? body.id : "";
  if (id && !exists(themes, id))
    return { error: "That theme no longer exists. Reload the Theme tab.", status: 404 };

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

  const kept = id && resolve(themes, id).label.toLowerCase() === label.toLowerCase();
  const taken =
    !kept &&
    Object.keys(BUILTIN)
      .concat(Object.keys(themes))
      .some(
        (name) =>
          name !== id &&
          exists(themes, name) &&
          resolve(themes, name).label.toLowerCase() === label.toLowerCase()
      );

  if (taken) return { error: "Another theme already has that name.", status: 400 };

  const colors = {};
  for (const [name, value] of Object.entries(body.colors || {})) {
    if (!own(bases[base], name) || typeof value !== "string" || !HEX.test(value))
      return { error: "Unknown colour or bad value: " + oneLine(name, 30), status: 400 };
    // only what differs is kept
    if (value.toLowerCase() !== bases[base][name]) colors[name] = value.toLowerCase();
  }

  if (!id && Object.keys(themes).filter((name) => !own(BUILTIN, name)).length >= MAX_CUSTOM)
    return {
      error: "That's the limit of " + MAX_CUSTOM + " custom themes. Delete one first.",
      status: 400,
    };

  const images = {};
  for (const [name, value] of Object.entries(body.images || {})) {
    if (!SLOT_IDS.has(name) || typeof value !== "string" || !IMG_PATH.test(value))
      return { error: "Bad picture: " + oneLine(name, 30), status: 400 };
    if (!(await env.ASSET_STORE.head(ASSET_PREFIX + value)))
      return { error: "A picture you uploaded is no longer there. Upload it again.", status: 400 };
    images[name] = value;
  }

  const oldImages = id ? Object.values(resolve(themes, id).images) : [];
  const newId = id || "c-" + crypto.randomUUID().slice(0, 8);
  themes[newId] = { label, blurb: oneLine(body.blurb, 120), base, colors };
  if (Object.keys(images).length) themes[newId].images = images;
  for (const name of ["fireworks", "trees"])
    if (builtin || body[name] === true) themes[newId][name] = body[name] === true;
  await writeStore(env, themes);
  await dropUnused(env, themes, oldImages);
  await loadTheme(env, true);
  await log(env, ctx, (id ? "Edited the theme " : "Created the theme ") + label);
  return { ok: true, id: newId };
}
