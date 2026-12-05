// The face of a quote's chip (quote-text.ts): the document's file type icon in its colour, its name, and under it the
// page and the words, cut to one line; to assistive technology "Quote from Lease deed.pdf" and the words. The composer's
// paste chips (paste-chips.tsx) and a sent question (room/thread/asked-papers.tsx) each draw it in their own box.
import { createElement } from "react";
import { fileToneOf, fileTypeIcon } from "../icons/file-type.ts";
import { useThreadWords } from "../lib/words-thread.ts";
import { chipLabel } from "./composer-papers.ts";
import { nameOfPath, type QuoteText } from "./quote-text.ts";

export function QuoteFace({ quote, id }: { quote: QuoteText; id?: string }) {
  const w = useThreadWords();
  const name = nameOfPath(quote.path);
  const words = quote.words.replace(/\s+/gu, " ");
  return (
    <>
      <span className="q-quote-icon" data-tone={fileToneOf(name)} aria-hidden="true">
        {createElement(fileTypeIcon(name), { size: 18 })}
      </span>
      <span className="q-quote-words">
        <span className="q-quote-name" title={quote.path}>
          <span className="sr-only">{w.th("Quote from {name}", { name })}</span>
          <span aria-hidden="true">{chipLabel(name)}</span>
        </span>
        <span className="q-quote-said" {...(id === undefined ? {} : { id })}>
          {quote.page === undefined
            ? `“${words}”`
            : w.th("Page {n} · “{words}”", { n: String(quote.page), words })}
        </span>
      </span>
    </>
  );
}
