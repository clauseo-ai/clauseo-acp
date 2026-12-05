// The room's work column: the open conversation's thread and the composer under it. The conversations (conversations.ts)
// say which thread is open, and make one on a draft's first Ask (session.ts); the room keys this column by
// conversation, so each opens fresh, with its own words in the field. The thread's list, its rows and the Markdown renderer are one chunk of
// their own (chunk.ts, list.tsx), started as Work mounts; the session opens the thread only once it is in, so the
// rows never wait for it. The composer and the transcript's box are here, for the first paint.
import { lazy, Suspense, use, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type {
  ComposerHandle,
  ConfigMenu,
  PlanChoice,
} from "@clauseo/components/clauseo/composer.tsx";
import { late } from "@clauseo/components/lib/late.ts";
import { errorWords } from "@clauseo/components/lib/words-errors.ts";
import { useWords } from "@clauseo/components/lib/words.ts";
import { useStreamError, useStreamPart, useViewStore, useWatch } from "../../store/hooks.ts";
import type { StreamView } from "../../store/view.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import type {
  AgentId,
  AgentSummary,
  AvailableCommand,
  MatterId,
  MatterStatus,
  MatterSummary,
  ThreadId,
} from "../../transport/protocol.ts";
import { nextHostOf } from "../host-next.ts";
import { KeyedRequestContext, keyedRequest } from "../permission-keyed.ts";
import { refillOf, useBreakLines, useStoppedLine, useThreadBreak } from "../thread-break.ts";
import { useAgentPlan } from "./agent-plan.ts";
import { LazyThreadList, loadThread } from "./chunk.ts";
import { pausedPick } from "./limit-words.ts";
import { useBusy, useQuiet } from "./live.ts";
import { asksPick, doingPick } from "./step-names.ts";
import { condensingPick, plainCommands } from "./condense.ts";
import { BrowserAskCard } from "../browser/browser-ask.tsx";
import { RoomBrowserContext, waitsOnLawyer } from "../browser/use-browser.ts";
import { bw } from "@clauseo/components/lib/words-browser.ts";
import {
  ThreadActionsContext,
  useThreadSession,
  type AskHow,
  type ConversationLink,
  type Drafts,
} from "./session.ts";
import { paperMentions } from "./paper-mentions.ts";
import { WorkComposer } from "./work-composer.tsx";
import { useTaskFill } from "./task-fill.ts";
import { useQuoteSink } from "../preview/ask-quote.ts";
import { ArchivedLine } from "../archived.tsx";
import { matterBusy } from "../bring-in/bring-in.ts";
import { FolderSupportContext, MatterFolderContext, notedFolder } from "../folder-support.ts";
import { locatable, useLocateFolder } from "../act-refusals.ts";
import { LocateButton } from "../locate-button.tsx";
import { hasSetup } from "../first-run/hold.ts";
import { useThreadMenus } from "../config-menus.ts";
import { useHold, useHoldEnds, type Holds } from "../held-agent.ts";
import { forgetViewPages, useRoomViews } from "../views/beside.ts";

/** Folder rights' notice, loaded only for a matter whose folder Clauseo can't fence. */
const FolderNotice = lazy(() =>
  import("../folder-notice.tsx").then((m) => ({ default: m.FolderNotice })),
);

/** UD2's notes in the composer's notice line (the expired card, the first read's line), from the thread's chunk. */
const AfterSignInNote = lazy(() =>
  late(import("./list.tsx")).then((m) => ({ default: m.AfterSignInNote })),
);

/** A held queue: why, as the host says it (`queue_held_reason`; "" from an older host that doesn't), else null. */
const heldPick = (v: StreamView | undefined): string | null => {
  const h = v?.header?.header;
  if (h?.queue_held !== true) return null;
  return h.queue_held_reason ?? "";
};
const agentPick = (v: StreamView | undefined) => v?.header?.header?.agent ?? null;

const NO_AGENTS: readonly AgentSummary[] = [];
const NO_PLANS: readonly { value: AgentId; label: string }[] = [];

const NO_COMMANDS: readonly AvailableCommand[] = [];

const sameCommand = (a: AvailableCommand | undefined, b: AvailableCommand) =>
  a !== undefined &&
  a.name === b.name &&
  a.description === b.description &&
  a.input_hint === b.input_hint;

/** The header's commands, the same array for as long as they read the same: a header that changes for its status or
 * its usage, as it does through a turn, re-renders nothing here. */
function commandsPick(): (v: StreamView | undefined) => readonly AvailableCommand[] {
  let last = NO_COMMANDS;
  return (v) => {
    const next = v?.header?.header?.commands ?? NO_COMMANDS;
    if (next.length !== last.length || next.some((c, i) => !sameCommand(last[i], c))) last = next;
    return last;
  };
}

/** The work column of the room: the matter's thread, and the composer (disabled with no matter). */
export function Work({
  transport,
  matter,
  drafts,
  holds,
  draftKey,
  conversation,
  choice,
  menus: draftMenus,
  plan = "",
  agents = NO_AGENTS,
  sandboxRequired = false,
  plans = NO_PLANS,
  focus = null,
  onThread,
  archived = false,
  folderShut,
  openRefused = null,
  onSwitch,
}: {
  transport: HostTransport;
  /** The open matter; its status, where the host gives one, says whether a copy can come in now. */
  matter: (MatterSummary & { status?: MatterStatus }) | null;
  /** The room's composer drafts (room.tsx keeps them above Work's key). */
  drafts: Drafts;
  /** The room's held plans, by thread (held-agent.ts; room.tsx keeps them above Work's key, as the drafts). */
  holds?: Holds;
  /** The open conversation's key in the drafts; null with no matter open. */
  draftKey: string | null;
  /** The open conversation: its thread, or how its first Ask makes one. */
  conversation: ConversationLink;
  /** A new conversation's plan choice, before its first question. */
  choice?: PlanChoice | undefined;
  /** A new conversation's model and effort menus, before its first question (config-menus.ts). */
  menus?: readonly ConfigMenu[] | undefined;
  /** The status line's plan words ("Uses your Claude plan"), "" for none. */
  plan?: string;
  /** The agents the host lists, for a conversation's models and its plan menu (conversations-view.ts). */
  agents?: readonly AgentSummary[];
  /** The firm requires the sandbox: no probe of the agents' models runs (config-menus.ts's missingModels). */
  sandboxRequired?: boolean;
  /** Both plans, for a conversation's plan menu, where the other one can be held for the next message. */
  plans?: readonly { value: AgentId; label: string }[];
  /** A request for the field's focus (New conversation, or a conversation pressed): each new number takes it. */
  focus?: number | null;
  /** Hears the open thread: null until there is one. */
  onThread?: (thread: ThreadId | null) => void;
  /** The open conversation is archived: read only, its line in the composer's place (archived.tsx). */
  archived?: boolean;
  /** The matters whose folder notice the lawyer closed (room.tsx keeps them above Work's key, as the drafts). */
  folderShut?: Set<MatterId>;
  /** A paper's open from an answer or from Find, refused, by its code, until the next try
   * (act-refusals.ts). */
  openRefused?: string | null;
  /** Hears the agent a held plan's message went to once the host took it (queued or started), null for none: the
   * room's header and the status line name that agent from the send, before the host's header does (held-agent.ts). */
  onSwitch?: (thread: ThreadId, agent: AgentId | null) => void;
}) {
  const store = useViewStore();
  const field = useRef<ComposerHandle>(null);
  // a task Home's cards put in (task-fill.ts)
  useTaskFill(transport, field);
  // words a document's preview asks about (preview/ask-quote.ts)
  // (none for an archived conversation, which has no composer)
  useQuoteSink(transport, field, !archived);
  useEffect(() => {
    if (focus !== null) field.current?.focus();
  }, [focus]);
  // an interactive view's ask: its words after the field's, never sent; a view beside, and the views' pages read, go
  // with its conversation
  const views = useRoomViews();
  useEffect(() => {
    if (views === null) return;
    const forget = views.setCompose((text) => {
      field.current?.append(text);
      field.current?.focus();
    });
    return () => {
      forget();
      views.close();
      // the views' pages go with their conversation
      forgetViewPages();
    };
  }, [views]);
  const session = useThreadSession(
    transport,
    store,
    matter?.matter ?? null,
    conversation,
    draftKey,
  );
  const stream = session.actions.stream;
  useWatch(store, stream);
  const busy = useBusy(stream, session.sentTurn);
  const failed = useStreamError(store, stream);
  // the agent's commands for the composer's `/` menu, as the thread's header has them
  const [pickCommands] = useState(commandsPick);
  const agentCommands = useStreamPart(store, stream, pickCommands);
  // U12: the thread paused at the plan's limit, for the composer's status line
  const [pickPaused] = useState(pausedPick);
  const paused = useStreamPart(store, stream, pickPaused);
  // U10: an answer Claude stopped giving, and Restart once the host has it (H10)
  const { lang } = useWords();
  // /compact in plain words in the `/` menu (condense.ts)
  const commands = useMemo(() => plainCommands(agentCommands, lang), [agentCommands, lang]);
  // the model and effort: the draft's until there is a thread, then the thread's own, from its header and its agent's
  // models; with the other plan held for the next message, that plan's (held-agent.ts), and its plan words and the
  // way back
  const thread = useThreadMenus(store, stream, session.thread, agents, lang, sandboxRequired);
  const openAgent = useStreamPart(store, stream, agentPick);
  const hold = useHold({
    thread: session.thread,
    holds,
    agent: session.thread === null ? null : openAgent,
    agents,
    options: plans,
    matter,
    lang,
    sandboxRequired,
  });
  const menus = session.thread === null ? draftMenus : (hold.menus ?? thread.menus);
  const shownChoice = session.thread === null ? choice : hold.choice;
  // what the running step is doing, for the working line in place of "Answering."
  const pickDoing = useMemo(() => doingPick(lang), [lang]);
  const stepDoing = useStreamPart(store, stream, pickDoing);
  // the open conversation's browser waiting on the lawyer: the working line says so (browser/, decision record 0065)
  const browser = use(RoomBrowserContext)?.panel ?? null;
  const doing =
    browser !== null && waitsOnLawyer(browser)
      ? bw(lang, "Waiting for you in the browser.")
      : stepDoing;
  // the agent condensing the conversation with no turn running: the working line says so (condense.ts)
  const condensing = useStreamPart(store, stream, condensingPick);
  // a permission prompt or a question waiting on the lawyer: the working line says so, and the pen stops
  const asks = useStreamPart(store, stream, asksPick);
  const { brk, live } = useThreadBreak(store, stream);
  const restart = useMemo(() => nextHostOf(transport).restart, [transport]);
  const lines = useBreakLines();
  const agentPlan = useAgentPlan();
  const stopped = useStoppedLine({
    lang,
    brk,
    live,
    busy,
    thread: session.thread,
    // the host refuses Restart in an archived conversation
    restart: archived ? null : restart,
    lines,
    plan: agentPlan,
  });
  // UD2: the question held for the plan's sign-in (queue_held_reason "sign_in"; from an older host that says no why, a held queue
  // after a turn failed with agent.auth_required). Any other reason keeps the held strip's own line, and so does a last
  // turn that failed for another reason (a launch that didn't start, a key or a secret that couldn't be read, a code this
  // version doesn't know): its own line (errorWords by its code), never the sign-in card
  const held = useStreamPart(store, stream, heldPick);
  const heldAgent = useStreamPart(store, stream, agentPick);
  const signInBreak = brk === null || brk.code === "agent.auth_required";
  const expired =
    hasSetup(transport) &&
    held != null &&
    heldAgent != null &&
    signInBreak &&
    (held === "sign_in" || (held === "" && brk?.code === "agent.auth_required"))
      ? { agent: heldAgent, failedAt: brk?.step.ts ?? 0 }
      : null;
  // with no matter open there is no thread to note: the fallback alone, and the thread's chunk stays unloaded
  const noteFor = (fallback: ReactNode) =>
    matter === null ? (
      fallback
    ) : (
      <Suspense fallback={fallback}>
        <AfterSignInNote
          transport={transport}
          stream={stream}
          thread={session.thread}
          expired={expired}
          fallback={fallback}
        />
      </Suspense>
    );
  const retry = () => {
    if (stream !== null) store.retry(stream);
  };
  // the one prompt that takes the keys, read here once a change rather than by every row
  const keyed = useStreamPart(store, stream, keyedRequest);
  useEffect(() => onThread?.(session.thread), [onThread, session.thread]);
  // a send refused as thread.background_work while the view showed work (an answer, a helper card) says so until
  // that work has ended: once the view is quiet the line goes, nothing being left to wait for (RC, 27 Nov). Refused
  // with the view quiet already, the work is one the view can't show, and the line stays until the next send
  const quiet = useQuiet(stream);
  const background = session.refused === "thread.background_work";
  // kept from render to render, as React keeps state from earlier renders: set during render, so no second commit
  const [workSeen, setWorkSeen] = useState(false);
  const seen = background && (workSeen || !quiet);
  if (seen !== workSeen) setWorkSeen(seen);
  const waited = background && quiet && workSeen;
  const shownRefused = (waited ? null : session.refused) ?? openRefused;
  // a folder gone, or not the matter's: Locate folder on the line (act-refusals.ts)
  const locate = useLocateFolder();
  // every send in a conversation carries the model and effort the next message goes with, steers included: the host
  // drops them from a steer that joins the running answer (a draft's go with create_thread). A held plan goes with
  // the message, its own picks in place of the conversation's, and stays held until the header names its agent
  // (held-agent.ts), so a message sent while a queued switch waits goes to the new agent too
  const ask = async (text: string, how?: AskHow) => {
    const send = hold.send;
    const config = send === null ? thread.config : send.config;
    const ok = await session.ask(text, {
      ...how,
      ...(send === null ? {} : { agent: send.agent, accepted: hold.sent }),
      ...(config === undefined ? {} : { config }),
    });
    return ok;
  };
  // the switch the host took: the held agent once its message is in (queued or started), until the hold ends; the
  // room names it in the header from then (room.tsx), and the status line says its plan, not "from your next message"
  const switched = hold.send !== null && hold.turn !== null ? hold.send.agent : null;
  const switchThread = session.thread;
  // told only on a change from what was told: a call that changes nothing would still render the room once more
  const told = useRef<AgentId | null>(null);
  useEffect(() => {
    if (switchThread === null || told.current === switched) return;
    told.current = switched;
    onSwitch?.(switchThread, switched);
  }, [onSwitch, switchThread, switched]);
  // the hold ends with a switch that can't happen any more: too long to hand over, or its message gone from the queue
  useHoldEnds(hold, store, stream, live && brk?.code === "prompt.handoff_too_long" ? brk.id : null);
  // the matter's papers for the composer's `@`, read from the host only once `@` first opens its menu
  const matterId = matter?.matter ?? null;
  const mentions = useMemo(() => paperMentions(transport, matterId), [transport, matterId]);
  // the thread's chunk, in memory before the first view or the first answer, once a matter opens: never at boot or
  // under the welcome, where it would only compete with the first screen
  const opened = matter !== null;
  useEffect(() => {
    if (opened) void loadThread();
  }, [opened]);
  // folder rights: the notice, once per matter until Close
  const noted = notedFolder(matter?.folder_support);
  const [closed, setClose] = useState<MatterId | null>(null);
  const notice =
    matter !== null &&
    noted !== null &&
    closed !== matter.matter &&
    !folderShut?.has(matter.matter);
  return (
    <>
      {notice && (
        <Suspense fallback={null}>
          <FolderNotice
            key={matter.matter}
            kind={noted}
            onClose={() => {
              folderShut?.add(matter.matter);
              setClose(matter.matter);
            }}
          />
        </Suspense>
      )}
      <ThreadActionsContext value={session.actions}>
        {/* the list's box, holding Thread, whose .room-thread is the scroller inside it; below 640 px it takes the
            thread's place in the one column (responsive.css orders the thread first); Home hides it (home.css) */}
        <div
          data-testid="transcript"
          className="room-transcript flex min-h-0 flex-1 flex-col max-mid:order-1"
        >
          {/* empty with no matter open, and until the thread's chunk is in: its arrival is one commit */}
          {opened && (
            <Suspense fallback={null}>
              <KeyedRequestContext value={keyed}>
                <FolderSupportContext value={matter?.folder_support}>
                  <MatterFolderContext value={matter?.folder_display || null}>
                    <LazyThreadList
                      transport={transport}
                      stream={stream}
                      busy={busy}
                      sent={session.sentTurn}
                      matterId={matterId}
                      matterName={matter?.name ?? null}
                    />
                  </MatterFolderContext>
                </FolderSupportContext>
              </KeyedRequestContext>
            </Suspense>
          )}
        </div>
      </ThreadActionsContext>
      {!archived && <BrowserAskCard />}
      {archived ? (
        <ArchivedLine />
      ) : (
        <WorkComposer
          ref={field}
          drafts={drafts}
          draftKey={draftKey}
          choice={shownChoice}
          menus={menus}
          back={switched === null ? hold.back : null}
          plan={switched === null ? (hold.plan ?? plan) : plan}
          commands={commands}
          mentions={mentions}
          disabled={matter === null}
          matter={matterId}
          busy={busy}
          matterBusy={matterBusy(matter?.status)}
          doing={doing}
          condensing={condensing}
          asks={asks}
          refused={shownRefused}
          {...(locatable(shownRefused) && locate !== null
            ? { refusedActions: <LocateButton onLocate={locate} /> }
            : {})}
          failed={
            failed === null
              ? null
              : lines !== null
                ? lines.streamFailedLine(lang, failed, retry, agentPlan)
                : // the thread's chunk never came in (chunk.ts's NoThread): the code's words, never no line
                  {
                    state: {
                      kind: "wait",
                      words: errorWords(lang, failed.code, agentPlan),
                      pill: null,
                      code: failed.code,
                    },
                    testId: "stream-failed",
                  }
          }
          stopped={expired === null ? stopped : null}
          noteFor={noteFor}
          gateYields={expired !== null}
          refill={refillOf(brk, live, restart)}
          onAsk={ask}
          onStop={session.stop}
          paused={paused}
          transport={transport}
          stream={stream}
          thread={session.thread}
        />
      )}
    </>
  );
}
