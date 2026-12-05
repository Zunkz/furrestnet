#!/usr/bin/env python3
"""
Fill in blank genres AND Spotify artist links in js/data/artists.js, mostly from MusicBrainz (free, no key).

MusicBrainz lists each artist's official links; the Spotify one is saved as the 5th value on the artist's line
(["Name", "GENRES", "Platforms", 1, "<spotify artist id>"]) and shows up as a green Spotify button on the card.

  python3 tools/fill-genres.py --musicbrainz-only               # genres + Spotify links, MusicBrainz only, no key needed
  python3 tools/fill-genres.py --musicbrainz-only --write       # ...and save them
  python3 tools/fill-genres.py --links-only --write             # just the Spotify links
  python3 tools/fill-genres.py --genres-only --write            # just the genres
  python3 tools/fill-genres.py --lastfm-key YOUR_KEY            # preview only, nothing is changed
  python3 tools/fill-genres.py --lastfm-key YOUR_KEY --write    # save the genres into js/data/artists.js
  python3 tools/fill-genres.py --starred-only                   # only artists with the yellow Furry Radio star

* Last.fm key: free at https://www.last.fm/api/account/create (any app name; you only need the "API key").
  Without a key the script uses MusicBrainz only (no key needed, but it knows fewer small artists).
* Only blanks are filled: an artist with genres keeps them, one that already has a Spotify link keeps it.
* Names are matched exactly (ignoring case/punctuation) so a different artist with a similar name is not picked up.
  Very generic names (Water, Musa, Maple ...) are skipped; edit SKIP below to change that.
* Reads/writes public/js/data/artists.js (or js/data/artists.js on the old flat layout).
* Python 3 standard library only. About 1 request per second, so ~70 artists takes a couple of minutes.
"""
import argparse, json, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# the site lives in public/ (Cloudflare layout); fall back to the old flat layout
DATA = next((p for p in (ROOT / "public" / "js" / "data" / "artists.js", ROOT / "js" / "data" / "artists.js") if p.exists()),
            ROOT / "public" / "js" / "data" / "artists.js")
UA = "FurrestNet-genre-filler/1.0 (https://furrest.net)"
SKIP = {"water", "musa", "maple", "kookie", "wisp", "delle", "fc5", "reivan", "biscuit", "chandler", "feather"}

# tags that are not genres (places, moods, scene words ...)
NOT_GENRE = re.compile(r"^(seen live|furry|furries|fursuit|favorites?|favourites?|male vocalists?|female vocalists?|"
                       r"american|british|canadian|german|french|australian|japanese|swedish|finnish|dutch|usa|uk|"
                       r"under ?rated|awesome|love|cool|good|beautiful|my music|check out|spotify|bandcamp|"
                       r"all|albums? i own|\d{4}s?|00s|10s|20s|youtube|soundcloud|furry music|vocalists?)$", re.I)

# tag -> the spelling this site already uses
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

def get_json(url, tries=3):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    for n in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=25) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code in (429, 503) and n < tries - 1:   # rate limited: wait and retry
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
        if top and count < top * floor:      # keep only tags at least a quarter as strong as the best one
            continue
        g = CANON.get(t, t.upper())
        if g not in out:
            out.append(g)
        if len(out) >= limit:
            break
    return out

def lastfm(name, key):
    q = urllib.parse.urlencode({"method": "artist.gettoptags", "artist": name, "autocorrect": 0, "api_key": key, "format": "json"})
    d = get_json("https://ws.audioscrobbler.com/2.0/?" + q)
    if d.get("error") in (10, 26):
        raise SystemExit("Last.fm says the API key is invalid or suspended: " + str(d.get("message")))
    if d.get("error"):          # 6 = artist not found, 29 = rate limit ...
        if d.get("error") == 29:
            time.sleep(5)
        return []
    tags = d.get("toptags", {})
    if norm(tags.get("@attr", {}).get("artist", name)) != norm(name):
        return []
    return clean_tags([(t["name"], int(t.get("count", 0))) for t in tags.get("tag", [])])

SPOTIFY = re.compile(r"open\.spotify\.com/(?:intl-[a-z]+/)?artist/([A-Za-z0-9]{22})")

def mb_escape(name):
    """escape characters that mean something in MusicBrainz's search syntax"""
    return re.sub(r'([+\-&|!(){}\[\]^"~*?:\\/])', r"\\\1", name)

def musicbrainz(name, want_genres=True, want_links=True):
    """MusicBrainz only: exact name (or alias) match, then genres (falling back to tags) and the Spotify link.
    Returns {"genres": [...], "spotify": "<id>" or ""}."""
    out = {"genres": [], "spotify": ""}
    q = urllib.parse.urlencode({"query": 'artist:"%s"' % mb_escape(name), "fmt": "json", "limit": 8})
    d = get_json("https://musicbrainz.org/ws/2/artist?" + q)
    time.sleep(1.1)                      # MusicBrainz allows about 1 request per second
    for a in d.get("artists", []):
        names = [a.get("name", ""), a.get("sort-name", "")] + [x.get("name", "") for x in a.get("aliases", [])]
        if a.get("score", 0) >= 90 and any(norm(n) == norm(name) for n in names if n):
            inc = "+".join((["genres", "tags"] if want_genres else []) + (["url-rels"] if want_links else []))
            full = get_json("https://musicbrainz.org/ws/2/artist/%s?inc=%s&fmt=json" % (a["id"], inc))
            time.sleep(1.1)
            pairs = [(g["name"], g.get("count", 1)) for g in full.get("genres", [])] or [(t["name"], t.get("count", 1)) for t in full.get("tags", [])]
            pairs.sort(key=lambda p: -p[1])
            out["genres"] = clean_tags(pairs, floor=0)    # MusicBrainz counts are tiny (1-3), so keep every genre-like tag
            for rel in full.get("relations", []):
                m = SPOTIFY.search((rel.get("url") or {}).get("resource", ""))
                if m:
                    out["spotify"] = m.group(1); break
            if out["genres"] or out["spotify"]:
                return out
    return out

def load():
    s = DATA.read_text(encoding="utf-8")
    head, body = s.split("window.FM_ARTISTS = [\n", 1)
    body, tail = body.rsplit("];", 1)
    rows = [json.loads(l.rstrip().rstrip(",")) for l in body.strip().splitlines() if l.startswith("[")]
    return head, rows, tail

def save(head, rows, tail):
    def fmt(r):
        parts = [json.dumps(x, ensure_ascii=False) for x in r[:3]]
        sid = r[4] if len(r) > 4 else ""
        if len(r) > 3 and (r[3] or sid): parts.append("1" if r[3] else "0")      # 4th = Furry Radio star
        if sid: parts.append(json.dumps(sid))                                    # 5th = Spotify artist id
        return "[" + ", ".join(parts) + "]"
    DATA.write_text(head + "window.FM_ARTISTS = [\n" + ",\n".join(fmt(r) for r in rows) + "\n];" + tail, encoding="utf-8")

def main(argv=None, lookup=None):
    try:   # artist names like "curbside daisy ❁" crash print() on Windows consoles unless this is set
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    ap = argparse.ArgumentParser()
    ap.add_argument("--lastfm-key", default="")
    ap.add_argument("--musicbrainz-only", action="store_true", help="use only MusicBrainz (ignores any Last.fm key)")
    ap.add_argument("--genres-only", action="store_true", help="only fill blank genres")
    ap.add_argument("--links-only", action="store_true", help="only find Spotify links")
    ap.add_argument("--write", action="store_true", help="save the genres (default is preview only)")
    ap.add_argument("--starred-only", action="store_true", help="only artists with the Furry Radio star")
    a = ap.parse_args(argv)
    if not DATA.exists():
        raise SystemExit("Cannot find artists.js (looked for %s). Run this from the site folder." % DATA)
    head, rows, tail = load()
    wg, wl = not a.links_only, not a.genres_only
    def needs(r):
        return (wg and not r[1].strip()) or (wl and not (len(r) > 4 and r[4]))
    todo = [r for r in rows if needs(r) and (not a.starred_only or (len(r) > 3 and r[3])) and norm(r[0]) not in SKIP]
    mb = a.musicbrainz_only or not a.lastfm_key
    print("%d artists to look up (%s) - about %d minutes" % (len(todo), "MusicBrainz only" if mb else "Last.fm + MusicBrainz", max(1, len(todo) * 2 // 30 + 1)))
    found_g = found_l = 0
    for i, r in enumerate(todo, 1):
        res = {"genres": [], "spotify": ""}
        try:
            if lookup:
                res = lookup(r[0])
            else:
                if wg and not r[1].strip() and a.lastfm_key and not a.musicbrainz_only:
                    res["genres"] = lastfm(r[0], a.lastfm_key); time.sleep(0.25)
                if (wg and not r[1].strip() and not res["genres"]) or (wl and not (len(r) > 4 and r[4])):
                    got = musicbrainz(r[0], want_genres=wg and not r[1].strip() and not res["genres"], want_links=wl and not (len(r) > 4 and r[4]))
                    res["genres"] = res["genres"] or got["genres"]; res["spotify"] = got["spotify"]
        except Exception as e:
            print("  [%d/%d] %s: error %s" % (i, len(todo), r[0], e)); continue
        if wg and not r[1].strip() and res["genres"]:
            r[1] = ", ".join(res["genres"]); found_g += 1
        if wl and res["spotify"] and not (len(r) > 4 and r[4]):
            while len(r) < 4: r.append(0)
            if len(r) < 5: r.append("")
            r[4] = res["spotify"]; found_l += 1
        print("  [%d/%d] %-30s %-34s %s" % (i, len(todo), r[0], r[1] or "-", ("spotify:" + r[4]) if len(r) > 4 and r[4] else "-"))
    found = found_g + found_l
    print("found genres for %d and Spotify links for %d of %d artists" % (found_g, found_l, len(todo)))
    if a.write and found:
        save(head, rows, tail); print("saved to", DATA)
    elif found:
        print("preview only - run again with --write to save")

if __name__ == "__main__":
    main()
