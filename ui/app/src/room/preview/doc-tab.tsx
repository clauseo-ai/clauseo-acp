// A document's tab panel in the right-hand pane (decision record 0068): the view its type takes (which.ts), loaded as
// its own chunk on the first open, given the tab's plain props (view.ts). Until the chunk is in, the panel draws a
// blank page where the first page will stand, so the tab shows its place in the frame it opens in.
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type { PaperBytes } from "../../transport/paper-bytes.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import type { MatterId } from "../../transport/protocol.ts";
import type { DocTab } from "./doc-tabs.ts";
import type { DocView, Quote } from "./view.ts";
import type { PreviewKind } from "./which.ts";
import "./preview.css";

/** Each kind's view, as its lazy chunk. The Word view joins here. */
const VIEWS: Readonly<Record<PreviewKind, DocView>> = {
  pdf: lazy(() => import("./pdf/pdf-view.tsx")),
  // the view with its sheet loaded, so it never draws unstyled for a frame
  word: lazy(async () => {
    const [view, chunk] = await Promise.all([
      import("./word-tab.tsx"),
      import("./word/word-chunk.ts"),
    ]);
    await chunk.loadSheet();
    return view;
  }),
};

export type DocTabActs = {
  readonly bytes: PaperBytes;
  readonly onOpenOutside: (tab: DocTab) => void;
  readonly onLinkOut: (url: string, shown: string) => void;
  readonly onAsk?: (tab: DocTab, quote: Quote) => void;
  /** Where a .docx's tracked changes are read and decided (view.ts's host). */
  readonly host?: { readonly transport: HostTransport; readonly matter: MatterId };
  readonly setExpanded: (file: string | null) => void;
  readonly kept: (file: string) => unknown;
  readonly keep: (file: string, place: unknown) => void;
  readonly gone: (file: string) => number;
  readonly went: (file: string, n: number) => void;
};

export function DocTabPanel({
  tab,
  version,
  expanded,
  acts,
}: {
  tab: DocTab;
  version: string;
  expanded: boolean;
  acts: DocTabActs;
}) {
  const View = VIEWS[tab.kind];
  const { file } = tab;
  // the reader follows the file alone: a new acts object (a matter's hosts made again) never reads the file again
  const { bytes } = acts;
  const reader = useMemo(() => bytes(file), [bytes, file]);
  const { onAsk, host } = acts;
  // a press the view was already given before it was put away and mounted again: its marks, not its going there
  const [given] = useState(() => acts.gone(file));
  const at = useMemo(
    () => (tab.at !== null && tab.at.n <= given ? { ...tab.at, again: true } : tab.at),
    [tab.at, given],
  );
  const { went } = acts;
  useEffect(() => {
    if (tab.at !== null) went(file, tab.at.n);
  }, [tab.at, file, went]);
  return (
    <div className="dt" data-testid="doc-tab" data-file={file}>
      <Suspense fallback={<div className="dt-blank" aria-hidden="true" />}>
        <View
          reader={reader}
          version={version}
          name={tab.name}
          path={tab.path}
          expanded={expanded}
          onExpand={() => acts.setExpanded(file)}
          onCollapse={() => acts.setExpanded(null)}
          onOpenOutside={() => acts.onOpenOutside(tab)}
          at={at}
          kept={acts.kept(file)}
          onKeep={(place) => acts.keep(file, place)}
          onLinkOut={acts.onLinkOut}
          {...(onAsk === undefined ? {} : { onAsk: (quote: Quote) => onAsk(tab, quote) })}
          {...(host === undefined || tab.kind !== "word" ? {} : { host })}
        />
      </Suspense>
    </div>
  );
}
