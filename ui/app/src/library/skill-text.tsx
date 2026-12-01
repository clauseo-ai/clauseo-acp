// A skill's own text, as Clauseo's agent reads it, in the well of the question before it is added (Read the whole
// skill): its Markdown drawn plainly, with no renderer to load: a heading line (`#`) as a heading in the text's voice,
// a list line as itself, every other line as written, and a code fence's marks left out. Plain text only: nothing in it
// is a link, an image or markup the page runs.
import type { ReactNode } from "react";
import { skillLines } from "./skill-text-lines.ts";

export function SkillText({ text }: { text: string }): ReactNode {
  return (
    <div className="skill-text" data-testid="skill-text" dir="auto" lang="en">
      {skillLines(text).map((line, i) =>
        line.kind === "head" ? (
          <p key={i} className="skill-text-head">
            {line.words}
          </p>
        ) : line.kind === "gap" ? (
          <span key={i} className="skill-text-gap" aria-hidden="true" />
        ) : (
          <p key={i} className="skill-text-line">
            {line.words}
          </p>
        ),
      )}
    </div>
  );
}
