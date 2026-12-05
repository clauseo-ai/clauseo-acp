// U8's copy review entries (Versions), apart from registry.tsx to keep that file under the size limit: each string in
// the room with Versions open over a host scripted for the matter's stream (its versions) and its one conversation's
// stream (its steps), as room/versions/testing.ts scripts them for the tests, then the presses that bring the state.
import {
  batch,
  event,
  header,
  MATTER,
  reset,
  STREAM,
  THREAD,
  TURN,
  upsert,
  uuid,
} from "../testing/stream-script.ts";
import { FakeTransport } from "../transport/fake-transport.ts";
import type {
  CheckpointKind,
  FileChange,
  FolderPlace,
  MatterSummary,
  RestorePreview,
  SkippedFile,
  StepEntry,
  ViewEntry,
  ViewPatchBody,
} from "../transport/protocol.ts";
import type { Entry } from "./entry.ts";
import { detailed, fakeNext } from "../room/fake-next.ts";
import { NO_STAND_INS, type StandIns } from "../room/versions/stand-ins.ts";
import { marking, restoreMarker, type Mark } from "./registry-u8-mark.ts";
import { RoomClicking } from "./states.tsx";
import { threadWords, versionWords, type WordsRef } from "./words.ts";

const THE_MATTER: MatterSummary = {
  matter: MATTER,
  name: "Sharma v. State of Delhi",
  kind: "folder",
};
const MATTER_STREAM = `matter:${MATTER}`;
/** The turn whose change couldn't be kept as a version. */
const UNSAVED_TURN = uuid(2, 4);

const MINUTE = 60_000;
/** A local time, `days` from today. */
const atLocal = (days: number, h: number, m: number) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h, m).getTime();
};
/** Today's versions, `n` minutes apart from forty minutes ago (from just past midnight, so they stay today). */
const today = (n: number) => Math.max(atLocal(0, 0, 1), Date.now() - 40 * MINUTE) + n * MINUTE;

const NOTICE = "Notice to the bank.docx";
const REPLY = "Reply to the bank.docx";
const LEASE = "Lease.docx";
const file = (path: string, may = false): FileChange => ({
  path,
  change: "modified",
  size_bytes: 1200,
  may_include_lawyer_edits: may,
});

const version = (
  n: number,
  kind: CheckpointKind,
  ts: number,
  files: FileChange[] = [],
  turn?: string,
): ViewEntry => ({
  version: {
    order: n,
    checkpoint: `cp${n}`,
    kind,
    ts,
    files,
    ...(turn === undefined ? {} : { thread: THREAD, turn }),
  },
});

const stepEntry = (order: number, over: Partial<StepEntry>): ViewEntry => ({
  step: {
    order,
    turn: TURN,
    stop: "end_turn",
    files: [],
    skipped: [],
    undone: false,
    ts: atLocal(-3, 10, 30),
    ...over,
  },
});

export type Matter = {
  /** The files of the conversation's turn three days ago, kept as version cp2. */
  files?: FileChange[];
  /** What the lawyer changed outside Clauseo today, version cp3. */
  outside?: FileChange[];
  /** The conversation's answer is running. */
  running?: boolean;
  /** A later turn changed a paper, and the change couldn't be kept as a version. */
  unsaved?: boolean;
  /** compare_versions' answer. */
  compare?: FileChange[];
  /** preview_restore's answer: its changes (the notice, modified, by default), and the rest. */
  changes?: FileChange[];
  kept?: string[];
  added?: string[];
  /** The unsaved change was made this many days ago (today by default). */
  unsavedDays?: number;
  /** How many documents the import brought in; null: the header doesn't say. */
  imported?: number | null;
  /** H8's papers, with H11's open_file passed to the room: the sheet can open the file now. */
  openable?: boolean;
  /** preview_restore names these as locked, and the restore is refused with matter.file_locked (U9). */
  locked?: string[];
  /** word_blackline's answer for a Word document compared with now: marked up (by default, whole), with notices or
   * paragraphs of its own, left unanswered, or refused with a code. */
  mark?: Mark;
  /** The lawyer accepted or rejected tracked changes in these files after the next turn: version cp6 (UC). */
  revisions?: FileChange[];
  /** The lawyer replied to or resolved a comment in these files after the next turn: version cp8 (PDF-COMMENTS). */
  comments?: FileChange[];
  /** What that comment version records was done, by the Word file it names (its `word`): PDF-39 to PDF-41. */
  commented?: { path: string; did: "replied" | "resolved" | "reopened" };
  /** The newest version is a restore to the turn's version three days ago, cp7, marked by the host. */
  restored?: boolean;
  /** The restored version leaves the matter's window as the restore lands (UC-428). */
  forgets?: boolean;
  /** preview_restore's removes, when it is asked to undo a restore. */
  removes?: string[];
  /** The conversation's stream records a restore made from Versions while it was open, or the undo of one. */
  recorded?: "restore" | "undo";
  /**  Undoing the turn three days ago keeps these: Clauseo had no earlier copy of them (the
   * step_undone marker's unversioned); the rest of its files go back. */
  unversioned?: SkippedFile[];
  /**  Where list_papers says the folder lives (local by default): its sync service names the
   * cloud-only lines. */
  place?: FolderPlace;
  /** The computer the host says it runs on (the Mac by default). */
  platform?: "mac" | "windows";
  /** The paper changes while the restore dialog is open: the first preview_restore writes nothing, then the matter
   * moves (a new version) and the next writes `changes`. */
  movesWhileOpen?: boolean;
  /** preview_restore's changes when it is asked to undo a restore (`changes` by default). */
  undoChanges?: FileChange[];
  /** restore_version is refused with matter.file_folder_clash, naming this entry in the way. */
  clash?: string;
  /** An undo of a restore deletes what it removes for good, the bin unable to take it (its marker's deleted). */
  forGood?: boolean;
  /** restore_version writes nothing (the newest version answers, with no marker). */
  wroteNothing?: boolean;
};

/** The matter's history: its papers brought in three days ago, a turn of the conversation's that morning, the
 * lawyer's edits outside Clauseo this hour, and the conversation's next turn, now. */
export function versionsHost(m: Matter): FakeTransport {
  const files = m.files ?? [file(NOTICE)];
  const versions = [
    version(1, "import", atLocal(-3, 10, 0)),
    version(2, "after_turn", atLocal(-3, 10, 30), files, TURN),
    version(3, "outside_edits", today(0), m.outside ?? [file(LEASE)]),
    version(4, "after_turn", today(10), [], uuid(3, 4)),
    ...(m.revisions === undefined ? [] : [version(6, "revisions", today(15), m.revisions)]),
    ...(m.comments === undefined ? [] : [version(8, "comments", today(17), m.comments)]),
    ...(m.commented === undefined
      ? []
      : [{ version: { ...version(8, "comments", today(17)).version!, word: m.commented } }]),
    ...(m.restored === true
      ? [version(7, "restore", today(20)), restoreMarker(70, "cp2", "cp7")]
      : []),
  ];
  const steps = [
    stepEntry(9, { files, checkpoint_after: "cp2" }),
    ...(m.unsaved === true
      ? [
          stepEntry(19, {
            turn: UNSAVED_TURN,
            files: [file(REPLY)],
            ts: m.unsavedDays === undefined ? today(20) : atLocal(-m.unsavedDays, 11, 15),
          }),
        ]
      : []),
    ...(m.recorded === undefined
      ? []
      : [restoreMarker(29, "cp2", "cp7", m.recorded === "undo" ? "cp5" : undefined)]),
  ];
  const matterReset: ViewPatchBody = {
    reset: {
      view_window: {
        header: {
          matter_header: {
            order: 0,
            matter: MATTER,
            name: THE_MATTER.name,
            kind: "folder",
            ...(m.imported === null
              ? {}
              : { import: { files: m.imported ?? 3, bytes: 1000, cloud_only: 0 } }),
          },
        },
        entries: versions,
        has_older: false,
      },
    },
  };
  const status = m.running === true ? "running" : "idle";
  const preview: RestorePreview = {
    changes: m.changes ?? [file(NOTICE)],
    added_since: m.added ?? [],
    kept: m.kept ?? [],
    locked: m.locked ?? [],
  };
  const papers = (m.compare ?? []).map((f, i) => ({
    file: `ref-${i}`,
    path: f.path,
    size: f.size_bytes,
    modified: today(0),
  }));
  // the stream's batches in order: the first is its reset
  let seq = 1;
  let previews = 0;
  // the paper changed outside Clauseo: a version of the outside edits, which moves the matter
  const moveMatter = () =>
    queueMicrotask(() => {
      seq += 1;
      transport.deliver(
        event(
          batch(
            seq,
            [upsert(version(8, "outside_edits", Date.now(), [file(NOTICE)]))],
            undefined,
            MATTER_STREAM,
          ),
        ),
      );
    });
  const transport: FakeTransport = new FakeTransport({
    ...(m.platform === undefined ? {} : { platform: m.platform }),
    ...(m.openable === true || m.place !== undefined
      ? {
          next: fakeNext({
            matters: () => [detailed(THE_MATTER)],
            papers,
            parts: ["papers"],
            listing: { place: m.place ?? "local" },
          }),
        }
      : {}),
    query: (query) => {
      if (query === "list_matters") return { matters: [THE_MATTER] };
      if (typeof query !== "object") throw new Error(`not scripted: ${JSON.stringify(query)}`);
      if (query.list_threads !== undefined)
        return {
          threads: [
            { thread: THREAD, matter: MATTER, agent: "claude-acp", status, title: "Draft reply" },
          ],
        };
      if (query.compare_versions !== undefined) return { file_changes: m.compare ?? [] };
      // a restore's added files: asked to undo it, they go; asked to restore the version before it alone, they stay
      if (query.preview_restore !== undefined) {
        previews += 1;
        if (m.movesWhileOpen === true && previews === 1) {
          moveMatter();
          return { restore_preview: { ...preview, changes: [] } };
        }
        return {
          restore_preview:
            query.preview_restore.undoes === undefined
              ? { ...preview, added_since: [...preview.added_since, ...(m.removes ?? [])] }
              : { ...preview, changes: m.undoChanges ?? preview.changes, removes: m.removes ?? [] },
        };
      }
      if (query.word_blackline !== undefined) return marking(m.mark);
      throw new Error(`not scripted: ${JSON.stringify(query)}`);
    },
    dispatch: (envelope) => {
      if (envelope.command.undo_step !== undefined) return undid(transport, m, files);
      const to = envelope.command.restore_version?.checkpoint;
      if (to === undefined) return "done";
      if ((m.locked?.length ?? 0) > 0)
        throw { code: "matter.file_locked", message: "held", retryable: true };
      if (m.clash !== undefined)
        throw {
          code: "matter.file_folder_clash",
          message: "clash",
          retryable: false,
          files: [m.clash],
        };
      // the paper changed in Word as Restore was pressed: the host wrote nothing, so no version and no marker
      if (m.wroteNothing === true) return { version_restored: { checkpoint: "cp4" } };
      // the host writes the restore's version and its marker, then answers
      seq += 1;
      const at = seq;
      const { scope, undoes } = envelope.command.restore_version ?? {};
      const chosen = typeof scope === "object" ? scope.files.paths : [];
      // an undo removes what the restore brought back, puts back what it changed, or leaves the paper
      const gone = undoes !== undefined && chosen.some((p) => m.removes?.includes(p));
      const left = undoes !== undefined && (m.undoChanges ?? preview.changes).length === 0;
      const did = { written: gone || left ? [] : chosen, removed: gone ? chosen : [] };
      const forGood = m.forGood === true ? did.removed : [];
      queueMicrotask(() =>
        transport.deliver(
          event(
            batch(
              at,
              [
                upsert(version(5, "restore", Date.now())),
                upsert(
                  restoreMarker(50, to, "cp5", undefined, scope, { ...did, deleted: forGood }),
                ),
                // a version gone from the matter's window since: the line can't say its time
                ...(m.forgets === true ? [{ remove: { entry_id: `version:${to}` } }] : []),
              ],
              undefined,
              MATTER_STREAM,
            ),
          ),
        ),
      );
      return { version_restored: { checkpoint: "cp5" } };
    },
    subscribe: (stream) =>
      queueMicrotask(() =>
        transport.deliver(
          event(
            stream === MATTER_STREAM
              ? batch(1, [matterReset], undefined, stream)
              : batch(1, [reset(steps, header(status))], undefined, stream),
          ),
        ),
      ),
  });
  return transport;
}

/**  The host's undo of the turn three days ago: its undo version, the step undone, and its marker,
 * which names the files it put back and those `m` says it had no earlier copy of. */
function undid(transport: FakeTransport, m: Matter, files: FileChange[]) {
  const unversioned = m.unversioned ?? [];
  const kept = unversioned.map((f) => f.path);
  const marker: ViewEntry = {
    marker: {
      order: 40,
      event: uuid(40, 9),
      ts: Date.now(),
      kind: {
        step_undone: {
          turn: TURN,
          checkpoint: "cp5",
          restored: files.map((f) => f.path).filter((p) => !kept.includes(p)),
          kept,
          ...(unversioned.length === 0 ? {} : { unversioned }),
        },
      },
    },
  };
  queueMicrotask(() => {
    const undo = version(5, "undo", Date.now(), files, TURN);
    transport.deliver(event(batch(2, [upsert(undo)], undefined, MATTER_STREAM)));
    const step = stepEntry(9, { files, checkpoint_after: "cp2", undone: true });
    transport.deliver(event(batch(2, [upsert(step), upsert(marker)], undefined, STREAM)));
  });
  return { step_undone: { checkpoint: "cp5" } };
}

/** Versions open, from the toolbar's pair. */
const OPEN = ".room-pair button";
/** The version of the conversation's turn three days ago, and the lawyer's edits today. */
const EARLIER = '[data-testid="version"][data-checkpoint="cp2"]';
const TODAY = '[data-testid="version"][data-checkpoint="cp3"]';
const COMPARE = ".ver-compare";
const RESTORE = '[data-testid="version-restore"]';
const UNDO = '[data-testid="version-undo"]';
const CONFIRM = '[data-testid="dialog-confirm"]';

/** Versions open beside the work: a window past the room's 1200 px breakpoint, tall enough for the dialogs. */
const WINDOW = { width: 1280, height: 760 } as const;

/** Versions at the turn's version three days ago, compared with now, over `m`'s host. */
export const compared = (id: string, words: WordsRef, m: Matter): Entry =>
  state(id, words, m, [OPEN, EARLIER, COMPARE]);

export const state = (
  id: string,
  words: WordsRef,
  m: Matter,
  clicks: readonly string[],
): Entry => ({
  id,
  words,
  screen: "room/versions",
  ...WINDOW,
  render: () => (
    <RoomClicking
      host={() => versionsHost(m)}
      clicks={clicks}
      standIns={m.openable === true ? OPENS : NO_STAND_INS}
    />
  ),
});

/** The newest version a restore that brought back one file, and the presses that ask to undo it. */
const UNDO_RESTORE: Matter = { restored: true, removes: ["Reply notes.md"] };
const UNDOING = [OPEN, '[data-testid="version"][data-checkpoint="cp7"]', UNDO] as const;

/** A file added since the version, and one removed since. */
const ADDED: FileChange[] = [{ ...file("Reply notes.md"), change: "added" }];
const REMOVED: FileChange[] = [{ ...file("Old memo.txt"), change: "deleted" }];

/** A document whose words can't be compared yet: a Word document is marked up instead (registry-uc-blackline.tsx). */
const SHEET = [file("Notes for counsel.txt")];
/** A PDF, whose sheet shows both sides and says a PDF shows only whether it changed. */
const PDF_SHEET = [file("Annexure 3.pdf")];
/** H11's open_file, standing in on the review page: it opens nothing. */
const OPENS: StandIns = { openFile: async () => ({ protected_view: false }) };

/** Versions after the lawyer undid the turn three days ago with every file, over `m`'s host. */
export const undoneTurn = (id: string, words: WordsRef, m: Matter): Entry =>
  state(id, words, m, [OPEN, EARLIER, UNDO, CONFIRM]);

/** U8's entries, each id written as it is: an id never moves when an entry is added or taken out. */
export const U8: Entry[] = [
  // the design's foot, in place of "The matter's versions are kept on this computer."
  state("U8-01", versionWords("Version history is kept on this computer."), {}, [OPEN]),
  state(
    "U8-02",
    versionWords("Restore and Undo wait until the answers in this matter are done."),
    { running: true },
    [OPEN, EARLIER],
  ),
  state(
    "U8-03",
    versionWords(
      "Clauseo changed {paper} at {time}, and the change couldn't be kept as a version. {paper} stands as Clauseo left it.",
    ),
    { unsaved: true },
    [OPEN],
  ),
  state("U8-04", versionWords("Not kept as a version."), { unsaved: true }, [OPEN]),
  state("U8-05", versionWords("Undo the restore"), {}, [OPEN, EARLIER, RESTORE, CONFIRM]),
  state("U8-06", versionWords("No changes since then."), { compare: [] }, [OPEN, EARLIER, COMPARE]),
  state("U8-07", versionWords("Changed since {time} on {date}"), { compare: SHEET }, [
    OPEN,
    EARLIER,
    COMPARE,
  ]),
  state("U8-08", versionWords("Changed since {time} today"), { compare: SHEET }, [
    OPEN,
    TODAY,
    COMPARE,
  ]),
  state("U8-09", versionWords("As it was at {time} on {date}"), { compare: PDF_SHEET }, [
    OPEN,
    EARLIER,
    COMPARE,
  ]),
  state("U8-10", versionWords("As it was at {time} today"), { compare: PDF_SHEET }, [
    OPEN,
    TODAY,
    COMPARE,
  ]),
  state(
    "U8-11",
    versionWords("'{papers}' can't be restored and stays as it is."),
    { kept: ["Annexure 3.pdf"] },
    [OPEN, EARLIER, RESTORE],
  ),
  // the undo dialog's rows for a document that may hold the lawyer's own edits
  state(
    "U8-12",
    versionWords("Changed during the answer, though Clauseo didn't say it was changing it."),
    { files: [file(NOTICE, true), file(REPLY)] },
    [OPEN, EARLIER, UNDO],
  ),
  state(
    "U8-13",
    versionWords("1 document may hold your own edits."),
    { files: [file(NOTICE, true), file(REPLY)] },
    [OPEN, EARLIER, UNDO],
  ),
  state(
    "U8-14",
    versionWords("{n} documents may hold your own edits."),
    { files: [file(NOTICE, true), file(REPLY, true)] },
    [OPEN, EARLIER, UNDO],
  ),
  // one row that may hold the lawyer's edits, one changed again since (outside Clauseo, today)
  state(
    "U8-15",
    versionWords("Choose for each document."),
    { files: [file(NOTICE, true), file(REPLY)], outside: [file(REPLY)] },
    [OPEN, EARLIER, UNDO],
  ),
  // a change that couldn't be kept, two days ago: the line says its day
  state(
    "U8-16",
    versionWords(
      "Clauseo changed {paper} at {time} on {day}, and the change couldn't be kept as a version. {paper} stands as Clauseo left it.",
    ),
    { unsaved: true, unsavedDays: 2 },
    [OPEN],
  ),
  state("U8-17", versionWords("Imported 1 document"), { imported: 1 }, [OPEN]),
  state("U8-18", versionWords("Imported the matter's documents"), { imported: null }, [OPEN]),
  state("U8-19", versionWords("A PDF shows only whether it changed."), { compare: PDF_SHEET }, [
    OPEN,
    EARLIER,
    COMPARE,
  ]),
  state("U8-20", versionWords("Open each to read it."), { compare: PDF_SHEET, openable: true }, [
    OPEN,
    EARLIER,
    COMPARE,
  ]),
  state(
    "U8-21",
    versionWords("{papers} can't be restored and stay as they are."),
    { kept: ["Annexure 3.pdf", "Annexure 4.pdf"] },
    [OPEN, EARLIER, RESTORE],
  ),
  state(
    "U8-22",
    versionWords("{papers}, added since, stay."),
    { added: ["Rejoinder.docx", "Synopsis.docx"] },
    [OPEN, EARLIER, RESTORE],
  ),
  // the restore's own row in the panel, once the host has written it: to a version three days ago, and to today's
  state("U8-23", versionWords("Restored to {time} on {date}"), {}, [
    OPEN,
    EARLIER,
    RESTORE,
    CONFIRM,
  ]),
  state("U8-24", versionWords("Restored to {time} today"), {}, [OPEN, TODAY, RESTORE, CONFIRM]),
  // undoing the newest version, a restore: the dialog names the restore, and the files it added, which go
  state("U8-25", versionWords("Undo the restore at {time}?"), UNDO_RESTORE, UNDOING),
  state(
    "U8-26",
    versionWords("'{papers}', added by the restore, will be removed."),
    UNDO_RESTORE,
    UNDOING,
  ),
  state("U8-36", versionWords("You can undo this."), UNDO_RESTORE, UNDOING),
  state(
    "U8-27",
    versionWords("{papers}, added by the restore, will be removed."),
    { restored: true, removes: ["Rejoinder.docx", "Synopsis.docx"] },
    UNDOING,
  ),
  // the conversation open as the restore was made records it, as a quiet line under its last answer
  state(
    "U8-28",
    threadWords("You restored an earlier version of the matter."),
    { recorded: "restore" },
    [],
  ),
  state("U8-29", threadWords("You undid the restore."), { recorded: "undo" }, []),
  // compared with now, a file added since the version, and one removed since: the sheet says which, and the side with
  // no paper says so
  state("U8-30", versionWords("Added since {time} on {date}"), { compare: ADDED }, [
    OPEN,
    EARLIER,
    COMPARE,
  ]),
  state("U8-31", versionWords("Added since {time} today"), { compare: ADDED }, [
    OPEN,
    TODAY,
    COMPARE,
  ]),
  state("U8-32", versionWords("Removed since {time} on {date}"), { compare: REMOVED }, [
    OPEN,
    EARLIER,
    COMPARE,
  ]),
  state("U8-33", versionWords("Removed since {time} today"), { compare: REMOVED }, [
    OPEN,
    TODAY,
    COMPARE,
  ]),
  state("U8-34", versionWords("This document wasn't in the matter then."), { compare: ADDED }, [
    OPEN,
    TODAY,
    COMPARE,
  ]),
  state("U8-35", versionWords("This document isn't in the matter now."), { compare: REMOVED }, [
    OPEN,
    TODAY,
    COMPARE,
  ]),
];
