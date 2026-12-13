# Themes

The site has two looks, **Standard** (indigo and violet) and **Snow** (icy blue, with falling snow). They are one codebase:
the admin panel's **Theme** tab picks which one visitors get, and it is live straight away (no rebuild, no redeploy).

## What a theme changes

| | Standard | Snow |
|---|---|---|
| Colours | `css/themes.css` (default block) | `css/themes.css` (`html[data-theme="snow"]` block) |
| Logo | `js/data/logo.js` | `js/data/logo-snow.js` (the Worker loads this one instead) |
| Falling snow | off | on (`js/features/snow.js`) |
| First song | `RUDOLPH REINDEER BOY.mp3` | `the rack.mp3` (set in `js/features/sounds-and-music.js`) |
| Artist link banner logo | `assets/icons/embed-logo.png` | `assets/icons/embed-logo-snow.png` |
| Browser tint / link-preview stripe | see `src/theme.js` | see `src/theme.js` |

## How it works

1. The admin panel saves the choice in R2 as `theme.json` (`src/theme.js`).
2. The Worker puts `data-theme="snow"` on `<html>` of every page it serves (and swaps the logo script and the two accent `<meta>` colours). A Standard page is served exactly as it is in the static files.
3. Every colour that differs between themes is a variable in `css/themes.css`, written as bare numbers and used in the other stylesheets as `rgb(var(--tc-night))` or `rgba(var(--tc-accent), 0.5)`. Colours that are the same in every theme stay ordinary colours.
4. Snow-only layout rules sit in `css/main.css` under `:where(html[data-theme="snow"])`.

Change a theme's colours by editing its numbers in `css/themes.css` (the hex value is in a comment next to each). Then run `python3 tools/build.py`.
A few seconds after switching, other visitors may still get the old theme: the choice is cached for up to 15 seconds.

## Adding a third theme

1. `css/themes.css`: copy the `html[data-theme="snow"]` block, rename it and change the numbers.
2. `src/theme.js`: add an entry to `THEMES` (label, swatch colours, `themeColor` / `embedColor`, `banner` colours (bg, accent, plus cyan and soft for the genre tags), optional `logoScript` and `embedLogo`).
3. Optional extras (an animation like `snow.js`, a different logo file) check `document.documentElement.getAttribute("data-theme")`.
4. `src/admin.js`: add a `CATALOG` entry if it has its own `embedLogo` file, so it can be swapped in the panel.
5. `python3 tools/build.py`, then deploy. The new theme shows up in the Theme tab by itself.
