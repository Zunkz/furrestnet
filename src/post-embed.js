// What a shared post looks like elsewhere, for embed.js. "post" is one as the Feed shows it.
//   wordsOf       the text, with what is attached to it, for og:description
//   picturesOf    its pictures, a GIF that moves where the app can show one
//   profileOf     a profile's layout on Discord, made like the one of a post
//   componentsOf  the layout Discord draws instead of the usual card, in a <script> for the <head>:
//                 docs.discord.com/developers/link-previews/component-embeds
// A layout Discord doesn't like is ignored there, and the usual tags are used.

import { withHttps } from "./addresses.js";
import { thumbOf } from "./link-videos.js";

const MOST_BYTES = 3000; // Discord's limit for the whole layout
const MOST_TEXT = 2000; // letters in it, above that it stays empty

export const cut = (text, most) => {
  const letters = [...String(text || "")];
  return letters.length > most
    ? letters
        .slice(0, most - 1)
        .join("")
        .trim() + "\u2026"
    : letters.join("");
};

const songOf = (post) => post.song || (post.link && post.link.song);
// a warning covers the video's card, so its name stays out too
const videoOf = (post) => (!post.warn && post.link && post.link.video) || null;
const many = (n, word) => n + " " + word + (n === 1 ? "" : "s");

// the song or video is shown below, so its address is left out, like on the page
function textOf(post) {
  const text = withHttps(post.text);
  if (!post.link || !(post.link.song || post.link.video)) return text;
  return text
    .replace(/https?:\/\/[^\s<>"]+/i, (all) => {
      // without the full stop or bracket after it, like trimmed() in public/js/features/feed.js
      let address = all.replace(/[.,;:!?'"\u2019\u201D\]]+$/, "");
      if (/\)$/.test(address) && !address.includes("(")) address = address.replace(/\)+$/, "");
      try {
        return new URL(address).href === post.link.url ? all.slice(address.length) : all;
      } catch (_) {
        return all;
      }
    })
    .trim();
}

/* ---- For every app ---- */

export function wordsOf(post, event) {
  const song = songOf(post) || videoOf(post);
  const more = [
    song && [song.name, song.artist || song.by].filter(Boolean).join(" \u00b7 "),
    !song && post.artist && post.artist.name,
    event && event.title,
    post.sound && post.sound.name,
    post.poll && post.poll.answers.map((answer) => "\u2022 " + answer).join("\n"),
    post.quote &&
      !post.quote.gone &&
      (post.quote.text || post.quote.has
        ? "\u201c" + cut(post.quote.text || post.quote.has, 150) + "\u201d "
        : "") +
        "@" +
        post.quote.by.name,
  ].filter(Boolean);
  if (post.warn) more.unshift("\u26a0 " + post.warn);
  return [textOf(post), ...more].filter(Boolean).join("\n\n");
}

/* Up to 10 for Discord, else 4, with the GIF: { src, w, h, alt }. The post's own, else the event's banner, else the quoted post's. */
export function picturesOf(post, origin, agent, banner) {
  if (post.warn) return []; // covered on the site, so not shown elsewhere
  const most = (/discordbot/i.test(agent) ? 10 : 4) - (post.gif ? 1 : 0);
  const own = (post.pics || [])
    .slice(0, most)
    .map(({ src, w, h }) => ({ src: origin + src, w, h }));
  if (post.gif) {
    const { url, still, share, w, h, alt } = post.gif;
    // the rest show one picture, and the small still loads faster
    const src = /discordbot|fluxerbot/i.test(agent)
      ? share || url
      : (/telegrambot|slackbot/i.test(agent) && share) || still;
    own.push({ src, w, h, alt: alt || "GIF" });
  }
  // "still": the first picture of the video, for apps that don't play it
  if (post.video && post.video.pic && own.length < most)
    own.push({ src: origin + post.video.pic, w: post.video.w, h: post.video.h, still: true });
  if (own.length) return own;
  if (banner) return [{ src: banner }];
  if (post.link && post.link.video && post.link.video.id)
    return [{ src: origin + thumbOf(post.link.video.id) }];
  const quoted = post.quote && post.quote.pic;
  return quoted ? [{ src: new URL(quoted, origin).href }] : [];
}

/* ---- For Discord ---- */

// so nothing in it turns into bold text, a list, a mention or a link
const plain = (text) =>
  String(text || "")
    .replace(/[\\*_~`|[\]<>]/g, "\\$&")
    .replace(/^(\s*)(#{1,3}\s|-#|[-+]\s)/gm, "$1\\$2")
    .replace(/^(\s*\d+)([.)]\s)/gm, "$1\\$2");

const linkTo = (name, address) =>
  // Discord shows a link whose name looks like an address as it is typed
  /\w\.\w|:\/\//.test(name)
    ? plain(name)
    : "[" + plain(name) + "](" + address.replace(/\(/g, "%28").replace(/\)/g, "%29") + ")";

// addresses stay as they are, tagged people and artists lead to their page
function written(post, origin, links, most) {
  const artists = post.artists || {};
  const tags = post.tags || {};
  const known = new Map(Object.keys(artists).map((name) => [name.toLowerCase(), artists[name]]));
  const names = Object.keys(artists)
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"));
  const parts = new RegExp(
    '(https?://[^\\s<>"]+)|(?<![\\w@./])@(' +
      [...names, "\\w{3,20}"].join("|") +
      ")(?![\\p{L}\\p{M}\\p{N}_])",
    "giu"
  );
  const text = cut(textOf(post), most);
  let out = "";
  let at = 0;
  for (const match of text.matchAll(parts)) {
    const [all, address, name] = match;
    const key = (name || "").toLowerCase();
    const artist = known.get(key);
    const user = Object.hasOwn(tags, key) && tags[key];
    const path = artist ? "/artist/" + encodeURIComponent(artist) : user ? "/profile/" + user : "";
    if (!address && !path) continue;
    out += plain(text.slice(at, match.index));
    out += address || (links ? linkTo(all, origin + path) : plain(all));
    at = match.index + all.length;
  }
  return out + plain(text.slice(at));
}

// "Fox @star_fox", just "@star_fox" when that is all there is
const nameOf = (by, address) =>
  by.display === by.name
    ? "**" + linkTo("@" + by.name, address) + "**"
    : "**" + linkTo(by.display, address) + "** @" + plain(by.name);

const say = (content) => ({ type: 10, content });
const thumb = (url) => ({ type: 11, media: { url } });
// text with a small picture on the right, if there is one
const beside = (lines, pic) =>
  pic
    ? [{ type: 9, components: lines.slice(0, 3).map(say), accessory: thumb(pic) }]
    : lines.map(say);

function pollLines(poll) {
  const lines = poll.answers.map((answer, at) =>
    poll.counts && poll.total
      ? "**" + Math.round((poll.counts[at] / poll.total) * 100) + "%** " + plain(answer)
      : "\u25cb " + plain(answer)
  );
  const ends = Math.floor(poll.ends / 1000);
  const when = Date.now() < poll.ends ? "ends <t:" + ends + ":R>" : "ended";
  return [...lines, "-# " + many(poll.total, "vote") + " \u00b7 " + when].join("\n");
}

function quoteLines(quote, origin, most) {
  if (quote.gone) return "";
  const by = nameOf(quote.by, origin + "/profile/" + quote.by.name + "/status/" + quote.num);
  const text = plain(cut(quote.text || quote.has, most));
  return [by, ...text.split("\n")]
    .filter(Boolean)
    .map((line) => "> " + line)
    .join("\n");
}

function build(
  post,
  { origin, link, event, pics, clip, color },
  { links, quote, most, text = 1000 }
) {
  const full = (path) => (path ? new URL(path, origin).href : "");
  const by = post.by;
  const inside = [];
  const head = [nameOf(by, origin + "/profile/" + by.name), written(post, origin, links, text)];
  if (post.to) head[0] += "\n-# Replying to @" + plain(post.to.name);
  inside.push(...beside(head.filter(Boolean), full(by.icon)));

  const song = songOf(post);
  if (song) {
    const name = "\ud83c\udfb5 **" + linkTo(song.name, song.u || post.link?.url || link) + "**";
    inside.push(say(song.artist ? name + "\n" + plain(song.artist) : name));
  } else if (post.artist) {
    const page = origin + "/artist/" + encodeURIComponent(post.artist.name);
    const lines = ["**" + linkTo(post.artist.name, page) + "**"];
    if (post.artist.genres.length) lines[0] += "\n" + plain(post.artist.genres.join(", "));
    inside.push(...beside(lines, full(post.artist.pic)));
  }
  if (post.warn) inside.push(say("\u26a0 " + plain(post.warn)));
  if (post.sound) inside.push(say("\ud83d\udd0a **" + plain(post.sound.name) + "**"));
  if (event) {
    const name = linkTo(event.title, origin + "/music/events/" + event.num);
    const when = event.start > 0 && "<t:" + Math.floor(event.start / 1000) + ":D>";
    const where = [when, event.place && plain(event.place)].filter(Boolean).join(" \u00b7 ");
    inside.push(say("\ud83d\udcc5 **" + name + "**" + (where && "\n" + where)));
  }
  const video = videoOf(post);
  if (video) {
    const name = "\u25b6 **" + linkTo(video.name, post.link.url) + "**";
    inside.push(say(video.by ? name + "\n" + plain(video.by) : name));
  }
  if (post.link && !post.link.song && post.link.title)
    inside.push(
      say("**" + linkTo(post.link.title, post.link.url) + "**\n-# " + plain(post.link.site))
    );

  if (clip) pics = pics.filter((pic) => !pic.still);
  const gallery = pics.length && {
    type: 12,
    items: pics.slice(0, most).map(({ src, alt }) => ({
      media: { url: src },
      ...(alt ? { description: cut(alt, 100) } : {}),
    })),
  };
  // the picture of a quoted post goes under it
  const theirs = !post.gif && !(post.pics && post.pics.length) && !event && !video;
  if (gallery && !theirs) inside.push(gallery);
  if (clip) inside.push({ type: 12, items: [{ media: { url: clip } }] });
  if (post.poll) inside.push(say(pollLines(post.poll)));
  const quoted = post.quote && quoteLines(post.quote, origin, quote);
  if (quoted) inside.push(say(quoted));
  if (gallery && theirs) inside.push(gallery);

  const foot = [
    post.likes && many(post.likes, "like"),
    post.reposts && many(post.reposts, "repost"),
    post.replies && (post.replies === 1 ? "1 reply" : post.replies + " replies"),
    "<t:" + Math.floor(post.at / 1000) + ":f>",
  ].filter(Boolean);
  inside.push({ type: 14, divider: true, spacing: 1 }, say("-# " + foot.join(" \u00b7 ")));

  return boxOf(inside, color);
}

const lettersIn = (parts) =>
  parts.reduce((sum, one) => sum + (one.content || "").length + lettersIn(one.components || []), 0);

// "" when it is more than Discord takes
function scriptOf(component) {
  const text = JSON.stringify({ component }).replace(
    /[<>&\u2028\u2029]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")
  );
  if (new TextEncoder().encode(text).length > MOST_BYTES) return "";
  if (lettersIn(component.components) > MOST_TEXT) return "";
  return '<script id="discord:component-embed" type="application/json">' + text + "</script>";
}

const boxOf = (inside, color) => ({
  type: 17,
  components: inside,
  ...(color ? { accent_color: parseInt(color.slice(1), 16) } : {}),
});

/* who: { name, display, bio, icon, banner }, pictures as full addresses */
export function profileOf(who, { origin, link, color }) {
  const lines = [nameOf(who, link)];
  if (who.bio) lines.push(written({ text: who.bio }, origin, false, 240));
  const inside = beside(lines, who.icon);
  if (who.banner) inside.push({ type: 12, items: [{ media: { url: who.banner } }] });
  return scriptOf(boxOf(inside, color));
}

/* "" when it can't be made small enough: then the usual tags do it */
export function componentsOf(post, about) {
  for (const size of [
    { links: true, quote: 200, most: 10 },
    { links: true, quote: 80, most: 10 },
    { links: true, quote: 80, most: 4 },
    { links: false, quote: 40, most: 4 },
    { links: false, quote: 40, most: 4, text: 300 },
  ]) {
    const script = scriptOf(build(post, about, size));
    if (script) return script;
  }
  return "";
}
