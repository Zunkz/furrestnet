// "furrest.net/music" is an address too. Endings that are words as well ("read.me") only count
// with something after them.
const SURE =
  "com|net|org|io|gg|co|dev|app|xyz|edu|gov|info|cloud|co\\.uk|uk|de|fr|nl|eu|ca|jp|se|dk|fi|pl|ch|es|ru|br|au|nz|ee|moe|pet";
const MAYBE =
  "me|tv|fm|cc|to|be|it|is|in|at|us|am|ai|my|so|art|live|link|page|site|online|music|band|club|fans|social|store|shop|world|games|space|design|zone";
const BARE = new RegExp(
  'https?://[^\\s<>"]+|(?<![\\w@./:#&=-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:(?:' +
    SURE +
    ')(?![\\w@-]|\\.\\w)(?:[/?#][^\\s<>"]*)?|(?:' +
    MAYBE +
    ')/[^\\s<>".,!?)][^\\s<>"]*)',
  "gi"
);

/* The text with "https://" before the addresses that have none.
   The same as in public/js/features/addresses.js */
export const withHttps = (text) =>
  String(text || "").replace(BARE, (one) => (/^https?:\/\//i.test(one) ? one : "https://" + one));
