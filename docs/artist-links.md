# Finding more artist links (MusicBrainz)

The same lookup is also in the admin panel (Artists tab > **MusicBrainz links**), so this script is optional.
The admin panel also fills the **Bluesky** and **Twitter / X** accounts MusicBrainz lists (on the add / edit form, and as a "Social accounts" tick box in the bulk run). The script does not do socials.
A bulk run in a browser that already has saved answers from before socials existed asks MusicBrainz again for those artists, once, when "Social accounts" is ticked.

`tools/fill-genres.py` fills blank genres and the direct links on each Music Index card from MusicBrainz
(free, no key). Links it understands: Spotify, Bandcamp, SoundCloud, YouTube, Apple Music, Tidal, Mixcloud.
Without a direct link the "Find on" links on the artist's profile pop-up open a search for the artist; with one it opens their page.

## Usual run (about 45 minutes the first time)
```
python3 tools/fill-genres.py          # preview: slow part, nothing in artists.js changes
python3 tools/fill-genres.py --write  # save it: instant, MusicBrainz is not asked again
python3 tools/build.py                # then deploy as usual
```
Stopping a preview part-way is fine. Every answer is kept in `tools/musicbrainz-cache.json` for 60 days, so the
next run carries on where it stopped.

## Things worth knowing
- Only blanks are filled. Existing genres, Spotify ids and links are never replaced.
- A `?` in the preview marks a link that nothing else on the artist's line backs up (the platform is not listed
  for them and the Spotify id does not match). Look those over before `--write`, or use `--strict` to accept only the
  backed-up ones.
- Artists whose name matches more than one MusicBrainz artist are skipped ("ambiguous"), unless one of them has
  the Spotify link the artist already has. Add them by hand in the admin panel's Artists tab.
- If MusicBrainz lists an artist on a platform that was switched off for them (for example Mixcloud, which is off
  by default), it is switched back on for that artist.
- Try it small first: `python3 tools/fill-genres.py --limit 20`.
- Other options: `--links-only`, `--genres-only`, `--starred-only`, `--refresh` (ignore saved answers).
- Edits made in the admin panel still apply on top of `artists.js`, as before.

## Artist pictures from other sites
On the artist form, **Find on their other sites** (under the custom profile picture link) looks for the artist's picture using the links typed in the form right now:
Bluesky (through Bluesky's public API) and Bandcamp, SoundCloud, YouTube, Apple Music, Tidal, Mixcloud and their website (the picture each page offers for link previews).
Press **Use** on one and the picture link box is filled in; it is saved with the profile like any custom picture. The picture stays hosted by the other site, so if they change it there, the old link can stop working.
Twitter / X and Instagram can't be read without logging in, so they are not offered. The code is in `src/picfind.js`.
