// UD1's scenes and the fake host each plays in, apart from registry-ud1.tsx to keep it under the size limit: the room
// over a FakeTransport that carries the setup wire, the first screen (no matter yet) or matter A open.
import type { Lang } from "@clauseo/components/lib/display.ts";
import type { FolderSupportKind, SettingsView, SetupEvent } from "../transport/protocol.ts";
import { FakeTransport } from "../transport/fake-transport.ts";
import { FIXED_OFFLINE, FIXED_ONLINE, OnlineSource } from "../transport/online.ts";
import { MATTER } from "./hosts.ts";
import { RoomDriven, type DrivenStep } from "./registry-ud1-switching.tsx";
import { RoomClicking, RoomOver } from "./states.tsx";
import { providePermissions, type PermissionsHost } from "../room/first-run/permissions-host.ts";
import { SettingsOver } from "./states-settings.tsx";
import { provideTools, type ToolsCommands } from "../settings/sections/tools-model.ts";
import { keepMarks, type FirstStep } from "../room/first-run/first-start-step.ts";

export type Scene = {
  /** No matter: the first screen. */
  first?: boolean;
  /** The first start's step it opens at (first-start-step.ts): Plan unless the scene says otherwise. */
  step?: FirstStep;
  /** The first screen's list holds the scratch matter, so Matter offers a quick question. */
  scratch?: boolean;
  /** Shown on Settings' Plans, not the room: the signed-in line left the room's line under the field (R24), and its
   * words still stand on Plans' block, so their entries render there. */
  plans?: boolean;
  events: SetupEvent[];
  platform?: "mac" | "windows" | "linux";
  keys?: boolean;
  locked?: boolean;
  /** Controls to press, in order (CSS selectors). */
  clicks?: string[];
  /** The code desktop refuses each setup command with, and the steps that send one (RoomDriven). */
  refuse?: string;
  steps?: DrivenStep[];
  /** The host's folder picker and command answers, where the scene presses Open the folder. */
  open?: Pick<
    NonNullable<ConstructorParameters<typeof FakeTransport>[0]>,
    "pickFolder" | "dispatch"
  >;
  /** What the window says of the network (online.ts): offline unless the scene says so, never the review page's own,
   * so a waiting install's scene says the same words wherever the page is opened. */
  online?: boolean;
  /** The folder check's reading of the folder picked (FolderSupport), where the scene presses Open the folder. */
  support?: FolderSupportKind;
  /** Matter A's folder as it reads (folder_display), where the scene has a matter open. */
  folder?: string;
  /** The first screen's permissions step's fake host (issue 5); none lists no rows. */
  permissions?: PermissionsHost;
  /** Settings › Tools' fake (tools-fake.ts), made for each render, which first start's suggested tools read; none draws
   * no step. */
  tools?: () => ToolsCommands;
};

/** The room over a fake host with the setup wire, in the scene. */
function host(s: Scene): () => FakeTransport {
  return () => {
    const step = s.step ?? "plan";
    keepMarks({
      welcomed: step !== "welcome",
      connected: step === "extras" || step === "matter",
      extras: step === "matter",
    });
    const made = sceneTransport(s);
    if (s.permissions !== undefined) providePermissions(made, s.permissions);
    if (s.tools !== undefined) {
      provideTools(made, s.tools());
    }
    return made;
  };
}

/** The scene's fake host. */
function sceneTransport(s: Scene): FakeTransport {
  return new FakeTransport({
    platform: s.platform ?? "mac",
    openSettings: () => {},
    ...s.open,
    query: (query) => {
      if (query === "list_matters")
        return {
          matters:
            s.first === true
              ? s.scratch === true
                ? [
                    {
                      matter: "00000000-0000-4000-8000-000000000098",
                      name: "Scratch",
                      kind: "scratch",
                    },
                  ]
                : []
              : [s.folder === undefined ? MATTER : { ...MATTER, folder_display: s.folder }],
        };
      if (query === "get_settings")
        return {
          settings: {
            ui: {
              theme: "system",
              font_size: 16,
              language: "en",
              lite: "automatic",
              motion: "system",
            },
            privacy: { counts: true, crash_reports: false, counts_started: false },
            locked: s.locked === true ? ["privacy.counts"] : [],
          } as unknown as SettingsView,
        };
      if (typeof query === "object" && "list_threads" in query) return { threads: [] };
      if (typeof query === "object" && "folder_support" in query && s.support !== undefined)
        return { folder_support: { support: s.support } };
      throw new Error(`not scripted: ${JSON.stringify(query)}`);
    },
    setup: {
      first: () => [{ setup_info: { keys_available: s.keys ?? true } }, ...s.events],
      command: () => {
        if (s.refuse !== undefined)
          throw { code: s.refuse, message: "refused", retryable: true } as const;
      },
    },
  });
}

/** The room over the scene's host, pressed or driven as the scene says. */
const room = (s: Scene) =>
  s.steps !== undefined ? (
    <RoomDriven host={host(s)} steps={s.steps} />
  ) : s.clicks === undefined ? (
    <RoomOver host={host(s)} />
  ) : (
    <RoomClicking host={host(s)} clicks={s.clicks} />
  );

/** The window a Plans scene renders in: the settings window's, tall enough for one plan's block. */
export const PLANS_WINDOW = { width: 960, height: 1000 } as const;

/** The entry's render: the scene's room (or Settings' Plans, for a `plans` scene), on the scene's network. */
export const render = (s: Scene) => (lang: Lang) =>
  s.plans === true ? (
    <SettingsOver section="plans" lang={lang} setup={{ first: s.events }} />
  ) : (
    <OnlineSource.Provider value={s.online === true ? FIXED_ONLINE : FIXED_OFFLINE}>
      {room(s)}
    </OnlineSource.Provider>
  );
