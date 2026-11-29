// The kit's helpers that work on the page (kit.ts puts them on window.clauseo): a table that sorts by its headings and
// filters by a field above it, tabs that switch their panels by click and by arrow keys, and a difference drawn as
// ins and del. Each takes the element it works on and the words it needs; it reads no globals.
import { diff, type DiffPart } from "./kit-text.ts";
import type { ViewLang } from "./protocol.ts";

/** The words the helpers say: the filter's label, and its line when nothing matches. */
export type KitWords = { filter: string; none: string };

export type TableOpts = {
  /** Sort by each heading (true), or by the headings at these column indexes. */
  sortable?: boolean | readonly number[];
  /** A field above the table that keeps the rows holding its words: true, or the field's label. */
  filter?: boolean | string;
};

export type TableHandle = {
  sort: (column: number, direction?: "ascending" | "descending") => void;
  filter: (words: string) => void;
};

const NUMBER = /^[-+]?[₹$€£]?\s*[\d,]*\.?\d+\s*%?$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;

/** A cell's value to sort by: its data-sort, else its words. */
const valueOf = (cell: Element | undefined): string =>
  (cell?.getAttribute("data-sort") ?? cell?.textContent ?? "").trim();

/** Compares two cells' values: as numbers when both are, as dates when both are ISO days, else as words. */
function compare(a: string, b: string, collator: Intl.Collator): number {
  if (NUMBER.test(a) && NUMBER.test(b)) {
    const n = (s: string) => Number.parseFloat(s.replace(/[^\d.+-]/g, ""));
    return n(a) - n(b);
  }
  if (ISO_DAY.test(a) && ISO_DAY.test(b)) return Date.parse(a) - Date.parse(b);
  return collator.compare(a, b);
}

/** Makes `el`, a table, sortable and filterable. */
export function table(
  el: HTMLTableElement,
  opts: TableOpts,
  lang: ViewLang,
  words: KitWords,
): TableHandle {
  const doc = el.ownerDocument;
  const collator = new Intl.Collator(lang === "hi" ? "hi-IN" : "en-IN", {
    numeric: true,
    sensitivity: "base",
  });
  // the heading row: the head's, else a first row of headings
  const first = el.querySelector<HTMLTableRowElement>(
    ":scope > thead > tr, :scope > tbody > tr, :scope > tr",
  );
  const head =
    el.querySelector<HTMLTableRowElement>(":scope > thead > tr") ??
    (first !== null && [...first.children].every((c) => c.tagName === "TH") ? first : null);
  const rows = () =>
    [...el.querySelectorAll<HTMLTableRowElement>(":scope > tbody > tr, :scope > tr")].filter(
      (r) => r !== head,
    );
  const cell = (r: HTMLTableRowElement, i: number) =>
    [...r.children].filter((c) => c.tagName === "TD" || c.tagName === "TH")[i];
  el.classList.add("cl-table");
  const headings = head === null ? [] : [...head.children].filter((c) => c.tagName === "TH");
  const sortBy = (column: number, direction: "ascending" | "descending" = "ascending") => {
    const sorted = rows().sort((a, b) =>
      compare(valueOf(cell(a, column)), valueOf(cell(b, column)), collator),
    );
    if (direction === "descending") sorted.reverse();
    for (const r of sorted) r.parentElement?.append(r);
    headings.forEach((h, i) => {
      if (h.hasAttribute("aria-sort"))
        h.setAttribute("aria-sort", i === column ? direction : "none");
    });
  };
  const sortable = opts.sortable ?? false;
  if (sortable !== false)
    headings.forEach((h, i) => {
      if (Array.isArray(sortable) && !sortable.includes(i)) return;
      const button = doc.createElement("button");
      button.type = "button";
      button.className = "cl-sort";
      button.append(...h.childNodes);
      h.append(button);
      h.setAttribute("aria-sort", "none");
      button.addEventListener("click", () =>
        sortBy(i, h.getAttribute("aria-sort") === "ascending" ? "descending" : "ascending"),
      );
    });
  let none: HTMLElement | null = null;
  const filterBy = (text: string) => {
    const want = text.trim().toLocaleLowerCase();
    let shown = 0;
    for (const r of rows()) {
      const keep = want === "" || (r.textContent ?? "").toLocaleLowerCase().includes(want);
      r.hidden = !keep;
      if (keep) shown += 1;
    }
    if (none !== null) none.hidden = shown > 0;
  };
  if (opts.filter !== undefined && opts.filter !== false) {
    const label = doc.createElement("label");
    label.className = "cl-filter";
    const name = doc.createElement("span");
    name.className = "cl-filter-label";
    name.textContent = typeof opts.filter === "string" ? opts.filter : words.filter;
    const input = doc.createElement("input");
    input.type = "search";
    input.className = "cl-field";
    input.addEventListener("input", () => filterBy(input.value));
    label.append(name, input);
    none = doc.createElement("p");
    none.className = "cl-quiet cl-none";
    none.setAttribute("role", "status");
    none.textContent = words.none;
    none.hidden = true;
    el.before(label);
    el.after(none);
  }
  return { sort: sortBy, filter: filterBy };
}

/** Tabs: `el` holds `.cl-tab` buttons and `.cl-panel` panels, one per tab in order. A click or an arrow key chooses. */
export function tabs(el: Element, first = 0): { choose: (i: number) => void } {
  const all = [...el.querySelectorAll<HTMLElement>(".cl-tab")];
  const panels = [...el.querySelectorAll<HTMLElement>(".cl-panel")];
  const list = all[0]?.parentElement;
  list?.setAttribute("role", "tablist");
  const base = `cl-tabs-${Math.random().toString(36).slice(2, 8)}`;
  const choose = (at: number) =>
    all.forEach((t, i) => {
      t.setAttribute("aria-selected", String(i === at));
      t.tabIndex = i === at ? 0 : -1;
      const p = panels[i];
      if (p !== undefined) p.hidden = i !== at;
    });
  all.forEach((t, i) => {
    t.setAttribute("role", "tab");
    t.id ||= `${base}-tab-${i}`;
    const p = panels[i];
    if (p !== undefined) {
      p.setAttribute("role", "tabpanel");
      p.id ||= `${base}-panel-${i}`;
      p.setAttribute("aria-labelledby", t.id);
      t.setAttribute("aria-controls", p.id);
    }
    t.addEventListener("click", () => choose(i));
    t.addEventListener("keydown", (e) => {
      const to =
        e.key === "ArrowRight"
          ? (i + 1) % all.length
          : e.key === "ArrowLeft"
            ? (i - 1 + all.length) % all.length
            : e.key === "Home"
              ? 0
              : e.key === "End"
                ? all.length - 1
                : -1;
      if (to < 0) return;
      e.preventDefault();
      choose(to);
      all[to]?.focus();
    });
  });
  choose(Math.min(Math.max(0, first), all.length - 1));
  return { choose };
}

/** The difference from `a` to `b` (kit-text.ts's diff), and, given `into`, drawn there as words, ins and del. */
export function diffInto(a: string, b: string, into?: Element): DiffPart[] {
  const parts = diff(a, b);
  if (into === undefined) return parts;
  const doc = into.ownerDocument;
  into.replaceChildren(
    ...parts.map((p) => {
      if (p.op === "same") return doc.createTextNode(p.text);
      const el = doc.createElement(p.op);
      el.className = p.op === "ins" ? "cl-ins" : "cl-del";
      el.textContent = p.text;
      return el;
    }),
  );
  return parts;
}
