// The room's frame, as the approved room composes it (design/03-system/src/pages/room/room.tsx): one RoomScopeProvider
// with Base UI's CSP mode inside, then the window: the toolbar, the rail, the work and the wall, laid out by shell.css
// and responsive.css. Three columns from 1200 px, the rail folded behind the sidebar's toggle as a floating panel from
// 640 px, one column below (a phone's width); the sidebar and the papers each hide on their toggle (room-layout.ts). The rail is U2's (rail.tsx over matters.ts); the work is the live thread (thread/work.tsx). The window
// draws its own frame (H19): the toolbar is the title bar, with the caption buttons wired to the window off the Mac and macOS's own traffic
// lights over the corner lights' place on it, inside the desktop app; elsewhere (tests, the probe, a browser) the
// buttons log their presses and the lights are painted. The plan is the open conversation's agent's (limits/live-plan.tsx, U12); until a host query no search, and
// until H5 nothing under a matter's title (the scratch matter's line stands). The wall
// lists H8's papers (host-next.ts's papers part, which the desktop gives through host-wire.ts). Folded, the rail closes
// on Escape and on opening a matter or making one, and focus goes back to the sidebar's toggle; opening a conversation
// or starting one closes it too, and the field takes the focus. The toggle carries the court-yellow dot while another
// matter waits on the lawyer out of sight. Cmd+N on the Mac, Ctrl+N elsewhere, starts a new conversation in the open matter, and Shift with it opens
// New matter, as the Mac's native menu does too (room-commands.ts); until its first
// question, the reading column's top says what it reads, once the matter's papers are counted. A link or paper in an
// answer opens through the host (open.ts, H11), and so does a matter row's Show in Finder; a Word document's tile, and a
// change note naming one, open it in Word (word/open-in-word.ts; the tiles are paper-wall.tsx). A refused open or show
// says why where it came from, with Locate folder for a folder gone or not the matter's (act-refusals.ts; the room
// gives LocateFolderContext for the open matter). Versions opens and shows files through the transport's own open_file
// and reveal unless a test or the review page passes stand-ins. Settings opens in its own
// window from the rail's foot and on Ctrl+, (⌘, on the Mac, settings-key.ts), where the host has that window.
import {
  lazy,
  Suspense,
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { late } from "@clauseo/components/lib/late.ts";
import { langOfText } from "@clauseo/components/lib/script.ts";
import { EmptyPapers } from "@clauseo/components/clauseo/empty.tsx";
import { useRoom } from "@clauseo/components/clauseo/room-scope.ts";
import { RoomScopeProvider } from "@clauseo/components/clauseo/room-scope-provider.tsx";
import { RoomToolbar } from "@clauseo/components/clauseo/room-toolbar.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { frame } from "@clauseo/components/lib/words-frame.ts";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { useWords } from "@clauseo/components/lib/words.ts";
import { MarkdownHostContext, PaperLinksContext } from "@clauseo/components/markdown/host.ts";
import { PartsRoot } from "@clauseo/components/ui/root.tsx";
import { frameBatch } from "../store/batch.ts";
import { blockedSitesOf } from "../store/blocked-sites.ts";
import { connectorsStoreOf } from "../store/connectors.ts";
import { StoreContext } from "../store/hooks.ts";
import { LimitsContext, limitsStoreOf } from "../store/limits.ts";
import { createViewStore } from "../store/store.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import type { MatterId } from "../transport/protocol.ts";
import type { AgentName } from "@clauseo/components/lib/words-errors.ts";
import { kindOf, knownPlan } from "./agent.ts";
import { planLine, useKeyInUse } from "./key-in-use.ts";
import { AgentPlanContext, useThreadAgentName } from "./thread/agent-plan.ts";
import { Conversations } from "./conversations.ts";
import { AllThreads } from "./all-threads.ts";
import { RoomNotices } from "./notices.tsx";
import { CaseLawOffer } from "./connectors/case-law-offer.tsx";
import { useNoticePlace } from "@clauseo/components/clauseo/rail-shown.ts";
import { useHostFullScreen } from "./host-full-screen.ts";
import { railWaits } from "./triage.ts";
import { LivePlan } from "./limits/live-plan.tsx";
import { Matters } from "./matters.ts";
import { settingsOpener } from "./open.ts";
import { useRoomHosts, useTransportStandIns } from "./room-hosts.ts";
import { useRoomLayout } from "./room-layout.ts";
import { usePaperLinks } from "./paper-links.ts";
import { useMatterMoves, usePapers } from "./use-papers.ts";
import { LocateFolderContext } from "./act-refusals.ts";
import { LocateGate, LocateWarningHost, LocatedFolder } from "./moved.tsx";
import { usePickWait } from "./picker-wait.ts";
import { useDraftMenus } from "./config-menus.ts";
import { FolderChooserHost } from "./folder-chooser-host.tsx";
import { PickerLine } from "@clauseo/components/clauseo/picker-line.tsx";
import { unprotectedFolder } from "./folder-support.ts";
import { RoomRail } from "./rail.tsx";
import { useSettingsKey } from "./settings-key.ts";
import { focusFind, useFindKey } from "./find-key.ts";
import { useRoomCommands } from "./room-commands.ts";
import { useQuitKey } from "./quit-key.ts";
import { ScratchLine } from "./scratch-line.tsx";
import { MatterBlockedLine } from "./matter-blocked.tsx";
import { PermissionsBand } from "./permissions-band.tsx";
import type { StandIns } from "./versions/stand-ins.ts";
import { useVersions } from "./versions/use-versions.ts";
import { WordOpenContext } from "./word/open-in-word.ts";
import { useRoomDocPane } from "./preview/room-docs.ts";
import { FolderPlaceContext } from "./folder-place.ts";
import { PaperWall } from "./paper-wall.tsx";
import { RoomPane } from "./room-pane.tsx";
import { RoomBrowserTab } from "./browser/browser-pane.tsx";
import { RoomBrowserContext, useRoomBrowser } from "./browser/use-browser.ts";
import { HelperPaneContext, useHelperPaneState } from "./thread/helper-pane.ts";
import { NewConversationLine } from "./new-conversation-line.tsx";
import { SampleTasks } from "./sample-tasks.tsx";
import { cloudOnlyCount, hasLine, wallEmpty } from "./wall-away.ts";
import { clockOf } from "./when.ts";
import { useJumpFollows } from "./thread/jump-entry.ts";
import { useShownAgent, type Holds } from "./held-agent.ts";
import type { Drafts } from "./thread/session.ts";
import { Work } from "./thread/work.tsx";
import { tauriWindowControls, type WindowControls } from "../transport/window-controls.ts";
import { useWindowFrame } from "../window/use-window-frame.ts";
import { hasSetup, OfferSlot } from "./first-run/hold.ts";
import { FirstRun } from "./first-run/first-run.tsx";
import { useFirstStartHold } from "./first-run/first-start-hold.ts";
import { useDeciding } from "./deciding.ts";
import { FirstMark } from "./first-mark.tsx";
import { ProtectionContext } from "./protection/context.ts";
import { useRoomProtection } from "./protection/use-room-protection.tsx";
import { useSacNote } from "./sac/use-sac-note.ts";
import { useRoomPlaces } from "./home/home-place.ts";
import { OpenLibraryContext } from "../library/open-library.ts";
import { RoomViewsContext, useRoomViewsOf } from "./views/beside.ts";
import { ViewTab } from "./views/view-tab.tsx";

/** H13's line atop a retried conversation, loaded only when one opens. */
const RetriedLine = lazy(() =>
  late(import("./retried-line.tsx")).then((m) => ({ default: m.RetriedLine })),
);

/** The one-time Smart App Control note on Windows (sac/), loaded only when it shows. */
const SacNote = lazy(() =>
  late(import("./sac/sac-note.tsx")).then((m) => ({ default: m.SacNote })),
);

/** New matter's dialog, loaded the first time it opens, or before that when its button is hovered or focused. */
const loadNewMatter = () => late(import("./new-matter.tsx"));
const NewMatter = lazy(() => loadNewMatter().then((m) => ({ default: m.NewMatter })));
const preloadNewMatter = () => void loadNewMatter();

/** The room: its own scope, and Base UI's CSP mode for everything inside it, so no part writes a style element. */
export function Room({
  transport,
  windowControls,
  standIns,
}: {
  transport: HostTransport;
  /** Optional, for tests: the window's controls in place of Tauri's, which the room makes itself inside the desktop
   * app. */
  windowControls?: WindowControls | null | undefined;
  /** Optional, for tests and the review page: what Versions can do once host changes land (versions/stand-ins.ts). */
  standIns?: StandIns | undefined;
}) {
  return (
    <RoomScopeProvider>
      <PartsRoot>
        {/* the limits view (U12): the toolbar's plan and the composer's warning read it */}
        <LimitsContext value={limitsStoreOf(transport)}>
          <RoomFrame transport={transport} windowControls={windowControls} standIns={standIns} />
          {/* Clauseo's own folder chooser, where Windows' folder window would stall: one for every pick */}
          <FolderChooserHost transport={transport} />
        </LimitsContext>
      </PartsRoot>
    </RoomScopeProvider>
  );
}

function RoomFrame({
  transport,
  windowControls,
  standIns,
}: {
  transport: HostTransport;
  windowControls: WindowControls | null | undefined;
  standIns: StandIns | undefined;
}) {
  const w = useWords();
  const room = useRoom();
  const { nodes } = room;
  const [railOpen, setRailOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  // the picker's line while a moved folder's Locate waits on the picker
  const locating = usePickWait();
  // the dialog mounts with its first opening and stays mounted, so it keeps its closing and its state as before
  const [newMounted, setNewMounted] = useState(false);
  const newMatter = useRef<HTMLButtonElement>(null);
  const railToggle = useRef<HTMLButtonElement>(null);
  // a matter made from the folded rail folds it, so focus goes back to the sidebar's toggle, not to New matter's hidden
  // button
  const madeFolded = useRef(false);
  const [newFocus] = useState(() => ({
    get current(): HTMLElement | null {
      return madeFolded.current ? railToggle.current : newMatter.current;
    },
  }));
  // the app's view store; a room mounted alone (tests, the review) makes its own, and gives it to the work
  const shared = use(StoreContext);
  const [store] = useState(() => shared ?? createViewStore(transport, { batch: () => frameBatch }));
  const [matters] = useState(() => new Matters(transport, store));
  // each conversation's composer draft, kept here, above Work's key, so it outlives a visit to another conversation
  const [drafts] = useState<Drafts>(() => new Map());
  const [holds] = useState<Holds>(() => new Map());
  const [folderShut] = useState(() => new Set<MatterId>());
  const [conversations] = useState(() => new Conversations(transport, store, matters, drafts));
  useEffect(() => matters.start(), [matters]);
  useEffect(() => conversations.start(), [conversations]);
  // every matter's threads, for the rail's Needs you and Recent
  const [threads] = useState(() => new AllThreads(matters.next));
  useEffect(() => threads.start(), [threads]);
  const view = useSyncExternalStore(matters.subscribe, matters.view, matters.view);
  const waiting = () => railWaits(view, threads);
  const waits = useSyncExternalStore(threads.subscribe, waiting, waiting);
  const talks = useSyncExternalStore(
    conversations.subscribe,
    conversations.view,
    conversations.view,
  );
  // a Find result's jump to an entry ends once another conversation opens
  useJumpFollows(talks.thread, talks.drafting);
  const link = useMemo(
    () => ({
      thread: talks.thread,
      create: conversations.create,
      sent: conversations.sent,
      refused: talks.refused,
      ...(talks.canRetry ? { retry: conversations.retry } : {}),
    }),
    [talks.thread, talks.refused, talks.canRetry, conversations],
  );
  const retried = talks.retried;
  // a new conversation's plan (both where the room sets one up), until its first question fixes it
  const choice = useMemo(
    () =>
      talks.drafting && talks.options.length > 1
        ? {
            value: talks.agent,
            options: talks.options,
            segmented: talks.options,
            onValueChange: (agent: string) => conversations.choose(agent),
          }
        : undefined,
    [talks.drafting, talks.options, talks.agent, conversations],
  );
  const open = view.open;
  const setup = hasSetup(transport);
  const first = useFirstStartHold(setup, view, threads);
  // until the list says welcome or room, the room is unseen and the page's mark stands (deciding.ts)
  const deciding = useDeciding(setup, view.phase);
  const moved = useMatterMoves(store, matters.next.papers, open?.matter ?? null);
  const listed = usePapers(matters.next.papers, matters.next.app, open?.matter ?? null, moved);
  const papers = listed?.papers ?? null;
  // the answers' host and the papers' openers; a paper with a preview opens as a tab (preview/, decision record 0068)
  const hosts = useRoomHosts(transport, open?.matter ?? null, listed, matters, w.lang);
  const { answers, word } = hosts;
  const paperLinks = usePaperLinks(open?.matter ?? null, listed, open?.folder_display || null);
  // the open matter's refused open (an answer's paper, Find's), on the composer's line; Locate
  // folder for its folder
  const { refusals } = matters;
  const refused = useSyncExternalStore(refusals.subscribe, refusals.view, refusals.view);
  const opened = open === null ? undefined : refused.get(open.matter);
  const locate = open === null ? null : () => void matters.locate(open.matter, locating.track);
  const ownStandIns = useTransportStandIns(transport);
  const sac = useSacNote(transport);
  const { platform } = useDisplay();
  // Versions, for the open matter: the timeline in the rail's place while open, the band over the work
  const versions = useVersions({
    transport,
    store,
    matter: open?.matter ?? null,
    thread: open !== null && talks.matter === open.matter ? talks.thread : null,
    papers,
    lister: matters.next.papers,
    platform,
    standIns: standIns ?? ownStandIns,
  });
  // the sidebar and the papers, each shown or hidden on its toggle, kept for the window (room-layout.ts)
  const mac = platform === "mac";
  const layout = useRoomLayout({
    transport,
    room,
    mac,
    railOpen,
    setRailOpen,
    railToggle,
    versions,
  });
  // a helper opened from its line in the answer, in the pane beside the papers (H2), for the open conversation
  const helperPane = useHelperPaneState(talks.open ?? open?.matter ?? null, () => {
    if (!layout.papers.shown) layout.papers.onToggle();
  });
  // an interactive view's reach in the room (the answers' host, the composer), and the view put beside, a tab of the
  // same pane; the tab in front, the view's only while one is beside, the browser's while it runs (browser/, 0065)
  const pane = useRoomViewsOf(transport, answers, open?.matter ?? null, layout.papers, helperPane);
  const { views, beside } = pane;
  // the open conversation's browser (browser/, decision record 0065): a tab of the same pane
  const browser = useRoomBrowser(transport, talks.thread, helperPane, pane.tab);
  const papersToggle = { ...layout.papers, testId: "wall-toggle", waits: browser.waits };
  // the documents open as tabs of the same pane (preview/room-docs.ts)
  const talk = { thread: talks.thread, conversations };
  const docPane = useRoomDocPane(hosts, browser.tab, helperPane.setTab, layout, talk);
  // the folded rail closes, and focus goes back to the sidebar's toggle, which opened it
  const fold = layout.fold;
  // a matter made or opened from New matter folds the rail, and the dialog's focus goes back to the sidebar's toggle if
  // it was open
  const foldForNew = () => {
    madeFolded.current = railOpen;
    setRailOpen(false);
    library.close();
  };
  // New conversation's key, while a matter's conversations are in and no dialog holds the keys
  const endVersions = versions.close;
  const canStart =
    open !== null &&
    !view.folderMissing &&
    !newOpen &&
    talks.matter === open.matter &&
    talks.phase !== "loading" &&
    // Versions' dialog, or a restore or undo still running, keeps the key: the dialog holds the focus, yet the key
    // still reaches the document, and ending Versions would drop the dialog or the act's result line
    versions.canLeave;
  // a new conversation is now's: Versions ends first, through its controller, and the rail comes back
  const startNew = () => {
    if (!endVersions()) return;
    conversations.startNew();
    setRailOpen(false);
    library.close();
  };
  // New matter, from its key or the native menu, as the rail's button does, wherever the rail stands
  const openNewMatter = () => {
    madeFolded.current = false;
    setNewMounted(true);
    setNewOpen(true);
  };
  // Settings, from the rail's foot and on its key (open.ts)
  const [openSettings] = useState(() => settingsOpener(transport));
  useSettingsKey(openSettings, mac);
  useQuitKey(transport, platform);
  // the connectors' store listens from the room's start (U15): a case-law hint is in no catch-up, so one sent while no
  // conversation's composer or thread is up must still be heard
  useState(() => connectorsStoreOf(transport));
  // and so does the unsafe-site list's (0053): its notices are in no catch-up either
  useState(() => blockedSitesOf(transport));
  // Find's key focuses the rail's Find from anywhere in the room, a folded rail opened first
  const [findField] = useState(() => () => document.getElementById(room.id("find")));
  const openRail = layout.openRail;
  useFindKey(findField, openRail, mac);
  // ⌘N, ⇧⌘N, the layout keys and the native menu's commands (room-commands.ts): New matter and the panels' toggles
  // wait while Versions or New matter holds the keys
  const keysFree = versions.rail == null && !newOpen;
  const newMatterNow = keysFree ? openNewMatter : null;
  const find = () => void focusFind(findField, openRail);
  useRoomCommands(
    {
      newConversation: canStart ? startNew : null,
      newMatter: newMatterNow,
      find,
      toggleSidebar: keysFree ? layout.rail.toggle : null,
      togglePapers: keysFree ? layout.papers.onToggle : null,
    },
    mac,
  );
  // the plan the open conversation uses, on the status line: its thread's, or the one a draft would run
  // nothing while the matter's list loads (its agent isn't known yet), or for an agent of no kind; a switch the host
  // took names the new agent from its send (held-agent.ts's useShownAgent)
  const openRow = talks.rows.find((r) => r.key === talks.open);
  const shown = useShownAgent(store, talks.thread, openRow?.agent ?? talks.agent);
  const openAgent = shown.agent;
  const planOfOpen =
    open === null || talks.open === null || talks.phase === "loading"
      ? null
      : knownPlan(openAgent, talks.agents);
  // the agent as the error words name it (AgentPlanContext): its kind, and its own name, the open thread's agent_name
  // when its header has one, else the settings id; undefined where not known, so those words keep Claude's line there
  const threadName = useThreadAgentName(store, talks.thread);
  // the open conversation's plan runs on the lawyer's API key: the line names the key, and a refusal is the key's
  const openKind = kindOf(openAgent, talks.agents);
  const key = useKeyInUse(transport, open === null || talks.open === null ? null : openAgent);
  const agentPlan: AgentName =
    open === null || talks.open === null || talks.phase === "loading"
      ? undefined
      : {
          kind: openKind,
          name:
            (shown.headerAgent === null || shown.headerAgent === openAgent
              ? threadName
              : undefined) ?? openAgent,
          key,
        };
  const plan = planOfOpen === null ? "" : planLine(w.lang, planOfOpen, key ? openKind : undefined);
  // UC: the open matter's protection: the composer's line and hold, the toolbar's mark, and the note
  const shield = useRoomProtection(transport, open, kindOf(openAgent, talks.agents));
  // a new conversation's model and effort, before its first question
  const draftMenus = useDraftMenus(talks, conversations, open, w.lang, shield.required);
  // a matter's name as filed is English in both languages, the scratch matter's is the room's own; with no matter, the
  // frame's words stand in its place
  const scratch = open?.kind === "scratch";
  // the window's own controls, inside the desktop app only
  const [controls] = useState(() =>
    windowControls !== undefined
      ? windowControls
      : transport.kind === "tauri"
        ? tauriWindowControls()
        : null,
  );
  // the caption buttons' commands, off the Mac: frame.json grants the Mac none, so asking would be refused each resize
  const wired = useMemo(() => (platform === "mac" ? null : controls), [platform, controls]);
  const caption = useWindowFrame(wired);
  // the rail stands beside the work (wide, the sidebar shown) and Versions doesn't hold its place
  const atRail = layout.railBeside && versions.rail == null;
  // the desktop's own word on macOS's full screen: a notched Mac's full-screen window is shorter than its screen
  const hostFullScreen = useHostFullScreen(transport);
  const notice = <RoomNotices transport={transport} threads={threads} matters={view.matters} />;
  // Skills and connectors, and Home (home-place.tsx): their rail rows, and the place in the centre (the wall hidden)
  const names = useMemo(() => new Map(view.matters.map((m) => [m.matter, m.name])), [view.matters]);
  const library = useRoomPlaces(
    {
      transport,
      names,
      plan: kindOf(talks.agent, talks.agents),
      here: open !== null && !scratch ? open.matter : null,
      onShow: () => setRailOpen(false),
    },
    { transport, matters, conversations, threads, view, talks, onStart: versions.close },
    { held: first.held, onHome: first.back },
  );
  const welcome = first.held && !first.away && !library.shown;
  const place = useNoticePlace(atRail, welcome);
  const home = library.home;
  const title =
    open !== null
      ? scratch
        ? w.t("Quick questions")
        : open.name
      : // the first screen stands with no title: the rail says "No matters yet" (design, welcome.tsx)
        view.phase === "ready" && !welcome
        ? frame(w.lang, "No matters yet")
        : "";
  return (
    <div
      className="room-window"
      data-panel={versions.open ? "" : undefined}
      data-deciding={deciding ? "" : undefined}
      {...layout.attrs}
      {...(library.shown ? { "data-wall": "hidden" } : {})}
      ref={nodes.slot("window")}
    >
      {/* index.html's own #first-mark style keeps it seen in the unseen window: visibility: visible, fixed */}
      {deciding && <FirstMark />}
      <RoomToolbar
        chrome="own"
        caption={caption}
        nativeLights={controls !== null}
        {...(hostFullScreen === undefined ? {} : { fullScreen: hostFullScreen })}
        brand
        search={false}
        unprotected={unprotectedFolder(open?.folder_support) || shield.explain !== undefined}
        onUnprotected={shield.explain}
        versions={open !== null && !library.shown}
        {...versions.toolbar}
        plan={null}
        planSlot={
          <LivePlan
            agent={agentPlan === undefined ? null : openAgent}
            agents={talks.agents}
            transport={transport}
          />
        }
        title={library.shown ? library.title : title}
        titleLang={
          open !== null && !scratch && !library.shown ? (langOfText(title) ?? "en") : w.lang
        }
        titleHint=""
        subtitle={scratch && !library.shown ? mt(w.lang, "Kept like any matter") : ""}
        history={[]}
        canUndo={false}
        railOpen={layout.rail.shown}
        onRail={layout.rail.toggle}
        railInPage={versions.rail == null}
        {...(library.shown ? {} : { papers: papersToggle })}
        // the dot while the rail is out of sight: folded, hidden, or Versions in its place
        railWaits={(waits || browser.othersWait) && !(atRail && !versions.open)}
        railRef={railToggle}
        testIds={{ title: "matter", rail: "rail-toggle" }}
      />
      {/* the sidebar's toggle opens and folds it below 1200 px; opening a matter, making one or Escape folds it again */}
      {versions.rail ?? (
        <RoomRail
          transport={transport}
          matters={matters}
          view={view}
          conversations={conversations}
          talks={talks}
          threads={threads}
          open={railOpen}
          onNewMatter={openNewMatter}
          onNewMatterPreload={preloadNewMatter}
          onMoved={() => {
            first.leave();
            library.close();
            fold();
          }}
          onConversation={() => {
            first.leave();
            library.close();
            setRailOpen(false);
          }}
          onStartNew={versions.close}
          onEscape={fold}
          newMatterRef={newMatter}
          onSettings={openSettings}
          {...(place === "rail" ? { notice } : {})}
          place={library.row}
          beside={library.homeRow}
          browserWaits={browser.waiting}
          preview={hosts.press}
        />
      )}
      {newMounted && (
        <Suspense fallback={null}>
          <NewMatter
            matters={matters}
            detailed={view.detailed}
            open={newOpen}
            onOpenChange={setNewOpen}
            onMade={foldForNew}
            onOpened={foldForNew}
            finalFocus={newFocus}
          />
        </Suspense>
      )}
      {shield.note}
      <LocateWarningHost held={matters.located} />
      <LocateFolderContext value={locate}>
        <HelperPaneContext value={helperPane}>
          <RoomViewsContext value={views}>
            {/* parts in the centre (the home card's Case Law link) open Skills and connectors */}
            <OpenLibraryContext value={library.show}>
              <main className="room-centre" ref={nodes.slot("centre")}>
                {/* UD1's first run, in the first load: a lazy one's Suspense fallback held the welcome back for React's
              300 ms reveal throttle (FALLBACK_THROTTLE_MS), however soon its chunk landed */}
                {place === "work" && <div className="room-notices">{notice}</div>}
                {/* what the desktop needs answered, for a lawyer with matters (issue 5): the band over the work, once
              the list says room (while it loads, welcome is still false, and the band would read and go) */}
                {view.phase === "ready" && !welcome && <PermissionsBand transport={transport} />}
                {/* the work under the notices and the band: the box the thread and the layers over it (the pinned question)
              are placed in, so neither ever stands over the band (RC A4) */}
                <div className="room-work" data-home={home === null ? undefined : ""}>
                  {setup && (
                    <FirstRun
                      transport={transport}
                      matters={matters}
                      conversations={conversations}
                      talks={talks}
                      zone={view.zone}
                      welcome={first.held}
                      shown={welcome}
                      onFirstMatter={library.showHome}
                    />
                  )}
                  {library.centre !== null ? (
                    library.centre
                  ) : welcome ? null : open !== null && view.folderMissing ? (
                    // the folder moved (H3): its line in the thread's place, and Locate folder as the composer's gate
                    <>
                      <LocatedFolder
                        matters={matters}
                        onLocate={() => void matters.locate(open.matter, locating.track)}
                      />
                      {locating.opening && <PickerLine />}
                      <LocateGate
                        onLocate={() => void matters.locate(open.matter, locating.track)}
                      />
                    </>
                  ) : (
                    <StoreContext value={store}>
                      {/* Home (home-place.ts): its head over the composer, its list under it, none of the rest */}
                      {home?.head}
                      {home === null && versions.centre}
                      {home === null && sac.show && (
                        <Suspense fallback={null}>
                          <SacNote transport={transport} onGotIt={sac.dismiss} />
                        </Suspense>
                      )}
                      {home === null && scratch && <ScratchLine />}
                      {/* Windows' Controlled folder access over this matter's folder (issue 5) */}
                      {home === null && open !== null && !scratch && (
                        <MatterBlockedLine
                          transport={transport}
                          matter={open.matter}
                          folder={open.folder_display}
                          onReveal={() => void matters.reveal(open.matter)}
                          onLocate={() => void matters.locate(open.matter, locating.track)}
                        />
                      )}
                      {home === null && retried !== null && (
                        <Suspense fallback={null}>
                          <RetriedLine
                            time={clockOf(retried.at, view.now, view.zone, w.lang).time}
                            title={retried.title ?? mt(w.lang, "New conversation")}
                            onOpen={() => conversations.open(retried.from)}
                          />
                        </Suspense>
                      )}
                      {/* a new conversation, before its first question: what it reads, once the papers are counted (a matter
                with no conversation yet too, or one with nothing to read: wall-away.ts), the sample's tasks, the first read's offer
                (D-015), with a paper to read. Not yet the design's FirstQuestion */}
                      {home === null &&
                        talks.drafting &&
                        !scratch &&
                        papers !== null &&
                        hasLine(papers) && (
                          <>
                            <NewConversationLine papers={papers} />
                            <SampleTasks transport={transport} matter={open} />
                            {papers.papers.length > 0 && <OfferSlot transport={transport} />}
                          </>
                        )}
                      {/* home, no conversation open: no matter yet, or a new conversation before its first question */}
                      {home === null && (open === null || talks.drafting) && (
                        <CaseLawOffer transport={transport} />
                      )}
                      {/* one thread's state per conversation: each starts its own; with no matter open, the composer waits */}
                      <MarkdownHostContext value={answers}>
                        <PaperLinksContext value={paperLinks}>
                          <WordOpenContext value={word}>
                            <FolderPlaceContext value={papers?.place}>
                              <AgentPlanContext value={agentPlan}>
                                <ProtectionContext value={shield.composer}>
                                  <RoomBrowserContext value={browser}>
                                    <Work
                                      key={talks.open ?? open?.matter ?? "none"}
                                      transport={transport}
                                      matter={open}
                                      drafts={drafts}
                                      holds={holds}
                                      draftKey={talks.open}
                                      conversation={link}
                                      choice={choice}
                                      menus={draftMenus}
                                      plan={plan}
                                      agents={talks.agents}
                                      sandboxRequired={shield.required}
                                      plans={talks.options}
                                      focus={talks.focus?.n ?? null}
                                      archived={talks.archived}
                                      onThread={matters.onThread}
                                      folderShut={folderShut}
                                      openRefused={opened?.act === "open" ? opened.code : null}
                                      onSwitch={shown.onSwitch}
                                    />
                                  </RoomBrowserContext>
                                </ProtectionContext>
                              </AgentPlanContext>
                            </FolderPlaceContext>
                          </WordOpenContext>
                        </PaperLinksContext>
                      </MarkdownHostContext>
                      {home?.recent}
                    </StoreContext>
                  )}
                </div>
              </main>
            </OpenLibraryContext>
            <aside
              className="room-pane"
              id={room.id("pane")}
              ref={nodes.slot("pane")}
              data-pane-tab={docPane.kind}
              {...layout.paneKeys}
            >
              {place === "wall" && notice}
              {!library.shown && (
                <RoomPane
                  count={
                    papers === null || wallEmpty(papers)
                      ? null
                      : papers.papers.length + cloudOnlyCount(papers)
                  }
                  shown={helperPane.shown}
                  onClose={helperPane.close}
                  slot={helperPane.setSlot}
                  view={beside === null ? null : { title: beside.entry.title, name: beside.name }}
                  viewPanel={beside === null ? null : <ViewTab beside={beside} />}
                  onCloseView={() => views.closeAndReturn()}
                  browser={browser.panel === null ? null : <RoomBrowserTab browser={browser} />}
                  browserWaits={browser.waits}
                  {...docPane.pane}
                  papers={
                    papers === null || listed === null ? null : wallEmpty(papers) ? (
                      <EmptyPapers body={false} />
                    ) : (
                      <PaperWall
                        key={listed.matter}
                        matter={listed.matter}
                        papers={papers}
                        word={word}
                        review={docPane.review}
                      />
                    )
                  }
                />
              )}
            </aside>
          </RoomViewsContext>
        </HelperPaneContext>
      </LocateFolderContext>
    </div>
  );
}
