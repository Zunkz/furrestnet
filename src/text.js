// Editable page text (Text tab). The original wording is in the page HTML, marked with
// data-t / data-l / data-ta (see tools/build-text.py). Edits live in R2 and are written into
// the HTML as it is served, so there is no flash of the old text.
import { TEXTS, GROUPS } from "./text-catalog.js";
import { track, cleanNote } from "./history.js";

const KEY = "text.json"; // { "<key>": "<edited value>" }, only the keys that were changed
const BY_KEY = new Map(TEXTS.map((t) => [t.key, t]));
const JS_KEYS = TEXTS.filter((t) => t.js).map((t) => t.key); // texts that scripts put on the page
const MAX_TEXT = 1500;
const MAX_LINK = 600;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// {{word}} -> the site's gradient-coloured span
const rich = (s) =>
  esc(s)
    .replace(/\{\{([\s\S]*?)\}\}/g, '<span class="grad">$1</span>')
    .replace(/\n/g, "<br>"); // line breaks typed in the admin panel

// titles and attributes (placeholders...) have no line breaks
const flat = (s) => String(s).replace(/\s*\n\s*/g, " ");

/* Only real web links, mailto and same-site paths. Never javascript: or data: URLs. */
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

  // /path, #anchor, radio/
  if (/^(\/(?!\/)|#|\.\.?\/)/.test(s) || /^[\w-]+(\/[\w.-]*)*\/?$/.test(s)) return s;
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
      for (const key of Object.keys(raw))
        if (BY_KEY.has(key) && typeof raw[key] === "string") map[key] = raw[key];
    }
  } catch (_) {
    map = cache.map || {};
  }

  cache = { at: Date.now(), map };
  return map;
}

/* Applies the edits to an HTML response from the static files. */
export function applyText(res, edits) {
  const rewriter = new HTMLRewriter()
    .on("[data-t]", {
      element(el) {
        const key = el.getAttribute("data-t");
        if (!Object.prototype.hasOwnProperty.call(edits, key)) return;
        el.setInnerContent(el.tagName === "title" ? esc(flat(edits[key])) : rich(edits[key]), {
          html: true,
        });
      },
    })
    .on("[data-l]", {
      element(el) {
        const key = el.getAttribute("data-l");
        if (!Object.prototype.hasOwnProperty.call(edits, key)) return;
        const link = cleanLink(edits[key]);
        if (link) el.setAttribute("href", link);
      },
    })
    .on("[data-ta]", {
      element(el) {
        for (const pair of (el.getAttribute("data-ta") || "").split(";")) {
          const colon = pair.indexOf(":");
          const attr = pair.slice(0, colon);
          const key = pair.slice(colon + 1);
          if (colon > 0 && Object.prototype.hasOwnProperty.call(edits, key))
            el.setAttribute(attr, flat(edits[key]));
        }
      },
    });

  const scripted = {};
  for (const key of JS_KEYS)
    if (Object.prototype.hasOwnProperty.call(edits, key)) scripted[key] = edits[key];
  if (Object.keys(scripted).length)
    rewriter.on("head", {
      element(el) {
        el.append(
          "<script>window.FURREST_TEXT=" +
            JSON.stringify(scripted).replace(/</g, "\\u003c") +
            "</script>",
          { html: true }
        );
      },
    });

  const out = rewriter.transform(res);
  const headers = new Headers(out.headers);
  headers.delete("etag"); // the static file's etag no longer describes this body
  headers.set("cache-control", "public, no-cache");
  return new Response(out.body, { status: out.status, statusText: out.statusText, headers });
}

/* ---- Admin API ---- */

export async function describeText(env) {
  const edits = await loadText(env, true);
  return {
    groups: GROUPS,
    items: TEXTS.map((item) => ({
      key: item.key,
      kind: item.kind,
      group: item.group,
      label: item.label,
      hint: item.hint || "",
      gradient: !!item.gradient,
      long: !!item.long,
      original: item.default,
      value: Object.prototype.hasOwnProperty.call(edits, item.key) ? edits[item.key] : item.default,
      edited: Object.prototype.hasOwnProperty.call(edits, item.key),
    })),
  };
}

/* body: { values: { "<key>": "<new text>" | null } }, null = back to the original.
   ctx (optional): { from, note, logKind } for the change log, see history.js */
export async function saveText(env, body, ctx) {
  const values = body && typeof body.values === "object" && body.values ? body.values : null;
  if (!values) return { error: "Nothing to save.", status: 400 };

  const before = await loadText(env, true);
  const next = { ...before };
  for (const key of Object.keys(values)) {
    const item = BY_KEY.get(key);
    if (!item) return { error: "Unknown text: " + key, status: 400 };

    let value = values[key];
    if (value === null) {
      delete next[key];
      continue;
    }
    if (typeof value !== "string") return { error: "Bad value for " + item.label, status: 400 };
    value = value.replace(/\r\n?/g, "\n").trim();
    if (item.kind === "link") {
      if (value.length > MAX_LINK) return { error: item.label + " is too long.", status: 400 };
      if (value === item.default) {
        delete next[key];
        continue;
      }
      if (!cleanLink(value))
        return {
          error: `"${item.label}" must be a full web address starting with https:// (or mailto:).`,
          status: 400,
        };
    } else {
      if (value.length > MAX_TEXT) return { error: item.label + " is too long.", status: 400 };
      if (value === item.default) {
        delete next[key];
        continue;
      }
      // line breaks are kept (shown as <br>)
      value = value.replace(/[^\S\n]*\n[^\S\n]*/g, "\n").replace(/\n{3,}/g, "\n\n");
    }

    next[key] = value;
  }

  await env.ASSET_STORE.put(KEY, JSON.stringify(next), {
    httpMetadata: { contentType: "application/json" },
  });
  cache = { at: Date.now(), map: next };
  const names = Object.keys(values)
    .map((key) => (BY_KEY.get(key) || {}).label)
    .filter(Boolean);
  const fallback = "Edited " + (names.length === 1 ? names[0] : names.length + " texts");
  const note = (ctx && ctx.note) || cleanNote(body, fallback);
  const version = await track(
    env,
    "text",
    next,
    note,
    (ctx && ctx.from) || "",
    before,
    (ctx && ctx.logKind) || "text"
  );

  return { ok: true, version };
}

/* Puts a kept version back. Unknown keys are dropped; the rest is checked like a normal save. */
export async function restoreText(env, data, ctx) {
  const values = {};
  if (data && typeof data === "object")
    for (const key of Object.keys(data))
      if (BY_KEY.has(key) && typeof data[key] === "string") values[key] = data[key];
  const before = await loadText(env, true);

  // keys that aren't in that version go back to the original
  for (const key of Object.keys(before)) if (!(key in values)) values[key] = null;
  return saveText(env, { values }, ctx);
}
