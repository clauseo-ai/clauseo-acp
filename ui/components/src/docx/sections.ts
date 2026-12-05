// The body's sections: each section's page (width, orientation, margins) applies from where it starts, with its
// columns; and its header and footer, decided for one continuous page. Word prints a header at the top of every page
// and a footer at the foot; a continuous page has no pages to repeat them on, so a header is drawn where it starts to
// apply and a footer where it stops applying. At a section's start that is its first page's header: the first-page
// header where the section has one (w:titlePg), else its default one; a section that names none goes on with the one
// before, as Word links them. A section that starts on the same page (continuous) draws no header. At a section's end
// it is its default footer (the one its last page carries; the first-page one where it has no other), drawn unless the
// next section goes on with the same one on the same page or a later one. Even-page variants have no page to stand on
// and are not drawn.
import type { Block, Page, Section } from "./model.ts";
import { tw } from "./props.ts";
import { child, kids, val, type El } from "./xml.ts";

type Kind = "default" | "first" | "even";
type Refs = Record<Kind, string | undefined>;

const clamp = (v: number | undefined, lo: number, hi: number, d: number) =>
  v === undefined || !Number.isFinite(v) ? d : Math.min(Math.max(v, lo), hi);

/** A section's page from its w:sectPr. */
export function pageOf(sect: El | undefined, tab: number): Page {
  const pgSz = child(sect, "w:pgSz");
  const pgMar = child(sect, "w:pgMar");
  // the width as written: Word draws w:w even when w:orient says landscape and the sizes are portrait ones
  const w = clamp(tw(pgSz?.a["w:w"]), 200, 3000, 816);
  const h = clamp(tw(pgSz?.a["w:h"]), 200, 4000, 1056);
  const mt = clamp(tw(pgMar?.a["w:top"]), 0, 600, 96);
  const mb = clamp(tw(pgMar?.a["w:bottom"]), 0, 600, 96);
  // margins that leave the words no room (each may be up to 600 px, a page as little as 200) give up their share,
  // so the text keeps at least 48 px of the page's width
  let ml = clamp(tw(pgMar?.a["w:left"]), 0, 600, 96);
  let mr = clamp(tw(pgMar?.a["w:right"]), 0, 600, 96);
  if (ml + mr > w - 48) {
    const k = Math.max(w - 48, 0) / (ml + mr);
    ml *= k;
    mr *= k;
  }
  return {
    w,
    h,
    ml,
    mr,
    mt: Math.abs(mt),
    mb: Math.abs(mb),
    hd: clamp(tw(pgMar?.a["w:header"]), 0, 600, 48),
    fd: clamp(tw(pgMar?.a["w:footer"]), 0, 600, 48),
    rtl: child(sect, "w:bidi") !== undefined,
    tab,
  };
}

/** A section's page numbering: where it restarts, and the list format its numbers take. */
function pageNumbers(el: El | undefined): { pgStart?: number; pgFmt?: string } {
  const start = Number(el?.a["w:start"]);
  const fmt = el?.a["w:fmt"];
  return {
    ...(Number.isFinite(start) &&
      start >= 0 &&
      el?.a["w:start"] !== undefined && { pgStart: Math.min(start, 99999) }),
    ...(fmt !== undefined && fmt !== "decimal" && { pgFmt: fmt }),
  };
}

const on = (el: El | undefined) =>
  el !== undefined && !["0", "false", "off"].includes(el.a["w:val"] ?? "");

/** The sections of a body of `count` blocks, given where its sections end, its final w:sectPr, and a reader that
 * walks a header or footer's relationship id into its blocks (once per part) and returns them with the part's name. */
export async function readSections(
  ends: readonly { at: number; sect: El }[],
  last: El | undefined,
  count: number,
  tab: number,
  story: (rid: string) => Promise<{ part: string; blocks: Block[] } | null>,
): Promise<Section[]> {
  const all = [...ends, { at: count - 1, sect: last }];
  const heads: Refs = { default: undefined, first: undefined, even: undefined };
  const feet: Refs = { default: undefined, first: undefined, even: undefined };
  const blocks = new Map<string, Block[]>();
  const read = async (
    refs: Refs,
    sect: El | undefined,
    n: "w:headerReference" | "w:footerReference",
  ) => {
    for (const ref of kids(sect, n)) {
      const kind = (ref.a["w:type"] ?? "default") as Kind;
      if (kind !== "default" && kind !== "first" && kind !== "even") continue;
      const got = await story(ref.a["r:id"] ?? "");
      refs[kind] = got?.part;
      if (got !== null) blocks.set(got.part, got.blocks);
    }
  };
  const rows: {
    s: Omit<Section, "header" | "footer">;
    head: string | undefined;
    foot: string | undefined;
  }[] = [];
  let from = 0;
  for (const [i, end] of all.entries()) {
    const sect = end.sect;
    await read(heads, sect, "w:headerReference");
    await read(feet, sect, "w:footerReference");
    const title = on(child(sect, "w:titlePg"));
    const cols = child(sect, "w:cols");
    const n = Math.min(Math.max(Number(cols?.a["w:num"] ?? "1") || 1, 1), 6);
    const to = Math.max(Math.min(end.at + 1, count), from);
    rows.push({
      s: {
        page: pageOf(sect, tab),
        from,
        to,
        cols: n,
        gap: clamp(tw(cols?.a["w:space"]), 0, 200, 48),
        sep: cols?.a["w:sep"] === "1" || cols?.a["w:sep"] === "true",
        continuous: i > 0 && val(sect, "w:type") === "continuous",
        ...pageNumbers(child(sect, "w:pgNumType")),
      },
      head: title ? heads.first : heads.default,
      foot: feet.default ?? (title ? feet.first : undefined),
    });
    from = to;
  }
  let shownHead: string | undefined;
  return rows.map((row, i) => {
    let header: Block[] | null = null;
    if (!row.s.continuous && row.head !== undefined && row.head !== shownHead)
      header = blocks.get(row.head) ?? null;
    if (!row.s.continuous) shownHead = row.head;
    const next = rows[i + 1];
    const goesOn = next !== undefined && (next.s.continuous || next.foot === row.foot);
    const footer = !goesOn && row.foot !== undefined ? (blocks.get(row.foot) ?? null) : null;
    return { ...row.s, header, footer };
  });
}
