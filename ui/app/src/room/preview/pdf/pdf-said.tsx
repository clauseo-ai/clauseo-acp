// What the PDF view says in place of the pages (pdf-view.tsx): the password ask, in the pane, and a failure as a
// sentence with a way on (Open with another program, or Try again), never a blank pane or a raw error.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { pw } from "@clauseo/components/lib/words-preview.ts";
import { IconPadlock } from "@clauseo/components/icons/icons.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { useEffect, useRef, useState } from "react";
import type { PdfFailure } from "./failure.ts";

export function PasswordAsk({
  again,
  onGive,
  onOpenOutside,
}: {
  /** The last password given did not open it. */
  again: boolean;
  onGive: (password: string) => void;
  onOpenOutside: () => void;
}) {
  const { lang } = useDisplay();
  const [password, setPassword] = useState("");
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus({ preventScroll: true });
    if (again) field.current?.select();
  }, [again]);
  return (
    <form
      className="pv-said"
      data-testid="pdf-password"
      onSubmit={(e) => {
        e.preventDefault();
        if (password !== "") onGive(password);
      }}
    >
      <IconPadlock size={20} className="pv-said-icon" />
      <p className="pv-said-line">{pw(lang, "This document is locked with a password.")}</p>
      <input
        ref={field}
        className="pv-password"
        type="password"
        autoComplete="off"
        aria-label={pw(lang, "Password")}
        placeholder={pw(lang, "Password")}
        aria-invalid={again || undefined}
        aria-describedby={again ? "pv-password-again" : undefined}
        value={password}
        onChange={(e) => setPassword(e.currentTarget.value)}
      />
      {again && (
        <p className="pv-said-note" id="pv-password-again" role="alert">
          {pw(lang, "That password didn't open it. Try again.")}
        </p>
      )}
      <div className="pv-said-acts">
        <Button kind="quiet" size="small" type="button" onClick={onOpenOutside}>
          {pw(lang, "Open")}
        </Button>
        <Button kind="primary" size="small" type="submit" disabled={password === ""}>
          {pw(lang, "Open it")}
        </Button>
      </div>
    </form>
  );
}

const LINES = {
  broken: "This PDF is damaged, so Clauseo can't show it. Another program may still open it.",
  gone: "This document is no longer in the matter's folder.",
  late: "The matter's folder didn't answer in time.",
} as const;

export function Failed({
  failure,
  onOpenOutside,
  onAgain,
}: {
  failure: PdfFailure;
  onOpenOutside: () => void;
  onAgain: () => void;
}) {
  const { lang } = useDisplay();
  const line =
    failure === "broken" || failure === "gone" || failure === "late"
      ? LINES[failure]
      : "Clauseo couldn't show this document.";
  return (
    <div className="pv-said" role="alert" data-testid="pdf-failed" data-failure={failure}>
      <p className="pv-said-line">{pw(lang, line)}</p>
      <div className="pv-said-acts">
        {failure === "late" || failure === "unknown" ? (
          <Button kind="quiet" size="small" onClick={onAgain}>
            {pw(lang, "Try again")}
          </Button>
        ) : null}
        {failure !== "gone" && (
          <Button kind="primary" size="small" onClick={onOpenOutside}>
            {pw(lang, "Open")}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Over pages kept while the matter's folder did not answer: a quiet line at the foot, with Try again, the pages
 * still readable above it. */
export function Slow({ onAgain }: { onAgain: () => void }) {
  const { lang } = useDisplay();
  return (
    <div className="pv-slow" role="status" data-testid="pdf-slow">
      <span>{pw(lang, LINES.late)}</span>
      <Button kind="quiet" size="small" onClick={onAgain}>
        {pw(lang, "Try again")}
      </Button>
    </div>
  );
}
