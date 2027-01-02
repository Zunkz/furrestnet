// The site theme someone picked in their settings: "", "light", "dark" or "oled" (css/themes.css). It is saved
// with their account; the browser remembers it so that the page opens in it right away.
(function () {
  var KEY = "furrest-look";
  var BARS = { light: "#f5f5f7", dark: "#121213", oled: "#000000" }; // the browser's bar
  var bar = document.querySelector('meta[name="theme-color"]');
  var usual = bar && bar.content;

  function saved() {
    try {
      return localStorage.getItem(KEY) || "";
    } catch (_) {
      return "";
    }
  }

  // "keep": remember it. Without "look" it goes back to the remembered one
  window.__look = function (look, keep) {
    if (look === undefined) look = saved();
    if (!BARS[look]) look = "";
    if (keep)
      try {
        if (look) localStorage.setItem(KEY, look);
        else localStorage.removeItem(KEY);
      } catch (_) {}
    if (look) document.documentElement.setAttribute("data-look", look);
    else document.documentElement.removeAttribute("data-look");
    if (bar) bar.content = BARS[look] || usual;
  };
  window.__look();
})();
