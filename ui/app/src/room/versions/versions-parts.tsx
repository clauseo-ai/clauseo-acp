// Versions in the room, from its own chunk: the timeline in the rail's place (VersionsRail), and the band over the
// work with the restore dialog (VersionsCentre). Both read one VersionsController (controller.ts) and compose the parts
// of ui/components: VersionPanel, VersionWhere, VersionBand, CompareBar, PdfSheet and RestoreDialog; a Word document
// compared with now is marked up by the host's Word tool (blackline-sheet.tsx).
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { RestoreDialog } from "@clauseo/components/clauseo/restore-dialog.tsx";
import { keyIsMine, useRoom } from "@clauseo/components/clauseo/room-scope.ts";
import {
  CompareBar,
  VersionBand,
  WaitingButton,
  type BandNotice,
} from "@clauseo/components/clauseo/version-band.tsx";
import { Desk, PdfSheet } from "@clauseo/components/clauseo/version-page.tsx";
import { VersionPanel } from "@clauseo/components/clauseo/version-panel.tsx";
import { VersionWhere } from "@clauseo/components/clauseo/version-where.tsx";
import {
  asItStood,
  didOf,
  whoOf,
  type Calendar,
  type Version,
} from "@clauseo/components/clauseo/versions-model.ts";
import { IconHistory, IconUndo } from "@clauseo/components/icons/icons.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import type { Lang, Platform } from "@clauseo/components/lib/display.ts";
import { useVersionWords, vt } from "@clauseo/components/lib/words-versions.ts";
import type { FileChange, FileRefId, FolderPlace } from "../../transport/protocol.ts";
import { locatable, useLocateFolder } from "../act-refusals.ts";
import { LocateButton } from "../locate-button.tsx";
import { PAPER_GONE, refusalOf } from "../open.ts";
import { markable, markAskOf, type Blacklines } from "./blackline.ts";
import { MarkedDesk } from "./blackline-sheet.tsx";
import type { VersionsController } from "./controller.ts";
import { restorable, restoreOf, writesNothing, type Snapshot } from "./state.ts";
import type { StandIns } from "./stand-ins.ts";
import { calendarOf, fileName, undoable } from "./timeline.ts";
import {
  askOf,
  conversationOf,
  doneLines,
  failedLine,
  named,
  unsavedAt,
  unsavedLine,
  waitingOf,
} from "./words.ts";

/** A file's handle in the matter's papers (H8), for H11's open_file; null when the room has none for it. */
export type FileRefOf = (path: string) => FileRefId | null;
/** A file's handle from a fresh list of the matter's papers: null when the folder no longer holds it. */
export type FreshRefOf = (path: string) => Promise<FileRefId | null>;

function useVersions(
  c: VersionsController,
  lang: Lang,
): { s: Snapshot; cal: Calendar; history: readonly Version[] } {
  const s = useSyncExternalStore(c.subscribe, c.snapshot, c.snapshot);
  const cal = useMemo(() => calendarOf(s.now, s.zone), [s.now, s.zone]);
  const history = useMemo(() => named(lang, s.timeline.history), [lang, s.timeline.history]);
  return { s, cal, history };
}

/** A stand-in's act: what the band said clears as it's tried again, and a refusal says its code
 * there, as a restore's does; the lawyer declining the computer's own confirm says nothing
 * (open.ts's refusalOf). */
const tried = (c: VersionsController, name: string, run: Promise<unknown>) => {
  c.refuse(null);
  void refusalOf(name, run).then((code) => code !== null && c.refuse(code));
};

/** The timeline, where the rail stands while Versions is open. */
export function VersionsRail({
  controller: c,
  platform,
  standIns,
  onClose,
  onPicked,
  focusOnOpen,
}: {
  controller: VersionsController;
  platform: Platform;
  standIns: StandIns;
  onClose: () => void;
  /** After a pick: on a mid window, the panel goes away. */
  onPicked: () => void;
  /** Brought back over the work on a mid window: the panel takes the focus as it opens. */
  focusOnOpen: boolean;
}) {
  const w = useVersionWords();
  const { s, cal, history } = useVersions(c, w.lang);
  const { meta } = s.timeline;
  const look = s.look;
  const at = look.kind === "back" ? history.findIndex((v) => v.id === look.id) : history.length - 1;
  const [whereOpen, setWhereOpen] = useState(false);
  const [where, setWhere] = useState<{ folder?: string; size?: string }>({});
  const { reveal, versionsFolder, diskUse } = standIns;
  useEffect(() => {
    let live = true;
    // H12's folder and size, where a host gives them
    void Promise.all([versionsFolder?.(c.matter), diskUse?.(c.matter)]).then(
      ([folder, size]) => {
        if (live)
          setWhere({
            ...(folder === undefined ? {} : { folder }),
            ...(size === undefined ? {} : { size }),
          });
      },
      (error: unknown) => console.warn(`the versions' folder or size: ${JSON.stringify(error)}`),
    );
    return () => {
      live = false;
    };
  }, [c, versionsFolder, diskUse]);
  const u = s.unsaved;
  return (
    <VersionPanel
      history={history}
      calendar={cal}
      name={fileName}
      at={at < 0 ? history.length - 1 : at}
      onPick={(i) => {
        c.look(history[i]?.id ?? null);
        onPicked();
      }}
      onClose={onClose}
      unsaved={
        u === null
          ? null
          : {
              ...unsavedAt(w.lang, s, u),
              who: vt(w.lang, "Clauseo, in {conversation}", {
                conversation: conversationOf(w.lang, s, u.thread),
              }),
              why: vt(w.lang, "Not kept as a version."),
            }
      }
      where={
        <VersionWhere
          platform={platform}
          open={whereOpen}
          onOpenChange={setWhereOpen}
          {...where}
          {...(reveal === undefined
            ? {}
            : { onShow: () => tried(c, "reveal", reveal("app_data")) })}
        />
      }
      testIds={{ panel: "versions", entry: "version" }}
      focusOnOpen={focusOnOpen}
      kindOf={(v) => meta.get(v.id)?.kind ?? "unknown"}
    />
  );
}

/** Whether a version's change can be taken back from the band: a turn's, with undo_step, or a restore the matter's
 * stream has a marker for (it says what the restore put back), by restoring the version before it through the restore
 * dialog. */
const takesBack = (s: Snapshot, v: Version): boolean => {
  const m = s.timeline.meta.get(v.id);
  return undoable(m) || (m?.kind === "restore" && s.restores.has(v.id));
};

/** The band over the work, the comparison under it, and the restore dialog. */
export function VersionsCentre({
  controller: c,
  blacklines,
  standIns,
  fileRef,
  freshRef,
  onLeave,
  onPanel,
  onAway,
  place,
  platform = "mac",
}: {
  controller: VersionsController;
  /** The Word documents' marked-up changes, kept while Versions is open. */
  blacklines: Blacklines;
  standIns: StandIns;
  fileRef: FileRefOf;
  freshRef: FreshRefOf;
  /** Closes Versions: Cancel in a dialog the toolbar's Undo opened along with Versions. */
  onLeave: () => void;
  /** With the panel put away on a mid window: brings it back, from the band's Versions. */
  onPanel: (() => void) | null;
  /** With the panel over the band on a mid window: puts it away, Escape's first step from inside it. */
  onAway: (() => void) | null;
  /**  Where the matter's folder lives, as list_papers says: its sync service names where a file
   * that was only in the cloud has an earlier copy, after an undo. Undefined until the papers are
   * listed. */
  place?: FolderPlace | undefined;
  /** The computer's: an undo that removed a paper names its bin. */
  platform?: Platform;
}) {
  const w = useVersionWords();
  const { lang } = w;
  const room = useRoom();
  const locate = useLocateFolder();
  const { s, cal, history } = useVersions(c, lang);
  const look = s.look;
  // looking back at a version, or at now with the newest picked: a turn's change whose Undo the band offers
  const picked = look.id === undefined ? undefined : history.find((v) => v.id === look.id);
  const atNewest = look.kind === "now" && picked !== undefined && takesBack(s, picked);
  const shown = look.kind === "back" || atNewest ? picked : undefined;
  const waiting = waitingOf(lang, s);
  // the line that says Restore and Undo wait, which every waiting act points to
  const waitId = useId();
  const desk = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const lead = useRef<HTMLButtonElement>(null);
  const away = onPanel !== null;
  // the panel put away took the focus with it: the band's Versions, which brings it back, takes it
  useEffect(() => {
    const at = document.activeElement;
    if (away && (at === null || at === document.body)) lead.current?.focus();
  }, [away]);

  // a restore done with the focus lost with its dialog: the done line's Undo, the next thing to do, takes it
  const undoable = s.done === null ? null : restoreOf(s, s.done);
  useEffect(() => {
    const at = document.activeElement;
    if (s.ask !== null || undoable === null || (at !== null && at !== document.body)) return;
    const undo = [...document.querySelectorAll<HTMLElement>(".ver-restored-undo")];
    undo.find((el) => keyIsMine(room, el))?.focus();
  }, [s.ask, undoable, room]);

  // Escape comes back to now, from anywhere in the room but a field or a dialog; while a panel stands over the band,
  // wherever the focus is, it puts the panel away first and keeps the look
  useEffect(() => {
    if (shown === undefined || s.ask !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (t.isContentEditable || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement)
      )
        return;
      if (!keyIsMine(room, t)) return;
      e.preventDefault();
      if (onAway !== null) onAway();
      else c.look(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [c, shown, s.ask, room, onAway]);

  const notices: BandNotice[] = [];
  if (look.kind === "now") {
    if (s.unsaved !== null) notices.push({ tone: "failed", text: unsavedLine(lang, s, s.unsaved) });
    const done = s.done;
    // the restored line's Undo, once the host's marker says the restore was written
    const restore = done === null ? null : restoreOf(s, done);
    // after an undo, a file it kept because Clauseo had no earlier copy says so on a line of its
    // own
    const lines = done === null ? [] : doneLines(lang, cal, s, done, place, platform);
    for (const [i, line] of lines.entries())
      notices.push({
        tone: line.kept ? "failed" : "done",
        text: line.text,
        ...(restore !== null && i === 0
          ? {
              action: (
                <WaitingButton
                  waiting={waiting !== null}
                  describedBy={waitId}
                  kind="quiet"
                  className="ver-notice-act ver-restored-undo"
                  label={w.v("Undo the restore")}
                  onClick={() => c.undoRestore(restore)}
                >
                  <IconUndo size={16} />
                  {w.t("Undo")}
                </WaitingButton>
              ),
            }
          : {}),
      });
  }
  // a refusal says why on the page, by its code: under the band at now, as the band's note looking back; a running
  // answer says so in the waiting line instead, and the dialog's Word stage says which file Word holds, so the band
  // doesn't say a paper is open too
  const failure =
    s.failed !== null &&
    s.failed !== "matter.turn_running" &&
    s.failed !== "thread.turn_running" &&
    s.ask?.stage !== "word"
      ? failedLine(lang, s.failed, s.clash, s.failedOf)
      : null;
  // a folder gone, or not the matter's: Locate folder beside the words (act-refusals.ts)
  const locateAct =
    failure !== null && locatable(s.failed) && locate !== null ? (
      <LocateButton onLocate={locate} className="ver-notice-act" />
    ) : null;
  if (failure !== null)
    notices.push(locateAct === null ? failure : { ...failure, action: locateAct });

  const changes = s.compare?.changes ?? null;
  const inView = changes?.find((f) => f.path === doc) ?? changes?.[0];
  const ask = askOf(lang, cal, s, s.ask);
  // the sheet that says only that the file in view changed, with the two times: a Word document's marked-up sheet
  // stands in its place, and falls back to it when the marking up fails
  const thenHead =
    shown === undefined
      ? ""
      : shown.day === cal.today
        ? vt(lang, "As it was at {time} today", { time: w.clock(shown.at) })
        : vt(lang, "As it was at {time} on {date}", {
            time: w.clock(shown.at),
            date: cal.words(lang, shown.day, "date"),
          });
  const nowHead = vt(lang, "As it is now");
  const changedSheet =
    inView === undefined || shown === undefined ? null : (
      <PdfSheet
        title={fileName(inView.path)}
        changed
        state={sinceOf(lang, inView, shown.day === cal.today, {
          time: w.clock(shown.at),
          date: cal.words(lang, shown.day, "date"),
        })}
        then={{ head: thenHead, facts: inView.change === "added" ? NOT_THEN(lang) : "", saved: "" }}
        now={{ head: nowHead, facts: inView.change === "deleted" ? NOT_NOW(lang) : "", saved: "" }}
        pdf={/\.pdf$/i.test(inView.path)}
        {...openNow(standIns, inView, fileRef(inView.path), c, freshRef)}
      />
    );
  // the document in view, which Restore this document puts back alone as it was then
  const back = inView === undefined ? null : restorable(inView);
  // an undo waits while the host checks what changed since, and while it would put nothing back; so does a one-file
  // restore that would write nothing (the paper is the same, or the host keeps it as it is)
  const pending = s.ask;
  const held =
    pending?.stage === "confirm" &&
    (pending.act === "undo"
      ? pending.checking === true || ![...pending.choices.values()].includes("undo")
      : pending.file !== null && pending.undoes === null && writesNothing(pending.preview));
  return (
    <div className="ver-room-band">
      <VersionBand
        look={
          shown === undefined
            ? null
            : {
                line: atNewest ? w.v("Now") : asItStood(lang, cal, shown),
                now: atNewest,
                who: whoOf(lang, cal, shown, history),
                did: didOf(lang, shown, fileName),
                comparing: look.kind === "back" && look.comparing,
                undoable: takesBack(s, shown),
                note: failure?.text ?? null,
                noteAction: locateAct,
              }
        }
        notices={notices}
        {...(onPanel === null
          ? {}
          : {
              lookLead: (
                <Button
                  ref={lead}
                  kind="quiet"
                  size="small"
                  className="ver-open-panel"
                  aria-expanded={false}
                  onClick={onPanel}
                >
                  {w.v("Versions")}
                  <span className="ver-open-count">{history.length}</span>
                </Button>
              ),
            })}
        waiting={waiting}
        onCompare={() => c.toggleCompare()}
        onRestore={() => shown !== undefined && void c.askRestore(shown.id)}
        onUndo={() => {
          if (shown === undefined) return;
          if (s.timeline.meta.get(shown.id)?.kind === "restore") c.undoRestore(shown.id);
          else c.askUndo(shown.id);
        }}
        onBack={() => c.look(null)}
        testIds={{ restore: "version-restore", undo: "version-undo", wait: "versions-wait" }}
        waitId={waitId}
      />
      {look.kind === "back" && look.comparing && changes !== null && shown !== undefined && (
        <>
          <CompareBar
            docs={changes.map((f) => ({ id: f.path, label: fileName(f.path) }))}
            doc={inView?.path ?? ""}
            onDoc={setDoc}
            legend={changes.length === 0 ? vt(lang, "No changes since then.") : ""}
            unchanged=""
            {...(back === null
              ? {}
              : {
                  action: (
                    <WaitingButton
                      waiting={waiting !== null || asking}
                      describedBy={waiting === null ? undefined : waitId}
                      className="ver-restore-file"
                      testId="version-restore-file"
                      onClick={() => {
                        // a second press while the preview is on its way asks nothing more
                        setAsking(true);
                        void c.askRestore(shown.id, null, back).finally(() => setAsking(false));
                      }}
                    >
                      <IconHistory size={16} />
                      {w.v("Restore this document")}
                    </WaitingButton>
                  ),
                })}
          />
          {inView !== undefined && (
            <Desk label={fileName(inView.path)} scrollRef={desk}>
              {markable(inView) ? (
                <MarkedDesk
                  blacklines={blacklines}
                  ask={markAskOf(inView, shown.id)}
                  title={fileName(inView.path)}
                  then={thenHead}
                  now={nowHead}
                  fallback={changedSheet}
                />
              ) : (
                changedSheet
              )}
            </Desk>
          )}
        </>
      )}
      <RestoreDialog
        ask={ask}
        waiting={waiting}
        held={held}
        onClose={() => c.close() && onLeave()}
        onChoice={(id, choice) => c.choose(id, choice)}
        onRestore={() => void c.confirm()}
        onTryAgain={() => void c.tryAgain()}
        testIds={{ confirm: "dialog-confirm", tryAgain: "dialog-try-again" }}
      />
    </div>
  );
}

/** What became of a compared file since the version: added, removed, or changed (a rename too). */
function sinceOf(
  lang: Lang,
  f: FileChange,
  today: boolean,
  at: { time: string; date: string },
): string {
  if (f.change === "added")
    return today
      ? vt(lang, "Added since {time} today", at)
      : vt(lang, "Added since {time} on {date}", at);
  if (f.change === "deleted")
    return today
      ? vt(lang, "Removed since {time} today", at)
      : vt(lang, "Removed since {time} on {date}", at);
  return today
    ? vt(lang, "Changed since {time} today", at)
    : vt(lang, "Changed since {time} on {date}", at);
}
const NOT_THEN = (lang: Lang) => vt(lang, "This document wasn't in the matter then.");
const NOT_NOW = (lang: Lang) => vt(lang, "This document isn't in the matter now.");

/** "Open now", through H11's open_file, where the host has it and the room has the file's handle; a file added since
 * the version, whose handle the room's list may not hold yet, is looked for in a fresh list, and one in neither says
 * it is no longer in the folder. A removed file has nothing to open now. The file as it was has no handle until the
 * matter as it stood can be read (H12), so it has no way to open. */
function openNow(
  standIns: StandIns,
  f: FileChange,
  file: FileRefId | null,
  c: VersionsController,
  fresh: FreshRefOf,
) {
  const { openFile } = standIns;
  if (openFile === undefined || f.change === "deleted") return {};
  if (file === null && f.change !== "added") return {};
  const open = (ref: FileRefId | null) =>
    ref === null ? c.refuse(PAPER_GONE) : tried(c, "open_file", openFile(ref));
  return {
    openable: "now" as const,
    onOpen: (which: "then" | "now") => {
      if (which !== "now") return;
      if (file !== null) open(file);
      else void fresh(f.path).then(open, () => open(null));
    },
  };
}
