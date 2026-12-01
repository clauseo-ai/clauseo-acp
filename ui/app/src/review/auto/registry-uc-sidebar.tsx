// The rail's one-line foot and Quick questions (1 Dec, sidebar concepts, concept B): Skills and connectors' count in
// the singular, under the pointer on its row, and Quick questions, the scratch matter's name on the rail, in Home's
// picker and in the title bar, with the title bar's line under it.
import { lb, type LibraryKey } from "@clauseo/components/lib/words-library.ts";
import type { Entry } from "../entry.ts";
import { scratchHost } from "../hosts.ts";
import { libraryHost } from "../library-host.ts";
import { RoomOver } from "../states.tsx";
import { matterWords, shared, type WordsRef } from "../words.ts";

const libWords = (key: LibraryKey): WordsRef => ({
  file: "lib/words-library.ts",
  key,
  text: (lang) => lb(lang, key),
  later: lb.hi[key] === null,
});

const rail = () => <RoomOver host={() => libraryHost()} />;
const scratch = () => <RoomOver host={scratchHost} />;

const UC_SIDEBAR: Entry[] = [
  {
    id: "UC-2340",
    words: libWords("1 skill, {connectors} connectors"),
    screen: "room/rail",
    render: rail,
  },
  {
    id: "UC-2341",
    words: libWords("{skills} skills, 1 connector"),
    screen: "room/rail",
    render: rail,
  },
  { id: "UC-2342", words: libWords("1 skill, 1 connector"), screen: "room/rail", render: rail },
  {
    id: "UC-2343",
    words: matterWords("Kept like any matter"),
    screen: "room/toolbar",
    height: 200,
    render: scratch,
  },
  { id: "UC-2344", words: shared("Quick questions"), screen: "room/rail", render: scratch },
];

export default UC_SIDEBAR;
