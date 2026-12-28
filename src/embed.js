// Link previews ("embeds"): when a link to the site is pasted into Discord, Bluesky, X, Telegram, Slack, iMessage... those apps read a
// few <meta> tags from the page. This adds them to every page the Worker serves:
//   - a shared artist link (/artist/Name, or the older /music/index/?artist=Name) previews as that artist: a wide banner with their cover art,
//     name and genres (drawn in the admin panel, served by banners.js), and no description text under the title;
//   - everything else previews with the site's own image (assets/icons/embed.png, swappable in the admin panel under Images & fonts).
// It only ever ADDS tags (any og:/twitter: tags already in the page are replaced), and if anything goes wrong the page is served as it was.
import { liveRows } from "./artists.js";
import { peekProfile } from "./profiles.js";
import { bannerStamp, BANNER_PATH } from "./banners.js";
import { slugOf, artistPathOf } from "./slug.js";
import { eventPreview } from "./events.js";

const MUSIC = /^\/music\/index(?:\/(?:index\.html)?)?$/;
const ARTIST_PATH = /^\/artist\/([^/]+)\/?$/i;
const EVENT_PATH = /^\/music\/events\/(\d+)\/?$/;
const DEFAULT_IMAGE = "/assets/icons/embed.png"; // 1200 x 630
// Apps that build link previews. They (and only they) get the site's accent colour as theme-color, which is the coloured stripe on the card.
const PREVIEW_BOT = /discordbot|twitterbot|slackbot|telegrambot|whatsapp|facebookexternalhit|facebot|linkedinbot|mastodon|bluesky|cardyb|embedly|skypeuripreview|pinterest|redditbot|iframely|vkshare/i;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unesc = (s) => String(s).replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const squash = (s) => String(s || "").replace(/\s+/g, " ").trim();

/* The artist asked for: the name in /artist/<name>, else the ?artist= value (the word "artist" can be in any capitals: ?Artist=Name works too). */
const artistParam = (u) => {
  const m = ARTIST_PATH.exec(u.pathname);
  if (m) { try { return decodeURIComponent(m[1]); } catch (_) { return m[1]; } }
  for (const [k, v] of u.searchParams) if (k.toLowerCase() === "artist" && v) return v;
  return "";
};

export const isArtistLink = (request) => {
  const u = new URL(request.url);
  return request.method === "GET" && (MUSIC.test(u.pathname) || ARTIST_PATH.test(u.pathname)) && !!artistParam(u);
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

/* res = the page (HTML, 200); event = its eventPreview() if that was already started. Returns the page with the preview tags added. */
export async function addEmbed(res, request, env, event) {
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
    let noDesc = false;
    let desc = pageDesc;
    let link = origin + url.pathname;
    let image = origin + DEFAULT_IMAGE, alt = title, card = "summary_large_image", size = true;

    if (isArtistLink(request)) {
      try {
        const q = squash(artistParam(url)).slice(0, 120);
        const rows = await liveRows(env, request.url);
        let row = rows.get(q.toLowerCase());
        if (!row) { const sq = slugOf(q); if (sq) for (const r of rows.values()) if (slugOf(r[0]) === sq) { row = r; break; } }
        if (row) {
          const name = row[0];
          title = name + " \u00b7 Furry Artist Index";
          desc = ""; noDesc = true; // no description under the title: the banner already shows the genres
          link = origin + "/" + artistPathOf(name);
          const stamp = await bannerStamp(env, name);
          if (stamp) {
            // the banner: a wide picture the admin panel drew for this artist (its address changes whenever a new one is uploaded)
            image = origin + BANNER_PATH + "?artist=" + encodeURIComponent(name) + "&v=" + stamp;
            alt = name + " on The Furrest";
          } else {
            // no banner drawn yet: the artist's own picture as a small card, else the site's image
            const p = env.ASSET_STORE ? await peekProfile(env, name) : null;
            const pic = p && (p.pic || p.img);
            if (pic) {
              image = new URL(pic, origin).href; alt = "Picture of " + name; card = "summary"; size = false;
            } else alt = name + " on The Furrest";
          }
        }
      } catch (_) {}
    }

    const eventLink = EVENT_PATH.exec(url.pathname);
    if (eventLink) {
      try {
        const e = await (event || eventPreview(env, Number(eventLink[1])));
        if (e) {
          title = e.title + " \u00b7 Furry Music Events";
          desc = ""; noDesc = true; // like artist links: the card says it all
          link = origin + "/music/events/" + e.num;
          alt = e.title + " on The Furrest";
          const card_ = await bannerStamp(env, "event:" + e.id);
          if (card_) image = origin + BANNER_PATH + "?artist=" + encodeURIComponent("event:" + e.id) + "&v=" + card_;
          else if (e.v) {
            // no card drawn yet: the uploaded banner
            image = origin + "/api/events/banner?id=" + encodeURIComponent(e.pic || e.id) + "&v=" + e.v;
            size = false;
          }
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

    let cleaned = html.replace(/<meta\s[^>]*(?:property|name)="(?:og|twitter):[^"]*"[^>]*>\s*/gi, "");
    // an artist's preview has no description line (apps would otherwise fall back to the page's own description)
    if (noDesc) cleaned = cleaned.replace(/<meta\s[^>]*name="description"[^>]*>\s*/i, "");
    // the card's stripe: the site's accent colour for preview bots (browsers keep theme-color, which tints their own address bar)
    const accentTag = /<meta\s[^>]*name="embed-color"[^>]*>/i.exec(cleaned);
    const accent = accentTag && (/content="(#[0-9a-f]{6})"/i.exec(accentTag[0]) || [])[1];
    const forBot = !!accent && PREVIEW_BOT.test(request.headers.get("user-agent") || "");
    if (forBot) cleaned = cleaned.replace(/<meta\s[^>]*name="theme-color"[^>]*>/i, '<meta name="theme-color" content="' + accent + '" />');
    const at = cleaned.search(/<\/head>/i);
    const out = cleaned.slice(0, at) + "    " + tags + "\n  " + cleaned.slice(at);
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    if (accent) headers.append("vary", "User-Agent"); // the page differs a little for preview bots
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
