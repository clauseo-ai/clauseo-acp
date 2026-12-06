// @vitest-environment happy-dom
// A document tab's panel (doc-tab.tsx) with its view stood in for: a view mounted again after being put away is given
// the press it already went to as `again` (its marks, not its going there: it starts at its kept place), while a new
// press goes as it came.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { FakeTransport } from "../../transport/fake-transport.ts";
import { memoryPaperBytes } from "../../transport/paper-bytes.ts";
import type { DocTabActs } from "./doc-tab.tsx";
import type { DocTab } from "./doc-tabs.ts";
import type { DocViewProps } from "./view.ts";

const seen: { at: DocViewProps["at"] }[] = [];
vi.mock("./pdf/pdf-view.tsx", () => ({
  default: (props: DocViewProps) => {
    seen.push({ at: props.at });
    return null;
  },
}));
const { DocTabPanel } = await import("./doc-tab.tsx");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  seen.length = 0;
  document.body.replaceChildren();
});

test("a view mounted again is given the press it went to as again; a new press goes", async () => {
  const given = new Map<string, number>();
  const noop = () => {};
  const acts: DocTabActs = {
    transport: new FakeTransport(),
    bytes: memoryPaperBytes(new Map()),
    onOpenOutside: noop,
    onLinkOut: noop,
    setExpanded: noop,
    kept: () => null,
    keep: noop,
    gone: (file) => given.get(file) ?? 0,
    went: (file, n) => void given.set(file, n),
  };
  const tab = (n: number): DocTab => ({
    file: "f1",
    path: "Lease.pdf",
    name: "Lease.pdf",
    kind: "pdf",
    at: { n, page: 6, words: "two months" },
  });
  const host = document.createElement("div");
  document.body.append(host);
  let root = createRoot(host);
  await act(async () =>
    root.render(<DocTabPanel tab={tab(1)} version="v" expanded={false} acts={acts} />),
  );
  expect(seen.at(-1)?.at).toMatchObject({ n: 1 });
  expect(seen.at(-1)?.at?.again).toBeUndefined();
  // put away, then brought back
  await act(async () => root.unmount());
  root = createRoot(host);
  await act(async () =>
    root.render(<DocTabPanel tab={tab(1)} version="v" expanded={false} acts={acts} />),
  );
  expect(seen.at(-1)?.at).toMatchObject({ n: 1, again: true });
  // a new press into the tab
  await act(async () =>
    root.render(<DocTabPanel tab={tab(2)} version="v" expanded={false} acts={acts} />),
  );
  expect(seen.at(-1)?.at).toMatchObject({ n: 2 });
  expect(seen.at(-1)?.at?.again).toBeUndefined();
  await act(async () => root.unmount());
});

test("over the whole window, Escape with the focus nowhere goes back; one a field or the view took does not", async () => {
  const setExpanded = vi.fn();
  const noop = () => {};
  const acts: DocTabActs = {
    transport: new FakeTransport(),
    bytes: memoryPaperBytes(new Map()),
    onOpenOutside: noop,
    onLinkOut: noop,
    setExpanded,
    kept: () => null,
    keep: noop,
    gone: () => 0,
    went: noop,
  };
  const tab: DocTab = { file: "f1", path: "Lease.pdf", name: "Lease.pdf", kind: "pdf", at: null };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const escape = () =>
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  // in the pane, Escape is nobody's here
  await act(async () =>
    root.render(<DocTabPanel tab={tab} version="v" expanded={false} acts={acts} />),
  );
  escape();
  expect(setExpanded).not.toHaveBeenCalled();
  await act(async () => root.render(<DocTabPanel tab={tab} version="v" expanded acts={acts} />));
  // the focus in a field: the field's
  const field = document.createElement("input");
  document.body.append(field);
  field.focus();
  field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(setExpanded).not.toHaveBeenCalled();
  field.remove();
  // taken by the view
  const taken = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  taken.preventDefault();
  document.body.dispatchEvent(taken);
  expect(setExpanded).not.toHaveBeenCalled();
  // the focus nowhere: back
  escape();
  expect(setExpanded).toHaveBeenCalledWith(null);
  await act(async () => root.unmount());
});
