// Cookie-free analytics for the admin panel's Analytics tab.
// Counts page views (including in-app switches via /api/hit), artist opens, link clicks and form
// posts. One JSON file per day in R2: analytics/YYYY-MM-DD.json.
// No cookies, IP addresses or visitor ids are stored, so there are views but no unique visitors.
// Nothing here may break a page load: callers use waitUntil and errors are swallowed.

const PREFIX = "analytics/";
const KEEP_DAYS = 90; // older day files are deleted
const MAX_KEYS = 40; // distinct paths / countries / referrers kept per day
const MAX_ARTIST_KEYS = 400; // distinct artists kept per day
const BOT =
  /bot|crawl|spider|slurp|preview|monitor|uptime|curl|wget|python|node-fetch|headless|facebookexternalhit/i;

const day = (d = new Date()) => d.toISOString().slice(0, 10);

// names come from visitors: "constructor" must not find what every object has
const has = (map, key) => Object.hasOwn(map, key);
const plain = () => Object.create(null);

const clip = (s, n) =>
  String(s || "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, n)
    .replace(/^__proto__$/, "");

function bump(map, key, n = 1, max = MAX_KEYS) {
  if (!key) return;
  if (!has(map, key) && Object.keys(map).length >= max) key = "(other)";
  map[key] = ((has(map, key) && map[key]) || 0) + n;
}

/* Records one hit. kind: "view" | "request" | "submit". */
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
      artistPlat: {},
    };

    const old = await env.ASSET_STORE.get(key);
    if (old) rec = Object.assign(rec, JSON.parse(await old.text()));
    if (kind === "artistlink") {
      const artist = clip(extra.name, 60);
      const platform = clip(extra.platform, 30) || "?";

      // a link out from an artist (Spotify, Bandcamp, ...)
      bump(rec.artistLinks, artist, 1, MAX_ARTIST_KEYS);
      bump(rec.platforms, platform);

      // artistPlat[artist][platform] = clicks
      if (artist) {
        const row =
          has(rec.artistPlat, artist) || Object.keys(rec.artistPlat).length < MAX_ARTIST_KEYS
            ? artist
            : "(other)";
        if (!has(rec.artistPlat, row)) rec.artistPlat[row] = {};
        const clicks = rec.artistPlat[row];
        bump(clicks, platform);
      }
    } else if (kind === "radiolink") {
      bump(rec.radioLinks, clip(extra, 60)); // a button on the Radio page
    } else if (kind === "artist") {
      // a Music Index artist pop-up was opened
      bump(rec.artists, clip(extra, 60), 1, MAX_ARTIST_KEYS);
    } else if (kind === "view") {
      rec.views++;
      let path =
        (extra || url.pathname)
          .replace(/\/index\.html$/, "/")
          .replace(/(.)\/+$/, "$1")
          .replace(
            /^\/(|home|feed\/.*|notifications|bookmarks|search|reports|profile\/([\w-]+\/)?status\/.*)$/,
            "/feed"
          )
          .replace(/^\/profile\/.*/, "/profile") // nobody's name
          .replace(/^\/music\/request$/, "/music") || "/";

      bump(rec.paths, clip(path, 60));
      bump(
        rec.countries,
        clip((request.cf && request.cf.country) || request.headers.get("cf-ipcountry") || "??", 3)
      );
      let ref = "";
      try {
        const referrer = new URL(request.headers.get("referer") || "");
        if (referrer.host !== url.host) ref = referrer.host.replace(/^www\./, "");
      } catch (_) {}
      bump(rec.refs, clip(ref || "(direct)", 60));
    } else {
      bump(rec.events, kind);
    }

    await env.ASSET_STORE.put(key, JSON.stringify(rec), {
      httpMetadata: { contentType: "application/json" },
    });
    if (Math.random() < 0.01) await dropOld(env);
  } catch (_) {}
}

/* Is this a normal page view worth counting? */
export function isPageView(request, url, res) {
  return (
    request.method === "GET" &&
    /text\/html/i.test(res.headers.get("content-type") || "") &&
    res.status === 200 &&
    !url.searchParams.has("vedit") &&
    !url.pathname.startsWith("/admin") &&
    !url.pathname.startsWith("/api/") &&
    !url.pathname.startsWith("/dist/")
  );
}

// drop day files past the retention window
async function dropOld(env) {
  try {
    const cutoff = day(new Date(Date.now() - KEEP_DAYS * 864e5));
    const page = await env.ASSET_STORE.list({ prefix: PREFIX });
    const old = page.objects
      .map((o) => o.key)
      .filter((k) => k.slice(PREFIX.length, PREFIX.length + 10) < cutoff);
    if (old.length) await env.ASSET_STORE.delete(old);
  } catch (_) {}
}

/* Totals for the last `days` days (default 30), oldest first, plus top lists. */
export async function describeAnalytics(env, days = 30) {
  days = Math.max(1, Math.min(KEEP_DAYS, Number(days) || 30));
  const dates = [];
  for (let i = days - 1; i >= 0; i--) dates.push(day(new Date(Date.now() - i * 864e5)));
  const tidied = dropOld(env); // alongside the reads
  const recs = await Promise.all(
    dates.map(async (date) => {
      try {
        const obj = await env.ASSET_STORE.get(PREFIX + date + ".json");
        return obj ? JSON.parse(await obj.text()) : null;
      } catch (_) {
        return null;
      }
    })
  );

  const sum = {
    views: 0,
    paths: plain(),
    countries: plain(),
    refs: plain(),
    events: plain(),
    artists: plain(),
    artistLinks: plain(),
    platforms: plain(),
    radioLinks: plain(),
    artistPlat: plain(),
  };

  const series = recs.map((rec, i) => {
    if (rec) {
      sum.views += rec.views || 0;
      for (const field of [
        "paths",
        "countries",
        "refs",
        "events",
        "artists",
        "artistLinks",
        "platforms",
        "radioLinks",
      ])
        for (const key in rec[field] || {}) {
          const name =
            field === "paths"
              ? key.replace(/^\/radio(?=\/|$)/, "/music").replace(/^\/music(?=\/events(\/|$))/, "")
              : key;
          sum[field][name] = (sum[field][name] || 0) + rec[field][key];
        } // days counted before a move (/radio, /music/events) count under the new address
      for (const artist in rec.artistPlat || {}) {
        const counts = sum.artistPlat[artist] || (sum.artistPlat[artist] = plain());
        for (const platform in rec.artistPlat[artist])
          counts[platform] = (counts[platform] || 0) + rec.artistPlat[artist][platform];
      }
    }
    return { date: dates[i], views: (rec && rec.views) || 0 };
  });

  const total = (counts) => Object.values(counts).reduce((a, b) => a + b, 0);

  // one row per artist with any activity: opens, clicks, and which links were clicked
  const names = new Set([
    ...Object.keys(sum.artists),
    ...Object.keys(sum.artistLinks),
    ...Object.keys(sum.artistPlat),
  ]);

  const artistTable = [...names]
    .map((name) => {
      const links = Object.entries(sum.artistPlat[name] || {})
        .sort((a, b) => b[1] - a[1])
        .map(([platform, count]) => ({ platform, count }));
      // older days only have a total, so the links can add up to less than "clicks"
      return { name, opens: sum.artists[name] || 0, clicks: sum.artistLinks[name] || 0, links };
    })
    .sort((a, b) => b.clicks - a.clicks || b.opens - a.opens || a.name.localeCompare(b.name))
    .slice(0, 1000);

  const top = (counts) =>
    Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count }));

  await tidied;
  return {
    days,
    series,
    total: sum.views,
    today: series[series.length - 1].views,
    events: sum.events,
    musicViews: sum.paths["/music/index"] || 0,
    artists: top(sum.artists),
    artistOpens: total(sum.artists),
    artistLinks: top(sum.artistLinks),
    artistTable,
    artistLinkTotal: total(sum.artistLinks),
    platforms: top(sum.platforms),
    radioViews: sum.paths["/music"] || 0,
    radioLinks: top(sum.radioLinks),
    radioLinkTotal: total(sum.radioLinks),
    paths: top(sum.paths),
    countries: top(sum.countries),
    refs: top(sum.refs),
  };
}
