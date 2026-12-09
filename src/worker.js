import { onRequestPost, onRequest } from "./request.js";
import { handleAdmin, handleAsset } from "./admin.js";
import { loadText, applyText } from "./text.js";
import { serveArtists } from "./artists.js";
import { onSubmitPost, onSubmitOther } from "./submissions.js";
import { servePublicProfile } from "./profiles.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/request") {
      return request.method === "POST" ? onRequestPost({ request, env }) : onRequest();
    }
    if (url.pathname === "/api/submit") {
      return request.method === "POST" ? onSubmitPost({ request, env }) : onSubmitOther();
    }
    if (url.pathname === "/api/artist" && request.method === "GET" && env.ASSET_STORE) return servePublicProfile(request, env);
    const admin = await handleAdmin(request, env);
    if (admin) return admin;
    // Swapped files (admin panel) are served from R2; everything else comes from the static files.
    if (url.pathname.startsWith("/assets/")) return handleAsset(request, env);

    // The artist list for the Music Index, with the admin panel's additions and removals applied.
    if (url.pathname === "/js/data/artists.js" && request.method === "GET" && env.ASSET_STORE) return serveArtists(request, env);

    let res = await env.ASSETS.fetch(request);
    if (request.method !== "GET" || !env.ASSET_STORE) return res;

    // Pages: apply the text edits made in the admin panel (Text tab), if there are any.
    const edits = await loadText(env);
    if (!Object.keys(edits).length) return res;
    if (res.status === 304 && /text\/html/i.test(request.headers.get("accept") || "")) {
      // The browser's cached copy may be from before an edit, so ask for the page again without the "unchanged?" headers.
      const h = new Headers(request.headers);
      h.delete("if-none-match");
      h.delete("if-modified-since");
      res = await env.ASSETS.fetch(new Request(request.url, { method: "GET", headers: h }));
    }
    if (!/text\/html/i.test(res.headers.get("content-type") || "")) return res;
    return applyText(res, edits);
  },
};
