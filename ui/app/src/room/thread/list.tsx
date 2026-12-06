// The open thread, in its own chunk with the Markdown renderer it shows answers through (chunk.ts): Thread's log and
// scroller, the older pages above, and the exchanges, grouped by turn (exchanges.ts, rebuilt only as the id list or a
// user message's place changes), each row reading its own entry (rows.tsx) and each run of tool calls and thoughts in
// an answer folded into a step group (step-groups.tsx), so while an answer streams one frame commits once and renders
// only the row whose text grew.
// Nothing here is needed for the room's first paint: Work, the session and the composer are in the room's own chunk.
import {
  memo,
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from "react";
import { useRoom } from "@clauseo/components/clauseo/room-scope.ts";
import { Thread } from "@clauseo/components/clauseo/thread.tsx";
import { th } from "@clauseo/components/lib/words-thread.ts";
import { frd } from "@clauseo/components/lib/words-first-read.ts";
import { useWords } from "@clauseo/components/lib/words.ts";
import { CodeCopyContext, FenceViewContext } from "@clauseo/components/markdown/host.ts";
import { skillDraftView } from "../../library/skill-draft-view.ts";
import { useStreamPart, useViewStore } from "../../store/hooks.ts";
import type { StreamView } from "../../store/view.ts";
import type { MatterId } from "../../transport/bindings.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import type { EntryId, StreamId, Timestamp, TurnId, ViewEntry } from "../../transport/protocol.ts";
import { firstReadMarks, isFirstReadTurn, subscribeMarks } from "../first-read/marks.ts";
import { AnswerActions } from "./answer-actions.tsx";
import { AnswerMeta } from "./answer-meta.tsx";
import { CaseLawHintSlot } from "./case-law-hint.tsx";
import { CondenseExchange } from "./condense-exchange.tsx";
import { condenseCommand, useCondenseNote } from "./condense.ts";
import { SiteBlockedSlot } from "./site-blocked.tsx";
import { stamp } from "./clock.ts";
import { exchangesPick, latestAsked } from "./exchanges.ts";
import { sameIds } from "./ids.ts";
import { useHasOlder, useQuestionWords } from "./live.ts";
import { useJumpLanding, useJumpOrder } from "./jump-entry.ts";
import { LowCreditSlot } from "./low-credit.tsx";
import { useOlder } from "./older.ts";
import { HelperPanePortal } from "./helper-pane-view.tsx";
import { RowOf } from "./row-of.tsx";
import { useRunningTurn } from "./running-turn.ts";
import { SourcesTransport, webPick } from "./sources.ts";
import { WebSources } from "./sources.tsx";
import { SteerNotesOf } from "./steer-rows.tsx";
import { LiveAnswerRows } from "./step-groups.tsx";
import { pickQueued, useTimeOf } from "./time-of.ts";
import { pinnedOf } from "./asked-papers.ts";

/** The composer's limit warning, carried in this chunk with the stop's note (limits/limit-warning.tsx loads it). */
export { WarningNote } from "./limit-warning-note.tsx";
/** U15's out-of-credit note, carried here as U12's warning is (room/connectors/out-of-credit.tsx loads it). */
export { CreditsAddedNote, OutOfCreditNote } from "./out-of-credit-note.tsx";
/** The home card offering Clauseo Case Law, carried here with the hint's words (room/connectors/case-law-offer.tsx). */
export { CaseLawCard } from "../connectors/case-law-card.tsx";
/** U15's running-low line, by the composer before sending as well (room/connectors/low-before-send.tsx loads it). */
export { LowCredit } from "./low-credit.tsx";
/** UD2's notes in the composer's notice line: the expired sign-in card and the first read's line (work.tsx loads it). */
export { AfterSignInNote } from "./after-signin-note.tsx";
/** What a wall tile's open said, carried here with the change note's lines (paper-wall.tsx loads it). */
export { WallSaid } from "../word/wall-said.tsx";

const STEP = "step:";

/** One exchange: the question's section and the answer's, each named with its time so two exchanges' sections never
 * share a name (axe's landmark-unique): the question's `ts`, and the answer's step's `ts`, the time it ended. A
 * running answer has no step yet and keeps the plain name ("Clauseo's answer"): only one answer runs at a time. The
 * answer's meta line shows the same time. The room's named nodes for the question and the answer (the thread's scroll
 * and its pinned question measure them) go on the latest exchange only. Its rows are its props: a time coming in
 * renders the sections, not the rows. Two exchanges in one minute would share the names: a section whose name is the
 * exchange before's (its question's and step's ids, `beforeAsked` and `beforeStep`; times only grow, so a repeat is always that one) goes
 * unnamed, and so is no landmark (an unnamed section is no region). */
function Sections({
  question,
  answer,
  asked,
  since,
  step,
  stream,
  paged,
  latest,
  beforeAsked,
  beforeStep,
}: {
  question: ReactNode | null;
  answer: ReactNode;
  /** The question's id and its step's, for their times. */
  asked: EntryId | undefined;
  /** The question's id for when the answer started, none where its turn waited (LiveExchange). */
  since: EntryId | undefined;
  step: EntryId | undefined;
  /** The exchange before's, the same; none for the first. */
  beforeAsked: EntryId | undefined;
  beforeStep: EntryId | undefined;
  stream: StreamId;
  paged: ReadonlyMap<EntryId, ViewEntry>;
  latest: boolean;
}) {
  const w = useWords();
  const { nodes } = useRoom();
  // "today" as the sections first showed: no clock runs to move it
  const [now] = useState(Date.now);
  const askedAt = useTimeOf(asked, stream, paged);
  const endedAt = useTimeOf(step, stream, paged);
  const at = (ts: Timestamp | null) => (ts === null ? null : stamp(w.lang, ts, now));
  const askedTime = at(askedAt);
  const endedTime = at(endedAt);
  const askedName =
    askedTime === null
      ? th(w.lang, "Your question")
      : th(w.lang, "Your question, {time}", { time: askedTime });
  const endedName =
    endedTime === null
      ? th(w.lang, "Clauseo's answer")
      : th(w.lang, "Clauseo's answer, {time}", { time: endedTime });
  // the exchange before's times: a name it has already is left off
  const askedBefore = at(useTimeOf(beforeAsked, stream, paged));
  const endedBefore = at(useTimeOf(beforeStep, stream, paged));
  const askedRepeats = askedTime !== null && askedBefore === askedTime;
  const endedRepeats = endedTime !== null && endedBefore === endedTime;
  return (
    <>
      {question !== null && (
        <section
          className="step step-question"
          ref={latest ? nodes.slot("questionStep") : undefined}
          // the pinned question's press moves the focus here (thread.tsx); never in the tab order
          tabIndex={latest ? -1 : undefined}
          aria-label={askedRepeats ? undefined : askedName}
        >
          {question}
        </section>
      )}
      {(answer !== null || (latest && question !== null)) && (
        <section
          className="step step-answer"
          ref={latest ? nodes.slot("answerStep") : undefined}
          aria-label={endedRepeats ? undefined : endedName}
        >
          {/* the design's meta line opens each answer: "Clauseo", and its turn's time once the step is in. The
              answer's rows put it in themselves, with its first step group on it as the chip (step-groups.tsx) */}
          {answer === null && (
            <AnswerMeta
              step={step}
              asked={since}
              before={beforeStep}
              stream={stream}
              paged={paged}
              latest={latest}
            />
          )}
          {answer}
        </section>
      )}
    </>
  );
}

const USER = "user_message:";
const TOOL = "tool_call:";

/** The web sources of an exchange's turn (sources.tsx): what its tool calls found, each entry's `web` in order, with the
 * thread's agent from its header. Its tool call ids are taken once per id list, and an exchange with none draws and
 * subscribes to nothing. */
function ExchangeSources({
  ids,
  stream,
  paged,
}: {
  ids: readonly EntryId[];
  stream: StreamId;
  paged: ReadonlyMap<EntryId, ViewEntry>;
}) {
  const tools = useMemo(() => ids.filter((id) => id.startsWith(TOOL)), [ids]);
  return tools.length === 0 ? null : <ToolSources tools={tools} stream={stream} paged={paged} />;
}

function ToolSources({
  tools,
  stream,
  paged,
}: {
  tools: readonly EntryId[];
  stream: StreamId;
  paged: ReadonlyMap<EntryId, ViewEntry>;
}) {
  // the calls that carry web, and only their web: the same array while none of them changes, so a flush that leaves
  // them as they were renders nothing
  const pick = useMemo(() => webPick(tools, paged), [tools, paged]);
  const webs = useStreamPart(useViewStore(), stream, pick);
  const agent = useStreamPart(useViewStore(), stream, pickAgent);
  return <WebSources webs={webs} agent={agent} />;
}

const pickAgent = (v: StreamView | undefined) => v?.header?.header?.agent;

/** One exchange, its rows live or from an older page: a turn can start on a page and go on in the window. */
const LiveExchange = memo(
  function LiveExchange({
    ids,
    asked,
    sentNow,
    turn,
    stream,
    paged,
    latest,
    beforeAsked,
    beforeStep,
  }: {
    ids: readonly EntryId[];
    asked: boolean;
    sentNow: EntryId | null;
    /** Its turn, for the case-law hint the host may send for it (case-law-hint.tsx), the
     * running-low line (low-credit.tsx) and the unsafe-site list's notices (site-blocked.tsx). */
    turn: TurnId | null;
    stream: StreamId;
    paged: ReadonlyMap<EntryId, ViewEntry>;
    latest: boolean;
    /** The exchange before's question and step, for the names it has taken (Sections). */
    beforeAsked: EntryId | undefined;
    beforeStep: EntryId | undefined;
  }) {
    const rest = asked ? ids.slice(1) : ids;
    const step = rest.find((id) => id.startsWith(STEP));
    const question = asked ? ids[0] : undefined;
    // a turn seen waiting behind another conversation's writer stays one that waited once it runs: the view keeps the
    // wait only while it lasts (the header's `queued`), and the meta line remounts as the answer's first row comes, so
    // the exchange remembers it, by its question, and its meta line takes no start time from the question
    const queued = useStreamPart(useViewStore(), stream, pickQueued);
    const [waitedFor, setWaitedFor] = useState<EntryId | null>(null);
    if (queued && latest && step === undefined && question !== undefined && waitedFor !== question)
      setWaitedFor(question);
    const since = question !== undefined && waitedFor === question ? undefined : question;
    const answer =
      rest.length === 0 ? null : (
        <LiveAnswerRows
          ids={rest}
          step={step}
          asked={since}
          before={beforeStep}
          stream={stream}
          paged={paged}
          sentNow={sentNow}
          latest={latest}
          sources={<ExchangeSources ids={ids} stream={stream} paged={paged} />}
        />
      );
    // a steer's mark in the answer (a user message there) is where a tool call can carry on in the background
    const notes = rest.some((id) => id.startsWith(USER)) && rest.some((id) => id.startsWith(TOOL));
    return (
      <Sections
        question={
          asked ? <RowOf id={ids[0]!} stream={stream} paged={paged} sentNow={false} /> : null
        }
        answer={
          answer === null ? null : (
            <>
              {answer}
              {notes && <SteerNotesOf ids={rest} stream={stream} paged={paged} />}
              {step !== undefined && (
                <AnswerActions
                  ids={rest}
                  step={step}
                  question={question}
                  stream={stream}
                  paged={paged}
                  latest={latest}
                />
              )}
              <SiteBlockedSlot stream={stream} turn={turn} />
              <CaseLawHintSlot stream={stream} turn={turn} />
              <LowCreditSlot stream={stream} turn={turn} />
            </>
          )
        }
        asked={question}
        since={since}
        step={step}
        stream={stream}
        paged={paged}
        latest={latest}
        beforeAsked={beforeAsked}
        beforeStep={beforeStep}
      />
    );
  },
  (a, b) =>
    a.stream === b.stream &&
    a.latest === b.latest &&
    a.asked === b.asked &&
    a.sentNow === b.sentNow &&
    a.turn === b.turn &&
    a.paged === b.paged &&
    a.beforeAsked === b.beforeAsked &&
    a.beforeStep === b.beforeStep &&
    sameIds(a.ids, b.ids),
);

/** An exchange: a /compact that did nothing but condense as its divider alone (condense-exchange.tsx), any other as
 * itself. */
const AnyExchange = memo(function AnyExchange(props: ComponentProps<typeof LiveExchange>) {
  const note = useCondenseNote(props.ids, props.asked, props.stream, props.paged);
  return note === null ? (
    <LiveExchange {...props} />
  ) : (
    <CondenseExchange ids={props.ids} note={note} stream={props.stream} paged={props.paged} />
  );
});

/** Whether the view's first Reset is in. */
const pickLanded = (v: StreamView | undefined) => v !== undefined && v.epoch !== null;

export type ThreadListProps = {
  transport: HostTransport;
  stream: StreamId | null;
  busy: boolean;
  /** The turn the lawyer's latest question from here started, while it runs: a new one takes the view to the end. */
  sent?: string | null;
  /** The open matter's id and name, for a drafted skill's Edit… (skill-draft.tsx). */
  matterId?: MatterId | null;
  matterName?: string | null;
};

/** The open thread: Thread's log and scroller, the older pages above, the live exchanges. */
export const ThreadList = memo(function ThreadList({
  transport,
  stream,
  busy,
  sent = null,
  matterId = null,
  matterName = null,
}: ThreadListProps) {
  const w = useWords();
  const store = useViewStore();
  const { nodes } = useRoom();
  const hasOlder = useHasOlder(stream);
  const scroller = useCallback(() => nodes.get("thread"), [nodes]);
  // a Find result opens the thread at one of its entries: paged back to it, then scrolled to it
  const reach = useJumpOrder(stream);
  const older = useOlder(transport, store, stream, hasOlder, scroller, reach);
  useJumpLanding(store, stream, reach, older.entries, scroller, older.start);
  // one grouping over the older pages and the window, built again as a page goes in
  const pickShape = useMemo(() => exchangesPick(older.entries), [older.entries]);
  const { exchanges, paged } = useStreamPart(store, stream, pickShape);
  const asked = latestAsked(exchanges);
  // the running-low line's turn boundaries (running-turn.ts)
  useRunningTurn(transport, stream, exchanges.at(-1));
  const words = useQuestionWords(stream, asked, asked === null ? undefined : paged.get(asked));
  // UD2: the first read's prompt never shows, pinned either, by its turn (first-read/marks.ts)
  const pickTurn = useCallback(
    (v: StreamView | undefined) =>
      asked === null
        ? null
        : ((paged.get(asked) ?? v?.entries.get(asked))?.user_message?.turn ?? null),
    [asked, paged],
  );
  const askedTurn = useStreamPart(store, stream, pickTurn);
  useSyncExternalStore(subscribeMarks, firstReadMarks, firstReadMarks);
  // a /compact is no question to scroll back to: its divider stands where it was sent (condense-exchange.tsx)
  const question =
    askedTurn !== null && isFirstReadTurn(askedTurn)
      ? frd(w.lang, "Clauseo's first read")
      : condenseCommand(words) === null
        ? pinnedOf(words)
        : "";
  const landed = useStreamPart(store, stream, pickLanded);
  // each code block in an answer offers Copy (D-026)
  const copyWords = useCallback(
    (copied: boolean) => th(w.lang, copied ? "Copied" : "Copy"),
    [w.lang],
  );
  // a skill the agent drafted shows as a card to review and save, never as code (skill-draft.tsx)
  const fenceView = useMemo(
    () =>
      skillDraftView(
        transport,
        matterId === null || matterName === null ? null : { id: matterId, name: matterName },
      ),
    [transport, matterId, matterName],
  );
  return (
    // it rests once there is something to rest on: a reopened thread's view arrives after the mount, and the thread
    // settles at its end then, and follows what comes in while the lawyer stays there; a question sent from here goes
    // back to the end, and while Find's jump to an entry lands (reach) nothing follows it away. The log is busy until the first view lands and while an older page goes in,
    // so a screen reader doesn't read a whole reopened history, or a page put in above, as news
    <SourcesTransport value={transport}>
      <CodeCopyContext value={copyWords}>
        <FenceViewContext value={fenceView}>
          <Thread
            question={question}
            who={w.t("You")}
            resting={!busy && exchanges.length > 0}
            sent={sent}
            hold={reach !== null}
            busy={(stream !== null && !landed) || older.loading}
          >
            {stream !== null &&
              exchanges.map((g, i) => {
                const b = i === 0 ? undefined : exchanges[i - 1];
                return (
                  <AnyExchange
                    key={g.key}
                    ids={g.ids}
                    asked={g.asked}
                    sentNow={g.sentNow}
                    turn={g.turn}
                    stream={stream}
                    paged={paged}
                    latest={i === exchanges.length - 1}
                    beforeAsked={b?.asked === true ? b.ids[0] : undefined}
                    beforeStep={b?.ids.find((id) => id.startsWith(STEP))}
                  />
                );
              })}
          </Thread>
          {/* a helper opened in the right-hand pane renders there, inside this thread's contexts (helper-pane.ts) */}
          <HelperPanePortal stream={stream} />
        </FenceViewContext>
      </CodeCopyContext>
    </SourcesTransport>
  );
});
