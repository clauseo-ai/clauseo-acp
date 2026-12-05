// The page's width in the pane: the zoom that fits it (and the margin lane, where it shows), and the narrower width
// it takes where even the least readable zoom leaves it too wide.
import type { Doc } from "@clauseo/components/docx/model.ts";

const LANE_WIDE = 240;
const LANE_NARROW = 152;
/** The least zoom the page is drawn at: below it the words are too small to read, so the page narrows instead. */
const READABLE = 0.8;

/** The zoom that fits the page (and the lane, where it shows) in the desk's width, and the narrower width the page
 * takes where even the readable zoom leaves it too wide (null: its own). */
export function fitOf(
  desk: HTMLElement,
  doc: Doc,
  lane: boolean,
): { zoom: number; width: number | null } {
  const compact = desk.closest("[data-compact]") !== null;
  const room = Math.max(
    desk.clientWidth - 24 - (lane ? (compact ? LANE_NARROW : LANE_WIDE) + 12 : 0),
    160,
  );
  // the widest section fits: a landscape schedule stands wide, and the portrait pages beside it no wider
  const widest = Math.max(...doc.sections.map((s) => s.page.w), doc.page.w);
  const z = room / widest;
  if (z >= READABLE) return { zoom: Math.min(z, compact ? 1 : 1.25), width: null };
  return { zoom: READABLE, width: Math.floor(room / READABLE) };
}
