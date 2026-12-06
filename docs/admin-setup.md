# Admin panel (swap images and fonts)

Go to `https://your-site/admin`, log in, and replace any logo, icon, font or cover sheet. The change is live straight away. No rebuild, no redeploy.

## How it works
- Swapped files are stored in an R2 bucket (`ASSET_STORE`). The Worker serves a swapped file instead of the one in `public/assets/` and passes everything else straight through to the static files.
- "Restore original" deletes the swapped file, so the copy that shipped in `public/assets/` is used again.
- Swapped files are sent with `Cache-Control: no-cache` (they revalidate on every load). The built-in files are cached for an hour (`public/_headers`), so a visitor who already has the old file may need up to an hour to see a swap.

## One-time setup
1. Create the bucket: `npx wrangler r2 bucket create furrest-assets` (the name must match `r2_buckets` in `wrangler.jsonc`).
2. Set the password: `npx wrangler secret put ADMIN_PASSWORD` (or Worker > Settings > Variables and Secrets, type **Secret**). Use a long one.
3. Optional: `npx wrangler secret put ADMIN_SECRET` with any random string. It's mixed into the login cookie signing, so changing it logs everyone out.
4. Deploy: `npx wrangler deploy` (or push to Git).

Local test: put `ADMIN_PASSWORD=...` in `.dev.vars`, run `npx wrangler dev`, open `/admin`. Wrangler simulates R2 locally.

Until the bucket and password exist, `/admin` shows a setup checklist and the site works exactly as before.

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
