# Track and artist requests (admin queue)

The radio page's Request panel posts to `/api/request`, and the Music Index's artist form posts to `/api/submit`.
Both put the request in a queue stored in the R2 bucket (`ASSET_STORE`). Nothing is sent to Discord.
Open `/admin` > **Artists** to review them: **Artist Requests** (approve, edit, reject) and **Music Requests** (mark as done).

## Setup
Requests need the same setup as the admin panel (see `admin-setup.md`): the R2 bucket bound as `ASSET_STORE` and the `ADMIN_PASSWORD` secret.
Without the bucket, the Request panel answers "Requests are not set up yet."

## Optional
- `ALLOWED_ORIGINS` (plain variable): comma-separated extra origins allowed to post, e.g. `https://furrest.net`. Same-host posts always work.
- Add a Cloudflare rate-limiting rule on `/api/request` and `/api/submit`.

## Rebuilding the cover atlas
`python3 tools/make-atlas.py` (reads/writes inside `public/assets` and `public/js/data`), then `python3 tools/build.py`.

## Direct link to the Music Index request form

`/music/index/request` opens the Music Index with the artist request form already open (it posts to `/api/submit` like the Request button). The address bar switches to that link whenever the form is open, so it can be copied and shared. `tools/build.py` writes the page copy for it, and `public/_redirects` adds the trailing slash.
