# Link previews (Discord, Bluesky, X, Telegram...)

- Normal pages preview with the site image (`assets/icons/embed.png`, swappable in the admin panel).
- A shared artist link (`/artist/some-name` (the older `/music/index/?artist=Name` still works)) previews with a banner for that artist: cover art, name, genres and the logo. There is no description text under the title.
- The banners are drawn in the admin panel, in your browser (Artists tab -> "Embed Cards"), then saved to R2 by the Worker (`src/banners.js`). The Worker only serves the saved picture at `/embed/artist.jpg`, so this works on the Workers Free plan (drawing in the Worker itself exceeds its 10 ms CPU limit).
- Press **Draw banners** after adding artists or changing an artist's picture or genres: it only redraws the ones that are missing or out of date. **Redraw all** redraws everything (use it after changing the logo, the title font or `BN.VER` in `tools/admin.html`).
- Until an artist has a banner, their link shows the small picture card (or the site image if they have no picture).
- The cover is the artist's custom picture, else their Spotify picture, else a big letter. Pictures are fetched through `/api/admin/pic` so the browser can draw them.
- `assets/icons/embed-logo.png` is the logo on the banner (swappable in the admin panel). While the Snow theme is on, `assets/icons/embed-logo-snow.png` is used instead, and the banners are drawn in that theme's colours: after switching theme, press **Redraw all** under Images & fonts. The title font is `assets/fonts/Digitalt.woff`.
- To change the layout, edit the `drawBanner` function in `tools/admin.html`, bump `BN.VER` (so every banner counts as out of date), run `python3 tools/build-admin.py`, deploy, and press **Redraw all**.
- A shared event link (`/music/events/<number>`) previews like an artist link: a card in the same design with the event's icon (else its banner), title, date, time (UTC) and type, and no description. Draw them with the same **Draw banners** button after approving or editing events. Until then the link shows the uploaded banner.
