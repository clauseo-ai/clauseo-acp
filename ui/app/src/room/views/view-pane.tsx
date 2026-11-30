// An interactive view beside the work, in its tab of the right-hand pane ("View: <title>", room-pane.tsx; view-tab.tsx):
// the view's title whole (its tab may cut it) with Expand, its versions as Versions lists them (latest first; one whose
// step was undone marked so and never the latest; the arrow keys move along them, and choosing one shows it), then the
// chosen version in its sealed frame. The pane is wider while the view's tab is in front (views.css). The pane takes
// the focus as the view opens; the tab's close gives it to the press that opened it (beside.ts, closeAndReturn).
// Expand fills the window with the chosen version, and Esc gives the focus back to Expand.
import { useId, useMemo, useRef, useState, useEffect, type KeyboardEvent } from "react";
import { Heading } from "@clauseo/components/clauseo/heading.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { clock } from "@clauseo/components/lib/words.ts";
import { vw } from "@clauseo/components/lib/words-views.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { useStreamPart } from "../../store/hooks.ts";
import { clockOf, localZone } from "../when.ts";
import type { Beside } from "./beside.ts";
import { SealedView } from "./sealed-view.tsx";
import { ViewFull } from "./view-full.tsx";
import { latestOf, versionsPick } from "./versions.ts";

const MOVES = new Set(["ArrowDown", "ArrowUp", "Home", "End"]);

export function ViewPane({ beside }: { beside: Beside }) {
  const { lang } = useDisplay();
  const headId = useId();
  const head = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const pick = useMemo(() => versionsPick(beside.name, beside.entry), [beside]);
  const versions = useStreamPart(beside.store, beside.stream, pick);
  const [chosen, setChosen] = useState(beside.entry.view);
  const at = versions.find((v) => v.entry.view === chosen) ?? versions[0];
  const latest = latestOf(versions);
  // "today" as the pane first showed: no clock runs to move it
  const [now] = useState(Date.now);
  useEffect(() => head.current?.focus(), []);
  // Expand, and the focus back on it once the expanded view has gone
  const [full, setFull] = useState(false);
  const expand = useRef<HTMLButtonElement>(null);
  const wasFull = useRef(false);
  useEffect(() => {
    if (wasFull.current && !full) expand.current?.focus();
    wasFull.current = full;
  }, [full]);
  if (at === undefined) return null;
  const whenOf = (shownAt: number) => {
    const { time, day } = clockOf(shownAt, now, localZone(), lang);
    return day === "" ? clock(lang, time) : `${day} ${clock(lang, time)}`;
  };
  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    if (!MOVES.has(e.key)) return;
    const all = [...(list.current?.querySelectorAll<HTMLButtonElement>(".vw-version") ?? [])];
    const here = all.findIndex((b) => b.dataset["view"] === at.entry.view);
    const to =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? all.length - 1
          : Math.max(0, Math.min(all.length - 1, here + (e.key === "ArrowDown" ? 1 : -1)));
    const b = all[to];
    if (b === undefined) return;
    e.preventDefault();
    setChosen(b.dataset["view"] ?? chosen);
    b.focus();
  };
  return (
    <section className="vw-pane" aria-labelledby={headId} data-testid="view-pane">
      <header className="vw-head">
        <Heading level={2} className="wall-title" id={headId} ref={head} tabIndex={-1}>
          <bdi>{at.entry.title}</bdi>
        </Heading>
        <p className="vw-sub">
          {[
            at.entry.version > 1 ? vw(lang, "Version {n}", { n: at.entry.version }) : null,
            at.undone ? vw(lang, "Undone") : null,
            whenOf(at.entry.shown_at),
          ]
            .filter((s) => s !== null)
            .join(" · ")}
        </p>
        <span className="vw-head-acts">
          <Button
            ref={expand}
            kind="quiet"
            size="small"
            data-testid="view-pane-expand"
            aria-describedby={headId}
            onClick={() => setFull(true)}
          >
            {vw(lang, "Expand")}
          </Button>
        </span>
      </header>
      {versions.length > 1 && (
        <nav aria-label={vw(lang, "Versions of this view")}>
          <ul className="vw-versions" ref={list} onKeyDown={onKey}>
            {versions.map((v) => {
              const current = v.entry.view === at.entry.view;
              return (
                <li key={v.entry.view}>
                  <button
                    type="button"
                    className="vw-version"
                    data-testid="view-version"
                    data-view={v.entry.view}
                    data-undone={v.undone ? "" : undefined}
                    aria-current={current ? "true" : undefined}
                    tabIndex={current ? 0 : -1}
                    onClick={() => setChosen(v.entry.view)}
                  >
                    <span className="vw-version-name">
                      {vw(lang, "Version {n}", { n: v.entry.version })}
                    </span>
                    {v === latest && <span className="vw-version-note">{vw(lang, "Latest")}</span>}
                    {v.undone && <span className="vw-version-note">{vw(lang, "Undone")}</span>}
                    <span className="vw-version-note">{whenOf(v.entry.shown_at)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      <SealedView key={at.entry.view} entry={at.entry} place="beside" />
      {full && <ViewFull entry={at.entry} onClose={() => setFull(false)} />}
    </section>
  );
}
