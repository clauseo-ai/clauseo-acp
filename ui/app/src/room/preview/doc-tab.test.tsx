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

const seen: { at: DocViewProps["at"]; keep: DocViewProps["onKeep"] }[] = [];
vi.mock("./pdf/pdf-view.tsx", () => ({
  default: (props: DocViewProps) => {
    seen.push({ at: props.at, keep: props.onKeep });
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
  // put away before the view stood anywhere (its chunk or its file still loading): brought back, it goes there
  await act(async () => root.unmount());
  root = createRoot(host);
  await act(async () =>
    root.render(<DocTabPanel tab={tab(1)} version="v" expanded={false} acts={acts} />),
  );
  expect(seen.at(-1)?.at?.again).toBeUndefined();
  // it stood at the press's place: put away, then brought back
  await act(async () => seen.at(-1)?.keep({ page: 6 }));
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
