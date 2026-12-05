// A fake host for Settings › Bring over from other apps, for its tests, the copy review and the screenshots: what
// `other_apps` finds, the chats `preview_chats` lists for an app or an export (a refusal by the file's name: cut.zip
// is damaged, photos.zip holds no chats, odd.zip an unknown shape, escape.zip unsafe), the matter `create_matter`
// makes, and `import_chats` marking each chat brought over. An app's skills preview as Add a skill's do. Never shipped.
import type {
  ChatRow,
  ChatsFrom,
  CommandEnvelope,
  CommandOutcome,
  HostQuery,
  OtherAppsFound,
  QueryResult,
  SkillPreview,
} from "../../transport/protocol.ts";
import type { ChatsRefusal } from "../../transport/bindings.ts";

const DAY = 86_400_000;
const AT = Date.UTC(2025, 2, 4, 10, 2);

/** A chat as `preview_chats` lists it. */
export const chat = (key: string, title: string, days: number, messages: number): ChatRow => ({
  key,
  app: key.startsWith("claude_code:")
    ? "claude_code"
    : key.startsWith("codex:")
      ? "codex"
      : key.startsWith("claude:")
        ? "claude"
        : "chatgpt",
  title,
  started: AT - days * DAY,
  messages,
  imported: false,
});

/** A ChatGPT export's chats, newest first. */
export const CHATGPT_CHATS: ChatRow[] = [
  chat("chatgpt:1", "Lease review for the Andheri office", 0, 14),
  chat("chatgpt:2", "Notice to quit: draft and timeline", 3, 9),
  chat("chatgpt:3", "Cheque bounce under section 138", 9, 22),
  chat("chatgpt:4", "Summary of the arbitration award", 21, 6),
  chat("chatgpt:5", "Questions for the client meeting", 40, 4),
  chat("chatgpt:6", "Indemnity clause, plain English", 75, 11),
];

/** Codex's chats on this computer. */
export const CODEX_CHATS: ChatRow[] = [
  chat("codex:a", "Compare the two lease drafts", 1, 8),
  chat("codex:b", "Tidy the exhibit list", 12, 5),
];

const REFUSED: Record<string, ChatsRefusal> = {
  "cut.zip": "damaged",
  "photos.zip": "nothing_found",
  "odd.zip": "unknown_shape",
  "escape.zip": "unsafe",
};

export const FOUND: OtherAppsFound = {
  codex_chats: 2,
  claude_code_chats: 0,
  codex_skills: 1,
  claude_code_skills: 2,
  new_matter_place: "Documents/Clauseo",
};

const SKILLS: SkillPreview = {
  token: "app-skills",
  from: { kind: "folder", text: "~/.claude/skills" },
  skills: [
    {
      name: "lease-review",
      description: "Reviews a lease clause by clause and flags what favours the landlord.",
      has_scripts: false,
      already_added: false,
    },
    {
      name: "notice-reply",
      description: "Drafts a reply to a legal notice in the firm's format.",
      has_scripts: false,
      already_added: false,
    },
  ],
};

export class FakeBringOver {
  found: OtherAppsFound;
  /** The chats an export lists, by its path's file name; an app's by its name. */
  chats: Map<string, ChatRow[]>;
  /** Keys brought over. */
  readonly imported = new Set<string>();
  /** Every command sent, in order. */
  readonly sent: CommandEnvelope["command"][] = [];
  /** The next import's refusal code, then none. */
  refuseNext: string | null = null;
  /** Whether a preview never answers (the reading state). */
  hold = false;
  /** How many `other_apps` reads fail before one answers. */
  failOtherApps = 0;
  /** Whether `other_apps` never answers (the looking state). */
  holdOtherApps = false;
  /** The chats a preview counts past what it lists. */
  more = 0;

  constructor(found: OtherAppsFound = FOUND) {
    this.found = { ...found };
    this.chats = new Map([
      ["chatgpt-export.zip", CHATGPT_CHATS],
      ["codex", CODEX_CHATS],
    ]);
  }

  #list(from: ChatsFrom): QueryResult {
    const name = "export" in from ? (from.export.split(/[\\/]/).pop() ?? "") : from.app;
    const why = REFUSED[name];
    if (why !== undefined) return { chat_preview: { refused: { why } } };
    const rows = this.chats.get(name);
    if (rows === undefined) return { chat_preview: { refused: { why: "nothing_found" } } };
    const chats = rows.map((row) => ({ ...row, imported: this.imported.has(row.key) }));
    return { chat_preview: { found: { token: `t-${name}`, chats, more: this.more, left_out: 1 } } };
  }

  query = async (query: HostQuery): Promise<QueryResult | null> => {
    if (query === "other_apps") {
      if (this.holdOtherApps) return new Promise(() => {});
      if (this.failOtherApps > 0) {
        this.failOtherApps -= 1;
        throw new Error("other_apps failed");
      }
      return { other_apps: { ...this.found } };
    }
    if (
      typeof query === "object" &&
      "preview_chats" in query &&
      query.preview_chats !== undefined
    ) {
      if (this.hold) return new Promise(() => {});
      return this.#list(query.preview_chats.from);
    }
    if (
      typeof query === "object" &&
      "preview_skill" in query &&
      query.preview_skill !== undefined
    ) {
      if ("app" in query.preview_skill.from) return { skill_preview: SKILLS };
    }
    return null;
  };

  dispatch = async (envelope: CommandEnvelope): Promise<CommandOutcome | null> => {
    const command = envelope.command;
    if ("create_matter" in command && command.create_matter !== undefined) {
      this.sent.push(command);
      this.found = {
        ...this.found,
        into: {
          matter: "m-chats",
          name: command.create_matter.name,
          folder: "Documents/Clauseo/Imported chats",
        },
      };
      return { matter_created: { matter: "m-chats" } };
    }
    if ("import_chats" in command && command.import_chats !== undefined) {
      this.sent.push(command);
      const refusal = this.refuseNext;
      if (refusal !== null) {
        this.refuseNext = null;
        throw { code: refusal, message: "refused", retryable: false };
      }
      const { pick, token } = command.import_chats;
      const listed = (this.chats.get(token.replace(/^t-/, "")) ?? []).map((c) => c.key);
      const keys = pick === "all" ? listed : pick.keys;
      let written = 0;
      let already = 0;
      for (const key of keys) {
        if (this.imported.has(key)) already += 1;
        else {
          this.imported.add(key);
          written += 1;
        }
      }
      return { chats_imported: { written, already } };
    }
    if ("add_skills" in command) return "done";
    return null;
  };
}
