// The Word view in a document tab (decision record 0068): the Word preview (word/word-view.tsx) bound to the tab's
// plain props (view.ts). Its bytes come whole from `clauseo-paper`. With the page's writes on (word-writes.ts; off in
// 0.1.1, when the page reads only and its "Accept or reject changes" opens the tracked-changes list), its tracked
// changes are decided, and its comment threads written, through the host (room/word/revisions.ts, comments.ts), with
// the Word lock's dialog and Undo; Clauseo's own changes carry its author name. Loaded as its own chunk with the view
// and its sheet (doc-tab.tsx).
//
// Every write (writes on) names the exact bytes its ids were drawn from: each load's bytes are hashed as the host hashes a file
// (SHA-256, the host's DocVersion), the view says which load is on screen (onDrawn), and a write carries that load's
// hash. The host refuses (`word.revisions_stale`) a write when the file is not those bytes, so a change or a comment
// named from the document on screen never lands on a newer file's. The host's grouping of change ids goes to the view
// only while it was read from those same bytes.
import { WordLockDialog } from "@clauseo/components/clauseo/draft-review.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { errorWordsOf } from "@clauseo/components/lib/words-errors.ts";
import { dw } from "@clauseo/components/lib/words-docx.ts";
import { rdt } from "@clauseo/components/lib/words-reader.ts";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { DocVersion } from "../../transport/protocol.ts";
import { CommentWrites, type CommentsView } from "../word/comments.ts";
import {
  NOT_AS_SHOWN,
  Revisions,
  STALE,
  UNVERSIONED,
  type RevisionsView,
} from "../word/revisions.ts";
import { CLAUSEO_AUTHOR } from "./author.ts";
import { ReviewWay } from "./review-way.tsx";
import { WORD_PAGE_WRITES } from "./word-writes.ts";
import { versionOfBytes } from "./doc-version.ts";
import { withRetries } from "./range-retry.ts";
import type { DocViewProps } from "./view.ts";
import { WordView, type WordReviewProps } from "./word/word-chunk.ts";

/** The view's own words for a write the file changed under (word-review.tsx, word-thread.tsx). */
const CHANGED =
  "This file changed after it was shown, so nothing was written. The page now shows it as it is.";
const NO_REVISIONS: RevisionsView | null = null;
const NO_COMMENTS: CommentsView | null = null;
const noComments = () => NO_COMMENTS;
const idle = () => () => {};
const none = () => NO_REVISIONS;

export default function WordTab(props: DocViewProps) {
  const { reader, at, onAsk, onLinkOut } = props;
  const { host, path } = props;
  const [revisions] = useState<Revisions | null>(() =>
    host === undefined ? null : new Revisions(host.transport, host.matter, path),
  );
  useEffect(() => revisions?.start(), [revisions]);
  // the list is read again whenever the file changes on disk
  const readFor = useRef(props.version);
  useEffect(() => {
    if (revisions === null || readFor.current === props.version) return;
    readFor.current = props.version;
    void revisions.read();
  }, [revisions, props.version]);
  const s = useSyncExternalStore(
    revisions?.subscribe ?? idle,
    revisions?.view ?? none,
    revisions?.view ?? none,
  );
  const [writes] = useState<CommentWrites | null>(() =>
    host === undefined || revisions === null
      ? null
      : new CommentWrites(host.transport, host.matter, path, revisions),
  );
  const c = useSyncExternalStore(
    writes?.subscribe ?? idle,
    writes?.view ?? noComments,
    writes?.view ?? noComments,
  );
  const { lang } = useDisplay();
  // each load's bytes by their version string (the tab's `version` the load was made for), hashed; a version string
  // two loads gave different bytes (a file rewritten with its length and time kept) names no bytes: null, and
  // nothing is sent from it
  const [hashes] = useState(() => new Map<string, DocVersion | null>());
  // a write refused because the file is not the bytes drawn reads the file again, even where its listed version (its
  // length and time) did not change: the page then shows the file as it is, as the view's sentence says
  const [rereads, setRereads] = useState(0);
  const version = rereads === 0 ? props.version : `${props.version}+${rereads}`;
  const reread = <T,>(outcome: T): T => {
    // refused because the file is not the bytes drawn, or does not hold what was shown: the page draws it again
    if (outcome === "changed" || outcome === "unlike") setRereads((n) => n + 1);
    return outcome;
  };
  const hear = <T,>(sent: Promise<T>): Promise<T> => sent.then(reread);
  // the last write of this tab done: the load it went against (`from`, the version the view drew) and the hash of
  // the bytes it left, as the host answered. While that same load is still the one drawn, a second press waits for
  // the redraw (the view's `redrawing`) instead of going against its bytes and being refused. Any other load drawn
  // ends the wait, whatever its bytes: the ones the write left, a file saved by someone else meanwhile, or the bytes
  // before come back (the matter's Undo, a file copied over); waiting for the write's own bytes alone would then
  // never end, and Accept and Reject with it. A write done with nothing known of what it left (none kept: no
  // version after it) leaves it unknown, and the wait ends at the next load; an Undo done is a write like any other.
  const [left, setLeft] = useState<{
    readonly from: string;
    readonly hash: DocVersion | null;
  } | null>(null);
  const wrote =
    (leftOf: () => DocVersion | null | undefined) =>
    <T,>(from: string, sent: Promise<T>): Promise<T> =>
      hear(sent).then((outcome) => {
        if (outcome === "done") setLeft({ from, hash: leftOf() ?? null });
        return outcome;
      });
  // a press made from a drawing no longer on screen names ids of other bytes: the file changed after it was drawn,
  // and the page already shows it as it is, so nothing is sent
  const fresh =
    (write: ReturnType<typeof wrote>) =>
    <T,>(from: string, send: () => Promise<T>): Promise<T | "changed"> =>
      drawn !== null && from !== drawn ? Promise.resolve("changed") : write(from, send());
  const afterDecision = fresh(wrote(() => revisions?.view().last?.version));
  const commented = fresh(wrote(() => writes?.view().last?.left));
  const load = useMemo(
    () => async (signal: AbortSignal) => {
      const loading = version;
      // a busy or slow folder is tried again before the load fails (range-retry.ts)
      const { bytes: read } = await withRetries(() => reader.whole());
      signal.throwIfAborted();
      // the same bytes, over an ArrayBuffer (a shared buffer, never given here, would be copied)
      const bytes =
        read.buffer instanceof ArrayBuffer
          ? new Uint8Array(read.buffer, read.byteOffset, read.byteLength)
          : new Uint8Array(read);
      const hash = await versionOfBytes(bytes);
      const had = hashes.get(loading);
      hashes.set(loading, had === undefined || had === hash ? hash : null);
      signal.throwIfAborted();
      // exactly the file's bytes as the ArrayBuffer the view's reader takes: the answer's own when it is all of it
      // (always, from the scheme), else a copy of the part
      return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? bytes.buffer
        : bytes.slice().buffer;
    },
    [reader, version, hashes],
  );
  // the load on screen, as the view tells it once drawn
  const [drawn, setDrawn] = useState<string | null>(null);
  const hashOf = (v: string): DocVersion | null => hashes.get(v) ?? null;
  const drawnHash = drawn === null ? null : hashOf(drawn);
  // each press's place once: a new press (its n) is a new object, the same press keeps its identity; an answer's
  // marks bring their own place (the one in hand), so its words are not asked for twice
  const openAt = useMemo(
    () =>
      at === null || at.again === true || (at.marks !== undefined && at.marks.length > 0)
        ? null
        : at.change === "first"
          ? { change: "first" as const }
          : at.words !== undefined && at.words.trim() !== ""
            ? { words: at.words }
            : null,
    [at],
  );
  // the host's refusal of the last decision or Undo, or what the last comment write came to, that the bar should say.
  // A write refused because the file changed is the view's to say (its outcome is "changed"), except a decision's
  // Undo, whose outcome the view never hears: the bar says that one, in the view's own words
  const decided = s?.refused ?? null;
  const written = c?.unversioned === true ? UNVERSIONED : (c?.refused ?? null);
  // the view says the refusals of what it showed itself, as it says the file changing
  const viewSays = (code: string) => code === STALE || code === NOT_AS_SHOWN;
  const sentence =
    decided !== null
      ? !viewSays(decided.code)
        ? errorWordsOf(lang, decided)
        : decided.undo === true
          ? dw(lang, CHANGED)
          : null
      : written !== null && !viewSays(written)
        ? errorWordsOf(lang, { code: written })
        : null;
  const again = s?.refused?.again ?? null;
  const review: WordReviewProps | null =
    revisions === null || s === null
      ? null
      : {
          accept: (shown, from) =>
            afterDecision(from, () => revisions.decide(shown, "accept", hashOf(from))),
          reject: (shown, from) =>
            afterDecision(from, () => revisions.decide(shown, "reject", hashOf(from))),
          // every change of the set as the page shows it, which the host refuses unless it is the whole set
          acceptAll: (shown, only, from) =>
            afterDecision(from, () =>
              revisions.decide(
                shown,
                "accept",
                hashOf(from),
                only === null ? {} : { author: only },
              ),
            ),
          // a failure a second try may pass shows in the bar with the host's sentence
          // an Undo done writes the file too: presses wait for its redraw as after any write of the tab
          undo: () => {
            const from = drawn;
            void hear(revisions.undo())
              .then((outcome) =>
                setLeft(outcome === "done" && from !== null ? { from, hash: null } : null),
              )
              .catch(() => setLeft(null));
          },
          decided: s.last?.decision ?? null,
          busy: s.sending,
          held: s.locked !== null,
          // the host's refusal as a sentence, with Try again where the same decision can go again
          refused:
            sentence === null
              ? null
              : {
                  sentence,
                  ...(again === null
                    ? {}
                    : { way: { label: rdt(lang, "Try again"), onPress: () => revisions.again() } }),
                },
        };
  const marks = useMemo(() => at?.marks?.map((m) => ({ n: m.n, words: m.words })) ?? [], [at]);
  // the host's grouping of change ids, only while it was read from the bytes on screen
  const grouped =
    s?.list !== null && s?.list !== undefined && drawnHash !== null && s.list.version === drawnHash
      ? s.list.revisions.map((r) => r.ids)
      : null;
  const last = c?.last ?? null;
  // the page reads only while WORD_PAGE_WRITES is off: no review, no comment writes, nothing to wait for; the file's
  // changes are decided in the list, which this press opens
  const pageWrites = WORD_PAGE_WRITES;
  const onReview = props.onReview;
  return (
    <>
      {!pageWrites && onReview !== undefined && (s?.list?.total ?? 0) > 0 && (
        <ReviewWay onPress={onReview} />
      )}
      <WordView
        name={props.name}
        load={load}
        version={version}
        expanded={props.expanded}
        onExpand={props.onExpand}
        onCollapse={props.onCollapse}
        onOpenInWord={props.onOpenOutside}
        openAt={openAt}
        revisions={grouped}
        review={pageWrites ? review : null}
        clauseoAuthor={CLAUSEO_AUTHOR}
        // offered only while a composer can take the words: without one the page offers Copy alone
        {...(onAsk === undefined ? {} : { onAsk: (words: string) => onAsk({ text: words }) })}
        // the words on the link as the lawyer sees them; none known, the address alone, which always asks
        onOpenLink={(url, label) => onLinkOut(url, label ?? "")}
        onDrawn={setDrawn}
        // a write of this tab went in and the load it went against is still the one drawn (what it left unknown, or an
        // Undo's: a write leaves other bytes, so the wait ends at the next load)
        {...(pageWrites
          ? { redrawing: left !== null && drawn === left.from && drawnHash !== left.hash }
          : {})}
        marks={marks}
        hand={at?.again === true ? null : (at?.hand ?? null)}
        {...(at?.onMark === undefined ? {} : { onMark: at.onMark })}
        kept={props.kept}
        onKeep={props.onKeep}
        comments={
          !pageWrites || writes === null || c === null
            ? null
            : {
                reply: (id, text, shown, from) =>
                  commented(from, () => writes.reply(id, text, shown, hashOf(from))),
                resolve: (id, shown, from) =>
                  commented(from, () => writes.resolve(id, shown, hashOf(from))),
                reopen: (id, shown, from) =>
                  commented(from, () => writes.reopen(id, shown, hashOf(from))),
                // only while the file is still what the write left: the host would refuse it otherwise
                undoable:
                  last === null || s?.list?.version !== last.left
                    ? null
                    : { id: last.id, act: last.act },
                undo: () => {
                  const from = drawn;
                  return hear(writes.undo()).then(
                    (outcome) => {
                      setLeft(outcome === "done" && from !== null ? { from, hash: null } : null);
                      return outcome;
                    },
                    (error: unknown) => {
                      setLeft(null);
                      throw error;
                    },
                  );
                },
                busy: c.busy,
                held: c.held,
              }
        }
      />
      {revisions !== null && s !== null && (
        <WordLockDialog
          file={props.name}
          open={s.locked !== null}
          act={s.lockAct}
          busy={s.sending}
          onClose={() => revisions.closeLock()}
          onTryAgain={() => revisions.again()}
        />
      )}
      {writes !== null && c !== null && (
        <WordLockDialog
          file={props.name}
          open={c.held}
          act="comment"
          busy={c.retrying}
          onClose={() => writes.closeLock()}
          onTryAgain={() => void writes.again()}
        />
      )}
    </>
  );
}
