// Where a floating picture or text box stands: Word anchors it to a paragraph and places it by its horizontal and
// vertical position (an alignment, or an offset from the column, margin, page or paragraph) and wraps text round it
// (square, tight, through, top and bottom, or none, behind or in front of the text). This turns DrawingML's wp:anchor
// and a VML shape's style into the model's Float, and a picture's crop (a:srcRect) into its four fractions.
import type { Float } from "./model.ts";
import { child, kids, type El } from "./xml.ts";

const EMU = 9525;
const px = (v: string | undefined) => {
  const n = Number(v ?? "0") / EMU;
  return Number.isFinite(n) ? Math.max(Math.min(n, 4000), -4000) : 0;
};

/** The model's Float for a wp:anchor. */
export function floatOf(anchor: El, w: number): Float {
  const a = anchor.a;
  const ph = child(anchor, "wp:positionH");
  const pv = child(anchor, "wp:positionV");
  const hAlign = textOf(child(ph, "wp:align"));
  const vAlign = textOf(child(pv, "wp:align"));
  const x = px(textOf(child(ph, "wp:posOffset")));
  const y = px(textOf(child(pv, "wp:posOffset")));
  const hFrom = ph?.a["relativeFrom"] ?? "column";
  const vFrom = pv?.a["relativeFrom"] ?? "paragraph";
  const dist: [number, number, number, number] = [
    px(a["distT"]),
    px(a["distR"]),
    px(a["distB"]),
    px(a["distL"]),
  ];
  let wrap: Float["wrap"] = a["behindDoc"] === "1" ? "behind" : "front";
  const wrapEl = kids(anchor).find((k) => k.n.startsWith("wp:wrap"));
  if (wrapEl?.n === "wp:wrapTopAndBottom") wrap = "block";
  else if (wrapEl !== undefined && wrapEl.n !== "wp:wrapNone") {
    const side = wrapEl.a["wrapText"] ?? "bothSides";
    // the text takes the side named; the picture floats to the other
    if (side === "left") wrap = "right";
    else if (side === "right") wrap = "left";
    else if (hAlign === "right" || hAlign === "outside") wrap = "right";
    else if (hAlign === "center") wrap = "block";
    else if (hAlign === "left" || hAlign === "inside") wrap = "left";
    else wrap = x + w / 2 > 300 ? "right" : "left";
  }
  return {
    wrap,
    x,
    y,
    xFrom:
      hFrom === "page"
        ? "page"
        : hFrom === "character"
          ? "char"
          : hFrom === "margin" || hFrom === "leftMargin"
            ? "margin"
            : "column",
    yFrom:
      vFrom === "page"
        ? "page"
        : vFrom === "margin" || vFrom === "topMargin"
          ? "margin"
          : vFrom === "line"
            ? "line"
            : "para",
    ...(hAlign === "left" || hAlign === "center" || hAlign === "right" ? { hAlign } : {}),
    ...(hAlign === "inside"
      ? { hAlign: "left" as const }
      : hAlign === "outside"
        ? { hAlign: "right" as const }
        : {}),
    ...(vAlign === "top" || vAlign === "center" || vAlign === "bottom" ? { vAlign } : {}),
    dist,
  };
}

const textOf = (el: El | undefined): string | undefined =>
  el === undefined
    ? undefined
    : el.c
        .filter((c): c is string => typeof c === "string")
        .join("")
        .trim();

/** A VML shape placed outside the text's flow (style position:absolute), as a Float; null for one in line. */
export function vmlFloat(style: string | undefined): Float | null {
  if (style === undefined || !/position:\s*absolute/i.test(style)) return null;
  const get = (k: string) =>
    new RegExp(`(?:^|;)\\s*${k}:\\s*([^;]+)`, "i").exec(style)?.[1]?.trim();
  const len = (v: string | undefined) => {
    const m = /^(-?[\d.]+)(pt|px|in|cm|mm)?$/.exec(v ?? "");
    if (m === null) return 0;
    const n = Number(m[1]);
    const f =
      m[2] === "in"
        ? 96
        : m[2] === "cm"
          ? 96 / 2.54
          : m[2] === "mm"
            ? 96 / 25.4
            : m[2] === "px"
              ? 1
              : 4 / 3;
    return Math.max(Math.min(n * f, 4000), -4000);
  };
  const z = Number(get("z-index") ?? "0");
  const hRel = get("mso-position-horizontal-relative");
  const vRel = get("mso-position-vertical-relative");
  const h = get("mso-position-horizontal");
  const v = get("mso-position-vertical");
  return {
    wrap: z < 0 ? "behind" : "front",
    x: len(get("margin-left") ?? get("left")),
    y: len(get("margin-top") ?? get("top")),
    xFrom: hRel === "page" ? "page" : hRel === "margin" ? "margin" : "column",
    yFrom:
      vRel === "page" ? "page" : vRel === "margin" ? "margin" : vRel === "line" ? "line" : "para",
    ...(h === "left" || h === "center" || h === "right" ? { hAlign: h } : {}),
    ...(v === "top" || v === "center" || v === "bottom" ? { vAlign: v } : {}),
    dist: [0, 0, 0, 0],
  };
}

/** A picture's crop from its a:srcRect: left, top, right and bottom as fractions of the whole; undefined for none. */
export function cropOf(blipFill: El | undefined): [number, number, number, number] | undefined {
  const r = child(blipFill, "a:srcRect");
  if (r === undefined) return undefined;
  const f = (k: string) => {
    const n = Number(r.a[k] ?? "0") / 100_000;
    return Number.isFinite(n) ? Math.min(Math.max(n, -1), 0.95) : 0;
  };
  const c: [number, number, number, number] = [f("l"), f("t"), f("r"), f("b")];
  return c.every((v) => v === 0) || c[0] + c[2] >= 0.98 || c[1] + c[3] >= 0.98 ? undefined : c;
}
