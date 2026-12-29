// Spam limits for the public forms, counted per visitor (see guard.js).
import { take, waitText } from "./guard.js";

const TRIES = 60; // an hour, whatever was sent
const SENDS = { event: 6, submit: 10, request: 10, takedown: 5, own: 30 }; // an hour, only what gets saved
const EVENTS_A_DAY = 20; // keeps one visitor from filling the events queue

const waitError = (wait) => "Too many requests. Try again in " + waitText(wait) + ".";

// Did this come from the site's own pages? Older browsers may leave out all of these headers,
// so nothing at all is let through, with the same limits.
export function sameSite(request, env) {
  const site = request.headers.get("sec-fetch-site");
  const from = request.headers.get("origin") || request.headers.get("referer");
  if (!from) return !site || site === "same-origin";

  const extra = String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  try {
    const { host, origin } = new URL(from);
    return host === new URL(request.url).host || extra.includes(origin) || extra.includes(host);
  } catch (_) {
    return false;
  }
}

// Before the body is read. Returns the error to show, or "".
export async function tooManyTries(request, env, form, isAdmin) {
  if (await isAdmin()) return "";
  const { ok, wait } = await take(env, request, form + "-try", { max: TRIES, minutes: 60 });
  return ok ? "" : waitError(wait);
}

// Once everything in it is fine, just before saving. Returns the error to show, or "".
export async function tooManySends(request, env, form, isAdmin) {
  if (await isAdmin()) return "";
  const { ok, wait } = await take(env, request, form, { max: SENDS[form], minutes: 60 });
  if (!ok) return waitError(wait);

  if (form === "event") {
    const day = await take(env, request, "event-day", { max: EVENTS_A_DAY, minutes: 1440 });
    if (!day.ok) return "Too many requests. Try again tomorrow.";
  }
  return "";
}
