// UC's entries for a helper's card in the answer (H1 of the helpers design, round 24;
// helper-card.tsx, reworked 29 Nov): the block's head and its time in whole minutes, how each helper
// ended, a helper opened in the right-hand pane, and the working line while the lead waits on its
// helpers. The real room over FakeTransport on a matter with nine
// papers (../helper-card-scenes.ts).
import type { Entry } from "../entry.ts";
import { threadHost, type ThreadState } from "../hosts.ts";
import {
  backgroundHelper,
  chatgptHelpers,
  claudeHelpers,
  helperAsks,
  limitedHelper,
  partialHelpers,
  settledHelpers,
  unknownHelperAsks,
  unnamedHelper,
} from "../helper-card-scenes.ts";
import { RoomClicking, RoomOver } from "../states.tsx";
import { roomWords, stepLiveWords, stepWords } from "../words.ts";

const over = (state: () => ThreadState) => () => <RoomOver host={() => threadHost(state())} />;
/** The settled answer with the first helper opened in the right-hand pane. */
const opened = () => (
  <RoomClicking
    host={() => threadHost(settledHelpers())}
    clicks={['[data-testid="helper-card"] button']}
  />
);

const UC_HELPER_CARD: Entry[] = [
  {
    id: "UC-1115",
    words: stepWords("Working for {time}"),
    screen: "room/thread",
    render: over(claudeHelpers),
  },
  {
    id: "UC-1116",
    words: stepWords("Took {time}"),
    screen: "room/thread",
    render: over(settledHelpers),
  },
  {
    id: "UC-1117",
    words: stepWords("Failed after {time}"),
    screen: "room/thread",
    render: over(claudeHelpers),
  },
  {
    id: "UC-1118",
    words: stepWords("Stopped after {time}"),
    screen: "room/thread",
    render: over(settledHelpers),
  },
  {
    id: "UC-1119",
    words: stepWords("less than a minute"),
    screen: "room/thread",
    render: over(claudeHelpers),
  },
  {
    id: "UC-1120",
    words: stepWords("{n} min"),
    screen: "room/thread",
    render: over(claudeHelpers),
  },
  {
    id: "UC-1121",
    words: stepWords("Finished."),
    screen: "room/thread",
    render: over(settledHelpers),
  },
  {
    id: "UC-1122",
    words: stepWords("It ended without reporting back to {agent}."),
    screen: "room/thread",
    render: over(claudeHelpers),
  },
  {
    id: "UC-1125",
    words: stepLiveWords("Waiting for a helper to finish."),
    screen: "room/thread",
    render: over(chatgptHelpers),
  },
  {
    id: "UC-1126",
    words: stepLiveWords("Waiting for {n} helpers to finish."),
    screen: "room/thread",
    render: over(claudeHelpers),
  },
  {
    id: "UC-1129",
    words: stepWords("Helper {n}"),
    screen: "room/thread",
    render: over(unnamedHelper),
  },
  {
    id: "UC-1340",
    words: stepWords("It stopped at its turn limit before reporting back to {agent}."),
    screen: "room/thread",
    render: over(limitedHelper),
  },
  {
    id: "UC-1341",
    words: stepWords("Working in the background"),
    screen: "room/thread",
    render: over(backgroundHelper),
  },
  {
    id: "UC-1343",
    words: stepWords("A helper asks:"),
    screen: "room/thread",
    render: over(unknownHelperAsks),
  },
  {
    id: "UC-1344",
    words: stepWords("What it had written when it stopped:"),
    screen: "room/thread",
    render: over(partialHelpers),
  },
  {
    id: "UC-1345",
    words: stepWords("What it had written when it failed:"),
    screen: "room/thread",
    render: over(partialHelpers),
  },
  // 29 Nov: the helpers as one block, each a helper by its task, opened in the right-hand pane
  {
    id: "UC-1551",
    words: stepWords("Working with a helper"),
    screen: "room/thread",
    render: over(backgroundHelper),
  },
  {
    id: "UC-1552",
    words: stepWords("Working with {n} helpers"),
    screen: "room/thread",
    render: over(claudeHelpers),
  },
  {
    id: "UC-1553",
    words: stepWords("Worked with a helper"),
    screen: "room/thread",
    render: over(limitedHelper),
  },
  {
    id: "UC-1554",
    words: stepWords("Worked with {n} helpers"),
    screen: "room/thread",
    render: over(settledHelpers),
  },
  { id: "UC-1555", words: stepWords("Helper"), screen: "room/thread", render: opened },
  {
    id: "UC-1556",
    words: stepWords("Helper:"),
    screen: "room/thread",
    render: over(claudeHelpers),
  },
  { id: "UC-1557", words: roomWords("Helper: {task}"), screen: "room/pane", render: opened },
  { id: "UC-1558", words: roomWords("Close the helper"), screen: "room/pane", render: opened },
  {
    id: "UC-1559",
    words: roomWords("Documents and the helper"),
    screen: "room/pane",
    render: opened,
  },
  {
    id: "UC-1560",
    words: stepWords("The helper working on {task} asks:"),
    screen: "room/thread",
    render: over(helperAsks),
  },
];

export default UC_HELPER_CARD;
