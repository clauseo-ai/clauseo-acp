// From 640 to 999 px (responsive.css's last block) the room keeps the window's height: the conversation scrolls in its
// own surface, the composer stands at its foot, unstuck, and the papers stand as a fixed panel over the work, above
// it, with their own scroll. happy-dom lays nothing out, so the rules are read from the stylesheet; the open and close
// are room/papers-over.test.tsx's.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync(new URL("responsive.css", import.meta.url), "utf8");

/** The 640 to 999 px block. */
function band(): string {
  const at = css.indexOf("@variant side {");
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

test("from 640 to 999 px the room keeps the window's height and the conversation scrolls inside it", () => {
  expect(band()).toMatch(
    /\.room-window,\s*:root \.room-window\[data-wall="hidden"\] \{[^}]*height: var\(--view-dh\);[^}]*overflow: hidden;/,
  );
  expect(rule(band(), ".room-centre")).toMatch(/display: flex;/);
  expect(rule(band(), ".room-thread")).toMatch(/overflow-y: auto;/);
  expect(band()).toMatch(/\.room-centre\[data-more\] \.room-composer \{[^}]*position: static;/);
});

test("from 640 to 999 px the papers stand as a fixed panel over the work, scrolling on their own", () => {
  const panel = rule(band(), ".room-pane");
  expect(panel).toMatch(/position: fixed;/);
  expect(panel).toMatch(/overflow-y: auto;/);
  expect(Number(/z-index: (\d+);/.exec(panel ?? "")?.[1])).toBeGreaterThan(2);
});
