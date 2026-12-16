import { logChange } from "./history.js";

const KEY = "theme.json";

const STORE_KEY = "themes.json";

export const DEFAULT_THEME = "standard";

const MAX_CUSTOM = 30;

export const SLOTS = [ {
  id: "logo",
  label: "Furrest logo",
  where: "Top left of every page and the title on the Home page. A wide picture, about 1400x613."
}, {
  id: "fluxer",
  label: "Fluxer",
  where: "Home page social button.",
  path: "assets/icons/social-fluxer.png"
}, {
  id: "bluesky",
  label: "Bluesky",
  where: "Home page social button and the Follow artists button.",
  path: "assets/icons/social-bluesky.png"
}, {
  id: "vrchat",
  label: "VRChat",
  where: "Home page social button.",
  path: "assets/icons/social-vrchat.png"
}, {
  id: "twitter",
  label: "Twitter / X",
  where: "Home page social button.",
  path: "assets/icons/social-twitter.png"
}, {
  id: "discord",
  label: "Discord",
  where: "Home page social button.",
  path: "assets/icons/social-discord.svg"
}, {
  id: "spotify",
  label: "Spotify",
  where: "Radio page Spotify button.",
  path: "assets/icons/logo-spotify.png"
}, {
  id: "ytmusic",
  label: "YouTube Music",
  where: "Radio page YouTube Music button.",
  path: "assets/icons/logo-ytmusic.png"
}, {
  id: "tidal",
  label: "Tidal",
  where: "Radio page Tidal button.",
  path: "assets/icons/logo-tidal.png"
} ];

const SLOT_IDS = new Set(SLOTS.map(x => x.id));

export const IMAGE_KINDS = [ "png", "jpg", "webp", "gif", "svg" ];

export const IMAGE_MAX = 4 * 1024 * 1024;

const IMG_PATH = /^assets\/theme\/[a-z0-9-]+\.(png|jpg|webp|gif|svg)$/;

const ASSET_PREFIX = "o/";

const BUILTIN = {
  standard: {
    label: "Standard",
    blurb: "The classic indigo and violet look.",
    logoScript: null,
    embedLogo: "assets/icons/embed-logo.png",
    extras: []
  },
  wordmark: {
    label: "Wordmark",
    blurb: "Deep violet with the Furry Radio logo's pink-lavender to periwinkle gradient.",
    logoScript: null,
    embedLogo: "assets/icons/embed-logo.png",
    extras: []
  },
  snow: {
    label: "Snow",
    blurb: "Icy blue, with snow falling over every page.",
    logoScript: "logo-snow.js",
    embedLogo: "assets/icons/embed-logo-snow.png",
    extras: [ "Falling snow", "Blue logo", "Different first song" ]
  }
};

const own = (o, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);

const HEX = /^#[0-9a-f]{6}$/i;

const hex = (r, g, b) => "#" + [ r, g, b ].map(n => Number(n).toString(16).padStart(2, "0")).join("");

const rgb = h => [ 1, 3, 5 ].map(i => parseInt(h.slice(i, i + 2), 16)).join(", ");

const oneLine = (v, max) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);

let palettes = null;

async function loadPalettes(env) {
  if (palettes) return palettes;
  const res = await env.ASSETS.fetch(new Request("https://assets.local/css/themes.css"));
  if (!res.ok) throw new Error("css/themes.css could not be read");
  const css = (await res.text()).replace(/\/\*[\s\S]*?\*\//g, "");
  const read = selector => {
    const at = css.indexOf(selector);
    const out = {};
    if (at < 0) return out;
    const block = css.slice(at, css.indexOf("}", at));
    for (const m of block.matchAll(/--tc-([a-z0-9-]+):\s*(\d+),\s*(\d+),\s*(\d+)/g)) out[m[1]] = hex(m[2], m[3], m[4]);
    return out;
  };
  const standard = read(":root");
  if (!standard.night) throw new Error("css/themes.css has no colours");
  palettes = {
    standard: standard,
    snow: {
      ...standard,
      ...read('html[data-theme="snow"]')
    },
    wordmark: {
      ...standard,
      ...read('html[data-theme="wordmark"]')
    }
  };
  return palettes;
}

async function readStore(env) {
  const obj = await env.ASSET_STORE.get(STORE_KEY);
  if (!obj) return {};
  const raw = JSON.parse(await obj.text());
  return raw && raw.themes && typeof raw.themes === "object" ? raw.themes : {};
}

const writeStore = (env, themes) => env.ASSET_STORE.put(STORE_KEY, JSON.stringify({
  themes: themes
}), {
  httpMetadata: {
    contentType: "application/json"
  }
});

async function readCurrent(env) {
  const obj = await env.ASSET_STORE.get(KEY);
  const raw = obj ? JSON.parse(await obj.text()) : null;
  return raw && typeof raw.theme === "string" ? raw.theme : DEFAULT_THEME;
}

const exists = (themes, id) => own(BUILTIN, id) || own(themes, id) && own(BUILTIN, themes[id].base);

function resolve(themes, id) {
  if (!exists(themes, id)) id = DEFAULT_THEME;
  const saved = own(themes, id) ? themes[id] : {};
  const base = own(BUILTIN, id) ? id : saved.base;
  const colors = {};
  for (const [k, v] of Object.entries(saved.colors || {})) if (/^[a-z0-9-]+$/.test(k) && HEX.test(v)) colors[k] = v.toLowerCase();
  const images = {};
  for (const [k, v] of Object.entries(saved.images || {})) if (SLOT_IDS.has(k) && typeof v === "string" && IMG_PATH.test(v)) images[k] = v;
  return {
    id: id,
    base: base,
    images: images,
    builtin: own(BUILTIN, id),
    edited: own(BUILTIN, id) && own(themes, id),
    label: saved.label || BUILTIN[base].label,
    blurb: saved.blurb != null ? saved.blurb : BUILTIN[base].blurb,
    colors: colors
  };
}

let cache = {
  at: 0,
  theme: resolve({}, DEFAULT_THEME)
};

export async function loadTheme(env, force) {
  if (!env.ASSET_STORE) return resolve({}, DEFAULT_THEME);
  if (!force && cache.at && Date.now() - cache.at < 15e3) return cache.theme;
  let theme = cache.theme;
  try {
    theme = resolve(await readStore(env), await readCurrent(env));
  } catch (_) {}
  cache = {
    at: Date.now(),
    theme: theme
  };
  return theme;
}

export const changesPages = t => t.base !== DEFAULT_THEME || Object.keys(t.colors).length > 0 || Object.keys(t.images).length > 0;

export function applyTheme(res, t) {
  if (!changesPages(t)) return res;
  const style = BUILTIN[t.base];
  const {night: night, accent: accent} = t.colors;
  const set = value => ({
    element(el) {
      el.setAttribute("content", value);
    }
  });
  const rw = new HTMLRewriter;
  if (t.base !== DEFAULT_THEME) rw.on("html", {
    element(el) {
      el.setAttribute("data-theme", t.base);
    }
  });
  const themeColor = night || palettes && palettes[t.base].night;
  const embedColor = accent || palettes && palettes[t.base].accent;
  if (themeColor) rw.on('meta[name="theme-color"]', set(themeColor));
  if (embedColor) rw.on('meta[name="embed-color"]', set(embedColor));
  const vars = Object.entries(t.colors).map(([k, v]) => "--tc-" + k + ":" + rgb(v) + ";").join("");
  if (vars) rw.on("head", {
    element(el) {
      el.append('<style id="custom-theme">html:root{' + vars + "}</style>", {
        html: true
      });
    }
  });
  if (style.logoScript) {
    rw.on("script[src]", {
      element(el) {
        const src = el.getAttribute("src") || "";
        if (/^js\/data\/logo\.js(\?|$)/.test(src)) el.setAttribute("src", src.replace("logo.js", style.logoScript));
      }
    });
  }
  const icons = {};
  for (const slot of SLOTS) {
    const file = t.images[slot.id];
    if (!file || !slot.path) continue;
    icons[slot.path] = "/" + file;
    rw.on('img[src$="' + slot.path + '"]', {
      element(el) {
        el.setAttribute("src", "/" + file);
      }
    });
  }
  if (Object.keys(icons).length) rw.on("head", {
    element(el) {
      el.append("<script>window.FURREST_ICONS=" + JSON.stringify(icons) + "<\/script>", {
        html: true
      });
    }
  });
  if (t.images.logo) {
    rw.on("script[src]", {
      element(el) {
        if (/^js\/data\/logo(-snow)?\.js(\?|$)/.test(el.getAttribute("src") || "")) el.after("<script>window.FURREST_LOGO=" + JSON.stringify("/" + t.images.logo) + "<\/script>", {
          html: true
        });
      }
    });
  }
  const out = rw.transform(res);
  const headers = new Headers(out.headers);
  headers.delete("etag");
  headers.set("cache-control", "public, no-cache");
  return new Response(out.body, {
    status: out.status,
    statusText: out.statusText,
    headers: headers
  });
}

export async function describeTheme(env) {
  const bases = await loadPalettes(env);
  const saved = await readStore(env);
  const current = (await loadTheme(env, true)).id;
  const ids = Object.keys(BUILTIN).concat(Object.keys(saved).filter(id => !own(BUILTIN, id) && exists(saved, id)));
  return {
    current: current,
    bases: bases,
    slots: SLOTS.map(({id: id, label: label, where: where, path: path}) => ({
      id: id,
      label: label,
      where: where,
      path: path || ""
    })),
    themes: ids.map(id => {
      const t = resolve(saved, id);
      const style = BUILTIN[t.base];
      const c = {
        ...bases[t.base],
        ...t.colors
      };
      return {
        id: id,
        label: t.label,
        blurb: t.blurb,
        base: t.base,
        builtin: t.builtin,
        edited: t.edited,
        colors: c,
        images: t.images,
        swatch: [ c.night, c.surface, c.accent, c.accent2, c.cyan ],
        extras: style.extras,
        embedLogo: style.embedLogo,
        banner: {
          bg: c.night,
          accent: c.accent,
          cyan: c.cyan,
          soft: c.soft
        }
      };
    })
  };
}

async function setLive(env, id) {
  await env.ASSET_STORE.put(KEY, JSON.stringify({
    theme: id,
    at: (new Date).toISOString()
  }), {
    httpMetadata: {
      contentType: "application/json"
    }
  });
}

const log = (env, ctx, summary, details) => logChange(env, {
  kind: "theme",
  summary: summary,
  details: details,
  from: ctx && ctx.from || ""
});

export async function saveTheme(env, body, ctx) {
  await loadPalettes(env);
  const id = body && body.theme;
  const saved = await readStore(env);
  if (typeof id !== "string" || !exists(saved, id)) return {
    error: "Unknown theme.",
    status: 400
  };
  const before = await loadTheme(env, true);
  await setLive(env, id);
  const after = await loadTheme(env, true);
  if (before.id !== after.id) await log(env, ctx, "Switched the site theme to " + after.label, [ "Was: " + before.label ]);
  return {
    ok: true
  };
}

export async function putThemeImage(env, slot, buf, kind, mime, name) {
  if (!SLOT_IDS.has(slot)) return {
    error: "Unknown picture.",
    status: 400
  };
  const path = "assets/theme/" + slot + "-" + crypto.randomUUID().slice(0, 8) + "." + kind;
  await env.ASSET_STORE.put(ASSET_PREFIX + path, buf, {
    httpMetadata: {
      contentType: mime
    },
    customMetadata: {
      type: mime,
      name: name || ""
    }
  });
  return {
    path: path
  };
}

async function dropUnused(env, themes, before) {
  const used = new Set;
  for (const id of Object.keys(themes)) for (const v of Object.values(resolve(themes, id).images)) used.add(v);
  for (const v of before) if (!used.has(v)) await env.ASSET_STORE.delete(ASSET_PREFIX + v).catch(() => {});
}

export async function editTheme(env, body, ctx) {
  const bases = await loadPalettes(env);
  const themes = await readStore(env);
  const id = body && typeof body.id === "string" ? body.id : "";
  if (id && !exists(themes, id)) return {
    error: "That theme no longer exists. Reload the Theme tab.",
    status: 404
  };
  const builtin = own(BUILTIN, id);
  if (body && body.action === "delete") {
    if (!id || !own(themes, id)) return {
      error: "Nothing to delete.",
      status: 400
    };
    const gone = resolve(themes, id);
    if (!builtin && await readCurrent(env) === id) await setLive(env, gone.base);
    delete themes[id];
    await writeStore(env, themes);
    await dropUnused(env, themes, Object.values(gone.images));
    await loadTheme(env, true);
    await log(env, ctx, (builtin ? "Reset the theme " : "Deleted the theme ") + gone.label);
    return {
      ok: true,
      id: builtin ? id : ""
    };
  }
  if (!body || body.action !== "save") return {
    error: "Bad request",
    status: 400
  };
  const base = builtin ? id : body.base;
  if (!own(BUILTIN, base)) return {
    error: "Pick a style for the theme.",
    status: 400
  };
  const label = oneLine(body.label, 30);
  if (!label) return {
    error: "Give the theme a name.",
    status: 400
  };
  const taken = Object.keys(BUILTIN).concat(Object.keys(themes)).some(k => k !== id && exists(themes, k) && resolve(themes, k).label.toLowerCase() === label.toLowerCase());
  if (taken) return {
    error: "Another theme already has that name.",
    status: 400
  };
  const colors = {};
  for (const [k, v] of Object.entries(body.colors || {})) {
    if (!own(bases[base], k) || typeof v !== "string" || !HEX.test(v)) return {
      error: "Unknown colour or bad value: " + oneLine(k, 30),
      status: 400
    };
    if (v.toLowerCase() !== bases[base][k]) colors[k] = v.toLowerCase();
  }
  if (!id && Object.keys(themes).filter(k => !own(BUILTIN, k)).length >= MAX_CUSTOM) return {
    error: "That's the limit of " + MAX_CUSTOM + " custom themes. Delete one first.",
    status: 400
  };
  const images = {};
  for (const [k, v] of Object.entries(body.images || {})) {
    if (!SLOT_IDS.has(k) || typeof v !== "string" || !IMG_PATH.test(v)) return {
      error: "Bad picture: " + oneLine(k, 30),
      status: 400
    };
    if (!await env.ASSET_STORE.head(ASSET_PREFIX + v)) return {
      error: "A picture you uploaded is no longer there. Upload it again.",
      status: 400
    };
    images[k] = v;
  }
  const oldImages = id ? Object.values(resolve(themes, id).images) : [];
  const newId = id || "c-" + crypto.randomUUID().slice(0, 8);
  themes[newId] = {
    label: label,
    blurb: oneLine(body.blurb, 120),
    base: base,
    colors: colors
  };
  if (Object.keys(images).length) themes[newId].images = images;
  await writeStore(env, themes);
  await dropUnused(env, themes, oldImages);
  await loadTheme(env, true);
  await log(env, ctx, (id ? "Edited the theme " : "Created the theme ") + label);
  return {
    ok: true,
    id: newId
  };
}
