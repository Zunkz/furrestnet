(function () {
  var btn = document.getElementById("mxTakedown");
  if (!btn) return;
  var MAX_IMAGE = 4 * 1024 * 1024,
    TYPES = /^image\/(png|jpe?g|webp|gif)$/i,
    AVATAR = '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#cbd5dc"/><path d="M50 18c-9 0-16 6-16 19 0 9 6 14 16 14s16-5 16-14c0-13-7-19-16-19z" fill="#677686"/><path d="M20 100c4-17 17-28 30-28s26 11 30 28z" fill="#677686"/></svg>',
    COOLDOWN = 30000,
    KEY = "furrest-td-last",
    pop = null,
    popPrev = null,
    busy = false,
    done = null;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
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
    return !!pop || (typeof prevOpen === "function" && prevOpen());
  };

  function close() {
    var d = done;
    done = null;
    hide();
    if (d) d();
  }
  function hide() {
    if (!pop) return;
    var p = pop;
    pop = null;
    document.removeEventListener("keydown", onKey, true);
    p.classList.remove("in");
    setTimeout(function () {
      if (p.parentNode) p.parentNode.removeChild(p);
    }, 200);
    try {
      if (popPrev && popPrev.focus) popPrev.focus({ preventScroll: true });
    } catch (_) {}
    popPrev = null;
  }
  function onKey(e) {
    if (!pop) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      var items = [].filter.call(pop.querySelectorAll("a[href],button:not([disabled]),input:not([tabindex='-1']):not([type=hidden]),textarea"), function (x) { return x.offsetParent; }),
        first = items[0],
        last = items[items.length - 1];
      if (!first) return;
      if (!pop.contains(document.activeElement)) {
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

  function field(wrap, label, node, id, required) {
    var l = el("label", "sub-l", label);
    l.setAttribute("for", id);
    if (required) l.appendChild(el("span", "td-req", " *"));
    node.id = id;
    wrap.appendChild(l);
    wrap.appendChild(node);
    return node;
  }
  function noAutofill(i) {
    i.autocomplete = "off";
    i.setAttribute("data-lpignore", "true");
    i.setAttribute("data-1p-ignore", "");
    i.setAttribute("data-bwignore", "");
    i.setAttribute("data-form-type", "other");
    i.setAttribute("data-protonpass-ignore", "true");
  }
  var byName = null,
    byLen = -1;
  function norm(n) {
    return String(n || "").replace(/\s+/g, " ").trim().toLowerCase();
  }
  function findArtist(n) {
    var list = window.FM_ARTISTS;
    if (!n || !list || !list.length) return null;
    if (!byName || byLen !== list.length) {
      byName = {};
      byLen = list.length;
      list.forEach(function (r) {
        byName[norm(r[0])] = r;
      });
    }
    return byName[norm(n)] || null;
  }
  function size(n) {
    return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
  }

  function open() {
    if (pop) return;
    popPrev = document.activeElement;
    pop = el("div", "reqpop subpop tdpop");
    var card = el("div", "reqpop-card mx-prof");
    card.setAttribute("open", "");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "tdT");
    card.tabIndex = -1;
    var scroll = el("div", "sub-scroll");
    var h = el("h3", "sub-title");
    h.id = "tdT";
    h.appendChild(el("span", "grad", T("js.td.title", "Request takedown")));
    var msg = el("div", "reqnote reqmsg sub-msg err");
    msg.setAttribute("role", "status");
    msg.setAttribute("aria-live", "polite");
    msg.hidden = true;
    scroll.appendChild(msg);

    var cur = null, picSeq = 0;
    var top = el("div", "mx-prof-top"), pic = el("div", "mx-prof-pic td-pic"), main = el("div", "mx-prof-main");
    var pimg = el("img"), bg = el("div", "mx-prof-bg"), bgi = new Image(), psvg;
    pimg.alt = "";
    pimg.hidden = true;
    pimg.draggable = false;
    bgi.alt = "";
    bg.setAttribute("aria-hidden", "true");
    bg.appendChild(bgi);
    bg.appendChild(el("i"));
    card.insertBefore(bg, card.firstChild);
    pic.innerHTML = AVATAR;
    psvg = pic.firstChild;
    pic.appendChild(pimg);
    function showPic(u) {
      pimg.hidden = !u;
      psvg.style.display = u ? "none" : "";
      if (u) { pimg.src = u; bgi.src = u; } else { pimg.removeAttribute("src"); bgi.removeAttribute("src"); }
      bg.classList.toggle("on", !!u);
    }
    pimg.addEventListener("error", function () { showPic(""); });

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
    top.appendChild(pic);
    top.appendChild(main);
    scroll.appendChild(top);

    function sync() {
      var r = findArtist(user.value);
      if (r === cur) return;
      cur = r;
      var sq = ++picSeq;
      showPic("");
      if (r && location.protocol !== "file:" && window.fetch) {
        fetch("/api/artist?name=" + encodeURIComponent(r[0]), { cache: "no-cache" })
          .then(function (res) { return res.ok ? res.json() : null; })
          .then(function (d) {
            if (sq !== picSeq || !d) return;
            showPic(d.pic || (!d.sp || d.sp === r[4] ? d.img : "") || "");
          })
          .catch(function () {});
      }
    }
    user.addEventListener("input", sync);
    user.addEventListener("change", sync);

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
    var prow = el("div", "sub-row mx-menu mx-prof-links td-proofrow");
    var pill = el("a", "sub-pb empty td-pick");
    pill.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M4 15v5h16v-5"/></svg>';
    pill.appendChild(el("span", "", T("js.td.proof.pick", "Proof of ownership")));
    pill.href = "#";
    pill.setAttribute("role", "button");
    prow.appendChild(pill);
    var chips = el("div", "sub-chips td-chips");
    var thumb = el("img", "td-thumb");
    thumb.alt = "";
    thumb.hidden = true;
    scroll.appendChild(proof);
    scroll.appendChild(prow);
    scroll.appendChild(chips);
    scroll.appendChild(thumb);
    var thumbUrl = "";
    function setThumb(f) {
      if (thumbUrl) { try { URL.revokeObjectURL(thumbUrl); } catch (_) {} thumbUrl = ""; }
      if (f) { try { thumbUrl = URL.createObjectURL(f); thumb.src = thumbUrl; } catch (_) {} }
      thumb.hidden = !thumbUrl;
      if (!thumbUrl) thumb.removeAttribute("src");
      chips.textContent = "";
      if (f) {
        var c = el("button", "sub-chip", f.name + " (" + size(f.size) + ")");
        c.type = "button";
        c.setAttribute("aria-label", T("js.td.proof.clear", "Remove image"));
        c.addEventListener("click", function () { proof.value = ""; setThumb(null); pill.focus({ preventScroll: true }); });
        chips.appendChild(c);
      }
      pill.classList.toggle("typed", !!f);
      pill.classList.toggle("empty", !f);
    }
    function pick(e) { e.preventDefault(); proof.click(); }
    pill.addEventListener("click", pick);
    pill.addEventListener("keydown", function (e) { if (e.key === " ") pick(e); });
    proof.addEventListener("change", function () {
      var f = proof.files && proof.files[0];
      if (f && !TYPES.test(f.type)) { proof.value = ""; setThumb(null); return say(T("js.td.e.type", "The proof has to be a PNG, JPG, WebP or GIF image.")); }
      if (f && f.size > MAX_IMAGE) { proof.value = ""; setThumb(null); return say(T("js.td.e.size", "That image is too big (4 MB max).")); }
      say("");
      setThumb(f || null);
    });

    // honeypot: real visitors never see or fill this
    var trap = el("input", "sub-f");
    trap.type = "text";
    trap.name = "website";
    trap.tabIndex = -1;
    trap.setAttribute("aria-hidden", "true");
    trap.style.cssText = "position:absolute;left:-9999px;width:1px;height:1px;opacity:0";
    noAutofill(trap);
    scroll.appendChild(trap);

    var btns = el("div", "reqpop-btns sub-btns");
    var send = el("button", "btn btn-primary qbtn qbtn-lit", T("js.td.send", "Send request"));
    send.type = "button";
    var cancel = el("button", "btn btn-ghost qbtn qbtn-dark", T("js.sub.cancel", "Cancel"));
    cancel.type = "button";
    btns.appendChild(send);
    btns.appendChild(cancel);
    card.appendChild(scroll);
    var wrap = el("div", "sub-wrap tdwrap");
    wrap.appendChild(h);
    wrap.appendChild(card);
    wrap.appendChild(btns);
    pop.appendChild(wrap);

    function say(t) {
      msg.textContent = t;
      msg.hidden = !t;
      if (t) msg.scrollIntoView({ block: "nearest" });
    }
    pop.addEventListener("input", function () { if (!msg.hidden) say(""); });
    function showSent() {
      scroll.innerHTML = "";
      wrap.classList.add("sub-sent");
      btns.parentNode.removeChild(btns);
      h.parentNode.removeChild(h);
      setThumb(null);
      var ck = el("div", "sub-check", "\u2713");
      ck.setAttribute("aria-hidden", "true");
      scroll.appendChild(ck);
      var t = el("h3");
      t.id = "tdT";
      t.setAttribute("role", "status");
      t.appendChild(document.createTextNode(T("js.td.done.a", "Request ")));
      t.appendChild(el("span", "grad", T("js.td.done.b", "sent!")));
      scroll.appendChild(t);
      scroll.appendChild(el("p", "sub-intro", T("js.td.done.msg", "Thanks, your takedown request will be reviewed.")));
      var b = el("div", "reqpop-btns sub-btns");
      var c = el("button", "btn btn-primary qbtn qbtn-lit", T("js.close", "Close"));
      c.type = "button";
      c.addEventListener("click", close);
      b.appendChild(c);
      wrap.appendChild(b);
      c.focus({ preventScroll: true });
    }
    function submit() {
      if (busy) return;
      sync();
      var u = user.value.trim(), r = reason.value.trim(), f = proof.files && proof.files[0];
      if (!u) return say(T("js.td.e.user", "Please add a username.")), user.focus();
      if (!r) return say(T("js.td.e.reason", "Please add a reason for the takedown.")), reason.focus();
      var w = wait();
      if (w > 0) return say(T("js.sub.e.wait", "Please wait {n}s before sending another submission.", { n: Math.ceil(w / 1000) }));
      if (location.protocol === "file:") return say(T("js.sub.e.file", "Submissions only work on the live site."));
      var fd = new FormData();
      fd.append("username", u);
      fd.append("reason", r);
      fd.append("website", trap.value);
      if (f) fd.append("proof", f, f.name);
      busy = true;
      send.disabled = true;
      send.textContent = T("js.sending", "Sending...");
      say("");
      fetch(endpoint(), { method: "POST", body: fd })
        .then(function (res) {
          return res
            .json()
            .catch(function () { return {}; })
            .then(function (d) {
              if (res.ok && d.ok) {
                try { localStorage.setItem(KEY, String(Date.now())); } catch (_) {}
                showSent();
              } else say(d.error || T("js.sub.e.later", "Couldn't send your submission. Try again later."));
            });
        })
        .catch(function () {
          say(T("js.sub.e.net", "Couldn't send your submission. Check your connection and try again."));
        })
        .then(function () {
          busy = false;
          send.disabled = false;
          send.textContent = T("js.td.send", "Send request");
        });
    }
    send.addEventListener("click", submit);
    cancel.addEventListener("click", close);
    pop.addEventListener("mousedown", function (e) {
      if (e.target === pop) close();
    });
    document.body.appendChild(pop);
    if (window.__layer) done = window.__layer(hide, { base: location.pathname + location.search + location.hash });
    document.addEventListener("keydown", onKey, true);
    void pop.offsetWidth;
    pop.classList.add("in");
    user.focus({ preventScroll: true });
  }
  btn.addEventListener("click", open);
})();
