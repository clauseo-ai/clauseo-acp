// The Word preview's states for the copy review (auto/registry-docx.tsx): the real preview over a sample file, at a
// pane's width or expanded, after the presses a state takes once the page is in (a view, Find with words in it, a
// decision, a comment opened), or over a file that can't be drawn.
import { useEffect, useRef } from "react";
import { notice } from "@clauseo/components/docx/samples.ts";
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
  | "reopen";

const noop = () => {};
const fail = () => Promise.reject(new Error("the host could not write it"));

/** The notice in the preview, `press` done once it is drawn; `bytes` stands in for the file where it can't be drawn,
 * and `make` for another sample. */
export function DocxState({
  expanded = false,
  press,
  bytes,
  make,
  review,
  failLoad = false,
  marks,
  comments,
}: {
  expanded?: boolean;
  press?: DocxPress;
  bytes?: Uint8Array;
  make?: () => Promise<Uint8Array>;
  review?: Partial<WordReviewProps>;
  failLoad?: boolean;
  marks?: readonly { n: number; words: string }[];
  /** The threads' controls: working, or each call failing. */
  comments?: "ok" | "fail";
}) {
  const box = useRef<HTMLDivElement>(null);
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
      } else if (press === "resolve") at("[data-testid=wv-resolve]")?.click();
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
    }, 50);
    return () => window.clearInterval(timer);
  }, [press]);
  return (
    <div ref={box} className="h-full">
      <WordView
        name="Notice to quit.docx"
        version="1"
        load={() =>
          failLoad
            ? Promise.reject(new Error("gone"))
            : (bytes === undefined ? (make ?? notice)() : Promise.resolve(bytes)).then(
                (b) => b.slice().buffer,
              )
        }
        expanded={expanded}
        onExpand={noop}
        onCollapse={noop}
        onOpenInWord={noop}
        openAt={{ change: "first" }}
        review={{
          accept: noop,
          reject: noop,
          acceptAll: noop,
          undo: noop,
          decided: null,
          busy: false,
          held: false,
          ...review,
        }}
        clauseoAuthor="Clauseo"
        onAsk={noop}
        {...(marks !== undefined && { marks, markNow: marks[0]?.n ?? null })}
        {...(comments !== undefined && {
          comments: {
            reply: comments === "fail" ? fail : noop,
            resolve: comments === "fail" ? fail : noop,
            reopen: comments === "fail" ? fail : noop,
            busy: false,
            held: false,
          },
        })}
      />
    </div>
  );
}
