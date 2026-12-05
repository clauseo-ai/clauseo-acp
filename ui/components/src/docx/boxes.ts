// Paragraphs Word draws in one bordered box: next to each other, with the same borders and the same indents. The box's
// top border is drawn once above the first, its bottom once below the last, and between them only the between
// border, if the paragraphs have one; their spacing before the first and after the last falls outside the box.
import type { Block, ParaFmt } from "./model.ts";

const keyOf = (pf: ParaFmt | undefined): string | null =>
  pf?.bd === undefined || Object.keys(pf.bd).length === 0
    ? null
    : JSON.stringify([pf.bd, pf.ml ?? 0, pf.mr ?? 0, pf.ti ?? 0]);

/** Marks each paragraph's place in its box, through table cells too. */
export function boxes(blocks: readonly Block[], pfmts: readonly ParaFmt[]): void {
  let run: Extract<Block, { k: "p" }>[] = [];
  let key: string | null = null;
  const close = () => {
    if (run.length > 1)
      run.forEach((p, i) => {
        p.box = i === 0 ? "first" : i === run.length - 1 ? "last" : "middle";
      });
    run = [];
    key = null;
  };
  for (const b of blocks) {
    if (b.k !== "p") {
      close();
      for (const row of b.rows) for (const cell of row.cells) boxes(cell.blocks, pfmts);
      continue;
    }
    delete b.box;
    const k = keyOf(pfmts[b.pf]);
    if (k === null || k !== key || b.pageBefore === true) close();
    if (k !== null) {
      run.push(b);
      key = k;
    }
  }
  close();
}
