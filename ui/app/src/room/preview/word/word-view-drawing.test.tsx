// @vitest-environment happy-dom
// The Word preview at its interface, a page is drawn when it is drawn: a reload that cuts another short builds every
// block the first left as a placeholder, notes are built after the body a slice at a time and put in place whole,
// and the view reports a version drawn only once every block of it is real.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { p, r } from "@clauseo/components/docx/samples.ts";
import { docx } from "@clauseo/components/docx/samples-build.ts";
import { WordView } from "./word-view.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
beforeEach(() => {
  const css = ((globalThis as { CSS?: { escape?: (s: string) => string } }).CSS ??= {});
  css.escape ??= (s: string) => s.replace(/["\\]/g, "\\$&");
});
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const noop = () => {};
const tick = () => act(async () => new Promise((res) => setTimeout(res, 5)));
/** Every version the view reported drawn, with how many placeholders and empty notes stood on the page then. */
const drawn: { v: string; waiting: number; notes: number }[] = [];

function render(bytes: Uint8Array, version: string) {
  if (root === null) {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  }
  return act(async () =>
    root!.render(
      <WordView
        name="Long.docx"
        version={version}
        expanded={false}
        onExpand={noop}
        onCollapse={noop}
        onOpenInWord={noop}
        onAsk={noop}
        load={() => Promise.resolve(bytes.slice().buffer)}
        onDrawn={(v) =>
          drawn.push({
            v,
            waiting: document.querySelectorAll(".wv-wait").length,
            notes: document.querySelectorAll(".wv-note").length,
          })
        }
      />,
    ),
  );
}
async function until(done: () => boolean, rounds = 2000) {
  for (let i = 0; i < rounds && !done(); i++) await tick();
}

const clauses = (tag: string, n = 3000) =>
  docx({ body: Array.from({ length: n }, (_, i) => p(r(`${tag} clause ${i}.`))).join("") });

test("a reload cut short by another leaves no placeholder behind: every block of the last version is built before it is reported drawn", async () => {
  drawn.length = 0;
  await render(await clauses("First"), "1");
  await until(() => drawn.length === 1);
  // every clause changed: a slice is built at once and the rest stand as placeholders, filled a frame at a time
  const second = await clauses("Second");
  await render(second, "2");
  await until(() => document.querySelector(".wv-wait") !== null);
  expect(document.querySelector(".wv-wait")).not.toBeNull();
  // the same bytes again, as a new version, while the placeholders still stand
  await render(second, "3");
  expect(document.querySelector(".wv-wait")).not.toBeNull();
  await until(() => drawn.some((d) => d.v === "3"));
  expect(drawn.find((d) => d.v === "3")?.waiting).toBe(0);
  expect(document.querySelectorAll(".wv-wait")).toHaveLength(0);
  const words = [...document.querySelectorAll(".wv-sbody > .wp")].map((e) => e.textContent);
  expect(words).toHaveLength(3000);
  expect(words.every((w, i) => w === `Second clause ${i}.`)).toBe(true);
});

test("notes are built after the body and put in place whole; the drawing is reported once they are", async () => {
  drawn.length = 0;
  const n = 300;
  const ref = (id: number) =>
    `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="${id}"/></w:r>`;
  const bytes = await docx({
    body: Array.from({ length: n }, (_, i) => p(r(`Clause ${i}.`) + ref(i + 2))).join(""),
    footnotes: Array.from(
      { length: n },
      (_, i) =>
        `<w:footnote w:id="${i + 2}"><w:p><w:r><w:footnoteRef/></w:r>${r(` Note ${i}.`)}</w:p></w:footnote>`,
    ).join(""),
  });
  await render(bytes, "1");
  // the body's first blocks on the page: no note row stands yet, half built or empty
  await until(() => document.querySelector(".wv-sbody .wp") !== null, 4000);
  expect(document.querySelectorAll(".wv-note")).toHaveLength(0);
  await until(() => drawn.length === 1);
  expect(drawn[0]).toEqual({ v: "1", waiting: 0, notes: n });
  expect(document.querySelector(".wv-note:last-child")?.textContent).toContain(`Note ${n - 1}.`);
});
