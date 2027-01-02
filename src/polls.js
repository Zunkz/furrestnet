// Polls in posts, see feed.js.
//   POST /api/feed/vote   { id, answer }   answer: its place in the list. Once, and it stays.
//
// The post has { answers, ends }. In R2, under accounts/feed/:
//   polls/<post>.json          { votes: { <account>: <place> }, before }; "before": counts from a
//                              restored backup, which has no names
//   voted/<account>/<post>     an empty file, to find someone's votes when the account is deleted
// Who voted for what never leaves this file: show() is the only way out, and only counts.
import { change, json, readJson, write } from "./accounts.js";

const FEED = "accounts/feed/";
const POLLS = FEED + "polls/";
export const VOTED = FEED + "voted/"; // left out of backups

const LETTERS = 40;
const DAYS = [1, 3, 7];

const pollKey = (id) => POLLS + id + ".json";
const votedKey = (who, id) => VOTED + who + "/" + id;

/* What is stored in the post for { answers, days }, or { error }. "clean" is feed.js's cleanText. */
export function readPoll(raw, text, clean) {
  if (!text) return { error: "Write a question first." };
  const given = raw && Array.isArray(raw.answers) ? raw.answers.slice(0, 5) : [];
  const answers = given.map((one) => clean(one).replace(/\s+/g, " ")).filter(Boolean);
  if (answers.length < 2 || answers.length > 4) return { error: "A poll has 2 to 4 answers." };
  if (answers.some((one) => [...one].length > LETTERS))
    return { error: "Answers can be " + LETTERS + " characters at most." };
  if (new Set(answers.map((one) => one.toLowerCase())).size < answers.length)
    return { error: "Two answers are the same." };
  if (!DAYS.includes(raw.days)) return { error: "Bad request." };
  return { poll: { answers, ends: Date.now() + raw.days * 86400000 } };
}

export const startPoll = (env, id) => write(env, pollKey(id), { votes: {} });

function count(data, places) {
  const counts = Array.from({ length: places }, (_, at) => (data.before || [])[at] || 0);
  for (const place of Object.values(data.votes || {})) if (place < places) counts[place]++;
  return counts;
}

// "counts" only for who may see them: after voting, for the author, or when it ended
function show(post, data, me, had) {
  const { answers, ends } = post.poll;
  const counts = count(data, answers.length);
  const votes = data.votes || {};
  const voted = me && Object.hasOwn(votes, me.id) ? votes[me.id] : undefined;
  const mine = !!me && post.by === me.id;
  return {
    answers,
    ends,
    total: counts.reduce((sum, one) => sum + one, 0),
    voted,
    counts: mine || had || voted !== undefined || Date.now() >= ends ? counts : undefined,
  };
}

/* For a post that is shown: undefined without a poll, and then nothing is read */
export async function pollOf(env, post, me) {
  if (!post.poll) return undefined;
  const saved = await readJson(env, pollKey(post.id));
  const data = saved ? saved.data : {};
  // voted before the backup: which answer isn't known any more, but they can see the results
  const had = !!me && !!data.before && !!(await env.ASSET_STORE.head(votedKey(me.id, post.id)));
  return show(post, data, me, had);
}

// many at once: the file takes one write a second, so a lost race waits and tries again
async function changePoll(env, id, fn) {
  for (let round = 0; ; round++) {
    try {
      return await change(env, pollKey(id), {}, (data) => (data.votes ? fn(data) : false));
    } catch (err) {
      if (round === 2) throw err;
      await new Promise((done) => setTimeout(done, 200 + Math.random() * 1200));
    }
  }
}

export async function vote(env, me, body, post) {
  if (!post || !post.poll) return json({ error: "That poll is gone." }, 404);
  if (post.by === me.id) return json({ error: "That's your poll." }, 403);
  const place = body.answer;
  if (!Number.isInteger(place) || place < 0 || place >= post.poll.answers.length)
    return json({ error: "Bad request." }, 400);
  if (Date.now() < post.poll.ends) {
    let gone = true;
    // after a backup the votes have no names, this still says who had one
    const had = await env.ASSET_STORE.head(votedKey(me.id, post.id));
    await write(env, votedKey(me.id, post.id), {});
    try {
      await changePoll(env, post.id, (data) => {
        gone = false;
        if (Object.hasOwn(data.votes, me.id) || (had && data.before)) return false; // the first one stays
        data.votes[me.id] = place;
      });
    } catch (_) {
      return json({ error: "Too many votes right now. Try again." }, 503);
    }
    if (gone) {
      await env.ASSET_STORE.delete(votedKey(me.id, post.id));
      return json({ error: "That poll is gone." }, 404);
    }
  }
  return json({ poll: await pollOf(env, post, me) });
}

/* The files that go when these posts do */
export async function pollKeys(env, posts) {
  const keys = [];
  for (const post of posts) {
    if (!post.poll) continue;
    const saved = await readJson(env, pollKey(post.id));
    keys.push(pollKey(post.id));
    for (const who of Object.keys((saved && saved.data.votes) || {}))
      keys.push(votedKey(who, post.id));
  }
  return keys;
}

/* When an account is deleted */
export async function forgetVotes(env, who) {
  const prefix = VOTED + who + "/";
  let page;
  do {
    // from the start each time: what was listed is gone by then
    page = await env.ASSET_STORE.list({ prefix, limit: 500 });
    const keys = page.objects.map((obj) => obj.key);
    for (let at = 0; at < keys.length; at += 10)
      await Promise.all(
        keys
          .slice(at, at + 10)
          .map((key) =>
            changePoll(env, key.slice(prefix.length), (data) =>
              Object.hasOwn(data.votes, who) ? void delete data.votes[who] : false
            )
          )
      );
    if (keys.length) await env.ASSET_STORE.delete(keys);
  } while (page.truncated);
}

/* A poll's file as it goes into a backup: the counts, without who. Null for any other file. */
export async function namelessPoll(obj) {
  if (!obj.key.startsWith(POLLS)) return null;
  const data = await obj.json();
  return JSON.stringify({ votes: {}, before: count(data, 4) });
}
