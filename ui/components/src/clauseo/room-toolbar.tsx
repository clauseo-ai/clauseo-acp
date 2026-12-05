import { useEffect, useRef, type Ref } from "react";
import type { ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import { floating } from "../ui/recipes.ts";
import { Button } from "../ui/button.tsx";
import { SearchField } from "../ui/field.tsx";
import { PlanMeter, type PlanLevel, type PlanState } from "../ui/meter.tsx";
import { Toolbar, ToolbarPair, ToolbarPairButton } from "../ui/toolbar.tsx";
import { IconHistory, IconSidebarLeft, IconSidebarRight, IconUndo } from "../icons/icons.tsx";
import { bw } from "../lib/words-browser.ts";
import { Tooltip } from "../ui/tooltip.tsx";
import { cn } from "../lib/cn.ts";
import { useDisplay, type Lang, type Platform } from "../lib/display.ts";
import { useWords } from "../lib/words.ts";
import { rt } from "../lib/words-room.ts";
import { useToolbarWords } from "../lib/words-toolbar.ts";
import { sentences } from "../lib/sentences.ts";
import { HistoryPanel } from "./history.tsx";
import type { HistoryRow } from "./matter.ts";
import { CaptionButtons, CornerLights, type CaptionWiring } from "./caption.tsx";
import { useFullScreen } from "../lib/full-screen.ts";
import { RailBrand } from "./rail-brand.tsx";
import { useRoom } from "./room-scope.ts";
import { mt } from "../lib/words-matters.ts";
import { Dot, Say } from "./say.tsx";
import { Heading } from "./heading.tsx";
import { NotProtectedMark } from "./not-protected.tsx";

export type RoomToolbarProps = {
  /** The matter's name as filed, in English in both languages. Empty, the toolbar draws no heading at all, never an
   * empty one: a title still on its way, or one that could not be read. */
  title: string;
  /** The title's hint, under the pointer after the whole title (one line, it may end in an ellipsis): the matter's
   * client, where there is one. */
  titleHint: string;
  /** The plan: its name, the share left, that share in words, and the state's line, "Plenty left.", with the reset's
   * own sentence after it, "Resets at 9:40 pm.", which a tight toolbar leaves out (shell.css). state follows the share unless given: close to the limit from 75% used, that is under a quarter left,
   * reached at nothing. Null before the lawyer has signed in to a plan, as on first launch: the plan stands only once
   * there is one. */
  plan: {
    name: string;
    left: number;
    valueText: string;
    status: string;
    /** Optional: the reset's sentence after the status ("Resets Friday at 3:31 am."), the part a tight toolbar leaves
     * out; the plan's accessible name keeps it. */
    reset?: string | undefined;
    state?: PlanState;
    /** Optional: the meter's fill amber or red as the plan runs short (PlanMeter's level). */
    level?: PlanLevel | undefined;
    /** Optional: how the plan's figures stand. stale: the last read is old or failed, so the figures go
     * muted; none: no figures to show, the meter an empty track; bare: an account billed by use, with no meter;
     * loading: the first read still running, the plan's name alone, with no meter and no line. */
    look?: "stale" | "none" | "bare" | "loading";
    /** Optional: what the host says of the plan, carried as data-tone and data-freshness on the plan, for the specs. */
    tone?: string;
    freshness?: string;
    /** Optional: a test id on the plan. */
    testId?: string;
    /** Optional: the card opened: the room asks the host for fresh figures. */
    onCardOpen?: () => void;
    /** Optional: the pointer came over the plan or focus reached it, before any press: the room starts loading the
     * card, so the first press finds it ready. */
    onCardWarm?: () => void;
    /** Optional: the plan's card, every window with its reset, opened by pressing the plan. */
    card?: ReactNode;
    /** The plan pressed: what pressing it does, "Show the plan's limits". Its accessible name starts with the words it
     * shows, the plan's name and its line, and ends with these. */
    cardLabel?: string;
    /** Whether the card stands open as the page loads. */
    cardOpen?: boolean;
  } | null;
  history: readonly HistoryRow[];
  /** Whether there's an act of the lawyer's to take back: accepting the answer. */
  canUndo: boolean;
  /** Clauseo is writing: Undo waits, faint, until it's done. */
  writing?: boolean;
  onUndo: () => void;
  /** Whether the sidebar stands shown: the rail beside the work from 1200 px, its panel open over the work below. The
   * sidebar's toggle says what a press does, "Hide the sidebar" or "Show the sidebar", and is aria-expanded with it. */
  railOpen: boolean;
  onRail: () => void;
  /** Optional: false where the rail isn't in the page, as while Versions' timeline stands in its place, so the toggle
   * names nothing for aria-controls. */
  railInPage?: boolean;
  /** Optional: the papers' toggle, at the toolbar's right end (left of the caption buttons off the Mac): whether the
   * wall stands shown, the press, the wall's id for aria-controls, and the button, so focus can come to it when the
   * wall it held hides. Left out, no toggle. */
  papers?: {
    shown: boolean;
    onToggle: () => void;
    controls: string;
    ref?: Ref<HTMLButtonElement>;
    testId?: string;
    /** Optional: the open conversation's browser waits on the lawyer: while the papers are out of sight, the toggle
     * carries the court-yellow dot, as the sidebar's does for a matter that waits. */
    waits?: boolean;
  };
  /** The window's chrome, where it isn't the computer's own. Defaults to the computer's platform. */
  platform?: Platform;
  /** Words under the title, such as the scratch matter's "Quick questions"; none, an empty line holds its place. */
  subtitle?: string;
  /** Optional: the current matter isn't protected. Its line carries the short Not protected mark, last. */
  unprotected?: boolean;
  /** Optional: a press on the Not protected mark explains it (UC's note); without it the mark isn't pressable. */
  onUnprotected?: (() => void) | undefined;
  /** Optional: a matter on the rail waits on the lawyer, with a question or for permission. While the rail is out of
   * sight, folded or hidden, the sidebar's toggle carries one 8 px court-yellow dot, so the wait is seen without
   * opening it. */
  railWaits?: boolean;
  /** Optional: the search field's name where the room isn't a matter's, such as "Search quick questions". */
  searchLabel?: string;
  /** Optional: who draws the window's own controls. "own", the default: the toolbar is the title bar, with the corner
   * lights on the Mac and the caption buttons elsewhere. "os": the computer's title bar stands above the page, so the
   * toolbar draws neither, nor keeps the caption buttons' room at the right. The lead and the title stand as with
   * "own", by the platform's rules, so turning to "own" only adds the lights or the buttons and moves nothing. */
  chrome?: "own" | "os";
  /** Optional: the caption buttons wired to the window (with chrome "own", off the Mac). Without it each press logs
   * what it would do. */
  caption?: CaptionWiring | undefined;
  /** Optional: macOS draws its own traffic lights over the corner lights' place (with chrome "own", on the Mac), so the
   * lights keep their box and paint nothing. */
  nativeLights?: boolean;
  /** Optional: whether the window is in macOS's full screen, where the host says so; left out, the window's size against
   * the screen's tells (useFullScreen). Read only with nativeLights, on the Mac. */
  fullScreen?: boolean;
  /** Optional: Clauseo's lockup in the lead, on a wide Mac window (rail-brand.tsx); the rail draws it elsewhere. */
  brand?: boolean;
  /** Optional, true by default: false leaves the search field out. */
  search?: boolean;
  /** Optional, true by default: false leaves the Versions and Undo pair out. (Not `history`, which holds Versions'
   * rows.) */
  versions?: boolean;
  /** Optional: Versions opens the room's own Versions panel, where the rail stands, instead of the card of rows under
   * the pair; `history` then goes unshown. */
  onVersions?: () => void;
  /** Optional, with onVersions: whether the Versions panel stands open. */
  versionsOpen?: boolean;
  /** Optional: the title's language where it isn't a matter's name as filed, which is English in both languages; such
   * as words of the interface standing in the title's place. "en" by default. */
  titleLang?: Lang;
  /** Optional: test ids for the e2e specs. title: on the title's heading; rail: on the sidebar's toggle. */
  testIds?: { title?: string; rail?: string };
  /** Optional: the sidebar's toggle, so focus can go back to it when the folded rail closes or the rail it held hides. */
  railRef?: Ref<HTMLButtonElement>;
  /** Optional: the plan in its own part, in `plan`'s place, so what changes the plan renders the plan alone (it draws
   * ToolbarPlan itself). */
  planSlot?: ReactNode;
};

/** The plan's state from the share left, where the host hasn't said. */
const planState = (left: number): PlanState =>
  left <= 0 ? "reached" : left <= 0.25 ? "close" : "plenty";

/** The toolbar: the matter as the header, then search, Versions and Undo, and the plan. 64 px on the ground, and the
 * window's title bar on both platforms: its empty space drags the window (data-tauri-drag-region, which Tauri reads
 * on the element pressed, not its children). The corner lights lead it on the Mac; on Windows the plan stands left
 * of the caption buttons, which end it at the top right. */
export function RoomToolbar(p: RoomToolbarProps) {
  const w = useWords();
  const vw = useToolbarWords();
  const display = useDisplay();
  const platform = p.platform ?? display.platform;
  const own = p.chrome !== "os";
  const fullScreen = useFullScreen(
    own && platform === "mac" && p.nativeLights === true,
    p.fullScreen,
  );
  // Windows and Linux: the caption buttons at the top right, and no corner lights
  const captions = own && platform !== "mac";
  const search = p.search !== false;
  const versions = p.versions !== false;
  const titleLang = p.titleLang ?? "en";
  const room = useRoom();
  const papers = p.papers;
  const dot = papers?.waits === true && !papers.shown;
  const railLabel = vw.v(p.railOpen ? "Hide the sidebar" : "Show the sidebar");
  const papersLabel = vw.v(papers?.shown === false ? "Show the documents" : "Hide the documents");
  const undo = useRef<HTMLButtonElement>(null);
  // Versions opens under the pair, its right edge on the pair's: Undo's own group
  const pairOf = () => undo.current?.parentElement ?? null;
  const writing = p.writing === true;
  // while Clauseo writes, Undo waits disabled and stays focusable, as Base UI's toolbar draws a disabled button:
  // aria-disabled and data-disabled. Set here rather than through `disabled`, which re-registers the toolbar's items and
  // costs a second commit in the frame the answer starts and the one it ends
  const undoButton = (
    <ToolbarPairButton
      ref={undo}
      className="room-undo"
      aria-disabled={writing ? true : undefined}
      data-disabled={writing ? "" : undefined}
      aria-label={p.canUndo ? w.t("Undo accepting the answer") : undefined}
      onClick={(e) => {
        if (writing) e.preventDefault();
        else p.onUndo();
      }}
    >
      <IconUndo size={16} className="room-pair-icon" />
      <span className="deva-nudge room-undo-label">{w.t("Undo")}</span>
    </ToolbarPairButton>
  );
  const top = useRef<HTMLElement>(null);
  // the room keeps the toolbar's height, so what pins under it on a narrow window (responsive.css) stands clear of it
  useEffect(() => {
    const header = top.current;
    const win = room.nodes.get("window");
    if (header === null || win === null) return;
    let h = -1;
    const ro = new ResizeObserver(() => {
      const next = Math.round(header.offsetHeight);
      if (next === h) return;
      h = next;
      win.style.setProperty("--top-h", `${next}px`);
    });
    ro.observe(header);
    return () => ro.disconnect();
  }, [room]);
  return (
    <header
      ref={top}
      className={cn("room-top", captions && "mid:pr-0")}
      data-platform={platform}
      // macOS's full screen: no lights, and the lead starts at the rail's own left (shell.css)
      data-full-screen={fullScreen ? "" : undefined}
      data-tauri-drag-region
    >
      <div className="room-lead" data-tauri-drag-region>
        {/* in macOS's full screen the native lights are gone until the pointer reaches the top: the lead keeps no room */}
        {own && platform === "mac" && !fullScreen && (
          <CornerLights native={p.nativeLights === true} />
        )}
        {p.brand === true && <RailBrand at="lead" platform={platform} />}
        {/* the sidebar's toggle, at every width: the rail's column from 1200 px, its panel over the work below. Named by
            what a press does, and, while a matter waits out of sight, by that too */}
        <Tooltip content={railLabel} side="bottom">
          <Button
            kind="quiet"
            size="small"
            shape="icon"
            className={cn("room-rail-toggle", p.railWaits === true && "room-rail-waits")}
            aria-expanded={p.railOpen}
            aria-controls={p.railInPage === false ? undefined : room.id("rail")}
            onClick={p.onRail}
            {...(p.railRef === undefined ? {} : { ref: p.railRef })}
            {...(p.testIds?.rail === undefined ? {} : { "data-testid": p.testIds.rail })}
          >
            <IconSidebarLeft size={16} />
            <span className="sr-only">{railLabel}</span>
            {p.railWaits === true && (
              <>
                <i className="room-rail-wait" aria-hidden="true" />
                <span className="sr-only">{mt(w.lang, "A matter waits for you")}</span>
              </>
            )}
          </Button>
        </Tooltip>
      </div>
      <div className="room-matter" data-tauri-drag-region>
        {p.title !== "" && (
          <Heading
            level={1}
            className={cn("room-title", titleLang === "en" && "as-en")}
            lang={titleLang}
            title={p.titleHint === "" ? p.title : `${p.title}, ${p.titleHint}`}
            data-testid={p.testIds?.title}
            data-tauri-drag-region
          >
            {p.title}
          </Heading>
        )}
        <p className="room-next" data-tauri-drag-region>
          <Say>{p.subtitle ?? ""}</Say>
          {p.unprotected === true && (
            <span className="room-case">
              {/* a dot only between two parts: with no subtitle, Not protected starts the line */}
              {(p.subtitle ?? "") !== "" && <Dot />}
              <NotProtectedMark short onPress={p.onUnprotected} />
            </span>
          )}
        </p>
      </div>
      {/* on Windows the caption buttons take the toolbar's last 158 px, so the tools give way a hundred times faster
          than the title, which then never loses the fraction of a pixel that would wrap it */}
      <div className={cn("room-tools", captions && "shrink-100")} data-tauri-drag-region>
        {/* flex-nowrap: the room's toolbar folds its search instead of wrapping its tools onto a second line */}
        {(search || versions) && (
          <Toolbar
            label={rt(w.lang, "Tools for this matter")}
            className="room-tools-bar flex-nowrap"
          >
            {search && (
              <SearchField
                label={p.searchLabel ?? w.t("Search this matter")}
                place="toolbar"
                className={cn("room-search", captions && "max-mid:ml-auto max-narrow:ml-0")}
              />
            )}
            {versions && p.onVersions !== undefined && (
              <ToolbarPair label={w.t("Versions and Undo")} className="room-pair">
                <ToolbarPairButton aria-expanded={p.versionsOpen === true} onClick={p.onVersions}>
                  <IconHistory size={16} className="room-pair-icon" />
                  <span className="deva-nudge">{vw.v("Versions")}</span>
                </ToolbarPairButton>
                {undoButton}
              </ToolbarPair>
            )}
            {versions && p.onVersions === undefined && (
              <Popover.Root
                onOpenChange={(open, details) => {
                  // Undo keeps Versions up, so the row it takes out can be seen to go
                  const t = details.event?.target;
                  if (
                    !open &&
                    details.reason === "outside-press" &&
                    t instanceof Node &&
                    undo.current?.contains(t) === true
                  ) {
                    details.cancel();
                  }
                }}
              >
                <ToolbarPair label={w.t("Versions and Undo")} className="room-pair">
                  <ToolbarPairButton render={<Popover.Trigger />}>
                    <IconHistory size={16} className="room-pair-icon" />
                    <span className="deva-nudge">{vw.v("Versions")}</span>
                  </ToolbarPairButton>
                  {undoButton}
                </ToolbarPair>
                <HistoryPanel rows={p.history} anchor={pairOf} />
              </Popover.Root>
            )}
          </Toolbar>
        )}
        {p.planSlot ?? (p.plan !== null && <ToolbarPlan plan={p.plan} />)}
        {papers !== undefined && (
          <Tooltip content={papersLabel} side="bottom">
            <Button
              kind="quiet"
              size="small"
              shape="icon"
              className={cn("room-wall-toggle", dot && "room-rail-waits")}
              aria-label={
                dot
                  ? `${papersLabel}. ${bw(w.lang, "Clauseo needs you in the browser")}`
                  : papersLabel
              }
              aria-expanded={papers.shown}
              aria-controls={papers.controls}
              onClick={papers.onToggle}
              {...(papers.ref === undefined ? {} : { ref: papers.ref })}
              {...(papers.testId === undefined ? {} : { "data-testid": papers.testId })}
            >
              <IconSidebarRight size={16} />
              {dot && <i className="room-rail-wait" aria-hidden="true" />}
            </Button>
          </Tooltip>
        )}
      </div>
      {captions && (
        // flush with the window's top right: beside the plan on a wide window, on the first row of tools on a narrow
        // one, where the toolbar's own padding is taken back
        <CaptionButtons
          className="self-start mid:ml-s5 max-mid:order-4 max-mid:-mt-s3 max-mid:-mr-s4"
          {...p.caption}
        />
      )}
    </header>
  );
}

/** The plan in the toolbar: the meter and its line, and, where the plan has a card, a press that opens it under the
 * plan, its right edge on the plan's. Pressed or not, the plan holds the width of its widest state. */
export function ToolbarPlan({ plan }: { plan: NonNullable<RoomToolbarProps["plan"]> }) {
  const w = useWords();
  const nameText = plan.look === "bare" ? plan.name : w.t("{name} plan", { name: plan.name });
  const figureless = plan.look === "none" || plan.look === "bare" || plan.look === "loading";
  const data = {
    "data-testid": plan.testId,
    "data-tone": plan.tone,
    "data-freshness": plan.freshness,
  };
  const reset = plan.reset ?? "";
  const meter = (
    <PlanMeter
      name={<Say>{nameText}</Say>}
      value={figureless ? 0 : Math.round(plan.left * 100)}
      valueText={plan.valueText}
      status={
        reset === "" ? (
          plan.status
        ) : (
          <>
            <Say>{plan.status}</Say> <span className="room-plan-reset">{reset}</span>
          </>
        )
      }
      state={plan.state ?? planState(plan.left)}
      level={plan.level}
      track={!figureless}
      muted={plan.look === "stale"}
      inButton={plan.card !== undefined}
      // a plan that opens its card is a press: a press on it opens the card, never drags the window
      dragRegion={plan.card === undefined}
      className={cn("room-plan", plan.card !== undefined && "room-plan-in")}
    />
  );
  if (plan.card === undefined) {
    return plan.look === undefined && plan.testId === undefined ? (
      meter
    ) : (
      <div className="room-plan room-plan-look" data-look={plan.look} {...data}>
        {meter}
      </div>
    );
  }
  return (
    <Popover.Root
      {...(plan.cardOpen === true ? { defaultOpen: true } : {})}
      onOpenChange={(open) => {
        if (open) plan.onCardOpen?.();
      }}
    >
      {/* named by its own words first, the plan's name and its line, as they show, so speech input can say what it sees;
          the share in words and what pressing does follow them, each its own sentence in the language */}
      <Popover.Trigger
        className="room-plan room-plan-press"
        data-look={plan.look}
        onPointerEnter={plan.onCardWarm}
        onFocus={plan.onCardWarm}
        aria-label={sentences(w.lang, [
          nameText,
          plan.status,
          reset,
          plan.valueText,
          plan.cardLabel ?? "",
        ])}
        {...data}
      >
        {meter}
      </Popover.Trigger>
      {/* over the work and the wall, as Versions stands: its right edge on the plan's, 8 px below */}
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={8}
          positionMethod="fixed"
          className="z-30"
        >
          {/* opened for the review as the page loads, the card leaves the focus where it was */}
          <Popover.Popup
            className={cn(floating({ width: "history" }), "shadow-e3 plan-card")}
            aria-label={nameText}
            {...(plan.cardOpen === true ? { initialFocus: false } : {})}
          >
            {plan.card}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
