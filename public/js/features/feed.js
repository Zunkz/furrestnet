// The Feed (the first page) and its posts (/profile/<name>/status/<number>): short posts, likes, replies, reposts. See src/feed.js.
// Uses the parts account.js shares in window.__account.
(function () {
  var root = document.getElementById("feed");
  var A = window.__account;
  if (!root || !A) return;

  var el = A.el;
  var api = A.api;
  var LETTERS = 700;
  var FOLD = 400; // more than this is behind "Show more" in a list
  var home = document.getElementById("fdHome");
  var single = document.getElementById("fdPost");
  var notes = document.getElementById("fdNotes");
  var kept = document.getElementById("fdSaved");
  var found = document.getElementById("fdSearch"); // feed-search.js
  var N = window.__feedNav;
  var AT = window.__artistTags;
  var EM = window.__emoji;
  var P = window.__feedPoll;
  var G = window.__gifs;
  var S = window.__sounds;
  var V = window.__videos;
  var T = window.__mediaTags;
  var me = null; // { name, display, icon } once the server said so

  // the number of the post that is open
  function postNum() {
    var match = /\/profile\/(?:[\w-]+\/)?status\/([1-9]\d{7,11})\/?$/.exec(location.pathname);
    return match ? match[1] : "";
  }

  // the page with who shared a post: { num, list, path }
  function shares() {
    var match = /^(.*\/profile\/(?:[\w-]+\/)?status\/([1-9]\d{7,11}))\/(quotes|reposts)\/?$/.exec(
      location.pathname
    );
    return match && { path: match[1], num: match[2], list: match[3] };
  }

  // the page with someone's followers, or who they follow: { name, list }
  function crowd() {
    var match = /\/profile\/([\w-]+)\/(followers|following)\/?$/.exec(location.pathname);
    return match && { name: match[1], list: match[2] };
  }

  function pathOf(name, num) {
    return "/profile/" + name + "/status/" + num;
  }

  function onNotes() {
    return /\/notifications\/?$/.test(location.pathname);
  }

  function onSaved() {
    return /\/bookmarks\/?$/.test(location.pathname);
  }

  function onReports() {
    return !!window.__reports && /\/reports\/?$/.test(location.pathname);
  }

  function onSearch() {
    return !!window.__search && /\/search\/?$/.test(location.pathname);
  }

  function onFeed() {
    return !!window.__route && window.__route() === "feed";
  }

  function visit(path) {
    var had = window.__dropLayers(); // or closing the phone menu goes back from here
    V.hold();
    history[had ? "replaceState" : "pushState"]({ fromHere: 1 }, "", path); // so the arrow can go back
    window.dispatchEvent(new Event("hashchange"));
  }

  // a plain click stays on the page, anything else is the browser's
  function plain(e) {
    return !e.defaultPrevented && !e.button && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
  }

  function lettersOf(text) {
    return Array.from(text).length;
  }

  /* ---- Pieces of a post ---- */

  function when(at) {
    var minutes = Math.floor((Date.now() - at) / 60000);
    if (minutes < 1) return "now";
    if (minutes < 60) return minutes + "m";
    if (minutes < 1440) return Math.floor(minutes / 60) + "h";
    if (minutes < 10080) return Math.floor(minutes / 1440) + "d";
    var date = new Date(at);
    var year = date.getFullYear() !== new Date().getFullYear();
    return date.toLocaleDateString("en", {
      month: "short",
      day: "numeric",
      year: year ? "numeric" : undefined,
    });
  }

  var WEB = /https?:\/\/[^\s<>"]+/i;

  // where an address in a text ends: not with the full stop or bracket after it
  function trimmed(address) {
    var end = address;
    var last;
    do {
      last = end;
      end = end.replace(
        /[.,;:!?'"\]\u2019\u201D\u2026\u00BB\u3001\u3002\u300D\u300F\u3011\uFF01\uFF09\uFF0C\uFF0E\uFF1A\uFF1B\uFF1F]+$/,
        ""
      );
      // a bracket that was opened in the address belongs to it
      if (/\)$/.test(end) && end.split(")").length > end.split("(").length) end = end.slice(0, -1);
    } while (end !== last);
    return end;
  }

  function firstLink(text) {
    var match = WEB.exec(window.__withHttps(text));
    return match ? trimmed(match[0]) : "";
  }

  // to another site in a new tab, to this one without loading the page again
  function leads(link, address) {
    link.href = address;
    var path = window.__ownPath(link);
    if (!path) {
      link.target = "_blank";
      link.rel = "noopener noreferrer nofollow ugc";
      return;
    }
    link.href = path;
    if (/^\/profile\/[\w-]+\/status\/\d+\/?$/.test(path))
      link.addEventListener("click", open(path));
    else if (!/^\/profile\/[\w-]+\/?$/.test(path))
      // account.js opens profiles
      link.addEventListener("click", function (e) {
        if (plain(e) && window.__inPlace(path)) e.preventDefault();
      });
  }

  // the text with its addresses, #words and @names as links; "tags" and "artists" say which there are
  function written(text, tags, artists) {
    text = window.__withHttps(text);
    var box = el("p", "fd-text");
    var find = /https?:\/\/[^\s<>"]+|@[a-z0-9_]{3,20}\b|#[\p{L}\p{M}\p{N}_]+/giu;
    var from = 0;
    var match;
    if (artists && Object.keys(artists).length) find = AT.finder(Object.keys(artists));
    while ((match = find.exec(text))) {
      var word = match[0];
      var link;
      if (word[0] === "@") {
        if (/[\w@.\/]/.test(text[match.index - 1] || "")) continue; // part of an address or mail
        var name = word.slice(1);
        var artist = match[1] && AT.link(name, artists);
        if (
          !artist &&
          tags &&
          !(name = Object.hasOwn(tags, name.toLowerCase()) && tags[name.toLowerCase()])
        )
          continue;
        link = artist || el("a");
        link.textContent = word;
        if (!artist) {
          link.href = "/profile/" + name;
          link.dataset.person = name;
        }
      } else if (word[0] === "#") {
        if (!/\p{L}/u.test(word) || /[\p{L}\p{M}\p{N}_&\/]/u.test(text[match.index - 1] || ""))
          continue;
        link = el("a", "fd-hash", word);
        link.href = "/search?q=" + encodeURIComponent(word);
        link.addEventListener("click", open(link.href));
      } else {
        word = trimmed(word);
        var short = word.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
        link = el("a", "", short.length > 38 ? short.slice(0, 37) + "\u2026" : short);
        leads(link, word);
      }
      box.appendChild(document.createTextNode(text.slice(from, match.index)));
      box.appendChild(link);
      from = match.index + word.length;
      find.lastIndex = from;
    }
    box.appendChild(document.createTextNode(text.slice(from)));
    return box;
  }

  // hides what comes after the first letters, never in the middle of a word or link
  function fold(box, post) {
    var room = FOLD;
    var rest = el("span");
    [].slice.call(box.childNodes).forEach(function (part) {
      var size = lettersOf(part.textContent);
      if (room > 0 && size <= room) room -= size;
      else {
        if (room > 0 && part.nodeType === 3) {
          var start = Array.from(part.data)
            .slice(0, room + 1)
            .join("");
          var at = start.search(/\s\S*$/);
          // one endless word is cut anyway
          part = part.splitText(at < 0 ? (part.previousSibling ? 0 : start.length) : at);
        }
        rest.appendChild(part);
        room = 0;
      }
    });
    var dots = el("span", "", "\u2026");
    var more = el("button", "fd-unfold", "Show more");
    rest.hidden = true;
    more.type = "button";
    more.addEventListener("click", function () {
      post.unfolded = true;
      dots.remove();
      more.remove();
      rest.hidden = false;
      rest.tabIndex = -1;
      rest.focus({ preventScroll: true });
      fit();
    });
    box.appendChild(rest);
    box.appendChild(dots);
    box.after(more);
  }

  function linkCard(link) {
    if (link.video) return V.box(link);
    if (link.song) return A.songBox(link.song);
    var card = el("a", "fd-link");
    leads(card, link.url);
    card.appendChild(el("small", "", link.site));
    if (link.title) card.appendChild(el("strong", "", link.title));
    if (link.text) card.appendChild(el("span", "", link.text));
    return card;
  }

  /* ---- Quotes ---- */

  // "still": in a writer it leads nowhere
  function quoteCard(quote, still) {
    if (quote.gone)
      return el("p", "fd-quote fd-gone", quote.hidden ? "Post hidden." : "This post was deleted.");
    var path = pathOf(quote.by.name, quote.num);
    var card = el(still ? "div" : "a", "fd-quote");
    var head = el("span", "fd-qhead");
    head.appendChild(A.picture("fd-pic", quote.by.icon, A.blank()));
    head.appendChild(A.check(el("strong", "", quote.by.display), quote.by));
    head.appendChild(el("span", "", "@" + quote.by.name));
    head.appendChild(el("span", "fd-qtime", when(quote.at)));
    card.appendChild(head);
    if (quote.pic) {
      var pic = card.appendChild(A.picture("fd-qpic", quote.pic));
      if (quote.moves) G.freeze(pic.querySelector("img"));
      card.classList.add("fd-haspic");
      pic.querySelector("img").alt = "";
    }
    if (quote.text) card.appendChild(el("span", "fd-qtext", quote.text));
    if (quote.has) card.appendChild(el("span", "fd-qhas", quote.has));
    if (!still) {
      card.href = path;
      card.addEventListener("click", open(path));
    }
    return card;
  }

  // what a post looks like in the frame of the one that quotes it
  function asQuote(post) {
    var has = post.song ? post.song.name + " \u00b7 " + post.song.artist : "";
    if (!has && post.artist) has = post.artist.name;
    if (!has && post.poll) has = "Poll";
    if (!has && post.sound) has = post.sound.name;
    if (!has && post.video) has = "Video";
    if (!has && post.warn) has = post.warn;
    return {
      num: post.num,
      at: post.at,
      by: post.by,
      text: post.text,
      has: has,
      pic: post.warn
        ? undefined
        : post.gif
          ? post.gif.still
          : (post.pics && post.pics[0] && post.pics[0].src) || (post.video && post.video.pic),
      moves: !post.gif && !!post.pics && !!post.pics[0] && post.pics[0].moves,
    };
  }

  // an address of a post on this site in a text, or ""
  function ownLink(text) {
    var find =
      /https?:\/\/([^\s\/]+)\/(?:profile\/(?:[\w-]+\/)?status|user\/status|feed)\/[0-9a-z]{8,13}\b(?!\/\w)\/?(?:[?#][^\s<>"]*)?/gi;
    var match;
    while ((match = find.exec(text)))
      if (/^(www\.)?furrest\.net$/i.test(match[1]) || match[1] === location.host)
        return trimmed(match[0]);
    return "";
  }

  // the same for the card of an artist
  function ownArtist(text) {
    var find =
      /https?:\/\/([^\s\/]+)\/(?:artist\/[^\s\/?#<>"]+\/?|music\/index\/?\?artist=[^\s&#<>"]+)/gi;
    var match;
    while ((match = find.exec(text)))
      if (/^(www\.)?furrest\.net$/i.test(match[1]) || match[1] === location.host)
        return trimmed(match[0]);
    return "";
  }

  function whoFrom(now) {
    return {
      name: now.name,
      display: now.display || now.name,
      icon: now.icon,
      ring: now.ring,
      may: now.may, // what can be posted, see limitsFor() in src/limits.js
    };
  }

  // a new post; from someone's profile it starts with them
  function fresh() {
    var at = /^\/profile\/([\w-]+)\/?$/.exec(location.pathname);
    var theirs = at && !document.documentElement.classList.contains("on-own");
    compose(theirs ? { text: "@" + at[1] + " ", given: true } : {});
  }

  document.addEventListener("keydown", function (e) {
    if (e.key.toLowerCase() !== "n" || e.repeat || e.defaultPrevented) return;
    if (e.ctrlKey || e.metaKey || e.altKey || !A.hinted()) return;
    if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]")) return;
    if (!onFeed() && !document.documentElement.classList.contains("on-profile")) return;
    // something is open, or being changed
    if (window.__hasLayers() || document.querySelector("dialog[open], .usr-editing")) return;
    e.preventDefault();
    fresh();
  });

  // the window to write in, from anywhere on the site
  function compose(opts) {
    opts = opts || {};
    if (!A.hinted()) return A.show();
    if (!me)
      return api("account/me").then(function (now) {
        if (now.out || !now.name) return A.show();
        me = whoFrom(now);
        compose(opts);
      });
    var box = A.dialog(opts.to ? "Reply" : opts.quote ? "Quote post" : "New post");
    box.classList.add("fd-compose");
    var form = (opts.to ? writer.bind(null, opts.to) : threads)(
      function (post) {
        if (opts.to) {
          if (post && talk && talk.about(opts.to)) talk.add(post);
          else if (post) recount(opts.to.id, 1);
          if (box.isConnected) A.close();
          return;
        }
        // closed while it was sent
        if (!box.isConnected) {
          if (post && feed) feed.add(post);
          return;
        }
        // closing goes one step back in the history first
        window.addEventListener(
          "popstate",
          function () {
            if (post && onFeed() && !postNum() && feed && !home.hidden) feed.add(post);
            else if (post) visit(pathOf(post.by.name, post.num));
          },
          { once: true }
        );
        A.close();
      },
      {
        quote: opts.quote,
        text: opts.text,
        given: opts.given,
        artists: opts.artists,
        gif: opts.gif,
        more: opts.more,
        after: opts.after,
        // a click beside it doesn't throw away what is written, only the x does
        full: function (on) {
          if (on) box.dataset.keep = "1";
          else delete box.dataset.keep;
        },
      }
    );
    (opts.to ? form : form.firstChild).classList.add("fd-open");
    if (opts.to) box.appendChild(answered(opts.to));
    box.appendChild(form);
    var text = form.querySelector("textarea");
    text.focus();
    text.setSelectionRange(text.value.length, text.value.length);
  }

  // an own post, its words once more in the box
  function change(post) {
    if (!me)
      return api("account/me").then(function (now) {
        if (now.out || !now.name) return A.show();
        me = whoFrom(now);
        change(post);
      });
    var box = A.dialog("Edit post");
    box.classList.add("fd-compose");
    var form = writer(
      null,
      function (now) {
        tell(post.id, function (one) {
          ["text", "tags", "artists", "link", "warn", "edited"].forEach(function (key) {
            one.post[key] = now[key];
          });
          one.again();
        });
        if (box.isConnected) A.close();
        fit();
      },
      {
        edit: post,
        text: post.text,
        given: true,
        artists: Object.keys(post.artists || {}).map(function (name) {
          return post.artists[name];
        }),
        full: function (on) {
          if (on) box.dataset.keep = "1";
          else delete box.dataset.keep;
        },
      }
    );
    form.classList.add("fd-open");
    box.appendChild(form);
    var text = form.querySelector("textarea");
    text.focus();
    text.setSelectionRange(text.value.length, text.value.length);
  }

  // the post that is answered, above what is written
  function answered(post) {
    var is = asQuote(post);
    var node = el("div", "fd-upon");
    var words = el("div", "fd-uponin");
    var head = el("span", "fd-uponwho");
    head.appendChild(A.check(el("strong", "", post.by.display), post.by));
    head.appendChild(el("span", "", "@" + post.by.name));
    words.appendChild(head);
    if (is.text) words.appendChild(el("p", "fd-upontext", is.text));
    if (is.has) words.appendChild(el("span", "fd-qhas", is.has));
    node.appendChild(face(post.by));
    node.appendChild(words);
    if (is.pic) {
      var pic = node.appendChild(A.picture("fd-qpic", is.pic));
      if (is.moves) G.freeze(pic.querySelector("img"));
    }
    return node;
  }

  function phone() {
    return !!window.matchMedia && matchMedia(window.FURREST_MOBILE_MQ).matches;
  }

  // on phones: always at the bottom of an open post, and opens the window to write in
  var ask = el("button", "fd-ask");
  ask.type = "button";
  ask.hidden = true;
  root.appendChild(ask);
  function askFor(post) {
    ask.hidden = !post || !me;
    if (ask.hidden) return;
    ask.innerHTML = "";
    var line = ask.appendChild(el("span", "fd-askin"));
    line.appendChild(A.picture("fd-pic", me.icon, A.blank()));
    line.appendChild(el("span", "", "Write your reply"));
    ask.onclick = function () {
      compose({ to: post });
    };
  }

  // written when the login had run out; it comes back after logging in
  var lost = null;

  // Repost or Quote post
  var menu = null;

  function closeMenu(focus) {
    if (!menu) return;
    var old = menu;
    menu = null;
    old.node.remove();
    old.btn.setAttribute("aria-expanded", "false");
    if (focus) old.btn.focus();
  }

  function repostMenu(btn, post) {
    var was = menu && menu.btn === btn;
    closeMenu();
    if (was) return;
    var node = el("div", "mx-menu fd-menu");
    node.setAttribute("role", "menu");
    [
      [
        post.reposted ? "Undo repost" : "Repost",
        function () {
          toggle(post, "reposted", "reposts", "repost");
        },
      ],
      [
        "Quote post",
        function () {
          compose({ quote: asQuote(post) });
        },
      ],
    ].forEach(function (item) {
      var link = el("a", "", item[0]);
      link.href = "#";
      link.setAttribute("role", "menuitem");
      link.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
        item[1]();
      });
      node.appendChild(link);
    });
    btn.setAttribute("aria-expanded", "true");
    btn.parentNode.appendChild(node);
    menu = { btn: btn, node: node };
    window.__block.turn(node);
    if (btn.matches(":focus-visible")) node.firstChild.focus();
  }

  document.addEventListener("click", function (e) {
    if (menu && !menu.btn.contains(e.target)) closeMenu();
  });
  document.addEventListener("keydown", function (e) {
    if (!menu) return;
    if (e.key === "Escape") closeMenu(true);
    var step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    var links = [].slice.call(menu.node.children);
    var at = links.indexOf(document.activeElement);
    links[(at + step + links.length) % links.length].focus();
  });

  function eventCard(num) {
    var box = el("div", "usr-events fd-event");
    if (window.__numberedEvents)
      window.__numberedEvents([num]).then(
        function (rows) {
          if (rows[0]) rows[0].row(box);
          else box.remove();
        },
        function () {
          box.remove();
        }
      );
    return box;
  }

  function face(person) {
    var link = A.ring(el("a", "fd-face"), person);
    link.href = "/profile/" + person.name;
    link.dataset.person = person.name;
    link.setAttribute("aria-hidden", "true");
    link.tabIndex = -1;
    link.appendChild(A.picture("fd-pic", person.icon, A.blank()));
    return link;
  }

  // grey rows while posts are on their way
  function waiting(rows) {
    var box = el("div", "fd-list fd-wait");
    box.setAttribute("aria-hidden", "true");
    for (var i = 0; i < rows; i++) {
      var row = el("div", "fd-post");
      row.appendChild(el("span", "fd-face"));
      var lines = el("div", "fd-main");
      for (var n = 0; n < 3; n++) lines.appendChild(el("i"));
      row.appendChild(lines);
      box.appendChild(row);
    }
    return box;
  }

  // by number, so a post that was on the page opens without waiting
  var known = {};

  // every place a post is drawn in, to keep the counts the same everywhere
  var drawn = {};

  function tell(id, change) {
    (drawn[id] = (drawn[id] || []).filter(function (one) {
      return one.node.isConnected || home.contains(one.node);
    })).forEach(function (one) {
      change(one);
    });
  }

  function recount(id, by) {
    var counted = []; // an opened post and its card in the Feed can be the same one
    tell(id, function (one) {
      if (counted.indexOf(one.post) < 0) {
        counted.push(one.post);
        one.post.replies = Math.max(0, one.post.replies + by);
      }
      one.paint();
    });
  }

  function act(name, count, label, run) {
    var btn = el("button", "fd-act");
    btn.type = "button";
    btn.appendChild(A.icon(name));
    btn.appendChild(el("span", "fd-count", count || ""));
    btn.title = label;
    btn.setAttribute("aria-label", label + (count ? ", " + count : ""));
    btn.addEventListener("click", run);
    return btn;
  }

  function say(node, text) {
    var old = node.querySelector(":scope > .fd-say");
    if (old) old.remove();
    if (!text) return;
    var line = el("p", "fd-say", text);
    line.setAttribute("role", "alert");
    node.appendChild(line);
  }

  // true for someone who isn't logged in; they get the login window
  function stranger() {
    if (A.hinted() && me) return false;
    if (A.offered) A.show();
    return true;
  }

  // like, repost and bookmark (without a "counter"): shown at once, put back when it didn't work.
  // One request at a time, or a quick second press could arrive before the first
  var sending = {};

  function toggle(post, key, counter, path) {
    if (stranger()) return;
    var name = path + post.id;
    var on = !post[key];
    var before = post[counter];
    function set(value, count) {
      tell(post.id, function (one) {
        one.post[key] = value;
        if (counter) one.post[counter] = count;
        one.paint();
      });
    }
    set(on, before + (on ? 1 : -1));
    if (sending[name]) return void (sending[name].want = on);
    // "on" and "count" are what the server has
    var job = (sending[name] = { want: on, on: !on, count: before });
    function done() {
      delete sending[name];
      set(job.on, job.count);
    }
    function send() {
      var asked = job.want;
      api("feed/" + path, { id: post.id, on: asked }).then(
        function (now) {
          job.on = now.on;
          job.count = now.count;
          if (job.want !== asked) send();
          else done();
        },
        function (err) {
          done();
          tell(post.id, function (one) {
            say(one.main, err.message);
          });
        }
      );
    }
    send();
  }

  /* ---- Pictures ---- */

  var PICS = 10; // in one post
  var PIC_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

  function picGrid(pics) {
    if (!pics[1] && pics[0].moves) return G.box(pics[0]);
    var row = pics.length > 4; // side by side, as far as it goes
    var box = el("div", "fd-pics " + (row ? "fd-row" : "fd-pics" + pics.length));
    pics.forEach(function (pic, at) {
      var btn = el("button", "fd-shot");
      var img = new Image();
      btn.type = "button";
      btn.setAttribute("aria-label", "Picture" + (pics[1] ? " " + (at + 1) : ""));
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.width = pic.w;
      img.height = pic.h;
      img.src = pic.src;
      if (!pics[1]) {
        // its own shape, but no endless strips
        var shape = Math.min(4, Math.max(0.5, pic.w / pic.h));
        btn.style.aspectRatio = shape;
        btn.style.width =
          "min(100%, " + Math.round(Math.min(520 * shape, Math.max(pic.w, 200))) + "px)";
      }
      if (row) btn.style.setProperty("--shape", Math.min(1.6, Math.max(0.6, pic.w / pic.h)));
      btn.appendChild(img);
      if (pic.moves) G.mark(btn, img);
      btn.addEventListener("click", function () {
        lookAt(pics, at);
      });
      box.appendChild(btn);
    });
    return row ? strip(box) : box;
  }

  // more pictures than fit: they slide, with arrows for a mouse
  function strip(row) {
    var box = el("div", "fd-strip");
    function arrow(cls, label, step) {
      var btn = A.button("", false, function () {
        // each one in the middle, the first and last at their end
        var end = row.scrollWidth - row.clientWidth;
        var stops = [].map.call(row.children, function (shot, at) {
          var middle = shot.offsetLeft - row.offsetLeft - (row.clientWidth - shot.offsetWidth) / 2;
          return at === row.children.length - 1 ? end : at ? Math.min(end, Math.max(0, middle)) : 0;
        });
        var next = stops.filter(function (stop) {
          return step > 0 ? stop > row.scrollLeft + 4 : stop < row.scrollLeft - 4;
        });
        next = next.length ? next[step > 0 ? 0 : next.length - 1] : step > 0 ? end : 0;
        var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
        row.scrollTo({
          left: next,
          behavior: calm ? "auto" : "smooth",
        });
      });
      btn.className += " " + cls;
      btn.setAttribute("aria-label", label);
      btn.appendChild(el("span", "arw" + (step < 0 ? " arw-l" : "")));
      return btn;
    }
    var back = arrow("fd-prev", "Previous pictures", -1);
    var on = arrow("fd-next", "More pictures", 1);
    function ends() {
      back.hidden = row.scrollLeft < 4;
      on.hidden = row.scrollLeft + row.clientWidth > row.scrollWidth - 24; // its padding too
    }
    back.hidden = true;
    row.addEventListener("scroll", ends, { passive: true });
    box.appendChild(row);
    box.appendChild(back);
    box.appendChild(on);
    return box;
  }

  // Zooming in the large view: a click or a double tap, the wheel, two fingers, or + and -.
  // Dragging moves a picture that is zoomed in.
  function zoomer(box, img) {
    var MOST = 6;
    var size = 1;
    var x = 0; // how far its middle is from where it was
    var y = 0;
    var fingers = {};
    var dragged = false;
    var tapped = 0;

    function paint(slow) {
      var spare = function (length, room) {
        return Math.max(0, (length * size - room) / 2);
      };
      var wide = spare(img.offsetWidth, box.clientWidth);
      var high = spare(img.offsetHeight, box.clientHeight);
      x = Math.min(wide, Math.max(-wide, x));
      y = Math.min(high, Math.max(-high, y));
      img.classList.toggle("fd-slow", !!slow);
      img.style.transform =
        size === 1 ? "" : "translate(" + x + "px," + y + "px) scale(" + size + ")";
      box.classList.toggle("fd-zoomed", size > 1);
    }
    // what is at this place stays there
    function to(next, left, top, slow) {
      var spot = img.getBoundingClientRect();
      var fromX = left - (spot.left + spot.width / 2);
      var fromY = top - (spot.top + spot.height / 2);
      next = Math.min(MOST, Math.max(1, next));
      x -= fromX * (next / size - 1);
      y -= fromY * (next / size - 1);
      size = next;
      if (size === 1) x = y = 0;
      paint(slow);
    }
    function all() {
      return Object.keys(fingers).map(function (id) {
        return fingers[id];
      });
    }
    // the middle between the fingers, and how far apart they are
    function pinch() {
      var two = all();
      if (!two[1]) return { x: two[0].x, y: two[0].y, far: 0 };
      return {
        x: (two[0].x + two[1].x) / 2,
        y: (two[0].y + two[1].y) / 2,
        far: Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y),
      };
    }

    box.addEventListener("pointerdown", function (e) {
      var off = e.target === box; // beside the picture, a finger there only counts as one of two
      if (e.button || (!off && e.target !== img)) return;
      if (!all().length) dragged = false;
      if (off && e.pointerType !== "touch") return;
      fingers[e.pointerId] = { x: e.clientX, y: e.clientY, off: off };
      if (!off) img.setPointerCapture(e.pointerId);
    });
    box.addEventListener("pointermove", function (e) {
      var one = fingers[e.pointerId];
      if (!one || (one.off && !all()[1])) return;
      if (!dragged && !all()[1] && Math.hypot(e.clientX - one.x, e.clientY - one.y) < 5) return;
      dragged = true;
      var was = pinch();
      fingers[e.pointerId] = { x: e.clientX, y: e.clientY, off: one.off };
      var now = pinch();
      if (size > 1) {
        x += now.x - was.x;
        y += now.y - was.y;
      }
      if (was.far && now.far) to((size * now.far) / was.far, now.x, now.y);
      else paint();
    });
    ["pointerup", "pointercancel"].forEach(function (type) {
      box.addEventListener(type, function (e) {
        var one = fingers[e.pointerId];
        if (!one) return;
        delete fingers[e.pointerId];
        if (type === "pointercancel" || one.off || dragged || all().length) return;
        if (e.pointerType === "touch") {
          // one tap is not enough on a phone
          var again = Date.now() - tapped < 350;
          tapped = again ? 0 : Date.now();
          if (!again) return;
        }
        to(size > 1 ? 1 : 2.5, e.clientX, e.clientY, true);
      });
    });
    box.addEventListener(
      "wheel",
      function (e) {
        e.preventDefault();
        var step = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
        to(size * Math.exp(-Math.max(-200, Math.min(200, step)) / 400), e.clientX, e.clientY);
      },
      { passive: false }
    );
    return {
      by: function (much) {
        to(size * much, innerWidth / 2, innerHeight / 2, true);
      },
      // a drag that ended beside the picture
      moved: function () {
        var was = dragged;
        dragged = false;
        return was;
      },
      reset: function () {
        size = 1;
        x = y = 0;
        fingers = {};
        paint();
      },
    };
  }

  // the pictures of a post, one at a time and as big as they fit
  function lookAt(pics, at) {
    var box = el("dialog", "fd-view");
    var img = new Image();
    var gone = null;
    box.setAttribute("aria-label", "Picture");

    function close() {
      box.close();
      box.remove();
      if (gone) gone();
    }
    function go(step) {
      at = (at + step + pics.length) % pics.length;
      zoom.reset();
      img.width = pics[at].w;
      img.height = pics[at].h;
      img.src = pics[at].src;
    }
    function btn(cls, label, run) {
      var node = A.button("", false, run);
      node.className += " " + cls;
      node.setAttribute("aria-label", label);
      box.appendChild(node);
      return node;
    }

    img.alt = "";
    img.draggable = false;
    box.appendChild(img);
    var zoom = zoomer(box, img);
    if (pics[1]) {
      btn("fd-prev", "Previous", function () {
        go(-1);
      }).appendChild(el("span", "arw arw-l"));
      btn("fd-next", "Next", function () {
        go(1);
      }).appendChild(el("span", "arw"));
      box.addEventListener("keydown", function (e) {
        var step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!step) return;
        e.preventDefault();
        go(step);
      });
    }
    box.addEventListener("keydown", function (e) {
      var by = { "+": 1.5, "=": 1.5, "-": 1 / 1.5, 0: 0 }[e.key];
      if (by === undefined || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      if (by) zoom.by(by);
      else zoom.reset();
    });
    btn("fd-shut", "Close", close).textContent = "\u00d7";
    var since = Date.now();
    box.addEventListener("click", function (e) {
      if (e.target === box && Date.now() - since > 400 && !zoom.moved()) close(); // not by a double click
    });
    box.addEventListener("cancel", function (e) {
      e.preventDefault();
      close();
    });
    go(0);
    document.body.appendChild(box);
    box.showModal();
    if (window.__layer)
      gone = window.__layer(function () {
        gone = null;
        close();
      });
  }

  // as small as "max" bytes, and never more pixels than the server takes
  var MOST_SIDE = 4096;

  function squeeze(file, max) {
    return file.type === "image/gif" ? squeezeGif(file, max) : squeezePic(file, max);
  }

  function squeezePic(file, max) {
    return new Promise(function (done, failed) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      function over(run, what) {
        URL.revokeObjectURL(url);
        run(what);
      }
      img.onerror = function () {
        over(failed);
      };
      img.onload = function () {
        var scale = Math.min(1, MOST_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        var canvas = el("canvas");
        var clear = false; // has see-through parts
        function paint() {
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          var pen = canvas.getContext("2d");
          pen.imageSmoothingQuality = "high";
          pen.drawImage(img, 0, 0, canvas.width, canvas.height);
          return pen;
        }
        function seeThrough() {
          if (file.type === "image/jpeg") return false;
          var small = el("canvas");
          small.width = small.height = 64;
          var pen = small.getContext("2d");
          pen.drawImage(img, 0, 0, 64, 64);
          var all = pen.getImageData(0, 0, 64, 64).data;
          for (var i = 3; i < all.length; i += 4) if (all[i] < 250) return true;
          return false;
        }
        // It stays the kind of file it was. Only a PNG that is still too big becomes a JPEG, or a
        // WebP when parts of it are see-through. Safari can't make WebP and gives a PNG instead.
        var type = file.type;
        function attempt(quality) {
          canvas.toBlob(
            function (blob) {
              if (!blob) return over(failed);
              if (blob.size <= max)
                return over(done, new File([blob], file.name, { type: blob.type }));
              if (type === "image/png") {
                type = clear ? "image/webp" : "image/jpeg";
                return attempt(0.95);
              }
              if (quality > 0.75 && blob.type === type) return attempt(quality - 0.07);
              if (canvas.width < 200 && canvas.height < 200) return over(failed);
              scale *= Math.max(0.5, Math.min(0.85, Math.sqrt(max / blob.size)));
              paint();
              attempt(0.9);
            },
            type,
            quality
          );
        }
        try {
          clear = seeThrough();
          paint();
          attempt(0.95);
        } catch (_) {
          over(failed);
        }
      };
      img.src = url;
    });
  }

  // one that moves goes on moving (gif-crop.js)
  function squeezeGif(file, max) {
    return new Promise(function (done, failed) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onerror = failed;
      img.onload = function () {
        URL.revokeObjectURL(url);
        var from = document.querySelector('script[src*="features/feed.js"]').src;
        var worker = new Worker(from.replace("feed.js", "gif-crop.js"));
        worker.onerror = function () {
          worker.terminate();
          failed();
        };
        worker.onmessage = function (e) {
          worker.terminate();
          if (e.data.gif) done(new File([e.data.gif], file.name, { type: "image/gif" }));
          else if (e.data.still) squeezePic(file, max).then(done, failed);
          else failed();
        };
        worker.postMessage({
          file: file,
          x: 0,
          y: 0,
          w: img.naturalWidth,
          h: img.naturalHeight,
          out: Math.min(img.naturalWidth, 1000),
          max: max,
        });
      };
      img.src = url;
    });
  }

  // whether a WebP moves: those can't be made smaller here
  function movingWebp(file) {
    if (file.type !== "image/webp") return Promise.resolve(false);
    return file.slice(0, 64).arrayBuffer().then(function (buffer) {
      return String.fromCharCode.apply(null, new Uint8Array(buffer)).indexOf("ANIM") > -1;
    });
  }

  // The pictures of a post that is being written: { node, files(), add(files), clear() }.
  // "changed" runs with an error to show, or ""; "misfit" gives what is wrong with a file, or "".
  function picPicker(changed, misfit) {
    var box = el("div", "fd-picked");
    var list = [];

    // too big ones are made smaller first, the post waits for them
    function smaller(one, max) {
      var was = one.file;
      one.busy = true;
      one.node.classList.add("shine", "fd-busy");
      movingWebp(was)
        .then(function (moves) {
          if (moves) throw 0;
          return squeeze(was, max);
        })
        .then(
          function (file) {
            var at = list.indexOf(one);
            if (at < 0) return;
            one.file = file;
            one.busy = false;
            one.node.classList.remove("shine", "fd-busy");
            list.splice(at, 1); // not counted twice
            var wrong = misfit(file, "pics");
            list.splice(at, 0, one);
            if (wrong) take(one);
            changed(wrong);
          },
          function () {
            if (list.indexOf(one) < 0) return;
            one.busy = false;
            var wrong = was.size > max ? misfit(was, "pics") : "That picture can't be used.";
            take(one);
            changed(wrong);
          }
        );
    }

    function add(files) {
      var wrong = "";
      [].forEach.call(files, function (file) {
        var problem = "";
        if (PIC_TYPES.indexOf(file.type) < 0) problem = usable();
        else if (me.may.pics && list.length >= PICS) problem = PICS + " pictures at most.";
        else if (!me.may.pics || file.size <= me.may.pics.max) problem = misfit(file, "pics");
        if (problem) wrong = problem;
        else show(file);
      });
      changed(wrong);
    }

    function show(file) {
      var one = { file: file, node: el("div", "fd-thumb"), url: URL.createObjectURL(file) };
      var img = new Image();
      var drop = A.button("\u00d7", false, function () {
        take(one);
        changed("");
      });
      img.alt = "";
      img.src = one.url;
      drop.classList.add("usr-x", "usr-red");
      drop.setAttribute("aria-label", "Remove picture");
      one.node.appendChild(img);
      one.node.appendChild(drop);
      box.appendChild(one.node);
      list.push(one);
      var max = me.may.pics.max;
      if (file.size > max) smaller(one, max);
      // light enough, but with more pixels than the server takes
      else
        img.addEventListener("load", function () {
          var w = img.naturalWidth;
          var h = img.naturalHeight;
          var heavy = Math.max(w, h) > 2 * MOST_SIDE || w * h > MOST_SIDE * MOST_SIDE;
          if (heavy && file.type !== "image/gif") smaller(one, max);
        });
    }

    function take(one) {
      list.splice(list.indexOf(one), 1);
      one.node.remove();
      URL.revokeObjectURL(one.url);
    }

    return {
      node: box,
      add: add,
      files: function () {
        return list.map(function (one) {
          return one.file;
        });
      },
      busy: function () {
        return list.some(function (one) {
          return one.busy;
        });
      },
      clear: function () {
        while (list.length) take(list[0]);
      },
    };
  }

  // "Use a PNG, JPG, WebP, GIF or audio file."
  function usable() {
    var may = me.may;
    var kinds = (may.pics ? ["PNG", "JPG", "WebP", "GIF"] : [])
      .concat(may.audio ? "audio" : [])
      .concat(may.video ? "video" : []);
    var last = kinds.pop();
    if (!last) return "You can't post files.";
    var first = kinds[0] || last;
    var words = kinds.length ? kinds.join(", ") + " or " + last : last;
    return "Use " + (first === "audio" ? "an " : "a ") + words + " file.";
  }

  // picking, pasting and dropping pictures into a writer
  function isAudio(file) {
    return /^audio\//.test(file.type) || /\.(mp3|m4a|aac|ogg|opus|wav|flac)$/i.test(file.name);
  }

  function takesPics(box, text, picker) {
    var input = el("input");
    input.type = "file";
    input.accept = []
      .concat(me.may.pics ? PIC_TYPES : [])
      .concat(me.may.audio ? "audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac" : [])
      .concat(me.may.video ? "video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm" : [])
      .join(",");
    input.multiple = true;
    input.hidden = true;
    input.addEventListener("change", function () {
      picker.add(input.files);
      input.value = "";
    });
    box.appendChild(input);

    text.addEventListener("paste", function (e) {
      var data = e.clipboardData;
      // copied from a document there is a picture of the text as well
      if (!data || !data.files.length || data.getData("text/plain")) return;
      e.preventDefault();
      picker.add(data.files);
    });

    function drags(e) {
      return !!e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") > -1;
    }
    ["dragenter", "dragover"].forEach(function (type) {
      box.addEventListener(type, function (e) {
        if (!drags(e)) return;
        e.preventDefault();
        box.classList.add("fd-drop");
      });
    });
    box.addEventListener("dragleave", function (e) {
      if (!box.contains(e.relatedTarget)) box.classList.remove("fd-drop");
    });
    box.addEventListener("drop", function (e) {
      if (!drags(e)) return;
      e.preventDefault();
      box.classList.remove("fd-drop");
      box.classList.add("fd-open");
      picker.add(e.dataTransfer.files);
    });
    return function () {
      input.click();
    };
  }

  /* ---- Content warnings ---- */

  // what a warning covers
  function pictured(post) {
    return !!(post.pics || post.gif || post.video || (post.link && post.link.video));
  }

  // in place of the pictures; nothing of them is loaded before the click
  function curtain(post, open) {
    var btn = el("button", "fd-cw");
    var one = post.gif || (post.pics && post.pics[0]) || post.video || { w: 16, h: 9 };
    btn.type = "button";
    btn.style.aspectRatio = Math.min(2.4, Math.max(1.2, one.w / one.h));
    btn.appendChild(A.icon("warn"));
    btn.appendChild(el("strong", "", post.warn));
    btn.appendChild(el("span", "fd-cwshow", "Show"));
    btn.addEventListener("click", open);
    return btn;
  }

  // Delete, pin and warning, for who may
  function ownItems(post, card, failed, big) {
    var items = [];
    if (post.del)
      items.push([
        "Delete post",
        function () {
          if (!confirm("Delete this post?")) return;
          // gone from the page right away, and back if that didn't work
          function hide(on) {
            tell(post.id, function (one) {
              if (one.main === card.main && big) one.node.style.opacity = on ? 0.4 : "";
              else one.node.style.display = on ? "none" : "";
            });
          }
          hide(true);
          api("feed/delete", { id: post.id }).then(
            function () {
              tell(post.id, function (one) {
                one.node.remove();
              });
              delete known[post.num];
              if (feed) feed.forget(post.id);
              Object.keys(drawn).forEach(function (id) {
                drawn[id].forEach(function (one) {
                  if (!one.post.quote || one.post.quote.num !== post.num) return;
                  one.post.quote = { gone: true };
                  var frame = one.main.querySelector(":scope > .fd-quote");
                  if (frame) frame.replaceWith(quoteCard(one.post.quote));
                });
              });
              if (talk) talk.gone(post);
              else if (post.to) recount(post.to.id, -1);
              // what is open was under it
              if (big || card.node.classList.contains("fd-above")) visit("/");
            },
            function (err) {
              hide(false);
              failed(err);
            }
          );
        },
        "fd-red",
      ]);
    // what was voted on stays the same
    if (post.mine && !post.poll && !post.held)
      items.push([
        "Edit post",
        function () {
          change(post);
        },
      ]);
    if (post.mine && !post.to)
      items.push([
        post.pinned ? "Unpin from profile" : "Pin to profile",
        function () {
          api("feed/pin", { id: post.id, on: !post.pinned }).then(function (now) {
            Object.keys(drawn).forEach(function (id) {
              drawn[id].forEach(function (one) {
                if (one.post.mine) one.post.pinned = (now.on && id === post.id) || undefined;
              });
            });
            card.did();
            window.dispatchEvent(new Event("furrest-pin"));
          }, failed);
        },
      ]);
    // only the admin gets this one
    if (post.first !== undefined && !post.to)
      items.push([
        post.first ? "Unpin for everyone" : "Pin for everyone",
        function () {
          api("feed/top", { id: post.id, on: !post.first }).then(function (now) {
            Object.keys(drawn).forEach(function (id) {
              drawn[id].forEach(function (one) {
                if (one.post.first !== undefined) one.post.first = now.on && id === post.id;
              });
            });
            card.did();
          }, failed);
        },
      ]);
    if (post.del && pictured(post))
      items.push([
        post.warn ? "Remove content warning" : "Add content warning",
        function () {
          api("feed/warn", { id: post.id, on: !post.warn }).then(function (now) {
            tell(post.id, function (one) {
              one.post.warn = now.warn;
              one.post.open = false;
              one.media();
            });
          }, failed);
        },
      ]);
    return items;
  }

  var REASONS = ["Disrespect", "Spam", "Self promo", "Drama", "NSFW", "Other"]; // also in src/feed.js

  function reportPost(post) {
    if (!A.hinted()) return A.show("");
    var box = A.dialog("Report post");
    var form = el("form");
    var row = el("div", "usr-kinds rp-kinds");
    var text = el("input");
    var send = A.button("Report", true, function () {});
    var kind = "";
    row.setAttribute("role", "radiogroup");
    row.setAttribute("aria-label", "Reason");
    REASONS.forEach(function (name) {
      var label = el("label");
      var input = el("input");
      input.type = "radio";
      input.name = "reason";
      input.addEventListener("change", function () {
        kind = name;
        say(box, "");
        text.hidden = name !== "Other";
        if (!text.hidden) text.focus();
      });
      label.appendChild(input);
      label.appendChild(el("span", "", name));
      row.appendChild(label);
    });
    text.type = "text";
    text.maxLength = 200;
    text.autocomplete = "off";
    text.placeholder = "Reason";
    text.setAttribute("aria-label", "Reason");
    text.hidden = true;
    send.type = "submit";
    [row, text, send].forEach(function (node) {
      form.appendChild(node);
    });
    box.appendChild(form);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!kind) return say(box, "Pick a reason.");
      send.disabled = true;
      api("feed/report", { id: post.id, kind: kind, text: text.hidden ? "" : text.value }).then(
        function () {
          post.flagged = true;
          if (box.isConnected) A.close();
        },
        function (err) {
          send.disabled = false;
          say(box, err.message);
        }
      );
    });
  }

  // "big": the one a page is about. "under": what is said in reply to it isn't repeated.
  // Report, Mute and Block, or what can be done with an own post
  function dotsMenu(post, card, big) {
    function failed(err) {
      say(card.main, err.message);
    }
    function report() {
      reportPost(post);
    }
    var own = ownItems(post, card, failed, big);
    if (post.mine) return own;
    // Delete stays on top
    return own.splice(0, post.del ? 1 : 0).concat(
      [post.flagged ? ["Reported"] : ["Report", report]],
      window.__block.items(post.by, post.muted, failed),
      own
    );
  }

  function postCard(post, opts) {
    opts = opts || {};
    var path = pathOf(post.by.name, post.num);
    var card = el("article", "fd-post" + (opts.big ? " fd-big" : ""));
    known[post.num] = post;
    var main = el("div", "fd-main");
    if (post.again && !opts.big && !opts.above) {
      var again = el("a", "fd-again");
      again.href = "/profile/" + post.again.name;
      again.appendChild(A.icon("repost"));
      again.appendChild(el("span", "", post.again.display + " reposted"));
      card.appendChild(again);
    }
    if (post.top && (opts.profile || opts.first)) {
      var top = el("p", "fd-again");
      top.appendChild(A.icon("pin"));
      top.appendChild(el("span", "", "Pinned"));
      card.appendChild(top);
    }
    if (post.held || post.reported) {
      var held = el("p", "fd-again");
      var count = post.reported && post.reported + (post.reported === 1 ? " report" : " reports");
      held.appendChild(A.icon("flag"));
      held.appendChild(
        el("span", "", count ? count + (post.held ? " \u00b7 Hidden" : "") : "Hidden after reports")
      );
      card.appendChild(held);
    }
    card.appendChild(face(post.by));

    var head = el("div", "fd-head");
    var name = el("a", "fd-name");
    name.href = "/profile/" + post.by.name;
    name.dataset.person = post.by.name;
    name.appendChild(A.check(el("strong", "", post.by.display), post.by));
    name.appendChild(el("span", "", "@" + post.by.name));
    var time = el("a", "fd-time");
    var stamp = el("time", "", when(post.at));
    stamp.dateTime = new Date(post.at).toISOString();
    stamp.title = new Date(post.at).toLocaleString("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    });
    time.href = path;
    time.appendChild(stamp);
    if (post.edited) {
      var later = el("span", "fd-edited", "Edited");
      later.title = new Date(post.edited).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      });
      time.appendChild(later);
    }
    head.appendChild(name);
    if (opts.big) card.appendChild(head);
    else {
      head.appendChild(time);
      main.appendChild(head);
    }

    if (post.to && (opts.talk || opts.under !== post.to.id)) {
      var to = el("a", "fd-to", "Replying to @" + post.to.name);
      to.href = pathOf(post.to.name, post.to.num);
      main.appendChild(to);
    }
    // the player says it already, so its address is left out
    var words = post.text;
    if (post.link && (post.link.song || post.link.video)) {
      words = window.__withHttps(words);
      var address = firstLink(words);
      try {
        if (new URL(address).href === post.link.url) words = words.replace(address, "").trim();
      } catch (_) {}
    }
    if (words) {
      var said = main.appendChild(written(words, post.tags, post.artists));
      if (!opts.big && !post.unfolded && lettersOf(words) > FOLD) fold(said, post);
    }
    var media = el("div", "fd-media");
    media.dataset.of = post.id;
    function drawMedia() {
      media.innerHTML = "";
      if (post.warn && !post.open)
        return media.appendChild(
          curtain(post, function () {
            post.open = true;
            drawMedia();
            var first = media.querySelector("button");
            if (first) first.focus({ preventScroll: true });
          })
        );
      if (post.pics) media.appendChild(picGrid(post.pics));
      if (post.gif) media.appendChild(G.box(post.gif));
      if (post.video) media.appendChild(V.own(post.video));
      if (post.link && post.link.video) media.appendChild(linkCard(post.link));
    }
    if (pictured(post)) {
      drawMedia();
      main.appendChild(media);
    }
    if (post.people) main.appendChild(T.line(post.people));
    if (post.sound) main.appendChild(S.box(post.sound));
    if (post.poll) {
      var poll = P.box(post, { stranger: stranger, tell: tell });
      main.appendChild(poll.node);
    }
    if (post.song) main.appendChild(A.songBox(post.song));
    else if (post.artist) main.appendChild(A.artistCard(post.artist));
    if (post.event) main.appendChild(eventCard(post.event));
    if (post.link && !post.link.video) main.appendChild(linkCard(post.link));
    if (post.quote) main.appendChild(quoteCard(post.quote));

    var stats = el("p", "fd-stats");
    if (opts.big) {
      stamp.textContent = stamp.title;
      main.appendChild(time);
      main.appendChild(stats);
    }

    // "list": the page that shows them
    function stat(count, word, list) {
      if (!count) return;
      var one = el(list ? "a" : "span");
      one.appendChild(el("strong", "", count));
      one.appendChild(document.createTextNode(" " + word + (count === 1 ? "" : "s")));
      if (list) {
        one.href = path + "/" + list;
        one.addEventListener("click", open(path + "/" + list));
      }
      stats.appendChild(one);
      stats.appendChild(document.createTextNode(" "));
    }

    var row = el("div", "fd-acts");
    var self = { node: card, main: main, post: post, poll: poll, media: drawMedia };
    self.paint = function () {
      // the buttons are made anew, the keyboard stays on the same one
      var place = [].indexOf.call(row.querySelectorAll(".fd-act"), document.activeElement);
      row.innerHTML = "";
      stats.innerHTML = "";
      stat(post.reposts, "repost", "reposts");
      stat(post.quotes, "quote", "quotes");
      stat(post.likes, "like");
      row.appendChild(
        act("reply", post.replies, "Reply", function () {
          if (stranger()) return;
          // where the box to write in isn't on the page, in a window
          if (phone() || !(opts.big || opts.talk)) return compose({ to: post });
          if (opts.big) return single.querySelector(".fd-new textarea").focus();
          opts.talk.write(post);
        })
      );
      var again = act("repost", post.reposts, "Repost", function () {
        if (!stranger()) repostMenu(again, post);
      });
      again.setAttribute("aria-pressed", String(post.reposted));
      again.setAttribute("aria-haspopup", "menu");
      again.setAttribute("aria-expanded", "false");
      var around = el("span", "fd-around");
      around.appendChild(again);
      row.appendChild(around);
      var like = act("like", post.likes, post.liked ? "Unlike" : "Like", function () {
        toggle(post, "liked", "likes", "like");
      });
      like.classList.add("fd-like");
      like.setAttribute("aria-pressed", String(post.liked));
      row.appendChild(like);
      var save = act("save", 0, post.saved ? "Remove bookmark" : "Bookmark", function () {
        toggle(post, "saved", "", "save");
      });
      save.classList.add("fd-save");
      save.setAttribute("aria-pressed", String(!!post.saved));
      row.appendChild(save);
      var copy = act("link", 0, "Copy link", function () {
        navigator.clipboard.writeText(location.origin + path).then(
          function () {
            copy.replaceChild(A.icon("ok"), copy.firstChild);
            copy.title = "Copied";
            setTimeout(self.paint, 1600);
          },
          function () {}
        );
      });
      row.appendChild(copy);
      var same = row.querySelectorAll(".fd-act")[place];
      if (same) same.focus({ preventScroll: true });
    };
    var dots = act("dots", 0, "More", function () {});
    self.did = function () {
      dots.replaceChild(A.icon("ok"), dots.firstChild);
      setTimeout(function () {
        dots.replaceChild(A.icon("dots"), dots.firstChild);
      }, 1600);
    };
    var corner = el("span", "fd-corner");
    var follow = A.button("", false, function () {
      if (stranger()) return;
      follow.disabled = true;
      api("feed/follow", { name: post.by.name, on: !post.followed })
        .then(
          function (now) {
            window.dispatchEvent(
              new CustomEvent("furrest-follow", { detail: { name: post.by.name, on: now.on } })
            );
          },
          function (err) {
            say(main, err.message);
          }
        )
        .then(function () {
          follow.disabled = false;
        });
    });
    follow.classList.add("fd-follow");
    self.follow = function () {
      follow.textContent = post.followed ? "Unfollow" : "Follow";
      follow.setAttribute("aria-label", follow.textContent + " @" + post.by.name);
    };
    self.follow();
    // only on the post a page is about
    if (!post.mine && opts.big) corner.appendChild(follow);
    corner.appendChild(
      window.__block.around(dots, function () {
        return stranger() ? null : dotsMenu(post, self, opts.big);
      })
    );
    head.appendChild(corner);
    self.paint();
    main.appendChild(row);
    card.appendChild(main);

    // anywhere else on it opens the post
    if (!opts.big)
      card.addEventListener("click", function (e) {
        if (e.target.closest("a, button, iframe, input, textarea")) return;
        if (String(window.getSelection())) return;
        visit(path);
      });
    time.addEventListener("click", open(path));
    if (to) to.addEventListener("click", open(pathOf(post.to.name, post.to.num)));
    // after it was edited: the same card with everything in it made again
    self.again = function () {
      var now = postCard(post, opts);
      var next = drawn[post.id].pop();
      card.replaceChildren.apply(card, [].slice.call(now.childNodes));
      next.node = card;
      ["main", "poll", "media", "paint", "follow", "did"].forEach(function (key) {
        self[key] = next[key];
      });
    };
    (drawn[post.id] = drawn[post.id] || []).push(self);
    return card;
  }

  function open(path) {
    return function (e) {
      if (!plain(e)) return;
      e.preventDefault();
      if (path !== location.pathname) visit(path); // or Back would lead here again
    };
  }

  /* ---- Writing ---- */

  // the box to write in; "to" is the post it answers, "done" gets what was posted
  function writer(to, done, start) {
    var old = start && start.edit; // the post whose words are changed, nothing else of it
    var chain = start && start.chain; // it is one of the posts in a thread, see threads()
    var self = { stuck: true };
    var box = el("form", "fd-new" + (to ? " fd-reply" : ""));
    var main = el("div", "fd-main");
    var text = el("textarea");
    var extra = el("div", "fd-extra");
    var bar = el("div", "fd-bar");
    var left = el("span", "fd-left");
    var send = A.button(to ? "Reply" : "Post", true, function () {});
    var added = null; // { artist, song? } or { event }
    var file = null; // an audio file
    var fileSpot = el("div", "fd-extra");
    var link = ""; // the address the preview below is for
    var quote = null; // the post in its frame, with a way to take it off
    var quoted = el("div", "fd-extra");
    var refused = {};
    var timer = 0;
    var pending = el("div", "fd-pending shine");
    var busy = false;
    var pics = picPicker(function (wrong) {
      say(main, wrong);
      room();
    }, misfit);
    var film = null; // the video, see V.ready
    var filming = null; // the file that is being looked at
    var shrinking = null; // the work on it, see V.ready
    var filmSpot = el("div", "fd-extra");
    var picker = {
      add: function (files) {
        var wrong = "";
        var rest = [].filter.call(files, function (one) {
          if (me.may.video && !/^audio/.test(one.type) && V.is(one)) putFilm(one);
          else if (isAudio(one)) {
            wrong = misfit(one, "audio") || wrong;
            putFile(one);
          } else return true;
        });
        if (rest.length) pics.add(rest);
        if (wrong) say(main, wrong); // the files that came with it took it away
      },
    };
    var pickPics = takesPics(box, text, picker);
    var gif = null;
    var gifSpot = el("div", "fd-extra");
    var gifPanel = me.may.gifs && G.panel(putGif, say);
    var video = false; // the preview below is one
    var warned = el("div", "fd-warn");
    var warnBtn = A.button("Content warning", false, function () {
      warnOn(warnText.hidden);
      if (!warnText.hidden) warnText.focus();
    });
    var warnText = el("input");
    var inIt = T.picker(); // who is in the pictures or video

    function warnOn(on) {
      warnText.hidden = !on;
      warnBtn.setAttribute("aria-pressed", String(on));
      warnBtn.classList.toggle("fd-on", on);
      if (!on) warnText.value = "";
    }
    // what is wrong with a picture or an audio file, or ""
    function misfit(one, type) {
      var limit = me.may[type];
      var name = type === "pics" ? "Pictures" : "Audio";
      if (!limit) return "You can't post " + name.toLowerCase() + ".";
      if (one.size > limit.max) return name + " can be " + V.size(limit.max) + " at most.";
      var whole = pics.files().concat(type === "pics" && file ? file : [], one);
      var bytes = whole.reduce(function (sum, each) {
        return sum + each.size;
      }, 0);
      return bytes > me.may.all
        ? "All files together can be " + V.size(me.may.all) + " at most."
        : "";
    }
    function covers() {
      return !!(pics.files().length || gif || film || (link && video));
    }
    warnBtn.insertBefore(A.icon("warn"), warnBtn.firstChild);
    warnText.type = "text";
    warnText.maxLength = 60;
    warnText.autocomplete = "off";
    warnText.placeholder = "What\u2019s in it?";
    warnText.setAttribute("aria-label", "What the warning says");
    warnText.addEventListener("keydown", function (e) {
      if (e.key === "Enter") e.preventDefault();
    });
    warned.appendChild(inIt.btn);
    warned.appendChild(warnBtn);
    warned.appendChild(warnText);
    warned.hidden = true;
    warnOn(false);

    pending.hidden = true;
    pending.setAttribute("role", "status");
    pending.setAttribute("aria-label", "Loading preview");
    text.rows = 1;
    text.placeholder = to ? "Write your reply" : "What are you listening to?";
    text.setAttribute("aria-label", to ? "Reply" : "Post");
    send.type = "submit";

    // an answer is written with the whole box on the screen, clear of the menu there on phones
    function inView() {
      var at = box.getBoundingClientRect();
      var nav = root.querySelector(".fn").getBoundingClientRect();
      var end = nav.width > window.innerWidth - 40 ? nav.height : 0;
      var by = Math.min(at.bottom + end + 16 - window.innerHeight, at.top - 16);
      if (by > 0) window.scrollBy({ top: by, behavior: window.__lowfx() ? "instant" : "smooth" });
    }

    function room() {
      var rest = LETTERS - lettersOf(text.value.trim());
      left.textContent = rest;
      left.classList.toggle("fd-over", rest < 0);
      left.hidden = rest > 60;
      self.stuck =
        busy ||
        !!loading ||
        !!filming ||
        pics.busy() ||
        rest < 0 ||
        (!text.value.trim() &&
          !added &&
          !quote &&
          !gif &&
          !file &&
          !film &&
          !pics.files().length &&
          !(old && (pictured(old) || old.sound || old.quote || old.song || old.artist || old.event)));
      if (old && text.value.trim() === old.text) self.stuck = true;
      if (added && added.poll && (!text.value.trim() || added.poll.answers.length < 2))
        self.stuck = true;
      send.disabled = self.stuck;
      if (chain) chain.changed();
      if (start && start.full)
        start.full(
          !!(
            (text.value.trim() && !(start.given && text.value === start.text)) ||
            added ||
            gif ||
            file ||
            film ||
            filming ||
            pics.files()[0]
          )
        );
      warned.hidden = !covers();
      inIt.room(!!(pics.files().length || film), !!filming);
      text.style.height = "auto";
      text.style.height = text.scrollHeight + 4 + "px";
    }

    function putQuote(post) {
      quote = post;
      show(
        post && quoteCard(post, true),
        function () {
          putQuote(null);
        },
        quoted
      );
      room();
    }

    function putGif(one) {
      gif = one;
      show(
        one && G.box(one),
        function () {
          putGif(null);
          gifPanel.btn.focus();
        },
        gifSpot
      );
      say(main, "");
      room();
      if (one) text.focus();
    }

    // what is attached, with a way to take it off
    function show(node, off, place) {
      var into = place || extra;
      into.innerHTML = "";
      if (!node) return;
      var row = el("div", "fd-added");
      var drop = A.button("\u00d7", false, off);
      drop.classList.add("usr-x", "usr-red");
      drop.setAttribute("aria-label", "Remove");
      row.appendChild(node);
      row.appendChild(drop);
      into.appendChild(row);
    }

    function clear() {
      added = null;
      link = "";
      extra.innerHTML = "";
      look();
      room();
    }

    // The post waits for the preview of its link, but not longer than this
    var PATIENCE = 10000;
    var loading = ""; // the address
    var giveUp = 0;

    function load(address, delay, run) {
      loading = address;
      pending.hidden = false;
      timer = setTimeout(function () {
        api("feed/preview", { url: address }).then(
          function (got) {
            if (loaded(address) && !run(got)) refused[address] = true;
          },
          function () {
            if (loaded(address)) refused[address] = true;
          }
        );
      }, delay);
      giveUp = setTimeout(function () {
        loaded(address);
        refused[address] = true;
      }, PATIENCE);
      room();
    }
    // false when nobody waits for this one any more
    function loaded(address) {
      if (loading !== address) return false;
      loading = "";
      clearTimeout(timer);
      clearTimeout(giveUp);
      pending.hidden = true;
      room();
      return true;
    }

    // takes an address out of the text, also when it was typed without https://
    function drop(address) {
      var as = text.value.indexOf(address) < 0 ? address.replace(/^https:\/\//, "") : address;
      if (text.value.indexOf(as) < 0) return false;
      var at = text.value.indexOf(as);
      var before = text.value.slice(0, at);
      var after = text.value.slice(at + as.length);
      var cursor = text.selectionEnd;
      var typed = text.value.slice(0, cursor);
      if (cursor > at) typed = before + after.slice(0, Math.max(0, cursor - at - as.length));
      function neat(words) {
        return words.replace(/ {2,}/g, " ").trimStart();
      }
      // a space typed after it stays, or the next word sticks to the one before
      var end = /\s$/.test(after) ? after.slice(-1) : "";
      var words = neat(before + after).trimEnd();
      text.value = words && words + end;
      if (document.activeElement === text)
        text.selectionStart = text.selectionEnd = Math.min(neat(typed).length, text.value.length);
      return true;
    }

    // a preview for the first address in the text
    function look() {
      if (old) return; // the server looks at a new one
      var whole = window.__withHttps(text.value);
      var own = quote ? "" : ownLink(whole);
      if (refused[own]) own = "";
      var card = own || added || link ? "" : ownArtist(whole);
      if (refused[card]) card = "";
      var now = own || card || (added ? "" : firstLink(text.value));
      if (loading && loading === now) return;
      if (loading) loaded(loading);
      if (own)
        return load(own, 250, function (got) {
          if (!got.quote || quote || !drop(own)) return false;
          putQuote(got.quote);
          look();
          return true;
        });
      // like picking the artist with the button
      if (card)
        return load(card, 700, function (got) {
          if (!got.artist || added || !drop(card)) return false;
          added = { artist: got.artist.name };
          show(A.artistCard(got.artist), clear);
          room();
          return true;
        });
      if (now === link) return;
      if (link) {
        link = "";
        extra.innerHTML = "";
        room();
      }
      if (!now || refused[now]) return;
      load(now, 700, function (got) {
        if (!got.link || added || firstLink(text.value) !== now) return false;
        link = now;
        video = !!got.link.video;
        show(linkCard(got.link), function () {
          refused[now] = true;
          link = "";
          extra.innerHTML = "";
          room();
        });
        room();
        return true;
      });
    }

    // null takes it away
    function putFilm(one) {
      if (film) URL.revokeObjectURL(film.url);
      if (shrinking && shrinking.stop) shrinking.stop();
      film = shrinking = null;
      filming = one;
      say(main, "");
      filmSpot.innerHTML = "";
      room();
      if (!one) return;
      var wait = el("div", "fd-pending shine");
      var done = wait.appendChild(el("span", "fd-done"));
      show(
        wait,
        function () {
          putFilm(null);
        },
        filmSpot
      );
      var job = {
        stop: function () {
          job.over = true;
        },
      };
      job.tell = function (percent) {
        wait.classList.add("fd-shrinks");
        wait.style.setProperty("--done", percent + "%");
        done.textContent = "Shrinking " + percent + "%";
        // the window it was in is gone
        if (!box.isConnected && job.stop) job.stop();
      };
      shrinking = job;
      V.ready(one, me.may.video, job).then(
        function (got) {
          if (filming !== one || !box.isConnected) return URL.revokeObjectURL(got.url);
          filming = null;
          film = got;
          var pic = got.poster ? URL.createObjectURL(got.poster) : "";
          show(
            V.own({ src: got.url, pic: pic, w: got.w, h: got.h, s: got.s }),
            function () {
              putFilm(null);
            },
            filmSpot
          );
          room();
        },
        function (err) {
          if (filming !== one) return;
          putFilm(null);
          say(main, err.message);
        }
      );
    }

    // null takes it away
    function putFile(one) {
      var wrong = one && misfit(one, "audio");
      if (wrong) return say(main, wrong);
      say(main, "");
      file = one;
      fileSpot.innerHTML = "";
      if (one) {
        var name = one.name
          .replace(/\.[a-z0-9]{1,5}$/i, "")
          .replace(/[\s_]+/g, " ")
          .trim();
        var url = URL.createObjectURL(one);
        show(
          S.box({ src: url, name: name.slice(0, 60) || "Audio" }),
          function () {
            URL.revokeObjectURL(url);
            putFile(null);
          },
          fileSpot
        );
      }
      room();
    }

    // makes room for an artist, event or poll; a preview that is on its way would take its place
    function unlink() {
      extra.innerHTML = "";
      link = "";
      if (loading && loading !== ownLink(window.__withHttps(text.value))) loaded(loading);
    }

    function pickArtist() {
      unlink();
      added = null;
      var pick = el("div", "fd-pick usr-pin");
      var field = A.artistField(function (name) {
        added = name ? { artist: name } : null;
        room();
      });
      pick.appendChild(field.input);
      pick.appendChild(field.list);
      show(pick, clear);
      field.input.focus();
      room();
    }

    function pickEvent() {
      unlink();
      added = null;
      var pick = el("div", "fd-pick usr-pin");
      var input = el("input");
      var list = el("div", "acct-sug");
      input.type = "text";
      input.autocomplete = "off";
      input.placeholder = "Event";
      input.setAttribute("aria-label", "Event");
      pick.appendChild(input);
      pick.appendChild(list);
      show(pick, clear);
      input.focus();
      room();
      window.__comingEvents().then(function (events) {
        function draw() {
          var typed = input.value.trim().toLowerCase();
          list.innerHTML = "";
          var found = events.filter(function (event) {
            return event.title.toLowerCase().indexOf(typed) > -1;
          });
          if (!found.length) list.appendChild(el("p", "usr-none", "No events."));
          found.slice(0, 6).forEach(function (event) {
            var btn = el("button", "", event.title);
            btn.type = "button";
            btn.addEventListener("click", function () {
              added = { event: event.num };
              show(eventCard(event.num), clear);
              room();
            });
            list.appendChild(btn);
          });
        }
        input.addEventListener("input", draw);
        draw();
      });
    }

    /* a list of people and artists while a name is typed after an @, or of emoji after a : */
    function pickPoll() {
      if (added && added.poll) return extra.querySelector("input").focus();
      unlink();
      var form = P.form(room);
      added = { poll: form.poll };
      show(form.node, clear);
      form.node.querySelector("input").focus();
      room();
    }

    var tags = el("div", "fd-tag");
    var asked = Object.create(null);
    var typed = null; // what is after the @, null when the cursor isn't at one
    var picked = 0;
    var later = 0;
    var artists = (start && start.artists) || []; // those that were picked
    var chosen = artists.slice(); // and the people, all names that are complete
    tags.setAttribute("role", "listbox");
    tags.setAttribute("aria-label", "People and artists");
    tags.hidden = true;

    function closeTags() {
      clearTimeout(later);
      typed = null;
      tags.hidden = true;
      tags.innerHTML = "";
    }

    function mark(at) {
      picked = (at + tags.children.length) % tags.children.length;
      [].forEach.call(tags.children, function (row, i) {
        row.setAttribute("aria-selected", String(i === picked));
        if (i === picked && !tags.hidden) row.scrollIntoView({ block: "nearest" });
      });
    }

    // above the text when there is no room below it
    function side() {
      var end = tags.parentNode.getBoundingClientRect().bottom + tags.offsetHeight;
      tags.classList.toggle("fd-up", end > window.innerHeight - 6);
    }

    function listTags(people) {
      tags.innerHTML = "";
      tags.setAttribute("aria-label", "People and artists");
      people.forEach(function (person) {
        var row = el("div", "fd-who");
        row.setAttribute("role", "option");
        row.appendChild(A.picture("fd-pic", person.icon, A.blank()));
        row.appendChild(A.check(el("strong", "", person.display), person));
        row.appendChild(el("span", "", "@" + person.name));
        // before the text loses the cursor
        row.addEventListener("pointerdown", function (e) {
          e.preventDefault();
        });
        row.addEventListener("click", function () {
          artists = artists.filter(function (name) {
            return name.toLowerCase() !== person.name.toLowerCase();
          });
          putTag(person.name);
        });
        tags.appendChild(row);
      });
      var more = AT.used(text.value, artists).length < AT.MOST;
      (more ? AT.search(typed) : []).forEach(function (name) {
        var row = AT.row(name);
        row.addEventListener("pointerdown", function (e) {
          e.preventDefault();
        });
        row.addEventListener("click", function () {
          if (artists.indexOf(name) < 0) artists.push(name);
          putTag(name);
        });
        tags.appendChild(row);
      });
      tags.hidden = !tags.children.length;
      if (tags.hidden) return;
      side();
      mark(0);
    }

    function putTag(name) {
      var end = text.selectionStart;
      var from = end - typed.length;
      chosen.push(name);
      var rest = text.value.slice(end).replace(/^ /, "");
      text.value = text.value.slice(0, from) + name + " " + rest;
      text.selectionStart = text.selectionEnd = from + name.length + 1;
      text.focus();
      closeTags();
      room();
    }

    // "length": what the emoji takes the place of, before the cursor
    function putEmoji(emoji, length, space) {
      var end = text.selectionStart;
      var rest = text.value.slice(end);
      if (space) rest = " " + rest.replace(/^ /, "");
      text.value = text.value.slice(0, end - length) + emoji + rest;
      text.selectionStart = text.selectionEnd = end - length + emoji.length + (space ? 1 : 0);
      closeTags();
      room();
    }

    function findEmoji(now) {
      if (typed === now) return;
      clearTimeout(later);
      typed = now;
      EM.load(function () {
        if (typed !== now) return;
        var is = EM.at(now);
        var emoji = is.done && EM.named(is.name);
        if (emoji) return putEmoji(emoji, is.length);
        tags.innerHTML = "";
        EM.search(is.name).forEach(function (one) {
          var row = EM.row(one);
          row.addEventListener("pointerdown", function (e) {
            e.preventDefault();
          });
          row.addEventListener("click", function () {
            putEmoji(one.emoji, is.length, true);
          });
          tags.appendChild(row);
        });
        tags.setAttribute("aria-label", "Emoji");
        tags.hidden = !tags.children.length;
        tags.scrollTop = 0;
        if (tags.hidden) return;
        side();
        mark(0);
      });
    }

    function findPeople() {
      var before = text.value.slice(0, text.selectionStart);
      if (/:$/.test(before)) EM.load(function () {});
      var emoji = text.selectionStart === text.selectionEnd && EM.at(before);
      if (emoji) return findEmoji(before.slice(-emoji.length));
      var match = /(?:^|[^\w@.\/])@([^\n@]{0,60})$/.exec(before);
      if (!match || text.selectionStart !== text.selectionEnd) return closeTags();
      // what follows a name that was picked is no longer the name
      var over = chosen.some(function (name) {
        var rest = match[1].slice(name.length);
        return rest && match[1].slice(0, name.length) === name && !/^[\p{L}\p{N}_]/u.test(rest);
      });
      if (over) return closeTags();
      if (match[1] === typed) return;
      var now = (typed = match[1]);
      var key = now.toLowerCase();
      clearTimeout(later);
      tags.hidden = true; // what it shows is for the letters before
      function list(people) {
        AT.load(function () {
          if (typed === now) listTags(people);
        });
      }
      if (!/^[a-z0-9_]{0,20}$/.test(key)) return list([]); // only an artist can be called that
      if (asked[key]) return list(asked[key]);
      later = setTimeout(function () {
        api("feed/people", { name: key }).then(
          function (got) {
            asked[key] = got.people;
            list(got.people);
          },
          function () {
            list([]);
          }
        );
      }, 150);
    }

    text.addEventListener("input", function () {
      say(main, "");
      room();
      look();
      findPeople();
    });
    text.addEventListener("click", findPeople);
    text.addEventListener("blur", closeTags);
    // the cursor can leave the name without anything being typed
    text.addEventListener("keyup", function () {
      if (typed !== null) findPeople();
    });
    text.addEventListener("keydown", function (e) {
      if (e.isComposing || e.keyCode === 229) return; // these keys belong to the keyboard's own list
      var sends = e.key === "Enter" && (e.ctrlKey || e.metaKey);
      if (!tags.hidden && !sends) {
        var step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (step) mark(picked + step);
        else if (e.key === "Enter" || e.key === "Tab") tags.children[picked].click();
        else if (e.key === "Escape") closeTags();
        else return;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (sends && !send.disabled) {
        e.preventDefault();
        go();
      }
    });
    // one line until someone wants to write
    box.addEventListener("focusin", function () {
      box.classList.add("fd-open");
      if (to && !start) inView();
    });
    if (to && !start && window.ResizeObserver)
      new ResizeObserver(function () {
        if (box.contains(document.activeElement)) inView();
      }).observe(box);
    box.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!send.disabled) go();
    });
    // Enter in the pickers must not send the post
    extra.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.tagName === "INPUT") e.preventDefault();
    });

    // the video goes first and on its own, only once when the post has to be tried again
    function filmed() {
      if (!film || film.id) return Promise.resolve();
      var word = send.textContent;
      function over() {
        send.textContent = word;
      }
      return V.send(film, function (percent) {
        send.textContent = percent + "%";
      }).then(
        function (id) {
          film.id = id;
          over();
        },
        function (err) {
          over();
          throw err;
        }
      );
    }

    // with its files, when there are any
    function whole(body) {
      if (film) body.video = { id: film.id, w: film.w, h: film.h, s: film.s };
      if (!pics.files().length && !file && !film) return body;
      var form = new FormData();
      form.append("data", JSON.stringify(body));
      pics.files().forEach(function (file) {
        form.append("pics", file);
      });
      if (file) form.append("sound", file);
      if (film && film.poster) form.append("poster", film.poster, "poster.jpg");
      return form;
    }

    function go() {
      if (chain) chain.send();
      else post();
    }

    // "upon": the post before it in a thread. Gives { post } once it is there
    function post(upon) {
      busy = true;
      box.inert = true;
      room();
      say(main, "");
      var body = Object.assign({ text: text.value }, added);
      if (link) body.link = link;
      if (quote) body.quote = quote.num;
      if (gif) body.gif = gif;
      if (to || upon) body.to = (to || upon).id;
      if (covers() && !warnText.hidden) body.warn = warnText.value.trim() || true;
      if (inIt.names().length) body.people = inIt.names();
      var named = AT.used(text.value, artists);
      if (named.length) body.artists = named;
      var sent;
      if (old) {
        body = { id: old.id, text: body.text, artists: body.artists };
        if (firstLink(text.value) !== firstLink(old.text)) body.link = firstLink(text.value);
      }
      return filmed()
        .then(function () {
          return old ? api("feed/edit", body) : api("feed/post", whole(body));
        })
        .then(
          function (got) {
            sent = got;
            lost = null;
            refused = {};
            text.value = "";
            artists = [];
            chosen = [];
            pics.clear();
            warnOn(false);
            putFile(null);
            putFilm(null);
            clear();
            putQuote(null);
            if (gifPanel) {
              gifPanel.close();
              putGif(null);
            }
            if (chain) return;
            if (document.activeElement) document.activeElement.blur();
            box.classList.remove("fd-open");
            done(got.post);
          },
          function (err) {
            if (err.status === 401) {
              if (!old) lost = { to: to, text: text.value, quote: quote, artists: artists, gif: gif };
              A.show();
            }
            say(main, err.message);
          }
        )
        .then(function () {
          busy = false;
          box.inert = false;
          room();
          return sent;
        });
    }

    [
      ["Media", pickPics, "picture"],
      ["Artist", pickArtist, "note"],
      ["Event", pickEvent, "date"],
      ["Poll", pickPoll, "poll"],
    ].forEach(function (item) {
      var btn = A.button("", false, item[1]);
      btn.appendChild(A.icon(item[2]));
      btn.appendChild(el("span", "fd-word", item[0]));
      btn.setAttribute("aria-label", "Add " + item[0].toLowerCase());
      btn.title = item[0];
      bar.appendChild(btn);
    });
    if (!me.may.pics && !me.may.audio && !me.may.video) bar.firstChild.remove(); // Media
    if (old) {
      bar.innerHTML = "";
      send.textContent = "Save";
      text.setAttribute("aria-label", "Post");
    }
    if (gifPanel && !old) bar.insertBefore(gifPanel.btn, bar.querySelector("[title=Artist]"));
    if (chain) {
      var plus = A.button("", false, chain.add);
      plus.classList.add("fd-plus");
      plus.appendChild(A.icon("plus"));
      plus.title = "Add to thread";
      plus.setAttribute("aria-label", plus.title);
      bar.appendChild(plus);
      Object.assign(self, { form: box, text: text, button: send, plus: plus, post: post });
      chain.join(self);
    }
    bar.appendChild(left);
    bar.appendChild(send);
    var field = el("div", "fd-field");
    field.appendChild(text);
    field.appendChild(tags);
    [field, pics.node, gifSpot, filmSpot, fileSpot, extra, pending, warned, quoted, bar].forEach(
      function (node) {
        main.appendChild(node);
      }
    );
    if (gifPanel) main.appendChild(gifPanel.node);
    box.appendChild(face(me));
    box.appendChild(main);
    requestAnimationFrame(room);
    if (old) text.placeholder = "";
    if (start && start.text) text.value = start.text;
    if (start && start.quote) putQuote(start.quote);
    if (start && start.gif && gifPanel) putGif(start.gif);
    if (start && start.text) look();
    return box;
  }

  /* ---- Threads ---- */

  var THREAD = 10; // posts in one

  // The box for a new post. With + there are more of them: each is sent as an answer to the one
  // before. "done" gets the first one, or nothing when that is in the Feed already.
  function threads(done, start) {
    var node = el("div", "fd-chain");
    var list = [];
    var busy = false;
    var first = (start && start.after) || null; // what was sent of it
    var last = first;
    var told = !!first;
    var chain = { add: add, send: send, changed: changed, join: join };

    function join(one) {
      list.push(one);
    }

    function put(opts) {
      var at = list.length;
      var one = null;
      var form = writer(
        null,
        null,
        Object.assign({}, opts, {
          chain: chain,
          full: function (on) {
            one = one || list[at];
            one.full = on;
            if (start && start.full)
              start.full(
                list.some(function (each) {
                  return each.full;
                })
              );
          },
        })
      );
      one = list[at];
      form.addEventListener("focusin", function () {
        light(one);
      });
      if (at) {
        form.classList.add("fd-open");
        one.text.placeholder = "Add another post";
        var off = A.button("\u00d7", false, function () {
          if (one.full && !confirm("Remove this post?")) return;
          var before = list[list.indexOf(one) - 1] || list[1];
          list.splice(list.indexOf(one), 1);
          form.remove();
          light(before);
          before.text.focus();
        });
        off.classList.add("usr-x", "usr-red", "fd-off");
        off.setAttribute("aria-label", "Remove post");
        form.appendChild(off);
      }
      node.appendChild(form);
      return one;
    }

    // only this one shows its buttons
    function light(one) {
      list.forEach(function (each) {
        each.form.classList.toggle("fd-now", each === one);
      });
      changed();
    }

    function changed() {
      var stuck =
        busy ||
        list.some(function (one) {
          return one.stuck;
        });
      list.forEach(function (one) {
        one.button.disabled = stuck;
        if (!busy) one.button.textContent = (list.length > 1 || last) && !phone() ? "Post all" : "Post";
        one.plus.disabled = one.stuck || list.length >= THREAD;
      });
    }

    function add() {
      if (list.length >= THREAD) return;
      var empty = list.filter(function (one) {
        return one.stuck && !one.full;
      })[0];
      var one = empty || put({});
      light(one);
      one.text.focus();
      one.form.scrollIntoView({ block: "nearest" });
    }

    function send() {
      if (busy) return;
      busy = true;
      node.inert = true;
      changed();
      next();
    }

    function next() {
      var one = list[0];
      light(one);
      one.post(last).then(function (got) {
        if (!got) return stop();
        if (got.post) {
          if (told) recount(first.id, 1);
          else if (first) first.replies++;
          first = first || got.post;
          last = got.post;
        }
        if (list.length < 2) return finish();
        list.shift();
        one.form.remove();
        next();
      });
    }

    // the rest stays, to be tried again
    function stop() {
      busy = false;
      node.inert = false;
      if (lost) {
        lost.after = last;
        lost.more = list.slice(1).map(function (one) {
          return one.text.value;
        });
      }
      if (first && !told && feed) {
        told = true;
        feed.add(first);
      }
      changed();
    }

    function finish() {
      var made = told ? null : first;
      busy = told = false;
      first = last = null;
      list = [];
      node.inert = false;
      node.innerHTML = "";
      light(put({}));
      done(made);
    }

    light(put(start || {}));
    ((start && start.more) || []).forEach(function (text) {
      put({ text: text });
    });
    changed();
    return node;
  }

  /* ---- The Feed ---- */

  var view = "all";
  var feed = null; // { list, next, busy, at }
  var talk = null; // the replies on the open post's page
  var spot = 0; // where the Feed was scrolled to when a post was opened
  var last = ""; // the post that was open

  /* ---- The post on top of everyone's Feed ---- */

  var SEEN = "furrest-top"; // when the last one that was seen was put there
  var seenTop = "";
  try {
    seenTop = localStorage.getItem(SEEN) || "";
  } catch (_) {}

  // it counts as seen after a second on the screen, and is left out from the next refresh on
  function watch(node, at) {
    var timer = 0;
    if (!window.IntersectionObserver) return saw();
    function saw() {
      seenTop = String(at);
      try {
        localStorage.setItem(SEEN, seenTop);
      } catch (_) {}
    }
    var eye = new IntersectionObserver(
      function (list) {
        var now = list[list.length - 1];
        var enough = Math.min(now.boundingClientRect.height, window.innerHeight) / 2;
        clearTimeout(timer);
        if (!now.isIntersecting || now.intersectionRect.height < enough) return;
        timer = setTimeout(function () {
          eye.disconnect();
          if (node.isConnected) saw();
        }, 1000);
      },
      { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1] }
    );
    eye.observe(node);
  }

  function none(text) {
    return el("p", "fd-none", text);
  }

  function drawHome() {
    home.innerHTML = "";
    var list = el("div", "fd-list");
    var again = el("button", "fd-again-all");
    again.type = "button";
    again.title = "Refresh";
    again.setAttribute("aria-label", "Refresh");
    again.appendChild(A.icon("refresh"));
    again.addEventListener("click", refresh);
    var bar = el("div", "fd-title", "Feed");
    var mine = { list: list, next: "", busy: false, at: 0 };
    var top = el("div", "fd-top");
    var first = el("div", "fd-list"); // the post on top for everyone
    var firstId = "";
    feed = mine;
    bar.appendChild(again);
    home.appendChild(bar);
    home.appendChild(top);
    home.appendChild(first);
    home.appendChild(list);

    var more = A.button("More", false, function () {
      load();
    });
    var empty = 0; // answers in a row without a post
    var tabs = null;
    var made = []; // written here: an answer from before that doesn't have them yet
    var gone = {}; // deleted here: an answer from before that still has them
    var turn = 0; // only the answer to the last question counts
    more.classList.add("fd-more");
    more.hidden = true;
    home.appendChild(more);
    if (window.IntersectionObserver)
      new IntersectionObserver(
        function (seen) {
          if (seen[0].isIntersecting && !more.hidden) load();
        },
        { rootMargin: "600px" }
      ).observe(more);

    // what is above the posts. "early": the visitor is logged in, but who it is isn't known yet
    function tops(early) {
      top.innerHTML = "";
      if (!me && !early) {
        if (tabs) tabs.replaceWith(bar);
        tabs = null;
        bar.appendChild(again);
        if (A.offered)
          top.appendChild(
            A.button("Log in to post", true, function () {
              A.show();
            })
          );
        return;
      }
      if (me)
        top.appendChild(
          threads(function (post) {
            if (post) mine.add(post);
          })
        );
      else {
        var soon = waiting(1);
        soon.classList.add("fd-soon");
        top.appendChild(soon);
      }
      if (tabs) return;
      tabs = el("div", "fd-title fd-tabs");
      tabs.setAttribute("role", "group");
      tabs.setAttribute("aria-label", "Show posts by");
      [
        ["all", "Everyone"],
        ["following", "Following"],
      ].forEach(function (item) {
        var btn = el("button", "", item[1]);
        btn.type = "button";
        btn.setAttribute("aria-pressed", String(view === item[0]));
        btn.addEventListener("click", function () {
          if (view === item[0]) return;
          view = item[0];
          tabs.querySelectorAll("[aria-pressed]").forEach(function (one) {
            one.setAttribute("aria-pressed", String(one === btn));
          });
          other();
        });
        tabs.appendChild(btn);
      });
      tabs.appendChild(again);
      bar.replaceWith(tabs);
    }

    mine.forget = function (id) {
      gone[id] = true;
      made = made.filter(function (post) {
        return post.id !== id;
      });
    };
    mine.add = function (post) {
      var empty = list.querySelector(".fd-none");
      if (empty) empty.remove();
      made.unshift(post);
      list.insertBefore(postCard(post), list.firstChild);
    };
    // what is there stays until the new posts are
    mine.refresh = function (still) {
      if (!still) window.scrollTo({ top: 0, behavior: "smooth" });
      again.classList.add("fd-spin");
      load(true);
    };

    function other() {
      list.innerHTML = "";
      mine.next = "";
      mine.at = 0;
      mine.busy = false;
      more.hidden = true;
      load();
    }

    function load(fresh) {
      var start = fresh || !mine.next;
      // a refresh doesn't wait for more of the old posts
      if (mine.busy && !(fresh && mine.older)) return;
      mine.busy = true;
      mine.older = !start;
      var asked = ++turn;
      var wait = list.firstChild ? null : waiting(5);
      if (wait) list.appendChild(wait);
      list.setAttribute("aria-busy", "true");
      var from = start ? "&seen=" + seenTop : "&before=" + mine.next;
      api("feed?view=" + view + from)
        .then(
          function (got) {
            if (wait) wait.remove();
            if (feed !== mine || asked !== turn) return;
            if (got.off) {
              if (tabs) tabs.replaceWith(bar);
              tabs = null;
              bar.appendChild(again);
              mine.at = 0;
              firstId = "";
              top.innerHTML = "";
              first.innerHTML = "";
              list.innerHTML = "";
              list.appendChild(none(got.error));
              more.hidden = true;
              return;
            }
            say(home, "");
            if (start) {
              V.hold();
              list.innerHTML = "";
              got.posts = made
                .filter(function (post) {
                  return (
                    Date.now() - post.at < 20000 &&
                    !got.posts.some(function (one) {
                      return one.id === post.id;
                    })
                  );
                })
                .concat(got.posts);
            }
            if (start) {
              first.innerHTML = "";
              firstId = "";
            }
            if (got.first && !firstId && !gone[got.first.post.id]) {
              var card = postCard(got.first.post, { first: true });
              firstId = got.first.post.id;
              first.appendChild(card);
              watch(card, got.first.at);
            }
            var begun = !mine.at;
            mine.at = Date.now();
            if (begun && (!top.firstChild || top.querySelector(".fd-soon"))) {
              me = got.me;
              tops();
            }
            got.posts.forEach(function (post) {
              if (post.id !== firstId && !gone[post.id]) list.appendChild(postCard(post));
            });
            if (start && !home.hidden) V.carry(home); // what is playing goes on
            mine.next = got.next;
            more.hidden = !got.next;
            // few or none on this stretch: look on while the end is in sight
            empty = got.posts.length ? 0 : empty + 1;
            if (
              got.next &&
              empty < 20 &&
              !home.hidden &&
              more.getBoundingClientRect().top < innerHeight + 600
            )
              setTimeout(load, 0);
            if (!list.firstChild && !got.next && !firstId)
              list.appendChild(
                none(view === "following" ? "Nobody you follow has posted yet." : "No posts yet.")
              );
          },
          function (err) {
            if (wait) wait.remove();
            if (feed !== mine || asked !== turn) return;
            more.hidden = false;
            say(home, err.message);
          }
        )
        .then(function () {
          if (asked !== turn) return;
          mine.busy = false;
          again.classList.remove("fd-spin");
          list.removeAttribute("aria-busy");
          fit();
        });
    }
    if (me || (A.hinted() && A.offered)) tops(true);
    load();
  }

  function refresh() {
    if (feed && !home.hidden) feed.refresh();
    else drawHome();
  }

  // beside the menu instead of under it, where it fits between the logo and the buttons
  function place() {
    var logo = document.getElementById("navLogo");
    var pill = document.getElementById("pill");
    var middle = document.documentElement.clientWidth / 2;
    var up =
      window.innerWidth > 1000 &&
      logo.getBoundingClientRect().right < middle - 380 &&
      pill.offsetWidth + 24 < middle - 384;
    root.classList.toggle("fd-up", up);
    document.documentElement.classList.toggle("col-up", up); // profiles too
  }
  window.addEventListener("resize", place);
  window.addEventListener("load", place);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);

  // a title with an arrow: back, or to this address for someone who came here directly
  function backBar(text, path) {
    var bar = el("div", "fd-title");
    var back = el("button", "fd-back");
    back.type = "button";
    back.setAttribute("aria-label", "Back");
    back.appendChild(el("span", "arw arw-l"));
    back.addEventListener("click", function () {
      if (history.state && history.state.fromHere) history.back();
      else visit(path);
    });
    bar.appendChild(back);
    bar.appendChild(el("span", "", text));
    return bar;
  }

  /* ---- What was said under a post ---- */

  var LEAD = 3; // of one conversation, the rest is behind "Show replies"
  var SORTS = ["Relevant", "Newest", "Most liked"];
  var sort = SORTS[0];

  // "open": the post the page is about. Each reply to it starts a conversation of its own.
  function conversations(open) {
    var node = el("div", "fd-list");
    var bar = el("div", "fd-sort");
    var posts = [];
    var cards = {};
    var boxes = {};
    var writers = {};
    var spread = {}; // the conversations that are shown whole
    var fresh = {}; // written here just now: on top
    var writing = "";

    var pick = el("button", "fd-sorted");
    pick.type = "button";
    bar.hidden = true;
    bar.appendChild(
      window.__block.around(pick, function () {
        return SORTS.map(function (name) {
          return [
            name,
            function () {
              sort = name;
              fresh = {};
              draw();
            },
          ];
        });
      })
    );

    function has(id) {
      return posts.some(function (post) {
        return post.id === id;
      });
    }

    function under(id) {
      return posts.filter(function (post) {
        return !!post.to && post.to.id === id;
      });
    }

    // the first answer is the one that goes on with it: from here, from the author, then the oldest
    function answers(post) {
      function rank(one) {
        return fresh[one.id] ? 0 : one.by.name === open.by.name ? 1 : 2;
      }
      return under(post.id).sort(function (a, b) {
        return rank(a) - rank(b) || a.at - b.at;
      });
    }

    function whole(post, list) {
      list.push(post);
      answers(post).forEach(function (one) {
        whole(one, list);
      });
      return list;
    }

    function weight(post) {
      var answered = under(post.id).some(function (one) {
        return one.by.name === open.by.name;
      });
      return post.likes + post.replies / 2 + (answered ? 2 : 0) + (post.followed ? 1 : 0);
    }

    // only what is out of place moves, so what is playing goes on
    function fill(box, nodes) {
      nodes.forEach(function (one, at) {
        if (box.children[at] !== one) box.insertBefore(one, box.children[at] || null);
      });
      while (box.children.length > nodes.length) box.lastChild.remove();
    }

    function moreRow(first, count) {
      var row = el("button", "fd-rest", "Show " + count + " replies");
      row.type = "button";
      row.addEventListener("click", function () {
        spread[first.id] = true;
        var next = row.previousSibling;
        draw();
        next = next.nextSibling;
        if (next) next.querySelector(".fd-time").focus({ preventScroll: true });
        fit();
      });
      return row;
    }

    function group(first) {
      var list = whole(first, []);
      var show = 1;
      // a thread, one post after the other by who began it, is shown to its end
      var own = first.by.name === open.by.name;
      while (list[show] && list[show].to.id === list[show - 1].id) {
        own = own && list[show].by.name === open.by.name;
        if (!own && show >= LEAD) break;
        show++;
      }
      if (
        spread[first.id] ||
        list.length <= show + 1 ||
        list.some(function (post) {
          return fresh[post.id];
        })
      ) {
        spread[first.id] = true;
        show = list.length;
      }
      var nodes = [];
      list.slice(0, show).forEach(function (post, at) {
        var card = (cards[post.id] = cards[post.id] || postCard(post, { talk: self }));
        var above = at ? list[at - 1].id : open.id;
        // without one it answers someone who can't be seen
        if (post.to) card.querySelector(".fd-to").hidden = post.to.id === above;
        nodes.push(card);
        if (writing === post.id) nodes.push(writers[post.id]);
      });
      if (show < list.length) nodes.push(moreRow(first, list.length - show));
      var box = (boxes[first.id] = boxes[first.id] || el("div", "fd-talk"));
      fill(box, nodes);
      return box;
    }

    function draw() {
      var firsts = posts.filter(function (post) {
        return !post.to || post.to.id === open.id || !has(post.to.id);
      });
      // the next post of a thread comes before what others said
      var next = answers(open)[0];
      next = next && next.by.name === open.by.name && !fresh[next.id] ? next : null;
      firsts.sort(function (a, b) {
        var by = (fresh[b.id] || 0) - (fresh[a.id] || 0);
        if (!by && sort === SORTS[0]) by = (b === next) - (a === next);
        if (!by && sort === SORTS[0]) by = weight(b) - weight(a);
        if (!by && sort === SORTS[2]) by = b.likes - a.likes;
        return by || (sort === SORTS[1] ? b.at - a.at : a.at - b.at);
      });
      pick.textContent = sort;
      pick.setAttribute("aria-label", "Sort replies: " + sort);
      bar.hidden = firsts.length < 2;
      fill(node, firsts.map(group));
    }

    function add(post) {
      fresh[post.id] = post.at;
      posts.push(post);
      recount(post.to.id, 1);
      // the first post of all counts everything under it
      if (!open.to && post.to.id !== open.id) recount(open.id, 1);
      draw();
      fit();
    }

    var self = {
      node: node,
      bar: bar,
      add: add,
      about: function (post) {
        return post.id === open.id || has(post.id);
      },
      put: function (list) {
        list.forEach(function (post) {
          if (!has(post.id)) posts.push(post);
        });
        draw();
      },
      // the box to answer one of them, right under it
      write: function (post) {
        var box = writers[post.id];
        if (!box)
          box = writers[post.id] = writer(post, function (made) {
            writing = "";
            if (made) add(made);
            else draw();
          });
        var text = box.querySelector("textarea");
        writing = writing === post.id && !text.value.trim() ? "" : post.id;
        draw();
        if (writing) {
          text.focus({ preventScroll: true });
        }
        fit();
      },
      // it takes what was said under it along
      gone: function (post) {
        var ids = has(post.id)
          ? whole(post, []).map(function (one) {
              return one.id;
            })
          : [];
        posts = posts.filter(function (one) {
          return ids.indexOf(one.id) < 0;
        });
        if (post.to) recount(post.to.id, !open.to && post.to.id === open.id ? -ids.length : -1);
        if (ids.length && !open.to && !(post.to && post.to.id === open.id))
          recount(open.id, -ids.length);
        draw();
      },
      hide: function (is) {
        posts = posts.filter(function (post) {
          return !is(post.by);
        });
        draw();
      },
    };
    return self;
  }

  function drawPost(num) {
    single.innerHTML = "";
    talk = null;
    single.appendChild(backBar("Post", "/"));

    var above = el("div", "fd-list");
    var under = el("div", "fd-list");
    var wait = null;
    var big = null;
    var upon = ""; // the id of what it answers
    single.appendChild(above);
    single.appendChild(under);

    // what it answers goes above it, without moving it
    function lead(posts) {
      if (above.querySelector(".fd-above")) return;
      var was = big.getBoundingClientRect().top;
      above.innerHTML = "";
      posts.forEach(function (post, at) {
        var card = postCard(post, { above: true, under: at ? posts[at - 1].id : "" });
        card.classList.add("fd-above");
        above.appendChild(card);
      });
      // said by the post right above, unless that one is left out
      var to = posts.length && posts[posts.length - 1].id === upon && big.querySelector(".fd-to");
      if (to) to.remove();
      var by = big.getBoundingClientRect().top - was;
      window.scrollBy({ top: by, behavior: "instant" });
    }

    // the same from what was on the page already, if that is all of it
    function leading(post) {
      var posts = [];
      while (post && post.to) {
        post = known[post.to.num];
        if (post) posts.unshift(post);
      }
      return post ? posts : [];
    }

    function put(post) {
      // another name in the address, like one from before it was changed
      var path = pathOf(post.by.name, post.num);
      if (location.pathname !== path) history.replaceState(history.state, "", path);
      big = postCard(post, { big: true });
      upon = post.to ? post.to.id : "";
      talk = conversations(post);
      big.querySelector(".fd-main").appendChild(talk.bar);
      under.appendChild(big);
      if (me)
        under.appendChild(
          writer(post, function (made) {
            if (made) talk.add(made);
          })
        );
      under.appendChild(talk.node);
      V.carry(under);
      if (window.__pageTitle) window.__pageTitle(post.by.display);
      askFor(post);
    }

    // what the page knows already is there at once, the rest follows
    if (known[num]) {
      put(known[num]);
      if (known[num].to) {
        above.appendChild(waiting(1));
        var before = leading(known[num]);
        if (before.length) lead(before);
      }
      if (known[num].replies) under.appendChild((wait = waiting(1)));
    } else under.appendChild((wait = waiting(1)));

    api("feed?post=" + num).then(
      function (got) {
        if (postNum() !== num || !under.isConnected) return;
        if (wait) wait.remove();
        if (got.off) {
          under.innerHTML = "";
          return under.appendChild(none(got.error));
        }
        me = got.me;
        if (!big) put(got.post);
        else
          tell(got.post.id, function (one) {
            ["likes", "reposts", "quotes", "replies", "liked", "reposted"].forEach(function (key) {
              one.post[key] = got.post[key];
            });
            // not when it was asked for before a vote that is in already
            if (one.poll && got.post.poll && (got.post.poll.counts || !one.post.poll.counts)) {
              one.post.poll = got.post.poll;
              one.poll.paint();
            }
            one.paint();
          });
        talk.put(got.replies);
        lead(got.above);
        fit();
      },
      function (err) {
        if (postNum() !== num || !under.isConnected) return;
        if (wait) wait.remove();
        if (!above.querySelector(".fd-above")) above.innerHTML = "";
        if (big && err.status !== 404) return say(big.querySelector(".fd-main"), err.message);
        above.innerHTML = "";
        under.innerHTML = "";
        talk = null;
        delete known[num];
        askFor(null);
        under.appendChild(none(err.status === 404 ? "This post doesn't exist." : err.message));
        fit();
      }
    );
  }

  /* ---- Who shared a post ---- */

  function drawShares(act) {
    single.innerHTML = "";
    talk = null;
    single.appendChild(backBar("Post activity", act.path));
    if (window.__pageTitle) window.__pageTitle("Post activity");
    var tabs = el("div", "fd-title fd-tabs fd-shares");
    var list = el("div", "fd-list" + (act.list === "reposts" ? " fs-people" : ""));
    var next = "";
    var more = A.button("More", false, load);
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "Show");
    [
      ["quotes", "Quotes"],
      ["reposts", "Reposts"],
    ].forEach(function (item) {
      var btn = el("button", "", item[1]);
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(act.list === item[0]));
      btn.addEventListener("click", function () {
        if (act.list === item[0]) return;
        // the arrow still leads to the post
        history.replaceState(history.state, "", act.path + "/" + item[0]);
        window.dispatchEvent(new Event("hashchange"));
        single.querySelector('.fd-shares [aria-pressed="true"]').focus();
      });
      tabs.appendChild(btn);
    });
    more.classList.add("fd-more");
    more.hidden = true;
    single.appendChild(tabs);
    single.appendChild(list);
    single.appendChild(more);

    function load() {
      var wait = waiting(3);
      more.hidden = true;
      say(single, "");
      single.appendChild(wait);
      var from = next ? "&before=" + next : "";
      api("feed/activity?post=" + act.num + "&list=" + act.list + from).then(
        function (got) {
          wait.remove();
          if (!list.isConnected) return;
          if (got.off || got.error) return list.appendChild(none(got.error));
          if (got.me) me = got.me;
          (got.posts || []).forEach(function (post) {
            list.appendChild(postCard(post));
          });
          (got.people || []).forEach(function (person) {
            list.appendChild(personRow(person, single));
          });
          next = got.next;
          more.hidden = !next;
          if (!list.firstChild && !next) list.appendChild(none("No " + act.list + " yet."));
          fit();
        },
        function (err) {
          wait.remove();
          if (!list.isConnected) return;
          if (next) {
            more.hidden = false;
            return say(single, err.message);
          }
          list.appendChild(none(err.status === 404 ? "This post doesn't exist." : err.message));
        }
      );
    }
    load();
  }

  function fit() {
    if (window.__scrollFit) requestAnimationFrame(window.__scrollFit);
  }

  /* ---- Followers and Following ---- */

  // "box" is where a problem is said
  function personRow(person, box) {
    var line = el("div", "fd-person");
    var link = el("a", "fd-who");
    link.href = "/profile/" + person.name;
    link.appendChild(A.picture("fd-pic", person.icon, A.blank()));
    link.appendChild(A.check(el("strong", "", person.display), person));
    link.appendChild(el("span", "", "@" + person.name));
    line.appendChild(link);
    if (person.bio) {
      var bio = written(person.bio, {});
      bio.className = "fd-bio";
      line.appendChild(bio);
    }
    if (person.mine) return line;
    var btn = A.button("", false, function () {
      if (!A.hinted()) return A.show();
      btn.disabled = true;
      api("feed/follow", { name: person.name, on: !person.followed })
        .then(
          function (now) {
            person.followed = now.on;
            window.dispatchEvent(
              new CustomEvent("furrest-follow", { detail: { name: person.name, on: now.on } })
            );
          },
          function (err) {
            say(box, err.message);
          }
        )
        .then(function () {
          btn.disabled = false;
          paint();
        });
    });
    function paint() {
      btn.textContent = person.followed ? "Following" : "Follow";
      btn.classList.toggle("btn-primary", !person.followed);
      btn.classList.toggle("qbtn-lit", !person.followed);
    }
    paint();
    line.appendChild(btn);
    return line;
  }

  function people(name, which) {
    visit("/profile/" + name + "/" + which);
  }

  function drawCrowd(of) {
    single.innerHTML = "";
    talk = null;
    var path = "/profile/" + of.name;
    var bar = backBar(of.name, path);
    var whose = bar.lastChild;
    whose.className = "fd-whose";
    whose.appendChild(el("small", "", "@" + of.name));
    var title = of.list === "following" ? "Following" : "Followers";
    if (window.__pageTitle) window.__pageTitle(title);
    var tabs = el("div", "fd-title fd-tabs fd-shares");
    var list = el("div", "fd-list fd-crowd");
    var next = "";
    var more = A.button("More", false, load);
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "Show");
    [
      ["followers", "Followers"],
      ["following", "Following"],
    ].forEach(function (item) {
      var btn = el("button", "", item[1]);
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(of.list === item[0]));
      btn.addEventListener("click", function () {
        if (of.list === item[0]) return;
        // the arrow still leads to the profile
        history.replaceState(history.state, "", path + "/" + item[0]);
        window.dispatchEvent(new Event("hashchange"));
        single.querySelector('.fd-shares [aria-pressed="true"]').focus();
      });
      tabs.appendChild(btn);
    });
    more.classList.add("fd-more");
    more.hidden = true;
    [bar, tabs, list, more].forEach(function (node) {
      single.appendChild(node);
    });

    function load() {
      var wait = waiting(3);
      more.hidden = true;
      say(single, "");
      single.appendChild(wait);
      var from = next ? "&before=" + next : "";
      api("feed/fans?name=" + of.name + "&list=" + of.list + from).then(
        function (got) {
          wait.remove();
          if (!list.isConnected) return;
          whose.firstChild.textContent = got.user.display;
          whose.lastChild.textContent = "@" + got.user.name;
          got.people.forEach(function (person) {
            list.appendChild(personRow(person, single));
          });
          next = got.next;
          more.hidden = !next;
          if (!list.firstChild && !next)
            list.appendChild(none(of.list === "following" ? "Not following anyone yet." : "No followers yet."));
          fit();
        },
        function (err) {
          wait.remove();
          if (!list.isConnected) return;
          if (next) {
            more.hidden = false;
            return say(single, err.message);
          }
          list.appendChild(none(err.status === 404 ? "This account doesn't exist." : err.message));
        }
      );
    }
    load();
  }

  /* ---- Notifications ---- */

  function drawNotes() {
    if (window.__pageTitle) window.__pageTitle("Notifications");
    if (A.hinted() && A.offered) {
      if (window.__notices) window.__notices.draw(notes);
      return;
    }
    notes.innerHTML = "";
    notes.appendChild(el("div", "fd-title", "Notifications"));
    var top = el("div", "fd-top");
    notes.appendChild(top);
    if (A.offered)
      top.appendChild(
        A.button("Log in", true, function () {
          A.show();
        })
      );
  }

  function drawSaved() {
    kept.innerHTML = "";
    if (window.__pageTitle) window.__pageTitle("Bookmarks");
    kept.appendChild(el("div", "fd-title", "Bookmarks"));
    if (!A.hinted()) {
      var top = kept.appendChild(el("div", "fd-top"));
      if (A.offered)
        top.appendChild(
          A.button("Log in", true, function () {
            A.show();
          })
        );
      return;
    }
    var list = kept.appendChild(el("div", "fd-list"));
    var next = "";
    var busy = false;
    var more = A.button("More", false, load);
    more.classList.add("fd-more");
    more.hidden = true;
    kept.appendChild(more);
    if (window.IntersectionObserver)
      new IntersectionObserver(
        function (seen) {
          if (seen[0].isIntersecting && !more.hidden) load();
        },
        { rootMargin: "600px" }
      ).observe(more);

    function load() {
      if (busy) return;
      busy = true;
      more.hidden = true;
      say(kept, "");
      var wait = list.appendChild(waiting(3));
      api("feed?view=saved" + (next ? "&before=" + next : "")).then(
        function (got) {
          wait.remove();
          busy = false;
          if (!list.isConnected) return;
          if (got.off) return list.appendChild(none(got.error));
          if (got.me) me = got.me;
          got.posts.forEach(function (post) {
            list.appendChild(postCard(post));
          });
          next = got.next;
          more.hidden = !next;
          if (!list.firstChild && !next) list.appendChild(none("No bookmarks yet."));
          fit();
        },
        function (err) {
          wait.remove();
          busy = false;
          if (!list.isConnected) return;
          if (err.status === 401) return A.show();
          say(kept, err.message);
          more.hidden = false;
        }
      );
    }
    load();
  }

  window.__feed = {
    // the page that is open, once more; gives a function that says whether it is still at it
    again: function () {
      if (feed && !home.hidden) {
        feed.refresh(true);
        return function () {
          return feed.busy;
        };
      }
      if (postNum()) drawPost(postNum());
      else if (shares()) drawShares(shares());
      else if (crowd()) drawCrowd(crowd());
      else if (onNotes()) drawNotes();
      else if (onSaved()) drawSaved();
      else if (onReports()) window.__reports.draw();
      return function () {
        return !!root.querySelector(".fd-wrap:not([hidden]) .fd-wait");
      };
    },
    compose: function (opts) {
      compose(opts);
    },
    fresh: fresh,
    face: face,
    fit: fit,
    look: lookAt,
    known: function (post) {
      known[post.num] = post;
    },
    none: none,
    people: people,
    personRow: personRow,
    postCard: postCard,
    refresh: function () {
      refresh();
    },
    renew: function () {
      if (onSaved()) drawSaved();
      else drawNotes();
    },
    say: say,
    visit: visit,
    waiting: waiting,
    when: when,
    written: written,
  };

  function draw() {
    if (last === "search") window.__search.leave();
    V.hold();
    if (!onFeed()) {
      last = "";
      return;
    }
    place();
    var num = postNum();
    var other = onNotes()
      ? "notes"
      : onSaved()
        ? "saved"
        : onSearch()
          ? "search"
          : onReports()
            ? "reports"
            : "";
    var act = shares();
    var of = crowd();
    N.draw(num || act || of ? "" : other || "home");
    single.hidden = !num && !act && !of;
    notes.hidden = other !== "notes";
    kept.hidden = other !== "saved";
    found.hidden = other !== "search";
    document.getElementById("fdReports").hidden = other !== "reports";
    home.hidden = !!(num || act || of || other);
    root.classList.toggle("fd-one", !!num);
    if (!num || last !== num) askFor(null);
    if (num) {
      if (last === num) return;
      if (!last) spot = feed ? window.pageYOffset : 0;
      last = num;
      window.scrollTo(0, 0);
      return drawPost(num);
    }
    if (act) {
      if (last === act.num + act.list) return;
      if (!last) spot = feed ? window.pageYOffset : 0;
      last = act.num + act.list;
      window.scrollTo(0, 0);
      return drawShares(act);
    }
    if (of) {
      if (last === of.name + of.list) return;
      if (!last) spot = feed ? window.pageYOffset : 0;
      last = of.name + of.list;
      window.scrollTo(0, 0);
      return drawCrowd(of);
    }
    if (!other) V.carry(home);
    single.innerHTML = "";
    talk = null;
    if (other) {
      if (last === other) return other === "search" ? window.__search.draw() : undefined;
      if (!last) spot = feed ? window.pageYOffset : 0;
      last = other;
      window.scrollTo(0, 0);
      if (other === "search") window.__search.draw();
      else if (other === "reports") window.__reports.draw();
      else if (other === "saved") drawSaved();
      else drawNotes();
      return fit();
    }
    // back from a post: right where it was
    if (last && feed) {
      last = "";
      window.scrollTo({ top: spot, behavior: "instant" });
      if (!feed.at) feed.refresh(true);
      return fit();
    }
    if (last) window.scrollTo(0, 0);
    last = "";
    // what is being written stays
    if (!feed) drawHome();
    // back from a profile: right where it was too
    else if (!feed.at || (Date.now() - feed.at > 60000 && !(history.state && history.state.y)))
      feed.refresh(true);
  }

  window.addEventListener("hashchange", draw);
  // logged in or out, or someone was followed: other posts, other buttons
  window.addEventListener("furrest-account", function () {
    me = null;
    known = {};
    feed = null;
    last = "";
    view = "all";
    whoAmI();
    draw();
    if (lost && A.hinted()) {
      var again = lost;
      lost = null;
      setTimeout(function () {
        compose(again);
      }, 60);
    }
  });

  // for the pages that don't ask for posts first
  function whoAmI() {
    if (A.mine)
      A.mine.then(
        function (now) {
          if (!me && now.name && A.hinted()) me = whoFrom(now);
        },
        function () {}
      );
  }
  whoAmI();
  window.addEventListener("furrest-follow", function (e) {
    var name = e.detail && e.detail.name.toLowerCase();
    Object.keys(drawn).forEach(function (id) {
      drawn[id].forEach(function (card) {
        if (card.post.by.name.toLowerCase() !== name) return;
        card.post.followed = e.detail.on;
        card.follow();
      });
    });
    if (view === "following" && feed) feed.at = 0;
  });

  // someone was blocked or muted, or no longer: their posts go, or can come back
  window.addEventListener("furrest-hide", function (e) {
    var one = e.detail;
    var name = one.name.toLowerCase();
    var is = function (by) {
      return !!by && by.name.toLowerCase() === name;
    };
    var opened = "";
    var profile = !onFeed();
    Object.keys(drawn).forEach(function (id) {
      drawn[id].forEach(function (card) {
        var post = card.post;
        if (!is(post.by) && !is(post.again)) return;
        if (is(post.by) && one.list === "mute") post.muted = one.on || undefined;
        // reported posts wait for an answer, whoever wrote them
        if (!one.on || onReports()) return;
        if (card.node.classList.contains("fd-big") && card.node.isConnected) opened = post.by.name;
        else if (!profile || one.list === "block" || home.contains(card.node)) card.node.remove();
      });
    });
    if (talk && one.on) talk.hide(is);
    // what is kept was drawn before this
    known = {};
    if (feed) feed.at = 0;
    if (opened && one.list === "block" && one.on) visit("/");
  });

  /* ---- On a profile ---- */

  // The pictures of a post as squares, each opens large with the others on the page beside it.
  // A video and what is behind a warning lead to the post.
  function tiles(post) {
    var path = pathOf(post.by.name, post.num);
    var all = post.pics || [{ src: post.video.pic, film: true }];
    if (post.warn) all = [{}];
    return all.map(function (pic) {
      var link = el("a", "fd-tile");
      link.href = path;
      link.setAttribute("aria-label", post.warn || (pic.film ? "Video" : "Picture"));
      if (pic.src) {
        var img = new Image();
        img.alt = "";
        img.loading = "lazy";
        img.decoding = "async";
        img.src = pic.src;
        link.appendChild(img);
        if (pic.moves) G.freeze(img);
      }
      if (post.warn || pic.film) {
        var sign = el("span", "fd-tsign");
        sign.appendChild(A.icon(post.warn ? "warn" : "play"));
        link.appendChild(sign);
      }
      if (post.warn || pic.film) link.addEventListener("click", open(path));
      else {
        link.pic = pic;
        link.addEventListener("click", function (e) {
          if (!plain(e)) return;
          e.preventDefault();
          var all = [].filter.call(link.parentNode.children, function (one) {
            return one.pic;
          });
          lookAt(
            all.map(function (one) {
              return one.pic;
            }),
            all.indexOf(link)
          );
        });
      }
      return link;
    });
  }

  // { count, node }: someone's latest posts, or null while the Feed is closed.
  // "kind": replies, media (only the pictures and videos) or audio
  window.__postsOf = function (name, kind) {
    var view = kind === true ? "replies" : kind || "user";
    var path = "feed?view=" + view + "&name=" + encodeURIComponent(name);
    var list = el("div", view === "media" ? "fd-tiles" : "fd-list fd-col");
    var wide = window.matchMedia("(min-width: 641px)");
    var wait = [];
    var next = "";
    var more = A.button("More", false, function () {
      if (wait.length || !next) return add(wait.splice(0, 20));
      more.disabled = true;
      api(path + "&before=" + next).then(take, function () {
        more.disabled = false;
      });
    });
    more.classList.add("fd-more");

    // the next ones come by themselves, phones have the button
    if (window.IntersectionObserver)
      new IntersectionObserver(
        function (seen) {
          if (wide.matches && seen[seen.length - 1].isIntersecting && !more.hidden) more.click();
        },
        { rootMargin: "600px" }
      ).observe(more);

    function add(posts) {
      posts.forEach(function (post) {
        (view === "media" ? tiles(post) : [postCard(post, { profile: true })]).forEach(
          function (node) {
            list.insertBefore(node, more);
          }
        );
      });
      more.hidden = !wait.length && !next;
      more.disabled = false;
    }
    function take(got) {
      next = got.next;
      add(got.posts);
    }

    return api(path).then(
      function (got) {
        if (got.off) return null;
        me = got.me;
        list.appendChild(more);
        window.addEventListener("furrest-pin", function again() {
          if (!list.isConnected) return window.removeEventListener("furrest-pin", again);
          api(path).then(
            function (got) {
              while (list.firstChild !== more) list.firstChild.remove();
              wait = [];
              take(got);
            },
            function () {}
          );
        });
        var first = wide.matches || view === "media" ? got.posts.length : 3;
        wait = got.posts.slice(first);
        next = got.next;
        add(got.posts.slice(0, first));
        return { count: got.posts.length, node: list };
      },
      function () {
        return null;
      }
    );
  };

  draw();
})();
