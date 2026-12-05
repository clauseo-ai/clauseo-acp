// The room's line over the composer for bringing a file or folder from elsewhere on the computer into the open matter
// (room/bring-in/bring-in-line.tsx, words-bring-in.ts): each string in the line as it shows, from a fixed view, at the
// composer's measure. Ids BRING-nn, apart from the UC run's numbers, so a branch adding UC ids beside this one never
// clashes; BRING-30 to BRING-38 are the native confirm's and the picker's (registry-uc-bring-in-confirm.tsx), and
// BRING-39 on the line's again.
import { bi, type BringInKey } from "@clauseo/components/lib/words-bring-in.ts";
import type { Entry } from "../entry.ts";
import type { WordsRef } from "../words.ts";
import { BringInLine } from "../../room/bring-in/bring-in-line.tsx";
import { fixedModel, NONE_LEFT_OUT, type BringInView } from "../../room/bring-in/bring-in.ts";
import { REFUSAL_KEYS } from "../../room/bring-in/bring-in-words.ts";
import type { BringInRefusal } from "../../transport/protocol.ts";

const biWords = (key: BringInKey): WordsRef => ({
  file: "lib/words-bring-in.ts",
  key,
  text: (lang) => bi(lang, key),
  later: bi.hi[key] === null,
});

/** The composer's measure, a line's height or a few. */
const LINE = { width: 720, height: 140 } as const;

const e = (id: string, key: BringInKey, view: BringInView): Entry => ({
  id,
  words: biWords(key),
  screen: "room/bring-in",
  ...LINE,
  render: () => (
    <div className="room-composer-review">
      <BringInLine model={fixedModel(view)} />
    </div>
  ),
});

const refused = (why: BringInRefusal, name: string): BringInView => ({
  kind: "refused",
  refused: [{ name, why }],
});

const REFUSALS: [string, BringInRefusal, string][] = [
  ["BRING-13", "not_found", "Lease.pdf"],
  ["BRING-14", "link", "Lease alias.pdf"],
  ["BRING-15", "hidden", ".ssh"],
  ["BRING-16", "instructions", "AGENTS.md"],
  ["BRING-17", "in_matter", "Notes.docx"],
  ["BRING-18", "matter", "Sharma v. State"],
  ["BRING-19", "protected", "mehra"],
  ["BRING-20", "too_big", "Downloads"],
  ["BRING-21", "empty", "Old drafts"],
  ["BRING-22", "unreadable", "Exhibits"],
];

const UC_BRING_IN: Entry[] = [
  e("BRING-01", "“{name}” is outside this matter. Bring in a copy so Clauseo can read it.", {
    kind: "offer",
    name: "Lease.pdf",
  }),
  e("BRING-02", "This path is outside this matter. Bring in a copy so Clauseo can read it.", {
    kind: "offer",
    name: null,
  }),
  e("BRING-03", "Bring in a copy", { kind: "offer", name: "Lease.pdf" }),
  e(
    "BRING-04",
    "To use a file or folder from your computer, drag it here or paste its full path.",
    {
      kind: "hint",
    },
  ),
  e("BRING-05", "Drop to bring a copy into this matter.", { kind: "drag" }),
  e("BRING-06", "Open a matter first, then drop files on it.", { kind: "no_matter" }),
  e("BRING-07", "Drop up to 20 at a time.", { kind: "too_many", via: "drop" }),
  e("BRING-27", "Attach up to 20 files at a time.", { kind: "too_many", via: "attach" }),
  e("BRING-28", "Clauseo is working in this matter. Bring these in once it's done.", {
    kind: "held",
    free: false,
  }),
  e("BRING-29", "Try again", { kind: "held", free: true }),
  e("BRING-39", "Close the file picker first, then drop your files again.", {
    kind: "picker_open",
  }),
  e("BRING-08", "Checking…", { kind: "checking" }),
  e("BRING-09", "Bringing it in…", { kind: "bringing" }),
  e("BRING-10", "Brought in “{name}”. The original stays where it was.", {
    kind: "done",
    names: ["Lease.pdf"],
    leftOut: NONE_LEFT_OUT,
    refused: [],
  }),
  e("BRING-11", "Brought in {n} items. The originals stay where they were.", {
    kind: "done",
    names: ["Lease.pdf", "Exhibits"],
    leftOut: NONE_LEFT_OUT,
    refused: [],
  }),
  e("BRING-12", "Left out {n} hidden or program files.", {
    kind: "done",
    names: ["Exhibits"],
    leftOut: { ...NONE_LEFT_OUT, hidden: 3 },
    refused: [],
  }),
  ...REFUSALS.map(([id, why, name]) => e(id, REFUSAL_KEYS[why], refused(why, name))),
  e("BRING-23", "Dismiss", refused("hidden", ".ssh")),
  e("BRING-24", "Left out {n} files over Clauseo's size limit.", {
    kind: "done",
    names: ["Exhibits"],
    leftOut: { ...NONE_LEFT_OUT, big: 2 },
    refused: [],
  }),
  e("BRING-25", "Left out {n} items with names Clauseo can't use.", {
    kind: "done",
    names: ["Exhibits"],
    leftOut: { ...NONE_LEFT_OUT, names: 1 },
    refused: [],
  }),
  e("BRING-26", "Brought in {n} of {of}: {names}. Clauseo couldn't copy the rest.", {
    kind: "partial",
    placed: ["Lease.pdf", "Exhibits"],
    of: 3,
    refused: [],
  }),
];
export default UC_BRING_IN;
