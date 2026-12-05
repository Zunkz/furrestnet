# Track requests -> Discord (v6.2)

Layout: the website lives in `public/`. The Worker lives in `src/` (`worker.js` + `request.js`). Config is `wrangler.jsonc`.
The request panel posts to `/api/request`; the Worker holds the Discord webhook URL and sends the message.
The URL is never in any file the browser downloads. Everything else is served as static files from `public/`.

## One-time setup
1. Discord: Server Settings > Integrations > Webhooks. Create a NEW webhook and copy its URL.
2. In `wrangler.jsonc`, set `"name"` to EXACTLY your Worker's name in the Cloudflare dashboard (Workers & Pages > your project).
   A different name makes the build fail or creates a second Worker.
3. Push to Git (Workers Builds runs `npx wrangler deploy`), or run `npx wrangler deploy` yourself. Keep the repo root as the build root.
4. Add the secret: Worker > Settings > Variables and Secrets > Add > type **Secret**, name `DISCORD_WEBHOOK_URL`, value = the webhook URL.
   Or CLI: `npx wrangler secret put DISCORD_WEBHOOK_URL`. Secrets apply immediately.

## Optional
- `ALLOWED_ORIGINS` (plain variable): comma-separated extra origins allowed to post, e.g. `https://furrest.net`. Same-host posts always work.
- Add a Cloudflare rate-limiting rule on `/api/request`.

## Local test
Copy `.dev.vars.example` to `.dev.vars`, fill it in, run `npx wrangler dev`.

## Rebuilding the cover atlas
`python3 tools/make-atlas.py` (reads/writes inside `public/assets` and `public/js/data`), then `python3 tools/build.py`.
