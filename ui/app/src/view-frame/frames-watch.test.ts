// @vitest-environment happy-dom
// The last guard against a child frame: whatever route put one in (here, the engine's own insertion, unsealed, as the
// parser's would be), the observer takes it out, inside a nested element too, and says so.
import { expect, test } from "vitest";
import { watchFrames } from "./frames.ts";

test("a frame put in by a route the seal can't see is taken out by the observer", async () => {
  const problems: string[] = [];
  watchFrames(window as Window & typeof globalThis, (t) => problems.push(t));
  const div = document.createElement("div");
  document.body.append(div);
  div.append(document.createElement("iframe"));
  const section = document.createElement("section");
  section.append(document.createElement("embed"));
  div.append(section);
  expect(document.querySelectorAll("iframe, embed")).toHaveLength(2);
  await new Promise((r) => setTimeout(r, 0));
  expect(document.querySelectorAll("iframe, embed")).toHaveLength(0);
  expect(problems.length).toBeGreaterThanOrEqual(2);
});
