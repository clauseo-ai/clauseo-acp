// What Versions says in the room, composed from the host's answers and the words of Versions (words-versions.ts):
// the undo and restore dialogs, the lines under the band after an act, and the line that says Restore and Undo wait.
// What the blackline sheet says has a file of its own, blackline-words.ts.
// Pure: the language, the calendar and the paper names come in as arguments.
import type { RestoreAsk } from "@clauseo/components/clauseo/restore-dialog.tsx";
import type { BandNotice } from "@clauseo/components/clauseo/version-band.tsx";
import {
  timeOf,
  whenOf,
  type Calendar,
  type Version,
} from "@clauseo/components/clauseo/versions-model.ts";
import type { Lang, Platform } from "@clauseo/components/lib/display.ts";
import { clock } from "@clauseo/components/lib/words.ts";
import { errorWords, errorWordsOf } from "@clauseo/components/lib/words-errors.ts";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { listOf, vt } from "@clauseo/components/lib/words-versions.ts";
import type {
  FileChange,
  FileChoice,
  FolderPlace,
  SkippedFileReason,
  ThreadId,
  Timestamp,
} from "../../transport/protocol.ts";
import type { OneFile } from "../matter-stream.ts";
import { serviceName } from "../sync-services.ts";
import { clockOf } from "../when.ts";
import { alsoChanged } from "./also-changed.ts";
import {
  changedSince,
  type Ask,
  type Clash,
  type Done,
  type Snapshot,
  type Unsaved,
} from "./state.ts";
import { fileName, namesOf } from "@clauseo/components/lib/words-core.ts";

/** A conversation's name as the rail gives it (conversations.ts's titleOf); one without a title is a new
 * conversation. */
export const conversationOf = (lang: Lang, s: Snapshot, thread: ThreadId): string =>
  s.titles.get(thread) || mt(lang, "New conversation");

/** The versions as the parts show them: one made in a conversation without a title names a new conversation, as
 * conversationOf does. */
export const named = (lang: Lang, history: readonly Version[]): readonly Version[] =>
  history.some((v) => v.who.kind === "clauseo" && v.who.conversation === "")
    ? history.map((v) =>
        v.who.kind === "clauseo" && v.who.conversation === ""
          ? { ...v, who: { ...v.who, conversation: mt(lang, "New conversation") } }
          : v,
      )
    : history;

/** A moment's clock time in English, "4:31 pm", for the words' {time} slots, which put it in the language. */
const at = (s: Snapshot, ts: Timestamp) => clockOf(ts, s.now, s.zone, "en").time;

/** While an answer runs, or after a refusal said one does: the line that says Restore and Undo wait. Never a time:
 * the room doesn't estimate when an answer ends. Never one conversation's name: several may answer at once. */
export function waitingOf(lang: Lang, s: Snapshot): string | null {
  if (s.busy !== null)
    return vt(lang, "Restore and Undo wait until the answers in this matter are done.");
  return s.refused ? errorWords(lang, "matter.turn_running") : null;
}

/** "{when}" of a version by its id, for the dialogs' titles. */
const versionOf = (s: Snapshot, id: string): Version | undefined =>
  s.timeline.history.find((v) => v.id === id);

/** The dialog's words for what the controller asks. */
export function askOf(lang: Lang, cal: Calendar, s: Snapshot, ask: Ask | null): RestoreAsk | null {
  if (ask === null) return null;
  if (ask.stage === "word") return { kind: "word", act: ask.act, files: ask.files.map(fileName) };
  const v = versionOf(s, ask.id);
  if (v === undefined) return null;
  // a refusal that named no file: the dialog stays as it was, says why, and offers Try again
  const failed = ask.failed === null ? null : refusalWords(lang, ask.failed, s.clash);
  if (ask.act === "restore") {
    const { changes, added_since, kept } = ask.preview;
    // undoing a restore: the files it added go (an older host's answer names none)
    const removes = ask.undoes === null ? [] : (ask.preview.removes ?? []);
    const name = namesOf([...changes.map((c) => c.path), ...added_since, ...kept, ...removes]);
    const changed = changes.map((c) => name(c.path));
    const papers = listOf(lang, changed);
    // one name stands in the line's own quotes; several are each quoted, and "and" joins them outside the quotes
    const quoted = (paths: readonly string[]) =>
      listOf(
        lang,
        paths.map((p) => `'${name(p)}'`),
      );
    const removed =
      removes.length === 0
        ? null
        : removes.length === 1
          ? vt(lang, "'{papers}', added by the restore, will be removed.", {
              papers: name(removes[0] ?? ""),
            })
          : vt(lang, "{papers}, added by the restore, will be removed.", {
              papers: quoted(removes),
            });
    const stays = [
      changed.length === 0 ? null : removed,
      added_since.length === 0
        ? null
        : added_since.length === 1
          ? vt(lang, "'{papers}', added since, stays.", { papers: name(added_since[0] ?? "") })
          : vt(lang, "{papers}, added since, stay.", { papers: quoted(added_since) }),
      kept.length === 0
        ? null
        : kept.length === 1
          ? vt(lang, "'{papers}' can't be restored and stays as it is.", {
              papers: name(kept[0] ?? ""),
            })
          : vt(lang, "{papers} can't be restored and stay as they are.", {
              papers: quoted(kept),
            }),
    ].filter((x) => x !== null);
    // a file renamed since comes back at its old name, and the renamed one stays beside it
    const renamed = s.compare?.changes?.find(
      (c) =>
        typeof c.change === "object" && "renamed" in c.change && c.change.renamed.from === ask.file,
    );
    const current = renamed === undefined ? null : fileName(renamed.path);
    if (ask.file !== null && ask.undoes === null)
      return {
        ...fileAskOf(lang, cal, v, name(ask.file), changes[0]?.change, kept.length > 0, current),
        stays: stays.length === 0 ? null : stays.join(" "),
        failed,
      };
    // undoing a restore names the restore it takes back, by when it was made
    const undone = ask.undoes === null ? undefined : versionOf(s, ask.undoes);
    return {
      kind: "confirm",
      act: "restore",
      title:
        undone !== undefined
          ? vt(lang, "Undo the restore at {time}?", { time: whenOf(lang, cal, undone) })
          : v.day === cal.today
            ? vt(lang, "Restore the matter to how it was at {time} today?", {
                time: timeOf(lang, v),
              })
            : vt(lang, "Restore the matter to how it was at {time} on {date}?", {
                time: timeOf(lang, v),
                date: cal.words(lang, v.day, "date"),
              }),
      body:
        changed.length === 0
          ? removed === null
            ? vt(lang, "Nothing will change. The matter already stands as it did then.")
            : // the removals alone: the dialog still says the act can be undone
              `${removed} ${vt(lang, "You can undo this.")}`
          : changed.length === 1
            ? vt(lang, "1 document will change: {papers}. You can undo this.", { papers })
            : vt(lang, "{n} documents will change: {papers}. You can undo this.", {
                n: changed.length,
                papers,
              }),
      stays: stays.length === 0 ? null : stays.join(" "),
      edited: [],
      editedHead: null,
      failed,
      ...(undone === undefined ? {} : { confirm: vt(lang, "Undo the restore") }),
    };
  }
  const since = new Map<string, Version | undefined>();
  for (const [path, by] of changedSince(s.timeline, ask.id)) since.set(path, versionOf(s, by));
  return undoAskOf(lang, cal, {
    v,
    files: s.timeline.meta.get(ask.id)?.step?.files ?? [],
    choices: ask.choices,
    since,
    edited: ask.edited ?? new Set<string>(),
    failed,
  });
}

/** The restore dialog's words for putting one file back as it was at a version (Versions' per-file Restore): a copy
 * there now is replaced and stays in Versions; a file gone comes back, beside the renamed copy (current) that stays.
 * change: what the preview says writing it does (modified: replaced, added: back), undefined when it writes nothing;
 * kept: the file can't be restored. */
function fileAskOf(
  lang: Lang,
  cal: Calendar,
  v: Version,
  paper: string,
  change: FileChange["change"] | undefined,
  kept: boolean,
  current: string | null,
): RestoreAsk & { kind: "confirm" } {
  return {
    kind: "confirm",
    act: "restore",
    title:
      v.day === cal.today
        ? vt(lang, "Restore '{paper}' to how it was at {time} today?", {
            paper,
            time: timeOf(lang, v),
          })
        : vt(lang, "Restore '{paper}' to how it was at {time} on {date}?", {
            paper,
            time: timeOf(lang, v),
            date: cal.words(lang, v.day, "date"),
          }),
    body:
      change === "modified"
        ? vt(
            lang,
            "This replaces '{paper}' as it is now. The copy you have now stays in Versions, so you can undo this.",
            { paper },
          )
        : change !== undefined && current !== null
          ? vt(
              lang,
              "'{paper}' comes back as it was then, next to '{current}', which stays as it is. You can undo this.",
              { paper, current },
            )
          : change !== undefined
            ? vt(lang, "'{paper}' comes back as it was then. You can undo this.", { paper })
            : kept
              ? vt(lang, "Nothing will change.")
              : vt(lang, "Nothing will change. '{paper}' is already the same as it was then.", {
                  paper,
                }),
    stays: null,
    edited: [],
    editedHead: null,
    failed: null,
  };
}

/** What an undo dialog asks about one turn's step: Versions' (askOf), and the thread's Undo for a step with a file
 * that may hold the lawyer's own edits (thread-undo.tsx), so both say the same. */
export type StepUndo = {
  /** The version the step made: when, and who made it. */
  v: Pick<Version, "day" | "at" | "who">;
  files: readonly FileChange[];
  choices: ReadonlyMap<string, FileChoice>;
  /** Each file a newer version changed again, with that version where the timeline holds it. */
  since: ReadonlyMap<string, Version | undefined>;
  /** The files the host says the folder's copy differs from the version's now (PreviewUndo). */
  edited: ReadonlySet<string>;
  /** Why the act just failed, in words, when no file can be named. */
  failed: string | null;
};

/** The undo dialog's words for a step. */
export function undoAskOf(lang: Lang, cal: Calendar, u: StepUndo): RestoreAsk {
  const { v, files, choices, since, edited, failed } = u;
  const name = namesOf(files.map((f) => f.path));
  const back = files.filter((f) => choices.get(f.path) === "undo").map((f) => name(f.path));
  // edited: the host says the folder's copy differs from the version's now, though no newer version shows it
  const later = (path: string) => since.has(path) || edited.has(path);
  // the rows: each file kept by default, a file changed again since saying by whom and when (or since when, where only
  // the host saw it), one another conversation also changed saying so, one that may hold the lawyer's own edits too
  const rows = files.filter((f) => f.may_include_lawyer_edits || alsoChanged(f) || later(f.path));
  const sinceOnly = rows.every((f) => later(f.path));
  const mayOnly = rows.every((f) => !later(f.path) && !alsoChanged(f));
  const n = rows.length;
  const papers = listOf(lang, back);
  return {
    kind: "confirm",
    act: "undo",
    title:
      v.who.kind === "outside"
        ? vt(lang, "Undo the change you made outside Clauseo at {time}?", {
            time: whenOf(lang, cal, v),
          })
        : vt(lang, "Undo the change Clauseo made at {time}?", { time: whenOf(lang, cal, v) }),
    body:
      back.length === 0
        ? vt(lang, "Nothing goes back. Every document it changed is kept as it is now.")
        : back.length === 1
          ? vt(
              lang,
              "1 document goes back to how it was just before it: {papers}. The undo is kept as a version of its own.",
              { papers },
            )
          : vt(
              lang,
              "{n} documents go back to how they were just before it: {papers}. The undo is kept as a version of its own.",
              { n: back.length, papers },
            ),
    stays: null,
    editedHead:
      n === 0
        ? null
        : sinceOnly
          ? n === 1
            ? vt(lang, "1 document changed again after it.")
            : vt(lang, "{n} documents changed again after it.", { n })
          : mayOnly
            ? n === 1
              ? vt(lang, "1 document may hold your own edits.")
              : vt(lang, "{n} documents may hold your own edits.", { n })
            : vt(lang, "Choose for each document."),
    edited: rows.map((f) => {
      const newer = since.get(f.path);
      return {
        id: f.path,
        title: name(f.path),
        at:
          newer === undefined
            ? edited.has(f.path)
              ? v.day === cal.today
                ? vt(lang, "Changed since {time} today", { time: timeOf(lang, v) })
                : vt(lang, "Changed since {time} on {date}", {
                    time: timeOf(lang, v),
                    date: cal.words(lang, v.day, "date"),
                  })
              : alsoChanged(f)
                ? vt(
                    lang,
                    "Another conversation also changed this document; undoing takes its change away too.",
                  )
                : vt(
                    lang,
                    "Changed during the answer, though Clauseo didn't say it was changing it.",
                  )
            : newer.who.kind === "clauseo"
              ? vt(lang, "Changed by Clauseo at {time}", { time: timeOf(lang, newer) })
              : vt(lang, "Changed by you, outside Clauseo, at {time}", {
                  time: timeOf(lang, newer),
                }),
        choice: choices.get(f.path) ?? "keep",
      };
    }),
    failed,
  };
}

/** What undoing a one-file restore did to that paper, as the undo's marker lists (mark): put it back, removed it (it
 * wasn't in the matter before the restore), or nothing (no marker, or one that lists neither: the host left it). A
 * removed paper names the computer's bin (its platform) only when the marker says it went there; one deleted for good,
 * the bin unable to take it, is removed with a copy in Versions. */
function undidFileLine(lang: Lang, paper: string, mark: OneFile | undefined, platform: Platform) {
  if (mark?.removed === true) {
    if (mark.forGood)
      return vt(
        lang,
        "Undid the restore. '{paper}' wasn't in this matter before it, so Clauseo removed it. A copy stays in Versions.",
        { paper },
      );
    return platform === "windows"
      ? vt(
          lang,
          "Undid the restore. '{paper}' wasn't in this matter before it, so Clauseo moved it to the Recycle Bin.",
          { paper },
        )
      : vt(
          lang,
          "Undid the restore. '{paper}' wasn't in this matter before it, so Clauseo moved it to the Trash.",
          { paper },
        );
  }
  if (mark?.wrote === true)
    return vt(lang, "Undid the restore. '{paper}' is back as it was before.", { paper });
  return vt(
    lang,
    "Nothing was undone: Clauseo couldn't safely put '{paper}' back, so it left it as it is.",
    { paper },
  );
}

/** The version a one-document line's act answered with, whose marker says what it did. */
const answeredOf = (done: Done): string | undefined => {
  if (done.kind === "restoredFile")
    return done.outcome.kind === "wrote" ? done.outcome.checkpoint : undefined;
  return done.kind === "undidRestore" && done.file !== null ? done.checkpoint : undefined;
};

/** A one-document line's marker: only one about the line's file; any other is no marker. */
function markOf(s: Snapshot, done: Done, file: string): OneFile | undefined {
  const id = answeredOf(done);
  const mark = id === undefined ? undefined : s.oneFile.get(id);
  return mark?.file === file ? mark : undefined;
}

/** Whether a one-document line waits for the matter's stream: the host answers before the update
 * with the version and its marker lands (a frame later), so until then it has neither. A restore
 * that wrote nothing answers with a version already in the timeline, and says so at once. */
export function awaitsRecord(s: Snapshot, done: Done): boolean {
  const id = answeredOf(done);
  return id !== undefined && !s.oneFile.has(id) && !s.timeline.meta.has(id);
}

/** The line under the band for what the room last did; without its Undo, which the band adds. platform: the
 * computer's, whose bin a removed paper went to. */
export function doneLine(
  lang: Lang,
  cal: Calendar,
  s: Snapshot,
  done: Done,
  platform: Platform = "mac",
): string {
  switch (done.kind) {
    case "restored": {
      const to = versionOf(s, done.to);
      const time = to === undefined ? "" : timeOf(lang, to);
      if (to === undefined || to.day === cal.today)
        return done.n === 1
          ? vt(lang, "Restored to {time} today. 1 document changed.", { time })
          : vt(lang, "Restored to {time} today. {n} documents changed.", { time, n: done.n });
      const date = cal.words(lang, to.day, "date");
      return done.n === 1
        ? vt(lang, "Restored to {time} on {date}. 1 document changed.", { time, date })
        : vt(lang, "Restored to {time} on {date}. {n} documents changed.", {
            time,
            date,
            n: done.n,
          });
    }
    case "restoredFile": {
      const to = versionOf(s, done.to);
      const time = to === undefined ? "" : timeOf(lang, to);
      const paper = fileName(done.file);
      // what the restore did, as its marker says: no marker, or one that didn't write it, wrote nothing
      const mark = markOf(s, done, done.file);
      if (mark?.wrote !== true)
        return vt(
          lang,
          "Nothing was restored: Clauseo couldn't safely bring back that version of '{paper}', so it left it as it is.",
          { paper },
        );
      if (done.moved === true)
        return vt(
          lang,
          "'{paper}' had changed since you opened this, so Clauseo restored it as it was then. Your newer version is kept in Versions.",
          { paper },
        );
      // a version no longer in the timeline: no time to say
      if (to === undefined) return vt(lang, "Restored '{paper}'.", { paper });
      return to.day === cal.today
        ? vt(lang, "Restored {paper} to how it was at {time} today.", { paper, time })
        : vt(lang, "Restored {paper} to how it was at {time} on {date}.", {
            paper,
            time,
            date: cal.words(lang, to.day, "date"),
          });
    }
    case "undidRestore": {
      if (done.file !== null) {
        // what the undo did, as its marker says: never what the dialog's preview expected
        return undidFileLine(lang, fileName(done.file), markOf(s, done, done.file), platform);
      }
      // the files the undo kept, changed after the restore: the matter doesn't stand as it did
      const kept = (done.kept ?? []).map(fileName);
      const [paper] = kept;
      if (paper !== undefined && kept.length === 1)
        return vt(lang, "Undid the restore. {paper} changed after it, so it stays as it is.", {
          paper,
        });
      if (kept.length > 1)
        return vt(lang, "Undid the restore. {papers} changed after it, so they stay as they are.", {
          papers: listOf(lang, kept),
        });
      return vt(lang, "Undid the restore. The matter stands as it did at {time}.", {
        time: timeOfTs(lang, s, done.at),
      });
    }
    case "undidChange":
      return vt(
        lang,
        "Undid the change at {time}. {papers} went back, and the undo is a version of its own.",
        { time: timeOfTs(lang, s, done.of), papers: listOf(lang, done.papers.map(fileName)) },
      );
  }
}

/**  The lines under the band for what the room last did: doneLine's, then, after an undo, one for
 * each file it kept because Clauseo had no earlier copy (cantUndoWords). An undo that put none
 * back says only those: it has no paper to name as gone back. */
export function doneLines(
  lang: Lang,
  cal: Calendar,
  s: Snapshot,
  done: Done,
  place: FolderPlace | undefined,
  platform: Platform,
): { text: string; kept: boolean }[] {
  // a one-document line says nothing until the stream brings what the act did
  if (awaitsRecord(s, done)) return [];
  const kept = done.kind === "undidChange" ? (done.kept ?? []) : [];
  const own =
    done.kind === "undidChange" && done.papers.length === 0 && kept.length > 0
      ? []
      : [{ text: doneLine(lang, cal, s, done, platform), kept: false }];
  return [
    ...own,
    ...kept.map((f) => ({ text: cantUndoWords(lang, f.path, f.reason, place), kept: true })),
  ];
}

/**  Why an undo left a file as it is: Clauseo had no earlier copy of it. A file that was only in
 * the cloud, or in a folder Clauseo couldn't read when the folder syncs with a cloud service, says
 * where its earlier copy may be, by the folder's sync service where the room knows one
 * (sync-services.ts); any other (over the size cap, a folder not synced, a reason not known) says
 * only that Clauseo kept no copy. */
export function cantUndoWords(
  lang: Lang,
  path: string,
  reason: SkippedFileReason,
  place: FolderPlace | undefined,
): string {
  const file = fileName(path);
  const synced = typeof place === "object" && "synced" in place;
  if (reason !== "cloud_only" && !(reason === "unread_folder" && synced))
    return vt(
      lang,
      "Clauseo can't undo the change to {file}. It didn't keep a copy of it before, so there's no earlier copy to bring back.",
      { file },
    );
  const service = serviceName(place);
  return service === null
    ? vt(
        lang,
        "Clauseo can't undo the change to {file}. It was only online before, so there's no earlier copy here. Your cloud service's version history may have the earlier one.",
        { file },
      )
    : vt(
        lang,
        "Clauseo can't undo the change to {file}. It was only in {service} before, so there's no earlier copy here. {service} may still have an earlier version.",
        { file, service },
      );
}

/** A moment's clock time in the language: "4:31 pm", or "शाम 4:31". */
const timeOfTs = (lang: Lang, s: Snapshot, ts: Timestamp) => clock(lang, at(s, ts));

/** A refusal's words, by its code: never the host's message. A file/folder clash that names the entry in the way says
 * which folder or file to rename. */
export function refusalWords(lang: Lang, code: string, clash: Clash | null): string {
  if (code !== "matter.file_folder_clash" || clash === null) return errorWords(lang, code);
  const name = fileName(clash.at);
  return clash.folder
    ? vt(
        lang,
        "Clauseo can't restore this document: there's now a folder called '{name}' where it was. Nothing has changed. Rename or move that folder, then try again.",
        { name },
      )
    : vt(
        lang,
        "Clauseo can't restore this document: '{name}', the folder it was in, is now a file. Nothing has changed. Rename or move that file, then try again.",
        { name },
      );
}

/** The line for a failed act, by its code (refusalWords), and matter.file_refused's and matter.file_write_failed's by
 * the files, refusal and write failure it names (`of`). */
export const failedLine = (
  lang: Lang,
  code: string,
  clash: Clash | null = null,
  of?: Snapshot["failedOf"],
): BandNotice => ({
  tone: "failed",
  text:
    code === "matter.file_folder_clash"
      ? refusalWords(lang, code, clash)
      : errorWordsOf(lang, { ...of, code }),
});

/** The not-saved line: which paper Clauseo changed and when, that the change couldn't be kept as a version, and that
 * the paper stands as Clauseo left it. A change on another day says its day. */
export function unsavedLine(lang: Lang, s: Snapshot, u: Unsaved): string {
  const { time, day } = clockOf(u.ts, s.now, s.zone, lang);
  const paper = fileName(u.paper);
  return day === ""
    ? vt(
        lang,
        "Clauseo changed {paper} at {time}, and the change couldn't be kept as a version. {paper} stands as Clauseo left it.",
        { paper, time: clock(lang, time) },
      )
    : vt(
        lang,
        "Clauseo changed {paper} at {time} on {day}, and the change couldn't be kept as a version. {paper} stands as Clauseo left it.",
        { paper, time: clock(lang, time), day },
      );
}

/** The not-saved row's time, from its step (H17), in English for the panel's clock, and its day when not today (in
 * the language). */
export const unsavedAt = (lang: Lang, s: Snapshot, u: Unsaved): { at: string; day: string } => ({
  at: at(s, u.ts),
  day: clockOf(u.ts, s.now, s.zone, lang).day,
});
