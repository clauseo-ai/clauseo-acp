// @vitest-environment happy-dom
// The Word tab's list of tracked changes (word-tab.tsx) follows the file: read as the tab opens, and again each time
// the file changes on disk (its version), so Accept all names the version on the screen and is never refused as
// stale for a change made behind the tab; the same version drawn again reads nothing.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { MATTER } from "../../testing/stream-script.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { PaperReader } from "../../transport/paper-bytes.ts";
import type { DocViewProps } from "./view.ts";
import WordTab from "./word-tab.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => document.body.replaceChildren());

const never = () => new Promise<never>(() => {});
const READER: PaperReader = { head: never, range: never, whole: never };

test("the list is read as the tab opens and again for each new version of the file, once each", async () => {
  const transport = new FakeTransport({
    query: () => ({
      revisions: { path: "Reply.docx", version: "v", revisions: [], truncated: false, total: 0 },
    }),
  });
  const reads = () => transport.only("query").length;
  const props = (version: string): DocViewProps => ({
    reader: READER,
    version,
    name: "Reply.docx",
    path: "Reply.docx",
    expanded: false,
    onExpand: () => {},
    onCollapse: () => {},
    onOpenOutside: () => {},
    at: null,
    kept: null,
    onKeep: () => {},
    onLinkOut: () => {},
    host: { transport, matter: MATTER },
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<WordTab {...props("a")} />));
  expect(reads()).toBe(1);
  await act(async () => root.render(<WordTab {...props("a")} />));
  expect(reads()).toBe(1);
  await act(async () => root.render(<WordTab {...props("b")} />));
  expect(reads()).toBe(2);
  await act(async () => root.unmount());
});
