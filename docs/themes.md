# Themes

The site has four looks, **Inmark** (the default: Wordmark's colours, its own logo, fireworks and trees), **Standard** (indigo and violet), **Wordmark** (deep violet with the logo's pink-lavender to periwinkle gradient) and **Snow** (icy blue, with falling snow). They are one codebase:
the admin panel's **Theme** tab picks which one visitors get, and it is live straight away (no rebuild, no redeploy).

## Making your own

Theme tab > **New theme**, or **Copy** / **Edit** on a card. The editor shows a live mock of the Home and Radio pages (switch with the two buttons above it) next to the colour list:
click any part of the mock to jump to its colour, type a hex value or use the swatch, and press the arrow beside a changed colour to put it back.
The **Readability** box rates text against its background. Changing one of the ten main colours moves its related shades with it;
**Fine tuning** sets each remaining shade by hand. A custom theme picks its snow, logo and first song from Standard or Snow.
**Fireworks** (under Extras) can be switched on for any theme, built-in or custom. They play behind the page: above the stars (and the Radio page's covers), below all text and buttons
(`js/features/fireworks.js`). Visitors with reduced motion or low-effects mode don't get them.
**Trees** (also under Extras) puts a pine forest in the theme's colours along the bottom of the Home and Rules pages, on any theme (`#pines` in `css/main.css`).
**Logos and icons** lets a theme use its own pictures: the Furrest logo, the five social icons on the Home page and the Spotify / YouTube Music / Tidal logos
(click a picture in the mock to jump to it, then **Replace**; **Use site picture** goes back). Pictures are uploaded when you press **Save theme**, kept in R2
under `assets/theme/`, and the Worker swaps them in while that theme is live. Anything a theme doesn't replace still comes from **Images & fonts**.
A copied theme shares its pictures until you change one; pictures no theme uses any more are deleted.
**Delete** removes a custom theme (if it was live, the site goes back to the style it was built on). The two built-in themes
can be edited and **Reset**, but not deleted. Custom themes are kept in R2 as `themes.json`, so no redeploy is needed.

## What a theme changes

| | Standard | Snow |
|---|---|---|
| Colours | `css/themes.css` (default block) | `css/themes.css` (`html[data-theme="snow"]` block) |
| Logo | `js/data/logo.js` | `js/data/logo-snow.js` (the Worker loads this one instead) |
| Radio page title (Furry Music title) | `--tc-wm-top`, `--tc-wm-bottom`, `--tc-wm-fill` (FURRY), `--tc-wm-fill2` (MUSIC) in `css/themes.css` | Same variables, icy blue |
| Falling snow | off | on (`js/features/snow.js`) |
| First song | `RUDOLPH REINDEER BOY.mp3` | `the rack.mp3` (set in `js/features/sounds-and-music.js`) |
| Artist link banner logo | `assets/icons/embed-logo.png` | `assets/icons/embed-logo-snow.png` |
| Browser tint / link-preview stripe | see `src/theme.js` | see `src/theme.js` |

The big **Furry Music** title on the Radio page is real text (an inline SVG in `index.html`, class `rlogo`), set in the site's Digitalt font:
FURRY at 556px and MUSIC at 284.75px inside a 1424x588 box, white letters on a 48px rounded outline. The letters and the outline gradient take their colours
from the theme, so in the theme editor they are the four **Radio page title** colour pickers (outline top, outline bottom, letters FURRY, letters MUSIC); the two outline colours also follow the Main / Second accent when those are changed.
To change the wording or the position of the letters, edit the two `<text>` elements in the `#wmText` group (then run `python3 tools/build.py`).

## How it works

1. The admin panel saves the choice in R2 as `theme.json` (`src/theme.js`).
2. The Worker puts `data-theme="snow"` on `<html>` of every page it serves (and swaps the logo script and the two accent `<meta>` colours). A Standard page is served exactly as it is in the static files.
3. Every colour that differs between themes is a variable in `css/themes.css`, written as bare numbers and used in the other stylesheets as `rgb(var(--tc-night))` or `rgba(var(--tc-accent), 0.5)`. Colours that are the same in every theme stay ordinary colours.
4. Snow-only layout rules sit in `css/main.css` under `:where(html[data-theme="snow"])`.

Change a theme's colours by editing its numbers in `css/themes.css` (the hex value is in a comment next to each). Then run `python3 tools/build.py`.
A few seconds after switching, other visitors may still get the old theme: the choice is cached for up to 15 seconds.
