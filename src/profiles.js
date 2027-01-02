// Artist profiles (picture + a few songs) for the Music Index pop-up.
// R2 profiles.json: { "<lowercase name>": { sp, img, pic?, songs: [{ n, id, t } | { n, p, u }] } }
//   sp   Spotify artist id
//   img  the Spotify picture
//   pic  a custom picture (any https image), shown instead of img
//   GET /api/artist?name=...   public, one artist at a time
//   /api/admin/profiles        GET lists what is stored, PUT saves
import { logChange } from "./history.js";
import { playlistTracks } from "./lookup.js";
import { change, managerOf } from "./accounts.js";

const KEY = "profiles.json";
const MAX = 6000;
const MAX_SONGS = 6; // the pop-up lists at most this many
const lower = (s) => String(s).toLowerCase();

/* Sites a song can link to besides Spotify. Spotify songs are { n, id, t }, these are { n, p, u }. */
const SONG_HOSTS = [
  ["YouTube", /(^|\.)(youtube\.com|youtu\.be)$/i],
  ["Bandcamp", /(^|\.)bandcamp\.com$/i],
  ["SoundCloud", /(^|\.)soundcloud\.com$/i],
  ["Apple Music", /^music\.apple\.com$/i],
  ["Tidal", /(^|\.)tidal\.com$/i],
  ["Mixcloud", /(^|\.)mixcloud\.com$/i],
];

/* YouTube video / playlist / channel-id link -> the same on YouTube Music. Others are unchanged. */
export function ytmLink(raw) {
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^(www|m)\./i, "").toLowerCase();
    const list = url.searchParams.get("list");
    const path = url.pathname;
    let id = "";
    let match;
    if (host === "youtu.be") id = path.split("/")[1] || "";
    else if (host === "youtube.com") {
      if (path === "/watch") id = url.searchParams.get("v") || "";
      else if (path === "/playlist" && list)
        return "https://music.youtube.com/playlist?list=" + encodeURIComponent(list);
      else if ((match = path.match(/^\/(?:shorts|live)\/([\w-]{6,})/))) id = match[1];
      else if ((match = path.match(/^\/channel\/(UC[\w-]{10,})/)))
        return "https://music.youtube.com/channel/" + match[1];
    }

    return id
      ? "https://music.youtube.com/watch?v=" +
          encodeURIComponent(id) +
          (list ? "&list=" + encodeURIComponent(list) : "")
      : raw;
  } catch (_) {
    return raw;
  }
}

/* A song link from one of those sites -> { p: platform, u: link }, or null. */
export function songLink(raw) {
  const link = String(raw == null ? "" : raw).trim();
  if (!link || link.length > 300 || /[\s\u0000-\u001f\u007f]/.test(link)) return null;

  let url;
  try {
    url = new URL(link);
  } catch (_) {
    return null;
  }

  if (url.protocol !== "https:" || url.username || url.password) return null;

  const hit = SONG_HOSTS.find((site) => site[1].test(url.hostname));
  if (!hit) return null;
  url.hash = "";
  return { p: hit[0], u: hit[0] === "YouTube" ? ytmLink(url.href) : url.href };
}

/* What tells one of an artist's songs from the others */
export const songKey = (song) => song.id || song.u || "";

/* Uploaded pictures are kept at o/assets/artists/<id>.<ext>. The profile's "pic" holds the full
   https address, so the rest of the site treats it like any other link. */
export const PIC_KINDS = ["png", "jpg", "webp", "gif"];
export const PIC_MAX = 4 * 1024 * 1024;
const OWN_PIC = /^https:\/\/[^/\s]+\/assets\/artists\/([a-z0-9]{8}\.(?:png|jpg|webp|gif))$/;

export async function putArtistPicture(env, buf, kind, mime, name) {
  const path = "assets/artists/" + crypto.randomUUID().replace(/-/g, "").slice(0, 8) + "." + kind;
  await env.ASSET_STORE.put("o/" + path, buf, {
    httpMetadata: { contentType: mime },
    customMetadata: { type: mime, name: name || "" },
  });
  return { path };
}

const json = (obj, status = 200, headers = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

let cache = { at: 0, map: null, etag: "" };

export async function loadProfiles(env, force) {
  if (!env.ASSET_STORE) return {};
  if (!force && cache.map && Date.now() - cache.at < 15000) return cache.map;

  let map = {};
  let etag = "";
  try {
    // big file: with an etag, R2 skips the body when nothing changed
    const had = cache;
    const obj = await env.ASSET_STORE.get(
      KEY,
      had.etag ? { onlyIf: { etagDoesNotMatch: had.etag } } : undefined
    );
    if (obj && !obj.body) {
      map = had.map;
      etag = had.etag;
    } else if (obj) {
      const raw = JSON.parse(await obj.text());
      if (raw && typeof raw === "object" && !Array.isArray(raw)) map = raw;
      etag = obj.etag;
    }
  } catch (_) {
    map = cache.map || map;
  }

  cache = { at: Date.now(), map, etag };
  return map;
}

async function sha(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/* GET /api/artist?name=... (public)
   no-cache + ETag, so browsers always ask and see edited songs and pictures right away. */
export async function servePublicProfile(request, env) {
  const name = (new URL(request.url).searchParams.get("name") || "").trim().slice(0, 120);
  const [profiles, by] = await Promise.all([
    loadProfiles(env),
    name ? managerOf(env, name).catch(() => "") : "",
  ]);
  const profile = name ? profiles[lower(name)] : null;
  const body = JSON.stringify({
    ...(profile
      ? {
          sp: profile.sp || "",
          img: profile.img || "",
          pic: profile.pic || "",
          songs: profile.songs || [],
        }
      : {}),
    ...(by ? { by } : {}),
  });

  const etag = '"' + (await sha(body)) + '"';
  const headers = { "content-type": "application/json", etag, "cache-control": "public, no-cache" };
  if ((request.headers.get("if-none-match") || "").replace(/^W\//, "") === etag)
    return new Response(null, { status: 304, headers });
  return new Response(body, { headers });
}

/* One artist's profile for link previews (cached), or null */
export async function peekProfile(env, name) {
  const profile = (await loadProfiles(env))[lower(String(name).trim().slice(0, 120))];
  return profile
    ? {
        sp: profile.sp || "",
        img: profile.img || "",
        pic: profile.pic || "",
        songs: profile.songs || [],
      }
    : null;
}

/* GET /api/admin/profile?name=... -> the whole profile, for the song editor */
export async function getProfile(env, name) {
  const profile = (await loadProfiles(env, true))[lower(String(name).trim().slice(0, 120))];
  return profile
    ? {
        sp: profile.sp || "",
        img: profile.img || "",
        pic: profile.pic || "",
        songs: profile.songs || [],
      }
    : {};
}

/* GET /api/admin/profiles -> { have: { "<name>": "<Spotify id>" }, count } */
export async function describeProfiles(env) {
  const map = await loadProfiles(env, true);
  const have = {};
  for (const name of Object.keys(map)) have[name] = map[name].sp || "";
  return { have, count: Object.keys(have).length };
}

function cleanProfile(name, raw) {
  if (!name || name.length > 120 || !raw || typeof raw !== "object") return null;

  const sp = /^[A-Za-z0-9]{22}$/.test(String(raw.sp || "")) ? String(raw.sp) : "";
  let img = String(raw.img || "");
  try {
    const url = new URL(img);
    if (url.protocol !== "https:" || !/(^|\.)scdn\.co$/i.test(url.hostname) || img.length > 300)
      img = "";
  } catch (_) {
    img = "";
  }

  // custom picture: any https image link, not tied to Spotify
  let pic = String(raw.pic || "").trim();
  try {
    const url = new URL(pic);
    if (url.protocol !== "https:" || pic.length > 500 || /[\s\u0000-\u001f\u007f]/.test(pic))
      pic = "";
  } catch (_) {
    pic = "";
  }

  const songs = [];
  for (const song of Array.isArray(raw.songs) ? raw.songs.slice(0, MAX_SONGS) : []) {
    const id = String((song && song.id) || "");
    const title = String((song && song.n) || "")
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 150);

    if (!title) continue;
    if (/^[A-Za-z0-9]{22}$/.test(id))
      songs.push({
        n: title,
        id,
        t: song.t === "album" || song.t === "playlist" ? song.t : "track",
      });
    else {
      const link = songLink(song && song.u);
      if (link) songs.push({ n: title, p: link.p, u: link.u });
    }
  }

  // hand-added songs don't need a Spotify artist id
  if (!img && !pic && !songs.length) return null;
  return pic ? { sp, img, pic, songs } : { sp, img, songs };
}

/* PUT /api/admin/profiles
   { items: { "<name>": { sp, img, songs } }, remove?: ["<name>"], log?: <count>, logName?: "<name>" } */
export async function saveProfiles(env, body, from) {
  if (!body || typeof body !== "object") return { error: "Nothing to save.", status: 400 };

  let before, map, kept;
  let saved = 0;
  let full = false;
  try {
    // from what is stored now, so two saves at once can't undo each other
    await change(env, KEY, {}, (data) => {
      before = { ...data };
      map = data;
      saved = 0;
      kept = new Set();
      for (const [name, raw] of Object.entries(
        body.items && typeof body.items === "object" ? body.items : {}
      )) {
        // no "pic" in the save = the bulk Spotify fetch, which must not drop a custom picture
        const key = lower(String(name).trim());
        const bulk = raw && typeof raw === "object" && !("pic" in raw) && map[key];
        let profile = bulk && map[key].pic ? { ...raw, pic: map[key].pic } : raw;

        // it only brings Spotify songs too: keep those from other sites and fill up the rest
        const other = bulk
          ? (Array.isArray(map[key].songs) ? map[key].songs : []).filter((song) => song && song.u)
          : [];
        if (other.length)
          profile = {
            ...profile,
            songs: (Array.isArray(raw.songs) ? raw.songs : [])
              .slice(0, Math.max(0, MAX_SONGS - other.length))
              .concat(other),
          };

        const cleaned = cleanProfile(String(name).trim(), profile);
        if (cleaned) {
          map[lower(String(name).trim())] = cleaned;
          kept.add(lower(String(name).trim()));
          saved++;
        }
      }

      // a name saved in this same request stays, so a rename can't delete the new profile
      for (const name of Array.isArray(body.remove) ? body.remove : [])
        if (!kept.has(lower(String(name).trim()))) delete map[lower(String(name).trim())];
      full = Object.keys(map).length > MAX;
      if (full) return false;
    });
  } catch (_) {
    return { error: "Try again.", status: 503 };
  }
  if (full) return { error: "That's too many profiles.", status: 400 };
  cache = { at: Date.now(), map };

  // an uploaded picture nobody uses any more (replaced or removed) is deleted from R2
  try {
    const used = new Set(
      Object.values(map)
        .map((profile) => profile && profile.pic)
        .filter(Boolean)
    );
    for (const profile of Object.values(before)) {
      const match = profile && profile.pic && OWN_PIC.exec(profile.pic);
      if (match && !used.has(profile.pic))
        await env.ASSET_STORE.delete("o/assets/artists/" + match[1]);
    }
  } catch (_) {}

  const edited =
    typeof body.logName === "string"
      ? body.logName
          .replace(/[\u0000-\u001f\u007f]/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 120)
      : "";

  if (edited)
    await logChange(env, { kind: "profiles", summary: "Edited the profile of " + edited, from });
  else if (saved && body.log)
    await logChange(env, {
      kind: "profiles",
      summary:
        "Fetched artist pictures and songs for " +
        body.log +
        (Number(body.log) === 1 ? " artist" : " artists"),
      from,
    });

  return { ok: true, saved, count: Object.keys(map).length };
}

/* GET /api/playlist?id=...&type=album (public). Only for lists that are on an artist's pop-up. */
export async function servePlaylist(request, env) {
  const params = new URL(request.url).searchParams;
  const id = (params.get("id") || "").trim();
  const type = params.get("type") === "album" ? "album" : "playlist";
  const reply = (obj, status = 200) =>
    new Response(JSON.stringify(obj), {
      status,
      headers: {
        "content-type": "application/json",
        "cache-control": status === 200 ? "public, max-age=300" : "no-store",
      },
    });

  if (!/^[A-Za-z0-9]{22}$/.test(id)) return reply({ error: "Bad request" }, 400);

  const map = await loadProfiles(env);
  const listed = Object.values(map).some(
    (profile) =>
      profile &&
      Array.isArray(profile.songs) &&
      profile.songs.some((song) => song && song.id === id && song.t === type)
  );

  if (!listed) return reply({ error: "Not found" }, 404);

  try {
    return reply(await playlistTracks(env, id, type));
  } catch (err) {
    return reply({ error: (err && err.message) || "Lookup failed" }, (err && err.status) || 502);
  }
}
