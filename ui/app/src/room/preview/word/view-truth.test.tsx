// @vitest-environment happy-dom
// Final and Original against what accepting and rejecting every change leave, as stetdoc 0.9.0 leaves it: for each
// sample with tracked changes, and the host's fixtures with formatting changes, the reader's page in Final equals the
// accepted file's, and in Original the rejected file's: the words, the list labels, and every look a reader sees (a
// run's colour, weight and shading, a paragraph's alignment and indents, a cell's shading and borders, a row's height,
// a table's indent). The accepted and rejected files are in components/src/docx/truth, made once with
//   stetdoc edit IN.docx --ops OPS -o NAME.accepted.docx   (OPS: "@accept\nall: true", then "@reject\nall: true")
// and made again the same way whenever a sample changes.
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, test } from "vitest";
import { MORE } from "@clauseo/components/docx/samples-more.ts";
import { THIRD } from "@clauseo/components/docx/samples-third.ts";
import { SAMPLES } from "@clauseo/components/docx/samples.ts";
import { HIDDEN, readPage } from "./view-truth.ts";
import { WordView } from "./word-view.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  const css = ((globalThis as { CSS?: { escape?: (s: string) => string } }).CSS ??= {});
  css.escape ??= (s: string) => s.replace(/["\\]/g, "\\$&");
});

// (a file path: under happy-dom, import.meta.url is not a file URL)
const HERE = `${import.meta.dirname}/`;
const TRUTH = `${HERE}../../../../../components/src/docx/truth/`;
const HOST = `${HERE}../../../../../../crates/host/tests/fixtures/`;
const file = (path: string) => new Uint8Array(readFileSync(path));
const noop = () => {};

/** The reader's page of `bytes` in `view`. */
async function seen(bytes: Uint8Array, view: "changes" | "final" | "original") {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <WordView
        name="t.docx"
        version="1"
        expanded={false}
        onExpand={noop}
        onCollapse={noop}
        onOpenInWord={noop}
        onAsk={noop}
        load={() => Promise.resolve(bytes.slice().buffer)}
        onDrawn={noop}
      />,
    ),
  );
  const waiting = () =>
    host.querySelector(".wv-blank") !== null || host.querySelector(".wv-sbody .wp") === null;
  for (let i = 0; i < 2000 && waiting(); i++)
    await act(async () => new Promise((r) => setTimeout(r, 10)));
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 10)));
  if (view !== "changes")
    await act(async () =>
      host.querySelector<HTMLElement>(`[data-testid=wv-view-${view}]`)!.click(),
    );
  const lines = readPage(host.querySelector<HTMLElement>("[data-testid=wv-sheet]")!, view);
  await act(async () => root.unmount());
  host.remove();
  return lines;
}

const CASES: [string, () => Promise<Uint8Array>][] = [
  ["notice", SAMPLES["notice"]!],
  ["everyChange", SAMPLES["everyChange"]!],
  ["views", MORE["views"]!],
  ["nested", THIRD["nested"]!],
  ["unshown", THIRD["unshown"]!],
  ["twoHands", THIRD["twoHands"]!],
  ["formatChanges", THIRD["formatChanges"]!],
  ["formatEvery", THIRD["formatEvery"]!],
  ["host-props", () => Promise.resolve(file(`${HOST}blackline/partial/props.docx`))],
  ["host-format", () => Promise.resolve(file(`${HOST}revisions/tracked-nonbody-and-format.docx`))],
];

for (const [name, make] of CASES)
  test(`${name}: Final reads as the file accepted, Original as the file rejected`, async () => {
    const bytes = await make();
    expect(await seen(bytes, "final")).toEqual(
      await seen(file(`${TRUTH}${name}.accepted.docx`), "changes"),
    );
    expect(await seen(bytes, "original")).toEqual(
      await seen(file(`${TRUTH}${name}.rejected.docx`), "changes"),
    );
  });

test("what the reader skips in each view is what word-view.css hides there", () => {
  const css = readFileSync(`${HERE}word-view.css`, "utf8");
  // every selector of every rule that hides
  /** A rule's selector list, its commas inside :is( ) kept, each :is( ) spelled out. */
  const selectors = (list: string): string[] => {
    const out: string[] = [];
    let depth = 0;
    let at = 0;
    for (let i = 0; i <= list.length; i++) {
      const ch = list[i];
      if (ch === "(") depth++;
      else if (ch === ")") depth--;
      else if ((ch === "," && depth === 0) || i === list.length) {
        const one = list.slice(at, i).trim();
        at = i + 1;
        const is = /^(.*):is\((.*)\)(.*)$/.exec(one);
        if (is === null) out.push(one);
        else for (const x of is[2]!.split(",")) out.push(`${is[1]}${x.trim()}${is[3]}`);
      }
    }
    return out;
  };
  const hides: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (/display:\s*none/.test(m[2]!))
      hides.push(...selectors(m[1]!.replace(/\/\*[^]*?\*\//g, "")));
  for (const [view, list] of Object.entries(HIDDEN))
    for (const sel of list) {
      // the layers drawn over the page carry no words of the file
      if (sel === ".wv-marks" || sel === ".wv-pins") continue;
      const want = sel.replace(/'/g, '"');
      const found = hides.some(
        (h) =>
          h.endsWith(want) &&
          (!h.includes("data-view") ||
            h.includes(`[data-view="${view}"]`) ||
            (view !== "changes" && h.includes(':not([data-view="changes"])'))),
      );
      expect(found, `${view}: ${sel}`).toBe(true);
    }
});
