#!/usr/bin/env python3
"""
One command keeps the site consistent:

  python3 tools/build.py          # rebuild
  python3 tools/build.py --check  # only verify (exit 1 if something is out of date or missing)

public/index.html is the ONE page you edit. This script then:
  1. stamps every local css/js reference with ?v=<hash of all css+js files>, so visitors always get fresh files
     after a change (no more hand-bumping ?v=650);
  2. writes the copies the host needs for real URLs: home/, music/ (the Radio page), rules/, music/events/, music/index/ (the Music Index), music/index/request/ (the Music Index with its request form open) and music/request/ (the Radio page with its request panel open),
     each identical to index.html except for its <base href>;
  3. checks every css/js/asset file the page points at really exists.
Run it after editing index.html, any css/js file or artists.js, and before deploying.
"""
import hashlib, re, sys
from pathlib import Path

PUB = Path(__file__).resolve().parent.parent / "public"
MASTER = PUB / "index.html"
COPIES = {"home": "../", "music": "../", "rules": "../", "music/events": "../../", "music/index": "../../", "music/index/request": "../../../", "music/request": "../../"}
REF = re.compile(r'((?:src|href)=")(/?(?:css|js)/[^"?]+)(\?v=[0-9a-f]+|\?v=\d+)?(")')

def version():
    h = hashlib.sha1()
    for p in sorted(list((PUB / "css").rglob("*.css")) + list((PUB / "js").rglob("*.js"))):
        h.update(p.relative_to(PUB).as_posix().encode()); h.update(p.read_bytes())
    return h.hexdigest()[:8]

def file_hash(rel):
    return hashlib.sha1((PUB / rel).read_bytes()).hexdigest()[:8]

def stamped(html, v):
    html = REF.sub(lambda m: m.group(1) + m.group(2) + "?v=" + v + m.group(4), html)
    # spotlight artist icon: icons are cached for 30 days (_headers), so stamp it with its own file hash; replacing the image changes the URL
    ICON = "assets/icons/spotlight-avatar.webp"
    return re.sub(r'(src=")' + re.escape(ICON) + r'(?:\?v=[0-9a-f]+)?(")', lambda m: m.group(1) + ICON + "?v=" + file_hash(ICON) + m.group(2), html)

def make_copy(html, folder, v):
    base = '    <base href="%s" />\n' % COPIES[folder]
    html = html.replace('    <script src="js/core/router.js', base + '    <script src="js/core/router.js', 1)
    if folder.startswith("music/index"):
        html = html.replace('    <script src="js/core/router.js', '    <link rel="preload" as="script" href="js/data/artists.js?v=%s" />\n    <script src="js/core/router.js' % v, 1)
    return html

def main():
    check = "--check" in sys.argv
    v = version()
    master = stamped(MASTER.read_text(encoding="utf-8"), v)
    want = {MASTER: master}
    for folder in COPIES:
        want[PUB / folder / "index.html"] = make_copy(master, folder, v)
    nf = PUB / "404.html"
    want[nf] = stamped(nf.read_text(encoding="utf-8"), v)
    bad = 0
    for path, text in want.items():
        cur = path.read_text(encoding="utf-8") if path.exists() else None
        if cur != text:
            bad += 1
            if check: print("out of date:", path.relative_to(PUB))
            else:
                path.parent.mkdir(parents=True, exist_ok=True); path.write_text(text, encoding="utf-8"); print("wrote", path.relative_to(PUB))
    missing = []
    for m in re.finditer(r'(?:src|href)="((?:css|js|assets)/[^"?#]+)', master):
        if not (PUB / m.group(1)).exists(): missing.append(m.group(1))
    for r in missing: print("MISSING FILE:", r)
    print("version", v, "-", "all pages current" if not bad else ("%d page(s) %s" % (bad, "need a rebuild" if check else "updated")))
    sys.exit(1 if (missing or (check and bad)) else 0)

if __name__ == "__main__":
    main()
