// What the margin says of a comment or a change: when, in the lane's words, its text, and its author's mark.
import type { Block } from "@clauseo/components/docx/model.ts";
import type { Lang } from "@clauseo/components/lib/display.ts";
import { clock } from "@clauseo/components/lib/words.ts";
import { localZone, stampOf } from "../../when.ts";

/** A w:date as the lane says it: "Today, 3:42 pm", else its day before its time; "" where the file has none. Word
 * writes the author's clock time labelled Z, so it is said unchanged, as the tracked changes' panel says it. */
export function whenOf(at: string | null, now: number, lang: Lang): string {
  if (at === null) return "";
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return "";
  const { time, day } = stampOf(t, now, localZone(), lang);
  // today, its clock time alone; another day, the day and month, short, as the approved design's notes say them
  if (day === "") return clock(lang, time);
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(t);
}

/** A piece of a comment's words: inserted, deleted, or plain. */
export type Piece = { x: string; t: "ins" | "del" | null };

/** A comment's words, a line per paragraph, with any tracked change in them kept apart. */
export function piecesOf(blocks: readonly Block[]): Piece[] {
  const out: Piece[] = [];
  for (const b of blocks) {
    if (b.k !== "p") continue;
    if (out.length > 0) out.push({ x: "\n", t: null });
    for (const x of b.r) {
      if (x.k !== "t" && x.k !== "ph" && x.k !== "tab") continue;
      const t = x.rev === undefined ? null : x.rev.t === "ins" || x.rev.t === "mt" ? "ins" : "del";
      const text = x.k === "tab" ? "\t" : x.x;
      const last = out[out.length - 1];
      if (last !== undefined && last.t === t) last.x += text;
      else out.push({ x: text, t });
    }
  }
  return out;
}

/** A comment's words as they read now (deleted words left out), for its name to a screen reader. */
export const wordsOf = (blocks: readonly Block[]): string =>
  piecesOf(blocks)
    .filter((p) => p.t !== "del")
    .map((p) => p.x)
    .join("")
    .trim();

/** A person's mark on their avatar: their name's first letter. */
export const initialsOf = (who: string): string => {
  const c = who.trim().codePointAt(0);
  return c === undefined ? "?" : String.fromCodePoint(c).toUpperCase();
};
