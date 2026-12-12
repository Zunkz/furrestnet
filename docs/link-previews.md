# Link previews (Discord, Bluesky, X, Telegram...)

- Normal pages preview with the site image (`assets/icons/embed.png`, swappable in the admin panel).
- A shared artist link (`/radio/index/?artist=Name`) previews with a banner drawn for that artist: cover art, name, genres, top songs and the logo. There is no description text under the title.
- The banner is made by the Worker at `/embed/artist.png` (`src/embed-image.js`, layout in `src/banner.js`). Change the layout in `banner.js` and bump `BANNER_VERSION` in `embed-image.js`.
- The cover is the artist's custom picture, else their Spotify picture (PNG / JPEG / GIF; WebP can't be drawn, so it falls back to the next picture, then to a big letter). Names with characters the title font lacks (e.g. Japanese) use the small picture card instead.
- `assets/icons/embed-logo.png` is the logo drawn on the banner. Swap it in the admin panel like any other image.
- Banners are cached by Cloudflare, so each is drawn once. Drawing one takes a moment of CPU: if you are on the Workers Free plan and banners fail to appear, the Paid plan removes the 10 ms CPU limit.
- The drawing libraries live in `src/vendor/` (see its README); no `npm install` is needed.
