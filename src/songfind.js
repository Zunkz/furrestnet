// Finds an artist's songs on the platforms other than Spotify, for "Find songs" on the artist form (Artists tab).
// POST /api/admin/songfind  { name, links: { Spotify, YouTube, Bandcamp, SoundCloud, "Apple Music", Mixcloud } }  (whatever is typed in the form)
//   -> { platforms: [ { p, url, by: "link" | "name", songs: [{ n, p, u }] } ], failed: [ "YouTube" ] }   (songs are in the format profiles.js stores)
// The artist's own link is used when there is one. Otherwise the links MusicBrainz lists for that exact name are used, and Apple Music and Mixcloud
// are searched for it; a name shared by several artists is never guessed.
//   Apple Music  iTunes Search API (search + lookup)        Mixcloud    api.mixcloud.com
//   YouTube      the channel's feed (feeds/videos.xml)      SoundCloud  oEmbed for the user number, then the user's RSS feed
//   Bandcamp     the artist's /music page
// Tidal isn't here: its API needs a key and its pages have no song list in them.
import { userLink } from "./artists.js";
import { suggestArtist, norm } from "./lookup.js";
import { publicUrl, readCapped } from "./picfind.js";
import { songLink } from "./profiles.js";

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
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
  SoundCloud: /^(you|discover|search|stream|upload|pages|charts|tags|playlists|settings|terms-of-use|jobs|imprint|feed|notifications|messages|popular)$/i,
  Mixcloud: /^(discover|upload|select|pro|about|categories|tag|live|search|settings|dashboard|genres)$/i,
};

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s) =>
  String(s).replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (all, d, x, name) => {
    if (name) return ENT[name.toLowerCase()] || all;
    const c = d ? Number(d) : parseInt(x, 16);
    return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : all;
  });
const text = (s) => decode(String(s ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;")).replace(/<[^>]*>/g, " ")).replace(/[\u0000-\u001f\u007f\u200e\u200f]/g, " ").replace(/\s+/g, " ").trim();
const tag = (xml, name) => { const m = new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">", "i").exec(xml); return m ? m[1] : ""; };

/* Reads one address. Redirects are followed by hand so every step stays on an https address that "hosts" allows. null = there is no such page. */
async function get(url, hosts, signal, max = 512 * 1024) {
  let at = url;
  for (let hop = 0; hop < 4; hop++) {
    const u = publicUrl(at, hosts);
    if (!u) throw new Error("moved somewhere else");
    const res = await fetch(u.href, { redirect: "manual", signal, headers: { "user-agent": UA, "accept-language": "en" } });
    if (res.status >= 300 && res.status < 400) {
      const to = res.headers.get("location");
      if (res.body) res.body.cancel().catch(() => {});
      if (!to) throw new Error("answered " + res.status);
      at = new URL(to, u.href).href;
      continue;
    }
    if (res.status === 404 || res.status === 410) return null;
    if (!res.ok) throw new Error("answered " + res.status);
    return { body: await readCapped(res, max), url: u.href };
  }
  throw new Error("too many redirects");
}
async function getJson(url, hosts, signal) {
  const r = await get(url, hosts, signal);
  return r ? JSON.parse(r.body) : null;
}
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

/* What a saved link points at on its platform: { url, id } (id = the artist number, user or channel; cc = Apple's store), or null. */
export function artistRef(p, raw) {
  const u = HOSTS[p] ? publicUrl(userLink(p, typeof raw === "string" ? raw : ""), HOSTS[p]) : null;
  if (!u) return null;
  const parts = u.pathname.split("/").filter(Boolean);
  if (p === "Bandcamp") return NOT_ARTIST.Bandcamp.test(u.hostname) ? null : { id: u.hostname, url: "https://" + u.hostname };
  if (p === "Apple Music") {
    const at = parts.indexOf("artist"), m = at < 0 ? null : /^(?:id)?(\d{1,15})$/.exec(parts[parts.length - 1]);
    if (!m) return null;
    const cc = at > 0 && /^[a-z]{2}$/i.test(parts[0]) ? parts[0].toLowerCase() : "us";
    return { id: m[1], cc, url: "https://music.apple.com/" + cc + "/artist/" + m[1] };
  }
  if (p === "YouTube") {
    if (parts[0] === "channel") return /^UC[\w-]{22}$/.test(parts[1] || "") ? { id: parts[1], url: "https://www.youtube.com/channel/" + parts[1] } : null;
    if (/^@./.test(parts[0] || "")) return { id: "", url: "https://www.youtube.com/" + parts[0] };
    if ((parts[0] === "user" || parts[0] === "c") && parts[1]) return { id: "", url: "https://www.youtube.com/" + parts[0] + "/" + parts[1] };
    return null;
  }
  const user = parts[0] || "";
  if (!/^[\w-]{1,60}$/.test(user) || NOT_ARTIST[p].test(user)) return null;
  return { id: user, url: p === "SoundCloud" ? "https://soundcloud.com/" + user : "https://www.mixcloud.com/" + user + "/" };
}

/* ---------------- one reader per platform: (ref, signal) -> [{ n, u }] ---------------- */

const APPLE = /^itunes\.apple\.com$/i;
const READ = {
  async "Apple Music"(ref, signal) {
    const j = await getJson("https://itunes.apple.com/lookup?id=" + ref.id + "&entity=song&limit=50&country=" + ref.cc, APPLE, signal);
    const songs = list(j && j.results).filter((r) => r.wrapperType === "track" && r.kind === "song" && r.trackViewUrl);
    const own = songs.filter((r) => String(r.artistId) === ref.id); // songs they only guest on are left for when there is nothing else
    return (own.length ? own : songs).map((r) => {
      let u = "";
      try {
        const x = new URL(r.trackViewUrl), i = x.searchParams.get("i");
        u = "https://music.apple.com" + x.pathname + (i ? "?i=" + encodeURIComponent(i) : "");
        if (!HOSTS["Apple Music"].test(x.hostname)) u = "";
      } catch (_) {}
      return { n: r.trackName, u };
    });
  },
  async YouTube(ref, signal) {
    let id = ref.id;
    if (!id) {
      const page = await get(ref.url, /^(www\.)?youtube\.com$/i, signal, 1536 * 1024);
      const m = page && (/<link[^>]+rel="canonical"[^>]+href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/i.exec(page.body) || /<meta[^>]+itemprop="(?:identifier|channelId)"[^>]+content="(UC[\w-]{22})"/i.exec(page.body) || /feeds\/videos\.xml\?channel_id=(UC[\w-]{22})/.exec(page.body) || /"externalId":"(UC[\w-]{22})"/.exec(page.body));
      if (!m) return [];
      id = m[1];
    }
    const feed = await get("https://www.youtube.com/feeds/videos.xml?channel_id=" + id, /^www\.youtube\.com$/i, signal);
    const all = ((feed && feed.body.match(/<entry>[\s\S]*?<\/entry>/g)) || []).map((e) => {
      const v = tag(e, "yt:videoId").trim();
      return { n: text(tag(e, "title")), u: /^[\w-]{11}$/.test(v) ? "https://www.youtube.com/watch?v=" + v : "", short: /<link[^>]+href="[^"]*\/shorts\//.test(e) };
    });
    const full = all.filter((x) => !x.short);
    return full.length ? full : all;
  },
  async Bandcamp(ref, signal) {
    const own = new RegExp("^" + ref.id.replace(/\./g, "\\.") + "$", "i");
    const r = await get(ref.url + "/music", own, signal, 1024 * 1024);
    if (!r) return [];
    const out = [];
    for (const li of r.body.match(/<li\b[^>]*class="[^"]*music-grid-item[^"]*"[\s\S]*?<\/li>/gi) || []) {
      const a = /<a\b[^>]*href="([^"]+)"/i.exec(li), t = /<p\b[^>]*class="title"[^>]*>([\s\S]*?)<\/p>/i.exec(li);
      let u = null;
      try { u = a && new URL(decode(a[1]), ref.url); } catch (_) {}
      if (!u || !t || !own.test(u.hostname) || !/^\/(track|album)\/[^/]+$/.test(u.pathname)) continue;
      out.push({ n: text(t[1].replace(/<br\b[\s\S]*$/i, "").replace(/<span\b[\s\S]*$/i, "")), u: "https://" + ref.id + u.pathname });
    }
    if (out.length) return out.filter((x) => x.u.includes("/track/")).concat(out.filter((x) => x.u.includes("/album/")));
    // an artist with a single release: their music page is that release
    const meta = (k) => { const m = new RegExp('<meta[^>]+property="' + k + '"[^>]+content="([^"]*)"', "i").exec(r.body); return m ? decode(m[1]) : ""; };
    let u = null;
    try { u = new URL(meta("og:url")); } catch (_) {}
    return u && own.test(u.hostname) && /^\/(track|album)\/[^/]+$/.test(u.pathname) ? [{ n: text(meta("og:title")).replace(/, by .+$/, ""), u: "https://" + ref.id + u.pathname }] : [];
  },
  async SoundCloud(ref, signal) {
    const o = await getJson("https://soundcloud.com/oembed?format=json&url=" + encodeURIComponent(ref.url), HOSTS.SoundCloud, signal);
    const m = o && /api\.soundcloud\.com(?:%2F|\/)users(?:%2F|\/)(?:soundcloud(?:%3A|:)users(?:%3A|:))?(\d+)/i.exec(String(o.html || ""));
    if (!m) return [];
    const feed = await get("https://feeds.soundcloud.com/users/soundcloud:users:" + m[1] + "/sounds.rss", /^feeds\.soundcloud\.com$/i, signal);
    return ((feed && feed.body.match(/<item>[\s\S]*?<\/item>/g)) || []).map((e) => ({ n: text(tag(e, "title")), u: text(tag(e, "link")) }));
  },
  async Mixcloud(ref, signal) {
    const j = await getJson("https://api.mixcloud.com/" + ref.id + "/cloudcasts/?limit=" + MAX_EACH * 2, /^api\.mixcloud\.com$/i, signal);
    return list(j && j.data).map((x) => ({ n: x.name, u: x.url }));
  },
};

/* The one artist with exactly this name (ignoring case and punctuation), or null when there are none or several. */
const only = (found) => { const ids = new Map(found.filter(Boolean).map((r) => [r.id.toLowerCase(), r])); return ids.size === 1 ? [...ids.values()][0] : null; };
const SEARCH = {
  async "Apple Music"(name, signal) {
    const j = await getJson("https://itunes.apple.com/search?" + new URLSearchParams({ term: name, media: "music", entity: "musicArtist", attribute: "artistTerm", limit: "100", country: "us" }), APPLE, signal);
    return only(list(j && j.results).filter((a) => /^\d+$/.test(String(a.artistId)) && norm(a.artistName || "") === norm(name)).map((a) => artistRef("Apple Music", "https://music.apple.com/us/artist/" + a.artistId)));
  },
  async Mixcloud(name, signal) {
    const j = await getJson("https://api.mixcloud.com/search/?" + new URLSearchParams({ q: name, type: "user", limit: "50" }), /^api\.mixcloud\.com$/i, signal);
    return only(list(j && j.data).filter((a) => norm(a.name || "") === norm(name)).map((a) => artistRef("Mixcloud", a.url)));
  },
};

/* Runs fn(signal) for at most WAIT ms, whatever it is waiting for. */
function timed(fn, wait) {
  const signal = AbortSignal.timeout(wait);
  return Promise.race([fn(signal), new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("took too long")), { once: true }))]);
}

function cleanSongs(p, raw) {
  const out = [], seen = new Set(), names = new Set();
  for (const s of raw) {
    const it = songLink(s.u), n = text(typeof s.n === "string" ? s.n.replace(/&/g, "&amp;").replace(/</g, "&lt;") : "").slice(0, 150), k = norm(n) || n;
    if (!it || it.p !== p || !n || seen.has(it.u) || names.has(k)) continue;
    seen.add(it.u); names.add(k);
    out.push({ n, p: it.p, u: it.u });
    if (out.length >= MAX_EACH) break;
  }
  return out;
}

export async function findSongs(rawName, rawLinks, wait = WAIT) {
  const name = String(rawName || "").replace(/\s+/g, " ").trim().slice(0, 120);
  const given = rawLinks && typeof rawLinks === "object" ? rawLinks : {};
  const refs = {}, blocked = {};
  for (const p of FIND_PLATS) {
    const v = typeof given[p] === "string" ? given[p].trim().slice(0, 400) : "";
    if (v) { refs[p] = artistRef(p, v); blocked[p] = !refs[p]; } // a link that can't be used isn't replaced by a guess
  }
  const sp = (/artist\/([A-Za-z0-9]{22})/.exec(String(given.Spotify || "")) || /^([A-Za-z0-9]{22})$/.exec(String(given.Spotify || "").trim()) || [])[1] || "";
  let mb = null; // what MusicBrainz knows about the name, asked once and only if a platform has no link
  const byName = () => mb || (mb = timed(() => suggestArtist(name, sp), wait).catch(() => null).then((s) => {
    const other = !!(s && sp && s.spotify && s.spotify !== sp); // same name, different artist
    return { links: s && !other ? s.links : {}, search: !other && !(s && (s.status === "ambiguous" || s.status === "skipped")) };
  }));
  const failed = [];
  const groups = await Promise.all(FIND_PLATS.map(async (p) => {
    try {
      let ref = refs[p], by = "link";
      if (blocked[p]) return null;
      if (!ref) {
        if (!norm(name)) return null;
        by = "name";
        const known = await byName();
        ref = artistRef(p, known.links[p]);
        if (!ref && !(known.search && SEARCH[p])) return null;
      }
      return await timed(async (signal) => {
        const at = ref || (await SEARCH[p](name, signal));
        const songs = at ? cleanSongs(p, await READ[p](at, signal)) : [];
        return songs.length ? { p, url: at.url, by, songs } : null;
      }, wait);
    } catch (_) {
      failed.push(p);
      return null;
    }
  }));
  return { platforms: groups.filter(Boolean), failed };
}
