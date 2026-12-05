// The papers' chips in the composer's field (composer-papers.ts), drawn on the chip text the tokens hold: the overlay
// behind the words gives each its box (composer-tokens.ts, `.room-token[data-paper]`), and this layer over the words
// puts the paper's file type icon in the room before its name, the same 20 px icon its `@` row shows, in its file
// type's colour, and its remove × in the room after. The × is a real button, reached by Tab from the field, named
// "Remove Lease deed.pdf"; a press deletes the chip through the engine, so undo brings it back. Hovering a chip names
// its full path in the matter (the field's own tooltip). The field is described to assistive technology by the
// documents its chips name ("Document, Lease deed.pdf"), as a textarea can give its words no roles. It loads with the
// `@` menu's chunk, as the tokens do.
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

type Shown = { p: ChipPlace; item: MentionItem };

export function FieldChips({
  layout,
  papers,
  field,
  onRemove,
}: {
  /** Where the chips stand, and the tokens' overlay's box, which this layer takes; null before the first draw. */
  layout: ChipLayout | null;
  papers: FieldPapers;
  field: HTMLTextAreaElement;
  onRemove: (place: ChipPlace) => void;
}) {
  const w = useThreadWords();
  const layer = useRef<HTMLDivElement>(null);
  const said = useId();
  const shown: Shown[] = (layout?.places ?? []).flatMap((p) => {
    const item = papers.item(p.text);
    return item === undefined || p.rects.length === 0 ? [] : [{ p, item }];
  });

  // hovering a chip names its full path in the matter, as the field's tooltip; anywhere else, none
  const live = useRef<Shown[]>([]);
  useEffect(() => {
    live.current = shown;
  });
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
    if (el === null || layout === null) return;
    const px = (n: number) => `${n}px`;
    el.style.left = px(layout.box.left);
    el.style.top = px(layout.box.top);
    el.style.width = px(layout.box.width);
    el.style.height = px(layout.box.height);
    shown.forEach(({ p }, i) => {
      const first = p.rects[0]!;
      const last = p.rects[p.rects.length - 1]!;
      const icon = icons.current[i] ?? null;
      const x = crosses.current[i] ?? null;
      if (icon !== null) {
        icon.style.left = px(first.left + ICON_IN);
        icon.style.top = px(first.top + (first.height - ICON) / 2);
      }
      if (x !== null) {
        x.style.left = px(last.left + last.width - CROSS - CROSS_IN);
        x.style.top = px(last.top + (last.height - CROSS) / 2);
      }
    });
  });

  if (!any || layout === null) return null;
  return (
    <div ref={layer} className="room-field-chips">
      {shown.map(({ p, item }, i) => {
        const Icon = fileTypeIcon(item.label);
        return (
          <Fragment key={`${p.text}@${p.start}`}>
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
              onClick={() => onRemove(p)}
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
