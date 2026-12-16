import { onRequestPost, onRequest } from "./request.js";

import { handleAdmin, handleAsset } from "./admin.js";

import { loadText, applyText } from "./text.js";

import { loadMenus, applyMenus } from "./menus.js";

import { loadTheme, applyTheme, changesPages } from "./theme.js";

import { serveArtists } from "./artists.js";

import { onSubmitPost, onSubmitOther } from "./submissions.js";

import { blacklistLookup } from "./blocklist.js";

import { servePublicProfile } from "./profiles.js";

import { embedRequest, addEmbed } from "./embed.js";

import { serveBanner, BANNER_PATH } from "./banners.js";

import { track, isPageView } from "./analytics.js";

const RADIO_LINKS = {
  "radio.btn.spotify.url": "Spotify playlist",
  "radio.btn.ytm.url": "YouTube Music playlist",
  "radio.btn.bsky.url": "Follow artists (Bluesky)",
  "radio.spot.listen.url": "Spotlight: Listen",
  "radio.spot.follow.url": "Spotlight: Follow"
};

function radioLinkName(key, host) {
  const m = /^menu:(spotify|ytm):(.+)$/.exec(key || "");
  if (m) return (m[1] === "spotify" ? "Spotify: " : "YouTube Music: ") + m[2].slice(0, 60);
  return RADIO_LINKS[key] || host || "other";
}

const handle = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if ((request.method === "GET" || request.method === "HEAD") && /^\/(radio|rules|home|admin|index\.html)(\/|$)/i.test(url.pathname) && /[A-Z]/.test(url.pathname)) {
      url.pathname = url.pathname.toLowerCase();
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname === BANNER_PATH) return serveBanner(request, env);
    if (url.pathname === "/api/request") {
      return request.method === "POST" ? onRequestPost({
        request: request,
        env: env
      }) : onRequest();
    }
    if (url.pathname === "/api/blacklist" && request.method === "GET") return blacklistLookup(request, env);
    if (url.pathname === "/api/submit") {
      return request.method === "POST" ? onSubmitPost({
        request: request,
        env: env
      }) : onSubmitOther();
    }
    if (url.pathname === "/api/artist" && request.method === "GET" && env.ASSET_STORE) return servePublicProfile(request, env);
    const admin = await handleAdmin(request, env);
    if (admin) return admin;
    if (url.pathname.startsWith("/assets/")) return handleAsset(request, env);
    if (url.pathname === "/js/data/artists.js" && request.method === "GET" && env.ASSET_STORE) return serveArtists(request, env);
    let res = await env.ASSETS.fetch(embedRequest(request));
    if (request.method !== "GET") return res;
    const theme = await loadTheme(env);
    const edits = env.ASSET_STORE ? await loadText(env) : {};
    const hasText = Object.keys(edits).length > 0;
    const menus = await loadMenus(env);
    const hasMenus = Object.keys(menus).length > 0;
    if (res.status === 304 && (hasText || hasMenus || changesPages(theme)) && /text\/html/i.test(request.headers.get("accept") || "")) {
      const h = new Headers(request.headers);
      h.delete("if-none-match");
      h.delete("if-modified-since");
      res = await env.ASSETS.fetch(new Request(request.url, {
        method: "GET",
        headers: h
      }));
    }
    if (/text\/html/i.test(res.headers.get("content-type") || "")) {
      res = applyTheme(res, theme);
      if (hasText) res = applyText(res, edits);
      if (hasMenus) res = applyMenus(res, menus);
    }
    if (res.status === 200 && /text\/html/i.test(res.headers.get("content-type") || "")) res = await addEmbed(res, request, env);
    return res;
  }
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/hit" && request.method === "POST") {
      const VIEWS = {
        home: "/",
        radio: "/radio",
        rules: "/rules",
        music: "/radio/index"
      };
      const q = url.searchParams, v = VIEWS[q.get("v")];
      let same = false;
      try {
        same = new URL(request.headers.get("origin") || request.headers.get("referer") || "").host === url.host;
      } catch (_) {}
      if (same && v) ctx.waitUntil(track(request, env, "view", 200, v)); else if (same && q.get("c") === "artist" && q.get("n")) ctx.waitUntil(track(request, env, "artistlink", 200, {
        name: q.get("n"),
        platform: q.get("p") || "?"
      })); else if (same && q.get("c") === "radio") ctx.waitUntil(track(request, env, "radiolink", 200, radioLinkName(q.get("l"), q.get("h"))));
      return new Response(null, {
        status: 204,
        headers: {
          "cache-control": "no-store"
        }
      });
    }
    const res = await handle.fetch(request, env);
    try {
      let kind = "";
      if (request.method === "POST" && url.pathname === "/api/request") kind = "request"; else if (request.method === "POST" && url.pathname === "/api/submit") kind = "submit"; else if (isPageView(request, url, res)) kind = "view";
      if (request.method === "GET" && url.pathname === "/api/artist" && res.status < 400) {
        const n = (url.searchParams.get("name") || "").trim();
        if (n) ctx.waitUntil(track(request, env, "artist", res.status, n));
      }
      if (kind) ctx.waitUntil(track(request, env, kind, res.status));
    } catch (_) {}
    return res;
  }
};
