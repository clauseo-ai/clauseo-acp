// Run 3's copy review entries (UC-1730 to UC-1733, UC-run-3-design.json): Home as a new conversation's page, its
// question (UC-1730), where the conversation goes (UC-1731) and the scratch matter's choice in that list (UC-1732, the
// list opened), and the line to Suggested tools while the lawyer has no tool (UC-1733): the real room over
// FakeTransport at a wide window, Home's row pressed. Hindi provisional.
import { FakeTools, SUGGESTED } from "../../settings/sections/tools-fake.ts";
import { provideTools } from "../../settings/sections/tools-model.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { MatterSummary } from "../../transport/protocol.ts";
import { fakeNext, railStates } from "../../room/fake-next.ts";
import type { Entry } from "../entry.ts";
import { MATTER } from "../hosts.ts";
import { RoomClicking } from "../states.tsx";
import { roomWords } from "../words.ts";

/** A wide window, where the rail stands beside the work. */
const WIDE = { width: 1512, height: 945 } as const;

const SCRATCH: MatterSummary = {
  matter: "00000000-0000-4000-8000-000000000098",
  name: "Scratch",
  kind: "scratch",
};

/** The room's host, with the settings window and a lawyer with no tool of their own yet. */
const host = () => {
  const transport = new FakeTransport({
    next: fakeNext({ matters: () => railStates(MATTER, SCRATCH, Date.now()) }),
    openSettings: () => {},
  });
  provideTools(transport, new FakeTools({ control: "lawyer", servers: [], suggested: SUGGESTED }));
  return transport;
};

const HOME = '[data-testid="home-entry"]';
const PICKER = '[role="combobox"][aria-label="Ask in"]';

const home = (id: string, key: Parameters<typeof roomWords>[0], clicks: string[]): Entry => ({
  id,
  words: roomWords(key),
  screen: "home",
  ...WIDE,
  render: () => <RoomClicking host={host} clicks={clicks} />,
});

const ENTRIES: Entry[] = [
  home("UC-1730", "Start a conversation", [HOME]),
  home("UC-1731", "Ask in", [HOME]),
  home("UC-1732", "Scratch matter, for quick questions", [HOME, PICKER]),
  home(
    "UC-1733",
    "Add a suggested tool, and Claude or ChatGPT can search case law and legislation for you.",
    [HOME],
  ),
];

export default ENTRIES;
