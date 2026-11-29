// A helper in the right-hand pane (H2; helper-pane.ts): rendered by the thread's list into the pane's helper tab
// through a portal, so it reads the thread's own store and contexts. At its head how it stands, its glyph and its
// time in whole minutes, then what it was asked, whole; under that its steps and its words in order, a step as an open
// step group's row with no clock time on each row (the head has the time), a run of its words as one text through the
// answer's Markdown, the last run streaming while it works, and a step still waiting said once however many wait the
// same way (helper-pane-items.ts). A helper's own steps only: a helper it started (ChatGPT) has its own line, and its
// own pane, which folds in the steps of any helper under it.
import { useMemo } from "react";
import { createPortal } from "react-dom";
import { Markdown } from "@clauseo/components/markdown/markdown.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { StepThought } from "@clauseo/components/clauseo/step-group.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { steps } from "@clauseo/components/lib/words-steps.ts";
import { useStreamPart, useViewStore } from "../../store/hooks.ts";
import type { StreamId } from "../../transport/protocol.ts";
import { helperOfEntryId } from "./helper-entries.ts";
import { useMinuteClock } from "./helper-clock.ts";
import { HelperGlyph } from "./helper-glyph.tsx";
import { useHelperPane, type HelperShown } from "./helper-pane.ts";
import { paneItems } from "./helper-pane-items.ts";
import { contentPick, inlineOf, stateOf, stateWords } from "./helper-view.ts";
import { CallRow } from "./step-group-parts.tsx";

/** The pane's helper, rendered into its slot when the pane shows a helper of this list's conversation. */
export function HelperPanePortal({ stream }: { stream: StreamId | null }) {
  const pane = useHelperPane();
  const shown = pane?.shown ?? null;
  const slot = pane?.slot ?? null;
  if (shown === null || slot === null || shown.stream !== stream) return null;
  return createPortal(<HelperPaneView key={shown.id} shown={shown} />, slot);
}

function HelperPaneView({ shown }: { shown: HelperShown }) {
  const { lang } = useDisplay();
  const pick = useMemo(
    () => contentPick(helperOfEntryId(shown.id), shown.paged, shown.fold),
    [shown.id, shown.paged, shown.fold],
  );
  const content = useStreamPart(useViewStore(), shown.stream, pick);
  const h = content.helper;
  const state = h === undefined ? "working" : stateOf(h);
  const live = state === "working" && content.turnEnd === undefined;
  const now = useMinuteClock(h?.started_at ?? 0, live);
  const rows = useMemo(() => paneItems(lang, content.items), [lang, content.items]);
  if (h === undefined) return null;
  const task = inlineOf(h.task) ?? h.label ?? shown.task;
  const time = stateWords(lang, h, now, content.turnEnd);
  return (
    <section className="helper-pane" data-state={state} aria-label={shown.task}>
      <header className="helper-pane-head text-small font-ui">
        <HelperGlyph state={state} />
        <b className="helper-pane-name">
          <Say>{steps(lang, "Helper")}</Say>
        </b>
        {time !== "" && (
          <span className="helper-state" data-testid="helper-state">
            <Say>{time}</Say>
          </span>
        )}
      </header>
      <p className="helper-pane-task text-small-row" data-testid="helper-task-whole" dir="auto">
        {task}
      </p>
      {/* a scrolled pane takes the keyboard's arrows once focused */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <ol className="step-group-rows helper-rows" data-testid="helper-rows" tabIndex={0}>
        {rows.map((r, i) =>
          r.kind === "words" ? (
            r.text.trim() === "" ? null : (
              <StepThought key={r.key}>
                <div className="helper-words" dir="auto">
                  <Markdown text={r.text} streaming={live && i === rows.length - 1} />
                </div>
              </StepThought>
            )
          ) : (
            <CallRow key={r.key} id={r.key} call={r.call} lang={lang} timed={false} />
          ),
        )}
      </ol>
    </section>
  );
}
