// "Find songs" on the artist form: an artist's songs on every platform except Spotify.
//   POST /api/admin/songfind  { name, links: { Spotify, YouTube, Bandcamp, ... } }
//     -> { platforms: [{ p, url, by: "link" | "name", songs: [{ n, p, u }] }], failed: ["YouTube"] }
// The artist's own link wins. Without one we try the links MusicBrainz has for that exact name,
// then search Apple Music and Mixcloud. A name shared by several artists is never guessed.
//   Apple Music  iTunes Search API          Mixcloud    api.mixcloud.com
//   YouTube      feeds/videos.xml           SoundCloud  oEmbed for the user number, then RSS
//   Bandcamp     the artist's /music page
// No Tidal: its API needs a key and its pages have no song list in them.
import { userLink } from "./artists.js";
import { suggestArtist, norm } from "./lookup.js";
import { publicUrl, readCapped } from "./picfind.js";
import { songLink } from "./profiles.js";

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const WAIT = 6000; // per platform
const MAX_EACH = 6;

const HOSTS = {
  "Apple Music": /^(music|itunes|geo\.music)\.apple\.com$/i,
  YouTube: /^((www|m|music)\.)?youtube\.com$/i,
  Bandcamp: /^[a-z0-9][a-z0-9-]*\.bandcamp\.com$/i,
  SoundCloud: /^((www|m)\.)?soundcloud\.com$/i,
  Mixcloud: /^((www|m)\.)?mixcloud\.com$/i,
};

export const FIND_PLATS = Object.keys(HOSTS);

const NOT_ARTIST = {
  Bandcamp: /^(www|daily|get|blog|help|forum|store)\./i,
  SoundCloud:
    /^(you|discover|search|stream|upload|pages|charts|tags|playlists|settings|terms-of-use|jobs|imprint|feed|notifications|messages|popular)$/i,
  Mixcloud:
    /^(discover|upload|select|pro|about|categories|tag|live|search|settings|dashboard|genres)$/i,
};

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export const decode = (s) =>
  String(s).replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (all, dec, hex, name) => {
    if (name) return ENT[name.toLowerCase()] || all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

const text = (s) =>
  decode(
    String(s ?? "")
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, t) =>
        t.replace(/&/g, "&amp;").replace(/</g, "&lt;")
      )
      .replace(/<[^>]*>/g, " ")
  )
    .replace(/[\u0000-\u001f\u007f\u200e\u200f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const tag = (xml, name) => {
  const m = new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">", "i").exec(xml);
  return m ? m[1] : "";
};

/* Follows redirects by hand so every hop stays on https and an allowed host. null = no such page. */
async function get(url, hosts, signal, max = 512 * 1024) {
  let at = url;
  for (let hop = 0; hop < 4; hop++) {
    const target = publicUrl(at, hosts);
    if (!target) throw new Error("moved somewhere else");

    const res = await fetch(target.href, {
      redirect: "manual",
      signal,
      headers: { "user-agent": UA, "accept-language": "en" },
    });

    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (res.body) res.body.cancel().catch(() => {});
      if (!next) throw new Error("answered " + res.status);
      at = new URL(next, target.href).href;
      continue;
    }

    if (res.status === 404 || res.status === 410) return null;
    if (!res.ok) throw new Error("answered " + res.status);
    return { body: await readCapped(res, max), url: target.href };
  }
  throw new Error("too many redirects");
}

async function getJson(url, hosts, signal) {
  const page = await get(url, hosts, signal);
  return page ? JSON.parse(page.body) : null;
}

const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

/* What a saved link points at: { url, id } (plus cc, the store country, for Apple), or null */
export function artistRef(plat, raw) {
  const url = HOSTS[plat]
    ? publicUrl(userLink(plat, typeof raw === "string" ? raw : ""), HOSTS[plat])
    : null;
  if (!url) return null;

  const parts = url.pathname.split("/").filter(Boolean);
  if (plat === "Bandcamp")
    return NOT_ARTIST.Bandcamp.test(url.hostname)
      ? null
      : { id: url.hostname, url: "https://" + url.hostname };
  if (plat === "Apple Music") {
    const at = parts.indexOf("artist");
    const match = at < 0 ? null : /^(?:id)?(\d{1,15})$/.exec(parts[parts.length - 1]);
    if (!match) return null;
    const cc = at > 0 && /^[a-z]{2}$/i.test(parts[0]) ? parts[0].toLowerCase() : "us";
    return { id: match[1], cc, url: "https://music.apple.com/" + cc + "/artist/" + match[1] };
  }

  if (plat === "YouTube") {
    if (parts[0] === "channel")
      return /^UC[\w-]{22}$/.test(parts[1] || "")
        ? { id: parts[1], url: "https://www.youtube.com/channel/" + parts[1] }
        : null;
    if (/^@./.test(parts[0] || "")) return { id: "", url: "https://www.youtube.com/" + parts[0] };
    if ((parts[0] === "user" || parts[0] === "c") && parts[1])
      return { id: "", url: "https://www.youtube.com/" + parts[0] + "/" + parts[1] };
    return null;
  }

  const user = parts[0] || "";
  if (!/^[\w-]{1,60}$/.test(user) || NOT_ARTIST[plat].test(user)) return null;
  return {
    id: user,
    url:
      plat === "SoundCloud"
        ? "https://soundcloud.com/" + user
        : "https://www.mixcloud.com/" + user + "/",
  };
}

/* ---- Readers, one per platform: (ref, signal) -> [{ n, u }] ---- */

const APPLE = /^itunes\.apple\.com$/i;

const READ = {
  async "Apple Music"(ref, signal) {
    const data = await getJson(
      "https://itunes.apple.com/lookup?id=" + ref.id + "&entity=song&limit=50&country=" + ref.cc,
      APPLE,
      signal
    );

    const songs = list(data && data.results).filter(
      (track) => track.wrapperType === "track" && track.kind === "song" && track.trackViewUrl
    );

    // songs they only guest on are a last resort
    const own = songs.filter((track) => String(track.artistId) === ref.id);
    return (own.length ? own : songs).map((track) => {
      let url = "";
      try {
        const link = new URL(track.trackViewUrl);
        const songId = link.searchParams.get("i");
        url =
          "https://music.apple.com" +
          link.pathname +
          (songId ? "?i=" + encodeURIComponent(songId) : "");
        if (!HOSTS["Apple Music"].test(link.hostname)) url = "";
      } catch (_) {}
      return { n: track.trackName, u: url };
    });
  },
  async YouTube(ref, signal) {
    let id = ref.id;
    if (!id) {
      const page = await get(ref.url, /^(www\.)?youtube\.com$/i, signal, 1536 * 1024);
      const match =
        page &&
        (/<link[^>]+rel="canonical"[^>]+href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/i.exec(
          page.body
        ) ||
          /<meta[^>]+itemprop="(?:identifier|channelId)"[^>]+content="(UC[\w-]{22})"/i.exec(
            page.body
          ) ||
          /feeds\/videos\.xml\?channel_id=(UC[\w-]{22})/.exec(page.body) ||
          /"externalId":"(UC[\w-]{22})"/.exec(page.body));

      if (!match) return [];
      id = match[1];
    }

    const feed = await get(
      "https://www.youtube.com/feeds/videos.xml?channel_id=" + id,
      /^www\.youtube\.com$/i,
      signal
    );

    const all = ((feed && feed.body.match(/<entry>[\s\S]*?<\/entry>/g)) || []).map((entry) => {
      const videoId = tag(entry, "yt:videoId").trim();
      return {
        n: text(tag(entry, "title")),
        u: /^[\w-]{11}$/.test(videoId) ? "https://www.youtube.com/watch?v=" + videoId : "",
        short: /<link[^>]+href="[^"]*\/shorts\//.test(entry),
      };
    });

    const full = all.filter((video) => !video.short);
    return full.length ? full : all;
  },
  async Bandcamp(ref, signal) {
    const own = new RegExp("^" + ref.id.replace(/\./g, "\\.") + "$", "i");
    const page = await get(ref.url + "/music", own, signal, 1024 * 1024);
    if (!page) return [];

    const out = [];
    for (const li of page.body.match(
      /<li\b[^>]*class="[^"]*music-grid-item[^"]*"[\s\S]*?<\/li>/gi
    ) || []) {
      const link = /<a\b[^>]*href="([^"]+)"/i.exec(li);
      const title = /<p\b[^>]*class="title"[^>]*>([\s\S]*?)<\/p>/i.exec(li);
      let url = null;
      try {
        url = link && new URL(decode(link[1]), ref.url);
      } catch (_) {}
      if (
        !url ||
        !title ||
        !own.test(url.hostname) ||
        !/^\/(track|album)\/[^/]+$/.test(url.pathname)
      )
        continue;

      out.push({
        n: text(title[1].replace(/<br\b[\s\S]*$/i, "").replace(/<span\b[\s\S]*$/i, "")),
        u: "https://" + ref.id + url.pathname,
      });
    }

    if (out.length)
      return out
        .filter((item) => item.u.includes("/track/"))
        .concat(out.filter((item) => item.u.includes("/album/")));

    // an artist with a single release: their music page is that release
    const meta = (name) => {
      const match = new RegExp('<meta[^>]+property="' + name + '"[^>]+content="([^"]*)"', "i").exec(
        page.body
      );
      return match ? decode(match[1]) : "";
    };

    let url = null;
    try {
      url = new URL(meta("og:url"));
    } catch (_) {}
    return url && own.test(url.hostname) && /^\/(track|album)\/[^/]+$/.test(url.pathname)
      ? [
          {
            n: text(meta("og:title")).replace(/, by .+$/, ""),
            u: "https://" + ref.id + url.pathname,
          },
        ]
      : [];
  },
  async SoundCloud(ref, signal) {
    const embed = await getJson(
      "https://soundcloud.com/oembed?format=json&url=" + encodeURIComponent(ref.url),
      HOSTS.SoundCloud,
      signal
    );

    const match =
      embed &&
      /api\.soundcloud\.com(?:%2F|\/)users(?:%2F|\/)(?:soundcloud(?:%3A|:)users(?:%3A|:))?(\d+)/i.exec(
        String(embed.html || "")
      );

    if (!match) return [];
    const feed = await get(
      "https://feeds.soundcloud.com/users/soundcloud:users:" + match[1] + "/sounds.rss",
      /^feeds\.soundcloud\.com$/i,
      signal
    );

    return ((feed && feed.body.match(/<item>[\s\S]*?<\/item>/g)) || []).map((item) => ({
      n: text(tag(item, "title")),
      u: text(tag(item, "link")),
    }));
  },
  async Mixcloud(ref, signal) {
    const data = await getJson(
      "https://api.mixcloud.com/" + ref.id + "/cloudcasts/?limit=" + MAX_EACH * 2,
      /^api\.mixcloud\.com$/i,
      signal
    );
    return list(data && data.data).map((show) => ({ n: show.name, u: show.url }));
  },
};

/* The one artist with exactly this name, or null when there are none or several */
const only = (found) => {
  const ids = new Map(found.filter(Boolean).map((ref) => [ref.id.toLowerCase(), ref]));
  return ids.size === 1 ? [...ids.values()][0] : null;
};

const SEARCH = {
  async "Apple Music"(name, signal) {
    const data = await getJson(
      "https://itunes.apple.com/search?" +
        new URLSearchParams({
          term: name,
          media: "music",
          entity: "musicArtist",
          attribute: "artistTerm",
          limit: "100",
          country: "us",
        }),
      APPLE,
      signal
    );
    return only(
      list(data && data.results)
        .filter(
          (artist) =>
            /^\d+$/.test(String(artist.artistId)) && norm(artist.artistName || "") === norm(name)
        )
        .map((artist) =>
          artistRef("Apple Music", "https://music.apple.com/us/artist/" + artist.artistId)
        )
    );
  },
  async Mixcloud(name, signal) {
    const data = await getJson(
      "https://api.mixcloud.com/search/?" +
        new URLSearchParams({ q: name, type: "user", limit: "50" }),
      /^api\.mixcloud\.com$/i,
      signal
    );
    return only(
      list(data && data.data)
        .filter((artist) => norm(artist.name || "") === norm(name))
        .map((artist) => artistRef("Mixcloud", artist.url))
    );
  },
};

/* Runs fn(signal) for at most WAIT ms, whatever it is waiting for. */
function timed(fn, wait) {
  const signal = AbortSignal.timeout(wait);
  return Promise.race([
    fn(signal),
    new Promise((_, no) =>
      signal.addEventListener("abort", () => no(new Error("took too long")), { once: true })
    ),
  ]);
}

function cleanSongs(plat, raw) {
  const out = [];
  const seen = new Set();
  const names = new Set();
  for (const song of raw) {
    const link = songLink(song.u);
    const title = text(
      typeof song.n === "string" ? song.n.replace(/&/g, "&amp;").replace(/</g, "&lt;") : ""
    ).slice(0, 150);
    const key = norm(title) || title;
    if (!link || link.p !== plat || !title || seen.has(link.u) || names.has(key)) continue;
    seen.add(link.u);
    names.add(key);
    out.push({ n: title, p: link.p, u: link.u });
    if (out.length >= MAX_EACH) break;
  }

  return out;
}

export async function findSongs(rawName, rawLinks, wait = WAIT) {
  const name = String(rawName || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  const given = rawLinks && typeof rawLinks === "object" ? rawLinks : {};
  const refs = {};
  const blocked = {};
  for (const plat of FIND_PLATS) {
    const link = typeof given[plat] === "string" ? given[plat].trim().slice(0, 400) : "";
    if (link) {
      refs[plat] = artistRef(plat, link);
      blocked[plat] = !refs[plat]; // a bad link isn't replaced by a guess
    }
  }

  const spotifyId =
    (/artist\/([A-Za-z0-9]{22})/.exec(String(given.Spotify || "")) ||
      /^([A-Za-z0-9]{22})$/.exec(String(given.Spotify || "").trim()) ||
      [])[1] || "";
  let lookup = null; // MusicBrainz is asked once, and only if some platform has no link
  const byName = () =>
    lookup ||
    (lookup = timed(() => suggestArtist(name, spotifyId), wait)
      .catch(() => null)
      .then((info) => {
        // same name, different artist
        const other = !!(info && spotifyId && info.spotify && info.spotify !== spotifyId);
        return {
          links: info && !other ? info.links : {},
          search: !other && !(info && (info.status === "ambiguous" || info.status === "skipped")),
        };
      }));

  const failed = [];
  const groups = await Promise.all(
    FIND_PLATS.map(async (plat) => {
      try {
        let ref = refs[plat];
        let by = "link";
        if (blocked[plat]) return null;
        if (!ref) {
          if (!norm(name)) return null;
          by = "name";
          const known = await byName();
          ref = artistRef(plat, known.links[plat]);
          if (!ref && !(known.search && SEARCH[plat])) return null;
        }

        return await timed(async (signal) => {
          const at = ref || (await SEARCH[plat](name, signal));
          const songs = at ? cleanSongs(plat, await READ[plat](at, signal)) : [];
          return songs.length ? { p: plat, url: at.url, by, songs } : null;
        }, wait);
      } catch (_) {
        failed.push(plat);
        return null;
      }
    })
  );

  return { platforms: groups.filter(Boolean), failed };
}
