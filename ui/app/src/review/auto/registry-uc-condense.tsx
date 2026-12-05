// The agent condensing the conversation (a compaction; condense.ts, condense-row.tsx, condense-exchange.tsx), and the
// composer's paperclip (Attach files), and a paper's chip as assistive technology reads it: ids CONDENSE-nn, ATTACH-nn
// and CHIPS-nn, apart from the UC run's numbers. Each in the real room over a fake host: the lawyer's /compact running,
// condensed with what was kept, its summary not readable, failed, stopped, sent with a note; the `/` menu's words for
// /compact; the paperclip's name; a sent question naming a paper. Every one is new copy for Rohan; the Hindi is to
// come.
import { agentText, step, userMessage, uuid } from "../../testing/stream-script.ts";
import type {
  CompactionStatus,
  TextOrBlob,
  ThreadStatus,
  ViewEntry,
} from "../../transport/protocol.ts";
import type { Entry } from "../entry.ts";
import { threadHost } from "../hosts.ts";
import { RoomAsking, RoomClicking, RoomOver } from "../states.tsx";
import { stepLiveWords, threadWords } from "../words.ts";

const FIRST = uuid(1, 4);
const SECOND = uuid(2, 4);

/** A question about the lease and its answer, then the lawyer's `/compact` (`command`) and `rest`. */
const compactAfter = (rest: ViewEntry[], command = "/compact"): ViewEntry[] => [
  {
    user_message: {
      ...userMessage(
        10,
        1,
        "Read the lease deed: does clause 4 cap the landlord's liability, and at what sum?",
      ).user_message!,
      turn: FIRST,
    },
  },
  {
    agent_text: {
      ...agentText(
        11,
        1,
        "Yes. Clause 4 caps the landlord's liability at one year's rent, ₹18,00,000, except for loss caused by wilful default.",
      ).agent_text!,
      turn: FIRST,
    },
  },
  step(19, { turn: FIRST }),
  { user_message: { ...userMessage(20, 2, command).user_message!, turn: SECOND } },
  ...rest,
];

const SUMMARY =
  "## The lease review so far\n\n- The lawyer asked whether **clause 4** of the lease deed caps the landlord's liability.\n- It does: one year's rent, ₹18,00,000, except for wilful default.";

const marker = (status: CompactionStatus, summary?: TextOrBlob): ViewEntry => ({
  marker: {
    order: 21,
    event: uuid(21, 9),
    ts: 21_000,
    kind: { compaction: { status, ...(summary === undefined ? {} : { summary }) } },
  },
});

const ended = (stop: "end_turn" | "cancelled" = "end_turn") => step(29, { turn: SECOND, stop });

const host =
  (entries: ViewEntry[], status: ThreadStatus = "idle") =>
  () =>
    threadHost({ entries, status });

const RUNNING = host(compactAfter([marker("started")]), "running");
const DONE = host(compactAfter([marker("completed", { inline: SUMMARY }), ended()]));
const UNREADABLE = host(
  compactAfter([
    marker("completed", {
      blob: { hash: "0".repeat(64), size_bytes: 120_000, preview: "## The lease review so far" },
    }),
    ended(),
  ]),
);

const ENTRIES: Entry[] = [
  {
    id: "CONDENSE-01",
    words: threadWords("Condensing the conversation so far…"),
    screen: "room/thread",
    render: () => <RoomOver host={RUNNING} />,
  },
  {
    id: "CONDENSE-02",
    words: stepLiveWords("Condensing the conversation so far."),
    screen: "room/composer",
    render: () => <RoomOver host={RUNNING} />,
  },
  {
    id: "CONDENSE-03",
    words: threadWords("Earlier conversation condensed"),
    screen: "room/thread",
    render: () => <RoomOver host={DONE} />,
  },
  {
    id: "CONDENSE-04",
    words: threadWords("What was kept"),
    screen: "room/thread",
    render: () => <RoomClicking host={DONE} clicks={['[data-testid="condense-more"]']} />,
  },
  {
    id: "CONDENSE-05",
    words: threadWords("Couldn't show what was kept."),
    screen: "room/thread",
    render: () => <RoomClicking host={UNREADABLE} clicks={['[data-testid="condense-more"]']} />,
  },
  {
    id: "CONDENSE-06",
    words: threadWords("Couldn't condense the conversation. It carries on as it was."),
    screen: "room/thread",
    render: () => <RoomOver host={host(compactAfter([marker("failed"), ended()]))} />,
  },
  {
    id: "CONDENSE-07",
    words: threadWords("Condensing stopped. The conversation carries on as it was."),
    screen: "room/thread",
    render: () => <RoomOver host={host(compactAfter([marker("cancelled"), ended("cancelled")]))} />,
  },
  {
    id: "CONDENSE-08",
    words: threadWords("You asked to condense the conversation: “{note}”"),
    screen: "room/thread",
    render: () => (
      <RoomOver
        host={host(
          compactAfter([marker("started")], "/compact keep the dates and the sums"),
          "running",
        )}
      />
    ),
  },
  {
    id: "CONDENSE-09",
    words: threadWords("Condense the conversation so far, to leave room to keep going"),
    screen: "room/composer",
    render: () => (
      <RoomAsking
        host={() =>
          threadHost({
            entries: compactAfter([]).slice(0, 3),
            commands: [
              {
                name: "compact",
                description: "Clear conversation history but keep a summary in context.",
                input_hint: "<optional custom summarization instructions>",
              },
              { name: "review", description: "Review a pull request" },
            ],
          })
        }
        question="/"
        send={false}
      />
    ),
  },
  {
    // read to assistive technology for each paper's chip, in the composer and in a sent question
    id: "CHIPS-01",
    words: threadWords("Document, {name}"),
    screen: "room/thread",
    render: () => (
      <RoomOver
        host={host([
          {
            user_message: {
              ...userMessage(10, 1, '@"Lease deed.pdf" does the notice give enough time?')
                .user_message!,
              content: [
                { text: { text: '@"Lease deed.pdf" does the notice give enough time?' } },
                {
                  resource_link: {
                    uri: "file:///Users/mehra/Matters/Sharma/Lease%20deed.pdf",
                    name: "Lease deed.pdf",
                  },
                },
              ],
            },
          },
        ])}
      />
    ),
  },
  {
    id: "ATTACH-01",
    words: threadWords("Attach files"),
    screen: "room/composer",
    render: () => <RoomOver host={host(compactAfter([]).slice(0, 3))} />,
  },
];
export default ENTRIES;
