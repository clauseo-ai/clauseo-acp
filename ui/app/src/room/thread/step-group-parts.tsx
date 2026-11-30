// One tool call's row in an open step group, live or from an older page. A finished call with no content but a raw
// output, or with a picture in its content, offers "Show the result" (U17, tool-result/eligible.ts): the press opens what came back under the row, its block loaded on the first
// press (tool-result/result-load.ts); an error read there turns the row's mark to Failed and its icon to the break.
// A task leads with plain words and folds its command under "Show the command", its paths cut to the matter; a step
// that failed says why in one line under its words (D-017, task-words.ts); one Claude's own checks refused says so
// in plain words instead (refusals.ts).
import { memo, Suspense, useId, useState } from "react";
import { StepRow } from "@clauseo/components/clauseo/step-group.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import type { Lang } from "@clauseo/components/lib/display.ts";
import { th } from "@clauseo/components/lib/words-thread.ts";
import { steps } from "@clauseo/components/lib/words-steps.ts";
import { ToolKindIcon } from "@clauseo/components/clauseo/tool-kind-icons.tsx";
import { tr } from "@clauseo/components/lib/words-tool-result.ts";
import type { EntryId, ToolCallEntry } from "../../transport/protocol.ts";
import { isoOf, stamp } from "./clock.ts";
import { doneOf, drawnKindOf, hoverOf, markOf, timeOf } from "./steps.ts";
import { missOf } from "./step-misses.ts";
import { resultOf } from "./tool-result/eligible.ts";
import { ResultBlock } from "./tool-result/result-load.ts";
import { useMatterFolder } from "../folder-support.ts";
import { CommandFold } from "./command-fold.tsx";
import { refusalWhy } from "./refusals.ts";
import { taskOf, whyOf } from "./task-words.ts";

/** A code mode script's failure inside an open group (script-failed.ts): one quiet line in the app's own words, with
 * the command's icon, never a mark or a count. */
export function ScriptFailedRow({ lang }: { lang: Lang }) {
  return (
    <li className="step-row" data-testid="script-failed">
      <ToolKindIcon kind="execute" size={14} className="step-icon" />
      <span className="step-row-text">
        <Say>{steps(lang, "A script didn't run; Clauseo tried another way.")}</Say>
      </span>
    </li>
  );
}

/** One tool call's row in an open group: its time in the thread's clock words, today's as the row first showed, unless
 * `timed` is false (a helper's pane, whose head has the time). Memoized on its call, so another call's change doesn't
 * render it, nor its open result. */
export const CallRow = memo(function CallRow({
  id,
  call,
  lang,
  timed = true,
}: {
  id: EntryId;
  call: ToolCallEntry;
  lang: Lang;
  timed?: boolean;
}) {
  // "today" as the row first showed: no clock runs to move it
  const [now] = useState(Date.now);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reading, setReading] = useState(false);
  const block = useId();
  const at = timed ? timeOf(call) : null;
  const output = resultOf(call);
  const folder = useMatterFolder();
  const command = call.kind === "execute" ? taskOf(call, folder).command : null;
  return (
    <StepRow
      id={id}
      toolCall={call.tool_call}
      status={call.status}
      kind={drawnKindOf(call)}
      text={doneOf(lang, call)}
      hover={hoverOf(call)}
      mark={failed ? th(lang, "Failed") : markOf(lang, call)}
      background={call.background !== undefined}
      time={at === null ? null : { text: stamp(lang, at, now), iso: isoOf(at) }}
      failed={failed}
      // a page that couldn't open says why in its own words (step-misses.ts), not in the site's error
      why={refusalWhy(lang, call) ?? (missOf(call) === null ? whyOf(call, folder) : null)}
      resultOpen={output === undefined ? undefined : open}
      result={
        output === undefined && command === null ? undefined : (
          <>
            {command !== null && <CommandFold command={command} lang={lang} />}
            {output !== undefined && (
              <>
                <button
                  type="button"
                  className="step-row-press"
                  aria-expanded={open}
                  aria-controls={block}
                  disabled={reading}
                  onClick={() => setOpen((o) => !o)}
                >
                  <Say>
                    {tr(
                      lang,
                      reading
                        ? "Reading the result."
                        : open
                          ? "Hide the result"
                          : "Show the result",
                    )}
                  </Say>
                </button>
                {open && (
                  <Suspense fallback={null}>
                    <ResultBlock
                      id={block}
                      result={output}
                      lang={lang}
                      onFailed={setFailed}
                      onReading={setReading}
                    />
                  </Suspense>
                )}
              </>
            )}
          </>
        )
      }
    />
  );
});
