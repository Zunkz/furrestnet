// Lookups for the admin panel: MusicBrainz (genres + links for one artist) and Spotify (artists in a playlist).
// Only reachable through /api/admin/* after login.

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
const LINKS = [
  ["Spotify", /open\.spotify\.com\/(?:intl-[a-z]+\/)?artist\/([A-Za-z0-9]{22})/],
  ["Bandcamp", /^https?:\/\/[a-z0-9-]+\.bandcamp\.com\/?$/i],
  ["SoundCloud", /^https?:\/\/(?:www\.)?soundcloud\.com\/[^/?#]+\/?$/i],
  ["YouTube", /^https?:\/\/(?:www\.)?youtube\.com\/(?:channel\/|c\/|user\/|@)[^/?#]+\/?$/i],
  ["Apple Music", /^https?:\/\/music\.apple\.com\/[^?#]*\/artist\/[^?#]+$/i],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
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
  for (let n = 0; n < 3; n++) {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" } });
    if (r.ok) return r.json();
    if ((r.status === 429 || r.status === 503) && n < 2) { await sleep(3000 * (n + 1)); continue; }
    throw Object.assign(new Error("MusicBrainz answered " + r.status), { status: 502 });
  }
}

// Genres, Spotify ID and artist-page links for one name. Exact name (or alias) matches only, so look-alikes aren't picked up.
export async function suggestArtist(name) {
  const out = { genres: [], spotify: "", links: {}, found: false };
  const want = norm(name);
  if (!want) return out;
  if (SKIP.has(name.toLowerCase())) return { ...out, skipped: true };
  const q = new URLSearchParams({ query: 'artist:"' + mbEscape(name) + '"', fmt: "json", limit: "8" });
  const d = await mb("https://musicbrainz.org/ws/2/artist?" + q, true);
  for (const a of d.artists || []) {
    const names = [a.name, a["sort-name"], ...(a.aliases || []).map((x) => x.name)].filter(Boolean);
    if ((a.score || 0) < 90 || !names.some((n) => norm(n) === want)) continue;
    const full = await mb("https://musicbrainz.org/ws/2/artist/" + a.id + "?inc=genres+tags+url-rels&fmt=json");
    const pairs = (full.genres || []).map((g) => [g.name, g.count || 1]);
    const tags = (full.tags || []).map((t) => [t.name, t.count || 1]);
    const use = pairs.length ? pairs : tags;
    use.sort((x, y) => y[1] - x[1]);
    out.genres = cleanTags(use);
    for (const rel of full.relations || []) {
      const u = (rel.url && rel.url.resource) || "";
      for (const [p, re] of LINKS) {
        const m = re.exec(u);
        if (!m) continue;
        if (p === "Spotify") { if (!out.spotify) out.spotify = m[1]; }
        else if (!out.links[p] && u.length <= 400) out.links[p] = u.replace(/^http:/i, "https:");
      }
    }
    if (out.genres.length || out.spotify || Object.keys(out.links).length) { out.found = true; return out; }
  }
  return out;
}

// First artist of every track in a public Spotify playlist: [{ name, id }]. Needs SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET.
export async function playlistArtists(env, input) {
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET)
    throw Object.assign(new Error("Playlist import isn't set up: add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET as Worker secrets (see docs/admin-setup.md). You can still paste the names."), { status: 503 });
  const m = /playlist[/:]([A-Za-z0-9]{22})/.exec(input) || /^([A-Za-z0-9]{22})$/.exec(input.trim());
  if (!m) throw Object.assign(new Error("That doesn't look like a Spotify playlist link."), { status: 400 });
  const token = await spotifyToken(env);
  let next = "https://api.spotify.com/v1/playlists/" + m[1] + "/tracks?limit=100&fields=" + encodeURIComponent("items(track(artists(id,name))),next");
  const seen = new Set(), artists = [];
  let pages = 0;
  while (next && pages < 10) {
    const r = await fetch(next, { headers: { authorization: "Bearer " + token } });
    if (!r.ok) throw Object.assign(new Error(r.status === 404 || r.status === 403 ? "Spotify couldn't read that playlist (is it public?)." : "Spotify answered " + r.status), { status: 502 });
    const j = await r.json();
    for (const it of j.items || []) {
      const a = it.track && it.track.artists && it.track.artists[0];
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
