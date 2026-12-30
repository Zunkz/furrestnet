// The Feed: short posts by people with an account. Anyone can read it.
//   GET  /api/feed?view=all|following&before=<cursor>   a page of posts, newest first
//   GET  /api/feed?view=user&name=<username>&before=    what one person posted
//   GET  /api/feed?post=<number or id>                  one post with what is above and below it
//   POST /api/feed/post     { text, to?, artist?, song?, event?, link? }
//   POST /api/feed/like     { id, on }      POST /api/feed/repost { id, on }
//   POST /api/feed/follow   { name, on }    POST /api/feed/delete { id }
//   POST /api/feed/report   { id }          POST /api/feed/preview { url }
//   POST /api/feed/people   { name }        who a name that is being typed after @ could be
//
// In R2, all under accounts/feed/ (left out of the Files tab):
//   posts/<id>.json              the post itself, with who liked and reposted it
//   nums/<number>.json           { p: <id> }, for the address /profile/status/<number>
//   all/<id>                     one empty file for each line of the Feed: a post or a repost.
//   by/<account>/<id>            the same for one person, their replies too
//   threads/<first post>/<...>   the replies under a post, oldest first
//   follows/<account>.json       who they follow
//   fans/<account>/<account>     who follows them
//   reports.json                 { "<post>": { at, by: [accounts], kept } }
//   settings.json                { off }
// An id starts with the time counted backwards, so a plain listing is newest first.
import {
  accountOf,
  change,
  json,
  kindOf,
  loadUser,
  namesLike,
  picUrl,
  pinned,
  readJson,
  shownName,
  userNamed,
  write,
} from "./accounts.js";
import { liveRows } from "./artists.js";
import { describeEvents } from "./events.js";
import { sameSite } from "./forms.js";
import { take, waitText } from "./guard.js";
import { loadProfiles, songKey } from "./profiles.js";

const FEED = "accounts/feed/"; // under ACCOUNTS, which isn't ready yet when this file loads
const POSTS = FEED + "posts/";
const NUMS = FEED + "nums/";
const ALL = FEED + "all/";
const BY = FEED + "by/";
const THREADS = FEED + "threads/";
const FOLLOWS = FEED + "follows/";
const FANS = FEED + "fans/";
const REPORTS = FEED + "reports.json";
const SETTINGS = FEED + "settings.json";

const LETTERS = 300;
const PAGE = 20;
const REPLIES = 100; // shown under one post
const FOLLOWS_EACH = 1000;

const lower = (s) => String(s).toLowerCase();

/* ---- Ids ---- */

const LAST = 36 ** 9 - 1;
const nine = (n) => n.toString(36).padStart(9, "0");
const ID = /^[0-9a-z]{13}$/;

function newId() {
  const extra = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => (b % 36).toString(36));
  return nine(LAST - Date.now()) + extra.join("");
}
const timeOf = (id) => LAST - parseInt(id.slice(0, 9), 36);
// replies are read from the oldest on
const threadKey = (root, id) => THREADS + root + "/" + nine(timeOf(id)) + "-" + id;

const postKey = (id) => POSTS + id + ".json";
const loadPost = async (env, id) => {
  const found = ID.test(id || "") ? await readJson(env, postKey(id)) : null;
  return found && found.data;
};
// false when the post is gone
const changePost = (env, id, fn) =>
  change(env, postKey(id), {}, (post) => (post.id ? fn(post) : false));

const mark = (env, key, customMetadata) =>
  env.ASSET_STORE.put(key, "{}", {
    httpMetadata: { contentType: "application/json" },
    customMetadata,
  });
// R2 takes a thousand at once
const removeAll = async (env, keys) => {
  for (let at = 0; at < keys.length; at += 1000)
    await env.ASSET_STORE.delete(keys.slice(at, at + 1000));
};

/* ---- Addresses: /profile/status/<8 to 12 random digits> ---- */

const NUM = /^[1-9]\d{7,11}$/;

async function newNum(env, id) {
  for (let tries = 0; tries < 8; tries++) {
    const [first, more, ...rest] = crypto.getRandomValues(new Uint32Array(13));
    const num = [1 + (first % 9), ...rest.slice(0, 7 + (more % 5)).map((n) => n % 10)].join("");
    if (await change(env, NUMS + num + ".json", {}, (at) => (at.p ? false : void (at.p = id))))
      return num;
  }
  throw new Error("busy");
}

// a post from before there were numbers gets one when it is first shown
async function numOf(env, post) {
  if (post.num) return post.num;
  const made = await newNum(env, post.id);
  let num = made;
  await changePost(env, post.id, (one) => {
    if (!one.num) return void (one.num = made);
    num = one.num;
    return false;
  });
  return (post.num = num);
}

const idOf = async (env, ref) => {
  if (!NUM.test(ref)) return ID.test(ref) ? ref : "";
  const at = await readJson(env, NUMS + ref + ".json");
  return at ? at.data.p : "";
};

/* Where /feed/<id>, the address posts had at first, leads now, or "" */
export async function newAddress(env, id) {
  const post = await loadPost(env, id);
  return post ? "/profile/status/" + (await numOf(env, post)) : "";
}

/* ---- On or off ---- */

let state = { at: 0, off: false };
async function isOff(env, force) {
  if (force || Date.now() - state.at > 15000) {
    const saved = await readJson(env, SETTINGS).catch(() => null);
    state = { at: Date.now(), off: !!saved && saved.data.off === true };
  }
  return state.off;
}

/* ---- Following ---- */

const followsOf = async (env, id) =>
  ((await readJson(env, FOLLOWS + id + ".json")) || { data: { list: [] } }).data.list;

/* For a profile: how many follow it, and whether the visitor does */
export async function fansOf(env, id, viewer) {
  const page = await env.ASSET_STORE.list({ prefix: FANS + id + "/", limit: 1000 });
  return {
    followers: page.objects.length,
    followed: !!viewer && !!(await env.ASSET_STORE.head(FANS + id + "/" + viewer.id)),
  };
}

async function follow(env, me, body) {
  const target = await userNamed(env, String(body.name || ""));
  if (!target || target.banned) return json({ error: "Not found" }, 404);
  if (target.id === me.id) return json({ error: "That's you." }, 400);
  const on = body.on === true;
  let full = false;
  await change(env, FOLLOWS + me.id + ".json", { list: [] }, (data) => {
    const rest = data.list.filter((id) => id !== target.id);
    full = on && rest.length >= FOLLOWS_EACH;
    if (full || (!on && rest.length === data.list.length)) return false;
    data.list = on ? [target.id, ...rest] : rest;
  });
  if (full) return json({ error: "You follow " + FOLLOWS_EACH + " people already." }, 400);
  const key = FANS + target.id + "/" + me.id;
  if (on) await mark(env, key);
  else await env.ASSET_STORE.delete(key);
  return json({ ok: true, on });
}

/* ---- Showing posts ---- */

// Everything a page of posts needs, each thing read once
async function reader(env, request, me, admin) {
  const url = request.url;
  const [rows, profiles, events] = await Promise.all([
    liveRows(env, url),
    loadProfiles(env).catch(() => ({})),
    describeEvents(env).catch(() => ({ published: [] })),
  ]);
  const people = new Map();
  const person = (id) => {
    if (!people.has(id)) people.set(id, loadUser(env, id));
    return people.get(id);
  };
  const who = (user) => ({
    name: user.name,
    display: shownName(user),
    icon: picUrl(user, "icon"),
    kind: kindOf(user.kind),
  });

  // null when it can't be shown: deleted, or by someone who was banned
  async function show(post) {
    const user = post && (await person(post.by));
    if (!user || user.banned) return null;
    const to = post.to && (await person(post.to.by));
    const above = to && !post.to.num && (await loadPost(env, post.to.id));
    const toNum = to && (above ? await numOf(env, above) : post.to.num);
    const row = post.artist && rows.get(post.artist);
    const profile = (row && profiles[post.artist]) || {};
    return {
      id: post.id,
      num: await numOf(env, post),
      at: timeOf(post.id),
      text: post.text,
      tags: await tagsOf(post, person),
      by: who(user),
      to: to ? { id: post.to.id, num: toNum, name: to.name } : undefined,
      artist: row
        ? {
            name: row[0],
            pic: profile.pic || profile.img || "",
            genres: String(row[1] || "")
              .split(",")
              .map((genre) => genre.trim())
              .filter(Boolean),
          }
        : undefined,
      song:
        (post.song && pinned({ pin: { artist: post.artist, song: post.song } }, rows, profiles)) ||
        undefined,
      event:
        post.event && events.published.some((event) => event.num === post.event)
          ? post.event
          : undefined,
      link: post.link,
      likes: post.likes.length,
      reposts: Object.keys(post.reposts).length,
      replies: post.replies,
      liked: !!me && post.likes.includes(me.id),
      reposted: !!me && me.id in post.reposts,
      mine: !!me && post.by === me.id,
      del: (!!me && post.by === me.id) || admin,
    };
  }
  return { show, person, who };
}

/* ---- @names ---- */

const TAGS = 10; // people in one post

// { "<name as written, lower case>": <account> } for the names that exist
async function findTags(env, text) {
  const names = [...text.matchAll(/(?<![\w@./])@([a-z0-9_]{3,20})\b/gi)].map((m) => lower(m[1]));
  const found = {};
  await Promise.all(
    [...new Set(names)].slice(0, TAGS).map(async (name) => {
      const user = await userNamed(env, name);
      if (user && !user.banned) found[name] = user.id;
    })
  );
  return found;
}

// the same with what they are called now
async function tagsOf(post, person) {
  const now = {};
  for (const [name, id] of Object.entries(post.tags || {})) {
    const user = await person(id);
    if (user && !user.banned) now[name] = user.name;
  }
  return now;
}

/* For the list under the text: who you follow first, then everyone whose name starts like that */
async function people(env, me, body) {
  const typed = lower(body.name || "");
  if (!/^[a-z0-9_]{0,20}$/.test(typed)) return json({ people: [] });
  const ids = (await followsOf(env, me.id)).slice(0, 100);
  if (typed) ids.push(...(await namesLike(env, typed, 20)));
  const users = await Promise.all([...new Set(ids)].map((id) => loadUser(env, id)));
  return json({
    people: users
      .filter((user) => user && !user.banned && user.id !== me.id)
      .filter((user) => [user.name, shownName(user)].some((s) => lower(s).startsWith(typed)))
      .slice(0, 6)
      .map((user) => ({ name: user.name, display: shownName(user), icon: picUrl(user, "icon") })),
  });
}

const mineOf = (me) =>
  me ? { name: me.name, display: shownName(me), icon: picUrl(me, "icon") } : null;

async function timeline(env, request, url, me, admin) {
  const view = url.searchParams.get("view") || "all";
  const before = url.searchParams.get("before") || "";
  let prefix = ALL;
  let wanted = null; // the accounts to show, null for all

  if (view === "following") {
    if (!me) return json({ error: "Please log in." }, 401);
    wanted = new Set([me.id, ...(await followsOf(env, me.id))]);
  } else if (view === "user") {
    const user = await userNamed(env, url.searchParams.get("name") || "");
    if (!user || user.banned) return json({ error: "Not found" }, 404);
    prefix = BY + user.id + "/";
  }

  const read = await reader(env, request, me, admin);
  const posts = [];
  const seen = new Set();
  let after = ID.test(before) ? prefix + before : undefined;
  let more = true;
  // people who follow few others need a longer look, but not an endless one
  for (let looks = 0; more && posts.length < PAGE && looks < 5; looks++) {
    const page = await env.ASSET_STORE.list({
      prefix,
      startAfter: after,
      limit: wanted ? 1000 : PAGE + 5,
      include: ["customMetadata"],
    });
    more = page.truncated;
    const lines = page.objects
      .map((obj) => ({ id: obj.key.slice(prefix.length), ...(obj.customMetadata || {}) }))
      .filter((line) => !line.r && (!wanted || wanted.has(line.b)));
    if (page.objects.length) after = page.objects[page.objects.length - 1].key;

    const now = lines.slice(0, PAGE - posts.length);
    const shown = await Promise.all(
      now.map(async (line) => {
        const post = await read.show(await loadPost(env, line.p || line.id));
        if (!post || !line.p) return post;
        const by = await read.person(line.b);
        return by && !by.banned
          ? { ...post, again: { name: by.name, display: shownName(by) } }
          : null;
      })
    );
    for (const post of shown) {
      if (!post || seen.has(post.id)) continue;
      seen.add(post.id);
      posts.push(post);
    }
    if (now.length < lines.length) {
      after = prefix + now[now.length - 1].id;
      more = true;
    }
  }
  return json({ posts, next: more && after ? after.slice(prefix.length) : "", me: mineOf(me) });
}

async function thread(env, request, ref, me, admin) {
  const id = await idOf(env, ref);
  const read = await reader(env, request, me, admin);
  const post = await loadPost(env, id);
  const shown = await read.show(post);
  if (!shown) return json({ error: "Not found" }, 404);

  const above = [];
  for (let up = post.to && post.to.id, steps = 0; up && steps < 10; steps++) {
    const one = await loadPost(env, up);
    const line = await read.show(one);
    if (line) above.unshift(line);
    up = one && one.to && one.to.id;
  }

  const root = post.root || post.id;
  const page = await env.ASSET_STORE.list({
    prefix: THREADS + root + "/",
    limit: post.root ? 1000 : REPLIES,
  });
  const ids = page.objects.map((obj) => obj.key.slice(-13));
  const all = (await Promise.all(ids.slice(0, 400).map((one) => loadPost(env, one)))).filter(
    Boolean
  );
  // what was said to this post, and to those
  const under = new Set([id]);
  const replies = all.filter((one) => one.to && under.has(one.to.id) && under.add(one.id));
  return json({
    post: shown,
    above,
    replies: (await Promise.all(replies.slice(0, REPLIES).map(read.show))).filter(Boolean),
    me: mineOf(me),
  });
}

/* A post for link previews: { name, username, text }, or null */
export async function postPreview(env, num) {
  const post = !(await isOff(env)) && (await loadPost(env, await idOf(env, num)));
  const user = post && (await loadUser(env, post.by));
  return user && !user.banned
    ? { user, title: shownName(user) + " (@" + user.name + ")", text: post.text }
    : null;
}

/* ---- Link previews ---- */

const HTML_MAX = 400000;

function webAddress(raw) {
  try {
    const url = new URL(String(raw || "").trim());
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    // names only: no numbers, no local machines
    if (!/\.[a-z][a-z0-9-]+$/i.test(url.hostname) || url.port) return null;
    return url.href.length <= 1000 ? url : null;
  } catch (_) {
    return null;
  }
}

const tidy = (text, most) => {
  const plain = String(text || "")
    .replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (all, code) => {
      const names = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
      if (code[0] !== "#") return names[code.toLowerCase()];
      const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : "";
    })
    .replace(/[\p{C}\s]+/gu, " ")
    .trim();
  const letters = [...plain];
  return letters.length > most
    ? letters
        .slice(0, most - 1)
        .join("")
        .trim() + "\u2026"
    : plain;
};

// { url, site, title, text }: only words, no picture. Null for a page that says nothing.
async function readLink(raw) {
  const url = webAddress(raw);
  if (!url) return null;
  const link = { url: url.href, site: url.hostname.replace(/^www\./, ""), title: "", text: "" };
  try {
    const res = await fetch(url.href, {
      signal: AbortSignal.timeout(5000),
      headers: {
        accept: "text/html",
        "user-agent": "Mozilla/5.0 (compatible; FurrestBot/1.0; +https://furrest.net)",
      },
    });
    if (res.ok && /text\/html/i.test(res.headers.get("content-type") || "") && res.body) {
      const tags = {};
      let title = "";
      let size = 0;
      const stream = res.body.pipeThrough(
        new TransformStream({
          transform(chunk, out) {
            size += chunk.byteLength;
            if (size <= HTML_MAX) out.enqueue(chunk);
            else out.terminate();
          },
        })
      );
      await new HTMLRewriter()
        .on("meta", {
          element(el) {
            const name = lower(el.getAttribute("property") || el.getAttribute("name") || "");
            if (/^(og:title|og:description|description|twitter:title)$/.test(name) && !tags[name])
              tags[name] = el.getAttribute("content") || "";
          },
        })
        .on("head > title", {
          text(part) {
            title += part.text;
          },
        })
        .transform(new Response(stream, { headers: { "content-type": "text/html" } }))
        .arrayBuffer();
      link.title = tidy(tags["og:title"] || tags["twitter:title"] || title, 120);
      link.text = tidy(tags["og:description"] || tags.description, 200);
    } else if (res.body) await res.body.cancel();
  } catch (_) {}
  return link.title ? link : null; // the address alone is in the text already
}

/* ---- Posting ---- */

function cleanText(raw) {
  return String(raw || "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\n\P{C}]|[\u115F\u1160\u3164\uFFA0\u2800]/gu, (c) => (c === "\u200D" ? c : ""))
    .replace(/\p{M}{4,}/gu, "") // stacks of accents that spill over the page
    .replace(/[^\S\n]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function post(env, request, me, body, admin) {
  const text = cleanText(body.text);
  if ([...text].length > LETTERS)
    return json({ error: "Use " + LETTERS + " characters or fewer." }, 400);

  const id = newId();
  const made = { id, by: me.id, text, likes: [], reposts: {}, replies: 0 };
  if (body.artist) {
    const key = lower(String(body.artist).trim());
    if (!(await liveRows(env, request.url)).has(key))
      return json({ error: "That artist isn't in the index." }, 404);
    made.artist = key;
    if (body.song) {
      const songs = ((await loadProfiles(env))[key] || {}).songs || [];
      if (!songs.some((song) => songKey(song) === body.song))
        return json({ error: "That song isn't in the index." }, 404);
      made.song = body.song;
    }
  }
  if (body.event) {
    const events = (await describeEvents(env)).published;
    if (!events.some((event) => event.num === body.event))
      return json({ error: "That event is gone." }, 404);
    made.event = body.event;
  }
  if (!text && !made.artist && !made.event) return json({ error: "Write something first." }, 400);

  made.tags = await findTags(env, text);

  let parent = null;
  if (body.to) {
    parent = await loadPost(env, String(body.to));
    if (!parent) return json({ error: "That post is gone." }, 404);
    made.to = { id: parent.id, by: parent.by, num: await numOf(env, parent) };
    made.root = parent.root || parent.id;
  }

  if (!admin) {
    const tries = await take(env, request, "feed", { max: 30, minutes: 60 });
    if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  }
  // read here again: what the browser says about a page can't be trusted
  if (body.link && !made.song) {
    const link = await readLink(body.link);
    if (link && text.includes(String(body.link).trim())) made.link = link;
  }

  made.num = await newNum(env, id);
  await write(env, postKey(id), made);
  await mark(env, BY + me.id + "/" + id, { b: me.id, ...(parent ? { r: "1" } : {}) });
  if (parent) {
    await mark(env, threadKey(made.root, id));
    const more = (one) => void one.replies++;
    await changePost(env, parent.id, more).catch(() => {});
    if (made.root !== parent.id) await changePost(env, made.root, more).catch(() => {});
  } else await mark(env, ALL + id, { b: me.id });

  const read = await reader(env, request, me, admin);
  return json({ post: await read.show(made) });
}

async function like(env, me, body) {
  const on = body.on === true;
  let count = 0;
  const done = await changePost(env, String(body.id || ""), (one) => {
    const rest = one.likes.filter((id) => id !== me.id);
    if (on) rest.push(me.id);
    count = rest.length;
    one.likes = rest;
  });
  return done ? json({ ok: true, on, count }) : json({ error: "That post is gone." }, 404);
}

async function repost(env, me, body) {
  const on = body.on === true;
  const id = String(body.id || "");
  const line = newId();
  let old = "";
  let count = 0;
  const done = await changePost(env, id, (one) => {
    old = one.reposts[me.id] || "";
    if (on) one.reposts[me.id] = old || line;
    else delete one.reposts[me.id];
    count = Object.keys(one.reposts).length;
  });
  if (!done) return json({ error: "That post is gone." }, 404);
  const about = { b: me.id, p: id };
  if (on && !old) {
    await mark(env, ALL + line, about);
    await mark(env, BY + me.id + "/" + line, about);
  }
  if (!on && old) await env.ASSET_STORE.delete([ALL + old, BY + me.id + "/" + old]);
  return json({ ok: true, on, count });
}

const linesOf = (one) => [
  postKey(one.id),
  ...(one.num ? [NUMS + one.num + ".json"] : []),
  ALL + one.id,
  BY + one.by + "/" + one.id,
  ...(one.root ? [threadKey(one.root, one.id)] : []),
  ...Object.entries(one.reposts).flatMap(([who, line]) => [ALL + line, BY + who + "/" + line]),
];

// a post, and with it everything that was said under it
async function dropPost(env, one) {
  const gone = [one];
  if (!one.root || one.replies) {
    const root = one.root || one.id;
    let cursor;
    const under = new Set([one.id]);
    do {
      const page = await env.ASSET_STORE.list({ prefix: THREADS + root + "/", cursor });
      for (const obj of page.objects) {
        const reply = await loadPost(env, obj.key.slice(-13));
        if (!reply || !reply.to || !under.has(reply.to.id)) continue;
        under.add(reply.id);
        gone.push(reply);
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
  await removeAll(env, gone.flatMap(linesOf));

  const fewer = (one, by) => void (one.replies = Math.max(0, one.replies - by));
  if (one.to) await changePost(env, one.to.id, (up) => fewer(up, 1)).catch(() => {});
  if (one.root && one.root !== one.to.id)
    await changePost(env, one.root, (up) => fewer(up, gone.length)).catch(() => {});
  const ids = gone.map((post) => post.id);
  await change(env, REPORTS, {}, (reports) => {
    if (!ids.some((id) => reports[id])) return false;
    for (const id of ids) delete reports[id];
  }).catch(() => {});
}

/* When an account is deleted: their posts, reposts and follows go too */
export async function forgetPosts(env, user) {
  let cursor;
  do {
    const page = await env.ASSET_STORE.list({
      prefix: BY + user.id + "/",
      cursor,
      include: ["customMetadata"],
    });
    for (const obj of page.objects) {
      const line = obj.customMetadata || {};
      const id = obj.key.slice(-13);
      if (line.p) {
        await changePost(env, line.p, (one) => void delete one.reposts[user.id]).catch(() => {});
        await env.ASSET_STORE.delete([ALL + id, obj.key]);
      } else {
        const one = await loadPost(env, id);
        if (one) await dropPost(env, one);
        else await env.ASSET_STORE.delete(obj.key);
      }
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  const follows = await followsOf(env, user.id);
  const fans = await env.ASSET_STORE.list({ prefix: FANS + user.id + "/" });
  await removeAll(env, [
    FOLLOWS + user.id + ".json",
    ...follows.map((id) => FANS + id + "/" + user.id),
    ...fans.objects.map((obj) => obj.key),
  ]);
}

/* ---- The site's side ---- */

const LIMITS = {
  like: 600,
  repost: 100,
  follow: 200,
  delete: 200,
  report: 30,
  preview: 60,
  people: 600,
};

export async function onFeed(request, env, isAdmin) {
  const url = new URL(request.url);
  const action = url.pathname.slice("/api/feed".length).replace(/^\/|\/$/g, "");
  if (!env.ASSET_STORE || !env.ADMIN_PASSWORD) return json({ error: "Not found" }, 404);
  const [me, admin, off] = await Promise.all([
    accountOf(request, env, isAdmin),
    isAdmin(),
    isOff(env),
  ]);
  if (off)
    return json({ off: true, error: "The feed is closed right now." }, off && action ? 403 : 200);

  if (request.method === "GET" && !action) {
    const id = url.searchParams.get("post");
    return id === null
      ? timeline(env, request, url, me, admin)
      : thread(env, request, id, me, admin);
  }
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!sameSite(request, env) || request.headers.get("x-account") !== "1")
    return json({ error: "Not allowed." }, 403);
  if (!me) return json({ error: "Please log in." }, 401);
  const raw = await request.text().catch(() => "");
  let body = null;
  try {
    body = raw.length < 10000 ? JSON.parse(raw) : null;
  } catch (_) {}
  if (!body || typeof body !== "object") return json({ error: "Bad request." }, 400);

  if (action === "post") return post(env, request, me, body, admin);
  if (!Object.hasOwn(LIMITS, action)) return json({ error: "Not found" }, 404);
  const tries = await take(env, request, "feed-" + action, { max: LIMITS[action], minutes: 60 });
  if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);

  if (action === "like") return like(env, me, body);
  if (action === "repost") return repost(env, me, body);
  if (action === "follow") return follow(env, me, body);
  if (action === "people") return people(env, me, body);
  if (action === "preview") return json({ link: await readLink(body.url) });

  const one = await loadPost(env, String(body.id || ""));
  if (!one) return json({ error: "That post is gone." }, 404);
  if (action === "delete") {
    if (one.by !== me.id && !admin) return json({ error: "Not allowed." }, 403);
    await dropPost(env, one);
    return json({ ok: true });
  }
  await change(env, REPORTS, {}, (reports) => {
    const had = reports[one.id] || (reports[one.id] = { at: Date.now(), by: [] });
    if (had.by.includes(me.id)) return false;
    had.by.push(me.id);
  });
  return json({ ok: true });
}

/* ---- The Feed tab ---- */

async function describe(env, request) {
  const read = await reader(env, request, null, true);
  const full = async (id, extra) => {
    const one = await loadPost(env, id);
    const shown = await read.show(one);
    return shown && { ...shown, account: one.by, ...extra };
  };
  const [reports, off, page] = await Promise.all([
    readJson(env, REPORTS),
    isOff(env, true),
    env.ASSET_STORE.list({ prefix: ALL, limit: 60, include: ["customMetadata"] }),
  ]);
  const waiting = Object.entries((reports && reports.data) || {})
    .filter(([, report]) => !report.kept)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, 100);
  return {
    off,
    reports: (
      await Promise.all(waiting.map(([id, report]) => full(id, { reported: report.by.length })))
    ).filter(Boolean),
    posts: (
      await Promise.all(
        page.objects
          .filter((obj) => !(obj.customMetadata || {}).p)
          .map((obj) => full(obj.key.slice(-13)))
      )
    ).filter(Boolean),
  };
}

/* Everything under /api/admin/feed. admin.js has checked the login. */
export async function adminFeed(route, request, env) {
  if (route === "feed" && request.method === "GET") return json(await describe(env, request));
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: "Bad request" }, 400);

  if (route === "feed/open") await write(env, SETTINGS, { off: body.open !== true });
  else if (route === "feed/delete") {
    const one = await loadPost(env, String(body.id || ""));
    if (one) await dropPost(env, one);
  } else if (route === "feed/keep") {
    await change(env, REPORTS, {}, (reports) =>
      reports[body.id] ? void (reports[body.id].kept = true) : false
    );
  } else return json({ error: "Not found" }, 404);
  return json(await describe(env, request));
}
