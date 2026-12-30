// GET /manifest.webmanifest: what a phone needs to put the site on its home screen as an app.
// The colours follow the theme. The icons are files, so they can be swapped in the admin panel.
import { barColor, loadTheme } from "./theme.js";

const icon = (name, size, purpose) => ({
  src: "/assets/icons/" + name,
  sizes: size + "x" + size,
  type: "image/png",
  purpose,
});
const page = (name, url) => ({ name, url, icons: [icon("app-192.png", 192, "any")] });

export async function serveManifest(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD")
    return new Response("Method not allowed", { status: 405 });
  const color = barColor(await loadTheme(env));
  const app = {
    id: "/",
    name: "The Furrest",
    short_name: "Furrest",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: color,
    theme_color: color,
    icons: [
      icon("app-192.png", 192, "any"),
      icon("app-512.png", 512, "any"),
      icon("app-round.png", 512, "maskable"), // room around it for round icons
    ],
    shortcuts: [page("Feed", "/feed/"), page("Radio", "/music/"), page("Events", "/music/events/")],
  };
  return new Response(request.method === "HEAD" ? null : JSON.stringify(app), {
    headers: { "content-type": "application/manifest+json", "cache-control": "public, no-cache" },
  });
}
