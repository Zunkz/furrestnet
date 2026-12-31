// Addresses in a text that is typed or shown. The same as in src/addresses.js.
(function () {
  // "furrest.net/music" is an address too. Endings that are words as well ("read.me") only count
  // with something after them.
  var SURE =
    "com|net|org|io|gg|co|dev|app|xyz|edu|gov|info|cloud|co\\.uk|uk|de|fr|nl|eu|ca|jp|se|dk|fi|pl|ch|es|ru|br|au|nz|ee|moe|pet";
  var MAYBE =
    "me|tv|fm|cc|to|be|it|is|in|at|us|am|ai|my|so|art|live|link|page|site|online|music|band|club|fans|social|store|shop|world|games|space|design|zone";
  var BARE = new RegExp(
    'https?://[^\\s<>"]+|(^|[^\\w@./:#&=-])((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:(?:' +
      SURE +
      ')(?![\\w@-]|\\.\\w)(?:[/?#][^\\s<>"]*)?|(?:' +
      MAYBE +
      ')/[^\\s<>".,!?)][^\\s<>"]*))',
    "gi"
  );

  // the text with "https://" before the addresses that have none
  window.__withHttps = function (text) {
    return String(text || "").replace(BARE, function (all, before, address) {
      return address ? before + "https://" + address : all;
    });
  };
})();
