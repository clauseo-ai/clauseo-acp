// Which changes the page draws: the indexes (in Doc.changes) its marks carry (a run's data-c, a paragraph's or row's
// data-cs, a paragraph mark's data-ck). A change in a part the view doesn't draw (a first-page or even-page header, the
// words of a comment) carries none, so it is never the change in hand: nothing is decided that the lawyer can't see.
export function drawnIds(scope: ParentNode): Set<number> {
  const out = new Set<number>();
  for (const el of scope.querySelectorAll<HTMLElement>("[data-c], [data-cs], [data-ck]")) {
    // a comment's own words, in the lane, are not the page
    if (el.closest(".wv-lane") !== null) continue;
    for (const v of [el.dataset["c"], el.dataset["cs"], el.dataset["ck"]])
      if (v !== undefined) for (const i of v.split(" ")) if (i !== "") out.add(Number(i));
  }
  return out;
}
