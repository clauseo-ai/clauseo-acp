// Clauseo's author name (author.ts) is the profile's default author, the one stetdoc writes Clauseo's changes under.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { CLAUSEO_AUTHOR } from "./author.ts";

test("the preview's Clauseo author is the profile's DEFAULT_AUTHOR", () => {
  const rust = readFileSync(
    new URL("../../../../../crates/profile/src/instructions.rs", import.meta.url),
    "utf8",
  );
  expect(/pub const DEFAULT_AUTHOR: &str = "([^"]+)";/.exec(rust)?.[1]).toBe(CLAUSEO_AUTHOR);
});
