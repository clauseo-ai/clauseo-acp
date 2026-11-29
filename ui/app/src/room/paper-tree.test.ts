// The papers list's tree (paper-tree.ts): folders from the paths, folders first at each level, counts at any depth, a
// folder Clauseo couldn't open standing alone, and which folders open of themselves.
import { afterEach, expect, test } from "vitest";
import type { PaperSummary } from "../transport/protocol.ts";
import type { Papers } from "./host-next.ts";
import {
  forgetOpenFolders,
  keepOpenFolders,
  keptOpenFolders,
  openOfItself,
  paperTree,
  type TreeNode,
} from "./paper-tree.ts";
import { FOLDER_PAPERS } from "./probe-helpers.ts";
import { wallItems } from "./wall-away.ts";

afterEach(forgetOpenFolders);

const paper = (n: number, path: string): PaperSummary =>
  ({ file: `f${n}`, path, size: 1, modified: 1 }) as PaperSummary;
const papersOf = (paths: readonly string[], unread: string[] = []): Papers =>
  ({
    papers: paths.map((p, i) => paper(i, p)),
    skipped: [],
    unread,
    place: { kind: "local" },
  }) as unknown as Papers;
const names = (nodes: readonly TreeNode[]): string[] =>
  nodes.map((n) => (n.kind === "file" ? n.name : `${n.name}/ ${n.files}`));

test("the transfer pricing matter: seven folders first, then its loose files, each counting what it holds", () => {
  const tree = paperTree(wallItems(papersOf(FOLDER_PAPERS)));
  expect(names(tree)).toEqual([
    "01 Group Structure/ 2",
    "02 Financial Statements/ 10",
    "03 Intercompany Transactions/ 1",
    "04 Functional Analysis/ 1",
    "05 Benchmark Studies/ 4",
    "06 IP Register/ 1",
    "07 Templates/ 1",
    "Engagement letter.pdf",
    "Instructions from the client.docx",
  ]);
  const financial = tree[1]!;
  expect(financial.kind === "folder" && names(financial.children)).toEqual([
    "Annual Reports/ 2",
    "Entity Financials/ 8",
  ]);
  // 22 files: past the small matter's twelve, so nothing opens of itself
  expect(openOfItself(tree)).toEqual([]);
});

test("a small matter opens every folder; a folder alone at its level opens in a large one", () => {
  const small = paperTree(
    wallItems(papersOf(["Drafts/Reply.docx", "Drafts/Old/Notice.pdf", "Plaint.pdf"])),
  );
  expect(openOfItself(small)).toEqual(["Drafts", "Drafts/Old"]);
  const large = paperTree(wallItems(papersOf(FOLDER_PAPERS.map((p) => `Freshworks/${p}`))));
  expect(openOfItself(large)).toEqual(["Freshworks"]);
});

test("a folder Clauseo couldn't open stands as a folder with nothing in it, and never opens of itself", () => {
  const tree = paperTree(wallItems(papersOf(["Plaint.pdf"], ["Annexures"])));
  expect(tree.map((n) => n.kind)).toEqual(["folder", "file"]);
  const annexures = tree[0]!;
  expect(annexures.kind === "folder" && annexures.away?.kind).toBe("away");
  expect(annexures.kind === "folder" && annexures.files).toBe(0);
  expect(openOfItself(tree)).toEqual([]);
});

test("paths on either separator make the same folders", () => {
  const tree = paperTree(wallItems(papersOf(["Drafts\\Reply.docx", "Drafts/Notice.pdf"])));
  expect(names(tree)).toEqual(["Drafts/ 2"]);
});

test("the lawyer's open folders are kept per matter; none chosen is null, not an empty choice", () => {
  expect(keptOpenFolders("m1")).toBeNull();
  keepOpenFolders("m1", new Set());
  expect(keptOpenFolders("m1")).toEqual(new Set());
  expect(keptOpenFolders("m2")).toBeNull();
});
