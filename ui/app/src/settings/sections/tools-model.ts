// Settings › Tools (UC-169 on): the seam between the section and the host's MCP servers (PR A1, ui/app/src/transport/
// bindings.ts). The view is the app event `{ mcp_tools_changed: McpToolsView }`, which the host sends in every catch-up
// and after every change, and the commands go as `HostCommand { mcp: McpCommand }` from the settings window (the
// host refuses them from the main window; only the settings window's Tools section asks for them here). Each answers
// Done, or a HostError with one of MCP_ERROR_CODES. The section reads and writes only through ToolsCommands. Secret
// values go to the host in `set` alone and never come back: a view says only which names hold a saved value. Import
// (A3): the view's `importable` names the apps with servers to import; `import` answers Done, and how it went comes
// in a later view as `last_import`, carrying the command's id. Suggested tools: the view's `suggested` lists them, each
// with the lawyer's server at its address (`added`); adding one is an ordinary save, then `sign_in` for a tool that asks
// for a browser sign-in, whose state each remote server's `sign_in` carries. A suggested program (`access.program`, which
// runs on this computer) is added with `add_suggested_program`, which installs it first, its install's state in the
// suggestion's `install`, and `cancel_suggested_program` stops one running. First start's step (room/first-run/
// first-tools.tsx) reads the same view from the main window and sends only `HostCommand { suggested_tool }`, which
// names an entry of the host's list by id (decision record 0063): the host refuses the main window's `mcp`.
// Tests, the copy review and the probe hand a fake over with provideTools (tools-fake.ts, never shipped).
import { useCallback, useSyncExternalStore } from "react";
import { nextHostOf } from "../../room/host-next.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import type {
  ErrorCode,
  HostCommand,
  McpCommand,
  McpImportResult,
  McpImportSource,
  McpServerEdit,
  McpSkipped,
  McpSkipReason,
  McpSuggestionId,
  McpToolsView,
  SuggestedToolCommand,
} from "../../transport/protocol.ts";

export type {
  McpInstall,
  McpSignIn,
  McpSuggestion,
  McpSuggestionId,
  McpSuggestionRegion,
  McpControl,
  McpSecretEdit,
  McpSecretName,
  McpServerEdit,
  McpServerView,
  McpToolsView,
} from "../../transport/protocol.ts";

/** An app whose MCP servers Clauseo can import. */
export type ImportSource = McpImportSource;

/** Why an import left a server out; the section says it plainly, one line a server. */
export type SkipReason = McpSkipReason;

/** A server an import left out, and why; `program` names what command_not_found couldn't find. */
export type Skipped = McpSkipped;

/** How an import went: the servers added, those left out by name, and how many more (`others`). */
export type ImportResult = McpImportResult;

/** The section's view: the host's. */
export type ToolsView = McpToolsView;

/** The host's refusals of an MCP command: A1's codes, the firm's lock (`settings.locked`) and a command the host
 * couldn't read (`command.invalid`). `mcp.command_not_found` carries no program: the form names the one it sent.
 * `mcp.save_declined` is no refusal to show: the lawyer chose Cancel in the host's own confirm, so the form stays as it
 * was. */
export const MCP_ERROR_CODES = [
  "mcp.name_empty",
  "mcp.name_taken",
  "mcp.name_reserved",
  "mcp.name_invalid",
  "mcp.command_invalid",
  "mcp.command_not_found",
  "mcp.url_invalid",
  "mcp.header_name_invalid",
  "mcp.env_name_invalid",
  "mcp.secret_store_failed",
  "mcp.server_unknown",
  "mcp.save_declined",
  "mcp.import_too_large",
  "mcp.sign_in_failed",
  "mcp.sign_in_unsupported",
  "mcp.install_failed",
  "mcp.runtime_missing",
  "settings.locked",
  "command.invalid",
] as const satisfies readonly ErrorCode[];

export type McpErrorCode = (typeof MCP_ERROR_CODES)[number];

/** A command's answer: done (null), or the host's refusal. */
export type ToolsAnswer = McpErrorCode | null;

/** What the section reads and sends. */
export interface ToolsCommands {
  /** The latest view; null until the first arrives. */
  current(): ToolsView | null;
  /** Calls `listener` with each view: the latest at once, when there is one, then each change. Answers the
   * unsubscribe. */
  subscribe(listener: (view: ToolsView) => void): () => void;
  /** `save_server`: adds a server (previousName null) or replaces one, renaming it where the name changed. */
  save(previousName: string | null, server: McpServerEdit): Promise<ToolsAnswer>;
  /** `remove_server`: removes a server and its saved values. */
  remove(name: string): Promise<ToolsAnswer>;
  /** `set_server_enabled`. */
  setEnabled(name: string, enabled: boolean): Promise<ToolsAnswer>;
  /** `import`: adds an app's servers, their saved values with them, behind the host's confirm. Answers how it went
   * (the view's `last_import` for this command), the host's refusal, or null when Done came but no result did. */
  mcpImport(source: ImportSource): Promise<ImportResult | McpErrorCode | null>;
  /** `sign_in`: the host opens the tool's sign-in page in the browser, and answers once the lawyer finished there,
   * cancelled, or it failed (`mcp.sign_in_failed`, `mcp.sign_in_unsupported`). */
  signIn(name: string): Promise<ToolsAnswer>;
  /** `cancel_sign_in`: stops a sign-in still waiting in the browser. */
  cancelSignIn(name: string): Promise<ToolsAnswer>;
  /** `sign_out`: forgets the tool's sign-in; it waits for a new one. */
  signOut(name: string): Promise<ToolsAnswer>;
  /** `suggested_tool`'s `add`: the host adds the suggestion `id` from its own list, behind its confirm, and for a
   * sign-in tool answers once its sign-in ends (as `signIn`). The main window's way to add one (first start). */
  addSuggested(id: McpSuggestionId): Promise<ToolsAnswer>;
  /** `suggested_tool`'s `sign_in`: the sign-in of the lawyer's server at the suggestion's address. */
  signInSuggested(id: McpSuggestionId): Promise<ToolsAnswer>;
  /** `suggested_tool`'s `cancel_sign_in`: stops that sign-in while it waits in the browser. */
  cancelSuggestedSignIn(id: McpSuggestionId): Promise<ToolsAnswer>;
  /** `add_suggested_program`: the host installs the suggested program `id` at its pinned version, then saves it behind
   * its confirm, `key` in its `key_env` for a tool that takes one; answers once both end, Done after a cancel too
   * (`mcp.install_failed`, `mcp.runtime_missing` when the install didn't finish). */
  addProgram(id: McpSuggestionId, key: string | null): Promise<ToolsAnswer>;
  /** `cancel_suggested_program`: stops that install while it runs. */
  cancelProgram(id: McpSuggestionId): Promise<ToolsAnswer>;
}

/** A refusal's code as the section maps it: one of MCP_ERROR_CODES, else `command.invalid`'s generic line. */
export function refusalCode(error: unknown): McpErrorCode {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  return (MCP_ERROR_CODES as readonly string[]).includes(code)
    ? (code as McpErrorCode)
    : "command.invalid";
}

/** The view before the first `mcp_tools_changed`, the window's catch-up, which the host always sends. */
export const NO_TOOLS: ToolsView = { control: "lawyer", servers: [], importable: [] };

/** How long an import waits, after Done, for the view that says how it went: the host sends it with the change. */
export const IMPORT_HEARD_MS = 10_000;

/** The commands over a host: the view from the app feed, the commands through `HostCommand { mcp }`. Listens from the
 * first ask for the window's life, so the catch-up and every change are heard. Null where the transport has no app
 * feed. */
function hostTools(transport: HostTransport): ToolsCommands | null {
  const app = nextHostOf(transport).app;
  if (app === null) return null;
  // start from the empty list until the catch-up's view comes (TauriTransport hands mcp_tools_changed on), then take
  // each view that comes, an empty one included
  let view: ToolsView = NO_TOOLS;
  const listeners = new Set<(view: ToolsView) => void>();
  app.subscribeApp((event) => {
    if (!("mcp_tools_changed" in event)) return;
    const next = event.mcp_tools_changed;
    view = next;
    for (const listener of listeners) listener(next);
  });
  const send = async (mcp: McpCommand, id: string = crypto.randomUUID()): Promise<ToolsAnswer> =>
    dispatch({ mcp }, id);
  const suggestedTool = (suggested_tool: SuggestedToolCommand): Promise<ToolsAnswer> =>
    dispatch({ suggested_tool }, crypto.randomUUID());
  const dispatch = async (command: HostCommand, id: string): Promise<ToolsAnswer> => {
    try {
      await transport.dispatch({ command_id: id, command });
      return null;
    } catch (error: unknown) {
      return refusalCode(error);
    }
  };
  // the view whose last_import is this command's: it may come before Done or after it
  const resultOf = (id: string): Promise<ImportResult | null> =>
    new Promise((resolve) => {
      const mine = (v: ToolsView) => (v.last_import?.command === id ? v.last_import : null);
      const now = mine(view);
      if (now !== null) {
        resolve(now);
        return;
      }
      const finish = (result: ImportResult | null) => {
        listeners.delete(hear);
        clearTimeout(late);
        resolve(result);
      };
      const hear = (v: ToolsView) => {
        const heard = mine(v);
        if (heard !== null) finish(heard);
      };
      const late = setTimeout(() => finish(null), IMPORT_HEARD_MS);
      listeners.add(hear);
    });
  return {
    current: () => view,
    subscribe: (listener) => {
      listeners.add(listener);
      listener(view);
      return () => void listeners.delete(listener);
    },
    save: (previousName, server) =>
      send({
        save_server: { ...(previousName === null ? {} : { previous_name: previousName }), server },
      }),
    remove: (name) => send({ remove_server: { name } }),
    setEnabled: (name, enabled) => send({ set_server_enabled: { name, enabled } }),
    signIn: (name) => send({ sign_in: { name } }),
    cancelSignIn: (name) => send({ cancel_sign_in: { name } }),
    signOut: (name) => send({ sign_out: { name } }),
    addSuggested: (id) => suggestedTool({ add: { id } }),
    signInSuggested: (id) => suggestedTool({ sign_in: { id } }),
    cancelSuggestedSignIn: (id) => suggestedTool({ cancel_sign_in: { id } }),
    addProgram: (id, key) =>
      send({ add_suggested_program: { id, ...(key === null ? {} : { key }) } }),
    cancelProgram: (id) => send({ cancel_suggested_program: { id } }),
    mcpImport: async (source) => {
      const id = crypto.randomUUID();
      const answer = await send({ import: { source } }, id);
      return answer ?? resultOf(id);
    },
  };
}

/** Whether a lawyer may add a server at an address (PR B, remote http servers; the host takes them). A server the host
 * already lists as remote opens its own form either way. */
export const REMOTE_TOOLS: boolean = true;

/** Whether the section says the Safe workspace doesn't start a lawyer's tools, where this build has the Safe
 * workspace (sections.tsx's own signal for it, carriesProtectionWire). One line to take out. */
export const SAFE_WORKSPACE_NOTE: boolean = true;

const provided = new WeakMap<HostTransport, ToolsCommands>();
const hosts = new WeakMap<HostTransport, ToolsCommands | null>();

/** Hands a transport its tools commands: tests, the copy review and the probe, with a fake. */
export function provideTools(transport: HostTransport, commands: ToolsCommands): void {
  provided.set(transport, commands);
}

/** The tools commands for a transport: a fake handed over, else the host's, made once and listening from the first ask; null
 * where the transport has no app feed. The settings window's Tools section asks (sections.tsx), and the main window's first
 * start for the view and the suggested commands only: the host accepts `mcp` from the settings window alone. */
export function toolsCommandsOf(transport: HostTransport): ToolsCommands | null {
  const fake = provided.get(transport);
  if (fake !== undefined) return fake;
  if (!hosts.has(transport)) hosts.set(transport, hostTools(transport));
  return hosts.get(transport) ?? null;
}

/** Whether Tools shows: wherever there are commands; the host's start from the empty list (NO_TOOLS). */
export const toolsShown = (transport: HostTransport): boolean =>
  toolsCommandsOf(transport)?.current() != null;

/** Whether Tools shows, as state: the settings window renders again on each view. */
export function useToolsHeard(transport: HostTransport): boolean {
  const subscribe = useCallback(
    (wake: () => void) => toolsCommandsOf(transport)?.subscribe(() => wake()) ?? (() => {}),
    [transport],
  );
  const heard = useCallback(() => toolsShown(transport), [transport]);
  return useSyncExternalStore(subscribe, heard, heard);
}

/** Whether a command names a program by its full path on this computer: from the root (`/usr/local/bin/npx`) or a
 * drive (`C:\Program Files\nodejs\npx.cmd`). A bare name (`npx`) is not, nor a network path
 * (`\\server\tools\run.exe`), which the host refuses as mcp.command_invalid. */
export const isFullPath = (command: string): boolean =>
  command.startsWith("/") || /^[A-Za-z]:[\\/]/.test(command);

/** An environment value's name, as a shell takes it: letters, digits and _, not starting with a digit. */
export const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** A header's name, as HTTP takes it (a token). */
export const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;

/** Programs that run another one named in their arguments: the list's detail names that one instead. */
const LAUNCHERS = new Set([
  "npx",
  "uvx",
  "bunx",
  "pnpm",
  "pnpx",
  "node",
  "python",
  "python3",
  "deno",
  "docker",
]);
/** A launcher's own words before the program it runs (`docker run`, `pnpm dlx`, `deno run`). */
const SUBCOMMANDS = new Set(["run", "dlx", "exec", "x"]);

/** A local server's quiet detail: for a launcher (npx, uvx, docker, …), the first argument that isn't a flag, a
 * subcommand or a setting, by its file name; else the program's file name. */
export function localDetail(command: string, args: readonly string[]): string {
  const program = fileName(command)
    .replace(/\.(?:exe|cmd|bat)$/i, "")
    .toLowerCase();
  if (LAUNCHERS.has(program)) {
    const named = args.find((a) => !a.startsWith("-") && !SUBCOMMANDS.has(a) && !a.includes("="));
    if (named !== undefined) return fileName(named);
  }
  return fileName(command);
}

/** Whether a command is one the host takes: a bare program name (`npx`, resolved on this computer) or a full path. A
 * relative path (`bin/server`) is not (commandInvalid). */
export const isCommand = (command: string): boolean =>
  command !== "" && (isFullPath(command) || !/[\\/]/.test(command));

/** A path's last part: the quiet detail under a local server's name. */
export const fileName = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/** An address's host, the quiet detail under a remote server's name; the address itself when it doesn't parse. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}
