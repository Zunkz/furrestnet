// Simple, cookie-free analytics for the admin panel's Analytics tab.
//   The Worker counts page views (full loads, plus in-app page switches reported by /api/hit), Music Index artist opens, link clicks on artists and the Radio page (HTML pages only, bots skipped) plus request / submission form posts.
//   One small JSON file per day in R2: analytics/YYYY-MM-DD.json  ->  { views, paths, countries, refs, events }
//   No cookies, no IP addresses and no visitor IDs are stored, so there are no "unique visitors", only views.
// Nothing in here may break a page load: callers use waitUntil and every function copes with R2 hiccups.

const PREFIX = "analytics/";
const KEEP_DAYS = 90; // older day files are deleted
const MAX_KEYS = 40; // distinct paths / countries / referrers kept per day
const MAX_ARTIST_KEYS = 400; // distinct artists kept per day (opens, link clicks and which links) for the Artists view
const BOT = /bot|crawl|spider|slurp|preview|monitor|uptime|curl|wget|python|node-fetch|headless|facebookexternalhit/i;

const day = (d = new Date()) => d.toISOString().slice(0, 10);
const clip = (s, n) => String(s || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);

function bump(map, key, n = 1, max = MAX_KEYS) {
  if (!key) return;
  if (!(key in map) && Object.keys(map).length >= max) key = "(other)";
  map[key] = (map[key] || 0) + n;
}

/* Records one hit. kind: "view" | "request" | "submit". */
export async function track(request, env, kind, status, extra) {
  try {
    if (!env.ASSET_STORE || status >= 400) return;
    const ua = request.headers.get("user-agent") || "";
    if (!ua || BOT.test(ua)) return;
    const url = new URL(request.url);
    const key = PREFIX + day() + ".json";
    let rec = { views: 0, paths: {}, countries: {}, refs: {}, events: {}, artists: {}, artistLinks: {}, platforms: {}, radioLinks: {}, artistPlat: {} };
    const old = await env.ASSET_STORE.get(key);
    if (old) rec = Object.assign(rec, JSON.parse(await old.text()));
    if (kind === "artistlink") {
      const an = clip(extra.name, 60), pf = clip(extra.platform, 30) || "?";
      bump(rec.artistLinks, an, 1, MAX_ARTIST_KEYS); // a link out from an artist (Spotify, Bandcamp, ...)
      bump(rec.platforms, pf);
      // which link was opened on which artist's page: artistPlat[artist][platform] = clicks
      if (an) {
        const k = an in rec.artistPlat || Object.keys(rec.artistPlat).length < MAX_ARTIST_KEYS ? an : "(other)";
        const m = rec.artistPlat[k] || (rec.artistPlat[k] = {});
        m[pf] = (m[pf] || 0) + 1;
      }
    } else if (kind === "radiolink") {
      bump(rec.radioLinks, clip(extra, 60)); // a button on the Radio page
    } else if (kind === "artist") {
      bump(rec.artists, clip(extra, 60), 1, MAX_ARTIST_KEYS); // a Music Index artist pop-up was opened
    } else if (kind === "view") {
      rec.views++;
      let p = (extra || url.pathname).replace(/\/index\.html$/, "/").replace(/(.)\/+$/, "$1").replace(/^\/music\/request$/, "/music") || "/";
      bump(rec.paths, clip(p, 60));
      bump(rec.countries, clip((request.cf && request.cf.country) || request.headers.get("cf-ipcountry") || "??", 3));
      let ref = "";
      try { const r = new URL(request.headers.get("referer") || ""); if (r.host !== url.host) ref = r.host.replace(/^www\./, ""); } catch (_) {}
      bump(rec.refs, clip(ref || "(direct)", 60));
    } else {
      bump(rec.events, kind);
    }
    await env.ASSET_STORE.put(key, JSON.stringify(rec), { httpMetadata: { contentType: "application/json" } });
  } catch (_) {}
}

/* Is this a normal page view worth counting? */
export function isPageView(request, url, res) {
  return request.method === "GET" && /text\/html/i.test(res.headers.get("content-type") || "") && res.status === 200 &&
    !url.searchParams.has("vedit") && !url.pathname.startsWith("/admin") && !url.pathname.startsWith("/api/") && !url.pathname.startsWith("/dist/");
}

// Housekeeping: drop day files past the retention window (cheap, runs when the panel's tab is opened).
async function dropOld(env) {
  try {
    const cutoff = day(new Date(Date.now() - KEEP_DAYS * 864e5));
    const l = await env.ASSET_STORE.list({ prefix: PREFIX });
    const old = l.objects.map((o) => o.key).filter((k) => k.slice(PREFIX.length, PREFIX.length + 10) < cutoff);
    if (old.length) await env.ASSET_STORE.delete(old);
  } catch (_) {}
}

/* Totals for the last `days` days (default 30), oldest first, plus top lists. */
export async function describeAnalytics(env, days = 30) {
  days = Math.max(1, Math.min(KEEP_DAYS, Number(days) || 30));
  const dates = [];
  for (let i = days - 1; i >= 0; i--) dates.push(day(new Date(Date.now() - i * 864e5)));
  const tidied = dropOld(env); // alongside the reads
  const recs = await Promise.all(dates.map(async (d) => {
    try { const o = await env.ASSET_STORE.get(PREFIX + d + ".json"); return o ? JSON.parse(await o.text()) : null; } catch (_) { return null; }
  }));
  const sum = { views: 0, paths: {}, countries: {}, refs: {}, events: {}, artists: {}, artistLinks: {}, platforms: {}, radioLinks: {}, artistPlat: {} };
  const series = recs.map((r, i) => {
    if (r) {
      sum.views += r.views || 0;
      for (const f of ["paths", "countries", "refs", "events", "artists", "artistLinks", "platforms", "radioLinks"]) for (const k in r[f] || {}) { const kk = f === "paths" ? k.replace(/^\/radio(?=\/|$)/, "/music") : k; sum[f][kk] = (sum[f][kk] || 0) + r[f][k]; } // days counted before the move to /music count under the new address
      for (const a in r.artistPlat || {}) { const m = sum.artistPlat[a] || (sum.artistPlat[a] = {}); for (const p in r.artistPlat[a]) m[p] = (m[p] || 0) + r.artistPlat[a][p]; }
    }
    return { date: dates[i], views: (r && r.views) || 0 };
  });
  const total = (m) => Object.values(m).reduce((a, b) => a + b, 0);
  // One row per artist for the Artists view: pop-up opens, link clicks and which links were clicked (every artist with any activity).
  const names = new Set([...Object.keys(sum.artists), ...Object.keys(sum.artistLinks), ...Object.keys(sum.artistPlat)]);
  const artistTable = [...names].map((name) => {
    const links = Object.entries(sum.artistPlat[name] || {}).sort((a, b) => b[1] - a[1]).map(([platform, count]) => ({ platform, count }));
    // days recorded before link-by-link tracking only have a total, so the per-link list can add up to less than the total
    return { name, opens: sum.artists[name] || 0, clicks: sum.artistLinks[name] || 0, links };
  }).sort((a, b) => b.clicks - a.clicks || b.opens - a.opens || a.name.localeCompare(b.name)).slice(0, 1000);
  const top = (m) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, count]) => ({ name, count }));
  await tidied;
  return { days, series, total: sum.views, today: series[series.length - 1].views, events: sum.events, musicViews: sum.paths["/music/index"] || 0, artists: top(sum.artists),
    artistOpens: total(sum.artists), artistLinks: top(sum.artistLinks), artistTable, artistLinkTotal: total(sum.artistLinks), platforms: top(sum.platforms),
    radioViews: sum.paths["/music"] || 0, radioLinks: top(sum.radioLinks), radioLinkTotal: total(sum.radioLinks), paths: top(sum.paths), countries: top(sum.countries), refs: top(sum.refs) };
}
