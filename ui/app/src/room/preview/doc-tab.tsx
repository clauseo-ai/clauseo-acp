// A document's tab panel in the right-hand pane (decision record 0068): the view its type takes (which.ts), loaded as
// its own chunk on the first open, given the tab's plain props (view.ts). Until the chunk is in, the panel draws a
// blank page where the first page will stand, so the tab shows its place in the frame it opens in.
import { lazy, Suspense, useMemo } from "react";
import type { PaperBytes } from "../../transport/paper-bytes.ts";
import type { DocTab } from "./doc-tabs.ts";
import type { DocView, Quote } from "./view.ts";
import type { PreviewKind } from "./which.ts";
import "./preview.css";

/** Each kind's view, as its lazy chunk. The Word view joins here. */
const VIEWS: Readonly<Record<PreviewKind, DocView>> = {
  pdf: lazy(() => import("./pdf/pdf-view.tsx")),
};

export type DocTabActs = {
  readonly bytes: PaperBytes;
  readonly onOpenOutside: (tab: DocTab) => void;
  readonly onLinkOut: (url: string, shown: string) => void;
  readonly onAsk?: (tab: DocTab, quote: Quote) => void;
  readonly setExpanded: (file: string | null) => void;
  readonly kept: (file: string) => unknown;
  readonly keep: (file: string, place: unknown) => void;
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
  const { onAsk } = acts;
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
          at={tab.at}
          kept={acts.kept(file)}
          onKeep={(place) => acts.keep(file, place)}
          onLinkOut={acts.onLinkOut}
          {...(onAsk === undefined ? {} : { onAsk: (quote: Quote) => onAsk(tab, quote) })}
        />
      </Suspense>
    </div>
  );
}
