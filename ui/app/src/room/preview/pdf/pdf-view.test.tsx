// @vitest-environment happy-dom
// The PDF view (pdf-view.tsx) mounted over a stand-in engine and stage, so what it does with an opening, a reload and
// the focus is seen without pdf.js: a reload that fails leaves no stale pages; first pages that do not read say so; a
// slow folder keeps the drawn pages and, after its tries, offers Try again; a reload swaps in at the reader's latest
// place once that page has drawn; Find closed is not found again on a reload, Find open is found again in place;
// Expand moves the focus into the pages and back to Expand.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PaperError, type PaperReader } from "../../../transport/paper-bytes.ts";
import type { DocViewProps } from "../view.ts";

type Place = { page: number; down: number; zoom: string };
type Events = { drawn: (page: number) => void; page: (page: number, pages: number) => void };

/** Each opening the view asked for, its outcome the test's to give. */
const openings: {
  resolve: (doc: unknown) => void;
  reject: (error: unknown) => void;
  failed: (error: unknown) => void;
  destroyed: boolean;
}[] = [];

/** Each stage the view made. */
class FakeStage {
  static made: FakeStage[] = [];
  destroyed = false;
  shown: Place | null = null;
  at: Place | null = null;
  went: Place[] = [];
  finds: unknown[][] = [];
  showing: Promise<void> = Promise.resolve();
  query = "";
  page = 1;
  pages = 4;
  constructor(
    readonly box: HTMLElement,
    readonly events: Events,
  ) {
    FakeStage.made.push(this);
  }
  setReading() {}
  async show(_doc: unknown, place: Place | null) {
    this.shown = place;
    this.at = place ?? { page: 1, down: 0, zoom: "fit" };
    await this.showing;
  }
  place() {
    return this.at;
  }
  go(place: Place) {
    this.went.push(place);
    this.at = place;
  }
  destroy() {
    this.destroyed = true;
  }
  find(...args: unknown[]) {
    this.finds.push(args);
  }
  endFind() {}
  goToPage() {}
  zoom() {}
  async hasWords() {
    return true;
  }
}

vi.mock("./engine.ts", () => ({
  openPdf: (_reader: unknown, _ask: unknown, failed: (error: unknown) => void) => {
    const opening = {
      resolve: (_doc: unknown) => {},
      reject: (_error: unknown) => {},
      failed,
      destroyed: false,
    };
    const document = new Promise((resolve, reject) => {
      opening.resolve = resolve;
      opening.reject = reject;
    });
    openings.push(opening);
    return {
      document,
      destroy: () => {
        opening.destroyed = true;
      },
    };
  },
}));
vi.mock("./stage.ts", () => ({ Stage: FakeStage, FIT_WIDTH: "fit" }));
vi.mock("./marks.ts", () => ({
  MarkLayer: class {
    clear() {}
    drawn() {}
    async set() {
      return "found";
    }
  },
}));
vi.mock("./thumbs.tsx", () => ({ Thumbs: () => null }));
vi.mock("./chosen.tsx", () => ({ ChosenWords: () => null }));
const { default: PdfView } = await import("./pdf-view.tsx");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement;
beforeEach(() => {
  openings.length = 0;
  FakeStage.made = [];
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.useRealTimers();
});

const doc = { numPages: 4 };
const reader = {} as PaperReader;

function props(over: Partial<DocViewProps> = {}): DocViewProps {
  return {
    reader,
    version: "1",
    name: "Lease.pdf",
    path: "Lease.pdf",
    expanded: false,
    onExpand: () => {},
    onCollapse: () => {},
    onOpenOutside: () => {},
    at: null,
    kept: null,
    onKeep: () => {},
    onLinkOut: () => {},
    ...over,
  };
}

async function render(over: Partial<DocViewProps> = {}) {
  root ??= createRoot(host);
  await act(async () => root?.render(<PdfView {...props(over)} />));
}

/** The latest opening resolved with the document, and its stage shown. */
async function opened() {
  await act(async () => openings.at(-1)?.resolve(doc));
  await act(async () => {});
}

const failure = () => host.querySelector("[data-testid=pdf-failed]");

test("a reload that fails as gone leaves no stale pages, and says so", async () => {
  await render();
  await opened();
  const first = FakeStage.made[0]!;
  expect(failure()).toBeNull();
  await render({ version: "2" });
  await act(async () => openings[1]!.failed(new PaperError("gone")));
  expect(first.destroyed).toBe(true);
  expect(failure()?.getAttribute("data-failure")).toBe("gone");
});

test("first pages that do not read say so, and their stage goes", async () => {
  await render();
  FakeStage.prototype.show = async function (this: FakeStage) {
    throw new PaperError("late");
  };
  try {
    await opened();
  } finally {
    FakeStage.prototype.show = async function (this: FakeStage, _d: unknown, place: Place | null) {
      this.shown = place;
      this.at = place ?? { page: 1, down: 0, zoom: "fit" };
      await this.showing;
    };
  }
  expect(FakeStage.made[0]!.destroyed).toBe(true);
  expect(failure()?.getAttribute("data-failure")).toBe("late");
});

test("a slow folder keeps the drawn pages, reads again, and after its tries offers Try again over them", async () => {
  vi.useFakeTimers();
  await render();
  await opened();
  const shown = FakeStage.made[0]!;
  for (let i = 0; i < 6; i++) {
    const latest = openings.at(-1)!;
    await act(async () => latest.failed(new PaperError("late")));
    await act(async () => vi.advanceTimersByTime(60_000));
  }
  expect(shown.destroyed).toBe(false);
  expect(failure()).toBeNull();
  expect(host.querySelector("[data-testid=pdf-slow]")).not.toBeNull();
  // a read again after each of the five tries
  expect(openings.length).toBe(6);
});

test("a reload swaps in at the reader's latest place, once that page has drawn", async () => {
  await render({ kept: { page: 3, down: 0, zoom: "fit" } });
  await opened();
  const old = FakeStage.made[0]!;
  await render({ version: "2" });
  await opened();
  const next = FakeStage.made[1]!;
  expect(next.shown?.page).toBe(3);
  // the reader moved on to page 7 while the new drawing drew page 3
  old.at = { page: 7, down: 0.5, zoom: "fit" };
  await act(async () => next.events.drawn(3));
  expect(old.destroyed).toBe(false);
  expect(next.went.at(-1)?.page).toBe(7);
  await act(async () => next.events.drawn(7));
  await act(async () => {});
  expect(old.destroyed).toBe(true);
  expect(next.at).toEqual({ page: 7, down: 0.5, zoom: "fit" });
});

test("Find closed is not found again on a reload; Find open is, in place", async () => {
  await render();
  await opened();
  const view = host.querySelector<HTMLElement>("[data-testid=pdf-view]")!;
  const key = (init: KeyboardEventInit) =>
    act(
      async () => void view.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init })),
    );
  const type = (words: string) =>
    act(async () => {
      const field = host.querySelector<HTMLInputElement>("[data-testid=pdf-find-row] input")!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, words);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
  await key({ key: "f", metaKey: true });
  await type("rent");
  await key({ key: "Escape" });
  await render({ version: "2" });
  await opened();
  await act(async () => FakeStage.made[1]!.events.drawn(1));
  await act(async () => {});
  expect(FakeStage.made[1]!.finds).toEqual([]);
  // open, then a reload: found again, the reader kept where they are
  await key({ key: "f", metaKey: true });
  await type("notice");
  await render({ version: "3" });
  await opened();
  await act(async () => FakeStage.made[2]!.events.drawn(1));
  await act(async () => {});
  expect(FakeStage.made[2]!.finds).toEqual([["notice", false, false, true]]);
});

test("Expand moves the focus into the pages, and back to Expand", async () => {
  await render();
  await opened();
  const stage = FakeStage.made[0]!;
  stage.box.tabIndex = 0;
  await render({ expanded: true });
  expect(document.activeElement).toBe(stage.box);
  await render({ expanded: false });
  expect(document.activeElement?.getAttribute("data-testid")).toBe("preview-expand");
});
