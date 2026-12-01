// Paths in a composer's words (paths.ts): full, home-relative and Windows paths, quoted or not, with spaces, their
// candidates the longest first; and what is no path: links, "and/or", a slash alone, a one-part path.
import { expect, test } from "vitest";
import { CANDIDATES_MAX, namesComputerPlace, pathsIn } from "./paths.ts";

const candidates = (text: string) => pathsIn(text).map((f) => f.candidates.map((c) => c.path));

test("a pasted path alone is its one candidate", () => {
  expect(candidates("/Users/mehra/Desktop/Lease.pdf")).toEqual([
    ["/Users/mehra/Desktop/Lease.pdf"],
  ]);
  expect(candidates("~/Downloads/Notice.docx")).toEqual([["~/Downloads/Notice.docx"]]);
  expect(candidates("C:\\Users\\Mehra\\Desktop\\Lease.pdf")).toEqual([
    ["C:\\Users\\Mehra\\Desktop\\Lease.pdf"],
  ]);
  expect(candidates("\\\\fileserver\\cases\\Sharma")).toEqual([["\\\\fileserver\\cases\\Sharma"]]);
});

test("in a sentence, each run up to a space is a candidate, the longest first, the sentence's marks trimmed", () => {
  expect(candidates("Summarise /Users/mehra/Desktop/Smith v Jones/Lease.pdf for me.")).toEqual([
    [
      "/Users/mehra/Desktop/Smith v Jones/Lease.pdf for me",
      "/Users/mehra/Desktop/Smith v Jones/Lease.pdf for",
      "/Users/mehra/Desktop/Smith v Jones/Lease.pdf",
      "/Users/mehra/Desktop/Smith v",
      "/Users/mehra/Desktop/Smith",
    ],
  ]);
});

test("a quoted path is exactly what the quotes hold, straight or curly", () => {
  expect(candidates('Read "/Users/mehra/Smith v Jones/Lease.pdf" please')).toEqual([
    ["/Users/mehra/Smith v Jones/Lease.pdf"],
  ]);
  expect(candidates("Read “~/Desktop/Smith v Jones” please")).toEqual([
    ["~/Desktop/Smith v Jones"],
  ]);
});

test("a Terminal-escaped space is a space, and two paths are two", () => {
  expect(candidates("/Users/mehra/Smith\\ v\\ Jones")).toEqual([["/Users/mehra/Smith v Jones"]]);
  const two = pathsIn("Compare ~/A/one.pdf\nwith ~/B/two.pdf");
  expect(two.map((f) => f.candidates[f.candidates.length - 1]?.path)).toEqual([
    "~/A/one.pdf",
    "~/B/two.pdf",
  ]);
});

test("links, slashes inside words, a slash alone and one-part paths are no path", () => {
  for (const text of [
    "see https://indiankanoon.org/doc/123/",
    "the lessor and/or the lessee",
    "a / b",
    "/tmp",
    "Rs 5/- per page",
    "",
  ])
    expect(candidates(text), text).toEqual([]);
});

test("a long line gives at most the candidate limit", () => {
  const text = `/Users/mehra/x ${"w ".repeat(30)}`;
  expect(pathsIn(text)[0]?.candidates.length).toBe(CANDIDATES_MAX);
});

test("words naming a place on the computer with no path ask for the hint; with a path, the offer stands instead", () => {
  expect(namesComputerPlace("Use the lease on my desktop")).toBe(true);
  expect(namesComputerPlace("the folder in my Downloads")).toBe(true);
  expect(namesComputerPlace("this folder on my computer")).toBe(true);
  expect(namesComputerPlace("the lease in this matter")).toBe(false);
  expect(namesComputerPlace("the lease on my desktop: ~/Desktop/Lease.pdf")).toBe(false);
});

test("each candidate names the run of the words it stands for, a quoted one with its quotes", () => {
  const text = 'Read "~/Desk/Lease.pdf" and /Users/m/Notes.docx.';
  const [quoted, bare] = pathsIn(text);
  const q = quoted?.candidates[0];
  expect(q && text.slice(q.from, q.to)).toBe('"~/Desk/Lease.pdf"');
  const b = bare?.candidates[bare.candidates.length - 1];
  expect(b && text.slice(b.from, b.to)).toBe("/Users/m/Notes.docx");
});
