// The papers as a list, as Finder's list view shows a folder (paper-tree.ts): one line per file, its type's glyph and
// its name, cut in its middle to fit the line, never its extension (middle-cut.ts), the whole name in its tooltip; a
// folder a line of its own, with the fold's chevron, its name and how many files it holds, opening its files under it,
// stepped in. A file's press opens it (paper-wall.tsx says how), and says what it does to assistive technology;
// a .docx with tracked changes keeps that second press at the line's end. A file's context menu (the pointer's, or the
// context key's) offers Show in Finder (Show in File Explorer on Windows), which shows it selected in its folder. A
// file only online, or a folder Clauseo
// couldn't open, is dimmed with why at the line's end, and opens nothing. The arrows move between lines: up and down,
// right opens a folder or steps into it, left folds it or steps out to the folder it is in; Home and End go to the
// first and the last line.
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { PointMenu } from "@clauseo/components/clauseo/rail-point-menu.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { revealKey, ui } from "@clauseo/components/lib/words-ui.ts";
import { MenuItem } from "@clauseo/components/ui/menu.tsx";
import type { ComponentType } from "react";
import { useMiddleCut } from "@clauseo/components/clauseo/middle-cut.ts";
import { useRoom } from "@clauseo/components/clauseo/room-scope.ts";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import type { FileTone } from "@clauseo/components/icons/file-type.ts";
import { IconFold, IconFolder, IconShowInFinder } from "@clauseo/components/icons/icons.tsx";
import type { IconProps } from "@clauseo/components/icons/icon.tsx";
import { langOfText } from "@clauseo/components/lib/script.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { Tooltip } from "@clauseo/components/ui/tooltip.tsx";
import type { TreeFolder, TreeNode } from "./paper-tree.ts";

/** A line's press: the files' and the folders'. */
const LINES = "button.paper-open, button.paper-fold";

const utf8 = new TextEncoder();

/** A folder's path as part of a DOM-safe id: its UTF-8 bytes in hex, so no character of a path (a space, a quote, a
 * slash) reaches the id and no two paths share one. */
function pathId(path: string): string {
  let out = "";
  for (const b of utf8.encode(path)) out += b.toString(16).padStart(2, "0");
  return out;
}

/** A file's name on its line, cut in its middle to fit it; assistive technology reads the whole name. */
function PaperName({ id, name }: { id: string | undefined; name: string }) {
  const shown = useRef<HTMLSpanElement>(null);
  const whole = useRef<HTMLSpanElement>(null);
  useMiddleCut(shown, whole, name);
  return (
    <span className="paper-name" id={id} lang={langOfText(name)}>
      <span className="paper-name-text" ref={shown} />
      <span className="sr-only" ref={whole} />
    </span>
  );
}

/** One file's line. */
export type PaperRowProps = {
  /** The DOM-safe id the room scopes: the paper's file id, or an away item's own. */
  id: string;
  name: string;
  icon: ComponentType<IconProps>;
  tone: FileTone;
  /** Shown on hover and keyboard focus: the whole name, or for a dimmed line, why and how to keep it. */
  tip: string;
  /** What the press does, at the line's end under the pointer or the focus: "Open in Word". */
  cue?: string | undefined;
  onOpen?: (() => void) | undefined;
  testId?: string | undefined;
  /** A second press at the line's end: a .docx's Tracked changes. */
  action?: { label: string; onPress: () => void; testId?: string } | undefined;
  /** Dimmed: why, at the line's end. It opens nothing (aria-disabled) and keeps the focus for its tip. */
  away?: string | undefined;
  /** Read after the name by assistive technology: a dimmed line's whole tip. */
  label?: string | undefined;
  /** Its context menu's Show in Finder: the file shown selected in its folder. */
  onReveal?: (() => void) | undefined;
};

export function PaperRow(p: PaperRowProps) {
  const room = useRoom();
  const { lang, platform } = useDisplay();
  const nameId = room.id(`paper-${p.id}-title`);
  const moreId = room.id(`paper-${p.id}-more`);
  // the context menu, where it was asked for: the point, or under the line from the context key
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const reveal = p.away === undefined ? p.onReveal : undefined;
  return (
    <li
      className="paper-row"
      id={room.id(`paper-${p.id}`)}
      data-file={p.tone === "neutral" ? undefined : p.tone}
      data-away={p.away === undefined ? undefined : ""}
      onContextMenu={
        reveal === undefined
          ? undefined
          : (e) => {
              e.preventDefault();
              const box = e.currentTarget.getBoundingClientRect();
              setAt({ x: e.clientX || box.left, y: e.clientY || box.bottom });
            }
      }
    >
      {at !== null && reveal !== undefined && (
        <PointMenu at={at} onClose={() => setAt(null)}>
          <MenuItem
            label={ui(lang, revealKey(platform))}
            icon={<IconShowInFinder size={16} />}
            onClick={() => {
              setAt(null);
              reveal();
            }}
          />
        </PointMenu>
      )}
      {/* the pane scrolls and clips, and the room's header covers what is above it: the tip stays inside the pane */}
      <Tooltip content={p.tip} fixed within=".room-pane">
        <button
          type="button"
          className="paper-open"
          data-testid={p.testId}
          aria-disabled={p.away === undefined ? undefined : true}
          aria-describedby={p.label === undefined ? undefined : moreId}
          onClick={p.away === undefined ? p.onOpen : undefined}
        >
          <p.icon size={16} className="paper-glyph" />
          <PaperName id={nameId} name={p.name} />
          {(p.away ?? p.cue) !== undefined && (
            <span className={p.away === undefined ? "paper-cue sr-only" : "paper-cue"}>
              <Say>{p.away ?? p.cue ?? ""}</Say>
            </span>
          )}
        </button>
      </Tooltip>
      {p.action !== undefined && (
        <Button
          kind="quiet"
          size="small"
          className="paper-act"
          // which paper's: its name, as the line shows it
          aria-describedby={nameId}
          data-testid={p.action.testId}
          onClick={p.action.onPress}
        >
          {p.action.label}
        </Button>
      )}
      {p.label !== undefined && (
        <span className="sr-only" id={moreId}>
          {p.label}
        </span>
      )}
    </li>
  );
}

/** A folder's line, and its files under it while it stands open. */
function FolderRow({
  folder,
  open,
  onToggle,
  away,
  children,
}: {
  folder: TreeFolder;
  open: boolean;
  onToggle: (path: string) => void;
  /** A folder Clauseo couldn't open: why, at the line's end, and its tip. */
  away: { line: string; tip: string } | null;
  children: ReactNode;
}) {
  const room = useRoom();
  if (away !== null) {
    // its own id among the files Clauseo doesn't read (wall-away.ts), never its path
    const own = folder.away?.kind === "away" ? folder.away.id : `dir-${pathId(folder.path)}`;
    return (
      <li className="paper-folder" data-away="" id={room.id(`paper-${own}`)}>
        <Tooltip content={away.tip} fixed within=".room-pane">
          <button
            type="button"
            className="paper-fold"
            aria-disabled
            aria-describedby={room.id(`paper-${own}-more`)}
          >
            <span className="paper-chevron" />
            <IconFolder size={16} className="paper-glyph" />
            <span className="paper-name">
              <span className="paper-name-text">{folder.name}</span>
            </span>
            <span className="paper-cue">
              <Say>{away.line}</Say>
            </span>
          </button>
        </Tooltip>
        <span className="sr-only" id={room.id(`paper-${own}-more`)}>
          {away.tip}
        </span>
      </li>
    );
  }
  const group = open ? room.id(`folder-${pathId(folder.path)}`) : undefined;
  return (
    <li className="paper-folder" data-open={open ? "" : undefined}>
      <button
        type="button"
        className="paper-fold"
        aria-expanded={open}
        aria-controls={group}
        data-path={folder.path}
        onClick={() => onToggle(folder.path)}
      >
        <IconFold size={16} className="paper-chevron" />
        <IconFolder size={16} className="paper-glyph" />
        <span className="paper-name" lang={langOfText(folder.name)}>
          <span className="paper-name-text">{folder.name}</span>
        </span>
        <span className="paper-count">{folder.files}</span>
      </button>
      {open && (
        <ul className="paper-tree" id={group}>
          {children}
        </ul>
      )}
    </li>
  );
}

/** The list: each node a line, an open folder's lines under it. `file` draws a file's line; `awayFolder` says why a
 * folder Clauseo couldn't open stays shut. */
export function PaperTree({
  nodes,
  open,
  onToggle,
  file,
  awayFolder,
  label,
}: {
  nodes: readonly TreeNode[];
  open: ReadonlySet<string>;
  onToggle: (path: string, to?: boolean) => void;
  file: (node: Extract<TreeNode, { kind: "file" }>) => ReactNode;
  awayFolder: (folder: TreeFolder) => { line: string; tip: string };
  label: string;
}) {
  const lines = (level: readonly TreeNode[]): ReactNode[] =>
    level.map((node) =>
      node.kind === "file" ? (
        file(node)
      ) : (
        <FolderRow
          key={`folder:${node.path}`}
          folder={node}
          open={open.has(node.path)}
          onToggle={onToggle}
          away={node.away === null ? null : awayFolder(node)}
        >
          {lines(node.children)}
        </FolderRow>
      ),
    );
  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const at = e.target instanceof HTMLElement ? e.target.closest<HTMLElement>(LINES) : null;
    if (at === null) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>(LINES)];
    const i = all.indexOf(at);
    const go = (to: HTMLElement | null | undefined) => {
      if (to == null) return;
      e.preventDefault();
      to.focus();
    };
    const path = at.dataset["path"];
    switch (e.key) {
      case "ArrowDown":
        return go(all[i + 1]);
      case "ArrowUp":
        return go(all[i - 1]);
      case "Home":
        return go(all[0]);
      case "End":
        return go(all.at(-1));
      case "ArrowRight":
        if (path === undefined) return;
        e.preventDefault();
        if (!open.has(path)) onToggle(path, true);
        else all[i + 1]?.focus();
        return;
      case "ArrowLeft": {
        if (path !== undefined && open.has(path)) {
          e.preventDefault();
          onToggle(path, false);
          return;
        }
        // out to the folder this line is in
        const up = at.closest("li")?.parentElement?.closest("li.paper-folder");
        return go(up?.querySelector<HTMLElement>(":scope > button.paper-fold"));
      }
      default:
    }
  };
  return (
    // the arrows move between the lines' presses, each still in the tab order
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <ul className="paper-tree paper-list" aria-label={label} onKeyDown={onKeyDown}>
      {lines(nodes)}
    </ul>
  );
}
