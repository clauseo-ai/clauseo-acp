// The margin lane beside the page: each comment thread as a note with its author, time, words, replies and whether it
// is resolved, and, wide, the change in hand with Reject and Accept. Narrow, the notes are compact and open on a
// press. A resolved thread is folded to its first line, quiet, until pressed. Reply, Resolve and Reopen are drawn
// only where the host can write them (word-thread.tsx): a control that does nothing is worse than none.
// Where each card stands is render/lane.ts's work, after the page is laid out.
import { single } from "./keys.ts";
import { useState, type RefObject } from "react";
import type { Change, Doc } from "@clauseo/components/docx/model.ts";
import { useDisplay, type Lang } from "@clauseo/components/lib/display.ts";
import { dw } from "@clauseo/components/lib/words-docx.ts";
import { rdt } from "@clauseo/components/lib/words-reader.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { initialsOf, piecesOf, whenOf, wordsOf } from "./said.ts";
import type { Block } from "@clauseo/components/docx/model.ts";
import { ThreadActs, type WordCommentProps } from "./word-thread.tsx";

/** A comment's words, with a tracked change in them drawn as the page draws one. */
function Words({ blocks }: { blocks: readonly Block[] }) {
  return (
    <p className="wv-said">
      {piecesOf(blocks).map((p, i) =>
        p.t === "ins" ? (
          <ins key={i} className="r-ins">
            {p.x}
          </ins>
        ) : p.t === "del" ? (
          <del key={i} className="r-del">
            {p.x}
          </del>
        ) : (
          p.x
        ),
      )}
    </p>
  );
}

function Head({
  who,
  when,
  ink,
  own,
  done,
  lang,
}: {
  who: string;
  when: string;
  ink: number;
  own: boolean;
  done?: boolean | undefined;
  lang: Lang;
}) {
  return (
    <div className="wv-card-head">
      <span className="wv-av" data-a={ink} {...(own && { "data-own": "" })} aria-hidden="true">
        {initialsOf(who)}
      </span>
      <span className="wv-name">{who}</span>
      {when !== "" && <span className="wv-when">{when}</span>}
      {done === true && <span className="wv-done">{dw(lang, "Resolved")}</span>}
    </div>
  );
}

const KIND: Readonly<
  Record<Change["kind"], "Added" | "Taken out" | "Moved" | "Formatting changed">
> = {
  insert: "Added",
  delete: "Taken out",
  move: "Moved",
  format: "Formatting changed",
};

export function WordLane({
  doc,
  compact,
  folded = false,
  flag = null,
  onFlag = () => {},
  laneRef,
  threads,
  open,
  onOpen,
  change,
  ink,
  own,
  busy,
  onAccept,
  onReject,
  now,
  acts = null,
  drawn,
  drafts,
}: {
  doc: Doc;
  compact: boolean;
  /** In a narrow pane: the notes as flags in the page's margin, the one pressed (`flag`, its anchor's key) as a card
   * over the page (render/lane.ts's placeFlags). */
  folded?: boolean;
  flag?: string | null;
  onFlag?: (key: string | null) => void;
  laneRef: RefObject<HTMLDivElement | null>;
  /** The comment threads to show: each top-level comment's index. */
  threads: readonly number[];
  /** The note opened by a press (narrow) or the words' press. */
  open: number | null;
  onOpen: (i: number | null) => void;
  /** The change in hand, shown wide, with its index. */
  change: { c: Change; i: number } | null;
  ink: (author: string) => number;
  own: (author: string) => boolean;
  busy: boolean;
  onAccept: (() => void) | null;
  onReject: (() => void) | null;
  now: number;
  /** The threads' controls, where the host can write them. */
  acts?: WordCommentProps | null;
  /** The identity of the document on screen, sent with every write. */
  drawn?: string | undefined;
  /** The replies being typed, held by the view by each thread's own content (use-drafts.ts). */
  drafts?: {
    textOf: (id: string) => string;
    setText: (id: string, t: string | ((was: string) => string)) => void;
  };
}) {
  const { lang } = useDisplay();
  // the resolved threads unfolded by a press
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const unfold = (id: string) =>
    setUnfolded((u) => {
      const next = new Set(u);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const replies = new Map<number, number[]>();
  doc.comments.forEach((c, i) => {
    if (c.parent === null) return;
    const list = replies.get(c.parent);
    if (list === undefined) replies.set(c.parent, [i]);
    else list.push(i);
  });
  return (
    <div
      ref={laneRef}
      className="wv-lane"
      aria-label={dw(lang, "Comments")}
      data-testid="wv-lane"
      {...(folded && { "data-folded": "" })}
    >
      {folded && change !== null && (
        <button
          tabIndex={0}
          type="button"
          className="wv-flag"
          data-anchor={`c${change.i}`}
          aria-expanded={flag === `c${change.i}`}
          aria-label={`${change.c.author || dw(lang, "Unknown author")}: ${rdt(lang, KIND[change.c.kind])}`}
          onClick={() => onFlag(flag === `c${change.i}` ? null : `c${change.i}`)}
          data-testid="wv-flag"
        >
          <span
            className="wv-flag-dot"
            data-a={ink(change.c.author)}
            {...(own(change.c.author) && { "data-own": "" })}
          />
        </button>
      )}
      {folded &&
        threads.map((i) => {
          const c = doc.comments[i]!;
          const key = `m${c.id}`;
          const count = 1 + (replies.get(i)?.length ?? 0);
          return (
            <button
              tabIndex={0}
              key={key}
              type="button"
              className="wv-flag"
              data-anchor={key}
              aria-expanded={flag === key}
              aria-label={`${c.author || dw(lang, "Unknown author")}: ${wordsOf(c.blocks).slice(0, 80)}`}
              onClick={() => onFlag(flag === key ? null : key)}
              data-testid="wv-flag"
            >
              <span className="wv-flag-dot" data-a={ink(c.author)} />
              {count > 1 && <span className="wv-flag-n">{count}</span>}
            </button>
          );
        })}
      {change !== null && (!compact || (folded && flag === `c${change.i}`)) && (
        <div
          className="wv-card"
          data-on=""
          data-anchor={`c${change.i}`}
          data-testid="wv-change-card"
          {...(folded && { "data-float": "" })}
        >
          <Head
            who={change.c.author || dw(lang, "Unknown author")}
            when={whenOf(change.c.at, now, lang)}
            ink={ink(change.c.author)}
            own={own(change.c.author)}
            lang={lang}
          />
          <p className="wv-said">
            {rdt(lang, KIND[change.c.kind])}
            {change.c.text !== "" && <> “{change.c.text}”</>}
          </p>
          {onAccept !== null && onReject !== null && (
            <div className="wv-acts">
              <Button kind="tone" size="small" disabled={busy} onClick={single(onReject)}>
                {rdt(lang, "Reject")}
              </Button>
              <Button kind="primary" size="small" disabled={busy} onClick={single(onAccept)}>
                {rdt(lang, "Accept")}
              </Button>
            </div>
          )}
        </div>
      )}
      {threads.map((i) => {
        const c = doc.comments[i]!;
        if (folded && flag !== `m${c.id}`) return null;
        const isOpen = open === i;
        const kids = replies.get(i) ?? [];
        const quiet = c.done && !unfolded.has(c.id) && !isOpen;
        return (
          <div
            // a thread is its content: a reload giving its w:id to another thread brings a new card, nothing of
            // this one's carried over
            key={`${c.id} ${c.author} ${c.at} ${wordsOf(c.blocks)}`}
            className="wv-card"
            data-anchor={`m${c.id}`}
            data-testid="wv-comment"
            {...(isOpen && { "data-on": "", "data-open": "" })}
            {...(c.done && { "data-done": "" })}
            {...(quiet && { "data-folded": "" })}
            {...(folded && { "data-float": "" })}
          >
            <Head
              who={c.author || dw(lang, "Unknown author")}
              when={whenOf(c.at, now, lang)}
              ink={ink(c.author)}
              own={own(c.author)}
              done={c.done}
              lang={lang}
            />
            <Words blocks={c.blocks} />
            {!quiet &&
              kids.map((k) => {
                const r = doc.comments[k]!;
                return (
                  <div key={r.id} className="wv-reply">
                    <Head
                      who={r.author || dw(lang, "Unknown author")}
                      when={whenOf(r.at, now, lang)}
                      ink={ink(r.author)}
                      own={own(r.author)}
                      lang={lang}
                    />
                    <Words blocks={r.blocks} />
                  </div>
                );
              })}
            {acts !== null && !quiet && (!compact || isOpen) && (
              <ThreadActs
                id={c.id}
                author={c.author || dw(lang, "Unknown author")}
                done={c.done}
                acts={acts}
                {...(drawn !== undefined && { drawn })}
                {...(drafts !== undefined && {
                  text: drafts.textOf(c.id),
                  onText: (t: string | ((was: string) => string)) => drafts.setText(c.id, t),
                })}
              />
            )}
            {c.done && !compact && (
              <button
                tabIndex={0}
                type="button"
                className="wv-cardpress wv-fold"
                aria-expanded={!quiet}
                aria-label={`${dw(lang, "Resolved")}. ${c.author}: ${wordsOf(c.blocks).slice(0, 80)}`}
                onClick={() => unfold(c.id)}
                data-testid="wv-fold"
              />
            )}
            {/* the whole card opens it; open, a press inside (its field, its buttons, its words) never closes it */}
            {compact && !isOpen && (
              <button
                tabIndex={0}
                type="button"
                className="wv-cardpress"
                aria-expanded={false}
                aria-label={`${c.author}: ${wordsOf(c.blocks).slice(0, 80)}`}
                onClick={() => onOpen(i)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
