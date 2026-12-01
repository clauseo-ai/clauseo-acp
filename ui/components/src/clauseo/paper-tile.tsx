import type { FocusEvent, KeyboardEvent, MouseEvent, PointerEvent, ReactElement } from "react";
import { useRef, type ComponentType } from "react";
import type { FileTone } from "../icons/file-type.ts";
import type { IconProps } from "../icons/icon.tsx";
import { Button } from "../ui/button.tsx";
import { Chip } from "../ui/chip.tsx";
import { Tooltip } from "../ui/tooltip.tsx";
import { useWords } from "../lib/words.ts";
import { langOfText } from "../lib/script.ts";
import { useCarded, useDraftHolders, useInHand, type Target } from "./hand.ts";
import { useWide } from "./layout.ts";
import { useMiddleCut } from "./middle-cut.ts";
import {
  citationsOf,
  citedPapers,
  isLatinOnly,
  pbWords,
  shortTitle,
  type CitedRole,
  type Paper,
  type PaperBookPlace,
  type TileState,
} from "./matter.ts";
import { useMatter } from "./matter-context.ts";
import { useRoom } from "./room-scope.ts";
import { Say } from "./say.tsx";
import { Heading } from "./heading.tsx";

export type PaperTileProps = {
  /** The paper's id, "dates" for the accepted list of dates, or the prepared draft's id. */
  id: string;
  state: TileState;
  /** What stands where a paper book page would: the paper's pages, "1 to 12", or a word such as "Note", or one of
   * Clauseo's own, "Dates", "Draft". Optional: left out, the tile shows its title alone, as a file known only by its
   * name. */
  numeral?: PaperBookPlace;
  /** The short title, in the language. */
  title: string;
  /** What the tile says beyond its visible words, for assistive technology: its role in words, or what a press
   * does. Its visible numeral, title and chip are its name. */
  label?: string;
  /** A sighted hint, where the room gives one, on hover. */
  hint?: string;
  /** A sighted hint shown on hover and on keyboard focus alike, in the tooltip, in place of `hint`: for a tile whose
   * press does something its face doesn't say, such as opening the paper in Word. `label` carries it for assistive
   * technology. */
  tip?: string;
  /** Whether a press puts its excerpt card in hand: papers the answer cites, with an excerpt. */
  card?: boolean;
  /** For the prepared draft: a press turns to it. */
  onTurn?: () => void;
  /** Versions: the paper at an earlier time. gone, it wasn't in the matter yet; touched, that version changed it. */
  era?: "gone" | "touched" | undefined;
  /** Optional: test ids for the e2e specs: on the face, the button a press lands on. */
  testIds?: { face?: string };
  /** Optional: a second, quiet press under the face, where the room gives one: a Word document's Tracked changes. The
   * face's press stays the tile's main act. */
  action?: { label: string; onPress: () => void; testId?: string };
  /** Optional: the paper's file type's glyph (fileTypeIcon), at 24 px on the tile's top line, above its title. Hidden
   * from assistive technology: the file's name says its type. */
  fileIcon?: ComponentType<IconProps>;
  /** Optional: the colour of the glyph's tab (fileToneOf), on an uncited tile: Word blue, PDF red, Excel green,
   * PowerPoint orange; neutral, or left out, the glyph keeps the quiet ink. On a dimmed tile (`away`) the colour dims
   * with it (wall.css). */
  fileTone?: FileTone;
  /** Optional: the title is a file's name, in two lines at most: a name too long for them loses letters from its
   * middle, never its end, so its extension shows. Its whole name stays in the face's text; pair it with a `tip` that
   * shows it whole to the eye. */
  fileName?: boolean;
  /** Optional: what a press of the face does, in words on the face, under the title: Open in Word. */
  cue?: string;
  /** Optional: a file or folder the room lists but Clauseo doesn't read (only online, or a folder it couldn't open),
   * dimmed, with why in these words on the face under the title, in the cue's place. Its face does nothing and says
   * so (aria-disabled) yet keeps the focus, so its tip still shows; give it no `onTurn`, `card` or `action`. */
  away?: string;
};

/** A file's name on its tile, in two lines at most, cut in its middle past them (middle-cut.ts). A cut name is for
 * the eye; assistive technology reads the whole name. */
function FileName({
  id,
  name,
  lang,
}: {
  id: string | undefined;
  name: string;
  lang: string | undefined;
}) {
  const shown = useRef<HTMLSpanElement>(null);
  const whole = useRef<HTMLSpanElement>(null);
  useMiddleCut(shown, whole, name);
  return (
    <span className="tile-title tile-name" id={id} lang={lang}>
      <span className="tile-name-text" ref={shown} />
      <span className="sr-only" ref={whole} />
    </span>
  );
}

/** One paper on the wall. Uncited it lies flat; cited it fills with its role's colour and stays lit. Hover lifts it
 * 1 px; in hand (pointed at, focused, tapped) it comes forward toward the work; under its card it stays on the wall
 * and its own words step out. */
export function PaperTile({
  fileIcon: FileIcon,
  fileTone,
  id,
  state,
  numeral,
  title,
  label,
  hint,
  tip,
  card = false,
  onTurn,
  era,
  testIds,
  action,
  fileName = false,
  cue,
  away,
}: PaperTileProps) {
  const w = useWords();
  const wide = useWide();
  const room = useRoom();
  const { hand, nodes } = room;
  const target: Target = { kind: "paper", id };
  const inHand = useInHand(hand, target);
  const carded = useCarded(hand, target, wide);
  const draft = useDraftHolders(hand);
  const lifted = inHand || (state === "prepared" && draft.size > 0);

  const onPointerEnter = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "touch") return;
    if (card) hand.point(e.currentTarget, target, "tile");
    if (state === "prepared") hand.holdDraft("tile", true);
  };
  const onPointerLeave = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "touch") return;
    if (card) hand.leave();
    if (state === "prepared") hand.holdDraft("tile", false);
  };
  const onFocus = (e: FocusEvent<HTMLButtonElement>) => {
    if (card && e.currentTarget.matches(":focus-visible"))
      hand.focusOn(e.currentTarget, target, "tile");
  };
  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (away !== undefined) return;
    if (onTurn !== undefined) onTurn();
    else if (card) hand.press(e.currentTarget, target, "tile", e.detail === 0);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "Escape" && card) hand.leave();
  };

  const latin = w.lang === "hi" && isLatinOnly(title);
  return (
    <li
      className="tile"
      id={room.id(`paper-${id}`)}
      ref={nodes.keep("tile", id)}
      data-state={state}
      data-hand={lifted ? "" : undefined}
      data-carded={carded ? "" : undefined}
      data-era={era}
      data-act={action === undefined ? undefined : ""}
      data-away={away === undefined ? undefined : ""}
      data-file={FileIcon === undefined || fileTone === "neutral" ? undefined : fileTone}
      inert={era === "gone" ? true : undefined}
      aria-hidden={era === "gone" ? true : undefined}
    >
      {wrapTip(
        tip,
        <button
          type="button"
          data-testid={testIds?.face}
          ref={nodes.keep("face", id, card)}
          className={card ? "tile-face card-trigger" : "tile-face"}
          aria-describedby={label === undefined ? undefined : room.id(`paper-${id}-more`)}
          aria-disabled={away === undefined ? undefined : true}
          title={tip === undefined ? hint : undefined}
          data-card={card ? `paper:${id}` : undefined}
          onPointerEnter={onPointerEnter}
          onPointerLeave={onPointerLeave}
          onFocus={onFocus}
          onBlur={card ? hand.leave : undefined}
          onClick={onClick}
          onKeyDown={onKeyDown}
        >
          {numeral !== undefined && (
            <span className="tile-no">
              {"word" in numeral ? (
                <span className="tile-num" data-word="">
                  {numeral.word}
                </span>
              ) : (
                <>
                  <span className="tile-num">{numeral.from}</span>
                  {numeral.to !== numeral.from && (
                    <span className="tile-to">{w.t("to {n}", { n: numeral.to })}</span>
                  )}
                </>
              )}
            </span>
          )}
          {FileIcon !== undefined && <FileIcon size={24} className="tile-glyph" />}
          {fileName ? (
            <FileName
              id={action === undefined ? undefined : room.id(`paper-${id}-title`)}
              name={title}
              lang={latin ? "en" : langOfText(title)}
            />
          ) : (
            <span
              className="tile-title"
              id={action === undefined ? undefined : room.id(`paper-${id}-title`)}
              lang={latin ? "en" : langOfText(title)}
            >
              {latin ? title : <Say>{title}</Say>}
            </span>
          )}
          {(away ?? cue) !== undefined && (
            <span className="tile-cue">
              <Say>{away ?? cue ?? ""}</Say>
            </span>
          )}
          {state !== "uncited" && (
            <span className="tile-foot">
              <Chip
                role={state}
                ground={state === "relied" || state === "accepted" ? "surface" : "tile"}
              />
            </span>
          )}
        </button>,
      )}
      {action !== undefined && (
        <Button
          kind="quiet"
          size="small"
          className="tile-act"
          // which paper's: its title, as the face shows it
          aria-describedby={room.id(`paper-${id}-title`)}
          data-testid={action.testId}
          onClick={action.onPress}
        >
          {action.label}
        </Button>
      )}
      {label !== undefined && (
        <span className="sr-only" id={room.id(`paper-${id}-more`)}>
          {label}
        </span>
      )}
    </li>
  );
}

/** The face in the tooltip, where the tile has one. */
function wrapTip(tip: string | undefined, face: ReactElement): ReactElement {
  return tip === undefined ? (
    face
  ) : (
    // the wall scrolls and clips, and the room's header covers what is above it: a top-row tile's tooltip, placed
    // against the window and kept inside the wall, flips below the tile when there is no room above
    <Tooltip content={tip} fixed within=".room-pane">
      {face}
    </Tooltip>
  );
}

/* ---------- the wall of papers ---------- */

/** A paper's tile, in the room's words: lit in its role and carded where the answer cites it. */
function paperTile(p: Paper, role: CitedRole | undefined, t: ReturnType<typeof useWords>) {
  const state: TileState = role ?? "uncited";
  const title = p.title;
  // its name is what it shows; its description, the paper's full title and paper book page
  const label = t.t("{title}, {pb}", { title, pb: pbWords(t.lang, p.pb) });
  return {
    state,
    numeral: p.pb,
    title: shortTitle(title),
    label,
    card: role !== undefined,
  };
}

/** The prepared draft's tile: its id, the short title on the tile, the full title as its hint, and its label. */
export type PreparedTile = { id: string; short: string; title: string; label: string };

export type PapersWallProps = {
  papers: readonly Paper[];
  /** The list of dates the lawyer accepted earlier, where there is one: a matter just opened has none. */
  dates?: { title: string; accepted: string } | null;
  /** The prepared draft, waiting flagged and unopened, once Clauseo has prepared it. */
  draft: PreparedTile | null;
  onTurn: () => void;
};

/** The matter's papers as a facade of tiles in paper book order, under "Papers 14", "By paper book page" and "All
 * 14". Three equal columns; a title that wraps makes its whole row taller rather than clipping. A paper the answer in
 * view cites lights in the role of the citation citedPapers picks for it, read from useMatter() as the card reads it. */
export function PapersWall({ papers, dates = null, draft, onTurn }: PapersWallProps) {
  const w = useWords();
  const matter = useMatter();
  const lit = citedPapers(citationsOf(matter, matter.inView), papers);
  const { id, nodes } = useRoom();
  const n = papers.length;
  return (
    <section className="flex flex-col" aria-labelledby={id("papers-head")}>
      <header className="wall-head" ref={nodes.keep("head", "papers")}>
        <Heading level={2} className="wall-title" id={id("papers-head")}>
          {w.t("Documents")} <span className="wall-count">{n}</span>
        </Heading>
        <p className="wall-sub">{w.t("By paper book page")}</p>
        <Button kind="quiet" size="small" className="wall-action">
          {w.t("All {n}", { n })}
        </Button>
      </header>
      <ol className="facade" ref={nodes.slot("facade")}>
        {papers.map((p) => {
          const tile = paperTile(p, lit.get(p.id)?.citation.role, w);
          return <PaperTile key={p.id} id={p.id} {...tile} />;
        })}
        {dates !== null && (
          <PaperTile
            id="dates"
            state="accepted"
            numeral={{ word: w.t("Dates") }}
            title={dates.title}
            label={dates.accepted}
            hint={w.t("{title}. {accepted}", { title: dates.title, accepted: dates.accepted })}
          />
        )}
        {draft !== null && (
          <PaperTile
            id={draft.id}
            state="prepared"
            numeral={{ word: w.t("Draft") }}
            title={draft.short}
            label={draft.label}
            hint={draft.title}
            onTurn={onTurn}
          />
        )}
      </ol>
    </section>
  );
}
