// @vitest-environment happy-dom
// The Word preview at its interface, second round: Final and Original read as stetdoc's accept and reject of every
// change leave the file (paragraphs joined, numbers moved), symbol fonts the computer lacks are mapped or fall back to
// the plain bullet, a press on a change takes it in hand, sections stand as panels of their own widths, an exact row
// clips, and floating pictures carry their wrap.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { notice } from "@clauseo/components/docx/samples.ts";
import {
  floats,
  order,
  sections,
  symbols,
  views,
  VIEWS_FINAL,
  VIEWS_ORIGINAL,
} from "@clauseo/components/docx/samples-more.ts";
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

async function mount(bytes: Uint8Array) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const noop = () => {};
  await act(async () =>
    root!.render(
      <WordView
        name="x.docx"
        version="1"
        load={() => Promise.resolve(bytes.slice().buffer)}
        expanded={true}
        onExpand={noop}
        onCollapse={noop}
        onOpenInWord={noop}
        review={{
          accept: noop,
          reject: noop,
          acceptAll: noop,
          undo: noop,
          decided: null,
          busy: false,
          held: false,
        }}
        onAsk={noop}
      />,
    ),
  );
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 20)));
  // on while the file is still being read, however long a loaded machine takes
  for (let i = 0; i < 500 && document.querySelector(".wv-blank") !== null; i++)
    await act(async () => new Promise((r) => setTimeout(r, 20)));
}

const $ = (sel: string) => host!.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...host!.querySelectorAll<HTMLElement>(sel)];
const view = async (v: string) => act(async () => $(`[data-testid=wv-view-${v}]`)!.click());

/** The body's paragraphs as the view in front reads them: those still standing, each with its number. */
function reads(v: "f" | "o"): string[] {
  const name = v === "f" ? "final" : "original";
  return $$(".wv-sbody > .wck > *, .wv-sbody > .wp, .wv-sbody > .wtbl")
    .filter((b) => b.classList.contains("wp"))
    .filter((p) => p.dataset["joined"] === undefined && p.dataset["gone"] !== name)
    .map((p) => {
      const n = p.querySelector<HTMLElement>(".wn")?.dataset[v];
      const words = [...p.childNodes]
        // the number, its tab, and the mark are not words; a missing number's tab is hidden with it
        .filter(
          (c) =>
            !(
              c instanceof HTMLElement &&
              (c.classList.contains("wn") ||
                c.classList.contains("wn-tab") ||
                c.classList.contains("wm"))
            ),
        )
        .map((c) => c.textContent)
        .join("");
      return `${n === undefined ? "" : `${n.trim()} `}${words}`;
    });
}

test("Final and Original read as stetdoc's accept and reject of every change leave the file", async () => {
  await mount(await views());
  await view("final");
  expect(reads("f")).toEqual(VIEWS_FINAL);
  await view("original");
  expect(reads("o")).toEqual(VIEWS_ORIGINAL);
  // and back: every paragraph its own words again
  await view("changes");
  expect($$(".wv-sbody .wp[data-joined]")).toHaveLength(0);
  expect(
    $$(".wv-sbody > .wck > *, .wv-sbody > .wp, .wv-sbody > .wtbl")
      .filter((b) => b.classList.contains("wp"))
      .map((p) => p.textContent),
  ).toContain("The first half of a sentence");
});

test("a symbol font this computer lacks is mapped where the mapping is certain, else a bullet is the plain bullet", async () => {
  // happy-dom has no canvas: every font measures as missing
  await mount(await symbols());
  expect($$(".wn").map((n) => n.dataset["c"]?.trim())).toEqual(["➢", "▪", "•", "•"]);
  expect(
    $$(".wv-sbody > .wck > *, .wv-sbody > .wp, .wv-sbody > .wtbl")
      .filter((b) => b.classList.contains("wp"))
      .at(-1)?.textContent,
  ).toBe("Ticked ☑, crossed ☒, ten degrees °, alpha α.");
});

test("a press on a change takes it in hand", async () => {
  await mount(await notice());
  expect($("[data-testid=wv-review-said]")?.textContent).toBe("Change 1 of 8");
  await act(async () => $("ins[data-r='4']")!.click());
  expect($("[data-testid=wv-review-said]")?.textContent).toBe("Change 4 of 8");
  expect($("ins[data-r='4']")?.classList.contains("wv-ring")).toBe(true);
  expect($("[data-testid=wv-change-card]")?.textContent).toContain("Added");
});

test("each section is a panel of its own width, with its header; the continuous one goes on without a gap", async () => {
  await mount(await sections());
  const panels = $$(".wv-panel");
  expect(panels.map((p) => Number(p.dataset["w"]))).toEqual([794, 794, 1123, 794]);
  expect(panels.map((p) => p.querySelector(".wv-head")?.textContent ?? null)).toEqual([
    "NORTHGATE ESTATES LLP · 12 Quay Street",
    null,
    "Schedule 1: payments",
    "Northgate Estates LLP",
  ]);
  expect(panels.map((p) => p.dataset["joins"] ?? null)).toEqual([null, "", null, null]);
  const cols = panels[1]?.querySelector<HTMLElement>(".wv-sbody");
  expect(cols?.style.getPropertyValue("column-count")).toBe("2");
  expect(cols?.dataset["cols"]).toBe("2");
  // the column break sends the tenant's signature to the second column, and is no page break
  expect(cols?.querySelector(".wpm")?.getAttribute("data-kind")).toBe("column");
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "word-view.css"), "utf8");
  expect(css).toMatch(
    /\.wv-sbody\[data-cols\]:not\(\[data-cols="one"\]\) \.wpm\[data-kind="column"\] \{[^}]*break-after: column;/,
  );
});

test("an exact row holds its cells' content to its height; floating pictures carry their wrap and their crop", async () => {
  await mount(await order());
  expect($(".wcell")?.style.height).toBe("20px");
  await act(async () => root?.unmount());
  host?.remove();
  await mount(await floats());
  expect($$(".wfl").map((f) => f.dataset["wrap"])).toEqual([
    "front",
    "left",
    "block",
    "behind",
    "right",
    "front",
  ]);
  // the logo at the page's top right waits for the page's layout before it shows
  expect($$(".wfl")[0]?.dataset["ypage"]).toBe("30");
  expect($(".wcrop > img")?.style.left).toBe("-100%");
});
