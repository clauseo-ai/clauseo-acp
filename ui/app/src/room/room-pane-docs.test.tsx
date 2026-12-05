// @vitest-environment happy-dom
// Documents as tabs of the right-hand pane (room-pane.tsx, preview/doc-tabs.ts): each its name, cut in the middle when
// long, beside Documents; the head's close names and closes the one in front (the keyboard's way), the tab's own
// close the one it stands on (a pointer's); a live tab's view keeps its state while another is in front, and one
// out of the live set is taken off the page.
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { RoomScopeProvider } from "@clauseo/components/clauseo/room-scope-provider.tsx";
import { useRoom } from "@clauseo/components/clauseo/room-scope.ts";
import { RoomPane, type DocShown } from "./room-pane.tsx";
import type { PaneTab } from "./thread/helper-pane.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement | null = null;
let root: Root | null = null;
const closedFiles: string[] = [];
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = host = null;
  closedFiles.length = 0;
});

/** A view with state of its own: how many presses it took. */
function View({ name }: { name: string }) {
  const [n, setN] = useState(0);
  return (
    <button type="button" data-testid={`view-${name}`} onClick={() => setN(n + 1)}>
      {n}
    </button>
  );
}

const LONG = "Statement of claim against the respondent, final version for filing.pdf";

function Pane({ start }: { start: PaneTab }) {
  const { nodes } = useRoom();
  const [tab, setTab] = useState<PaneTab>(start);
  const [docs, setDocs] = useState<DocShown[]>([
    { file: "a", name: "Lease deed.pdf", live: true, panel: <View name="a" /> },
    { file: "b", name: LONG, live: true, panel: <View name="b" /> },
    { file: "c", name: "Old.pdf", live: false, panel: <View name="c" /> },
  ]);
  return (
    <aside className="room-pane" ref={nodes.slot("pane")}>
      <RoomPane
        count={2}
        papers={<div data-testid="papers" />}
        shown={null}
        tab={tab}
        onTab={setTab}
        onClose={() => {}}
        slot={() => {}}
        docs={docs}
        onCloseDoc={(file) => {
          closedFiles.push(file);
          setDocs((d) => d.filter((x) => x.file !== file));
          setTab("papers");
        }}
      />
    </aside>
  );
}

async function mount(start: PaneTab) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root?.render(
      <RoomScopeProvider>
        <Pane start={start} />
      </RoomScopeProvider>,
    ),
  );
  return host;
}

const tabs = (el: HTMLElement) => [...el.querySelectorAll('[role="tab"]')];

test("each document is a tab beside Documents, a long name cut in the middle", async () => {
  const el = await mount("doc:a");
  const names = tabs(el).map((t) => t.textContent);
  expect(names[0]).toContain("Documents");
  expect(names[1]).toBe("Lease deed.pdf");
  expect(names[2]).toContain("…");
  expect(names[2]?.endsWith("filing.pdf")).toBe(true);
  expect(el.querySelector('[role="tablist"]')?.getAttribute("aria-label")).toBe(
    "Documents and open files",
  );
});

test("the head's close names and closes the document in front", async () => {
  const el = await mount("doc:b");
  const close = el.querySelector<HTMLButtonElement>('[data-testid="doc-close"]');
  expect(close?.getAttribute("aria-label")).toBe(`Close ${LONG}`);
  await act(async () => close?.click());
  expect(closedFiles).toEqual(["b"]);
});

test("a tab's own close closes that tab, not the one in front", async () => {
  const el = await mount("doc:a");
  const marks = el.querySelectorAll<HTMLElement>('[data-testid="doc-tab-close"]');
  await act(async () => marks[1]?.click());
  expect(closedFiles).toEqual(["b"]);
});

test("a live tab's view keeps its state while another is in front; one out of the live set leaves the page", async () => {
  const el = await mount("doc:a");
  await act(async () => el.querySelector<HTMLButtonElement>('[data-testid="view-a"]')?.click());
  await act(async () => (tabs(el)[2] as HTMLElement).click());
  expect(el.querySelector('[data-testid="view-a"]')?.textContent).toBe("1");
  expect(el.querySelector('[data-testid="view-c"]')).toBeNull();
  await act(async () => (tabs(el)[1] as HTMLElement).click());
  expect(el.querySelector('[data-testid="view-a"]')?.textContent).toBe("1");
});

test("a row that holds every tab shows no menu of them", async () => {
  // happy-dom lays nothing out: the row's widths are equal, so nothing overflows
  const el = await mount("doc:a");
  expect(el.querySelector('[data-testid="doc-menu"]')).toBeNull();
});

test("closing the document in front from the head leaves the focus in the pane, not on the page's body", async () => {
  const el = await mount("doc:b");
  const close = el.querySelector<HTMLButtonElement>('[data-testid="doc-close"]');
  close?.focus();
  await act(async () => close?.click());
  expect(closedFiles).toEqual(["b"]);
  expect(document.activeElement).not.toBe(document.body);
  expect(el.contains(document.activeElement)).toBe(true);
});
