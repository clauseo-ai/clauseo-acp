// U9's copy review entries (Word), apart from registry.tsx to keep that file under the size limit: the change note over a
// turn that changed one Word document, whose Undo Word refuses while the file is open; the Versions restore that the
// lock refuses; the note's and the wall's Open in Word, and the note's and the wall's line when Word opens the file in
// Protected View; and a path too long for Word, from the wall and from the note, with Show in folder beside its error
// line. Two files held open name both (06 and 07). Each state is the real room over a host scripted for it
// (hosts.ts, registry-u8.tsx's versionsHost), then the presses that bring it.
import { NO_STAND_INS } from "../room/versions/stand-ins.ts";
import { agentText, step, userMessage, uuid } from "../testing/stream-script.ts";
import type { PaperSummary, ViewEntry } from "../transport/protocol.ts";
import type { Entry } from "./entry.ts";
import { threadHost } from "./hosts.ts";
import { versionsHost, type Matter } from "./registry-u8.tsx";
import { RoomClicking, RoomFocusing } from "./states.tsx";
import { WordLockDialog } from "@clauseo/components/clauseo/draft-review.tsx";
import { errorWords, readerWords, versionWords } from "./words.ts";

/** A local time, `days` from today. */
const atLocal = (days: number, h: number, m: number) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h, m).getTime();
};
const ASKED = atLocal(0, 16, 31);
const ENDED = atLocal(0, 16, 32);

/** The Word document the turn changed, and the one the wall lists. */
const NOTICE = "Notice to the bank.docx";
/** A second Word document, which a program also holds open (06 and 07). */
const LEASE = "Lease of the office.docx";

const QUESTION: ViewEntry = {
  user_message: {
    ...userMessage(5, 1, "Put the notice's date in the bank letter.").user_message!,
    ts: ASKED,
  },
};
const ANSWER = agentText(6, 1, "The notice's date is now **30 October 2026**.");
/** An answer whose link names a paper the matter's folder no longer holds. */
const GONE_LINK = agentText(6, 1, "The notes are in [Reply notes.md](Reply%20notes.md).");
/** The turn's change note: one Word document changed, kept as checkpoint 9, and not yet undone. */
const changed = (paths: readonly string[] = [NOTICE]): ViewEntry =>
  step(9, {
    ts: ENDED,
    files: paths.map((path) => ({
      path,
      change: "modified",
      size_bytes: 1200,
      may_include_lawyer_edits: false,
    })),
    checkpoint_after: uuid(1, 9),
  });
/** The wall's papers: the Word document, which the wall lists with its file ref, and a long-named PDF and a CSV, which
 * open with the computer's default app. */
const PAPERS: PaperSummary[] = [
  { file: uuid(1, 8), path: NOTICE, size: 1200, modified: ENDED },
  {
    file: uuid(1, 7),
    path: "Statement of claim with annexures A to F, final.pdf",
    size: 1200,
    modified: ENDED,
  },
  { file: uuid(1, 6), path: "Invoices listed.csv", size: 1200, modified: ENDED },
];

/** Versions' restore of a version three days ago, whose preview names the Word document as locked. */
const LOCKED_RESTORE: Matter = { locked: [NOTICE] };
/** The same restore, with two Word documents held open. */
const LOCKED_TWO_RESTORE: Matter = { locked: [NOTICE, LEASE] };

/** Versions open, the version of the turn three days ago, its Restore, and the dialog's confirm (U8's selectors). */
const OPEN = ".room-pair button";
const EARLIER = '[data-testid="version"][data-checkpoint="cp2"]';
const RESTORE = '[data-testid="version-restore"]';
const CONFIRM = '[data-testid="dialog-confirm"]';
const UNDO = '[data-testid="undo"]';
/** The wall's Word tile, and the note's Open in Word. */
const TILE = 'aside.room-pane li.tile button.tile-face[data-testid="open-in-word"]';
const NOTE_OPEN = '[data-testid="files-changed"] [data-testid="open-in-word"]';
const PROTECTED =
  "This file's path is long, so Word opens it in Protected View. Choose Enable Editing to make changes.";
const TOO_LONG = "matter.document_path_too_long";
const TOO_LONG_WORDS =
  "This file's path is too long for Word. Move the matter's folder nearer the top of the drive, or shorten its folder names.";

/** A window past the room's 1200 px breakpoint, so the wall stands beside the thread, tall enough for the lock. */
const WINDOW = { width: 1280, height: 760 } as const;

/** The room over the thread, with the change note's Undo pressed once it shows: Word refuses it, and the lock shows. */
const undoRefused = () => (
  <RoomClicking
    host={() =>
      threadHost({
        entries: [QUESTION, ANSWER, changed()],
        undoRefused: "matter.file_locked",
      })
    }
    clicks={[UNDO]}
  />
);

/** U9's entries, each id written as it is: an id never moves when an entry is added or taken out. The brief's names
 * map to the numbers: 01 the undo's line, 02 the hold's line, 03 Try again, 04 the restore's line, 05 Open in Word, 06
 * the undo's line with two Word documents held, 07 the restore's (the id form is "U9-" and two digits, status.ts), 08
 * the sentence under one file's line, 09 the one under two files' lines, 10 the sentence under the draft's dialog (its
 * words are the reader's), 11 the line under the note when Word opened its file in Protected View (the reader's), 12
 * the same line under the wall's tiles, 13 the wall's error line for a path too long for Word, with Show in folder,
 * 14 the note's. */
export const U9: Entry[] = [
  {
    id: "U9-01",
    words: versionWords("Close '{file}' in Word to undo the change."),
    screen: "room/thread",
    ...WINDOW,
    render: undoRefused,
  },
  {
    id: "U9-08",
    words: versionWords("If it isn't open in Word, close Word and try again."),
    screen: "room/thread",
    ...WINDOW,
    render: undoRefused,
  },
  {
    id: "U9-02",
    words: versionWords("Word holds the file while it is open. Nothing has changed yet."),
    screen: "room/thread",
    ...WINDOW,
    render: undoRefused,
  },
  {
    id: "U9-03",
    words: versionWords("Try again"),
    screen: "room/thread",
    ...WINDOW,
    render: undoRefused,
  },
  {
    id: "U9-04",
    words: versionWords("Close '{file}' in Word to restore it."),
    screen: "room/versions",
    ...WINDOW,
    render: () => (
      <RoomClicking
        host={() => versionsHost(LOCKED_RESTORE)}
        clicks={[OPEN, EARLIER, RESTORE, CONFIRM]}
        standIns={NO_STAND_INS}
      />
    ),
  },
  {
    id: "U9-05",
    words: readerWords("Open in Word"),
    screen: "room/thread",
    ...WINDOW,
    render: () => (
      <RoomFocusing
        host={() => threadHost({ entries: [QUESTION, ANSWER, changed()], papers: PAPERS })}
        focus='aside.room-pane li.tile button.tile-face[data-testid="open-in-word"]'
      />
    ),
  },
  {
    id: "U9-11",
    words: readerWords(PROTECTED),
    screen: "room/thread",
    ...WINDOW,
    render: () => (
      <RoomClicking
        host={() =>
          threadHost({
            entries: [QUESTION, ANSWER, changed()],
            papers: PAPERS,
            protectedView: true,
          })
        }
        clicks={[NOTE_OPEN]}
      />
    ),
  },
  {
    id: "U9-12",
    words: readerWords(PROTECTED),
    screen: "room/thread",
    ...WINDOW,
    render: () => (
      <RoomClicking
        host={() =>
          threadHost({ entries: [QUESTION, ANSWER], papers: PAPERS, protectedView: true })
        }
        clicks={[TILE]}
      />
    ),
  },
  {
    id: "U9-13",
    words: errorWords(TOO_LONG_WORDS),
    screen: "room/thread",
    ...WINDOW,
    render: () => (
      <RoomClicking
        host={() =>
          threadHost({ entries: [QUESTION, ANSWER], papers: PAPERS, openRefused: TOO_LONG })
        }
        clicks={[TILE]}
      />
    ),
  },
  {
    id: "U9-14",
    words: errorWords(TOO_LONG_WORDS),
    screen: "room/thread",
    ...WINDOW,
    render: () => (
      <RoomClicking
        host={() =>
          threadHost({
            entries: [QUESTION, ANSWER, changed()],
            papers: PAPERS,
            openRefused: TOO_LONG,
          })
        }
        clicks={[NOTE_OPEN]}
      />
    ),
  },
  {
    id: "U9-10",
    words: readerWords("If it isn't open in Word, close Word and try again."),
    screen: "room/reader",
    ...WINDOW,
    render: () => (
      <WordLockDialog file={NOTICE} open act="accept" onClose={() => {}} onTryAgain={() => {}} />
    ),
  },
  {
    id: "U9-06",
    words: versionWords("Close {files} in Word to undo the change."),
    screen: "room/thread",
    ...WINDOW,
    render: () => (
      <RoomClicking
        host={() =>
          threadHost({
            entries: [QUESTION, ANSWER, changed([NOTICE, LEASE])],
            undoRefused: "matter.file_locked",
            undoLocked: [NOTICE, LEASE],
          })
        }
        clicks={[UNDO]}
      />
    ),
  },
  {
    id: "U9-07",
    words: versionWords("Close {files} in Word to restore it."),
    screen: "room/versions",
    ...WINDOW,
    render: () => (
      <RoomClicking
        host={() => versionsHost(LOCKED_TWO_RESTORE)}
        clicks={[OPEN, EARLIER, RESTORE, CONFIRM]}
        standIns={NO_STAND_INS}
      />
    ),
  },
  {
    id: "U9-09",
    words: versionWords("If they aren't open in Word, close Word and try again."),
    screen: "room/versions",
    ...WINDOW,
    render: () => (
      <RoomClicking
        host={() => versionsHost(LOCKED_TWO_RESTORE)}
        clicks={[OPEN, EARLIER, RESTORE, CONFIRM]}
        standIns={NO_STAND_INS}
      />
    ),
  },
  // an answer's relative link to a paper the matter's folder no longer holds (D-034), pressed
  {
    id: "U9-15",
    words: errorWords("This document is no longer in the matter's folder."),
    screen: "room/thread",
    ...WINDOW,
    render: () => (
      <RoomClicking
        host={() => threadHost({ entries: [QUESTION, GONE_LINK], papers: PAPERS })}
        clicks={["a[data-clauseo='link'][role='link']"]}
      />
    ),
  },
];
