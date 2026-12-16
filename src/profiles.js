import { logChange } from "./history.js";

const KEY = "profiles.json";

const MAX = 6e3;

const MAX_SONGS = 5;

const lc = s => String(s).toLowerCase();

const json = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), {
  status: status,
  headers: {
    "content-type": "application/json",
    ...headers
  }
});

let cache = {
  at: 0,
  map: null
};

export async function loadProfiles(env, force) {
  if (!env.ASSET_STORE) return {};
  if (!force && cache.map && Date.now() - cache.at < 15e3) return cache.map;
  let map = {};
  try {
    const obj = await env.ASSET_STORE.get(KEY);
    if (obj) {
      const raw = JSON.parse(await obj.text());
      if (raw && typeof raw === "object" && !Array.isArray(raw)) map = raw;
    }
  } catch (_) {
    map = cache.map || map;
  }
  cache = {
    at: Date.now(),
    map: map
  };
  return map;
}

async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", (new TextEncoder).encode(s));
  return [ ...new Uint8Array(d) ].slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("");
}

export async function servePublicProfile(request, env) {
  const name = (new URL(request.url).searchParams.get("name") || "").trim().slice(0, 120);
  const p = name ? (await loadProfiles(env))[lc(name)] : null;
  const body = JSON.stringify(p ? {
    sp: p.sp || "",
    img: p.img || "",
    pic: p.pic || "",
    songs: p.songs || []
  } : {});
  const etag = '"' + await sha(body) + '"';
  const headers = {
    "content-type": "application/json",
    etag: etag,
    "cache-control": "public, no-cache"
  };
  if (request.headers.get("if-none-match") === etag) return new Response(null, {
    status: 304,
    headers: headers
  });
  return new Response(body, {
    headers: headers
  });
}

export async function peekProfile(env, name) {
  const p = (await loadProfiles(env))[lc(String(name).trim().slice(0, 120))];
  return p ? {
    sp: p.sp || "",
    img: p.img || "",
    pic: p.pic || "",
    songs: p.songs || []
  } : null;
}

export async function getProfile(env, name) {
  const p = (await loadProfiles(env, true))[lc(String(name).trim().slice(0, 120))];
  return p ? {
    sp: p.sp || "",
    img: p.img || "",
    pic: p.pic || "",
    songs: p.songs || []
  } : {};
}

export async function describeProfiles(env) {
  const map = await loadProfiles(env, true);
  const have = {};
  for (const k of Object.keys(map)) have[k] = map[k].sp || "";
  return {
    have: have,
    count: Object.keys(have).length
  };
}

function cleanProfile(name, p) {
  if (!name || name.length > 120 || !p || typeof p !== "object") return null;
  const sp = /^[A-Za-z0-9]{22}$/.test(String(p.sp || "")) ? String(p.sp) : "";
  let img = String(p.img || "");
  try {
    const u = new URL(img);
    if (u.protocol !== "https:" || !/(^|\.)scdn\.co$/i.test(u.hostname) || img.length > 300) img = "";
  } catch (_) {
    img = "";
  }
  let pic = String(p.pic || "").trim();
  try {
    const u = new URL(pic);
    if (u.protocol !== "https:" || pic.length > 500 || /[\s\u0000-\u001f\u007f]/.test(pic)) pic = "";
  } catch (_) {
    pic = "";
  }
  const songs = [];
  for (const s of Array.isArray(p.songs) ? p.songs.slice(0, MAX_SONGS) : []) {
    const id = String(s && s.id || "");
    const n = String(s && s.n || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 150);
    if (/^[A-Za-z0-9]{22}$/.test(id) && n) songs.push({
      n: n,
      id: id,
      t: s.t === "album" ? "album" : "track"
    });
  }
  if (!img && !pic && !songs.length) return null;
  return pic ? {
    sp: sp,
    img: img,
    pic: pic,
    songs: songs
  } : {
    sp: sp,
    img: img,
    songs: songs
  };
}

export async function saveProfiles(env, body, from) {
  if (!body || typeof body !== "object") return {
    error: "Nothing to save.",
    status: 400
  };
  const map = {
    ...await loadProfiles(env, true)
  };
  let n = 0;
  const kept = new Set;
  for (const [name, p] of Object.entries(body.items && typeof body.items === "object" ? body.items : {})) {
    const key = lc(String(name).trim());
    const keepPic = p && typeof p === "object" && !("pic" in p) && map[key] && map[key].pic;
    const c = cleanProfile(String(name).trim(), keepPic ? {
      ...p,
      pic: map[key].pic
    } : p);
    if (c) {
      map[lc(String(name).trim())] = c;
      kept.add(lc(String(name).trim()));
      n++;
    }
  }
  for (const name of Array.isArray(body.remove) ? body.remove : []) if (!kept.has(lc(String(name).trim()))) delete map[lc(String(name).trim())];
  if (Object.keys(map).length > MAX) return {
    error: "That's too many profiles.",
    status: 400
  };
  await env.ASSET_STORE.put(KEY, JSON.stringify(map), {
    httpMetadata: {
      contentType: "application/json"
    }
  });
  cache = {
    at: Date.now(),
    map: map
  };
  const one = typeof body.logName === "string" ? body.logName.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) : "";
  if (one) await logChange(env, {
    kind: "profiles",
    summary: "Edited the profile of " + one,
    from: from
  }); else if (n && body.log) await logChange(env, {
    kind: "profiles",
    summary: "Fetched artist pictures and songs for " + body.log + (Number(body.log) === 1 ? " artist" : " artists"),
    from: from
  });
  return {
    ok: true,
    saved: n,
    count: Object.keys(map).length
  };
}
