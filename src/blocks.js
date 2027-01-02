// Block and Mute. feed.js calls this and answers these with it:
//   GET  /api/feed/hidden?list=block|mute&from=   { people, next }, the visitor's own lists
//   POST /api/feed/block     { name, on }         POST /api/feed/mute { name, on }
//
// In R2, one file for each account that has to do with it:
//   accounts/feed/blocks/<account>.json   { block: [accounts], mute: [accounts],
//                                           blockedBy: [accounts], mutedBy: [accounts] }
// Both sides are written, so one file says everything about a visitor. "mutedBy" is only there to
// find the lists someone is in when their account is deleted.
import {
  change,
  checked,
  isStaff,
  musician,
  json,
  loadUser,
  picUrl,
  readJson,
  shownName,
  userNamed,
} from "./accounts.js";

const BLOCKS = "accounts/feed/blocks/";
const EACH = 500;
const PEOPLE = 30; // on one page of a list
const OTHER = { block: "blockedBy", mute: "mutedBy" };

const NOBODY = { block: new Set(), mute: new Set(), blocked: new Set(), hidden: new Set() };

const load = async (env, id) => ((await readJson(env, BLOCKS + id + ".json")) || { data: {} }).data;

/* block, mute: what they chose; blocked: either way; hidden: blocked and muted */
export async function sidesOf(env, me) {
  if (!me) return NOBODY;
  const { block = [], mute = [], blockedBy = [] } = await load(env, me.id);
  return {
    block: new Set(block),
    mute: new Set(mute),
    blocked: new Set([...block, ...blockedBy]),
    hidden: new Set([...block, ...blockedBy, ...mute]),
  };
}

// puts "id" in a list or takes it out; false when it was like that already or there is no room
const put = (env, whose, list, id, on, most) =>
  change(env, BLOCKS + whose + ".json", {}, (data) => {
    const rest = (data[list] || []).filter((one) => one !== id);
    if (on === rest.length < (data[list] || []).length) return false;
    if (on && most && rest.length >= most) return false;
    data[list] = on ? [id, ...rest] : rest;
  });

/* list: "block" or "mute"; endFollows(a, b) ends what is between two people */
export async function setHidden(env, me, list, body, endFollows) {
  const on = body.on === true;
  const target = await userNamed(env, String(body.name || ""));
  if (!target || (on && target.banned)) return json({ error: "Not found" }, 404);
  if (target.id === me.id) return json({ error: "That's you." }, 400);
  if (on && list === "block" && target.kind === "staff")
    return json({ error: "Staff can't be blocked." }, 400);

  await put(env, me.id, list, target.id, on, EACH);
  // the other side follows what is stored now, also when this was pressed twice quickly
  let now;
  for (let tries = 0; tries < 3; tries++) {
    now = ((await load(env, me.id))[list] || []).includes(target.id);
    if ((await put(env, target.id, OTHER[list], me.id, now)) === false) break;
  }
  if (on && !now) return json({ error: "That's " + EACH + " people already." }, 400);
  if (on && list === "block") await endFollows(me.id, target.id);
  return json({ ok: true, on: now });
}

export async function listHidden(env, url, me) {
  const list = url.searchParams.get("list") === "block" ? "block" : "mute";
  const all = (await load(env, me.id))[list] || [];
  // counted from the end, so taking some out on the way skips nobody
  const left = Math.floor(Number(url.searchParams.get("from"))) || all.length;
  const from = Math.max(0, all.length - left);
  const users = await Promise.all(all.slice(from, from + PEOPLE).map((id) => loadUser(env, id)));
  return json({
    people: users
      .filter((user) => user && !user.banned)
      .map((user) => ({
        name: user.name,
        display: shownName(user),
        verified: checked(user),
        staff: isStaff(user),
        artist: musician(user),
        icon: picUrl(user, "icon"),
      })),
    next: from + PEOPLE < all.length ? String(all.length - from - PEOPLE) : "",
  });
}

/* When an account is deleted: out of everyone's lists */
export async function forgetBlocks(env, id) {
  const mine = await load(env, id);
  const others = new Map(); // account -> the lists there this one is in
  for (const [list, there] of [
    ["block", "blockedBy"],
    ["mute", "mutedBy"],
    ["blockedBy", "block"],
    ["mutedBy", "mute"],
  ])
    for (const other of mine[list] || []) others.set(other, [...(others.get(other) || []), there]);
  for (const [other, lists] of [...others].slice(0, 200))
    await change(env, BLOCKS + other + ".json", {}, (data) => {
      if (!lists.some((list) => (data[list] || []).includes(id))) return false;
      for (const list of lists) data[list] = (data[list] || []).filter((one) => one !== id);
    }).catch(() => {});
  await env.ASSET_STORE.delete(BLOCKS + id + ".json");
}
