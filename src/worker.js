import { onRequestPost, onRequest } from "./request.js";
import { handleAdmin, handleAsset } from "./admin.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/request") {
      return request.method === "POST" ? onRequestPost({ request, env }) : onRequest();
    }
    const admin = await handleAdmin(request, env);
    if (admin) return admin;
    // Swapped files (admin panel) are served from R2; everything else comes from the static files.
    if (url.pathname.startsWith("/assets/")) return handleAsset(request, env);
    return env.ASSETS.fetch(request);
  },
};
