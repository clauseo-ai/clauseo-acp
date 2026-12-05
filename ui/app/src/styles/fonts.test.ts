import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

// The faces, by the sha256 of each file in public/fonts. A changed or added font file fails here until its hash is
// recorded on purpose. The Anek files came from the Anek release the design was approved on, with the Devanagari
// face's metric fixes. Carlito and Caladea (the Word preview's stand-ins for Calibri and Cambria, declared in
// room/preview/word/word-view.css) are Google Fonts' latin and latin-ext files of each family's four styles.
const FACES: Record<string, string> = {
  "AnekLatin-var-latin.woff2": "99c0f2f774792af80ebde21c1b83743f3a32761474eac25c261eea90e1b581f2",
  "AnekLatin-var-latin-ext.woff2":
    "8fa33be6be56691748703c3198cf09d1373c54d34f21b4980164049666ed9ef3",
  "AnekDevanagari-var-devanagari.woff2":
    "04c5b4f109c124a20aa45ec221ad5dcae085198c80f656a3ca6c4c2846ef3668",
  "Caladea-Bold-latin-ext.woff2":
    "b54bb1726fa1c6da4a1927f6cfdc606fad134dac805c6f66809af7cd7d12da21",
  "Caladea-Bold-latin.woff2": "d194dd15b80f8bf375961774ae918fc5ac4b5f79423ab4f8452025db12f2cd6d",
  "Caladea-BoldItalic-latin-ext.woff2":
    "1b6ba7233ae4e3fe3e071aad0232746d783dfc8079809aafcd0fd9ec77a3d17d",
  "Caladea-BoldItalic-latin.woff2":
    "06b466440368d198360e0ae9e82ba5965c8e9c0a7a3f501628664345e8e015f6",
  "Caladea-Italic-latin-ext.woff2":
    "7312869ac6d6580f046a0c95ebbfe02834cc8a74c3d9e516112a7fe02dbfc06c",
  "Caladea-Italic-latin.woff2": "190e6a69c5cc85d17c30e01402453af378b24fa8384ec1c86805977f362c4ee9",
  "Caladea-Regular-latin-ext.woff2":
    "5920182d67d8f99ff7e3bb0da692cafa66ec8e7e6ce510ea233230ef60e19abc",
  "Caladea-Regular-latin.woff2": "f888be2ef5578de28d56093313ab9cd256a9b2f352e54bd6f23dfbff48c8d13c",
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
};
/** The faces fonts.css loads; the rest are the Word preview's. */
const APP_FACES = Object.keys(FACES).filter((f) => f.startsWith("Anek"));
/** Each carried face's licence, shipped beside it and kept in LICENSES/. */
const DOC_LICENCES: Record<string, string> = {
  "OFL-carlito.txt": "OFL-1.1-carlito.txt",
  "OFL-caladea.txt": "OFL-1.1-caladea.txt",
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

test("the Word preview's sheet loads every Carlito and Caladea file, and only those", () => {
  const css = readFileSync(new URL("../room/preview/word/word-view.css", import.meta.url), "utf8");
  const urls = [...css.matchAll(/url\(["']?([^"')]*)["']?\)/g)]
    .map((m) => m[1] ?? "")
    .sort((a, b) => a.localeCompare(b));
  const doc = Object.keys(FACES).filter((f) => !f.startsWith("Anek"));
  expect(urls).toEqual(doc.map((f) => `/fonts/${f}`).sort((a, b) => a.localeCompare(b)));
});

test.each(Object.entries(DOC_LICENCES))(
  "%s is LICENSES/%s, byte for byte, and the OFL",
  (shipped, kept) => {
    const home = new URL(`../../../../LICENSES/${kept}`, import.meta.url);
    expect(readFileSync(home, "utf8")).toContain("SIL OPEN FONT LICENSE Version 1.1");
    expect(sha(new URL(shipped, FONTS))).toBe(sha(home));
  },
);

test("the Anek licence is recorded with the repo's other licences", () => {
  expect(readFileSync(LICENCE, "utf8")).toContain("SIL OPEN FONT LICENSE Version 1.1");
});

test("the licence shipped with the faces is LICENSES/' copy, byte for byte", () => {
  expect(sha(new URL(NOTICE, FONTS))).toBe(sha(LICENCE));
});
