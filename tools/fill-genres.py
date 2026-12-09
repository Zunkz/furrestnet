#!/usr/bin/env python3
"""
Fill in blank genres AND direct artist links in js/data/artists.js from MusicBrainz (free, no key).

MusicBrainz lists each artist's official links. This script picks out the ones the Music Index understands and saves them
on the artist's line, so the "Find on..." menu opens the artist's real page instead of a search:

  Spotify      -> 5th value, the 22-character artist id        (shown as the green Spotify button)
  Bandcamp, SoundCloud, YouTube, Apple Music, Tidal, Mixcloud
               -> 6th value, {"Bandcamp": "https://...", ...}  (the same box the admin panel's Artists tab edits)

  python3 tools/fill-genres.py                       # preview everything, nothing in artists.js is changed
  python3 tools/fill-genres.py --write               # ...and save genres + links into js/data/artists.js
  python3 tools/fill-genres.py --links-only --write  # just the links
  python3 tools/fill-genres.py --genres-only --write # just the genres
  python3 tools/fill-genres.py --starred-only        # only artists with the yellow Furry Radio star
  python3 tools/fill-genres.py --limit 20            # try the first 20 artists that need something
  python3 tools/fill-genres.py --strict --write      # only accept an artist when something we already know agrees (see below)
  python3 tools/fill-genres.py --refresh             # ignore the saved lookups and ask MusicBrainz again

* MusicBrainz is the only source. No key needed, but it knows fewer very small artists.
* Only blanks are filled: genres, a Spotify id or a link you already have is never replaced.
* Names are matched exactly (ignoring case/punctuation). If two MusicBrainz artists share the name, the artist is
  skipped ("ambiguous") unless one of them has the Spotify link the artist already has. Very generic names
  (Water, Musa, Maple ...) are skipped; edit SKIP below to change that.
* A "?" in the preview marks links that nothing else on the artist's line backs up (no matching platform listed,
  no matching Spotify id). Look those over before --write, or use --strict to take only the backed-up ones.
* MusicBrainz says an artist is on a platform, so if that platform was switched off for them (the hidden list,
  7th value, e.g. Mixcloud) it is switched back on for that artist.
* Every answer is saved in tools/musicbrainz-cache.json (kept 60 days). A preview run therefore does the slow part;
  running again with --write is instant and does not ask MusicBrainz anything.
* Reads/writes public/js/data/artists.js (or js/data/artists.js on the old flat layout). Every column of every row is
  kept exactly as it was. Afterwards run `python3 tools/build.py` and deploy, as for any artists.js change.
* Python 3 standard library only. About 2 requests per artist at 1 request/second, so ~1,300 artists takes ~45 minutes.
"""
import argparse, json, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = next((p for p in (ROOT / "public" / "js" / "data" / "artists.js", ROOT / "js" / "data" / "artists.js") if p.exists()),
            ROOT / "public" / "js" / "data" / "artists.js")
CACHE = Path(__file__).resolve().parent / "musicbrainz-cache.json"
CACHE_DAYS = 60
UA = "FurrestNet-genre-filler/1.0 (https://furrest.net)"
SKIP = {"water", "musa", "maple", "kookie", "wisp", "delle", "fc5", "reivan", "biscuit", "chandler", "feather"}
PLATS = ["Bandcamp", "Spotify", "SoundCloud", "YouTube", "Apple Music", "Tidal", "Mixcloud"]  # same list as music.js / src/artists.js

NOT_GENRE = re.compile(r"^(seen live|furry|furries|fursuit|favorites?|favourites?|male vocalists?|female vocalists?|"
                       r"american|british|canadian|german|french|australian|japanese|swedish|finnish|dutch|usa|uk|"
                       r"under ?rated|awesome|love|cool|good|beautiful|my music|check out|spotify|bandcamp|"
                       r"all|albums? i own|\d{4}s?|00s|10s|20s|youtube|soundcloud|furry music|vocalists?)$", re.I)

CANON = {
    "hip hop": "HIP-HOP", "hiphop": "HIP-HOP", "hip-hop": "HIP-HOP", "rap": "RAP",
    "drum and bass": "DRUM AND BASS", "dnb": "DRUM AND BASS", "drum n bass": "DRUM AND BASS", "drum'n'bass": "DRUM AND BASS",
    "electronic": "ELECTRONIC", "electronica": "ELECTRONICA", "electro": "ELECTRO", "edm": "EDM",
    "indie rock": "INDIE ROCK", "indie pop": "INDIE POP", "indie folk": "INDIE FOLK", "indie": "INDIE",
    "singer-songwriter": "SINGER-SONGWRITER", "singer songwriter": "SINGER-SONGWRITER",
    "alternative": "ALTERNATIVE", "alternative rock": "ALT ROCK", "alt rock": "ALT ROCK",
    "synth pop": "SYNTHPOP", "synthpop": "SYNTHPOP", "bedroom pop": "BEDROOM POP", "lo-fi": "LOFI", "lofi": "LOFI", "lo fi": "LOFI",
    "hyperpop": "HYPERPOP", "chiptune": "CHIPTUNE", "8bit": "CHIPTUNE", "future funk": "FUTURE FUNK",
    "pop punk": "POP PUNK", "post-rock": "POST ROCK", "post rock": "POST ROCK", "post-hardcore": "POST HARDCORE",
    "midwest emo": "EMO", "emo": "EMO", "r&b": "RNB", "rnb": "RNB", "dark ambient": "DARK AMBIENT",
}

def norm(s):
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", s).casefold())

_last = [0.0]
def throttle(gap=1.0):
    """MusicBrainz allows ~1 request/second. Wait only for what is left of that second (network time counts)."""
    wait = _last[0] + gap - time.monotonic()
    if wait > 0:
        time.sleep(wait)
    _last[0] = time.monotonic()

def get_json(url, tries=3):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    for n in range(tries):
        throttle()
        try:
            with urllib.request.urlopen(req, timeout=25) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code in (429, 503) and n < tries - 1:
                time.sleep(3 * (n + 1)); continue
            raise RuntimeError("HTTP %s from %s" % (e.code, urllib.parse.urlparse(url).netloc))
        except urllib.error.URLError as e:
            raise RuntimeError("cannot reach %s (%s)" % (urllib.parse.urlparse(url).netloc, e.reason))

def clean_tags(pairs, limit=3, floor=0.25):
    """pairs: [(tag, count)] sorted by count desc -> up to `limit` site-style genres"""
    out, top = [], max([c for _, c in pairs] or [0])
    for tag, count in pairs:
        t = tag.strip().lower()
        if not t or NOT_GENRE.match(t) or len(t) > 28:
            continue
        if top and count < top * floor:
            continue
        g = CANON.get(t, t.upper())
        if g not in out:
            out.append(g)
        if len(out) >= limit:
            break
    return out

# ---------------------------------------------------------------- links

SC_RESERVED = {"you", "discover", "search", "stream", "upload", "pages", "charts", "tags", "playlists", "settings",
               "terms-of-use", "jobs", "imprint", "community-guidelines", "feed", "notifications", "messages", "popular"}
MC_RESERVED = {"discover", "upload", "select", "pro", "about", "categories", "tag", "live", "search", "settings", "dashboard"}
BC_NOT_ARTIST = {"www", "daily", "bandcamp", "get", "blog", "help", "forum"}

def classify(url, rel_type=""):
    """One MusicBrainz link -> (platform, value) for a platform the Music Index shows, else None.
    Spotify's value is the 22-character artist id, every other value is a clean https:// profile address."""
    try:
        u = urllib.parse.urlsplit((url or "").strip())
        host = (u.hostname or "").lower()
    except ValueError:
        return None
    if u.scheme not in ("http", "https") or not host:
        return None
    if host.startswith("www."):
        host = host[4:]
    parts = [p for p in u.path.split("/") if p]

    if host == "open.spotify.com":
        if parts and parts[0].startswith("intl-"):
            parts = parts[1:]
        if len(parts) >= 2 and parts[0] == "artist" and re.fullmatch(r"[A-Za-z0-9]{22}", parts[1]):
            return "Spotify", parts[1]
        return None

    if host.endswith(".bandcamp.com"):
        sub = host[: -len(".bandcamp.com")]
        if sub and "." not in sub and sub not in BC_NOT_ARTIST:
            return "Bandcamp", "https://%s.bandcamp.com" % sub
        return None
    if rel_type == "bandcamp" and host != "bandcamp.com":
        return "Bandcamp", "https://%s" % host  # an artist's own domain that MusicBrainz files as their Bandcamp

    if host in ("soundcloud.com", "m.soundcloud.com"):
        if parts and parts[0].lower() not in SC_RESERVED:
            return "SoundCloud", "https://soundcloud.com/" + parts[0]
        return None

    if host in ("youtube.com", "m.youtube.com", "music.youtube.com"):
        if parts and parts[0].startswith("@") and len(parts[0]) > 1:
            return "YouTube", "https://www.youtube.com/" + parts[0]
        if len(parts) >= 2 and parts[0] in ("channel", "user", "c"):
            return "YouTube", "https://www.youtube.com/%s/%s" % (parts[0], parts[1])
        return None

    if host in ("music.apple.com", "itunes.apple.com", "geo.music.apple.com"):
        if "artist" in parts:
            i = parts.index("artist")
            rest = parts[i + 1:]
            if rest and rest[-1].isdigit():
                cc = parts[0] if i > 0 and re.fullmatch(r"[a-z]{2}", parts[0]) else "us"
                return "Apple Music", "https://music.apple.com/%s/artist/%s" % (cc, "/".join(rest[:2]))
        return None

    if host in ("tidal.com", "listen.tidal.com", "play.tidal.com"):
        if "artist" in parts:
            rest = parts[parts.index("artist") + 1:]
            if rest and rest[0].isdigit():
                return "Tidal", "https://tidal.com/artist/" + rest[0]
        return None

    if host == "mixcloud.com":
        if parts and parts[0].lower() not in MC_RESERVED:
            return "Mixcloud", "https://www.mixcloud.com/%s/" % parts[0]
        return None
    return None

def collect_links(relations):
    """First usable link per platform from a MusicBrainz relations list (links marked as ended are ignored)."""
    out = {}
    for rel in relations or []:
        if rel.get("ended"):
            continue
        hit = classify((rel.get("url") or {}).get("resource", ""), rel.get("type", ""))
        if hit and hit[0] not in out:
            out[hit[0]] = hit[1]
    return out

# ---------------------------------------------------------------- MusicBrainz

def mb_escape(name):
    """escape characters that mean something in MusicBrainz's search syntax"""
    return re.sub(r'([+\-&|!(){}\[\]^"~*?:\\/])', r"\\\1", name)

def exact_candidates(name, artists):
    out = []
    for a in artists:
        names = [a.get("name", ""), a.get("sort-name", "")] + [x.get("name", "") for x in a.get("aliases", [])]
        if a.get("score", 0) >= 90 and any(norm(n) == norm(name) for n in names if n):
            out.append(a)
    return out

def detail(mbid):
    full = get_json("https://musicbrainz.org/ws/2/artist/%s?inc=genres+tags+url-rels&fmt=json" % mbid)
    pairs = [(g["name"], g.get("count", 1)) for g in full.get("genres", [])] or [(t["name"], t.get("count", 1)) for t in full.get("tags", [])]
    pairs.sort(key=lambda p: -p[1])
    return clean_tags(pairs, floor=0), collect_links(full.get("relations", []))

def musicbrainz(name, hint_spotify=""):
    """Exact name (or alias) match, then genres (falling back to tags) and all the links we understand.
    Returns {"status": "found" | "empty" | "none" | "ambiguous", "mbid": str, "genres": [...], "links": {platform: value}}."""
    out = {"status": "none", "mbid": "", "genres": [], "links": {}}
    q = urllib.parse.urlencode({"query": 'artist:"%s"' % mb_escape(name), "fmt": "json", "limit": 8})
    d = get_json("https://musicbrainz.org/ws/2/artist?" + q)
    cands = exact_candidates(name, d.get("artists", []))
    if not cands:
        return out
    pool = [a for a in cands if norm(a.get("name", "")) == norm(name)] or cands
    pick = None
    if len(pool) == 1:
        pick = (pool[0],) + detail(pool[0]["id"])
    else:
        # Several artists share this name. Only trust the one that has the Spotify link we already know.
        if hint_spotify:
            for a in pool[:3]:
                g, links = detail(a["id"])
                if links.get("Spotify") == hint_spotify:
                    pick = (a, g, links); break
        if not pick:
            out["status"] = "ambiguous"
            return out
    a, genres, links = pick
    out.update(mbid=a["id"], genres=genres, links=links, status="found" if (genres or links) else "empty")
    return out

# ---------------------------------------------------------------- the data file

def load():
    s = DATA.read_text(encoding="utf-8")
    head, body = s.split("window.FM_ARTISTS = [\n", 1)
    body, tail = body.rsplit("];", 1)
    rows = [json.loads(l.rstrip().rstrip(",")) for l in body.strip().splitlines() if l.startswith("[")]
    return head, rows, tail

def save(head, rows, tail):
    """Every column of every row is written back as it is (name, genres, platforms, star, spotify id, links, hidden)."""
    def fmt(r):
        return "[" + ", ".join(json.dumps(x, ensure_ascii=False) for x in r) + "]"
    DATA.write_text(head + "window.FM_ARTISTS = [\n" + ",\n".join(fmt(r) for r in rows) + "\n];" + tail, encoding="utf-8")

def ensure(r, n):
    """pad a short row with the empty value of each missing column, up to n columns"""
    while len(r) < n:
        i = len(r)
        r.append(0 if i == 3 else "" if i == 4 else {} if i == 5 else [])

def have_links(r):
    return r[5] if len(r) > 5 and isinstance(r[5], dict) else {}

def has_spotify(r):
    return len(r) > 4 and bool(r[4])

def missing_platforms(r):
    return [p for p in PLATS if (p != "Spotify" and p not in have_links(r)) or (p == "Spotify" and not has_spotify(r))]

def corroborated(r, links):
    """True when something already on the artist's line agrees with the MusicBrainz match"""
    if has_spotify(r) and links.get("Spotify") == r[4]:
        return True
    listed = {x.strip() for x in r[2].split(",") if x.strip()}
    return any(p in listed for p in links)

def apply(r, res, want_genres, want_links):
    """Put what MusicBrainz found into the row (blanks only). Returns a list like ['genres', '+Bandcamp']."""
    done = []
    if want_genres and not r[1].strip() and res["genres"]:
        r[1] = ", ".join(res["genres"]); done.append("genres")
    if want_links:
        for p, v in res["links"].items():
            if p == "Spotify":
                if not has_spotify(r):
                    ensure(r, 5); r[4] = v; done.append("+Spotify")
            elif p not in have_links(r):
                ensure(r, 6)
                if not isinstance(r[5], dict):
                    r[5] = {}
                r[5][p] = v; done.append("+" + p)
                if len(r) > 6 and isinstance(r[6], list) and p in r[6]:
                    r[6].remove(p)  # MusicBrainz says they are on it, so show it again
    return done

def load_cache():
    try:
        c = json.loads(CACHE.read_text(encoding="utf-8"))
        return c if isinstance(c, dict) else {}
    except Exception:
        return {}

def save_cache(c):
    try:
        CACHE.write_text(json.dumps(c, ensure_ascii=False, indent=0, sort_keys=True), encoding="utf-8")
    except OSError:
        pass

def main(argv=None, lookup=None):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    ap = argparse.ArgumentParser()
    ap.add_argument("--genres-only", action="store_true", help="only fill blank genres")
    ap.add_argument("--links-only", action="store_true", help="only find links (Spotify, Bandcamp, SoundCloud, YouTube, Apple Music, Tidal, Mixcloud)")
    ap.add_argument("--write", action="store_true", help="save the results (default is preview only)")
    ap.add_argument("--starred-only", action="store_true", help="only artists with the Furry Radio star")
    ap.add_argument("--strict", action="store_true", help="only accept a match that something already on the artist's line agrees with")
    ap.add_argument("--limit", type=int, default=0, help="stop after this many artists")
    ap.add_argument("--refresh", action="store_true", help="ignore the saved MusicBrainz answers and ask again")
    a = ap.parse_args(argv)
    if not DATA.exists():
        raise SystemExit("Cannot find artists.js (looked for %s). Run this from the site folder." % DATA)
    head, rows, tail = load()
    wg, wl = not a.links_only, not a.genres_only

    def needs(r):
        return (wg and not r[1].strip()) or (wl and bool(missing_platforms(r)))
    todo = [r for r in rows if needs(r) and (not a.starred_only or (len(r) > 3 and r[3])) and norm(r[0]) not in SKIP]
    if a.limit:
        todo = todo[: a.limit]
    cache = {} if lookup else load_cache()
    fresh = lambda e: isinstance(e, dict) and time.time() - e.get("t", 0) < CACHE_DAYS * 86400
    asking = sum(1 for r in todo if a.refresh or not fresh(cache.get(norm(r[0]))))
    print("%d artists to check; %d need a MusicBrainz lookup (about %d minutes), the rest are saved from before"
          % (len(todo), asking, max(0, asking * 2 // 60 + (1 if asking else 0))))

    tally, found_g, ambiguous, unmatched, skipped, changed = {}, 0, 0, 0, 0, False
    for i, r in enumerate(todo, 1):
        key = norm(r[0])
        try:
            if lookup:
                res = lookup(r[0])
            elif not a.refresh and fresh(cache.get(key)):
                res = cache[key]
            else:
                res = musicbrainz(r[0], r[4] if has_spotify(r) else "")
                cache[key] = dict(res, t=time.time())
        except Exception as e:
            print("  [%d/%d] %s: error %s" % (i, len(todo), r[0], e)); continue
        res = dict({"status": "none", "genres": [], "links": {}}, **res)

        if res["status"] == "ambiguous":
            ambiguous += 1
        elif res["status"] == "none":
            unmatched += 1
        mark = "" if corroborated(r, res["links"]) or not res["links"] else " ?"
        if a.strict and res["links"] and not corroborated(r, res["links"]):
            skipped += 1
            res = dict(res, genres=[], links={})
            mark = " (skipped: nothing agrees with it)"
        done = apply(r, res, wg, wl)
        for d in done:
            if d == "genres":
                found_g += 1
            else:
                tally[d[1:]] = tally.get(d[1:], 0) + 1
        if done:
            changed = True
        if a.write and changed and i % 25 == 0:
            save(head, rows, tail)
        if not lookup and i % 25 == 0:
            save_cache(cache)
        shown = " ".join(done) if done else ("ambiguous name" if res["status"] == "ambiguous" else "-")
        print("  [%d/%d] %-30s %-34s %s%s" % (i, len(todo), r[0], (r[1] or "-")[:34], shown, mark))
    if not lookup:
        save_cache(cache)

    n_links = sum(tally.values())
    print("\nfound genres for %d artists and %d new links (%s)" % (
        found_g, n_links, ", ".join("%s %d" % (p, tally[p]) for p in PLATS if p in tally) or "none"))
    print("%d names matched nobody, %d names are ambiguous (more than one artist with that name)%s" % (
        unmatched, ambiguous, ", %d held back by --strict" % skipped if a.strict else ""))
    if a.write and changed:
        save(head, rows, tail); print("saved to", DATA)
        print("next: python3 tools/build.py, then deploy. Links marked ? were not backed up by anything else - worth a look.")
    elif changed:
        print("preview only - run again with --write to save (the answers are kept, so that run is instant)")

if __name__ == "__main__":
    main()
