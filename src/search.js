// Search in the Feed: posts and people. feed.js hands over what it needs from there.
//   GET /api/feed/search?q=<words>&in=posts|people&before=<cursor>
// Posts: every word has to be in the text, case and accents don't matter, newest first.
// "#word" finds just that, not a longer one. "from:<username>" only looks at what one person wrote.
//
// In R2: accounts/feed/search/<3 letters>.json, the words of all posts (replies too, reposts not)
// whose id starts with these letters: about 25 days of them.
//   { at: when it was last compared with the posts, older: the part before it, "" for none,
//     posts: { "<post>": [account, text] } }
// A part that is missing is made from the posts, a few hundred at a time, when a search needs it.
// So one that went wrong can be deleted. Good for some thousand posts in a part.
import {
  accountList,
  change,
  checked,
  isStaff,
  musician,
  json,
  loadUser,
  picUrl,
  readJson,
  sectionsOf,
  shownName,
  userNamed,
} from "./accounts.js";
import { sidesOf } from "./blocks.js";
import { take, waitText } from "./guard.js";

const FEED = "accounts/feed/";
const POSTS = FEED + "posts/";
const FANS = FEED + "fans/";
const PARTS = FEED + "search/";

const PAGE = 20;
const PARTS_EACH = 6; // read for one answer
const READ = 200; // posts read at once to fill a part
const TEXT = 2100; // one Korean letter can be three here
const HOUR = 3600000;

/* The one place that decides who can turn up at all, as the writer of a post or as a person */
const visible = (user) => !!user && !user.banned;

const plain = (text) =>
  String(text || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/* ---- The parts ---- */

const partOf = (id) => id.slice(0, 3);
const partKey = (part) => PARTS + part + ".json";
const idIn = (key) => key.slice(POSTS.length, -5);
const lineOf = (post) => [post.by, plain(post.text).slice(0, TEXT)];

/* A new post. When this fails the next comparison finds it. */
export async function addToSearch(env, post) {
  await change(env, partKey(partOf(post.id)), { posts: {} }, (data) => {
    data.posts[post.id] = lineOf(post);
  }).catch(() => {});
}

/* Deleted posts */
export async function dropFromSearch(env, ids) {
  for (const part of new Set(ids.map(partOf)))
    await change(env, partKey(part), { posts: {} }, (data) => {
      const had = ids.filter((id) => data.posts[id]);
      if (!had.length) return false;
      for (const id of had) delete data.posts[id];
      // nothing of a deleted post may stay: without the part it is made again
    }).catch(() => env.ASSET_STORE.delete(partKey(part)));
}

// the ids of all posts in a part, or null when there are too many to list
async function idsOf(env, part) {
  const ids = [];
  let cursor;
  for (let pages = 0; pages < 20; pages++) {
    const page = await env.ASSET_STORE.list({ prefix: POSTS + part, cursor });
    ids.push(...page.objects.map((obj) => idIn(obj.key)));
    if (!page.truncated) return ids;
    cursor = page.cursor;
  }
  return null;
}

// the part with the next older post
async function olderThan(env, part) {
  const page = await env.ASSET_STORE.list({
    prefix: POSTS,
    startAfter: POSTS + part + "~",
    limit: 1,
  });
  return page.objects.length ? partOf(idIn(page.objects[0].key)) : "";
}

// compares a part with the posts there are
async function mend(env, part, had) {
  const start = Date.now();
  const [ids, older] = await Promise.all([idsOf(env, part), olderThan(env, part)]);
  const old = (had && had.posts) || {};
  const missing = (ids || []).filter((id) => !old[id]);
  const real = ids && new Set(ids);
  const gone = real ? Object.keys(old).filter((id) => !real.has(id)) : [];
  const found = [];
  for (let at = 0; at < Math.min(missing.length, READ); at += 40)
    found.push(
      ...(await Promise.all(
        missing.slice(at, Math.min(at + 40, READ)).map((id) => readJson(env, POSTS + id + ".json"))
      ))
    );
  const posts = found.filter(Boolean).map((one) => one.data);
  let now = null;
  await change(env, partKey(part), { posts: {} }, (data) => {
    for (const post of posts) data.posts[post.id] = lineOf(post);
    for (const id of gone) delete data.posts[id];
    data.older = older;
    data.at = missing.length > READ ? 0 : start;
    now = data;
  });
  // deleted while this was reading them
  if (posts.length) {
    const still = await idsOf(env, part);
    const late = still ? posts.map((post) => post.id).filter((id) => !still.includes(id)) : [];
    if (late.length) await dropFromSearch(env, late);
  }
  return now;
}

async function loadPart(env, part, newest) {
  const saved = await readJson(env, partKey(part)).catch(() => null);
  const data = saved && saved.data;
  if (data && data.at && Date.now() - data.at < (newest ? 1 : 24) * HOUR) return data;
  // a search still works when it can't be saved right now
  return mend(env, part, data).catch(() => data || { posts: {}, older: "" });
}

/* ---- Posts ---- */

// { words, from }
function parse(raw) {
  const words = [];
  let from = "";
  for (const word of raw.split(/\s+/)) {
    const by = /^from:@?([a-z0-9_-]+)$/i.exec(word);
    if (by) from = by[1];
    else if (plain(word)) words.push(plain(word));
  }
  return { words: words.slice(0, 10), from };
}

// a hashtag goes on to its end
const holds = (text, word) => {
  if (word[0] !== "#" || word.length < 2) return text.includes(word);
  for (let at = text.indexOf(word); at > -1; at = text.indexOf(word, at + 1))
    if (
      !/[\p{L}\p{N}_]/u.test(text.slice(at + word.length, at + word.length + 1)) &&
      !/[\p{L}\p{N}_&/]/u.test(text.slice(Math.max(0, at - 1), at))
    )
      return true;
  return false;
};

async function findPosts(env, raw, before, { me, admin, newId, show }) {
  const { words, from } = parse(raw);
  let by = "";
  if (from) {
    const user = await userNamed(env, from);
    const own = !!me && !!user && me.id === user.id;
    // the same as on their profile
    if (!visible(user) || (!own && !admin && sectionsOf(user).hidden.includes("posts")))
      return { posts: [], next: "" };
    by = user.id;
  }
  if (!words.length && !by) return { posts: [], next: "" };

  const newest = partOf(newId());
  const start = /^[0-9a-z]{13}$/.test(before) ? before : "";
  const found = [];
  let next = "";
  let part = start ? partOf(start) : newest;
  for (let looks = 0; part && found.length <= PAGE; looks++) {
    if (looks === PARTS_EACH) {
      next = part + "0".repeat(10);
      break;
    }
    const data = await loadPart(env, part, part === newest);
    for (const id of Object.keys(data.posts).sort()) {
      const [writer, text] = data.posts[id];
      if (id <= start || (by && writer !== by)) continue;
      if (words.every((word) => holds(text, word))) found.push(id);
    }
    part = data.older;
  }
  if (found.length > PAGE) next = found[PAGE - 1];
  // the way every post in the Feed goes: what may not be seen is null
  const posts = await Promise.all(found.slice(0, PAGE).map(show));
  return { posts: posts.filter(Boolean), next };
}

/* ---- People ---- */

const kept = { at: 0, list: null }; // for a minute, so typing doesn't list the accounts each time
const fans = { at: 0, count: null }; // for ten

async function everyone(env) {
  if (!kept.list || Date.now() - kept.at > 60000) {
    kept.list = await accountList(env);
    kept.at = Date.now();
  }
  return kept.list;
}

// how many follow each account; the first 10000 there are
async function followers(env) {
  if (!fans.count || Date.now() - fans.at > 600000) {
    const count = new Map();
    let cursor;
    for (let pages = 0; pages < 10; pages++) {
      const page = await env.ASSET_STORE.list({ prefix: FANS, cursor });
      for (const { key } of page.objects) {
        const id = key.slice(FANS.length).split("/")[0];
        count.set(id, (count.get(id) || 0) + 1);
      }
      cursor = page.truncated ? page.cursor : "";
      if (!cursor) break;
    }
    fans.count = count;
    fans.at = Date.now();
  }
  return fans.count;
}

async function findPeople(env, raw, before, { me, followsOf }) {
  const typed = plain(raw).trim().replace(/^@/, "").replace(/\s+/g, " ");
  if (!typed) return { people: [], next: "" };
  const [all, count, follows, { blocked }] = await Promise.all([
    everyone(env),
    followers(env),
    me ? followsOf(env, me.id) : [],
    sidesOf(env, me),
  ]);
  const name = (one) => one.name.toLowerCase();
  const order = (one) => [
    name(one) === typed,
    one.verified,
    count.get(one.id) || 0,
    name(one).startsWith(typed),
  ];
  const found = all
    .filter(
      (one) =>
        !blocked.has(one.id) && (name(one).includes(typed) || plain(one.display).includes(typed))
    )
    .map((one) => ({ id: one.id, name: name(one), order: order(one) }))
    .sort((a, b) => {
      const at = a.order.findIndex((value, i) => value !== b.order[i]);
      return at < 0 ? (a.name < b.name ? -1 : 1) : Number(b.order[at]) - Number(a.order[at]);
    });
  const from = Math.max(0, Math.floor(Number(before)) || 0);
  const mine = new Set(follows);
  // read again: the list can be a minute old
  const users = await Promise.all(
    found.slice(from, from + PAGE).map((one) => loadUser(env, one.id))
  );
  return {
    people: users.filter(visible).map((user) => ({
      name: user.name,
      display: shownName(user),
      verified: checked(user),
      staff: isStaff(user),
      artist: musician(user),
      icon: picUrl(user, "icon"),
      followed: mine.has(user.id),
      mine: !!me && me.id === user.id,
    })),
    next: from + PAGE < found.length ? String(from + PAGE) : "",
  };
}

/* "feed": { me, admin, newId, followsOf, reader: gives what shows a post } */
export async function search(request, env, url, feed) {
  const q = (url.searchParams.get("q") || "").slice(0, 100).trim();
  const before = url.searchParams.get("before") || "";
  if (!q) return json({ posts: [], people: [], next: "" });
  if (!feed.admin) {
    const tries = await take(env, request, "feed-search", { max: 400, minutes: 60 });
    if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  }
  if (url.searchParams.get("in") === "people") return json(await findPeople(env, q, before, feed));
  let read = null; // only when there is something to show
  const show = async (id) => {
    read = read || feed.reader();
    const saved = await readJson(env, POSTS + id + ".json");
    if (!saved || !visible(await (await read).person(saved.data.by))) return null;
    // muted people only when they are asked for by name
    const { sides } = await read;
    if (sides.hidden.has(saved.data.by) && !/(^|\s)from:/i.test(q)) return null;
    return (await read).show(saved.data);
  };
  return json(await findPosts(env, q, before, { ...feed, show }));
}
