// When a token stands alone in the field's words, the one rule the tokens (composer-tokens-logic.ts) and the papers'
// chips (composer-papers.ts) both read: a pick leaves it with whitespace or the field's edge on both sides, and one
// typed against reads as plain text until the space is back. A token whose own text starts or ends with whitespace (a
// paper's chip, which carries its own room on both sides) needs none beside it on that side, so a chip stands alone
// whatever is typed against it.

const WS = /\s/u;

/** Whether the token at `start` to `end` of `value` stands alone. */
export const standsAlone = (value: string, start: number, end: number): boolean =>
  (start === 0 || WS.test(value[start - 1] ?? "") || WS.test(value[start] ?? "")) &&
  (end >= value.length || WS.test(value[end] ?? "") || WS.test(value[end - 1] ?? ""));
