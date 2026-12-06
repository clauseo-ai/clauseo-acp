// Words quoted from a document (a preview's Ask about this), as the plain text they go to the agent as and back: a
// head naming the document by its path in the matter, and its page when the document has pages, then each line of the
// words after "> ", the whole opened by QUOTED, a mark that shows nothing. The composer holds it as a paste chip
// (paste-chips.tsx draws it as the quote's chip) and a sent question shows it as the same chip
// (room/thread/asked-papers.ts): what the agent reads is this text, nothing more. Only text that opens with the mark
// reads back as a quote, so words in the same form that the app did not make here (typed, pasted, or in a question
// sent before quotes had the mark: 0.1.0 had no Ask about this) show as the words they are. One home for the form:
// made here, read here.

/** The mark a quote made here opens with: an invisible separator (U+2063), which shows nothing. */
const QUOTED = "\u2063";

/** A quote: the document's path in the matter, the page the words stand on where it has pages, and the words. */
export type QuoteText = { readonly path: string; readonly page?: number; readonly words: string };

/** The head and its lines, as made below: the path a JSON string (a `"` or `\\` in a file's name escaped). */
const FORM =
  /^\u2063From (?:page ([1-9]\d{0,5}) of )?("(?:[^"\\\n]|\\.)+"):\n(> [^\n]*(?:\n> [^\n]*)*)/u;

/** `quote` as the text it goes as; null for no words. The path goes as a JSON string, so a line break or a quote mark
 * in a file's name (macOS and Linux allow both) is escaped and comes back as it was. */
export function quoteText(quote: QuoteText): string | null {
  const words = quote.words.trim();
  if (words === "" || quote.path === "") return null;
  const page = quote.page === undefined ? "" : `page ${quote.page} of `;
  const lines = words
    .split(/\r\n|\r|\n/u)
    .map((line) => `> ${line}`)
    .join("\n");
  return `${QUOTED}From ${page}${JSON.stringify(quote.path)}:\n${lines}`;
}

/** The path a head's JSON string holds, or null when it does not read as one. */
function pathOf(quoted: string): string | null {
  try {
    const path: unknown = JSON.parse(quoted);
    return typeof path === "string" && path !== "" ? path : null;
  } catch {
    return null;
  }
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
  const path = pathOf(m[2] ?? "");
  if (path === null) return null;
  return {
    quote: { path, ...(page === undefined ? {} : { page }), words },
    length: m[0].length,
  };
}

/** The quote `text` is, whole; null when it is anything else. */
export function quoteOf(text: string): QuoteText | null {
  const at = quoteAt(text);
  return at !== null && at.length === text.length ? at.quote : null;
}

/** The quotes `text` opens with (as the composer puts them, with any whitespace between) and the words after them:
 * what a title or the pinned question says of a question asked about quoted words. */
export function headQuotes(text: string): { quotes: QuoteText[]; rest: string } {
  const quotes: QuoteText[] = [];
  let from = 0;
  for (;;) {
    const rest = text.slice(from);
    const gap = rest.length - rest.trimStart().length;
    const at = quoteAt(rest.slice(gap));
    if (at === null) break;
    quotes.push(at.quote);
    from += gap + at.length;
  }
  return { quotes, rest: text.slice(from).trim() };
}

/** What keeps text from reading as a quote: a word joiner (U+2060), which shows nothing, before its first word. */
const NOT_A_QUOTE = "\u2060";

/** `text` as words, never a quote: text from outside Ask about this (a paste, a drop) that opens with a quote's mark,
 * copied from a quote shown elsewhere, gets NOT_A_QUOTE first, so it shows and goes as the plain text it is and never
 * comes back as a quote's chip, which says its words came from that file through Ask about this. */
export function plain(text: string): string {
  return quoteAt(text.trimStart()) === null ? text : NOT_A_QUOTE + text;
}

/** A path's last part: the name a quote's chip shows. */
export const nameOfPath = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
