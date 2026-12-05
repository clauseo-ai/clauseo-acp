// The agent condensing the conversation (a compaction marker, condense.ts), in the thread where it happened: a quiet
// centred line between hairlines, as the handover's divider (handoff-divider.tsx), so the thread reads one kind of
// break. While it runs, "Condensing the conversation so far…" with the handover's small pulsing dot (still under
// reduced motion). Once it has, "Earlier conversation condensed", the mark of where the agent's own memory now starts,
// with "What was kept" under it when the agent sent its summary: a press opens the summary below, quiet and set in from
// the thread's measure, as the agent wrote it (Markdown), read from the host when it was too long to keep inline.
// One that failed or stopped says so in one quiet line, with no hairlines: nothing changed, the conversation goes on.
// A /compact the lawyer sent shows here alone, with their note above when they gave one (list.tsx).
import { use, useEffect, useId, useRef, useState } from "react";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { useThreadWords } from "@clauseo/components/lib/words-thread.ts";
import { Markdown } from "@clauseo/components/markdown/markdown.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import type { CompactionStatus, EntryId, TextOrBlob } from "../../transport/protocol.ts";
import { SourcesTransport } from "./sources.ts";
import { readAlready, readBlob } from "./tool-result/blob.ts";

const LINE = "h-px flex-1 bg-divide";
const QUIET = "text-small text-quiet";

/** The summary's words: inline at once, or a blob's read from the host on the first open. */
function Summary({ id, summary }: { id: string; summary: TextOrBlob }) {
  const w = useThreadWords();
  const transport = use(SourcesTransport);
  const blob = summary.blob;
  const [text, setText] = useState<string | null | undefined>(() =>
    blob === undefined ? summary.inline : readAlready(blob),
  );
  useEffect(() => {
    if (blob === undefined || text !== undefined) return;
    let live = true;
    readBlob(transport, blob, false).then(
      (read) => live && setText(read),
      () => live && setText(null),
    );
    return () => {
      live = false;
    };
  }, [blob, text, transport]);
  // opened, it comes into view: under the thread's end it would open out of sight
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollIntoView?.({ block: "nearest" });
  }, [text]);
  return (
    <div
      id={id}
      ref={box}
      data-testid="condense-summary"
      className="condense-summary reply-text mx-auto mt-(--s2) max-w-[92%] rounded-(--r-card) bg-well px-(--s5) py-(--s4)"
    >
      {text === null ? (
        <p className={QUIET}>
          <Say>{w.th("Couldn't show what was kept.")}</Say>
        </p>
      ) : text === undefined ? null : (
        <Markdown text={text} streaming={false} />
      )}
    </div>
  );
}

/** One compaction: running, condensed (with its summary behind a press), or failed or stopped. */
export function CondenseRow({
  id,
  status,
  summary,
}: {
  id: EntryId;
  status: CompactionStatus;
  summary: TextOrBlob | undefined;
}) {
  const w = useThreadWords();
  const [open, setOpen] = useState(false);
  const detail = useId();
  if (status === "failed" || status === "cancelled" || status === "unknown")
    return (
      <p
        data-testid="condense-line"
        data-state={status}
        data-entry-id={id}
        className={`my-(--s4) text-center ${QUIET}`}
      >
        <Say>
          {status === "cancelled"
            ? w.th("Condensing stopped. The conversation carries on as it was.")
            : w.th("Couldn't condense the conversation. It carries on as it was.")}
        </Say>
      </p>
    );
  const running = status === "started";
  return (
    <div
      data-testid="condense-divider"
      data-state={status}
      data-entry-id={id}
      className="my-(--s4)"
      role={running ? "status" : undefined}
    >
      <div className={`flex items-center gap-(--s3) ${QUIET}`}>
        <span aria-hidden className={LINE} />
        <span className="flex max-w-[80%] items-center gap-(--s2) text-center">
          {running && (
            <span
              aria-hidden
              className="size-1.5 rounded-full bg-quiet motion-safe:animate-pulse"
            />
          )}
          <Say>
            {running
              ? w.th("Condensing the conversation so far…")
              : w.th("Earlier conversation condensed")}
          </Say>
        </span>
        <span aria-hidden className={LINE} />
      </div>
      {!running && summary !== undefined && (
        <div className="flex justify-center">
          <Button
            kind="quiet"
            size="small"
            data-testid="condense-more"
            aria-expanded={open}
            aria-controls={detail}
            onClick={() => setOpen((o) => !o)}
          >
            <Say>{w.th("What was kept")}</Say>
          </Button>
        </div>
      )}
      {open && summary !== undefined && <Summary id={detail} summary={summary} />}
    </div>
  );
}
