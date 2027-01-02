// Runs by itself on every publish ("build" in wrangler.jsonc). Visitors never get a comment:
//   public/           is copied to .site/, the folder that goes online, without any comments
//   tools/admin.html  becomes src/admin-page.js, also without them
//   the time zone part of public/js/features/events.js becomes src/venue-time.js, for the Worker
// The files in the project keep theirs. If something can't be cleaned safely the publish stops
// and the live site stays as it was.
// Try it with:  node tools/publish.mjs
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FROM = path.join(ROOT, "public");
const TO = path.join(ROOT, ".site");
const OLD = ["dist/", "music/events/"]; // leftovers: the first version of the site, the old events page

// a "/" after one of these starts a regular expression, elsewhere it divides
const BEFORE_REGEX =
  /^(return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/;

/* Collects the output; a line that only held a comment disappears completely */
function writer() {
  let out = "";
  return {
    add: (s) => (out += s),
    comment(source, end, hadBreak) {
      const line = out.slice(out.lastIndexOf("\n") + 1);
      const rest = /^[ \t]*(\r?\n|$)/.exec(source.slice(end));
      if (!line.trim() && rest) {
        out = out.slice(0, out.length - line.length);
        return end + rest[0].length;
      }
      if (rest) out = out.replace(/[ \t]+$/, "");
      else out += hadBreak ? "\n" : " ";
      return end;
    },
    get text() {
      return out;
    },
  };
}

export function cleanJs(source) {
  const out = writer();
  const braces = []; // "`" for a ${ in a template
  const parens = []; // true for the brackets of if, while, for and with
  let last = ""; // the previous word or sign
  let i = 0;

  function template() {
    // from after the ` or the } up to the closing ` or the next ${
    const start = i;
    while (i < source.length) {
      if (source[i] === "\\") i += 2;
      else if (source[i] === "`") {
        i++;
        last = "x";
        break;
      } else if (source[i] === "$" && source[i + 1] === "{") {
        i += 2;
        braces.push("`");
        last = "{";
        break;
      } else i++;
    }
    out.add(source.slice(start, i));
  }

  while (i < source.length) {
    const c = source[i];
    const two = source.slice(i, i + 2);

    if (two === "//" || (i === 0 && two === "#!")) {
      let end = source.indexOf("\n", i);
      if (end < 0) end = source.length;
      else if (source[end - 1] === "\r") end--;
      i = out.comment(source, end, false);
    } else if (two === "/*") {
      const end = source.indexOf("*/", i + 2);
      if (end < 0) throw new Error("a comment never ends");
      i = out.comment(source, end + 2, source.slice(i, end).includes("\n"));
    } else if (c === '"' || c === "'") {
      const start = i++;
      while (i < source.length && source[i] !== c) i += source[i] === "\\" ? 2 : 1;
      i++;
      out.add(source.slice(start, i));
      last = "x";
    } else if (c === "`") {
      out.add(c);
      i++;
      template();
    } else if (c === "/" && (/^[^\w$)\]}]?$/.test(last) || BEFORE_REGEX.test(last))) {
      const start = i++;
      for (let set = false; i < source.length && (set || source[i] !== "/"); i++) {
        if (source[i] === "\n") throw new Error("a regular expression never ends");
        if (source[i] === "\\") i++;
        else if (source[i] === "[") set = true;
        else if (source[i] === "]") set = false;
      }
      i++;
      out.add(source.slice(start, i));
      last = "x";
    } else if (/[\w$\u0080-\uffff]/.test(c)) {
      const word = /^[\w$\u0080-\uffff]+/.exec(source.slice(i, i + 5000))[0];
      out.add(word);
      i += word.length;
      // a property may be called "in" or "return"
      last = last === "." ? "x" : word;
    } else {
      if (c === "(") parens.push(/^(if|while|for|with)$/.test(last));
      if (c === "{") braces.push("{");
      out.add(c);
      i++;
      if (c === ")") last = parens.pop() ? "" : ")";
      else if (c === "}" && braces.pop() === "`") template();
      else if (!/\s/.test(c)) last = c;
    }
  }
  return out.text;
}

export function cleanCss(source) {
  const out = writer();
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    const url = c === "u" && /^url\(\s*[^"'\s)][^)]*\)/i.exec(source.slice(i, i + 100000));
    if (c === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      if (end < 0) throw new Error("a comment never ends");
      i = out.comment(source, end + 2, false);
    } else if (c === '"' || c === "'") {
      const start = i++;
      while (i < source.length && source[i] !== c) i += source[i] === "\\" ? 2 : 1;
      i++;
      out.add(source.slice(start, i));
    } else if (url) {
      out.add(url[0]);
      i += url[0].length;
    } else {
      out.add(c);
      i++;
    }
  }
  return out.text;
}

const isCode = (tag) =>
  !/\btype\s*=/i.test(tag) || /type\s*=\s*["']?(module|text\/java)/i.test(tag);

export function cleanHtml(source) {
  const out = writer();
  const next = /<!--|<(script|style|textarea)\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi;
  let i = 0;
  while (true) {
    next.lastIndex = i;
    const found = next.exec(source);
    if (!found) break;
    out.add(source.slice(i, found.index));

    if (found[0] === "<!--") {
      const end = source.indexOf("-->", next.lastIndex);
      if (end < 0) throw new Error("a comment never ends");
      i = out.comment(source, end + 3, false);
      continue;
    }

    const name = found[1].toLowerCase();
    const end = source.toLowerCase().indexOf("</" + name, next.lastIndex);
    if (end < 0) throw new Error("<" + name + "> never ends");
    const inside = source.slice(next.lastIndex, end);
    out.add(found[0]);
    if (name === "script" && isCode(found[0])) out.add(checked(cleanJs(inside)));
    else out.add(name === "style" ? cleanCss(inside) : inside);
    i = end;
  }
  out.add(source.slice(i));
  return out.text;
}

// stops the publish if the code no longer reads as JavaScript
function checked(code) {
  if (!/^\s*(import|export)\b/m.test(code)) new vm.Script(code);
  return code;
}

const CLEAN = {
  ".js": (text) => checked(cleanJs(text)),
  ".css": cleanCss,
  ".html": cleanHtml,
  ".svg": cleanHtml,
};

// Browsers keep css and js for a year (public/_headers), so their address has to change whenever
// one of them does: the ?v= is made here from what goes online, also when build.py wasn't run.
const stamp = (text, v) => text.replace(/\?v=[0-9a-f]{8}\b/g, "?v=" + v);

// The pages ask for their stylesheets as one file: a row of links becomes a single link.
const SHEETS = /(?:[ \t]*<link rel="stylesheet" href="\/?css\/[\w-]+\.css\?v=[0-9a-f]{8}" \/>\r?\n){2,}/g;

function joinSheets(html, files) {
  return html.replace(SHEETS, (row) => {
    const names = [...row.matchAll(/href="(\/?)(css\/[\w-]+\.css)/g)];
    const css = names.map((found) => {
      const file = files.get(found[2]);
      if (!file) throw new Error(found[2] + " is missing");
      return file.toString("utf8");
    });
    const text = css.join("\n");
    if (/@(import|charset)\b/.test(text)) throw new Error("@import can't be joined");
    let n = 1;
    let name = "css/all.css";
    while (files.has(name) && files.get(name).toString("utf8") !== text)
      name = "css/all-" + ++n + ".css"; // other pages use fewer of them
    files.set(name, Buffer.from(text));
    return '    <link rel="stylesheet" href="' + names[0][1] + name + '?v=00000000" />\n';
  });
}

function put(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // untouched files stay untouched, or "wrangler dev" would keep restarting
  if (!fs.existsSync(file) || !fs.readFileSync(file).equals(Buffer.from(content)))
    fs.writeFileSync(file, content);
}

function publish() {
  const files = new Map(); // what goes online, by address
  let saved = 0;
  for (const entry of fs.readdirSync(FROM, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath || entry.path, entry.name);
    const name = path.relative(FROM, file);
    if (OLD.some((old) => name.split(path.sep).join("/").startsWith(old))) continue;

    let content = fs.readFileSync(file);
    const clean = CLEAN[path.extname(name).toLowerCase()];
    if (clean) {
      const before = content.length;
      try {
        content = Buffer.from(clean(content.toString("utf8")));
      } catch (err) {
        throw new Error("public/" + name + ": " + err.message);
      }
      saved += before - content.length;
    }
    files.set(name.split(path.sep).join("/"), content);
  }

  const hash = createHash("sha1");
  for (const name of [...files.keys()].sort())
    if (/^(css|js)\/.*\.(css|js)$/.test(name)) hash.update(name).update(files.get(name));
  const v = hash.digest("hex").slice(0, 8);
  for (const name of [...files.keys()].filter((one) => one.endsWith(".html")).sort())
    files.set(name, Buffer.from(stamp(joinSheets(files.get(name).toString("utf8"), files), v)));

  const made = new Set([...files.keys()].map((name) => path.normalize(name)));
  for (const [name, content] of files) put(path.join(TO, name), content);

  for (const entry of fs.readdirSync(TO, { recursive: true, withFileTypes: true })) {
    const file = path.join(entry.parentPath || entry.path, entry.name);
    if (entry.isFile() && !made.has(path.relative(TO, file))) fs.rmSync(file);
  }

  const admin = cleanHtml(fs.readFileSync(path.join(ROOT, "tools", "admin.html"), "utf8"));
  put(
    path.join(ROOT, "src", "admin-page.js"),
    "// generated by tools/publish.mjs from tools/admin.html - edit that file instead\n" +
      "export default " +
      JSON.stringify(admin) +
      ";\n"
  );

  // the Worker tells Google the start in the venue's own time (src/sitemap.js)
  const events = fs.readFileSync(path.join(FROM, "js", "features", "events.js"), "utf8");
  const zones = /\/\* VENUE-TIME-START[^]*?\*\/([^]*?)\/\* VENUE-TIME-END \*\//.exec(events);
  if (!zones) throw new Error("public/js/features/events.js: the VENUE-TIME part is gone");
  put(
    path.join(ROOT, "src", "venue-time.js"),
    "// generated by tools/publish.mjs from public/js/features/events.js - edit that file instead\n" +
      cleanJs(zones[1]).trim() +
      "\nexport { venueZone, venueDate };\n"
  );
  console.log(made.size + " files without comments, " + Math.round(saved / 1024) + " KB smaller");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) publish();
