// Where a Word file's pages fall on a page drawn as one continuous sheet, for the page numbers its header, footer or
// text asks for (PAGE, NUMPAGES, SECTIONPAGES) and the numbers in the margin. Word works pages out as it lays them out;
// here the laid-out blocks are stacked into each section's text height as Word fills pages: whole lines, at least two
// lines of a paragraph kept on either side of a break, a table's rows kept whole, every explicit break obeyed, a
// continuous section going on on the same page. A header stands at its section's start and so takes its first page's
// number; a footer at its end takes its last. Close to Word's count, not its exact layout: measured against Word, the
// same page count on 9 of the kit's 11 long files, one over on a table-heavy study whose fifth page Word fills to 4 px
// of its foot, one short on a judgment where Word keeps headings with what follows.
import { formatNumber } from "@clauseo/components/docx/numfmt.ts";
import type { Panel } from "./panels.ts";

const px = (v: string) => Number.parseFloat(v) || 0;

/** The stacked pages: how many, each section's first and last, the page of each page-number field, and where each
 * page after the first begins (sheet px, unzoomed, from `top`). */
type Stack = {
  total: number;
  first: number[];
  last: number[];
  at: Map<HTMLElement, number>;
  starts: number[];
};

export function stackPages(panels: readonly Panel[], zoom: number, top: number): Stack {
  let page = 0;
  let used = 0;
  const first: number[] = [];
  const last: number[] = [];
  const starts: number[] = [];
  const at = new Map<HTMLElement, number>();
  // a new page, starting at viewport y
  const newPage = (y: number) => {
    page += 1;
    used = 0;
    if (page > 1) starts.push((y - top) / zoom);
  };
  for (const [i, { body, s }] of panels.entries()) {
    const room = Math.max(s.page.h - s.page.mt - s.page.mb, 100);
    // in a pane narrower than the page the lines are shorter and more of them: heights at the page's own width
    const text = Math.max(s.page.w - s.page.ml - s.page.mr, 1);
    const k = Math.min(body.getBoundingClientRect().width / zoom / text, 1) || 1;
    if (i === 0 || !s.continuous) newPage(body.getBoundingClientRect().top);
    first.push(page);
    for (const el of body.children) {
      if (!(el instanceof HTMLElement) || el.getClientRects().length === 0) continue;
      const box = el.getBoundingClientRect();
      if (el.hasAttribute("data-page") && used > 0) newPage(box.top);
      const h = (box.height / zoom) * k;
      const breaks = [...el.querySelectorAll<HTMLElement>(".wpm[data-kind='break']")].map(
        (m) => m.getBoundingClientRect().top,
      );
      if (breaks.length > 0) {
        // a page break inside the block: the words after it start a page (the mark stands where they begin)
        const start = page;
        let from = box.top;
        for (const y of breaks) {
          used += ((y - from) / zoom) * k;
          newPage(y);
          from = y;
        }
        used += ((box.bottom - from) / zoom) * k;
        for (const f of el.querySelectorAll<HTMLElement>(".wpg")) {
          const y = f.getBoundingClientRect().top;
          at.set(f, start + breaks.filter((b) => b <= y).length);
        }
        continue;
      }
      for (const f of el.querySelectorAll<HTMLElement>(".wpg")) at.set(f, page);
      if (used + h <= room) used += h;
      else if (el.tagName === "TABLE") {
        // rows whole
        for (const row of (el as HTMLTableElement).rows) {
          const r = row.getBoundingClientRect();
          const rh = (r.height / zoom) * k;
          if (used + rh > room && used > 0) newPage(r.top);
          used += rh;
        }
      } else {
        const cs = getComputedStyle(el);
        const line = px(cs.lineHeight) || 16;
        const pad = px(cs.paddingTop) + px(cs.marginTop);
        const lines = Math.max(
          Math.round((h - pad - px(cs.paddingBottom) - px(cs.marginBottom)) / line),
          1,
        );
        let fit = Math.floor((room - used - pad) / line);
        // two lines at least on each side, or the paragraph goes over whole
        if (lines - fit === 1) fit -= 1;
        if (fit < 2 || lines < 4) {
          if (used > 0) newPage(box.top);
          used += h;
        } else {
          newPage(box.top + ((pad + fit * line) / k) * zoom);
          used = (lines - fit) * line + px(cs.paddingBottom);
        }
        // a block taller than a page goes on over as many as it fills
        let y = box.bottom - (used / k) * zoom;
        while (used > room) {
          used -= room;
          y += (room / k) * zoom;
          page += 1;
          starts.push((y - top) / zoom);
        }
      }
    }
    last.push(page);
  }
  return { total: page, first, last, at, starts };
}

/** Fills every page-number field under the sheet; nothing to do where there is none. */
export function numberPages(panels: readonly Panel[], zoom: number): void {
  if (!panels.some((p) => p.el.querySelector(".wpg") !== null)) return;
  const { total, first, last, at } = stackPages(panels, zoom, 0);
  for (const [i, { el, s }] of panels.entries()) {
    const start = s.pgStart;
    // a section that restarts its numbering counts from its own start
    const shown = (n: number) => (start === undefined ? n : start + (n - (first[i] ?? 1)));
    const fmt = s.pgFmt;
    for (const f of el.querySelectorAll<HTMLElement>(".wpg")) {
      const inHead = f.closest(".wv-head") !== null;
      const inFoot = f.closest(".wv-foot") !== null;
      const what = f.dataset["what"];
      // a count is plain digits unless its own switch says otherwise; a page number takes its section's format
      const n =
        what === "numpages"
          ? total
          : what === "sectionpages"
            ? (last[i] ?? 1) - (first[i] ?? 1) + 1
            : shown(
                inHead ? (first[i] ?? 1) : inFoot ? (last[i] ?? 1) : (at.get(f) ?? first[i] ?? 1),
              );
      const own = what === "page" ? fmt : undefined;
      f.textContent = formatNumber(n, f.dataset["fmt"] ?? own ?? "decimal");
    }
  }
}
