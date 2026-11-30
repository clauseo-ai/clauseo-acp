// Settings › Tools' scenes (UC-169 to UC-189, UC-1585 on), for the probe's ?tools= pages and the copy review: each a view the fake
// host starts with and the presses and typing that reach the state. Never shipped.
import type { ConnectorsState } from "../../transport/protocol.ts";
import {
  local,
  PROGRAMS,
  remote,
  SUGGESTED,
  type FakeImports,
  type FakeView,
} from "./tools-fake.ts";
import type { McpErrorCode } from "./tools-model.ts";

/** One thing a scene does once rendered: press the element a selector finds, press the button with these words, type
 * into the field a selector finds, or send the form. */
export type ToolsStep =
  | { click: string }
  | { words: string }
  | { type: [selector: string, text: string] }
  | { submit: true }
  | { send: string };

export type ToolsScene = {
  view: FakeView;
  imports?: FakeImports;
  /** The fake's answer to the first command: a refusal, as the host's. */
  refuse?: McpErrorCode;
  /** Keeps an import in flight, for its button's working state. */
  holdImport?: boolean;
  /** Keeps a sign-in waiting in the browser. */
  holdSignIn?: boolean;
  /** A waiting sign-in offers Open sign-in again at once, not after its wait (sign-in-wait.ts). */
  signInAgain?: boolean;
  /** Keeps a program's install running. */
  holdInstall?: boolean;
  /** The connectors' state the window's feed starts with: Clauseo's card shows while it lists the connector. */
  connectors?: ConnectorsState;
  steps?: ToolsStep[];
};

/** Three tools, one off; the last holds two saved values. */
export const THREE: FakeView = {
  control: "lawyer",
  servers: [
    local("court-diary", "/opt/homebrew/bin/npx", { args: ["-y", "court-diary-mcp"] }),
    local("filings", "/Users/rmehra/tools/filings-server", { enabled: false }),
    local("research-notes", "/usr/local/bin/uvx", {
      args: ["research-notes-mcp", "--folder", "/Users/rmehra/Notes"],
      env: [
        { name: "NOTES_TOKEN", saved: true },
        { name: "NOTES_ACCOUNT", saved: true },
      ],
    }),
  ],
};

const EMPTY: FakeView = { control: "lawyer", servers: [] };

/** Nothing added, the host's suggestions listed. */
const SUGGESTING: FakeView = { ...EMPTY, suggested: SUGGESTED };

/** Nothing added, the host's suggestions listed with the programs that run on this computer (UC-1639 on). */
const PROGRAMMING: FakeView = { ...EMPTY, suggested: [...SUGGESTED, ...PROGRAMS] };

/** The programs, EUR-Lex added and German law's last install failed. */
const PROGRAMS_DONE: FakeView = {
  control: "lawyer",
  servers: [local("eur-lex", "clauseo-tool:eur-lex-mcp-server")],
  suggested: [
    ...SUGGESTED,
    ...PROGRAMS.map((p) =>
      p.id === "de_eli"
        ? { ...p, install: { failed: { code: "mcp.install_failed" as const } } }
        : p,
    ),
  ],
};

/** The programs, EUR-Lex added, a session having found no install of it (an update needs it installed again). */
const PROGRAMS_MISSING: FakeView = {
  control: "lawyer",
  servers: [local("eur-lex", "clauseo-tool:eur-lex-mcp-server")],
  suggested: [
    ...SUGGESTED,
    ...PROGRAMS.map((p) => (p.id === "eur_lex" ? { ...p, install: "missing" as const } : p)),
  ],
};

/** Clauseo's case-law connector, signed in with credits. */
const CASE_LAW: ConnectorsState = {
  available: true,
  locked: false,
  connectors: [
    {
      id: "case-law",
      name: "Indian Kanoon",
      price_paise: 2_360,
      packs: [{ pack: "p200", credits: 200, paise: 2_360 }],
      status: { signed_in: { balance: { credits: 10_000, paise: 1_18_000 }, low: false } },
    },
  ],
};

/** Three tools at addresses, each at a stage of its sign-in. */
const SIGNING: FakeView = {
  control: "lawyer",
  suggested: SUGGESTED,
  servers: [
    remote("courtlistener", "https://mcp.courtlistener.com/", { sign_in: "needed" }),
    remote("indiacos", "https://indiacos.com/mcp", { sign_in: "waiting" }),
    remote("vaquill-us", "https://mcp.vaquill.ai/mcp", { sign_in: "signed_in" }),
  ],
};

const addOf = (id: string): ToolsStep => ({
  click: `[data-suggested="${id}"] [data-testid="suggested-add"]`,
});

/** What Claude Desktop, Claude Code and Codex hold to import. */
const DESKTOP: FakeImports = {
  claude_desktop: {
    add: [
      local("filesystem", "npx", { args: ["-y", "@modelcontextprotocol/server-filesystem"] }),
      local("legal-citations", "uvx", { args: ["legal-citations-mcp"] }),
      local("pdf-tools", "/opt/homebrew/bin/node", {
        args: ["/Users/rmehra/mcp/pdf-tools/index.js"],
      }),
    ],
    skip: [],
  },
  codex: { add: [local("docket", "npx", { args: ["-y", "docket-mcp"] })], skip: [] },
};
const LIST_IMPORTS: FakeImports = {
  claude_desktop: {
    add: [
      local("legal-citations", "uvx", { args: ["legal-citations-mcp"] }),
      local("pdf-tools", "/opt/homebrew/bin/node", {
        args: ["/Users/rmehra/mcp/pdf-tools/index.js"],
      }),
    ],
    skip: [
      { name: "filesystem", reason: "command_not_found", program: "npx" },
      { name: "github", reason: "unsupported_transport" },
    ],
  },
  claude_code: { add: [local("docket", "npx", { args: ["-y", "docket-mcp"] })], skip: [] },
};

const ADD: ToolsStep[] = [{ click: '[data-testid="tools-add"]' }];
/** Adding opens on Address: a program's scenes choose Command first. */
const ADD_COMMAND: ToolsStep[] = [...ADD, { words: "Command" }];
const typed = (testid: string, text: string): ToolsStep => ({
  type: [`[data-testid="${testid}"]`, text],
});

/** The probe's pages, the shots' order. */
export const TOOLS_SCENES = {
  empty: { view: EMPTY },
  list: { view: THREE },
  "add-error": {
    view: EMPTY,
    steps: [
      ...ADD_COMMAND,
      typed("tools-name", "court-diary"),
      typed("tools-command", "court-diary-server"),
      { submit: true },
    ],
  },
  "edit-saved": {
    view: THREE,
    steps: [{ click: '[data-tool-edit="research-notes"]' }],
  },
  "firm-list": { view: { ...THREE, control: "firm_list" } },
  "firm-managed": { view: { ...THREE, control: "firm_managed" } },
  remote: {
    view: THREE,
    steps: [
      ...ADD,
      { words: "Address" },
      typed("tools-name", "case-research"),
      typed("tools-url", "https://mcp.example.com/research"),
      { click: '[data-testid="tools-add-header"]' },
      typed("tools-secret-name", "Authorization"),
      // a made-up value, shown only as the password field's dots
      typed("tools-secret-value", "fake-for-the-shot"),
    ],
  },
  "empty-import": { view: EMPTY, imports: DESKTOP },
  "list-import": {
    view: THREE,
    imports: LIST_IMPORTS,
    steps: [{ click: '[data-testid="tools-import-claude_desktop"]' }],
  },
  // the copy review's states beyond the shots
  "imported-one": {
    view: EMPTY,
    imports: { codex: DESKTOP.codex! },
    steps: [{ click: '[data-testid="tools-import-codex"]' }],
  },
  "import-reasons": {
    view: EMPTY,
    imports: {
      claude_code: {
        add: [local("docket-search", "npx", { args: ["-y", "docket-search-mcp"] })],
        skip: [
          { name: "filesystem", reason: "command_not_found", program: "npx" },
          { name: "github", reason: "unsupported_transport" },
          { name: "court-diary", reason: "unresolved_variable" },
          { name: "docket", reason: "already_added" },
          { name: "notes", reason: "unreadable" },
          { name: "matter-search", reason: "not_approved" },
        ],
      },
    },
    steps: [{ click: '[data-testid="tools-import-claude_code"]' }],
  },
  // A4: the real host's import, its result with skips and unnamed others, its refusal, and its button in flight
  "import-result": {
    view: THREE,
    imports: {
      claude_desktop: {
        add: [
          local("legal-citations", "uvx", { args: ["legal-citations-mcp"] }),
          local("pdf-tools", "/opt/homebrew/bin/node", {
            args: ["/Users/rmehra/mcp/pdf-tools/index.js"],
          }),
        ],
        skip: [
          { name: "filesystem", reason: "command_not_found", program: "npx" },
          { name: "github", reason: "unsupported_transport" },
        ],
        others: 3,
      },
    },
    steps: [{ click: '[data-testid="tools-import-claude_desktop"]' }],
  },
  "import-too-large": {
    view: THREE,
    imports: LIST_IMPORTS,
    refuse: "mcp.import_too_large",
    steps: [{ click: '[data-testid="tools-import-claude_desktop"]' }],
  },
  importing: {
    view: THREE,
    imports: LIST_IMPORTS,
    holdImport: true,
    steps: [{ click: '[data-testid="tools-import-claude_desktop"]' }],
  },
  "command-invalid": {
    view: EMPTY,
    steps: [
      ...ADD_COMMAND,
      typed("tools-name", "court-diary"),
      typed("tools-command", "bin/server"),
      { submit: true },
    ],
  },
  "env-invalid": {
    view: EMPTY,
    steps: [
      ...ADD_COMMAND,
      typed("tools-name", "court-diary"),
      typed("tools-command", "npx"),
      { click: '[data-testid="tools-add-env"]' },
      typed("tools-secret-name", "DIARY-TOKEN"),
      { submit: true },
    ],
  },
  "empty-name": { view: EMPTY, steps: [...ADD, { submit: true }] },
  "name-taken": {
    view: EMPTY,
    steps: [
      ...ADD_COMMAND,
      typed("tools-name", "browser"),
      typed("tools-command", "/opt/homebrew/bin/npx"),
      { submit: true },
    ],
  },
  "name-invalid": {
    view: EMPTY,
    steps: [
      ...ADD_COMMAND,
      typed("tools-name", "court diary"),
      typed("tools-command", "/opt/homebrew/bin/npx"),
      { submit: true },
    ],
  },
  "url-invalid": {
    view: EMPTY,
    steps: [
      ...ADD,
      { words: "Address" },
      typed("tools-name", "case-research"),
      typed("tools-url", "mcp.example.com/research"),
      { submit: true },
    ],
  },
  // the form's help, open, and the line under the switch for each side (UC-1585 to UC-1598)
  help: { view: EMPTY, steps: [...ADD, { click: '[data-testid="tools-help-open"]' }] },
  "add-command": { view: EMPTY, steps: ADD_COMMAND },
  "add-address": { view: EMPTY, steps: ADD },
  "remove-confirm": {
    view: THREE,
    steps: [{ click: 'button[aria-label="Remove filings"]' }],
  },
  // Suggested (UC-1600 on): the cards by country with Clauseo's own, a key tool's field, its empty key, a taken name,
  // the sign-in states on rows and their refusals, and Clauseo connectors' panel
  suggested: { view: SUGGESTING, connectors: CASE_LAW },
  "suggested-key": { view: SUGGESTING, steps: [addOf("govinfo_us")] },
  "suggested-key-empty": {
    view: SUGGESTING,
    steps: [addOf("govinfo_us"), { send: '[data-testid="suggested-key-form"]' }],
  },
  "suggested-taken": {
    view: SUGGESTING,
    refuse: "mcp.name_taken",
    steps: [addOf("lex_uk")],
  },
  "sign-in": { view: SIGNING },
  "sign-in-again": { view: SIGNING, signInAgain: true },
  "sign-in-failed": {
    view: SIGNING,
    refuse: "mcp.sign_in_failed",
    steps: [{ click: '[data-testid="tools-sign-in"]' }],
  },
  "sign-in-unsupported": {
    view: SIGNING,
    refuse: "mcp.sign_in_unsupported",
    steps: [{ click: '[data-testid="tools-sign-in"]' }],
  },
  // the programs that run on this computer (UC-1639 on): their cards by country, one installing with Cancel, one
  // added and one failed, Companies House's key field, and a runtime not set up yet
  programs: { view: PROGRAMMING },
  "program-installing": { view: PROGRAMMING, holdInstall: true, steps: [addOf("eur_lex")] },
  "program-done": { view: PROGRAMS_DONE },
  "program-missing": { view: PROGRAMS_MISSING },
  "program-key": { view: PROGRAMMING, steps: [addOf("companies_house")] },
  "program-runtime": {
    view: PROGRAMMING,
    refuse: "mcp.runtime_missing",
    steps: [addOf("sg_eli")],
  },
  "clauseo-new": {
    view: SUGGESTING,
    connectors: { ...CASE_LAW, connectors: [{ ...CASE_LAW.connectors[0]!, status: "not_added" }] },
  },
  "clauseo-panel": {
    view: SUGGESTING,
    connectors: CASE_LAW,
    steps: [{ click: '[data-testid="tools-clauseo-open"]' }],
  },
} satisfies Record<string, ToolsScene>;

export type ToolsPage = keyof typeof TOOLS_SCENES;

/** The page a probe's ?tools= names, or null. */
export const toolsPageOf = (value: string | null): ToolsPage | null =>
  value !== null && Object.hasOwn(TOOLS_SCENES, value) ? (value as ToolsPage) : null;
