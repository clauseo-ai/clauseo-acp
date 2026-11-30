// kit.css is built on the tokens the room lends and no others, and every lent name is a real token of the design
// system's tokens: the frame has only the lent ones, so a name off the list would resolve to nothing there.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { VIEW_TOKENS } from "./tokens.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const names = (css: string) =>
  new Set([...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/--[a-z0-9-]+/g)].map((m) => m[0]));

test("kit.css uses only the names on the lent tokens' list", () => {
  const lent = new Set<string>(VIEW_TOKENS);
  const used = names(read("./kit.css"));
  expect(used.size).toBeGreaterThan(40);
  expect([...used].filter((n) => !lent.has(n))).toEqual([]);
});

test("every lent token is a token of the design system", () => {
  const defined = new Set<string>();
  for (const file of ["colour", "type", "parts"]) {
    const css = read(`../../../components/src/styles/tokens-${file}.css`);
    for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:/g)) defined.add(m[1]!);
  }
  expect(VIEW_TOKENS.filter((n) => !defined.has(n))).toEqual([]);
  expect(new Set(VIEW_TOKENS).size).toBe(VIEW_TOKENS.length);
});

test("a name off the list fails the rule", () => {
  const lent = new Set<string>(VIEW_TOKENS);
  const used = names(".x { color: var(--brand); margin: var(--s3) }");
  expect([...used].filter((n) => !lent.has(n))).toEqual(["--brand"]);
});

test("html and body take their content's height: a page can't pin them to the frame and collapse its view", () => {
  const css = read("./kit.css").replace(/\/\*[\s\S]*?\*\//g, "");
  expect(css).toMatch(
    /html,\s*body\s*\{\s*height:\s*auto\s*!important;\s*min-height:\s*0\s*!important;\s*\}/,
  );
});
