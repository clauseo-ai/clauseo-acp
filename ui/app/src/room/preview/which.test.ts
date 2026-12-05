// The one switch point (which.ts): a PDF previews, a Word document keeps opening in Word until its view joins, every
// other type opens as before; and the types a view takes, or the desktop serves for one, are the desktop's list
// (crates/desktop/src/paper_scheme/read.rs, PREVIEW_TYPES), which two languages cannot share.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { PREVIEWED, previewOf, SERVED_NOT_SHOWN } from "./which.ts";

test.each([
  ["Lease deed.pdf", "pdf"],
  ["evidence/Bank LETTER.PDF", "pdf"],
  ["Notice to quit.docx", "word"],
  ["Old notice.doc", null],
  ["Costs.xlsx", null],
  ["notes.pdf.txt", null],
  ["folder.pdf/readme", null],
  ["pdf", null],
])("%s previews as %s", (path, kind) => {
  expect(previewOf(path)).toBe(kind);
});

test("the types a preview reads are exactly the desktop's", () => {
  const rust = readFileSync(
    new URL("../../../../../crates/desktop/src/paper_scheme/read.rs", import.meta.url),
    "utf8",
  );
  const list = /PREVIEW_TYPES: \[\(&str, &str\); \d+\] = \[([\s\S]*?)\];/.exec(rust)?.[1] ?? "";
  const served = [...list.matchAll(/\(\s*"([a-z]+)",/g)].map((m) => m[1]);
  expect(served.length).toBeGreaterThan(0);
  const sorted = (list: readonly (string | undefined)[]) =>
    [...list].sort((a, b) => (a ?? "").localeCompare(b ?? ""));
  expect(sorted(served)).toEqual(sorted([...PREVIEWED, ...SERVED_NOT_SHOWN]));
});
