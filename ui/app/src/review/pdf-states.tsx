// The PDF preview's states for the copy review (auto/registry-pdf.tsx): the real view over the sample lease
// (pdf-sample.ts) in a pane's width or expanded, with Find open or words chosen once the page is in; its parts alone
// where a state needs a file this page can't make (a password's ask, each failure, a scan's find); and the pane's
// head with two documents open.
import { RoomScopeProvider } from "@clauseo/components/clauseo/room-scope-provider.tsx";
import { useEffect, useMemo, useRef } from "react";
import { FakeTransport } from "../transport/fake-transport.ts";
import { memoryPaperBytes, type PaperReader } from "../transport/paper-bytes.ts";
import { DocTabPanel } from "../room/preview/doc-tab.tsx";
import type { DocTab } from "../room/preview/doc-tabs.ts";
import { FindRow } from "../room/preview/pdf/pdf-bar.tsx";
import { Failed, PasswordAsk } from "../room/preview/pdf/pdf-said.tsx";
import type { PdfFailure } from "../room/preview/pdf/failure.ts";
import { RoomPane } from "../room/room-pane.tsx";
import { samplePdf } from "./pdf-sample.ts";

export type PdfPress = "find" | "select";

const noop = () => {};
/** The panel's transport, unused: the samples' bytes are given as `bytes`. */
const SAMPLE_TRANSPORT = new FakeTransport();
const FILE = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a51";
const TAB: DocTab = {
  file: FILE,
  path: "Lease deed.pdf",
  name: "Lease deed.pdf",
  kind: "pdf",
  at: null,
};

/** The tab as an answer's link opens it: two passages it links on page 1, the second in hand (pdf/marks.ts). */
const MARKED: DocTab = {
  ...TAB,
  at: {
    n: 1,
    page: 1,
    words: "not less than two months' notice",
    hand: 2,
    marks: [
      { n: 1, page: 1, words: "shall not assign or underlet" },
      { n: 2, page: 1, words: "not less than two months' notice" },
    ],
    onMark: noop,
  },
};

/** A reader that never answers: the view stays opening. */
const WAITING: PaperReader = {
  head: () => new Promise(noop),
  range: () => new Promise(noop),
  whole: () => new Promise(noop),
};

/** The sample in the real view, `press` done once its words are on the page. */
export function PdfState({
  expanded = false,
  press,
  opening = false,
  marked = false,
}: {
  expanded?: boolean;
  press?: PdfPress;
  opening?: boolean;
  /** Opened from an answer's two links into it: its numbered marks. */
  marked?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const bytes = useMemo(
    () =>
      opening
        ? () => WAITING
        : memoryPaperBytes(new Map([[FILE, { bytes: samplePdf(), tag: "sample" }]])),
    [opening],
  );
  const acts = useMemo(
    () => ({
      transport: SAMPLE_TRANSPORT,
      bytes,
      onOpenOutside: noop,
      onLinkOut: noop,
      onAsk: noop,
      setExpanded: noop,
      kept: () => null,
      keep: noop,
      gone: () => 0,
      went: noop,
    }),
    [bytes],
  );
  useEffect(() => {
    if (press === undefined) return;
    const seen = new MutationObserver(() => {
      const words = box.current?.querySelector(".textLayer span");
      if (!words) return;
      seen.disconnect();
      if (press === "select") {
        const range = document.createRange();
        range.selectNodeContents(words);
        document.getSelection()?.removeAllRanges();
        document.getSelection()?.addRange(range);
      } else {
        box.current?.querySelector<HTMLButtonElement>('[data-testid="pdf-find"]')?.click();
      }
    });
    if (box.current) seen.observe(box.current, { subtree: true, childList: true });
    return () => seen.disconnect();
  }, [press]);
  return (
    <div ref={box} className="flex h-[640px] flex-col">
      <DocTabPanel tab={marked ? MARKED : TAB} version="sample" expanded={expanded} acts={acts} />
    </div>
  );
}

/** Find's row as it stands: with words found, none, or a scan's. */
export function PdfFindState({ found, scan = false }: { found: 0 | 3; scan?: boolean }) {
  const field = useRef<HTMLInputElement>(null);
  return (
    <FindRow
      query="notice"
      found={{
        state: found === 0 ? "not-found" : "found",
        current: found === 0 ? 0 : 1,
        total: found,
      }}
      scan={scan}
      field={field}
      onQuery={noop}
      onStep={noop}
      onClose={noop}
    />
  );
}

/** The password's ask, before a password and after a wrong one. */
export function PdfPasswordState({ again }: { again: boolean }) {
  return (
    <div className="relative h-[320px]">
      <PasswordAsk again={again} onGive={noop} onOpenOutside={noop} />
    </div>
  );
}

/** A file that did not open, said with its way on. */
export function PdfFailedState({ failure }: { failure: PdfFailure }) {
  return (
    <div className="relative h-[240px]">
      <Failed failure={failure} onOpenOutside={noop} onAgain={noop} />
    </div>
  );
}

/** The pane's head with two documents open, the second in front. */
export function PdfTabsState() {
  const docs = [
    { file: "a", name: "Lease deed.pdf", live: true, panel: null },
    {
      file: "b",
      name: "Notice of termination and schedule of dilapidations.pdf",
      live: true,
      panel: null,
    },
  ];
  return (
    <RoomScopeProvider>
      <aside className="room-pane" data-pane-tab="doc">
        <RoomPane
          count={8}
          papers={null}
          shown={null}
          tab="doc:b"
          onTab={noop}
          onClose={noop}
          slot={noop}
          docs={docs}
          onCloseDoc={noop}
        />
      </aside>
    </RoomScopeProvider>
  );
}
