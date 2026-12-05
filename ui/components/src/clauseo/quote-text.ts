// Words quoted from a document (a preview's Ask about this), as the plain text they go to the agent as and back: a
// head naming the document by its path in the matter, and its page when the document has pages, then each line of the
// words after "> ". The composer holds it as a paste chip (paste-chips.tsx draws it as the quote's chip) and a sent
// question shows it as the same chip (room/thread/asked-papers.ts): what the agent reads is this text, nothing more.
// One home for the form: made here, read here.

/** A quote: the document's path in the matter, the page the words stand on where it has pages, and the words. */
export type QuoteText = { readonly path: string; readonly page?: number; readonly words: string };

/** The head and its lines, as made below; a path holds no `"` or line break. */
const FORM = /^From (?:page ([1-9]\d{0,5}) of )?"([^"\n]+)":\n(> [^\n]*(?:\n> [^\n]*)*)/u;

/** `quote` as the text it goes as; null for a path that can't stand in the head or for no words. */
export function quoteText(quote: QuoteText): string | null {
  const words = quote.words.trim();
  if (words === "" || /["\n]/u.test(quote.path)) return null;
  const page = quote.page === undefined ? "" : `page ${quote.page} of `;
  const lines = words
    .split(/\r\n|\r|\n/u)
    .map((line) => `> ${line}`)
    .join("\n");
  return `From ${page}"${quote.path}":\n${lines}`;
}

/** The quote `text` opens with, its words as they were, and the length of its text; null when it opens with none. */
export function quoteAt(text: string): { quote: QuoteText; length: number } | null {
  const m = FORM.exec(text);
  if (m === null) return null;
  const words = (m[3] ?? "")
    .split("\n")
    .map((line) => line.slice(2))
    .join("\n");
  const page = m[1] === undefined ? undefined : Number(m[1]);
  return {
    quote: { path: m[2] ?? "", ...(page === undefined ? {} : { page }), words },
    length: m[0].length,
  };
}

/** The quote `text` is, whole; null when it is anything else. */
export function quoteOf(text: string): QuoteText | null {
  const at = quoteAt(text);
  return at !== null && at.length === text.length ? at.quote : null;
}

/** A path's last part: the name a quote's chip shows. */
export const nameOfPath = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
