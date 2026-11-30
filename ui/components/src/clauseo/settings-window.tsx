// The settings window's frame. Settings opens as a window of its own on both computers, never as a sheet over the
// room: a matter stays in view and keeps working beside it, and on the Mac it is where Clauseo > Settings and ⌘, lead,
// as every Mac app's settings do. The sections stand on the bare ground, each saying where it stands, as the rail of
// matters does; the open section stands on the work's raised surface. This is a part: it knows no host and no
// settings. The app passes the sections, which is open, the window's wiring and the open section's body.
import { useEffect, useId, useRef, type ReactNode } from "react";
import type { Platform } from "../lib/display.ts";
import { say } from "../lib/words-ui.ts";
import { useSettingsWords } from "../lib/words-settings.ts";
import { CaptionButtons, CornerLights, type CaptionWiring } from "./caption.tsx";
import { Heading } from "./heading.tsx";

/** A section as the window's side lists it: its name, where it stands now, and its 16 px icon before the name (hidden
 * from assistive technology: the name names the section). */
export type SettingsNavItem = { id: string; name: string; note?: string; icon?: ReactNode };

/** The window: on Windows and Linux a title bar with the caption buttons, on the Mac the corner lights; the sections
 * down the side, the open one marked; and the open section's head and body in the pane, which starts at its top each
 * time the section changes. Settings is a page of its own, so the window's name is its one h1 (the title bar's on
 * Windows and Linux, the side's head on the Mac), the section's name an h2 and its groups h3. It is a real window
 * with its native title, so no dialog role: the title bar is its banner, the side its navigation, and the pane its
 * main landmark, named by the section's h2. */
export function SettingsWindow({
  platform,
  title,
  sections,
  current,
  onSection,
  lead,
  caption,
  nativeLights = false,
  focusHead = 0,
  children,
}: {
  platform: Platform;
  /** The window's name: on the Mac the side's head, elsewhere the title bar's. */
  title: string;
  sections: readonly SettingsNavItem[];
  /** The open section's id. */
  current: string;
  onSection: (id: string) => void;
  /** Optional: the open section's one line, under its name. */
  lead?: string | undefined;
  /** Optional: the caption buttons' wiring, off the Mac (ui/app's useWindowFrame). */
  caption?: CaptionWiring | undefined;
  /** Whether macOS draws its own lights in the corner lights' place. */
  nativeLights?: boolean;
  /** Optional: a count the app raises each time it opens a section for the address (a hash, not a press on the side);
   * each rise moves focus to the open section's head, so a screen reader starts there. 0 moves none. */
  focusHead?: number;
  /** The open section's body. */
  children: ReactNode;
}) {
  const w = useSettingsWords();
  const pane = useRef<HTMLElement>(null);
  const head = useId();
  const headEl = useRef<HTMLHeadingElement>(null);
  // a new section starts at its top
  useEffect(() => {
    pane.current?.scrollTo?.({ top: 0 });
  }, [current]);
  // an open the address caused: the head takes focus (it is keyed by the section, so this is the new one's)
  useEffect(() => {
    if (focusHead > 0) headEl.current?.focus({ preventScroll: true });
  }, [focusHead]);
  // a control in the pane that takes itself away (a press whose answer redraws the block): focus that went with it
  // goes to the section's head, never to the page, so the next Tab goes on in order
  useEffect(() => {
    const node = pane.current;
    if (node === null || typeof MutationObserver === "undefined") return;
    let last: Element | null = null;
    const onFocus = (e: FocusEvent) => {
      last = e.target instanceof Element ? e.target : null;
    };
    const watch = new MutationObserver(() => {
      const at = document.activeElement;
      if (last === null || last.isConnected || (at !== null && at !== document.body)) return;
      last = null;
      headEl.current?.focus({ preventScroll: true });
    });
    node.addEventListener("focusin", onFocus);
    watch.observe(node, { childList: true, subtree: true });
    return () => {
      node.removeEventListener("focusin", onFocus);
      watch.disconnect();
    };
  }, []);
  const open = sections.find((s) => s.id === current);
  const mac = platform === "mac";
  return (
    // On the Mac the overlay title bar leaves the page all of the window: the band of the side the lights stand in, the
    // side's title and the ground about the pane drag it (Tauri's drag script: a bare attribute drags from that element
    // only, so the sections and the pane's controls stay presses). Off the Mac the title bar drags it.
    <div className="set-win" data-platform={platform} data-tauri-drag-region={mac ? "" : undefined}>
      {mac ? (
        <div className="set-win-lights" data-tauri-drag-region>
          <CornerLights native={nativeLights} />
        </div>
      ) : (
        <header className="set-win-bar" data-tauri-drag-region>
          <Heading level={1} className="set-win-title" data-tauri-drag-region>
            {say(title)}
          </Heading>
          <CaptionButtons {...caption} />
        </header>
      )}
      <nav className="set-side" aria-label={w.s("Sections")}>
        {mac && (
          <Heading level={1} className="set-side-title" data-tauri-drag-region>
            {say(title)}
          </Heading>
        )}
        <ul className="set-nav">
          {sections.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="set-nav-row"
                aria-current={s.id === current ? "page" : undefined}
                onClick={() => onSection(s.id)}
              >
                {s.icon !== undefined && (
                  <span className="set-nav-icon" aria-hidden="true">
                    {s.icon}
                  </span>
                )}
                <span className="set-nav-name">{say(s.name)}</span>
                {s.note !== undefined && <span className="set-nav-note">{say(s.note)}</span>}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <main className="set-pane" ref={pane} aria-labelledby={head}>
        <div className="set-pane-inner" key={current}>
          <div className="set-pane-head">
            <Heading level={2} id={head} className="set-pane-title" tabIndex={-1} ref={headEl}>
              {say(open?.name ?? "")}
            </Heading>
            {lead !== undefined && <p className="set-pane-lead">{say(lead)}</p>}
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
