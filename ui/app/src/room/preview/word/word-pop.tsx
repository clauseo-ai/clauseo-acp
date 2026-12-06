// The pop-up over words the lawyer selected: Ask about this, where the tab has a composer to take the quote, and Copy.
// Without one it offers Copy alone, never a key that does nothing.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { dw } from "@clauseo/components/lib/words-docx.ts";

export function WordPop({
  pop,
  onAsk,
  onDone,
}: {
  pop: { x: number; y: number; text: string };
  onAsk: ((words: string) => void) | undefined;
  /** The pop-up has done its work: it closes. */
  onDone: () => void;
}) {
  const { lang } = useDisplay();
  const ask = (take: (words: string) => void) => {
    take(pop.text);
    document.getSelection()?.removeAllRanges();
    onDone();
  };
  const copy = () => {
    void navigator.clipboard?.writeText(pop.text).catch(() => document.execCommand("copy"));
    onDone();
  };
  return (
    <div className="wv-pop" role="toolbar" style={{ left: pop.x, top: pop.y }} data-testid="wv-pop">
      {onAsk !== undefined && (
        <>
          <button tabIndex={0} type="button" onClick={() => ask(onAsk)} data-testid="wv-ask">
            {dw(lang, "Ask about this")}
          </button>
          <i aria-hidden="true" />
        </>
      )}
      <button tabIndex={0} type="button" onClick={copy} data-testid="wv-copy">
        {dw(lang, "Copy")}
      </button>
    </div>
  );
}
