import { liveRows } from "./artists.js";

import { peekProfile } from "./profiles.js";

import { bannerStamp, BANNER_PATH } from "./banners.js";

const MUSIC = /^\/radio\/index(?:\/(?:index\.html)?)?$/;

const DEFAULT_IMAGE = "/assets/icons/embed.png";

const PREVIEW_BOT = /discordbot|twitterbot|slackbot|telegrambot|whatsapp|facebookexternalhit|facebot|linkedinbot|mastodon|bluesky|cardyb|embedly|skypeuripreview|pinterest|redditbot|iframely|vkshare/i;

const esc = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const unesc = s => String(s).replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

const squash = s => String(s || "").replace(/\s+/g, " ").trim();

const artistParam = u => {
  for (const [k, v] of u.searchParams) if (k.toLowerCase() === "artist" && v) return v;
  return "";
};

export const isArtistLink = request => {
  const u = new URL(request.url);
  return request.method === "GET" && MUSIC.test(u.pathname) && !!artistParam(u);
};

export function embedRequest(request) {
  if (!isArtistLink(request)) return request;
  const h = new Headers(request.headers);
  h.delete("if-none-match");
  h.delete("if-modified-since");
  return new Request(request.url, {
    method: "GET",
    headers: h
  });
}

async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", (new TextEncoder).encode(s));
  return [ ...new Uint8Array(d) ].slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("");
}

function tag(kind, key, value) {
  return '<meta ' + kind + '="' + key + '" content="' + esc(value) + '" />';
}

export async function addEmbed(res, request, env) {
  try {
    const html = await res.clone().text();
    const end = html.search(/<\/head>/i);
    if (end < 0) return res;
    const url = new URL(request.url);
    const origin = url.origin;
    const siteName = squash(unesc((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || ""));
    const descTag = /<meta\s[^>]*name="description"[^>]*>/i.exec(html);
    const pageDesc = squash(unesc((descTag && /content="([^"]*)"/i.exec(descTag[0]) || [])[1] || ""));
    let title = siteName || "The Furrest";
    let noDesc = false;
    let desc = pageDesc;
    let link = origin + url.pathname;
    let image = origin + DEFAULT_IMAGE, alt = title, card = "summary_large_image", size = true;
    if (isArtistLink(request)) {
      try {
        const q = squash(artistParam(url)).slice(0, 120);
        const row = (await liveRows(env, request.url)).get(q.toLowerCase());
        if (row) {
          const name = row[0];
          title = name + " · Furry Music Index";
          desc = "";
          noDesc = true;
          link = origin + "/radio/index/?artist=" + encodeURIComponent(name);
          const stamp = await bannerStamp(env, name);
          if (stamp) {
            image = origin + BANNER_PATH + "?artist=" + encodeURIComponent(name) + "&v=" + stamp;
            alt = name + " on The Furrest";
          } else {
            const p = env.ASSET_STORE ? await peekProfile(env, name) : null;
            const pic = p && (p.pic || p.img);
            if (pic) {
              image = new URL(pic, origin).href;
              alt = "Picture of " + name;
              card = "summary";
              size = false;
            } else alt = name + " on The Furrest";
          }
        }
      } catch (_) {}
    }
    const tags = [ tag("property", "og:type", "website"), tag("property", "og:site_name", siteName || "The Furrest"), tag("property", "og:title", title), desc && tag("property", "og:description", desc), tag("property", "og:url", link), tag("property", "og:image", image), tag("property", "og:image:alt", alt), size && tag("property", "og:image:width", "1200"), size && tag("property", "og:image:height", "630"), tag("name", "twitter:card", card), tag("name", "twitter:title", title), desc && tag("name", "twitter:description", desc), tag("name", "twitter:image", image), tag("name", "twitter:image:alt", alt) ].filter(Boolean).join("\n    ");
    let cleaned = html.replace(/<meta\s[^>]*(?:property|name)="(?:og|twitter):[^"]*"[^>]*>\s*/gi, "");
    if (noDesc) cleaned = cleaned.replace(/<meta\s[^>]*name="description"[^>]*>\s*/i, "");
    const accentTag = /<meta\s[^>]*name="embed-color"[^>]*>/i.exec(cleaned);
    const accent = accentTag && (/content="(#[0-9a-f]{6})"/i.exec(accentTag[0]) || [])[1];
    const forBot = !!accent && PREVIEW_BOT.test(request.headers.get("user-agent") || "");
    if (forBot) cleaned = cleaned.replace(/<meta\s[^>]*name="theme-color"[^>]*>/i, '<meta name="theme-color" content="' + accent + '" />');
    const at = cleaned.search(/<\/head>/i);
    const out = cleaned.slice(0, at) + "    " + tags + "\n  " + cleaned.slice(at);
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    if (accent) headers.append("vary", "User-Agent");
    const etag = '"' + await sha(out) + '"';
    headers.set("etag", etag);
    const sent = (request.headers.get("if-none-match") || "").split(",").map(v => v.trim().replace(/^W\//, ""));
    if (sent.includes(etag)) return new Response(null, {
      status: 304,
      headers: headers
    });
    return new Response(out, {
      status: res.status,
      statusText: res.statusText,
      headers: headers
    });
  } catch (_) {
    return res;
  }
}
