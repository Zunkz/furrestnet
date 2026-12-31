// What can be in a display name: every written language, numbers, common signs and emoji.
//   tidyName  the name as it is kept: letters in a fancy font become normal ones
//   tidyBio   a text of a few lines, any characters but hidden ones
//   oddIn     what can't be in it: small capitals, upside-down letters, boxes, ornaments,
//             dead scripts and the like

const SCRIPTS =
  "Latin Greek Cyrillic Armenian Hebrew Arabic Syriac Thaana Nko Devanagari Bengali Gurmukhi " +
  "Gujarati Oriya Tamil Telugu Kannada Malayalam Sinhala Thai Lao Tibetan Myanmar Georgian Hangul " +
  "Ethiopic Cherokee Canadian_Aboriginal Khmer Mongolian Hiragana Katakana Bopomofo Han Yi " +
  "Tifinagh Vai Adlam";
const WRITTEN = new RegExp(
  "^(?=[\\p{L}\\p{M}])[" +
    SCRIPTS.split(" ")
      .map((name) => "\\p{Script=" + name + "}")
      .join("") +
    "]$",
  "u"
);
// phonetic, small and turned letters that count as Latin, without the ones languages use
const TURNED =
  /[\u0250\u0251\u0252\u0255\u0258\u025A\u025C-\u025F\u0261\u0262\u0264-\u0267\u026A-\u0271\u0273-\u0282\u0284-\u0289\u028C-\u0291\u0293-\u02AF\u1D00-\u1DBF\u2C60-\u2C7F\uA722-\uA7FF\uAB30-\uAB6F]/;
const SIGNS = new Set(
  " !\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~" + // on every keyboard
    "\u00a1\u00bf\u00ab\u00bb\u00b0\u00b7\u00d7\u20ac\u00a3\u00a5\u00a7" +
    "\u2018\u2019\u201a\u201c\u201d\u201e\u2039\u203a\u2013\u2014\u2022\u2026" +
    "\u02bb\u02bc\u05be\u05f3\u05f4\u060c\u061b\u061f\u0640\u066a\u0964\u0965\u0e2f\u104a\u104b" +
    "\u3001\u3002\u3005\u3006\u3007\u300a\u300b\u300c\u300d\u300e\u300f\u3010\u3011\u301c\u30fb\u30fc\uff5e" +
    "\u2605\u2606\u2661\u2665\u2669\u266a\u266b\u266c\u266d\u266f"
);
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}]/u;
const ACCENT = /[\u0300-\u0333\u0339-\u0345]/; // not the lines through a letter
const NEVER = /[\u5350\u534d]/;

export function tidyName(raw) {
  return (
    String(raw || "")
      // 𝓕𝓾𝓻 and Ｆｕｒ are Fur; an emoji stays what it is
      .replace(/[^\p{Extended_Pictographic}\p{Regional_Indicator}]+/gu, (part) =>
        part.normalize("NFKC")
      )
      .normalize("NFC")
      // hidden and text-flipping characters, but not what holds emoji or Persian words together
      .replace(/[\p{C}\p{Zl}\p{Zp}\u115F\u1160\u3164\uFFA0\u2800]/gu, (one, at, all) =>
        /[\u200C\u200D]/.test(one) && held(all, at) ? one : ""
      )
      .replace(/\p{M}{3,}/gu, "") // stacks of accents that spill over the page
      .replace(/\s+/g, " ")
      .trim()
  );
}

const BIO_LINES = 8;

export function tidyBio(raw) {
  const lines = String(raw || "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\n\P{C}]|[\u115F\u1160\u3164\uFFA0\u2800]/gu, (c) =>
      /[\u200C\u200D]/.test(c) ? c : ""
    )
    .replace(/\p{M}{4,}/gu, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .split("\n");
  // the rest goes on in the last line, so nobody makes the page endless
  return [...lines.slice(0, BIO_LINES - 1), lines.slice(BIO_LINES - 1).join(" ")].join("\n").trim();
}

const held = (text, at) =>
  text[at] === "\u200D"
    ? /[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F]$/u.test(text.slice(0, at)) &&
      /^\p{Extended_Pictographic}/u.test(text.slice(at + 1))
    : /\p{Script=Arabic}$/u.test(text.slice(0, at)) &&
      /^\p{Script=Arabic}/u.test(text.slice(at + 1));

export function oddIn(text) {
  const odd = [];
  let before = "";
  for (const one of text) {
    const fine =
      SIGNS.has(one) ||
      /\p{Nd}/u.test(one) ||
      EMOJI.test(one) ||
      (WRITTEN.test(one) && !TURNED.test(one) && !NEVER.test(one)) ||
      (ACCENT.test(one) && /[\p{L}\p{M}]/u.test(before)) ||
      (one === "\uFE0F" && (EMOJI.test(before) || /[0-9#*]/.test(before))) ||
      (one === "\u20E3" && /[0-9#*\uFE0F]/.test(before)) ||
      one === "\u200D" ||
      one === "\u200C";
    if (!fine && !odd.includes(one)) odd.push(one);
    before = one;
  }
  return odd;
}
