// First start's third step, Skills and tools (Rohan, 1 Dec: "a lawyer can add stuff during the setup itself, and is
// told where to go to add more"): between Plan and Matter, the skills and the tools Clauseo suggests for first start,
// side by side on a wide window, one over the other on a narrow one. Each column says what the thing is in one line,
// then its cards (the app's: suggested-skill-cards.tsx, first-tools.tsx). Both are optional: Continue always stands,
// and the foot says where to add more, write one's own, or remove these later. The app's first-screen.tsx does the acts.
import { useId, type ReactNode, type Ref } from "react";
import { useFirstLaunchWords } from "../../lib/words-first-launch.ts";
import { useDisplay } from "../../lib/display.ts";
import { lb } from "../../lib/words-library.ts";
import { sk } from "../../lib/words-skills.ts";
import { Button } from "../../ui/button.tsx";
import { HeadingLevel } from "../heading.tsx";
import { Say } from "../say.tsx";
import { StepHeading, StepMarks } from "./first-steps.tsx";

export function FirstExtrasStep({
  skills,
  tools,
  onContinue,
  onBack,
  continueRef,
  focus = false,
}: {
  /** The suggested skills' cards; null while the host's list is not in, or it has none. */
  skills: ReactNode;
  /** The suggested tools' cards; null where the window hears no tools, or there are none. */
  tools: ReactNode;
  onContinue: () => void;
  /** Back to Plan. */
  onBack: () => void;
  continueRef?: Ref<HTMLButtonElement> | undefined;
  /** The step came in place of another: its heading takes the focus. */
  focus?: boolean;
}) {
  const w = useFirstLaunchWords();
  const { lang } = useDisplay();
  const head = useId();
  const skillsHead = useId();
  const toolsHead = useId();
  return (
    <section className="fs-screen fs-extras" aria-labelledby={head} data-testid="first-extras">
      <div className="fs-top">
        <StepMarks at={3} />
        <Button kind="quiet" size="small" onClick={onBack} data-testid="first-extras-back">
          {w("Back to plans")}
        </Button>
      </div>
      <StepHeading id={head} focus={focus}>
        <Say>{sk(lang, "Add skills and tools for your work")}</Say>
      </StepHeading>
      <p className="fs-sub">
        <Say>{sk(lang, "Both are optional. Add any now, or later.")}</Say>
      </p>
      <div
        className="fs-extras-cols"
        data-count={(skills === null ? 0 : 1) + (tools === null ? 0 : 1)}
      >
        {skills !== null && (
          <section
            className="fs-extras-col"
            aria-labelledby={skillsHead}
            data-testid="first-extras-skills"
          >
            <h2 id={skillsHead} className="fs-extras-head">
              <Say>{lb(lang, "Skills")}</Say>
            </h2>
            <p className="fs-extras-what">
              <Say>
                {sk(
                  lang,
                  "A skill is a saved way of doing a task. Clauseo follows it every time that task comes up.",
                )}
              </Say>
            </p>
            <HeadingLevel level={3}>{skills}</HeadingLevel>
          </section>
        )}
        {tools !== null && (
          <section
            className="fs-extras-col"
            aria-labelledby={toolsHead}
            data-testid="first-extras-tools"
          >
            <h2 id={toolsHead} className="fs-extras-head">
              <Say>{sk(lang, "Tools")}</Say>
            </h2>
            <p className="fs-extras-what">
              <Say>{sk(lang, "A tool lets Clauseo look things up for you, such as case law.")}</Say>
            </p>
            <HeadingLevel level={3}>{tools}</HeadingLevel>
          </section>
        )}
      </div>
      <div className="fs-go">
        <Button
          kind="tone"
          size="large"
          onClick={onContinue}
          ref={continueRef}
          data-testid="first-extras-continue"
        >
          {w("Continue")}
        </Button>
      </div>
      <p className="fs-fine-line fs-extras-later" data-testid="first-extras-later">
        <Say>
          {sk(
            lang,
            "You can add more, write your own, or remove these at any time in Skills and connectors, at the foot of the list on the left.",
          )}
        </Say>
      </p>
    </section>
  );
}
