// Skills and connectors for the copy review and the shots (library L1, L2): the real room over a
// scripted host with four matters, the first open with several papers, Clauseo Case Law in the
// state asked for on the connectors' feed, and the place's list given whole by a fixed source
// (library/addons-source.ts's provideAddons), in stage D's shapes. The list is the approved
// design's (library-design/data.ts); nothing in it is real but anthropics/skills.
import { suggestedAnswer } from "../library/suggested-skills-fake.ts";
import { FACTS } from "../library/suggested-skills.ts";
import type { SuggestedSkillId } from "../transport/bindings.ts";
import { detailed, fakeNext } from "../room/fake-next.ts";
import type { PaperSummary } from "../room/host-next.ts";
import { uuid } from "../testing/stream-script.ts";
import { FakeTransport } from "../transport/fake-transport.ts";
import type {
  ConnectorStatus,
  ConnectorsState,
  MatterSummary,
  McpServerView,
  SetupEvent,
} from "../transport/protocol.ts";
import type { AddonStatus, AddonView } from "../library/addons.ts";
import { caseLawFacts, fixedAddons, provideAddons } from "../library/addons-source.ts";
import { FakeSkillLinks, LEXDESK, ZIPPED } from "../library/add-skill-fake.ts";
import { FakeTools, PROGRAMS, remote, SUGGESTED } from "../settings/sections/tools-fake.ts";
import { provideTools } from "../settings/sections/tools-model.ts";

/** Lex, the suggested tool the review's lawyer adds. */
const LEX = SUGGESTED.find((s) => s.id === "lex_uk")!;

const matter = (n: number, name: string): MatterSummary => ({
  matter: uuid(n, 3),
  name,
  kind: "folder",
});

export const LIBRARY_MATTERS = [
  matter(1, "Sharma v. State of Delhi"),
  matter(2, "Mehta Textiles arbitration"),
  matter(3, "Bluebell Mills v. Union of India"),
  matter(4, "Rao Family Trust"),
] as const;

const [SHARMA, MEHTA, BLUEBELL] = LIBRARY_MATTERS.map((m) => m.matter);

const PAPERS: PaperSummary[] = [
  "FIR 214 of 2025.pdf",
  "Charge sheet.pdf",
  "Bail order, Sessions Court.pdf",
  "Witness statements.pdf",
  "Draft bail application.docx",
].map((path, i) => ({ file: uuid(i + 1, 8), path, size: 120_000, modified: 1_730_000_000_000 }));

const svg = (body: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">${body}</svg>`)}`;

/** An invented GitHub-style avatar: a 5 by 5 pattern mirrored down the middle, from the owner's
 * name. */
function avatar(owner: string, hue: number): string {
  let h = 0;
  for (const c of owner) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  let cells = "";
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 3; x++) {
      if (((h >> (y * 3 + x)) & 1) === 0) continue;
      for (const cx of x === 2 ? [2] : [x, 4 - x])
        cells += `<rect x="${5 + cx * 6}" y="${5 + y * 6}" width="6" height="6"/>`;
    }
  return svg(
    `<rect width="40" height="40" fill="#f0eee9"/><g fill="hsl(${hue} 45% 48%)">${cells}</g>`,
  );
}

const RAO_ICON = svg(
  '<rect width="40" height="40" rx="6" fill="#1f4d3a"/><text x="20" y="28" font-family="Georgia,serif" font-size="22" fill="#f4efe4" text-anchor="middle">R</text>',
);

/** An added tool's server, its saved values held. */
const server = (s: {
  name: string;
  command?: string;
  args?: string[];
  url?: string;
  env?: string[];
  headers?: string[];
}): McpServerView => ({
  name: s.name,
  kind: s.url === undefined ? "local" : "remote",
  ...(s.command === undefined ? {} : { command: s.command }),
  args: s.args ?? [],
  ...(s.url === undefined ? {} : { url: s.url }),
  env: (s.env ?? []).map((name) => ({ name, saved: true })),
  headers: (s.headers ?? []).map((name) => ({ name, saved: true })),
  enabled: true,
});

type Patch = Partial<AddonView> & Pick<AddonView, "id" | "name">;
const base = (
  kind: AddonView["kind"],
  source: AddonView["source"],
): Omit<AddonView, "id" | "name"> => ({
  kind,
  source,
  description: "",
  scope: "all",
  on: true,
  status: "ready",
  can_remove: source === "added",
  locked: false,
});
const skill = (p: Patch, source: AddonView["source"] = "added"): AddonView => ({
  ...base("skill", source),
  ...p,
});
const tool = (p: Patch, source: AddonView["source"] = "added"): AddonView => ({
  ...base("tool", source),
  ...p,
});

/** The list, Case Law in `caseLaw`'s status; `added` false for a lawyer who has added nothing yet;
 * `locked` for a firm that holds Notice drafting (scope matter) and PDF (scope all). */
export function libraryItems(caseLaw: AddonStatus, added = true, locked = false): AddonView[] {
  const firm = locked ? { locked: true, can_remove: false } : {};
  const own = [
    skill({
      id: "notice-drafting",
      name: "Notice drafting",
      description:
        "Drafts legal notices in the chamber's format, with the client's details taken from the matter.",
      from: { kind: "folder", text: "~/Documents/Skills/notice-drafting" },
      scope: { matter: SHARMA! },
      switched: [SHARMA!],
      has_scripts: false,
      ...firm,
    }),
    skill({
      id: "pdf",
      name: "PDF",
      description: "Reads, fills and merges PDF files, and pulls tables out of them.",
      from: { kind: "skills_sh", text: "anthropics/skills/pdf" },
      icon: avatar("anthropics", 18),
      has_scripts: true,
      switched: [MEHTA!],
      ...firm,
    }),
    skill({
      id: "cheque-bounce",
      name: "Cheque bounce replies",
      description: "Replies to demand notices under section 138 of the Negotiable Instruments Act.",
      from: { kind: "github", text: "github.com/lexdesk/skills" },
      icon: avatar("lexdesk", 210),
      on: false,
      enabled: false,
    }),
    skill({
      id: "contract-review",
      name: "Contract review",
      description: "Marks up commercial contracts against a playbook.",
      from: { kind: "url", text: "https://skills.lexpractice.in/contract-review.zip" },
      status: "blocked",
      on: false,
    }),
    skill({
      id: "lease-review",
      name: "Lease review",
      description: "Reviews leave and licence agreements against the chamber's checklist.",
      from: { kind: "folder", text: "~/Documents/Skills/lease-review" },
      status: "changed",
      on: false,
    }),
    skill({
      id: "old-briefs",
      name: "Old briefs",
      from: { kind: "zip", text: "~/Downloads/old-briefs.zip" },
      status: "invalid",
      on: false,
    }),
  ];
  const tools = [
    tool({
      id: "court-diary",
      name: "court-diary",
      from: { kind: "program", text: "npx" },
      server: server({
        name: "court-diary",
        command: "npx",
        args: ["-y", "court-diary-mcp"],
        env: ["DIARY_TOKEN"],
      }),
      scope: { matter: SHARMA! },
      switched: [SHARMA!, MEHTA!],
    }),
    tool({
      id: "precedents",
      name: "firm-precedents",
      from: { kind: "address", text: "https://precedents.raoandco.in/mcp" },
      icon: RAO_ICON,
      server: server({
        name: "precedents",
        url: "https://precedents.raoandco.in/mcp",
        headers: ["Authorization"],
      }),
      status: "needs_secret",
    }),
    tool({
      id: "gazette",
      name: "gazette-notifications",
      from: { kind: "address", text: "https://mcp.gazettewatch.in" },
      scope: { matter: BLUEBELL! },
      switched: [BLUEBELL!],
    }),
    tool({
      id: "research-notes",
      name: "research-notes",
      from: { kind: "import", text: "Claude Desktop" },
      scope: { matter: SHARMA! },
      switched: [],
    }),
  ];
  return [
    skill({ id: "legal-drafting", name: "legal-drafting" }, "built_in"),
    skill({ id: "legal-research", name: "legal-research" }, "built_in"),
    skill({ id: "matter-brief", name: "matter-brief" }, "built_in"),
    skill({ id: "skill-writer", name: "skill-writer" }, "built_in"),
    skill({ id: "stetdoc", name: "stetdoc" }, "built_in"),
    ...(added ? own : []),
    tool({ id: "case-law", name: "case-law", status: caseLaw }, "built_in"),
    tool({ id: "browser", name: "browser" }, "built_in"),
    ...(added ? tools : []),
  ];
}

type CaseLawState =
  | "needs_setup"
  | "ready"
  | "out"
  | "unreachable"
  | "not_offered"
  | "off"
  | "ended";

const CONNECTOR: Record<CaseLawState, ConnectorStatus | null> = {
  needs_setup: "not_added",
  ready: { signed_in: { low: false, balance: { credits: 1_240 } } },
  out: { out_of_credit: {} },
  unreachable: null,
  not_offered: null,
  off: "not_added",
  ended: "signed_out",
};

const connectorsOf = (status: ConnectorStatus | null, available = true): ConnectorsState => ({
  available,
  locked: false,
  connectors:
    status === null
      ? []
      : [
          {
            id: "case-law",
            name: "Indian Kanoon",
            price_paise: 23_600,
            packs: [{ pack: "p2000", credits: 2_000, paise: 23_600 }],
            status,
          },
        ],
});

/** Both plans signed in, so the words say "the assistant". */
const BOTH: readonly SetupEvent[] = (["claude-acp", "codex-acp"] as const).flatMap((agent) => [
  { agent_install_progress: { agent, state: { ready: { version: "0.1.0" } } } },
  { sign_in_changed: { agent, state: { signed_in: { method: "plan", source: "own", at: 0 } } } },
]);

export type LibraryState = {
  caseLaw?: CaseLawState;
  added?: boolean;
  both?: boolean;
  /** The host lists no price (no live price list). */
  noPrice?: boolean;
  /** L2: the firm holds two of the skills. */
  locked?: boolean;
  /** L2: the host refuses every change with this code. */
  refuse?: string;
  /** L2: court-diary is turned off itself (not enabled in Settings › Tools). */
  toolOff?: boolean;
  /** L2: these items are turned off themselves (`enabled` false): the browser, Case Law. */
  disabled?: readonly string[];
  /** These suggested skills are in the lawyer's list, added from their cards. */
  suggested?: readonly SuggestedSkillId[];
  /** The suggested tools (Settings › Tools' view): none added, or Lex added from its card. */
  tools?: "none" | "one";
  /** L2: the read of what the matter open last gets fails. */
  matterReadFails?: boolean;
  /** RC A1, Add a skill: Choose a zip previews one skill (else lexdesk/skills' three), a step the host refuses
   * with a code, and a step it holds open. */
  adding?: {
    one?: boolean;
    refuse?: { preview?: string; add?: string };
    hold?: "preview" | "add";
  };
};

/** Add a skill's host for the state: the zip's preview, the refusals and the step held open. */
function linksOf(state: LibraryState): FakeSkillLinks {
  const links = new FakeSkillLinks();
  const a = state.adding ?? {};
  links.previews.set(JSON.stringify({ path: ZIP }), a.one === true ? ZIPPED : LEXDESK);
  links.refuse = { ...a.refuse };
  if (a.hold !== undefined) links.gate[a.hold] = new Promise<void>(() => {});
  return links;
}

const ZIP = "/Users/r/Downloads/skills.zip";

/** The list with the items the state turns off themselves. */
const withOff = (items: AddonView[], state: LibraryState): AddonView[] =>
  items.map((a) =>
    state.toolOff === true && a.id === "court-diary"
      ? { ...a, scope: "all" as const, on: false, enabled: false, switched: [] }
      : (state.disabled ?? []).includes(a.id)
        ? { ...a, on: false, enabled: false }
        : a,
  );

/** `on` as the host resolves it for a matter: off when turned off itself, else as scope and
 * switches put it. */
function resolvedIn(a: AddonView, matter: string): boolean {
  if (a.enabled === false) return false;
  if (a.kind === "skill" && a.source === "built_in") return true;
  if (a.locked && a.scope === "all") return true;
  const switched = (a.switched ?? []).includes(matter);
  return a.scope === "all" ? a.on && !switched : switched;
}

/** The room over the library's host, its list given before the room mounts. */
export function libraryHost(state: LibraryState = {}): FakeTransport {
  const caseLaw = state.caseLaw ?? "needs_setup";
  const connectors = connectorsOf(CONNECTOR[caseLaw], caseLaw !== "off");
  const links = linksOf(state);
  const transport: FakeTransport = new FakeTransport({
    next: {
      ...fakeNext({
        matters: () => LIBRARY_MATTERS.map((m, i) => detailed(m, { last_opened: 4 - i })),
        papers: PAPERS,
      }),
      first: () => [{ connectors_changed: connectors }],
    },
    ...(state.both === true ? { setup: { first: () => BOTH } } : {}),
    openSettings: () => {},
    pickSkill: () => ZIP,
    query: async (query) => {
      const suggested = suggestedAnswer(query);
      if (suggested !== null) return suggested;
      const preview = await links.query(query);
      if (preview !== null) return preview;
      const ask = typeof query === "object" && "list_addons" in query ? query.list_addons : null;
      if (ask?.matter == null || state.matterReadFails === true)
        throw { code: "internal", message: "not answered", retryable: false };
      const matter = ask.matter;
      return { addons: { items: items.map((a) => ({ ...a, on: resolvedIn(a, matter) })) } };
    },
    dispatch: async (envelope) => {
      const added = await links.dispatch(envelope);
      if (added !== null) return added;
      if (state.refuse !== undefined)
        throw { code: state.refuse, message: "refused", retryable: false };
      return "done";
    },
  });
  const status: AddonStatus =
    caseLaw === "out"
      ? "needs_credit"
      : caseLaw === "ended"
        ? "signed_out"
        : caseLaw === "off"
          ? "needs_setup"
          : caseLaw;
  const items = [
    ...withOff(libraryItems(status, state.added ?? true, state.locked === true), state),
    ...(state.suggested ?? []).map((id) =>
      skill({
        id: id.replaceAll("_", "-"),
        name: id.replaceAll("_", "-"),
        description: FACTS[id].does,
        from: { kind: "suggested", text: id },
      }),
    ),
    ...(state.tools === "one"
      ? [
          tool({
            id: "lex-uk",
            name: "lex-uk",
            from: { kind: "address", text: LEX.url ?? "" },
            server: server({ name: "lex-uk", url: LEX.url ?? "" }),
          }),
        ]
      : []),
  ];
  if (state.tools !== undefined)
    provideTools(
      transport,
      new FakeTools({
        control: "lawyer",
        servers: state.tools === "one" ? [remote("lex-uk", LEX.url ?? "")] : [],
        suggested: [...SUGGESTED, ...PROGRAMS],
      }),
    );
  provideAddons(
    transport,
    fixedAddons(items, {
      ...caseLawFacts(connectors, true),
      ...(state.noPrice === true ? { pack: null } : {}),
    }),
  );
  return transport;
}
