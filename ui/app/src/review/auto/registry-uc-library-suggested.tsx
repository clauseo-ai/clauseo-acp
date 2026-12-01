// Skills and connectors' suggested skills (UC-2250 to UC-2252, UC-library-suggested.json): the real room over
// library-host.ts, the place opened from the rail's row for a lawyer with only the built-in skills, then the panel's
// See suggested skills pressed, which brings the list's suggested skills into view: first start's few under the Kind
// of work select, and Show all; pressed, every one and Show fewer. Provisional Hindi.
import { sk, type SkillsKey } from "@clauseo/components/lib/words-skills.ts";
import type { Entry } from "../entry.ts";
import { libraryHost, type LibraryState } from "../library-host.ts";
import { RoomClicking } from "../states.tsx";

const ENTRY = '[data-testid="library-entry"]';
const SEE = '[data-testid="library-see-suggested"]';
const ALL = '[data-testid="suggested-skill-all"]';

/** The place opened from the rail, then `clicks` pressed in order. */
const at =
  (state: LibraryState, ...clicks: string[]) =>
  () => <RoomClicking host={() => libraryHost(state)} clicks={[ENTRY, ...clicks]} />;

/** A lawyer with only the built-in skills; with `two`, two suggested skills added from their cards. */
const own = (two = false): LibraryState => ({
  added: false,
  ...(two ? { suggested: ["bail_application_in", "contract_review"] as const } : {}),
});

const e = (id: string, key: SkillsKey, render: Entry["render"]): Entry => ({
  id,
  words: {
    file: "lib/words-skills.ts",
    key,
    text: (lang) => sk(lang, key),
    later: sk.hi[key] === null,
  },
  screen: "room/library",
  render,
});

const UC_LIBRARY_SUGGESTED: Entry[] = [
  e("UC-2250", "Show all {count} suggested skills", at(own(true), SEE)),
  e("UC-2251", "Show fewer", at(own(), SEE, ALL)),
  e("UC-2252", "See suggested skills", at(own())),
];

export default UC_LIBRARY_SUGGESTED;
