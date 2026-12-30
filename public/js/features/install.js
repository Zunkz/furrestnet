// "Install app" in the phone menu: puts the site on the home screen. What the app looks like is in
// src/manifest.js. Not shown on computers and not in the app itself.
(function () {
  var pill = document.getElementById("pill");
  var A = window.__account;
  var phone = matchMedia(window.FURREST_MOBILE_MQ || "(max-width:640px)");
  var agent = navigator.userAgent;
  var offer = null; // Chrome's own window
  var link = null;

  if (!pill || !A || navigator.standalone || matchMedia("(display-mode: standalone)").matches)
    return;

  function add(run) {
    if (link) return;
    link = A.el("a", "navlink nav-install", "Install app");
    link.href = "#";
    link.setAttribute("role", "button");
    link.addEventListener("click", function (e) {
      e.preventDefault();
      run();
    });
    pill.appendChild(link);
  }

  function steps(list) {
    var box = A.dialog("Install app");
    var rows = A.el("ol", "in-steps");
    list.forEach(function (step) {
      rows.appendChild(A.el("li", "", step));
    });
    box.appendChild(rows);
  }

  window.addEventListener("beforeinstallprompt", function (e) {
    if (!phone.matches) return; // on a computer it is in the address bar
    e.preventDefault();
    offer = e;
    add(function () {
      if (!offer) return;
      offer.prompt();
      offer = null; // it works once, the browser sends a new one
    });
    link.hidden = false;
  });
  window.addEventListener("appinstalled", function () {
    if (link) link.hidden = true;
  });

  // these have no window of their own; inside other apps it isn't possible at all
  var apple =
    /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
  if (apple && /Safari\//.test(agent))
    add(function () {
      steps(["Tap Share", "Tap Add to Home Screen", "Tap Add"]);
    });
  else if (/Android/.test(agent) && /Firefox\//.test(agent))
    add(function () {
      steps(["Open the browser\u2019s menu", "Tap Add app to Home screen", "Tap Add"]);
    });
})();
