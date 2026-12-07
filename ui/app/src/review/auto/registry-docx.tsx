// The Word preview's strings (room/preview/word/, words-docx.ts): ids DOCX-nn, a prefix of their own, apart from the
// UC blocks. Each in the real preview over the sample notice (docx-states.tsx): its bar narrow and expanded, Find with
// hits and without, the review bar before and after a decision and while Word holds the file, a comment opened, a
// selection's offer, and each file it can't draw. Every one is new copy for Rohan; the Hindi is provisional.
import type { Entry } from "../entry.ts";
import { DocxState } from "../docx-states.tsx";
import { docxWords } from "../words.ts";
import {
  elsewhere,
  objects,
  repairing,
  smartArt,
  unshown,
} from "@clauseo/components/docx/samples-third.ts";

const OLE = new Uint8Array(1024);
OLE.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const NOT_ZIP = new TextEncoder().encode("%PDF-1.7");
const BROKEN = new Uint8Array([
  0x50, 0x4b, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
]);

const SCREEN = "room/preview";
const narrow = { width: 1100, height: 760 };
const ENTRIES: Entry[] = [
  ["Final", undefined],
  ["Original", undefined],
  ["How the document reads", undefined],
  ["Find", undefined],
  ["Expand", undefined],
  ["Comments", undefined],
  ["Change {n} of {total}", undefined],
  ["Previous change", undefined],
  ["Next change", undefined],
  ["Resolved", undefined],
  ["Conversation", { expanded: true }],
  ["Everyone", { expanded: true }],
  ["Changes by", { expanded: true }],
  ["Zoom out", { expanded: true }],
  ["Zoom in", { expanded: true }],
  ["Fit the width", { expanded: true }],
  ["Find in this document", { press: "find" }],
  ["{n} of {total}", { press: "find" }],
  ["Previous match", { press: "find" }],
  ["Next match", { press: "find" }],
  ["Close Find", { press: "find" }],
  ["Not found", { press: "find-none" }],
  ["Accepted. {n} changes left", { press: "accept" }],
  ["Rejected. {n} changes left", { press: "reject" }],
  ["Accepted. No changes left", { press: "accept" }],
  ["Rejected. No changes left", { press: "reject" }],
  ["Undo", { press: "accept", review: { decided: "accept" } }],
  ["Word has this file open", { review: { held: true } }],
  ["Unknown author", { press: "comment" }],
  ["Ask about this", { press: "select" }],
  ["Copy", { press: "select" }],
  ["Opening {file}", { bytes: new Uint8Array(0) }],
  ["Clauseo couldn't open this file.", { failLoad: true }],
  ["Try again", { failLoad: true }],
  ["This file isn't a Word document Clauseo can read.", { bytes: NOT_ZIP }],
  ["This document is protected with a password. Open it in Word to read it.", { bytes: OLE }],
  ["This document is too large to show here. Open it in Word to read it.", { bytes: NOT_ZIP }],
  [
    "This document is damaged, so Clauseo can't show it. Word may still open it.",
    { bytes: BROKEN },
  ],
  ["Picture", { make: objects }],
  ["Chart", { make: objects }],
  ["SmartArt diagram", { make: smartArt }],
  ["Mark {n}", { marks: [{ n: 1, words: "leave the Premises clean" }] }],
  ["Reply", { comments: "ok" }],
  ["Resolve", { comments: "ok" }],
  ["Reopen", { comments: "ok", press: "reopen" }],
  ["Reply to {name}", { comments: "ok" }],
  ["Clauseo couldn't add your reply. Try again.", { comments: "fail", press: "reply" }],
  ["Clauseo couldn't resolve this comment. Try again.", { comments: "fail", press: "resolve" }],
  ["Clauseo couldn't reopen this comment. Try again.", { comments: "fail", press: "reopen" }],
  ["Word will offer to repair this file when it opens it.", { make: repairing }],
  ["Accept all {n} from {name}", { press: "only" }],
  ["Clauseo couldn't undo that. Try again.", { comments: "fail", press: "undo" }],
  ["Changes not shown here: {n}", { make: unshown }],
  ["Changes and comments by", { expanded: true }],
  [
    "This file changed after it was shown, so nothing was written. The page now shows it as it is.",
    { comments: "changed", press: "resolve", redraw: true },
  ],
  ["Accepted. {n} left from {name}", { expanded: true, press: "only-accept" }],
  ["Rejected. {n} left from {name}", { expanded: true, press: "only-reject" }],
  [
    "Accepted. No changes left from {name}. {n} from others.",
    { expanded: true, press: "only-none", review: { decided: "accept" } },
  ],
  [
    "Rejected. No changes left from {name}. {n} from others.",
    { expanded: true, press: "only-none", review: { decided: "reject" } },
  ],
  ["No changes left from {name}. {n} from others.", { expanded: true, press: "only-none" }],
  ["Show everyone's changes", { expanded: true, press: "only-none" }],
  ["Clauseo couldn't add your reply.", { comments: "refused", press: "reply" }],
  ["Clauseo couldn't resolve this comment.", { comments: "refused", press: "resolve" }],
  ["Clauseo couldn't reopen this comment.", { comments: "refused", press: "reopen" }],
  ["Clauseo couldn't undo that.", { comments: "refused", press: "undo" }],
  ["{file}, expanded", { expanded: true }],
  [
    "This change is tied to changes not shown here. Open the file in Word to decide it.",
    { make: unshown, revisions: "tied", press: "accept" },
  ],
  ["This file changed, so no change is in hand.", { make: unshown }],
  ["Accepted. No changes left here", { make: unshown, press: "accept" }],
  ["Rejected. No changes left here", { make: unshown, press: "reject" }],
  ["Accepted. 1 change left", { expanded: true, press: "only-accept" }],
  ["Rejected. 1 change left", { expanded: true, press: "only-reject" }],
  ["Accept the one from {name}", { expanded: true, press: "only" }],
  ["No changes here", { make: unshown }],
  [
    "This file changed after it was shown, so nothing was written.",
    { comments: "changed", press: "resolve" },
  ],
  [
    "Accepted. No changes left from {name}",
    { expanded: true, make: elsewhere, person: "Asha Rao", press: "only-accept" },
  ],
  [
    "Rejected. No changes left from {name}",
    { expanded: true, make: elsewhere, person: "Asha Rao", press: "only-reject" },
  ],
  [
    "No changes left from {name}",
    { expanded: true, make: elsewhere, person: "Asha Rao", press: "only-none" },
  ],
  [
    "What this page showed isn't what the file holds now, so nothing was written.",
    { comments: "unlike", press: "resolve" },
  ],
  [
    "What this page showed isn't what the file holds now, so nothing was written. The page now shows the file as it is.",
    { comments: "unlike", press: "resolve", redraw: true },
  ],
  [
    "Accepted. No changes left here from {name}",
    {
      expanded: true,
      make: (first?: boolean) => elsewhere(first, "Asha Rao", true),
      person: "Asha Rao",
      press: "only-accept",
    },
  ],
  [
    "Rejected. No changes left here from {name}",
    {
      expanded: true,
      make: (first?: boolean) => elsewhere(first, "Asha Rao", true),
      person: "Asha Rao",
      press: "only-reject",
    },
  ],
  [
    "No changes left here from {name}",
    {
      expanded: true,
      make: (first?: boolean) => elsewhere(first, "Asha Rao", true),
      person: "Asha Rao",
      press: "only-none",
    },
  ],
  [
    "Not sent. The comment this reply was for changed in the file.",
    { expanded: true, comments: "ok", press: "loose" },
  ],
  ["Discard", { expanded: true, comments: "ok", press: "loose" }],
].map(([key, state], i) => ({
  id: `DOCX-${String(i + 1).padStart(2, "0")}`,
  words: docxWords(key as Parameters<typeof docxWords>[0]),
  screen: SCREEN,
  ...narrow,
  render: () => <DocxState {...(state as Parameters<typeof DocxState>[0] | undefined)} />,
}));
export default ENTRIES;
