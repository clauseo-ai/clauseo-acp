// Where a file link in an answer points inside its file (decision record 0068): a page, and the words to mark there,
// read from the link's fragment. Clauseo's instructions ask the agent for `Lease%20deed.pdf#page=6&text=not%20less%20than`
// (crates/profile/assets/instructions/legal.md); agents write it in other ways too, so the grammar is tolerant:
//
// - parts joined by `&` or `;`, each `key=value`, keys in any case;
// - the page: `page=6`, `p=6`, or a bare `page6`, `p6`, `page-6`; a whole number from 1;
// - the words: `text=`, `search=`, `quote=`, `words=` or `highlight=`, percent-decoded, with `+` read as a space where
//   the words hold no space of their own; a text fragment's `:~:text=` too, its start alone
//   (`prefix-,start,end,-suffix` gives `start`); quotes around the words dropped.
//
// Nothing else is read: a fragment that names neither (`#L12`, `#section-3`) points nowhere.

/** A place in a file: a page (1-based), the words to mark, or both. */
export type PaperPoint = { readonly page?: number; readonly words?: string };

const WORD_KEYS = new Set(["text", "search", "quote", "words", "highlight"]);

/** `text` percent-decoded, or as written when that is malformed. */
function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** A text fragment's start: `prefix-,start,end,-suffix` gives `start`. */
function startOf(value: string): string {
  const parts = value.split(",");
  if (parts.length > 1 && parts[0]?.endsWith("-")) parts.shift();
  return parts[0] ?? "";
}

/** The words as written: decoded, `+` as a space where they hold none, quotes and spaces at the ends dropped. */
function wordsOf(raw: string, fragment: boolean): string {
  const value = fragment ? startOf(raw) : raw;
  let words = decoded(value);
  if (!/\s/.test(words) && words.includes("+")) words = words.replaceAll("+", " ");
  return words
    .replace(/^[\s"'“”‘’]+|[\s"'“”‘’]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Where `href`'s fragment points, or undefined when it names neither a page nor words. */
export function paperPointOf(href: string): PaperPoint | undefined {
  const hash = href.indexOf("#");
  if (hash < 0) return undefined;
  let page: number | undefined;
  let words: string | undefined;
  const fragment = href.slice(hash + 1);
  const [plain = "", directive] = fragment.split(":~:", 2);
  const parts = plain.split(/[&;]/).map((part) => ({ part, fragment: false }));
  if (directive !== undefined)
    parts.push(...directive.split("&").map((part) => ({ part, fragment: true })));
  for (const { part, fragment: inDirective } of parts) {
    const eq = part.indexOf("=");
    const key = (eq < 0 ? part : part.slice(0, eq)).trim().toLowerCase();
    const value = eq < 0 ? "" : part.slice(eq + 1);
    if (eq < 0) {
      const bare = /^(?:page|p)[-_ ]?(\d+)$/i.exec(decoded(part).trim());
      if (bare?.[1] !== undefined && page === undefined) page = Number(bare[1]);
      continue;
    }
    if ((key === "page" || key === "p") && page === undefined) {
      const n = /^\s*(\d+)\s*$/.exec(decoded(value));
      if (n?.[1] !== undefined) page = Number(n[1]);
    } else if (WORD_KEYS.has(key) && words === undefined) {
      const w = wordsOf(value, inDirective);
      if (w !== "") words = w;
    }
  }
  if (page !== undefined && (!Number.isSafeInteger(page) || page < 1)) page = undefined;
  if (page === undefined && words === undefined) return undefined;
  return { ...(page === undefined ? {} : { page }), ...(words === undefined ? {} : { words }) };
}
