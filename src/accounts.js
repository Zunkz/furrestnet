// Visitor accounts: sign in with Discord or Google, then manage the artists you requested.
//   GET  /login/<discord|google|fluxer>      off to the provider; /login/<provider>/callback back
//   GET  /api/account                        who is signed in
//   GET  /api/account/me                     only their name and picture, for the menu
//   POST /api/account/create                 { name, old }  picks the username, makes the account
//   POST /api/account/logout                 { all }
//   POST /api/account/delete
//   POST /api/account/kind                   { kind, artist? }  listener or artist; moving up is a request,
//                                             "artist" is the card of someone who becomes one
//   POST /api/account/favorite               { artist, on }
//   POST /api/account/unlink                 { artist }  stops managing it
//   POST /api/account/picture                { kind, data }  kind: icon or banner; no data removes it
//   POST /api/account/claim                  { artist }  asks to manage an artist in the index
//   POST /api/account/profile                { display, pronouns, bio, place, web, sections, ring, links, pin, favorites }  only what
//                                            is sent changes; an empty display goes back to the username
//   POST /api/account/rename                 { name }  a new username; the old one keeps leading here
//   POST /api/account/unlogin                { p }  removes a login, never the last way in
//   POST /api/account/code                   makes a new recovery code, shown this once
//   POST /api/account/recover                { name, code }  logs in with it, until there is a new one
//   GET  /join/<code>                        an invite link: one new account, even while closed
//   GET  /login                              the login window, also for people without the button
//   GET  /api/user/icon, /api/user/banner    ?name=&v=  their pictures
//   GET  /api/user?name=                     a public profile
//   /api/admin/accounts...                   the Accounts tab
// Until it is opened in the Accounts tab, all of this only works for someone logged in as admin,
// and for accounts made with an invite link. Only the profiles are open to everyone.
// Accounts made in the Accounts tab start with a recovery code; only a hash of it is kept.
// For the other logins it needs DISCORD_CLIENT_ID + DISCORD_CLIENT_SECRET and/or GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET.
//
// Nothing personal is kept: only the provider's account number, never a name, email or picture.
// In R2, all under accounts/:
//   settings.json         { open }
//   users/<id>.json       { id, name, display, kind, icon, banner, waiting, created, epoch, banned, invited, logins: [{ p, id }],
//                           sections, ring, links, pin, code, renamed, was, pronouns, bio, verified,
//                           media: see limits.js,
//                           suspended: { at, until } }  "banned" is true then too, so all of it is
//                           out of sight; "until" 0 is until an admin ends it
//   pics/<id>-<kind>      their pictures, as jpeg
//   pics/<id>-<kind>-gif  the same one moving, for their profile ("moves" says if there is one)
//   pics/<id>-<kind>-<v>  a new one the admin has not looked at yet ("waiting" holds its v)
//   names/<name>          { id }   one file per username, so nobody can get one twice
//   logins/<p>-<number>   { id }
//   owners.json           { "<artist, lower case>": { id, name } }
//   badges.json           { list: [{ id, text, note, color, auto }], given: { "<account>": ["<badge>"] } }
//   kinds.json            { "<account>": { kind, at, artist? } }   asked to become an artist
//   favs/<id>.json        { list: [artist] }   newest first
//   claims.json           { "<account>|<artist>": { id, artist, at } }   waiting for an answer
//   invites/<hash>.json   { until, used }   the code itself is only in the link
//   sessions/<hash>.json  { user, epoch, until } or { signup, until }
import { blockChecker } from "./blocklist.js";
import { sameSite } from "./forms.js";
import { clear, spent, take, waitText } from "./guard.js";
import { logChange, whoFrom } from "./history.js";
import { changeMedia, describeMedia, limitsFor, readChange, TYPES } from "./limits.js";
import { liveRows } from "./artists.js";
import { oddIn, tidyBio, tidyName } from "./names.js";
import { imageSize, isLight, sanitizeImage } from "./sanitize.js";
import { loadProfiles, songKey } from "./profiles.js";
import { forgetSender } from "./submissions.js";
import { eventsOf, forgetOwner, renameOwner } from "./events.js";
import { sidesOf } from "./blocks.js";
import { fansOf, forgetPosts } from "./feed.js";

export const ACCOUNTS = "accounts/";
const USERS = ACCOUNTS + "users/";
const NAMES = ACCOUNTS + "names/";
const LOGINS = ACCOUNTS + "logins/";
export const SESSIONS = ACCOUNTS + "sessions/";
export const INVITES = ACCOUNTS + "invites/";
const BADGES = ACCOUNTS + "badges.json";
const BADGES_EACH = 8;
const BADGES_MAX = 100;
const NO_BADGE = ["That badge is gone.", 404];
const KIND_ASKS = ACCOUNTS + "kinds.json";
const favKey = (id) => ACCOUNTS + "favs/" + id + ".json";
const FAVS_EACH = 300;
const CLAIMS = ACCOUNTS + "claims.json";
const OWNERS = ACCOUNTS + "owners.json";
const SETTINGS = ACCOUNTS + "settings.json";

const DAY = 864e5;
const SESSION = 30 * DAY;
const SIGNUP = DAY / 24; // to pick a username
const INVITE = 7 * DAY;
const CLAIMS_EACH = 20; // waiting at once
const RENAME = 30 * DAY; // between two new usernames
const STATE = 600000; // to come back from Discord or Google

const NAME = /^(?=.*[a-z0-9])[a-z0-9_]{3,20}$/i;
const LOOKUP = /^[a-z0-9_-]{3,20}$/; // lower case; "-" was allowed for a while
const RESERVED =
  /^(admin|administrator|furrest|the-?furrest|furry-?radio|staff|mod|moderator|owner|official|support|system|discord|google|fluxer|account|login|status|null|undefined)s?$/i;

const PROVIDERS = {
  discord: {
    label: "Discord",
    keys: ["DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET"],
    auth: "https://discord.com/oauth2/authorize",
    token: "https://discord.com/api/oauth2/token",
    me: "https://discord.com/api/users/@me",
    revoke: "https://discord.com/api/oauth2/token/revoke",
    scope: "identify",
  },
  google: {
    label: "Google",
    keys: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    auth: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scope: "openid",
  },
  // works like Discord's; docs.fluxer.com/http-api/oauth2
  fluxer: {
    label: "Fluxer",
    keys: ["FLUXER_CLIENT_ID", "FLUXER_CLIENT_SECRET"],
    auth: "https://fluxer.com/oauth2/authorize",
    token: "https://fluxer.com/api/v1/oauth2/token",
    me: "https://fluxer.com/api/v1/oauth2/userinfo",
    revoke: "https://fluxer.com/api/v1/oauth2/token/revoke",
    scope: "identify",
  },
};

const json = (obj, status = 200, headers) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });

const lower = (s) => String(s).toLowerCase();
const enc = new TextEncoder();

/* ---- Small tools ---- */

const AGAIN = ".2"; // ends the "state" of a second try
const base64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const sha = (text) => crypto.subtle.digest("SHA-256", enc.encode(text));

const hmacKey = (env) =>
  crypto.subtle.importKey(
    "raw",
    enc.encode("accounts|" + env.ADMIN_PASSWORD + "|" + (env.ADMIN_SECRET || "")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );

async function seal(env, data) {
  const body = base64url(enc.encode(JSON.stringify(data)));
  return (
    body + "." + base64url(await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(body)))
  );
}

const unbase = (text) =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function unseal(env, text) {
  try {
    const [body, mac] = String(text).split(".");
    const ok = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(env),
      unbase(mac),
      enc.encode(body)
    );
    const data = ok && JSON.parse(new TextDecoder().decode(unbase(body)));
    return data && data.until > Date.now() ? data : null;
  } catch (_) {
    return null;
  }
}

// On https the "__Host-" prefix keeps other subdomains from setting or replacing the cookie
const cookieName = (request, name) =>
  (new URL(request.url).protocol === "https:" ? "__Host-" : "") + "furrest_" + name;

function readCookie(request, name) {
  const wanted = cookieName(request, name) + "=";
  const found = (request.headers.get("cookie") || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(wanted));
  return found ? found.slice(wanted.length) : "";
}

const setCookie = (request, name, value, ms) =>
  cookieName(request, name) +
  "=" +
  value +
  "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
  Math.floor(ms / 1000) +
  (new URL(request.url).protocol === "https:" ? "; Secure" : "");

async function readJson(env, key) {
  const obj = await env.ASSET_STORE.get(key);
  return obj ? { data: await obj.json(), etag: obj.etag } : null;
}

const write = (env, key, data, extra) =>
  env.ASSET_STORE.put(key, JSON.stringify(data), {
    httpMetadata: { contentType: "application/json" },
    ...extra,
  });

// false when the file is there already
const claim = async (env, key, data) =>
  !!(await write(env, key, data, { onlyIf: { etagDoesNotMatch: "*" } }));

// "meta" gives the details to keep with the file
async function change(env, key, empty, fn, meta) {
  for (let tries = 0; tries < 6; tries++) {
    const old = await readJson(env, key);
    const data = old ? old.data : empty;
    const result = fn(data);
    if (result === false) return false;
    const saved = await write(env, key, data, {
      onlyIf: old ? { etagMatches: old.etag } : { etagDoesNotMatch: "*" },
      ...(meta ? { customMetadata: meta(data) } : {}),
    }).catch(() => null);
    if (saved) return result === undefined ? true : result;
    await new Promise((done) => setTimeout(done, 300));
  }
  throw new Error("busy");
}

/* ---- Who may use it ---- */

const ready = (env, p) => PROVIDERS[p].keys.every((key) => env[key]);
const works = (env) => !!(env.ASSET_STORE && env.ADMIN_PASSWORD);
const available = (env) =>
  env.ASSET_STORE && env.ADMIN_PASSWORD ? Object.keys(PROVIDERS).filter((p) => ready(env, p)) : [];

/* The privacy page without the logins that aren't set up */
export function onlyLogins(res, env) {
  const has = available(env);
  return new HTMLRewriter()
    .on("[data-provider]", {
      element(el) {
        const wanted = el.getAttribute("data-provider").split(" ");
        if (wanted.some((p) => has.includes(p))) el.removeAttribute("data-provider");
        else el.remove();
      },
    })
    .transform(res);
}

let settings = { at: 0, open: false };

async function isOpen(env, force) {
  if (force || Date.now() - settings.at > 15000) {
    const saved = await readJson(env, SETTINGS).catch(() => null);
    const data = (saved && saved.data) || {};
    settings = { at: Date.now(), open: data.open === true };
  }
  return settings.open;
}

const allowed = async (env, isAdmin) => (await isOpen(env)) || (await isAdmin());

export const isLoginPage = (url) => /^\/login\/?$/.test(url.pathname);

/* The login buttons this visitor gets, "" for none */
export async function loginsFor(request, env, isAdmin) {
  if (!works(env)) return "";
  const yes =
    isLoginPage(new URL(request.url)) ||
    readCookie(request, "known") ||
    (await allowed(env, isAdmin)) ||
    (await inviteOf(request, env)) ||
    (await isInvited(request, env));
  return yes ? [...available(env), "code"].join(" ") : "";
}

/* ---- Invite links ---- */

const inviteKey = async (code) => INVITES + base64url(await sha(code)) + ".json";
const usable = (invite) => !!invite && !invite.used && invite.until > Date.now();

// where the invite this browser came in with is saved, or "" when it can't be used any more
async function inviteOf(request, env) {
  const code = readCookie(request, "invite");
  if (!/^[\w-]{43}$/.test(code)) return "";
  const key = await inviteKey(code);
  const found = await readJson(env, key);
  return found && usable(found.data) ? key : "";
}

const isInvited = async (request, env) => {
  const user = await signedIn(request, env);
  return !!user && user.invited === true;
};

// Opening the link uses nothing up, or a chat app's link preview would
async function join(request, env, code) {
  const tries = await take(env, request, "join", { max: 30, minutes: 60 });
  if (!tries.ok) return go("/?account=wait");
  const found = /^[\w-]{43}$/.test(code) ? await readJson(env, await inviteKey(code)) : null;
  if (!found || !usable(found.data)) return go("/?account=invite");
  return go("/?account=join", [setCookie(request, "invite", code, STATE * 6)]);
}

// "known" only shows the login button; the account still has to be one that may come in
export const known = (request) => setCookie(request, "known", "1", 365 * DAY);

/* ---- Sessions ---- */

const sessionKey = async (token) => SESSIONS + base64url(await sha(token)) + ".json";

async function startSession(request, env, data, ms) {
  const token = random();
  const until = Date.now() + ms;
  await write(
    env,
    await sessionKey(token),
    { ...data, until },
    { customMetadata: { until: String(until) } }
  );
  return setCookie(request, "user", token, ms);
}

/* Deletes sessions that ran out, or with "all" every one of them */
export async function sweepSessions(env, all) {
  let cursor;
  do {
    const page = await env.ASSET_STORE.list({
      prefix: SESSIONS,
      cursor,
      include: ["customMetadata"],
    });
    const old = page.objects
      .filter((obj) => all || !(Number((obj.customMetadata || {}).until) > Date.now()))
      .map((obj) => obj.key);
    if (old.length) await env.ASSET_STORE.delete(old);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}

// Asked for several times while one request is answered, but looked up once
const sessions = new WeakMap();
const signedInAs = new WeakMap();
function once(kept, request, fn) {
  if (!kept.has(request)) kept.set(request, fn());
  return kept.get(request);
}

const readSession = (request, env) => once(sessions, request, () => findSession(request, env));

async function findSession(request, env) {
  const token = readCookie(request, "user");
  if (!/^[\w-]{43}$/.test(token)) return null;
  const key = await sessionKey(token);
  const found = await readJson(env, key);
  if (!found) return null;
  if (!(found.data.until > Date.now())) {
    await env.ASSET_STORE.delete(key);
    return null;
  }
  return { key, ...found.data };
}

/* The R2 key of the login a request comes with, or "" */
export const loginKey = async (request, env) => ((await readSession(request, env)) || {}).key || "";

const userKey = (id) => USERS + id + ".json";
// a suspension that has run out ends by itself
function current(user) {
  const { until } = user.suspended || {};
  if (until && until <= Date.now()) {
    user.banned = false;
    delete user.suspended;
  }
  return user;
}

// what someone reads who can't get in
const outText = ({ suspended }) =>
  suspended
    ? "This account is suspended" +
      (suspended.until
        ? " until " +
          new Date(suspended.until).toLocaleDateString("en-US", { dateStyle: "medium" }) +
          "."
        : ".")
    : "This account is banned.";

const loadUser = async (env, id) => {
  const found = /^[0-9a-f-]{36}$/.test(id || "") ? await readJson(env, userKey(id)) : null;
  return found && current(found.data);
};

const changeUser = (env, user, fn) =>
  change(
    env,
    userKey(user.id),
    user,
    (data) => {
      if (data === user) return false; // deleted in the meantime, don't bring it back
      delete data.pass; // from when there were passwords
      return fn(current(data));
    },
    listing
  );

/* The signed-in account, or null. Banned and logged-out-everywhere sessions don't count. */
export async function accountOf(request, env, isAdmin) {
  if (!env.ASSET_STORE || !readCookie(request, "user")) return null;
  const user = await signedIn(request, env);
  return user && (user.invited || (await allowed(env, isAdmin))) ? user : null;
}

const signedIn = (request, env) => once(signedInAs, request, () => findSignedIn(request, env));

async function findSignedIn(request, env) {
  const session = await readSession(request, env);
  const user = session && session.user && (await loadUser(env, session.user));
  return user && !user.banned && user.epoch === session.epoch ? user : null;
}

/* ---- Signing in ---- */

// only an address on this site
function backTo(raw) {
  const path = String(raw || "");
  return /^\/(?![\/\\])[\w\-./%~!'()*]*$/.test(path) && !path.startsWith("/login") ? path : "/";
}

const go = (to, cookies) => {
  const headers = new Headers({ location: to, "cache-control": "no-store" });
  headers.set("referrer-policy", "no-referrer");
  for (const cookie of cookies || []) headers.append("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
};

// Back on the site. A page of our own in between, because the browser holds back the admin
// cookie on a visit that another site started.
const arrive = (to, cookies) => {
  const headers = new Headers({
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'",
  });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  // backTo() leaves nothing in "to" that would need escaping
  return new Response(
    '<!doctype html><title>Furrest</title><meta http-equiv="refresh" content="0;url=' + to + '">',
    { headers }
  );
};

export async function onLogin(request, env, isAdmin) {
  const url = new URL(request.url);
  if (request.method === "GET" && works(env)) {
    const code = /^\/join\/([^/]+)\/?$/.exec(url.pathname);
    if (code && available(env).length) return join(request, env, code[1]);
  }
  const match = /^\/login\/(discord|google|fluxer)(\/callback)?\/?$/.exec(url.pathname);
  if (request.method !== "GET" || !match || !available(env).includes(match[1])) return null;
  const p = match[1];
  return match[2] ? comeBack(request, env, url, p) : leave(request, env, url, p, isAdmin);
}

// each try has its own, so that a second tap or tab doesn't spoil the first one
const tryOf = (state) =>
  "login_" +
  String(state || "")
    .replace(/\W/g, "")
    .slice(0, 10);

// the ones still there from before, when they get too many for a request
function oldTries(request) {
  const start = cookieName(request, "login_");
  const all = (request.headers.get("cookie") || "")
    .split(";")
    .map((part) => part.trim().split("=")[0])
    .filter((name) => name.startsWith(start) && /^\w+$/.test(name.slice(start.length)));
  if (all.length < 5) return [];
  return all.map((name) => setCookie(request, "login_" + name.slice(start.length), "", 0));
}

async function leave(request, env, url, p, isAdmin) {
  const admin = await isAdmin();
  if (!admin && !(await loginsFor(request, env, isAdmin))) return null;
  const back = backTo(url.searchParams.get("to"));
  await sweepSessions(env).catch(() => {});
  // the account that asked to add this login; without it, signing in never touches another one
  const asking = url.searchParams.has("add") ? await signedIn(request, env) : null;
  if (!asking && url.searchParams.has("add")) return go("/login");
  const tries = await take(env, request, "signin", { max: 20, minutes: 15 });
  if (!tries.ok) return go(back + "?account=wait");

  const provider = PROVIDERS[p];
  const secret = {
    p,
    back,
    admin,
    add: asking ? asking.id : "",
    state: random() + (url.searchParams.has("again") ? AGAIN : ""),
    verifier: random(),
    nonce: random(),
  };
  const query = new URLSearchParams({
    client_id: env[provider.keys[0]],
    redirect_uri: url.origin + "/login/" + p + "/callback",
    response_type: "code",
    scope: provider.scope,
    state: secret.state,
    code_challenge: base64url(await sha(secret.verifier)),
    code_challenge_method: "S256",
  });
  if (p === "google") {
    query.set("nonce", secret.nonce);
    query.set("prompt", "select_account");
  }
  const sealed = await seal(env, { ...secret, until: Date.now() + STATE });
  return go(provider.auth + "?" + query, [
    ...oldTries(request),
    setCookie(request, tryOf(secret.state), sealed, STATE),
  ]);
}

async function comeBack(request, env, url, p) {
  const query = url.searchParams;
  const mark = tryOf(query.get("state"));
  const done = setCookie(request, mark, "", 0);
  const secret = await unseal(env, readCookie(request, mark));
  // "state" ties the answer to this browser, so nobody can be signed in to someone else's account
  if (!secret || secret.p !== p || !query.get("state") || query.get("state") !== secret.state) {
    if (query.get("error")) return arrive("/", [done]);
    // too late, or the browser lost the cookie: once more from the start, where one tap is enough
    const again = !String(query.get("state")).endsWith(AGAIN) && !(await readSession(request, env));
    return arrive(again ? "/login/" + p + "?again=1" : "/?account=lost", [done]);
  }
  // the admin cookie isn't sent along from another site, so this was checked before leaving
  const free = secret.admin || (await isOpen(env, true));
  if (query.get("error") || !query.get("code")) return arrive(secret.back, [done]);

  let who;
  try {
    who = await identity(env, url, p, query.get("code"), secret);
  } catch (err) {
    console.error("sign-in: " + (err && err.message));
    return arrive(secret.back + "?account=failed_" + p, [done]);
  }

  const login = await readJson(env, LOGINS + p + "-" + who.id);
  const user = login && (await loadUser(env, login.data.id));
  const old = await readSession(request, env);

  // "Add Google" on the account card: a second way in
  if (secret.add) {
    const mine = await signedIn(request, env);
    if (mine && !free && !mine.invited) return arrive("/?account=closed", [done]);
    if (login || !mine || mine.id !== secret.add || mine.logins.some((had) => had.p === p))
      return arrive(secret.back + "?account=" + (login ? "used" : "error"), [done]);
    if (await claim(env, LOGINS + p + "-" + who.id, { id: mine.id }))
      await changeUser(env, mine, (data) => void data.logins.push({ p, id: who.id }));
    return arrive(secret.back + "?account=in", [done]);
  }

  if (!free && !(user ? user.invited : await inviteOf(request, env)))
    return arrive("/?account=closed", [done]);

  // an old session never carries over
  if (old) await env.ASSET_STORE.delete(old.key);
  if (user && user.banned) {
    const why = user.suspended ? "suspended_" + user.suspended.until : "banned";
    return arrive(secret.back + "?account=" + why, [done]);
  }
  const cookie = user
    ? await startSession(request, env, { user: user.id, epoch: user.epoch }, SESSION)
    : await startSession(request, env, { signup: { p, id: who.id } }, SIGNUP);
  return arrive(secret.back + "?account=" + (user ? "in" : "new"), [
    done,
    cookie,
    ...(user && user.invited ? [known(request)] : []),
  ]);
}

// { id }: the provider's number for this person. Their name there is never used.
async function identity(env, url, p, code, secret) {
  const provider = PROVIDERS[p];
  const [client, password] = provider.keys.map((key) => env[key]);
  const ask = async (address, options) => {
    const res = await fetch(address, { ...options, signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      const { error } = await res.json().catch(() => ({}));
      throw new Error(p + " answered " + res.status + " " + String(error).slice(0, 60));
    }
    return res.json();
  };
  const tokens = await ask(provider.token, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: url.origin + "/login/" + p + "/callback",
      client_id: client,
      client_secret: password,
      code_verifier: secret.verifier,
    }),
  });

  if (p === "google") {
    // straight from Google over https, so the signature needs no check; who it is for does
    const claims = JSON.parse(
      new TextDecoder().decode(unbase(String(tokens.id_token).split(".")[1]))
    );
    if (
      !/^(https:\/\/)?accounts\.google\.com$/.test(claims.iss) ||
      claims.aud !== client ||
      !(claims.exp * 1000 > Date.now()) ||
      claims.nonce !== secret.nonce ||
      !/^\d{1,64}$/.test(claims.sub)
    )
      throw new Error("google sent an unusable token");
    return { id: claims.sub };
  }

  const me = await ask(provider.me, {
    headers: { authorization: "Bearer " + tokens.access_token },
  });
  // not needed any more
  await fetch(provider.revoke, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      token: tokens.access_token,
      client_id: client,
      client_secret: password,
    }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});
  if (me.bot || !/^\d{1,30}$/.test(me.id)) throw new Error(p + " sent no account");
  return { id: me.id };
}

/* ---- Artists and their owners ---- */

const loadOwners = async (env) => ((await readJson(env, OWNERS)) || { data: {} }).data;

/* Is this artist linked to this account? */
export async function owns(env, user, artist) {
  const owner = user && (await loadOwners(env))[lower(artist)];
  return !!owner && owner.id === user.id;
}

/* The profile behind an artist's card, "" for none or when that account hides its artists */
export async function managerOf(env, artist) {
  const owner = (await loadOwners(env))[lower(artist)];
  const user = owner && (await loadUser(env, owner.id));
  return user && !user.banned && !sectionsOf(user).hidden.includes("artists") ? user.name : "";
}

/* The accounts behind these artists (lower-case names), for telling them something */
export async function managersOf(env, keys) {
  const owners = await loadOwners(env);
  const ids = [...new Set(keys.map((key) => (owners[key] || {}).id).filter(Boolean))];
  const users = await Promise.all(ids.map((id) => loadUser(env, id)));
  return ids.filter((_, at) => users[at] && !users[at].banned);
}

/* Links an artist to an account; without one the old link goes. True when it is linked now. */
// Gives the artist to an account, or without "id" to nobody. False when the account can't have it.
export async function setOwner(env, url, artist, id) {
  const user = id ? await loadUser(env, id) : null;
  let linked = !!user && !user.banned;
  let before = "";
  const rows = linked ? await liveRows(env, url) : null;
  await change(env, OWNERS, {}, (owners) => {
    if (linked) {
      const has = Object.keys(owners).filter((key) => owners[key].id === id && rows.has(key));
      const others = has.filter((key) => key !== lower(artist));
      linked = others.length < LIMITS[kindOf(user.kind, has.length)];
      if (!linked) return false;
      before = (owners[lower(artist)] || {}).id || "";
    }
    if (linked) owners[lower(artist)] = { id: user.id, name: artist };
    else if (owners[lower(artist)]) delete owners[lower(artist)];
    else return false;
  });
  return linked;
}

/* An artist got another name: links, labels, favorites and pinned songs go along */
export async function renameArtist(env, from, to) {
  const [old, now] = [lower(from), lower(to)];
  if (old === now) return;
  await change(env, OWNERS, {}, (owners) => {
    if (!owners[old]) return false;
    if (!owners[now]) owners[now] = { ...owners[old], name: to };
    delete owners[old];
  });
  await change(env, CLAIMS, {}, (claims) => {
    const waiting = Object.keys(claims).filter((key) => lower(claims[key].artist) === old);
    if (!waiting.length) return false;
    for (const key of waiting) {
      const ask = claims[key];
      delete claims[key];
      claims[claimKey(ask.id, to)] ||= { ...ask, artist: to };
    }
  });
  await change(env, KIND_ASKS, {}, (asks) => {
    const waiting = Object.values(asks).filter((ask) => ask.artist && lower(ask.artist) === old);
    if (!waiting.length) return false;
    for (const ask of waiting) ask.artist = to;
  });
  let cursor;
  do {
    const page = await env.ASSET_STORE.list({ prefix: USERS, cursor });
    for (const obj of page.objects) {
      const id = obj.key.slice(USERS.length, -5);
      await change(env, favKey(id), { list: [] }, (data) => {
        if (!data.list.some((one) => lower(one) === old)) return false;
        const has = data.list.some((one) => lower(one) === now);
        data.list = data.list
          .filter((one) => !has || lower(one) !== old)
          .map((one) => (lower(one) === old ? to : one));
      });
      const user = await loadUser(env, id);
      if (user && user.pin && user.pin.artist === old)
        await changeUser(env, user, (data) => {
          if (data.pin && data.pin.artist === old) data.pin.artist = now;
        });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}

// names of the artists that are still in the index
async function artistsOf(env, url, id) {
  const [owners, rows] = await Promise.all([loadOwners(env), liveRows(env, url)]);
  return Object.entries(owners)
    .filter(([key, owner]) => owner.id === id && rows.has(key))
    .map(([key]) => rows.get(key)[0])
    .sort((a, b) => a.localeCompare(b));
}

/* ---- Asking to manage an artist ---- */

const loadClaims = async (env) => ((await readJson(env, CLAIMS)) || { data: {} }).data;
const claimKey = (id, artist) => id + "|" + lower(artist);

async function askFor(request, env, user, wanted) {
  const row = (await liveRows(env, request.url)).get(lower(String(wanted || "").trim()));
  if (!row) return json({ error: "That artist isn't in the index." }, 404);
  if (await owns(env, user, row[0])) return json({ ok: true, mine: true });
  const tries = await take(env, request, "claim", { max: 20, minutes: 60 });
  if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);

  const count = (await artistsOf(env, request.url, user.id)).length;
  const kind = kindOf(user.kind, count);
  const key = claimKey(user.id, row[0]);
  let full = false;
  let over = false;
  await change(env, CLAIMS, {}, (claims) => {
    const mine = Object.values(claims).filter((ask) => ask.id === user.id);
    full = !claims[key] && mine.length >= CLAIMS_EACH;
    over = !claims[key] && mine.length + count >= LIMITS[kind];
    if (full || over || claims[key]) return false;
    claims[key] = { id: user.id, artist: row[0], at: Date.now() };
  });
  if (over) return json({ error: TOO_MANY[kind] }, 400);
  // the answer is the same when someone else manages it: nobody learns that here
  return full ? json({ error: "Too many requests are waiting." }, 429) : json({ ok: true });
}

const dropClaim = (env, key) =>
  change(env, CLAIMS, {}, (claims) => (claims[key] ? void delete claims[key] : false));

const claimsOf = async (env, id) =>
  Object.values(await loadClaims(env))
    .filter((ask) => ask.id === id)
    .map((ask) => ask.artist);

/* ---- Listener or artist ---- */

const loadKindAsks = async (env) => {
  const { data } = (await readJson(env, KIND_ASKS)) || { data: {} };
  return Object.fromEntries(Object.entries(data).filter(([, ask]) => KINDS.includes(ask.kind)));
};

const dropKindAsk = (env, id) =>
  change(env, KIND_ASKS, {}, (asks) => (asks[id] ? void delete asks[id] : false));

// Returns the error to show, or ""
async function setKind(env, url, user, kind) {
  const count = (await artistsOf(env, url, user.id)).length;
  if (count > LIMITS[kind]) return TOO_MANY[kind] + " This account has " + count + ".";
  await changeUser(env, user, (data) => void (data.kind = kind));
  await dropKindAsk(env, user.id);
  return "";
}

// the card an artist wants to be linked to: its name, "" when they say there is none, or null
async function cardFor(env, url, kind, raw) {
  if (kind !== "artist" || !raw) return "";
  const row = (await liveRows(env, url)).get(lower(String(raw).trim()));
  return row ? row[0] : null;
}
const kindAsk = (kind, artist) => ({ kind, at: Date.now(), ...(artist ? { artist } : {}) });

// down is free, up waits for the admin
async function chooseKind(request, env, user, kind, wanted) {
  const count = (await artistsOf(env, request.url, user.id)).length;
  const now = kindOf(user.kind, count);
  if (now === STAFF) return json({ error: "Only the admin can change this." }, 403);
  if (KINDS.indexOf(kind) <= KINDS.indexOf(now)) {
    const problem = await setKind(env, request.url, user, kind);
    return problem ? json({ error: problem }, 400) : json({ ok: true, kind, wanted: "" });
  }
  const artist = await cardFor(env, request.url, kind, wanted);
  if (artist === null) return json({ error: "That artist isn't in the index." }, 404);
  const tries = await take(env, request, "kind", { max: 10, minutes: 60 });
  if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  await change(env, KIND_ASKS, {}, (asks) => void (asks[user.id] = kindAsk(kind, artist)));
  return json({ ok: true, kind: now, wanted: kind });
}

/* ---- Favorite artists ---- */

const loadFavs = async (env, id) =>
  ((await readJson(env, favKey(id))) || { data: { list: [] } }).data.list;

async function favorite(request, env, user, body) {
  const row = (await liveRows(env, request.url)).get(lower(String(body.artist || "")));
  const name = row ? row[0] : String(body.artist || "");
  if (!row && body.on === true) return json({ error: "That artist isn't in the index." }, 404);
  const tries = await take(env, request, "favorite", { max: 200, minutes: 60 });
  if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  let full = false;
  await change(env, favKey(user.id), { list: [] }, (data) => {
    const rest = data.list.filter((one) => lower(one) !== lower(name));
    if (body.on !== true && rest.length === data.list.length) return false;
    full = body.on === true && rest.length >= FAVS_EACH;
    if (full) return false;
    data.list = body.on === true ? [name, ...rest] : rest;
  });
  return full
    ? json({ error: "You have " + FAVS_EACH + " favorites already." }, 400)
    : json({ ok: true });
}

// Puts them in this order. Names that aren't favorites are skipped, ones left out go to the end.
const orderFavs = (env, id, names) =>
  change(env, favKey(id), { list: [] }, (data) => {
    const wanted = names.map(lower);
    const place = (name) => {
      const at = wanted.indexOf(lower(name));
      return at < 0 ? wanted.length : at;
    };
    const list = [...data.list].sort((a, b) => place(a) - place(b));
    if (list.every((name, at) => name === data.list[at])) return false;
    data.list = list;
  });

/* ---- Badges ---- */

// Before the shared list, the file was { "<account>": [{ id, text, note, color }] }.
// Equal badges become one, under the first one's id, so reading it twice gives the same ids.
function asShared(data) {
  if (Array.isArray(data.list) && data.given) {
    for (const badge of data.list) if (badge.auto === "label") badge.auto = "";
    return data;
  }
  const list = [];
  const given = {};
  for (const [account, badges] of Object.entries(data)) {
    const ids = badges.map(({ id, text, note = "", color }) => {
      let same = list.find((b) => b.text === text && b.note === note && b.color === color);
      if (!same) list.push((same = { id, text, note, color }));
      return same.id;
    });
    if (ids.length) given[account] = [...new Set(ids)];
  }
  return { list, given };
}

const loadBadges = async (env) => asShared(((await readJson(env, BADGES)) || { data: {} }).data);

const changeBadges = (env, fn) =>
  change(env, BADGES, {}, (data) => {
    const shared = asShared(data);
    if (fn(shared) === false) return false;
    if (shared === data) return;
    for (const key of Object.keys(data)) delete data[key];
    Object.assign(data, shared);
  });

const badgesOf = ({ list, given }, id) =>
  list.filter((badge) => (given[id] || []).includes(badge.id));

// on a profile the ones for everyone ("auto": "all") come first. What kind of account it is shows
// as a sign beside the name, so the ones for a kind aren't shown.
const badgesFor = (badges, id) => {
  const auto = badges.list.filter((badge) => badge.auto === "all");
  return [
    ...auto,
    ...badgesOf(badges, id).filter((badge) => !auto.includes(badge) && !ALL_KINDS.includes(badge.auto)),
  ];
};

// These three return [error to show, status], or null when it worked

// makes a badge, or with "id" changes one
async function saveBadge(env, body) {
  const text = cleanDisplay(body.text);
  const note = cleanDisplay(body.note);
  const color = lower(body.color);
  if (!text) return ["Give the badge a name.", 400];
  if ([...text].length > 24) return ["Use 24 characters or fewer for the badge.", 400];
  if ([...note].length > 160) return ["Use 160 characters or fewer for the message.", 400];
  if (!/^#[0-9a-f]{6}$/.test(color)) return ["Pick a color.", 400];
  const auto = body.auto === "all" || ALL_KINDS.includes(body.auto) ? body.auto : "";
  let problem = null;
  await changeBadges(env, ({ list }) => {
    problem = null;
    if (body.id) {
      const badge = list.find((had) => had.id === body.id);
      if (badge) return void Object.assign(badge, { text, note, color, auto });
      problem = NO_BADGE;
    } else if (list.length >= BADGES_MAX) {
      problem = ["There are " + BADGES_MAX + " badges already.", 400];
    } else return void list.push({ id: random().slice(0, 8), text, note, color, auto });
    return false;
  });
  return problem;
}

// takes it off every account too
async function deleteBadge(env, id) {
  const done = await changeBadges(env, (badges) => {
    const at = badges.list.findIndex((badge) => badge.id === id);
    if (at < 0) return false;
    badges.list.splice(at, 1);
    for (const [account, ids] of Object.entries(badges.given)) {
      badges.given[account] = ids.filter((had) => had !== id);
      if (!badges.given[account].length) delete badges.given[account];
    }
  });
  return done ? null : NO_BADGE;
}

async function giveBadge(env, account, id, on) {
  let problem = null;
  await changeBadges(env, ({ list, given }) => {
    problem = list.some((badge) => badge.id === id) ? null : NO_BADGE;
    const mine = given[account] || [];
    if (problem || mine.includes(id) === on) return false;
    if (on && mine.length >= BADGES_EACH) {
      problem = ["That account has " + BADGES_EACH + " badges already.", 400];
      return false;
    }
    given[account] = on ? [...mine, id] : mine.filter((had) => had !== id);
    if (!given[account].length) delete given[account];
  });
  return problem;
}

// for an account that gets deleted
const dropBadge = (env, account) =>
  changeBadges(env, ({ given }) => (given[account] ? void delete given[account] : false));

/* ---- The visitor's side ---- */

async function nameProblem(env, name) {
  if (!NAME.test(name)) return "Use 3 to 20 letters, numbers or _.";
  const plain = name.replace(/_/g, "");
  if (RESERVED.test(plain) || /furrest/i.test(plain) || (await blockChecker(env))(name))
    return "That name can't be used.";
  return "";
}

/* What someone is here, lowest first, and how many artists each can manage */
const KINDS = ["listener", "artist"]; // people read "User" for listener
// only the admin hands this one out
const STAFF = "staff";
const ALL_KINDS = [...KINDS, STAFF];
export const staff = (user) => user.kind === STAFF;
const LIMITS = { listener: 0, artist: 2, staff: 20 };
const TOO_MANY = {
  listener: "A user can't manage artists.",
  artist: "A musician can manage up to 2 artists.",
  staff: "Staff can manage up to 20 artists.",
};

// There were labels once; they are artists now and keep the cards they manage.
// Accounts from before there were types go by the artists they have
const kindOf = (kind, count = 0) =>
  ALL_KINDS.includes(kind) ? kind : kind === "label" || count ? "artist" : "listener";

/* The shown name: anything readable, and not unique, so the @username always stands next to it */
// One from before there were rules for it (names.js) isn't shown when it breaks them
export const shownName = (user) =>
  user.display && !oddIn(user.display).length ? user.display : user.name;
// "Fox (@star_fox)", for link previews
export const titleOf = (user) =>
  shownName(user) === user.name ? "@" + user.name : shownName(user) + " (@" + user.name + ")";

const oddProblem = (text) => {
  const odd = oddIn(text);
  return odd.length ? "These characters can't be used: " + odd.slice(0, 6).join(" ") : "";
};

// the check next to a name in the Feed: given by the admin, and for all staff.
// Left out of an answer when there is none
export const checked = (user) => user.verified === true || user.kind === STAFF || undefined;

// their own sign, instead of the check
export const isStaff = (user) => user.kind === STAFF || undefined;

// the music note next to a name: for whom the admin made an artist
export const musician = (user) => kindOf(user.kind) === "artist" || undefined;

function cleanDisplay(raw) {
  return String(raw || "")
    .normalize("NFC")
    .replace(/[\p{C}\p{Zl}\p{Zp}\u115F\u1160\u3164\uFFA0\u2800]/gu, "") // hidden and text-flipping characters
    .replace(/\p{M}{3,}/gu, "") // stacks of accents that spill over the page
    .replace(/\s+/g, " ")
    .trim();
}

async function displayProblem(env, text) {
  if ([...text].length > 30) return "Use 30 characters or fewer.";
  if (!/[\p{L}\p{N}]/u.test(text)) return "Use at least one letter or number.";
  const plain = text.normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "");
  if (RESERVED.test(plain) || /furrest/i.test(plain) || (await blockChecker(env))(text))
    return "That name can't be used.";
  return "";
}

export async function userNamed(env, raw) {
  const name = lower(raw);
  const found = LOOKUP.test(name) ? await readJson(env, NAMES + name) : null;
  return found && loadUser(env, found.data.id);
}

/* The accounts whose name starts with this (or did, before they changed it) */
export async function namesLike(env, start, limit) {
  const page = await env.ASSET_STORE.list({ prefix: NAMES + start, limit });
  const found = await Promise.all(page.objects.map((obj) => readJson(env, obj.key)));
  return found.filter(Boolean).map((one) => one.data.id);
}

// from what the listing knows
const isOut = ({ banned, until }) =>
  banned === "1" && !(Number(until) && Number(until) <= Date.now());

/* Every account that isn't banned, only with what the listing knows. For the search */
export async function accountList(env) {
  const list = [];
  let cursor;
  do {
    const page = await env.ASSET_STORE.list({ prefix: USERS, cursor, include: ["customMetadata"] });
    for (const obj of page.objects) {
      const info = obj.customMetadata || {};
      if (!info.name || isOut(info)) continue;
      list.push({
        id: obj.key.slice(USERS.length, -5),
        name: info.name,
        display: decodeURIComponent(info.display || ""),
        verified: info.verified === "1" || info.kind === STAFF,
      });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor && list.length < 20000);
  return list;
}

// from the Accounts tab; the name may be one that others can't pick
async function createByAdmin(env, body) {
  const name = typeof body.name === "string" ? body.name.trim().replace(/^@/, "") : "";
  if (!NAME.test(name)) return { error: "Use 3 to 20 letters, numbers or _." };
  const id = crypto.randomUUID();
  if (!(await claim(env, NAMES + lower(name), { id }))) return { error: "That name is taken." };
  const user = { id, name, created: Date.now(), epoch: 1, invited: true, logins: [] };
  user.kind = kindOf(body.kind);
  await write(env, userKey(id), user, { customMetadata: listing(user) });
  return { made: { name, code: await saveCode(env, user) } };
}

/* ---- Profile pictures ---- */

const PIC_MAX = 1300000; // bytes
const PIC_SIDE = 2000;
const ICON_SIDE = 400; // what the site makes of a profile picture, see PICS in account.js
const picKey = (id, kind) => ACCOUNTS + "pics/" + id + "-" + kind;

// "v" is a new random code for each picture. Without the right one there is no answer, so
// asking for pictures doesn't tell which names exist.
const gifKey = (id, kind) => picKey(id, kind) + "-gif";
const GIF_MAX = 2 * 1024 * 1024;
const waitKey = (id, kind, v) => picKey(id, kind) + "-" + v;
const PICS = ["icon", "banner"];

// every file an account can have here
const picKeys = (user) =>
  PICS.flatMap((kind) => {
    const v = (user.waiting || {})[kind];
    return [
      picKey(user.id, kind),
      gifKey(user.id, kind),
      ...(v ? [waitKey(user.id, kind, v)] : []),
    ];
  });

export const picUrl = (user, kind) =>
  user[kind]
    ? "/api/user/" + kind + "?name=" + encodeURIComponent(user.name) + "&v=" + user[kind]
    : "";

// the one that moves, only shown on the profile
const gifUrl = (user, kind) =>
  user[kind] && (user.moves || {})[kind] ? picUrl(user, kind) + "&gif=1" : "";

// width and height from the jpeg's frame header; a small file can still unpack to a huge picture
function jpegSize(bytes) {
  let at = 2;
  while (at + 9 < bytes.length && bytes[at] === 0xff) {
    const mark = bytes[at + 1];
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark))
      return [(bytes[at + 7] << 8) | bytes[at + 8], (bytes[at + 5] << 8) | bytes[at + 6]];
    at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
  }
  return null;
}

function readPicture(dataUrl) {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(String(dataUrl));
  if (!match || match[1].length > PIC_MAX * 1.4) return null;
  try {
    const clean = sanitizeImage(Uint8Array.from(atob(match[1]), (c) => c.charCodeAt(0)));
    const size = clean && clean.type === "image/jpeg" && jpegSize(clean.bytes);
    return size && Math.min(...size) > 0 && Math.max(...size) <= PIC_SIDE ? clean.bytes : null;
  } catch (_) {
    return null;
  }
}

async function setPicture(request, env, user, body) {
  const kind = body.kind === "banner" ? "banner" : "icon";
  const bytes = body.data ? readPicture(body.data) : null;
  if (body.data && !bytes) return json({ error: "That picture can't be used." }, 400);
  const tries = await take(env, request, "picture", { max: 20, minutes: 60 });
  if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);

  const v = bytes ? random().slice(0, 16) : "";
  if (bytes) {
    await env.ASSET_STORE.put(picKey(user.id, kind), bytes, {
      httpMetadata: { contentType: "image/jpeg" },
    });
  }
  // one that was still waiting for an answer, from when they needed one
  const old = (user.waiting || {})[kind];
  const moved = !!(user.moves || {})[kind];
  await changeUser(env, user, (data) => {
    if (data.waiting) delete data.waiting[kind];
    if (data.moves) delete data.moves[kind]; // it follows on its own, see setGif
    if (v) data[kind] = v;
    else delete data[kind];
  });
  const gone = [
    ...(v ? [] : [picKey(user.id, kind)]),
    ...(moved ? [gifKey(user.id, kind)] : []),
    ...(old ? [waitKey(user.id, kind, old)] : []),
  ];
  if (gone.length) await env.ASSET_STORE.delete(gone);
  return json({ ok: true, url: v ? picUrl({ name: user.name, [kind]: v }, kind) : "" });
}

// The GIF for the picture with that "v", which has to be there first.
async function setGif(request, env, user) {
  if (Number(request.headers.get("content-length") || 0) > GIF_MAX + 5000)
    return json({ error: "GIFs can be 2 MB at most." }, 413);
  let form = null;
  try {
    form = await request.formData();
  } catch (_) {}
  const file = form && form.get("gif");
  const kind = form && form.get("kind") === "banner" ? "banner" : "icon";
  const v = String((form && form.get("v")) || "");
  if (!file || typeof file === "string" || file.size > GIF_MAX)
    return json({ error: "That GIF can't be used." }, 400);
  if (!v || user[kind] !== v) return json({ error: "That picture was changed." }, 409);
  const tries = await take(env, request, "picture", { max: 20, minutes: 60 });
  if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  const clean = sanitizeImage(new Uint8Array(await file.arrayBuffer()));
  const size = clean && clean.type === "image/gif" && imageSize(clean.bytes, clean.type);
  if (!size || Math.max(...size) > PIC_SIDE || !isLight(clean.bytes, clean.type, size))
    return json({ error: "That GIF can't be used." }, 400);
  await env.ASSET_STORE.put(gifKey(user.id, kind), clean.bytes, {
    httpMetadata: { contentType: "image/gif" },
  });
  await changeUser(env, user, (data) => {
    if (data[kind] !== v) return false;
    data.moves = { ...data.moves, [kind]: true };
  });
  return json({
    ok: true,
    url: gifUrl({ name: user.name, [kind]: v, moves: { [kind]: true } }, kind),
  });
}

// The admin's answer to the picture with that "v". Returns false when it's not the newest any more.
async function answerPicture(env, user, kind, v, ok) {
  const key = waitKey(user.id, kind, v);
  if (ok) {
    const now = await loadUser(env, user.id);
    const obj = now && (now.waiting || {})[kind] === v && (await env.ASSET_STORE.get(key));
    if (!obj) return false;
    await env.ASSET_STORE.put(picKey(user.id, kind), await obj.arrayBuffer(), {
      httpMetadata: { contentType: "image/jpeg" },
    });
  }
  const done = await changeUser(env, user, (data) => {
    if (!data.waiting || data.waiting[kind] !== v) return false;
    delete data.waiting[kind];
    if (ok) data[kind] = v;
    if (ok && data.moves) delete data.moves[kind];
  });
  if (done !== false) await env.ASSET_STORE.delete(key);
  return done !== false;
}

// For "Shrink pictures" in the admin panel, which makes the smaller one in the browser.
// The etag says which file it was made from, so a picture changed meanwhile stays.
async function iconFile(env, id) {
  const user = await loadUser(env, id);
  const obj = user && user.icon && (await env.ASSET_STORE.get(picKey(user.id, "icon")));
  if (!obj) return json({ error: "Not found" }, 404);
  return new Response(obj.body, {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-file": obj.etag,
    },
  });
}

async function shrinkIcon(env, user, body) {
  const bytes = readPicture(body.data);
  if (!bytes || Math.max(...jpegSize(bytes)) > ICON_SIDE || !body.file)
    return json({ error: "That picture can't be used." }, 400);
  const put = await env.ASSET_STORE.put(picKey(user.id, "icon"), bytes, {
    onlyIf: { etagMatches: String(body.file) },
    httpMetadata: { contentType: "image/jpeg" },
  });
  return json({ ok: !!put });
}

async function servePicture(env, url) {
  const none = new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  const kind = url.pathname.endsWith("/icon") ? "icon" : "banner";
  const name = lower(url.searchParams.get("name") || "");
  const found = LOOKUP.test(name) ? await readJson(env, NAMES + name) : null;
  const user = found && (await loadUser(env, found.data.id));
  const v = url.searchParams.get("v");
  if (!user || user.banned || !v) return none;
  // only the owner and the admin know the code of one that is still waiting
  const waits = (user.waiting || {})[kind] === v;
  if (user[kind] !== v && !waits) return none;
  const gif = url.searchParams.get("gif") === "1";
  if (gif && (waits || !(user.moves || {})[kind])) return none;
  const obj = await env.ASSET_STORE.get(
    gif ? gifKey(user.id, kind) : waits ? waitKey(user.id, kind, v) : picKey(user.id, kind)
  );
  if (!obj) return none;
  return new Response(obj.body, {
    headers: {
      "content-type": gif ? "image/gif" : "image/jpeg",
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}

const removeAll = (env, keys) => (keys.length ? env.ASSET_STORE.delete(keys) : null);

async function deleteUser(env, user) {
  await forgetPosts(env, user);
  await forgetSender(env, user.id);
  await dropBadge(env, user.id);
  await dropKindAsk(env, user.id);
  await forgetOwner(env, user.id);
  await change(env, CLAIMS, {}, (claims) => {
    const mine = Object.keys(claims).filter((key) => claims[key].id === user.id);
    if (!mine.length) return false;
    for (const key of mine) delete claims[key];
  });
  await change(env, OWNERS, {}, (owners) => {
    const mine = Object.keys(owners).filter((key) => owners[key].id === user.id);
    if (!mine.length) return false;
    for (const key of mine) delete owners[key];
  });
  await removeAll(env, [
    userKey(user.id),
    NAMES + lower(user.name),
    ...(user.was || []).map((name) => NAMES + name),
    ...user.logins.map((login) => LOGINS + login.p + "-" + login.id),
    ...picKeys(user),
    favKey(user.id),
  ]);
}

export async function onAccount(request, env, isAdmin) {
  const url = new URL(request.url);
  const action = url.pathname.slice("/api/account".length).replace(/^\/|\/$/g, "");
  // profiles are open to everyone, also while accounts are closed
  if (url.pathname.startsWith("/api/user")) {
    if (!works(env)) return json({ error: "Not found" }, 404);
    return url.pathname === "/api/user" ? publicProfile(request, env, url) : servePicture(env, url);
  }

  // logging out and deleting work even while accounts are closed
  const leaving = action === "logout" || action === "delete";
  if (
    !works(env) ||
    !(
      (leaving && readCookie(request, "user")) ||
      // create() says when the link is used up
      (action === "create" && readCookie(request, "invite")) ||
      (await loginsFor(request, env, isAdmin))
    )
  )
    return json({ error: "Not found" }, 404);

  const session = await readSession(request, env);
  if (request.method === "GET" && action === "me") {
    const user = await accountOf(request, env, isAdmin);
    if (!user) return json({ out: true });
    return json({
      name: user.name,
      display: shownName(user),
      icon: picUrl({ name: user.name, ...user.waiting }, "icon") || picUrl(user, "icon"),
      ring: borderOf(user),
      may: await limitsFor(env, user, await isAdmin()), // what they can post
      ask: user.adult ? undefined : true, // for the birthday
      look: user.look || "",
    });
  }
  if (request.method === "GET" && !action) {
    if (session && session.signup) return json({ signup: true });
    const user = await accountOf(request, env, isAdmin);
    if (!user) return json({ out: true });
    // all at once: each of these is a trip to the storage
    const [mine, rows, events, asked, kindAsks, favorites] = await Promise.all([
      artistsOf(env, request.url, user.id),
      liveRows(env, request.url),
      eventsOf(env, user.id),
      claimsOf(env, user.id),
      loadKindAsks(env),
      loadFavs(env, user.id),
    ]);
    return json({
      name: user.name,
      display: shownName(user),
      pronouns: user.pronouns || "",
      bio: user.bio || "",
      look: user.look || "",
      kind: kindOf(user.kind, mine.length),
      logins: user.logins.map((login) => PROVIDERS[login.p].label),
      events,
      artists: mine,
      asked,
      waiting: Object.fromEntries(
        PICS.map((kind) => [kind, picUrl({ name: user.name, ...user.waiting }, kind)])
      ),
      wanted: (kindAsks[user.id] || {}).kind || "",
      favorites,
      code: !!user.code,
      renameAt: user.renamed ? user.renamed + RENAME : 0,
      links: user.links || [],
      pin: user.pin || null,
    });
  }

  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!sameSite(request, env) || request.headers.get("x-account") !== "1")
    return json({ error: "Not allowed." }, 403);
  if (action === "gif") {
    const user = await accountOf(request, env, isAdmin);
    if (!user) return json({ error: "Please log in." }, 401);
    if (!user.adult) return json({ error: UNASKED }, 403);
    return setGif(request, env, user);
  }
  let body = null;
  try {
    const text = await request.text();
    const max = action === "picture" && session && session.user ? PIC_MAX * 1.4 + 200 : 30000;
    body = text.length <= max ? JSON.parse(text) : null;
  } catch (_) {}
  if (!body || typeof body !== "object") return json({ error: "Bad request." }, 400);

  const bye = { "set-cookie": setCookie(request, "user", "", 0) };
  if (action === "logout") {
    const user = body.all === true && (await signedIn(request, env));
    if (session) await env.ASSET_STORE.delete(session.key);
    if (user) await changeUser(env, user, (data) => void data.epoch++);
    return json({ ok: true }, 200, bye);
  }

  if (action === "recover") return recover(request, env, session, body, isAdmin);
  if (action === "create") return create(request, env, session, body, isAdmin);

  const user = await signedIn(request, env);
  if (!user) return json({ error: "Please log in." }, 401);
  if (action === "delete") {
    await deleteUser(env, user);
    await env.ASSET_STORE.delete(session.key);
    return json({ ok: true }, 200, bye);
  }
  if (action === "born") return giveBirthday(request, env, session, user, body, bye);
  if (!user.adult) return json({ error: UNASKED }, 403);
  if (action === "picture") {
    if (!(await accountOf(request, env, isAdmin))) return json({ error: "Not allowed." }, 403);
    return setPicture(request, env, user, body);
  }
  if (action === "kind") {
    if (!(await accountOf(request, env, isAdmin))) return json({ error: "Not allowed." }, 403);
    if (!KINDS.includes(body.kind)) return json({ error: "Bad request." }, 400);
    return chooseKind(request, env, user, body.kind, body.artist);
  }
  if (action === "favorite" || action === "unlink") {
    if (!(await accountOf(request, env, isAdmin))) return json({ error: "Not allowed." }, 403);
    if (action === "favorite") return favorite(request, env, user, body);
    if (await owns(env, user, String(body.artist || "")))
      await setOwner(env, request.url, String(body.artist), "");
    return json({ ok: true });
  }
  if (!Object.hasOwn(OWN_ACTIONS, action)) return json({ error: "Not found" }, 404);
  if (!(await accountOf(request, env, isAdmin))) return json({ error: "Not allowed." }, 403);
  return OWN_ACTIONS[action](request, env, user, body, isAdmin);
}

const OWN_ACTIONS = {
  claim: (request, env, user, body) => askFor(request, env, user, body.artist),
  profile: saveProfile,
  rename,
  unlogin,
  code: newCode,
};

/* ---- What someone sets on their profile ---- */

const SECTIONS = ["song", "posts", "artists", "events", "favorites"];
const COLORS = ["hi", "cyan", "accent", "accent2", "grad-mid", "ice"]; // names of theme colors

// The border of someone's picture, on the timeline and on their profile: the name of a theme color,
// a "#rrggbb" of their own, or "" for the usual one. Before "ring" there was "color", where "hi" was
// saved for everyone who never picked one.
export const borderOf = (user) =>
  user.ring !== undefined ? user.ring : user.color && user.color !== "hi" ? user.color : "";

// site -> address before the name
const SITES = {
  Bluesky: "https://bsky.app/profile/",
  Telegram: "https://t.me/",
  Twitter: "https://x.com/",
  Instagram: "https://www.instagram.com/",
  FurAffinity: "https://www.furaffinity.net/user/",
  Twitch: "https://www.twitch.tv/",
  YouTube: "https://www.youtube.com/@", // or channel/UC...
  SoundCloud: "https://soundcloud.com/",
};

const CHANNEL = /^channel\/UC[\w-]{10,40}$/;

// the name out of what was typed or pasted: "@fox", "fox" or a link to a page of theirs
function handleOf(site, raw) {
  let text = String(raw || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/[?#].*$/, "");
  const parts = text.split("/").filter(Boolean);
  if (parts.length > 1 && parts[0].includes(".")) {
    const host = parts.shift().toLowerCase();
    const home = new URL(SITES[site]).hostname.replace(/^www\./, "");
    const hosts = site === "Twitter" ? [home, "twitter.com"] : [home];
    if (!hosts.some((one) => host === one || host.endsWith("." + one))) return "";
    // what these sites put before the name
    if (parts.length > 1 && /^(profile|user|c|s)$/i.test(parts[0])) parts.shift();
    text = site === "YouTube" && parts[0] === "channel" ? parts.slice(0, 2).join("/") : parts[0];
  }
  if (site === "YouTube" && CHANNEL.test(text)) return text;
  text = text.replace(/^[@~]/, "").replace(/\/$/, "");
  if (site === "Bluesky" && text && !text.includes(".")) text += ".bsky.social";
  return /^[\w.-]{2,60}$/.test(text) && /\w/.test(text) ? text : "";
}

// a page of their own: any address, "https://" is added. "" when it isn't one
function webOf(raw) {
  const text = String(raw || "").trim();
  if (!text || text.length > 200 || /\s/.test(text)) return "";
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) && !/^[\w.-]+:\d/.test(text) ? text : "https://" + text);
    const named = /^([a-z\d-]+\.)+[a-z][a-z\d-]+$/i.test(url.hostname);
    return /^https?:$/.test(url.protocol) && named && !url.username && !url.password ? url.href : "";
  } catch (_) {
    return "";
  }
}

const linksOf = (user) =>
  (user.links || [])
    .filter((link) => SITES[link.site])
    .map((link) => ({
      site: link.site,
      url: CHANNEL.test(link.name)
        ? "https://www.youtube.com/" + link.name
        : SITES[link.site] + encodeURIComponent(link.name),
    }));

export const sectionsOf = (user) => {
  const { order = [], hidden = [] } = user.sections || {};
  return {
    order: [...order.filter((one) => SECTIONS.includes(one)), ...SECTIONS].filter(
      (one, at, all) => all.indexOf(one) === at
    ),
    hidden: hidden.filter((one) => SECTIONS.includes(one)),
  };
};

async function saveProfile(request, env, user, body, isAdmin) {
  const tries = await take(env, request, "saveprofile", { max: 60, minutes: 60 });
  if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  const set = {};
  let plain = false; // the username is the shown name again

  if (typeof body.display === "string") {
    const text = tidyName(body.display);
    plain = !text || text === user.name;
    const problem =
      oddProblem(text) || (plain || (await isAdmin()) ? "" : await displayProblem(env, text));
    if (problem || [...text].length > 30)
      return json({ error: problem || "Use 30 characters or fewer." }, 400);
    if (!plain) set.display = text;
  }
  if (typeof body.pronouns === "string") {
    set.pronouns = cleanDisplay(body.pronouns);
    if ([...set.pronouns].length > 20)
      return json({ error: "Use 20 characters or fewer for your pronouns." }, 400);
    if (set.pronouns && !(await isAdmin()) && (await blockChecker(env))(set.pronouns))
      return json({ error: "Those pronouns can't be used." }, 400);
  }
  if (typeof body.bio === "string") {
    set.bio = tidyBio(body.bio);
    if ([...set.bio].length > 240)
      return json({ error: "Use 240 characters or fewer for your bio." }, 400);
  }
  if (typeof body.place === "string") {
    set.place = cleanDisplay(body.place);
    if ([...set.place].length > 30)
      return json({ error: "Use 30 characters or fewer for your location." }, 400);
    if (set.place && !(await isAdmin()) && (await blockChecker(env))(set.place))
      return json({ error: "That location can't be used." }, 400);
  }
  if (typeof body.web === "string") {
    set.web = webOf(body.web);
    const host = set.web && new URL(set.web).hostname.replace(/^www\./, "");
    if ((body.web.trim() && !set.web) || (host && (await blockChecker(env))(host)))
      return json({ error: "Check your link." }, 400);
  }
  if (body.sections) {
    const list = (raw) => (Array.isArray(raw) ? raw.filter((one) => SECTIONS.includes(one)) : []);
    const order = [...new Set(list(body.sections.order))];
    set.sections = { order, hidden: [...new Set(list(body.sections.hidden))] };
  }
  if (body.ring !== undefined) {
    const ring = lower(String(body.ring));
    if (ring && !COLORS.includes(ring) && !/^#[0-9a-f]{6}$/.test(ring))
      return json({ error: "Use a hex color like #A86BFF." }, 400);
    set.ring = ring;
  }
  if (["", "light", "dark", "oled"].includes(body.look)) set.look = body.look; // the site theme, only for them
  if (body.links) {
    set.links = [];
    const blocked = await blockChecker(env);
    for (const link of Array.isArray(body.links) ? body.links.slice(0, 20) : []) {
      const site = String((link || {}).site);
      if (!Object.hasOwn(SITES, site) || !String(link.name || "").trim()) continue;
      const name = handleOf(site, link.name);
      if (!name || blocked(name)) return json({ error: "Check your " + site + " name." }, 400);
      if (!set.links.some((had) => had.site === site)) set.links.push({ site, name });
    }
  }
  if (body.pin === null) set.pin = null;
  else if (body.pin) {
    const artist = lower(String(body.pin.artist || ""));
    const songs = ((await loadProfiles(env))[artist] || {}).songs || [];
    const song = songs.find((one) => songKey(one) === body.pin.song);
    if (!song || !(await liveRows(env, request.url)).has(artist))
      return json({ error: "That song isn't in the index." }, 404);
    set.pin = { artist, song: songKey(song) };
  }
  await changeUser(env, user, (data) => {
    Object.assign(data, set);
    if (data.pin === null) delete data.pin;
    if (!data.pronouns) delete data.pronouns;
    if (!data.bio) delete data.bio;
    if (!data.place) delete data.place;
    if (!data.web) delete data.web;
    if (set.ring !== undefined) delete data.color;
    if (plain) delete data.display;
  });
  if (Array.isArray(body.favorites)) await orderFavs(env, user.id, body.favorites);
  return json({ ok: true });
}

// { artist, name, id, t } or { artist, name, p, u }; null when it left the index
function pinned(user, rows, profiles) {
  const pin = user.pin;
  if (!pin || !rows.has(pin.artist)) return null;
  const songs = (profiles[pin.artist] || {}).songs || [];
  const song = songs.find((one) => songKey(one) === pin.song);
  if (!song) return null;
  const { n, ...rest } = song;
  return { ...rest, name: n, artist: rows.get(pin.artist)[0], key: pin.song };
}

/* ---- Username, logins and the recovery code ---- */

async function rename(request, env, user, body, isAdmin) {
  const name = String(body.name || "")
    .trim()
    .replace(/^@/, "");
  if (name === user.name) return json({ ok: true, name });
  const admin = await isAdmin();
  const problem = admin && NAME.test(name) ? "" : await nameProblem(env, name);
  if (problem) return json({ error: problem }, 400);
  const wait = (user.renamed || 0) + RENAME - Date.now();
  if (!admin && wait > 0)
    return json({ error: "You can change it again in " + Math.ceil(wait / DAY) + " days." }, 429);
  const tries = await take(env, request, "rename", { max: 20, minutes: 60 });
  if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);

  // one of their own from before is theirs already
  const mine = [user.name, ...(user.was || [])].map(lower).includes(lower(name));
  if (!mine && !(await claim(env, NAMES + lower(name), { id: user.id })))
    return json({ error: "That name is taken." }, 409);
  const done = await changeUser(env, user, (data) => {
    // another change got in first
    if (!admin && (data.renamed || 0) + RENAME > Date.now()) return false;
    data.was = [...new Set([...(data.was || []), lower(data.name)])].filter(
      (old) => old !== lower(name)
    );
    data.name = name;
    data.renamed = Date.now();
  }).catch(() => null);
  if (!done) {
    if (!mine) await env.ASSET_STORE.delete(NAMES + lower(name));
    return json({ error: "Try again." }, 503);
  }
  await renameOwner(env, user.id, name);
  return json({ ok: true, name });
}

async function unlogin(request, env, user, body) {
  const gone = [];
  const done = await changeUser(env, user, (data) => {
    gone.length = 0;
    gone.push(...data.logins.filter((login) => login.p === body.p));
    const left = data.logins.filter((login) => login.p !== body.p);
    if (!gone.length || (!left.length && !data.code)) return false;
    data.logins = left;
  });
  if (!done) return json({ error: "Add another login first." }, 400);
  await env.ASSET_STORE.delete(gone.map((login) => LOGINS + login.p + "-" + login.id));
  return json({ ok: true });
}

const CODE_SET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

function makeCode() {
  let out = "";
  while (out.length < 16) {
    const byte = crypto.getRandomValues(new Uint8Array(1))[0];
    if (byte < 256 - (256 % CODE_SET.length)) out += CODE_SET[byte % CODE_SET.length];
  }
  return out;
}

// 16 random characters can't be guessed from the hash, so a plain one is enough
const codeHash = async (id, code) => base64url(await sha("recovery|" + id + "|" + code));

async function saveCode(env, user) {
  const code = makeCode();
  const hash = await codeHash(user.id, code);
  await changeUser(env, user, (data) => void (data.code = hash));
  return code.match(/.{4}/g).join("-");
}

async function newCode(request, env, user) {
  const tries = await take(env, request, "code", { max: 10, minutes: 60 });
  if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  return json({ ok: true, code: await saveCode(env, user) });
}

const TRIES = { max: 10, minutes: 15 };

async function recover(request, env, session, body, isAdmin) {
  const tries = await take(env, request, "recover", TRIES);
  if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  const user = await userNamed(
    env,
    String(body.name || "")
      .trim()
      .replace(/^@/, "")
  );
  const code = String(body.code || "")
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "");
  const hash = await codeHash(user ? user.id : "", code);
  if (!user || !user.code || user.code !== hash)
    return json({ error: "Wrong username or code." }, 403);
  if (user.banned) return json({ error: outText(user) }, 403);
  if (!user.invited && !(await allowed(env, isAdmin)))
    return json({ error: "Accounts are closed right now." }, 403);
  await clear(env, request, "recover");
  if (session) await env.ASSET_STORE.delete(session.key);
  const res = json({ ok: true }, 200, {
    "set-cookie": await startSession(request, env, { user: user.id, epoch: user.epoch }, SESSION),
  });
  res.headers.append("set-cookie", known(request));
  return res;
}

const AGE_MIN = 18;

/* What an account gets for everything it does before it has given a birthday. "adult" is all that is
   kept of the answer; accounts from before it was asked don't have it. */
export const UNASKED = "Enter your birthday first.";

async function giveBirthday(request, env, session, user, body, bye) {
  const age = ageOf(body.born);
  if (age === null) return json({ error: "Enter your birthday." }, 400);
  if (age < AGE_MIN) {
    // logged out; the next login asks again
    await env.ASSET_STORE.delete(session.key);
    return json({ young: true, error: `You need to be ${AGE_MIN} or older.` }, 403, bye);
  }
  await changeUser(env, user, (data) => void (data.adult = true));
  return json({ ok: true });
}

/* Full years since "YYYY-MM-DD", null when that isn't a real day in the past */
function ageOf(born) {
  const parts = /^(\d{4})-(\d\d)-(\d\d)$/.exec(typeof born === "string" ? born : "");
  if (!parts) return null;
  const [year, month, day] = parts.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const now = new Date();
  if (year < 1900 || date.getUTCMonth() !== month - 1 || date > now) return null;
  const had =
    now.getUTCMonth() > month - 1 || (now.getUTCMonth() === month - 1 && now.getUTCDate() >= day);
  return now.getUTCFullYear() - year - (had ? 0 : 1);
}

async function create(request, env, session, body, isAdmin) {
  if (!session || !session.signup) return json({ error: "Please log in again." }, 401);
  const invite = await inviteOf(request, env);
  if (!invite && !(await allowed(env, isAdmin)))
    return json({ error: "This link was already used or has expired." }, 403);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const problem = await nameProblem(env, name);
  if (problem) return json({ error: problem }, 400);
  // only looked at here, never saved
  const age = ageOf(body.born);
  if (age === null) return json({ error: "Enter your birthday." }, 400);
  if (age < AGE_MIN) return json({ error: `You need to be ${AGE_MIN} or older.` }, 403);
  const artist = await cardFor(env, request.url, body.kind, body.artist);
  if (artist === null) return json({ error: "That artist isn't in the index." }, 404);
  const tries = await take(env, request, "signup", { max: 5, minutes: 1440 });
  if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);

  const { p, id: number } = session.signup;
  const id = crypto.randomUUID();
  // left over from an account that couldn't be saved
  const had = await readJson(env, LOGINS + p + "-" + number);
  if (had && !(await loadUser(env, had.data.id)))
    await env.ASSET_STORE.delete(LOGINS + p + "-" + number);
  if (!(await claim(env, NAMES + lower(name), { id })))
    return json({ error: "That name is taken." }, 409);
  if (!(await claim(env, LOGINS + p + "-" + number, { id }))) {
    await env.ASSET_STORE.delete(NAMES + lower(name));
    return json({ error: "You already have an account. Log in again." }, 409);
  }
  // only one account gets the invite, also when two are made at the same moment
  const spent =
    !invite ||
    (await change(env, invite, {}, (data) => (usable(data) ? void (data.used = true) : false)));
  if (!spent) {
    await env.ASSET_STORE.delete([NAMES + lower(name), LOGINS + p + "-" + number]);
    return json({ error: "This link was already used or has expired." }, 403);
  }
  const user = {
    id,
    name,
    created: Date.now(),
    epoch: 1,
    logins: [{ p, id: number }],
    adult: true,
  };
  user.kind = "listener"; // more than that is a request
  if (invite) user.invited = true;
  try {
    await write(env, userKey(id), user, { customMetadata: listing(user) });
  } catch (err) {
    await env.ASSET_STORE.delete([NAMES + lower(name), LOGINS + p + "-" + number]);
    if (invite) await change(env, invite, {}, (data) => void delete data.used);
    throw err;
  }
  if (KINDS.indexOf(body.kind) > 0) {
    await change(env, KIND_ASKS, {}, (asks) => {
      asks[id] = kindAsk(body.kind, artist);
    });
  }
  await env.ASSET_STORE.delete(invite ? [session.key, invite] : session.key);
  const res = json({ ok: true }, 200, {
    "set-cookie": await startSession(request, env, { user: id, epoch: 1 }, SESSION),
  });
  if (invite) {
    res.headers.append("set-cookie", known(request));
    res.headers.append("set-cookie", setCookie(request, "invite", "", 0));
  }
  return res;
}

// between two people of whom one blocked the other: only who it is. "own": the visitor did it
const closedProfile = (user, own) => ({
  name: user.name,
  display: shownName(user),
  kind: kindOf(user.kind),
  icon: picUrl(user, "icon"),
  ring: borderOf(user),
  blocked: own ? "me" : "them",
  events: [],
  pronouns: "",
  order: [],
  hidden: ["events", "artists", "posts"],
  links: [],
  song: null,
  banner: "",
  badges: [],
  artists: [],
  favorites: [],
});

async function publicProfile(request, env, url) {
  const name = lower(url.searchParams.get("name") || "");
  const [found, viewer] = await Promise.all([
    LOOKUP.test(name) ? readJson(env, NAMES + name) : null,
    readCookie(request, "user") ? signedIn(request, env) : null,
  ]);
  const mine = !!found && !!viewer && viewer.id === found.data.id;
  if (!mine) {
    // too few to try out every name: only the ones that don't exist count
    const max = 100;
    const tries = found
      ? await spent(env, request, "profile", max)
      : await take(env, request, "profile", { max, minutes: 60 });
    if (!tries.ok) return json({ error: "Try again in " + waitText(tries.wait) + "." }, 429);
  }
  const user = found && (await loadUser(env, found.data.id));
  if (user && user.suspended) return json({ error: "This account is suspended." }, 403);
  if (!user || user.banned) return json({ error: "Not found" }, 404);
  const sides = await sidesOf(env, mine ? null : viewer);
  if (sides.blocked.has(user.id)) return json(closedProfile(user, sides.block.has(user.id)));

  const [own, rows, profiles, badges, events, favs, fans] = await Promise.all([
    artistsOf(env, url.href, user.id),
    liveRows(env, url.href),
    loadProfiles(env).catch(() => ({})),
    loadBadges(env),
    eventsOf(env, user.id),
    loadFavs(env, user.id),
    fansOf(env, user.id, viewer),
  ]);
  const names = own
    .filter((name, at, all) => all.indexOf(name) === at)
    .sort((a, b) => a.localeCompare(b));
  const { order, hidden } = sectionsOf(user);
  // hidden parts are only sent to the owner
  const see = (section) => mine || !hidden.includes(section);
  const card = (artist) => {
    const profile = profiles[lower(artist)] || {};
    const genres = String((rows.get(lower(artist)) || [])[1] || "");
    return {
      name: artist,
      pic: profile.pic || profile.img || "",
      genres: genres
        .split(",")
        .map((g) => g.trim())
        .filter(Boolean),
    };
  };
  return json({
    name: user.name,
    events: see("events") ? events.flatMap((event) => event.nums) : [],
    display: shownName(user),
    verified: user.verified === true || undefined, // a badge there, staff have their own
    pronouns: user.pronouns || "",
    bio: user.bio || "",
    place: user.place || "",
    web: user.web || "",
    joined: new Date(user.created).toISOString().slice(0, 7), // only the month
    kind: kindOf(user.kind, own.length),
    order,
    // visitors only hear about these, so the page doesn't say there is nothing
    hidden: mine ? hidden : hidden.filter((one) => ["events", "artists", "posts"].includes(one)),
    ...fans,
    muted: sides.mute.has(user.id) || undefined,
    ring: borderOf(user),
    links: linksOf(user),
    song: see("song") ? pinned(user, rows, profiles) : null,
    icon: picUrl(user, "icon"),
    banner: picUrl(user, "banner"),
    gifs: { icon: gifUrl(user, "icon"), banner: gifUrl(user, "banner") },
    badges: badgesFor(badges, user.id).map(
      ({ text, note, color }) => ({ text, note, color })
    ),
    artists: see("artists") ? names.map(card) : [],
    favorites: (see("favorites") ? favs : [])
      .map((artist) => rows.get(lower(artist)))
      .filter(Boolean)
      .map((row) => card(row[0])),
  });
}

/* ---- The Accounts tab ---- */

// what the list shows, kept with the file so listing doesn't open every account
const listing = (user) => ({
  name: user.name,
  created: String(user.created),
  logins: user.logins
    .map((login) => PROVIDERS[login.p].label)
    .concat(user.code ? "Recovery code" : [])
    .join(", "),
  banned: user.banned ? "1" : "",
  ...(user.suspended ? { until: String(user.suspended.until) } : {}),
  invited: user.invited ? "1" : "",
  verified: user.verified ? "1" : "",
  pics: user.icon || user.banner ? "1" : "",
  icon: user.icon || "-", // its v; files from before this don't have the key
  links: user.web || (user.links && user.links.length) ? "1" : "",
  waiting: PICS.map((kind) => (user.waiting || {})[kind] || "").join(","),
  kind: user.kind || "",
  display: encodeURIComponent(user.display || ""),
  pronouns: encodeURIComponent(user.pronouns || ""),
  ...(user.bio || user.place ? { bio: "1" } : {}),
});

// the ones still waiting to be used; old ones are thrown away
async function listInvites(env) {
  const page = await env.ASSET_STORE.list({ prefix: INVITES, include: ["customMetadata"] });
  const until = (obj) => Number((obj.customMetadata || {}).until) || 0;
  const old = page.objects.filter((obj) => until(obj) <= Date.now()).map((obj) => obj.key);
  await removeAll(env, old);
  return page.objects
    .filter((obj) => until(obj) > Date.now())
    .map((obj) => ({ id: obj.key.slice(INVITES.length, -5), until: until(obj) }))
    .sort((a, b) => b.until - a.until);
}

const OLD_ICONS = 40; // files opened for one list

// the icon's v for accounts saved before the list kept it
async function findIcons(env, users) {
  const old = users.filter((user) => user.pics && !user.banned && user.icon === undefined);
  await Promise.all(
    old.slice(0, OLD_ICONS).map(async (user) => {
      const data = await loadUser(env, user.id).catch(() => null);
      if (data) user.icon = data.icon;
    })
  );
}

// what an open account shows on top of the list. Only what is named here leaves the file.
// A banned account's pictures aren't served, so there is no address for them.
const details = (user) => ({
  icon: user.banned ? "" : picUrl(user, "icon"),
  banner: user.banned ? "" : picUrl(user, "banner"),
  links: [...linksOf(user), ...(user.web ? [{ site: "Link", url: user.web }] : [])],
  display: user.display || "",
  pronouns: user.pronouns || "",
  bio: [user.bio, user.place && "Location: " + user.place].filter(Boolean).join("\n"),
  logins: listing(user).logins.split(", ").filter(Boolean),
  was: user.was || [],
});

async function describe(env, url) {
  const [owners, open, claims, invites, badges, kindAsks, rows] = await Promise.all([
    loadOwners(env),
    isOpen(env, true),
    loadClaims(env),
    listInvites(env),
    loadBadges(env),
    loadKindAsks(env),
    liveRows(env, url),
  ]);
  const artists = new Map(); // account: its artists
  for (const { id, name } of Object.values(owners)) {
    if (artists.has(id)) artists.get(id).push(name);
    else artists.set(id, [name]);
  }
  const users = [];
  let cursor;
  do {
    const page = await env.ASSET_STORE.list({ prefix: USERS, cursor, include: ["customMetadata"] });
    for (const obj of page.objects) {
      const id = obj.key.slice(USERS.length, -5);
      const info = obj.customMetadata || {};
      users.push({
        id,
        name: info.name || "?",
        created: Number(info.created) || 0,
        logins: (info.logins || "").replace(/(, )?Password$/, ""), // there were passwords once
        banned: isOut(info),
        suspended: isOut(info) && info.until !== undefined ? { until: Number(info.until) } : null,
        invited: info.invited === "1",
        verified: info.verified === "1",
        badges: badgesOf(badges, id),
        pics: info.pics === "1",
        icon: info.icon === "-" ? "" : info.icon,
        links: info.links === "1",
        waiting: (info.waiting || ",").split(","),
        kind: info.kind || "",
        display: decodeURIComponent(info.display || ""),
        pronouns: decodeURIComponent(info.pronouns || ""),
        bio: info.bio === "1",
        artists: (artists.get(id) || []).sort(),
      });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor && users.length < 20000);
  users.sort((a, b) => b.created - a.created);
  await findIcons(env, users);
  for (const user of users) {
    user.kind = kindOf(user.kind, user.artists.length);
    user.icon = user.banned ? "" : picUrl(user, "icon");
  }
  const nameOf = (id) => (users.find((user) => user.id === id) || {}).name || "";
  return {
    open,
    invites,
    picAsks: users
      .filter((user) => !user.banned)
      .flatMap((user) =>
        PICS.map((kind, at) => ({ id: user.id, user: user.name, kind, v: user.waiting[at] }))
      )
      .filter((ask) => ask.v)
      .map((ask) => ({ ...ask, url: picUrl({ name: ask.user, [ask.kind]: ask.v }, ask.kind) })),
    kindAsks: users
      .filter((user) => kindAsks[user.id] && !user.banned)
      .map((user) => {
        const ask = kindAsks[user.id];
        const owner = ask.artist && nameOf((owners[lower(ask.artist)] || {}).id);
        return { id: user.id, user: user.name, now: user.kind, ...ask, owner };
      })
      .sort((a, b) => a.at - b.at),
    claims: Object.entries(claims)
      .map(([key, ask]) => ({
        key,
        artist: ask.artist,
        at: ask.at,
        user: nameOf(ask.id),
        now: nameOf((owners[lower(ask.artist)] || {}).id),
      }))
      .filter((ask) => ask.user)
      .sort((a, b) => a.at - b.at),
    ready: available(env).map((p) => PROVIDERS[p].label),
    badges: badges.list,
    users,
  };
}

/* Everything under /api/admin/accounts. admin.js has checked the login. */
export async function adminAccounts(route, request, env) {
  if (route === "accounts" && request.method === "GET")
    return json(await describe(env, request.url));
  if (route === "accounts/user" && request.method === "GET") {
    const user = await loadUser(env, new URL(request.url).searchParams.get("id"));
    return user
      ? json({ ...details(user), media: await describeMedia(env, user) })
      : json({ error: "That account is gone." }, 404);
  }
  if (route === "accounts/icon" && request.method === "GET")
    return iconFile(env, new URL(request.url).searchParams.get("id"));
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const body = (await request.json().catch(() => null)) || {};

  if (route === "accounts/open") {
    await change(env, SETTINGS, {}, (data) => {
      if (typeof body.open === "boolean") data.open = body.open;
    });
    return json(await describe(env, request.url));
  }

  if (route === "accounts/invite") {
    if ((await listInvites(env)).length >= 100)
      return json({ error: "Delete some unused links first." }, 400);
    const code = random();
    const until = Date.now() + INVITE;
    await write(
      env,
      await inviteKey(code),
      { until },
      { customMetadata: { until: String(until) } }
    );
    return json({
      ...(await describe(env, request.url)),
      link: new URL(request.url).origin + "/join/" + code,
      made: (await inviteKey(code)).slice(INVITES.length, -5),
    });
  }
  if (route === "accounts/create") {
    const { error, made } = await createByAdmin(env, body);
    // the only time the code can be seen
    return error
      ? json({ error }, 400)
      : json({ ...(await describe(env, request.url)), fresh: made });
  }
  if (route === "accounts/uninvite") {
    if (/^[\w-]{43}$/.test(body.id || ""))
      await env.ASSET_STORE.delete(INVITES + body.id + ".json");
    return json(await describe(env, request.url));
  }
  if (route === "accounts/claim") {
    const ask = (await loadClaims(env))[body.key];
    if (!ask) return json({ error: "That request is gone." }, 404);
    if (body.ok === true) {
      const row = (await liveRows(env, request.url)).get(lower(ask.artist));
      const asker = await loadUser(env, ask.id);
      if (!row) return json({ error: "That artist isn't in the index." }, 404);
      if (!asker || asker.banned) return json({ error: "That account is gone or banned." }, 400);
      if (!(await setOwner(env, request.url, row[0], ask.id))) {
        const count = (await artistsOf(env, request.url, ask.id)).length;
        return json({ error: TOO_MANY[kindOf(asker.kind, count)] }, 400);
      }
    }
    await dropClaim(env, body.key);
    return json(await describe(env, request.url));
  }
  if (route === "accounts/badge/save" || route === "accounts/badge/delete") {
    const problem = await (route === "accounts/badge/save"
      ? saveBadge(env, body)
      : deleteBadge(env, body.id));
    return problem
      ? json({ error: problem[0] }, problem[1])
      : json(await describe(env, request.url));
  }

  const user = await loadUser(env, body.id);
  if (!user) return json({ error: "That account is gone." }, 404);
  if (route === "accounts/shrink") return shrinkIcon(env, user, body);
  if (route === "accounts/ban") {
    const banned = body.banned === true;
    await changeUser(env, user, (data) => {
      data.banned = banned;
      delete data.suspended;
      data.epoch++; // ends every session they have
    });
  } else if (route === "accounts/suspend") {
    // nothing of theirs is touched, so ending it brings all of it back
    const on = body.on === true;
    const days = body.days;
    if (on && !(Number.isInteger(days) && days >= 0 && days <= 365))
      return json({ error: "Use 1 to 365 days." }, 400);
    if (user.banned && !user.suspended) return json({ error: "That account is banned." }, 400);
    const at = Date.now();
    const until = on && days ? at + days * 86400000 : 0;
    await changeUser(env, user, (data) => {
      data.banned = on;
      if (on) data.suspended = { at, until };
      else delete data.suspended;
      data.epoch++;
    });
    await logChange(env, {
      kind: "accounts",
      summary: "@" + user.name + (on ? " suspended" : " no longer suspended"),
      details: on ? [days ? "For " + days + (days === 1 ? " day" : " days") : "No end date"] : [],
      from: whoFrom(request),
    });
  } else if (route === "accounts/kind") {
    if (!ALL_KINDS.includes(body.kind)) return json({ error: "Bad request." }, 400);
    // the answer to a request links the card they picked too
    const ask = body.asked === true && (await loadKindAsks(env))[user.id];
    const row = ask && ask.artist && (await liveRows(env, request.url)).get(lower(ask.artist));
    if (ask && ask.artist && !row) return json({ error: ask.artist + " isn't in the index." }, 404);
    const problem = await setKind(env, request.url, user, body.kind);
    if (problem) return json({ error: problem }, 400);
    if (row) {
      await setOwner(env, request.url, row[0], user.id);
      await dropClaim(env, claimKey(user.id, row[0]));
    }
  } else if (route === "accounts/unkind") {
    await dropKindAsk(env, user.id);
  } else if (route === "accounts/rename") {
    // without the 30 days and the reserved names; the old name keeps leading to the account
    const res = await rename(request, env, user, body, async () => true);
    if (!res.ok) return res;
  } else if (route === "accounts/display") {
    const text = tidyName(body.display);
    const problem = oddProblem(text);
    if (problem || [...text].length > 30)
      return json({ error: problem || "Use 30 characters or fewer." }, 400);
    await changeUser(env, user, (data) => {
      if (text && text !== data.name) data.display = text;
      else delete data.display;
    });
  } else if (route === "accounts/undisplay") {
    await changeUser(env, user, (data) => void delete data.display);
  } else if (route === "accounts/verify") {
    await changeUser(env, user, (data) => {
      if (body.on === true) data.verified = true;
      else delete data.verified;
    });
  } else if (route === "accounts/media") {
    const wanted = readChange(body, true);
    if (wanted.error) return json({ error: wanted.error }, 400);
    const news = await changeUser(env, user, (data) => changeMedia(data, wanted, true));
    const summary = TYPES[wanted.type].name + " of @" + user.name + " changed";
    if (news)
      await logChange(env, { kind: "accounts", summary, details: news, from: whoFrom(request) });
  } else if (route === "accounts/unpronoun") {
    await changeUser(env, user, (data) => void delete data.pronouns);
  } else if (route === "accounts/unbio") {
    await changeUser(env, user, (data) => {
      delete data.bio;
      delete data.place;
    });
  } else if (route === "accounts/code") {
    // whoever was logged in with the old one is out
    await changeUser(env, user, (data) => void data.epoch++);
    const fresh = { name: user.name, code: await saveCode(env, user) };
    return json({ ...(await describe(env, request.url)), fresh });
  } else if (route === "accounts/badge/give") {
    const problem = await giveBadge(env, user.id, body.badge, body.on === true);
    if (problem) return json({ error: problem[0] }, problem[1]);
  } else if (route === "accounts/unlinks") {
    await changeUser(env, user, (data) => {
      delete data.links;
      delete data.web;
    });
  } else if (route === "accounts/unpicture") {
    await changeUser(env, user, (data) => {
      delete data.icon;
      delete data.banner;
      delete data.waiting;
      delete data.moves;
    });
    await env.ASSET_STORE.delete(picKeys(user));
  } else if (route === "accounts/picture") {
    const kind = body.kind === "banner" ? "banner" : "icon";
    if (!(await answerPicture(env, user, kind, String(body.v || ""), body.ok === true)))
      return json({ error: "They changed that picture. Reload to see the new one." }, 409);
  } else if (route === "accounts/delete") await deleteUser(env, user);
  else if (route === "accounts/link" || route === "accounts/unlink") {
    const row = (await liveRows(env, request.url)).get(lower(body.artist || ""));
    if (route === "accounts/link" && !row)
      return json({ error: "That artist isn't in the index." }, 404);
    if (route === "accounts/link" && user.banned)
      return json({ error: "That account is banned." }, 400);
    const to = route === "accounts/link" ? user.id : "";
    if (!(await setOwner(env, request.url, row ? row[0] : body.artist, to)) && to) {
      const count = (await artistsOf(env, request.url, user.id)).length;
      return json({ error: TOO_MANY[kindOf(user.kind, count)] }, 400);
    }
  } else return json({ error: "Not found" }, 404);
  return json({ ...(await describe(env, request.url)), name: user.name });
}

// the Feed keeps its files the same way
export { change, json, kindOf, loadUser, pinned, readJson, write };
