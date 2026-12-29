// Artist names in links: /artist/some-name. Same rule as public/js/features/music.js.
export const slugOf = (name) =>
  String(name || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");

export const artistPathOf = (name) => "artist/" + (slugOf(name) || encodeURIComponent(name));

// How many artists share each slug. "rows" is liveRows().
export function slugCounts(rows) {
  const counts = new Map();
  for (const row of rows.values()) {
    const slug = slugOf(row[0]);
    counts.set(slug, (counts.get(slug) || 0) + 1);
  }
  return counts;
}

// The address the site itself uses: the exact name when another artist has the same slug.
export function artistLink(name, counts) {
  const slug = slugOf(name);
  return "/artist/" + encodeURIComponent(slug && counts.get(slug) < 2 ? slug : name);
}
