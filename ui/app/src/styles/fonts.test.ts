import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

// The faces, by the sha256 of each file in public/fonts. A changed or added font file fails here until its hash is
// recorded on purpose. The Anek files came from the Anek release the design was approved on, with the Devanagari
// face's metric fixes. Carlito and PT Sans (the Word preview's stand-ins for Calibri and Aptos, declared in
// room/preview/word/word-view.css) are Google Fonts' latin and latin-ext files of each family's four styles; Caladea
// (for Cambria) is the Chrome OS core fonts' release, cut to the same two ranges, since Google Fonts' later Caladea
// is narrower than Cambria.
const FACES: Record<string, string> = {
  "Caladea-Bold-latin-ext.woff2":
    "eb8390af6f9198b3283dddf018b38226aeb4d501f5eeec942036bad1148e2a41",
  "Caladea-Bold-latin.woff2": "9b1850adbb4e1458f5269a5a4031e882b777a1e76149e437abc7160dd17db30c",
  "Caladea-BoldItalic-latin-ext.woff2":
    "b66eaa7f6f9abbafd2492fcc845af0256da46fe4780def6abf8fbcc79c93c18e",
  "Caladea-BoldItalic-latin.woff2":
    "28270afe972b0a3801195aa988d8e41d4b1d2bdf78bde6c937f9fc35f430544e",
  "Caladea-Italic-latin-ext.woff2":
    "2d0c6f1b60fcaa8d77ee01b75698fa802c90888885e0ba6ab97e9ca1ecae9328",
  "Caladea-Italic-latin.woff2": "cdaf5e2715ced81cc6eb81215ad752af6af0591e19640d082d0a9a8472b25281",
  "Caladea-Regular-latin-ext.woff2":
    "8ad7466b845c5d210332f078f711439a164b43067cb06393b962e2b4fa82e39e",
  "Caladea-Regular-latin.woff2": "ef621e2520e41b71a9406524bda3d8a3e59611183f6ca781fdc6578e8154f4e0",
  "AnekLatin-var-latin.woff2": "99c0f2f774792af80ebde21c1b83743f3a32761474eac25c261eea90e1b581f2",
  "AnekLatin-var-latin-ext.woff2":
    "8fa33be6be56691748703c3198cf09d1373c54d34f21b4980164049666ed9ef3",
  "AnekDevanagari-var-devanagari.woff2":
    "04c5b4f109c124a20aa45ec221ad5dcae085198c80f656a3ca6c4c2846ef3668",
  "Carlito-Bold-latin-ext.woff2":
    "3a1a33c3f2a8d1b98f01f867a73a2085ada27df402678a4cd6d1f5016edcf670",
  "Carlito-Bold-latin.woff2": "3943703a3d692300418f3958be8eff99dd1aa5e5334eac6a9ea9285b07931012",
  "Carlito-BoldItalic-latin-ext.woff2":
    "e2c4da3f36204cdc3cc256e277e3bfc8e411ab36cb075e91c5267be6a4eb65a9",
  "Carlito-BoldItalic-latin.woff2":
    "ba98689c6aef50b79f0460db7b5356d3513e5cb7c20b99e7ff65c2ec3e0889a3",
  "Carlito-Italic-latin-ext.woff2":
    "5b56c6287f1d3f4879e1eb1ada2576bc417e90e9569571332188dab4ea72f1b6",
  "Carlito-Italic-latin.woff2": "75d9ba43c7d0db564d83302949b7cf5227da59e3747587b181aecfc48a433e02",
  "Carlito-Regular-latin-ext.woff2":
    "9691734199298cca3ceda3f6971824ac28a23d208b7fcb47028f41a7f52ac88f",
  "Carlito-Regular-latin.woff2": "e1bd1446e398916b97b3bb073491d4ff13fe334a0bef7c40aafc01beac2bd5f7",
  "PTSans-Bold-latin-ext.woff2": "94a9333684b6f860dfd07dff784428fc20b448b0f8986fe0bf53acda0fdbffff",
  "PTSans-Bold-latin.woff2": "38d3aa3b6c9ccdc9af1bc44aacdecdffb11be2ce4febaa1e93eed68b612243fd",
  "PTSans-BoldItalic-latin-ext.woff2":
    "fc9b0102380fbc087ac0170fae2a729d4f48120ca33a841470b3debe6557c8e3",
  "PTSans-BoldItalic-latin.woff2":
    "d42f17fa9370fcab056ceae141a24e6fb7e79a9e0ff25c9a8caab7d26bf720c2",
  "PTSans-Italic-latin-ext.woff2":
    "9a6043702e6d0140510ba518f2b329541d12cc842bd5b2e877409d33e006a263",
  "PTSans-Italic-latin.woff2": "9f8b910d2a205364fa203d6a542069a36e501a108e5c3cc919b8985eafd1cf17",
  "PTSans-Regular-latin-ext.woff2":
    "707577b546ffdc2403e67f16f4aa538adf998a2aca3493fce499caf11976d2c6",
  "PTSans-Regular-latin.woff2": "5f81586551e5053bf4206d763f65ebbf2e49b7525cb996eeeeba4a53a8af461a",
};
/** The faces fonts.css loads; the rest are the Word preview's. */
const APP_FACES = Object.keys(FACES).filter((f) => f.startsWith("Anek"));
/** Each carried face's licence, shipped beside it and kept in LICENSES/. */
const DOC_LICENCES: Record<string, string> = {
  "OFL-carlito.txt": "OFL-1.1-carlito.txt",
  "OFL-ptsans.txt": "OFL-1.1-ptsans.txt",
  "LICENSE-caladea.txt": "Apache-2.0-caladea.txt",
};
/** The Anek licence, shipped with the faces so the built app carries it; LICENSES/ is its home. */
const NOTICE = "OFL.txt";
const FONTS = new URL("../../public/fonts/", import.meta.url);
const LICENCE = new URL("../../../../LICENSES/OFL-1.1-anek.txt", import.meta.url);
const sha = (url: URL) => createHash("sha256").update(readFileSync(url)).digest("hex");

test("public/fonts holds exactly the recorded faces and their licence", () => {
  expect(readdirSync(FONTS).sort()).toEqual(
    [...Object.keys(FACES), NOTICE, ...Object.keys(DOC_LICENCES)].sort(),
  );
});

test.each(Object.entries(FACES))("%s is the recorded file", (file, hash) => {
  expect(sha(new URL(file, FONTS))).toBe(hash);
});

test("fonts.css loads only the recorded faces, as files from the app's own origin", () => {
  const css = readFileSync(new URL("./fonts.css", import.meta.url), "utf8");
  const urls = [...css.matchAll(/url\(["']?([^"')]*)["']?\)/g)].map((m) => m[1]);
  expect(urls.length).toBe(5);
  for (const u of urls) expect(APP_FACES.map((f) => `/fonts/${f}`)).toContain(u);
});

test("the Word preview's sheet loads every Carlito, PT Sans and Caladea file, and only those", () => {
  const css = readFileSync(new URL("../room/preview/word/word-view.css", import.meta.url), "utf8");
  const urls = [...css.matchAll(/url\(["']?([^"')]*)["']?\)/g)]
    .map((m) => m[1] ?? "")
    .sort((a, b) => a.localeCompare(b));
  const doc = Object.keys(FACES).filter((f) => !f.startsWith("Anek"));
  expect(urls).toEqual(doc.map((f) => `/fonts/${f}`).sort((a, b) => a.localeCompare(b)));
});

test.each(Object.entries(DOC_LICENCES))(
  "%s is LICENSES/%s, byte for byte, and an open licence",
  (shipped, kept) => {
    const home = new URL(`../../../../LICENSES/${kept}`, import.meta.url);
    expect(readFileSync(home, "utf8")).toMatch(
      kept.startsWith("OFL")
        ? /SIL OPEN FONT LICENSE Version 1\.1/
        : /Apache License\s+Version 2\.0/,
    );
    expect(sha(new URL(shipped, FONTS))).toBe(sha(home));
  },
);

test("the Anek licence is recorded with the repo's other licences", () => {
  expect(readFileSync(LICENCE, "utf8")).toContain("SIL OPEN FONT LICENSE Version 1.1");
});

test("the licence shipped with the faces is LICENSES/' copy, byte for byte", () => {
  expect(sha(new URL(NOTICE, FONTS))).toBe(sha(LICENCE));
});
