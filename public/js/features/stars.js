// Twinkling stars behind the page.
(function () {
  var box = document.createElement("div");
  box.id = "stars";
  box.setAttribute("aria-hidden", "true");

  var count = Math.max(45, Math.min(150, Math.round((innerWidth * innerHeight) / 13000)));
  var colors = ["#fff", "#fff", "#C9F6FE", "#BFC0F8"];
  var html = "";
  var i;

  for (i = 0; i < count; i++) {
    var size = (Math.random() < 0.18 ? 2.4 : Math.random() < 0.5 ? 1.6 : 1.1).toFixed(1);
    var color = colors[i % colors.length];

    html +=
      '<i style="left:' +
      (Math.random() * 100).toFixed(2) +
      "%;top:" +
      (Math.random() * 100).toFixed(2) +
      "%;width:" +
      size +
      "px;height:" +
      size +
      "px;background:" +
      color +
      ";box-shadow:0 0 " +
      (size * 2.5).toFixed(1) +
      "px " +
      color +
      ";--d:" +
      (2.2 + Math.random() * 5).toFixed(2) +
      "s;--l:-" +
      (Math.random() * 8).toFixed(2) +
      's"></i>';
  }

  box.innerHTML = html;
  document.body.insertBefore(box, document.body.firstChild);
})();
