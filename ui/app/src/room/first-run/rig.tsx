// Shared setup for the first run's tests (UD1): the room over a FakeTransport that carries the setup wire, with a
// matter open or none (the first screen), the host's privacy settings, and helpers to play SetupEvents and read what
// the window sent. Not shipped: only tests import it.
import { act } from "react";
import { keepMarks, type FirstStep } from "./first-start-step.ts";
import { createRoot, type Root } from "react-dom/client";
import { settled } from "@clauseo/components/lib/late.ts";
import { afterEach, vi } from "vitest";
import type { Lang } from "@clauseo/components/lib/display.ts";
import { uuid } from "../../testing/stream-script.ts";
import { FakeTransport, type FakeHost } from "../../transport/fake-transport.ts";
import { OnlineSource, fakeOnline } from "../../transport/online.ts";
import type {
  AgentId,
  CommandOutcome,
  AgentModels,
  HostCommand,
  HostQuery,
  InstallProgress,
  MatterSummary,
  PickedFolderSupport,
  QueryResult,
  SettingsView,
  SetupCommand,
  SetupEvent,
  SignIn,
  ThreadSummary,
  UiCount,
} from "../../transport/protocol.ts";
import { fakeNext } from "../fake-next.ts";
import type { AppEvent } from "../host-next.ts";
import { provideTools, type ToolsCommands } from "../../settings/sections/tools-model.ts";
import { Room } from "../room.tsx";
import { connectRoom } from "../start.ts";
import { providePermissions, type PermissionsHost } from "./permissions-host.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export const A: MatterSummary = { matter: uuid(1, 2), name: "Acme Ltd v. State", kind: "folder" };
export const MADE_MATTER = uuid(5, 2);
export const MADE_THREAD = uuid(9, 1);
export const CLAUDE = "claude-acp";
export const CODEX = "codex-acp";
export const AT = Date.UTC(2026, 10, 5, 11, 2);

let host: HTMLDivElement | null = null;
let root: Root | null = null;
/** The mount on its way, if one is. A test that times out mid-mount leaves it open: its act() scope stays open, and
 * the next test's act() calls overlap it, so their renders never commit (an empty room for the rest of the file). */
let mounting: Promise<unknown> | null = null;
/** How long afterEach waits for such a mount before unmounting anyway: under the 10 s hook timeout, so a hung mount
 * cannot hang the hook. */
const MOUNT_WAIT_MS = 8_000;
const noop = () => {};
/** The window's network the room follows (online.ts), the test's own: never jsdom's navigator.onLine. */
let network = fakeOnline(false);

afterEach(async () => {
  if (mounting !== null) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bound = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, MOUNT_WAIT_MS);
    });
    await Promise.race([mounting.then(noop, noop), bound]);
    clearTimeout(timer);
    mounting = null;
  }
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "clipboard");
});

/** A clipboard to copy into, as the webview has: its writeText, to read what was copied. */
export function stubClipboard() {
  const writeText = vi.fn(async (_text: string) => {});
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return writeText;
}

/** The host's privacy settings, before the first act unless `started`. */
export function settingsView(
  over: { counts?: boolean; started?: boolean; locked?: string[] } = {},
): SettingsView {
  return {
    ui: { theme: "system", font_size: 16, language: "en", lite: "automatic", motion: "system" },
    tools: {} as SettingsView["tools"],
    privacy: {
      counts: over.counts ?? true,
      crash_reports: false,
      counts_started: over.started ?? false,
    },
    locked: over.locked ?? [],
  } as SettingsView;
}

export const install = (agent: AgentId, state: InstallProgress): SetupEvent => ({
  agent_install_progress: { agent, state },
});
export const signIn = (agent: AgentId, state: SignIn): SetupEvent => ({
  sign_in_changed: { agent, state },
});
export const info = (keys = true): SetupEvent => ({ setup_info: { keys_available: keys } });
export const SIGNED_IN: SignIn = {
  signed_in: {
    email: "test@example.com",
    plan: "Claude Max",
    method: "plan",
    source: "own",
    at: AT,
  },
};
export const READY: InstallProgress = { ready: { version: "0.1.0" } };

export type RigOptions = {
  /** The matters the host lists; none shows the first screen. */
  matters?: MatterSummary[];
  /** The events a new setup listener hears first. */
  first?: SetupEvent[];
  settings?: SettingsView;
  platform?: "mac" | "windows" | "linux";
  language?: Lang;
  /** The agents the host lists (R15's list_agents), read on each list_agents: both plans unless a test says otherwise. */
  agents?: AgentId[];
  /** The NextHost's settings part too, whose settings_changed the room hears (FakeTransport.settingsChanged). */
  settingsPart?: boolean;
  /** Answers each setup command; throwing refuses it. */
  command?: (command: SetupCommand) => void | Promise<void>;
  /** The host has the settings window (open_settings). */
  openSettings?: boolean;
  /** Answers create_matter in place of making MADE_MATTER: refuse by throwing, hold by never settling. */
  create?: (name: string) => CommandOutcome | Promise<CommandOutcome>;
  /** The matters the host lists once `create` answers, with a matter or a refusal. */
  listAfter?: MatterSummary[];
  /** Answers each FolderSupport query (New matter's folder check): a reading, or a refusal by throwing. Unset, the
   * query is refused as not scripted. */
  folderSupport?: () => PickedFolderSupport | Promise<PickedFolderSupport>;
  /** The folder the picker gives; null: cancelled. */
  picked?: { folder: string; display: string } | null;
  /** The open matter's threads (list_threads); none by default. */
  threads?: ThreadSummary[];
  /** The models each listed agent offers, as the host's probe fills them (AgentSummary.models); none by default. */
  models?: AgentModels;
  /** What the window says of the network (navigator.onLine); offline unless a test says so, so a waiting install says
   * the offline words. setOnline changes it after. */
  online?: boolean;
  /** The first screen's permissions step's host (permissions-host.ts); none lists no rows. */
  permissions?: PermissionsHost;
  /** Settings › Tools' view and commands (tools-model.ts, a FakeTools), which first start's suggested tools read; none
   * draws no step. */
  tools?: ToolsCommands;
  /** The app feed's catch-up (a `connectors_changed`, for Clauseo's card): with it the room has the app part. */
  app?: AppEvent[];
  /** The first start's step the first screen opens at (first-start-step.ts): Plan unless a test says otherwise, as the
   * sign-in's tests ask; Matter for the folder's, Welcome for its own. */
  step?: FirstStep;
  /** The skills' queries (Skills and tools: `suggested_skills`, `list_addons`, `preview_skill`): an answer, or undefined
   * for a query it doesn't answer. */
  skills?: (query: HostQuery) => QueryResult | undefined;
};

/** The room over a fake host with the setup wire. */
export async function mountFirstRun(o: RigOptions = {}) {
  const mount = mountRoom(o);
  mounting = mount;
  try {
    return await mount;
  } finally {
    if (mounting === mount) mounting = null;
  }
}

async function mountRoom(o: RigOptions) {
  atStep(o.step ?? "plan");
  let matters = o.matters ?? [A];
  const fake: FakeHost = {
    platform: o.platform ?? "mac",
    ...(o.openSettings === true ? { openSettings: () => {} } : {}),
    query: async (query) => {
      if (query === "list_matters") return { matters };
      if (query === "get_settings") return { settings: o.settings ?? settingsView() };
      if (typeof query === "object" && "list_threads" in query) return { threads: o.threads ?? [] };
      if (typeof query === "object" && "folder_support" in query && o.folderSupport !== undefined)
        return { folder_support: await o.folderSupport() };
      const skills = o.skills?.(query);
      if (skills !== undefined) return skills;
      throw new Error(`not scripted: ${JSON.stringify(query)}`);
    },
    dispatch: (envelope): CommandOutcome | Promise<CommandOutcome> => {
      const c = envelope.command;
      if (c.create_thread !== undefined) return { thread_created: { thread: MADE_THREAD } };
      const answer = o.create;
      if (c.create_matter !== undefined && answer !== undefined) {
        const name = c.create_matter.name;
        return (async () => {
          try {
            return await answer(name);
          } finally {
            if (o.listAfter !== undefined) matters = o.listAfter;
          }
        })();
      }
      if (c.create_matter !== undefined) {
        matters = [{ matter: MADE_MATTER, name: c.create_matter.name, kind: "folder" }];
        return { matter_created: { matter: MADE_MATTER } };
      }
      return "done";
    },
    pickFolder: () =>
      o.picked === undefined
        ? { folder: "folder-ref-1", display: "Documents/Matters/Rathi Steels" }
        : o.picked,
    setup: {
      first: () => o.first ?? [],
      ...(o.command === undefined ? {} : { command: o.command }),
    },
    next: {
      ...fakeNext({
        matters: () => [],
        agents: () =>
          (o.agents ?? [CLAUDE, CODEX]).map((id) => ({
            id,
            ...(o.models === undefined ? {} : { models: o.models }),
            ...(id === CLAUDE
              ? { kind: "claude" as const }
              : id === CODEX
                ? { kind: "codex" as const }
                : {}),
          })),
        parts: [
          "agents",
          ...(o.settingsPart === true ? (["settings"] as const) : []),
          ...(o.app === undefined ? [] : (["app"] as const)),
        ],
      }),
      ...(o.app === undefined ? {} : { first: () => o.app ?? [] }),
    },
  };
  const transport = new FakeTransport(fake);
  if (o.permissions !== undefined) providePermissions(transport, o.permissions);
  if (o.tools !== undefined) provideTools(transport, o.tools);
  connectRoom(transport, { language: o.language ?? "en" });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  network = fakeOnline(o.online ?? false);
  await act(async () =>
    root?.render(
      <OnlineSource.Provider value={network}>
        <Room transport={transport} />
      </OnlineSource.Provider>,
    ),
  );
  await settle();
  return transport;
}

/** Closes the window's room, as quitting does: a later mountFirstRun is the next start. */
export async function unmountRoom() {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
}

/** The window going online or offline, as its `online` / `offline` event says, then the room renders. */
export async function setOnline(online: boolean) {
  await act(async () => network.set(online));
  await settle();
}

/** Lets the answers, the lazy chunks and the effects run. */
export async function settle() {
  for (let i = 0; i < 4; i += 1) {
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    await act(async () => settled());
  }
}

/** Plays SetupEvents as the host's stream would, then lets the room render. */
export async function play(transport: FakeTransport, ...events: SetupEvent[]) {
  await act(async () => {
    for (const e of events) transport.setupEvent(e);
  });
  await settle();
}

export const byId = <E extends HTMLElement = HTMLElement>(id: string) =>
  document.querySelector<E>(`[data-testid="${id}"]`);
export const allById = (id: string) => [...document.querySelectorAll(`[data-testid="${id}"]`)];
export const text = () => host?.textContent ?? "";

/** The button whose words are exactly `words`, in the room. */
export const button = (words: string) =>
  [...(host?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.trim() === words) ??
  null;

export async function press(target: HTMLElement | null | string) {
  const el = typeof target === "string" ? button(target) : target;
  if (el === null)
    throw new Error(`nothing to press: ${typeof target === "string" ? target : "no element"}`);
  await act(async () => el.click());
  await settle();
}

/** Types into an input as the lawyer would. */
export async function typeInto(input: HTMLInputElement | HTMLTextAreaElement, words: string) {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  await act(async () => {
    Reflect.set(proto.prototype, "value", words, input);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Presses Enter in a field. */
export async function enter(field: HTMLElement) {
  await act(async () =>
    field.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    ),
  );
  await settle();
}

/** The setup commands sent. */
export const setups = (t: FakeTransport): SetupCommand[] => t.setups();
/** The counts sent. */
export const counts = (t: FakeTransport): UiCount[] => t.only("count_ui").map((c) => c.event);
/** The host commands dispatched, of one kind. */
export const sent = <K extends keyof HostCommand>(t: FakeTransport, kind: K) =>
  t
    .only("dispatch")
    .map((c) => c.command.command[kind])
    .filter((c) => c !== undefined) as NonNullable<HostCommand[K]>[];

/** The first screen opens at `step` (first-start-step.ts), or, mounted, moves to it now: a test's jump past a step
 * it doesn't test. */
export const atStep = (step: FirstStep) =>
  keepMarks({
    welcomed: step !== "welcome",
    connected: step === "extras" || step === "matter",
    extras: step === "matter",
  });

/** First start ended on Home (run 3): its matter's own row on the rail leaves Home for the matter's new conversation,
 * as a lawyer's press would. Nothing when Home isn't open. */
export async function leaveHome() {
  if (document.querySelector('[data-testid="home"]') === null) return;
  const row = document.querySelector<HTMLElement>('[data-testid="matter-row"]');
  if (row === null) throw new Error("Home is open with no matter row to leave it by");
  await act(async () => row.click());
  await settle();
}

/** The mounted first screen moves to `step` now, as its marks would move it. */
export async function toStep(step: FirstStep) {
  await act(async () => atStep(step));
  await settle();
}
