// The Feed: short posts by people with an account. Anyone can read it.
//   GET  /api/feed?view=all|following&before=<cursor>   a page of posts, newest first
//   GET  /api/feed?view=user&name=<username>&before=    what one person posted, or with
//                                view=replies only what they answered, view=media and
//                                view=audio only what has pictures or a video, or a sound
//   GET  /api/feed?view=kinds&name=<username>           { media, audio }: whether there is any
//   GET  /api/feed?post=<number or id>                  one post with what is above and below it
//   GET  /api/feed/card?name=<username>                 the little card over a picture
//   GET  /api/feed/fans?name=&list=followers|following&before=  the people behind the two numbers
//   GET  /api/feed/search?q=&in=posts|people&before=  see search.js
//   GET  /api/feed/reports              reported posts that wait for an admin (admin only)
//   GET  /api/feed/pic?id=  a picture from a post       GET /api/feed/sound?id=  see sounds.js
//   POST /api/feed/video, GET /api/feed/video/<id>      see videos.js
//   GET  /api/feed/gifs?q=&page=    GIFs to pick from, see gifs.js
//   POST /api/feed/post     { text, to?, artist?, song?, event?, link?, quote?, artists?, poll?, gif? },
//                           "warn": true or what is in the pictures, they are covered then;
//                           or a form with that as "data" and up to ten pictures as "pics",
//                           one audio file as "sound"; "video": { id, w, h, s } with its
//                           first picture as "poster"
//                           "people": usernames, who is in the pictures or video, see media-tags.js
//   POST /api/feed/vote     { id, answer }, see polls.js
//   GET  /api/feed/activity?post=<number>&list=quotes|reposts   who shared a post
//   POST /api/feed/like     { id, on }      POST /api/feed/repost { id, on }
//   POST /api/feed/follow   { name, on }    POST /api/feed/delete { id }
//   POST /api/feed/pin      { id, on }      POST /api/feed/warn   { id, on, text? }
//   POST /api/feed/edit     { id, text, artists?, link? }  link: when another page is linked now
//   POST /api/feed/save     { id, on }   a bookmark, only for who made it (view=saved shows them)
//   GET, POST /api/feed/push   notifications while the site is closed, see push.js
//   POST /api/feed/top      { id, on }  on top of everyone's Feed until they saw it (admin only)
//   POST /api/feed/keep     { id }   the reports are dealt with, it is shown again (admin only)
//   POST /api/feed/report   { id, kind?, text? }  kind: one of REASONS, text: for "Other"
//                                            POST /api/feed/preview { url }   a page, or a post here
//   POST /api/feed/people   { name }        who a name that is being typed after @ could be
//
// In R2, all under accounts/feed/ (left out of the Files tab):
//   posts/<id>.json              the post itself, with who liked and reposted it
//   nums/<number>.json           { p: <id> }, for the address /profile/<name>/status/<number>
//   all/<id>                     one empty file for each line of the Feed: a post or a repost,
//                                with what is in it: "m" an artist or song, "e" an event
//   by/<account>/<id>            the same for one person, their replies too; "k" says what is in it:
//                                "m" pictures or a video, "a" a sound ("" in older ones: not known)
//   saved/<account>.json         { list: [posts] }, their bookmarks
//   threads/<first post>/<...>   the replies under a post, oldest first
//   quotes/<post>/<id>           the posts that quote it
//   follows/<account>.json       who they follow
//   fans/<account>/<account>     who follows them
//   pics/<id>                    the pictures in posts; metadata: { b: <account> }
//   pins/<account>.json          { p: <id> }, the post on top of their profile
//   top.json                     { p: <id>, at }, the post on top of everyone's Feed
//   reports.json                 { "<post>": { at, by: [accounts], kept,
//                                               why: { "<account>": { k: kind, t: text } } } }
//                                enough of them hide a post ("held" in it) until an admin looked
//   settings.json                { off, media, hide }, see limits.js
//   notes/, seen/                notifications, see notices.js
//   blocks/                      who blocks and mutes whom, see blocks.js
//   search/                      the words of all posts, see search.js
//   polls/, voted/               votes, see polls.js
// An id starts with the time counted backwards, so a plain listing is newest first.
import {
  accountOf,
  change,
  json,
  kindOf,
  loadUser,
  loginKey,
  namesLike,
  borderOf,
  picUrl,
  pinned,
  readJson,
  sectionsOf,
  checked,
  isStaff,
  musician,
  shownName,
  staff,
  titleOf,
  UNASKED,
  userNamed,
  write,
} from "./accounts.js";
import { ARTISTS, artistsIn, findArtists, heardBy } from "./artist-tags.js";
import { liveRows } from "./artists.js";
import { forgetBlocks, listHidden, setHidden, sidesOf } from "./blocks.js";
import { describeEvents } from "./events.js";
import { withHttps } from "./addresses.js";
import { sameSite } from "./forms.js";
import { clipOf, serveClip } from "./clips.js";
import { checkGif, findGifs, moves } from "./gifs.js";
import { take, waitText } from "./guard.js";
import { logChange, whoFrom } from "./history.js";
import {
  changeMedia,
  describeMedia,
  feedSettings,
  goodHide,
  HIDE_MOST,
  limitsFor,
  notAllowed,
  PICS_EACH,
  readChange,
  SETTINGS,
  sizeText,
  tooLarge,
  TYPES,
} from "./limits.js";
import { nameSong, withSong } from "./link-songs.js";
import { taggedIn, tagPeople } from "./media-tags.js";
import {
  forgetNotes,
  listNotes,
  markSeen,
  noteFor,
  noteKeys,
  notesFor,
  notify,
  takeBack,
  unread,
} from "./notices.js";
import { forgetVotes, pollKeys, pollOf, readPoll, startPoll, vote } from "./polls.js";
import { pushKey, setDevice } from "./push.js";
import { loadProfiles, songKey } from "./profiles.js";
import { imageSize, isLight, sanitizeImage } from "./sanitize.js";
import { slugOf } from "./slug.js";
import { addToSearch, dropFromSearch, search } from "./search.js";
import { serveThumb, videoAt } from "./link-videos.js";
import { readSound, saveSound, serveSound, soundKey, soundOf } from "./sounds.js";
import { dropVideo, readVideo, serveVideo, takeVideo, videoAddress, videoKey } from "./videos.js";

const FEED = "accounts/feed/"; // under ACCOUNTS, which isn't ready yet when this file loads
const POSTS = FEED + "posts/";
const NUMS = FEED + "nums/";
const ALL = FEED + "all/";
const BY = FEED + "by/";
const THREADS = FEED + "threads/";
const FOLLOWS = FEED + "follows/";
const FANS = FEED + "fans/";
const PICS = FEED + "pics/";
const PINS = FEED + "pins/";
const SAVED = FEED + "saved/";
const REPORTS = FEED + "reports.json";

const LETTERS = 700;
const PAGE = 20;
const REPLIES = 100; // shown under one post
const FOLLOWS_EACH = 1000;
const SAVED_EACH = 2000;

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
const QUOTES = FEED + "quotes/";
const quoteKey = (of, id) => QUOTES + of + "/" + id;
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

/* ---- Addresses: /profile/<name>/status/<8 to 12 random digits> ---- */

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

/* Where /feed/<id> and /profile/status/<number>, the addresses posts had before, lead now, or "" */
export async function newAddress(env, ref) {
  const post = await loadPost(env, await idOf(env, ref));
  const user = post && (await loadUser(env, post.by));
  if (!user || user.banned) return "";
  return "/profile/" + user.name + "/status/" + (await numOf(env, post));
}

/* ---- On or off ---- */

const isOff = async (env, fresh) => (await feedSettings(env, fresh)).off;

/* ---- Following ---- */

const followsOf = async (env, id) =>
  ((await readJson(env, FOLLOWS + id + ".json")) || { data: { list: [] } }).data.list;

/* For a profile: how many follow it, and whether the visitor does */
export async function fansOf(env, id, viewer) {
  const count = async () => {
    let all = 0;
    let cursor;
    do {
      const page = await env.ASSET_STORE.list({ prefix: FANS + id + "/", cursor });
      all += page.objects.length;
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return all;
  };
  const [followers, follows] = await Promise.all([count(), followsOf(env, id)]);
  return {
    followers,
    following: follows.length,
    followed: !!viewer && !!(await env.ASSET_STORE.head(FANS + id + "/" + viewer.id)),
  };
}

async function follow(env, me, body) {
  const target = await userNamed(env, String(body.name || ""));
  if (!target || target.banned) return json({ error: "Not found" }, 404);
  if (target.id === me.id) return json({ error: "That's you." }, 400);
  const on = body.on === true;
  if (on && (await sidesOf(env, me)).blocked.has(target.id)) return notAvailable();
  let full = false;
  let note = "";
  await change(env, FOLLOWS + me.id + ".json", { list: [] }, (data) => {
    const rest = data.list.filter((id) => id !== target.id);
    full = on && rest.length >= FOLLOWS_EACH;
    if (full || (!on && rest.length === data.list.length)) return false;
    const had = rest.length < data.list.length;
    note = had === on ? "" : noteFor(data, target.id, me.id, target.id, on);
    data.list = on ? [target.id, ...rest] : rest;
  });
  if (full) return json({ error: "You follow " + FOLLOWS_EACH + " people already." }, 400);
  const key = FANS + target.id + "/" + me.id;
  if (on) await mark(env, key);
  else await env.ASSET_STORE.delete(key);
  // blocked while this was on its way
  if (on && (await sidesOf(env, me)).blocked.has(target.id)) {
    await endFollow(env, me.id, target.id);
    return notAvailable();
  }
  if (on) await notify(env, note, { k: "follow", f: me.id });
  else await takeBack(env, note);
  return json({ ok: true, on });
}

const notAvailable = () => json({ error: "Not available." }, 403);

async function endFollow(env, from, to) {
  let note = "";
  await change(env, FOLLOWS + from + ".json", { list: [] }, (data) => {
    if (!data.list.includes(to)) return false;
    data.list = data.list.filter((id) => id !== to);
    note = noteFor(data, to, from, to, false);
  });
  await env.ASSET_STORE.delete(FANS + to + "/" + from);
  await takeBack(env, note);
}
const endFollows = (env) => (a, b) => Promise.all([endFollow(env, a, b), endFollow(env, b, a)]);

/* ---- Showing posts ---- */

const artistCard = (row, profile) => ({
  name: row[0],
  pic: profile.pic || profile.img || "",
  genres: String(row[1] || "")
    .split(",")
    .map((genre) => genre.trim())
    .filter(Boolean),
});

// Everything a page of posts needs, each thing read once
// hidden after reports, which never counts for staff
const isHeld = (post, user) => !!post.held && !staff(user);

async function reader(env, request, me, admin) {
  const url = request.url;
  const [rows, profiles, events, sides] = await Promise.all([
    liveRows(env, url),
    loadProfiles(env).catch(() => ({})),
    describeEvents(env).catch(() => ({ published: [] })),
    sidesOf(env, me),
  ]);
  const people = new Map();
  const person = (id) => {
    if (!people.has(id)) people.set(id, loadUser(env, id));
    return people.get(id);
  };
  const who = (user) => ({
    name: user.name,
    display: shownName(user),
    verified: checked(user),
    staff: isStaff(user),
    artist: musician(user),
    icon: picUrl(user, "icon"),
    ring: borderOf(user),
    kind: kindOf(user.kind),
  });

  let follows = null;
  const follow = async (id) => {
    if (!me || id === me.id) return undefined;
    follows = follows || followsOf(env, me.id).then((list) => new Set(list));
    return (await follows).has(id) || undefined;
  };
  let mine = null; // the post the visitor has pinned
  const isPinned = async (post) => {
    if (!me || post.by !== me.id) return undefined;
    mine = mine || pinOf(env, me.id);
    return (await mine) === post.id || undefined;
  };

  let kept = null; // the visitor's bookmarks
  const isSaved = async (post) => {
    if (!me) return undefined;
    kept = kept || savedOf(env, me.id).then((list) => new Set(list));
    return (await kept).has(post.id) || undefined;
  };

  const isMine = (post) => !!me && post.by === me.id;

  // the post in the frame of one that quotes it
  async function brief(id) {
    const post = await loadPost(env, id);
    const user = post && (await person(post.by));
    if (!user || user.banned || (isHeld(post, user) && !isMine(post))) return { gone: true };
    if (sides.blocked.has(post.by)) return { gone: true, hidden: true };
    const row = post.artist && rows.get(post.artist);
    const song =
      post.song && pinned({ pin: { artist: post.artist, song: post.song } }, rows, profiles);
    const event = post.event && events.published.find((one) => one.num === post.event);
    return {
      id: post.id,
      num: await numOf(env, post),
      at: timeOf(post.id),
      text: post.text,
      by: who(user),
      has: song
        ? song.name + " \u00b7 " + song.artist
        : row
          ? row[0]
          : event
            ? event.title
            : post.poll
              ? "Poll"
              : post.sound
                ? post.sound.name
                : post.video
                  ? "Video"
                  : post.warn || "",
      pic: post.warn
        ? undefined
        : post.gif
          ? post.gif.still
          : post.pics && post.pics.length
            ? picOf(post.pics[0]).src
            : (post.video && videoOf(post.video).pic) || undefined,
      moves: !post.gif && !!post.pics && post.pics.length > 0 && !!post.pics[0].a,
    };
  }

  // only the admin sees which one it is
  const first = admin ? await topOf(env) : null;

  // null when it can't be shown: deleted, by someone who was banned, blocked, or hidden after
  // reports. Hidden ones are there for who wrote them, and for the admin who opens one
  async function show(post) {
    const user = post && post.held && !isMine(post) && (await person(post.by));
    return user && isHeld(post, user) ? null : open(post);
  }
  async function open(post) {
    if (post && sides.blocked.has(post.by)) return null;
    const user = post && (await person(post.by));
    if (!user || user.banned) return null;
    const answered = post.to && (await person(post.to.by));
    const to = answered && !answered.banned && !sides.blocked.has(answered.id) && answered;
    const above = to && !post.to.num && (await loadPost(env, post.to.id));
    const toNum = to && (above ? await numOf(env, above) : post.to.num);
    const row = post.artist && rows.get(post.artist);
    const profile = (row && profiles[post.artist]) || {};
    return {
      id: post.id,
      num: await numOf(env, post),
      at: timeOf(post.id),
      text: post.text,
      tags: await tagsOf(post, person, sides.blocked),
      artists: artistsIn(post, rows, cleanText),
      by: who(user),
      to: to ? { id: post.to.id, num: toNum, name: to.name } : undefined,
      artist: row ? artistCard(row, profile) : undefined,
      song:
        (post.song && pinned({ pin: { artist: post.artist, song: post.song } }, rows, profiles)) ||
        undefined,
      event:
        post.event && events.published.some((event) => event.num === post.event)
          ? post.event
          : undefined,
      link: withSong(post.link, rows),
      poll: await pollOf(env, post, me),
      quote: post.quote ? await brief(post.quote.id) : undefined,
      quotes: post.quotes || 0,
      pics: post.pics && post.pics.map(picOf),
      sound: soundOf(post.sound),
      video: videoOf(post.video),
      people: await taggedIn(post, me, sides.blocked, { person, who, follow }),
      gif: post.gif,
      warn: post.warn,
      edited: post.edited,
      pinned: await isPinned(post),
      saved: await isSaved(post),
      first: admin ? first.p === post.id : undefined,
      followed: await follow(post.by),
      likes: post.likes.length,
      reposts: Object.keys(post.reposts).length,
      replies: post.replies,
      liked: !!me && post.likes.includes(me.id),
      reposted: !!me && me.id in post.reposts,
      mine: !!me && post.by === me.id,
      held: isHeld(post, user) || undefined,
      muted: sides.mute.has(post.by) || undefined,
      del: (!!me && post.by === me.id) || admin,
    };
  }
  return { show, open: admin ? open : show, person, who, brief, sides };
}

/* ---- The card over a picture ---- */

async function card(request, env, url, me) {
  if (!me) {
    // not counted with the profiles: these are opened by pointing at a picture
    const tries = await take(env, request, "feed-card", { max: 300, minutes: 60 });
    if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  }
  const user = await userNamed(env, url.searchParams.get("name") || "");
  if (!user || user.banned) return json({ error: "Not found" }, 404);
  if ((await sidesOf(env, me)).blocked.has(user.id)) return json({ error: "Not found" }, 404);
  const fans = await fansOf(env, user.id, me);
  return json({
    name: user.name,
    display: shownName(user),
    verified: checked(user),
    staff: isStaff(user),
    artist: musician(user),
    icon: picUrl(user, "icon"),
    banner: picUrl(user, "banner"),
    ring: borderOf(user),
    kind: kindOf(user.kind),
    pronouns: user.pronouns || "",
    bio: user.bio || "",
    mine: !!me && me.id === user.id,
    ...fans,
  });
}

const PEOPLE = 30; // on one page of the list

async function listPeople(request, env, url, me) {
  if (!me) {
    const tries = await take(env, request, "feed-card", { max: 300, minutes: 60 });
    if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  }
  const user = await userNamed(env, url.searchParams.get("name") || "");
  if (!user || user.banned) return json({ error: "Not found" }, 404);
  const { blocked } = await sidesOf(env, me);
  if (blocked.has(user.id)) return notAvailable();
  const before = url.searchParams.get("before") || "";
  let ids;
  let next = "";
  if (url.searchParams.get("list") === "following") {
    const all = await followsOf(env, user.id);
    // counted from the end, so unfollowing some of them on the way skips nobody
    const left = Math.floor(Number(before)) || all.length;
    const from = Math.max(0, all.length - left);
    ids = all.slice(from, from + PEOPLE);
    if (from + PEOPLE < all.length) next = String(all.length - from - PEOPLE);
  } else {
    const prefix = FANS + user.id + "/";
    const page = await env.ASSET_STORE.list({
      prefix,
      limit: PEOPLE,
      startAfter: /^[0-9a-f-]{36}$/.test(before) ? prefix + before : undefined,
    });
    ids = page.objects.map((obj) => obj.key.slice(prefix.length));
    if (page.truncated) next = ids[ids.length - 1];
  }
  const shown = ids.filter((id) => !blocked.has(id));
  return json({
    user: { name: user.name, display: shownName(user) },
    people: await peopleOf(env, shown, me),
    next,
  });
}

async function peopleOf(env, ids, me) {
  const mine = new Set(me ? await followsOf(env, me.id) : []);
  const users = await Promise.all(ids.map((id) => loadUser(env, id)));
  return users
    .filter((one) => one && !one.banned)
    .map((one) => ({
      name: one.name,
      display: shownName(one),
      verified: checked(one),
      staff: isStaff(one),
      artist: musician(one),
      bio: one.bio || "",
      icon: picUrl(one, "icon"),
      followed: mine.has(one.id),
      mine: !!me && me.id === one.id,
    }));
}

/* ---- Who shared a post ---- */

// quotes from before there was a list of them: looked for once, among what is newer
async function findQuotes(env, post) {
  const page = await env.ASSET_STORE.list({
    prefix: ALL,
    limit: 1000,
    include: ["customMetadata"],
  });
  const ids = page.objects
    .filter((obj) => !(obj.customMetadata || {}).p)
    .map((obj) => obj.key.slice(ALL.length))
    .filter((id) => id < post.id)
    .slice(-400);
  const all = await Promise.all(ids.map((id) => loadPost(env, id)));
  const found = all.filter((one) => one && one.quote && one.quote.id === post.id);
  await Promise.all(found.map((one) => mark(env, quoteKey(post.id, one.id))));
  await changePost(env, post.id, (one) => void (one.listed = true));
}

async function activity(env, request, url, me, admin) {
  if (!me) {
    const tries = await take(env, request, "feed-card", { max: 300, minutes: 60 });
    if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  }
  const read = await reader(env, request, me, admin);
  const post = await loadPost(env, await idOf(env, url.searchParams.get("post") || ""));
  if (post && read.sides.blocked.has(post.by)) return notAvailable();
  const by = post && (await loadUser(env, post.by));
  if (!by || by.banned || (isHeld(post, by) && !admin && !(me && me.id === post.by)))
    return json({ error: "Not found" }, 404);
  const before = url.searchParams.get("before") || "";

  if (url.searchParams.get("list") === "reposts") {
    // the lines count backwards, so the newest is first
    const all = Object.entries(post.reposts)
      .sort((a, b) => (a[1] < b[1] ? -1 : 1))
      .map(([id]) => id)
      .filter((id) => !read.sides.blocked.has(id));
    const from = Math.max(0, Math.floor(Number(before)) || 0);
    return json({
      people: await peopleOf(env, all.slice(from, from + PEOPLE), me),
      next: from + PEOPLE < all.length ? String(from + PEOPLE) : "",
    });
  }

  if (post.quotes && !post.listed) await findQuotes(env, post);
  const prefix = QUOTES + post.id + "/";
  const page = await env.ASSET_STORE.list({
    prefix,
    limit: PAGE,
    startAfter: ID.test(before) ? prefix + before : undefined,
  });
  const ids = page.objects.map((obj) => obj.key.slice(prefix.length));
  const posts = await Promise.all(
    ids.map(async (id) => {
      const one = await loadPost(env, id);
      return one && !read.sides.hidden.has(one.by) ? read.show(one) : null;
    })
  );
  return json({
    posts: posts.filter(Boolean),
    next: page.truncated ? ids[ids.length - 1] : "",
    me: await mineOf(me, env, admin),
  });
}

/* ---- Pinned posts ---- */

const pinOf = async (env, id) => {
  const at = await readJson(env, PINS + id + ".json");
  return at ? at.data.p : "";
};

async function pin(env, me, body, one) {
  if (one.by !== me.id) return json({ error: "Not allowed." }, 403);
  if (one.root) return json({ error: "Replies can't be pinned." }, 400);
  const on = body.on === true;
  if (on) await write(env, PINS + me.id + ".json", { p: one.id });
  else if ((await pinOf(env, me.id)) === one.id)
    await env.ASSET_STORE.delete(PINS + me.id + ".json");
  return json({ ok: true, on });
}

/* ---- Bookmarks ---- */

const savedOf = async (env, id) =>
  ((await readJson(env, SAVED + id + ".json")) || { data: { list: [] } }).data.list;

async function save(env, me, body, one) {
  const on = body.on === true;
  if (on && (await sidesOf(env, me)).blocked.has(one.by)) return notAvailable();
  let full = false;
  await change(env, SAVED + me.id + ".json", { list: [] }, (data) => {
    if (data.list.includes(one.id) === on) return false;
    if ((full = on && data.list.length >= SAVED_EACH)) return false;
    const rest = data.list.filter((id) => id !== one.id);
    data.list = on ? [one.id, ...rest] : rest;
  });
  if (full) return json({ error: "You have " + SAVED_EACH + " bookmarks already." }, 400);
  return json({ ok: true, on });
}

// the last one that was saved first; "before" is the last post of the page before
async function bookmarks(env, request, url, me, admin) {
  if (!me) return json({ error: "Please log in." }, 401);
  const list = await savedOf(env, me.id);
  const read = await reader(env, request, me, admin);
  const gone = [];
  const posts = [];
  let at = list.indexOf(url.searchParams.get("before") || "") + 1;
  for (let looks = 0; posts.length < PAGE && at < list.length && looks < 5; looks++) {
    const ids = list.slice(at, at + PAGE - posts.length);
    at += ids.length;
    const all = await Promise.all(ids.map((id) => loadPost(env, id)));
    gone.push(...ids.filter((id, i) => !all[i]));
    posts.push(...(await Promise.all(all.map((one) => one && read.show(one)))).filter(Boolean));
  }
  const next = at < list.length ? list.slice(0, at).filter((id) => !gone.includes(id)).pop() : "";
  // deleted by who wrote them
  if (gone.length)
    await change(env, SAVED + me.id + ".json", { list: [] }, (data) => {
      data.list = data.list.filter((id) => !gone.includes(id));
    }).catch(() => {});
  return json({ posts, next: next || "", me: await mineOf(me, env, admin) });
}

// the one on top of everyone's Feed; "at" is new each time, so it is shown again
const TOP = FEED + "top.json";
const topOf = async (env) => ((await readJson(env, TOP)) || { data: {} }).data;

async function putTop(env, body, one, admin) {
  if (!admin) return json({ error: "Not allowed." }, 403);
  if (one.root) return json({ error: "Replies can't be pinned." }, 400);
  const on = body.on === true;
  if (on) await write(env, TOP, { p: one.id, at: Date.now() });
  else if ((await topOf(env)).p === one.id) await env.ASSET_STORE.delete(TOP);
  return json({ ok: true, on });
}

/* ---- Content warnings ---- */

const WARNING = "Content warning"; // when nothing else is written
const WARNING_MAX = 60;

const warningOf = (raw) =>
  [...(typeof raw === "string" ? cleanText(raw).replace(/\s+/g, " ") : "")]
    .slice(0, WARNING_MAX)
    .join("")
    .trim() || WARNING;

// what a warning covers
const hasPictures = (one) =>
  !!((one.pics && one.pics.length) || one.gif || one.video || (one.link && videoAt(one.link.url)));

async function warn(env, me, body, one, admin) {
  if (one.by !== me.id && !admin) return json({ error: "Not allowed." }, 403);
  if (!hasPictures(one)) return json({ error: "There is nothing to cover." }, 400);
  const text = body.on === true ? warningOf(body.text) : undefined;
  await changePost(env, one.id, (post) => {
    if (text) post.warn = text;
    else delete post.warn;
  });
  return json({ ok: true, warn: text });
}

/* ---- @names ---- */

const TAGS = 10; // people in one post

// { "<name as written, lower case>": <account> } for the names that exist
async function findTags(env, text, blocked) {
  // not in an address, there it isn't a link
  const words = withHttps(text).replace(/https?:\/\/[^\s<>"]+/gi, " ");
  const names = [...words.matchAll(/(?<![\w@./])@([a-z0-9_]{3,20})\b/gi)].map((m) => lower(m[1]));
  const found = {};
  await Promise.all(
    [...new Set(names)].slice(0, TAGS).map(async (name) => {
      const user = await userNamed(env, name);
      if (user && !user.banned && !blocked.has(user.id)) found[name] = user.id;
    })
  );
  return found;
}

// the same with what they are called now
async function tagsOf(post, person, blocked) {
  const now = {};
  for (const [name, id] of Object.entries(post.tags || {})) {
    const user = await person(id);
    if (user && !user.banned && !blocked.has(id)) now[name] = user.name;
  }
  return now;
}

/* For the list under the text: who you follow first, then everyone whose name starts like that */
async function people(env, me, body) {
  const typed = lower(body.name || "");
  if (!/^[a-z0-9_]{0,20}$/.test(typed)) return json({ people: [] });
  const ids = (await followsOf(env, me.id)).slice(0, 100);
  if (typed) ids.push(...(await namesLike(env, typed, 20)));
  const { blocked } = await sidesOf(env, me);
  const all = [...new Set(ids)].filter((id) => !blocked.has(id));
  const users = await Promise.all(all.map((id) => loadUser(env, id)));
  return json({
    people: users
      .filter((user) => user && !user.banned && user.id !== me.id)
      .filter((user) => [user.name, shownName(user)].some((s) => lower(s).startsWith(typed)))
      .slice(0, 6)
      .map((user) => ({
        name: user.name,
        display: shownName(user),
        verified: checked(user),
        staff: isStaff(user),
        artist: musician(user),
        icon: picUrl(user, "icon"),
      })),
  });
}

const mineOf = async (me, env, admin) =>
  me
    ? {
        name: me.name,
        display: shownName(me),
        icon: picUrl(me, "icon"),
        ring: borderOf(me),
        may: await limitsFor(env, me, admin),
      }
    : null;

/* ---- What is in someone's posts ---- */

const kindsIn = (one) =>
  ((one.pics && one.pics.length) || one.video ? "m" : "") + (one.sound ? "a" : "");

// Posts from before this was written down are looked at once, the newest first
const LOOK = 150;
async function withKinds(env, prefix, lines) {
  const unknown = lines.filter((line) => !line.p && line.k === undefined).slice(0, LOOK);
  await Promise.all(
    unknown.map(async (line) => {
      const one = await loadPost(env, line.id);
      if (!one) return;
      line.k = kindsIn(one);
      await mark(env, prefix + line.id, {
        b: line.b,
        ...(line.r ? { r: line.r } : {}),
        k: line.k,
      }).catch(() => {});
    })
  );
  return lines;
}

// For the tabs of a profile, so nothing of them is loaded before they are opened
async function kindsOf(env, url, me, admin) {
  const user = await userNamed(env, url.searchParams.get("name") || "");
  if (!user || user.banned) return json({ error: "Not found" }, 404);
  const own = !!me && me.id === user.id;
  const none = json({ media: false, audio: false });
  if (!own && !admin && sectionsOf(user).hidden.includes("posts")) return none;
  if (!own && (await sidesOf(env, me)).blocked.has(user.id)) return none;
  const prefix = BY + user.id + "/";
  const page = await env.ASSET_STORE.list({ prefix, limit: 1000, include: ["customMetadata"] });
  const lines = await withKinds(
    env,
    prefix,
    page.objects.map((obj) => ({ id: obj.key.slice(prefix.length), ...(obj.customMetadata || {}) }))
  );
  const has = (kind) => lines.some((line) => !line.p && (line.k || "").includes(kind));
  return json({ media: has("m"), audio: has("a") });
}

async function timeline(env, request, url, me, admin) {
  const view = url.searchParams.get("view") || "all";
  const before = url.searchParams.get("before") || "";
  let prefix = ALL;
  let wanted = null; // the accounts to show, null for all
  let pinned = "";
  const replies = view === "replies";
  const kind = { media: "m", audio: "a" }[view];
  const person = replies || !!kind || view === "user";

  if (view === "following") {
    if (!me) return json({ error: "Please log in." }, 401);
    wanted = new Set([me.id, ...(await followsOf(env, me.id))]);
  } else if (person) {
    const user = await userNamed(env, url.searchParams.get("name") || "");
    if (!user || user.banned) return json({ error: "Not found" }, 404);
    const own = !!me && me.id === user.id;
    if (!own && !admin && sectionsOf(user).hidden.includes("posts"))
      return json({ posts: [], next: "", me: await mineOf(me, env, admin) });
    prefix = BY + user.id + "/";
    if (!replies && !kind) pinned = await pinOf(env, user.id);
  }

  const read = await reader(env, request, me, admin);
  // on a profile only blocks count: there someone muted can be looked at
  const without = person ? read.sides.blocked : read.sides.hidden;
  const posts = [];
  const seen = new Set();
  if (pinned) {
    const post = await read.show(await loadPost(env, pinned));
    if (post) seen.add(pinned); // only on top
    if (post && !before) posts.push({ ...post, top: true });
  }
  // "seen" is the last one this visitor had on top
  let first;
  if (!person && !before) {
    const top = await topOf(env);
    const one = top.p && String(top.at) !== url.searchParams.get("seen");
    const post = one && (await loadPost(env, top.p));
    const shown = post && !without.has(post.by) && (await read.show(post));
    if (shown) first = { at: top.at, post: { ...shown, top: true } };
  }
  let after = ID.test(before) ? prefix + before : undefined;
  let more = true;
  // people who follow few others need a longer look, but not an endless one
  for (let looks = 0; more && posts.length < PAGE && looks < 5; looks++) {
    const page = await env.ASSET_STORE.list({
      prefix,
      startAfter: after,
      limit: wanted || person ? 1000 : prefix === ALL ? 200 : PAGE + 5,
      include: ["customMetadata"],
    });
    more = page.truncated;
    const all = page.objects.map((obj) => ({
      id: obj.key.slice(prefix.length),
      ...(obj.customMetadata || {}),
    }));
    if (kind) await withKinds(env, prefix, all);
    const lines = all
      // reposts are for followers and the profile, not for Everyone
      .filter(
        (line) =>
          (kind ? !line.p && (line.k || "").includes(kind) : !line.r === !replies) && (wanted ? wanted.has(line.b) : !line.p || prefix !== ALL)
      )
      .filter((line) => !without.has(line.b));
    if (page.objects.length) after = page.objects[page.objects.length - 1].key;

    const now = lines.slice(0, PAGE - posts.length);
    const shown = await Promise.all(
      now.map(async (line) => {
        const one = await loadPost(env, line.p || line.id);
        const post = one && !without.has(one.by) ? await read.show(one) : null;
        if (!post || !line.p) return post;
        // left over from a repost that was undone while it was saved
        if (one.reposts[line.b] !== line.id) return null;
        const by = await read.person(line.b);
        return by && !by.banned
          ? {
              ...post,
              again: {
                name: by.name,
                display: shownName(by),
                verified: checked(by),
                staff: isStaff(by),
              },
            }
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
  return json({
    posts,
    first,
    next: more && after ? after.slice(prefix.length) : "",
    me: await mineOf(me, env, admin),
  });
}

async function thread(env, request, ref, me, admin) {
  const id = await idOf(env, ref);
  const read = await reader(env, request, me, admin);
  const post = await loadPost(env, id);
  if (post && read.sides.blocked.has(post.by)) return notAvailable();
  const shown = await read.open(post);
  if (!shown) return json({ error: "Not found" }, 404);
  // someone muted is only there under and above their own posts
  const quiet = (one) => one.by !== post.by && read.sides.hidden.has(one.by);

  const above = [];
  for (let up = post.to && post.to.id, steps = 0; up && steps < 10; steps++) {
    const one = await loadPost(env, up);
    const line = one && !quiet(one) ? await read.show(one) : null;
    if (line) above.unshift(line);
    up = one && one.to && one.to.id;
  }

  const root = post.root || post.id;
  const page = await env.ASSET_STORE.list({
    prefix: THREADS + root + "/",
    limit: post.root ? 1000 : REPLIES,
    // what answers a reply is never older than it
    startAfter: post.root ? threadKey(root, id) : undefined,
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
    replies: (
      await Promise.all(
        replies
          .filter((one) => !quiet(one))
          .slice(0, REPLIES)
          .map(read.show)
      )
    ).filter(Boolean),
    me: await mineOf(me, env, admin),
  });
}

/* A post for link previews (post-embed.js): { user, title, post }, or null. "post" as a guest sees
   it, only when a preview bot asks. */
export async function postPreview(env, num, request, full) {
  const post = !(await isOff(env)) && (await loadPost(env, await idOf(env, num)));
  const user = post && (await loadUser(env, post.by));
  if (!user || user.banned || isHeld(post, user)) return null;
  const read = full && (await reader(env, request, null, false));
  // apps only play an mp4
  const video = full && post.video && !post.warn && /mp4$/.test(post.video.id) && post.video;
  const clip = video
    ? videoAddress(video)
    : full && post.sound
      ? await clipOf(env, post.sound, new URL(request.url).origin).catch(() => "")
      : "";
  return {
    clip,
    size: video ? [video.w, video.h] : undefined,
    user,
    title: titleOf(user),
    post: read ? await read.show(post) : { text: post.text },
  };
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

const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201c",
  rdquo: "\u201d",
  ndash: "\u2013",
  mdash: "\u2014",
  hellip: "\u2026",
  middot: "\u00b7",
  bull: "\u2022",
  laquo: "\u00ab",
  raquo: "\u00bb",
  copy: "\u00a9",
  reg: "\u00ae",
  trade: "\u2122",
};

const tidy = (text, most) => {
  const plain = String(text || "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, code) => {
      if (code[0] !== "#") return ENTITIES[code.toLowerCase()] || all;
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

// an address on this site, or null
function siteAddress(request, raw) {
  const at = webAddress(raw) || (URL.canParse(String(raw)) && new URL(raw));
  const ours =
    at && [new URL(request.url).host, "furrest.net", "www.furrest.net"].includes(at.host);
  return ours ? at : null;
}

// the id of the post an address on this site leads to, or ""
async function ownPost(env, request, raw) {
  const at = siteAddress(request, raw);
  if (!at) return "";
  const match = /^\/(?:profile\/(?:[\w-]+\/)?status|user\/status|feed)\/([0-9a-z]{8,13})\/?$/.exec(
    at.pathname
  );
  const id = match ? await idOf(env, match[1]) : "";
  return id && (await loadPost(env, id)) ? id : "";
}

// the card of the artist an address on this site leads to, or null
async function ownArtist(env, request, raw) {
  const at = siteAddress(request, raw);
  const path = at && /^\/artist\/([^/]+)\/?$/i.exec(at.pathname);
  let name = at && /^\/music\/index\/?$/.test(at.pathname) ? at.searchParams.get("artist") : "";
  try {
    if (path) name = decodeURIComponent(path[1]);
  } catch (_) {}
  if (!name) return null;
  const rows = await liveRows(env, request.url);
  const slug = slugOf(name);
  const row =
    rows.get(lower(name.trim())) || (slug && [...rows.values()].find((r) => slugOf(r[0]) === slug));
  if (!row) return null;
  const profiles = await loadProfiles(env).catch(() => ({}));
  return artistCard(row, profiles[lower(row[0])] || {});
}

// The start of a page as text, in the letters it says it is written in. A page that is too slow
// gives what came until then.
async function readPage(res, type) {
  const parts = [];
  const reader = res.body.getReader();
  try {
    for (let size = 0; size < HTML_MAX;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      size += value.byteLength;
    }
  } catch (_) {}
  reader.cancel().catch(() => {});
  const bytes = (await new Blob(parts).arrayBuffer()).slice(0, HTML_MAX);
  const said =
    /charset\s*=\s*["']?([\w-]+)/i.exec(type) ||
    /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(new TextDecoder().decode(bytes.slice(0, 2048)));
  try {
    return new TextDecoder(said ? said[1] : "utf-8").decode(bytes);
  } catch (_) {
    return new TextDecoder().decode(bytes);
  }
}

// { url, site, title, text }: only words, no picture. Null for a page that says nothing.
async function readLink(raw) {
  const url = webAddress(raw);
  if (!url) return null;
  const link = { url: url.href, site: url.hostname.replace(/^www\./, ""), title: "", text: "" };
  try {
    const signal = AbortSignal.timeout(5000);
    let res;
    // each address on the way has to be a public one too
    for (let at = url, hops = 0; at && hops < 4; hops++) {
      res = await fetch(at.href, {
        signal,
        redirect: "manual",
        headers: {
          accept: "text/html",
          "user-agent": "Mozilla/5.0 (compatible; FurrestBot/1.0; +https://furrest.net)",
        },
      });
      const next = res.status >= 300 && res.status < 400 && res.headers.get("location");
      at = next && webAddress(new URL(next, at.href).href);
    }
    const type = res.headers.get("content-type") || "";
    if (res.ok && /text\/html/i.test(type) && res.body) {
      const tags = {};
      let title = "";
      let titles = 0; // the first one counts, and none inside a drawing
      await new HTMLRewriter()
        .on("meta", {
          element(el) {
            const name = lower(el.getAttribute("property") || el.getAttribute("name") || "");
            if (/^(og:title|og:description|description|twitter:title)$/.test(name) && !tags[name])
              tags[name] = el.getAttribute("content") || "";
          },
        })
        .on("svg", {
          element() {
            titles++;
          },
        })
        .on("title", {
          element() {
            titles++;
          },
          text(part) {
            if (titles === 1) title += part.text;
          },
        })
        .transform(new Response(await readPage(res, type)))
        .arrayBuffer();
      link.title = tidy(tags["og:title"] || tags["twitter:title"] || title, 120);
      link.text = tidy(tags["og:description"] || tags.description, 200);
    } else if (res.body) await res.body.cancel();
  } catch (_) {}
  const song = await nameSong(link.url, link.title ? link : null).catch(() => null);
  if (song) Object.assign(link, { title: song.name, by: song.by, text: "" });
  return link.title ? link : null; // the address alone is in the text already
}

/* ---- Pictures ---- */

const POSTER_MAX = 2 * 1024 * 1024;

const picKey = (id) => PICS + id;
// "moves": an animation
const picOf = ({ id, w, h, a }) => ({ src: "/api/feed/pic?id=" + id, w, h, moves: !!a });

const videoOf = (video) =>
  video && {
    src: videoAddress(video),
    w: video.w,
    h: video.h,
    s: video.s,
    pic: video.p ? "/api/feed/pic?id=" + video.p : "",
  };

const newPicId = () =>
  [...crypto.getRandomValues(new Uint8Array(24))].map((b) => (b % 36).toString(36)).join("");

// { body, files, sound, poster } from a post that comes with files, or { error }
async function readForm(request, may) {
  const size = Number(request.headers.get("content-length"));
  if (!size) return { error: json({ error: "Bad request." }, 400) };
  if (size > may.all + POSTER_MAX + 50000) {
    const error = "All files together can be " + sizeText(may.all) + " at most.";
    return { error: json({ error }, 413) };
  }
  try {
    const form = await request.formData();
    const data = String(form.get("data") || "");
    const files = form.getAll("pics").filter((file) => typeof file !== "string");
    const sound = form.getAll("sound").filter((file) => typeof file !== "string")[0];
    const poster = form.getAll("poster").filter((file) => typeof file !== "string")[0];
    return { body: data.length < 10000 ? JSON.parse(data) : null, files, sound, poster };
  } catch (_) {
    return { error: json({ error: "Bad request." }, 400) };
  }
}

// What is stored for each picture: only the parts it takes to show it, so not where it was taken.
// The type comes from what is in the file, never from its name.
async function readPics(files, max) {
  if (files.length > PICS_EACH) return { error: PICS_EACH + " pictures at most." };
  const pics = [];
  for (const file of files) {
    if (file.size > max) return { error: tooLarge("pics", max) };
    const clean = sanitizeImage(new Uint8Array(await file.arrayBuffer()), { animated: true });
    const size = clean && imageSize(clean.bytes, clean.type);
    if (!size) return { error: "That picture can't be used." };
    if (!isLight(clean.bytes, clean.type, size)) return { error: "That picture is too large." };
    pics.push({
      id: newPicId(),
      w: size[0],
      h: size[1],
      a: moves(clean.bytes, clean.type),
      type: clean.type,
      bytes: clean.bytes,
    });
  }
  return { pics };
}

const savePics = (env, me, pics) =>
  Promise.all(
    pics.map((pic) =>
      env.ASSET_STORE.put(picKey(pic.id), pic.bytes, {
        httpMetadata: { contentType: pic.type },
        customMetadata: { b: me.id },
      })
    )
  );

async function servePic(env, id) {
  const obj = /^[0-9a-z]{24}$/.test(id || "") && (await env.ASSET_STORE.get(picKey(id)));
  const user = obj && (await loadUser(env, (obj.customMetadata || {}).b || ""));
  if (!user || user.banned)
    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  return new Response(obj.body, {
    headers: {
      "content-type": obj.httpMetadata.contentType,
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}

/* ---- Posting ---- */

// whether a post has this video already: only one from after it was sent can (or a minute before,
// when two clocks differ)
async function isPosted(env, me, { id, at }) {
  const prefix = BY + me.id + "/";
  const page = await env.ASSET_STORE.list({ prefix, limit: 100 });
  const ids = page.objects
    .map((obj) => obj.key.slice(prefix.length))
    .filter((one) => timeOf(one) >= at - 60000);
  if (ids.length === 100) return true; // too many to look at
  const posts = await Promise.all(ids.map((one) => loadPost(env, one)));
  return posts.some((one) => one && one.video && one.video.id === id);
}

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

async function post(env, request, me, body, admin, may, { files, sound: file, poster }) {
  if (files.length && !may.pics) return notAllowed("pics");
  if (file && !may.audio) return notAllowed("audio");
  if (body.gif && !may.gifs) return notAllowed("gifs");
  if (body.video && !may.video) return notAllowed("video");
  const text = cleanText(body.text);
  if ([...text].length > LETTERS)
    return json({ error: "Use " + LETTERS + " characters or fewer." }, 400);

  const id = newId();
  const made = { id, by: me.id, text, likes: [], reposts: {}, replies: 0 };
  const { blocked } = await sidesOf(env, me);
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
  if (body.quote) {
    const quoted = await loadPost(env, await idOf(env, String(body.quote)));
    const author = quoted && (await loadUser(env, quoted.by));
    if (!author || author.banned) return json({ error: "The quoted post is gone." }, 404);
    if (blocked.has(quoted.by)) return notAvailable();
    made.quote = { id: quoted.id, by: quoted.by, num: await numOf(env, quoted) };
  }
  if (body.poll) {
    if (made.artist || made.event)
      return json({ error: "A poll can't have a song or event with it." }, 400);
    const { poll, error } = readPoll(body.poll, text, cleanText);
    if (error) return json({ error }, 400);
    made.poll = poll;
  }
  if (body.gif) {
    made.gif = await checkGif(env, body.gif);
    if (!made.gif) return json({ error: "That GIF can't be used." }, 400);
  }
  if (body.video) {
    const { video, error, refused } = await readVideo(env, me, body.video, may.video);
    if (refused && !(await isPosted(env, me, refused))) await dropVideo(env, refused);
    if (error) return json({ error }, 400);
    made.video = video;
  }
  const attached = made.artist || made.event || made.quote || made.gif || made.video;
  if (!text && !attached && !files.length && !file)
    return json({ error: "Write something first." }, 400);

  const artists = await findArtists(env, request.url, text, body.artists, cleanText);
  if (artists.keys.length > ARTISTS) return json({ error: ARTISTS + " artists at most." }, 400);
  if (artists.keys.length) made.artists = artists.keys;
  made.tags = await findTags(env, artists.rest, blocked);

  let parent = null;
  if (body.to) {
    parent = await loadPost(env, String(body.to));
    const author = parent && (await loadUser(env, parent.by));
    if (!author || author.banned) return json({ error: "That post is gone." }, 404);
    if (blocked.has(parent.by)) return notAvailable();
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
    if (link && withHttps(text).includes(String(body.link).trim())) made.link = link;
  }

  const { pics, error } = await readPics(files, may.pics.max);
  if (error) return json({ error }, 400);
  const still = made.video && poster ? (await readPics([poster], POSTER_MAX)).pics || [] : [];
  if (still.length) made.video.p = still[0].id;
  if (pics.length && !admin) {
    const tries = await take(env, request, "feed-pics", { max: 20, minutes: 60 });
    if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  }

  if (pics.length || made.video) {
    const tagged = await tagPeople(env, body.people, blocked);
    if (tagged.length) made.in = tagged;
  }

  if (body.warn && (pics.length || hasPictures(made))) made.warn = warningOf(body.warn);

  let sound = null;
  if (file) {
    const read = await readSound(file, newPicId(), cleanText, may.audio.max);
    if (read.error) return json({ error: read.error }, 400);
    if (!admin) {
      const tries = await take(env, request, "feed-sounds", { max: 10, minutes: 60 });
      if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
    }
    sound = read.sound;
    made.sound = { id: sound.id, name: sound.name };
  }

  made.num = await newNum(env, id);
  const notes = notesFor(
    made,
    (await heardBy(env, artists.keys)).filter((who) => !blocked.has(who))
  );
  if (made.poll) await startPoll(env, id);
  if (pics.length || sound || still.length) {
    if (pics.length)
      made.pics = pics.map(({ id, w, h, a }) => ({ id, w, h, ...(a ? { a: 1 } : {}) }));
    try {
      await savePics(env, me, [...pics, ...still]);
      if (sound) await saveSound(env, me, sound);
      await write(env, postKey(id), made);
    } catch (err) {
      await removeAll(env, [
        NUMS + made.num + ".json",
        ...[...pics, ...still].map((pic) => picKey(pic.id)),
        ...(sound ? [soundKey(sound.id)] : []),
      ]);
      throw err;
    }
  } else await write(env, postKey(id), made);
  let orphan = false; // what it answers was deleted while this was on its way
  await mark(env, BY + me.id + "/" + id, {
    b: me.id,
    ...(parent ? { r: "1" } : {}),
    k: kindsIn(made),
  });
  if (parent) {
    await mark(env, threadKey(made.root, id));
    const more = (one) => void one.replies++;
    orphan = (await changePost(env, parent.id, more).catch(() => {})) === false;
    if (made.root !== parent.id) await changePost(env, made.root, more).catch(() => {});
  } else await mark(env, ALL + id, { b: me.id });
  if (made.quote) {
    const add = (one) => void (one.quotes = (one.quotes || 0) + 1);
    await mark(env, quoteKey(made.quote.id, id));
    await changePost(env, made.quote.id, add).catch(() => {});
  }
  if (orphan) {
    await dropPost(env, made);
    return json({ error: "That post is gone." }, 404);
  }
  await Promise.all([
    addToSearch(env, made),
    ...notes.map(([note, about]) => notify(env, note, about)),
  ]);

  const read = await reader(env, request, me, admin);
  return json({ post: await read.show(made) });
}

/* Only the words change, with the people, artists and the page in them. What was voted on stays. */
async function edit(env, request, me, body, one, admin) {
  if (one.by !== me.id) return json({ error: "Not allowed." }, 403);
  if (one.poll) return json({ error: "A poll can't be edited." }, 400);
  if (one.held) return json({ error: "This post is hidden after reports." }, 400);
  const text = cleanText(body.text);
  if ([...text].length > LETTERS)
    return json({ error: "Use " + LETTERS + " characters or fewer." }, 400);
  const holds = one.artist || one.event || one.quote || one.sound || hasPictures({ ...one, link: 0 });
  if (!text && !holds) return json({ error: "Write something first." }, 400);
  const { blocked } = await sidesOf(env, me);
  const artists = await findArtists(env, request.url, text, body.artists, cleanText);
  if (artists.keys.length > ARTISTS) return json({ error: ARTISTS + " artists at most." }, 400);
  const tags = await findTags(env, artists.rest, blocked);
  let link = one.link;
  if (typeof body.link === "string") {
    const wanted = body.link.trim();
    link = undefined;
    if (wanted && !one.artist && !one.event && withHttps(text).includes(wanted))
      link = (await readLink(wanted)) || undefined;
  }
  const managers = (await heardBy(env, artists.keys)).filter((who) => !blocked.has(who));
  let notes = [];
  let now = null;
  const done = await changePost(env, one.id, (post) => {
    if (post.text === text) return void (now = post);
    const had = new Set(Object.keys(post.noted || {}));
    post.text = text;
    post.tags = tags;
    if (artists.keys.length) post.artists = artists.keys;
    else delete post.artists;
    if (link) post.link = link;
    else delete post.link;
    if (post.warn && !hasPictures(post)) delete post.warn;
    post.edited = Date.now();
    // who was told before isn't told again
    notes = notesFor(post, managers).filter(([, about, name]) => !had.has(name));
    now = post;
  });
  if (!done) return json({ error: "That post is gone." }, 404);
  await Promise.all([
    addToSearch(env, now),
    ...notes.map(([note, about]) => notify(env, note, about)),
  ]);
  const read = await reader(env, request, me, admin);
  return json({ post: await read.show(now) });
}

async function like(env, me, body) {
  const on = body.on === true;
  let count = 0;
  let note = "";
  let no = false;
  const { blocked } = await sidesOf(env, me);
  const done = await changePost(env, String(body.id || ""), (one) => {
    if ((no = on && blocked.has(one.by))) return false;
    const had = one.likes.includes(me.id);
    note = had === on ? "" : noteFor(one, "like-" + me.id, me.id, one.by, on);
    const rest = one.likes.filter((id) => id !== me.id);
    if (on) rest.push(me.id);
    count = rest.length;
    one.likes = rest;
  });
  if (no) return notAvailable();
  if (done && on) await notify(env, note, { k: "like", f: me.id, o: String(body.id) });
  else if (done) await takeBack(env, note);
  return done ? json({ ok: true, on, count }) : json({ error: "That post is gone." }, 404);
}

async function repost(env, me, body) {
  const on = body.on === true;
  const id = String(body.id || "");
  const line = newId();
  let old = "";
  let count = 0;
  let note = "";
  let no = false;
  const { blocked } = await sidesOf(env, me);
  const done = await changePost(env, id, (one) => {
    if ((no = on && blocked.has(one.by))) return false;
    old = one.reposts[me.id] || "";
    note = !!old === on ? "" : noteFor(one, "repost-" + me.id, me.id, one.by, on);
    if (on) one.reposts[me.id] = old || line;
    else delete one.reposts[me.id];
    count = Object.keys(one.reposts).length;
  });
  if (no) return notAvailable();
  if (!done) return json({ error: "That post is gone." }, 404);
  const about = { b: me.id, p: id };
  if (on && !old) {
    await mark(env, ALL + line, about);
    await mark(env, BY + me.id + "/" + line, about);
    // taken back while this was on its way
    const now = await loadPost(env, id);
    if (!now || now.reposts[me.id] !== line)
      await env.ASSET_STORE.delete([ALL + line, BY + me.id + "/" + line]);
  }
  if (!on && old) await env.ASSET_STORE.delete([ALL + old, BY + me.id + "/" + old]);
  if (on) await notify(env, note, { k: "repost", f: me.id, o: id });
  else await takeBack(env, note);
  return json({ ok: true, on, count });
}

const linesOf = (one) => [
  postKey(one.id),
  ...(one.num ? [NUMS + one.num + ".json"] : []),
  ...(one.pics || []).map((pic) => picKey(pic.id)),
  ...(one.sound ? [soundKey(one.sound.id)] : []),
  ...(one.video ? [videoKey(one.video.id)] : []),
  ...(one.video && one.video.p ? [picKey(one.video.p)] : []),
  ALL + one.id,
  BY + one.by + "/" + one.id,
  ...(one.root ? [threadKey(one.root, one.id)] : []),
  ...(one.quote ? [quoteKey(one.quote.id, one.id)] : []),
  ...noteKeys(one),
  ...Object.entries(one.reposts).flatMap(([who, line]) => [ALL + line, BY + who + "/" + line]),
];

// a post, and with it everything that was said under it.
// "later" collects the ids for whoever deletes many and takes them out of the search at the end
async function dropPost(env, one, later) {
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
  const polls = await pollKeys(env, gone);
  const quoted = [];
  for (const post of gone)
    if (post.quotes) {
      const page = await env.ASSET_STORE.list({ prefix: QUOTES + post.id + "/" });
      quoted.push(...page.objects.map((obj) => obj.key));
    }
  await removeAll(env, [...gone.flatMap(linesOf), ...polls, ...quoted]);

  const fewer = (one, by) => void (one.replies = Math.max(0, one.replies - by));
  if (one.to)
    await changePost(env, one.to.id, (up) =>
      fewer(up, one.to.id === one.root ? gone.length : 1)
    ).catch(() => {});
  if (one.root && one.root !== one.to.id)
    await changePost(env, one.root, (up) => fewer(up, gone.length)).catch(() => {});
  for (const { quote } of gone)
    if (quote)
      await changePost(
        env,
        quote.id,
        (up) => void (up.quotes = Math.max(0, (up.quotes || 0) - 1))
      ).catch(() => {});
  const ids = gone.map((post) => post.id);
  if (later) later.push(...ids);
  else await dropFromSearch(env, ids);
  await change(env, REPORTS, {}, (reports) => {
    if (!ids.some((id) => reports[id])) return false;
    for (const id of ids) delete reports[id];
  }).catch(() => {});
}

/* When an account is deleted: their posts, reposts and follows go too */
export async function forgetPosts(env, user) {
  const gone = [];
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
        if (one) await dropPost(env, one, gone);
        else await env.ASSET_STORE.delete(obj.key);
      }
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  await dropFromSearch(env, gone);

  await forgetVotes(env, user.id);
  const saved = await readJson(env, FOLLOWS + user.id + ".json");
  const follows = saved ? saved.data.list : [];
  await forgetNotes(env, user.id);
  await forgetBlocks(env, user.id);
  const fans = { objects: [] };
  let more;
  do {
    const page = await env.ASSET_STORE.list({ prefix: FANS + user.id + "/", cursor: more });
    fans.objects.push(...page.objects);
    more = page.truncated ? page.cursor : undefined;
  } while (more);
  // out of their lists too, or they would go on following nobody
  for (const { key } of fans.objects.slice(0, 200))
    await change(env, FOLLOWS + key.slice(-36) + ".json", { list: [] }, (data) => {
      if (!data.list.includes(user.id)) return false;
      data.list = data.list.filter((id) => id !== user.id);
      if (data.noted) delete data.noted[user.id];
    }).catch(() => {});
  await change(env, REPORTS, {}, (reports) => {
    const mine = Object.values(reports).filter((report) => report.by.includes(user.id));
    if (!mine.length) return false;
    for (const report of mine) {
      report.by = report.by.filter((id) => id !== user.id);
      if (report.why) delete report.why[user.id];
    }
  }).catch(() => {});
  await removeAll(env, [
    FOLLOWS + user.id + ".json",
    PINS + user.id + ".json",
    SAVED + user.id + ".json",
    ...(saved ? noteKeys(saved.data) : []),
    ...follows.map((id) => FANS + id + "/" + user.id),
    ...fans.objects.map((obj) => obj.key),
  ]);
}

/* ---- Reports ---- */

const REASONS = ["Disrespect", "Spam", "Self promo", "Drama", "NSFW", "Other"]; // also in feed.js
const REASON_MAX = 200;

// what the reports of a post say, without who said it
const reasonsOf = (report) =>
  Object.values(report.why || {}).map(({ k, t }) => ({ kind: k || "", text: t || "" }));

// posts by staff stay, and so does what an admin has kept
async function hold(env, id) {
  const one = await loadPost(env, id);
  const user = one && (await loadUser(env, one.by));
  if (!user || staff(user)) return;
  await changePost(env, id, (post) => (post.held ? false : void (post.held = true)));
  // kept while this was on its way
  const { data } = (await readJson(env, REPORTS)) || { data: {} };
  if (data[id] && data[id].kept)
    await changePost(env, id, (post) => (post.held ? void delete post.held : false));
}

async function report(env, me, one, body) {
  let count = 0;
  const k = REASONS.includes(body.kind) ? body.kind : "";
  const said = k === "Other" ? cleanText(body.text) : "";
  const t = [...said.replace(/\s+/g, " ")].slice(0, REASON_MAX).join("");
  await change(env, REPORTS, {}, (reports) => {
    const had = reports[one.id] || (reports[one.id] = { at: Date.now(), by: [] });
    if (had.by.includes(me.id)) return false;
    had.by.push(me.id);
    if (k) (had.why = had.why || {})[me.id] = { k, t };
    count = had.kept ? 0 : had.by.length;
  });
  const { hide } = await feedSettings(env, true);
  if (hide && count >= hide) await hold(env, one.id);
  return json({ ok: true });
}

// what nobody has looked at yet, newest first: [{ one, count, reasons }]
async function waiting(env) {
  const { data } = (await readJson(env, REPORTS)) || { data: {} };
  const ids = Object.keys(data)
    .filter((id) => !data[id].kept)
    .sort((a, b) => data[b].at - data[a].at)
    .slice(0, 100);
  const all = await Promise.all(
    ids.map(async (id) => {
      const one = await loadPost(env, id);
      const user = one && (await loadUser(env, one.by));
      // without reporters (their accounts were deleted) only a hidden one still needs an answer
      return user && !user.banned && (data[id].by.length || one.held)
        ? { one, count: data[id].by.length, reasons: reasonsOf(data[id]) }
        : null;
    })
  );
  return all.filter(Boolean);
}

async function keep(env, id) {
  // kept first, so that a report right now doesn't hide it again
  await change(env, REPORTS, {}, (reports) =>
    reports[id] ? void (reports[id].kept = true) : false
  );
  await changePost(env, id, (post) => (post.held ? void delete post.held : false));
}

async function listReports(env, request, me) {
  const [read, all] = await Promise.all([reader(env, request, me, true), waiting(env)]);
  // a block, from either side, doesn't hide what was reported
  read.sides.blocked.clear();
  const posts = await Promise.all(
    all.map(async ({ one, count, reasons }) => {
      const post = await read.open(one);
      return post && { ...post, reported: count, reasons, account: one.by };
    })
  );
  return json({ posts: posts.filter(Boolean), me: await mineOf(me, env, true) });
}

// a new number also counts for what was reported before; hidden posts wait for "Unhide"
async function setHide(env, at) {
  await change(env, SETTINGS, {}, (data) => void (data.hide = at));
  const reports = at ? ((await readJson(env, REPORTS)) || { data: {} }).data : {};
  const enough = Object.keys(reports).filter(
    (id) => !reports[id].kept && reports[id].by.length >= at
  );
  await Promise.all(enough.slice(0, 200).map((id) => hold(env, id)));
}

/* ---- The site's side ---- */

const LIMITS = {
  like: 600,
  repost: 100,
  follow: 200,
  delete: 200,
  report: 30,
  keep: 300,
  preview: 60,
  people: 600,
  seen: 600,
  block: 100,
  mute: 100,
  vote: 200,
  pin: 60,
  top: 60,
  warn: 60,
  edit: 60,
  save: 600,
  push: 60,
};

export async function onFeed(request, env, isAdmin) {
  const url = new URL(request.url);
  const action = url.pathname.slice("/api/feed".length).replace(/^\/|\/$/g, "");
  if (!env.ASSET_STORE || !env.ADMIN_PASSWORD) return json({ error: "Not found" }, 404);
  // while the Feed is closed only for the admin panel
  if (
    /^(GET|HEAD)$/.test(request.method) &&
    action === "pic" &&
    (!(await isOff(env)) || (await isAdmin()))
  )
    return servePic(env, url.searchParams.get("id"));
  if (request.method === "GET" && action === "sound" && (!(await isOff(env)) || (await isAdmin())))
    return serveSound(request, env, url.searchParams.get("id"));
  if (/^(GET|HEAD)$/.test(request.method) && action.startsWith("video/"))
    return (await isOff(env)) && !(await isAdmin())
      ? new Response("Not found", { status: 404 })
      : serveVideo(request, env, action.slice(6));
  if (/^(GET|HEAD)$/.test(request.method) && action.startsWith("clip/"))
    return (await isOff(env))
      ? new Response("Not found", { status: 404 })
      : serveClip(request, env, action.slice(5, 29));
  if (/^(GET|HEAD)$/.test(request.method) && action === "thumb")
    return serveThumb(url.searchParams.get("v"));
  const [me, admin, off] = await Promise.all([
    accountOf(request, env, isAdmin),
    isAdmin(),
    isOff(env),
  ]);
  if (off)
    return json(
      { off: true, error: "The feed is closed right now." },
      /^(notes|unread|search)?$/.test(action) ? 200 : 403
    );

  if (request.method === "GET" && action === "card") return card(request, env, url, me);
  if (request.method === "GET" && action === "activity")
    return activity(env, request, url, me, admin);
  if (request.method === "GET" && action === "fans") return listPeople(request, env, url, me);
  if (request.method === "GET" && action === "search")
    return search(request, env, url, {
      me,
      admin,
      newId,
      followsOf,
      reader: () => reader(env, request, me, admin),
    });
  if (request.method === "GET" && action === "gifs") {
    if (me && !(await limitsFor(env, me, admin)).gifs) return notAllowed("gifs");
    return findGifs(request, env, url, me);
  }
  if (request.method === "GET" && action === "push")
    return me ? pushKey(env) : json({ error: "Please log in." }, 401);
  if (request.method === "GET" && !action) {
    const view = url.searchParams.get("view");
    if (view === "kinds") return kindsOf(env, url, me, admin);
    if (view === "saved") return bookmarks(env, request, url, me, admin);
    const id = url.searchParams.get("post");
    return id === null
      ? timeline(env, request, url, me, admin)
      : thread(env, request, id, me, admin);
  }
  if (request.method === "GET" && (action === "notes" || action === "unread")) {
    if (!me) return json({ error: "Please log in." }, 401);
    if (action === "unread")
      return unread(env, me, (await sidesOf(env, me)).hidden, {
        reports: admin ? (await waiting(env)).length : undefined,
      });
    return listNotes(env, url, me, await reader(env, request, me, admin), {
      follows: await followsOf(env, me.id),
      loadPost: (id) => loadPost(env, id),
      mine: await mineOf(me, env, admin),
    });
  }
  if (request.method === "GET" && action === "reports")
    return admin ? listReports(env, request, me) : json({ error: "Not allowed." }, 403);
  if (request.method === "GET" && action === "hidden")
    return me ? listHidden(env, url, me) : json({ error: "Please log in." }, 401);
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!sameSite(request, env) || request.headers.get("x-account") !== "1")
    return json({ error: "Not allowed." }, 403);
  if (!me) return json({ error: "Please log in." }, 401);
  if (!me.adult) return json({ error: UNASKED }, 403);
  if (action === "video") {
    const may = await limitsFor(env, me, admin, true);
    if (!may.video) return notAllowed("video");
    const tries = await take(env, request, "feed-videos", { max: 30, minutes: 60 });
    if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
    return takeVideo(request, env, me, newPicId(), may.video);
  }
  let body = null;
  let sent = { files: [] };
  const may = action === "post" ? await limitsFor(env, me, admin, true) : null;
  const pictures = /^multipart\/form-data/i.test(request.headers.get("content-type") || "");
  if (!pictures && Number(request.headers.get("content-length") || 0) > 40000)
    return json({ error: "Bad request." }, 413);
  if (action === "post" && pictures && !admin) {
    // counted before anything is read, also when it doesn't become a post
    const tries = await take(env, request, "feed-form", { max: 60, minutes: 60 });
    if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  }
  if (
    action === "post" &&
    /^multipart\/form-data/i.test(request.headers.get("content-type") || "")
  ) {
    const form = await readForm(request, may);
    if (form.error) return form.error;
    body = form.body;
    sent = form;
  } else {
    const raw = await request.text().catch(() => "");
    try {
      body = raw.length < 10000 ? JSON.parse(raw) : null;
    } catch (_) {}
  }
  if (!body || typeof body !== "object") return json({ error: "Bad request." }, 400);

  if (action === "post") return post(env, request, me, body, admin, may, sent);
  if (!Object.hasOwn(LIMITS, action)) return json({ error: "Not found" }, 404);
  const tries = await take(env, request, "feed-" + action, { max: LIMITS[action], minutes: 60 });
  if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);

  if (action === "like") return like(env, me, body);
  if (action === "repost") return repost(env, me, body);
  if (action === "follow") return follow(env, me, body);
  if (action === "block" || action === "mute")
    return setHidden(env, me, action, body, endFollows(env));
  if (action === "seen") return markSeen(env, me, body);
  if (action === "push") return setDevice(env, me, body, await loginKey(request, env));
  if (action === "people") return people(env, me, body);
  if (action === "preview") {
    const own = await ownPost(env, request, body.url);
    if (own) return json({ quote: await (await reader(env, request, me, admin)).brief(own) });
    const artist = await ownArtist(env, request, body.url);
    if (artist) return json({ artist });
    return json({ link: withSong(await readLink(body.url), await liveRows(env, request.url)) });
  }

  const one = await loadPost(env, String(body.id || ""));
  if (!one) return json({ error: "That post is gone." }, 404);
  if (action === "vote") {
    if ((await sidesOf(env, me)).blocked.has(one.by)) return notAvailable();
    return vote(env, me, body, one);
  }
  if (action === "pin") return pin(env, me, body, one);
  if (action === "save") return save(env, me, body, one);
  if (action === "edit") return edit(env, request, me, body, one, admin);
  if (action === "keep") {
    if (!admin) return json({ error: "Not allowed." }, 403);
    await keep(env, one.id);
    return json({ ok: true });
  }
  if (action === "top") return putTop(env, body, one, admin);
  if (action === "warn") return warn(env, me, body, one, admin);
  if (action === "delete") {
    if (one.by !== me.id && !admin) return json({ error: "Not allowed." }, 403);
    await dropPost(env, one);
    return json({ ok: true });
  }
  return report(env, me, one, body);
}

/* ---- The Feed tab ---- */

async function describe(env, request) {
  const read = await reader(env, request, null, true);
  const full = async (id, extra) => {
    const one = await loadPost(env, id);
    const shown = await read.open(one);
    // the panel shows a GIF like a picture
    const still = shown && shown.video && shown.video.pic;
    const pics = still
      ? [{ src: still }, ...(shown.pics || [])]
      : shown && shown.gif
        ? [{ src: shown.gif.url }]
        : shown && shown.pics;
    return shown && { ...shown, pics, account: one.by, ...extra };
  };
  const [reported, { off, hide }, media, page] = await Promise.all([
    waiting(env),
    feedSettings(env, true),
    describeMedia(env),
    env.ASSET_STORE.list({ prefix: ALL, limit: 60, include: ["customMetadata"] }),
  ]);
  return {
    off,
    media,
    hide,
    reports: (
      await Promise.all(
        reported.map(({ one, count, reasons }) => full(one.id, { reported: count, reasons }))
      )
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

  if (route === "feed/open")
    await change(env, SETTINGS, {}, (data) => void (data.off = body.open !== true));
  else if (route === "feed/media") {
    const wanted = readChange(body);
    if (wanted.error) return json({ error: wanted.error }, 400);
    const details = await change(env, SETTINGS, {}, (data) => changeMedia(data, wanted));
    const summary = TYPES[wanted.type].name + " in the Feed changed";
    if (details) await logChange(env, { kind: "feed", summary, details, from: whoFrom(request) });
  } else if (route === "feed/delete") {
    const one = await loadPost(env, String(body.id || ""));
    if (one) await dropPost(env, one);
  } else if (route === "feed/hide") {
    if (!goodHide(body.at)) return json({ error: "Use 0 to " + HIDE_MOST + "." }, 400);
    const { hide } = await feedSettings(env, true);
    await setHide(env, body.at);
    const said = (n) => (n ? "after " + n + (n === 1 ? " report" : " reports") : "never");
    if (hide !== body.at)
      await logChange(env, {
        kind: "feed",
        summary: "Hiding reported posts changed",
        details: [said(hide) + " \u2192 " + said(body.at)],
        from: whoFrom(request),
      });
  } else if (route === "feed/keep") {
    await keep(env, String(body.id || ""));
  } else return json({ error: "Not found" }, 404);
  return json(await describe(env, request));
}
