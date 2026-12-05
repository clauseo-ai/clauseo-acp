// The page numbers a Word file's header, footer or text asks for (PAGE, NUMPAGES, SECTIONPAGES), on a page drawn as
// one continuous sheet. Word works them out as it lays out pages; here the laid-out blocks are stacked into each
// section's text height as Word fills pages: whole lines, at least two lines of a paragraph kept on either side of a
// break, a table's rows kept whole, every explicit break obeyed, a continuous section going on on the same page. A
// header stands at its section's start and so takes its first page's number; a footer at its end takes its last.
// Close to Word's count, not its exact layout: measured against Word, the same page count on most of the kit's long
// files, one short on a 29-page judgment where Word keeps headings with what follows.
import { formatNumber } from "@clauseo/components/docx/numfmt.ts";
import type { Panel } from "./panels.ts";

const px = (v: string) => Number.parseFloat(v) || 0;

/** Fills every page-number field under the sheet; nothing to do where there is none. */
export function numberPages(panels: readonly Panel[], zoom: number): void {
  const fields = panels.flatMap((p) => [...p.el.querySelectorAll<HTMLElement>(".wpg")]);
  if (fields.length === 0) return;
  let page = 0;
  let used = 0;
  const first: number[] = [];
  const last: number[] = [];
  const at = new Map<HTMLElement, number>();
  for (const [i, { body, s }] of panels.entries()) {
    const room = Math.max(s.page.h - s.page.mt - s.page.mb, 100);
    // in a pane narrower than the page the lines are shorter and more of them: heights at the page's own width
    const text = Math.max(s.page.w - s.page.ml - s.page.mr, 1);
    const k = Math.min(body.getBoundingClientRect().width / zoom / text, 1) || 1;
    if (i === 0 || !s.continuous) {
      page += 1;
      used = 0;
    }
    first.push(page);
    const newPage = () => {
      page += 1;
      used = 0;
    };
    for (const el of body.children) {
      if (!(el instanceof HTMLElement) || el.getClientRects().length === 0) continue;
      if (el.hasAttribute("data-page") && used > 0) newPage();
      const box = el.getBoundingClientRect();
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
          newPage();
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
          const rh = (row.getBoundingClientRect().height / zoom) * k;
          if (used + rh > room && used > 0) newPage();
          used += rh;
        }
      } else {
        const cs = getComputedStyle(el);
        const line = px(cs.lineHeight) || 16;
        const top = px(cs.paddingTop) + px(cs.marginTop);
        const lines = Math.max(
          Math.round((h - top - px(cs.paddingBottom) - px(cs.marginBottom)) / line),
          1,
        );
        let fit = Math.floor((room - used - top) / line);
        // two lines at least on each side, or the paragraph goes over whole
        if (lines - fit === 1) fit -= 1;
        if (fit < 2 || lines < 4) {
          if (used > 0) newPage();
          used += h;
        } else {
          newPage();
          used = (lines - fit) * line + px(cs.paddingBottom);
        }
        while (used > room) {
          used -= room;
          page += 1;
        }
      }
    }
    last.push(page);
  }
  const total = page;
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
