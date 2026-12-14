# Themes

The site has three looks, **Standard** (indigo and violet), **Wordmark** (deep violet with the logo's pink-lavender to periwinkle gradient) and **Snow** (icy blue, with falling snow). They are one codebase:
the admin panel's **Theme** tab picks which one visitors get, and it is live straight away (no rebuild, no redeploy).

## Making your own

Theme tab > **New theme**, or **Copy** / **Edit** on a card. Changing one of the ten main colours moves its related shades with it;
**All colours** sets each one by hand. A custom theme picks its extras (snow, logo, first song) from Standard or Snow.
**Delete** removes a custom theme (if it was live, the site goes back to the style it was built on). The two built-in themes
can be edited and **Reset**, but not deleted. Custom themes are kept in R2 as `themes.json`, so no redeploy is needed.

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
