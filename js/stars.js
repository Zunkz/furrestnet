/* ============================================================
   Stars: the twinkling star field behind the pages.
   ============================================================ */

(function () {
  var box = document.createElement("div");
  box.id = "stars";
  box.setAttribute("aria-hidden", "true");
  var n = Math.max(
      45,
      Math.min(150, Math.round((innerWidth * innerHeight) / 13000)),
    ),
    col = ["#fff", "#fff", "#C9F6FE", "#BFC0F8"],
    h = "",
    i;
  for (i = 0; i < n; i++) {
    var sz = (
        Math.random() < 0.18 ? 2.4 : Math.random() < 0.5 ? 1.6 : 1.1
      ).toFixed(1),
      c = col[i % col.length];
    h +=
      '<i style="left:' +
      (Math.random() * 100).toFixed(2) +
      "%;top:" +
      (Math.random() * 100).toFixed(2) +
      "%;width:" +
      sz +
      "px;height:" +
      sz +
      "px;background:" +
      c +
      ";box-shadow:0 0 " +
      (sz * 2.5).toFixed(1) +
      "px " +
      c +
      ";--d:" +
      (2.2 + Math.random() * 5).toFixed(2) +
      "s;--l:-" +
      (Math.random() * 8).toFixed(2) +
      's"></i>';
  }
  box.innerHTML = h;
  document.body.insertBefore(box, document.body.firstChild);
})();
