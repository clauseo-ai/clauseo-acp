// The papers' chips in the composer's field (composer-papers.ts), drawn on the chip text the tokens hold: the overlay
// behind the words gives each its box (composer-tokens.ts, `.room-token[data-paper]`), and this layer over the words
// puts the paper's file type icon in the room before its name, the same 20 px icon its `@` row shows, in its file
// type's colour, and its remove × in the room after. The × is a real button, reached by Tab from the field, named
// "Remove Lease deed.pdf"; a press deletes the chip through the engine, so undo brings it back. Hovering a chip names
// its full path in the matter (the field's own tooltip). The field is described to assistive technology by the
// documents its chips name ("Document, Lease deed.pdf"), as a textarea can give its words no roles. It loads with the
// `@` menu's chunk, as the tokens do. Words typed before the chips move them on every keystroke: a draw that keeps the
// same chips (`placeChips`) places their icons and ×s on the elements, with no render; only a chip come or gone
// renders.
import { Fragment, useEffect, useId, useLayoutEffect, useRef } from "react";
import { IconCross } from "../icons/icons.tsx";
import { fileToneOf, fileTypeIcon } from "../icons/file-type.ts";
import { useThreadWords } from "../lib/words-thread.ts";
import type { MentionItem } from "./composer.tsx";
import type { FieldPapers } from "./composer-papers.ts";
import type { ChipLayout, ChipPlace } from "./composer-tokens.ts";

/** The icon's size and its inset from the chip's start; the ×'s button's size and its inset from the chip's end. */
const ICON = 20;
const ICON_IN = 4;
const CROSS = 20;
const CROSS_IN = 2;

type Shown = { p: ChipPlace; item: MentionItem; key: string };

/** The chips of `layout` this field knows, each keyed by its text and which of that text's chips it is, so words typed
 * before it move it, never mount it again. */
function shownOf(layout: ChipLayout | null, papers: FieldPapers): Shown[] {
  const seen = new Map<string, number>();
  return (layout?.places ?? []).flatMap((p) => {
    const item = papers.item(p.text);
    if (item === undefined || p.rects.length === 0) return [];
    const n = seen.get(p.text) ?? 0;
    seen.set(p.text, n + 1);
    return [{ p, item, key: `${p.text}#${n}` }];
  });
}

const px = (n: number) => `${n}px`;

/** Puts the layer over the tokens' overlay's box, and each chip's icon and × at its chip's first and last line. */
function place(
  el: HTMLElement,
  layout: ChipLayout,
  shown: readonly Shown[],
  icons: readonly (HTMLElement | null)[],
  crosses: readonly (HTMLElement | null)[],
): void {
  el.style.left = px(layout.box.left);
  el.style.top = px(layout.box.top);
  el.style.width = px(layout.box.width);
  el.style.height = px(layout.box.height);
  shown.forEach(({ p }, i) => {
    const first = p.rects[0]!;
    const last = p.rects[p.rects.length - 1]!;
    const icon = icons[i] ?? null;
    const x = crosses[i] ?? null;
    if (icon !== null) {
      icon.style.left = px(first.left + ICON_IN);
      icon.style.top = px(first.top + (first.height - ICON) / 2);
    }
    if (x !== null) {
      x.style.left = px(last.left + last.width - CROSS - CROSS_IN);
      x.style.top = px(last.top + (last.height - CROSS) / 2);
    }
  });
}

/** Where a draw that keeps the same chips is placed with no render: true when it was, false when the chips changed
 * (or none are drawn yet) and the layer must render. */
export type PlaceChips = (layout: ChipLayout) => boolean;

export function FieldChips({
  layout,
  papers,
  field,
  onRemove,
  onPlacer,
}: {
  /** Where the chips stand, and the tokens' overlay's box, which this layer takes; null before the first draw. */
  layout: ChipLayout | null;
  papers: FieldPapers;
  field: HTMLTextAreaElement;
  onRemove: (place: ChipPlace) => void;
  /** Given this layer's PlaceChips while it is mounted, and null as it goes. */
  onPlacer?: (place: PlaceChips | null) => void;
}) {
  const w = useThreadWords();
  const layer = useRef<HTMLDivElement>(null);
  const said = useId();
  const shown = shownOf(layout, papers);

  // hovering a chip names its full path in the matter, as the field's tooltip; anywhere else, none
  const live = useRef<Shown[]>([]);
  // the layout last drawn, the prop's or one placed with no render since, which a render for any other reason keeps
  const latest = useRef<ChipLayout | null>(null);
  useLayoutEffect(() => {
    latest.current = layout;
    live.current = shownOf(layout, papers);
  }, [layout, papers]);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const at = layer.current?.getBoundingClientRect();
      if (at === undefined) return;
      const x = e.clientX - at.left;
      const y = e.clientY - at.top;
      const hit = live.current.find(({ p }) =>
        p.rects.some(
          (r) => x >= r.left && x <= r.left + r.width && y >= r.top && y <= r.top + r.height,
        ),
      );
      if (hit === undefined) field.removeAttribute("title");
      else field.title = hit.item.text;
    };
    field.addEventListener("pointermove", move);
    return () => {
      field.removeEventListener("pointermove", move);
      field.removeAttribute("title");
    };
  }, [field]);

  // the field is described by the documents its chips name, while it has any
  const any = shown.length > 0;
  useEffect(() => {
    if (!any) return;
    const was = field.getAttribute("aria-describedby");
    field.setAttribute("aria-describedby", was === null ? said : `${was} ${said}`);
    return () => {
      if (was === null) field.removeAttribute("aria-describedby");
      else field.setAttribute("aria-describedby", was);
    };
  }, [any, field, said]);

  const icons = useRef<(HTMLElement | null)[]>([]);
  const crosses = useRef<(HTMLElement | null)[]>([]);
  // placed on the elements, as the tokens' own boxes are: where each stands changes as the words move
  useLayoutEffect(() => {
    const el = layer.current;
    const now = latest.current;
    if (el === null || now === null) return;
    place(el, now, live.current, icons.current, crosses.current);
  });
  // a draw that keeps the same chips, in the same order, is placed here with no render
  useLayoutEffect(() => {
    if (onPlacer === undefined) return;
    onPlacer((next) => {
      const el = layer.current;
      const now = shownOf(next, papers);
      const was = live.current;
      if (el === null || now.length === 0 || now.length !== was.length) return false;
      if (now.some((c, i) => c.key !== was[i]?.key)) return false;
      place(el, next, now, icons.current, crosses.current);
      latest.current = next;
      live.current = now;
      return true;
    });
    return () => onPlacer(null);
  });

  if (!any || layout === null) return null;
  return (
    <div ref={layer} className="room-field-chips">
      {shown.map(({ p, item, key }, i) => {
        const Icon = fileTypeIcon(item.label);
        return (
          <Fragment key={key}>
            <span
              aria-hidden="true"
              className="room-chip-icon"
              data-tone={fileToneOf(item.label)}
              ref={(n) => {
                icons.current[i] = n;
              }}
            >
              <Icon size={ICON} />
            </span>
            <button
              type="button"
              className="room-chip-x"
              aria-label={w.th("Remove {title}", { title: item.label })}
              data-testid="composer-chip-remove"
              ref={(n) => {
                crosses.current[i] = n;
              }}
              // the field keeps the focus and its caret: a press takes the chip away, as Backspace after it does
              onPointerDown={(e) => e.preventDefault()}
              // where it stands now, which a draw placed with no render may have moved
              onClick={() => onRemove(live.current[i]?.p ?? p)}
            >
              <IconCross size={12} />
            </button>
          </Fragment>
        );
      })}
      <span id={said} className="sr-only">
        {shown.map(({ item }) => w.th("Document, {name}", { name: item.label })).join(". ")}
      </span>
    </div>
  );
}
