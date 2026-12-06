// Which changes the lawyer can see on the page now: the keys (model.ts's Change.key) of the changes whose own words
// are drawn and not hidden in the Changes view under the filter. A change in a part the view doesn't draw (a
// first-page or even-page header, the words of a comment) carries no mark at all; one whose words the filter hides
// (someone else's deletion, or everything inside one) has marks no one sees. Neither is ever a step: nothing is
// decided that the lawyer can't see.

/** What hides words in the Changes view, as word-view.css hides them: the filter's marks (render/filter.ts) among
 * them. */
export const HIDDEN_IN_CHANGES =
  "[hidden], [data-off].r-del, [data-off].r-mf, tr.r-row-del[data-off], .wp[data-gone-off], .wp[data-joined]";

/** Whether `el` shows something of its own: words not hidden inside it, or a picture, an equation or an object. */
function shows(el: HTMLElement): boolean {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    if ((n.textContent ?? "").trim() === "") continue;
    const parent = n.parentElement;
    if (parent !== null && parent.closest(HIDDEN_IN_CHANGES) === null) return true;
  }
  for (const x of el.querySelectorAll<HTMLElement>("img, svg, math, .wobj, .wph"))
    if (x.closest(HIDDEN_IN_CHANGES) === null) return true;
  return false;
}

/** The keys of the changes whose own words (or pictures) can be seen now. A change marked only on its paragraph,
 * row or table (a change of its formatting, a paragraph mark) is seen where that block is. */
export function visibleKeys(scope: ParentNode): Set<string> {
  const out = new Set<string>();
  const marked = new Set<string>();
  const page = (el: Element) => el.closest(".wv-lane") === null;
  // (a list number's data-c is its label, not a change)
  for (const el of scope.querySelectorAll<HTMLElement>("[data-c]:not(.wn)")) {
    if (!page(el)) continue;
    const k = el.dataset["c"] ?? "";
    marked.add(k);
    if (el.closest(HIDDEN_IN_CHANGES) === null && shows(el)) out.add(k);
  }
  for (const el of scope.querySelectorAll<HTMLElement>("[data-cs], [data-ck]")) {
    if (!page(el) || el.closest(HIDDEN_IN_CHANGES) !== null) continue;
    for (const v of [el.dataset["cs"], el.dataset["ck"]])
      if (v !== undefined) for (const k of v.split(" ")) if (k !== "" && !marked.has(k)) out.add(k);
  }
  return out;
}

/** Every key the page carries a mark of, seen or not (for counting what it draws at all). */
export function drawnIds(scope: ParentNode): Set<string> {
  const out = new Set<string>();
  for (const el of scope.querySelectorAll<HTMLElement>("[data-c]:not(.wn), [data-cs], [data-ck]")) {
    if (el.closest(".wv-lane") !== null) continue;
    for (const v of [el.dataset["c"], el.dataset["cs"], el.dataset["ck"]])
      if (v !== undefined) for (const k of v.split(" ")) if (k !== "") out.add(k);
  }
  return out;
}
