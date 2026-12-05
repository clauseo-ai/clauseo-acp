// Tab stops, which CSS has no way to draw: each tab element's width is worked out from where it starts on its line
// and the stop it reaches (the paragraph's own stops, the hanging indent, then the default stops), with right,
// centre and decimal stops measuring the words after them. A whole slice of paragraphs is measured together, in
// passes: every paragraph's first tab, then every second tab, each pass one read of the layout and then its writes,
// so a slice costs as many layouts as its busiest paragraph has tabs, never one per tab. It runs in the same task that
// puts the slice on the page, so the first paint already has every tab in place.
import type { TabStop } from "@clauseo/components/docx/model.ts";

/** Where the decimal point stands in the words after a tab, before the next tab: the text node and offset of the
 * first "." followed by a digit or ending the words, or null where they have none (they then end at the stop). */
function pointAfter(tab: HTMLElement): [Text, number] | null {
  const walker = document.createTreeWalker(tab.parentElement ?? tab, NodeFilter.SHOW_TEXT);
  walker.currentNode = tab;
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    const host = n.parentElement;
    if (host?.closest(".wt") !== null && host?.closest(".wt") !== tab) return null;
    const t = n as Text;
    const at = t.data.search(/[.]\d|[.]$/);
    if (at >= 0) return [t, at];
  }
  return null;
}

/** The words after a tab up to the next tab or the paragraph's end, on the tab's own line: their width in px; for
 * a decimal stop, their width up to the decimal point, so amounts line up on it. */
function segmentWidth(tab: HTMLElement, zoom: number, decimal = false): number {
  const range = document.createRange();
  range.setStartAfter(tab);
  if (decimal) {
    const point = pointAfter(tab);
    if (point !== null) {
      range.setEnd(point[0], point[1]);
      const rects = range.getClientRects();
      const first = rects[0];
      if (first === undefined) return 0;
      let right = first.right;
      for (const r of rects) if (Math.abs(r.top - first.top) < 2) right = Math.max(right, r.right);
      return (right - first.left) / zoom;
    }
  }
  let end: Node | null = tab.nextSibling;
  let last: Node = tab;
  while (
    end !== null &&
    !(
      end instanceof HTMLElement &&
      (end.classList.contains("wt") || end.tagName === "BR" || end.classList.contains("wm"))
    )
  ) {
    last = end;
    end = end.nextSibling;
  }
  if (last === tab) return 0;
  range.setEndAfter(last);
  const rects = range.getClientRects();
  const first = rects[0];
  if (first === undefined) return 0;
  let right = first.right;
  for (const r of rects) if (Math.abs(r.top - first.top) < 2) right = Math.max(right, r.right);
  return (right - first.left) / zoom;
}

type Job = {
  p: HTMLElement;
  tabs: HTMLElement[];
  stops: TabStop[];
  ml: number;
  ti: number;
  rtl: boolean;
  origin: number;
};

/** The stop a tab starting `x` px from the margin reaches, and its width. */
function widthAt(
  job: Job,
  x: number,
  every: number,
  tab: HTMLElement,
  zoom: number,
): { w: number; leader?: string } {
  let stop: TabStop | undefined = job.stops.find((s) => s.pos > x + 0.5 && s.align !== "bar");
  // the hanging indent stands as a stop, as Word sets it
  if (job.ti < 0 && x + 0.5 < job.ml && (stop === undefined || stop.pos > job.ml))
    stop = { pos: job.ml, align: "left" };
  if (stop === undefined) stop = { pos: (Math.floor(x / every) + 1) * every, align: "left" };
  let w = stop.pos - x;
  if (stop.align === "right" || stop.align === "decimal" || stop.align === "center") {
    const seg = segmentWidth(tab, zoom, stop.align === "decimal");
    w = stop.align === "center" ? w - seg / 2 : w - seg;
  }
  const out = { w: Math.max(0, Math.min(w, 2000)) };
  return stop.leader === undefined ? out : { ...out, leader: stop.leader };
}

/** Lays out the tabs of paragraphs `ps`, given the page's zoom and the file's default stop. */
export function layoutTabs(ps: readonly HTMLElement[], zoom: number, every: number): void {
  const jobs: Job[] = [];
  for (const p of ps) {
    const tabs = [...p.querySelectorAll<HTMLElement>(".wt")].filter((t) => t.closest(".wp") === p);
    if (tabs.length === 0) continue;
    const stops =
      p.dataset["tabs"] === undefined ? [] : (JSON.parse(p.dataset["tabs"]) as TabStop[]);
    jobs.push({
      p,
      tabs,
      stops,
      ml: Number.parseFloat(p.style.marginLeft) || 0,
      ti: Number.parseFloat(p.style.textIndent) || 0,
      rtl: p.style.direction === "rtl",
      origin: 0,
    });
  }
  if (jobs.length === 0) return;
  for (const j of jobs) for (const t of j.tabs) t.style.setProperty("width", "0px");
  for (let pass = 0; ; pass++) {
    const now = jobs.filter((j) => pass < j.tabs.length);
    if (now.length === 0) break;
    // reads: one layout for the whole pass
    const reads = now.map((j) => {
      if (pass === 0) {
        const box = j.p.getBoundingClientRect();
        j.origin = j.rtl ? box.right + j.ml * zoom : box.left - j.ml * zoom;
      }
      const t = j.tabs[pass]!;
      const r = t.getBoundingClientRect();
      // a tab the view hides has no box
      if (r.width === 0 && r.height === 0 && r.left === 0) return null;
      const x = (j.rtl ? j.origin - r.right : r.left - j.origin) / zoom;
      return { t, ...widthAt(j, x, every, t, zoom) };
    });
    // writes
    for (const r of reads) {
      if (r === null) continue;
      r.t.style.setProperty("width", `${r.w}px`);
      if (r.leader !== undefined) r.t.dataset["l"] = r.leader;
      else delete r.t.dataset["l"];
    }
  }
}
