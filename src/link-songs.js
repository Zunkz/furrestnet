// A link to a song, album or playlist in a post is shown as a song with a player, like the songs
// of the Artist Index. songAt() goes by the address alone, so nothing is loaded for it.
import { songLink } from "./profiles.js";
import { songTitle } from "./songtitle.js";
import { videoAt, watchPage } from "./link-videos.js";

const SPOTIFY =
  /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([0-9A-Za-z]{22})(?:[/?#]|$)/;

// what is a song on each site, and not an artist's page
const SONG = {
  YouTube: (url) => /[?&](v|list)=[\w-]{6,}/.test(url.search),
  SoundCloud: (url) =>
    url.hostname !== "on.soundcloud.com" &&
    /^\/[\w-]+\/(sets\/[\w-]+|(?!(sets|likes|reposts|tracks|albums|popular-tracks|followers|following|comments)(?![\w-]))[\w-]+)/.test(
      url.pathname
    ),
  Bandcamp: (url) => /^\/(track|album)\/./.test(url.pathname),
  "Apple Music": (url) => /\/(album|song|playlist)\//.test(url.pathname),
  Tidal: (url) => /\/(track|album|playlist)\/[\w-]+/.test(url.pathname),
  Mixcloud: (url) =>
    /^\/[^/]+\/(?!(uploads|favorites|listens|playlists|stream)(?:\/|$))[^/]+/.test(url.pathname),
};

/* { id, t } on Spotify, { p, u } on the others; null for every other address */
export function songAt(address) {
  const spotify = SPOTIFY.exec(String(address || ""));
  if (spotify) return { id: spotify[2], t: spotify[1] };
  const song = songLink(address);
  return song && SONG[song.p](new URL(song.u)) ? song : null;
}

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// when the page itself says nothing
async function spotifyTitle({ id, t }) {
  const page = "https://open.spotify.com/" + t + "/" + id;
  const res = await fetch("https://open.spotify.com/oembed?url=" + encodeURIComponent(page), {
    signal: AbortSignal.timeout(5000),
  });
  const data = res.ok ? await res.json() : {};
  return { title: String(data.title || ""), text: "" };
}

/* The name of the song or video and who made it, for a link to one. "page": what readLink() found */
export async function nameSong(address, page) {
  const video = videoAt(address);
  if (video) {
    const found = await songTitle(
      video.id ? watchPage(video.id) : address.replace(/^http:/, "https:")
    );
    const name = found.n || (page ? page.title.replace(/ - YouTube$/, "") : "");
    return name && !/^YouTube$/.test(name) ? { name, by: found.by.replace(/ - Topic$/, "") } : null;
  }
  const song = songAt(address);
  if (!song) return null;
  let name = "";
  let by = "";
  if (song.id) {
    if (!page) page = await spotifyTitle(song);
    // "Listen to <song> on Spotify. <artist> · Song · 2024", or without the first sentence
    name = page ? page.title.replace(/ - (song|single|album|ep)\b.*? by .*$/i, "") : "";
    by = page ? page.text.replace(/^Listen to .*? on Spotify\.\s*/, "").split(" \u00b7 ")[0] : "";
    if (/^(song|single|album|ep|playlist|spotify)$/i.test(by))
      by = page.text.split(" \u00b7 ")[1] || "";
  } else {
    const found = await songTitle(address);
    name = found.n || (page ? page.title : "");
    by = (found.by || "").replace(/ - Topic$/, "");
    const end = " by " + by;
    if (by && same(name.slice(-end.length), end)) name = name.slice(0, -end.length);
    const start = by + " - ";
    if (by && same(name.slice(0, start.length), start)) name = name.slice(start.length);
  }
  return name ? { name: name.trim().slice(0, 120), by: by.trim().slice(0, 80) } : null;
}

/* A post's link the way the page gets it */
export function withSong(link, rows) {
  const video = link && videoAt(link.url);
  if (video) return { url: link.url, video: { ...video, name: link.title, by: link.by || "" } };
  const at = link && songAt(link.url);
  if (!at) return link;
  const row = link.by && rows && rows.get(link.by.toLowerCase());
  return {
    url: link.url,
    song: { ...at, name: link.title, artist: row ? row[0] : link.by || "", known: !!row },
  };
}
