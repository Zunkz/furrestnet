/* ============================================================
   Character counter for the request box.
   ============================================================ */

/* character counter for the request box */
(function () {
  var t = document.getElementById("rr-links"),
    c = document.getElementById("rr-cc"),
    m = document.getElementById("rrModal");
  if (!t || !c) return;
  var max = +t.getAttribute("maxlength") || 900;
  function u() {
    var n = t.value.length;
    c.textContent = n + " / " + max + (n >= max ? " \u00B7 limit reached" : "");
    c.classList.toggle("warn", n >= max * 0.9 && n < max);
    c.classList.toggle("full", n >= max);
  }
  t.addEventListener("input", u);
  /* the request script clears the box after sending without firing an input event, so refresh when the "sent" popup opens */
  if (window.MutationObserver && m)
    new MutationObserver(u).observe(m, {
      attributes: true,
      attributeFilter: ["class"],
    });
  u();
})();
