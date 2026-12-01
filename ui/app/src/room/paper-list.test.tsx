// @vitest-environment happy-dom
// The papers list's ids (paper-list.tsx): a folder's path never stands raw in an id. Each open folder's group takes a
// DOM-safe id of its own, distinct for paths that differ only in a space or a quote, and its press's aria-controls
// finds it; a folder Clauseo couldn't open takes its own id (wall-away.ts), and its aria-describedby finds its why.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { RoomScopeProvider } from "@clauseo/components/clauseo/room-scope-provider.tsx";
import { PaperTree } from "./paper-list.tsx";
import type { TreeFolder, TreeNode } from "./paper-tree.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const folder = (path: string, over: Partial<TreeFolder> = {}): TreeFolder => ({
  kind: "folder",
  path,
  name: path.split("/").at(-1) ?? path,
  children: [],
  files: 0,
  away: null,
  ...over,
});

async function mount(nodes: readonly TreeNode[], open: readonly string[]) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root?.render(
      <RoomScopeProvider>
        <PaperTree
          nodes={nodes}
          open={new Set(open)}
          onToggle={() => {}}
          file={() => null}
          awayFolder={() => ({ line: "Not opened", tip: "Clauseo couldn't look inside." })}
          label="Documents"
        />
      </RoomScopeProvider>,
    ),
  );
}

/** An id the page can name in a selector or an IDREF list: no space, quote, slash or other path character. */
const SAFE = /^[\w:«»-]+$/;

test("an open folder's group takes a safe id of its own, never its path, and its press controls it", async () => {
  const paths = [`Court "filings" 2024`, `Court "filings" 2024/Annex A`, "a b", "a_b", "a/b"];
  await mount(
    [
      folder(paths[0]!, { children: [folder(paths[1]!)] }),
      folder(paths[2]!),
      folder(paths[3]!),
      folder("a", { children: [folder(paths[4]!)] }),
    ],
    [...paths, "a"],
  );
  const presses = [...host!.querySelectorAll<HTMLElement>("button.paper-fold")];
  const ids = presses.map((b) => b.getAttribute("aria-controls") ?? "");
  expect(ids).toHaveLength(6);
  for (const [i, id] of ids.entries()) {
    expect(id, presses[i]!.dataset["path"]).toMatch(SAFE);
    const group = document.getElementById(id);
    expect(group?.tagName).toBe("UL");
    // the group the press controls is the one under its own folder
    expect(group?.parentElement).toBe(presses[i]!.parentElement);
  }
  expect(new Set(ids).size).toBe(ids.length);
});

test("a folder Clauseo couldn't open takes its own id, and its why is found by it", async () => {
  const path = `Court "filings" 2024`;
  await mount([folder(path, { away: { kind: "away", id: "away-0", path, folder: true } })], []);
  const line = host!.querySelector<HTMLElement>("li.paper-folder")!;
  expect(line.id).toMatch(SAFE);
  expect(line.id).toMatch(/paper-away-0$/);
  const press = line.querySelector<HTMLElement>("button.paper-fold")!;
  const why = document.getElementById(press.getAttribute("aria-describedby") ?? "");
  expect(why?.textContent).toBe("Clauseo couldn't look inside.");
});
