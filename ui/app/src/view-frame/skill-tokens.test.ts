// The interactive-views guide (crates/profile/assets/guides/) tells the agent which tokens it may use (its "## Tokens
// you can use" section); the room lends exactly VIEW_TOKENS. The two lists are one list in two files that cannot share
// it, so this fails when they disagree: a name the guide offers that the frame never gets would draw nothing, and one
// the frame gets that the guide leaves out goes unused.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { VIEW_TOKENS } from "./tokens.ts";

const SKILL = new URL(
  "../../../../crates/profile/assets/guides/interactive-views.md",
  import.meta.url,
);
const HEADING = "## Tokens you can use";

/** The backticked `--names` in the section headed HEADING, up to the next heading of its level or above. */
function tokensIn(markdown: string): string[] {
  const lines = markdown.split("\n");
  const at = lines.findIndex((l) => l.trim() === HEADING);
  if (at < 0) return [];
  const end = lines.findIndex((l, i) => i > at && /^#{1,2} /.test(l));
  const section = lines.slice(at + 1, end < 0 ? undefined : end).join("\n");
  return [...section.matchAll(/`(--[a-z0-9-]+)`/g)].map((m) => m[1]!);
}

test("the skill's tokens are exactly the tokens the room lends, each once", () => {
  const named = tokensIn(readFileSync(SKILL, "utf8"));
  expect(named.length).toBeGreaterThan(0);
  expect(new Set(named).size).toBe(named.length);
  expect([...named].sort()).toEqual([...VIEW_TOKENS].sort());
});

test("the reader takes only the section's backticked names, and a list that differs fails", () => {
  const planted = [
    "## Before",
    "`--brand`",
    HEADING,
    "Use `var()` with `--ground` and `--s3`; not --plain.",
    "### A sub-heading inside it",
    "`--quiet`",
    "## After",
    "`--red`",
  ].join("\n");
  expect(tokensIn(planted)).toEqual(["--ground", "--s3", "--quiet"]);
  expect(tokensIn("no such heading")).toEqual([]);
  expect([...tokensIn(planted)].sort()).not.toEqual([...VIEW_TOKENS].sort());
});
