// The margin lane beside the page: each comment thread as a note with its author, time, words, replies and whether it
// is resolved, and, wide, the change in hand with Reject and Accept. Narrow, the notes are compact and open on a
// press. No Reply or Resolve: the host can't write them yet, and a control that does nothing is worse than none.
// Where each card stands is render/lane.ts's work, after the page is laid out.
import type { RefObject } from "react";
import type { Change, Doc } from "@clauseo/components/docx/model.ts";
import { useDisplay, type Lang } from "@clauseo/components/lib/display.ts";
import { dw } from "@clauseo/components/lib/words-docx.ts";
import { rdt } from "@clauseo/components/lib/words-reader.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { initialsOf, piecesOf, whenOf, wordsOf } from "./said.ts";
import type { Block } from "@clauseo/components/docx/model.ts";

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
}: {
  doc: Doc;
  compact: boolean;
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
}) {
  const { lang } = useDisplay();
  const replies = new Map<number, number[]>();
  doc.comments.forEach((c, i) => {
    if (c.parent === null) return;
    const list = replies.get(c.parent);
    if (list === undefined) replies.set(c.parent, [i]);
    else list.push(i);
  });
  return (
    <div ref={laneRef} className="wv-lane" aria-label={dw(lang, "Comments")} data-testid="wv-lane">
      {change !== null && !compact && (
        <div
          className="wv-card"
          data-on=""
          data-anchor={`c${change.i}`}
          data-testid="wv-change-card"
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
              <Button kind="tone" size="small" disabled={busy} onClick={onReject}>
                {rdt(lang, "Reject")}
              </Button>
              <Button kind="primary" size="small" disabled={busy} onClick={onAccept}>
                {rdt(lang, "Accept")}
              </Button>
            </div>
          )}
        </div>
      )}
      {threads.map((i) => {
        const c = doc.comments[i]!;
        const isOpen = open === i;
        const kids = replies.get(i) ?? [];
        return (
          <div
            key={c.id}
            className="wv-card"
            data-anchor={`m${c.id}`}
            data-testid="wv-comment"
            {...(isOpen && { "data-on": "", "data-open": "" })}
            {...(c.done && { "data-done": "" })}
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
            {kids.map((k) => {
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
            {compact && (
              <button
                type="button"
                className="wv-cardpress"
                aria-expanded={isOpen}
                aria-label={`${c.author}: ${wordsOf(c.blocks).slice(0, 80)}`}
                onClick={() => onOpen(isOpen ? null : i)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
