// The margin lane's places: each card stands level with the words it belongs to, cards never overlap, and the card in
// hand stands exactly at its words while the others make room above and below it, as Word's balloons do. Measured
// from the page as laid out and written as transforms, outside React, so a relayout never re-renders the lane.

const GAP = 8;

/** Every comment's anchor, the element its card stands beside (its range's first words, else its mark), found in one
 * pass over the page, so laying out a lane of many threads reads the page once. */
export function commentAnchors(sheet: HTMLElement): Map<string, HTMLElement> {
  const words = new Map<string, HTMLElement>();
  const marks = new Map<string, HTMLElement>();
  for (const el of sheet.querySelectorAll<HTMLElement>("[data-cm], [data-cm-at]")) {
    for (const id of (el.dataset["cm"] ?? "").split(" "))
      if (id !== "" && !words.has(id)) words.set(id, el);
    const at = el.dataset["cmAt"];
    if (at !== undefined && !marks.has(at)) marks.set(at, el);
  }
  for (const [id, el] of marks) if (!words.has(id)) words.set(id, el);
  return words;
}

/** The first element the change keyed `k` (model.ts's Change.key, escaped for a selector) is drawn in: a run it
 * covers, else the paragraph or table it is on, or its paragraph mark. */
export function changeAnchor(sheet: HTMLElement, k: string): HTMLElement | null {
  for (const sel of [`[data-c="${k}"]`, `[data-cs~="${k}"], [data-ck~="${k}"]`]) {
    const el = sheet.querySelector<HTMLElement>(sel);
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

const FLAG_STEP = 22;

/** Folded, in a narrow pane: places each flag (a note's or the change in hand's, with data-anchor naming its anchor's
 * key) in the page's right margin level with its words, a step below the one before where two would touch, and the
 * card opened from a flag over the page just under it, inside the page's width. The lane is then a layer over the
 * page that takes no room of its own. */
export function placeFlags(
  lane: HTMLElement,
  sheet: HTMLElement,
  anchors: ReadonlyMap<string, HTMLElement | null>,
  open: string | null,
): void {
  const box = lane.getBoundingClientRect();
  const page = sheet.getBoundingClientRect();
  const right = page.right - box.left;
  const flags = [...lane.querySelectorAll<HTMLElement>(":scope > .wv-flag")]
    .map((el) => {
      const r = anchors.get(el.dataset["anchor"] ?? "")?.getClientRects()[0];
      return { el, want: r === undefined ? -1 : r.top - box.top };
    })
    .filter((x) => {
      x.el.hidden = x.want < 0;
      return x.want >= 0;
    })
    .sort((a, b) => a.want - b.want);
  const at = new Map<string, number>();
  let floor = -Infinity;
  for (const x of flags) {
    const y = Math.max(x.want, floor);
    floor = y + FLAG_STEP;
    at.set(x.el.dataset["anchor"] ?? "", y);
    x.el.style.setProperty("left", `${Math.round(right - x.el.offsetWidth - 6)}px`);
    x.el.style.setProperty("top", `${Math.round(y)}px`);
  }
  const card = lane.querySelector<HTMLElement>(":scope > .wv-card[data-float]");
  if (card === null) return;
  const y = open === null ? undefined : at.get(open);
  card.hidden = y === undefined;
  if (y === undefined) return;
  const left = Math.max(page.left - box.left + 8, right - card.offsetWidth - 6);
  card.style.setProperty("left", `${Math.round(left)}px`);
  card.style.setProperty("transform", `translateY(${Math.round(y + FLAG_STEP)}px)`);
}
