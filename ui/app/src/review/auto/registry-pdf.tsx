// The PDF preview's strings and its tabs' (room/preview/, words-preview.ts): ids PDF-nn, a prefix of their own, apart
// from the Word preview's DOCX-nn. Each in the real parts (pdf-states.tsx): the view over a sample lease at a pane's
// width or expanded, Find's row, words chosen, the password's ask, each failure, and the pane's head with two documents
// open. Every one is new copy for Rohan; the Hindi is provisional.
import type { Entry } from "../entry.ts";
import {
  PdfFailedState,
  PdfFindState,
  PdfPasswordState,
  PdfState,
  PdfTabsState,
} from "../pdf-states.tsx";
import { versionsHost } from "../registry-u8.tsx";
import { quoteText } from "@clauseo/components/clauseo/quote-text.ts";
import { Pasted } from "../paste-chip-state.tsx";
import { RoomClicking } from "../states.tsx";
import { WordLockDialog } from "@clauseo/components/clauseo/draft-review.tsx";
import { DocxState } from "../docx-states.tsx";
import { previewWords, readerWords, threadWords, versionWords } from "../words.ts";

const SCREEN = "room/preview";
const pane = { width: 1100, height: 760 };
const ENTRIES: Entry[] = (
  [
    ["Page {n} of {count}", () => <PdfState />],
    ["Previous page", () => <PdfState />],
    ["Next page", () => <PdfState />],
    ["Zoom out", () => <PdfState />],
    ["Zoom in", () => <PdfState />],
    ["Fit width", () => <PdfState />],
    ["Find", () => <PdfState />],
    ["Open", () => <PdfState />],
    ["Pages", () => <PdfState expanded />],
    ["Page {n}", () => <PdfState expanded />],
    ["Find in this document", () => <PdfFindState found={3} />],
    ["{n} of {count}", () => <PdfFindState found={3} />],
    ["Previous match", () => <PdfFindState found={3} />],
    ["Next match", () => <PdfFindState found={3} />],
    ["Close find", () => <PdfFindState found={3} />],
    ["No matches", () => <PdfFindState found={0} />],
    ["A scan: its words can't be searched.", () => <PdfFindState found={0} scan />],
    ["Ask about this", () => <PdfState press="select" />],
    ["Copy", () => <PdfState press="select" />],
    ["Opening {name}", () => <PdfState opening />],
    ["This document is locked with a password.", () => <PdfPasswordState again={false} />],
    ["Password", () => <PdfPasswordState again={false} />],
    ["Open it", () => <PdfPasswordState again={false} />],
    ["That password didn't open it. Try again.", () => <PdfPasswordState again />],
    [
      "This PDF is damaged, so Clauseo can't show it. Another program may still open it.",
      () => <PdfFailedState failure="broken" />,
    ],
    ["This document is no longer in the matter's folder.", () => <PdfFailedState failure="gone" />],
    ["The matter's folder didn't answer in time.", () => <PdfFailedState failure="late" />],
    ["Clauseo couldn't show this document.", () => <PdfFailedState failure="unknown" />],
    ["Try again", () => <PdfFailedState failure="late" />],
    ["Close {name}", () => <PdfTabsState />],
    ["Documents and open files", () => <PdfTabsState />],
    ["All open documents", () => <PdfTabsState />],
  ] as const
).map(([key, render], i) => ({
  id: `PDF-${String(i + 1).padStart(2, "0")}`,
  words: previewWords(key),
  screen: SCREEN,
  ...pane,
  render,
}));
// a comment the lawyer replied to from the Word preview, as Versions lists the version it made
ENTRIES.push({
  id: "PDF-34",
  words: versionWords("You replied to or resolved a comment in {file}"),
  screen: "room/versions",
  ...pane,
  render: () => (
    <RoomClicking
      host={() =>
        versionsHost({
          comments: [
            {
              path: "Reply to the bank.docx",
              change: "modified",
              size_bytes: 24_000,
              may_include_lawyer_edits: true,
            },
          ],
        })
      }
      clicks={[".room-pair button"]}
    />
  ),
});
// a comment's version as the host records it, naming the Word file and what was done: replied, resolved, reopened
for (const [id, key, did] of [
  ["PDF-39", "You replied to a comment in {file}", "replied"],
  ["PDF-40", "You resolved a comment in {file}", "resolved"],
  ["PDF-41", "You reopened a comment in {file}", "reopened"],
] as const)
  ENTRIES.push({
    id,
    words: versionWords(key),
    screen: "room/versions",
    ...pane,
    render: () => (
      <RoomClicking
        host={() => versionsHost({ commented: { path: "Reply to the bank.docx", did } })}
        clicks={[".room-pair button"]}
      />
    ),
  });
// words a preview asked about, as their quote's chip in the composer: its page and words, its name read aloud, and its
// remove button focused
const QUOTE =
  quoteText({
    path: "Leases/Lease deed.pdf",
    page: 6,
    words: "The Lessee shall give not less than two months' notice in writing",
  }) ?? "";
ENTRIES.push(
  {
    id: "PDF-35",
    words: threadWords("Page {n} · “{words}”"),
    screen: "room/composer",
    render: () => <Pasted text={QUOTE} />,
  },
  {
    id: "PDF-36",
    words: threadWords("Quote from {name}"),
    screen: "room/composer",
    render: () => <Pasted text={QUOTE} />,
  },
  {
    id: "PDF-37",
    words: threadWords("Remove quote"),
    screen: "room/composer",
    render: () => <Pasted text={QUOTE} focus />,
  },
);
// an answer's two passages in the lease, numbered, the second in hand: its number is the way back to the answer
ENTRIES.push({
  id: "PDF-38",
  words: previewWords("Back to the answer, passage {n}"),
  screen: SCREEN,
  ...pane,
  render: () => <PdfState marked />,
});
// a reply, a resolve or an Undo of one, refused because the Word file changed since it was shown: the bar says so
ENTRIES.push({
  id: "PDF-43",
  words: previewWords(
    "This file changed after it was shown, so nothing was written. It now shows the file as it is.",
  ),
  screen: SCREEN,
  ...pane,
  render: () => (
    <DocxState
      review={{
        refused: {
          sentence:
            "This file changed after it was shown, so nothing was written. It now shows the file as it is.",
        },
      }}
    />
  ),
});
// Word holding the file while the lawyer writes to a comment from the Word preview: the lock's dialog
ENTRIES.push({
  id: "PDF-42",
  words: readerWords("Close '{file}' in Word to write to this comment."),
  screen: "room/preview",
  ...pane,
  render: () => (
    <WordLockDialog
      file="Reply to the bank.docx"
      open
      act="comment"
      onClose={() => {}}
      onTryAgain={() => {}}
    />
  ),
});
export default ENTRIES;
