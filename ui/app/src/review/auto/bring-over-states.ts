// The states Settings › Bring over from other apps' copy-review entries render (registry-uc-bring-over.tsx): a fake
// host with both pickers and Tools' commands, and a chats' flow held in one phase, whose actions do nothing.
import { CHATGPT_CHATS, FakeBringOver, FOUND } from "../../settings/sections/bring-over-fake.ts";
import type { ChatsFlow, ChatsPhase } from "../../settings/sections/bring-over-model.ts";
import { FakeTools } from "../../settings/sections/tools-fake.ts";
import { remote } from "../../settings/sections/tools-fake.ts";
import { provideTools } from "../../settings/sections/tools-model.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { OtherAppsFound } from "../../transport/protocol.ts";

const host = new FakeBringOver();

/** A transport with the export and folder pickers, the settings window, and tools from Claude Desktop (or none). */
export function transportOf(tools: boolean): FakeTransport {
  const transport = new FakeTransport({
    query: async (q) => (await host.query(q)) ?? { other_apps: FOUND },
    dispatch: async (e) => (await host.dispatch(e)) ?? "done",
    pickSkill: () => null,
    pickExport: () => null,
    pickChatsFolder: () => null,
    openSettings: () => {},
  });
  const imports = tools
    ? {
        claude_desktop: {
          add: [
            remote("drive", "https://drive.example.com/mcp"),
            remote("docs", "https://docs.example.com/mcp"),
          ],
          skip: [],
        },
      }
    : {};
  provideTools(
    transport,
    new FakeTools({ control: "lawyer", servers: [], suggested: [] }, { imports }),
  );
  return transport;
}

/** What this computer holds: Codex's chats, Claude Code's skills; `into` when chats came over before. */
export const found = (into: boolean): OtherAppsFound =>
  into
    ? {
        ...FOUND,
        claude_code_chats: 1,
        into: { matter: "m", name: "Imported chats", folder: "Documents/Clauseo/Imported chats" },
      }
    : FOUND;

/** The listed chats, `imported` of them brought over before. */
export const listed = (imported: number) =>
  CHATGPT_CHATS.map((c, i) => ({ ...c, imported: i < imported }));

/** A flow held in `phase`, the fresh chats ticked, `words` searched. */
export function heldFlow(phase: ChatsPhase, words = ""): ChatsFlow {
  const chats = phase.k === "list" || phase.k === "importing" ? phase.chats : [];
  const shown = words === "" ? chats : chats.filter((c) => c.title.toLowerCase().includes(words));
  return {
    phase,
    pick: new Set(chats.filter((c) => !c.imported).map((c) => c.key)),
    words,
    setWords: () => {},
    shown,
    tick: () => {},
    tickAll: () => {},
    read: () => {},
    chooseExport: () => {},
    bring: () => {},
    reset: () => {},
  };
}
