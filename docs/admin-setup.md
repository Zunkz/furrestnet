# Admin panel (edit text, swap images and fonts)

Go to `https://your-site/admin` and log in. The main tabs are:

- **Text**: change the wording on the site (headings, menu, rules, buttons, the artist spotlight, form hints, the page title and description) and where its buttons link to. Edit the boxes, press **Save changes**, and it is live straight away.
- **Artists**: add, edit or remove artists in the Artist Index. Changes are staged until you press **Save changes**, then they are live straight away.
- **Artists > Artist Requests**: artists who used the **Request** button on the Artist Index page wait here for review. **Approve** adds them to the index straight away, **Reject** removes them from the queue.
- **Images & fonts**: replace any logo, icon, font or cover sheet. Also live straight away.
- **Radio menus**: the options in the dropdowns on the Radio page's Spotify and YouTube Music buttons (name, small text, link; up to 12 each). Until you add some, each dropdown has one option, *Open playlist*, using the button's link from the Text tab. **Turn off dropdown** makes the button a plain link again. Saved as `menus.json` in the same bucket, live within about 15 seconds.
- **Theme**: switch the whole site between **Standard** and **Snow** (colours, logo, falling snow, first song). One click, live straight away, and the admin panel changes colour with it. See `docs/themes.md`.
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
- Not editable from here: text the site's JavaScript writes itself (the request form's success/error messages, "Loading artists…", the "Now playing" labels) and the artists and genres in the Artist Index (those come from `js/data/artists.js`).
- `run_worker_first` now covers every page (only `css/` and `js/` skip the Worker), so page views count toward Workers requests.

### Making more text editable
1. In `public/index.html` (or `404.html`) add `data-t="your.key"` to the element (or `data-l` / `data-ta`, see above).
2. Add a line for the key to `tools/text-labels.json` (group, label, optional hint).
3. Run `python3 tools/build-text.py` (regenerates `src/text-catalog.js`), then `python3 tools/build.py` (copies the page to home/, music/, rules/, music/index/, music/index/request/ and music/request/).

## Finding gaps and filling them in (Artists tab)
- The bar above the list shows how many artists are complete (genres, a platform, a Spotify ID) and has a button per gap that filters the list to it.
- **Paste names:** one artist per line. **Import** takes a Spotify playlist link (only the first artist on each track) or a CSV / JSON file. Preview splits them into new, look-alikes (e.g. `r u s s e l b u c k` vs `RUSSELBUCK`) and possible two-artist credits; only the new ones are ticked.
- **MusicBrainz links** (button above the list): does what `tools/fill-genres.py` does, from the panel. It looks up every artist with a blank genre or link (Spotify, Bandcamp, SoundCloud, YouTube, Apple Music, Tidal, Mixcloud), about 2 seconds each, so keep the tab open (about 45 minutes for ~1,300 artists). Answers are remembered in your browser for 60 days, so Stop / Continue and reloads pick up where they left off. Results are split into *backed up* (ticked) and *not backed up* (unticked, with a MusicBrainz link to check). Names shared by several MusicBrainz artists are skipped. Tick, **Stage ticked**, then **Save changes**. Only blanks are filled.
- **Profile pictures & songs** (button above the list): fills the artist profile pop-up that opens when you click a card, or from a shared `?artist=Name` link. For every artist with a Spotify ID it fetches their Spotify picture and four songs (Spotify no longer offers a "top tracks" call, so these are the best-matching tracks from a search, or their latest releases if none). Needs the same Spotify keys as Find Spotify IDs. Results are saved as it runs, not staged. Artists without a Spotify ID still get a profile with their genres and links, just no picture or songs.
- **Select artists, then:** **Suggest genres & links** (MusicBrainz, 40 at a time, blanks only) or **Find Spotify IDs** (Spotify search, 100 at a time; if several artists share the name it's left unticked, with a link to check).
- **Spotify backfill:** the **Spotify backfill (N)** button next to Import (N = artists without a Spotify ID) looks up *every* artist that has no Spotify ID, with no need to select them first and no 100-artist cap. It shows a progress bar and takes roughly 0.6 s per artist. **Stop** pauses it (**Continue** resumes; lookups already done are remembered until you reload the page). Results are grouped: **Exact matches** (one Spotify artist with that exact name, ticked), **Several Spotify artists share the name** (unticked; open the link and tick the right ones) and **Not found** (with a link to search Spotify by hand). **Stage ticked** only fills in artists that still have no ID, and nothing is live until **Save changes**. If Spotify rate-limits, it waits and retries on its own (up to a few times); if Spotify asks for a very long wait it stops and keeps what it found. Same setup as below (`SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET`).
- **Accounts:** visitors sign in with Discord, Google or Fluxer. Off until a login is set up, and then only for someone logged in as admin until **Accounts > Everyone** is pressed. Secrets: `DISCORD_CLIENT_ID` + `DISCORD_CLIENT_SECRET` (discord.com/developers, redirect `https://furrest.net/login/discord/callback`) and/or `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` (console.cloud.google.com, redirect `https://furrest.net/login/google/callback`) and/or `FLUXER_CLIENT_ID` + `FLUXER_CLIENT_SECRET` (Fluxer > User Settings > Applications, redirect `https://furrest.net/login/fluxer/callback`). An artist requested while signed in is linked to that account when you approve it; from then on that person's changes to it go live right away and show up in History as "Account <name>".
- **Spotify setup (playlist link + ID search):** `npx wrangler secret put SPOTIFY_CLIENT_ID` and `npx wrangler secret put SPOTIFY_CLIENT_SECRET`, using an app from developer.spotify.com/dashboard. Playlists must be public.

## How artist editing works
- The shipped list stays in `public/js/data/artists.js`. Your changes are saved in the R2 bucket as `artists.json` (what you added, and the names you removed).
- When a visitor loads the Artist Index, the Worker serves `js/data/artists.js` with those changes applied. With no changes it serves the original file untouched.
- **Add artist** takes a name, genres (comma separated; saved in capitals like the rest), the platforms they are on and whether they play on Furry Radio (the star).
- Every artist's **Find on** links (on their profile pop-up) list all the platforms. In the admin, all platforms start ticked; **untick** one to hide it from that artist's menu (its link is kept); the Socials & website boxes have the same tick box. To hide platforms on many artists at once, select them and use the **Platforms** row in the bulk bar (it also has Bluesky, Twitter, Instagram and Website): **Hide ticked** / **Show ticked**; **Undo bulk change** (next to Discard) steps them back. Unticking all six removes the Find on button for that artist. In `artists.js` the hidden platforms are the 7th value on the line, e.g. `["Name", "GENRES", "Bandcamp", 0, "", {}, ["YouTube", "Mixcloud"]]`.
- Next to each platform (Bandcamp, Spotify, YouTube, Apple Music, SoundCloud, Mixcloud) you can paste a direct link to the artist's page (for Spotify, the artist link; it is stored as the artist ID). In the "Find on…" menu that platform then opens the artist directly (with a coloured outline) instead of searching for the name. Ticked platforms without a link still search. In `artists.js` these live as a 6th value on the artist's line: `["Name", "GENRES", "Bandcamp", 0, "", {"Bandcamp": "https://…"}]`; the 4th value is the radio star (1/0) and the 5th the Spotify ID (or empty).
- **Songs on the profile pop-up** (in the Add / Edit form, under Look up): edit a song's title or Spotify link, **Add song** (paste a Spotify song, album or playlist link and the title fills itself in; clicking a Spotify playlist on the pop-up opens a list of its songs, which needs the Spotify secrets below), **Remove**, reorder with **Up / Down** (up to 5). **Find songs** looks on Spotify, Apple Music, YouTube, Bandcamp, SoundCloud and Mixcloud at once and lists what it found per platform; tick the songs you want and press **Add selected** (it uses the links in the form, or the exact name; a name shared by several artists is never guessed). Nothing already in the list is removed. **Undo song changes** goes back to what was saved. Songs go live when you press **Update artist** (like the profile picture); the artist list itself still needs **Save changes**. Songs work for artists with no Spotify ID too. The **Profile picture** button next to Find on Spotify fetches only the picture. If you later run **Profile pictures & songs** with *redo* ticked, it replaces hand-edited songs.
- **Edit** on a shipped artist saves your version in place of theirs; **Back to original** undoes that. **Remove** hides a shipped artist (bring it back with the **Removed** filter) or deletes one you added.
- Names must be unique (ignoring capitals). Genre and platform filters on the page update by themselves from the list.
- If you later change `artists.js` itself (for example with `tools/fill-genres.py`), your admin changes still apply on top of it.
- **Filters:** above the list, filter by genre, platform and Furry Radio (on top of the search and the All / Added-or-edited / Removed switch).
- **Check for duplicates & typos:** lists artists whose names match or are one letter apart, and genre spellings that look like typos (e.g. `HIP HOP` next to `HIP-HOP`). Edit or remove the artists, or merge a genre into the right spelling. Merges are staged like any other change; nothing is live until **Save changes**. "Not a duplicate" / "Keep both" hide an item until you reload.
- **Export CSV / JSON:** downloads the list as it currently stands in the admin (including unsaved changes). Use it as a backup or to edit in a spreadsheet.
- **Import…:** takes a CSV (columns `name`, `genres`, `platforms`, `furry_radio`, `spotify`, `link_bandcamp`, `link_youtube`, `link_apple_music`, `link_soundcloud`, `link_tidal`, `link_mixcloud`, `hidden_platforms`; only `name` is required) or JSON (the Export JSON shape). It shows what is new, what differs from existing artists and what was skipped. New artists are staged; existing ones are only updated if you tick the box. Then press **Save changes**.

## How artist submissions work
- The Artist Index page has a **Request** button next to the artist count. It opens a form: artist name, genres, links (at least one), and an optional note. The button's wording can be changed in the Text tab.
- The form is laid out like the artist pop-up: the name plate, the music links and social media (Bluesky, Twitter, Instagram, Website) beside the picture, genre tags under it. **Song/Album** boxes are four song plates at the bottom, each with its own song, album or playlist link (Spotify, YouTube, Bandcamp, SoundCloud, Apple Music, Tidal or Mixcloud). For an artist already in the index the boxes start filled with their current songs. If the songs in the boxes differ from those, approving the request replaces every song on the pop-up (admin-added ones too) with exactly what is in the boxes, so clearing a box removes that song; if they are unchanged, the songs are left alone. For a new artist the tracks go on the pop-up as sent (titles are read from the links). The form posts to `/api/submit`. The Worker checks it (https links only, YouTube/Spotify/Apple Music/SoundCloud/Mixcloud links must point at that service, names already in the index or already in the queue are refused) and saves it in the R2 bucket as `submissions.json`. The queue holds at most 100 entries.
- Submitters can't set the Furry Radio star or hide platforms; you can still do that afterwards with **Edit** in the Artists tab.
- **Approve** adds the artist to `artists.json` (the same list the Artists tab edits), so they are live straight away, and removes the entry from the queue. Look at the links in the entry first to check they're really the artist's: Bandcamp links can be any address because artists use their own domains.
- If you have unsaved changes in the Artists tab, **Approve** asks you to save or discard them first (otherwise saving them would overwrite the new artist).
- No extra setup: it uses the same bucket and password. Every public form is limited per visitor (the numbers are at the top of `src/forms.js`); a logged-in admin is not limited.

## Usage tab
- Shows how much of Cloudflare's free plan is used: requests per day, storage, and storage reads and writes per month. Files and storage work without any setup.
- For the rest, make a token at Cloudflare > Manage account > Account API tokens > Create Token > Custom token, with only the permission **Account / Account Analytics / Read**. Then add two secrets to the Worker (Settings > Variables and Secrets): `CF_USAGE_TOKEN` (the token) and `CF_ACCOUNT_ID` (the account ID).
- The limits are per Cloudflare account, so other projects in the same account count too.

## GIFs
- The **GIF** button for posts on the Feed uses KLIPY. Without a key the button isn't there.
- Get a free key at partner.klipy.com (add an app, copy its API key) and add it to the Worker as the secret `KLIPY_KEY` (Settings > Variables and Secrets, or `npx wrangler secret put KLIPY_KEY`). It never leaves the Worker.
- Taking the key away hides the button; GIFs that were posted already stay.

## How image swapping works
- Swapped files are stored in an R2 bucket (`ASSET_STORE`). The Worker serves a swapped file instead of the one in `public/assets/` and passes everything else straight through to the static files.
- "Restore original" deletes the swapped file, so the copy that shipped in `public/assets/` is used again.
- Swapped files are sent with `Cache-Control: no-cache` (they revalidate on every load). The built-in files are cached for an hour (`public/_headers`), so a visitor who already has the old file may need up to an hour to see a swap.

## Link previews (embeds)
When a link to the site is pasted into Discord, Bluesky, X, Telegram, Slack or a messaging app, it shows a preview card. The Worker adds the tags those apps read (`src/embed.js`) to every page:
- A shared **artist link** (the Share button gives `/artist/some-name`) previews as that artist: their name, genres and top songs, with their **picture** (the custom picture link if you set one, otherwise the Spotify picture). Artists with no picture yet show the site's image, so run **Profile pictures & songs** to fill pictures in for more artists.
- Every other page, and artists without a picture, show the site's image: **Images & fonts → Icons → Link preview image** (`assets/icons/embed.png`, 1200 x 630). Swap it there like any other image.
- The colored stripe down the left of a Discord preview is each site's accent color, set by the `embed-color` tag in `public/index.html` (Snow blue, Standard purple). Only link-preview bots see it; browsers keep the dark `theme-color`, so their address bar doesn't change.
- Changes show up straight away on the site, but Discord, X and others keep their own copy of a preview for a while (hours to days). To refresh one: Discord, post the link with `?x=1` added; X and Bluesky have a card validator / "refresh" in their post tools.

## One-time setup
1. Create the bucket: `npx wrangler r2 bucket create furrest-assets` (the name must match `r2_buckets` in `wrangler.jsonc`).
2. Set the password: `npx wrangler secret put ADMIN_PASSWORD` (or Worker > Settings > Variables and Secrets, type **Secret**). Use a long one.
3. Optional: `npx wrangler secret put ADMIN_SECRET` with any random string. It's mixed into the login cookie signing, so changing it logs everyone out.
4. Deploy: `npx wrangler deploy` (or push to Git).

Local test: put `ADMIN_PASSWORD=...` in `.dev.vars`, run `npx wrangler dev`, open `/admin`. Wrangler simulates R2 locally.

Until the bucket and password exist, `/admin` shows a setup checklist and the site works exactly as before. The Text tab uses the same bucket and password, so there is nothing extra to set up.

## Security
- Login sets an HttpOnly, SameSite=Strict cookie that lasts 12 hours. Every change also needs a custom header, so other sites can't trigger one.
- After 8 wrong passwords in 15 minutes, that visitor has to wait. Anyone already logged in stays logged in.
- **Download backup** in the Files tab saves everything stored for the site as one ZIP, **Restore** puts it back. It includes contact details, takedown proofs and the Discord/Google account numbers behind each username, so keep the file private.
- Uploads are checked by content (not just file name) against the allowed types for that slot, size-limited, and SVGs containing scripts are refused. Swapped SVGs are served in a sandbox.

## Adding more swappable files
Add a line to `CATALOG` in `src/admin.js` (path, label, allowed types, max size). Cover-atlas sheets are marked `exact: true` because `js/data/covers.js` cuts them into a fixed grid, so replacements must be the same pixel size.

## Editing the panel itself
The page is `tools/admin.html`. After editing it run `python3 tools/build-admin.py` to regenerate `src/admin-page.js`.

## Notes
- `run_worker_first` now includes `/admin*` and `/assets/*`, so every asset request runs the Worker (still cheap, but it counts toward Workers requests).
- Rebuilding the cover atlas with `tools/make-atlas.py` changes the originals. Any swapped atlas sheets keep overriding them until you restore the originals in the panel.

## Analytics tab

The Worker counts page views (HTML pages only, bots skipped) plus song-request and artist-submission posts, one small file per day in the R2 bucket (`analytics/YYYY-MM-DD.json`, kept 90 days). No cookies, IP addresses or visitor IDs are stored, so it shows views, not unique visitors. No extra setup: it uses the same R2 bucket as the rest of the admin panel. Code: `src/analytics.js`.

**Artists section:** the **Artists** button at the top of the Analytics tab (next to **Overview**) switches to a per-artist view for the same 7 / 30 / 90 day range. It shows the most clicked and most opened artists, then every artist with activity (search box, sort by link clicks / opens / A-Z). Open an artist to see which links were clicked on their page (Spotify, Bandcamp, ...) and how many times each. Days recorded before this was added only have a click total per artist, so those show "earlier clicks recorded without link details". Up to 400 artists per day are tracked (the other tracked lists stay at 40); the daily file also gains an `artistPlat` field (`{ artist: { platform: clicks } }`).

## Takedown requests

The **Request takedown** button on the Artist Index page opens a form (username and reason are required, a proof image up to 4 MB is optional). Requests show up in **Artists > Takedown Requests** with the proof image; **Clear request** removes the entry and its image. They are stored in the same R2 bucket as the artist requests (`takedowns.json` and `takedown-proofs/`), so no new setup is needed.
