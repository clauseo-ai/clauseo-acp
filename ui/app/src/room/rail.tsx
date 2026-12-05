// The room's rail: the parts' Rail with a MatterRow for every matter the host lists (matters.ts), the scratch matter
// as Quick questions, the list's first row. The matters stand in Needs you (triage.ts: a permission or a question waiting, then an answer
// ready and unseen, then a failure unseen), then Working (answering now), then Pinned, then the rest, Working and the
// rest each by their latest activity; the rest is headed "Other matters" under any group above it, "Matters" alone. With the
// NextHost's matters part, Pinned, Recent (the five opened last), finding by name and client, and each row's menu (Pin,
// Locate folder, Show in Finder, Remove from the list, which asks first), and Locate folder beside a refused Show in
// Finder's words on the row; without it, finding by name only, and a menu of Show in Finder
// alone. What each row says it's doing comes from matters.ts's status,
// its moments put in the lawyer's clock as the rail renders, so nothing ticks at rest; the open matter's row says
// nothing, since the lawyer is looking at it. Until the list arrives, and if it can't be read, the rail draws no list
// and no Quick questions; open, Quick questions opens as any matter does, its conversations under it. Under
// the open matter's row stand its conversations (conversations.ts), with New conversation,
// in rail-order.ts's order (what needs the lawyer, then what's answering, then the rest): a draft says "Not started
// yet", muted, and a thread with no title yet says "New conversation"; a row not open says what it's doing.
// Snooze and Done (U16b) are rail-snooze.tsx's: a row's buttons and menus, its line, the done fold and the Snoozed
// shelf; the morning sweep is sweep.ts's. Snoozes are compared with the newest of the views' times and the moment
// the pointer came or went, or the window came back, so a snooze whose time has come ends at the next render with
// no timer.
import {
  Suspense,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
} from "react";
import {
  Rail,
  type FindSearch,
  type MatterRowProps,
  type RailGroup,
} from "@clauseo/components/clauseo/rail.tsx";
import type { ConversationRowProps } from "@clauseo/components/clauseo/rail-conversations.tsx";
import { RailSwitch } from "@clauseo/components/clauseo/rail-switch.tsx";
import { RailRecent } from "@clauseo/components/clauseo/rail-recent.tsx";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { errorWords } from "@clauseo/components/lib/words-errors.ts";
import type { Lang } from "@clauseo/components/lib/display.ts";
import { frame } from "@clauseo/components/lib/words-frame.ts";
import { useWords } from "@clauseo/components/lib/words.ts";
import { isolate } from "@clauseo/components/lib/bidi.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import type { MatterId } from "../transport/protocol.ts";
import type { AllThreads } from "./all-threads.ts";
import type { MatterInfo, MatterStatus } from "./host-next.ts";
import { openConversation } from "./open-conversation.ts";
import { locatable } from "./act-refusals.ts";
import { LocateButton } from "./locate-button.tsx";
import { railView, recentDays } from "./rail-lists.ts";
import { RailTriage } from "./rail-triage.ts";
import { activityOrder, type TriageStatus } from "./triage.ts";
import { ConversationOrder } from "./rail-order.ts";
import { planName } from "./agent.ts";
import { rowWords } from "./conversation-status.ts";
import type { ConversationRow, Conversations, ConversationsView } from "./conversations.ts";
import type { Matters, MattersView } from "./matters.ts";
import { LazyFindResults, preloadFind } from "./find-load.ts";
import { clockOf } from "./when.ts";
import { matterSnooze, snoozedShelf, splitConversations, useSnooze } from "./rail-snooze.tsx";
import { preloadSnooze } from "./snooze-load.ts";
import { useRailClock } from "./sweep.ts";
import { notProtected } from "./protection/causes.ts";
import type { PreviewPress } from "./open.ts";

/** A row's status as MatterRow takes it: the state, and its moment as words. Working never names a time (no end
 * estimates), so it says "Answering."; a stop or a reset on another day gives its day. */
function stateWords(
  status: TriageStatus | undefined,
  now: number,
  zone: string,
  lang: Lang,
): Pick<MatterRowProps, "state" | "at" | "day"> {
  if (status === undefined) return { state: "idle" };
  if (status.at === undefined) return { state: status.state, at: "", day: "" };
  const { time, day } = clockOf(status.at, now, zone, lang);
  return { state: status.state, at: time, day };
}

/** The open matter's conversations as ConversationList takes them. A draft takes the plan it would run. A row's moment
 * goes into the lawyer's clock here, as the matters' do. A stop on another day says nothing: the row has no room for a
 * day, and "Stopped at 4:34 pm" alone would read as today, while "Stopped at" with no time reads as nothing. */
function conversationRows(
  talks: ConversationsView,
  conversations: Conversations,
  onConversation: () => void,
  now: number,
  zone: string,
  lang: Lang,
  /** The matter's own status (H5): whether a conversation waiting on the lawyer asks a permission or a question. */
  matter?: MatterStatus,
): ConversationRowProps[] {
  const untitled = mt(lang, "New conversation");
  // a draft has no title yet: its row says so, not the same words as the button that makes it (New conversation)
  const notStarted = mt(lang, "Not started yet");
  const titleOf = (row: ConversationRow | undefined) =>
    row?.title ?? (row?.thread === null ? notStarted : untitled);
  return talks.rows.map((row) => {
    const words = rowWords(row, matter);
    const stopped = words.state === "stopped" ? clockOf(words.at, now, zone, lang) : null;
    const state = stopped !== null && stopped.day !== "" ? "idle" : words.state;
    // a failure keeps its mark on another day: its words, under the pointer, say the day
    const failed = words.state === "failed" ? clockOf(words.at, now, zone, lang) : null;
    // a row waiting for its matter names no conversation: only an undo, a restore or a move holds one (24 Nov)
    const extra =
      stopped !== null && state === "stopped"
        ? { at: stopped.time }
        : failed !== null
          ? { at: failed.time, day: failed.day }
          : {};
    return {
      id: row.key,
      title: titleOf(row),
      draft: row.thread === null,
      agent: planName(row.agent ?? talks.agent, talks.agents),
      state,
      ...extra,
      current: row.key === talks.open,
      testId: "conversation",
      onOpen: () => {
        conversations.open(row.key);
        onConversation();
      },
      // a conversation the host has: Rename, in its actions, and why the host refused the last one
      ...(row.thread === null
        ? {}
        : { onRename: (title: string) => conversations.rename(row.key, title) }),
      ...(row.renameRefused === undefined
        ? {}
        : { renameRefused: errorWords(lang, row.renameRefused) }),
    };
  });
}

/** The rows whose browser waits on the lawyer, but the open one, ask as a question does (decision record 0065): the
 * agent's turn runs on while it waits, so its own status says Answering. */
function browserRows(
  rows: ConversationRowProps[],
  talks: ConversationsView,
  waits: ReadonlySet<string> | undefined,
): ConversationRowProps[] {
  if (waits === undefined || waits.size === 0) return rows;
  const asking = new Set(
    talks.rows.filter((r) => r.thread !== null && waits.has(r.thread)).map((r) => r.key),
  );
  return rows.map((row) =>
    asking.has(row.id) && !row.current ? { ...row, state: "question" as const } : row,
  );
}

/** How many matters Recent shows: the five opened last. */
const RECENT = 5;

export function RoomRail({
  transport,
  matters,
  view,
  conversations,
  talks,
  threads,
  open,
  onNewMatter,
  onNewMatterPreload,
  onMoved,
  onConversation,
  onStartNew,
  newMatterRef,
  onEscape,
  onSettings,
  notice,
  place,
  beside,
  browserWaits,
  preview,
}: {
  /** For Find's search inside the matters, and opening a paper it finds. */
  transport: HostTransport;
  matters: Matters;
  view: MattersView;
  conversations: Conversations;
  /** The open matter's conversations. */
  talks: ConversationsView;
  /** Every matter's threads, for Needs you and Recent. */
  threads: AllThreads;
  /** Matters, pressed below 1200 px: the rail stands open over the work. */
  open: boolean;
  onNewMatter: () => void;
  /** New matter's button hovered or focused, before it is pressed. */
  onNewMatterPreload?: () => void;
  /** A matter was opened from the rail. */
  onMoved: () => void;
  /** A conversation was opened, or a new one started, from the rail: the folded rail closes, and the field takes the
   * focus the conversations ask for. */
  onConversation: () => void;
  /** Heard just before New conversation starts one from the rail: the room ends Versions, back to now. False: Versions
   * can't end yet (its dialog asks, or a restore or undo runs), and no conversation starts. */
  onStartNew?: (() => boolean) | undefined;
  newMatterRef: Ref<HTMLButtonElement>;
  /** Escape inside the rail. */
  onEscape: () => void;
  /** Settings at the rail's foot, pressed; left out where there is no settings window to open (outside the desktop
   * app), and the rail draws no Settings. */
  onSettings?: (() => void) | undefined;
  /** Optional: what the room says about Clauseo itself (R23's update notice), at the rail's foot. */
  notice?: ReactNode;
  /** Optional: Skills and connectors' row (library/room-place.tsx), on the foot's line before Settings. */
  place?: ReactNode;
  /** Optional: Home's button (home/home-row.tsx), beside New matter. */
  beside?: ReactNode;
  /** Optional: the threads whose browser waits on the lawyer (browser/use-browser.ts): their rows, and their matters'
   * rows, ask as a question does, in court yellow. */
  browserWaits?: ReadonlySet<string> | undefined;
  /** A paper Find found opens as a tab of the pane when it has a preview (preview/which.ts). */
  preview?: PreviewPress | undefined;
}) {
  const w = useWords();
  const every = useSyncExternalStore(threads.subscribe, threads.view, threads.view);
  const { refusals } = matters;
  const refused = useSyncExternalStore(refusals.subscribe, refusals.view, refusals.view);
  const zone = view.zone;
  // the last moment the pointer came or went, or the window came back
  const [stamp, setStamp] = useRailClock(transport, zone);
  // whether the focus is inside the rail: rows hold their groups while it is, as under the pointer
  const [focused, setFocused] = useState(false);
  const now = Math.max(view.now, every.now, stamp);
  // where the pointer and the focus are, as the last events said, for a line that arrives later (rail-snooze.tsx)
  const onRail = useRef({ pointer: false, focus: false });
  const snooze = useSnooze(transport, () => onRail.current.pointer || onRail.current.focus);
  // Snooze and Done's later chunk, warmed once a matter is open and the page is idle (at once where there's no idle
  // callback): never at boot or under the welcome, which has no conversation to snooze. The pointer or the focus on
  // the rail still starts it sooner
  const matterOpen = view.open !== null;
  useEffect(() => {
    if (!matterOpen) return;
    // no idle callback (WebKit's WKWebView): at once, as the thread chunk is warmed
    if (typeof requestIdleCallback !== "function") return void preloadSnooze();
    const idle = requestIdleCallback(() => void preloadSnooze());
    return () => cancelIdleCallback(idle);
  }, [matterOpen]);
  const sc = { snooze, now, zone, lang: w.lang };
  const detailed = view.detailed;
  const [triager] = useState(() => new RailTriage());
  const [ordering] = useState(() => new ConversationOrder());
  // whether the pointer is over the rail: rows hold their groups while it is
  const [over, setOver] = useState(false);
  const [list, setList] = useState(railView.get);
  // rows hold their groups under the pointer, with the focus in the rail, and while a line stands in a row's place
  const holding = over || focused || snooze.lines.size > 0;
  const placed = triager.of({
    matters: view.matters,
    status: view.status,
    lists: every.lists,
    open: view.open?.matter ?? null,
    over: holding,
    now,
  });
  const room = { matters, conversations };
  const untitled = mt(w.lang, "New conversation");
  const row = (m: MatterInfo): MatterRowProps => {
    const current = view.open?.matter === m.matter;
    const triaged = placed.rows.get(m.matter);
    // a row that needs the lawyer names the conversation behind it, and a press opens that conversation
    const behind =
      current || triaged === undefined || triaged.need === null ? null : triaged.thread;
    const ordered =
      current && talks.matter === m.matter && talks.phase !== "loading"
        ? { ...talks, rows: ordering.of(talks.rows, now, holding) }
        : null;
    const split =
      ordered === null
        ? null
        : splitConversations(
            sc,
            ordered.rows,
            browserRows(
              conversationRows(ordered, conversations, onConversation, now, zone, w.lang, m.status),
              ordered,
              browserWaits,
            ),
          );
    // a refused Show in Finder says why on the row's note line until the next try (act-refusals.ts)
    const said = refused.get(m.matter);
    const revealed = said?.act === "reveal" ? said.code : null;
    const findFolder = m.folder_state === "missing" || locatable(revealed);
    const snoozing = matterSnooze(sc, m, every.lists.get(m.matter), placed.group.get(m.matter));
    // the refusal's words have Locate folder beside them, as the menu has it, where the matters part can relocate
    const locate =
      detailed && locatable(revealed) ? (
        <LocateButton onLocate={() => void matters.locate(m.matter)} />
      ) : null;
    const below =
      locate === null ? (
        snoozing.below
      ) : (
        <>
          {locate}
          {snoozing.below}
        </>
      );
    return {
      id: m.matter,
      name: m.name,
      note: revealed === null ? "" : errorWords(w.lang, revealed),
      locateAsked: locatable(revealed),
      hint:
        m.folder_display === undefined || m.folder_display === "" ? "" : isolate(m.folder_display),
      current,
      // the menu's Locate folder follows the folder, apart from the status: the open row says nothing, yet offers it
      moved: m.folder_state === "missing",
      // the matter the lawyer is looking at says nothing: its work is in view
      ...(current
        ? { state: "idle" as const }
        : browserWaits !== undefined &&
            every.lists.get(m.matter)?.some((t) => browserWaits.has(t.thread)) === true
          ? { state: "question" as const, at: "", day: "" }
          : stateWords(triaged?.status, now, zone, w.lang)),
      ...(behind === null ? {} : { where: behind.title ?? untitled }),
      testIds: { row: "matter-row" },
      // UC: Not protected, as the row has it now (matters.ts takes protection_changed onto it)
      unprotected: notProtected(m.protection),
      // the open matter's conversations, once its list is in
      ...snoozing,
      ...(below === undefined ? {} : { below }),
      ...(split !== null
        ? {
            conversations: split.rows,
            conversationsDone: split.done,
            onNewConversation: () => {
              // the button stays as it is rather than greying: Versions' dialog is modal and stands while its act
              // runs, so the rail can't be pressed then anyway; this only guards it, and nothing happens
              if (onStartNew?.() === false) return;
              conversations.startNew();
              onConversation();
            },
            conversationPlan: talks.plan,
            newConversationTestId: "new-conversation",
          }
        : {}),
      onOpen:
        behind === null
          ? () => {
              matters.open(m.matter);
              onMoved();
            }
          : () => {
              openConversation(room, m.matter, behind.thread);
              onConversation();
            },
      // Show in Finder (File Explorer): the menu greys it while the folder has moved
      onReveal: () => void matters.reveal(m.matter),
      ...(detailed
        ? {
            pinned: m.pinned,
            onPin: (pinned: boolean) => void matters.pin(m.matter, pinned),
            onRemove: () => void matters.forget(m.matter),
            ...(findFolder ? { onLocate: () => void matters.locate(m.matter) } : {}),
          }
        : {}),
    };
  };
  const folders = view.matters.filter((m) => m.kind !== "scratch");
  const scratch = view.matters.find((m) => m.kind === "scratch");
  const pinned = folders.filter((m) => placed.group.get(m.matter) === "pinned");
  const of = (g: "working" | "rest") =>
    folders.filter((m) => placed.group.get(m.matter) === g).sort(activityOrder);
  const byId = new Map(folders.map((m) => [m.matter, m]));
  const needs = placed.needs.flatMap((id) => byId.get(id) ?? []);
  const working = of("working");
  const rest = of("rest");
  const above = pinned.length + needs.length + working.length > 0;
  // Quick questions, the scratch matter: the list's first row, always, opened as any matter is, its conversations and
  // New conversation under it, so a quick question can start afresh or go back to an earlier one; its row has no menu
  // (no folder of the lawyer's to show, pin or remove)
  const quick =
    scratch === undefined
      ? undefined
      : {
          ...row(scratch),
          name: w.t("Quick questions"),
          hint: "",
          moved: false,
          pinned: undefined,
          onPin: undefined,
          onLocate: undefined,
          onReveal: undefined,
          onRemove: undefined,
          testIds: { row: "quick-questions" },
        };
  const groups: RailGroup[] = [
    ...(needs.length === 0
      ? []
      : [{ when: frame(w.lang, "Needs you"), matters: needs.map(row), testId: "rail-needs-you" }]),
    ...(working.length === 0
      ? []
      : [{ when: frame(w.lang, "Working"), matters: working.map(row), testId: "rail-working" }]),
    {
      when: above ? frame(w.lang, "Other matters") : w.t("Matters"),
      matters: rest.map(row),
      testId: "rail-rest",
    },
  ];
  const recent = detailed
    ? folders
        .filter((m) => m.last_opened !== undefined)
        .sort((a, b) => (b.last_opened ?? 0) - (a.last_opened ?? 0))
        .slice(0, RECENT)
        .map(row)
    : [];
  const all = folders.map((m) => ({
    ...row(m),
    client: detailed ? (m.client ?? "") : "",
  }));
  // Find searches inside the matters (find-results.tsx, loaded as the field is hovered or focused)
  const results = (search: FindSearch) => (
    <Suspense fallback={null}>
      <LazyFindResults
        transport={transport}
        search={search}
        matters={matters}
        conversations={conversations}
        view={view}
        talks={talks}
        rows={new Map(folders.map((m, i) => [m.matter, all[i] ?? row(m)]))}
        every={every}
        onMoved={onMoved}
        onConversation={onConversation}
        preview={preview}
      />
    </Suspense>
  );
  const openScratch = (id: MatterId) => () => {
    matters.open(id);
    onMoved();
  };
  return (
    <Rail
      groups={groups}
      pinned={pinned.map(row)}
      open={open}
      onNewMatter={onNewMatter}
      {...(onNewMatterPreload === undefined ? {} : { onNewMatterPreload })}
      newMatterRef={newMatterRef}
      brand
      // nothing to find on an empty rail
      {...(folders.length === 0
        ? {}
        : {
            find: {
              all,
              recent,
              covers: detailed ? ("nameClient" as const) : ("name" as const),
              results,
              onPreload: () => void preloadFind(),
            },
          })}
      {...(quick === undefined ? {} : { scratch: quick })}
      {...(beside === undefined ? {} : { beside })}
      empty={view.phase === "ready"}
      aside={
        <RailSwitch
          view={list}
          onView={(v) => {
            railView.set(v);
            setList(v);
          }}
          testId="rail-switch"
        />
      }
      {...(list === "recent"
        ? {
            list: (
              <Suspense fallback={null}>
                <RailRecent
                  days={recentDays({
                    lists: every.lists,
                    matters: view.matters,
                    current: talks.thread,
                    now,
                    zone,
                    lang: w.lang,
                    onOpen: (matter, thread) => {
                      openConversation(room, matter, thread);
                      onConversation();
                    },
                  })}
                  testId="rail-recent"
                />
              </Suspense>
            ),
          }
        : {})}
      shelf={snoozedShelf(
        sc,
        view.matters,
        every.lists,
        {
          conversation: (matter, thread) => {
            openConversation(room, matter, thread);
            onConversation();
          },
          matter: (id) => openScratch(id)(),
        },
        placed.group,
      )}
      onHover={(on) => {
        onRail.current.pointer = on;
        setOver(on);
        setStamp(Date.now());
        if (on) void preloadSnooze();
        else {
          // the pointer leaving lets the rows go where they now belong, as before; the focus holds them only from the
          // keyboard
          onRail.current.focus = false;
          setFocused(false);
          snooze.leave();
        }
      }}
      onFocusMove={(inside, elsewhere) => {
        onRail.current.focus = inside;
        setFocused(inside);
        if (inside) void preloadSnooze();
        if (elsewhere) snooze.leave();
      }}
      onEscape={onEscape}
      {...(onSettings === undefined ? {} : { onSettings })}
      {...(notice === undefined ? {} : { notice })}
      {...(place === undefined ? {} : { place })}
      testIds={{
        newMatter: "new-matter",
        find: "find",
        settings: "open-settings",
        scratch: "rail-scratch",
      }}
    />
  );
}
