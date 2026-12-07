// A .docx's tracked changes in the wall's place (paper-wall.tsx opens it from the file's tile): the list read through
// revisions.ts, shown by the parts' WordChanges, with the lock's dialog (draft-review.tsx's WordLockDialog) when Word
// holds the file. Each change's time reads "Today, 3:42 pm" on the day it was made, else its day before its time, as
// the rail says a time ("Monday 9:00 am", "18 November 9:00 am"); the latest decision says its own time beside Undo.
import { useEffect, useState, useSyncExternalStore } from "react";
import { WordLockDialog } from "@clauseo/components/clauseo/draft-review.tsx";
import {
  WordChanges,
  type TrackedChange,
  type TrackedKind,
  type TrackedPlace,
} from "@clauseo/components/clauseo/word-changes.tsx";
import { useDisplay, type Lang } from "@clauseo/components/lib/display.ts";
import { clock } from "@clauseo/components/lib/words.ts";
import { baseName } from "@clauseo/components/lib/words-core.ts";
import { rdt } from "@clauseo/components/lib/words-reader.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import type { MatterId, Revision, Timestamp } from "../../transport/protocol.ts";
import { clockOf, localZone, stampOf } from "../when.ts";
import { Revisions, shownOfList } from "./revisions.ts";
import { BackToDocument } from "../preview/review-way.tsx";

const KINDS: readonly TrackedKind[] = ["insert", "delete", "move", "format"];
const PLACES: readonly TrackedPlace[] = ["header_footer", "note", "comment"];

/** When a change was made, in the language: "Today, 3:42 pm", else "Monday 3:42 pm"; "" where the file records no
 * time. `at` is the change's w:date, the author's clock time labelled Z as Word writes it (stetdoc's
 * crates/stetdoc-core/src/api/stamp.rs), so stampOf says it unchanged, as Word does. */
function whenOf(at: Timestamp | undefined, now: Timestamp, zone: string, lang: Lang): string {
  if (at === undefined) return "";
  const { time, day } = stampOf(at, now, zone, lang);
  const said = clock(lang, time);
  return day === "" ? rdt(lang, "Today, {time}", { time: said }) : `${day} ${said}`;
}

const rowOf = (r: Revision, now: Timestamp, zone: string, lang: Lang): TrackedChange => ({
  // a row is the same row only while it is the same change: its ids, author, kind, place, words, where it stands
  // (its block) and when it was made. A change read again under a reused id is a new row, so no focus stays on a
  // button that now means another change
  key: JSON.stringify([
    r.ids,
    r.author,
    r.kind,
    r.place ?? null,
    r.text ?? null,
    r.block ?? null,
    r.at ?? null,
  ]),
  ids: r.ids,
  kind: KINDS.includes(r.kind) ? r.kind : "unknown",
  author: r.author,
  when: whenOf(r.at, now, zone, lang),
  place: r.place === undefined ? null : PLACES.includes(r.place) ? r.place : "unknown",
  text: r.text ?? null,
});

/** The tracked changes of `path`, a .docx of the matter, with Back to the wall; opened from the file's preview,
 * with the way back to it too (`onDocument`). */
export function ChangesPane({
  transport,
  matter,
  path,
  onBack,
  onDocument,
}: {
  transport: HostTransport;
  matter: MatterId;
  path: string;
  onBack: () => void;
  onDocument?: () => void;
}) {
  const { lang } = useDisplay();
  const [revisions] = useState(() => new Revisions(transport, matter, path));
  useEffect(() => revisions.start(), [revisions]);
  const s = useSyncExternalStore(revisions.subscribe, revisions.view, revisions.view);
  // one press at a time: the model sends nothing while a send of its own, and the list's read after it, run (`sending`,
  // set and checked at the press, before anything renders), so a double click's second press is not sent
  const once = (run: () => Promise<unknown>) => void run().catch(() => {});
  const zone = localZone();
  const file = baseName(path);
  const line =
    s.refused !== null
      ? { ...s.refused, retry: s.refused.again !== null }
      : s.unread !== null
        ? { code: s.unread, retry: false }
        : null;
  return (
    <>
      {onDocument !== undefined && <BackToDocument onPress={onDocument} />}
      <WordChanges
        file={file}
        changes={s.list?.revisions.map((r) => rowOf(r, s.readAt, zone, lang)) ?? null}
        total={s.list?.total ?? 0}
        sending={s.sending}
        decided={
          s.last === null
            ? null
            : { decision: s.last.decision, time: clockOf(s.last.at, s.last.at, zone, "en").time }
        }
        line={line}
        onBack={onBack}
        // the panel shows the list itself: its ids are the list's, of the list's version
        // a failure a second try may pass is the panel's to say (s.refused, with Try again): nothing more to do here
        onDecide={(ids, decision) =>
          once(() =>
            revisions.decide(
              shownOfList(s.list?.revisions ?? [], ids),
              decision,
              s.list?.version ?? null,
            ),
          )
        }
        // Accept all and Reject all name every change the panel lists, never the file's every change
        onDecideAll={(decision) =>
          once(() =>
            revisions.decide(
              shownOfList(s.list?.revisions ?? [], s.list?.revisions.flatMap((r) => r.ids) ?? []),
              decision,
              s.list?.version ?? null,
            ),
          )
        }
        onUndo={() => once(() => revisions.undo())}
        onRetry={() => revisions.again()}
      />
      <WordLockDialog
        file={file}
        open={s.locked !== null}
        act={s.lockAct}
        busy={s.sending}
        onClose={() => revisions.closeLock()}
        onTryAgain={() => revisions.again()}
      />
    </>
  );
}
