// Which changes the page draws: the w:ids its marks carry (a run's data-r, a paragraph's or row's data-ids, a
// paragraph mark's data-mark). A change in a part the view doesn't draw (a first-page or even-page header, the words of
// a comment) carries none, so it is never the change in hand: nothing is decided that the lawyer can't see.
export function drawnIds(scope: ParentNode): Set<number> {
  const out = new Set<number>();
  for (const el of scope.querySelectorAll<HTMLElement>("[data-r], [data-ids], [data-mark]")) {
    // a comment's own words, in the lane, are not the page
    if (el.closest(".wv-lane") !== null) continue;
    for (const v of [el.dataset["r"], el.dataset["ids"], el.dataset["mark"]])
      if (v !== undefined) for (const id of v.split(" ")) if (id !== "") out.add(Number(id));
  }
  return out;
}
