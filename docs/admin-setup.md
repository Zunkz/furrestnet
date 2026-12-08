# Admin panel (edit text, swap images and fonts)

Go to `https://your-site/admin` and log in. There are five tabs:

- **Text**: change the wording on the site (headings, menu, rules, buttons, the artist spotlight, form hints, the page title and description) and where its buttons link to. Edit the boxes, press **Save changes**, and it is live straight away.
- **Artists**: add, edit or remove artists in the Music Index. Changes are staged until you press **Save changes**, then they are live straight away.
- **Submissions**: artists who used the **Request** button on the Music Index page wait here for review. **Approve** adds them to the index straight away, **Reject** removes them from the queue.
- **Images & fonts**: replace any logo, icon, font or cover sheet. Also live straight away.
- **History**: the last 10 saved versions of the artist list and of the page text (with **Restore this version**), and a change log of what changed and when.

No rebuild, no redeploy for either.

## Review changes, history and the change log
- **Review changes (before you save):** the Save bar in the Text and Artists tabs says what is about to go live, e.g. **3 added, 5 edited, 12 genres merged**. **Review changes** opens the full list: every artist added, edited (with what changed: genres, platforms, links, Furry Radio...) or removed, every genre merged / renamed / dropped, and for the Text tab each old wording next to the new one. Artists that changed only because of a genre merge are counted under the genre, not as separate edits. Nothing is live until **Save changes**.
- **Saved versions:** every save of the artist list (`artists.json`) and of the page text (`text.json`) also keeps a copy in the R2 bucket (`history/artists/…`, `history/text/…`). Only the newest 10 of each are kept (`KEEP` in `src/history.js`). The very first save also keeps what was live before it, as "Before the first tracked change". Approving a submission counts as a save of the artist list.
- **Restore this version** (History tab > Artist versions / Text versions): shows what restoring would change compared with what is live right now, then makes that version live when you confirm. The version you leave is saved as a version too, so a restore can itself be undone. If you have unsaved edits in that tab, restoring throws them away (the panel warns you).
- **Change log** (History tab): one line per change: artist list saves, text saves, restores, image swaps / restores and submission approvals / rejections, with the time and a rough "from" (country, browser and system). Because there is one shared password this can't say *who* it was, only *what* and *when*, but a line from an unexpected country or device is a hint that the password got out. Open **What changed** on an entry to see the details. The newest 300 entries are kept (`LOG_MAX` in `src/history.js`).
- No extra setup: it uses the same R2 bucket (as `changelog.json` and `history/`) and the same password. Logging and history can never block a save: if R2 hiccups, the save still goes through.

## How text editing works
- The original wording stays in the page HTML. Editable spots are marked with `data-t="some.key"` (text), `data-l="some.key"` (a link) or `data-ta="placeholder:some.key"` (a form hint / meta description).
- Edits are saved as one small file (`text.json`) in the same R2 bucket. The Worker applies them to the page as it is served, so visitors never see the old text flash up and search engines see the new text.
- **Original** on a box (or typing the original text back in) removes the edit for that spot.
- Put `{{double braces}}` around words in a heading to give them the gradient colour (e.g. `Furry {{Radio}}`).
- Links must start with `https://` (or `mailto:`); anything else is refused.
- Not editable from here: text the site's JavaScript writes itself (the request form's success/error messages, "Loading artists…", the "Now playing" labels) and the artists and genres in the Music Index (those come from `js/data/artists.js`).
- `run_worker_first` now covers every page (only `css/` and `js/` skip the Worker), so page views count toward Workers requests.

### Making more text editable
1. In `public/index.html` (or `404.html`) add `data-t="your.key"` to the element (or `data-l` / `data-ta`, see above).
2. Add a line for the key to `tools/text-labels.json` (group, label, optional hint).
3. Run `python3 tools/build-text.py` (regenerates `src/text-catalog.js`), then `python3 tools/build.py` (copies the page to home/, radio/, rules/ and radio/index/).

## Finding gaps and filling them in (Artists tab)
- **Needs-info bar:** above the list it says how many artists have genres, a platform and a Spotify ID, and has a button for each gap (no genres, no platforms, no Spotify ID). A button filters the list to those artists.
- **Paste names…:** paste one artist per line (or a Spotify playlist link, see below) and press **Preview**. Names already on the index are left out, look-alikes (different spacing or punctuation, e.g. `r u s s e l b u c k` vs `RUSSELBUCK`) and names that may credit two artists (`A, B`, `A & B`, `A feat. B`) are listed unticked, and the rest are ticked as new. **Stage ticked artists** adds them like any other change; nothing is live until Save changes.
- **Playlist link:** needs a Spotify app (free, developer.spotify.com/dashboard). Add its credentials as Worker secrets: `npx wrangler secret put SPOTIFY_CLIENT_ID` and `npx wrangler secret put SPOTIFY_CLIENT_SECRET`. Only public playlists work; the first artist of every track is used and their Spotify ID is saved with them. Without the secrets, pasting names still works.
- **Suggest genres & links…:** select artists (the checkboxes) and press it in the bar that appears when artists are selected. For up to 40 of them at a time it looks the name up in MusicBrainz (exact name matches only, about 3 seconds each) and offers genres, the Spotify ID and artist-page links (Bandcamp, SoundCloud, YouTube, Apple Music). You tick what to keep and stage it. Only blanks are filled; existing genres, IDs and links are never overwritten. MusicBrainz doesn't know many very small artists, so expect some to come back empty.

## How artist editing works
- The shipped list stays in `public/js/data/artists.js`. Your changes are saved in the R2 bucket as `artists.json` (what you added, and the names you removed).
- When a visitor loads the Music Index, the Worker serves `js/data/artists.js` with those changes applied. With no changes it serves the original file untouched.
- **Add artist** takes a name, genres (comma separated; saved in capitals like the rest), the platforms they are on and whether they play on Furry Radio (the star).
- Every artist's **Find on…** menu lists all six platforms. In the admin, all platforms start ticked; **untick** one to hide it from that artist's menu (its link is dropped too). Unticking all six removes the Find on button for that artist. In `artists.js` the hidden platforms are the 7th value on the line, e.g. `["Name", "GENRES", "Bandcamp", 0, "", {}, ["YouTube", "Mixcloud"]]`.
- Next to each platform (Bandcamp, Spotify, YouTube, Apple Music, SoundCloud, Mixcloud) you can paste a direct link to the artist's page (for Spotify, the artist link; it is stored as the artist ID). In the "Find on…" menu that platform then opens the artist directly (with a coloured outline) instead of searching for the name. Ticked platforms without a link still search. In `artists.js` these live as a 6th value on the artist's line: `["Name", "GENRES", "Bandcamp", 0, "", {"Bandcamp": "https://…"}]`; the 4th value is the radio star (1/0) and the 5th the Spotify ID (or empty).
- **Edit** on a shipped artist saves your version in place of theirs; **Back to original** undoes that. **Remove** hides a shipped artist (bring it back with the **Removed** filter) or deletes one you added.
- Names must be unique (ignoring capitals). Genre and platform filters on the page update by themselves from the list.
- If you later change `artists.js` itself (for example with `tools/fill-genres.py`), your admin changes still apply on top of it.
- **Filters:** above the list, filter by genre, platform and Furry Radio (on top of the search and the All / Added-or-edited / Removed switch).
- **Check for duplicates & typos:** lists artists whose names match or are one letter apart, and genre spellings that look like typos (e.g. `HIP HOP` next to `HIP-HOP`). Edit or remove the artists, or merge a genre into the right spelling. Merges are staged like any other change; nothing is live until **Save changes**. "Not a duplicate" / "Keep both" hide an item until you reload.
- **Export CSV / JSON:** downloads the list as it currently stands in the admin (including unsaved changes). Use it as a backup or to edit in a spreadsheet.
- **Import…:** takes a CSV (columns `name`, `genres`, `platforms`, `furry_radio`, `spotify`, `link_bandcamp`, `link_youtube`, `link_apple_music`, `link_soundcloud`, `link_tidal`, `link_mixcloud`, `hidden_platforms`; only `name` is required) or JSON (the Export JSON shape). It shows what is new, what differs from existing artists and what was skipped. New artists are staged; existing ones are only updated if you tick the box. Then press **Save changes**.

## How artist submissions work
- The Music Index page has a **Request** button next to the artist count. It opens a form: artist name, genres, links (at least one), and an optional note. The button's wording can be changed in the Text tab.
- The form posts to `/api/submit`. The Worker checks it (https links only, YouTube/Spotify/Apple Music/SoundCloud/Mixcloud links must point at that service, names already in the index or already in the queue are refused) and saves it in the R2 bucket as `submissions.json`. The queue holds at most 100 entries.
- Submitters can't set the Furry Radio star or hide platforms; you can still do that afterwards with **Edit** in the Artists tab.
- **Approve** adds the artist to `artists.json` (the same list the Artists tab edits), so they are live straight away, and removes the entry from the queue. Look at the links in the entry first to check they're really the artist's: Bandcamp links can be any address because artists use their own domains.
- If you have unsaved changes in the Artists tab, **Approve** asks you to save or discard them first (otherwise saving them would overwrite the new artist).
- No extra setup: it uses the same bucket and password. Add a Cloudflare rate-limiting rule on `/api/submit` (like the one suggested for `/api/request`) to keep spam down.

## How image swapping works
- Swapped files are stored in an R2 bucket (`ASSET_STORE`). The Worker serves a swapped file instead of the one in `public/assets/` and passes everything else straight through to the static files.
- "Restore original" deletes the swapped file, so the copy that shipped in `public/assets/` is used again.
- Swapped files are sent with `Cache-Control: no-cache` (they revalidate on every load). The built-in files are cached for an hour (`public/_headers`), so a visitor who already has the old file may need up to an hour to see a swap.

## One-time setup
1. Create the bucket: `npx wrangler r2 bucket create furrest-assets` (the name must match `r2_buckets` in `wrangler.jsonc`).
2. Set the password: `npx wrangler secret put ADMIN_PASSWORD` (or Worker > Settings > Variables and Secrets, type **Secret**). Use a long one.
3. Optional: `npx wrangler secret put ADMIN_SECRET` with any random string. It's mixed into the login cookie signing, so changing it logs everyone out.
4. Deploy: `npx wrangler deploy` (or push to Git).

Local test: put `ADMIN_PASSWORD=...` in `.dev.vars`, run `npx wrangler dev`, open `/admin`. Wrangler simulates R2 locally.

Until the bucket and password exist, `/admin` shows a setup checklist and the site works exactly as before. The Text tab uses the same bucket and password, so there is nothing extra to set up.

## Security
- Login sets an HttpOnly, SameSite=Strict cookie that lasts 12 hours. Every change also needs a custom header, so other sites can't trigger one.
- Failed logins are delayed, but add a Cloudflare rate-limiting rule on `/api/admin/login` for real protection.
- Uploads are checked by content (not just file name) against the allowed types for that slot, size-limited, and SVGs containing scripts are refused. Swapped SVGs are served in a sandbox.

## Adding more swappable files
Add a line to `CATALOG` in `src/admin.js` (path, label, allowed types, max size). Cover-atlas sheets are marked `exact: true` because `js/data/covers.js` cuts them into a fixed grid, so replacements must be the same pixel size.

## Editing the panel itself
The page is `tools/admin.html`. After editing it run `python3 tools/build-admin.py` to regenerate `src/admin-page.js`.

## Notes
- `run_worker_first` now includes `/admin*` and `/assets/*`, so every asset request runs the Worker (still cheap, but it counts toward Workers requests).
- Rebuilding the cover atlas with `tools/make-atlas.py` changes the originals. Any swapped atlas sheets keep overriding them until you restore the originals in the panel.
