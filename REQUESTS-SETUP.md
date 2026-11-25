# Track requests -> Discord (v5.7)

The request panel posts to `/api/request`, a Cloudflare Pages Function (`functions/api/request.js`).
The function holds the Discord webhook URL and sends the message. The URL is never in any file the browser downloads.

## One-time setup
1. Discord: Server Settings > Integrations > Webhooks. Create a NEW webhook (don't reuse one that has been pasted anywhere public) and copy its URL.
2. Cloudflare dashboard > Workers & Pages > your project > Settings > Variables and Secrets > Add:
   - Type: **Secret**
   - Name: `DISCORD_WEBHOOK_URL`
   - Value: the webhook URL
   Add it for Production (and Preview if you want to test there).
3. Deploy with **Git integration** or **`npx wrangler pages deploy .`**.
   Dashboard drag-and-drop does NOT build a `functions/` folder, so the form would return 404 there.
4. Redeploy after adding/changing a secret (it applies to the next deployment).

## Optional
- `ALLOWED_ORIGINS` (plain variable): comma-separated extra origins allowed to post, e.g. `https://furrest.net`. Same-host posts always work.
- Add a Cloudflare WAF rate-limiting rule on `/api/request` for extra spam protection.

## Local test
Copy `.dev.vars.example` to `.dev.vars`, fill it in, run `npx wrangler pages dev .`
