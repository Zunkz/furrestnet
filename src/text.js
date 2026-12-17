// Editable page text. The original text lives in the page HTML (data-t / data-l / data-ta markers, see tools/build-text.py).
// Edits made in the admin panel (Text tab) are kept in R2 as one small JSON file and applied to the HTML by the Worker
// as the page is served, so visitors get the edited text straight away (no flash, nothing for search engines to miss).
import { TEXTS, GROUPS } from "./text-catalog.js";
import { track, cleanNote } from "./history.js";

const KEY = "text.json"; // R2 object holding { "<key>": "<edited value>" }; keys that aren't there use the original text
const BY_KEY = new Map(TEXTS.map((t) => [t.key, t]));
const JS_KEYS = TEXTS.filter((t) => t.js).map((t) => t.key); // texts that scripts put on the page
const MAX_TEXT = 1500;
const MAX_LINK = 600;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// {{word}} -> the site's gradient-coloured span
const rich = (s) => esc(s).replace(/\{\{([\s\S]*?)\}\}/g, '<span class="grad">$1</span>').replace(/\n/g, "<br>"); // line breaks typed in the admin panel
const flat = (s) => String(s).replace(/\s*\n\s*/g, " "); // titles and attributes (placeholders...) have no line breaks

/* Only real web links (or mailto / same-site paths) may be saved: never javascript: or data: URLs. */
export function cleanLink(v) {
  const s = String(v).trim();
  if (!s) return null;
  if (/^(https?:\/\/|mailto:)/i.test(s)) {
    try {
      if (/^https?:/i.test(s)) new URL(s);
      return s;
    } catch (_) {
      return null;
    }
  }
  if (/^(\/(?!\/)|#|\.\.?\/)/.test(s) || /^[\w-]+(\/[\w.-]*)*\/?$/.test(s)) return s; // /path, #anchor, radio/
  return null;
}

let cache = { at: 0, map: null };
export async function loadText(env, force) {
  if (!env.ASSET_STORE) return {};
  if (!force && cache.map && Date.now() - cache.at < 15000) return cache.map;
  let map = {};
  try {
    const obj = await env.ASSET_STORE.get(KEY);
    if (obj) {
      const raw = JSON.parse(await obj.text());
      for (const k of Object.keys(raw)) if (BY_KEY.has(k) && typeof raw[k] === "string") map[k] = raw[k];
    }
  } catch (_) {
    map = cache.map || {};
  }
  cache = { at: Date.now(), map };
  return map;
}

/* Applies the edits to an HTML response from the static files. */
export function applyText(res, ov) {
  const rw = new HTMLRewriter()
    .on("[data-t]", {
      element(el) {
        const k = el.getAttribute("data-t");
        if (!Object.prototype.hasOwnProperty.call(ov, k)) return;
        el.setInnerContent(el.tagName === "title" ? esc(flat(ov[k])) : rich(ov[k]), { html: true });
      },
    })
    .on("[data-l]", {
      element(el) {
        const k = el.getAttribute("data-l");
        if (!Object.prototype.hasOwnProperty.call(ov, k)) return;
        const u = cleanLink(ov[k]);
        if (u) el.setAttribute("href", u);
      },
    })
    .on("[data-ta]", {
      element(el) {
        for (const pair of (el.getAttribute("data-ta") || "").split(";")) {
          const i = pair.indexOf(":");
          const attr = pair.slice(0, i), k = pair.slice(i + 1);
          if (i > 0 && Object.prototype.hasOwnProperty.call(ov, k)) el.setAttribute(attr, flat(ov[k]));
        }
      },
    });
  const js = {};
  for (const k of JS_KEYS) if (Object.prototype.hasOwnProperty.call(ov, k)) js[k] = ov[k];
  if (Object.keys(js).length) rw.on("head", { element(el) { el.append("<script>window.FURREST_TEXT=" + JSON.stringify(js).replace(/</g, "\\u003c") + "</script>", { html: true }); } });
  const out = rw.transform(res);
  const headers = new Headers(out.headers);
  headers.delete("etag"); // the static file's etag no longer describes this body
  headers.set("cache-control", "public, no-cache");
  return new Response(out.body, { status: out.status, statusText: out.statusText, headers });
}

/* ---------------- admin API helpers (called from admin.js once the request is authenticated) ---------------- */

export async function describeText(env) {
  const ov = await loadText(env, true);
  return {
    groups: GROUPS,
    items: TEXTS.map((t) => ({
      key: t.key, kind: t.kind, group: t.group, label: t.label, hint: t.hint || "", gradient: !!t.gradient, long: !!t.long,
      original: t.default, value: Object.prototype.hasOwnProperty.call(ov, t.key) ? ov[t.key] : t.default,
      edited: Object.prototype.hasOwnProperty.call(ov, t.key),
    })),
  };
}

/* body: { values: { "<key>": "<new text>" | null } } where null (or the original text) goes back to the original.
   ctx (optional): { from, note, logKind } - who/what for the change log (see history.js). */
export async function saveText(env, body, ctx) {
  const values = body && typeof body.values === "object" && body.values ? body.values : null;
  if (!values) return { error: "Nothing to save.", status: 400 };
  const before = await loadText(env, true);
  const ov = { ...before };
  for (const k of Object.keys(values)) {
    const item = BY_KEY.get(k);
    if (!item) return { error: "Unknown text: " + k, status: 400 };
    let v = values[k];
    if (v === null) { delete ov[k]; continue; }
    if (typeof v !== "string") return { error: "Bad value for " + item.label, status: 400 };
    v = v.replace(/\r\n?/g, "\n").trim();
    if (item.kind === "link") {
      if (v.length > MAX_LINK) return { error: item.label + " is too long.", status: 400 };
      if (v === item.default) { delete ov[k]; continue; }
      if (!cleanLink(v)) return { error: `"${item.label}" must be a full web address starting with https:// (or mailto:).`, status: 400 };
    } else {
      if (v.length > MAX_TEXT) return { error: item.label + " is too long.", status: 400 };
      if (v === item.default) { delete ov[k]; continue; }
      v = v.replace(/[^\S\n]*\n[^\S\n]*/g, "\n").replace(/\n{3,}/g, "\n\n"); // line breaks are kept (shown as <br>)
    }
    ov[k] = v;
  }
  await env.ASSET_STORE.put(KEY, JSON.stringify(ov), { httpMetadata: { contentType: "application/json" } });
  cache = { at: Date.now(), map: ov };
  const names = Object.keys(values).map((k) => (BY_KEY.get(k) || {}).label).filter(Boolean);
  const fallback = "Edited " + (names.length === 1 ? names[0] : names.length + " texts");
  const note = (ctx && ctx.note) || cleanNote(body, fallback);
  const version = await track(env, "text", ov, note, (ctx && ctx.from) || "", before, (ctx && ctx.logKind) || "text");
  return { ok: true, version };
}

/* Puts a kept version back (see history.js). Unknown keys are dropped, and values go through the same checks as a save. */
export async function restoreText(env, data, ctx) {
  const values = {};
  if (data && typeof data === "object") for (const k of Object.keys(data)) if (BY_KEY.has(k) && typeof data[k] === "string") values[k] = data[k];
  const before = await loadText(env, true);
  for (const k of Object.keys(before)) if (!(k in values)) values[k] = null; // keys that aren't in that version go back to the original
  return saveText(env, { values }, ctx);
}
