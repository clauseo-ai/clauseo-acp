// A floating picture or text box drawn as Word places it. Wrapped to a side, it floats there from the top of its
// paragraph, at its offset from the column; on a line of its own it stands at the paragraph's start, aligned or offset;
// behind or in front of the text it is taken out of the flow and set at its offset from its paragraph, or, anchored to
// the page or the margin, from the top of the page it stands on (render/panels.ts's placeAnchored, after layout).
import type { Float, Page, ParaFmt } from "@clauseo/components/docx/model.ts";

/** Lays `el` (w by h px) out as `fl` says, inside a paragraph of look `pf` on a page `page`. */
export function floatAs(el: HTMLElement, fl: Float, w: number, pf: ParaFmt, page: Page): void {
  const s = el.style;
  const [dt, dr, db, dl] = fl.dist;
  const ml = pf.ml ?? 0;
  const column = page.w - page.ml - page.mr - ml - (pf.mr ?? 0);
  // the offset from the paragraph's own left edge
  const fromPara = fl.xFrom === "page" ? fl.x - page.ml - ml : fl.x - ml;
  el.classList.add("wfl");
  el.dataset["wrap"] = fl.wrap;
  if (fl.wrap === "left" || fl.wrap === "right") {
    s.setProperty("float", fl.wrap);
    const down = fl.yFrom === "para" || fl.yFrom === "line" ? Math.max(fl.y, 0) : 0;
    s.setProperty("margin-top", `${down + dt}px`);
    s.setProperty("margin-bottom", `${db}px`);
    if (fl.wrap === "left") {
      s.setProperty("margin-left", `${fl.hAlign === undefined ? Math.max(fromPara, 0) : 0}px`);
      s.setProperty("margin-right", `${dr}px`);
    } else {
      s.setProperty(
        "margin-right",
        `${fl.hAlign === undefined ? Math.max(column - fromPara - w, 0) : 0}px`,
      );
      s.setProperty("margin-left", `${dl}px`);
    }
    return;
  }
  if (fl.wrap === "block") {
    s.setProperty("display", "block");
    s.setProperty(
      "margin-top",
      `${(fl.yFrom === "para" || fl.yFrom === "line" ? Math.max(fl.y, 0) : 0) + dt}px`,
    );
    s.setProperty("margin-bottom", `${db}px`);
    if (fl.hAlign === "center") s.setProperty("margin-inline", "auto");
    else if (fl.hAlign === "right") s.setProperty("margin-left", "auto");
    else s.setProperty("margin-left", `${fl.hAlign === "left" ? 0 : Math.max(fromPara, 0)}px`);
    return;
  }
  // behind or in front of the text: out of the flow
  s.setProperty("position", "absolute");
  s.setProperty("z-index", fl.wrap === "behind" ? "-1" : "2");
  if (fl.hAlign === "center") {
    s.setProperty("left", "50%");
    s.setProperty("transform", "translateX(-50%)");
  } else if (fl.hAlign === "right") s.setProperty("right", "0px");
  else if (fl.hAlign === "left") s.setProperty("left", "0px");
  if (fl.yFrom === "page" || fl.yFrom === "margin") {
    // set once the page is laid out: until then it waits unseen, so it never shows in a wrong place
    el.dataset["ypage"] = String(fl.y);
    el.dataset["yfrom"] = fl.yFrom;
    if (fl.hAlign === undefined) {
      el.dataset["xpage"] = String(fl.x);
      el.dataset["xfrom"] = fl.xFrom;
    }
    s.setProperty("top", "0px");
    return;
  }
  s.setProperty("top", `${fl.y}px`);
  if (fl.hAlign === undefined) s.setProperty("left", `${fromPara}px`);
}

/** A picture cropped as the file crops it: the whole picture, scaled so the part kept fills `w` by `h`, in a frame
 * that shows that part alone. */
export function cropped(
  img: HTMLImageElement,
  crop: readonly [number, number, number, number],
  w: number,
  h: number,
): HTMLElement {
  const [l, t, r, b] = crop;
  const frame = document.createElement("span");
  frame.className = "wcrop";
  frame.style.setProperty("width", `${w}px`);
  frame.style.setProperty("aspect-ratio", `${w} / ${h}`);
  const fw = 1 / Math.max(1 - l - r, 0.02);
  const fh = 1 / Math.max(1 - t - b, 0.02);
  img.style.setProperty("width", `${fw * 100}%`);
  img.style.setProperty("height", `${fh * 100}%`);
  img.style.setProperty("max-width", "none");
  img.style.setProperty("left", `${-l * fw * 100}%`);
  img.style.setProperty("top", `${-t * fh * 100}%`);
  img.style.removeProperty("aspect-ratio");
  frame.append(img);
  return frame;
}
