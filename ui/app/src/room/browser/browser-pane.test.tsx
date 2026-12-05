// @vitest-environment happy-dom
// The browser panel (browser-pane.tsx) over a feed that records what it is sent: while the agent holds the browser,
// only Take over goes (and opens the browser over the window) and no key reaches the page; while the lawyer holds it,
// typing goes as key events with their text (Devanagari too), a paste as text, and Done, carry on hands it back and
// gives the room back; over the window, the request says what Clauseo asked, Not now leaves the browser the lawyer's
// and hands nothing back, and Back, Forward and Reload go; a page's confirm stands as a card whose answer goes; the
// panel watches while it is on the page and stops when it goes.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import type {
  BrowserAsk,
  BrowserFeed,
  BrowserPanel,
  PanelInput,
} from "../../transport/browser-feed.ts";
import { BrowserPane, RoomBrowserTab } from "./browser-pane.tsx";
import type { RoomBrowser } from "./use-browser.ts";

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

async function mount(
  feed: BrowserFeed,
  panel: BrowserPanel,
  onCollapse: (handedBack?: boolean) => void = () => {},
  { expanded = false, onExpand = () => {} }: { expanded?: boolean; onExpand?: () => void } = {},
) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root?.render(
      <BrowserPane
        feed={feed}
        panel={panel}
        expanded={expanded}
        onExpand={onExpand}
        onCollapse={onCollapse}
      />,
    ),
  );
}

const get = (id: string) => host?.querySelector<HTMLElement>(`[data-testid="${id}"]`) ?? null;

test("while the agent holds it, Take over goes and opens the browser over the window, the page watched, and no key way in exists", async () => {
  const { feed, asks } = recorder();
  let expanded = false;
  await mount(feed, PANEL, () => {}, { onExpand: () => (expanded = true) });
  expect(asks).toContainEqual({ watch: true });
  expect(get("browser-keys")).toBeNull();
  expect(get("browser-holder")).toBeNull();
  expect(get("browser-back")).toBeNull();
  await act(async () => get("browser-take")?.click());
  expect(asks).toContainEqual({ take: {} });
  expect(expanded).toBe(true);
  await act(async () => root?.unmount());
  root = null;
  expect(asks.at(-1)).toEqual({ watch: false });
});

test("while the lawyer holds it, typing goes to the page, and Done, carry on hands it back and collapses", async () => {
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

test("over the window the request says what Clauseo asked; Not now hands nothing back, Done, carry on does", async () => {
  const { feed, asks } = recorder();
  const collapsed: (boolean | undefined)[] = [];
  await mount(
    feed,
    { ...PANEL, holder: "lawyer", asked: "Sign in to the e-filing portal" },
    (handedBack?: boolean) => void collapsed.push(handedBack),
    { expanded: true },
  );
  const line = get("browser-line");
  expect(line?.textContent).toContain("Clauseo needs you");
  expect(line?.querySelector("h2")?.textContent).toBe("Sign in to the e-filing portal");
  expect(line?.textContent).toContain("Clauseo can't see what you type here.");
  // the request's heading has the focus, so no stray Enter presses a button
  expect(document.activeElement).toBe(line?.querySelector("h2"));
  expect(get("browser-holder")?.textContent).toBe("You're in control");
  expect(get("browser-address")?.textContent).toBe("portal.test/login");
  await act(async () => get("browser-back")?.click());
  expect(asks).toContainEqual({ nav: "back" });
  await act(async () => get("browser-not-now")?.click());
  expect(collapsed).toEqual([undefined]);
  expect(asks).not.toContainEqual({ give: {} });
  // the hand back says so, so the focus goes to the composer rather than to the card that is going
  await act(async () => get("browser-give")?.click());
  expect(asks).toContainEqual({ give: {} });
  expect(collapsed).toEqual([undefined, true]);
});

test("taken over unasked, the request says the browser is the lawyer's and Clauseo waits", async () => {
  const { feed } = recorder();
  await mount(feed, { ...PANEL, holder: "lawyer" }, () => {}, { expanded: true });
  const line = get("browser-line");
  expect(line?.textContent).toContain("You have the browser");
  expect(line?.querySelector("h2")?.textContent).toBe("Clauseo waits until you're done.");
});

test("over the window the browser stands in the page's body, so a hidden pane never hides it", async () => {
  const { feed } = recorder();
  const browser: RoomBrowser = {
    feed,
    panel: { ...PANEL, holder: "lawyer", asked: "Sign in" },
    full: true,
    setFull: () => {},
    open: () => {},
    tab: "browser",
    waiting: new Set(["t1"]),
    waits: true,
    othersWait: false,
  };
  host = document.createElement("div");
  host.hidden = true;
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(<RoomBrowserTab browser={browser} />));
  const pane = document.querySelector<HTMLElement>('[data-testid="browser-pane"]');
  expect(pane?.parentElement).toBe(document.body);
  expect(host.contains(pane)).toBe(false);
});
