// The artist link-preview banner (1200 x 630): cover art on the left, then the artist's name, genres and top songs, and the site's logo.
// This file only describes the layout (satori turns it into an SVG, resvg into a PNG: see embed-image.js), so it has no side effects.

export const W = 1200, H = 630;
export const FONT = "Digitalt";
// The title font only has Latin-1 (no curly quotes, dashes, Latin Extended, Japanese...), so text is tidied up and anything it can't draw is left out.
const DRAWABLE = /^[\u0020-\u007e\u00a1-\u00ab\u00ad-\u00b1\u00b4\u00b7\u00b8\u00ba\u00bb\u00bf-\u00ff]*$/;

export const tidy = (s) =>
  String(s || "")
    .replace(/[\u2018\u2019\u201a\u2032]/g, "'").replace(/[\u201c\u201d\u201e\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, "-").replace(/\u2026/g, "...").replace(/[\u00a0\u2009\u202f]/g, " ")
    .replace(/\s+/g, " ").trim();
export const drawable = (s) => DRAWABLE.test(s);
const clip = (s, n) => (s.length > n ? s.slice(0, n - 2).trimEnd() + ".." : s);

const h = (type, style, children, extra) => ({ type, props: { style: { display: "flex", ...style }, children, ...extra } });
const txt = (style, s) => h("div", style, s);

// the star field is the same every time (a fixed pseudo-random sequence), so every banner looks like the same sky
function stars() {
  let x = 20240611;
  const rnd = () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296);
  const out = [];
  for (let i = 0; i < 70; i++) {
    const s = rnd() < 0.15 ? 4 : rnd() < 0.5 ? 3 : 2;
    out.push(h("div", { position: "absolute", left: Math.round(rnd() * W), top: Math.round(rnd() * H), width: s, height: s, borderRadius: s, background: "rgba(255,255,255," + (0.35 + rnd() * 0.5).toFixed(2) + ")" }, ""));
  }
  for (const [sx, sy, r] of [[90, 380, 17], [700, 140, 14], [650, 520, 12], [1110, 70, 11], [330, 560, 11], [960, 300, 9]]) {
    const c = "rgba(255,255,255,0.55)";
    out.push(h("div", { position: "absolute", left: sx - r, top: sy, width: r * 2, height: 2, background: c }, ""));
    out.push(h("div", { position: "absolute", left: sx, top: sy - r, width: 2, height: r * 2 + 2, background: c }, ""));
  }
  return out;
}

// roughly how wide a line of the title font is, as a multiple of its size (the font is narrow): used to pick a name size that fits
const em = (s) => s.length * 0.52;

/* a = { name, genres[], more (number of genres not shown), songs[], pic (data URI or ""), logo (data URI or ""), bg, accent } */
export function bannerNode(a) {
  let name = a.name.toUpperCase();
  const colW = 590;
  let size = 128;
  while (size > 60 && em(name) * size > colW) size -= 4;
  let lines = 1;
  if (em(name) * size > colW) {
    // too long for one line: wrap onto two, shrinking a little, and as a last resort cut the end off
    lines = 2;
    size = 68;
    while (size > 52 && em(name) * size > colW * 1.85) size -= 4;
    const cap = Math.floor((colW * 1.85) / (size * 0.52));
    if (name.length > cap) name = name.slice(0, cap - 2).trimEnd() + "..";
  }

  const chip = (t) =>
    h("div", { border: "2px solid rgba(214,226,255,0.8)", background: "rgba(8,16,70,0.45)", color: "#eef3ff", fontSize: 24, letterSpacing: 1.5, padding: "5px 14px 3px", borderRadius: 3, marginRight: 12, marginBottom: 10 }, t.toUpperCase());
  const chips = a.genres.map(chip);
  if (a.more > 0) chips.push(chip("+" + a.more));

  const cover = h(
    "div",
    { position: "absolute", left: 92, top: 122, width: 398, height: 398, transform: "rotate(-5deg)", padding: 12, background: "#e6edff", borderRadius: 6, boxShadow: "0 0 46px rgba(130,170,255,0.55), 0 20px 36px rgba(0,0,20,0.55)" },
    a.pic
      ? { type: "img", props: { src: a.pic, width: 374, height: 374, style: { width: 374, height: 374, objectFit: "cover" } } }
      : h("div", { width: 374, height: 374, alignItems: "center", justifyContent: "center", background: "linear-gradient(135deg," + a.accent + ",#2bc8d7)", color: "rgba(255,255,255,0.92)", fontSize: 230 }, (a.name.replace(/[^A-Za-z0-9\u00c0-\u00ff]/g, "")[0] || "?").toUpperCase())
  );

  const right = h("div", { position: "absolute", left: 560, top: 112, width: colW, height: 410, flexDirection: "column", justifyContent: "center" }, [
    txt({ color: "#4fd2ea", fontSize: 26, letterSpacing: 3.5, marginBottom: 6 }, "FURRY MUSIC INDEX"),
    txt({ color: "#ffffff", fontSize: size, lineHeight: 0.98, letterSpacing: 1, width: colW, whiteSpace: lines === 2 ? "normal" : "nowrap", maxHeight: lines === 2 ? size * 2.05 : size * 1.1, overflow: "hidden", textShadow: "4px 4px 0 #070c3a, -2px -2px 0 #070c3a, 2px -2px 0 #070c3a, -2px 2px 0 #070c3a, 0 0 22px rgba(120,160,255,0.45)", marginBottom: 22 }, name),
    chips.length ? h("div", { flexWrap: "wrap", width: colW, maxHeight: 50, overflow: "hidden", marginBottom: 14 }, chips) : null,
    a.songs.length ? txt({ color: "#4fd2ea", fontSize: 22, letterSpacing: 3, marginBottom: 6 }, "TOP SONGS") : null,
    a.songs.length ? h("div", { flexWrap: "wrap", width: colW, maxHeight: 82, overflow: "hidden", color: "#ffffff", fontSize: 32, letterSpacing: 1, textShadow: "2px 2px 0 #070c3a" },
      a.songs.flatMap((s, i) => [i ? txt({ color: "#8fa6ff", margin: "0 12px" }, "\u00b7") : null, txt({}, s.toUpperCase())].filter(Boolean))) : null,
  ].filter(Boolean));

  return h(
    "div",
    { position: "relative", width: W, height: H, overflow: "hidden", fontFamily: FONT, background: "linear-gradient(160deg," + a.bgTop + " 0%," + a.bg + " 55%," + a.bgLow + " 100%)" },
    [
      ...stars(),
      h("div", { position: "absolute", left: 18, top: 18, width: W - 36, height: H - 36, border: "2px solid rgba(190,205,255,0.6)", borderRadius: 4 }, ""),
      cover,
      right,
      a.logo ? { type: "img", props: { src: a.logo, width: 262, height: 115, style: { position: "absolute", right: 64, bottom: 46, width: 262, height: 115 } } } : null,
    ].filter(Boolean)
  );
}

/* Picks what goes on the banner from an artist row ([name, genres, ...]) and their profile ({ songs }). Returns null when the name can't be drawn. */
export function bannerData(name, genreText, songList, fmt) {
  const n = tidy(name);
  if (!n || !drawable(n)) return null;
  const all = String(genreText || "").split(",").map((g) => tidy(g)).filter((g) => g && drawable(g)).map(fmt);
  const genres = [];
  let used = 0;
  for (const g of all) {
    const w = g.length * 17 + 56;
    if (genres.length >= 3 || used + w > 560) break;
    genres.push(clip(g, 16)); used += w;
  }
  const songs = [];
  let used2 = 0;
  for (const s of songList || []) {
    const t = clip(tidy(s), 26);
    if (!t || !drawable(t)) continue;
    const w = t.length * 17 + 40;
    if (songs.length >= 3 || (songs.length && used2 + w > 570)) break;
    songs.push(t); used2 += w;
  }
  return { name: n, genres, more: all.length - genres.length, songs };
}
