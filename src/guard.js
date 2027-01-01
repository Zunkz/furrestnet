// Slows down anyone who tries the same thing over and over: wrong admin passwords, form spam.
// Counts per visitor in R2 (guard/<kind>/<visitor>). The visitor is a hash of the network
// address, never the address itself.
//   const { ok, wait } = await take(env, request, "login", { max: 5, minutes: 15 });
//   await clear(env, request, "login");
export const GUARD = "guard/"; // left out of the Files tab and of backups

const minute = 60000;

async function keyFor(env, request, kind) {
  let ip = request.headers.get("cf-connecting-ip") || "local";
  // one home has a whole block of IPv6 addresses: the first four groups, with "::" filled in
  if (ip.includes(":")) {
    const [head, tail] = ip.toLowerCase().split("::");
    const groups = head ? head.split(":") : [];
    const rest = tail ? tail.split(":") : [];
    if (tail !== undefined) while (groups.length + rest.length < 8) groups.push("0");
    ip = [...groups, ...rest]
      .slice(0, 4)
      .map((group) => group.replace(/^0+(?=.)/, ""))
      .join(":");
  }
  const text = ip + "|" + (env.ADMIN_SECRET || env.ADMIN_PASSWORD || "");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const hex = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return GUARD + kind + "/" + hex.slice(0, 32);
}

// Counts one try. Not ok once there were "max" within "minutes"; "wait" is in seconds.
export async function take(env, request, kind, { max, minutes }) {
  if (!env.ASSET_STORE) return { ok: true, wait: 0 };
  try {
    const key = await keyFor(env, request, kind);
    // several at once have to count one by one, so a lost race tries again
    for (let tries = 0; tries < 5; tries++) {
      const now = Date.now();
      const old = await env.ASSET_STORE.get(key);
      let state = old ? await old.json().catch(() => null) : null;
      if (!state || !(state.until > now)) state = { count: 0, until: now + minutes * minute };
      if (state.count >= max) return { ok: false, wait: Math.ceil((state.until - now) / 1000) };

      state.count++;
      // R2 takes one write a second per file and refuses the rest: those tries don't get through
      const saved = await env.ASSET_STORE.put(key, JSON.stringify(state), {
        onlyIf: old ? { etagMatches: old.etag } : { etagDoesNotMatch: "*" },
      }).catch(() => null);
      if (saved) {
        if (Math.random() < 0.05) await sweep(env);
        return { ok: true, wait: 0 };
      }
      await new Promise((done) => setTimeout(done, 300));
    }
    return { ok: false, wait: 5 };
  } catch (err) {
    // storage trouble must not lock anyone out
    console.error("guard: " + (err && err.message));
    return { ok: true, wait: 0 };
  }
}

/* Did they use up their tries? Only looks, which costs no write. */
export async function spent(env, request, kind, max) {
  if (!env.ASSET_STORE) return { ok: true, wait: 0 };
  try {
    const old = await env.ASSET_STORE.get(await keyFor(env, request, kind));
    const state = old ? await old.json() : null;
    const left = state ? state.until - Date.now() : 0;
    return state && left > 0 && state.count >= max
      ? { ok: false, wait: Math.ceil(left / 1000) }
      : { ok: true, wait: 0 };
  } catch (_) {
    return { ok: true, wait: 0 };
  }
}

export async function clear(env, request, kind) {
  if (!env.ASSET_STORE) return;
  try {
    await env.ASSET_STORE.delete(await keyFor(env, request, kind));
  } catch (_) {}
}

// counters nobody touched for a day
async function sweep(env) {
  const { objects } = await env.ASSET_STORE.list({ prefix: GUARD, limit: 500 });
  const old = objects.filter((o) => Date.now() - o.uploaded.getTime() > 1440 * minute);
  if (old.length) await env.ASSET_STORE.delete(old.map((o) => o.key));
}

// "about 12 minutes"
export const waitText = (seconds) =>
  seconds < 90 ? "a minute" : "about " + Math.ceil(seconds / 60) + " minutes";
