// The helpers an answer works with (H1 of the helpers design, reworked 29 Nov): helpers started together stand as one
// block where the step that launched the first stood or, with none (ChatGPT), where its entry arrived
// (helper-view.ts leadRows; step-groups.tsx gathers the run). Its head says "Working with 2 helpers" and how long, in
// whole minutes, read again each minute while one works; no seconds tick, and no clock time on any line. Under it one
// line per helper, each a helper said by what it was asked (the agent's short label, else its task on one line, else
// ChatGPT's name for it, "Read documents"; with none, "Helper 2" by its place), never by a type or a model. Under the task, one line: while it works,
// the step in hand in the step group's own words with the pen; once ended, its glyph's tick, break or stop and the
// first line of what it found, why it failed, or what it had written when stopped, as plain words read from its
// Markdown (helper-plain.ts). Both lines hold one line each and end in an ellipsis, so the block never changes height
// as the steps go by. Failure is in the primary ink with the break, never red. A line's press opens the helper in the
// right-hand pane, as a tab beside the papers (helper-pane.ts, helper-pane-view.tsx). A helper a helper started
// (ChatGPT) has its own line inside its parent's, one level; anything deeper folds into that line.
import { useMemo, type ReactNode } from "react";
import { Markdown } from "@clauseo/components/markdown/markdown.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { PenMark } from "@clauseo/components/clauseo/pen-mark.tsx";
import { ToolKindIcon } from "@clauseo/components/clauseo/tool-kind-icons.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { useRoom } from "@clauseo/components/clauseo/room-scope.ts";
import { steps } from "@clauseo/components/lib/words-steps.ts";
import { stepLive } from "@clauseo/components/lib/words-steps-live.ts";
import { IconBreak } from "@clauseo/components/icons/icons.tsx";
import { useStreamPart, useViewStore } from "../../store/hooks.ts";
import type { StreamView } from "../../store/view.ts";
import type { EntryId, StreamId, ViewEntry } from "../../transport/protocol.ts";
import { useAgentPlan } from "./agent-plan.ts";
import { useMinuteClock } from "./helper-clock.ts";
import { helperOfEntryId, helperPartOf, type HelperEntry } from "./helper-entries.ts";
import { HelperGlyph } from "./helper-glyph.tsx";
import { useHelperPane } from "./helper-pane.ts";
import { allPlain, firstPlain } from "./helper-plain.ts";
import {
  blockPick,
  blockTime,
  blockWords,
  contentPick,
  cut,
  inlineOf,
  placePick,
  reportOf,
  stateOf,
  taskOf,
  type HelperContent,
  type HelperState,
} from "./helper-view.ts";
import { planNameOf } from "./limit-words.ts";
import { lineOf } from "./steps.ts";
// its stylesheet, helper-card.css, is the first load's (styles/index.css): this file rides in the list chunk, which
// loads bare (vite.config.ts BARE_CHUNKS), so a sheet imported here would never be linked

/** The most of what it found the line holds before its ellipsis: the line cuts it sooner. */
const FOUND_ON_LINE = 280;

/** The conversation's agent by its header: ChatGPT's or Claude's; another agent by its plan name.
 */
const agentKindPick = (v: StreamView | undefined): "codex" | "claude" | null => {
  const agent = v?.header?.header?.agent ?? "";
  return agent.startsWith("codex") ? "codex" : agent.startsWith("claude") ? "claude" : null;
};

function useLeadName(stream: StreamId): string {
  const plan = planNameOf(useAgentPlan());
  const kind = useStreamPart(useViewStore(), stream, agentKindPick);
  return kind === "codex" ? "ChatGPT" : kind === "claude" ? "Claude" : plan;
}

/** A run of helpers started together: the head, then a line for each. */
export function HelperBlock({
  ids,
  stream,
  paged,
}: {
  ids: readonly EntryId[];
  stream: StreamId;
  paged: ReadonlyMap<EntryId, ViewEntry>;
}) {
  const { lang } = useDisplay();
  const pick = useMemo(() => blockPick(ids, paged), [ids, paged]);
  const b = useStreamPart(useViewStore(), stream, pick);
  const now = useMinuteClock(b.started, b.working > 0 && !b.background);
  const time = blockTime(lang, b, now);
  return (
    <section
      className="helper-block"
      data-testid="helper-block"
      data-working={b.working > 0 ? "" : undefined}
    >
      <p className="helper-head text-small font-ui">
        <span className="helper-name" data-testid="helper-head">
          <Say>{blockWords(lang, b)}</Say>
        </span>
        {time !== "" && (
          <span className="helper-state" data-testid="helper-state">
            <Say>{time}</Say>
          </span>
        )}
      </p>
      {ids.map((id) => (
        <HelperCard key={id} id={id} stream={stream} paged={paged} />
      ))}
    </section>
  );
}

/** The line under the task: the step in hand, or how it ended and what it found. One line, whatever it says. */
function Outcome({
  h,
  state,
  items,
  lead,
}: {
  h: HelperEntry;
  state: HelperState;
  items: HelperContent["items"];
  lead: string;
}) {
  const { lang } = useDisplay();
  const entries = useMemo(() => items.map((x) => x[1]), [items]);
  if (state === "working") {
    const line = lineOf(lang, entries, true);
    const said = line.line !== "" ? line.line : stepLive(lang, "Working on it.");
    return (
      <span className="helper-now text-small-row" data-testid="helper-now">
        {line.kinds[0] !== undefined && (
          <ToolKindIcon kind={line.kinds[0]} size={14} className="step-icon" />
        )}
        <span className="helper-line">
          <Say>{said}</Say>
          {line.more !== "" && <span className="helper-more"> {line.more}</span>}
        </span>
        <PenMark className="helper-pen" />
      </span>
    );
  }
  const { limited, report } = reportOf(inlineOf(h.summary));
  // cut at its turn limit: done, with the limit said plainly, never the adapter's bracket
  const limit = limited
    ? steps(lang, "It stopped at its turn limit before reporting back to {agent}.", { agent: lead })
    : "";
  const found =
    state === "done"
      ? limited
        ? report === ""
          ? limit
          : cut(`${limit} ${firstPlain(report)}`, FOUND_ON_LINE)
        : cut(firstPlain(report), FOUND_ON_LINE) ||
          lineOf(lang, entries, false).line ||
          steps(lang, "Finished.")
      : report !== ""
        ? cut(allPlain(report), FOUND_ON_LINE)
        : state === "failed"
          ? steps(lang, "It ended without reporting back to {agent}.", { agent: lead })
          : lineOf(lang, entries, false).line;
  // stopped or failed with what it had written so far (ChatGPT keeps it, C2's #1310): said as
  // such, so it never reads as a finished report
  const partial =
    report === "" || state === "done"
      ? ""
      : steps(
          lang,
          state === "failed"
            ? "What it had written when it failed:"
            : "What it had written when it stopped:",
        );
  if (found === "") return null;
  return (
    <span className="helper-found text-small-row" data-testid="helper-found">
      {state === "failed" && <IconBreak size={14} className="helper-break" />}
      <span className="helper-line helper-summary">
        {partial !== "" && (
          <span className="helper-partial" data-testid="helper-partial">
            <Say>{partial}</Say>{" "}
          </span>
        )}
        <bdi>{found}</bdi>
      </span>
    </span>
  );
}

/** One helper's line, by its entry id, live or from an older page. `child`: the line of a helper a helper started,
 * inside its parent's. */
export function HelperCard({
  id,
  stream,
  paged,
  child = false,
}: {
  id: EntryId;
  stream: StreamId;
  paged: ReadonlyMap<EntryId, ViewEntry>;
  child?: boolean;
}) {
  const helper = helperOfEntryId(id);
  const store = useViewStore();
  const pick = useMemo(() => contentPick(helper, paged, child), [helper, paged, child]);
  const content = useStreamPart(store, stream, pick);
  const nPick = useMemo(() => placePick(helper, paged), [helper, paged]);
  const n = useStreamPart(store, stream, nPick);
  const lead = useLeadName(stream);
  const h = content.helper;
  if (h === undefined) return null;
  return (
    <Line
      id={id}
      stream={stream}
      paged={paged}
      h={h}
      content={content}
      n={n}
      lead={lead}
      kids={
        content.children.length === 0 ? null : (
          <div className="helper-kids" data-testid="helper-kids">
            {content.children.map((c) => (
              <HelperCard key={c} id={c} stream={stream} paged={paged} child />
            ))}
          </div>
        )
      }
      child={child}
    />
  );
}

function Line({
  id,
  stream,
  paged,
  h,
  content,
  n,
  lead,
  kids,
  child,
}: {
  id: EntryId;
  stream: StreamId;
  paged: ReadonlyMap<EntryId, ViewEntry>;
  h: HelperEntry;
  content: HelperContent;
  /** Its place among the conversation's helpers: "Helper 2", for a helper with no task words. */
  n: number;
  /** The lead agent's name: Claude or ChatGPT. */
  lead: string;
  kids: ReactNode;
  child: boolean;
}) {
  const { lang } = useDisplay();
  const { id: roomId } = useRoom();
  const pane = useHelperPane();
  const state = stateOf(h);
  const task = taskOf(h) ?? steps(lang, "Helper {n}", { n });
  const shown = pane?.shown?.id === id;
  // the pane's helper tab, in front with this helper in it: a second press shows it again, never closes it
  const open = shown && pane?.tab === "helper";
  return (
    <div
      className={child ? "helper-card helper-card-child" : "helper-card"}
      data-testid={child ? "helper-child" : "helper-card"}
      data-entry-id={id}
      data-helper={h.helper}
      data-state={state}
      data-background={state === "working" && content.turnEnd !== undefined ? "" : undefined}
      data-shown={shown ? "" : undefined}
    >
      <button
        type="button"
        className="helper-open"
        aria-expanded={pane === null ? undefined : open}
        aria-controls={open ? roomId("helper-pane") : undefined}
        onClick={() => pane?.show({ id, stream, paged, task, fold: child })}
      >
        <HelperGlyph state={state} />
        <span className="helper-task text-small-row">
          <span className="sr-only">
            <Say>{steps(lang, "Helper:")}</Say>{" "}
          </span>
          <bdi data-testid="helper-task">{task}</bdi>
        </span>
        <Outcome h={h} state={state} items={content.items} lead={lead} />
      </button>
      {kids}
    </div>
  );
}

/** Words of a helper whose entry the window doesn't have: flat in the answer, through the answer's
 * Markdown, never dropped. */
export function HelperWordsFlat({ id, entry }: { id: EntryId; entry: ViewEntry }) {
  const part = helperPartOf(entry);
  if (part?.kind !== "text" || part.entry.text.trim() === "") return null;
  return (
    <div
      data-testid="helper-text-flat"
      data-entry-id={id}
      className="not-first:mt-(--s3) text-small text-quiet"
      dir="auto"
    >
      <Markdown text={part.entry.text} />
    </div>
  );
}
