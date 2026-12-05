// The composer's papers as chip text (composer-papers.ts): a chip's text is its icon's room, its name (cut in the
// middle when long, its spaces unbreakable) and its ×'s room; what leaves the field is the `@` token the menu always
// wrote, so the wire is as before; words given back come back as chips only for the papers they carry; two papers of
// one name get two chip texts.
import { expect, test } from "vitest";
import type { MentionItem } from "./composer.tsx";
import {
  CHIP_LEAD,
  CHIP_TAIL,
  FieldPapers,
  chipLabel,
  graphemes,
  isChipText,
} from "./composer-papers.ts";

const lease: MentionItem = { id: "f-1", label: "Lease deed.pdf", text: "Lease deed.pdf" };
const notice: MentionItem = { id: "f-2", label: "Notice.pdf", text: "Pleadings/Notice.pdf" };
const other: MentionItem = { id: "f-3", label: "Notice.pdf", text: "Notice.pdf" };

test("a chip's text: room for the icon, the name with its spaces unbreakable, room for the ×", () => {
  const papers = new FieldPapers();
  const chip = papers.textOf(lease);
  expect(chip).toBe(`${CHIP_LEAD}Lease deed.pdf${CHIP_TAIL}`);
  expect(isChipText(chip)).toBe(true);
  expect(isChipText("Lease deed.pdf")).toBe(false);
  // the same paper keeps its text
  expect(papers.textOf({ ...lease })).toBe(chip);
  expect(papers.item(chip)).toBe(lease);
});

test("a long name loses letters from its middle, never its end and extension", () => {
  expect(chipLabel("Lease deed.pdf")).toBe("Lease deed.pdf");
  const cut = chipLabel("Statement of claim in the matter of Sharma final.pdf");
  expect(graphemes(cut)).toHaveLength(28);
  expect(cut.endsWith(" final.pdf")).toBe(true);
  expect(cut).toContain("…");
});

test("what leaves the field is the menu's @ token; nothing else changes, and words with no chip are given back", () => {
  const papers = new FieldPapers();
  const value = `compare ${papers.textOf(lease)} with ${papers.textOf(notice)} please`;
  expect(papers.toWire(value)).toBe('compare @"Lease deed.pdf" with @Pleadings/Notice.pdf please');
  expect(papers.inText(value)).toEqual([lease, notice]);
  const plain = 'see @"Lease deed.pdf" and 2 000';
  expect(papers.toWire(plain)).toBe(plain);
  expect(new FieldPapers().toWire(value)).toBe(value);
});

test("words given back come back as chips for the papers they carry, and only for those", () => {
  const papers = new FieldPapers();
  const wire = 'compare @"Lease deed.pdf" with @Pleadings/Notice.pdf and @"Lease deed.pdf"x';
  const shown = papers.toChips(wire, [lease]);
  const chip = papers.textOf(lease);
  expect(shown).toBe(`compare ${chip} with @Pleadings/Notice.pdf and @"Lease deed.pdf"x`);
  expect(papers.toWire(shown)).toBe(wire);
  expect(papers.toChips(wire, undefined)).toBe(wire);
});

test("two papers of one name get two chip texts, each going as its own path", () => {
  const papers = new FieldPapers();
  const a = papers.textOf(notice);
  const b = papers.textOf(other);
  expect(a).not.toBe(b);
  expect(papers.toWire(`${a} ${b}`)).toBe("@Pleadings/Notice.pdf @Notice.pdf");
});

test("a chip with words or another chip right against it still goes with its paper, its token standing alone on the wire", () => {
  const papers = new FieldPapers();
  const a = papers.textOf(lease);
  const b = papers.textOf(notice);
  // punctuation typed right after a chip: the field still shows the chip, so its paper goes, and a space keeps the
  // token whole (`@Pleadings/Notice.pdf,` would read as a path ending in a comma)
  expect(papers.inText(`see ${a}, and ${b}.`)).toEqual([lease, notice]);
  expect(papers.toWire(`see ${a}, and ${b}.`)).toBe(
    'see @"Lease deed.pdf" , and @Pleadings/Notice.pdf .',
  );
  // two chips with no space between, and words typed against a chip's start
  expect(papers.inText(`${a}${b}`)).toEqual([lease, notice]);
  expect(papers.toWire(`${a}${b}`)).toBe('@"Lease deed.pdf" @Pleadings/Notice.pdf');
  expect(papers.toWire(`(${a})`)).toBe('( @"Lease deed.pdf" )');
  // the words as they go come back as the same chips, and go the same way again
  const wire = papers.toWire(`see ${a}, and ${b}.`);
  expect(papers.toWire(papers.toChips(wire, [lease, notice]))).toBe(wire);
});
