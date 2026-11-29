// @vitest-environment happy-dom
// An interactive view in the real room over a scripted host: inline in the answer at its order, in its sealed frame,
// with its title and its version on the line under it; the latest version open and earlier ones folded to one line;
// a version whose step was undone marked so and never the latest; the same after a Reset; Open beside in the wall's
// place with every version; Expand over the window, Esc back with the focus on Expand; the frame's page read from its
// blob and handed over on the frame's hello, and its ask put in the composer, never sent.
import axe from "axe-core";
import { act } from "react";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  agentText,
  reset,
  step,
  TURN,
  upsert,
  userMessage,
  uuid,
} from "../../testing/stream-script.ts";
import type { HostQuery, QueryResult, ViewEntry } from "../../transport/protocol.ts";
import { mountRoom, type Harness } from "../thread/harness.ts";
import type { InteractiveViewEntry } from "./entry.ts";
import { forgetPagesForTests } from "./read-page.ts";
import { loadViews } from "./beside.ts";

let h: Harness | null = null;
const frames = new Map<HTMLIFrameElement, { postMessage: (m: unknown) => void; got: unknown[] }>();
const own = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");

beforeEach(() => {
  forgetPagesForTests();
  // happy-dom loads no frame: each iframe gets a window of its own that keeps what the room sends it
  Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
    configurable: true,
    get(this: HTMLIFrameElement) {
      let win = frames.get(this);
      if (win === undefined) {
        const got: unknown[] = [];
        win = { postMessage: (m: unknown) => void got.push(m), got };
        frames.set(this, win);
      }
      return win;
    },
  });
});

afterEach(async () => {
  await h?.unmount();
  h = null;
  frames.clear();
  if (own !== undefined) Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", own);
  Reflect.deleteProperty(document, "activeElement");
  document.body.replaceChildren();
});

const PAGE =
  '<ol class="cl-timeline"><li><time class="cl-when">4 March 2026</time>Notice served</li></ol>';
const HASH = "ab".repeat(32);

const view = (
  order: number,
  version: number,
  over: Partial<InteractiveViewEntry> = {},
): ViewEntry => ({
  interactive_view: {
    order,
    view: uuid(version, 11),
    turn: TURN,
    name: "views/chronology.html",
    version,
    title: "Chronology",
    html: { hash: HASH, size_bytes: PAGE.length, preview: PAGE.slice(0, 40) },
    checked: "checked",
    shown_at: Date.UTC(2026, 10, 29, 9, version),
    ...over,
  },
});

const SECOND_TURN = uuid(2, 4);

const blobs = (query: HostQuery): QueryResult => {
  if (typeof query === "object" && "read_blob" in query && query.read_blob !== undefined) {
    const { offset, len } = query.read_blob;
    const bytes = new TextEncoder().encode(PAGE);
    const end = Math.min(bytes.length, offset + len);
    return { blob: { offset, end, text: new TextDecoder().decode(bytes.slice(offset, end)) } };
  }
  throw new Error(`not scripted: ${JSON.stringify(query)}`);
};

const thread = (...more: ViewEntry[]) =>
  reset([
    userMessage(1, 1, "Make me a chronology"),
    agentText(2, 1, "Here it is."),
    view(3, 1),
    ...more,
  ]);

async function room(...more: ViewEntry[]) {
  h = await mountRoom({ query: blobs });
  await act(async () => void (await loadViews()));
  await h.deliverAwaited([thread(...more)]);
  await h.settle();
  await h.settle();
  return h;
}

test("a view shows inline at its order, sealed, with its title, and waits quietly until its frame is ready", async () => {
  const r = await room();
  const figure = r.one("view");
  expect(figure).not.toBeNull();
  // after the answer's words, at its order
  const answer = r.one("message-agent")!;
  expect(answer.compareDocumentPosition(figure!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const frame = r.one("view-frame") as HTMLIFrameElement;
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
  expect(frame.getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(frame.getAttribute("src")).toBe("clauseo-page://localhost/frame");
  expect(frame.getAttribute("title")).toBe("Chronology");
  expect(r.one("view-wait")?.textContent).toBe("Building the view…");
  // version 1: the title alone, no version
  expect(r.one("view-line")?.textContent).toBe("ChronologyOpen besideExpand");
});

test("the frame's hello gets the page from its blob; ready shows it; its ask fills the composer, never sends", async () => {
  const r = await room();
  const frame = r.one("view-frame") as HTMLIFrameElement;
  const win = frames.get(frame) ?? (frame.contentWindow as unknown as { got: unknown[] });
  const nonce = "0123456789abcdef0123456789abcdef";
  const say = async (data: Record<string, unknown>) =>
    act(async () =>
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { clauseo_view: 1, nonce, ...data },
          origin: "null",
          source: frame.contentWindow as MessageEventSource,
        }),
      ),
    );
  await say({ type: "hello" });
  await r.settle();
  const load = (frames.get(frame)?.got ?? win.got)[0] as Record<string, unknown>;
  expect(load["type"]).toBe("load");
  expect(load["html"]).toBe(PAGE);
  expect(load["mode"]).toBe("live");
  expect(load["theme"]).toBe("light");
  // the same view again (an upsert of its entry): the frame and its bridge stay, the nonce with them
  await r.deliverAwaited([upsert(view(3, 1, { checked: "not_checked" }))]);
  await r.settle();
  expect(r.one("view-frame")).toBe(frame);
  await say({ type: "height", px: 480 });
  await say({ type: "ready" });
  expect(r.one("view-wait")).toBeNull();
  expect(r.one("view-box")?.style.height).toBe("480px");
  // the lawyer's press in the frame: the frame holds the focus
  Object.defineProperty(document, "activeElement", { configurable: true, get: () => frame });
  await say({ type: "ask", text: "Draft the reply on these dates" });
  const field = r.host.querySelector<HTMLTextAreaElement>('[data-testid="composer"]');
  expect(field?.value).toBe("Draft the reply on these dates");
  expect(r.sent("send_prompt")).toEqual([]);
  // the load never carried the nonce: the page hears what the room sends
  expect(JSON.stringify(frames.get(frame)?.got)).not.toContain(nonce);
});

/** A room whose view's frame has said hello and is ready, and holds the lawyer's focus; `say` speaks as the frame, each
 * time past the 800 ms gap between actions. */
async function readyView() {
  const r = await room();
  const frame = r.one("view-frame") as HTMLIFrameElement;
  const nonce = "0123456789abcdef0123456789abcdef";
  const post = async (data: Record<string, unknown>) =>
    act(async () =>
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { clauseo_view: 1, nonce, ...data },
          origin: "null",
          source: frame.contentWindow as MessageEventSource,
        }),
      ),
    );
  await post({ type: "hello" });
  await r.settle();
  await post({ type: "ready" });
  Object.defineProperty(document, "activeElement", { configurable: true, get: () => frame });
  const say = async (data: Record<string, unknown>) => {
    await act(async () => void (await new Promise((done) => setTimeout(done, 820))));
    await post(data);
    await r.settle();
  };
  return { r, say };
}

test("a web link from a view always asks first, whatever its words say", async () => {
  const { r, say } = await readyView();
  await say({ type: "link", url: "https://indiankanoon.org/doc/1/", text: "indiankanoon.org" });
  expect(r.transport.only("open_external")).toEqual([
    {
      call: "open_external",
      url: "https://indiankanoon.org/doc/1/",
      shown: "indiankanoon.org",
      alwaysAsk: true,
    },
  ]);
});

test("a copy the clipboard refuses says so under the view; one that goes through takes the line away", async () => {
  const { r, say } = await readyView();
  let refuse = true;
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: () => (refuse ? Promise.reject(new Error("denied")) : Promise.resolve()),
    },
  });
  await say({ type: "copy", text: "4 March 2026" });
  expect(r.one("view-uncopied")?.textContent).toBe("Nothing was copied from the view.");
  expect(r.one("view-uncopied")?.getAttribute("role")).toBe("status");
  refuse = false;
  await say({ type: "copy", text: "4 March 2026" });
  expect(r.one("view-uncopied")).toBeNull();
  Reflect.deleteProperty(navigator, "clipboard");
});

test("Show, Expand and Open beside are each described by the view's title", async () => {
  const r = await room(view(4, 2, { turn: SECOND_TURN }));
  const described = (id: string) => {
    const by = r.one(id)?.getAttribute("aria-describedby");
    return by == null ? null : document.getElementById(by)?.textContent;
  };
  expect(described("view-expand")).toBe("Chronology");
  expect(described("view-beside")).toBe("Chronology");
  expect(described("view-show")).toBe("\u2068Chronology\u2069, version 1");
});

test("a page whose blob can't be read says the view didn't open, in the view's place", async () => {
  h = await mountRoom({
    query: () => {
      throw { code: "store.io", message: "unreadable", retryable: false };
    },
  });
  await act(async () => void (await loadViews()));
  await h.deliverAwaited([thread()]);
  await h.settle();
  await h.settle();
  expect(h.one("view-wait")?.textContent).toBe("The view didn't open.");
  expect(h.one("view-line")?.textContent).toContain("Chronology");
});

test("the latest version stands open; an earlier one folds to one line, with Show", async () => {
  const r = await room(view(4, 2, { turn: SECOND_TURN }));
  expect(r.all("view")).toHaveLength(1);
  expect(r.one("view")?.getAttribute("data-standing")).toBe("latest");
  expect(r.one("view-line")?.textContent).toContain("Version 2");
  const folded = r.one("view-folded")!;
  expect(folded.textContent).toBe("⁨Chronology⁩, version 1·Show");
  await r.click(r.one("view-show"));
  expect(r.all("view")).toHaveLength(2);
  // the focus went to Hide, which stands where Show was
  expect(document.activeElement?.getAttribute("data-testid")).toBe("view-hide");
});

test("a version whose step was undone is marked so, and the one before is the latest", async () => {
  const r = await room(
    step(4, { turn: TURN }),
    view(5, 2, { turn: SECOND_TURN }),
    step(6, { turn: SECOND_TURN, undone: true }),
  );
  const open = r.one("view")!;
  expect(open.getAttribute("data-standing")).toBe("latest");
  expect(open.querySelector("[data-testid=view-line]")?.textContent).not.toContain("Version 2");
  const folded = r.one("view-folded")!;
  expect(folded.getAttribute("data-standing")).toBe("undone");
  expect(folded.textContent).toContain("Undone");
});

test("reopening the conversation (a Reset with the entry) shows the same", async () => {
  const r = await room(view(4, 2, { turn: SECOND_TURN }));
  const before = r.host.querySelector(".room-thread")?.textContent;
  await r.deliverAwaited([thread(view(4, 2, { turn: SECOND_TURN }))]);
  await r.settle();
  expect(r.host.querySelector(".room-thread")?.textContent).toBe(before);
  expect(r.all("view")).toHaveLength(1);
  expect(r.all("view-folded")).toHaveLength(1);
});

test("Open beside puts the view in the wall's place with every version, latest first, the undone marked; Back returns", async () => {
  const r = await room(
    step(4, { turn: TURN }),
    view(5, 2, { turn: SECOND_TURN }),
    step(6, { turn: SECOND_TURN, undone: true }),
  );
  const press = r.one("view-beside")!;
  await act(async () => press.focus());
  await r.click(press);
  await r.settle();
  const pane = r.host.querySelector(".room-pane [data-testid=view-pane]");
  expect(pane).not.toBeNull();
  const rows = [...pane!.querySelectorAll<HTMLElement>("[data-testid=view-version]")];
  expect(rows.map((b) => b.querySelector(".vw-version-name")?.textContent)).toEqual([
    "Version 2",
    "Version 1",
  ]);
  expect(rows[0]!.hasAttribute("data-undone")).toBe(true);
  expect(rows[0]!.textContent).toContain("Undone");
  expect(rows[0]!.textContent).not.toContain("Latest");
  expect(rows[1]!.textContent).toContain("Latest");
  expect(rows[1]!.getAttribute("aria-current")).toBe("true");
  // the pane took the focus; the arrow keys move along the versions and choose
  expect(document.activeElement?.closest("[data-testid=view-pane]")).toBe(pane);
  await act(async () => {
    rows[1]!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
  });
  expect(rows[0]!.getAttribute("aria-current")).toBe("true");
  expect(document.activeElement).toBe(rows[0]);
  const shown = pane!.querySelector<HTMLIFrameElement>("[data-testid=view-frame]");
  expect(shown?.getAttribute("loading")).toBe("eager");
  expect(await violations(pane!)).toEqual([]);
  await r.click(pane!.querySelector("[data-testid=view-pane-back]"));
  await r.settle();
  expect(r.host.querySelector("[data-testid=view-pane]")).toBeNull();
  expect(document.activeElement).toBe(r.one("view-beside"));
});

test("Expand fills the window over the room; Esc returns, the focus back on Expand", async () => {
  const r = await room();
  const press = r.one("view-expand")!;
  await r.click(press);
  const full = document.querySelector<HTMLElement>("[data-testid=view-full]");
  expect(full).not.toBeNull();
  expect(full!.tagName).toBe("DIALOG");
  expect(document.activeElement).toBe(full!.querySelector("[data-testid=view-full-close]"));
  expect(full!.querySelector("[data-testid=view-frame]")).not.toBeNull();
  expect(await violations(full!)).toEqual([]);
  await act(async () => {
    full!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  await r.settle();
  expect(document.querySelector("[data-testid=view-full]")).toBeNull();
  expect(document.activeElement).toBe(r.one("view-expand"));
});

test("the view's parts in the thread pass axe", async () => {
  const r = await room(view(4, 2, { turn: SECOND_TURN }));
  const parts = [r.one("view")!, r.one("view-folded")!];
  for (const part of parts) expect(await violations(part)).toEqual([]);
});

async function violations(el: Element): Promise<string[]> {
  // the frame's own page is the frame's: axe reads the room's side, the frame's title among it
  const results = await axe.run(el, { resultTypes: ["violations"], iframes: false });
  return results.violations.map((v) => v.id);
}
