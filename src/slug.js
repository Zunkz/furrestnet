// The readable form of an artist's name used in links: /artist/some-name. Same rule as in public/js/features/music.js.
export const slugOf = (n) => String(n || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
export const artistPathOf = (n) => "artist/" + (slugOf(n) || encodeURIComponent(n));
