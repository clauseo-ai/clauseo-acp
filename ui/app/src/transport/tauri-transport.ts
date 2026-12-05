// The transport inside the desktop app: Tauri's IPC. The only module that imports `@tauri-apps/api` (with the generated
// bindings beside it). One channel per page load, opened once by the module singleton, never per React effect.
//
// Acknowledgement. The bridge holds the bytes of every channel message the window has not processed, and frees them on
// `ack(positions, messages)`: the positions the store applied, and how many channel messages the window has processed
// since `open_stream`. A message counts as processed once what it carried was applied (the store's ack after its
// flush says so), or at once when it carried nothing for a subscriber (a fragment piece, an event for a stream nobody
// holds, an event that is not patches, a stream_failed report). The store's acks of one flush and the message count go to the bridge as one
// call, a microtask after the flush; messages that carried nothing and no flush followed are acked on the next
// animation frame with no positions.
import { Channel, isTauri } from "@tauri-apps/api/core";
import { AppLast } from "./app-last.ts";
import { commands, type Ack, type PageMarks, type StreamMessage } from "./bindings.ts";
import { ChannelReader, streamFailedOf, type ChannelEvent } from "./channel.ts";
import { chooserOf } from "./chooser.ts";
import {
  NullTransport,
  toHostError,
  type AppFeed,
  type AppFeedSource,
  type BatchSubscriber,
  type DisplayInfo,
  type HostTransport,
} from "./host-transport.ts";
import type {
  StartHint,
  AgentChoiceId,
  LimitsView,
  CommandEnvelope,
  CommandOutcome,
  FileRefId,
  OpenedFile,
  HostEvent,
  HostQuery,
  PermissionRequestId,
  PickedFolder,
  QueryResult,
  RevealTarget,
  SettingsSection,
  SetupCommand,
  SetupEvent,
  StreamId,
  ThreadId,
  UiCount,
  ViewPosition,
} from "./protocol.ts";
import { Lane } from "./lane.ts";
import { FullScreenFeed, type FullScreenSource } from "./full-screen-feed.ts";
import { LimitsFeed, limitsOf, type LimitsSource } from "./limits-feed.ts";
import type { SetupFeed } from "./setup-feed.ts";

/** Desktop's `setup` command, from the setup feed's module: the lazy store calls it, so it loads with the feed. */
const sendSetup = async (command: SetupCommand) =>
  (await import("./setup-feed.ts")).sendSetup(command);
import { Subscriptions } from "./subscriptions.ts";

/** How many background calls (reads, subscriptions, counts) may be in flight at once. WebView2 lets the page hold six
 * requests to the IPC; with three for the background and one for the ack, a lawyer's action always finds one free. */
export const BACKGROUND_SLOTS = 3;

/** The commands `dispatch` sends without the lawyer asking: they go in the background lane. */
const BACKGROUND_COMMANDS = new Set(["refresh_limits", "mark_seen"]);

/** Whether `command` is one the page sends on its own, not a lawyer's action. */
function isBackground(command: CommandEnvelope): boolean {
  const body = command.command as unknown;
  const kind = typeof body === "string" ? body : Object.keys(body as object)[0];
  return kind !== undefined && BACKGROUND_COMMANDS.has(kind);
}

/** The app events the transport passes to `onAppEvent` listeners, one HostEvent key each; OTHER_EVENTS has the rest. */
export const APP_EVENTS = [
  "settings_changed",
  "matters_changed",
  "threads_changed",
  "browser_install",
  "browser_policy",
  "browser_availability",
  "connectors_changed",
  "case_law_hint",
  "folder_scanned",
  "protection_changed",
  "site_blocked",
  "papers_changed",
  "update_changed",
  "protection_view_changed",
  "mcp_tools_changed",
  "addons_changed",
] as const;

/** The HostEvent keys `APP_EVENTS` leaves out: each is handled by another branch of the channel's receive callback, or
 * dropped on purpose. */
export const OTHER_EVENTS = [
  "patches", // a view subscription's batch: the stream subscribers, in the view branch
  "limits_view_changed", // the whole limits view: LimitsFeed, in its branch
  "events", // an event subscription's envelopes: no window subscribes to one, so it falls through unheard
  "caught_up", // an event subscription's end of replay: likewise falls through unheard
  "account_limits_changed", // dropped on purpose: no UI reads it
] as const;

// Compile-time guard: every HostEvent key is listed, every listed key is a HostEvent key, and no key is listed twice.
// Adding a HostEvent variant (bindings.ts) fails `tsc` until it is listed. A failing line names its key in the error.
type KeyOf<U> = U extends unknown ? keyof U : never;
type Listed = (typeof APP_EVENTS)[number] | (typeof OTHER_EVENTS)[number];
type Unlisted = Exclude<KeyOf<HostEvent> | Listed, KeyOf<HostEvent> & Listed>;
type Doubled = Extract<(typeof APP_EVENTS)[number], (typeof OTHER_EVENTS)[number]>;
/** `true` while the keys of HostEvent and the two lists agree; otherwise the assignment fails here, naming the keys. */
export const everyEventListed: [Unlisted] extends [never] ? true : Unlisted = true;
/** `true` while no key is in both lists; otherwise the assignment fails here, naming the key. */
export const noEventListedTwice: [Doubled] extends [never] ? true : Doubled = true;

type Answer<T> = { status: "ok"; data: T } | { status: "error"; error: unknown };

/** One command's answer as a promise of its data. An error rejects as a `HostError`: the host's own, or `internal` for
 * a Tauri string rejection (which the bindings type as a `HostError` but is a string) or a thrown `Error`. */
async function call<T>(answer: Promise<Answer<T>>): Promise<T> {
  let settled: Answer<T>;
  try {
    settled = await answer;
  } catch (error) {
    throw toHostError(error);
  }
  if (settled.status === "ok") return settled.data;
  throw toHostError(settled.error);
}

export type TauriOptions = {
  warn?: (message: string) => void;
  /** Runs `run` on the next animation frame; a test passes its own. */
  nextFrame?: (run: () => void) => void;
};

export class TauriTransport
  implements HostTransport, AppFeedSource, LimitsSource, FullScreenSource
{
  readonly kind = "tauri";
  /** UC: whether the desktop carries the protection wire (settings/sections/workspace-shown.ts). Off: the Safe
   * workspace is parked for launch (Rohan, 2026-11-09), so Settings › Safe workspace and the first-run step stay
   * hidden; it returns when desktop wires `with_sandbox`. The updater keeps its own flag (`updateWire`). */
  readonly protectionWire = false;
  /** R23: the desktop carries the updater (store/update.ts): `get_update`, `update_changed` and its commands. */
  readonly updateWire = true;
  /** The desktop answers `last_exit` (room/crash-notice.tsx). */
  readonly lastExitWire = true;
  readonly #reader: ChannelReader;
  readonly #subs: Subscriptions;
  readonly #warn: (message: string) => void;
  readonly #nextFrame: (run: () => void) => void;
  #opened: Promise<void> | null = null;
  /** Positions the store acked since the last call, one per stream (the bridge refuses an ack naming a stream twice),
   * sent with the next. */
  #positions = new Map<StreamId, Ack>();
  /** The message count the bridge last heard. */
  #ackedMessages = 0;
  /** Messages before the first one since the store's last ack that handed a batch to a subscriber; null when there
   * is none. Messages from it on wait for the store's next ack. */
  #processedBefore: number | null = null;
  /** Whether the message being read handed a batch to a subscriber. */
  #carried = false;
  #sendQueued = false;
  /** An `ack` is in flight: the next waits for it, so acks hold at most one request. */
  #ackInFlight = false;
  /** Something new to ack came while one was in flight. */
  #ackAgain = false;
  /** The background calls' lane (lane.ts): reads, subscriptions and counts, never a lawyer's action. */
  readonly #background = new Lane(BACKGROUND_SLOTS);
  /** `onDispatch` listeners; none in release. */
  readonly #dispatched = new Set<(command: CommandEnvelope) => void>();
  #frameQueued = false;
  /** `onAppEvent` listeners. */
  readonly #appListeners = new Set<(event: HostEvent) => void>();
  /** The last whole app events a late listener hears at once (app-last.ts). */
  readonly #appLast = new AppLast();
  /** The `subscribe_app` call for the channel open now: null before the first listener, and after it failed. */
  #appReady: Promise<void> | null = null;
  /** The limits view the channel carries from `open_stream` on (R16): the last one, and its listeners. */
  readonly #limits: LimitsFeed;
  /** Whether the main window is in the OS's own full screen, as the desktop says on the app feed: the last value, and
   * its listeners. */
  readonly #fullScreen: FullScreenFeed;
  /** The install and sign-in events `subscribe_app` brings (0048): the last of each, and their listeners. Loaded on
   * the first `onSetup` or setup message (setup-feed.ts lives outside the first load); null until then. */
  #setup: SetupFeed | null = null;
  #setupLoad: Promise<SetupFeed> | null = null;
  /** The setup messages that came while the feed loaded, in order; handed to it once it has. */
  readonly #setupEarly: object[] = [];
  /** `onSetup` listeners not stopped. */
  #setupListeners = 0;

  constructor(options: TauriOptions = {}) {
    const warn = options.warn ?? ((m: string) => console.warn(m));
    this.#warn = warn;
    this.#nextFrame = options.nextFrame ?? ((run) => requestAnimationFrame(() => run()));
    this.#limits = new LimitsFeed(warn);
    this.#fullScreen = new FullScreenFeed(warn);
    this.#subs = new Subscriptions(
      {
        subscribe: async (stream, after) => {
          await this.#open();
          await this.#background.run(() => call(commands.subscribe(stream, after)));
        },
        unsubscribe: async (stream) => {
          await this.#open();
          await this.#background.run(() => call(commands.unsubscribe(stream)));
        },
      },
      warn,
    );
    this.#reader = new ChannelReader(
      (event: ChannelEvent) => {
        // An `events` arm falls through unheard: the host subscribes no window to a thread's events. The web sources
        // under an answer (room/thread/sources.tsx) come from the view's tool calls, each one's `web`.
        const failed = streamFailedOf(event);
        if (this.#fullScreen.take(event)) {
          // desktop's own, on the app feed: no stream and no position, processed at once
        } else if ("setup" in (event as object)) {
          // no stream and no position: processed at once, as settings_changed is
          if (this.#setup !== null) this.#setup.receive(event);
          else {
            this.#setupEarly.push(event);
            this.#setupFeed().catch(() => {});
          }
        } else if (failed !== null) {
          this.#subs.fail(failed.stream, toHostError(failed.error));
        } else if ("patches" in event && event.patches !== undefined) {
          this.#carried = this.#subs.deliver(event.patches) > 0;
        } else if ("limits_view_changed" in event) {
          // no stream and no position either: processed at once, as settings_changed is
          const view = limitsOf(event);
          if (view === null) warn("limits_view_changed carried no view");
          else this.#limits.deliver(view);
        } else if (
          APP_EVENTS.some(
            (key) =>
              Object.hasOwn(event, key) && (event as Record<string, unknown>)[key] !== undefined,
          )
        ) {
          // app-wide: no stream and no position, so the message counts as processed at once (#onMessage)
          this.#appLast.take(event as HostEvent);
          for (const listener of this.#appListeners) {
            try {
              listener(event as HostEvent);
            } catch (error) {
              warn(`an app event listener threw: ${String(error)}`);
            }
          }
        }
      },
      warn,
      () => this.#onMessage(),
    );
    void this.#open().catch(() => {});
  }

  /** Registers the channel, once; after a failed attempt the next host call tries again. */
  #open(): Promise<void> {
    if (this.#opened === null) {
      const channel = new Channel<StreamMessage>((message) => this.#reader.receive(message));
      const opened = call(commands.openStream(channel)).then(() => undefined);
      this.#opened = opened;
      // a channel opened again (after a failed open) carries no app events until subscribed again
      opened.then(
        () => {
          const listening =
            this.#appListeners.size > 0 ||
            this.#setupListeners > 0 ||
            this.#fullScreen.listeners > 0;
          if (listening && this.#appReady === null) this.#subscribeApp().catch(() => {});
        },
        () => {},
      );
      opened.catch((e: unknown) => {
        this.#warn(`open_stream failed: ${JSON.stringify(toHostError(e))}`);
        if (this.#opened === opened) this.#opened = null;
      });
    }
    return this.#opened;
  }

  /** Sends a call that waits for the host's start in the desktop anyway once the channel is open, which is once the
   * host has started: until then only `open_stream` holds a request. WebView2 lets the page hold six requests to the
   * IPC at once, and the launch's queries waiting for a slow start (a Documents folder on a share that is down) took
   * them all, so the folder picker's calls queued behind them for seconds. A failed open lets the call go on, to fail
   * as it would have. */
  #afterOpen<T>(send: () => Promise<T>): Promise<T> {
    return this.#open().then(send, send);
  }

  /** `#afterOpen`, then the background lane: a read the page makes on its own never holds more than its share of the
   * IPC's requests, however long the desktop takes to answer it. */
  #inBackground<T>(send: () => Promise<T>): Promise<T> {
    const queued = () => this.#background.run(send);
    return this.#open().then(queued, queued);
  }

  /** Subscribes the channel to the app-wide events, once per open channel; after a failed attempt the next listener
   * (or the next open) tries again. */
  #subscribeApp(): Promise<void> {
    if (this.#appReady === null) {
      const ready = this.#open().then(() =>
        this.#background.run(() => call(commands.subscribeApp())).then(() => undefined),
      );
      this.#appReady = ready;
      ready.catch((e: unknown) => {
        this.#warn(`subscribe_app failed: ${JSON.stringify(toHostError(e))}`);
        if (this.#appReady === ready) this.#appReady = null;
      });
    }
    return this.#appReady;
  }

  /** Hears each app-wide event (`APP_EVENTS`). The first listener subscribes the window's channel to
   * them; read the current state with `query` after `ready`, so no change falls between. One that joins after the
   * host's catch-up hears the last tools view and connector state at once (app-last.ts), which no query reads. */
  onAppEvent(listener: (event: HostEvent) => void): AppFeed {
    this.#appListeners.add(listener);
    this.#appLast.replay(listener, this.#warn);
    return {
      ready: this.#subscribeApp(),
      stop: () => {
        this.#appListeners.delete(listener);
      },
    };
  }

  /** Hears each limits view (R16); one that comes after the first view hears the last one at once. The channel
   * carries them from `open_stream` on, so nothing is subscribed here. */
  onLimits(listener: (view: LimitsView) => void): () => void {
    return this.#limits.onLimits(listener);
  }

  /** Hears whether the main window is in the OS's own full screen, as the desktop reads it; one that comes after the
   * first value hears the last one at once. The desktop sends it on the app feed, which the first listener asks for. */
  onFullScreen(listener: (fullScreen: boolean) => void): () => void {
    const stop = this.#fullScreen.onFullScreen(listener);
    // a refusal is warned in #subscribeApp; the next listener, or the next open, tries again
    this.#subscribeApp().catch(() => {});
    return stop;
  }

  #onMessage(): void {
    if (this.#carried) {
      this.#processedBefore ??= this.#reader.eventStart;
      this.#carried = false;
      return;
    }
    if (this.#frameQueued) return;
    this.#frameQueued = true;
    this.#nextFrame(() => {
      this.#frameQueued = false;
      this.#send();
    });
  }

  /** One bridge call with the positions waiting and the messages processed, when there is anything new. While one is
   * in flight the next waits for it, and then carries everything new since. */
  #send(): void {
    if (this.#ackInFlight) {
      this.#ackAgain = true;
      return;
    }
    const messages = Math.min(
      this.#processedBefore ?? this.#reader.messages,
      this.#reader.unfinishedSince ?? this.#reader.messages,
    );
    if (this.#positions.size === 0 && messages <= this.#ackedMessages) return;
    const positions = [...this.#positions.values()];
    this.#positions.clear();
    this.#ackedMessages = Math.max(this.#ackedMessages, messages);
    this.#ackInFlight = true;
    call(commands.ack(positions, messages))
      .catch((e: unknown) => this.#warn(`ack failed: ${JSON.stringify(toHostError(e))}`))
      .finally(() => {
        this.#ackInFlight = false;
        if (!this.#ackAgain) return;
        this.#ackAgain = false;
        this.#send();
      });
  }

  ack(stream: StreamId, position: ViewPosition): void {
    this.#positions.set(stream, { stream, epoch: position.epoch, cursor: position.cursor });
    // The store acks after a flush, which applied every batch handed to it so far.
    this.#processedBefore = null;
    if (this.#sendQueued) return;
    this.#sendQueued = true;
    queueMicrotask(() => {
      this.#sendQueued = false;
      this.#send();
    });
  }

  /** Resolves once the window's channel is registered (`open_stream` answered). A failed attempt rejects, and the
   * next call tries again. */
  connected(): Promise<void> {
    return this.#open();
  }

  onDispatch(listener: (command: CommandEnvelope) => void): () => void {
    this.#dispatched.add(listener);
    return () => this.#dispatched.delete(listener);
  }

  dispatch(command: CommandEnvelope): Promise<CommandOutcome> {
    for (const listener of this.#dispatched) listener(command);
    const send = () => call(commands.dispatch(command));
    return isBackground(command) ? this.#inBackground(send) : this.#afterOpen(send);
  }
  query(query: HostQuery): Promise<QueryResult> {
    return this.#inBackground(() => call(commands.query(query)));
  }
  async answerPermission(
    thread: ThreadId,
    request: PermissionRequestId,
    option: AgentChoiceId,
  ): Promise<void> {
    await call(commands.answerPermission(thread, request, option));
  }
  /** The native folder dialog, or Clauseo's own chooser where Windows' would stall (chooser.ts): either way the
   * folder picked, or null. `start` is where the native dialog opens; absent, the last pick's folder. */
  async pickFolder(start?: StartHint): Promise<PickedFolder | null> {
    const clicked = performance.now();
    const answer = await call(commands.pickFolderOrChoose(start ?? null));
    if (answer.kind === "picked") return answer.folder;
    if (answer.kind === "cancelled") return null;
    const answered = performance.now();
    const session = answer.start.chooser;
    const ms = (at: number) => Math.max(0, Math.min(Math.round(at - clicked), 2 ** 31));
    return chooserOf(this).run(answer.start, {
      // the desktop logs the page's timing with its own (chooser/trace.rs); a failure only loses the line
      shown: (renderAt, paintAt) => {
        commands.chooserShown(ms(answered), ms(renderAt), ms(paintAt)).catch(() => {});
      },
      starts: () => call(commands.chooserStarts(session)),
      list: (go) => call(commands.chooserList(session, go)),
      choose: () => call(commands.chooserChoose(session)),
      cancel: async () => {
        await call(commands.chooserCancel(session));
      },
    });
  }
  displayInfo(): Promise<DisplayInfo> {
    return this.#background.run(() => call(commands.displayInfo()));
  }
  async openExternal(url: string, shown?: string, alwaysAsk?: boolean): Promise<void> {
    await call(commands.openExternal(url, shown ?? null, alwaysAsk ?? null));
  }
  async quitApp(): Promise<void> {
    await call(commands.quitApp());
  }
  async openPrivacySettings(): Promise<void> {
    await call(commands.openPrivacySettings());
  }
  async openFile(file: FileRefId): Promise<OpenedFile> {
    return call(commands.openFile(file));
  }
  async reveal(target: RevealTarget): Promise<void> {
    await call(commands.reveal(target));
  }
  /** Opens the settings window or focuses it: the host's open_or_focus, so a second call makes no second window; at `section` when named (R24: the case-law hint and banner open "connectors"). */
  async openSettings(section: SettingsSection | null = null): Promise<void> {
    await call(commands.openSettings(section));
  }
  /** "Add a skill"'s picker (`pick_skill`): a folder, or with `files` a .zip or SKILL.md; its path, or null when cancelled. */
  async pickSkill(files = false): Promise<string | null> {
    const picked = await call(commands.pickSkill(files, null));
    return typeof picked === "string" ? picked : null;
  }
  /** Bring over from other apps' export picker (`pick_skill`, `export`): a .zip or .json; its path, or null. */
  async pickExport(): Promise<string | null> {
    const picked = await call(commands.pickSkill(true, "export"));
    return typeof picked === "string" ? picked : null;
  }
  /** The folder a new matter for imported chats goes in (`pick_skill`, `matter_folder`): its ref and display, or null. */
  async pickChatsFolder(): Promise<PickedFolder | null> {
    const picked = await call(commands.pickSkill(false, "matter_folder"));
    return picked === null || typeof picked === "string" ? null : picked;
  }
  subscribe(stream: StreamId, after: ViewPosition | null, subscriber: BatchSubscriber): () => void {
    return this.#subs.add(stream, after, subscriber);
  }
  resubscribe(stream: StreamId, after: ViewPosition | null): void {
    this.#subs.resubscribe(stream, after);
  }
  /** Hears each install and sign-in event (R20's `setup` arm; store/setup.ts's SetupSource). Desktop sends them after
   * `subscribe_app`, which the first listener asks for; a listener first hears the current picture (setup-feed.ts). */
  onSetup(listener: (event: SetupEvent) => void): () => void {
    this.#setupListeners += 1;
    let stopped = false;
    let stop = () => {};
    this.#setupFeed().then(
      (feed) => {
        if (!stopped) stop = feed.onSetup(listener);
      },
      () => {},
    );
    // a refusal is warned in #subscribeApp; the next listener, or the next open, tries again
    this.#subscribeApp().catch(() => {});
    return () => {
      if (stopped) return;
      stopped = true;
      this.#setupListeners -= 1;
      stop();
    };
  }

  /** The setup feed, imported once; the messages that came meanwhile go to it first, in order. A failed import is
   * warned, and the next listener or message tries again. */
  #setupFeed(): Promise<SetupFeed> {
    if (this.#setupLoad === null) {
      const load = import("./setup-feed.ts").then(({ SetupFeed }) => {
        const feed = new SetupFeed(this.#warn);
        for (const message of this.#setupEarly.splice(0)) feed.receive(message);
        this.#setup = feed;
        return feed;
      });
      this.#setupLoad = load;
      load.catch((e: unknown) => {
        this.#warn(`the setup feed did not load: ${toHostError(e).message}`);
        if (this.#setupLoad === load) this.#setupLoad = null;
      });
    }
    return this.#setupLoad;
  }
  /** Sends one install or sign-in command (desktop's `setup`); rejects with desktop's HostError when it refuses. The
   * command can hold a pasted code or an API key: nothing keeps or prints it, and a rejection that is not desktop's
   * own HostError (Tauri's text, which can quote what it could not decode) becomes `internal` naming the kind only. */
  async setup(command: SetupCommand): Promise<void> {
    await sendSetup(command);
  }
  /** Sends the room's start-up marks (start-marks.ts) to host.log through `page_marks`, on the background lane, never
   * a lawyer's action's; `read` gives them as the call leaves, so each mark's age is the age it is then. */
  async pageMarks(read: () => PageMarks): Promise<void> {
    await this.#inBackground(() => call(commands.pageMarks(read())));
  }
  /** Tells the desktop the room's sidebar and papers shown or hidden, for the Mac's View menu (`set_layout_menu`), on
   * the background lane. */
  async layoutMenu(sidebar: boolean, papers: boolean): Promise<void> {
    await this.#inBackground(() => call(commands.setLayoutMenu(sidebar, papers)));
  }
  /** Counts one event only the webview sees (S21's `count_ui`). */
  async countUi(event: UiCount): Promise<void> {
    await this.#inBackground(() => call(commands.countUi(event)));
  }
}

let shared: HostTransport | null = null;

/** The page's transport: Tauri's inside the desktop app, made once per page load; a `NullTransport` elsewhere (the
 * dev server in a browser). */
export function pageTransport(): HostTransport {
  shared ??= isTauri() ? new TauriTransport() : new NullTransport();
  return shared;
}
