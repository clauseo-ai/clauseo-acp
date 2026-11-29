// An interactive view beside the work, in the wall's place, as a .docx's tracked changes stand there: Back to the
// papers, the view's title, its versions as Versions lists them (latest first; one whose step was undone marked so and
// never the latest; the arrow keys move along them, and choosing one shows it), then the chosen version in its sealed
// frame. The wall's column is wider while a view stands in it (views.css). The pane takes the focus as it opens; Back
// gives it to the press that opened it.
import { useId, useMemo, useRef, useState, useEffect, type KeyboardEvent } from "react";
import { Heading } from "@clauseo/components/clauseo/heading.tsx";
import { IconBackToAnswer } from "@clauseo/components/icons/icons.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { clock } from "@clauseo/components/lib/words.ts";
import { vw } from "@clauseo/components/lib/words-views.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { useStreamPart } from "../../store/hooks.ts";
import { clockOf, localZone } from "../when.ts";
import type { Beside, RoomViews } from "./beside.ts";
import { SealedView } from "./sealed-view.tsx";
import { latestOf, versionsPick } from "./versions.ts";

const MOVES = new Set(["ArrowDown", "ArrowUp", "Home", "End"]);

export function ViewPane({ views, beside }: { views: RoomViews; beside: Beside }) {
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
  if (at === undefined) return null;
  const whenOf = (shownAt: number) => {
    const { time, day } = clockOf(shownAt, now, localZone(), lang);
    return day === "" ? clock(lang, time) : `${day} ${clock(lang, time)}`;
  };
  const back = () => {
    views.close();
    if (beside.from?.isConnected === true) beside.from.focus();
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
      <div className="vw-bar">
        <Button
          kind="quiet"
          size="small"
          className="pr-s3 pl-s2"
          data-testid="view-pane-back"
          onClick={back}
        >
          <IconBackToAnswer size={16} />
          {vw(lang, "Back")}
        </Button>
      </div>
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
    </section>
  );
}
