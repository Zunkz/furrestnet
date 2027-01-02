// Notifications for the Feed. feed.js calls this and answers these with it:
//   GET  /api/feed/notes?before=<cursor>
//   GET  /api/feed/unread     { count }, 30 at most
//   POST /api/feed/seen       { at }  everything up to then was seen; without "at", all of it
//
// In R2:
//   accounts/feed/notes/<whose>/<id>   one empty file each, with
//                                      k: follow, like, repost, quote, reply, tag or in (tagged
//                                      in its pictures or video), f: who did it,
//                                      p: their post, o: the liked or reposted post
//   accounts/feed/seen/<whose>.json    { at }
// What causes a notice keeps "<whose>/<id>" of it under "noted", so undoing it finds the file, and
// doing it again soon doesn't make a new one.
import { json, loadUser, readJson, write } from "./accounts.js";
import { forgetDevices, tellDevices } from "./push.js";

const NOTES = "accounts/feed/notes/";
const SEEN = "accounts/feed/seen/";

const DAY = 86400000;
const AGAIN = 30 * DAY; // undone and done again within this: the same notice, at its old place
const KEEP_DAYS = 90;
const KEEP = 500;
const UNREAD = 30;
const GROUPS = 25; // on one page
const FACES = 3;
const TOGETHER = 3 * DAY; // likes of one post within this are one line

const LAST = 36 ** 9 - 1;
const ID = /^[0-9a-z]{13}$/;
const idAt = (at) => (LAST - at).toString(36).padStart(9, "0");
const timeOf = (id) => LAST - parseInt(id.slice(0, 9), 36);
const newId = () =>
  idAt(Date.now()) +
  [...crypto.getRandomValues(new Uint8Array(4))].map((b) => (b % 36).toString(36)).join("");

/* ---- Making and taking back ---- */

/* The notice "name" (like "like-<account>") of a post or a list of follows: "<whose>/<id>", or ""
   when there is none. Call it inside change(), it writes in "one". */
export function noteFor(one, name, from, to, on) {
  if (from === to) return "";
  const noted = one.noted || (one.noted = {});
  const had = noted[name];
  if (had && (!on || timeOf(had.slice(-13)) > Date.now() - AGAIN)) return had;
  return on ? (noted[name] = to + "/" + newId()) : "";
}

/* about: { k, f, p, o }. Never fails: a like counts even when nobody can be told. */
export async function notify(env, note, about) {
  if (!note) return;
  try {
    const customMetadata = Object.fromEntries(Object.entries(about).filter(([, value]) => value));
    await env.ASSET_STORE.put(NOTES + note, "{}", {
      httpMetadata: { contentType: "application/json" },
      customMetadata,
    });
    // after the answer, so nobody waits for it
    const told = tellDevices(env, note, about, timeOf(note.slice(-13)));
    if (env.later) env.later(told);
    else await told;
    // someone who never looks doesn't pile them up
    if (Math.random() < 0.02) await tidy(env, note.slice(0, note.indexOf("/")));
  } catch (_) {}
}

export async function takeBack(env, note) {
  if (note) await env.ASSET_STORE.delete(NOTES + note).catch(() => {});
}

/* For a new post, before it is saved: who hears of it, each of them once */
export function notesFor(post, managers = []) {
  const about = [
    post.to && [post.to.by, "reply"],
    post.quote && [post.quote.by, "quote"],
    ...Object.values(post.tags || {}).map((id) => [id, "tag"]),
    ...(post.in || []).map((id) => [id, "in"]),
    ...managers.map((id) => [id, "tag"]), // of the artists in it
  ].filter(Boolean);
  const told = new Set();
  const notes = [];
  for (const [who, k] of about) {
    if (told.has(who)) continue;
    told.add(who);
    const note = noteFor(post, "post-" + who, post.by, who, true);
    if (note) notes.push([note, { k, f: post.by, p: post.id }, "post-" + who]);
  }
  return notes;
}

/* The files of all notices that came from this post or from the likes and reposts of it */
export const noteKeys = (one) => Object.values(one.noted || {}).map((note) => NOTES + note);

async function tidy(env, id) {
  const page = await env.ASSET_STORE.list({ prefix: NOTES + id + "/", limit: 1000 });
  const old = page.objects
    .map((obj) => obj.key)
    .filter((key, at) => at >= KEEP || timeOf(key.slice(-13)) < Date.now() - KEEP_DAYS * DAY);
  if (old.length) await env.ASSET_STORE.delete(old);
}

/* When an account is deleted */
export async function forgetNotes(env, id) {
  let more = true;
  while (more) {
    const page = await env.ASSET_STORE.list({ prefix: NOTES + id + "/", limit: 1000 });
    if (page.objects.length) await env.ASSET_STORE.delete(page.objects.map((obj) => obj.key));
    more = page.truncated;
  }
  await env.ASSET_STORE.delete(SEEN + id + ".json");
  await forgetDevices(env, id);
}

/* ---- Reading ---- */

const seenBy = async (env, id) => {
  const saved = await readJson(env, SEEN + id + ".json");
  return (saved && Number(saved.data.at)) || 0;
};

// hidden: the accounts this one blocked or muted, or that blocked it
export async function unread(env, me, hidden, more) {
  const [seen, page] = await Promise.all([
    seenBy(env, me.id),
    env.ASSET_STORE.list({
      prefix: NOTES + me.id + "/",
      limit: hidden.size ? 200 : UNREAD,
      include: ["customMetadata"],
    }),
  ]);
  // what the page leaves out doesn't count: too old, or by someone who is gone
  const since = Math.max(seen, Date.now() - KEEP_DAYS * DAY);
  const by = page.objects
    .filter((obj) => timeOf(obj.key.slice(-13)) > since)
    .map((obj) => (obj.customMetadata || {}).f)
    .filter((id) => !hidden.has(id))
    .slice(0, UNREAD);
  const users = await Promise.all([...new Set(by)].map((id) => id && loadUser(env, id)));
  const there = new Set(users.filter((user) => user && !user.banned).map((user) => user.id));
  return json({ count: by.filter((id) => there.has(id)).length, ...more });
}

export async function markSeen(env, me, body) {
  const asked = Number(body.at) || 0;
  const at = asked > 0 ? Math.min(asked, Date.now()) : Date.now();
  if (at > (await seenBy(env, me.id))) await write(env, SEEN + me.id + ".json", { at });
  await tidy(env, me.id).catch(() => {});
  return json({ ok: true });
}

/* read: what feed.js shows posts and people with; tools: { follows, loadPost, mine } */
export async function listNotes(env, url, me, read, tools) {
  const now = Date.now(); // what comes after this may not be in the answer
  const before = url.searchParams.get("before") || "";
  const follows = new Set(tools.follows);
  const seen = await seenBy(env, me.id);
  const prefix = NOTES + me.id + "/";
  const oldest = Date.now() - KEEP_DAYS * DAY;

  let after = ID.test(before) ? before : "";
  let more = true;
  const notes = [];

  // one look can leave nothing to show, when all of it is about deleted posts
  for (let looks = 0; more && !notes.length && looks < 4; looks++) {
    const groups = [];
    for (let lists = 0; more && groups.length < GROUPS && lists < 4; lists++) {
      const page = await env.ASSET_STORE.list({
        prefix,
        startAfter: after ? prefix + after : undefined,
        limit: 200,
        include: ["customMetadata"],
      });
      more = page.truncated;
      for (const obj of page.objects) {
        const id = obj.key.slice(-13);
        const note = { id, at: timeOf(id), ...(obj.customMetadata || {}) };
        if (note.at < oldest) {
          more = false;
          break;
        }
        if (note.k && !read.sides.hidden.has(note.f)) {
          const key = { like: "like" + note.o, repost: "repost" + note.o, follow: "follow" }[
            note.k
          ];
          const group =
            key &&
            groups.find(
              (one) =>
                one.key === key && one.at - note.at < TOGETHER && one.at > seen === note.at > seen
            );
          if (group) {
            if (!group.who.includes(note.f)) group.who.push(note.f);
          } else {
            if (groups.length === GROUPS) {
              more = true;
              break;
            }
            groups.push({ ...note, key, who: [note.f] });
          }
        }
        after = id;
      }
    }
    notes.push(
      ...(await Promise.all(groups.map((group) => draw(group, follows, read, tools)))).filter(
        Boolean
      )
    );
  }
  return json({ notes, next: more && after ? after : "", seen, now, me: tools.mine });
}

// null when nobody or nothing of it is left
async function draw(group, follows, read, tools) {
  const by = [];
  let gone = 0;
  let one = "";
  for (const id of group.who) {
    if (by.length === FACES) break;
    const user = await read.person(id);
    if (!user || user.banned) gone++;
    else {
      by.push(read.who(user));
      one = id;
    }
  }
  if (!by.length) return null;
  const note = {
    id: group.id,
    at: group.at,
    kind: group.k,
    by,
    more: group.who.length - gone - by.length,
  };

  if (group.k === "follow") {
    if (by.length === 1 && !note.more) note.followed = follows.has(one);
    return note;
  }
  if (group.o) {
    const post = await tools.loadPost(group.o);
    const author = post && (await read.person(post.by));
    return (
      author && {
        ...note,
        about: {
          name: author.name,
          num: post.num,
          text: post.text,
          has: post.gif ? "GIF" : added(post),
        },
      }
    );
  }
  const post = await read.show(await tools.loadPost(group.p));
  return post && { ...note, post };
}

const added = (post) =>
  (post.pictures || post.pics || post.images || []).length
    ? "Pictures"
    : post.song
      ? "Song"
      : post.artist
        ? "Artist"
        : post.event
          ? "Event"
          : post.poll
            ? "Poll"
            : post.sound
              ? "Audio"
              : post.video
                ? "Video"
                : "";
