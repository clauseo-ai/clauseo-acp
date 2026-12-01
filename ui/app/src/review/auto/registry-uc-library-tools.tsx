// Skills and connectors' suggested tools (UC-2280, UC-2281, UC-library-tools.json): the real room over
// library-host.ts with Settings › Tools' suggested tools, the place opened from the rail's row on Connectors. Its few
// show with Show all; pressed, every one, the key tool and the programs saying Add in Settings. Lex added shows Added.
import { sg, type SuggestedToolsKey } from "@clauseo/components/lib/words-suggested-tools.ts";
import type { Entry } from "../entry.ts";
import { libraryHost, type LibraryState } from "../library-host.ts";
import { RoomClicking } from "../states.tsx";

const ENTRY = '[data-testid="library-entry"]';
const CONN = '[role="tab"]:nth-of-type(2)';
const ALL = '[data-testid="suggested-tools-all"]';

/** The place opened from the rail on Connectors, then `clicks` pressed in order. */
const at =
  (state: LibraryState, ...clicks: string[]) =>
  () => <RoomClicking host={() => libraryHost(state)} clicks={[ENTRY, CONN, ...clicks]} />;

const e = (id: string, key: SuggestedToolsKey, render: Entry["render"]): Entry => ({
  id,
  words: {
    file: "lib/words-suggested-tools.ts",
    key,
    text: (lang) => sg(lang, key),
    later: sg.hi[key] === null,
  },
  screen: "room/library",
  render,
});

const UC_LIBRARY_TOOLS: Entry[] = [
  e("UC-2280", "Add in Settings", at({ added: false, tools: "none" }, ALL)),
  e("UC-2281", "Show all {count} suggested tools", at({ added: false, tools: "one" })),
];

export default UC_LIBRARY_TOOLS;
