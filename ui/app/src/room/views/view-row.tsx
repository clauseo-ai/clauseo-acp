// An interactive view in the answer, where the agent showed it: the page in its sealed frame (sealed-view.tsx), as
// wide as the turned page where the work has room, as tall as its content, and under it one line as an answer's own:
// its title, its version once there is more than one, Open beside and Expand. Each entry keeps the version it made, so
// the thread stays a record of each turn; only the latest version of a view (the highest whose step was not undone,
// versions.ts) stands open, and each earlier one folds to one line, "Chronology, version 1", with Show, so a view
// worked on over several turns stays one view in the reading. Expand fills the window (view-full.tsx); Open beside
// puts the view in a tab of the right-hand pane, "View: <title>", with its versions (view-pane.tsx), and stands
// pressed while it is there.
import { use, useEffect, useId, useMemo, useRef, useState } from "react";
import { isolate } from "@clauseo/components/lib/words-core.ts";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { vw } from "@clauseo/components/lib/words-views.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { useStreamPart, useViewStore } from "../../store/hooks.ts";
import type { EntryId } from "../../transport/protocol.ts";
import { ThreadActionsContext } from "../thread/session.ts";
import { useBeside, useRoomViews } from "./beside.ts";
import type { InteractiveViewEntry } from "./entry.ts";
import { SealedView } from "./sealed-view.tsx";
import { ViewFull } from "./view-full.tsx";
import { standingOf, versionsPick } from "./versions.ts";

export function ViewRow({ id, entry }: { id: EntryId; entry: InteractiveViewEntry }) {
  const { lang } = useDisplay();
  const store = useViewStore();
  const stream = use(ThreadActionsContext)?.stream ?? null;
  const views = useRoomViews();
  // pressed while this version stands in the pane's view tab, as a helper's line is while its tab is open
  const besideNow = useBeside(views)?.entry.view === entry.view;
  const pick = useMemo(() => versionsPick(entry.name, entry), [entry]);
  const standing = standingOf(useStreamPart(store, stream, pick), entry);
  // the lawyer's Show or Hide; until then the latest stands open and the rest fold
  const [open, setOpen] = useState<boolean | null>(null);
  const [full, setFull] = useState(false);
  // the view's title, which Show, Hide, Expand and Open beside name as what they act on
  const titleId = useId();
  const expand = useRef<HTMLButtonElement>(null);
  const beside = useRef<HTMLButtonElement>(null);
  // Show and Hide trade places: the focus goes to the one that stands where the press was
  const handOff = useRef<"show" | "hide" | null>(null);
  const takes = (which: "show" | "hide") => (node: HTMLButtonElement | null) => {
    if (node === null || handOff.current !== which) return;
    handOff.current = null;
    node.focus();
  };
  // the expanded view gone (Close, Esc): Expand has the focus again, once the dialog no longer holds the room inert
  const wasFull = useRef(false);
  useEffect(() => {
    if (wasFull.current && !full) expand.current?.focus();
    wasFull.current = full;
  }, [full]);
  const shown = open ?? standing === "latest";
  const undone = standing === "undone" && (
    <>
      <span aria-hidden="true">·</span>
      <span>{vw(lang, "Undone")}</span>
    </>
  );
  if (!shown)
    return (
      <p
        className="vw-folded"
        data-testid="view-folded"
        data-entry-id={id}
        data-standing={standing}
      >
        <span id={titleId}>
          {vw(lang, "{title}, version {n}", { title: isolate(entry.title), n: entry.version })}
        </span>
        {undone}
        <span aria-hidden="true">·</span>
        <Button
          ref={takes("show")}
          kind="quiet"
          size="small"
          data-testid="view-show"
          aria-describedby={titleId}
          onClick={() => {
            handOff.current = "hide";
            setOpen(true);
          }}
        >
          {vw(lang, "Show")}
        </Button>
      </p>
    );
  return (
    <figure className="vw-inline" data-testid="view" data-entry-id={id} data-standing={standing}>
      <SealedView key={entry.view} entry={entry} place="inline" />
      <figcaption className="vw-line" data-testid="view-line">
        <bdi className="vw-title" id={titleId}>
          {entry.title}
        </bdi>
        {entry.version > 1 && (
          <>
            <span aria-hidden="true">·</span>
            <span>{vw(lang, "Version {n}", { n: entry.version })}</span>
          </>
        )}
        {undone}
        <span className="vw-acts">
          {views !== null && stream !== null && (
            <Button
              ref={beside}
              kind="quiet"
              size="small"
              data-testid="view-beside"
              aria-pressed={besideNow}
              aria-describedby={titleId}
              onClick={() =>
                views.open({ store, stream, name: entry.name, entry, from: beside.current })
              }
            >
              {vw(lang, "Open beside")}
            </Button>
          )}
          <Button
            ref={expand}
            kind="quiet"
            size="small"
            data-testid="view-expand"
            aria-describedby={titleId}
            onClick={() => setFull(true)}
          >
            {vw(lang, "Expand")}
          </Button>
          {standing !== "latest" && (
            <Button
              ref={takes("hide")}
              kind="quiet"
              size="small"
              data-testid="view-hide"
              aria-describedby={titleId}
              onClick={() => {
                handOff.current = "show";
                setOpen(false);
              }}
            >
              {vw(lang, "Hide")}
            </Button>
          )}
        </span>
      </figcaption>
      {full && <ViewFull entry={entry} onClose={() => setFull(false)} />}
    </figure>
  );
}
