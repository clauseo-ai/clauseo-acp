// From 640 px every window is the desktop room (tokens-theme.css's --breakpoint-mid; one column only at a phone's
// width), and from 640 to 999 px (responsive.css's pane-over block) the papers have no column: the work takes the
// window's width and the papers stand as a fixed panel over it, above the folded rail's, with their own scroll.
// happy-dom lays nothing out, so the rules are read from the stylesheets; the open and close are
// room/papers-over.test.tsx's, and the room at 820 px is in the PR's screenshots.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync(new URL("responsive.css", import.meta.url), "utf8");
const theme = readFileSync(new URL("../styles/tokens-theme.css", import.meta.url), "utf8");

/** The pane-over block. */
function band(): string {
  const at = css.indexOf("@variant pane-over {");
  expect(at).toBeGreaterThan(-1);
  return css.slice(at);
}

/** The declarations of `selector`'s rule in `text`, or null where there is none. */
function rule(text: string, selector: string): string | null {
  const at = text.indexOf(`${selector} {`);
  if (at === -1) return null;
  const open = text.indexOf("{", at);
  return text.slice(open + 1, text.indexOf("}", open));
}

test("one column only under 640 px; the rail folds and the papers stand over the work from 640 to 999 px", () => {
  expect(theme).toMatch(/--breakpoint-mid: 640px;/);
  expect(theme).toMatch(
    /@custom-variant rail-folded \(@media \(min-width: 640px\) and \(max-width: 1199px\)\);/,
  );
  expect(theme).toMatch(
    /@custom-variant pane-over \(@media \(min-width: 640px\) and \(max-width: 999\.98px\)\);/,
  );
  expect(rule(band(), ".room-window")).toMatch(/--pane-w: 0px;/);
});

test("from 640 to 999 px the papers stand as a fixed panel over the work, above the rail's, scrolling on their own", () => {
  const panel = rule(band(), ".room-pane");
  expect(panel).toMatch(/position: fixed;/);
  expect(panel).toMatch(/overflow-y: auto;/);
  expect(panel).toMatch(/margin: 0;/);
  const z = (text: string | null) => Number(/z-index: (\d+);/.exec(text ?? "")?.[1]);
  const railAt = css.indexOf("@variant rail-folded {");
  expect(z(panel)).toBeGreaterThan(z(rule(css.slice(railAt), ".room-rail")));
});
