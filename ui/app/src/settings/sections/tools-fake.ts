// A fake host for Settings › Tools (tools-model.ts's ToolsCommands): its list in memory, sending the view on subscribe
// and after every change as A1's `mcp_tools_changed` does, and refusing with A1's codes. For tests, the copy review and
// the probe; never shipped. A saved value is kept apart from the view, which says only that it is saved, and `saves`
// records each save with its values replaced by "(set)", so no value reaches a test's output. An import adds what its
// app holds and sends the view with `last_import`, as A3's host does; `holdImport` keeps one in flight for a test. The
// view's `suggested` carries each one's `added` as the host works it out (the lawyer's server at the same host and
// path), and a remote server at a sign-in tool's address waits for a sign-in until `signIn`, which `holdSignIn` keeps
// waiting in the browser for a test. The suggested tool commands (first start's) act on a suggestion by id as the host
// does: `suggestedSent` records each, an add saves the suggestion as it is listed, then signs in to a sign-in tool. A
// program's add (`programsSent`) installs at once, or waits under `holdInstall` (the view saying `installing`) until
// `releaseInstall` (done, or failed with a code, the view then saying `failed`) or its cancel; installed, it saves a
// local server whose command is the tool's reference, as the host does, which marks the suggestion added.
import {
  ENV_NAME,
  HEADER_NAME,
  isCommand,
  isFullPath,
  type ImportResult,
  type ImportSource,
  type McpErrorCode,
  type McpSecretEdit,
  type McpServerEdit,
  type McpServerView,
  type McpInstall,
  type McpSignIn,
  type McpSuggestion,
  type McpSuggestionId,
  type ToolsView,
  type Skipped,
  type ToolsAnswer,
  type ToolsCommands,
} from "./tools-model.ts";

const NAME = /^[A-Za-z0-9_-]{1,64}$/;
const RESERVED = ["browser", "case-law"];
/** The bare names the fake finds on "this computer"; any other is mcp.command_not_found. */
const FOUND = ["npx", "uvx", "bunx", "node", "python3", "deno", "docker", "pnpm"];

/** What a source holds for the fake to import: servers it adds, names it leaves out, and how many more it leaves out
 * unnamed (the host's `others`). */
export type FakeImport = { add: McpServerView[]; skip: Skipped[]; others?: number };
export type FakeImports = Partial<Record<ImportSource, FakeImport>>;

/** A view as a fixture writes it: the sources to import come from the fake's imports, last_import from its imports. */
export type FakeView = Omit<ToolsView, "importable" | "last_import">;

/** One save as the fake had it, its values hidden. */
export type FakeSave = { previousName: string | null; server: McpServerEdit };

const byName = (a: McpServerView, b: McpServerView) =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

const hidden = (edits: McpSecretEdit[] = []): McpSecretEdit[] =>
  edits.map((e) => ("set" in e.value ? { ...e, value: { set: "(set)" } } : e));

export class FakeTools implements ToolsCommands {
  view: FakeView;
  /** Each save, its set values as "(set)". */
  readonly saves: FakeSave[] = [];
  readonly removed: string[] = [];
  readonly toggled: { name: string; enabled: boolean }[] = [];
  readonly imported: ImportSource[] = [];
  /** Each sign_in, cancel_sign_in and sign_out, in order, by the server's name. */
  readonly signs: { command: "sign_in" | "cancel_sign_in" | "sign_out"; name: string }[] = [];
  /** Each suggested tool command, in order: its kind and the suggestion's id. */
  readonly suggestedSent: { command: "add" | "sign_in" | "cancel_sign_in"; id: McpSuggestionId }[] =
    [];
  /** Each add_suggested_program and cancel_suggested_program, in order: its kind, the id, and whether a key came. */
  readonly programsSent: {
    command: "add_suggested_program" | "cancel_suggested_program";
    id: McpSuggestionId;
    key?: boolean;
  }[] = [];
  /** Keeps the next program install running until releaseInstall or its cancel. */
  holdInstall = false;
  private letInstallGo: ((answer: ToolsAnswer | "cancelled") => void) | null = null;
  /** Each program's install as the view shows it. */
  private readonly installs = new Map<McpSuggestionId, McpInstall>();
  /** Keeps the next sign-in waiting in the browser until releaseSignIn or cancelSignIn. */
  holdSignIn = false;
  /** A sign-in started over keeps the waiting one's `sign_in_since`: the host's view not caught up yet. */
  staleSince = false;
  private letSignInGo: ((answer: ToolsAnswer | "cancelled" | "started_over") => void) | null = null;
  /** The next command's refusal, whatever it carries; cleared once used. */
  refuseNext: McpErrorCode | null = null;
  /** Keeps the next import in flight until releaseImport. */
  holdImport = false;
  private letImportGo: (() => void) | null = null;
  private lastImport: ImportResult | null = null;
  private readonly imports: FakeImports;
  private readonly listeners = new Set<(view: ToolsView) => void>();
  /** The values saved per server and secret name. Never shown. */
  private readonly values = new Map<string, string>();

  constructor(view: FakeView, { imports = {} }: { imports?: FakeImports } = {}) {
    this.view = {
      control: view.control,
      servers: [...view.servers],
      ...(view.suggested === undefined ? {} : { suggested: view.suggested }),
    };
    this.imports = { ...imports };
  }

  /** The view as last sent: the same object until a change, as a store's snapshot must be. */
  private shown: ToolsView | null = null;

  current(): ToolsView {
    this.shown ??= this.made();
    return this.shown;
  }

  private made(): ToolsView {
    const importable = (Object.entries(this.imports) as [ImportSource, FakeImport][])
      // as the host counts: only the servers that would import
      .map(([source, found]) => ({ source, count: found.add.length }))
      .filter((i) => i.count > 0);
    const servers = this.view.servers;
    const suggested = this.view.suggested?.map((s) => {
      const ref = PROGRAM_REF[s.id];
      const added = servers.find((v) =>
        ref === undefined
          ? v.kind === "remote" && samePlace(v.url ?? "", s.url ?? "")
          : v.kind === "local" && v.command === ref,
      )?.name;
      const next: McpSuggestion = { ...s };
      delete next.added;
      const install = this.installs.get(s.id);
      if (install !== undefined) next.install = install;
      return added === undefined ? next : { ...next, added };
    });
    return structuredClone({
      ...this.view,
      ...(suggested === undefined ? {} : { suggested }),
      importable,
      ...(this.lastImport === null ? {} : { last_import: this.lastImport }),
    });
  }

  /** Sends the view to every subscriber, as the host's `mcp_tools_changed` after a change. */
  private changed(): void {
    this.shown = null;
    for (const listener of this.listeners) listener(this.current());
  }

  /** Sends the view again with nothing changed, as the host does when it sends a view on its own. */
  sendView(): void {
    this.changed();
  }

  subscribe(listener: (view: ToolsView) => void): () => void {
    this.listeners.add(listener);
    listener(this.current());
    return () => void this.listeners.delete(listener);
  }

  private refused(): McpErrorCode | null {
    const refusal = this.refuseNext;
    this.refuseNext = null;
    if (refusal !== null) return refusal;
    return this.view.control === "lawyer" ? null : "settings.locked";
  }

  async mcpImport(source: ImportSource): Promise<ImportResult | McpErrorCode | null> {
    if (this.holdImport) await new Promise<void>((go) => (this.letImportGo = go));
    const refusal = this.refused();
    if (refusal !== null) return refusal;
    const found = this.imports[source] ?? { add: [], skip: [] };
    delete this.imports[source];
    this.imported.push(source);
    const taken = new Set(this.view.servers.map((s) => s.name));
    const add = found.add.filter((s) => !taken.has(s.name));
    this.view.servers = [...this.view.servers, ...add].sort(byName);
    const result: ImportResult = {
      command: `fake-import-${this.imported.length}`,
      source,
      imported: add.map((s) => s.name),
      skipped: [
        ...found.skip,
        ...found.add
          .filter((s) => taken.has(s.name))
          .map((s) => ({ name: s.name, reason: "already_added" as const })),
      ],
      ...(found.others === undefined ? {} : { others: found.others }),
    };
    this.lastImport = result;
    this.changed();
    return result;
  }

  /** Lets an import held by `holdImport` go on. */
  releaseImport(): void {
    this.holdImport = false;
    this.letImportGo?.();
    this.letImportGo = null;
  }

  save(previousName: string | null, server: McpServerEdit): Promise<ToolsAnswer> {
    this.saves.push({
      previousName,
      server: {
        ...server,
        ...(server.env === undefined ? {} : { env: hidden(server.env) }),
        ...(server.headers === undefined ? {} : { headers: hidden(server.headers) }),
      },
    });
    const answer = this.check(previousName, server);
    if (answer === null) this.changed();
    return Promise.resolve(answer);
  }

  private check(previousName: string | null, server: McpServerEdit): ToolsAnswer {
    const refusal = this.refused();
    if (refusal !== null) return refusal;
    const name = server.name.trim();
    if (name === "") return "mcp.name_empty";
    if (!NAME.test(name) || name.includes("__") || name.endsWith("_")) return "mcp.name_invalid";
    if (RESERVED.includes(name)) return "mcp.name_reserved";
    if (name !== previousName && this.view.servers.some((s) => s.name === name))
      return "mcp.name_taken";
    if (previousName !== null && !this.view.servers.some((s) => s.name === previousName))
      return "mcp.server_unknown";
    const command = server.command ?? "";
    if (server.kind === "local" && !isCommand(command)) return "mcp.command_invalid";
    // a program tool's reference, which the host resolves through its installs
    const installed = Object.values(PROGRAM_REF).includes(command);
    if (server.kind === "local" && !isFullPath(command) && !FOUND.includes(command) && !installed)
      return "mcp.command_not_found";
    if (server.kind === "remote" && !/^https?:\/\/[^\s/]+/.test(server.url ?? ""))
      return "mcp.url_invalid";
    const env = server.env ?? [];
    const headers = server.headers ?? [];
    if (env.some((e) => !ENV_NAME.test(e.name))) return "mcp.env_name_invalid";
    if (headers.some((h) => !HEADER_NAME.test(h.name))) return "mcp.header_name_invalid";
    const before = this.view.servers.find((s) => s.name === previousName);
    // the values this save leaves: each set one, and each kept one from before; the rest are deleted
    const kept = new Map<string, string>();
    const secrets = (edits: McpSecretEdit[], kind: string) =>
      edits.map((e) => {
        const was = this.values.get(`${previousName ?? ""} ${kind} ${e.name}`);
        const value = "set" in e.value ? e.value.set : was;
        if (value !== undefined) kept.set(`${name} ${kind} ${e.name}`, value);
        return { name: e.name, saved: value !== undefined };
      });
    const view: McpServerView = {
      name,
      kind: server.kind,
      ...(server.kind === "local" ? { command } : { url: server.url ?? "" }),
      args: server.kind === "local" ? (server.args ?? []) : [],
      env: server.kind === "local" ? secrets(env, "env") : [],
      headers: server.kind === "remote" ? secrets(headers, "header") : [],
      enabled: before?.enabled ?? server.enabled,
      ...(server.kind === "remote" ? { sign_in: this.signInOf(server.url ?? "", before) } : {}),
    };
    for (const key of this.values.keys())
      if (key.startsWith(`${previousName ?? name} `) || key.startsWith(`${name} `))
        this.values.delete(key);
    for (const [key, value] of kept) this.values.set(key, value);
    this.view.servers = [
      ...this.view.servers.filter((s) => s.name !== previousName && s.name !== name),
      view,
    ].sort(byName);
    return null;
  }

  remove(name: string): Promise<ToolsAnswer> {
    const refusal = this.refused();
    if (refusal !== null) return Promise.resolve(refusal);
    this.removed.push(name);
    this.view.servers = this.view.servers.filter((s) => s.name !== name);
    this.changed();
    return Promise.resolve(null);
  }

  setEnabled(name: string, enabled: boolean): Promise<ToolsAnswer> {
    const refusal = this.refused();
    if (refusal !== null) return Promise.resolve(refusal);
    this.toggled.push({ name, enabled });
    this.view.servers = this.view.servers.map((s) => (s.name === name ? { ...s, enabled } : s));
    this.changed();
    return Promise.resolve(null);
  }

  /** A remote server's sign-in once saved: as it was, else waiting for one at a sign-in tool's address. */
  private signInOf(url: string, before: McpServerView | undefined): McpSignIn {
    if (before?.sign_in !== undefined && before.url === url) return before.sign_in;
    const tool = this.view.suggested?.find((s) => samePlace(url, s.url ?? ""));
    return tool?.access === "sign_in" ? "needed" : "not_used";
  }

  private signed(name: string, sign_in: McpSignIn): void {
    // a waiting sign-in carries when it started, as the host's does (`sign_in_since`)
    const since = sign_in === "waiting" ? { sign_in_since: Date.now() } : {};
    this.view.servers = this.view.servers.map((s) => {
      if (s.name !== name) return s;
      if (this.staleSince && s.sign_in === "waiting" && sign_in === "waiting") return s;
      const { sign_in_since: _gone, ...rest } = s;
      return { ...rest, sign_in, ...since };
    });
    this.changed();
  }

  async signIn(name: string): Promise<ToolsAnswer> {
    this.signs.push({ command: "sign_in", name });
    const refusal = this.refused();
    if (refusal !== null) return refusal;
    if (!this.view.servers.some((s) => s.name === name)) return "mcp.server_unknown";
    if (this.holdSignIn) {
      // a sign-in started over: the host cancels the waiting one, answered Done, and the tool keeps waiting
      const earlier = this.letSignInGo;
      this.signed(name, "waiting");
      const answer = await new Promise<ToolsAnswer | "cancelled" | "started_over">((go) => {
        this.letSignInGo = go;
        earlier?.("started_over");
      });
      if (answer === "started_over") return null;
      // cancelled: answered Done, as the host's is, and the tool waits for a sign-in again
      if (answer !== null) {
        this.signed(name, "needed");
        return answer === "cancelled" ? null : answer;
      }
    }
    this.signed(name, "signed_in");
    return null;
  }

  /** Ends a sign-in held by `holdSignIn`: the lawyer finished in the browser (null), or it failed with `refusal`. */
  releaseSignIn(refusal: ToolsAnswer = null): void {
    this.holdSignIn = false;
    this.letSignInGo?.(refusal);
    this.letSignInGo = null;
  }

  cancelSignIn(name: string): Promise<ToolsAnswer> {
    this.signs.push({ command: "cancel_sign_in", name });
    // the waiting sign-in ends as the host's does when cancelled (actor/mcp/sign_in.rs): answered Done, saving nothing
    this.holdSignIn = false;
    this.letSignInGo?.("cancelled");
    this.letSignInGo = null;
    return Promise.resolve(null);
  }

  signOut(name: string): Promise<ToolsAnswer> {
    this.signs.push({ command: "sign_out", name });
    const refusal = this.refused();
    if (refusal !== null) return Promise.resolve(refusal);
    this.signed(name, "needed");
    return Promise.resolve(null);
  }

  /** The suggestion `id` and the lawyer's server at its address, as the host finds them. */
  private suggestion(id: McpSuggestionId): { tool: McpSuggestion | undefined; added?: string } {
    const tool = this.current().suggested?.find((s) => s.id === id);
    return tool?.added === undefined ? { tool } : { tool, added: tool.added };
  }

  async addSuggested(id: McpSuggestionId): Promise<ToolsAnswer> {
    this.suggestedSent.push({ command: "add", id });
    const { tool, added } = this.suggestion(id);
    if (tool === undefined || typeof tool.access === "object") return "command.invalid";
    if (added !== undefined) return null;
    const answer = this.check(null, {
      name: tool.name,
      kind: "remote",
      url: tool.url ?? "",
      enabled: true,
    });
    if (answer !== null) return answer;
    this.changed();
    return tool.access === "sign_in" ? this.signIn(tool.name) : null;
  }

  signInSuggested(id: McpSuggestionId): Promise<ToolsAnswer> {
    this.suggestedSent.push({ command: "sign_in", id });
    const { tool, added } = this.suggestion(id);
    if (tool?.access !== "sign_in") return Promise.resolve("command.invalid");
    if (added === undefined) return Promise.resolve("mcp.server_unknown");
    return this.signIn(added);
  }

  cancelSuggestedSignIn(id: McpSuggestionId): Promise<ToolsAnswer> {
    this.suggestedSent.push({ command: "cancel_sign_in", id });
    const { tool, added } = this.suggestion(id);
    if (tool?.access !== "sign_in") return Promise.resolve("command.invalid");
    return added === undefined ? Promise.resolve(null) : this.cancelSignIn(added);
  }

  async addProgram(id: McpSuggestionId, key: string | null): Promise<ToolsAnswer> {
    this.programsSent.push({ command: "add_suggested_program", id, key: key !== null });
    const tool = this.current().suggested?.find((s) => s.id === id);
    const ref = PROGRAM_REF[id];
    if (tool === undefined || ref === undefined) return "command.invalid";
    const keyEnv =
      typeof tool.access === "object" && "program" in tool.access
        ? (tool.access.program.key_env ?? null)
        : null;
    // as the host: a key with a first add of a tool that takes one, and only then (a reinstall keeps the saved key)
    if ((keyEnv !== null && tool.added === undefined) !== (key !== null)) return "command.invalid";
    if (this.installs.get(id) === "installing") return "command.invalid";
    const refusal = this.refused();
    if (refusal === "mcp.install_failed" || refusal === "mcp.runtime_missing") {
      this.installs.set(id, { failed: { code: refusal } });
      this.changed();
    }
    if (refusal !== null) return refusal;
    this.installs.set(id, "installing");
    this.changed();
    const ended: ToolsAnswer | "cancelled" = this.holdInstall
      ? await new Promise<ToolsAnswer | "cancelled">((go) => (this.letInstallGo = go))
      : null;
    if (ended === "cancelled") {
      this.installs.delete(id);
      this.changed();
      return null;
    }
    if (ended !== null) {
      this.installs.set(id, { failed: { code: ended } });
      this.changed();
      return ended;
    }
    // installed: idle, whatever the view said before (a reinstall of one missing)
    this.installs.set(id, "idle");
    if (tool.added !== undefined) {
      this.changed();
      return null;
    }
    const answer = this.check(null, {
      name: tool.name,
      kind: "local",
      command: ref,
      env: keyEnv === null || key === null ? [] : [{ name: keyEnv, value: { set: key } }],
      enabled: true,
    });
    this.changed();
    return answer;
  }

  cancelProgram(id: McpSuggestionId): Promise<ToolsAnswer> {
    this.programsSent.push({ command: "cancel_suggested_program", id });
    if (this.installs.get(id) === "installing") {
      this.holdInstall = false;
      this.letInstallGo?.("cancelled");
      this.letInstallGo = null;
    }
    return Promise.resolve(null);
  }

  /** Ends an install held by `holdInstall`: done (null), or failed with `refusal`. */
  releaseInstall(refusal: ToolsAnswer = null): void {
    this.holdInstall = false;
    this.letInstallGo?.(refusal);
    this.letInstallGo = null;
  }

  /** Whether a value is saved under a server's secret name, for a test to check a kept value survived. */
  holds(server: string, kind: "env" | "header", name: string): boolean {
    return this.values.has(`${server} ${kind} ${name}`);
  }

  /** Seeds a saved value, as an earlier save would have left it. */
  seed(server: string, kind: "env" | "header", name: string): void {
    this.values.set(`${server} ${kind} ${name}`, "seeded");
  }
}

/** Whether two addresses are the same tool's, as the host matches them: https, the same host and path, a trailing `/`
 * and any query aside. */
function samePlace(a: string, b: string): boolean {
  const place = (url: string) => {
    try {
      const u = new URL(url);
      return u.protocol === "https:"
        ? `${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, "")}`
        : null;
    } catch {
      return null;
    }
  };
  const pa = place(a);
  return pa !== null && pa === place(b);
}

/** A remote server for fixtures. */
export const remote = (
  name: string,
  url: string,
  over: Partial<McpServerView> = {},
): McpServerView => ({
  name,
  kind: "remote",
  url,
  args: [],
  env: [],
  headers: [],
  enabled: true,
  sign_in: "not_used",
  ...over,
});

/** A local server for fixtures. */
export const local = (
  name: string,
  command: string,
  over: Partial<McpServerView> = {},
): McpServerView => ({
  name,
  kind: "local",
  command,
  args: [],
  env: [],
  headers: [],
  enabled: true,
  ...over,
});

/** Each program suggestion's command once added, as the host saves it (crates/host/src/actor/mcp/suggested_programs.rs:
 * `clauseo-tool:<tool>`). */
const PROGRAM_REF: Partial<Record<McpSuggestionId, string>> = {
  sg_eli: "clauseo-tool:sg-eli-mcp",
  my_eli: "clauseo-tool:my-eli-mcp",
  de_eli: "clauseo-tool:de-eli-mcp",
  uk_legal: "clauseo-tool:uk-legal-mcp",
  eur_lex: "clauseo-tool:eur-lex-mcp-server",
  companies_house: "clauseo-tool:companies-house-mcp",
};

/** A program suggestion as the host lists it, none added, its install idle. */
const program = (
  id: McpSuggestionId,
  name: string,
  region: McpSuggestion["region"],
  over: Partial<McpSuggestion> = {},
): McpSuggestion => ({
  id,
  name,
  ...(region === undefined ? {} : { region }),
  access: { program: {} },
  cost: "free",
  first_start: false,
  install: "idle",
  ...over,
});

/** The host's program suggestions (suggested_programs.rs), as its view lists them on macOS arm64, none added. */
export const PROGRAMS: McpSuggestion[] = [
  program("sg_eli", "sg-eli", "singapore"),
  program("my_eli", "my-eli", "malaysia"),
  program("de_eli", "de-eli", "germany"),
  program("uk_legal", "uk-legal", "united_kingdom"),
  program("eur_lex", "eur-lex", "european_union"),
  program("companies_house", "companies-house", "united_kingdom", {
    access: { program: { key_env: "COMPANIES_HOUSE_API_KEY" } },
    key_page: "https://developer.company-information.service.gov.uk/",
  }),
];

/** The host's suggested tools (crates/host/src/actor/mcp/suggested.rs), as its view lists them, none added. */
export const SUGGESTED: McpSuggestion[] = [
  {
    id: "courtlistener_us",
    name: "courtlistener",
    region: "united_states",
    url: "https://mcp.courtlistener.com/",
    access: "sign_in",
    cost: "free",
    first_start: true,
  },
  {
    id: "vaquill_us",
    name: "vaquill-us",
    region: "united_states",
    url: "https://mcp.vaquill.ai/mcp",
    access: "sign_in",
    cost: "free_to_start",
    first_start: true,
  },
  {
    id: "lex_uk",
    name: "lex-uk",
    region: "united_kingdom",
    url: "https://lex.lab.i.ai.gov.uk/mcp",
    access: "open",
    cost: "free",
    first_start: true,
  },
  {
    id: "a2aj_canada",
    name: "a2aj-canada",
    region: "canada",
    url: "https://mcp.a2aj.ca/mcp",
    access: "open",
    cost: "free",
    first_start: true,
  },
  {
    id: "india_cos",
    name: "indiacos",
    region: "india",
    url: "https://indiacos.com/mcp",
    access: "sign_in",
    cost: "free_to_start",
    first_start: false,
  },
  {
    id: "govinfo_us",
    name: "govinfo",
    region: "united_states",
    url: "https://api.govinfo.gov/mcp",
    access: { key: { header: "x-api-key", bearer: false } },
    key_page: "https://api.data.gov/signup/",
    cost: "free",
    first_start: false,
  },
  {
    id: "chancery_lane",
    name: "chancery-lane",
    url: "https://mcp.chancerylaneproject.org/mcp",
    access: "open",
    cost: "free",
    first_start: false,
  },
];
