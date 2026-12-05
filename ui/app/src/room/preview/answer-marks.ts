// An answer's marks in a document (decision record 0068): pressing an answer's link into a paper gathers every link
// that answer makes into the same paper, each passage numbered once in the order the answer first links it, the
// pressed link's passage in hand. A number pressed in the preview goes back to its sentence: the answer's first link
// to that passage, scrolled to the middle of the conversation and focused, found again by the answer's entry id, so a
// row drawn again since still answers. A link with no words (a page alone) is no passage.
import { loose } from "./pdf/match.ts";
import type { AnswerMark } from "./view.ts";

/** How long a link gone back to stands in the relied tone. */
const MARKED_MS = 1600;

/** What a press from an answer's link brings: its passages, the one in hand, and the way back to each. */
export type AnswerMarks = {
  readonly marks: readonly AnswerMark[];
  readonly hand: number;
  /** Goes back to passage `n`'s sentence; false when its answer is not on the page (another conversation is open). */
  readonly onMark: (n: number) => boolean;
};

/** The answer's links into `path`, each with its passage's number (0 for a link with no words), and the passages. */
function numbered(
  answer: Element,
  path: string,
): { links: Map<HTMLElement, number>; marks: AnswerMark[] } {
  const links = new Map<HTMLElement, number>();
  const marks: AnswerMark[] = [];
  const known = new Map<string, number>();
  for (const a of answer.querySelectorAll<HTMLElement>('a[data-clauseo="link"][data-paper]')) {
    if (a.dataset["paper"] !== path) continue;
    const words = a.dataset["words"] ?? "";
    const page = a.dataset["page"] === undefined ? undefined : Number(a.dataset["page"]);
    if (loose(words) === "") {
      links.set(a, 0);
      continue;
    }
    const key = `${page ?? ""}\u0000${loose(words)}`;
    let n = known.get(key);
    if (n === undefined) {
      n = marks.length + 1;
      known.set(key, n);
      marks.push({
        n,
        words,
        ...(page === undefined || !Number.isSafeInteger(page) ? {} : { page }),
      });
    }
    links.set(a, n);
  }
  return { links, marks };
}

/** The marks a press of `from`, a link into `path`, brings; null for a link outside an answer or with no words. */
export function answerMarks(from: HTMLElement, path: string): AnswerMarks | null {
  const answer = from.closest<HTMLElement>("[data-entry-id]");
  const id = answer?.dataset["entryId"];
  if (answer === null || id === undefined) return null;
  const { links, marks } = numbered(answer, path);
  const hand = links.get(from) ?? 0;
  if (hand === 0) return null;
  const doc = from.ownerDocument;
  return {
    marks,
    hand,
    onMark: (n) => {
      const now = doc.querySelector(`[data-entry-id="${CSS.escape(id)}"]`);
      if (now === null) return false;
      const back = [...numbered(now, path).links].find(([, k]) => k === n)?.[0];
      if (back === undefined) return false;
      back.scrollIntoView({ block: "center" });
      back.focus({ preventScroll: true });
      // the sentence's link takes the relied tone a moment, so the eye finds it (thread.css)
      back.dataset["marked"] = "";
      window.setTimeout(() => delete back.dataset["marked"], MARKED_MS);
      return true;
    },
  };
}
