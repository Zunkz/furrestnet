// "Request takedown": the card in the Music Index where an artist asks to be removed.
(function () {
  var btn = document.getElementById("mxTakedown");
  if (!btn) return;
  var MAX_IMAGE = 4 * 1024 * 1024;
  var TYPES = /^image\/(png|jpe?g|webp|gif)$/i;
  var AVATAR =
    '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#cbd5dc"/><path d="M50 18c-9 0-16 6-16 19 0 9 6 14 16 14s16-5 16-14c0-13-7-19-16-19z" fill="#677686"/><path d="M20 100c4-17 17-28 30-28s26 11 30 28z" fill="#677686"/></svg>';
  var COOLDOWN = 30000;
  var KEY = "furrest-td-last";
  var popup = null;
  var popPrev = null;
  var busy = false;
  var done = null;

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function endpoint() {
    try {
      return new URL("api/takedown", document.baseURI).href;
    } catch (_) {
      return "/api/takedown";
    }
  }

  function wait() {
    var last = 0;
    try {
      last = +localStorage.getItem(KEY) || 0;
    } catch (_) {}
    return Math.max(0, COOLDOWN - (Date.now() - last));
  }

  var prevOpen = window.__reqPopOpen;
  window.__reqPopOpen = function () {
    return !!popup || (typeof prevOpen === "function" && prevOpen());
  };

  function close() {
    var finish = done;
    done = null;
    hide();
    if (finish) finish();
  }

  function hide() {
    if (!popup) return;
    var closing = popup;
    popup = null;
    document.removeEventListener("keydown", onKey, true);
    closing.classList.remove("in");
    setTimeout(function () {
      if (closing.parentNode) closing.parentNode.removeChild(closing);
    }, 200);
    try {
      if (popPrev && popPrev.focus) popPrev.focus({ preventScroll: true });
    } catch (_) {}
    popPrev = null;
  }

  function onKey(e) {
    if (!popup) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      var items = [].filter.call(
        popup.querySelectorAll(
          "a[href],button:not([disabled]),input:not([tabindex='-1']):not([type=hidden]),textarea"
        ),
        function (item) {
          return item.offsetParent;
        }
      );

      var first = items[0];
      var last = items[items.length - 1];
      if (!first) return;

      if (!popup.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  function noAutofill(box) {
    box.autocomplete = "off";
    box.setAttribute("data-lpignore", "true");
    box.setAttribute("data-1p-ignore", "");
    box.setAttribute("data-bwignore", "");
    box.setAttribute("data-form-type", "other");
    box.setAttribute("data-protonpass-ignore", "true");
  }

  var byName = null;
  var byLen = -1;

  function norm(text) {
    return String(text || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function findArtist(name) {
    var list = window.FM_ARTISTS;
    if (!name || !list || !list.length) return null;
    if (!byName || byLen !== list.length) {
      byName = {};
      byLen = list.length;
      list.forEach(function (artist) {
        byName[norm(artist[0])] = artist;
      });
    }
    return byName[norm(name)] || null;
  }

  function fileSize(bytes) {
    return bytes >= 1048576
      ? (bytes / 1048576).toFixed(1) + " MB"
      : Math.max(1, Math.round(bytes / 1024)) + " KB";
  }

  function open() {
    if (popup) return;
    popPrev = document.activeElement;
    popup = el("div", "reqpop subpop tdpop");
    var card = el("div", "reqpop-card mx-prof");
    card.setAttribute("open", "");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "tdT");
    card.tabIndex = -1;

    var scroll = el("div", "sub-scroll");
    var title = el("h3", "sub-title");
    title.id = "tdT";
    title.appendChild(el("span", "grad", T("js.td.title", "Request takedown")));

    var msg = el("div", "reqnote reqmsg sub-msg err");
    msg.setAttribute("role", "status");
    msg.setAttribute("aria-live", "polite");
    msg.hidden = true;
    scroll.appendChild(msg);

    /* ---- Picture and name ---- */

    var artist = null;
    var picSeq = 0;
    var top = el("div", "mx-prof-top");
    var picBox = el("div", "mx-prof-pic td-pic");
    var main = el("div", "mx-prof-main");
    var picImg = el("img");
    var bg = el("div", "mx-prof-bg");
    var bgImg = new Image();
    var picBlank;
    picImg.alt = "";
    picImg.hidden = true;
    picImg.draggable = false;
    bgImg.alt = "";
    bg.setAttribute("aria-hidden", "true");
    bg.appendChild(bgImg);
    bg.appendChild(el("i"));
    card.insertBefore(bg, card.firstChild);
    picBox.innerHTML = AVATAR;
    picBlank = picBox.firstChild;
    picBox.appendChild(picImg);

    function showPic(url) {
      picImg.hidden = !url;
      picBlank.style.display = url ? "none" : "";
      if (url) {
        picImg.src = url;
        bgImg.src = url;
      } else {
        picImg.removeAttribute("src");
        bgImg.removeAttribute("src");
      }
      bg.classList.toggle("on", !!url);
    }

    picImg.addEventListener("error", function () {
      showPic("");
    });

    var namerow = el("div", "mx-prof-namerow");
    var user = el("input", "sub-name");
    user.type = "text";
    user.maxLength = 120;
    user.id = "tdUser";
    user.placeholder = T("js.td.user.ph", "Artist name or username");
    user.setAttribute("aria-label", T("js.td.user", "Username"));
    noAutofill(user);
    namerow.appendChild(user);
    main.appendChild(namerow);
    top.appendChild(picBox);
    top.appendChild(main);
    scroll.appendChild(top);

    function sync() {
      var match = findArtist(user.value);
      if (match === artist) return;
      artist = match;
      var seq = ++picSeq;
      showPic("");
      if (match && location.protocol !== "file:" && window.fetch) {
        fetch("/api/artist?name=" + encodeURIComponent(match[0]), { cache: "no-cache" })
          .then(function (res) {
            return res.ok ? res.json() : null;
          })
          .then(function (data) {
            if (seq !== picSeq || !data) return;
            showPic(data.pic || (!data.sp || data.sp === match[4] ? data.img : "") || "");
          })
          .catch(function () {});
      }
    }

    user.addEventListener("input", sync);
    user.addEventListener("change", sync);

    /* ---- Reason and proof ---- */

    var rstrip = el("div", "sub-strip td-reason");
    var reason = el("textarea", "sub-f");
    reason.id = "tdReason";
    reason.maxLength = 2000;
    reason.rows = 5;
    reason.placeholder = T("js.td.reason.ph", "Why should this be taken down?");
    reason.setAttribute("aria-label", T("js.td.reason", "Reason for takedown"));
    noAutofill(reason);
    rstrip.appendChild(reason);
    scroll.appendChild(rstrip);

    var proof = el("input", "td-file");
    proof.type = "file";
    proof.id = "tdProof";
    proof.tabIndex = -1;
    proof.accept = "image/png,image/jpeg,image/webp,image/gif";
    proof.setAttribute("aria-label", T("js.td.proof", "Proof of ownership (image)"));
    var proofRow = el("div", "sub-row mx-menu mx-prof-links td-proofrow");
    var pill = el("a", "sub-pb empty td-pick");
    pill.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M4 15v5h16v-5"/></svg>';
    pill.appendChild(el("span", "", T("js.td.proof.pick", "Proof of ownership")));
    pill.href = "#";
    pill.setAttribute("role", "button");
    proofRow.appendChild(pill);
    var chips = el("div", "sub-chips td-chips");
    var thumb = el("img", "td-thumb");
    thumb.alt = "";
    thumb.hidden = true;
    scroll.appendChild(proof);
    scroll.appendChild(proofRow);
    scroll.appendChild(chips);
    scroll.appendChild(thumb);
    var thumbUrl = "";

    function setThumb(file) {
      if (thumbUrl) {
        try {
          URL.revokeObjectURL(thumbUrl);
        } catch (_) {}
        thumbUrl = "";
      }

      if (file) {
        try {
          thumbUrl = URL.createObjectURL(file);
          thumb.src = thumbUrl;
        } catch (_) {}
      }

      thumb.hidden = !thumbUrl;
      if (!thumbUrl) thumb.removeAttribute("src");
      chips.textContent = "";
      if (file) {
        var chip = el("button", "sub-chip", file.name + " (" + fileSize(file.size) + ")");
        chip.type = "button";
        chip.setAttribute("aria-label", T("js.td.proof.clear", "Remove image"));
        chip.addEventListener("click", function () {
          proof.value = "";
          setThumb(null);
          pill.focus({ preventScroll: true });
        });

        chips.appendChild(chip);
      }

      pill.classList.toggle("typed", !!file);
      pill.classList.toggle("empty", !file);
    }

    function pick(e) {
      e.preventDefault();
      proof.click();
    }

    pill.addEventListener("click", pick);
    pill.addEventListener("keydown", function (e) {
      if (e.key === " ") pick(e);
    });
    proof.addEventListener("change", function () {
      var file = proof.files && proof.files[0];
      if (file && !TYPES.test(file.type)) {
        proof.value = "";
        setThumb(null);
        return say(T("js.td.e.type", "The proof has to be a PNG, JPG, WebP or GIF image."));
      }

      if (file && file.size > MAX_IMAGE) {
        proof.value = "";
        setThumb(null);
        return say(T("js.td.e.size", "That image is too big (4 MB max)."));
      }

      say("");
      setThumb(file || null);
    });

    // honeypot
    var trap = el("input", "sub-f");
    trap.type = "text";
    trap.name = "website";
    trap.tabIndex = -1;
    trap.setAttribute("aria-hidden", "true");
    trap.style.cssText = "position:absolute;left:-9999px;width:1px;height:1px;opacity:0";
    noAutofill(trap);
    scroll.appendChild(trap);

    /* ---- Buttons and sending ---- */

    var btns = el("div", "reqpop-btns sub-btns");
    var send = el("button", "btn btn-primary qbtn qbtn-lit", T("js.td.send", "Send request"));
    send.type = "button";
    var cancel = el("button", "btn btn-ghost qbtn qbtn-dark", T("js.sub.cancel", "Cancel"));
    cancel.type = "button";
    btns.appendChild(send);
    btns.appendChild(cancel);
    card.appendChild(scroll);
    var wrap = el("div", "sub-wrap tdwrap");
    wrap.appendChild(title);
    wrap.appendChild(card);
    wrap.appendChild(btns);
    popup.appendChild(wrap);

    function say(text) {
      msg.textContent = text;
      msg.hidden = !text;
      if (text) msg.scrollIntoView({ block: "nearest" });
    }

    popup.addEventListener("input", function () {
      if (!msg.hidden) say("");
    });

    function showSent() {
      scroll.innerHTML = "";
      wrap.classList.add("sub-sent");
      btns.parentNode.removeChild(btns);
      title.parentNode.removeChild(title);
      setThumb(null);
      var check = el("div", "sub-check", "\u2713");
      check.setAttribute("aria-hidden", "true");
      scroll.appendChild(check);
      var heading = el("h3");
      heading.id = "tdT";
      heading.setAttribute("role", "status");
      heading.appendChild(document.createTextNode(T("js.td.done.a", "Request ")));
      heading.appendChild(el("span", "grad", T("js.td.done.b", "sent!")));
      scroll.appendChild(heading);
      scroll.appendChild(
        el("p", "sub-intro", T("js.td.done.msg", "Thanks, your takedown request will be reviewed."))
      );
      var row = el("div", "reqpop-btns sub-btns");
      var ok = el("button", "btn btn-primary qbtn qbtn-lit", T("js.close", "Close"));
      ok.type = "button";
      ok.addEventListener("click", close);
      row.appendChild(ok);
      wrap.appendChild(row);
      ok.focus({ preventScroll: true });
    }

    function submit() {
      if (busy) return;
      sync();
      var username = user.value.trim();
      var why = reason.value.trim();
      var file = proof.files && proof.files[0];
      if (!username) {
        say(T("js.td.e.user", "Please add a username."));
        return user.focus();
      }
      if (!why) {
        say(T("js.td.e.reason", "Please add a reason for the takedown."));
        return reason.focus();
      }
      var left = wait();
      if (left > 0) {
        return say(
          T("js.sub.e.wait", "Please wait {n}s before sending another submission.", {
            n: Math.ceil(left / 1000),
          })
        );
      }

      if (location.protocol === "file:")
        return say(T("js.sub.e.file", "Submissions only work on the live site."));

      var form = new FormData();
      form.append("username", username);
      form.append("reason", why);
      form.append("website", trap.value);
      if (file) form.append("proof", file, file.name);

      busy = true;
      send.disabled = true;
      send.textContent = T("js.sending", "Sending...");
      say("");
      fetch(endpoint(), { method: "POST", body: form })
        .then(function (res) {
          return res
            .json()
            .catch(function () {
              return {};
            })
            .then(function (data) {
              if (res.ok && data.ok) {
                try {
                  localStorage.setItem(KEY, String(Date.now()));
                } catch (_) {}
                showSent();
              } else {
                say(
                  data.error ||
                    T("js.sub.e.later", "Couldn't send your submission. Try again later.")
                );
              }
            });
        })
        .catch(function () {
          say(
            T("js.sub.e.net", "Couldn't send your submission. Check your connection and try again.")
          );
        })
        .then(function () {
          busy = false;
          send.disabled = false;
          send.textContent = T("js.td.send", "Send request");
        });
    }

    send.addEventListener("click", submit);
    cancel.addEventListener("click", close);
    popup.addEventListener("mousedown", function (e) {
      if (e.target === popup) close();
    });
    document.body.appendChild(popup);
    if (window.__layer)
      done = window.__layer(hide, { base: location.pathname + location.search + location.hash });
    document.addEventListener("keydown", onKey, true);
    void popup.offsetWidth; // so the fade-in runs
    popup.classList.add("in");
    user.focus({ preventScroll: true });
  }

  btn.addEventListener("click", open);
})();
