// "Find events" in the Events tab: upcoming shows of the artists in the index.
//   POST /api/admin/events/find  { name }  ->  { events: [{ id, name, url, at, day, ... }] }
//   POST /api/admin/events/find  { page }  ->  the whole index, in parts: { events, pages }
//                                              or { each: true }: ask for one artist at a time
// Uses MusicBrainz, which needs no account. With the secret TICKETMASTER_KEY (free, from
// developer.ticketmaster.com) it uses Ticketmaster: 5 searches a second and 5,000 a day.
// Docs: developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2
//       musicbrainz.org/doc/MusicBrainz_API/Search
import { norm, mb, mbEscape } from "./lookup.js";
import { liveRows } from "./artists.js";

const fail = (message, status) => ({ error: message, status });
const text = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
const link = (v) => (/^https?:\/\/\S+$/i.test(v || "") ? String(v).slice(0, 300) : "");

// whole words only, so "Fox" isn't found in "Foxing"
function inTitle(title, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&");
  return new RegExp("(?<![\\p{L}\\p{N}])" + escaped + "(?![\\p{L}\\p{N}])", "iu").test(title);
}

/* ---- Ticketmaster ---- */

const API = "https://app.ticketmaster.com/discovery/v2/events.json";
const WAIT = 8000;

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

/* ---- MusicBrainz ---- */

const MB = "https://musicbrainz.org/";
const PAGE = 100; // the most it gives at once

async function mbSearch(query, page) {
  const from = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const params = new URLSearchParams({
    query: query + "begin:[" + from + " TO 2099-12-31]",
    limit: PAGE,
    offset: page * PAGE,
    fmt: "json",
  });
  return mb(MB + "ws/2/event?" + params, true);
}

// "Germany" or "TX, USA", from the area's own code or the one it is part of (DE-BE, US-TX)
async function mbCountry(area) {
  const codes = (a) => (a && (a["iso-3166-2-codes"] || a["iso-3166-1-codes"])) || [];
  let code = codes(area)[0];
  if (!code && area && area.id) {
    const data = await mb(MB + "ws/2/area/" + area.id + "?inc=area-rels&fmt=json");
    const above = list(data.relations).filter((rel) => rel.direction === "backward");
    code = above.flatMap((rel) => codes(rel.area))[0];
  }
  const [country, state] = String(code || "").split("-");
  if (!country) return "";
  return country === "US" && state
    ? state + ", USA"
    : new Intl.DisplayNames(["en"], { type: "region" }).of(country);
}

// a search only gives a venue's name, its address takes another request
async function mbAddress(place, known) {
  if (!place) return "";
  if (known.has(place.id)) return known.get(place.id);
  let full = text(place.name, 80);
  try {
    const data = await mb(MB + "ws/2/place/" + place.id + "?fmt=json");
    const street = text(data.address, 100);
    const area = text(data.area && data.area.name, 60);
    const parts = [full, street, street.includes(area) ? "" : area].filter(Boolean);
    // US addresses already end in "TX 78741"
    const country = /\b[A-Z]{2} \d{5}\b/.test(street) ? "" : await mbCountry(data.area);
    const state = country.endsWith(", USA") && street.endsWith(" " + country.slice(0, 2));
    if (country && !street.includes(country)) parts.push(state ? "USA" : country);
    full = parts.join(", ");
    if (full.length > 120) full = parts.slice(1).join(", ").slice(0, 120);
  } catch (_) {}
  known.set(place.id, full);
  return full;
}

// "pick" gives the artist an event belongs to: { name, act } (no act: the name is in the title)
async function readMb(data, pick) {
  const places = new Map();
  const events = [];
  for (const raw of list(data && data.events)) {
    const day = (raw["life-span"] && raw["life-span"].begin) || "";
    const title = text(raw.name, 100);
    if (!title || raw.cancelled || !/^\d{4}-\d\d-\d\d$/.test(day)) continue;

    const links = list(raw.relations);
    const acts = links.map((rel) => rel.artist).filter((act) => act && text(act.name, 100));
    const found = pick(acts, title);
    if (!found) continue;

    const at = links.map((rel) => rel.place).find((place) => place && place.id);
    events.push({
      id: text(raw.id, 60),
      artist: found.name,
      name: title,
      info: MB + "event/" + text(raw.id, 60),
      url: "",
      at: 0,
      time: /^\d\d:\d\d/.test(raw.time || "") ? raw.time.slice(0, 5) : "",
      day,
      zone: "",
      place: await mbAddress(at, places),
      acts: [...new Set(acts.map((act) => text(act.name, 100)))].slice(0, 20),
      act: found.act ? text(found.act.id, 40) : "",
      page: found.act ? MB + "artist/" + text(found.act.id, 40) : "",
      genre: "",
      sure: !!found.act,
    });
  }
  return events.sort((a, b) => (a.day < b.day ? -1 : 1));
}

async function mbArtist(name) {
  const quoted = '"' + mbEscape(name) + '"';
  const data = await mbSearch("(artist:" + quoted + " OR event:" + quoted + ") AND ", 0);
  return {
    events: await readMb(data, (acts, title) => {
      const act = acts.find((other) => norm(other.name) === norm(name));
      return act || inTitle(title, name) ? { name, act } : null;
    }),
  };
}

// every upcoming event there is, matched with the index
export async function findAllEvents(env, url, page) {
  if (env.TICKETMASTER_KEY) return { each: true };
  try {
    const index = new Map();
    for (const row of (await liveRows(env, url)).values())
      if (norm(row[0])) index.set(norm(row[0]), row[0]);

    const data = await mbSearch("", page);
    const events = await readMb(data, (acts) => {
      const act = acts.find((other) => index.has(norm(other.name)));
      return act ? { name: index.get(norm(act.name)), act } : null;
    });
    return { events, pages: Math.min(100, Math.ceil((Number(data.count) || 0) / PAGE)) };
  } catch (err) {
    return fail((err && err.message) || "MusicBrainz didn't answer.", 502);
  }
}

/* ---- One artist ---- */

export async function findEvents(env, name) {
  if (!norm(name)) return { events: [] };
  if (!env.TICKETMASTER_KEY)
    return mbArtist(name).catch((err) =>
      fail((err && err.message) || "MusicBrainz didn't answer.", 502)
    );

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
