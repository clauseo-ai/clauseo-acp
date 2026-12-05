// The margin lane's places: each card stands level with the words it belongs to, cards never overlap, and the card in
// hand stands exactly at its words while the others make room above and below it, as Word's balloons do. Measured
// from the page as laid out and written as transforms, outside React, so a relayout never re-renders the lane.

const GAP = 8;

/** The element a comment's card stands beside: its range's first words, else its mark. */
export function commentAnchor(sheet: HTMLElement, id: string): HTMLElement | null {
  const q = CSS.escape(id);
  return (
    sheet.querySelector<HTMLElement>(`[data-cm~="${q}"]`) ??
    sheet.querySelector<HTMLElement>(`[data-cm-at="${q}"]`)
  );
}

/** The first element a change is drawn in: a run it covers, else the paragraph or table it is on. */
export function changeAnchor(sheet: HTMLElement, ids: readonly number[]): HTMLElement | null {
  for (const id of ids) {
    const el = sheet.querySelector<HTMLElement>(`[data-r="${id}"]`);
    if (el !== null && el.getClientRects().length > 0) return el;
  }
  for (const id of ids) {
    const el = sheet.querySelector<HTMLElement>(`[data-ids~="${id}"], [data-mark="${id}"]`);
    if (el !== null && el.getClientRects().length > 0) return el;
  }
  return null;
}

/** Places the lane's cards (each with data-anchor naming its anchor's key) beside their anchors. */
export function placeCards(
  lane: HTMLElement,
  anchors: ReadonlyMap<string, HTMLElement | null>,
  inHand: string | null,
): void {
  const top = lane.getBoundingClientRect().top;
  const cards = [...lane.querySelectorAll<HTMLElement>(":scope > .wv-card")];
  const items = cards
    .map((el) => {
      const a = anchors.get(el.dataset["anchor"] ?? "");
      const r = a?.getClientRects()[0];
      return {
        el,
        want: r === undefined ? -1 : r.top - top - 6,
        h: el.offsetHeight,
        key: el.dataset["anchor"] ?? "",
      };
    })
    .filter((x) => {
      x.el.hidden = x.want < 0;
      return x.want >= 0;
    })
    .sort((a, b) => a.want - b.want);
  const at = new Map<HTMLElement, number>();
  const pin = items.findIndex((x) => x.key === inHand);
  if (pin < 0) {
    let floor = 0;
    for (const x of items) {
      const y = Math.max(x.want, floor);
      at.set(x.el, y);
      floor = y + x.h + GAP;
    }
  } else {
    const p = items[pin]!;
    at.set(p.el, p.want);
    let ceiling = p.want - GAP;
    for (let i = pin - 1; i >= 0; i--) {
      const x = items[i]!;
      const y = Math.min(x.want, ceiling - x.h);
      at.set(x.el, y);
      ceiling = y - GAP;
    }
    let floor = p.want + p.h + GAP;
    for (let i = pin + 1; i < items.length; i++) {
      const x = items[i]!;
      const y = Math.max(x.want, floor);
      at.set(x.el, y);
      floor = y + x.h + GAP;
    }
  }
  // last, top to bottom: no card above the lane's top, none over the one before it, whatever the pins asked
  let floor = 0;
  for (const x of items) {
    const y = Math.max(at.get(x.el) ?? x.want, floor);
    at.set(x.el, y);
    floor = y + x.h + GAP;
  }
  for (const [el, y] of at) el.style.setProperty("transform", `translateY(${Math.round(y)}px)`);
}
