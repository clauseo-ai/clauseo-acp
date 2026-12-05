// An equation on the page: built element by element from its MathML tree (docx/math.ts), never parsed from markup,
// and never more than MAX_ELEMENTS elements, however many the file's runs would make: past that, its words stand in.
import type { MathNode } from "@clauseo/components/docx/math.ts";

const MATHML = "http://www.w3.org/1998/Math/MathML";
const MAX_ELEMENTS = 5000;

export function mathEl(m: MathNode, display: boolean): Element {
  let made = 0;
  const words = (n: MathNode): string => (n.x ?? "") + (n.c ?? []).map(words).join("");
  const make = (n: MathNode): Element => {
    const el = document.createElementNS(MATHML, made++ < MAX_ELEMENTS ? n.t : "mtext");
    if (made > MAX_ELEMENTS) {
      el.append(words(n));
      return el;
    }
    for (const [k, v] of Object.entries(n.a ?? {})) el.setAttribute(k, v);
    if (n.x !== undefined) el.append(n.x);
    for (const c of n.c ?? []) el.append(make(c));
    return el;
  };
  const root = document.createElementNS(MATHML, "math");
  root.setAttribute("class", "wmath");
  if (display) {
    root.setAttribute("display", "block");
    root.setAttribute("displaystyle", "true");
  }
  root.append(make(m));
  return root;
}
