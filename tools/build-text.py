#!/usr/bin/env python3
"""Builds src/text-catalog.js: the list of editable texts/links shown in the admin panel's Text tab.

The markers live in the page HTML:
  data-t="key"                      the element's content is editable (original text = what's written in the HTML)
  data-l="key"                      the element's link (href) is editable
  data-ta="attr:key;attr2:key"      attributes (placeholder, aria-label, content) are editable
Labels/groups come from tools/text-labels.json. Run after changing any marker or label:

  python3 tools/build-text.py
"""
import html
import json
import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGES = [ROOT / "public" / "index.html", ROOT / "public" / "404.html"]
LABELS = json.loads((ROOT / "tools" / "text-labels.json").read_text(encoding="utf-8"))
LONG = 70  # characters; longer texts are marked "long"


def to_text(inner):
    """Page HTML -> the text shown in the panel, with gradient words in {{braces}}."""
    text = re.sub(
        r'<span class="grad"[^>]*>(.*?)</span>',
        lambda m: "{{" + m.group(1) + "}}",
        inner,
        flags=re.S,
    )
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


class Scan(HTMLParser):
    """Collects the marked elements of a page in self.items, as (kind, key, original text)."""

    def __init__(self, src):
        super().__init__(convert_charrefs=False)
        self.src = src
        self.items = []
        self.open = []  # data-t elements whose end tag hasn't come yet

        self.lines = [0]  # where each line starts in src
        for line in src.split("\n"):
            self.lines.append(self.lines[-1] + len(line) + 1)

    def src_pos(self):
        line, column = self.getpos()
        return self.lines[line - 1] + column

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)

        if "data-t" in attrs:
            inner = self.src_pos() + len(self.get_starttag_text())
            self.open.append({"tag": tag, "key": attrs["data-t"], "from": inner, "depth": 1})
        if "data-l" in attrs:
            self.items.append(("link", attrs["data-l"], attrs.get("href", "")))
        if "data-t" in attrs:
            return

        if "data-ta" in attrs:
            for pair in attrs["data-ta"].split(";"):
                attr, key = pair.split(":", 1)
                self.items.append(("attr", key, html.unescape(attrs.get(attr, ""))))

        for marked in self.open:
            if marked["tag"] == tag:
                marked["depth"] += 1

    def handle_endtag(self, tag):
        for marked in list(self.open):
            if marked["tag"] != tag:
                continue
            marked["depth"] -= 1
            if marked["depth"] == 0:
                self.open.remove(marked)
                inner = self.src[marked["from"]:self.src_pos()]
                self.items.append(("text", marked["key"], to_text(inner)))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if not self.open:
            return

        # a self-closing element has no content, so don't wait for its end tag
        last = self.open[-1]
        end = self.src_pos() + len(self.get_starttag_text())
        if last["tag"] == tag and last["depth"] == 1 and last["from"] == end:
            self.open.pop()


def page_entry(kind, key, default):
    label = LABELS.get(key)
    if not label:
        print("WARNING: no label for", key)
        label = ["Other", key]

    entry = {
        "key": key,
        "kind": "link" if kind == "link" else "text",
        "group": label[0],
        "label": label[1],
        "default": default,
    }
    if len(label) > 2:
        entry["hint"] = label[2]
    if "{{" in default:
        entry["gradient"] = True
        entry.setdefault("hint", "Wrap words in {{double braces}} for the gradient colour, e.g. " + default)
    if len(default) > LONG:
        entry["long"] = True
    return entry


def script_entries():
    """Texts that scripts put on the page: see T() in js/core/router.js."""
    rows = json.loads((ROOT / "tools" / "js-text.json").read_text(encoding="utf-8"))
    entries = []
    for key, group, label, default in rows:
        entry = {"key": key, "kind": "text", "group": group, "label": label, "default": default, "js": True}
        if len(default) > LONG:
            entry["long"] = True
        entries.append(entry)
    return entries


def main():
    seen = {}
    entries = []

    for page in PAGES:
        src = page.read_text(encoding="utf-8")
        scan = Scan(src)
        scan.feed(src)
        scan.close()

        for kind, key, default in scan.items:
            if key in seen:
                if seen[key]["default"] != default:
                    print("WARNING: key %r has different originals in different places" % key)
                continue
            seen[key] = page_entry(kind, key, default)
            entries.append(seen[key])

    for entry in script_entries():
        seen[entry["key"]] = entry
        entries.append(entry)

    keys = [key for key in LABELS if not key.startswith("_")]
    for key in keys:
        if key not in seen:
            print("note: label for unused key", key)

    # same order as the labels file, anything unknown last
    groups = [group["name"] for group in LABELS["_groups"]]

    def position(entry):
        group = groups.index(entry["group"]) if entry["group"] in groups else 99
        key = keys.index(entry["key"]) if entry["key"] in keys else 999
        return group, key

    entries.sort(key=position)

    out = "// generated by tools/build-text.py - edit the data-t markers in public/index.html and tools/text-labels.json instead\n"
    out += "export const GROUPS = " + json.dumps(LABELS["_groups"], indent=2) + ";\n"
    out += "export const TEXTS = " + json.dumps(entries, indent=2, ensure_ascii=False) + ";\n"
    (ROOT / "src" / "text-catalog.js").write_text(out, encoding="utf-8")
    print("wrote src/text-catalog.js with %d items" % len(entries))


if __name__ == "__main__":
    main()
