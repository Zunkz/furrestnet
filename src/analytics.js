const PREFIX = "analytics/";

const KEEP_DAYS = 90;

const MAX_KEYS = 40;

const MAX_ARTIST_KEYS = 400;

const BOT = /bot|crawl|spider|slurp|preview|monitor|uptime|curl|wget|python|node-fetch|headless|facebookexternalhit/i;

const day = (d = new Date) => d.toISOString().slice(0, 10);

const clip = (s, n) => String(s || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);

function bump(map, key, n = 1, max = MAX_KEYS) {
  if (!key) return;
  if (!(key in map) && Object.keys(map).length >= max) key = "(other)";
  map[key] = (map[key] || 0) + n;
}

export async function track(request, env, kind, status, extra) {
  try {
    if (!env.ASSET_STORE || status >= 400) return;
    const ua = request.headers.get("user-agent") || "";
    if (!ua || BOT.test(ua)) return;
    const url = new URL(request.url);
    const key = PREFIX + day() + ".json";
    let rec = {
      views: 0,
      paths: {},
      countries: {},
      refs: {},
      events: {},
      artists: {},
      artistLinks: {},
      platforms: {},
      radioLinks: {},
      artistPlat: {}
    };
    const old = await env.ASSET_STORE.get(key);
    if (old) rec = Object.assign(rec, JSON.parse(await old.text()));
    if (kind === "artistlink") {
      const an = clip(extra.name, 60), pf = clip(extra.platform, 30) || "?";
      bump(rec.artistLinks, an, 1, MAX_ARTIST_KEYS);
      bump(rec.platforms, pf);
      if (an) {
        const k = an in rec.artistPlat || Object.keys(rec.artistPlat).length < MAX_ARTIST_KEYS ? an : "(other)";
        const m = rec.artistPlat[k] || (rec.artistPlat[k] = {});
        m[pf] = (m[pf] || 0) + 1;
      }
    } else if (kind === "radiolink") {
      bump(rec.radioLinks, clip(extra, 60));
    } else if (kind === "artist") {
      bump(rec.artists, clip(extra, 60), 1, MAX_ARTIST_KEYS);
    } else if (kind === "view") {
      rec.views++;
      let p = (extra || url.pathname).replace(/\/index\.html$/, "/").replace(/(.)\/+$/, "$1") || "/";
      bump(rec.paths, clip(p, 60));
      bump(rec.countries, clip(request.cf && request.cf.country || request.headers.get("cf-ipcountry") || "??", 3));
      let ref = "";
      try {
        const r = new URL(request.headers.get("referer") || "");
        if (r.host !== url.host) ref = r.host.replace(/^www\./, "");
      } catch (_) {}
      bump(rec.refs, clip(ref || "(direct)", 60));
    } else {
      bump(rec.events, kind);
    }
    await env.ASSET_STORE.put(key, JSON.stringify(rec), {
      httpMetadata: {
        contentType: "application/json"
      }
    });
  } catch (_) {}
}

export function isPageView(request, url, res) {
  return request.method === "GET" && /text\/html/i.test(res.headers.get("content-type") || "") && res.status === 200 && !url.pathname.startsWith("/admin") && !url.pathname.startsWith("/api/") && !url.pathname.startsWith("/dist/");
}

export async function describeAnalytics(env, days = 30) {
  days = Math.max(1, Math.min(KEEP_DAYS, Number(days) || 30));
  const dates = [];
  for (let i = days - 1; i >= 0; i--) dates.push(day(new Date(Date.now() - i * 864e5)));
  const recs = await Promise.all(dates.map(async d => {
    try {
      const o = await env.ASSET_STORE.get(PREFIX + d + ".json");
      return o ? JSON.parse(await o.text()) : null;
    } catch (_) {
      return null;
    }
  }));
  const sum = {
    views: 0,
    paths: {},
    countries: {},
    refs: {},
    events: {},
    artists: {},
    artistLinks: {},
    platforms: {},
    radioLinks: {},
    artistPlat: {}
  };
  const series = recs.map((r, i) => {
    if (r) {
      sum.views += r.views || 0;
      for (const f of [ "paths", "countries", "refs", "events", "artists", "artistLinks", "platforms", "radioLinks" ]) for (const k in r[f] || {}) sum[f][k] = (sum[f][k] || 0) + r[f][k];
      for (const a in r.artistPlat || {}) {
        const m = sum.artistPlat[a] || (sum.artistPlat[a] = {});
        for (const p in r.artistPlat[a]) m[p] = (m[p] || 0) + r.artistPlat[a][p];
      }
    }
    return {
      date: dates[i],
      views: r && r.views || 0
    };
  });
  const total = m => Object.values(m).reduce((a, b) => a + b, 0);
  const names = new Set([ ...Object.keys(sum.artists), ...Object.keys(sum.artistLinks), ...Object.keys(sum.artistPlat) ]);
  const artistTable = [ ...names ].map(name => {
    const links = Object.entries(sum.artistPlat[name] || {}).sort((a, b) => b[1] - a[1]).map(([platform, count]) => ({
      platform: platform,
      count: count
    }));
    return {
      name: name,
      opens: sum.artists[name] || 0,
      clicks: sum.artistLinks[name] || 0,
      links: links
    };
  }).sort((a, b) => b.clicks - a.clicks || b.opens - a.opens || a.name.localeCompare(b.name)).slice(0, 1e3);
  const top = m => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, count]) => ({
    name: name,
    count: count
  }));
  try {
    const cutoff = day(new Date(Date.now() - KEEP_DAYS * 864e5));
    const l = await env.ASSET_STORE.list({
      prefix: PREFIX
    });
    const old = l.objects.map(o => o.key).filter(k => k.slice(PREFIX.length, PREFIX.length + 10) < cutoff);
    if (old.length) await env.ASSET_STORE.delete(old);
  } catch (_) {}
  return {
    days: days,
    series: series,
    total: sum.views,
    today: series[series.length - 1].views,
    events: sum.events,
    musicViews: sum.paths["/radio/index"] || 0,
    artists: top(sum.artists),
    artistOpens: total(sum.artists),
    artistLinks: top(sum.artistLinks),
    artistTable: artistTable,
    artistLinkTotal: total(sum.artistLinks),
    platforms: top(sum.platforms),
    radioViews: sum.paths["/radio"] || 0,
    radioLinks: top(sum.radioLinks),
    radioLinkTotal: total(sum.radioLinks),
    paths: top(sum.paths),
    countries: top(sum.countries),
    refs: top(sum.refs)
  };
}
