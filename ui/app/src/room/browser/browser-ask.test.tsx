// @vitest-environment happy-dom
// The browser's request in the conversation (browser-ask.tsx): while the open conversation's browser waits on the
// lawyer it says what Clauseo asked, the site, and that Clauseo can't see what is typed, and Open the browser opens it;
// it is gone while Clauseo holds the browser, while the browser is over the window, and outside a room. And which
// panels wait on the lawyer: the browser theirs, or a confirm or a prompt the page asks, never an alert.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { noBrowserFeed, type BrowserPanel } from "../../transport/browser-feed.ts";
import { BrowserAskCard } from "./browser-ask.tsx";
import { RoomBrowserContext, waitingThreads, type RoomBrowser } from "./use-browser.ts";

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
  holder: "lawyer",
  needs: true,
  asked: "Sign in to the e-filing portal",
  tabs: [{ id: "T1", title: "Sign in", url: "https://www.efiling.test/login" }],
  watched: "T1",
  dialog: null,
  frame: 0,
};

function browserOf(panel: BrowserPanel | null, full = false) {
  const opened: number[] = [];
  const browser: RoomBrowser = {
    feed: noBrowserFeed,
    panel,
    full,
    setFull: () => {},
    open: () => void opened.push(1),
    tab: "papers",
    waiting: new Set(),
    waits: true,
    othersWait: false,
  };
  return { browser, opened };
}

async function mount(browser: RoomBrowser | null) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root?.render(
      <RoomBrowserContext value={browser}>
        <BrowserAskCard />
      </RoomBrowserContext>,
    ),
  );
}

const card = () => host?.querySelector<HTMLElement>('[data-testid="browser-card"]') ?? null;

test("Clauseo's request says what it asked, the site, and that typing stays hidden; Open the browser opens it", async () => {
  const { browser, opened } = browserOf(PANEL);
  await mount(browser);
  expect(card()?.textContent).toContain("Clauseo needs you in the browser");
  expect(card()?.querySelector("h3")?.textContent).toBe("Sign in to the e-filing portal");
  expect(card()?.textContent).toContain("efiling.test");
  expect(card()?.textContent).toContain("Clauseo can't see what you type there.");
  await act(async () =>
    card()?.querySelector<HTMLButtonElement>('[data-testid="browser-open"]')?.click(),
  );
  expect(opened).toEqual([1]);
});

test("no card while Clauseo holds the browser, while it is over the window, or outside a room", async () => {
  await mount(browserOf({ ...PANEL, holder: "agent", needs: false, asked: null }).browser);
  expect(card()).toBeNull();
  await act(async () => root?.unmount());
  await mount(browserOf(PANEL, true).browser);
  expect(card()).toBeNull();
  await act(async () => root?.unmount());
  await mount(null);
  expect(card()).toBeNull();
});

test("a panel waits on the lawyer when the browser is theirs or the page asks them, not for an alert", () => {
  const agent = { ...PANEL, holder: "agent" as const, needs: false, asked: null };
  const ask = (kind: "alert" | "confirm" | "prompt") => ({
    ...agent,
    dialog: { kind, message: "Pay now?", default: "" },
  });
  expect(waitingThreads([{ ...PANEL, thread: "a" }])).toEqual(new Set(["a"]));
  expect(waitingThreads([{ ...agent, thread: "b" }])).toEqual(new Set());
  expect(waitingThreads([{ ...ask("alert"), thread: "c" }])).toEqual(new Set());
  expect(waitingThreads([{ ...ask("confirm"), thread: "d" }])).toEqual(new Set(["d"]));
  expect(waitingThreads([{ ...PANEL, thread: "e", running: false }])).toEqual(new Set());
});
