// Fills in a song's title from its link, for the song editor on the artist form (Artists tab).
// POST /api/admin/songtitle  { url }  ->  { n, by?, p }   (n is "" when the page gave no title)
// YouTube, SoundCloud and Mixcloud are asked through their public oEmbed; the other sites are asked for their page and the og:title in it is used.
import { songLink } from "./profiles.js";
import { publicUrl, readCapped } from "./picfind.js";

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const OEMBED = {
  YouTube: "https://www.youtube.com/oembed?format=json&url=",
  SoundCloud: "https://soundcloud.com/oembed?format=json&url=",
  Mixcloud: "https://app.mixcloud.com/oembed/?format=json&url=",
};
const squash = (s) => String(s || "").replace(/[\u0000-\u001f\u007f\u200e\u200f]/g, " ").replace(/\s+/g, " ").trim();
const decode = (s) => s.replace(/&quot;/gi, '"').replace(/&#0*39;|&#x27;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&amp;/gi, "&");

async function fromOembed(it) {
  const target = it.p === "YouTube" ? it.u.replace("//music.youtube.com", "//www.youtube.com") : it.u;
  const res = await fetch(OEMBED[it.p] + encodeURIComponent(target), { signal: AbortSignal.timeout(7000), headers: { "user-agent": UA } });
  if (!res.ok) return null;
  const j = await res.json();
  return j && j.title ? { n: squash(j.title), by: squash(j.author_name) } : null;
}

async function fromPage(it) {
  const u = publicUrl(it.u);
  if (!u) return null;
  const res = await fetch(u.href, { redirect: "follow", signal: AbortSignal.timeout(7000), headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml", "accept-language": "en" } });
  if (!res.ok || !songLink(res.url || u.href)) return null; // a redirect has to stay on one of the song sites
  const html = await readCapped(res, 400 * 1024);
  const m =
    /<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']*)["']/i.exec(html) ||
    /<meta[^>]+content=["']([^"']*)["'][^>]*property=["']og:title["']/i.exec(html) ||
    /<title[^>]*>([^<]*)<\/title>/i.exec(html);
  if (!m) return null;
  let t = squash(decode(m[1])).replace(/\s*(\||-|on)\s*(Apple Music|TIDAL|Tidal|Bandcamp|SoundCloud|Mixcloud|YouTube)$/i, "");
  let by = "";
  const b = /^(.*), by (.+)$/.exec(t) || /^(.*) by (.+)$/.exec(t);
  if (b) { t = b[1]; by = b[2]; }
  return t ? { n: t, by } : null;
}

export async function songTitle(raw) {
  const it = songLink(raw);
  if (!it) return { error: "That isn't a link from a site we can use.", status: 400 };
  let got = null;
  if (OEMBED[it.p]) { try { got = await fromOembed(it); } catch (_) {} }
  if (!got) { try { got = await fromPage(it); } catch (_) {} }
  return { n: got ? got.n.slice(0, 150) : "", by: got ? got.by.slice(0, 80) : "", p: it.p };
}
