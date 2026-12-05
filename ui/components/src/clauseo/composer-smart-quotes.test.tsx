// @vitest-environment happy-dom
// macOS's smart quotes and the composer's papers (#117 M5, WKWebView): a pick puts a chip in the field, which holds no
// quote for the system to curl, and the words still go with the paper's quoted `@` token; a replacement inside a chip
// is refused, and the lawyer's own quotes and Tamil99's vowel signs are let be.
import { act, createRef } from "react";
import { expect, test } from "vitest";
import type { ComposerHandle } from "./composer.tsx";
import { CHIP_LEAD, CHIP_TAIL } from "./composer-papers.ts";
import {
  paper,
  PAPERS,
  source,
  composer,
  mount,
  field,
  names,
  focus,
  edit,
  key,
  lay,
  boxes,
} from "./composer-mention-fixture.tsx";

/** The engine as WKWebView on macOS edits, smart quotes on (#117 M5-hi's log): insertText's beforeinput, then the words
 * in, then, inside the same command, the closing `"` replaced by `”` with insertReplacementText (its own beforeinput,
 * the caret at the words' end, no target ranges), then insertText's input and the replacement's. `cancelable: false`
 * is an engine that never asks before it substitutes. */
function smartQuotes({ cancelable = true } = {}) {
  const exec = (command: string, _ui?: boolean, value?: string) => {
    const a = document.activeElement;
    if (!(a instanceof HTMLTextAreaElement) || command !== "insertText" || value === undefined)
      return false;
    const before = (inputType: string, data: string) =>
      a.dispatchEvent(
        new InputEvent("beforeinput", { bubbles: true, cancelable, inputType, data }),
      );
    if (!before("insertText", value)) return false;
    const s = a.selectionStart;
    const v = a.value.slice(0, s) + value + a.value.slice(a.selectionEnd);
    Reflect.set(HTMLTextAreaElement.prototype, "value", v, a);
    a.setSelectionRange(s + value.length, s + value.length);
    const q = value.lastIndexOf('"');
    const replaced = q > 0 && before("insertReplacementText", "\u201d");
    if (replaced) {
      const at = s + q;
      const caret = a.selectionEnd;
      Reflect.set(
        HTMLTextAreaElement.prototype,
        "value",
        `${v.slice(0, at)}\u201d${v.slice(at + 1)}`,
        a,
      );
      a.setSelectionRange(caret, caret);
    }
    a.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }),
    );
    if (replaced)
      a.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          inputType: "insertReplacementText",
          data: "\u201d",
        }),
      );
    return true;
  };
  Object.defineProperty(document, "execCommand", { value: exec, configurable: true });
}
const ANNEXURE = paper("f-a", "papers/Annexure A अनुलग्नक.pdf");
/** A replacement asked for at beforeinput over `start` to `end` selected, as WebKit selects what it replaces:
 * whether the composer let it be. */
const replacing = (start: number, end: number, data: string) =>
  act(async () => {
    field().setSelectionRange(start, end);
    const e = new InputEvent("beforeinput", {
      bubbles: true,
      cancelable: true,
      inputType: "insertReplacementText",
      data,
    });
    return field().dispatchEvent(e);
  });

/** A paper's chip text in the field (composer-papers.ts). */
const chipOf = (label: string) => `${CHIP_LEAD}${label.replaceAll(" ", "\u00a0")}${CHIP_TAIL}`;
const CHIP = chipOf("Annexure A अनुलग्नक.pdf");

test("a picked paper goes in as its chip, with no quote for macOS's smart quotes to curl, and goes as its quoted @ token (#117 M5-hi)", async () => {
  lay();
  smartQuotes();
  const { mentions } = source({ items: [ANNEXURE, ...PAPERS] });
  const handle = createRef<ComposerHandle>();
  await mount(composer({ mentions, ref: handle }));
  await focus();
  await edit("आदेश @ann");
  expect(names()).toEqual(["Annexure A अनुलग्नक.pdf"]);
  await key("Tab");
  const picked = `आदेश ${CHIP} `;
  expect(field().value).toBe(picked);
  expect(field().value).not.toContain('"');
  expect(handle.current?.text()).toBe('आदेश @"papers/Annexure A अनुलग्नक.pdf" ');
  expect(boxes()).toHaveLength(1);
  expect(handle.current?.mentioned().map((m) => m.id)).toEqual(["f-a"]);
  // a replacement over the chip's characters (a spelling fix in its name) is refused; one after it, as Tamil99's
  // vowel sign after a word, is let be
  const at = picked.indexOf(CHIP);
  expect(await replacing(at + 4, at + 8, "Annex")).toBe(false);
  await edit(`${picked}க`);
  expect(await replacing(picked.length, picked.length + 1, "கா")).toBe(true);
  // the lawyer's own quotes after the chip are theirs to have curled
  await edit(`${picked}க "`);
  expect(await replacing(picked.length + 3, picked.length + 3, "\u201d")).toBe(true);
  expect(handle.current?.mentioned().map((m) => m.id)).toEqual(["f-a"]);
});

test("a word typed against a chip leaves it a chip, its token standing apart from the word on the wire", async () => {
  lay();
  smartQuotes();
  const { mentions } = source({ items: [ANNEXURE, ...PAPERS] });
  const handle = createRef<ComposerHandle>();
  await mount(composer({ mentions, ref: handle }));
  await focus();
  await edit("आदेश @ann");
  await key("Tab");
  await edit(`आदेश ${CHIP}न्यायालय`);
  expect(boxes()).toHaveLength(1);
  expect(handle.current?.mentioned().map((m) => m.id)).toEqual(["f-a"]);
  expect(handle.current?.text()).toBe('आदेश @"papers/Annexure A अनुलग्नक.pdf" न्यायालय');
  await edit(`आदेश ${CHIP} न्यायालय`);
  expect(boxes()).toHaveLength(1);
  expect(handle.current?.mentioned().map((m) => m.id)).toEqual(["f-a"]);
});

test("an engine that substitutes without asking leaves the pick's chip whole", async () => {
  smartQuotes({ cancelable: false });
  const { mentions } = source({ items: [ANNEXURE] });
  const handle = createRef<ComposerHandle>();
  await mount(composer({ mentions, ref: handle }));
  await focus();
  await edit("आदेश @ann");
  await key("Tab");
  expect(field().value).toBe(`आदेश ${CHIP} `);
  expect(handle.current?.text()).toBe('आदेश @"papers/Annexure A अनुलग्नक.pdf" ');
});
