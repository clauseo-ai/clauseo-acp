// Characters in Word's symbol fonts. A file stores a Symbol, Wingdings or Webdings character as a private-use code
// (U+F020 to U+F0FF) meant for that font. Where the computer has the font, it is drawn in it, exactly. Where it does
// not, the characters whose Unicode equivalent is certain are drawn as that; a bullet otherwise falls back to the plain
// bullet, never a guess; any other character is left for the font that has it.

/** The fonts that draw private-use codes. */
export const isSymbolFont = (ff: string | undefined): boolean =>
  ff !== undefined && /^(symbol|wingdings( [23])?|webdings)$/i.test(ff.trim());

const GREEK_UPPER = "ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ";
const GREEK_LOWER = "αβχδεφγηιϕκλμνοπθρστυϖωξψζ";

/** The Adobe Symbol encoding, for the characters a contract uses. */
const SYMBOL: Readonly<Record<number, string>> = {
  0x2d: "−",
  0x5c: "∴",
  0x5e: "⊥",
  0xa2: "′",
  0xa3: "≤",
  0xa5: "∞",
  0xa7: "♣",
  0xa8: "♦",
  0xa9: "♥",
  0xaa: "♠",
  0xac: "←",
  0xad: "↑",
  0xae: "→",
  0xaf: "↓",
  0xb0: "°",
  0xb1: "±",
  0xb2: "″",
  0xb3: "≥",
  0xb4: "×",
  0xb7: "•",
  0xb8: "÷",
  0xb9: "≠",
  0xbb: "≈",
  0xbc: "…",
  0xc6: "∅",
  0xc7: "∩",
  0xc8: "∪",
  0xce: "∈",
  0xcf: "∉",
  0xd0: "∠",
  0xd2: "®",
  0xd3: "©",
  0xd4: "™",
  0xd6: "√",
  0xe2: "®",
  0xe3: "©",
  0xe4: "™",
  0xe5: "∑",
  0xf2: "∫",
};

/** Wingdings characters whose Unicode equivalents are certain. */
const WINGDINGS: Readonly<Record<number, string>> = {
  0x6c: "●",
  0x6e: "■",
  0x6f: "□",
  0x71: "❑",
  0x75: "◆",
  0x76: "❖",
  0xa7: "▪",
  0xd8: "➢",
  0xfb: "✗",
  0xfc: "✓",
  0xfd: "☒",
  0xfe: "☑",
};

function mapped(code: number, font: string): string | undefined {
  const c = code - 0xf000;
  if (/^symbol$/i.test(font)) {
    if (c >= 0x41 && c <= 0x5a) return GREEK_UPPER[c - 0x41];
    if (c >= 0x61 && c <= 0x7a) return GREEK_LOWER[c - 0x61];
    return SYMBOL[c];
  }
  if (/^wingdings$/i.test(font)) return WINGDINGS[c];
  return undefined;
}

/** `text` in symbol font `font` as the page draws it: as it is where `has(font)`, else mapped; a bullet that maps to
 * nothing is the plain bullet. */
export function symbolText(
  text: string,
  font: string,
  has: (font: string) => boolean,
  bullet: boolean,
): string {
  if (has(font)) return text;
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0xf020 || code > 0xf0ff) {
      out += ch;
      continue;
    }
    out += mapped(code, font) ?? (bullet ? "•" : ch);
  }
  return out;
}
