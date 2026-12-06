// The sheet's sections: one panel per section of the file, each with its own page width and margins from where it
// starts (a landscape schedule stands wide), its header where one starts to apply and its footer where one stops
// (docx/sections.ts), its columns where it is short enough to balance without moving words as the rest builds, and
// pictures anchored to its page placed once the page is laid out.
import type { Block, Page as PageSize, Section } from "@clauseo/components/docx/model.ts";
import { buildBlock, type Env } from "./build.ts";

/** A section balanced into columns at most this many blocks long: a longer one reads in one column, in order, since
 * columns over a page with no end would send the reader down and back up the whole section. */
export const COLUMNS_UP_TO = 60;

export type Panel = { el: HTMLElement; body: HTMLElement; s: Section };

/** A section's panel, its body empty; its header and footer built now, or, with `later`, handed over as tasks to
 * run a slice at a time (render/page.ts), so a reload is never one long task. */
export function panelOf(s: Section, env: Env, later?: (task: () => void) => void): Panel {
  const fill = (box: HTMLElement, blocks: readonly Block[]) => {
    const build = () => box.append(...blocks.map((b) => buildBlock(b, env)));
    if (later === undefined) build();
    else later(build);
  };
  const el = document.createElement("div");
  el.className = "wv-panel";
  // the section's own page width, whatever width the pane gives it
  el.dataset["w"] = String(Math.round(s.page.w));
  const body = document.createElement("div");
  body.className = "wv-sbody";
  if (s.cols > 1 && s.to - s.from <= COLUMNS_UP_TO) {
    body.style.setProperty("column-count", String(s.cols));
    body.style.setProperty("column-gap", `${s.gap}px`);
    if (s.sep) body.style.setProperty("column-rule", "1px solid #000000");
    body.dataset["cols"] = String(s.cols);
  } else if (s.cols > 1) body.dataset["cols"] = "one";
  if (s.header !== null) {
    const head = document.createElement("div");
    head.className = "wv-head";
    // the header stands from its own distance below the page's edge, in the top margin, and pushes the text down
    // only where it is taller than that margin, as Word sets it
    head.style.setProperty("margin-top", `${s.page.hd - s.page.mt}px`);
    head.style.setProperty("min-height", `${Math.max(s.page.mt - s.page.hd, 0)}px`);
    fill(head, s.header);
    el.append(head);
  }
  el.append(body);
  if (s.footer !== null) {
    const foot = document.createElement("div");
    foot.className = "wv-foot";
    foot.style.setProperty("margin-bottom", `${s.page.fd - s.page.mb}px`);
    foot.style.setProperty("min-height", `${Math.max(s.page.mb - s.page.fd, 0)}px`);
    fill(foot, s.footer);
    el.append(foot);
  }
  return { el, body, s };
}

/** A panel's width and margins at `width` (null: its own): narrowed, its margins give up their share first (to 24 px
 * each) and then the text's width, so the words stay at a size that reads. */
export function geometry(el: HTMLElement, page: PageSize, width: number | null): void {
  const w = width === null ? page.w : Math.min(page.w, width);
  let { ml, mr } = page;
  const excess = page.w - w;
  if (excess > 0 && ml + mr > 0) {
    ml = Math.max(24, ml - (excess * page.ml) / (page.ml + page.mr));
    mr = Math.max(24, mr - (excess * page.mr) / (page.ml + page.mr));
  }
  const s = el.style;
  s.setProperty("width", `${w}px`);
  s.setProperty("padding", `${page.mt}px ${mr}px ${page.mb}px ${ml}px`);
  s.setProperty("--wv-margin", `${ml}px`);
  s.setProperty("--wv-mr", `${mr}px`);
  s.setProperty("--wv-mt", `${page.mt}px`);
  s.setProperty("direction", page.rtl ? "rtl" : "ltr");
}

/** Places every picture or box anchored to its page (or its margin) in `sheet`: from the top of the page it stands on,
 * the panel's top or the last page mark above it, by its offset. `marks` are the page marks' tops down the sheet,
 * unzoomed. Read all, then write all: one layout. */
export function placeAnchored(sheet: HTMLElement, marks: readonly number[], zoom: number): void {
  const els = [...sheet.querySelectorAll<HTMLElement>("[data-ypage]")];
  if (els.length === 0) return;
  const top = sheet.getBoundingClientRect();
  const at = els.map((el) => {
    const host = el.offsetParent;
    const panel = el.closest<HTMLElement>(".wv-panel");
    if (!(host instanceof HTMLElement) || panel === null) return null;
    const h = host.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    const hostTop = (h.top - top.top) / zoom;
    const panelTop = (p.top - top.top) / zoom;
    // the page's top edge: the panel's own for its first page; for a later one, a top margin above where that
    // page's words start (its mark)
    const mt = Number.parseFloat(panel.style.getPropertyValue("--wv-mt")) || 0;
    let pageTop = panelTop;
    let words = panelTop;
    for (const m of marks)
      if (m > panelTop + 1 && m <= hostTop + 1) {
        pageTop = m - mt;
        words = m;
      }
    // the one page drawn continuously has no top margin between pages: a float that Word puts in a later page's top
    // margin stands at that page's first line instead, never over the page before
    const y0 = Number(el.dataset["ypage"]) + (el.dataset["yfrom"] === "margin" ? mt : 0);
    const y = words > panelTop ? Math.max(y0, words - pageTop) : y0;
    const pad = Number.parseFloat(panel.style.paddingLeft) || 0;
    const x = Number(el.dataset["xpage"]) + (el.dataset["xfrom"] === "page" ? 0 : pad);
    return { el, top: pageTop + y - hostTop, left: x - (h.left - p.left) / zoom };
  });
  for (const a of at) {
    if (a === null) continue;
    a.el.style.setProperty("top", `${Math.round(a.top)}px`);
    if (a.el.dataset["xpage"] !== undefined)
      a.el.style.setProperty("left", `${Math.round(a.left)}px`);
    a.el.dataset["placed"] = "";
  }
}
