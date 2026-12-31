// People tagged in the pictures or the video of a post. feed.js uses this.
// A post keeps their accounts under "in", so a new username or display name shows up by itself.
import { userNamed } from "./accounts.js";

const MOST = 10; // in one post
const LOOKS = 30; // names looked up for that

/* names: what the browser sent; blocked: who the writer blocked, and who blocked them */
export async function tagPeople(env, names, blocked) {
  if (!Array.isArray(names)) return [];
  const asked = names
    .filter((name) => typeof name === "string")
    .map((name) => name.trim().replace(/^@/, "").toLowerCase());
  const users = await Promise.all(
    [...new Set(asked)].slice(0, LOOKS).map((name) => userNamed(env, name))
  );
  const ids = users
    .filter((user) => user && !user.banned && !blocked.has(user.id))
    .map((user) => user.id);
  return [...new Set(ids)].slice(0, MOST); // an old username leads to the same account
}

/* The ones that can be shown now, or undefined. "read" gives { person, who, follow }, see feed.js */
export async function taggedIn(post, me, blocked, { person, who, follow }) {
  const users = await Promise.all(
    (post.in || []).map((id) => (blocked.has(id) ? null : person(id)))
  );
  const people = await Promise.all(
    users
      .filter((user) => user && !user.banned)
      .map(async (user) => ({
        ...who(user),
        followed: await follow(user.id),
        mine: (!!me && me.id === user.id) || undefined,
      }))
  );
  return people.length ? people : undefined;
}
