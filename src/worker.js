import { onEvents, serveEventImage, eventPreview } from "./events.js";
import { onRequestPost, onRequest } from "./request.js";
import { handleAdmin, handleAsset, authed } from "./admin.js";
import { loadText, applyText } from "./text.js";
import { loadMenus, applyMenus } from "./menus.js";
import { loadSpotlight, liveEntry, applySpotlight, previewEntry } from "./spotlight.js";
import { loadTheme, applyTheme, changesPages } from "./theme.js";
import { serveArtists, loadArtists } from "./artists.js";
import { onSubmitPost, onSubmitOther } from "./submissions.js";
import { onTakedownPost, onTakedownOther } from "./takedown.js";
import { onPublicPicfind } from "./picfind.js";
import { blacklistLookup } from "./blocklist.js";
import { servePublicProfile, servePlaylist, loadProfiles } from "./profiles.js";
import { embedRequest, addEmbed, isArtistLink } from "./embed.js";
import { serveBanner, BANNER_PATH } from "./banners.js";
import { track, isPageView } from "./analytics.js";

// Friendly names for the Radio page buttons (the page's data-l keys). Anything else shows as the site it links to.
const RADIO_LINKS = {
  "radio.btn.spotify.url": "Spotify playlist",
  "radio.btn.ytm.url": "YouTube Music playlist",
  "radio.btn.bsky.url": "Follow artists (Bluesky)",
  "radio.spot.card.url": "Spotlight: artist name",
};

// Dropdown items report themselves as "menu:<button>:<option name>".
function radioLinkName(key, host) {
  const m = /^menu:(spotify|ytm):(.+)$/.exec(key || "");
  if (m) return (m[1] === "spotify" ? "Spotify: " : "YouTube Music: ") + m[2].slice(0, 60);
  return RADIO_LINKS[key] || host || "other";
}

const handle = {
  async fetch(request, env) {
    const url = new URL(request.url);
    // The Radio page moved from /radio to /music (and the Music Index from /radio/index to /music/index). Every old address, with any capitals,
    // trailing slash or ?query (shared artist links, request forms), goes to its new address with a permanent redirect. Keep this rule for good.
    const old = /^\/radio(\/.*)?$/i.exec(url.pathname);
    if ((request.method === "GET" || request.method === "HEAD") && old) {
      let rest = (old[1] || "").toLowerCase();
      if (/^\/(index|request|index\/request)$/.test(rest)) rest += "/";
      url.pathname = "/music" + rest;
      return Response.redirect(url.toString(), 301);
    }
    // Capitals in a page address don't matter: /Music/Index and /RULES go to /music/index and /rules (the files are all lower case). The ?query stays as it is.
    if ((request.method === "GET" || request.method === "HEAD") && /^\/(music|rules|home|events|admin|index\.html)(\/|$)/i.test(url.pathname) && /[A-Z]/.test(url.pathname)) {
      url.pathname = url.pathname.toLowerCase();
      return Response.redirect(url.toString(), 301);
    }
    // The artist link-preview banner (see banners.js).
    if (url.pathname === BANNER_PATH) return serveBanner(request, env);
    if (url.pathname === "/api/request") {
      return request.method === "POST" ? onRequestPost({ request, env }) : onRequest();
    }
    if (url.pathname === "/api/blacklist" && request.method === "GET") return blacklistLookup(request, env);
    if (url.pathname === "/api/submit") {
      return request.method === "POST" ? onSubmitPost({ request, env }) : onSubmitOther();
    }
    if (url.pathname === "/api/events") return onEvents(request, env);
    if (url.pathname === "/api/events/banner" || url.pathname === "/api/events/icon") return serveEventImage(request, env, () => authed(request, env));
    if (url.pathname === "/api/takedown") {
      return request.method === "POST" ? onTakedownPost({ request, env }) : onTakedownOther();
    }
    if (url.pathname === "/api/picfind" && request.method === "POST") return onPublicPicfind({ request, env });
    if (url.pathname === "/api/artist" && request.method === "GET" && env.ASSET_STORE) return servePublicProfile(request, env);
    if (url.pathname === "/api/playlist" && request.method === "GET" && env.ASSET_STORE) return servePlaylist(request, env);
    const admin = await handleAdmin(request, env);
    if (admin) return admin;
    // Swapped files (admin panel) are served from R2; everything else comes from the static files.
    if (url.pathname.startsWith("/assets/")) return handleAsset(request, env);

    // The artist list for the Music Index, with the admin panel's additions and removals applied.
    if (url.pathname === "/js/data/artists.js" && request.method === "GET" && env.ASSET_STORE) return serveArtists(request, env);

    // Artist links: /artist/<name> is the Music Index page with that artist's profile open (the old /music/index/?artist=<name> links keep working as they are).
    // Either kind is always built fresh (never answered "unchanged"), so its link preview matches the artist's current picture.
    const artistPath = /^\/artist\/[^/]+\/?$/i.test(url.pathname);
    // Event links: /music/events/<number> is the Events page with that event open.
    const eventPath = /^\/music\/events\/\d+\/?$/.test(url.pathname);
    const deepPath = artistPath || eventPath;
    let assetReq = embedRequest(request);
    if (deepPath && (request.method === "GET" || request.method === "HEAD")) {
      const page = new URL(request.url);
      page.pathname = eventPath ? "/music/events/" : "/music/index/";
      page.search = "";
      const h = new Headers(request.headers);
      h.delete("if-none-match");
      h.delete("if-modified-since");
      assetReq = new Request(page.toString(), { method: request.method, headers: h });
    }
    // The page's saved settings are read from R2 at the same time, not one after another (none of these throws).
    const saved = request.method === "GET" ? Promise.all([
      loadTheme(env),
      env.ASSET_STORE ? loadText(env) : {},
      loadMenus(env),
      env.ASSET_STORE ? loadSpotlight(env).then(async (d) => { const e = liveEntry(d); if (e) await loadProfiles(env); return e; }) : null, // the live artist's picture is in the profiles
      isArtistLink(request) && loadArtists(env), // kept for addEmbed below
    ]) : null;
    const event = request.method === "GET" && eventPath ? eventPreview(env, Number(url.pathname.split("/")[3])).catch(() => null) : null;
    let res = await env.ASSETS.fetch(assetReq);
    if (request.method !== "GET") return res;
    if (res.status !== 304 && !/text\/html/i.test(res.headers.get("content-type") || "")) return res; // not a page: nothing below applies

    // Pages: put the theme chosen in the admin panel on them (an unedited Standard is served as it is; see theme.js),
    // then apply the text edits made in the admin panel (Text tab), if there are any.
    const [theme, edits, menus, live] = await saved;
    const hasText = Object.keys(edits).length > 0;
    const hasMenus = Object.keys(menus).length > 0;
    let spot = live;
    // The admin panel's Spotlight "Preview" button: the page with the entry typed in the form on its card (admin only).
    if (url.searchParams.has("spprev") && (await authed(request, env))) spot = previewEntry(url.searchParams) || spot;
    if (res.status === 304 && (hasText || hasMenus || spot || changesPages(theme)) && /text\/html/i.test(request.headers.get("accept") || "")) {
      // The browser's cached copy may be from before a theme, text or menu change, so ask for the page again without the "unchanged?" headers.
      const h = new Headers(request.headers);
      h.delete("if-none-match");
      h.delete("if-modified-since");
      res = await env.ASSETS.fetch(deepPath ? new Request(assetReq.url, { method: "GET", headers: h }) : new Request(request.url, { method: "GET", headers: h }));
    }
    if (/text\/html/i.test(res.headers.get("content-type") || "")) {
      res = applyTheme(res, theme);
      if (hasText) res = applyText(res, edits);
      if (hasMenus) res = applyMenus(res, menus);
      if (spot) res = await applySpotlight(res, spot, env);
    }
    // The page file sits two folders deep, so its <base> points back to the site root; /artist/<name> is one folder deep and gets the root directly.
    if (deepPath && res.status === 200 && /text\/html/i.test(res.headers.get("content-type") || "")) {
      const html = (await res.text()).replace(/<base href="[^"]*" \/>/i, '<base href="/" />');
      const headers = new Headers(res.headers);
      headers.delete("content-length");
      headers.delete("etag");
      headers.set("cache-control", "no-cache");
      res = new Response(html, { status: 200, headers });
    }
    // Link previews (Discord, Bluesky, X, Telegram...): the shared artist's picture, name and genres, or the site's own image (see embed.js).
    if (res.status === 200 && /text\/html/i.test(res.headers.get("content-type") || "")) res = await addEmbed(res, request, env, event);
    return res;
  },
};

// Wraps the handler above so every page view and form post is counted (see analytics.js) without slowing the response.
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // The site switches pages without reloading, so the page reports those switches here (same-site only).
    if (url.pathname === "/api/hit" && request.method === "POST") {
      if (/[?&]vedit=/.test(request.headers.get("referer") || "")) return new Response(null, { status: 204, headers: { "cache-control": "no-store" } }); // the admin panel's visual editor preview is not a visit
      const VIEWS = { home: "/", radio: "/music", rules: "/rules", music: "/music/index" };
      const q = url.searchParams, v = VIEWS[q.get("v")];
      let same = false;
      try { same = new URL(request.headers.get("origin") || request.headers.get("referer") || "").host === url.host; } catch (_) {}
      if (same && v) ctx.waitUntil(track(request, env, "view", 200, v));
      // Link clicks: out from an artist in the Music Index, or from a button on the Radio page.
      else if (same && q.get("c") === "artist" && q.get("n")) ctx.waitUntil(track(request, env, "artistlink", 200, { name: q.get("n"), platform: q.get("p") || "?" }));
      else if (same && q.get("c") === "radio") ctx.waitUntil(track(request, env, "radiolink", 200, radioLinkName(q.get("l"), q.get("h"))));
      return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
    }
    const res = await handle.fetch(request, env);
    try {
      let kind = "";
      if (request.method === "POST" && url.pathname === "/api/request") kind = "request";
      else if (request.method === "POST" && url.pathname === "/api/submit") kind = "submit";
      else if (isPageView(request, url, res)) kind = "view";
      if (request.method === "GET" && url.pathname === "/api/artist" && res.status < 400 && !url.searchParams.has("quiet")) {
        const n = (url.searchParams.get("name") || "").trim();
        if (n) ctx.waitUntil(track(request, env, "artist", res.status, n));
      }
      if (kind) ctx.waitUntil(track(request, env, kind, res.status));
    } catch (_) {}
    return res;
  },
};
