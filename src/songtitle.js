// Fills in a song's title from its link, for the song editor on the artist form.
//   POST /api/admin/songtitle  { url } -> { n, by, p }   (n is "" when no title was found)
// YouTube, SoundCloud and Mixcloud have a public oEmbed; the others are read from og:title.
import { songLink } from "./profiles.js";
import { publicUrl, readCapped } from "./picfind.js";

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const OEMBED = {
  YouTube: "https://www.youtube.com/oembed?format=json&url=",
  SoundCloud: "https://soundcloud.com/oembed?format=json&url=",
  Mixcloud: "https://app.mixcloud.com/oembed/?format=json&url=",
};

const squash = (s) =>
  String(s || "")
    .replace(/[\u0000-\u001f\u007f\u200e\u200f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const decode = (s) =>
  s
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&#x27;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");

async function fromOembed(song) {
  const target =
    song.p === "YouTube" ? song.u.replace("//music.youtube.com", "//www.youtube.com") : song.u;
  const res = await fetch(OEMBED[song.p] + encodeURIComponent(target), {
    signal: AbortSignal.timeout(7000),
    headers: { "user-agent": UA },
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data && data.title ? { n: squash(data.title), by: squash(data.author_name) } : null;
}

async function fromPage(song) {
  const url = publicUrl(song.u);
  if (!url) return null;

  const res = await fetch(url.href, {
    redirect: "follow",
    signal: AbortSignal.timeout(7000),
    headers: {
      "user-agent": UA,
      accept: "text/html,application/xhtml+xml",
      "accept-language": "en",
    },
  });

  // a redirect has to stay on one of the song sites
  if (!res.ok || !songLink(res.url || url.href)) return null;

  const html = await readCapped(res, 400 * 1024);
  const match =
    /<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']*)["']/i.exec(html) ||
    /<meta[^>]+content=["']([^"']*)["'][^>]*property=["']og:title["']/i.exec(html) ||
    /<title[^>]*>([^<]*)<\/title>/i.exec(html);
  if (!match) return null;

  let title = squash(decode(match[1])).replace(
    /\s*(\||-|on)\s*(Apple Music|TIDAL|Tidal|Bandcamp|SoundCloud|Mixcloud|YouTube)$/i,
    ""
  );
  let by = "";
  const parts = /^(.*), by (.+)$/.exec(title) || /^(.*) by (.+)$/.exec(title);
  if (parts) {
    title = parts[1];
    by = parts[2];
  }
  return title ? { n: title, by } : null;
}

export async function songTitle(raw) {
  const song = songLink(raw);
  if (!song) return { error: "That isn't a link from a site we can use.", status: 400 };
  let found = null;
  if (OEMBED[song.p]) {
    try {
      found = await fromOembed(song);
    } catch (_) {}
  }

  if (!found) {
    try {
      found = await fromPage(song);
    } catch (_) {}
  }

  return {
    n: found ? found.n.slice(0, 150) : "",
    by: found ? found.by.slice(0, 80) : "",
    p: song.p,
  };
}
