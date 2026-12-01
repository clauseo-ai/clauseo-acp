// @vitest-environment happy-dom
// The right-hand pane (room-pane.tsx): the papers stand in one panel, the same element with or without a helper's
// tabs and kept, hidden, while the helper's tab is in front, so a helper opening, a tab's press or the close never
// builds the list again and what it holds keeps its state; each tab keeps where the pane stood scrolled in it; alone,
// the papers are no tab panel and no tab stop; the close's press gives the focus to the papers, or with none listed to
// the helper's line. With an interactive view put beside, a third tab: alone means no helper and no view; the view's
// panel is kept as the papers' is, its scroll place kept by its name; the helper's close beside a view still gives the
// focus to the papers.
import { act, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { RoomScopeProvider } from "@clauseo/components/clauseo/room-scope-provider.tsx";
import { useRoom } from "@clauseo/components/clauseo/room-scope.ts";
import { RoomPane } from "./room-pane.tsx";
import type { HelperShown, PaneTab } from "./thread/helper-pane.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement | null = null;
let root: Root | null = null;
/** How many times the papers mounted. */
let mounts = 0;
/** The pane's state, set from the test as the room sets it. */
let set: {
  shown: (s: HelperShown | null) => void;
  tab: (t: PaneTab) => void;
  view: (v: { title: string; name: string } | null) => void;
} | null = null;

const helper = (id: string): HelperShown => ({
  id,
  stream: "thread:one",
  paged: new Map(),
  task: `Trace ${id}`,
  fold: false,
});

/** Papers with state of their own: how many presses they took. */
function Papers() {
  const [n, setN] = useState(() => {
    mounts++;
    return 0;
  });
  return (
    <button type="button" data-testid="papers" onClick={() => setN(n + 1)}>
      {n}
    </button>
  );
}

function Pane({ listed }: { listed: boolean }) {
  const { nodes } = useRoom();
  const [shown, setShown] = useState<HelperShown | null>(null);
  const [tab, setTab] = useState<PaneTab>("papers");
  const [view, setView] = useState<{ title: string; name: string } | null>(null);
  useEffect(() => {
    set = { shown: setShown, tab: setTab, view: setView };
  }, []);
  const front =
    (tab === "helper" && shown === null) || (tab === "view" && view === null) ? "papers" : tab;
  return (
    <>
      {/* the helper's line in the answer, as the thread draws it */}
      <div className="helper-card" data-entry-id="h1">
        <button type="button" className="helper-open" />
      </div>
      <aside className="room-pane" ref={nodes.slot("pane")}>
        <RoomPane
          count={listed ? 3 : null}
          papers={listed ? <Papers /> : null}
          shown={shown}
          tab={front}
          onTab={setTab}
          onClose={() => {
            setShown(null);
            setTab("papers");
          }}
          slot={() => {}}
          view={view}
          viewPanel={<div data-testid="view-panel">{view?.title}</div>}
          onCloseView={() => {
            setView(null);
            setTab("papers");
          }}
        />
      </aside>
    </>
  );
}

async function mount(listed = true) {
  mounts = 0;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root?.render(
      <RoomScopeProvider>
        <Pane listed={listed} />
      </RoomScopeProvider>,
    ),
  );
}

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  set = null;
});

const one = (sel: string) => host?.querySelector<HTMLElement>(sel) ?? null;
const papers = () => one("[data-testid='papers']");
const tabs = () => [...(host?.querySelectorAll<HTMLElement>("[role='tab']") ?? [])];
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click());
const open = (id: string) =>
  act(async () => {
    set?.shown(helper(id));
    set?.tab("helper");
  });
const pane = () => one("aside.room-pane")!;
const scrollTo = async (top: number) => {
  pane().scrollTop = top;
  await act(async () => pane().dispatchEvent(new Event("scroll")));
};

test("the papers keep their element and their state across a helper opening, a tab's press and the close", async () => {
  await mount();
  const first = papers();
  await click(first);
  await click(first);
  expect(first?.textContent).toBe("2");
  await open("h1");
  expect(papers()).toBe(first);
  // behind the helper's tab, hidden and kept
  expect(first?.closest("[hidden]")).not.toBeNull();
  await click(tabs()[0]);
  expect(papers()).toBe(first);
  expect(first?.closest("[hidden]")).toBeNull();
  await click(tabs()[1]);
  await click(one("[data-testid='helper-close']"));
  expect(papers()).toBe(first);
  expect(first?.textContent).toBe("2");
  expect(mounts).toBe(1);
});

test("alone, the papers are no tab panel and no tab stop; beside a helper, a tab's panel", async () => {
  await mount();
  const panel = papers()?.parentElement;
  expect(panel?.hasAttribute("role")).toBe(false);
  expect(panel?.getAttribute("tabindex")).toBe("-1");
  expect(panel?.hasAttribute("aria-labelledby")).toBe(false);
  await open("h1");
  expect(panel?.getAttribute("role")).toBe("tabpanel");
  await click(tabs()[0]);
  expect(document.getElementById(panel?.getAttribute("aria-labelledby") ?? "")).toBe(tabs()[0]);
});

test("the close's press gives the focus to the papers, never to the page's body", async () => {
  await mount();
  await open("h1");
  const close = one("[data-testid='helper-close']");
  close?.focus();
  expect(document.activeElement).toBe(close);
  await click(close);
  expect(one("[data-testid='helper-close']")).toBeNull();
  expect(document.activeElement).toBe(papers()?.parentElement);
});

test("with no papers listed, the close's press gives the focus back to the helper's line it came from", async () => {
  await mount(false);
  await open("h1");
  const close = one("[data-testid='helper-close']");
  close?.focus();
  await click(close);
  expect(one("aside.room-pane")?.childElementCount).toBe(0);
  expect(document.activeElement).toBe(one(".helper-card[data-entry-id='h1'] > .helper-open"));
});

test("each tab keeps where the pane stood scrolled in it; a helper opened again starts at its top", async () => {
  await mount();
  await scrollTo(300);
  await open("h1");
  expect(pane().scrollTop).toBe(0);
  await scrollTo(40);
  await click(tabs()[0]);
  expect(pane().scrollTop).toBe(300);
  await click(tabs()[1]);
  expect(pane().scrollTop).toBe(40);
  await click(one("[data-testid='helper-close']"));
  expect(pane().scrollTop).toBe(300);
  await open("h1");
  expect(pane().scrollTop).toBe(0);
});

const putBeside = (name: string) =>
  act(async () => {
    set?.view({ title: `Chronology ${name}`, name });
    set?.tab("view");
  });

test("beside a view alone, the papers are a tab's panel; alone means no helper and no view", async () => {
  await mount();
  const panel = papers()?.parentElement;
  await putBeside("views/a.html");
  expect(tabs().map((t) => t.textContent)).toEqual([
    "Documents 3",
    "View: Chronology views/a.html",
  ]);
  expect(panel?.getAttribute("role")).toBe("tabpanel");
  expect(one("[role='tablist']")?.getAttribute("aria-label")).toBe("Documents and the view");
  await click(one("[data-testid='view-close']"));
  expect(tabs()).toHaveLength(0);
  expect(panel?.hasAttribute("role")).toBe(false);
  expect(papers()?.parentElement).toBe(panel);
});

test("the view's panel is kept while the papers are in front, and its tab keeps its scroll place by its name", async () => {
  await mount();
  await scrollTo(300);
  await putBeside("views/a.html");
  const viewPanel = one("[data-testid='view-panel']");
  expect(pane().scrollTop).toBe(0);
  await scrollTo(120);
  await click(tabs()[0]);
  expect(pane().scrollTop).toBe(300);
  expect(one("[data-testid='view-panel']")).toBe(viewPanel);
  expect(viewPanel?.closest("[hidden]")).not.toBeNull();
  await click(tabs()[1]);
  expect(pane().scrollTop).toBe(120);
  // another view by another name starts at its top; the view closed and put beside again too
  await putBeside("views/b.html");
  expect(pane().scrollTop).toBe(0);
  await click(one("[data-testid='view-close']"));
  expect(pane().scrollTop).toBe(300);
  await putBeside("views/b.html");
  expect(pane().scrollTop).toBe(0);
});

test("the helper's close beside a view gives the focus to the papers, and the view's tab stays", async () => {
  await mount();
  await putBeside("views/a.html");
  await open("h1");
  expect(tabs()).toHaveLength(3);
  expect(one("[role='tablist']")?.getAttribute("aria-label")).toBe(
    "Documents, the helper and the view",
  );
  const close = one("[data-testid='helper-close']");
  close?.focus();
  await click(close);
  expect(tabs().map((t) => t.textContent)).toEqual([
    "Documents 3",
    "View: Chronology views/a.html",
  ]);
  expect(document.activeElement).toBe(papers()?.parentElement);
});
