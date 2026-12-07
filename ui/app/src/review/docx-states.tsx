// The Word preview's states for the copy review (auto/registry-docx.tsx): the real preview over a sample file, at a
// pane's width or expanded, after the presses a state takes once the page is in (a view, Find with words in it, a
// decision, a comment opened), or over a file that can't be drawn.
import { useEffect, useRef, useState } from "react";
import { notice } from "@clauseo/components/docx/samples.ts";
import { twoHands } from "@clauseo/components/docx/samples-third.ts";
import { WordView, type WordReviewProps } from "../room/preview/word/word-view.tsx";
import "../room/preview/word/word-view.css";

export type DocxPress =
  | "final"
  | "original"
  | "find"
  | "find-none"
  | "accept"
  | "reject"
  | "comment"
  | "select"
  | "reply"
  | "resolve"
  | "reopen"
  | "only"
  | "undo"
  // filtered to Bina Shah over two people's changes (or to `person` over `make`'s): one of hers accepted or
  // rejected; or the file coming back without hers, the others' left
  | "only-accept"
  | "only-reject"
  | "only-none"
  // a reply typed on Asha's thread, and the file coming back with her comment's words changed: the reply kept apart
  | "loose";

const noop = () => {};
/** A write the tab reports as written. */
const done = () => Promise.resolve("done" as const);
const fail = () => Promise.reject(new Error("the host could not write it"));
/** A write the tab reports as refused: by the host, or because the file changed after it was drawn. */
const refused = () => Promise.resolve("refused" as const);
const changed = () => Promise.resolve("changed" as const);
const unlike = () => Promise.resolve("unlike" as const);

/** The notice in the preview, `press` done once it is drawn; `bytes` stands in for the file where it can't be drawn,
 * and `make` for another sample (with `false`, as it reads once the filtered person's changes are decided). */
export function DocxState({
  expanded = false,
  press,
  bytes,
  make,
  review,
  failLoad = false,
  marks,
  comments,
  revisions,
  person = "Bina Shah",
  redraw = false,
}: {
  expanded?: boolean;
  press?: DocxPress;
  bytes?: Uint8Array;
  make?: (first?: boolean) => Promise<Uint8Array>;
  review?: Partial<WordReviewProps>;
  failLoad?: boolean;
  marks?: readonly { n: number; words: string }[];
  /** The threads' controls: working, each call failing, refused, or refused because the file changed. */
  comments?: "ok" | "fail" | "refused" | "changed" | "unlike";
  /** The host's grouping of the unshown sample's ids: "tied" groups the body's change with the header's. */
  revisions?: "tied";
  /** Whose changes the filter shows, for the only- presses. */
  person?: string;
  /** After the press, the file read again (the same bytes, a newer version) and drawn. */
  redraw?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const hands = press === "only-accept" || press === "only-reject" || press === "only-none";
  // the file as it comes back after the press: Bina's changes gone
  const [after, setAfter] = useState(false);
  useEffect(() => {
    const at = (sel: string) => box.current?.querySelector<HTMLElement>(sel) ?? null;
    const typeIn = (sel: string, words: string) => {
      const field = at(sel) as HTMLInputElement | null;
      if (field === null) return;
      // React reads a field's value through the element's own setter
      // oxlint-disable-next-line typescript/unbound-method
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(field, words);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const timer = window.setInterval(() => {
      if (at("[data-testid=wv-sheet] .wp") === null) return;
      window.clearInterval(timer);
      if (press === "final" || press === "original") at(`[data-testid=wv-view-${press}]`)?.click();
      else if (press === "accept" || press === "reject") at(`[data-testid=wv-${press}]`)?.click();
      else if (press === "comment") at("[data-testid=wv-comment] button")?.click();
      else if (press === "find" || press === "find-none") {
        at("[data-testid=wv-find]")?.click();
        window.setTimeout(
          () =>
            typeIn("[data-testid=wv-find-field]", press === "find" ? "the tenant" : "arbitration"),
          50,
        );
      } else if (press === "reply") {
        typeIn("[data-testid=wv-reply-field]", "Checked: the receipts match.");
        window.setTimeout(() => at("[data-testid=wv-reply-send]")?.click(), 50);
      } else if (press === "only") {
        // the changes filtered to their first author: Accept all names that person
        const only = at("[data-testid=wv-only]") as HTMLSelectElement | null;
        const first = only?.options[1]?.value;
        if (only === null || first === undefined) return;
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(
          only,
          first,
        );
        only.dispatchEvent(new Event("change", { bubbles: true }));
      } else if (hands) {
        const only = at("[data-testid=wv-only]") as HTMLSelectElement | null;
        if (only === null) return;
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(
          only,
          person,
        );
        only.dispatchEvent(new Event("change", { bubbles: true }));
        window.setTimeout(() => {
          if (press === "only-none") setAfter(true);
          else at(`[data-testid=wv-${press === "only-accept" ? "accept" : "reject"}]`)?.click();
        }, 50);
      } else if (press === "loose") {
        typeIn("[data-testid=wv-reply-field]", "Checked: the receipts match.");
        window.setTimeout(() => setAfter(true), 100);
      } else if (press === "undo") at("[data-testid=wv-thread-undo]")?.click();
      else if (press === "resolve") at("[data-testid=wv-resolve]")?.click();
      else if (press === "reopen") {
        at("[data-testid=wv-fold]")?.click();
        window.setTimeout(() => at("[data-testid=wv-reopen]")?.click(), 50);
      } else if (press === "select") {
        const p = at(".wv-sbody .wp:nth-child(3)");
        if (p === null) return;
        const range = document.createRange();
        range.selectNodeContents(p);
        document.getSelection()?.removeAllRanges();
        document.getSelection()?.addRange(range);
        at("[data-testid=wv-sheet]")?.dispatchEvent(new Event("pointerup", { bubbles: true }));
      }
      if (redraw) window.setTimeout(() => setAfter(true), 300);
    }, 50);
    return () => window.clearInterval(timer);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [press]);
  const write =
    comments === "fail"
      ? fail
      : comments === "refused"
        ? refused
        : comments === "changed"
          ? changed
          : comments === "unlike"
            ? unlike
            : null;
  return (
    <div ref={box} className="h-full">
      <WordView
        name="Notice to quit.docx"
        version={after ? "2" : "1"}
        load={() =>
          failLoad
            ? Promise.reject(new Error("gone"))
            : (bytes === undefined
                ? press === "loose"
                  ? twoHands(true, after ? "Check the date again." : undefined)
                  : hands
                    ? (make ?? twoHands)(!after)
                    : (make ?? notice)()
                : Promise.resolve(bytes)
              ).then((b) => b.slice().buffer)
        }
        expanded={expanded}
        onExpand={noop}
        onCollapse={noop}
        onOpenInWord={noop}
        openAt={{ change: "first" }}
        {...(revisions === "tied" && { revisions: [[1, 2], [3]] })}
        review={{
          accept: done,
          reject: done,
          acceptAll: done,
          undo: noop,
          decided: null,
          busy: false,
          held: false,
          ...review,
        }}
        clauseoAuthor="Clauseo"
        onAsk={noop}
        {...(marks !== undefined && { marks, hand: marks[0]?.n ?? null })}
        {...(comments !== undefined && {
          comments: {
            reply: write ?? done,
            resolve: write ?? noop,
            reopen: write ?? noop,
            busy: false,
            held: false,
            // Priya's thread's reply, taken back
            ...(press === "undo" && {
              undoable: { id: "10", act: "reply" as const },
              undo: write ?? noop,
            }),
          },
        })}
      />
    </div>
  );
}
