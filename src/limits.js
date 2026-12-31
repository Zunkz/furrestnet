// What may be put into Feed posts, and how large it can be: for the whole site (Feed tab) and for
// one account (Accounts tab). Only what differs from the usual is kept:
//   accounts/feed/settings.json   { off, media, hide }, "hide" see HIDE
//   accounts/users/<id>.json      { ..., media }
//   "media": { pics, gifs, audio, video }, each { on, mb, s, shrink, side, fps } with any of them
//     left out.
//   on: true or false, for videos on the site also "staff"; mb: megabytes; s: seconds, only videos;
//   shrink: false when videos aren't made smaller before they are sent (shrink-video.js);
//   side, fps: what they are brought down to.
// What an account has goes first, then the site's, then what is below.
import { json, readJson, staff } from "./accounts.js";
import { gifsOn } from "./gifs.js";

export const SETTINGS = "accounts/feed/settings.json";
export const MB = 1024 * 1024;
export const PICS_EACH = 10; // in one post

// "most" can't be passed: Cloudflare takes 100 MB in one request
export const TYPES = {
  pics: { name: "Pictures", on: true, mb: 2, most: 10 },
  gifs: { name: "GIFs", on: true },
  audio: { name: "Audio", on: true, mb: 2, most: 20 },
  video: { name: "Videos", on: "staff", mb: 95, most: 95, length: true },
};
const FORM_MOST = 40 * MB; // of one post: it is held in memory more than once, and there are 128 MB
const LONGEST = 86400; // seconds
// how many people have to report a post until it is hidden, 0 for never
const HIDE = 3;
export const HIDE_MOST = 100;
export const goodHide = (n) => Number.isInteger(n) && n >= 0 && n <= HIDE_MOST;
const SIDES = [360, 480, 720, 1080, 1440]; // of the shorter side
const RATES = [24, 30, 60];
const USUAL = { side: 720, fps: 30 };

export const sizeText = (bytes) => Math.floor((bytes / MB) * 10) / 10 + " MB";
export const tooLarge = (type, max) => TYPES[type].name + " can be " + sizeText(max) + " at most.";
export const notAllowed = (type) =>
  json(
    {
      error: "You can't post " + (type === "gifs" ? "GIFs" : TYPES[type].name.toLowerCase()) + ".",
    },
    403
  );

/* 90 -> "1:30" */
export function lengthText(seconds) {
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  if (!parts[0]) parts.shift();
  return parts.map((n, at) => (at ? String(n).padStart(2, "0") : n)).join(":");
}
export const tooLong = (max) => "Videos can be " + lengthText(max) + " long at most.";

/* ---- Reading ---- */

const goodSize = (type, mb) =>
  typeof mb === "number" && mb >= 0.1 && mb <= (TYPES[type].most || 0) && mb === tenth(mb);
const tenth = (mb) => Math.round(mb * 10) / 10;
const goodLength = (type, s) =>
  !!TYPES[type].length && Number.isInteger(s) && s > 0 && s <= LONGEST;

// a file from a backup can hold anything
function read(media, type) {
  const { on, mb, s, shrink, side, fps } =
    (media && typeof media === "object" && media[type]) || {};
  return {
    on: typeof on === "boolean" ? on : null,
    mb: goodSize(type, mb) ? mb : null,
    s: goodLength(type, s) ? s : null,
    shrink: TYPES[type].length && typeof shrink === "boolean" ? shrink : null,
    side: TYPES[type].length && SIDES.includes(side) ? side : null,
    fps: TYPES[type].length && RATES.includes(fps) ? fps : null,
  };
}

let state = { at: 0, off: false, media: {}, hide: HIDE };

/* { off, media, hide }. Up to 15 seconds old, unless "fresh" */
export async function feedSettings(env, fresh) {
  if (fresh || Date.now() - state.at > 15000) {
    const saved = await readJson(env, SETTINGS).catch(() => undefined);
    if (saved === undefined) return state; // it can't be read right now
    const data = (saved && saved.data) || {};
    state = {
      at: Date.now(),
      off: data.off === true,
      media: data.media || {},
      hide: goodHide(data.hide) ? data.hide : HIDE,
    };
  }
  return state;
}

// where one type stands for an account. "admin": logged in to the admin panel
function standing(type, media, user, admin) {
  const usual = TYPES[type];
  const [own, site] = [read(user.media, type), read(media, type)];
  let on = own.on;
  if (on === null) on = site.on;
  if (on === null) on = usual.on === true || admin || staff(user);
  return {
    on,
    max: Math.ceil((own.mb || site.mb || usual.mb || 0) * MB),
    seconds: own.s || site.s || 0,
    shrink: own.shrink ?? site.shrink ?? true,
    side: own.side ?? site.side ?? USUAL.side,
    fps: own.fps ?? site.fps ?? USUAL.fps,
  };
}

/* What an account may post: { pics, audio, video, gifs, all }. The first three are false or
   { max } in bytes, a video has { seconds, shrink, side, fps } too, 0 seconds for any length. "all": pictures and audio of one
   post together, also counted for a type that is off, so that the answer can say so. */
export async function limitsFor(env, user, admin, fresh) {
  const { media } = await feedSettings(env, fresh);
  const [pics, gifs, audio, video] = Object.keys(TYPES).map((type) =>
    standing(type, media, user, admin)
  );
  return {
    pics: pics.on && { max: pics.max },
    gifs: gifs.on && gifsOn(env),
    audio: audio.on && { max: audio.max },
    video: video.on && {
      max: video.max,
      seconds: video.seconds,
      shrink: video.shrink,
      side: video.side,
      fps: video.fps,
    },
    all: Math.min(FORM_MOST, PICS_EACH * pics.max + audio.max),
  };
}

/* ---- The admin panel ---- */

/* For each type what is set, what counts without it, and the most that can be set. "user" is left
   out for the whole site */
export async function describeMedia(env, user) {
  const { media } = await feedSettings(env, true);
  return Object.entries(TYPES).map(([type, usual]) => {
    const site = read(media, type);
    return {
      type,
      name: usual.name,
      ...(user
        ? read(user.media, type)
        : {
            ...site,
            on: site.on ?? usual.on,
            shrink: site.shrink ?? true,
            side: site.side ?? USUAL.side,
            fps: site.fps ?? USUAL.fps,
          }),
      usual: {
        mb: (user && site.mb) || usual.mb,
        s: (user && site.s) || 0,
        side: site.side ?? USUAL.side,
        fps: site.fps ?? USUAL.fps,
      },
      most: usual.most || 0,
      length: !!usual.length,
      sides: usual.length ? SIDES : undefined,
      rates: usual.length ? RATES : undefined,
      staff: !user && usual.on === "staff",
    };
  });
}

/* { type, on?, mb?, s?, shrink?, side?, fps? } from the panel: only what is in it changes, null is
   back to the usual. Gives { error }, or { type, set } for changeMedia(). "own": for one account */
export function readChange(body, own) {
  const type = String(body.type);
  if (!Object.hasOwn(TYPES, type)) return { error: "Bad request." };
  const { most, length, on: usual } = TYPES[type];
  const set = {};
  if ("on" in body) {
    const allowed = [true, false, ...(own ? [null] : usual === "staff" ? ["staff"] : [])];
    if (!allowed.includes(body.on)) return { error: "Bad request." };
    set.on = !own && body.on === usual ? null : body.on;
  }
  if ("mb" in body) {
    if (!most) return { error: "Bad request." };
    set.mb = typeof body.mb === "number" ? tenth(body.mb) : body.mb;
    if (set.mb !== null && !goodSize(type, set.mb)) return { error: "Use 0.1 to " + most + " MB." };
  }
  if ("s" in body) {
    if (!length) return { error: "Bad request." };
    if (body.s !== null && !goodLength(type, body.s))
      return { error: "Use a length from 1 second to 24 hours." };
    set.s = body.s;
  }
  if ("shrink" in body) {
    if (!length || ![true, false, ...(own ? [null] : [])].includes(body.shrink))
      return { error: "Bad request." };
    set.shrink = !own && body.shrink ? null : body.shrink;
  }
  for (const [name, values] of [
    ["side", SIDES],
    ["fps", RATES],
  ]) {
    if (!(name in body)) continue;
    if (!length || ![...values, ...(own ? [null] : [])].includes(body[name]))
      return { error: "Bad request." };
    set[name] = !own && body[name] === USUAL[name] ? null : body[name];
  }
  return Object.keys(set).length ? { type, set } : { error: "Bad request." };
}

/* Puts it into "data", a settings or account file. Gives what is new, in words, or false */
export function changeMedia(data, { type, set }, own) {
  const had = read(data.media, type);
  const news = Object.keys(set).filter((name) => set[name] !== had[name]);
  if (!news.length) return false;
  const now = Object.entries({ ...had, ...set }).filter(([, value]) => value !== null);
  const { [type]: _, ...rest } = data.media || {};
  if (now.length) rest[type] = Object.fromEntries(now);
  if (Object.keys(rest).length) data.media = rest;
  else delete data.media;

  const usual = own ? "site default" : "";
  const words = {
    on: (on) =>
      on === null
        ? usual || (type === "video" ? "staff only" : "on")
        : on
          ? own || type !== "video"
            ? "on"
            : "everyone"
          : "off",
    mb: (mb) => (mb === null ? usual || TYPES[type].mb + " MB" : mb + " MB"),
    s: (s) => (s === null ? usual || "no limit" : lengthText(s)),
    shrink: (shrink) => (shrink === null ? usual || "on" : shrink ? "on" : "off"),
    side: (side) => (side ?? (usual || USUAL.side)) + (side === null && usual ? "" : "p"),
    fps: (fps) => (fps ?? (usual || USUAL.fps)) + (fps === null && usual ? "" : " fps"),
  };
  const names = {
    on: "",
    mb: "Size: ",
    s: "Length: ",
    shrink: "Shrink: ",
    side: "Shrink to: ",
    fps: "Shrink to: ",
  };
  return news.map(
    (name) => names[name] + words[name](had[name]) + " \u2192 " + words[name](set[name])
  );
}
