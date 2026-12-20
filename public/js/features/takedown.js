(function () {
  var btn = document.getElementById("mxTakedown");
  if (!btn) return;
  var MAX_IMAGE = 4 * 1024 * 1024,
    TYPES = /^image\/(png|jpe?g|webp|gif)$/i,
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

    var user = el("input", "sub-f");
    user.type = "text";
    user.maxLength = 120;
    user.placeholder = T("js.td.user.ph", "Artist name or username");
    noAutofill(user);
    field(scroll, T("js.td.user", "Username"), user, "tdUser", true);

    var reason = el("textarea", "sub-f");
    reason.maxLength = 2000;
    reason.rows = 5;
    reason.placeholder = T("js.td.reason.ph", "Why should this be taken down?");
    noAutofill(reason);
    field(scroll, T("js.td.reason", "Reason for takedown"), reason, "tdReason", true);

    var proofL = el("label", "sub-l", T("js.td.proof", "Proof of ownership (image)"));
    proofL.setAttribute("for", "tdProof");
    scroll.appendChild(proofL);
    var proof = el("input", "td-file");
    proof.type = "file";
    proof.id = "tdProof";
    proof.accept = "image/png,image/jpeg,image/webp,image/gif";
    var pick = el("div", "td-pick");
    var pickBtn = el("button", "btn btn-ghost qbtn qbtn-dark td-pickbtn", T("js.td.proof.pick", "Choose image"));
    pickBtn.type = "button";
    var picked = el("span", "td-picked", T("js.td.proof.none", "No image chosen"));
    var clear = el("button", "td-clear", "\u00d7");
    clear.type = "button";
    clear.hidden = true;
    clear.setAttribute("aria-label", T("js.td.proof.clear", "Remove image"));
    pick.appendChild(pickBtn);
    pick.appendChild(picked);
    pick.appendChild(clear);
    scroll.appendChild(proof);
    scroll.appendChild(pick);
    var thumb = el("img", "td-thumb");
    thumb.alt = "";
    thumb.hidden = true;
    scroll.appendChild(thumb);
    var thumbUrl = "";
    function setThumb(f) {
      if (thumbUrl) { try { URL.revokeObjectURL(thumbUrl); } catch (_) {} thumbUrl = ""; }
      if (f) { try { thumbUrl = URL.createObjectURL(f); thumb.src = thumbUrl; } catch (_) {} }
      thumb.hidden = !thumbUrl;
      if (!thumbUrl) thumb.removeAttribute("src");
      picked.textContent = f ? f.name + " (" + size(f.size) + ")" : T("js.td.proof.none", "No image chosen");
      clear.hidden = !f;
    }
    pickBtn.addEventListener("click", function () { proof.click(); });
    clear.addEventListener("click", function () { proof.value = ""; setThumb(null); });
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
