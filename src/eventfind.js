// "Find events" in the Events tab: an artist's upcoming shows on Ticketmaster.
//   POST /api/admin/events/find  { name }  ->  { events: [{ id, name, url, at, day, ... }] }
// Needs the secret TICKETMASTER_KEY (free, from developer.ticketmaster.com). It allows 5 searches
// a second and 5,000 a day, so the panel asks for one artist at a time.
// Docs: developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2
import { norm } from "./lookup.js";

const API = "https://app.ticketmaster.com/discovery/v2/events.json";
const WAIT = 8000;

const fail = (message, status) => ({ error: message, status });
const text = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
const link = (v) => (/^https?:\/\/\S+$/i.test(v || "") ? String(v).slice(0, 300) : "");

// "Venue, 1 Main St, Austin, TX 78701", or with the country outside the US
function address(venue) {
  const country = venue.country || {};
  const state = venue.state || {};
  const city = text(venue.city && venue.city.name, 60);
  const area =
    country.countryCode === "US"
      ? [text(state.stateCode, 2), text(venue.postalCode, 10)].filter(Boolean).join(" ")
      : text(country.name, 40);
  const street = text(venue.address && venue.address.line1, 80);
  const full = [text(venue.name, 80), street, city, area].filter(Boolean).join(", ");
  return full.length <= 120 ? full : [street, city, area].filter(Boolean).join(", ").slice(0, 120);
}

// "House", unless Ticketmaster only knows that it's music
function genreOf(act) {
  const kind = list(act.classifications)[0] || {};
  return [kind.subGenre, kind.genre]
    .map((g) => text(g && g.name, 40))
    .filter((g) => g && !/^(undefined|other|music)$/i.test(g))[0];
}

// whole words only, so "Fox" isn't found in "Foxing"
function inTitle(title, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&");
  return new RegExp("(?<![\\p{L}\\p{N}])" + escaped + "(?![\\p{L}\\p{N}])", "iu").test(title);
}

function readEvent(event, name) {
  const dates = event.dates || {};
  const start = dates.start || {};
  const status = String((dates.status && dates.status.code) || "").toLowerCase();
  if (/^(cancell?ed|postponed)$/.test(status) || start.dateTBD || start.dateTBA) return null;
  if (!/^\d{4}-\d\d-\d\d$/.test(start.localDate || "")) return null;

  const more = event._embedded || {};
  const acts = list(more.attractions).filter((act) => text(act.name, 100));
  const title = text(event.name, 100);
  // the artist is on the bill ("sure"), or their name is only in the title
  const act = acts.find((other) => norm(other.name) === norm(name));
  if (!title || (!act && !inTitle(title, name))) return null;

  const venue = list(more.venues)[0] || {};
  const at = Date.parse(start.dateTime || "");
  const tbd = !at || !!start.timeTBA || !!start.noSpecificTime;
  return {
    id: text(event.id, 60),
    name: title,
    url: link(event.url),
    at: tbd ? 0 : at,
    day: start.localDate,
    zone: text(dates.timezone || venue.timezone, 40),
    place: address(venue),
    acts: acts.map((other) => text(other.name, 100)).slice(0, 20),
    act: act ? text(act.id, 40) : "",
    page: act ? link(act.url) : "",
    genre: (act && genreOf(act)) || "",
    sure: !!act,
  };
}

export async function findEvents(env, name) {
  if (!env.TICKETMASTER_KEY)
    return fail("Add your Ticketmaster key in Cloudflare first, named TICKETMASTER_KEY.", 503);
  if (!norm(name)) return { events: [] };

  const query = new URLSearchParams({
    apikey: env.TICKETMASTER_KEY,
    keyword: name,
    segmentName: "Music",
    locale: "*", // every language, or shows abroad are left out
    size: "50",
  });

  let data;
  try {
    const res = await fetch(API + "?" + query, { signal: AbortSignal.timeout(WAIT) });
    if (res.status === 401) return fail("Ticketmaster doesn't accept the key.", 503);
    if (res.status === 429) {
      const used = /quota/i.test(await res.text());
      return used
        ? fail("Ticketmaster's daily limit is used up. Try again tomorrow.", 503)
        : fail("Ticketmaster is busy. Try again in a moment.", 429);
    }
    if (!res.ok) return fail("Ticketmaster answered " + res.status + ".", 502);
    data = await res.json();
  } catch (_) {
    // the address has the key in it, so nothing of the error is passed on
    return fail("Ticketmaster didn't answer.", 502);
  }

  // VIP packages and the like are listed as extra events: keep the shortest title of a night
  const nights = new Map();
  for (const raw of list(data && data._embedded && data._embedded.events)) {
    const event = readEvent(raw, name);
    if (!event) continue;
    const key = [event.act, event.day, event.place].join("|");
    const had = nights.get(key);
    if (!had || event.name.length < had.name.length) nights.set(key, event);
  }
  return { events: [...nights.values()].sort((a, b) => (a.day < b.day ? -1 : 1)) };
}
