// What the page shows of a change now, read from the page itself at the moment of a press: the w:ids its drawn,
// unhidden marks carry, and the words inside them. A decision sends this with its ids, and the host decides only where
// it matches what stetdoc lists for those ids in the bytes it writes (crates/host/src/revisions/shown.rs): a mark the
// page does not draw (a merged cell's hidden half, a part it leaves out) or one the filter hides gives no id and no
// words, so a press that would decide it is refused instead of written.
import type { Change, Comment } from "@clauseo/components/docx/model.ts";
import { piecesOf } from "../said.ts";
import { HIDDEN_IN_CHANGES } from "./drawn.ts";

/** One change as the page shows it: what the host checks a decision against. */
export type ShownChange = {
  /** The w:ids of its marks drawn and not hidden, ascending. */
  ids: number[];
  kind: Change["kind"];
  author: string;
  place?: NonNullable<Change["place"]>;
  /** The words inside its drawn, unhidden marks, in page order. */
  text: string;
};

/** A comment thread as the page shows it: its first comment's author, date (w:date as written) and words (its
 * paragraphs joined by " / ", as stetdoc writes them), and the words it is anchored to on the page. */
export type ShownThread = { author: string; at?: string; words: string; anchor: string };

/** Most characters of words or a name sent as shown: the protocol's MAX_SHOWN_TEXT_CHARS
 * (crates/protocol/src/revisions.rs), which a longer one is refused past. */
export const MAX_SHOWN = 1_200;

/** `text` cut to MAX_SHOWN characters. */
export const cutShown = (text: string): string => Array.from(text).slice(0, MAX_SHOWN).join("");
const cut = cutShown;

/** The words thread `id` is anchored to on the page: every piece marked with it, in order. */
export function anchorOf(sheet: ParentNode, id: string): string {
  const k = CSS.escape(id);
  return [...sheet.querySelectorAll(`[data-cm~="${k}"], [data-cm-at="${k}"]`)]
    .filter((el) => el.closest(".wv-lane") === null)
    .map((el) => el.textContent ?? "")
    .join("");
}

/** Thread `c` (its first comment) as the page shows it in `sheet`. */
export function shownThread(sheet: ParentNode, c: Comment): ShownThread {
  // its words as the card reads them, deleted words left out, a paragraph break as stetdoc writes it
  const words = piecesOf(c.blocks)
    .filter((p) => p.t !== "del")
    .map((p) => p.x)
    .join("")
    .trim()
    .split("\n")
    .join(" / ");
  return {
    author: cut(c.author),
    ...(c.at !== null && { at: cut(c.at) }),
    words: cut(words),
    anchor: cut(anchorOf(sheet, c.id)),
  };
}

const onPage = (el: Element) => el.closest(".wv-lane") === null;
const seen = (el: Element) => onPage(el) && el.closest(HIDDEN_IN_CHANGES) === null;

/** What `scope` shows now of `change` (the model gives its kind, author and place, by the key the marks carry);
 * null where no mark of it is drawn and seen. */
export function shownOf(scope: ParentNode, change: Change): ShownChange | null {
  const k = CSS.escape(change.key);
  const ids = new Set<number>();
  const marks: Element[] = [];
  for (const el of scope.querySelectorAll<HTMLElement>(`[data-c="${k}"]:not(.wn)`)) {
    if (!seen(el)) continue;
    marks.push(el);
    const id = Number(el.dataset["r"]);
    if (Number.isInteger(id) && id >= 0) ids.add(id);
  }
  // a block's own marks: its paragraph mark's (data-ck, their ids in data-mark) and, for a change of formatting, the
  // block it changed (data-cs, in data-ids), each list in the same order as its keys. A block's data-cs names every
  // change in it, for the margin's bar, by the change's first id: it shows only a formatting change's own id
  const lists: [string, string][] = [["ck", "mark"]];
  if (change.kind === "format") lists.push(["cs", "ids"]);
  for (const [keys, wids] of lists)
    for (const el of scope.querySelectorAll<HTMLElement>(`[data-${keys}~="${k}"]`)) {
      if (!seen(el)) continue;
      const ks = (el.dataset[keys] ?? "").split(" ");
      const ws = (el.dataset[wids] ?? "").split(" ");
      ks.forEach((x, i) => {
        const id = Number(ws[i]);
        if (x === change.key && Number.isInteger(id) && id >= 0) ids.add(id);
      });
    }
  if (ids.size === 0) return null;
  return {
    ids: [...ids].sort((a, b) => a - b),
    kind: change.kind,
    author: cut(change.author),
    ...(change.place !== null && { place: change.place }),
    // a change's own words: not those of a change inside it, not a move's source side, none for formatting, as the
    // host's ledger lists them
    text: change.kind === "format" ? "" : cut(wordsIn(marks)),
  };
}

/** The words whose innermost mark is one of `marks` (a change inside another keeps its own words; a move's source
 * side has none: stetdoc lists a move's words where it lands), in page order, leaving out what is hidden. */
function wordsIn(marks: readonly Element[]): string {
  let out = "";
  for (const m of marks) {
    if (m.classList.contains("r-mf")) continue;
    const walker = m.ownerDocument.createTreeWalker(m, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
      const parent = n.parentElement;
      if (parent === null || parent.closest(`${HIDDEN_IN_CHANGES}, .wn`) !== null) continue;
      // read once, with the mark it is innermost in
      if (parent.closest("[data-c]:not([data-fmt])") === m) out += n.textContent ?? "";
    }
  }
  return out;
}
