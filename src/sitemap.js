// What search engines read: /sitemap.xml, /robots.txt and, in every page, its own title, address
// (canonical) and event details (schema.org). embed.js puts the page part in.
import { liveRows, loadArtists, loadDates, loadUpdated } from "./artists.js";
import { describeEvents } from "./events.js";
import { artistLink, slugCounts } from "./slug.js";
import { venueZone, venueDate } from "./venue-time.js";

const SITE = "https://furrest.net";
const MAX_URLS = 49000; // a sitemap can hold 50,000

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/* ---- Pages ---- */

// [title, address]. Same names as __pageTitle in public/js/core/router.js.
const PAGES = {
  "": ["", "/"],
  home: ["", "/"],
  music: ["Furry Radio", "/music/"],
  "music/request": ["Furry Radio", "/music/"], // the same page with its form open
  "music/index": ["Furry Artist Index", "/music/index/"],
  "music/index/request": ["Furry Artist Index", "/music/index/"],
  events: ["Furry Events", "/events/"],
  "events/request": ["Request an event", "/events/"],
  feed: ["", "/"],
  notifications: ["Notifications", "/notifications"],
  bookmarks: ["Bookmarks", "/bookmarks"],
  search: ["Search", "/search"],
  rules: ["Community Rules", "/rules/"],
  privacy: ["Privacy", "/privacy/"],
  login: ["Log in", "/login"],
};

export function pageInfo(pathname) {
  const key = pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
  const page =
    PAGES[key] ||
    (key.startsWith("artist/") && PAGES["music/index"]) ||
    (key.startsWith("events/") && PAGES["events"]) ||
    (key.startsWith("feed/") && PAGES.feed);
  return page ? { name: page[0], path: page[1] } : { name: "", path: pathname };
}

/* The page's HTML with its own title and address. A page about nothing stays out of search. */
export function searchTags(html, page, siteName) {
  const title = (page.name ? page.name + " | " : "") + siteName;
  let link = '<link rel="canonical" href="' + esc(SITE + page.path) + '" />';
  if (page.missing) link = '<meta name="robots" content="noindex" />';

  const data = page.event && eventData(page);
  if (data)
    link +=
      '\n    <script type="application/ld+json">' +
      JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, (c) => {
        return "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0");
      }) +
      "</script>";

  return html
    .replace(/(<title[^>]*>)[\s\S]*?(<\/title>)/i, (all, open, close) => open + esc(title) + close)
    .replace(/<link\s[^>]*rel="canonical"[^>]*>/i, () => link);
}

/* ---- Events ---- */

const two = (n) => String(n).padStart(2, "0");

// "2027-03-05T20:00:00-05:00" on the venue's clock, or just the day when the time isn't known
function startDate(event) {
  const start = new Date(Math.floor(event.start / 60000) * 60000);
  const zone = venueZone(event);
  if (!zone) return event.tbd ? start.toISOString().slice(0, 10) : start.toISOString();

  // venueDate() reads as the venue's clock through getHours() and so on
  const there = venueDate(start.getTime(), zone);
  const clock = Date.UTC(
    there.getFullYear(),
    there.getMonth(),
    there.getDate(),
    there.getHours(),
    there.getMinutes()
  );
  const text = new Date(clock).toISOString();
  if (event.tbd) return text.slice(0, 10);
  const off = Math.round((clock - start.getTime()) / 60000);
  const size = Math.abs(off);
  return (
    text.slice(0, 19) + (off < 0 ? "-" : "+") + two(Math.floor(size / 60)) + ":" + two(size % 60)
  );
}

// null for a whole tour, a song release or when the place isn't known
function eventData({ event, path, image, rows }) {
  const type = String(event.type || "");
  if (type === "Song release" || event.num === event.tourNum) return null;

  const virtual = type.includes("Virtual Reality");
  const place = String(event.place || "").trim();
  if (!event.title || !(event.start > 0) || (!virtual && !(type.includes("Real World") && place)))
    return null;

  const names = [...(event.tags || []), ...String(event.artists || "").split(",")]
    .map((name) => name.trim())
    .map((name) => ((rows && rows.get(name.toLowerCase())) || [name])[0])
    .filter((name, i, all) => {
      return name && all.findIndex((n) => n.toLowerCase() === name.toLowerCase()) === i;
    });

  return {
    "@context": "https://schema.org",
    "@type": /DJ set|Show|Tour/.test(type) ? "MusicEvent" : "Event",
    name: event.title,
    url: SITE + path,
    startDate: startDate(event),
    ...(event.days
      ? {
          endDate: startDate({
            ...event,
            start: event.start + (event.days - 1) * 864e5,
            tbd: true,
          }),
        }
      : {}),
    eventStatus: "https://schema.org/Event" + (event.cancelled ? "Cancelled" : "Scheduled"),
    eventAttendanceMode:
      "https://schema.org/" + (virtual ? "Online" : "Offline") + "EventAttendanceMode",
    location: virtual
      ? { "@type": "VirtualLocation", url: event.link || SITE + path }
      : { "@type": "Place", address: place },
    ...(names.length ? { performer: names.map((name) => ({ "@type": "MusicGroup", name })) } : {}),
    ...(image ? { image: [SITE + image] } : {}),
  };
}

// same as over() in public/js/features/events.js
const over = (event) => {
  const days = event.days || 1;
  return event.start + (days - 1) * 864e5 <= Date.now() - (event.tbd || days > 1 ? 12 : 6) * 3600000;
};

/* ---- Files ---- */

const file = (request, type, body) =>
  new Response(request.method === "HEAD" ? null : body, {
    headers: { "content-type": type + "; charset=utf-8", "cache-control": "public, max-age=3600" },
  });

const wrongMethod = (request) =>
  request.method !== "GET" &&
  request.method !== "HEAD" &&
  new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });

/* GET /sitemap.xml */
export async function serveSitemap(request, env) {
  const wrong = wrongMethod(request);
  if (wrong) return wrong;

  let rows, dates, updated, events;
  try {
    [rows, dates, updated, events] = await Promise.all([
      liveRows(env, request.url),
      loadDates(env),
      loadUpdated(env),
      describeEvents(env),
    ]);
    if ((await loadArtists(env)).unread) throw new Error("the artist list can't be read");
  } catch (err) {
    // half a list would read as "these pages are gone"
    console.error("sitemap: " + (err && err.message));
    return new Response("Try again later", {
      status: 503,
      headers: { "retry-after": "600", "cache-control": "no-store" },
    });
  }

  const urls = new Map(); // address -> last change, "" if not known
  for (const [, path] of Object.values(PAGES))
    if (!/^\/(login|feed|notifications|bookmarks|search)/.test(path)) urls.set(path, ""); // these stay out of search
  for (const event of events.published) {
    if (over(event)) continue;
    if (event.tourNum) urls.set("/events/" + event.tourNum, "");
    urls.set("/events/" + event.num, "");
  }
  const counts = slugCounts(rows);
  for (const [key, row] of rows) {
    // a name with half an emoji can't be a link, and "." or ".." would lead elsewhere
    if (!row[0].isWellFormed() || /^\.{1,2}$/.test(row[0])) continue;
    urls.set(artistLink(row[0], counts), updated[key] || dates[key] || "");
  }

  const list = [...urls]
    .slice(0, MAX_URLS)
    .map(([path, when]) => {
      const changed = when ? "<lastmod>" + esc(when) + "</lastmod>" : "";
      return "  <url><loc>" + esc(SITE + path) + "</loc>" + changed + "</url>\n";
    })
    .join("");
  return file(
    request,
    "application/xml",
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      list +
      "</urlset>\n"
  );
}

/* GET /robots.txt. Pages need the allowed /api/ calls to show their content. */
export function serveRobots(request) {
  const lines = [
    "User-agent: *",
    "Allow: /",
    "Allow: /api/events",
    "Allow: /api/artist",
    "Allow: /api/playlist",
    "Allow: /api/feed/pic",
    "Allow: /api/feed/thumb",
    "Allow: /api/feed/clip/",
    "Allow: /api/user/icon",
    "Allow: /api/user/banner",
    "Disallow: /api/",
    "Disallow: /admin",
    "",
    "Sitemap: " + SITE + "/sitemap.xml",
    "",
  ];
  return wrongMethod(request) || file(request, "text/plain", lines.join("\n"));
}
