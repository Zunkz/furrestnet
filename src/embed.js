// Link previews: the og: / twitter: tags Discord, Bluesky, X, Telegram and friends read.
//   - an artist link (/artist/Name or /music/index/?artist=Name) shows that artist's banner
//   - an event link (/music/events/<number>) shows the event's card or banner
//   - a post link shows the post, on Discord with a layout of its own (post-embed.js)
//   - a profile link shows their picture, bio and banner, on Discord all three
//   - everything else shows the site's own image (assets/icons/embed.png)
// Tags already in the page are replaced. If anything goes wrong the page is served as it was.
import { liveRows, loadArtists } from "./artists.js";
import { peekProfile } from "./profiles.js";
import { bannerStamp, BANNER_PATH } from "./banners.js";
import { slugOf, artistPathOf, artistLink, slugCounts } from "./slug.js";
import { eventPreview } from "./events.js";
import { userNamed, shownName, titleOf, picUrl } from "./accounts.js";
import { postPreview } from "./feed.js";
import { CLIP_W, CLIP_H } from "./clips.js";
import { componentsOf, cut, profileOf, wordsOf, picturesOf } from "./post-embed.js";
import { searchTags, pageInfo } from "./sitemap.js";

const MUSIC = /^\/music\/index(?:\/(?:index\.html)?)?$/;
const ARTIST_PATH = /^\/artist\/([^/]+)\/?$/i;
const USER_PATH = /^\/profile\/([\w-]{3,20})\/?$/;
const EVENT_PATH = /^\/music\/events\/(\d+)\/?$/;
const DEFAULT_IMAGE = "/assets/icons/embed.png"; // 1200 x 630
const SQUARE = "/assets/icons/app-512.png"; // for small cards
const X_TITLE = 70; // letters

// These get the site's accent colour as theme-color, which is the coloured stripe on the card.
const PREVIEW_BOT =
  /discordbot|fluxerbot|twitterbot|slackbot|telegrambot|whatsapp|facebookexternalhit|facebot|linkedinbot|mastodon|bluesky|cardyb|embedly|skypeuripreview|pinterest|redditbot|iframely|vkshare/i;

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const unesc = (s) =>
  String(s)
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const squash = (s) =>
  String(s || "")
    .replace(/\s+/g, " ")
    .trim();

/* The name in /artist/<name>, else ?artist= (in any capitals) */
const artistParam = (url) => {
  const match = ARTIST_PATH.exec(url.pathname);
  if (match) {
    try {
      return decodeURIComponent(match[1]);
    } catch (_) {
      return match[1];
    }
  }

  for (const [k, v] of url.searchParams) if (k.toLowerCase() === "artist" && v) return v;
  return "";
};

export const isArtistLink = (request) => {
  const url = new URL(request.url);
  return (
    request.method === "GET" &&
    (MUSIC.test(url.pathname) || ARTIST_PATH.test(url.pathname)) &&
    !!artistParam(url)
  );
};

/* Artist links never get a 304, so the preview matches the artist's current picture */
export function embedRequest(request) {
  if (!isArtistLink(request)) return request;
  const headers = new Headers(request.headers);
  headers.delete("if-none-match");
  headers.delete("if-modified-since");
  return new Request(request.url, { method: "GET", headers });
}

async function sha(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function accentOf(html) {
  const found = /<meta\s[^>]*name="embed-color"[^>]*>/i.exec(html);
  return (found && (/content="(#[0-9a-f]{6})"/i.exec(found[0]) || [])[1]) || "";
}

/* The card drawn in the admin panel, else the uploaded banner, or "" */
async function eventPicture(env, event) {
  const drawn = await bannerStamp(env, "event:" + event.id);
  if (drawn)
    return BANNER_PATH + "?artist=" + encodeURIComponent("event:" + event.id) + "&v=" + drawn;
  return event.v
    ? "/api/events/banner?id=" + encodeURIComponent(event.pic || event.id) + "&v=" + event.v
    : "";
}

function tag(kind, key, value) {
  return "<meta " + kind + '="' + key + '" content="' + esc(value) + '" />';
}

/* Adds the preview tags to a page (HTML, 200). `event` is its eventPreview() if already started. */
export async function addEmbed(res, request, env, event) {
  try {
    const html = await res.clone().text();
    const end = html.search(/<\/head>/i);
    if (end < 0) return res;

    const url = new URL(request.url);
    const origin = url.origin;
    const agent = request.headers.get("user-agent") || "";
    // browsers say they are opening a page, apps that make a preview don't
    const forApp = PREVIEW_BOT.test(agent) || !request.headers.get("sec-fetch-mode");

    const onX = /twitterbot/i.test(agent);
    const onBluesky = /cardyb|bluesky/i.test(agent); // all its cards have a wide picture

    // "Privacy | The Furrest": the site is the last part
    const siteName = squash(unesc((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || ""))
      .split(" | ")
      .pop();
    const descTag = /<meta\s[^>]*name="description"[^>]*>/i.exec(html);
    const pageDesc = squash(
      unesc(((descTag && /content="([^"]*)"/i.exec(descTag[0])) || [])[1] || "")
    );

    let title = siteName || "The Furrest";
    let noDesc = false;
    let desc = pageDesc;
    let link = origin + url.pathname;
    let image = origin + DEFAULT_IMAGE;
    let alt = title;
    let card = "summary_large_image";
    let size = true;
    let pics = []; // a post's pictures, instead of the one image
    let clip = ""; // its video, or its audio as one
    let clipSize = [CLIP_W, CLIP_H];
    let layout = ""; // a post's own layout on Discord
    const search = pageInfo(url.pathname); // title and address for search engines
    if (search.name) title = alt = search.name + " \u00b7 " + title;

    if (isArtistLink(request)) {
      try {
        const wanted = squash(artistParam(url)).slice(0, 120);
        const rows = await liveRows(env, request.url);
        let row = rows.get(wanted.toLowerCase());
        if (!row) {
          const slug = slugOf(wanted);
          if (slug)
            for (const r of rows.values())
              if (slugOf(r[0]) === slug) {
                row = r;
                break;
              }
        }

        if (!row && ARTIST_PATH.test(url.pathname))
          search.missing = !(await loadArtists(env)).unread;
        if (row) {
          const name = row[0];
          search.name = name;
          search.path = artistLink(name, slugCounts(rows));
          title = name + " \u00b7 Furry Artist Index";
          desc = "";
          noDesc = true; // no description under the title: the banner already shows the genres
          link = origin + "/" + artistPathOf(name);
          const stamp = await bannerStamp(env, name);
          if (stamp) {
            // the banner drawn in the admin panel; "v" changes with every upload
            image = origin + BANNER_PATH + "?artist=" + encodeURIComponent(name) + "&v=" + stamp;
            alt = name + " on The Furrest";
          } else {
            // no banner yet: the artist's own picture as a small card
            const profile = env.ASSET_STORE ? await peekProfile(env, name) : null;
            const pic = profile && (profile.pic || profile.img);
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

    if (
      /^\/(login|feed|notifications|search|reports|profile\/([\w-]+\/)?status)(\/|$)/.test(
        url.pathname
      )
    )
      search.missing = true;

    const postLink = /^\/profile\/(?:[\w-]+\/)?status\/([1-9]\d{7,11})\/?$/.exec(url.pathname);
    const shared =
      postLink &&
      env.ASSET_STORE &&
      (await postPreview(env, postLink[1], request, forApp).catch(() => null));
    if (shared && shared.post) {
      const { post } = shared;
      title = search.name = shared.title;
      link = origin + "/profile/" + shared.user.name + "/status/" + postLink[1];
      alt = title;
      card = "summary";
      size = false;
      const kind = shared.user.icon ? "icon" : "";
      image = origin + (kind ? picUrl(shared.user, kind) : SQUARE);
      const shown = post.event && (await eventPreview(env, post.event).catch(() => null));
      desc = wordsOf(post, shown);
      const banner = shown && (await eventPicture(env, shown));
      pics = picturesOf(post, origin, agent, banner ? origin + banner : "");
      if (pics.length) {
        image = pics[0].src;
        alt = pics[0].alt || title;
        card = "summary_large_image";
        // X only shows the title on a large picture, so the text goes in there
        const said = squash(desc);
        if (onX && said) title = cut(shownName(shared.user) + ": " + said, X_TITLE);
      } else if (onBluesky) image = ""; // the text gets the room instead
      if (shared.clip) clip = origin + shared.clip;
      if (shared.size) clipSize = shared.size;
      if (/discordbot/i.test(agent))
        layout = componentsOf(post, {
          origin,
          link,
          event: shown,
          pics,
          clip,
          color: accentOf(html),
        });
      if (!desc) noDesc = true;
    }

    // people's profiles stay out of search engines, but a shared link shows whose it is
    const profileLink = USER_PATH.exec(url.pathname);
    if (profileLink) {
      search.missing = true;
      const user = env.ASSET_STORE ? await userNamed(env, profileLink[1]).catch(() => null) : null;
      if (user && !user.banned) {
        title = search.name = titleOf(user);
        desc = user.bio || "";
        noDesc = !desc;
        link = origin + "/profile/" + user.name;
        alt = title;
        // X has no room for the name and bio next to a banner
        const kind = user.banner && !onX ? "banner" : user.icon ? "icon" : "";
        size = false;
        if (kind) image = origin + picUrl(user, kind);
        else if (onBluesky) image = "";
        else image = origin + SQUARE;
        if (kind !== "banner") card = "summary";
        if (/discordbot/i.test(agent))
          layout = profileOf(
            {
              name: user.name,
              display: shownName(user),
              bio: user.bio,
              icon: user.icon && origin + picUrl(user, "icon"),
              banner: user.banner && origin + picUrl(user, "banner"),
            },
            { origin, link, color: accentOf(html) }
          );
      }
    }

    const eventLink = EVENT_PATH.exec(url.pathname);
    if (eventLink) {
      try {
        const found = await (event || eventPreview(env, Number(eventLink[1])));
        if (found === null) search.missing = true;
        if (found) {
          search.name = found.title;
          search.path = "/music/events/" + found.num;
          search.event = found;
          search.rows = await liveRows(env, request.url).catch(() => null);
          title = found.title + " \u00b7 Furry Music Events";
          desc = "";
          noDesc = true; // like artist links: the card says it all
          link = origin + "/music/events/" + found.num;
          alt = found.title + " on The Furrest";
          const pic = await eventPicture(env, found);
          if (pic) image = origin + pic;
          if (pic.startsWith("/api/events/")) size = false; // the uploaded one can have any
        }
      } catch (_) {}
    }

    const tags = [
      tag("property", "og:type", clip ? "video.other" : "website"),
      tag("property", "og:site_name", siteName || "The Furrest"),
      tag("property", "og:title", title),
      desc && tag("property", "og:description", desc),
      tag("property", "og:url", link),
      ...(pics.length
        ? pics.flatMap((pic) => [
            tag("property", "og:image", pic.src),
            tag("property", "og:image:alt", pic.alt || title),
            pic.w && tag("property", "og:image:width", pic.w),
            pic.h && tag("property", "og:image:height", pic.h),
          ])
        : [
            image && tag("property", "og:image", image),
            image && tag("property", "og:image:alt", alt),
            size && tag("property", "og:image:width", "1200"),
            size && tag("property", "og:image:height", "630"),
          ]),
      clip && tag("property", "og:video", clip),
      clip && tag("property", "og:video:type", "video/mp4"),
      clip && tag("property", "og:video:width", clipSize[0]),
      clip && tag("property", "og:video:height", clipSize[1]),
      tag("name", "twitter:card", card),
      tag("name", "twitter:site", "@FurrestNet"),
      tag("name", "twitter:title", title),
      desc && tag("name", "twitter:description", desc),
      image && tag("name", "twitter:image", image),
      image && tag("name", "twitter:image:alt", alt),
      layout,
    ]
      .filter(Boolean)
      .join("\n    ");

    let cleaned = html.replace(
      /<meta\s[^>]*(?:property|name)="(?:og|twitter):[^"]*"[^>]*>\s*/gi,
      ""
    );

    // without this, apps fall back to the page's own description
    if (noDesc) cleaned = cleaned.replace(/<meta\s[^>]*name="description"[^>]*>\s*/i, "");

    // preview bots only: in a browser theme-color tints the address bar
    const accent = accentOf(cleaned);
    const forBot = !!accent && PREVIEW_BOT.test(agent);
    if (forBot)
      cleaned = cleaned.replace(
        /<meta\s[^>]*name="theme-color"[^>]*>/i,
        '<meta name="theme-color" content="' + accent + '" />'
      );

    if (search.event && image !== origin + DEFAULT_IMAGE) search.image = image.slice(origin.length);
    cleaned = searchTags(cleaned, search, siteName || "The Furrest");

    const at = cleaned.search(/<\/head>/i);
    const out = cleaned.slice(0, at) + "    " + tags + "\n  " + cleaned.slice(at);
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    if (accent) headers.append("vary", "User-Agent"); // the page differs a little for preview bots

    // new body, new etag: browsers still get a 304 when nothing changed
    const etag = '"' + (await sha(out)) + '"';
    headers.set("etag", etag);
    const sent = (request.headers.get("if-none-match") || "")
      .split(",")
      .map((v) => v.trim().replace(/^W\//, ""));
    if (sent.includes(etag)) return new Response(null, { status: 304, headers });
    return new Response(out, { status: res.status, statusText: res.statusText, headers });
  } catch (_) {
    return res;
  }
}
