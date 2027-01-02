import { onEvents, onMyEvents, serveEventImage, eventPreview } from "./events.js";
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
import { serveManifest } from "./manifest.js";
import { serveSitemap, serveRobots } from "./sitemap.js";
import { onLogin, onAccount, loginsFor, onlyLogins, isLoginPage, known } from "./accounts.js";
import { newAddress, onFeed } from "./feed.js";
import { track, isPageView } from "./analytics.js";

// Names for the Radio page buttons (data-l keys). Anything else is counted by the site it links to.
const RADIO_LINKS = {
  "radio.btn.spotify.url": "Spotify playlist",
  "radio.btn.ytm.url": "YouTube Music playlist",
  "radio.btn.bsky.url": "Follow artists (Bluesky)",
  "radio.spot.card.url": "Spotlight: artist name",
};

// Dropdown items report themselves as "menu:<button>:<option name>".
function radioLinkName(key, host) {
  const match = /^menu:(spotify|ytm):(.+)$/.exec(key || "");
  if (match)
    return (match[1] === "spotify" ? "Spotify: " : "YouTube Music: ") + match[2].slice(0, 60);
  return RADIO_LINKS[key] || host || "other";
}

const handle = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isAdmin = () => authed(request, env);
    // furryradio.com leads to the Radio page, any other address there to the same one here
    if (/^(www\.)?furryradio\.com$/i.test(url.hostname)) {
      const path = url.pathname === "/" ? "/music" : url.pathname;
      return Response.redirect("https://furrest.net" + path + url.search, 302);
    }

    // /radio moved to /music. Old links are out there (shared artists, request forms), so this
    // redirect has to stay.
    const old = /^\/radio(\/.*)?$/i.exec(url.pathname);
    if ((request.method === "GET" || request.method === "HEAD") && old) {
      let rest = (old[1] || "").toLowerCase();
      if (/^\/(index|request|index\/request)$/.test(rest)) rest += "/";
      url.pathname = "/music" + rest;
      return Response.redirect(url.toString(), 301);
    }

    // the events were at /music/events, and shared links still lead there
    const events = /^\/music\/events(\/.*)?$/i.exec(url.pathname);
    if ((request.method === "GET" || request.method === "HEAD") && events) {
      url.pathname = "/events" + (events[1] || "/").toLowerCase();
      return Response.redirect(url.toString(), 301);
    }

    // /Music/Index -> /music/index: the files are all lower case
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      /^\/(music|feed|notifications|bookmarks|search|reports|rules|home|events|admin|index\.html)(\/|$)/i.test(
        url.pathname
      ) &&
      /[A-Z]/.test(url.pathname)
    ) {
      url.pathname = url.pathname.toLowerCase();
      return Response.redirect(url.toString(), 301);
    }

    // only the first part: names and invite codes keep their capitals
    const first = /^\/(login|join|user|profile|artist)(?=\/|$)/i.exec(url.pathname);
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      first &&
      /[A-Z]/.test(first[0])
    ) {
      url.pathname = first[0].toLowerCase() + url.pathname.slice(first[0].length);
      return Response.redirect(url.toString(), 301);
    }

    // where profiles were at first
    if (url.pathname.startsWith("/user/") && /^(GET|HEAD)$/.test(request.method)) {
      url.pathname = "/profile/" + url.pathname.slice(6);
      return Response.redirect(url.toString(), 301);
    }

    // for search engines (sitemap.js)
    if (url.pathname === "/sitemap.xml") return serveSitemap(request, env);
    if (url.pathname === "/manifest.webmanifest") return serveManifest(request, env);
    if (url.pathname === "/robots.txt") return serveRobots(request);

    // The artist link-preview banner (see banners.js).
    if (url.pathname === BANNER_PATH) return serveBanner(request, env);
    if (url.pathname === "/api/request") {
      return request.method === "POST" ? onRequestPost({ request, env, isAdmin }) : onRequest();
    }
    if (url.pathname === "/api/blacklist" && request.method === "GET")
      return blacklistLookup(request, env);
    if (url.pathname === "/api/submit") {
      return request.method === "POST" ? onSubmitPost({ request, env, isAdmin }) : onSubmitOther();
    }
    if (url.pathname === "/api/events/mine") return onMyEvents(request, env, isAdmin);
    if (url.pathname === "/api/events") return onEvents(request, env, isAdmin);
    if (url.pathname === "/api/events/banner" || url.pathname === "/api/events/icon")
      return serveEventImage(request, env, isAdmin);
    if (/^\/(login|join)(\/|$)/.test(url.pathname)) {
      const answer = await onLogin(request, env, isAdmin);
      if (answer) return answer;
    }
    if (/^\/api\/(account(\/[a-z]+)?|user(\/(icon|banner))?)$/.test(url.pathname))
      return onAccount(request, env, isAdmin);
    if (
      /^\/api\/feed(\/[a-z]+|\/clip\/[0-9a-z]{24}(-\d)?\.mp4|\/video\/[0-9a-z]{24}\.(mp4|webm))?$/.test(
        url.pathname
      )
    )
      return onFeed(request, env, isAdmin);
    if (url.pathname === "/api/takedown") {
      return request.method === "POST"
        ? onTakedownPost({ request, env, isAdmin })
        : onTakedownOther();
    }
    if (url.pathname === "/api/picfind" && request.method === "POST")
      return onPublicPicfind({ request, env, isAdmin });
    if (url.pathname === "/api/artist" && request.method === "GET" && env.ASSET_STORE)
      return servePublicProfile(request, env);
    if (url.pathname === "/api/playlist" && request.method === "GET" && env.ASSET_STORE)
      return servePlaylist(request, env);

    const admin = await handleAdmin(request, env);
    if (admin) return admin;

    // swapped files come from R2, the rest from the static files
    if (url.pathname.startsWith("/assets/")) return handleAsset(request, env);

    // the artist list with the admin panel's edits applied
    if (url.pathname === "/js/data/artists.js" && request.method === "GET" && env.ASSET_STORE)
      return serveArtists(request, env);

    // /artist/<name> is the Music Index with that profile open, /events/<number> the Events
    // page with that event open. Always built fresh, so the link preview is up to date.
    const artistPath = /^\/artist\/[^/]+\/?$/i.test(url.pathname);
    const eventPath = /^\/events\/\d+\/?$/.test(url.pathname);
    // the Events page with its request form open
    const askPath = /^\/events\/request\/?$/.test(url.pathname);
    // the Artist Index with someone's profile open (accounts.js)
    const userPath = /^\/profile\/[\w-]+\/?$/.test(url.pathname);
    // the Feed with the login window open
    const loginPath = isLoginPage(url);
    // the Feed with one post open
    const feedPath = /^\/(notifications|bookmarks|search|reports)\/?$/.test(url.pathname);
    const postPath = /^\/profile\/(?:[\w-]+\/)?status\/[1-9]\d{7,11}(\/(quotes|reposts))?\/?$/.test(
      url.pathname
    );
    // the Feed with someone's followers, or who they follow
    const crowdPath = /^\/profile\/[\w-]+\/(followers|following)\/?$/.test(url.pathname);
    const oldPost = /^\/(?:feed\/([0-9a-z]{13})|profile\/status\/([1-9]\d{7,11}))\/?$/.exec(
      url.pathname
    );
    if (oldPost && /^(GET|HEAD)$/.test(request.method) && env.ASSET_STORE) {
      const now = await newAddress(env, oldPost[1] || oldPost[2]).catch(() => "");
      if (now) return Response.redirect(url.origin + now, 302); // the name in it can change
    }
    const deepPath =
      artistPath || userPath || eventPath || askPath || loginPath || postPath || crowdPath || feedPath;
    let assetReq = embedRequest(request);
    if (deepPath && (request.method === "GET" || request.method === "HEAD")) {
      const page = new URL(request.url);
      page.pathname =
        artistPath || userPath
          ? "/music/index/"
          : loginPath || postPath || crowdPath || feedPath
            ? "/feed/"
            : "/events/";
      page.search = "";
      const headers = new Headers(request.headers);
      headers.delete("if-none-match");
      headers.delete("if-modified-since");
      assetReq = new Request(page.toString(), { method: request.method, headers });
    }

    // read all the saved settings in parallel (none of these throws)
    const saved =
      request.method === "GET"
        ? Promise.all([
            loadTheme(env),
            env.ASSET_STORE ? loadText(env) : {},
            loadMenus(env),
            env.ASSET_STORE
              ? loadSpotlight(env).then(async (data) => {
                  const entry = liveEntry(data);
                  if (entry) await loadProfiles(env);
                  return entry;
                })
              : null, // the live artist's picture is in the profiles
            isArtistLink(request) && loadArtists(env), // kept for addEmbed below
          ])
        : null;

    const event =
      request.method === "GET" && eventPath
        ? eventPreview(env, Number(url.pathname.split("/")[2])).catch(() => undefined) // unknown, not missing
        : null;
    let res = await env.ASSETS.fetch(assetReq);
    if (request.method !== "GET") return res;
    if (res.status !== 304 && !/text\/html/i.test(res.headers.get("content-type") || ""))
      return res; // not a page: nothing below applies

    // the login button, for those who can use it
    const logins = await loginsFor(request, env, isAdmin);

    // theme first, then text edits, menus and the spotlight
    const [theme, edits, menus, live] = await saved;
    const hasText = Object.keys(edits).length > 0;
    const hasMenus = Object.keys(menus).length > 0;
    let spot = live;

    // Preview button on the Spotlight tab (admin only)
    if (url.searchParams.has("spprev") && (await authed(request, env)))
      spot = previewEntry(url.searchParams) || spot;
    if (
      res.status === 304 &&
      (hasText || hasMenus || spot || logins || changesPages(theme)) &&
      /text\/html/i.test(request.headers.get("accept") || "")
    ) {
      // The cached copy may predate a theme, text or menu change: ask again without the etag.
      const headers = new Headers(request.headers);
      headers.delete("if-none-match");
      headers.delete("if-modified-since");
      res = await env.ASSETS.fetch(
        deepPath
          ? new Request(assetReq.url, { method: "GET", headers })
          : new Request(request.url, { method: "GET", headers })
      );
    }

    if (/text\/html/i.test(res.headers.get("content-type") || "")) {
      res = applyTheme(res, theme);
      if (hasText) res = applyText(res, edits);
      if (hasMenus) res = applyMenus(res, menus);
      if (spot) res = await applySpotlight(res, spot, env);
      if (/^\/privacy(\/|$)/.test(url.pathname)) res = onlyLogins(res, env);
      if (logins) {
        res = new HTMLRewriter()
          .on("html", { element: (el) => void el.setAttribute("data-login", logins) })
          .transform(res);
        // not everyone gets this page, so it isn't kept
        res = new Response(res.body, res);
        res.headers.delete("etag");
        res.headers.set("cache-control", "private, no-store");
        // from now on the button shows on the other pages too
        if (loginPath) res.headers.append("set-cookie", known(request));
      }
    }

    // these pages use a file from another folder, so <base> has to point at the site root
    if (
      deepPath &&
      res.status === 200 &&
      /text\/html/i.test(res.headers.get("content-type") || "")
    ) {
      const html = (await res.text()).replace(/<base href="[^"]*" \/>/i, '<base href="/" />');
      const headers = new Headers(res.headers);
      headers.delete("content-length");
      headers.delete("etag");
      headers.set("cache-control", logins ? "private, no-store" : "no-cache");
      res = new Response(html, { status: 200, headers });
    }

    // link previews, see embed.js
    if (res.status === 200 && /text\/html/i.test(res.headers.get("content-type") || ""))
      res = await addEmbed(res, request, env, event);
    return res;
  },
};

// Counts page views and form posts (analytics.js) around the handler above.
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // page switches without a reload are reported here, same-site only
    if (url.pathname === "/api/hit" && request.method === "POST") {
      if (/[?&]vedit=/.test(request.headers.get("referer") || ""))
        return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });

      const VIEWS = {
        radio: "/music",
        rules: "/rules",
        feed: "/feed",
        music: "/music/index",
        events: "/events",
      };
      const query = url.searchParams;
      const view = VIEWS[query.get("v")];
      let sameSite = false;
      try {
        sameSite =
          new URL(request.headers.get("origin") || request.headers.get("referer") || "").host ===
          url.host;
      } catch (_) {}

      if (sameSite && view) ctx.waitUntil(track(request, env, "view", 200, view));
      // link clicks: from an artist in the index, or a Radio page button
      else if (sameSite && query.get("c") === "artist" && query.get("n"))
        ctx.waitUntil(
          track(request, env, "artistlink", 200, {
            name: query.get("n"),
            platform: query.get("p") || "?",
          })
        );
      else if (sameSite && query.get("c") === "radio")
        ctx.waitUntil(
          track(request, env, "radiolink", 200, radioLinkName(query.get("l"), query.get("h")))
        );

      return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
    }

    // "later": what can go on after the answer was sent
    const res = await handle.fetch(request, { ...env, later: (work) => ctx.waitUntil(work) });
    try {
      let kind = "";
      if (request.method === "POST" && url.pathname === "/api/request") kind = "request";
      else if (request.method === "POST" && url.pathname === "/api/submit") kind = "submit";
      else if (isPageView(request, url, res)) kind = "view";
      if (
        request.method === "GET" &&
        url.pathname === "/api/artist" &&
        res.status < 400 &&
        !url.searchParams.has("quiet")
      ) {
        const name = (url.searchParams.get("name") || "").trim();
        if (name) ctx.waitUntil(track(request, env, "artist", res.status, name));
      }

      if (kind) ctx.waitUntil(track(request, env, kind, res.status));
    } catch (_) {}

    return res;
  },
};
