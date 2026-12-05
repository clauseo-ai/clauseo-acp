// The room's composer as the thread drives it: Ask, or Stop while a turn runs; Enter sends (the composer's own, through
// composer-keys.ts's sendsOnEnter: Shift+Enter breaks the line, and an input method's composing Enter is its own); the
// field keeps its words until the host accepts the question, and after a refusal. The working line says "Answering."
// while busy, and stands for an error by its code: a lost stream (with Try again when its code is retryable), then a
// refused command, then "Answering.", then an answer Claude stopped giving (thread-break.ts). The stopped question comes
// back into the field when the field is empty. Each conversation keeps its own words (the drafts, by its key); on a new
// conversation the status line offers the plan to ask with, until its first question fixes it, and otherwise names the
// plan the conversation uses; paused at the plan's limit, it says where the answer stopped (U12). `/` opens the menu
// of the agent's commands, as the thread's header lists them, and `@` the matter's papers (paper-mentions.ts): a send,
// queued or steered too, names each paper its tokens still mention.
// U7: while Clauseo works, Enter gives the field's words to the running answer where the agent takes words mid-answer
// (the header's `steer_joins_turn`: `delivery: "steer"`, which the host queues at the head when the agent can't take
// them now), else queues them (the host queues a send during a turn, H9); the line above the field offers Send now
// (`delivery: "send_now"`: the answer stops and the words go next) and Queue (composer-steer.tsx); at QUEUE_CAP Enter
// sends nothing and keeps the words, and a
// send refused as `thread.queue_full` says the cap. The queue's strip sits over the field for every conversation
// with a thread (queue-slot.tsx), under the wait for the matter (MatterHoldWait: what the host queued the message
// for, queue-model.ts). Another conversation answering holds nothing back: Ask sends. After the hint's Send now or Queue
// the focus goes back to the field, so the emptied words can be undone. An edit the strip couldn't make because its
// message had already gone comes back into the field (after the words there, a blank line between); when it was the
// last queued, the working line says so until the next send or the drained turn starts (else the strip does). A steer
// the host never sent comes back the same way, as it turns not sent, each once (steer-restore.ts).
// Escape, and ⌘. on the Mac or Ctrl+. elsewhere, stop a running answer as Stop does (stop-key.ts).
import {
  use,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
} from "react";
import {
  Composer,
  type ComposerHandle,
  type ConfigMenu,
  type Mentions,
  type MentionItem,
  type PlanChoice,
  type SlashCommand,
  type StatusBack,
} from "@clauseo/components/clauseo/composer.tsx";
import {
  draftOf,
  isBlank,
  joinDrafts,
  rememberSent,
  sentOf,
  type Draft,
} from "@clauseo/components/clauseo/paste-chips-logic.ts";
import type { WorkingState } from "@clauseo/components/clauseo/working-line.tsx";
import { backgroundWorkWords, errorWords } from "@clauseo/components/lib/words-errors.ts";
import { frame } from "@clauseo/components/lib/words-frame.ts";
import { stepLive } from "@clauseo/components/lib/words-steps-live.ts";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { useWords } from "@clauseo/components/lib/words.ts";
import { useDisplay, type Lang } from "@clauseo/components/lib/display.ts";
import { StoreContext } from "../../store/hooks.ts";
import type { StreamView } from "../../store/view.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import type { EntryId, MatterId, StreamId, ThreadId } from "../../transport/protocol.ts";
import { MatterHoldWait } from "@clauseo/components/clauseo/queue-wait.tsx";
import { useMatterHeld } from "../queue-model.ts";
import { QueueSlot } from "../queue-slot.tsx";
import type { BreakLine } from "../thread-break.ts";
import { LimitWarning } from "../limits/limit-warning.tsx";
import { LowBeforeSend } from "../connectors/low-before-send.tsx";
import { OutOfCredit } from "../connectors/out-of-credit.tsx";
import { useAgentPlan } from "./agent-plan.ts";
import { useNow } from "../../store/limits.ts";
import { pausedLine, type Paused } from "./limit-words.ts";
import { joinsIn, pickFull, queueFullLine } from "./composer-queue.ts";
import { useNotSentRestore } from "./steer-restore.ts";
import {
  markStopped,
  unsentDrafts,
  useComposerTaker,
  useUnsentRestore,
  type Why,
} from "./unsent-restore.ts";
import { tooLong } from "./prompt-cost.ts";
import { ComposerSteer } from "./composer-steer.tsx";
import { asksWords } from "./step-names.ts";
import { planNameOf } from "./limit-words.ts";
import { useRetrying } from "./retry-line.ts";
import { holdLine, useHold } from "../first-run/hold.ts";
import { useStopKey } from "./stop-key.ts";
import type { AskHow, Drafts } from "./session.ts";
import { ProtectionContext } from "../protection/context.ts";
import { BringInLine } from "../bring-in/bring-in-line.tsx";
import { useBringIn } from "../bring-in/use-bring-in.ts";

export function WorkComposer({
  ref,
  drafts,
  draftKey,
  choice,
  menus,
  back = null,
  plan = "",
  commands,
  mentions,
  disabled,
  busy,
  matterBusy = false,
  doing = null,
  condensing = false,
  asks = null,
  refused,
  refusedActions,
  failed,
  stopped = null,
  noteFor,
  gateYields = false,
  refill = null,
  onAsk,
  onStop,
  paused = null,
  transport = null,
  stream = null,
  thread = null,
  matter = null,
}: {
  /** The composer's handle, for the room to put the focus in the field. */
  ref?: Ref<ComposerHandle>;
  /** The room's drafts, by conversation: the field starts with this one's and keeps it there as it changes. */
  drafts: Drafts;
  /** The open conversation's key in the drafts; null with no matter open. Fixed for the composer's life: the field
   * reads its draft once, so the host keys this composer by it (room.tsx keys Work so). */
  draftKey: string | null;
  /** A new conversation's plan choice, before its first question; absent once fixed, or with one plan. */
  choice?: PlanChoice | undefined;
  /** The agent's model and effort menus, the draft's or the thread's (config-menus.ts); none without options. */
  menus?: readonly ConfigMenu[] | undefined;
  /** The way back from the other plan held for the next message ("Back to Claude"); null for none. */
  back?: StatusBack | null;
  /** The status line's plan words, "Uses your Claude plan"; "" for none. Not drawn while the choice stands. */
  plan?: string;
  /** The agent's commands for the `/` menu, from the open thread's header; [] before there are any. */
  commands: readonly SlashCommand[];
  /** The matter's papers for the `@` menu; none with no matter open, or without H8. */
  mentions?: Mentions | undefined;
  /** No matter is open. */
  disabled: boolean;
  busy: boolean;
  /** An answer, this conversation's or another's, runs or waits in the open matter: no copy comes in until it ends. */
  matterBusy?: boolean;
  /** What the running step is doing ("Reading Lease.pdf."), said in place of "Answering."; null for none. */
  doing?: string | null;
  /** The agent is condensing the conversation with no turn running (Claude does between turns): the working line
   * says so, with the pen, and the field still takes a question, which waits for it. */
  condensing?: boolean;
  /** A permission prompt or a question waiting on the lawyer: said in place of what the step in hand is doing, led by
   * the question mark, the pen stopped; null for none. */
  asks?: "permission" | "question" | null;
  /** The code of a refused command, until the next Ask. */
  refused: string | null;
  /** Optional: the refused line's way on, such as Locate folder for a folder gone or not the
   * matter's. */
  refusedActions?: ReactNode;
  /** The lost stream's line, until Try again brings it back. */
  failed: BreakLine | null;
  /** The stopped answer's line, while nothing runs. */
  stopped?: BreakLine | null;
  /** UD2: the notice line's note, given the one it would show otherwise (the expired card, the first read's line). */
  noteFor?: ((fallback: ReactNode) => ReactNode) | undefined;
  /** UD2: the expired card holds the question and offers the sign-in itself: the gate leaves the field's row. */
  gateYields?: boolean;
  /** The stopped question, once per break, for an empty field. */
  refill?: { key: EntryId; text: string } | null;
  /** True once the question is accepted; `how` says whether it goes behind a running turn, or steers it (U7). */
  onAsk: (text: string, how?: AskHow) => Promise<boolean>;
  onStop: () => void;
  /** U12: the open thread paused at the plan's limit (limit-words.ts's pausedPick), for the status line's words; null
   * while it isn't. Send stays enabled: no limits state holds a question back. */
  paused?: Paused | null;
  /** The host, for the queue's strip; none, no strip. */
  transport?: HostTransport | null;
  /** The open thread's stream and thread, for the queue: null before the conversation has one. */
  stream?: StreamId | null;
  thread?: ThreadId | null;
  /** The open matter, which a file or folder from elsewhere on the computer is brought into (room/bring-in); null
   * with none open. */
  matter?: MatterId | null;
}) {
  // the view store, read as Enter queues (the cap); none where the composer is mounted alone
  const store = use(StoreContext);
  const w = useWords();
  // Escape and ⌘. (Ctrl+. off the Mac) stop the running answer, as Stop does (stop-key.ts)
  const { platform } = useDisplay();
  // Stop, and its key: this window's Stop, so a message it stops before its turn says "because you stopped it"
  const stop = () => {
    markStopped(stream, stream === null ? undefined : store?.view(stream));
    onStop();
  };
  useStopKey(busy, stop, platform === "mac");
  // the paused line's time against this render's clock (U12)
  const now = useNow();
  const agentPlan = useAgentPlan();
  // UD1: the first run's hold, while the plan isn't signed in: its gate stands in the field's row, and nothing sends
  const hold = useHold(transport);
  // UC: the room's protection line, and the firm's hold on send while the open matter has no protection
  const shield = use(ProtectionContext);
  const gated = hold?.gate !== undefined && !gateYields;
  const field = useRef<ComposerHandle>(null);
  // a path in the field, or files dropped on the window, brought into the matter (room/bring-in)
  const bringIn = useBringIn(
    transport,
    matter,
    field,
    draftKey === null ? "" : (drafts.get(draftKey)?.typed ?? ""),
  );
  // a copy held while the matter was busy waits for it to be free (bring-in.ts)
  useEffect(() => bringIn?.setMatterBusy(busy || matterBusy), [bringIn, busy, matterBusy]);
  // the words an Ask sent while nothing ran, until the host answers; and the stopped question held for that answer,
  // its turn stopped before the answer cleared the field (the refill below)
  const asking = useRef<string | null>(null);
  const held = useRef<string | null>(null);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => field.current?.focus(),
      text: () => field.current?.text() ?? "",
      draft: () => field.current?.draft() ?? { typed: "", pastes: [] },
      setText: (text: string | Draft) => field.current?.setText(text),
      clear: (only?: string) => field.current?.clear(only),
      fill: (text: string | Draft) => field.current?.fill(text),
      append: (text: string | Draft) => field.current?.append(text),
      mentioned: () => field.current?.mentioned() ?? [],
      mention: (items: readonly MentionItem[]) => field.current?.mention(items),
    }),
    [],
  );
  // whether the field is empty, for Queue: set only as it fills or empties, so a keystroke renders nothing
  const [empty, setEmpty] = useState(() => {
    const d = draftKey === null ? undefined : drafts.get(draftKey);
    return d === undefined || (d.typed.trim() === "" && d.pastes.length === 0);
  });
  const emptyNow = useRef(empty);
  // U7: what the host queued this conversation's message for, from its header (queue-model.ts)
  const holdWait = useMatterHeld(store, stream);
  // the agent waits to retry its service (retry-line.ts): it says so, in place of what it was doing
  const retrying = useRetrying(store, stream);
  // an edit lost as its message went (the strip's onEditLost): the working line says so until the next send, or until
  // the thread moves on (its status, or the agent's latest output: the drained turn has started), when it says
  // "Answering." again. `lost` holds the thread's mark as the edit was lost, null for none; each clear checks it first,
  // so a send never sets the null already there (a second commit in the reply's frame, #253)
  const [lost, setLost] = useState<string | null>(null);
  // a message stopped before its turn started came back into the field (here, or into this new draft when it was its
  // conversation's only message): the working line says it wasn't sent until the next send
  const [unsent, setUnsent] = useState<Why | null>(() =>
    draftKey === null ? null : (unsentDrafts.get(draftKey) ?? null),
  );
  // the thread's mark, read from the store only while an edit is lost: otherwise no flush renders the composer
  const watched = lost !== null && stream !== null ? stream : null;
  const subscribe = useCallback(
    (on: () => void) => (store === null || watched === null ? noop : store.subscribe(on)),
    [store, watched],
  );
  const readMark = useCallback(
    () => (store === null || watched === null ? null : markOf(store.view(watched))),
    [store, watched],
  );
  const mark = useSyncExternalStore(subscribe, readMark, readMark);
  // moved on: cleared in this render, so the line's change is the flush's own commit, not one after it
  if (lost !== null && mark !== null && mark !== lost) setLost(null);
  // the field holds the words, not React: each change goes straight to the conversation's draft, as the composer
  // holds it, the typed words and each long paste's text apart (a Draft, never one string split again); `isEmpty`
  // comes from the composer, as a trim of a long paste's text would copy it on every keystroke
  const keep = (draft: Draft, isEmpty: boolean) => {
    bringIn?.typed(draft.typed);
    if (emptyNow.current !== isEmpty) {
      emptyNow.current = isEmpty;
      setEmpty(isEmpty);
    }
    if (draftKey === null) return;
    if (isBlank(draft)) drafts.delete(draftKey);
    else drafts.set(draftKey, draft);
  };
  // Enter comes here empty too, and sends nothing then: it never breaks the line. While Clauseo works it steers the
  // words where the agent takes words mid-answer, else queues them, but not past the cap, when they stay in the field.
  // Another conversation answering in the matter holds nothing back: the words go (24 Nov)
  const ask = (asked: string) => {
    if (disabled || shield?.blocked === true || gated || asked.trim() === "") return;
    if (busy) {
      queue(asked, joinsIn(stream === null ? undefined : store?.view(stream)));
      return;
    }
    send(asked);
  };
  // the field's words behind the running turn: the host queues them (send_prompt with no `delivery`), or, `steer`,
  // gives them to the running answer (or the queue's head, when the agent can't take them now)
  const queue = (asked: string, steer = false) => {
    if (pickFull(stream === null ? undefined : store?.view(stream))) return;
    send(asked, steer ? { behind: true, delivery: "steer" } : { behind: true });
  };
  const send = (asked: string, how?: AskHow) => {
    if (disabled || shield?.blocked === true || gated || asked.trim() === "") return;
    // idle, Ask waits for the turn it sent; the hint's buttons go behind or steer
    if (how === undefined && busy) return;
    if (lost !== null) setLost(null);
    if (unsent !== null) {
      setUnsent(null);
      if (draftKey !== null) unsentDrafts.delete(draftKey);
    }
    // the papers the field's tokens mention as it goes, read with its words, sent with them however they go
    const files = (field.current?.mentioned() ?? []).map((m) => m.id);
    // what was brought in has gone with the question: its line goes too
    bringIn?.dismiss();
    // its draft, remembered once accepted and under the cap, so these exact words given back (a stopped question, a
    // steer not sent, a lost edit) bring its chips back (draftOf)
    const from = field.current?.draft();
    if (how === undefined) asking.current = asked;
    void onAsk(asked, files.length === 0 ? how : { ...how, files }).then((ok) => {
      if (how === undefined) asking.current = null;
      const back = held.current;
      held.current = null;
      if (!ok) return;
      if (from !== undefined && !tooLong(asked) && sentOf(from) === asked)
        rememberSent(asked, from);
      // from the hint's Send now or Queue: the focus back in the field first, so the clear is one step undo takes back
      if (field.current?.text() === asked && inHint(document.activeElement)) field.current.focus();
      // words typed while it went keep their place; the emptied field's change drops the draft, and Cmd/Ctrl+Z
      // brings the question back
      // (while an input method composes, the composer holds the clear for the composition's end)
      field.current?.clear(asked);
      // and an accepted question is no draft: the drafts outlive this composer, so this holds when the lawyer has
      // gone to another conversation while the question went
      const kept = draftKey === null ? undefined : drafts.get(draftKey);
      if (draftKey !== null && kept !== undefined && sentOf(kept) === asked)
        drafts.delete(draftKey);
      // its turn already stopped (refill below): the question comes back into the field just emptied
      if (back !== null) field.current?.fill(draftOf(back));
    });
  };
  // the hint's Queue, as Enter where the agent takes no words mid-answer; its Send now stops the answer for the words
  const queueField = () => queue(field.current?.text() ?? "");
  const focusField = useCallback(() => field.current?.focus(), []);
  // the strip's lost edit: into an empty field as it is, else its typed words after the words there with a blank line
  // between, and its chips after the chips there; never over them
  const editLost = useCallback(
    (text: string, say: boolean) => {
      const f = field.current;
      if (f === null) return;
      const there = f.draft();
      const back = draftOf(text);
      if (isBlank(there)) f.fill(back);
      else f.setText(joinDrafts(there, back, "\n\n"));
      // with other messages left, the strip says it had gone
      if (say && lost === null)
        setLost(markOf(stream === null ? undefined : store?.view(stream)) ?? "");
    },
    [lost, store, stream],
  );
  // a steer never sent: its words back into the field, after the words there on a new line, and its chips after the
  // chips there; with no field, the draft
  // a later message stopped before its turn started: its words back into the field, after the words there with a
  // blank line between; with no field, into the draft, whose composer says so once it shows. A conversation left with
  // nothing is the host's to remove, and conversations.ts gives its words to a new draft then (unsent-restore.ts)
  const giveBack = (text: string, why: Why) => {
    const f = field.current;
    const back = draftOf(text);
    if (f !== null) {
      // after the words there, the caret, the focus and any composition left as they are: this comes while the
      // lawyer may be typing
      f.append(back);
      setUnsent(why);
    } else if (draftKey !== null) {
      const there = drafts.get(draftKey);
      drafts.set(draftKey, there === undefined ? back : joinDrafts(there, back, "\n\n"));
    }
    if (draftKey !== null) unsentDrafts.set(draftKey, why);
  };
  useUnsentRestore(store, stream, ({ text, why }) => giveBack(text, why));
  // a removed conversation's words for this conversation's draft (conversations.ts), while this composer is mounted:
  // into the field, after the words typed there, never over them
  useComposerTaker(draftKey, giveBack);
  useNotSentRestore(store, stream, (text) => {
    const f = field.current;
    const back = draftOf(text);
    if (f !== null) {
      const there = f.draft();
      if (isBlank(there)) f.fill(back);
      else f.setText(joinDrafts(there, back, "\n"));
    } else if (draftKey !== null) {
      const there = drafts.get(draftKey);
      drafts.set(draftKey, there === undefined ? back : joinDrafts(there, back, "\n"));
    }
  });
  const sendNowField = () =>
    send(field.current?.text() ?? "", { behind: true, delivery: "send_now" });
  // the stopped question, once per break, and only into an empty field: words typed since keep their place, and fill
  // never moves the lawyer's focus or breaks a composition. The host's answer to send_prompt and the turn over the
  // stream come back two ways, in either order: an agent that exits at once can stop the turn while the field still
  // holds the question, before the answer clears it. Then the question waits for that clear and comes back after it
  const refilled = useRef<EntryId | null>(null);
  const refillKey = refill?.key ?? null;
  const refillText = refill?.text ?? "";
  useEffect(() => {
    if (refillKey === null || refilled.current === refillKey) return;
    refilled.current = refillKey;
    if (asking.current === refillText && field.current?.text() === refillText) {
      held.current = refillText;
      return;
    }
    field.current?.fill(draftOf(refillText));
  }, [refillKey, refillText]);
  // while the turn runs the pen writes after the words (working-line.tsx); the line is gone, and the pen with it,
  // once the turn ends. A single read stays a wait in its own words: check and series say "Checking" and "judgments",
  // which a plain read isn't. While the agent waits to retry, nothing is being written: the still wait icon, no pen
  const answering: WorkingState =
    asks !== null
      ? { kind: "wait", words: asksWords(w.lang, asks), pill: null, asks }
      : retrying
        ? {
            kind: "wait",
            words: mt(w.lang, "{name} isn't getting through to its service. It's trying again.", {
              name: planNameOf(agentPlan),
            }),
            pill: null,
          }
        : { kind: "wait", words: doing ?? frame(w.lang, "Answering."), pill: null, working: true };
  const line: BreakLine | null =
    failed ??
    (refused !== null
      ? {
          state: {
            kind: "wait",
            words:
              refused === "thread.queue_full"
                ? queueFullLine(w.lang)
                : refused === "thread.background_work"
                  ? backgroundWorkWords(w.lang, busy, agentPlan, asks)
                  : errorWords(w.lang, refused, agentPlan),
            pill: null,
            code: refused,
            ...(refusedActions === undefined ? {} : { actions: refusedActions }),
          },
          testId: "error",
        }
      : unsent !== null
        ? {
            state: {
              kind: "wait",
              words: unsentLine(w.lang, unsent),
              pill: null,
            },
            testId: "unsent",
          }
        : lost !== null
          ? {
              state: {
                kind: "wait",
                words: mt(w.lang, "That message had already gone."),
                pill: null,
                code: "thread.turn_not_queued",
              },
              testId: "error",
            }
          : holdWait !== null
            ? {
                // queued while an undo, a restore or a move holds the matter: a wait, never "Answering."
                state: { kind: "wait", words: mt(w.lang, "Waiting to answer."), pill: null },
                testId: "working",
              }
            : busy
              ? { state: answering, testId: "working" }
              : (stopped ??
                (condensing
                  ? {
                      state: {
                        kind: "wait",
                        words: stepLive(w.lang, "Condensing the conversation so far."),
                        pill: null,
                        working: true,
                      },
                      testId: "working",
                    }
                  : null)));
  // U15's out-of-credit note, or its running-low line before sending: the two never show together
  const credit =
    transport === null ? null : (
      <>
        <OutOfCredit
          transport={transport}
          conversation={thread ?? draftKey}
          stream={stream}
          onFocusField={focusField}
        />
        <LowBeforeSend transport={transport} thread={thread} />
      </>
    );
  return (
    <Composer
      ref={field}
      // the plan's warning under the field (U12), quiet while paused at the limit, when the status line says it:
      // "Stopped at 4:52 pm, at the plan's limit", or the toolbar's at-limit words without the stop's time. With no
      // warning, U15's out-of-credit note, hidden by this conversation's thread (or its draft's key before it has one)
      notice={
        shield?.blocked === true
          ? shield.notice
          : (noteFor ?? same)(paused === null ? <LimitWarning fallback={credit} /> : credit)
      }
      took={paused === null ? null : pausedLine(w.lang, paused, now)}
      // under the gate the plan is the gate's to name: the status line says nothing of it
      plan={gated ? "" : plan}
      // under the gate the plan isn't ready: its model and effort wait with it
      menus={gated ? undefined : menus}
      back={gated ? null : back}
      {...(choice === undefined ? {} : { choice })}
      hint={null}
      commands={commands}
      mentions={mentions}
      // Attach files: the native picker, with a matter open to take the copies; none on Home, where nothing is open;
      // held while an answer runs in the matter, any conversation's, as the host takes no copy into a matter then
      {...(bringIn !== null && matter !== null && !gated
        ? { onAttach: () => void bringIn.attach(), attachDisabled: busy || matterBusy }
        : {})}
      working={line?.state ?? holdLine(hold)}
      {...(gated ? { gate: hold?.gate } : {})}
      opening
      busy={busy}
      onStop={stop}
      initialText={draftKey === null ? "" : (drafts.get(draftKey) ?? "")}
      onInput={keep}
      onAsk={ask}
      acts={
        // while Clauseo works and the field holds words, unless the message waits for the matter (design room.tsx:
        // `busy && hasText && live.behind === null`)
        busy && !empty && !disabled && holdWait === null ? (
          <ComposerSteer stream={stream} onSendNow={sendNowField} onQueue={queueField} />
        ) : null
      }
      queue={
        <>
          {bringIn !== null && <BringInLine model={bringIn} />}
          {/* the composer's working line says the wait, in its own status region */}
          {holdWait !== null && holdWait !== "unknown" && (
            <MatterHoldWait reason={holdWait} testId="matter-hold" />
          )}
          {transport !== null && thread !== null && (
            <QueueSlot
              transport={transport}
              stream={stream}
              thread={thread}
              onFocusField={focusField}
              onEditLost={editLost}
            />
          )}
        </>
      }
      disabled={disabled || shield?.blocked === true}
      line={hold?.line ?? (shield === null ? false : shield.line)}
      testIds={{
        field: "composer",
        ask: "send",
        stop: "cancel",
        working: line?.testId ?? "working",
        menu: "composer-menu",
        menuItem: "composer-menu-item",
      }}
    />
  );
}

/** Whether the focus stands on the steer hint's line (its Send now or Queue). */
function inHint(at: Element | null): boolean {
  return at instanceof HTMLElement && at.closest(".steer-hint") !== null;
}

const noop = () => () => {};

/** The working line for words given back (unsent-restore.ts's Why): the host's cause where it says one, else
 * this window's Stop, else plainly that the message wasn't sent. */
function unsentLine(lang: Lang, why: Why): string {
  switch (why) {
    case "sent_now":
      return mt(lang, "Not sent: you sent a newer message first. It's back in the box below.");
    case "not_sent":
      return mt(lang, "Not sent: the answer it was for had stopped. It's back in the box below.");
    case "stopped":
      return mt(
        lang,
        "Not sent, because you stopped it before it started. Your message is back in the box below.",
      );
    case "neutral":
      return mt(lang, "This message wasn't sent. It's back in the box below.");
  }
}

/** Where the thread stands, as one string: its status and the agent's latest output. A change means it has moved on
 * from where it stood as an edit was lost. Null with no view. */
function markOf(v: StreamView | undefined): string | null {
  if (v === undefined) return null;
  const status = v.header?.header?.status;
  const said = status === undefined ? "" : typeof status === "string" ? status : "queued";
  return `${said} ${v.latestOutput ?? ""}`;
}

/** The notice line's note as it stands, with no UD2 note over it. */
const same = (note: ReactNode): ReactNode => note;
