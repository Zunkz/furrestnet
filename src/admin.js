// Admin panel + asset swapping.
//   /admin           the panel (password protected)
//   /api/admin/*     its JSON API; most routes hand over to the module they belong to
//   /assets/*        served from R2 when there is an override, else from the static files
// Needs the R2 bucket ASSET_STORE and the secret ADMIN_PASSWORD (optional ADMIN_SECRET).
// See docs/admin-setup.md.
import { songTitle } from "./songtitle.js";
import { findSongs } from "./songfind.js";
import PAGE from "./admin-page.js";
import { describeText, saveText, restoreText } from "./text.js";
import {
  loadTheme,
  describeTheme,
  saveTheme,
  editTheme,
  putThemeImage,
  IMAGE_KINDS,
  IMAGE_MAX,
} from "./theme.js";
import { describeMenus, saveMenus } from "./menus.js";
import {
  describeSpotlight,
  saveSpotlight,
  putSpotlightImage,
  IMAGE_KINDS as SPOT_KINDS,
  IMAGE_MAX as SPOT_MAX,
} from "./spotlight.js";
import { describeBlacklist, saveBlacklist } from "./blocklist.js";
import { describeArtists, saveArtists, restoreArtists, liveRows } from "./artists.js";
import {
  whoFrom,
  cleanNote,
  logChange,
  readLog,
  listVersions,
  getVersion,
  isKind,
} from "./history.js";
import { describeSubmissions, approveSubmission, rejectSubmission } from "./submissions.js";
import {
  describeEvents,
  linkEvent,
  changeEvent,
  saveEvent,
  saveTour,
  eventCards,
} from "./events.js";
import { describeTakedowns, takedownProof, dismissTakedown } from "./takedown.js";
import {
  suggestArtist,
  playlistArtists,
  spotifyMatches,
  spotifyProfile,
  spotifyItem,
} from "./lookup.js";
import { describeAnalytics } from "./analytics.js";
import {
  describeProfiles,
  getProfile,
  saveProfiles,
  putArtistPicture,
  PIC_KINDS,
  PIC_MAX,
} from "./profiles.js";
import { describeBanners, bannerData, putBanner, proxyPic } from "./banners.js";
import { findPictures } from "./picfind.js";
import { listFiles, serveFile, deleteFiles } from "./files.js";
import { describeUsage } from "./usage.js";
import { take, clear, waitText } from "./guard.js";
import { adminAccounts, renameArtist } from "./accounts.js";
import { adminFeed } from "./feed.js";
import { listBackup, readBackupFile, checkBackup, restoreFile, finishRestore } from "./backup.js";

const COOKIE = "furrest_admin";
const SESSION_SECONDS = 12 * 3600;
const LOGIN_TRIES = { max: 8, minutes: 15 };
const PREFIX = "o/"; // R2 key = o/<path>, e.g. o/assets/icons/favicon.png
const IMG = ["png", "jpg", "webp", "gif", "svg"];
const MB = 1024 * 1024;

// Everything that can be swapped. To make another file swappable, add a line here.
export const CATALOG = [
  {
    path: "assets/icons/favicon.png",
    group: "Icons",
    label: "Favicon",
    where: "Browser tab icon.",
    kinds: ["png"],
    max: 2 * MB,
  },
  {
    path: "assets/icons/embed.png",
    group: "Icons",
    label: "Link preview image",
    where:
      "Shown when a link to the site is shared (Discord, Bluesky, X, Telegram...). Shared artist links get their own banner instead. 1200 x 630 works best.",
    kinds: ["png"],
    max: 2 * MB,
  },
  {
    path: "assets/icons/embed-logo.png",
    group: "Icons",
    label: "Link preview logo (Standard theme)",
    where:
      "The logo in the corner of the banner shown when an artist link is shared. PNG, about 524 x 229, transparent background.",
    kinds: ["png"],
    max: 2 * MB,
  },
  {
    path: "assets/icons/embed-logo-snow.png",
    group: "Icons",
    label: "Link preview logo (Snow theme)",
    where: "Same as above, used while the Snow theme is on.",
    kinds: ["png"],
    max: 2 * MB,
  },
  {
    path: "assets/icons/embed-logo-inmark.png",
    group: "Icons",
    label: "Link preview logo (Inmark theme)",
    where: "Same as above, used while the Inmark theme is on.",
    kinds: ["png"],
    max: 2 * MB,
  },
  {
    path: "assets/icons/spotlight-avatar.webp",
    group: "Icons",
    label: "Spotlight avatar",
    where: "Artist spotlight picture on the radio page.",
    kinds: IMG,
    max: 6 * MB,
  },
  {
    path: "assets/icons/social-fluxer.png",
    group: "Social logos",
    label: "Fluxer",
    where: "Home page social buttons.",
    kinds: IMG,
    max: 4 * MB,
  },
  {
    path: "assets/icons/social-bluesky.png",
    group: "Social logos",
    label: "Bluesky",
    where: "Home page social buttons.",
    kinds: IMG,
    max: 4 * MB,
  },
  {
    path: "assets/icons/social-vrchat.png",
    group: "Social logos",
    label: "VRChat",
    where: "Home page social buttons.",
    kinds: IMG,
    max: 4 * MB,
  },
  {
    path: "assets/icons/social-twitter.png",
    group: "Social logos",
    label: "Twitter / X",
    where: "Home page social buttons.",
    kinds: IMG,
    max: 4 * MB,
  },
  {
    path: "assets/icons/social-discord.svg",
    group: "Social logos",
    label: "Discord",
    where: "Home page social buttons.",
    kinds: IMG,
    max: 4 * MB,
  },
  {
    path: "assets/icons/logo-spotify.png",
    group: "Radio page logos",
    label: "Spotify",
    where: "Radio page Spotify button.",
    kinds: IMG,
    max: 4 * MB,
  },
  {
    path: "assets/icons/logo-ytmusic.png",
    group: "Radio page logos",
    label: "YouTube Music",
    where: "Radio page YouTube Music button.",
    kinds: IMG,
    max: 4 * MB,
  },
  {
    path: "assets/icons/logo-apple-music.png",
    group: "Radio page logos",
    label: "Apple Music",
    where: "Radio page Apple Music button and song buttons on the artist pop-up.",
    kinds: IMG,
    max: 4 * MB,
  },
  {
    path: "assets/icons/logo-soundcloud.png",
    group: "Radio page logos",
    label: "SoundCloud",
    where: "Radio page SoundCloud button and song buttons on the artist pop-up.",
    kinds: IMG,
    max: 4 * MB,
  },
  {
    path: "assets/icons/logo-tidal.png",
    group: "Radio page logos",
    label: "Tidal",
    where: "Radio page Tidal button.",
    kinds: IMG,
    max: 4 * MB,
  },
  {
    path: "assets/fonts/Digitalt.woff",
    group: "Fonts",
    label: "Digitalt",
    where: "Headings and buttons across the whole site. Must be a .woff file.",
    kinds: ["woff"],
    max: 2 * MB,
  },
  {
    path: "assets/atlas/covers-1.webp",
    group: "Cover atlas",
    label: "Covers sheet 1",
    where: "Album cover mosaic. One sheet of tiles.",
    kinds: ["webp"],
    max: 12 * MB,
    exact: true,
  },
  {
    path: "assets/atlas/covers-2.webp",
    group: "Cover atlas",
    label: "Covers sheet 2",
    where: "Album cover mosaic. One sheet of tiles.",
    kinds: ["webp"],
    max: 12 * MB,
    exact: true,
  },
  {
    path: "assets/atlas/covers-3.webp",
    group: "Cover atlas",
    label: "Covers sheet 3",
    where: "Album cover mosaic. One sheet of tiles.",
    kinds: ["webp"],
    max: 12 * MB,
    exact: true,
  },
];

const GROUP_NOTES = {}; // category descriptions are not shown in the admin panel
const BY_PATH = new Map(CATALOG.map((a) => [a.path, a]));

const MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
};

const enc = new TextEncoder();

const json = (obj, status = 200, headers = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---- Auth ---- */

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function sha(text) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

function same(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sign(env, msg) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(String(env.ADMIN_PASSWORD) + "|" + String(env.ADMIN_SECRET || "")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}

async function makeToken(env) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  return exp + "." + (await sign(env, "admin:" + exp));
}

export async function authed(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const match = new RegExp("(?:^|;\\s*)" + COOKIE + "=([^;]+)").exec(
    request.headers.get("cookie") || ""
  );
  if (!match) return false;
  const [exp, mac] = match[1].split(".");
  if (!exp || !mac || !(Number(exp) > Date.now() / 1000)) return false;
  return same(mac, await sign(env, "admin:" + exp));
}

const cookie = (value, maxAge, secure) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;

/* ---- Overrides in R2 ---- */

let cache = { at: 0, map: null };

async function overrides(env, force) {
  if (!force && cache.map && Date.now() - cache.at < 60000) return cache.map;
  const map = new Map();
  let cursor;
  do {
    const page = await env.ASSET_STORE.list({
      prefix: PREFIX,
      cursor,
      include: ["customMetadata"],
    });
    for (const obj of page.objects) {
      const meta = obj.customMetadata || {};
      map.set(obj.key.slice(PREFIX.length), {
        etag: obj.httpEtag,
        size: obj.size,
        uploaded: obj.uploaded.toISOString(),
        type: meta.type,
        name: meta.name,
      });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  cache = { at: Date.now(), map };
  return map;
}

/* The type from the first bytes, so a renamed file can't slip through */
function sniff(bytes) {
  const at = (i, s) => [...s].every((c, k) => bytes[i + k] === c.charCodeAt(0));
  if (bytes[0] === 0x89 && at(1, "PNG")) return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (at(0, "GIF8")) return "gif";
  if (at(0, "RIFF") && at(8, "WEBP")) return "webp";
  if (at(0, "wOFF")) return "woff";
  if (at(0, "wOF2")) return "woff2";
  if (at(0, "OTTO")) return "otf";
  if (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0) return "ttf";

  const head = new TextDecoder().decode(bytes.subarray(0, 2048)).replace(/^﻿/, "").trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!doctype svg[^>]*>\s*)?<svg[\s>]/i.test(head))
    return "svg";
  return null;
}

const BAD_SVG = /<script|<foreignObject|\son[a-z]+\s*=|javascript:|<iframe|<embed|<object/i;

// the type of an uploaded file, or null when it isn't one of "kinds" or has scripts in it
function typeOf(bytes, kinds) {
  const kind = sniff(bytes);
  if (!kind || !kinds.includes(kind)) return null;
  if (kind === "svg" && BAD_SVG.test(new TextDecoder().decode(bytes))) return null;
  return MIME[kind];
}

function describe(asset, swapped) {
  const override = swapped.get(asset.path);
  return {
    path: asset.path,
    group: asset.group,
    label: asset.label,
    where: asset.where,
    kinds: asset.kinds,
    max: asset.max,
    exact: !!asset.exact,
    overridden: !!override,
    size: override ? override.size : null,
    uploaded: override ? override.uploaded : null,
    name: override ? override.name || "" : "",
  };
}

/* ---- Serving /assets/* ---- */

const UPLOAD =
  /^assets\/(?:artists\/[a-z0-9]{8}|spotlight\/[0-9a-f]{8}|theme\/[a-z]+-[0-9a-f]{8})\.(?:png|jpg|webp|gif|svg)$/;

export async function handleAsset(request, env) {
  if ((request.method !== "GET" && request.method !== "HEAD") || !env.ASSET_STORE)
    return env.ASSETS.fetch(request);
  try {
    const path = decodeURIComponent(new URL(request.url).pathname.slice(1));
    // compression turns a tag into W/"..."
    const had = (request.headers.get("if-none-match") || "").replace(/^W\//, "");

    // these only exist in R2, no need for the list of swapped files
    const upload = UPLOAD.test(path);
    const swapped = upload ? null : await overrides(env);
    const meta = upload ? {} : swapped.get(path);
    if (!meta) return env.ASSETS.fetch(request);
    if (had && had === meta.etag)
      return new Response(null, {
        status: 304,
        headers: { etag: meta.etag, "cache-control": "public, no-cache" },
      });

    const obj = await env.ASSET_STORE.get(PREFIX + path);
    if (!obj) {
      cache.at = 0;
      return env.ASSETS.fetch(request);
    }

    const type =
      meta.type ||
      obj.customMetadata?.type ||
      obj.httpMetadata?.contentType ||
      "application/octet-stream";

    const headers = {
      "content-type": type,
      etag: obj.httpEtag,
      // Swapped files are re-checked on every load so a swap shows right away.
      // An upload's name is never reused, so that one can be cached for an hour.
      "cache-control": upload ? "public, max-age=3600" : "public, no-cache",
      "x-content-type-options": "nosniff",
    };

    if (upload && had === obj.httpEtag) return new Response(null, { status: 304, headers });
    if (type === "image/svg+xml")
      headers["content-security-policy"] =
        "default-src 'none'; style-src 'self' 'unsafe-inline'; sandbox";
    return new Response(request.method === "HEAD" ? null : obj.body, { headers });
  } catch (_) {
    return env.ASSETS.fetch(request);
  }
}

/* ---- /admin + /api/admin/* ---- */

export async function handleAdmin(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (path === "/admin") {
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response("Method not allowed", { status: 405 });
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    const theme = await loadTheme(env); // the panel is dressed in the site's current theme
    return new Response(
      request.method === "HEAD"
        ? null
        : PAGE.replace("__NONCE__", nonce).replace("__THEME__", theme.base),
      {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "x-robots-tag": "noindex, nofollow",
          "x-frame-options": "DENY",
          "referrer-policy": "no-referrer",
          "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https:; font-src 'self' blob: data:; connect-src 'self'; form-action 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'`,
        },
      }
    );
  }

  if (!path.startsWith("/api/admin/")) return null;

  const route = path.slice("/api/admin/".length);
  const missing = [];
  if (!env.ADMIN_PASSWORD) missing.push("ADMIN_PASSWORD");
  if (!env.ASSET_STORE) missing.push("ASSET_STORE (R2 bucket)");

  if (route === "session" && request.method === "GET")
    return json({
      configured: !missing.length,
      missing,
      authed: !missing.length && (await authed(request, env)),
    });

  // The custom header can't be sent cross-site, so changes can only come from the panel.
  if (
    request.method !== "GET" &&
    request.method !== "HEAD" &&
    request.headers.get("x-admin") !== "1"
  )
    return json({ error: "Bad request" }, 400);

  if (missing.length)
    return json({ error: "Admin isn't set up yet: " + missing.join(", ") + " missing." }, 503);

  if (route === "login" && request.method === "POST") {
    if (Number(request.headers.get("content-length") || 0) > 4096)
      return json({ error: "Bad request" }, 413);

    // counted before the check, so guesses sent all at once can't slip through
    const tries = await take(env, request, "login", LOGIN_TRIES);
    if (!tries.ok)
      return json(
        { error: `Too many tries. Wait ${waitText(tries.wait)}.`, retryAfter: tries.wait },
        429,
        { "retry-after": String(tries.wait) }
      );

    let body = null;
    try {
      body = await request.json();
    } catch (_) {}
    const ok =
      body &&
      typeof body.password === "string" &&
      same(await sha(body.password), await sha(String(env.ADMIN_PASSWORD)));
    if (!ok) {
      await sleep(700);
      return json({ error: "Wrong password" }, 401);
    }
    await clear(env, request, "login");
    return json({ ok: true }, 200, {
      "set-cookie": cookie(await makeToken(env), SESSION_SECONDS, url.protocol === "https:"),
    });
  }

  if (route === "logout" && request.method === "POST")
    return json({ ok: true }, 200, { "set-cookie": cookie("", 0, url.protocol === "https:") });

  if (!(await authed(request, env))) return json({ error: "Please log in" }, 401);

  // lookups used by the Artists tab (MusicBrainz suggestions, Spotify playlist import)
  if (
    (route === "suggest" || route === "playlist" || route === "spotify") &&
    request.method === "POST"
  ) {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    try {
      if (route === "suggest" || route === "spotify") {
        const name = String(body.name || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 120);
        if (!name) return json({ error: "Missing name" }, 400);
        const hint = /^[A-Za-z0-9]{22}$/.test(String(body.spotify || ""))
          ? String(body.spotify)
          : "";
        return json(
          await (route === "spotify" ? spotifyMatches(env, name) : suggestArtist(name, hint))
        );
      }
      return json(await playlistArtists(env, String(body.url || "").slice(0, 300)));
    } catch (err) {
      return json(
        {
          error: (err && err.message) || "Lookup failed",
          ...(err && err.retryAfter ? { retryAfter: err.retryAfter } : {}),
        },
        (err && err.status) || 502
      );
    }
  }

  // artist profile pop-up data (picture + songs from Spotify), see profiles.js
  if (route === "profile" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    const id = String(body.id || "");
    const name = String(body.name || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
    if (!/^[A-Za-z0-9]{22}$/.test(id) || !name) return json({ error: "Bad request" }, 400);
    try {
      return json(await spotifyProfile(env, id, name));
    } catch (err) {
      return json(
        {
          error: (err && err.message) || "Lookup failed",
          ...(err && err.retryAfter ? { retryAfter: err.retryAfter } : {}),
        },
        (err && err.status) || 502
      );
    }
  }

  // one artist's saved profile, for the song editor
  if (route === "profile" && request.method === "GET") {
    const name = (url.searchParams.get("name") || "").replace(/\s+/g, " ").trim();
    if (!name) return json({ error: "Bad request" }, 400);
    return json(await getProfile(env, name));
  }

  // title of a pasted Spotify song / album / playlist link
  if (route === "songtitle" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    const result = await songTitle(body && body.url);
    return result.error ? json({ error: result.error }, result.status || 400) : json(result);
  }

  // "Find songs" on the artist form, see songfind.js
  if (route === "songfind" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    const name = String((body && body.name) || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
    if (!name) return json({ error: "Missing name" }, 400);
    return json(await findSongs(name, body.links));
  }

  if (route === "track" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    const id = String(body.id || "");
    if (!/^[A-Za-z0-9]{22}$/.test(id)) return json({ error: "Bad request" }, 400);
    try {
      return json(
        await spotifyItem(
          env,
          id,
          body.type === "album" || body.type === "playlist" ? body.type : "track"
        )
      );
    } catch (err) {
      return json(
        {
          error: (err && err.message) || "Lookup failed",
          ...(err && err.retryAfter ? { retryAfter: err.retryAfter } : {}),
        },
        (err && err.status) || 502
      );
    }
  }

  if (route === "profiles" && request.method === "GET") return json(await describeProfiles(env));
  if (route === "profiles" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > 1024 * 1024)
      return json({ error: "That's too much at once." }, 413);
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }

    const result = await saveProfiles(env, body, whoFrom(request));
    return result.error ? json({ error: result.error }, result.status || 400) : json(result);
  }

  // link-preview banners drawn by the panel (Artists > Embed Cards), see banners.js
  if (route === "banners" && request.method === "GET") return json(await describeBanners(env));
  if (route === "banner-data" && request.method === "GET")
    return json(
      await Promise.all([bannerData(env, request.url), eventCards(env)]).then(([d, events]) => ({
        ...d,
        events,
      }))
    );

  if (route === "banner" && request.method === "PUT") return putBanner(request, env);
  if (route === "pic" && request.method === "GET") return proxyPic(request, env);

  // "Find on their other sites" on the artist form, see picfind.js
  if (route === "picfind" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    return json(await findPictures(body.links, env));
  }

  if (route === "assets" && request.method === "GET") {
    const swapped = await overrides(env, true);
    return json({ assets: CATALOG.map((a) => describe(a, swapped)), groups: GROUP_NOTES });
  }

  // Artists tab, see artists.js
  if (route === "artists" && request.method === "GET") return json(await describeArtists(env, url));
  if (route === "artists" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > 1024 * 1024)
      return json({ error: "That's too much at once." }, 413);
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }

    const result = await saveArtists(
      env,
      body,
      { from: whoFrom(request), note: cleanNote(body, "Saved changes to the artist list") },
      url
    );

    if (result.error) return json({ error: result.error }, result.status || 400);
    const moves = Array.isArray(body.renamed) ? body.renamed.slice(0, 200) : [];
    if (moves.length) {
      const now = await liveRows(env, url);
      for (const move of moves) {
        const [old, name] = Array.isArray(move) ? move.map((n) => String(n).trim()) : [];
        if (!old || !name || now.has(old.toLowerCase()) || !now.has(name.toLowerCase())) continue;
        await renameArtist(env, old, name).catch((err) => {
          console.error("moving the links failed: " + (err && err.message));
        });
      }
    }
    return json(await describeArtists(env, url));
  }

  // Artist name blacklist (Artists > Blacklist), see blocklist.js.
  if (route === "blacklist" && request.method === "GET") return json(await describeBlacklist(env));
  if (route === "blacklist" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > 256 * 1024)
      return json({ error: "That's too much at once." }, 413);
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }

    const result = await saveBlacklist(env, body, { from: whoFrom(request) });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json(await describeBlacklist(env));
  }

  // Artist Requests, see submissions.js
  if (route === "submissions" && request.method === "GET") {
    try {
      return json(await describeSubmissions(env, url));
    } catch (err) {
      return json({ error: "Couldn't read the submissions: " + (err && err.message) }, 500);
    }
  }

  if (
    (route === "submissions/approve" || route === "submissions/reject") &&
    request.method === "POST"
  ) {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return json({ error: "Bad request" }, 400);
    try {
      const from = whoFrom(request);
      const result = route.endsWith("approve")
        ? await approveSubmission(env, url, id, body.row, { from })
        : await rejectSubmission(env, id);
      if (result.error) return json({ error: result.error }, result.status || 400);
      if (!route.endsWith("approve"))
        await logChange(env, {
          kind: "submission",
          summary:
            (result.kind === "track" ? "Cleared track request" : "Rejected artist submission") +
            (result.name ? ": " + result.name : ""),
          from,
        });

      return json(result);
    } catch (err) {
      return json({ error: "Something went wrong: " + (err && err.message) }, 500);
    }
  }

  // Events calendar (Events tab), see events.js.
  if (route === "events" && request.method === "GET") {
    try {
      return json(await describeEvents(env));
    } catch (err) {
      return json({ error: "Couldn't read the events: " + (err && err.message) }, 500);
    }
  }

  if (route === "events/save" && request.method === "POST") {
    try {
      const body = await request.json();
      const result = await saveEvent(env, body || {});
      if (result.error) return json({ error: result.error }, result.status || 400);
      await logChange(env, {
        kind: "submission",
        summary: (body.id ? "Edited event: " : "Created event: ") + result.title,
        from: whoFrom(request),
      });

      return json(result);
    } catch (err) {
      return json({ error: "Something went wrong: " + (err && err.message) }, 500);
    }
  }

  if (route === "events/tour" && request.method === "POST") {
    try {
      const body = await request.json();
      const result = await saveTour(env, body || {});
      if (result.error) return json({ error: result.error }, result.status || 400);
      await logChange(env, {
        kind: "submission",
        summary: (body.tour ? "Edited tour: " : "Created tour: ") + result.title,
        from: whoFrom(request),
      });

      return json(result);
    } catch (err) {
      return json({ error: "Something went wrong: " + (err && err.message) }, 500);
    }
  }

  if (route === "events/link" && request.method === "POST") {
    try {
      const body = (await request.json()) || {};
      const name = String(body.name || "")
        .trim()
        .replace(/^@/, "");
      const result = await linkEvent(env, String(body.id || ""), String(body.tour || ""), name);
      if (result.error) return json({ error: result.error }, result.status || 400);
      return json(result);
    } catch (err) {
      return json({ error: "Something went wrong: " + (err && err.message) }, 500);
    }
  }

  if ((route === "events/approve" || route === "events/remove") && request.method === "POST") {
    try {
      const body = await request.json();
      const action = route.split("/")[1];
      const result = await changeEvent(env, action, String(body.id || ""), String(body.tour || ""));
      if (result.error) return json({ error: result.error }, result.status || 400);
      await logChange(env, {
        kind: "submission",
        summary:
          (action === "approve" ? "Approved " : "Removed ") +
          (body.tour ? "tour: " : "event: ") +
          result.title,
        from: whoFrom(request),
      });

      return json(result);
    } catch (err) {
      return json({ error: "Something went wrong: " + (err && err.message) }, 500);
    }
  }

  if (route === "accounts" || route.startsWith("accounts/"))
    return adminAccounts(route, request, env);

  if (route === "feed" || route.startsWith("feed/")) return adminFeed(route, request, env);

  // Takedown requests (Artists > Takedown Requests), see takedown.js.
  if (route === "takedowns" && request.method === "GET") {
    try {
      return json(await describeTakedowns(env));
    } catch (err) {
      return json({ error: "Couldn't read the takedown requests: " + (err && err.message) }, 500);
    }
  }

  if (route === "takedowns/proof" && request.method === "GET")
    return takedownProof(env, url.searchParams.get("id") || "");
  if (route === "takedowns/dismiss" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    try {
      const result = await dismissTakedown(env, typeof body.id === "string" ? body.id : "");
      if (result.error) return json({ error: result.error }, result.status || 400);
      await logChange(env, {
        kind: "submission",
        summary: "Cleared takedown request" + (result.username ? ": " + result.username : ""),
        from: whoFrom(request),
      });

      return json(result);
    } catch (err) {
      return json({ error: "Something went wrong: " + (err && err.message) }, 500);
    }
  }

  // Text tab, see text.js
  if (route === "text" && request.method === "GET") return json(await describeText(env));
  if (route === "text" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > 256 * 1024)
      return json({ error: "That's too much text at once." }, 413);
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }

    const result = await saveText(env, body, {
      from: whoFrom(request),
      note: cleanNote(body, "Edited the page text"),
    });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json(await describeText(env));
  }

  // Radio menus tab, see menus.js
  if (route === "menus" && request.method === "GET") return json(await describeMenus(env));
  if (route === "menus" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > 64 * 1024)
      return json({ error: "That's too much at once." }, 413);
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }

    const result = await saveMenus(env, body, { from: whoFrom(request) });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json(await describeMenus(env));
  }

  // Spotlight tab, see spotlight.js
  if (route === "spotlight" && request.method === "GET")
    return json(await describeSpotlight(env, url));
  if (route === "spotlight" && request.method === "POST") {
    if (Number(request.headers.get("content-length") || 0) > 16 * 1024)
      return json({ error: "That's too much at once." }, 413);
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }

    const result = await saveSpotlight(env, body, { from: whoFrom(request), url });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json(await describeSpotlight(env, url));
  }

  // uploaded before the entry is saved, which then refers to it by this path
  if (route === "spotlight/image" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > SPOT_MAX)
      return json({ error: `File is too big (limit ${Math.round(SPOT_MAX / MB)} MB).` }, 413);

    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return json({ error: "Empty file." }, 400);
    if (buf.byteLength > SPOT_MAX)
      return json({ error: `File is too big (limit ${Math.round(SPOT_MAX / MB)} MB).` }, 413);

    const bytes = new Uint8Array(buf);
    const kind = sniff(bytes);
    if (!kind || !SPOT_KINDS.includes(kind))
      return json({ error: "That isn't a picture file (PNG, JPG, WEBP, GIF or SVG)." }, 415);
    if (kind === "svg" && BAD_SVG.test(new TextDecoder().decode(bytes)))
      return json(
        { error: "That SVG contains scripts or embedded objects, which aren't allowed." },
        415
      );

    const name = (request.headers.get("x-filename") || "").replace(/[^\w .()-]/g, "").slice(0, 80);
    const result = await putSpotlightImage(env, buf, kind, MIME[kind], name);
    await overrides(env, true);
    return json({ ok: true, path: result.path });
  }

  // custom artist picture; the form puts its address in the "Custom picture link" box
  if (route === "artist/image" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > PIC_MAX)
      return json({ error: `File is too big (limit ${Math.round(PIC_MAX / MB)} MB).` }, 413);

    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return json({ error: "Empty file." }, 400);
    if (buf.byteLength > PIC_MAX)
      return json({ error: `File is too big (limit ${Math.round(PIC_MAX / MB)} MB).` }, 413);

    const kind = sniff(new Uint8Array(buf));
    if (!kind || !PIC_KINDS.includes(kind))
      return json({ error: "That isn't a picture file (PNG, JPG, WEBP or GIF)." }, 415);

    const name = (request.headers.get("x-filename") || "").replace(/[^\w .()-]/g, "").slice(0, 80);
    const result = await putArtistPicture(env, buf, kind, MIME[kind], name);
    await overrides(env, true);
    return json({ ok: true, path: result.path });
  }

  if (route === "usage" && request.method === "GET")
    return json(await describeUsage(env, url.searchParams.get("again") === "1"));

  // the Files tab: everything in the R2 bucket (see files.js)
  if (route === "files" && request.method === "GET") return json(await listFiles(env));
  if (route === "file" && request.method === "GET") return serveFile(request, env);
  if (route === "files/delete" && request.method === "POST") {
    let body = null;
    try {
      body = await request.json();
    } catch (_) {}
    const result = await deleteFiles(env, body, whoFrom(request));
    if (result.error) return json({ error: result.error }, result.status || 400);
    await overrides(env, true);
    return json(result);
  }

  // backup and restore of the whole bucket, see backup.js
  if (route === "backup" && request.method === "GET")
    return json(await listBackup(env, url.searchParams.get("cursor")));
  if (route === "backup/file" && request.method === "GET")
    return readBackupFile(env, url.searchParams.get("key"));
  if (route === "backup/file" && request.method === "PUT")
    return restoreFile(request, env, { assets: BY_PATH, typeOf });
  if ((route === "backup/check" || route === "backup/done") && request.method === "POST") {
    let body = null;
    try {
      body = await request.json();
    } catch (_) {}
    if (route === "backup/check") return checkBackup(body, BY_PATH);
    const result = await finishRestore(env, body, whoFrom(request));
    await overrides(env, true);
    return result;
  }

  // Theme tab, see theme.js
  if (route === "theme" && request.method === "GET") return json(await describeTheme(env));

  // uploaded before the theme is saved, which then refers to it by this path
  if (route === "theme/image" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > IMAGE_MAX)
      return json({ error: `File is too big (limit ${Math.round(IMAGE_MAX / MB)} MB).` }, 413);

    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return json({ error: "Empty file." }, 400);
    if (buf.byteLength > IMAGE_MAX)
      return json({ error: `File is too big (limit ${Math.round(IMAGE_MAX / MB)} MB).` }, 413);

    const bytes = new Uint8Array(buf);
    const kind = sniff(bytes);
    if (!kind || !IMAGE_KINDS.includes(kind))
      return json({ error: "That isn't a picture file (PNG, JPG, WEBP, GIF or SVG)." }, 415);
    if (kind === "svg" && BAD_SVG.test(new TextDecoder().decode(bytes)))
      return json(
        { error: "That SVG contains scripts or embedded objects, which aren't allowed." },
        415
      );

    const name = (request.headers.get("x-filename") || "").replace(/[^\w .()-]/g, "").slice(0, 80);
    const result = await putThemeImage(
      env,
      url.searchParams.get("slot") || "",
      buf,
      kind,
      MIME[kind],
      name
    );

    if (result.error) return json({ error: result.error }, result.status || 400);
    await overrides(env, true);
    return json({ ok: true, path: result.path });
  }

  if (route === "theme" && (request.method === "PUT" || request.method === "POST")) {
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }

    // PUT makes a theme live; POST creates, edits, deletes or resets one.
    const result = await (request.method === "PUT" ? saveTheme : editTheme)(env, body, {
      from: whoFrom(request),
    });
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json({ ...(await describeTheme(env)), saved: result.id });
  }

  // History tab: kept versions, restoring one, and the change log
  if (route === "history" && request.method === "GET") {
    const kind = url.searchParams.get("kind") || "";
    if (!isKind(kind)) return json({ error: "Unknown history" }, 404);
    const id = url.searchParams.get("id");
    if (id) {
      const version = await getVersion(env, kind, id);
      return version ? json(version) : json({ error: "That version is no longer kept." }, 404);
    }
    return json({ kind, versions: await listVersions(env, kind) });
  }

  if (route === "history/restore" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    if (!isKind(body.kind) || typeof body.id !== "string")
      return json({ error: "Bad request" }, 400);

    const version = await getVersion(env, body.kind, body.id);
    if (!version) return json({ error: "That version is no longer kept." }, 404);

    const when = version.at
      ? version.at.slice(0, 16).replace("T", " ") + " UTC"
      : "an earlier save";
    const note = {
      summary:
        "Restored the " +
        (body.kind === "artists" ? "artist list" : "page text") +
        " to the version from " +
        when,
      details: [],
    };

    const ctx = { from: whoFrom(request), note, logKind: "restore" };
    const result =
      body.kind === "artists"
        ? await restoreArtists(env, version.data, ctx)
        : await restoreText(env, version.data, ctx);
    if (result.error) return json({ error: result.error }, result.status || 400);
    return json(
      body.kind === "artists" ? await describeArtists(env, url) : await describeText(env)
    );
  }

  if (route === "analytics" && request.method === "GET")
    return json(await describeAnalytics(env, url.searchParams.get("days")));
  if (route === "changelog" && request.method === "GET")
    return json({ entries: (await readLog(env)).reverse() });

  const asset = BY_PATH.get(url.searchParams.get("path") || "");

  if (route === "original" && request.method === "GET") {
    if (!asset) return json({ error: "Unknown asset" }, 404);
    // ASSETS bypasses this Worker, so this is always the file that shipped
    const res = await env.ASSETS.fetch(
      new Request(new URL("/" + asset.path, url), { method: "GET" })
    );
    return new Response(res.body, {
      status: res.status,
      headers: {
        "content-type": res.headers.get("content-type") || "application/octet-stream",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "content-security-policy": "sandbox",
      },
    });
  }

  if (route === "asset" && (request.method === "PUT" || request.method === "DELETE")) {
    if (!asset) return json({ error: "Unknown asset" }, 404);
    if (request.method === "DELETE") {
      await env.ASSET_STORE.delete(PREFIX + asset.path);
      const swapped = await overrides(env, true);
      await logChange(env, {
        kind: "image",
        summary: "Restored the original " + asset.label,
        from: whoFrom(request),
      });

      return json({ ok: true, asset: describe(asset, swapped) });
    }

    const length = Number(request.headers.get("content-length") || 0);
    if (length > asset.max)
      return json({ error: `File is too big (limit ${Math.round(asset.max / MB)} MB).` }, 413);

    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return json({ error: "Empty file." }, 400);
    if (buf.byteLength > asset.max)
      return json({ error: `File is too big (limit ${Math.round(asset.max / MB)} MB).` }, 413);

    const bytes = new Uint8Array(buf);
    const kind = sniff(bytes);
    if (!kind || !asset.kinds.includes(kind))
      return json(
        { error: `That isn't a ${asset.kinds.map((k) => "." + k).join(" / ")} file.` },
        415
      );

    if (kind === "svg" && BAD_SVG.test(new TextDecoder().decode(bytes)))
      return json(
        { error: "That SVG contains scripts or embedded objects, which aren't allowed." },
        415
      );

    const name = (request.headers.get("x-filename") || "").replace(/[^\w .()-]/g, "").slice(0, 80);
    await env.ASSET_STORE.put(PREFIX + asset.path, buf, {
      httpMetadata: { contentType: MIME[kind] },
      customMetadata: { type: MIME[kind], name },
    });
    const swapped = await overrides(env, true);
    await logChange(env, {
      kind: "image",
      summary: "Swapped " + asset.label + (name ? " (" + name + ")" : ""),
      from: whoFrom(request),
    });

    return json({ ok: true, asset: describe(asset, swapped) });
  }

  return json({ error: "Not found" }, 404);
}
