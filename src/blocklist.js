// Artist name blacklist: names that can't be added to the Music Index.
//   GET /api/admin/blacklist   { names: [{ name, reason }, ...] }
//   PUT /api/admin/blacklist   { names: [{ name, reason }, ...] }  replaces the whole list
// Stored in R2 as blacklist.json ({ names: [{ name, reason }, ...] }); the reason is optional and only the admin sees it. Older files with plain strings still load. Where it applies:
//   - the public artist form (POST /api/submit): the submission is refused
//   - approving a queued submission: refused (e.g. the name was blacklisted after it was sent)
//   - saving the Artists tab: artists that are NEW in that save and match are refused (artists already in the list are left alone;
//     remove them with the Remove button, the Blacklist tool lists which ones match)
// Matching ignores capitals, accents and punctuation/spaces, so "DJ Foo", "dj-foo" and "D.J. Foo" are the same name.
import { logChange } from "./history.js";

const KEY = "blacklist.json";
const MAX_NAMES = 2000;

/* "r u s s e l b u c k" / "RUSSELBUCK" / "Rüssel-Buck" all become one key. Same rule as the admin panel's duplicate finder. */
export function nameKey(n) {
  const s = String(n == null ? "" : n)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
  return s || String(n == null ? "" : n).toLowerCase().trim();
}

const tidy = (s) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);

const tidyReason = (s) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
// a stored or submitted item (a string, or { name, reason }) as { name, reason }, or null
const toEntry = (x) => {
  const name = tidy(x && typeof x === "object" ? x.name : x);
  return name ? { name, reason: x && typeof x === "object" ? tidyReason(x.reason) : "" } : null;
};

let cache = { at: 0, names: [] };
export async function loadBlacklist(env, force) {
  if (!env.ASSET_STORE) return [];
  if (!force && Date.now() - cache.at < 15000) return cache.names;
  let names = cache.names;
  try {
    const obj = await env.ASSET_STORE.get(KEY);
    names = [];
    if (obj) {
      const raw = JSON.parse(await obj.text());
      if (Array.isArray(raw.names)) names = raw.names.map(toEntry).filter(Boolean);
    }
  } catch (_) {}
  cache = { at: Date.now(), names };
  return names;
}

/* A fast checker: isBlocked(name) -> the blacklist entry { name, reason } if it is blacklisted, otherwise null. */
export async function blockChecker(env, force) {
  const m = new Map((await loadBlacklist(env, force)).map((e) => [nameKey(e.name), e]));
  return (name) => m.get(nameKey(name)) || null;
}
/* What a blacklisted person is told (the request forms show this under the name box). */
export const blockMessage = (e) => "Artist Blacklisted" + (e && e.reason ? " - Reason: " + e.reason : "");
/* GET /api/blacklist?name=...  public: { blocked, reason } for that one name (the request forms use it while the name is typed). */
export async function blacklistLookup(request, env) {
  const name = String(new URL(request.url).searchParams.get("name") || "").slice(0, 120);
  let hit = null;
  try { hit = name && env.ASSET_STORE ? (await blockChecker(env))(name) : null; } catch (_) {}
  return new Response(JSON.stringify(hit ? { blocked: true, reason: hit.reason || "" } : { blocked: false }), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
export const withReason = (e) => (e && e.reason ? ` (reason: ${e.reason})` : "");

export async function describeBlacklist(env) {
  return { names: await loadBlacklist(env, true), max: MAX_NAMES };
}

export async function saveBlacklist(env, body, ctx) {
  if (!body || !Array.isArray(body.names)) return { error: "Nothing to save.", status: 400 };
  const seen = new Set(), names = [];
  for (const x of body.names) {
    const e = toEntry(x);
    if (!e) continue;
    const k = nameKey(e.name);
    if (seen.has(k)) continue;
    seen.add(k);
    names.push(e);
  }
  if (names.length > MAX_NAMES) return { error: `The blacklist can hold ${MAX_NAMES} names.`, status: 400 };
  const prev = await loadBlacklist(env, true);
  const before = new Map(prev.map((e) => [nameKey(e.name), e])), after = new Set(names.map((e) => nameKey(e.name)));
  const added = names.filter((e) => !before.has(nameKey(e.name)));
  const removed = prev.filter((e) => !after.has(nameKey(e.name)));
  const reasons = names.filter((e) => before.has(nameKey(e.name)) && before.get(nameKey(e.name)).reason !== e.reason);
  if (!added.length && !removed.length && !reasons.length) return { ok: true, names, unchanged: true };
  await env.ASSET_STORE.put(KEY, JSON.stringify({ names }), { httpMetadata: { contentType: "application/json" } });
  cache = { at: Date.now(), names };
  const bits = [];
  if (added.length) bits.push("blacklisted " + (added.length === 1 ? added[0].name : added.length + " names"));
  if (removed.length) bits.push("un-blacklisted " + (removed.length === 1 ? removed[0].name : removed.length + " names"));
  if (reasons.length) bits.push("changed the reason for " + (reasons.length === 1 ? reasons[0].name : reasons.length + " names"));
  const summary = (ctx && ctx.note && ctx.note.summary) || bits.join(", ").replace(/^./, (c) => c.toUpperCase());
  const details = [...added.map((e) => "Added: " + e.name + (e.reason ? " (" + e.reason + ")" : "")), ...removed.map((e) => "Removed: " + e.name), ...reasons.map((e) => "Reason for " + e.name + ": " + (e.reason || "(none)"))];
  await logChange(env, { kind: "blacklist", summary, details, from: (ctx && ctx.from) || "" });
  return { ok: true, names };
}
