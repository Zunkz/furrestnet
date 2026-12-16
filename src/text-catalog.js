export const GROUPS = [ {
  name: "Whole site",
  page: "/"
}, {
  name: "Home page",
  page: "/home"
}, {
  name: "Radio page",
  page: "/radio"
}, {
  name: "Rules page",
  page: "/rules"
}, {
  name: "Music Index page",
  page: "/radio/index/"
}, {
  name: "Music player",
  page: "/radio"
}, {
  name: "404 page",
  page: "/this-page-does-not-exist"
} ];

export const TEXTS = [ {
  key: "meta.title",
  kind: "text",
  group: "Whole site",
  label: "Browser tab title",
  default: "The Furrest",
  hint: "Shown in the browser tab and in search results."
}, {
  key: "meta.desc",
  kind: "text",
  group: "Whole site",
  label: "Search / link description",
  default: "For Furs, By Furs",
  hint: "Short description shown in search results and link previews."
}, {
  key: "nav.home",
  kind: "text",
  group: "Whole site",
  label: "Menu: Home",
  default: "Home"
}, {
  key: "nav.radio",
  kind: "text",
  group: "Whole site",
  label: "Menu: Radio",
  default: "Radio"
}, {
  key: "nav.rules",
  kind: "text",
  group: "Whole site",
  label: "Menu: Rules",
  default: "Rules"
}, {
  key: "home.social.fluxer",
  kind: "link",
  group: "Home page",
  label: "Fluxer button: link",
  default: "https://fluxer.gg/Furry"
}, {
  key: "home.social.bluesky",
  kind: "link",
  group: "Home page",
  label: "Bluesky button: link",
  default: "https://bsky.app/profile/did:plc:2rmltcv7tsflhhf4usre77tf"
}, {
  key: "home.social.vrchat",
  kind: "link",
  group: "Home page",
  label: "VRChat button: link",
  default: "https://vrchat.com/home/group/grp_eab8f35d-932d-4420-8559-0e5610336d4e"
}, {
  key: "home.social.twitter",
  kind: "link",
  group: "Home page",
  label: "Twitter / X button: link",
  default: "https://x.com/FurrestNet"
}, {
  key: "home.social.discord",
  kind: "link",
  group: "Home page",
  label: "Discord button: link",
  default: "https://discord.gg/YJfU7mBxf9"
}, {
  key: "radio.title",
  kind: "text",
  group: "Radio page",
  label: "Main heading",
  default: "Furry {{Radio}}",
  gradient: true,
  hint: "Wrap words in {{double braces}} for the gradient colour, e.g. Furry {{Radio}}"
}, {
  key: "radio.btn.spotify",
  kind: "text",
  group: "Radio page",
  label: "Spotify button: text",
  default: "Spotify"
}, {
  key: "radio.btn.spotify.url",
  kind: "link",
  group: "Radio page",
  label: "Spotify button: link",
  default: "https://open.spotify.com/playlist/3DkoXgQ0hZhKSNaeqCQZqZ",
  hint: "Used by the dropdown's default option. Once you edit the dropdown in Radio menus, the links there are used instead."
}, {
  key: "radio.btn.ytm",
  kind: "text",
  group: "Radio page",
  label: "YouTube Music button: text",
  default: "YouTube Music"
}, {
  key: "radio.btn.ytm.url",
  kind: "link",
  group: "Radio page",
  label: "YouTube Music button: link",
  default: "https://music.youtube.com/playlist?list=PLT98pCwKH6RU",
  hint: "Used by the dropdown's default option. Once you edit the dropdown in Radio menus, the links there are used instead."
}, {
  key: "radio.btn.tidal",
  kind: "text",
  group: "Radio page",
  label: "Tidal button: text",
  default: "Tidal"
}, {
  key: "radio.btn.tidal.url",
  kind: "link",
  group: "Radio page",
  label: "Tidal button: link",
  default: "https://tidal.com/",
  hint: "Used by the dropdown's default option. Once you edit the dropdown in Radio menus, the links there are used instead."
}, {
  key: "radio.btn.bsky",
  kind: "text",
  group: "Radio page",
  label: "Follow Artists On Bluesky button: text",
  default: "Follow Artists On Bluesky"
}, {
  key: "radio.btn.bsky.url",
  kind: "link",
  group: "Radio page",
  label: "Follow Artists On Bluesky button: link",
  default: "https://bsky.app/starter-pack/furrest.net/3lckbydkjhl2f"
}, {
  key: "radio.btn.index",
  kind: "text",
  group: "Radio page",
  label: "Music Index button: text",
  default: "Music Index"
}, {
  key: "radio.spot.label",
  kind: "text",
  group: "Radio page",
  label: "Spotlight: small heading",
  default: "Artist spotlight",
  hint: "The word(s) before the month."
}, {
  key: "radio.spot.month",
  kind: "text",
  group: "Radio page",
  label: "Spotlight: month",
  default: "December 2026"
}, {
  key: "radio.spot.name",
  kind: "text",
  group: "Radio page",
  label: "Spotlight: artist name",
  default: "alottadogs"
}, {
  key: "radio.spot.listen",
  kind: "text",
  group: "Radio page",
  label: "Spotlight: Listen button text",
  default: "Listen"
}, {
  key: "radio.spot.listen.url",
  kind: "link",
  group: "Radio page",
  label: "Spotlight: Listen button link",
  default: "https://open.spotify.com/artist/1vuMbz8SdGeSE8UaOQiXuN"
}, {
  key: "radio.spot.follow",
  kind: "text",
  group: "Radio page",
  label: "Spotlight: Follow button text",
  default: "Follow"
}, {
  key: "radio.spot.follow.url",
  kind: "link",
  group: "Radio page",
  label: "Spotlight: Follow button link",
  default: "https://x.com/pawcum"
}, {
  key: "radio.seg.spot",
  kind: "text",
  group: "Radio page",
  label: "Switch: Spotlight tab",
  default: "Spotlight"
}, {
  key: "radio.seg.req",
  kind: "text",
  group: "Radio page",
  label: "Switch: Request tab",
  default: "Request"
}, {
  key: "radio.req.title",
  kind: "text",
  group: "Radio page",
  label: "Request form: heading",
  default: "Request a {{track}}",
  gradient: true,
  hint: "Wrap words in {{double braces}} for the gradient colour, e.g. Request a {{track}}"
}, {
  key: "radio.req.name",
  kind: "text",
  group: "Radio page",
  label: "Request form: name box hint",
  default: "Your Name"
}, {
  key: "radio.req.bsky",
  kind: "text",
  group: "Radio page",
  label: "Request form: Bluesky box hint",
  default: "Bluesky"
}, {
  key: "radio.req.twitter",
  kind: "text",
  group: "Radio page",
  label: "Request form: Twitter box hint",
  default: "Twitter"
}, {
  key: "radio.req.ytm",
  kind: "text",
  group: "Radio page",
  label: "Request form: YouTube Music box hint",
  default: "Track's YouTube Music Link"
}, {
  key: "radio.req.spotify",
  kind: "text",
  group: "Radio page",
  label: "Request form: Spotify box hint",
  default: "Track's Spotify Link"
}, {
  key: "radio.req.send",
  kind: "text",
  group: "Radio page",
  label: "Request form: send button",
  default: "Send request"
}, {
  key: "rules.title",
  kind: "text",
  group: "Rules page",
  label: "Main heading",
  default: "Community {{Rules}}",
  gradient: true,
  hint: "Wrap words in {{double braces}} for the gradient colour, e.g. Community {{Rules}}"
}, {
  key: "rules.rule1",
  kind: "text",
  group: "Rules page",
  label: "Rule 1",
  default: "Respect"
}, {
  key: "rules.rule2",
  kind: "text",
  group: "Rules page",
  label: "Rule 2",
  default: "No self promo"
}, {
  key: "rules.rule3",
  kind: "text",
  group: "Rules page",
  label: "Rule 3",
  default: "No public venting"
}, {
  key: "rules.rule4",
  kind: "text",
  group: "Rules page",
  label: "Rule 4",
  default: "No drama"
}, {
  key: "rules.rule5",
  kind: "text",
  group: "Rules page",
  label: "Rule 5",
  default: "No spam"
}, {
  key: "rules.zt.title",
  kind: "text",
  group: "Rules page",
  label: "Zero tolerance: heading",
  default: "Zero tolerance"
}, {
  key: "rules.zt1",
  kind: "text",
  group: "Rules page",
  label: "Zero tolerance 1: text",
  default: "Discrimination"
}, {
  key: "rules.zt1.url",
  kind: "link",
  group: "Rules page",
  label: "Zero tolerance 1: link",
  default: "https://www.merriam-webster.com/dictionary/discrimination"
}, {
  key: "rules.zt2",
  kind: "text",
  group: "Rules page",
  label: "Zero tolerance 2: text",
  default: "Bullying"
}, {
  key: "rules.zt2.url",
  kind: "link",
  group: "Rules page",
  label: "Zero tolerance 2: link",
  default: "https://www.merriam-webster.com/dictionary/bullying"
}, {
  key: "rules.zt3",
  kind: "text",
  group: "Rules page",
  label: "Zero tolerance 3: text",
  default: "Harassment"
}, {
  key: "rules.zt3.url",
  kind: "link",
  group: "Rules page",
  label: "Zero tolerance 3: link",
  default: "https://www.merriam-webster.com/dictionary/harassment"
}, {
  key: "rules.zt4",
  kind: "text",
  group: "Rules page",
  label: "Zero tolerance 4: text",
  default: "NSFW content"
}, {
  key: "rules.zt4.url",
  kind: "link",
  group: "Rules page",
  label: "Zero tolerance 4: link",
  default: "https://www.merriam-webster.com/dictionary/NSFW"
}, {
  key: "rules.zt5",
  kind: "text",
  group: "Rules page",
  label: "Zero tolerance 5: text",
  default: "Generative images/videos"
}, {
  key: "rules.zt5.url",
  kind: "link",
  group: "Rules page",
  label: "Zero tolerance 5: link",
  default: "https://www.merriam-webster.com/dictionary/artificial%20intelligence"
}, {
  key: "rules.zt6",
  kind: "text",
  group: "Rules page",
  label: "Zero tolerance 6: text",
  default: "Racism"
}, {
  key: "rules.zt6.url",
  kind: "link",
  group: "Rules page",
  label: "Zero tolerance 6: link",
  default: "https://www.merriam-webster.com/dictionary/racism"
}, {
  key: "rules.zt7",
  kind: "text",
  group: "Rules page",
  label: "Zero tolerance 7: text",
  default: "Homophobia"
}, {
  key: "rules.zt7.url",
  kind: "link",
  group: "Rules page",
  label: "Zero tolerance 7: link",
  default: "https://www.merriam-webster.com/dictionary/homophobia"
}, {
  key: "rules.zt8",
  kind: "text",
  group: "Rules page",
  label: "Zero tolerance 8: text",
  default: "Transphobia"
}, {
  key: "rules.zt8.url",
  kind: "link",
  group: "Rules page",
  label: "Zero tolerance 8: link",
  default: "https://www.merriam-webster.com/dictionary/transphobia"
}, {
  key: "music.title",
  kind: "text",
  group: "Music Index page",
  label: "Main heading",
  default: "Furry {{Music}} Index",
  gradient: true,
  hint: "Wrap words in {{double braces}} for the gradient colour, e.g. Furry {{Music}} Index"
}, {
  key: "music.credit.label1",
  kind: "text",
  group: "Music Index page",
  label: "Credit 1: label",
  default: "Source:"
}, {
  key: "music.credit1",
  kind: "text",
  group: "Music Index page",
  label: "Credit 1: name",
  default: "Ember's Huge List of Furry Musicians"
}, {
  key: "music.credit1.url",
  kind: "link",
  group: "Music Index page",
  label: "Credit 1: link",
  default: "https://docs.google.com/spreadsheets/d/1m2DREQemi4FSfaBmD-rO6TUnf-iBXLd7-pOHddBKuCg/edit?gid=0#gid=0",
  long: true
}, {
  key: "music.credit.label2",
  kind: "text",
  group: "Music Index page",
  label: "Credit 2: label",
  default: "Source:"
}, {
  key: "music.credit2",
  kind: "text",
  group: "Music Index page",
  label: "Credit 2: name",
  default: "Furry Radio"
}, {
  key: "music.credit.label3",
  kind: "text",
  group: "Music Index page",
  label: "Credit 3: label",
  default: "Source:"
}, {
  key: "music.credit3",
  kind: "text",
  group: "Music Index page",
  label: "Credit 3: name",
  default: "MusicBrainz"
}, {
  key: "music.submit.btn",
  kind: "text",
  group: "Music Index page",
  label: "Request button (next to the artist count)",
  default: "Request"
}, {
  key: "music.random",
  kind: "text",
  group: "Music Index page",
  label: "Random artist button",
  default: "Random"
}, {
  key: "music.search",
  kind: "text",
  group: "Music Index page",
  label: "Search box hint",
  default: "Search artists or genres"
}, {
  key: "music.filter",
  kind: "text",
  group: "Music Index page",
  label: "Filter button",
  default: "Filter"
}, {
  key: "music.matchany",
  kind: "text",
  group: "Music Index page",
  label: "Filter: Match any",
  default: "Match any"
}, {
  key: "music.matchall",
  kind: "text",
  group: "Music Index page",
  label: "Filter: Match all",
  default: "Match all"
}, {
  key: "music.genresearch",
  kind: "text",
  group: "Music Index page",
  label: "Filter: genre search hint",
  default: "Find a genre"
}, {
  key: "music.clear",
  kind: "text",
  group: "Music Index page",
  label: "Filter: Clear all",
  default: "Clear all"
}, {
  key: "music.fh.sort",
  kind: "text",
  group: "Music Index page",
  label: "Filter section: Sort by",
  default: "Sort by"
}, {
  key: "music.fh.radio",
  kind: "text",
  group: "Music Index page",
  label: "Filter section: Extra",
  default: "Extra"
}, {
  key: "music.fh.plat",
  kind: "text",
  group: "Music Index page",
  label: "Filter section: Platform",
  default: "Platform"
}, {
  key: "music.fh.genre",
  kind: "text",
  group: "Music Index page",
  label: "Filter section: Genre",
  default: "Genre"
}, {
  key: "music.nogenres",
  kind: "text",
  group: "Music Index page",
  label: "Filter: no genres message",
  default: "No genres match."
}, {
  key: "music.showartists",
  kind: "text",
  group: "Music Index page",
  label: "Filter: Show artists button",
  default: "Show artists"
}, {
  key: "player.pick",
  kind: "text",
  group: "Music player",
  label: "Track list heading",
  default: "Pick a track"
}, {
  key: "404.title",
  kind: "text",
  group: "404 page",
  label: "Browser tab title",
  default: "Page not found | The Furrest"
}, {
  key: "404.heading",
  kind: "text",
  group: "404 page",
  label: "Heading",
  default: "Page not found"
}, {
  key: "404.text",
  kind: "text",
  group: "404 page",
  label: "Message",
  default: "That page doesn’t exist, or it may have moved. Check the address and try again.",
  long: true
}, {
  key: "404.back",
  kind: "text",
  group: "404 page",
  label: "Button",
  default: "Back to home"
} ];
