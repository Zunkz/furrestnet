// Lookups for the admin panel: MusicBrainz (genres + links) and Spotify.
// The public pop-up playlists and the picture search use a few of these too.

import { cleanSocial } from "./artists.js";

const UA = "FurrestNet-admin/1.0 (https://furrest.net)";

// generic names that match the wrong artist (same list as tools/fill-genres.py)
const SKIP = new Set([
  "water",
  "musa",
  "maple",
  "kookie",
  "wisp",
  "delle",
  "fc5",
  "reivan",
  "biscuit",
  "chandler",
  "feather",
]);

const NOT_GENRE =
  /^(seen live|furry|furries|fursuit|favorites?|favourites?|male vocalists?|female vocalists?|american|british|canadian|german|french|australian|japanese|swedish|finnish|dutch|usa|uk|under ?rated|awesome|love|cool|good|beautiful|my music|check out|spotify|bandcamp|all|albums? i own|\d{4}s?|00s|10s|20s|youtube|soundcloud|furry music|vocalists?)$/i;

const CANON = {
  "hip hop": "HIP-HOP",
  hiphop: "HIP-HOP",
  "hip-hop": "HIP-HOP",
  rap: "RAP",
  "drum and bass": "DRUM AND BASS",
  dnb: "DRUM AND BASS",
  "drum n bass": "DRUM AND BASS",
  "drum'n'bass": "DRUM AND BASS",
  electronic: "ELECTRONIC",
  electronica: "ELECTRONICA",
  electro: "ELECTRO",
  edm: "EDM",
  "indie rock": "INDIE ROCK",
  "indie pop": "INDIE POP",
  "indie folk": "INDIE FOLK",
  indie: "INDIE",
  "singer-songwriter": "SINGER-SONGWRITER",
  "singer songwriter": "SINGER-SONGWRITER",
  alternative: "ALTERNATIVE",
  "alternative rock": "ALT ROCK",
  "alt rock": "ALT ROCK",
  "synth pop": "SYNTHPOP",
  synthpop: "SYNTHPOP",
  "bedroom pop": "BEDROOM POP",
  "lo-fi": "LOFI",
  lofi: "LOFI",
  "lo fi": "LOFI",
  hyperpop: "HYPERPOP",
  chiptune: "CHIPTUNE",
  "8bit": "CHIPTUNE",
  "future funk": "FUTURE FUNK",
  "pop punk": "POP PUNK",
  "post-rock": "POST ROCK",
  "post rock": "POST ROCK",
  "post-hardcore": "POST HARDCORE",
  "midwest emo": "EMO",
  emo: "EMO",
  "r&b": "RNB",
  rnb: "RNB",
  "dark ambient": "DARK AMBIENT",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const norm = (s) =>
  String(s)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

export const mbEscape = (s) => s.replace(/([+\-&|!(){}[\]^"~*?:\\/])/g, "\\$1");

function cleanTags(pairs, limit = 3) {
  const out = [];
  for (const [tag] of pairs) {
    const name = String(tag).trim().toLowerCase();
    if (!name || NOT_GENRE.test(name) || name.length > 28) continue;
    const genre = CANON[name] || name.toUpperCase();
    if (!out.includes(genre)) out.push(genre);
    if (out.length >= limit) break;
  }
  return out;
}

export async function mb(url, first) {
  if (!first) await sleep(1100); // MusicBrainz asks for at most about one request per second
  for (let tries = 0; tries < 4; tries++) {
    const res = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" } });
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status === 503) && tries < 3) {
      // MusicBrainz says how long to wait when it is throttling
      const retryAfter = Number(res.headers.get("retry-after"));
      await sleep(Math.min(retryAfter > 0 ? retryAfter * 1000 : 3000 * (tries + 1), 10000));
      continue;
    }

    throw Object.assign(
      new Error(
        "MusicBrainz answered " +
          res.status +
          (res.status === 503 || res.status === 429
            ? " (it is limiting requests; try again in a minute)"
            : "")
      ),
      { status: 502 }
    );
  }
}

// Reserved paths that aren't artist pages. Same rules as tools/fill-genres.py.
const SC_RESERVED = new Set([
  "you",
  "discover",
  "search",
  "stream",
  "upload",
  "pages",
  "charts",
  "tags",
  "playlists",
  "settings",
  "terms-of-use",
  "jobs",
  "imprint",
  "community-guidelines",
  "feed",
  "notifications",
  "messages",
  "popular",
]);

const MC_RESERVED = new Set([
  "discover",
  "upload",
  "select",
  "pro",
  "about",
  "categories",
  "tag",
  "live",
  "search",
  "settings",
  "dashboard",
]);

const BC_NOT_ARTIST = new Set(["www", "daily", "bandcamp", "get", "blog", "help", "forum"]);

function classify(url, relType) {
  let parsed;
  try {
    parsed = new URL(String(url || "").trim());
  } catch (_) {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;

  let host = parsed.hostname.toLowerCase();
  if (!host) return null;
  if (host.startsWith("www.")) host = host.slice(4);

  let parts = parsed.pathname.split("/").filter(Boolean);
  const safeDecode = (text) => {
    try {
      return decodeURIComponent(text);
    } catch (_) {
      return text;
    }
  };

  if (host === "open.spotify.com") {
    if (parts[0] && parts[0].startsWith("intl-")) parts = parts.slice(1);
    if (parts.length >= 2 && parts[0] === "artist" && /^[A-Za-z0-9]{22}$/.test(parts[1]))
      return ["Spotify", parts[1]];
    return null;
  }

  if (host.endsWith(".bandcamp.com")) {
    const sub = host.slice(0, -".bandcamp.com".length);
    if (sub && !sub.includes(".") && !BC_NOT_ARTIST.has(sub))
      return ["Bandcamp", "https://" + sub + ".bandcamp.com"];
    return null;
  }

  // an artist's own domain that MusicBrainz files as their Bandcamp
  if (relType === "bandcamp" && host !== "bandcamp.com") return ["Bandcamp", "https://" + host];
  if (host === "soundcloud.com" || host === "m.soundcloud.com") {
    if (parts[0] && !SC_RESERVED.has(parts[0].toLowerCase()))
      return ["SoundCloud", "https://soundcloud.com/" + parts[0]];
    return null;
  }

  if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
    if (parts[0] && parts[0].startsWith("@") && parts[0].length > 1)
      return ["YouTube", "https://www.youtube.com/" + parts[0]];
    if (parts.length >= 2 && ["channel", "user", "c"].includes(parts[0]))
      return ["YouTube", "https://www.youtube.com/" + parts[0] + "/" + parts[1]];
    return null;
  }

  if (host === "music.apple.com" || host === "itunes.apple.com" || host === "geo.music.apple.com") {
    const at = parts.indexOf("artist");
    if (at >= 0) {
      const rest = parts.slice(at + 1);
      if (rest.length && /^\d+$/.test(rest[rest.length - 1])) {
        const cc = at > 0 && /^[a-z]{2}$/.test(parts[0]) ? parts[0] : "us";
        return [
          "Apple Music",
          "https://music.apple.com/" +
            cc +
            "/artist/" +
            rest.slice(0, 2).map(safeDecode).map(encodeURIComponent).join("/"),
        ];
      }
    }
    return null;
  }

  if (host === "tidal.com" || host === "listen.tidal.com" || host === "play.tidal.com") {
    const at = parts.indexOf("artist");
    if (at >= 0 && parts[at + 1] && /^\d+$/.test(parts[at + 1]))
      return ["Tidal", "https://tidal.com/artist/" + parts[at + 1]];
    return null;
  }

  if (host === "mixcloud.com") {
    if (parts[0] && !MC_RESERVED.has(parts[0].toLowerCase()))
      return ["Mixcloud", "https://www.mixcloud.com/" + parts[0] + "/"];
    return null;
  }

  return null;
}

// x.com paths that are pages of the site rather than accounts
const TW_RESERVED = new Set([
  "intent",
  "share",
  "home",
  "i",
  "search",
  "hashtag",
  "explore",
  "login",
  "signup",
  "settings",
  "messages",
  "notifications",
  "compose",
  "tos",
  "privacy",
  "about",
  "download",
]);

function classifySocial(url) {
  let parsed;
  try {
    parsed = new URL(String(url || "").trim());
  } catch (_) {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;

  let host = parsed.hostname.toLowerCase();
  if (host.startsWith("www.")) host = host.slice(4);

  const parts = parsed.pathname.split("/").filter(Boolean);
  if (host === "bsky.app") {
    if (parts[0] !== "profile" || !parts[1]) return null;
    const link = cleanSocial("Bluesky", "https://bsky.app/profile/" + parts[1]);
    return link ? ["Bluesky", link] : null;
  }

  if (host === "instagram.com") {
    if (!parts[0]) return null;
    const link = cleanSocial("Instagram", "https://www.instagram.com/" + parts[0]);
    return link ? ["Instagram", link] : null;
  }

  if (host === "twitter.com" || host === "x.com" || host === "mobile.twitter.com") {
    if (!parts[0] || TW_RESERVED.has(parts[0].toLowerCase())) return null;
    const link = cleanSocial("Twitter", "https://x.com/" + parts[0]);
    return link ? ["Twitter", link] : null;
  }

  return null;
}

function collectLinks(relations) {
  const out = { spotify: "", links: {}, socials: {} };
  for (const rel of relations || []) {
    if (rel.ended) continue;

    const address = (rel.url && rel.url.resource) || "";
    const social = classifySocial(address);
    if (social) {
      if (!out.socials[social[0]]) out.socials[social[0]] = social[1];
      continue;
    }

    const hit = classify(address, rel.type || "");
    if (!hit) continue;
    if (hit[0] === "Spotify") {
      if (!out.spotify) out.spotify = hit[1];
    } else if (!out.links[hit[0]] && hit[1].length <= 400) out.links[hit[0]] = hit[1];
  }
  return out;
}

async function detail(id) {
  const full = await mb(
    "https://musicbrainz.org/ws/2/artist/" + id + "?inc=genres+tags+url-rels&fmt=json"
  );
  const pairs = (full.genres || []).map((g) => [g.name, g.count || 1]);
  const tags = (full.tags || []).map((t) => [t.name, t.count || 1]);
  const use = pairs.length ? pairs : tags;
  use.sort((x, y) => y[1] - x[1]);
  return { genres: cleanTags(use), ...collectLinks(full.relations) };
}

// Genres, Spotify id, links and socials for one name. Exact name or alias matches only.
// If several artists share the name none is used ("ambiguous"), unless one of them has the
// Spotify id we already know (hintSpotify).
// status: "found" | "empty" | "none" | "ambiguous" | "skipped"
export async function suggestArtist(name, hintSpotify = "") {
  const out = {
    genres: [],
    spotify: "",
    links: {},
    socials: {},
    found: false,
    status: "none",
    mbid: "",
  };

  const want = norm(name);
  if (!want) return out;
  if (SKIP.has(name.toLowerCase())) return { ...out, skipped: true, status: "skipped" };

  const params = new URLSearchParams({
    query: 'artist:"' + mbEscape(name) + '"',
    fmt: "json",
    limit: "8",
  });

  const data = await mb("https://musicbrainz.org/ws/2/artist?" + params, true);
  const candidates = (data.artists || []).filter((a) => {
    const names = [a.name, a["sort-name"], ...(a.aliases || []).map((x) => x.name)].filter(Boolean);
    return (a.score || 0) >= 90 && names.some((n) => norm(n) === want);
  });
  if (!candidates.length) return out;

  const pool = candidates.filter((a) => norm(a.name || "") === want);
  const use = pool.length ? pool : candidates;
  let pick = null;
  if (use.length === 1) pick = { a: use[0], ...(await detail(use[0].id)) };
  else {
    if (hintSpotify) {
      for (const a of use.slice(0, 3)) {
        const info = await detail(a.id);
        if (info.spotify === hintSpotify) {
          pick = { a, ...info };
          break;
        }
      }
    }
    if (!pick) return { ...out, status: "ambiguous" };
  }

  const found = !!(
    pick.genres.length ||
    pick.spotify ||
    Object.keys(pick.links).length ||
    Object.keys(pick.socials).length
  );

  return {
    genres: pick.genres,
    spotify: pick.spotify,
    links: pick.links,
    socials: pick.socials,
    found,
    status: found ? "found" : "empty",
    mbid: pick.a.id,
  };
}

// First artist of every track in a public Spotify playlist: { artists: [{ name, id }], truncated }
export async function playlistArtists(env, input) {
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET)
    throw Object.assign(
      new Error(
        "Playlist import isn't set up: add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET as Worker secrets (see docs/admin-setup.md). You can still paste the names."
      ),
      { status: 503 }
    );

  const match =
    /playlist[/:]([A-Za-z0-9]{22})/.exec(input) || /^([A-Za-z0-9]{22})$/.exec(input.trim());
  if (!match)
    throw Object.assign(new Error("That doesn't look like a Spotify playlist link."), {
      status: 400,
    });

  const token = await spotifyToken(env);

  // Spotify renamed /tracks to /items in 2026 (and "track" to "item" in each entry)
  let next = "https://api.spotify.com/v1/playlists/" + match[1] + "/items?limit=100";
  const seen = new Set();
  const artists = [];
  let pages = 0;
  while (next && pages < 10) {
    const res = await fetch(next, { headers: { authorization: "Bearer " + token } });
    if (res.status === 429)
      throw Object.assign(new Error("Spotify is rate-limiting. Try again in a minute."), {
        status: 429,
      });
    if (!res.ok)
      throw Object.assign(
        new Error(
          res.status === 404 || res.status === 403
            ? "Spotify couldn't read that playlist (is it public?)."
            : "Spotify answered " + res.status
        ),
        { status: 502 }
      );

    const data = await res.json();
    for (const item of data.items || []) {
      const track = item && (item.item || item.track);
      const artist = track && track.artists && track.artists[0];
      if (!artist || !artist.name) continue;

      const key = artist.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      artists.push({ name: artist.name, id: artist.id || "" });
    }

    next = data.next;
    pages++;
  }

  return { artists, truncated: !!next };
}

// app token (client-credentials flow), cached until it expires
let tokenCache = { v: "", exp: 0 };

async function spotifyToken(env) {
  if (tokenCache.v && Date.now() < tokenCache.exp) return tokenCache.v;
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET)
    throw Object.assign(
      new Error(
        "Spotify isn't set up: add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET as Worker secrets (see docs/admin-setup.md)."
      ),
      { status: 503 }
    );

  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      authorization: "Basic " + btoa(env.SPOTIFY_CLIENT_ID + ":" + env.SPOTIFY_CLIENT_SECRET),
      "content-type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  if (!res.ok)
    throw Object.assign(new Error("Spotify refused the saved client ID / secret."), {
      status: 502,
    });

  const data = await res.json();
  tokenCache = {
    v: data.access_token,
    exp: Date.now() + Math.max(60, (data.expires_in || 3600) - 60) * 1000,
  };
  return tokenCache.v;
}

// Exact name matches, most followed first: { matches: [{ id, name, followers, popularity }] }
export async function spotifyMatches(env, name) {
  const token = await spotifyToken(env);
  const params = new URLSearchParams({
    q: 'artist:"' + name.replace(/"/g, " ") + '"',
    type: "artist",
    limit: "10",
  });

  const res = await fetch("https://api.spotify.com/v1/search?" + params, {
    headers: { authorization: "Bearer " + token },
  });
  if (res.status === 429)
    throw Object.assign(new Error("Spotify is rate-limiting. Wait a minute and run it again."), {
      status: 429,
      retryAfter: Number(res.headers.get("retry-after")) || 30,
    });

  if (!res.ok) throw Object.assign(new Error("Spotify answered " + res.status), { status: 502 });

  const want = norm(name);
  const items = ((await res.json()).artists || {}).items || [];
  const matches = items
    .filter((a) => a && a.id && norm(a.name) === want)
    .map((a) => ({
      id: a.id,
      name: a.name,
      followers: (a.followers && a.followers.total) || 0,
      popularity: a.popularity || 0,
    }))
    .sort((a, b) => b.followers - a.followers || b.popularity - a.popularity)
    .slice(0, 3);

  return { matches };
}

// Title of a pasted Spotify track, album or playlist link: { n, t, by }
export async function spotifyItem(env, id, type) {
  const token = await spotifyToken(env);
  const kind = type === "album" || type === "playlist" ? type : "track";
  const res = await fetch(
    "https://api.spotify.com/v1/" +
      kind +
      "s/" +
      id +
      (kind === "playlist" ? "?fields=name,owner(display_name)" : ""),
    { headers: { authorization: "Bearer " + token } }
  );

  if (res.status === 429)
    throw Object.assign(new Error("Spotify is rate-limiting. Wait a minute and try again."), {
      status: 429,
      retryAfter: Number(res.headers.get("retry-after")) || 30,
    });

  if (res.status === 404) return {};
  if (!res.ok) throw Object.assign(new Error("Spotify answered " + res.status), { status: 502 });

  const item = await res.json();
  return {
    n: String(item.name || ""),
    t: kind,
    by: String(
      kind === "playlist"
        ? (item.owner || {}).display_name || ""
        : ((item.artists || [])[0] || {}).name || ""
    ),
  };
}

// Songs in a public Spotify playlist or album: { tracks: [{ n, by, id }], total }. Kept 10 minutes.
const plCache = new Map();

export async function playlistTracks(env, id, type) {
  const album = type === "album";
  const key = (album ? "a:" : "p:") + id;
  const hit = plCache.get(key);
  if (hit && Date.now() - hit.at < 600000) return hit.v;

  const token = await spotifyToken(env);
  const get = (path) =>
    fetch("https://api.spotify.com/v1/" + (album ? "albums/" : "playlists/") + id + path, {
      headers: { authorization: "Bearer " + token },
    });
  let res = await get(album ? "/tracks?limit=50" : "/items?limit=100");

  // older name of the same call
  if (!album && (res.status === 404 || res.status === 400)) res = await get("/tracks?limit=100");
  if (res.status === 429)
    throw Object.assign(new Error("Spotify is rate-limiting. Try again in a minute."), {
      status: 429,
    });
  if (res.status === 404 || res.status === 403)
    throw Object.assign(
      new Error(
        "Spotify couldn't read that " + (album ? "album" : "playlist") + " (is it public?)."
      ),
      { status: 404 }
    );

  if (!res.ok) throw Object.assign(new Error("Spotify answered " + res.status), { status: 502 });

  const data = await res.json();
  const tracks = [];
  for (const item of data.items || []) {
    const track = item && (album ? item : item.item || item.track);
    if (
      !track ||
      !track.id ||
      !/^[A-Za-z0-9]{22}$/.test(track.id) ||
      !track.name ||
      track.type === "episode"
    )
      continue;
    tracks.push({
      n: String(track.name).slice(0, 150),
      by: String(((track.artists || [])[0] || {}).name || "").slice(0, 80),
      id: track.id,
    });
  }

  const result = { tracks, total: Number(data.total) || tracks.length };
  if (plCache.size > 200) plCache.clear();
  plCache.set(key, { at: Date.now(), v: result });
  return result;
}

// The artist's picture: the smallest one that is at least 300 wide, else the biggest, or "".
export async function spotifyArtistImage(env, id) {
  const token = await spotifyToken(env);
  const res = await fetch("https://api.spotify.com/v1/artists/" + id, {
    headers: { authorization: "Bearer " + token },
  });
  if (res.status === 404) return "";
  if (!res.ok) throw new Error("Spotify answered " + res.status);

  const artist = await res.json();
  const images = ((artist && artist.images) || [])
    .filter((i) => i && i.url)
    .sort((x, y) => (x.width || 0) - (y.width || 0));
  const pic = images.find((i) => (i.width || 0) >= 300) || images[images.length - 1];
  return pic ? pic.url : "";
}

const TOP_N = 4;

export async function spotifyProfile(env, id, name) {
  const token = await spotifyToken(env);
  const get = async (url) => {
    const res = await fetch(url, { headers: { authorization: "Bearer " + token } });
    if (res.status === 429)
      throw Object.assign(new Error("Spotify is rate-limiting. Wait a minute and run it again."), {
        status: 429,
        retryAfter: Number(res.headers.get("retry-after")) || 30,
      });

    if (res.status === 404) return null;
    if (!res.ok) throw Object.assign(new Error("Spotify answered " + res.status), { status: 502 });
    return res.json();
  };

  const out = { img: "", songs: [] };
  const artist = await get("https://api.spotify.com/v1/artists/" + id);
  if (!artist) return out;

  const images = (artist.images || [])
    .filter((i) => i && i.url)
    .sort((x, y) => (x.width || 0) - (y.width || 0));
  const pic = images.find((i) => (i.width || 0) >= 300) || images[images.length - 1];
  if (pic) out.img = pic.url;

  const params = new URLSearchParams({
    q: 'artist:"' + String(name).replace(/"/g, " ") + '"',
    type: "track",
    limit: "10",
  });

  const found = await get("https://api.spotify.com/v1/search?" + params);
  const seen = new Set();
  const tracks = (((found || {}).tracks || {}).items || [])
    .filter((x) => x && x.id && (x.artists || []).some((y) => y.id === id))
    .sort((x, y) => (y.popularity || 0) - (x.popularity || 0));
  for (const item of tracks) {
    const key = norm(item.name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.songs.push({ n: item.name, id: item.id, t: "track" });
    if (out.songs.length >= TOP_N) break;
  }

  if (!out.songs.length) {
    const albums = await get(
      "https://api.spotify.com/v1/artists/" +
        id +
        "/albums?include_groups=single,album&limit=" +
        TOP_N
    );
    for (const item of (albums && albums.items) || [])
      if (item && item.id) out.songs.push({ n: item.name, id: item.id, t: "album" });
  }

  return out;
}
