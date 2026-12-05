// What a picked mention reads as in the field, on its own: the composer's handle puts attached papers in with it at
// first paint (composer.tsx's mention), and the `@` menu's rules (composer-mention-logic.ts, in the menu's chunk)
// re-export it, so neither loads the other.

// whitespace, a bracket or a quote would end or confuse the token as plain words: such a path goes in quotes
const QUOTE = /[\s()[\]{}<>"]/u;

/** What a picked mention puts in the field: `@` and its text (a paper's path in the matter folder), in double quotes
 * when the text holds whitespace, a bracket or a quote: `@Notice.pdf`, `@"Pleadings/Board minutes.pdf"`. The token is
 * held by its range (composer-tokens.ts), never parsed back, so a quote inside the quotes needs no escape. */
export function mentionText(text: string): string {
  return QUOTE.test(text) ? `@"${text}"` : `@${text}`;
}
