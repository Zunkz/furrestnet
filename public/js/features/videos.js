// A YouTube video in a post: its picture, and the player once Play is pressed. feed.js uses
// window.__videos. The picture comes from this site, see src/link-videos.js.
(function () {
  var A = window.__account;
  if (!A) return;
  var el = A.el;

  // { url, video: { id or list, from, tall, name, by } }
  function box(link) {
    var video = link.video;
    var node = el("div", "fv-box" + (video.tall ? " fv-tall" : ""));
    var screen = el("button", "fv-screen");
    var img = new Image();
    var play = el("span", "fv-play");
    var words = el("a", "fv-words");

    screen.type = "button";
    screen.setAttribute("aria-label", "Play " + video.name);
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    if (video.id) img.src = "/api/feed/thumb?v=" + video.id;
    img.addEventListener("error", function () {
      img.remove();
    });
    play.appendChild(A.icon("play"));
    if (video.id) screen.appendChild(img);
    screen.appendChild(play);
    screen.addEventListener("click", function () {
      var frame = el("iframe", "fv-screen");
      frame.src =
        "https://www.youtube-nocookie.com/embed/" +
        (video.id ? video.id + "?" : "videoseries?list=" + video.list + "&") +
        "autoplay=1&playsinline=1&enablejsapi=1" +
        (video.from ? "&start=" + video.from : "");
      frame.title = video.name;
      frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
      frame.allowFullscreen = true;
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      A.quiet(frame, 15); // percent
      screen.replaceWith(frame);
      frame.focus();
    });

    words.href = link.url;
    words.target = "_blank";
    words.rel = "noopener noreferrer nofollow ugc";
    words.appendChild(el("strong", "", video.name));
    if (video.by) words.appendChild(el("span", "", video.by));
    node.appendChild(screen);
    node.appendChild(words);
    return node;
  }

  window.__videos = { box: box };
})();
