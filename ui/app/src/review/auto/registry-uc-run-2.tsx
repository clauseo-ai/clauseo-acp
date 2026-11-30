// Run 2's copy review entries (UC-1700 to UC-1729, UC-run-2-fixes.json): the strings of the fixes after Rohan's second
// test run. Rename in a conversation's actions (UC-1700) and its field's name (UC-1701): the real room over
// FakeTransport at a wide window, the matter open with two conversations, the open one's actions opened (and Rename
// pressed). Home's two lists (UC-1702, UC-1703) and Home itself (UC-1704): the same room with Home's row pressed. Hindi provisional.
import type { MatterSummary } from "../../transport/protocol.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import { fakeNext, railStates } from "../../room/fake-next.ts";
import type { ThreadInfo } from "../../room/host-next.ts";
import type { Entry } from "../entry.ts";
import { MATTER } from "../hosts.ts";
import { RoomClicking } from "../states.tsx";
import { matterWords, roomWords } from "../words.ts";

/** A wide window, where the rail stands beside the work. */
const WIDE = { width: 1512, height: 945 } as const;

const SCRATCH: MatterSummary = {
  matter: "00000000-0000-4000-8000-000000000098",
  name: "Scratch",
  kind: "scratch",
};

const thread = (n: number, title: string): ThreadInfo => ({
  thread: `00000000-0000-7000-8000-00000000d${n}00`,
  matter: MATTER.matter,
  agent: "claude-acp",
  status: "idle",
  seen: true,
  title,
});

const host = () =>
  new FakeTransport({
    next: fakeNext({
      matters: () => railStates(MATTER, SCRATCH, Date.now()),
      threads: (m) =>
        m === MATTER.matter
          ? [thread(1, "Waiting period and pre-existing conditions"), thread(2, "Indemnity")]
          : [],
    }),
  });

/** The open conversation's actions, then its first item, Rename. */
const ACTIONS = ".room-conv-item[data-current] .room-conv-more";
const RENAME = '[role="menu"] [role="menuitem"]';

const ENTRIES: Entry[] = [
  {
    id: "UC-1700",
    words: matterWords("Rename"),
    screen: "matters/conversation-actions",
    ...WIDE,
    render: () => <RoomClicking host={host} clicks={[ACTIONS]} />,
  },
  {
    id: "UC-1701",
    words: matterWords("Conversation name"),
    screen: "matters/conversation-rename",
    ...WIDE,
    render: () => <RoomClicking host={host} clicks={[ACTIONS, RENAME]} />,
  },
  {
    id: "UC-1702",
    words: matterWords("Recent matters"),
    screen: "home",
    ...WIDE,
    render: () => <RoomClicking host={host} clicks={['[data-testid="home-entry"]']} />,
  },
  {
    id: "UC-1703",
    words: matterWords("Recent conversations"),
    screen: "home",
    ...WIDE,
    render: () => <RoomClicking host={host} clicks={['[data-testid="home-entry"]']} />,
  },
  {
    id: "UC-1704",
    words: roomWords("Home"),
    screen: "home",
    ...WIDE,
    render: () => <RoomClicking host={host} clicks={['[data-testid="home-entry"]']} />,
  },
];

export default ENTRIES;
