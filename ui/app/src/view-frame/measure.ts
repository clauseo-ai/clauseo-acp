// Check mode's layout findings (frame.ts sends them as `measure`): labels that overlap, text past the left or right
// edge, text drawn too small to read, and a page with nothing on it. Read from the document as laid out.
import { cut, type MeasureReport } from "./protocol.ts";

/** A label's text in a report. */
const LABEL_MAX = 40;
/** The most of each finding a report holds. */
const MAX = { overlaps: 20, offEdge: 20, tiny: 10 } as const;
/** The labels compared pairwise, at most: past them the check stops looking. */
const LABELS_MAX = 600;
/** Two labels overlap past this area, in px². */
const AREA = 4;
/** The smallest size text is read at, in px. */
const TINY = 11;

type Label = { text: string; rects: DOMRect[]; flow: Element };

/** The nearest block (or SVG text) that holds `el`'s line: two text runs in one flow never count as overlapping. */
function flowOf(el: Element, view: Window, cache: Map<Element, Element>): Element {
  const known = cache.get(el);
  if (known !== undefined) return known;
  let at: Element = el;
  for (;;) {
    if (at.namespaceURI === "http://www.w3.org/2000/svg") {
      const text = at.closest("text");
      if (text !== null) break;
    }
    const display = view.getComputedStyle(at).display;
    if (!display.startsWith("inline") || at.parentElement === null) break;
    at = at.parentElement;
  }
  cache.set(el, at);
  return at;
}

/** The rendered font size of `el`'s text: an SVG text's scaled by its transform to the screen. */
function renderedSize(el: Element, view: Window): number {
  const size = Number.parseFloat(view.getComputedStyle(el).fontSize);
  if (!Number.isFinite(size)) return Number.POSITIVE_INFINITY;
  const svg = el as Partial<SVGGraphicsElement>;
  const ctm = typeof svg.getScreenCTM === "function" ? svg.getScreenCTM() : null;
  return ctm === null || ctm === undefined ? size : size * Math.hypot(ctm.a, ctm.b);
}

const visible = (r: DOMRect) => r.width > 0 && r.height > 0;

const overlap = (a: DOMRect, b: DOMRect) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** Every visible run of text, by its parent element, with its line boxes. */
function labelsOf(doc: Document, view: Window): Label[] {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const cache = new Map<Element, Element>();
  const labels: Label[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const text = node.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const parent = node.parentElement;
    if (text === "" || parent === null || parent.closest("script, style, noscript, template"))
      continue;
    if (view.getComputedStyle(parent).visibility === "hidden") continue;
    const range = doc.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter(visible);
    if (rects.length === 0) continue;
    labels.push({ text, rects, flow: flowOf(parent, view, cache) });
    if (labels.length >= LABELS_MAX) break;
  }
  return labels;
}

/** Whether the page draws a picture: an image, a canvas, a video or an SVG shape with an area. */
function hasGraphic(doc: Document): boolean {
  for (const el of doc.body.querySelectorAll(
    "img, canvas, video, svg path, svg rect, svg circle, svg line, svg polyline, svg polygon, svg ellipse",
  )) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 || r.height > 0) return true;
  }
  return false;
}

/** The report for the document as it is laid out now, `height` its content's height. */
export function measure(doc: Document, view: Window, height: number): MeasureReport {
  const width = view.innerWidth;
  const labels = labelsOf(doc, view);
  const overlaps: [string, string][] = [];
  outer: for (let i = 0; i < labels.length; i += 1) {
    const a = labels[i]!;
    for (let j = i + 1; j < labels.length; j += 1) {
      const b = labels[j]!;
      if (a.flow === b.flow || a.flow.contains(b.flow) || b.flow.contains(a.flow)) continue;
      if (a.rects.some((ra) => b.rects.some((rb) => overlap(ra, rb) > AREA))) {
        overlaps.push([cut(a.text, LABEL_MAX), cut(b.text, LABEL_MAX)]);
        if (overlaps.length >= MAX.overlaps) break outer;
      }
    }
  }
  const offEdge: string[] = [];
  const tiny: string[] = [];
  const seenTiny = new Set<Element>();
  for (const l of labels) {
    if (offEdge.length < MAX.offEdge && l.rects.some((r) => r.left < -0.5 || r.right > width + 0.5))
      offEdge.push(cut(l.text, LABEL_MAX));
  }
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null && tiny.length < MAX.tiny;) {
    const parent = node.parentElement;
    const text = node.textContent?.trim() ?? "";
    if (
      parent !== null &&
      text !== "" &&
      !seenTiny.has(parent) &&
      !parent.closest("script, style")
    ) {
      seenTiny.add(parent);
      if (renderedSize(parent, view) < TINY) tiny.push(cut(text, LABEL_MAX));
    }
    node = walker.nextNode();
  }
  return {
    width,
    height,
    scrollWidth: doc.documentElement.scrollWidth,
    overlaps,
    offEdge,
    tiny,
    blank: labels.length === 0 && !hasGraphic(doc),
  };
}
