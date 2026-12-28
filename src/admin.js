// Admin panel + asset swapping.
//   /admin                  the panel (password protected)
//   /api/admin/*            JSON API used by the panel
//   /assets/*               served from R2 when an override exists, otherwise from the static files
//   /api/admin/menus        dropdowns on the Radio page buttons (see menus.js)
//   /api/admin/spotlight    the artist spotlight queue (see spotlight.js)
//   /api/admin/theme        which site theme is on (see theme.js)
//   /api/admin/history      kept versions of artists.json / text.json (+ restore), and /api/admin/changelog
// Needs: R2 bucket bound as ASSET_STORE, secret ADMIN_PASSWORD (optional ADMIN_SECRET). See docs/admin-setup.md.
import { songTitle } from "./songtitle.js";
import { findSongs } from "./songfind.js";
import PAGE from "./admin-page.js";
import { describeText, saveText, restoreText } from "./text.js";
import { loadTheme, describeTheme, saveTheme, editTheme, putThemeImage, IMAGE_KINDS, IMAGE_MAX } from "./theme.js";
import { describeMenus, saveMenus } from "./menus.js";
import { describeSpotlight, saveSpotlight, putSpotlightImage, IMAGE_KINDS as SPOT_KINDS, IMAGE_MAX as SPOT_MAX } from "./spotlight.js";
import { describeBlacklist, saveBlacklist } from "./blocklist.js";
import { describeArtists, saveArtists, restoreArtists } from "./artists.js";
import { whoFrom, cleanNote, logChange, readLog, listVersions, getVersion, isKind } from "./history.js";
import { describeSubmissions, approveSubmission, rejectSubmission } from "./submissions.js";
import { describeEvents, changeEvent, saveEvent, saveTour, eventCards } from "./events.js";
import { describeTakedowns, takedownProof, dismissTakedown } from "./takedown.js";
import { suggestArtist, playlistArtists, spotifyMatches, spotifyProfile, spotifyItem } from "./lookup.js";
import { describeAnalytics } from "./analytics.js";
import { describeProfiles, getProfile, saveProfiles, putArtistPicture, PIC_KINDS, PIC_MAX } from "./profiles.js";
import { describeBanners, bannerData, putBanner, proxyPic } from "./banners.js";
import { findPictures } from "./picfind.js";
import { listFiles, serveFile, deleteFiles } from "./files.js";

const COOKIE = "furrest_admin";
const SESSION_SECONDS = 12 * 3600;
const PREFIX = "o/"; // R2 key = o/<path>, e.g. o/assets/icons/favicon.png
const IMG = ["png", "jpg", "webp", "gif", "svg"];
const MB = 1024 * 1024;

// Everything that can be swapped. To make another file swappable, add a line here.
export const CATALOG = [
  { path: "assets/icons/favicon.png", group: "Icons", label: "Favicon", where: "Browser tab icon.", kinds: ["png"], max: 2 * MB },
  { path: "assets/icons/embed.png", group: "Icons", label: "Link preview image", where: "Shown when a link to the site is shared (Discord, Bluesky, X, Telegram...). Shared artist links get their own banner instead. 1200 x 630 works best.", kinds: ["png"], max: 2 * MB },
  { path: "assets/icons/embed-logo.png", group: "Icons", label: "Link preview logo (Standard theme)", where: "The logo in the corner of the banner shown when an artist link is shared. PNG, about 524 x 229, transparent background.", kinds: ["png"], max: 2 * MB },
  { path: "assets/icons/embed-logo-snow.png", group: "Icons", label: "Link preview logo (Snow theme)", where: "Same as above, used while the Snow theme is on.", kinds: ["png"], max: 2 * MB },
  { path: "assets/icons/spotlight-avatar.webp", group: "Icons", label: "Spotlight avatar", where: "Artist spotlight picture on the radio page.", kinds: IMG, max: 6 * MB },
  { path: "assets/icons/social-fluxer.png", group: "Social logos", label: "Fluxer", where: "Home page social buttons.", kinds: IMG, max: 4 * MB },
  { path: "assets/icons/social-bluesky.png", group: "Social logos", label: "Bluesky", where: "Home page social buttons.", kinds: IMG, max: 4 * MB },
  { path: "assets/icons/social-vrchat.png", group: "Social logos", label: "VRChat", where: "Home page social buttons.", kinds: IMG, max: 4 * MB },
  { path: "assets/icons/social-twitter.png", group: "Social logos", label: "Twitter / X", where: "Home page social buttons.", kinds: IMG, max: 4 * MB },
  { path: "assets/icons/social-discord.svg", group: "Social logos", label: "Discord", where: "Home page social buttons.", kinds: IMG, max: 4 * MB },
  { path: "assets/icons/logo-spotify.png", group: "Radio page logos", label: "Spotify", where: "Radio page Spotify button.", kinds: IMG, max: 4 * MB },
  { path: "assets/icons/logo-ytmusic.png", group: "Radio page logos", label: "YouTube Music", where: "Radio page YouTube Music button.", kinds: IMG, max: 4 * MB },
  { path: "assets/icons/logo-apple-music.png", group: "Radio page logos", label: "Apple Music", where: "Radio page Apple Music button and song buttons on the artist pop-up.", kinds: IMG, max: 4 * MB },
  { path: "assets/icons/logo-soundcloud.png", group: "Radio page logos", label: "SoundCloud", where: "Radio page SoundCloud button and song buttons on the artist pop-up.", kinds: IMG, max: 4 * MB },
  { path: "assets/icons/logo-tidal.png", group: "Radio page logos", label: "Tidal", where: "Radio page Tidal button.", kinds: IMG, max: 4 * MB },
  { path: "assets/fonts/Digitalt.woff", group: "Fonts", label: "Digitalt", where: "Headings and buttons across the whole site. Must be a .woff file.", kinds: ["woff"], max: 2 * MB },
  { path: "assets/atlas/covers-1.webp", group: "Cover atlas", label: "Covers sheet 1", where: "Album cover mosaic. One sheet of tiles.", kinds: ["webp"], max: 12 * MB, exact: true },
  { path: "assets/atlas/covers-2.webp", group: "Cover atlas", label: "Covers sheet 2", where: "Album cover mosaic. One sheet of tiles.", kinds: ["webp"], max: 12 * MB, exact: true },
  { path: "assets/atlas/covers-3.webp", group: "Cover atlas", label: "Covers sheet 3", where: "Album cover mosaic. One sheet of tiles.", kinds: ["webp"], max: 12 * MB, exact: true },
];
const GROUP_NOTES = {}; // category descriptions are not shown in the admin panel
const BY_PATH = new Map(CATALOG.map((a) => [a.path, a]));
const MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf" };

const enc = new TextEncoder();
const json = (obj, status = 200, headers = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- auth ---------------- */

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
async function sha(s) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function sign(env, msg) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(String(env.ADMIN_PASSWORD) + "|" + String(env.ADMIN_SECRET || "")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}
async function makeToken(env) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  return exp + "." + (await sign(env, "admin:" + exp));
}
export async function authed(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const m = new RegExp("(?:^|;\\s*)" + COOKIE + "=([^;]+)").exec(request.headers.get("cookie") || "");
  if (!m) return false;
  const [exp, mac] = m[1].split(".");
  if (!exp || !mac || !(Number(exp) > Date.now() / 1000)) return false;
  return same(mac, await sign(env, "admin:" + exp));
}
const cookie = (value, maxAge, secure) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;

/* ---------------- overrides in R2 ---------------- */

let cache = { at: 0, map: null };
async function overrides(env, force) {
  if (!force && cache.map && Date.now() - cache.at < 15000) return cache.map;
  const map = new Map();
  let cursor;
  do {
    const l = await env.ASSET_STORE.list({ prefix: PREFIX, cursor, include: ["customMetadata"] });
    for (const o of l.objects) {
      const m = o.customMetadata || {};
      map.set(o.key.slice(PREFIX.length), { etag: o.httpEtag, size: o.size, uploaded: o.uploaded.toISOString(), type: m.type, name: m.name });
    }
    cursor = l.truncated ? l.cursor : undefined;
  } while (cursor);
  cache = { at: Date.now(), map };
  return map;
}

/* Identify a file from its first bytes, so a renamed file can't slip through with the wrong type. */
function sniff(b) {
  const at = (i, s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0x89 && at(1, "PNG")) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (at(0, "GIF8")) return "gif";
  if (at(0, "RIFF") && at(8, "WEBP")) return "webp";
  if (at(0, "wOFF")) return "woff";
  if (at(0, "wOF2")) return "woff2";
  if (at(0, "OTTO")) return "otf";
  if (b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0) return "ttf";
  const head = new TextDecoder().decode(b.subarray(0, 2048)).replace(/^﻿/, "").trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!doctype svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return "svg";
  return null;
}
const BAD_SVG = /<script|<foreignObject|\son[a-z]+\s*=|javascript:|<iframe|<embed|<object/i;

function describe(a, ov) {
  const o = ov.get(a.path);
  return {
    path: a.path, group: a.group, label: a.label, where: a.where, kinds: a.kinds, max: a.max, exact: !!a.exact,
    overridden: !!o, size: o ? o.size : null, uploaded: o ? o.uploaded : null, name: o ? o.name || "" : "",
  };
}

/* ---------------- serving /assets/* ---------------- */

const UPLOAD = /^assets\/(?:artists\/[a-z0-9]{8}|spotlight\/[0-9a-f]{8}|theme\/[a-z]+-[0-9a-f]{8})\.(?:png|jpg|webp|gif|svg)$/;

export async function handleAsset(request, env) {
  if ((request.method !== "GET" && request.method !== "HEAD") || !env.ASSET_STORE) return env.ASSETS.fetch(request);
  try {
    const path = decodeURIComponent(new URL(request.url).pathname.slice(1));
    const had = (request.headers.get("if-none-match") || "").replace(/^W\//, ""); // compression on the way out turns a tag into W/"..."
    const upload = UPLOAD.test(path); // these only exist in R2, so the list of swapped files isn't needed
    const ov = upload ? null : await overrides(env);
    const meta = upload ? {} : ov.get(path);
    if (!meta) return env.ASSETS.fetch(request);
    if (had && had === meta.etag)
      return new Response(null, { status: 304, headers: { etag: meta.etag, "cache-control": "public, no-cache" } });
    const obj = await env.ASSET_STORE.get(PREFIX + path);
    if (!obj) {
      cache.at = 0;
      return env.ASSETS.fetch(request);
    }
    const type = meta.type || obj.customMetadata?.type || obj.httpMetadata?.contentType || "application/octet-stream";
    const headers = {
      "content-type": type,
      etag: obj.httpEtag,
      // Revalidates on every load, so a swap shows up right away for anyone whose browser re-asks.
      // An uploaded picture's name is never used again (a new picture gets a new name), so that one can be kept for an hour.
      "cache-control": upload ? "public, max-age=3600" : "public, no-cache",
      "x-content-type-options": "nosniff",
    };
    if (upload && had === obj.httpEtag) return new Response(null, { status: 304, headers });
    if (type === "image/svg+xml") headers["content-security-policy"] = "default-src 'none'; style-src 'self' 'unsafe-inline'; sandbox";
    return new Response(request.method === "HEAD" ? null : obj.body, { headers });
  } catch (_) {
    return env.ASSETS.fetch(request);
  }
}

/* ---------------- /admin + /api/admin/* ---------------- */

export async function handleAdmin(request, env) {
  const url = new URL(request.url);
  const p = url.pathname.replace(/\/+$/, "") || "/";

  if (p === "/admin") {
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    const theme = await loadTheme(env); // the panel is dressed in the site's current theme
    return new Response(request.method === "HEAD" ? null : PAGE.replace("__NONCE__", nonce).replace("__THEME__", theme.base), {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
        "x-frame-options": "DENY",
        "referrer-policy": "no-referrer",
        "content-security-policy":
          `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https:; font-src 'self' blob: data:; connect-src 'self'; form-action 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'`,
      },
    });
  }
  if (!p.startsWith("/api/admin/")) return null;

  const route = p.slice("/api/admin/".length);
  const missing = [];
  if (!env.ADMIN_PASSWORD) missing.push("ADMIN_PASSWORD");
  if (!env.ASSET_STORE) missing.push("ASSET_STORE (R2 bucket)");

  if (route === "session" && request.method === "GET")
    return json({ configured: !missing.length, missing, authed: !missing.length && (await authed(request, env)) });

  // Everything that changes something must come from the panel itself (custom header => no cross-site requests).
  if (request.method !== "GET" && request.method !== "HEAD" && request.headers.get("x-admin") !== "1")
    return json({ error: "Bad request" }, 400);
  if (missing.length) return json({ error: "Admin isn't set up yet: " + missing.join(", ") + " missing." }, 503);

  if (route === "login" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    const ok = typeof body.password === "string" && same(await sha(body.password), await sha(String(env.ADMIN_PASSWORD)));
    if (!ok) {
      await sleep(700);
      return json({ error: "Wrong password" }, 401);
    }
    return json({ ok: true }, 200, { "set-cookie": cookie(await makeToken(env), SESSION_SECONDS, url.protocol === "https:") });
  }
  if (route === "logout" && request.method === "POST")
    return json({ ok: true }, 200, { "set-cookie": cookie("", 0, url.protocol === "https:") });

  if (!(await authed(request, env))) return json({ error: "Please log in" }, 401);

  // lookups used by the Artists tab (MusicBrainz suggestions, Spotify playlist import)
  if ((route === "suggest" || route === "playlist" || route === "spotify") && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    try {
      if (route === "suggest" || route === "spotify") {
        const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 120);
        if (!name) return json({ error: "Missing name" }, 400);
        const hint = /^[A-Za-z0-9]{22}$/.test(String(body.spotify || "")) ? String(body.spotify) : "";
        return json(await (route === "spotify" ? spotifyMatches(env, name) : suggestArtist(name, hint)));
      }
      return json(await playlistArtists(env, String(body.url || "").slice(0, 300)));
    } catch (e) {
      return json({ error: (e && e.message) || "Lookup failed", ...(e && e.retryAfter ? { retryAfter: e.retryAfter } : {}) }, (e && e.status) || 502);
    }
  }

  // artist profile pop-up data (picture + songs from Spotify), see profiles.js
  if (route === "profile" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    const id = String(body.id || "");
    const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (!/^[A-Za-z0-9]{22}$/.test(id) || !name) return json({ error: "Bad request" }, 400);
    try {
      return json(await spotifyProfile(env, id, name));
    } catch (e) {
      return json({ error: (e && e.message) || "Lookup failed", ...(e && e.retryAfter ? { retryAfter: e.retryAfter } : {}) }, (e && e.status) || 502);
    }
  }
  // one artist's saved profile (picture + songs), for the song editor on the artist form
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
    const r = await songTitle(body && body.url);
    return r.error ? json({ error: r.error }, r.status || 400) : json(r);
  }
  // "Find songs" on the artist form: the platforms other than Spotify (see songfind.js)
  if (route === "songfind" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    const name = String((body && body.name) || "").replace(/\s+/g, " ").trim().slice(0, 120);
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
      return json(await spotifyItem(env, id, body.type === "album" || body.type === "playlist" ? body.type : "track"));
    } catch (e) {
      return json({ error: (e && e.message) || "Lookup failed", ...(e && e.retryAfter ? { retryAfter: e.retryAfter } : {}) }, (e && e.status) || 502);
    }
  }
  if (route === "profiles" && request.method === "GET") return json(await describeProfiles(env));
  if (route === "profiles" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > 1024 * 1024) return json({ error: "That's too much at once." }, 413);
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }
    const r = await saveProfiles(env, body, whoFrom(request));
    return r.error ? json({ error: r.error }, r.status || 400) : json(r);
  }

  // link-preview banners drawn by the panel (Artists > Embed Cards), see banners.js
  if (route === "banners" && request.method === "GET") return json(await describeBanners(env));
  if (route === "banner-data" && request.method === "GET") return json(await Promise.all([bannerData(env, request.url), eventCards(env)]).then(([d, events]) => ({ ...d, events })));
  if (route === "banner" && request.method === "PUT") return putBanner(request, env);
  if (route === "pic" && request.method === "GET") return proxyPic(request, env);
  // the artist form's "Find on their other sites": picture candidates from the links typed in the form (see picfind.js)
  if (route === "picfind" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    return json(await findPictures(body.links, env));
  }

  if (route === "assets" && request.method === "GET") {
    const ov = await overrides(env, true);
    return json({ assets: CATALOG.map((a) => describe(a, ov)), groups: GROUP_NOTES });
  }

  // Music Index artists (the "Artists" tab). The shipped list is js/data/artists.js; edits live in R2 (see artists.js).
  if (route === "artists" && request.method === "GET") return json(await describeArtists(env, url));
  if (route === "artists" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > 1024 * 1024) return json({ error: "That's too much at once." }, 413);
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }
    const r = await saveArtists(env, body, { from: whoFrom(request), note: cleanNote(body, "Saved changes to the artist list") }, url);
    if (r.error) return json({ error: r.error }, r.status || 400);
    return json(await describeArtists(env, url));
  }

  // Artist name blacklist (Artists > Blacklist), see blocklist.js.
  if (route === "blacklist" && request.method === "GET") return json(await describeBlacklist(env));
  if (route === "blacklist" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > 256 * 1024) return json({ error: "That's too much at once." }, 413);
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }
    const r = await saveBlacklist(env, body, { from: whoFrom(request) });
    if (r.error) return json({ error: r.error }, r.status || 400);
    return json(await describeBlacklist(env));
  }

  // Artist submissions (the Artists > Artist Requests tab): the queue, and one-click approve / reject (see submissions.js).
  if (route === "submissions" && request.method === "GET") {
    try {
      return json(await describeSubmissions(env, url));
    } catch (e) {
      return json({ error: "Couldn't read the submissions: " + (e && e.message) }, 500);
    }
  }
  if ((route === "submissions/approve" || route === "submissions/reject") && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return json({ error: "Bad request" }, 400);
    try {
      const from = whoFrom(request);
      const r = route.endsWith("approve") ? await approveSubmission(env, url, id, body.row, { from }) : await rejectSubmission(env, id);
      if (r.error) return json({ error: r.error }, r.status || 400);
      if (!route.endsWith("approve")) await logChange(env, { kind: "submission", summary: (r.kind === "track" ? "Cleared track request" : "Rejected artist submission") + (r.name ? ": " + r.name : ""), from });
      return json(r);
    } catch (e) {
      return json({ error: "Something went wrong: " + (e && e.message) }, 500);
    }
  }

  // Events calendar (Events tab), see events.js.
  if (route === "events" && request.method === "GET") {
    try {
      return json(await describeEvents(env));
    } catch (e) {
      return json({ error: "Couldn't read the events: " + (e && e.message) }, 500);
    }
  }
  if (route === "events/save" && request.method === "POST") {
    try {
      const body = await request.json();
      const r = await saveEvent(env, body || {});
      if (r.error) return json({ error: r.error }, r.status || 400);
      await logChange(env, { kind: "submission", summary: (body.id ? "Edited event: " : "Created event: ") + r.title, from: whoFrom(request) });
      return json(r);
    } catch (e) {
      return json({ error: "Something went wrong: " + (e && e.message) }, 500);
    }
  }
  if (route === "events/tour" && request.method === "POST") {
    try {
      const body = await request.json();
      const r = await saveTour(env, body || {});
      if (r.error) return json({ error: r.error }, r.status || 400);
      await logChange(env, { kind: "submission", summary: (body.tour ? "Edited tour: " : "Created tour: ") + r.title, from: whoFrom(request) });
      return json(r);
    } catch (e) {
      return json({ error: "Something went wrong: " + (e && e.message) }, 500);
    }
  }
  if ((route === "events/approve" || route === "events/remove") && request.method === "POST") {
    try {
      const body = await request.json();
      const action = route.split("/")[1];
      const r = await changeEvent(env, action, String(body.id || ""), String(body.tour || ""));
      if (r.error) return json({ error: r.error }, r.status || 400);
      await logChange(env, { kind: "submission", summary: (action === "approve" ? "Approved " : "Removed ") + (body.tour ? "tour: " : "event: ") + r.title, from: whoFrom(request) });
      return json(r);
    } catch (e) {
      return json({ error: "Something went wrong: " + (e && e.message) }, 500);
    }
  }

  // Takedown requests (Artists > Takedown Requests), see takedown.js.
  if (route === "takedowns" && request.method === "GET") {
    try {
      return json(await describeTakedowns(env));
    } catch (e) {
      return json({ error: "Couldn't read the takedown requests: " + (e && e.message) }, 500);
    }
  }
  if (route === "takedowns/proof" && request.method === "GET") return takedownProof(env, url.searchParams.get("id") || "");
  if (route === "takedowns/dismiss" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    try {
      const r = await dismissTakedown(env, typeof body.id === "string" ? body.id : "");
      if (r.error) return json({ error: r.error }, r.status || 400);
      await logChange(env, { kind: "submission", summary: "Cleared takedown request" + (r.username ? ": " + r.username : ""), from: whoFrom(request) });
      return json(r);
    } catch (e) {
      return json({ error: "Something went wrong: " + (e && e.message) }, 500);
    }
  }

  // Editable page text (the "Text" tab). Original wording lives in the page HTML; edits are stored in R2 (see text.js).
  if (route === "text" && request.method === "GET") return json(await describeText(env));
  if (route === "text" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > 256 * 1024) return json({ error: "That's too much text at once." }, 413);
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }
    const r = await saveText(env, body, { from: whoFrom(request), note: cleanNote(body, "Edited the page text") });
    if (r.error) return json({ error: r.error }, r.status || 400);
    return json(await describeText(env));
  }

  // Dropdowns on the Radio page's music buttons (the "Radio menus" tab), see menus.js.
  if (route === "menus" && request.method === "GET") return json(await describeMenus(env));
  if (route === "menus" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > 64 * 1024) return json({ error: "That's too much at once." }, 413);
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }
    const r = await saveMenus(env, body, { from: whoFrom(request) });
    if (r.error) return json({ error: r.error }, r.status || 400);
    return json(await describeMenus(env));
  }

  // Artist spotlight queue (the "Spotlight" tab), see spotlight.js.
  if (route === "spotlight" && request.method === "GET") return json(await describeSpotlight(env, url));
  if (route === "spotlight" && request.method === "POST") {
    if (Number(request.headers.get("content-length") || 0) > 16 * 1024) return json({ error: "That's too much at once." }, 413);
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }
    const r = await saveSpotlight(env, body, { from: whoFrom(request), url });
    if (r.error) return json({ error: r.error }, r.status || 400);
    return json(await describeSpotlight(env, url));
  }
  // an artist's picture, uploaded before the entry is saved; the entry refers to it by the path returned here
  if (route === "spotlight/image" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > SPOT_MAX) return json({ error: `File is too big (limit ${Math.round(SPOT_MAX / MB)} MB).` }, 413);
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return json({ error: "Empty file." }, 400);
    if (buf.byteLength > SPOT_MAX) return json({ error: `File is too big (limit ${Math.round(SPOT_MAX / MB)} MB).` }, 413);
    const bytes = new Uint8Array(buf);
    const kind = sniff(bytes);
    if (!kind || !SPOT_KINDS.includes(kind)) return json({ error: "That isn't a picture file (PNG, JPG, WEBP, GIF or SVG)." }, 415);
    if (kind === "svg" && BAD_SVG.test(new TextDecoder().decode(bytes))) return json({ error: "That SVG contains scripts or embedded objects, which aren't allowed." }, 415);
    const name = (request.headers.get("x-filename") || "").replace(/[^\w .()-]/g, "").slice(0, 80);
    const r = await putSpotlightImage(env, buf, kind, MIME[kind], name);
    await overrides(env, true);
    return json({ ok: true, path: r.path });
  }

  // a custom picture for an artist, uploaded from the artist form; the form puts this site's address for it in the "Custom picture link" box
  if (route === "artist/image" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > PIC_MAX) return json({ error: `File is too big (limit ${Math.round(PIC_MAX / MB)} MB).` }, 413);
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return json({ error: "Empty file." }, 400);
    if (buf.byteLength > PIC_MAX) return json({ error: `File is too big (limit ${Math.round(PIC_MAX / MB)} MB).` }, 413);
    const kind = sniff(new Uint8Array(buf));
    if (!kind || !PIC_KINDS.includes(kind)) return json({ error: "That isn't a picture file (PNG, JPG, WEBP or GIF)." }, 415);
    const name = (request.headers.get("x-filename") || "").replace(/[^\w .()-]/g, "").slice(0, 80);
    const r = await putArtistPicture(env, buf, kind, MIME[kind], name);
    await overrides(env, true);
    return json({ ok: true, path: r.path });
  }

  // the Files tab: everything in the R2 bucket (see files.js)
  if (route === "files" && request.method === "GET") return json(await listFiles(env));
  if (route === "file" && request.method === "GET") return serveFile(request, env);
  if (route === "files/delete" && request.method === "POST") {
    let body = null;
    try {
      body = await request.json();
    } catch (_) {}
    const r = await deleteFiles(env, body, whoFrom(request));
    if (r.error) return json({ error: r.error }, r.status || 400);
    await overrides(env, true);
    return json(r);
  }

  // Site theme (the "Theme" tab): which look the site has. Stored in R2, applied to every page by the Worker (see theme.js).
  if (route === "theme" && request.method === "GET") return json(await describeTheme(env));
  // a picture for a theme (sent by the theme editor when the theme is saved); the theme itself refers to it by the path returned here
  if (route === "theme/image" && request.method === "PUT") {
    if (Number(request.headers.get("content-length") || 0) > IMAGE_MAX) return json({ error: `File is too big (limit ${Math.round(IMAGE_MAX / MB)} MB).` }, 413);
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return json({ error: "Empty file." }, 400);
    if (buf.byteLength > IMAGE_MAX) return json({ error: `File is too big (limit ${Math.round(IMAGE_MAX / MB)} MB).` }, 413);
    const bytes = new Uint8Array(buf);
    const kind = sniff(bytes);
    if (!kind || !IMAGE_KINDS.includes(kind)) return json({ error: "That isn't a picture file (PNG, JPG, WEBP, GIF or SVG)." }, 415);
    if (kind === "svg" && BAD_SVG.test(new TextDecoder().decode(bytes))) return json({ error: "That SVG contains scripts or embedded objects, which aren't allowed." }, 415);
    const name = (request.headers.get("x-filename") || "").replace(/[^\w .()-]/g, "").slice(0, 80);
    const r = await putThemeImage(env, url.searchParams.get("slot") || "", buf, kind, MIME[kind], name);
    if (r.error) return json({ error: r.error }, r.status || 400);
    await overrides(env, true);
    return json({ ok: true, path: r.path });
  }
  if (route === "theme" && (request.method === "PUT" || request.method === "POST")) {
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ error: "Bad request" }, 400);
    }
    // PUT makes a theme live; POST creates, edits, deletes or resets one.
    const r = await (request.method === "PUT" ? saveTheme : editTheme)(env, body, { from: whoFrom(request) });
    if (r.error) return json({ error: r.error }, r.status || 400);
    return json({ ...(await describeTheme(env)), saved: r.id });
  }

  // Save history: the kept versions of artists.json / text.json, and putting one back. Plus the change log.
  if (route === "history" && request.method === "GET") {
    const kind = url.searchParams.get("kind") || "";
    if (!isKind(kind)) return json({ error: "Unknown history" }, 404);
    const id = url.searchParams.get("id");
    if (id) {
      const v = await getVersion(env, kind, id);
      return v ? json(v) : json({ error: "That version is no longer kept." }, 404);
    }
    return json({ kind, versions: await listVersions(env, kind) });
  }
  if (route === "history/restore" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    if (!isKind(body.kind) || typeof body.id !== "string") return json({ error: "Bad request" }, 400);
    const v = await getVersion(env, body.kind, body.id);
    if (!v) return json({ error: "That version is no longer kept." }, 404);
    const when = v.at ? v.at.slice(0, 16).replace("T", " ") + " UTC" : "an earlier save";
    const note = { summary: "Restored the " + (body.kind === "artists" ? "artist list" : "page text") + " to the version from " + when, details: [] };
    const ctx = { from: whoFrom(request), note, logKind: "restore" };
    const r = body.kind === "artists" ? await restoreArtists(env, v.data, ctx) : await restoreText(env, v.data, ctx);
    if (r.error) return json({ error: r.error }, r.status || 400);
    return json(body.kind === "artists" ? await describeArtists(env, url) : await describeText(env));
  }
  if (route === "analytics" && request.method === "GET") return json(await describeAnalytics(env, url.searchParams.get("days")));
  if (route === "changelog" && request.method === "GET") return json({ entries: (await readLog(env)).reverse() });

  const asset = BY_PATH.get(url.searchParams.get("path") || "");

  if (route === "original" && request.method === "GET") {
    if (!asset) return json({ error: "Unknown asset" }, 404);
    // ASSETS bypasses this Worker, so this always returns the file that shipped with the site.
    const r = await env.ASSETS.fetch(new Request(new URL("/" + asset.path, url), { method: "GET" }));
    return new Response(r.body, { status: r.status, headers: { "content-type": r.headers.get("content-type") || "application/octet-stream", "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "sandbox" } });
  }

  if (route === "asset" && (request.method === "PUT" || request.method === "DELETE")) {
    if (!asset) return json({ error: "Unknown asset" }, 404);
    if (request.method === "DELETE") {
      await env.ASSET_STORE.delete(PREFIX + asset.path);
      const ov = await overrides(env, true);
      await logChange(env, { kind: "image", summary: "Restored the original " + asset.label, from: whoFrom(request) });
      return json({ ok: true, asset: describe(asset, ov) });
    }
    const len = Number(request.headers.get("content-length") || 0);
    if (len > asset.max) return json({ error: `File is too big (limit ${Math.round(asset.max / MB)} MB).` }, 413);
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return json({ error: "Empty file." }, 400);
    if (buf.byteLength > asset.max) return json({ error: `File is too big (limit ${Math.round(asset.max / MB)} MB).` }, 413);
    const bytes = new Uint8Array(buf);
    const kind = sniff(bytes);
    if (!kind || !asset.kinds.includes(kind))
      return json({ error: `That isn't a ${asset.kinds.map((k) => "." + k).join(" / ")} file.` }, 415);
    if (kind === "svg" && BAD_SVG.test(new TextDecoder().decode(bytes)))
      return json({ error: "That SVG contains scripts or embedded objects, which aren't allowed." }, 415);
    const name = (request.headers.get("x-filename") || "").replace(/[^\w .()-]/g, "").slice(0, 80);
    await env.ASSET_STORE.put(PREFIX + asset.path, buf, {
      httpMetadata: { contentType: MIME[kind] },
      customMetadata: { type: MIME[kind], name },
    });
    const ov = await overrides(env, true);
    await logChange(env, { kind: "image", summary: "Swapped " + asset.label + (name ? " (" + name + ")" : ""), from: whoFrom(request) });
    return json({ ok: true, asset: describe(asset, ov) });
  }

  return json({ error: "Not found" }, 404);
}
