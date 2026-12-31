// Tagging artists of the index in a post: "@Artist Name". feed.js calls window.__artistTags.
// The server finds the names in the text the same way, see src/artist-tags.js.
(function () {
  var A = window.__account;
  if (!A) return;

  var el = A.el;
  var MOST = 5; // in one post
  var SHOWN = 4; // in the list

  // without accents, for searching
  function bare(text) {
    return text
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  // finds addresses, @names, and in match[1] the names given here, the longest first
  function finder(names) {
    var list = names
      .slice()
      .sort(function (a, b) {
        return b.length - a.length;
      })
      .map(function (name) {
        return name.replace(/[\\^$.*+?()[\]{}|\/]/g, "\\$&");
      });
    return new RegExp(
      'https?://[^\\s<>"]+|@(' +
        list.join("|") +
        ")(?![\\p{L}\\p{M}\\p{N}_])|@[a-z0-9_]{3,20}\\b|#[\\p{L}\\p{M}\\p{N}_]+",
      "giu"
    );
  }

  // the link in a text; "artists" is { "<as written>": "<name>" }
  function link(word, artists) {
    var now = word.toLowerCase();
    var as = Object.keys(artists).filter(function (name) {
      return name.toLowerCase() === now;
    })[0];
    return as === undefined ? null : A.artistLink("fd-artist", artists[as]);
  }

  // which of the picked names are still in the text
  function used(text, picked) {
    if (!picked.length) return [];
    var clean = {};
    picked.forEach(function (name) {
      clean[name.normalize("NFC").toLowerCase()] = name;
    });
    var find = finder(Object.keys(clean));
    var found = [];
    var match;
    text = text.normalize("NFC");
    while ((match = find.exec(text))) {
      var name = match[1] && clean[match[1].toLowerCase()];
      if (!name || /[\w@.\/]/.test(text[match.index - 1] || "")) continue;
      if (found.indexOf(name) < 0) found.push(name);
    }
    return found;
  }

  // artists a name that is being typed could be; one that goes on after a space has to start so
  function search(typed, most) {
    var want = bare(typed);
    if (!want.trim()) return [];
    var spaced = /\s/.test(want);
    return (window.FM_ARTISTS || [])
      .map(function (artist) {
        return { name: artist[0], at: bare(artist[0]).indexOf(want) };
      })
      .filter(function (hit) {
        return spaced ? hit.at === 0 : hit.at > -1;
      })
      .sort(function (a, b) {
        return a.at - b.at || a.name.length - b.name.length;
      })
      .slice(0, most || SHOWN)
      .map(function (hit) {
        return hit.name;
      });
  }

  function row(name) {
    var node = el("div", "fd-who fd-whoart");
    node.setAttribute("role", "option");
    node.appendChild(A.picture("fd-pic", "", A.cover(name)));
    node.appendChild(el("strong", "", name));
    node.appendChild(el("span", "fd-kind", "Artist"));
    return node;
  }

  function load(then) {
    if (window.FM_ARTISTS || !window.__loadArtists) return then();
    window.__loadArtists(then, true);
  }

  window.__artistTags = {
    MOST: MOST,
    finder: finder,
    link: link,
    load: load,
    row: row,
    search: search,
    used: used,
  };
})();
