// Artists of the index tagged in a post. The text just says "@Artist Name"; the post keeps which
// artists are meant under "artists" (their lower-case names), so a removed or renamed one turns
// into plain text. feed.js uses this, public/js/features/artist-tags.js finds them the same way.
import { managersOf } from "./accounts.js";
import { liveRows } from "./artists.js";

export const ARTISTS = 5; // in one post

const lower = (s) => String(s).toLowerCase();
const plain = (name) => name.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");

/* picked: the names the writer chose, clean: what feed.js does to a text.
   { keys, rest }: those that are in the text and the index, and the text without them */
export async function findArtists(env, url, text, picked, clean) {
  const none = { keys: [], rest: text };
  if (!Array.isArray(picked) || !picked.length || !text.includes("@")) return none;
  const rows = await liveRows(env, url);
  const known = new Map(); // as written, lower case -> key
  for (const name of picked.slice(0, 30)) {
    const row = typeof name === "string" && rows.get(lower(name));
    if (row && clean(row[0])) known.set(lower(clean(row[0])), lower(row[0]));
  }
  if (!known.size) return none;
  // the longest name first; addresses are skipped
  const names = [...known.keys()].sort((a, b) => b.length - a.length).map(plain);
  const find = new RegExp(
    'https?://[^\\s<>"]+|(?<![\\w@./])@(' + names.join("|") + ")(?![\\p{L}\\p{M}\\p{N}_])",
    "giu"
  );
  const keys = new Set();
  const rest = text.replace(find, (all, name) => {
    const key = name && known.get(lower(name));
    if (!key) return all;
    keys.add(key);
    return "x"; // so what comes after it isn't taken for a new @name
  });
  return { keys: [...keys], rest };
}

/* { "<as written>": "<name>" } of those that are still in the index */
export function artistsIn(post, rows, clean) {
  const now = {};
  for (const key of post.artists || []) {
    const row = rows.get(key);
    if (row) now[clean(row[0])] = row[0];
  }
  return post.artists ? now : undefined;
}

/* The accounts that hear of it */
export const heardBy = (env, keys) =>
  keys.length ? managersOf(env, keys).catch(() => []) : Promise.resolve([]);
