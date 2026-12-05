// @vitest-environment happy-dom
// The composer's papers as chips at its interface (composer-chips.tsx, composer-papers.ts): each chip has its file
// type's icon and a remove × that keyboard and pointer reach, named for its paper, and a press takes the chip away
// as one undoable step; the arrows step over a chip; a copy of a chip carries its paper and a paste brings the chip
// back, while the words as they go keep the `@` token; words given back with their papers come back as chips; the
// field is described by its documents; and with no chip the field reads as it did.
import { act, createRef } from "react";
import { expect, test } from "vitest";
import type { ComposerHandle } from "./composer.tsx";
import { PAPERS_TYPE } from "./composer-papers.ts";
import {
  PAPERS,
  boxes,
  chip,
  composer,
  edit,
  engine,
  field,
  focus,
  key,
  lay,
  mount,
  put,
  source,
} from "./composer-mention-fixture.tsx";

const lease = PAPERS[0]!;
const minutes = PAPERS[1]!;

/** The composer, focused, with `lease` attached through the handle. */
async function attached() {
  lay();
  const { undo } = engine();
  const { mentions } = source();
  const handle = createRef<ComposerHandle>();
  await mount(composer({ mentions, ref: handle }));
  await focus();
  await act(async () => handle.current?.mention([lease]));
  return { handle, undo };
}

const removes = () => [
  ...document.querySelectorAll<HTMLButtonElement>("[data-testid='composer-chip-remove']"),
];

test("each chip has its file type's icon and a × named for its paper, which takes it away; undo brings it back", async () => {
  const { handle, undo } = await attached();
  expect(document.querySelectorAll(".room-chip-icon svg")).toHaveLength(1);
  const [x] = removes();
  expect(x?.getAttribute("aria-label")).toBe("Remove Lease deed.pdf");
  // a button of its own, so Tab reaches it
  expect(x?.tagName).toBe("BUTTON");
  await act(async () => x?.click());
  expect(field().value).toBe(" ");
  expect(handle.current?.mentioned()).toEqual([]);
  expect(removes()).toHaveLength(0);
  await undo();
  expect(field().value).toBe(`${chip("Lease deed.pdf")} `);
  expect(handle.current?.mentioned().map((m) => m.id)).toEqual(["f-1"]);
});

test("the arrows step over a chip, never into it", async () => {
  await attached();
  const end = chip("Lease deed.pdf").length;
  await put(end);
  expect(await key("ArrowLeft")).toBe(true);
  expect(field().selectionStart).toBe(0);
  expect(await key("ArrowRight")).toBe(true);
  expect(field().selectionStart).toBe(end);
});

test("a copy of a chip carries its paper and its @ token; a paste brings the chip back", async () => {
  const { handle } = await attached();
  const store = new Map<string, string>();
  const clipboardData = {
    setData: (t: string, v: string) => store.set(t, v),
    getData: (t: string) => store.get(t) ?? "",
  } as unknown as DataTransfer;
  const copy = new Event("copy", { bubbles: true, cancelable: true });
  Object.defineProperty(copy, "clipboardData", { value: clipboardData });
  await act(async () => {
    field().setSelectionRange(0, field().value.length);
    field().dispatchEvent(copy);
  });
  expect(copy.defaultPrevented).toBe(true);
  expect(store.get("text/plain")).toBe('@"Lease deed.pdf" ');
  expect(JSON.parse(store.get(PAPERS_TYPE) ?? "null")).toEqual([lease]);
  // into the field again, at its end: the chip, not quote text
  const paste = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(paste, "clipboardData", { value: clipboardData });
  await put(field().value.length);
  await act(async () => field().dispatchEvent(paste));
  expect(paste.defaultPrevented).toBe(true);
  expect(field().value).toBe(`${chip("Lease deed.pdf")} ${chip("Lease deed.pdf")} `);
  expect(handle.current?.text()).toBe('@"Lease deed.pdf" @"Lease deed.pdf" ');
  expect(boxes()).toHaveLength(2);
  // a selection with no chip is the browser's own to copy
  const plain = new Event("copy", { bubbles: true, cancelable: true });
  Object.defineProperty(plain, "clipboardData", { value: clipboardData });
  await act(async () => {
    field().setSelectionRange(field().value.length - 1, field().value.length);
    field().dispatchEvent(plain);
  });
  expect(plain.defaultPrevented).toBe(false);
});

test("words given back with their papers come back as chips; without them, as written", async () => {
  lay();
  engine();
  const { mentions } = source();
  const handle = createRef<ComposerHandle>();
  await mount(composer({ mentions, ref: handle }));
  await focus();
  const typed = 'see @"Pleadings/Board minutes.pdf" now';
  await act(async () => handle.current?.setText({ typed, pastes: [], papers: [minutes] }));
  expect(field().value).toBe(`see ${chip("Board minutes.pdf")} now`);
  expect(handle.current?.text()).toBe(typed);
  expect(handle.current?.mentioned().map((m) => m.id)).toEqual(["f-2"]);
  await act(async () => handle.current?.setText(typed));
  expect(field().value).toBe(typed);
  expect(handle.current?.draft().papers).toBeUndefined();
});

test("a draft that starts with papers shows them as chips from the first paint", async () => {
  lay();
  engine();
  const { mentions } = source();
  const handle = createRef<ComposerHandle>();
  const typed = '@"Lease deed.pdf" what does clause 4 say?';
  await mount(
    composer({ mentions, ref: handle, initialText: { typed, pastes: [], papers: [lease] } }),
  );
  expect(field().value).toBe(`${chip("Lease deed.pdf")} what does clause 4 say?`);
  expect(handle.current?.text()).toBe(typed);
});

test("the field is described by the documents its chips name, and by none once they have gone", async () => {
  await attached();
  const by = field().getAttribute("aria-describedby") ?? "";
  const said = by
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");
  expect(said).toContain("Document, Lease deed.pdf");
  await act(async () => removes()[0]?.click());
  expect(field().getAttribute("aria-describedby")).toBeNull();
});

test("with no chip, what the field holds goes as it is", async () => {
  engine();
  const { mentions } = source();
  const handle = createRef<ComposerHandle>();
  await mount(composer({ mentions, ref: handle }));
  await focus();
  await edit('see @"Lease deed.pdf" typed by hand, and 2 000');
  expect(handle.current?.text()).toBe('see @"Lease deed.pdf" typed by hand, and 2 000');
  expect(handle.current?.mentioned()).toEqual([]);
});
