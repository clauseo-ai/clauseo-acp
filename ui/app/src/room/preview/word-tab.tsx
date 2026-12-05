// The Word view in a document tab (decision record 0068): the Word preview (word/word-view.tsx) bound to the tab's
// plain props (view.ts). Its bytes come whole from `clauseo-paper`; its tracked changes are decided through the path
// that exists, the host's revisions (room/word/revisions.ts), with the Word lock's dialog and Undo; Clauseo's own
// changes carry its author name. Loaded as its own chunk with the view and its sheet (doc-tab.tsx).
import { WordLockDialog } from "@clauseo/components/clauseo/draft-review.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { errorWordsOf } from "@clauseo/components/lib/words-errors.ts";
import { rdt } from "@clauseo/components/lib/words-reader.ts";
import { CommentWrites, type CommentsView } from "../word/comments.ts";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Revisions, type RevisionsView } from "../word/revisions.ts";
import { CLAUSEO_AUTHOR } from "./author.ts";
import type { DocViewProps } from "./view.ts";
import { WordView, type WordReviewProps } from "./word/word-chunk.ts";

const NO_REVISIONS: RevisionsView | null = null;
const NO_COMMENTS: CommentsView | null = null;
const noComments = () => NO_COMMENTS;
const idle = () => () => {};
const none = () => NO_REVISIONS;

export default function WordTab(props: DocViewProps) {
  const { reader, at, onAsk, onLinkOut } = props;
  // one list of the file's changes per tab, read when the tab opens, after every decision and whenever the file
  // changes on disk, so a decision names the version the lawyer is looking at
  const { host, path } = props;
  const [revisions] = useState<Revisions | null>(() =>
    host === undefined ? null : new Revisions(host.transport, host.matter, path),
  );
  useEffect(() => revisions?.start(), [revisions]);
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
  // the comment threads' writes, through the same list's version (room/word/comments.ts)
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
  const load = useMemo(
    () => async (signal: AbortSignal) => {
      const { bytes } = await reader.whole();
      signal.throwIfAborted();
      // a copy of exactly the file's bytes, as the view's reader takes an ArrayBuffer
      return bytes.slice().buffer;
    },
    [reader],
  );
  // each press's place once: a new press (its n) is a new object, the same press keeps its identity; an answer's
  // marks bring their own place (the one in hand), so its words are not asked for twice
  const openAt = useMemo(
    () =>
      at === null || (at.marks !== undefined && at.marks.length > 0)
        ? null
        : at.change === "first"
          ? { change: "first" as const }
          : at.words !== undefined && at.words.trim() !== ""
            ? { words: at.words }
            : null,
    [at],
  );
  const review: WordReviewProps | null =
    revisions === null || s === null
      ? null
      : {
          accept: (ids) => revisions.decide(ids, "accept"),
          reject: (ids) => revisions.decide(ids, "reject"),
          acceptAll: () => revisions.decideAll("accept"),
          undo: () => void revisions.undo(),
          decided: s.last?.decision ?? null,
          busy: s.sending,
          held: s.locked !== null,
          // the host's refusal as a sentence, with Try again where the same decision can go again
          refused:
            s.refused === null
              ? null
              : {
                  sentence: errorWordsOf(lang, s.refused),
                  ...(s.refused.again === null
                    ? {}
                    : { way: { label: rdt(lang, "Try again"), onPress: () => revisions.again() } }),
                },
        };
  const marks = useMemo(() => at?.marks?.map((m) => ({ n: m.n, words: m.words })) ?? [], [at]);
  return (
    <>
      <WordView
        name={props.name}
        load={load}
        version={props.version}
        expanded={props.expanded}
        onExpand={props.onExpand}
        onCollapse={props.onCollapse}
        onOpenInWord={props.onOpenOutside}
        openAt={openAt}
        revisions={s?.list?.revisions.map((r) => r.ids) ?? null}
        review={review}
        clauseoAuthor={CLAUSEO_AUTHOR}
        onAsk={(words) => onAsk?.({ text: words })}
        onOpenLink={(url) => onLinkOut(url, url)}
        marks={marks}
        hand={at?.hand ?? null}
        {...(at?.onMark === undefined ? {} : { onMark: at.onMark })}
        kept={props.kept}
        onKeep={props.onKeep}
        comments={
          writes === null || c === null
            ? null
            : {
                reply: (id, text) => writes.reply(id, text),
                resolve: (id) => writes.resolve(id),
                reopen: (id) => writes.reopen(id),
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
          onClose={() => revisions.closeLock()}
          onTryAgain={() => revisions.again()}
        />
      )}
      {writes !== null && c !== null && (
        <WordLockDialog
          file={props.name}
          open={c.held}
          act="comment"
          onClose={() => writes.closeLock()}
          onTryAgain={() => void writes.again().catch(() => {})}
        />
      )}
    </>
  );
}
