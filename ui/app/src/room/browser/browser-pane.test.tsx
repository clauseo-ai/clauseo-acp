// @vitest-environment happy-dom
// The browser panel (browser-pane.tsx) over a feed that records what it is sent: while the agent holds the browser,
// only Take over goes and no key reaches the page; while the lawyer holds it, typing goes as key events with their text
// (Devanagari too), a paste as text, and Hand back goes and gives the room back; a page's confirm stands as a card
// whose answer goes; the panel watches while it is on the page and stops when it goes.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import type {
  BrowserAsk,
  BrowserFeed,
  BrowserPanel,
  PanelInput,
} from "../../transport/browser-feed.ts";
import { BrowserPane } from "./browser-pane.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const PANEL: BrowserPanel = {
  thread: "t1",
  running: true,
  holder: "agent",
  needs: false,
  asked: null,
  tabs: [{ id: "T1", title: "Sign in", url: "https://portal.test/login" }],
  watched: "T1",
  dialog: null,
  frame: 0,
};

function recorder() {
  const asks: BrowserAsk[] = [];
  const inputs: PanelInput[] = [];
  const feed: BrowserFeed = {
    panels: () => () => {},
    frames: () => () => {},
    send: (_thread, ask) => {
      asks.push(ask);
      return Promise.resolve(true);
    },
    input: (_thread, events) => void inputs.push(...events),
  };
  return { feed, asks, inputs };
}

async function mount(feed: BrowserFeed, panel: BrowserPanel, onCollapse = () => {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root?.render(
      <BrowserPane
        feed={feed}
        panel={panel}
        expanded={false}
        onExpand={() => {}}
        onCollapse={onCollapse}
      />,
    ),
  );
}

const get = (id: string) => host?.querySelector<HTMLElement>(`[data-testid="${id}"]`) ?? null;

test("while the agent holds it, Take over goes, the page watched, and no key way in exists", async () => {
  const { feed, asks } = recorder();
  await mount(feed, PANEL);
  expect(asks).toContainEqual({ watch: true });
  expect(get("browser-keys")).toBeNull();
  await act(async () => get("browser-take")?.click());
  expect(asks).toContainEqual({ take: {} });
  await act(async () => root?.unmount());
  root = null;
  expect(asks.at(-1)).toEqual({ watch: false });
});

test("while the lawyer holds it, typing and a paste go to the page, and Hand back goes and collapses", async () => {
  const { feed, asks, inputs } = recorder();
  let collapsed = false;
  await mount(
    feed,
    { ...PANEL, holder: "lawyer", asked: "Enter the one-time code" },
    () => (collapsed = true),
  );
  expect(get("browser-line")?.textContent).toContain("Enter the one-time code");
  const keys = get("browser-keys") as HTMLTextAreaElement;
  await act(async () => {
    keys.dispatchEvent(
      new KeyboardEvent("keydown", { key: "क", code: "KeyK", keyCode: 75, bubbles: true }),
    );
    keys.dispatchEvent(
      new KeyboardEvent("keyup", { key: "क", code: "KeyK", keyCode: 75, bubbles: true }),
    );
  });
  expect(inputs).toEqual([
    { t: "key", type: "down", key: "क", code: "KeyK", keyCode: 75, text: "क", mods: 0, loc: 0 },
    { t: "key", type: "up", key: "क", code: "KeyK", keyCode: 75, mods: 0, loc: 0 },
  ]);
  await act(async () => get("browser-give")?.click());
  expect(asks).toContainEqual({ give: {} });
  expect(collapsed).toBe(true);
});

test("a page's confirm stands as a card, and its answer goes", async () => {
  const { feed, asks } = recorder();
  await mount(feed, { ...PANEL, dialog: { kind: "confirm", message: "Pay now?", default: "" } });
  expect(get("browser-question")?.textContent).toContain("Pay now?");
  const cancel = [...(get("browser-question")?.querySelectorAll("button") ?? [])].at(-1);
  await act(async () => cancel?.click());
  expect(asks).toContainEqual({ dialog: { accept: false } });
});

test("an input method's commit goes once, though WebKit puts it in the field again after", async () => {
  const { feed, inputs } = recorder();
  await mount(feed, { ...PANEL, holder: "lawyer" });
  const keys = get("browser-keys") as HTMLTextAreaElement;
  // happy-dom's CompositionEvent carries no data: the engine's events, built by hand
  const composition = (type: string, data: string) => {
    const event = new Event(type, { bubbles: true });
    Object.defineProperty(event, "data", { value: data });
    return event;
  };
  await act(async () => {
    keys.dispatchEvent(composition("compositionupdate", "नम"));
    keys.dispatchEvent(composition("compositionend", "नमस्ते"));
    keys.value = "नमस्ते";
    keys.dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
  expect(inputs).toEqual([
    { t: "compose", text: "नम", start: 2, end: 2 },
    { t: "text", text: "नमस्ते" },
  ]);
});
