// The cleaner: what the frame's starter (frame.ts) takes out of an agent's page before it writes it. The page's own
// scripts and styles stay (a view is made of them, and the frame's policy holds them to the frame); everything that
// would load, frame, navigate, submit or ask for a password goes. Parsed with DOMParser, which runs nothing.

/** Elements removed with everything in them; and every password field (sweep). */
const REMOVED = [
  "meta",
  "link",
  "base",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "portal",
  "fencedframe",
];

/** Attributes removed wherever they stand: a form's address and target, a button's, a link's target, a frame's
 * document, a link's ping, autofocus. */
const ATTRIBUTES: readonly [selector: string, attribute: string][] = [
  ["form[action]", "action"],
  ["form[target]", "target"],
  ["[formaction]", "formaction"],
  ["[formtarget]", "formtarget"],
  ["a[target], area[target]", "target"],
  ["[srcdoc]", "srcdoc"],
  ["[ping]", "ping"],
  // a field that takes the focus as the page loads would pull the lawyer's focus into the frame unasked
  ["[autofocus]", "autofocus"],
];

/** A page as the starter writes it: the head's and the body's markup, and the attributes of <html> and <body>. */
export type CleanPage = {
  head: string;
  body: string;
  htmlAttrs: [string, string][];
  bodyAttrs: [string, string][];
};

/** The <html> attributes a page keeps: the frame sets its own lang, theme and direction. */
const HTML_KEEP = new Set(["class"]);

/** `html`, cleaned. `parse` is the window's DOMParser (a test's happy-dom one). */
export function clean(html: string, parser: DOMParser): CleanPage {
  const doc = parser.parseFromString(html, "text/html");
  const sweep = (root: ParentNode) => {
    for (const el of root.querySelectorAll(REMOVED.join(","))) el.remove();
    // a password field, its type in any case
    for (const el of root.querySelectorAll("input"))
      if (el.getAttribute("type")?.trim().toLowerCase() === "password") el.remove();
    for (const [selector, attribute] of ATTRIBUTES)
      for (const el of root.querySelectorAll(selector)) el.removeAttribute(attribute);
  };
  sweep(doc);
  // a template's content is its own document fragment: clean it the same way
  for (const t of doc.querySelectorAll("template")) sweep((t as HTMLTemplateElement).content);
  const attrs = (el: Element, keep: (name: string) => boolean): [string, string][] =>
    [...el.attributes].filter((a) => keep(a.name)).map((a) => [a.name, a.value]);
  return {
    head: doc.head.innerHTML,
    body: doc.body.innerHTML,
    htmlAttrs: attrs(doc.documentElement, (name) => HTML_KEEP.has(name)),
    // inline handlers stay, as the page's scripts do: `<body onload="draw()">` is the page's own code
    bodyAttrs: attrs(doc.body, () => true),
  };
}
