// A tool's browser sign-in that has waited a while (UC-1655, UC-1656): on its row in Settings › Tools and on its card in
// first start's step, under "Finish signing in, in your browser.", a line for a lawyer whose sign-up swallowed the
// sign-in or who closed the page, and Open sign-in again, which starts the sign-in over (the host cancels the waiting
// one and opens a new page, its own state and PKCE pair) without Cancel first. Mounted while the sign-in waits and keyed
// by each start, so it shows again only after the next one has waited as long (sign-in-wait.ts).
import type { Lang } from "@clauseo/components/lib/display.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { say } from "@clauseo/components/lib/words-ui.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { use, useEffect, useState } from "react";
import { SignInAgainAfter } from "./sign-in-wait.ts";

export function SignInAgain({
  lang,
  name,
  noteClass,
  onAgain,
}: {
  lang: Lang;
  /** The tool's name, for the button's label. */
  name: string;
  /** The line's class: the row's or the card's note. */
  noteClass: string;
  onAgain: () => void;
}) {
  const after = use(SignInAgainAfter);
  const [long, setLong] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLong(true), after);
    return () => clearTimeout(timer);
  }, [after]);
  if (!long) return null;
  return (
    <>
      <p className={noteClass} role="status" data-testid="sign-in-again-line">
        {say(
          sg(
            lang,
            "Signing up first, or closed the page? When you're ready, press Open sign-in again.",
          ),
        )}
      </p>
      <Button
        kind="tone"
        size="small"
        aria-label={`${sg(lang, "Open sign-in again")} ${name}`}
        data-testid="sign-in-again"
        onClick={onAgain}
      >
        {sg(lang, "Open sign-in again")}
      </Button>
    </>
  );
}
