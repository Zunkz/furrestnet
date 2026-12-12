// Link previews ("embeds"): when a link to the site is pasted into Discord, Bluesky, X, Telegram, Slack, iMessage... those apps read a
// few <meta> tags from the page. This adds them to every page the Worker serves:
//   - a shared artist link (/radio/index/?artist=Name) previews as that artist: their picture (custom picture, else Spotify's),
//     their name, genres and top songs;
//   - everything else, and artists with no picture yet, preview with the site's own image (assets/icons/embed.png, swappable
//     in the admin panel under Images & fonts).
// It only ever ADDS tags (any og:/twitter: tags already in the page are replaced), and if anything goes wrong the page is served as it was.
import { liveRows } from "./artists.js";
import { peekProfile } from "./profiles.js";

const MUSIC = /^\/radio\/index(?:\/(?:index\.html)?)?$/;
const DEFAULT_IMAGE = "/assets/icons/embed.png"; // 1200 x 630
const ACRONYMS = new Set(["EDM", "DNB", "IDM", "EBM", "DJ", "UK", "US", "OST", "VGM", "R&B", "LGBT", "NES"]);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unesc = (s) => String(s).replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const squash = (s) => String(s || "").replace(/\s+/g, " ").trim();
const nice = (g) => g.toLowerCase().replace(/[a-z0-9&]+/g, (w) => (ACRONYMS.has(w.toUpperCase()) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)));
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "\u2026" : s);

export const isArtistLink = (request) => {
  const u = new URL(request.url);
  return request.method === "GET" && MUSIC.test(u.pathname) && !!u.searchParams.get("artist");
};

/* A shared artist link is always built fresh: never answered "304 unchanged", so the preview matches the artist's current picture. */
export function embedRequest(request) {
  if (!isArtistLink(request)) return request;
  const h = new Headers(request.headers);
  h.delete("if-none-match");
  h.delete("if-modified-since");
  return new Request(request.url, { method: "GET", headers: h });
}

async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function tag(kind, key, value) {
  return '<meta ' + kind + '="' + key + '" content="' + esc(value) + '" />';
}

/* res = the page (HTML, 200). Returns it with the preview tags added. */
export async function addEmbed(res, request, env) {
  try {
    const html = await res.clone().text();
    const end = html.search(/<\/head>/i);
    if (end < 0) return res;
    const url = new URL(request.url);
    const origin = url.origin;

    const siteName = squash(unesc(((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || "")));
    const descTag = /<meta\s[^>]*name="description"[^>]*>/i.exec(html);
    const pageDesc = squash(unesc(((descTag && /content="([^"]*)"/i.exec(descTag[0])) || [])[1] || ""));

    let title = siteName || "The Furrest";
    let desc = pageDesc;
    let link = origin + url.pathname;
    let image = origin + DEFAULT_IMAGE, alt = title, card = "summary_large_image", size = true;

    if (isArtistLink(request)) {
      try {
        const q = squash(url.searchParams.get("artist")).slice(0, 120);
        const row = (await liveRows(env, request.url)).get(q.toLowerCase());
        if (row) {
          const name = row[0];
          const p = env.ASSET_STORE ? await peekProfile(env, name) : null;
          const genres = String(row[1] || "").split(",").map((g) => squash(g)).filter(Boolean).map(nice);
          const songs = p && Array.isArray(p.songs) ? p.songs.slice(0, 3).map((s) => squash(s.n)).filter(Boolean) : [];
          title = name + " \u00b7 Furry Music Index";
          desc = clip([genres.join(", "), songs.length ? "Top songs: " + songs.join(" \u00b7 ") : "", "Find " + name + " on The Furrest."].filter(Boolean).join(" \u2014 "), 200);
          link = origin + "/radio/index/?artist=" + encodeURIComponent(name);
          const pic = p && (p.pic || p.img);
          if (pic) {
            image = new URL(pic, origin).href; alt = "Picture of " + name; card = "summary"; size = false; // a square picture: a small card, not a banner
          } else alt = name + " on The Furrest";
        }
      } catch (_) {}
    }

    const tags = [
      tag("property", "og:type", "website"),
      tag("property", "og:site_name", siteName || "The Furrest"),
      tag("property", "og:title", title),
      desc && tag("property", "og:description", desc),
      tag("property", "og:url", link),
      tag("property", "og:image", image),
      tag("property", "og:image:alt", alt),
      size && tag("property", "og:image:width", "1200"),
      size && tag("property", "og:image:height", "630"),
      tag("name", "twitter:card", card),
      tag("name", "twitter:title", title),
      desc && tag("name", "twitter:description", desc),
      tag("name", "twitter:image", image),
      tag("name", "twitter:image:alt", alt),
    ].filter(Boolean).join("\n    ");

    const cleaned = html.replace(/<meta\s[^>]*(?:property|name)="(?:og|twitter):[^"]*"[^>]*>\s*/gi, "");
    const at = cleaned.search(/<\/head>/i);
    const out = cleaned.slice(0, at) + "    " + tags + "\n  " + cleaned.slice(at);
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    // the static file's etag no longer describes this body, so the page gets its own: browsers still get a cheap 304 when nothing changed
    const etag = '"' + (await sha(out)) + '"';
    headers.set("etag", etag);
    const sent = (request.headers.get("if-none-match") || "").split(",").map((v) => v.trim().replace(/^W\//, ""));
    if (sent.includes(etag)) return new Response(null, { status: 304, headers });
    return new Response(out, { status: res.status, statusText: res.statusText, headers });
  } catch (_) {
    return res;
  }
}
