// Artist names in links: /artist/some-name. Same rule as public/js/features/music.js.
export const slugOf = (name) =>
  String(name || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");

export const artistPathOf = (name) => "artist/" + (slugOf(name) || encodeURIComponent(name));
