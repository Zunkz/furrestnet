// Artist blacklist: names that can't be added to the Music Index.
//   GET /api/admin/blacklist   { names: [{ name, reason }, ...] }
//   PUT /api/admin/blacklist   same shape, replaces the whole list
// Stored in R2 as blacklist.json. The reason is optional; older files hold plain strings.
// Checked when an artist is submitted, when a submission is approved, and for artists that are
// new in an Artists tab save. Artists already in the index are left alone.
// Capitals, accents, spaces and punctuation are ignored: "DJ Foo" = "dj-foo" = "D.J. Foo".
import { logChange } from "./history.js";

const KEY = "blacklist.json";
const MAX_NAMES = 2000;

/* "RUSSELBUCK" and "Rüssel-Buck" give the same key. Same rule as the panel's duplicate finder. */
export function nameKey(name) {
  const key = String(name == null ? "" : name)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
  return (
    key ||
    String(name == null ? "" : name)
      .toLowerCase()
      .trim()
  );
}

const tidy = (s) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);

const tidyReason = (s) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);

// a stored or submitted item (plain string or { name, reason }) -> { name, reason } or null
const toEntry = (item) => {
  const name = tidy(item && typeof item === "object" ? item.name : item);
  return name
    ? { name, reason: item && typeof item === "object" ? tidyReason(item.reason) : "" }
    : null;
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

/* Returns isBlocked(name) -> the blacklist entry, or null */
export async function blockChecker(env, force) {
  const byKey = new Map(
    (await loadBlacklist(env, force)).map((entry) => [nameKey(entry.name), entry])
  );
  return (name) => byKey.get(nameKey(name)) || null;
}

/* Shown under the name box on the request forms */
export const blockMessage = (entry) =>
  "Artist Blacklisted" + (entry && entry.reason ? " - Reason: " + entry.reason : "");

/* GET /api/blacklist?name=... (public, checked while the name is typed) -> { blocked, reason } */
export async function blacklistLookup(request, env) {
  const name = String(new URL(request.url).searchParams.get("name") || "").slice(0, 120);
  let hit = null;
  try {
    hit = name && env.ASSET_STORE ? (await blockChecker(env))(name) : null;
  } catch (_) {}
  return new Response(
    JSON.stringify(hit ? { blocked: true, reason: hit.reason || "" } : { blocked: false }),
    { headers: { "content-type": "application/json", "cache-control": "no-store" } }
  );
}

export const withReason = (entry) => (entry && entry.reason ? ` (reason: ${entry.reason})` : "");

export async function describeBlacklist(env) {
  return { names: await loadBlacklist(env, true), max: MAX_NAMES };
}

export async function saveBlacklist(env, body, ctx) {
  if (!body || !Array.isArray(body.names)) return { error: "Nothing to save.", status: 400 };

  const seen = new Set();
  const names = [];
  for (const item of body.names) {
    const entry = toEntry(item);
    if (!entry) continue;
    const key = nameKey(entry.name);
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(entry);
  }

  if (names.length > MAX_NAMES)
    return { error: `The blacklist can hold ${MAX_NAMES} names.`, status: 400 };

  const prev = await loadBlacklist(env, true);
  const before = new Map(prev.map((entry) => [nameKey(entry.name), entry]));
  const after = new Set(names.map((entry) => nameKey(entry.name)));
  const added = names.filter((entry) => !before.has(nameKey(entry.name)));
  const removed = prev.filter((entry) => !after.has(nameKey(entry.name)));
  const reasons = names.filter(
    (entry) =>
      before.has(nameKey(entry.name)) && before.get(nameKey(entry.name)).reason !== entry.reason
  );
  if (!added.length && !removed.length && !reasons.length)
    return { ok: true, names, unchanged: true };
  await env.ASSET_STORE.put(KEY, JSON.stringify({ names }), {
    httpMetadata: { contentType: "application/json" },
  });
  cache = { at: Date.now(), names };
  const bits = [];
  if (added.length)
    bits.push("blacklisted " + (added.length === 1 ? added[0].name : added.length + " names"));
  if (removed.length)
    bits.push(
      "un-blacklisted " + (removed.length === 1 ? removed[0].name : removed.length + " names")
    );
  if (reasons.length)
    bits.push(
      "changed the reason for " +
        (reasons.length === 1 ? reasons[0].name : reasons.length + " names")
    );

  const summary =
    (ctx && ctx.note && ctx.note.summary) || bits.join(", ").replace(/^./, (c) => c.toUpperCase());
  const details = [
    ...added.map(
      (entry) => "Added: " + entry.name + (entry.reason ? " (" + entry.reason + ")" : "")
    ),
    ...removed.map((entry) => "Removed: " + entry.name),
    ...reasons.map((entry) => "Reason for " + entry.name + ": " + (entry.reason || "(none)")),
  ];

  await logChange(env, { kind: "blacklist", summary, details, from: (ctx && ctx.from) || "" });
  return { ok: true, names };
}
