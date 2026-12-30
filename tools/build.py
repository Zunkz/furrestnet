#!/usr/bin/env python3
"""
Stamps the pages and writes their copies. Run it after changing index.html, any css/js file
or artists.js, and before deploying.

  python3 tools/build.py          # rebuild
  python3 tools/build.py --check  # only verify (exit 1 if something is out of date or missing)

public/index.html is the one page to edit. From it, this script:
  1. adds ?v=<hash of all css+js files> to every local css/js link, so visitors get fresh files;
  2. writes the copies the host needs for real URLs (see COPIES), the same page with its own <base href>;
  3. checks that every css/js/asset file the page points at exists.
"""
import hashlib
import re
import sys
from pathlib import Path

PUB = Path(__file__).resolve().parent.parent / "public"
MASTER = PUB / "index.html"

# folder -> its <base href>
COPIES = {
    "home": "../",
    "music": "../",  # the Radio page
    "rules": "../",
    "feed": "../",
    "music/events": "../../",
    "music/index": "../../",  # the Music Index
    "music/index/request": "../../../",  # the Index with its request form open
    "music/request": "../../",  # the Radio page with its request panel open
}

REF = re.compile(r'((?:src|href)=")(/?(?:css|js)/[^"?]+)(\?v=[0-9a-f]+|\?v=\d+)?(")')
ICON = "assets/icons/spotlight-avatar.webp"
ROUTER = '    <script src="js/core/router.js'


def version():
    """Hash of the names and contents of all css and js files."""
    files = list((PUB / "css").rglob("*.css")) + list((PUB / "js").rglob("*.js"))
    digest = hashlib.sha1()
    for path in sorted(files):
        digest.update(path.relative_to(PUB).as_posix().encode())
        digest.update(path.read_bytes())
    return digest.hexdigest()[:8]


def file_hash(rel):
    return hashlib.sha1((PUB / rel).read_bytes()).hexdigest()[:8]


def stamped(html, v):
    html = REF.sub(lambda m: m.group(1) + m.group(2) + "?v=" + v + m.group(4), html)

    # icons are cached for 30 days (_headers), so the spotlight icon gets a hash of its own
    icon = re.compile(r'(src=")' + re.escape(ICON) + r'(?:\?v=[0-9a-f]+)?(")')
    return icon.sub(lambda m: m.group(1) + ICON + "?v=" + file_hash(ICON) + m.group(2), html)


def make_copy(html, folder, v):
    base = '    <base href="%s" />\n' % COPIES[folder]
    html = html.replace(ROUTER, base + ROUTER, 1)

    if folder.startswith("music/index"):
        preload = '    <link rel="preload" as="script" href="js/data/artists.js?v=%s" />\n' % v
        html = html.replace(ROUTER, preload + ROUTER, 1)
    return html


def missing_files(html):
    refs = re.findall(r'(?:src|href)="((?:css|js|assets)/[^"?#]+)', html)
    return [ref for ref in refs if not (PUB / ref).exists()]


def main():
    check = "--check" in sys.argv
    v = version()

    master = stamped(MASTER.read_text(encoding="utf-8"), v)
    pages = {MASTER: master}
    for folder in COPIES:
        pages[PUB / folder / "index.html"] = make_copy(master, folder, v)
    for name in ("404.html", "privacy/index.html"):  # pages of their own
        pages[PUB / name] = stamped((PUB / name).read_text(encoding="utf-8"), v)

    outdated = 0
    for path, text in pages.items():
        current = path.read_text(encoding="utf-8") if path.exists() else None
        if current == text:
            continue
        outdated += 1
        if check:
            print("out of date:", path.relative_to(PUB))
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
            print("wrote", path.relative_to(PUB))

    missing = missing_files(master)
    for ref in missing:
        print("MISSING FILE:", ref)

    if not outdated:
        status = "all pages current"
    else:
        status = "%d page(s) %s" % (outdated, "need a rebuild" if check else "updated")
    print("version", v, "-", status)

    sys.exit(1 if missing or (check and outdated) else 0)


if __name__ == "__main__":
    main()
