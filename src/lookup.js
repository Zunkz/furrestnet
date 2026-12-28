// Lookups for the admin panel: MusicBrainz (genres + links for one artist) and Spotify (artists in a playlist).
// Only reachable through /api/admin/* after login.

import { cleanSocial } from "./artists.js";

const UA = "FurrestNet-admin/1.0 (https://furrest.net)";
// very generic names that would match the wrong artist (same list as tools/fill-genres.py)
const SKIP = new Set(["water", "musa", "maple", "kookie", "wisp", "delle", "fc5", "reivan", "biscuit", "chandler", "feather"]);
const NOT_GENRE = /^(seen live|furry|furries|fursuit|favorites?|favourites?|male vocalists?|female vocalists?|american|british|canadian|german|french|australian|japanese|swedish|finnish|dutch|usa|uk|under ?rated|awesome|love|cool|good|beautiful|my music|check out|spotify|bandcamp|all|albums? i own|\d{4}s?|00s|10s|20s|youtube|soundcloud|furry music|vocalists?)$/i;
const CANON = {
  "hip hop": "HIP-HOP", hiphop: "HIP-HOP", "hip-hop": "HIP-HOP", rap: "RAP",
  "drum and bass": "DRUM AND BASS", dnb: "DRUM AND BASS", "drum n bass": "DRUM AND BASS", "drum'n'bass": "DRUM AND BASS",
  electronic: "ELECTRONIC", electronica: "ELECTRONICA", electro: "ELECTRO", edm: "EDM",
  "indie rock": "INDIE ROCK", "indie pop": "INDIE POP", "indie folk": "INDIE FOLK", indie: "INDIE",
  "singer-songwriter": "SINGER-SONGWRITER", "singer songwriter": "SINGER-SONGWRITER",
  alternative: "ALTERNATIVE", "alternative rock": "ALT ROCK", "alt rock": "ALT ROCK",
  "synth pop": "SYNTHPOP", synthpop: "SYNTHPOP", "bedroom pop": "BEDROOM POP", "lo-fi": "LOFI", lofi: "LOFI", "lo fi": "LOFI",
  hyperpop: "HYPERPOP", chiptune: "CHIPTUNE", "8bit": "CHIPTUNE", "future funk": "FUTURE FUNK",
  "pop punk": "POP PUNK", "post-rock": "POST ROCK", "post rock": "POST ROCK", "post-hardcore": "POST HARDCORE",
  "midwest emo": "EMO", emo: "EMO", "r&b": "RNB", rnb: "RNB", "dark ambient": "DARK AMBIENT",
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const norm = (s) => String(s).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const mbEscape = (s) => s.replace(/([+\-&|!(){}[\]^"~*?:\\/])/g, "\\$1");

function cleanTags(pairs, limit = 3) {
  const out = [];
  for (const [tag] of pairs) {
    const t = String(tag).trim().toLowerCase();
    if (!t || NOT_GENRE.test(t) || t.length > 28) continue;
    const g = CANON[t] || t.toUpperCase();
    if (!out.includes(g)) out.push(g);
    if (out.length >= limit) break;
  }
  return out;
}

async function mb(url, first) {
  if (!first) await sleep(1100); // MusicBrainz asks for at most about one request per second
  for (let n = 0; n < 4; n++) {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" } });
    if (r.ok) return r.json();
    if ((r.status === 429 || r.status === 503) && n < 3) {
      const ra = Number(r.headers.get("retry-after")); // MusicBrainz says how long to wait when it is throttling
      await sleep(Math.min(ra > 0 ? ra * 1000 : 3000 * (n + 1), 10000));
      continue;
    }
    throw Object.assign(new Error("MusicBrainz answered " + r.status + (r.status === 503 || r.status === 429 ? " (it is limiting requests; try again in a minute)" : "")), { status: 502 });
  }
}

// Links MusicBrainz lists for an artist -> the platforms the Music Index shows (same rules as tools/fill-genres.py).
// Spotify's value is the 22-character artist id; every other value is a clean https:// profile address.
const SC_RESERVED = new Set(["you", "discover", "search", "stream", "upload", "pages", "charts", "tags", "playlists", "settings", "terms-of-use", "jobs", "imprint", "community-guidelines", "feed", "notifications", "messages", "popular"]);
const MC_RESERVED = new Set(["discover", "upload", "select", "pro", "about", "categories", "tag", "live", "search", "settings", "dashboard"]);
const BC_NOT_ARTIST = new Set(["www", "daily", "bandcamp", "get", "blog", "help", "forum"]);

function classify(url, relType) {
  let u;
  try { u = new URL(String(url || "").trim()); } catch (_) { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  let host = u.hostname.toLowerCase();
  if (!host) return null;
  if (host.startsWith("www.")) host = host.slice(4);
  let parts = u.pathname.split("/").filter(Boolean);
  const dec = (x) => { try { return decodeURIComponent(x); } catch (_) { return x; } };

  if (host === "open.spotify.com") {
    if (parts[0] && parts[0].startsWith("intl-")) parts = parts.slice(1);
    if (parts.length >= 2 && parts[0] === "artist" && /^[A-Za-z0-9]{22}$/.test(parts[1])) return ["Spotify", parts[1]];
    return null;
  }
  if (host.endsWith(".bandcamp.com")) {
    const sub = host.slice(0, -".bandcamp.com".length);
    if (sub && !sub.includes(".") && !BC_NOT_ARTIST.has(sub)) return ["Bandcamp", "https://" + sub + ".bandcamp.com"];
    return null;
  }
  if (relType === "bandcamp" && host !== "bandcamp.com") return ["Bandcamp", "https://" + host]; // an artist's own domain that MusicBrainz files as their Bandcamp
  if (host === "soundcloud.com" || host === "m.soundcloud.com") {
    if (parts[0] && !SC_RESERVED.has(parts[0].toLowerCase())) return ["SoundCloud", "https://soundcloud.com/" + parts[0]];
    return null;
  }
  if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
    if (parts[0] && parts[0].startsWith("@") && parts[0].length > 1) return ["YouTube", "https://www.youtube.com/" + parts[0]];
    if (parts.length >= 2 && ["channel", "user", "c"].includes(parts[0])) return ["YouTube", "https://www.youtube.com/" + parts[0] + "/" + parts[1]];
    return null;
  }
  if (host === "music.apple.com" || host === "itunes.apple.com" || host === "geo.music.apple.com") {
    const i = parts.indexOf("artist");
    if (i >= 0) {
      const rest = parts.slice(i + 1);
      if (rest.length && /^\d+$/.test(rest[rest.length - 1])) {
        const cc = i > 0 && /^[a-z]{2}$/.test(parts[0]) ? parts[0] : "us";
        return ["Apple Music", "https://music.apple.com/" + cc + "/artist/" + rest.slice(0, 2).map(dec).map(encodeURIComponent).join("/")];
      }
    }
    return null;
  }
  if (host === "tidal.com" || host === "listen.tidal.com" || host === "play.tidal.com") {
    const i = parts.indexOf("artist");
    if (i >= 0 && parts[i + 1] && /^\d+$/.test(parts[i + 1])) return ["Tidal", "https://tidal.com/artist/" + parts[i + 1]];
    return null;
  }
  if (host === "mixcloud.com") {
    if (parts[0] && !MC_RESERVED.has(parts[0].toLowerCase())) return ["Mixcloud", "https://www.mixcloud.com/" + parts[0] + "/"];
    return null;
  }
  return null;
}

// Bluesky and Twitter / X accounts MusicBrainz lists for the artist -> ["Bluesky" | "Twitter", clean link], or null.
// Paths that are pages of the site rather than accounts (x.com/intent/..., x.com/search...) are ignored.
const TW_RESERVED = new Set(["intent", "share", "home", "i", "search", "hashtag", "explore", "login", "signup", "settings", "messages", "notifications", "compose", "tos", "privacy", "about", "download"]);
function classifySocial(url) {
  let u;
  try { u = new URL(String(url || "").trim()); } catch (_) { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  let host = u.hostname.toLowerCase();
  if (host.startsWith("www.")) host = host.slice(4);
  const parts = u.pathname.split("/").filter(Boolean);
  if (host === "bsky.app") {
    if (parts[0] !== "profile" || !parts[1]) return null;
    const v = cleanSocial("Bluesky", "https://bsky.app/profile/" + parts[1]);
    return v ? ["Bluesky", v] : null;
  }
  if (host === "instagram.com") {
    if (!parts[0]) return null;
    const v = cleanSocial("Instagram", "https://www.instagram.com/" + parts[0]);
    return v ? ["Instagram", v] : null;
  }
  if (host === "twitter.com" || host === "x.com" || host === "mobile.twitter.com") {
    if (!parts[0] || TW_RESERVED.has(parts[0].toLowerCase())) return null;
    const v = cleanSocial("Twitter", "https://x.com/" + parts[0]);
    return v ? ["Twitter", v] : null;
  }
  return null;
}

function collectLinks(relations) {
  const out = { spotify: "", links: {}, socials: {} };
  for (const rel of relations || []) {
    if (rel.ended) continue;
    const res = (rel.url && rel.url.resource) || "";
    const soc = classifySocial(res);
    if (soc) { if (!out.socials[soc[0]]) out.socials[soc[0]] = soc[1]; continue; }
    const hit = classify(res, rel.type || "");
    if (!hit) continue;
    if (hit[0] === "Spotify") { if (!out.spotify) out.spotify = hit[1]; }
    else if (!out.links[hit[0]] && hit[1].length <= 400) out.links[hit[0]] = hit[1];
  }
  return out;
}

async function detail(id) {
  const full = await mb("https://musicbrainz.org/ws/2/artist/" + id + "?inc=genres+tags+url-rels&fmt=json");
  const pairs = (full.genres || []).map((g) => [g.name, g.count || 1]);
  const tags = (full.tags || []).map((t) => [t.name, t.count || 1]);
  const use = pairs.length ? pairs : tags;
  use.sort((x, y) => y[1] - x[1]);
  return { genres: cleanTags(use), ...collectLinks(full.relations) };
}

// Genres, Spotify ID, artist-page links and social accounts for one name. Exact name (or alias) matches only, so look-alikes aren't picked up.
// If several MusicBrainz artists share the name, none is used ("ambiguous") unless one of them has the Spotify id the artist already has (hintSpotify).
// Returns { genres, spotify, links, socials (Bluesky / Twitter), found, status: "found" | "empty" | "none" | "ambiguous" | "skipped", mbid }.
export async function suggestArtist(name, hintSpotify = "") {
  const out = { genres: [], spotify: "", links: {}, socials: {}, found: false, status: "none", mbid: "" };
  const want = norm(name);
  if (!want) return out;
  if (SKIP.has(name.toLowerCase())) return { ...out, skipped: true, status: "skipped" };
  const q = new URLSearchParams({ query: 'artist:"' + mbEscape(name) + '"', fmt: "json", limit: "8" });
  const d = await mb("https://musicbrainz.org/ws/2/artist?" + q, true);
  const cands = (d.artists || []).filter((a) => {
    const names = [a.name, a["sort-name"], ...(a.aliases || []).map((x) => x.name)].filter(Boolean);
    return (a.score || 0) >= 90 && names.some((n) => norm(n) === want);
  });
  if (!cands.length) return out;
  const pool = cands.filter((a) => norm(a.name || "") === want);
  const use = pool.length ? pool : cands;
  let pick = null;
  if (use.length === 1) pick = { a: use[0], ...(await detail(use[0].id)) };
  else {
    if (hintSpotify) {
      for (const a of use.slice(0, 3)) {
        const x = await detail(a.id);
        if (x.spotify === hintSpotify) { pick = { a, ...x }; break; }
      }
    }
    if (!pick) return { ...out, status: "ambiguous" };
  }
  const found = !!(pick.genres.length || pick.spotify || Object.keys(pick.links).length || Object.keys(pick.socials).length);
  return { genres: pick.genres, spotify: pick.spotify, links: pick.links, socials: pick.socials, found, status: found ? "found" : "empty", mbid: pick.a.id };
}

// First artist of every track in a public Spotify playlist: [{ name, id }]. Needs SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET.
export async function playlistArtists(env, input) {
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET)
    throw Object.assign(new Error("Playlist import isn't set up: add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET as Worker secrets (see docs/admin-setup.md). You can still paste the names."), { status: 503 });
  const m = /playlist[/:]([A-Za-z0-9]{22})/.exec(input) || /^([A-Za-z0-9]{22})$/.exec(input.trim());
  if (!m) throw Object.assign(new Error("That doesn't look like a Spotify playlist link."), { status: 400 });
  const token = await spotifyToken(env);
  // Spotify renamed this call from /tracks to /items in 2026 (and each entry's "track" to "item")
  let next = "https://api.spotify.com/v1/playlists/" + m[1] + "/items?limit=100";
  const seen = new Set(), artists = [];
  let pages = 0;
  while (next && pages < 10) {
    const r = await fetch(next, { headers: { authorization: "Bearer " + token } });
    if (r.status === 429) throw Object.assign(new Error("Spotify is rate-limiting. Try again in a minute."), { status: 429 });
    if (!r.ok) throw Object.assign(new Error(r.status === 404 || r.status === 403 ? "Spotify couldn't read that playlist (is it public?)." : "Spotify answered " + r.status), { status: 502 });
    const j = await r.json();
    for (const it of j.items || []) {
      const t = it && (it.item || it.track), a = t && t.artists && t.artists[0];
      if (!a || !a.name) continue;
      const k = a.name.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k); artists.push({ name: a.name, id: a.id || "" });
    }
    next = j.next; pages++;
  }
  return { artists, truncated: !!next };
}

// Cached Spotify app token (client-credentials flow), shared by playlist import and ID search.
let spTok = { v: "", exp: 0 };
async function spotifyToken(env) {
  if (spTok.v && Date.now() < spTok.exp) return spTok.v;
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET)
    throw Object.assign(new Error("Spotify isn't set up: add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET as Worker secrets (see docs/admin-setup.md)."), { status: 503 });
  const tr = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { authorization: "Basic " + btoa(env.SPOTIFY_CLIENT_ID + ":" + env.SPOTIFY_CLIENT_SECRET), "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!tr.ok) throw Object.assign(new Error("Spotify refused the saved client ID / secret."), { status: 502 });
  const j = await tr.json();
  spTok = { v: j.access_token, exp: Date.now() + Math.max(60, (j.expires_in || 3600) - 60) * 1000 };
  return spTok.v;
}

// Spotify artists whose name matches exactly (ignoring case/punctuation), most-followed first: { matches: [{ id, name, followers }] }
export async function spotifyMatches(env, name) {
  const token = await spotifyToken(env);
  const q = new URLSearchParams({ q: 'artist:"' + name.replace(/"/g, " ") + '"', type: "artist", limit: "10" });
  const r = await fetch("https://api.spotify.com/v1/search?" + q, { headers: { authorization: "Bearer " + token } });
  if (r.status === 429) throw Object.assign(new Error("Spotify is rate-limiting. Wait a minute and run it again."), { status: 429, retryAfter: Number(r.headers.get("retry-after")) || 30 });
  if (!r.ok) throw Object.assign(new Error("Spotify answered " + r.status), { status: 502 });
  const want = norm(name);
  const items = ((await r.json()).artists || {}).items || [];
  const matches = items
    .filter((a) => a && a.id && norm(a.name) === want)
    .map((a) => ({ id: a.id, name: a.name, followers: (a.followers && a.followers.total) || 0, popularity: a.popularity || 0 }))
    .sort((a, b) => b.followers - a.followers || b.popularity - a.popularity)
    .slice(0, 3);
  return { matches };
}

// Title of one Spotify track, album or playlist, so the song editor can fill the title in when a link is pasted: { n, t, by }
export async function spotifyItem(env, id, type) {
  const token = await spotifyToken(env);
  const kind = type === "album" || type === "playlist" ? type : "track";
  const r = await fetch("https://api.spotify.com/v1/" + kind + "s/" + id + (kind === "playlist" ? "?fields=name,owner(display_name)" : ""), { headers: { authorization: "Bearer " + token } });
  if (r.status === 429) throw Object.assign(new Error("Spotify is rate-limiting. Wait a minute and try again."), { status: 429, retryAfter: Number(r.headers.get("retry-after")) || 30 });
  if (r.status === 404) return {};
  if (!r.ok) throw Object.assign(new Error("Spotify answered " + r.status), { status: 502 });
  const j = await r.json();
  return { n: String(j.name || ""), t: kind, by: String(kind === "playlist" ? (j.owner || {}).display_name || "" : ((j.artists || [])[0] || {}).name || "") };
}

// The songs in one public Spotify playlist or album, for the artist pop-up: { tracks: [{ n, by, id }], total }. Kept for 10 minutes.
const plCache = new Map();
export async function playlistTracks(env, id, type) {
  const album = type === "album", key = (album ? "a:" : "p:") + id;
  const hit = plCache.get(key);
  if (hit && Date.now() - hit.at < 600000) return hit.v;
  const token = await spotifyToken(env);
  const get = (path) => fetch("https://api.spotify.com/v1/" + (album ? "albums/" : "playlists/") + id + path, { headers: { authorization: "Bearer " + token } });
  let r = await get(album ? "/tracks?limit=50" : "/items?limit=100");
  if (!album && (r.status === 404 || r.status === 400)) r = await get("/tracks?limit=100"); // older name of the same call
  if (r.status === 429) throw Object.assign(new Error("Spotify is rate-limiting. Try again in a minute."), { status: 429 });
  if (r.status === 404 || r.status === 403) throw Object.assign(new Error("Spotify couldn't read that " + (album ? "album" : "playlist") + " (is it public?)."), { status: 404 });
  if (!r.ok) throw Object.assign(new Error("Spotify answered " + r.status), { status: 502 });
  const j = await r.json();
  const tracks = [];
  for (const it of j.items || []) {
    const t = it && (album ? it : it.item || it.track);
    if (!t || !t.id || !/^[A-Za-z0-9]{22}$/.test(t.id) || !t.name || t.type === "episode") continue;
    tracks.push({ n: String(t.name).slice(0, 150), by: String(((t.artists || [])[0] || {}).name || "").slice(0, 80), id: t.id });
  }
  const v = { tracks, total: Number(j.total) || tracks.length };
  if (plCache.size > 200) plCache.clear();
  plCache.set(key, { at: Date.now(), v });
  return v;
}

// Picture and a few songs for one Spotify artist (for the profile pop-up): { img, songs: [{ n, id, t: "track" | "album" }] }.
// Spotify removed the artist top-tracks call in Feb 2026, so this searches the artist's tracks (most popular first) and
// falls back to their latest releases when the search finds none.
// The artist's picture from the Spotify app (the largest-but-reasonable one), or "".
export async function spotifyArtistImage(env, id) {
  const token = await spotifyToken(env);
  const r = await fetch("https://api.spotify.com/v1/artists/" + id, { headers: { authorization: "Bearer " + token } });
  if (r.status === 404) return "";
  if (!r.ok) throw new Error("Spotify answered " + r.status);
  const a = await r.json();
  const imgs = ((a && a.images) || []).filter((i) => i && i.url).sort((x, y) => (x.width || 0) - (y.width || 0));
  const pic = imgs.find((i) => (i.width || 0) >= 300) || imgs[imgs.length - 1];
  return pic ? pic.url : "";
}
const TOP_N = 4;
export async function spotifyProfile(env, id, name) {
  const token = await spotifyToken(env);
  const get = async (url) => {
    const r = await fetch(url, { headers: { authorization: "Bearer " + token } });
    if (r.status === 429) throw Object.assign(new Error("Spotify is rate-limiting. Wait a minute and run it again."), { status: 429, retryAfter: Number(r.headers.get("retry-after")) || 30 });
    if (r.status === 404) return null;
    if (!r.ok) throw Object.assign(new Error("Spotify answered " + r.status), { status: 502 });
    return r.json();
  };
  const out = { img: "", songs: [] };
  const a = await get("https://api.spotify.com/v1/artists/" + id);
  if (!a) return out;
  const imgs = (a.images || []).filter((i) => i && i.url).sort((x, y) => (x.width || 0) - (y.width || 0));
  const pic = imgs.find((i) => (i.width || 0) >= 300) || imgs[imgs.length - 1];
  if (pic) out.img = pic.url;
  const q = new URLSearchParams({ q: 'artist:"' + String(name).replace(/"/g, " ") + '"', type: "track", limit: "10" });
  const t = await get("https://api.spotify.com/v1/search?" + q);
  const seen = new Set();
  const tracks = (((t || {}).tracks || {}).items || [])
    .filter((x) => x && x.id && (x.artists || []).some((y) => y.id === id))
    .sort((x, y) => (y.popularity || 0) - (x.popularity || 0));
  for (const x of tracks) {
    const k = norm(x.name);
    if (seen.has(k)) continue;
    seen.add(k); out.songs.push({ n: x.name, id: x.id, t: "track" });
    if (out.songs.length >= TOP_N) break;
  }
  if (!out.songs.length) {
    const al = await get("https://api.spotify.com/v1/artists/" + id + "/albums?include_groups=single,album&limit=" + TOP_N);
    for (const x of (al && al.items) || []) if (x && x.id) out.songs.push({ n: x.name, id: x.id, t: "album" });
  }
  return out;
}
