// The papers list's tree, pure, for paper-list.tsx and its tests: the wall's items (wall-away.ts, in the host's order)
// placed under the folders their paths name, as Finder's list view shows a folder. At each level the folders come
// first, then the files, each in the host's order. A folder counts every file under it, at any depth, papers and files
// only online alike; a folder Clauseo couldn't open (unread) stands as a folder of its own with nothing in it and no
// count, since what it holds isn't known. Which folders stand open is the lawyer's, kept per matter for as long as the
// window lives (keptOpenFolders); with none kept, a small matter (12 files or fewer) opens every folder, and a larger one
// opens only a folder alone at its level, so a matter whose papers all sit in one folder shows them at once.
import type { WallItem } from "./wall-away.ts";

/** A file on the list: a paper, or one only online, with its name (the path's last part). */
export type TreeFile = { readonly kind: "file"; readonly item: WallItem; readonly name: string };

/** A folder on the list: its path from the matter's folder, its name, what it holds, and how many files under it. */
export type TreeFolder = {
  readonly kind: "folder";
  readonly path: string;
  readonly name: string;
  readonly children: readonly TreeNode[];
  readonly files: number;
  /** A folder Clauseo couldn't open (unread): the item that says so, and nothing in it. */
  readonly away: WallItem | null;
};

export type TreeNode = TreeFile | TreeFolder;

/** A path's parts, on either separator. */
const partsOf = (path: string): string[] => path.split(/[\\/]/).filter((p) => p !== "");

type Building = {
  path: string;
  name: string;
  folders: Map<string, Building>;
  files: TreeFile[];
  away: WallItem | null;
};

const building = (path: string, name: string): Building => ({
  path,
  name,
  folders: new Map(),
  files: [],
  away: null,
});

/** The folder at `parts` under `root`, made on the way where it isn't yet. */
function folderAt(root: Building, parts: readonly string[]): Building {
  let at = root;
  for (const name of parts) {
    let next = at.folders.get(name);
    if (next === undefined) {
      next = building(at.path === "" ? name : `${at.path}/${name}`, name);
      at.folders.set(name, next);
    }
    at = next;
  }
  return at;
}

function done(b: Building): TreeNode[] {
  const folders = [...b.folders.values()].map((f): TreeFolder => {
    const children = done(f);
    return {
      kind: "folder",
      path: f.path,
      name: f.name,
      children,
      files: children.reduce((n, c) => n + (c.kind === "file" ? 1 : c.files), 0),
      away: f.away,
    };
  });
  return [...folders, ...b.files];
}

/** The wall's items as a tree: folders first at each level, then files, each in the order they came. */
export function paperTree(items: readonly WallItem[]): TreeNode[] {
  const root = building("", "");
  for (const item of items) {
    const path = item.kind === "paper" ? item.paper.path : item.path;
    const parts = partsOf(path);
    if (parts.length === 0) continue;
    if (item.kind === "away" && item.folder) {
      folderAt(root, parts).away = item;
      continue;
    }
    folderAt(root, parts.slice(0, -1)).files.push({ kind: "file", item, name: parts.at(-1)! });
  }
  return done(root);
}

/** Whether the tree has any folder: a list without one is a plain list of files. */
export const hasFolders = (nodes: readonly TreeNode[]): boolean =>
  nodes.some((n) => n.kind === "folder");

/** How many files a list may hold and still open every folder of itself: a small matter shows all its papers, a large
 * one its top level, folded. */
export const ALL_OPEN_UP_TO = 12;

/** Every folder's path, at any depth, but those Clauseo couldn't open. */
const allFolders = (nodes: readonly TreeNode[]): string[] =>
  nodes.flatMap((n) =>
    n.kind === "folder" && n.away === null ? [n.path, ...allFolders(n.children)] : [],
  );

/** How many files the list holds, at any depth. */
const filesIn = (nodes: readonly TreeNode[]): number =>
  nodes.reduce((n, c) => n + (c.kind === "file" ? 1 : c.files), 0);

/** The folders that open of themselves: every one, while the list holds ALL_OPEN_UP_TO files or fewer; else each one
 * alone at its level (no file or folder beside it), down from the top while each level holds that one folder alone. */
export function openOfItself(nodes: readonly TreeNode[]): string[] {
  if (filesIn(nodes) <= ALL_OPEN_UP_TO) return allFolders(nodes);
  const out: string[] = [];
  let level = nodes;
  while (level.length === 1 && level[0]!.kind === "folder" && level[0]!.away === null) {
    out.push(level[0]!.path);
    level = level[0]!.children;
  }
  return out;
}

/** The folders each matter's list has open, by matter, for as long as the window lives: switching matters and back
 * finds the list as it was left. */
const kept = new Map<string, ReadonlySet<string>>();

/** The open folders the lawyer chose for a matter's list, or null while they have chosen none: the list then opens
 * those that open of themselves (openOfItself), again as its papers change. */
export function keptOpenFolders(matter: string): ReadonlySet<string> | null {
  return kept.get(matter) ?? null;
}

/** Keeps a matter's open folders. */
export function keepOpenFolders(matter: string, open: ReadonlySet<string>): void {
  kept.set(matter, open);
}

/** Forgets every matter's open folders (the tests start each from none). */
export function forgetOpenFolders(): void {
  kept.clear();
}
