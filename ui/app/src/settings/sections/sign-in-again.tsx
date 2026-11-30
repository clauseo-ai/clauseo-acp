// A tool's browser sign-in that has waited a while (UC-1655, UC-1656): on its row in Settings › Tools and on its card in
// first start's step, under "Finish signing in, in your browser.", a line for a lawyer whose sign-up swallowed the
// sign-in or who closed the page, and Open sign-in again, which starts the sign-in over (the host cancels the waiting
// one and opens a new page, its own state and PKCE pair) without Cancel first. Mounted while the sign-in waits. The
// wait counts from when the sign-in started, as the host says it (`sign_in_since`), so a remount, Settings opened
// again, or the card on Home after Settings waits only what is left; a new start waits anew (sign-in-wait.ts). Mounted
// again by this window's own press (`pressed`), a start older than the mount is the sign-in just started over, until
// the host's view catches up, so the wait counts from the mount.
import type { Lang } from "@clauseo/components/lib/display.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { say } from "@clauseo/components/lib/words-ui.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { use, useEffect, useState } from "react";
import { SignInAgainAfter, waitLeft } from "./sign-in-wait.ts";

export function SignInAgain({
  lang,
  name,
  since: known,
  noteClass,
  pressed = false,
  onAgain,
}: {
  lang: Lang;
  /** When the waiting sign-in started, on the host's clock (`McpServerView.sign_in_since`); left out, the wait
   * counts from this mount. */
  since?: number | undefined;
  /** The tool's name, for the button's label. */
  name: string;
  /** The line's class: the row's or the card's note. */
  noteClass: string;
  /** Mounted by this window's own press (Sign in, Open sign-in again): a `since` from before the mount is the old
   * sign-in's. */
  pressed?: boolean;
  onAgain: () => void;
}) {
  const after = use(SignInAgainAfter);
  const [mounted] = useState(() => Date.now());
  const since = pressed && known !== undefined && known < mounted ? undefined : known;
  // the start the wait ran out for: a new start (a new `since`) waits anew
  const start = `${since ?? "mount"}:${after}`;
  const [waited, setWaited] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(start), Math.max(0, waitLeft(since, after)));
    return () => clearTimeout(timer);
  }, [start, since, after]);
  if (waited !== start) return null;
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
