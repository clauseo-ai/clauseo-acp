// Skills and connectors' row on the rail's foot, one line before Settings' gear: the shelf glyph and the place's name,
// its count ("9 skills, 6 connectors") under the pointer and to assistive technology, and a yellow dot on the glyph,
// "New", until the lawyer first opens it. Whether it was opened is kept by seen.ts.
import "./library-entry.css";
import { Icon, type IconProps } from "@clauseo/components/icons/icon.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { lb } from "@clauseo/components/lib/words-library.ts";

/** The place, on the rail: two books on a shelf and one leaning. */
export function IconLibrary(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 3.5h3v13h-3zM8 5.5h3v11H8z" vectorEffect="non-scaling-stroke" />
      <path d="M12.75 6.25l2.9-.78 2.85 10.63-2.9.78z" vectorEffect="non-scaling-stroke" />
    </Icon>
  );
}

export function LibraryRow({
  note,
  current,
  fresh,
  onOpen,
}: {
  note: string;
  current: boolean;
  fresh: boolean;
  onOpen: () => void;
}) {
  const { lang } = useDisplay();
  const isNew = lb(lang, "New");
  return (
    <div className="lib-entry">
      <button
        type="button"
        className="room-matter-row"
        aria-current={current ? "page" : undefined}
        title={note === "" ? undefined : note}
        data-testid="library-entry"
        onClick={onOpen}
      >
        <span className="lib-entry-icon">
          <IconLibrary size={16} />
          {fresh && <span className="lib-new" title={isNew} />}
        </span>
        <span className="room-matter-name lib-entry-name">{lb(lang, "Skills and connectors")}</span>
        {(note !== "" || fresh) && (
          <span className="sr-only">
            {[note, fresh ? isNew : ""].filter((x) => x !== "").join(", ")}
          </span>
        )}
      </button>
    </div>
  );
}
