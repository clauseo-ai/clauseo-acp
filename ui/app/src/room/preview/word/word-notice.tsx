// What the preview says about the file itself, over the desk: why it can't be drawn (with Try again where reading it
// again may help, and Open in Word), and, for a file it draws that Word calls damaged and offers to repair, one quiet
// line saying so, with Open in Word.
import type { ParseFailure } from "@clauseo/components/docx/model.ts";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { dw, type DocxKey } from "@clauseo/components/lib/words-docx.ts";
import { rdt } from "@clauseo/components/lib/words-reader.ts";
import { Button } from "@clauseo/components/ui/button.tsx";

/** Why a file isn't drawn: what the reader found, or "load" when its bytes never came. */
export type Failure = ParseFailure | "load";

const FAILED: Readonly<Record<Failure, DocxKey>> = {
  load: "Clauseo couldn't open this file.",
  not_docx: "This file isn't a Word document Clauseo can read.",
  protected: "This document is protected with a password. Open it in Word to read it.",
  too_large: "This document is too large to show here. Open it in Word to read it.",
  broken: "This document is damaged, so Clauseo can't show it. Word may still open it.",
};

export function WordFailed({
  failed,
  onAgain,
  onOpenInWord,
}: {
  failed: Failure;
  onAgain: () => void;
  onOpenInWord: () => void;
}) {
  const { lang } = useDisplay();
  return (
    <div className="wv-said-line" role="alert" data-testid="wv-failed" data-why={failed}>
      <p>{dw(lang, FAILED[failed])}</p>
      <div className="wv-acts">
        {failed === "load" && (
          <Button kind="tone" size="small" onClick={onAgain}>
            {dw(lang, "Try again")}
          </Button>
        )}
        <Button kind="primary" size="small" onClick={onOpenInWord}>
          {rdt(lang, "Open in Word")}
        </Button>
      </div>
    </div>
  );
}

export function WordRepair({ onOpenInWord }: { onOpenInWord: () => void }) {
  const { lang } = useDisplay();
  return (
    <div className="wv-repair" role="note" data-testid="wv-repair">
      <span>{dw(lang, "Word will offer to repair this file when it opens it.")}</span>
      <button tabIndex={0} type="button" className="wv-repair-open" onClick={onOpenInWord}>
        {rdt(lang, "Open in Word")}
      </button>
    </div>
  );
}
