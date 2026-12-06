// @vitest-environment happy-dom
// A PDF tab whose view cannot load (its chunk refused, as a webview too old for pdf.js's syntax refuses it): the tab
// says it couldn't show the document, with Open, which opens the file outside; never a blank pane.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { FakeTransport } from "../../transport/fake-transport.ts";
import { memoryPaperBytes } from "../../transport/paper-bytes.ts";
import type { DocTabActs } from "./doc-tab.tsx";

vi.mock("./pdf/pdf-view.tsx", () => {
  throw new SyntaxError("Invalid regular expression: invalid flags");
});
const { DocTabPanel } = await import("./doc-tab.tsx");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

test("a PDF whose view cannot load says it couldn't be shown, with Open", async () => {
  const opened: string[] = [];
  const noop = () => {};
  const acts: DocTabActs = {
    transport: new FakeTransport(),
    bytes: memoryPaperBytes(new Map()),
    onOpenOutside: (tab) => opened.push(tab.file),
    onLinkOut: noop,
    setExpanded: noop,
    kept: () => null,
    keep: noop,
    gone: () => 0,
    went: noop,
  };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const tab = { file: "f1", path: "Lease.pdf", name: "Lease.pdf", kind: "pdf", at: null } as const;
  await act(async () =>
    root.render(<DocTabPanel tab={tab} version="v" expanded={false} acts={acts} />),
  );
  await vi.waitFor(() => expect(host.querySelector("[data-testid='pdf-failed']")).not.toBeNull());
  const failed = host.querySelector("[data-testid='pdf-failed']");
  expect(failed?.getAttribute("data-failure")).toBe("unsupported");
  expect(failed?.textContent).toContain("Clauseo couldn't show this document.");
  const buttons = Array.from(failed?.querySelectorAll("button") ?? []);
  expect(buttons.map((b) => b.textContent)).toEqual(["Open"]);
  await act(async () => buttons[0]?.click());
  expect(opened).toEqual(["f1"]);
  await act(async () => root.unmount());
});
