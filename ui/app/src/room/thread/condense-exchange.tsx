// The lawyer's /compact as the thread shows it (condense.ts): an exchange whose question is /compact and whose rows are
// nothing but the compaction (and its turn's plain end) draws as the compaction's own divider, with no "You" over the
// command's words and no empty "Clauseo" answer under it. Before the agent says it has started, the divider already
// says the conversation is being condensed. A note the lawyer gave with /compact stands over it in one quiet line. Any
// other /compact (one that answered in words, failed, or changed files) draws as every exchange does (list.tsx).
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { useThreadWords } from "@clauseo/components/lib/words-thread.ts";
import type { EntryId, StreamId, ViewEntry } from "../../transport/protocol.ts";
import { CondenseRow } from "./condense-row.tsx";
import { RowOf } from "./row-of.tsx";

const MARKER = "marker:";

/** A /compact exchange: its note, when it has one, and its compaction's row, or the running line before it comes. */
export function CondenseExchange({
  ids,
  note,
  stream,
  paged,
}: {
  ids: readonly EntryId[];
  note: string;
  stream: StreamId;
  paged: ReadonlyMap<EntryId, ViewEntry>;
}) {
  const w = useThreadWords();
  const markers = ids.slice(1).filter((id) => id.startsWith(MARKER));
  return (
    <section className="step step-condense" data-testid="condense-exchange">
      {note !== "" && (
        <p data-testid="condense-note" className="text-center text-small text-quiet">
          <Say>{w.th("You asked to condense the conversation: “{note}”", { note })}</Say>
        </p>
      )}
      {markers.length === 0 ? (
        <CondenseRow id={ids[0]!} status="started" summary={undefined} />
      ) : (
        markers.map((id) => (
          <RowOf key={id} id={id} stream={stream} paged={paged} sentNow={false} />
        ))
      )}
    </section>
  );
}
