import { userLink, cleanSocial, cleanWebsite } from "./artists.js";

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const MAX_URL = 500;

const MAX_HTML = 400 * 1024;

const HOSTS = {
  SoundCloud: /(^|\.)soundcloud\.com$/i,
  YouTube: /(^|\.)(youtube\.com|youtu\.be)$/i,
  "Apple Music": /(^|\.)music\.apple\.com$/i,
  Tidal: /(^|\.)tidal\.com$/i,
  Mixcloud: /(^|\.)mixcloud\.com$/i,
  Bandcamp: null,
  Website: null
};

export const PIC_SOURCES = [ "Bluesky", ...Object.keys(HOSTS) ];

function publicUrl(raw, hostRule) {
  let u;
  try {
    u = new URL(String(raw || "").trim());
  } catch (_) {
    return null;
  }
  const h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || u.href.length > 400) return null;
  if (!h.includes(".") || /^[\d.]+$/.test(h) || h.includes(":") || /(^|\.)(localhost|local|internal|lan)$/.test(h)) return null;
  if (hostRule && !hostRule.test(h)) return null;
  return u;
}

const decode = s => s.replace(/&amp;/gi, "&").replace(/&#0*38;/g, "&").replace(/&quot;/gi, '"').replace(/&#0*39;|&#x27;/gi, "'");

export function metaImage(html, base) {
  const tags = String(html).match(/<meta\b[^>]*>/gi) || [];
  for (const want of [ "og:image:secure_url", "og:image", "twitter:image", "twitter:image:src" ]) {
    for (const tag of tags) {
      const key = /(?:property|name)\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
      if (!key || (key[1] || key[2] || "").toLowerCase() !== want) continue;
      const c = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
      const v = c ? decode((c[1] || c[2] || "").trim()) : "";
      if (!v) continue;
      try {
        const u = new URL(v, base);
        if (u.protocol === "https:" && u.href.length <= MAX_URL) return u.href;
      } catch (_) {}
    }
  }
  return "";
}

async function readCapped(res, max) {
  const reader = res.body && res.body.getReader();
  if (!reader) return (await res.text()).slice(0, max);
  const dec = new TextDecoder;
  let out = "";
  while (out.length < max) {
    const {done: done, value: value} = await reader.read();
    if (done) break;
    out += dec.decode(value, {
      stream: true
    });
  }
  reader.cancel().catch(() => {});
  return out;
}

async function fromPage(source, u) {
  const res = await fetch(u.href, {
    redirect: "follow",
    signal: AbortSignal.timeout(7e3),
    headers: {
      "user-agent": UA,
      accept: "text/html,application/xhtml+xml",
      "accept-language": "en"
    }
  });
  if (!res.ok) throw new Error("the page answered " + res.status);
  const end = publicUrl(res.url || u.href, HOSTS[source]);
  if (!end) throw new Error("the page moved somewhere else");
  return metaImage(await readCapped(res, MAX_HTML), end.href);
}

async function fromBluesky(link) {
  const m = /^https:\/\/bsky\.app\/profile\/([^/?#]+)/.exec(link);
  if (!m) throw new Error("not a Bluesky profile link");
  const res = await fetch("https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=" + encodeURIComponent(m[1]), {
    signal: AbortSignal.timeout(7e3),
    headers: {
      accept: "application/json"
    }
  });
  if (!res.ok) throw new Error(res.status === 400 ? "that account wasn't found" : "Bluesky answered " + res.status);
  const j = await res.json();
  const a = j && typeof j.avatar === "string" ? j.avatar : "";
  return /^https:\/\//.test(a) && a.length <= MAX_URL ? a : "";
}

export async function findPictures(links) {
  const jobs = [];
  const notes = [];
  const given = links && typeof links === "object" ? links : {};
  const bsky = cleanSocial("Bluesky", given.Bluesky);
  if (bsky) jobs.push([ "Bluesky", () => fromBluesky(bsky) ]);
  for (const source of Object.keys(HOSTS)) {
    const raw = given[source];
    if (!raw || typeof raw !== "string") continue;
    let v = String(raw).trim().slice(0, 400);
    v = source === "Website" ? cleanWebsite(v) || "" : userLink(source, v);
    const u = publicUrl(v, HOSTS[source]);
    if (u) jobs.push([ source, () => fromPage(source, u) ]); else notes.push(source + ": that isn't a web address I can open");
  }
  const settled = await Promise.allSettled(jobs.map(([, fn]) => fn()));
  const pictures = [];
  const seen = new Set;
  settled.forEach((r, i) => {
    const source = jobs[i][0];
    if (r.status === "rejected") notes.push(source + ": " + (r.reason && r.reason.message || "couldn't be read")); else if (!r.value) notes.push(source + ": no picture found"); else if (!seen.has(r.value)) {
      seen.add(r.value);
      pictures.push({
        source: source,
        url: r.value
      });
    }
  });
  return {
    pictures: pictures,
    notes: notes
  };
}
