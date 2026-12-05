// @vitest-environment happy-dom
// From 640 to 999 px the papers stand as a panel over the work (room-layout.ts, responsive.css; its rules are
// components/clauseo/papers-over.test.ts's). Here, in a window 760 px wide: the panel starts closed whatever the kept
// choice, the papers' toggle opens and closes it, Escape inside it closes it and gives the focus back to the toggle,
// and it and the matters' panel never stand open together.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MatterSummary } from "../transport/protocol.ts";
import { FakeTransport } from "../transport/fake-transport.ts";
import { uuid } from "../testing/stream-script.ts";
import { frameBatch } from "../store/batch.ts";
import { StoreContext } from "../store/hooks.ts";
import { createViewStore } from "../store/store.ts";
import { Room } from "./room.tsx";
import { stubFonts } from "./thread/testing.ts";
import { connectRoom } from "./start.ts";
import { loadThread } from "./thread/chunk.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
stubFonts();

const A: MatterSummary = { matter: uuid(1, 2), name: "Acme Ltd v. State", kind: "folder" };

let host: HTMLDivElement | null = null;
let root: Root | null = null;
let size = { width: 0, height: 0 };

/** The window's size, as media queries read it (happy-dom's viewport, not a stubbed innerWidth). */
const viewport = (width: number, height: number) =>
  (window as unknown as { happyDOM: { setViewport: (s: object) => void } }).happyDOM.setViewport({
    width,
    height,
  });

beforeEach(() => {
  size = { width: window.innerWidth, height: window.innerHeight };
  viewport(760, 900);
});

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  viewport(size.width, size.height);
});

async function mount() {
  const transport = new FakeTransport({
    query: (query) => {
      if (query === "list_matters") return { matters: [A] };
      if (typeof query === "object" && query.list_threads !== undefined) return { threads: [] };
      throw new Error("not scripted");
    },
  });
  connectRoom(transport, {});
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root?.render(
      <StoreContext value={createViewStore(transport, { batch: () => frameBatch })}>
        <Room transport={transport} />
      </StoreContext>,
    ),
  );
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  await act(async () => void (await loadThread()));
}

const toggle = () => host?.querySelector<HTMLButtonElement>("[data-testid=wall-toggle]") ?? null;
const room = () => host?.querySelector<HTMLElement>(".room-window") ?? null;
const pane = () => host?.querySelector<HTMLElement>(".room-pane") ?? null;

test("at 760 px the papers' panel starts closed, and their toggle opens and closes it", async () => {
  await mount();
  expect(room()?.getAttribute("data-wall")).toBe("hidden");
  expect(toggle()?.getAttribute("aria-expanded")).toBe("false");
  await act(async () => toggle()?.click());
  expect(room()?.hasAttribute("data-wall")).toBe(false);
  expect(toggle()?.getAttribute("aria-expanded")).toBe("true");
  await act(async () => toggle()?.click());
  expect(room()?.getAttribute("data-wall")).toBe("hidden");
});

test("at 760 px Escape in the open papers closes them, and the focus goes back to their toggle", async () => {
  await mount();
  await act(async () => toggle()?.click());
  await act(async () =>
    pane()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  expect(room()?.getAttribute("data-wall")).toBe("hidden");
  expect(document.activeElement).toBe(toggle());
});

test("at 760 px the papers' panel and the matters' panel close each other", async () => {
  await mount();
  const railToggle = () =>
    host?.querySelector<HTMLButtonElement>("[data-testid=rail-toggle]") ?? null;
  const railOpen = () => host?.querySelector("nav.room-rail")?.hasAttribute("data-open") === true;
  await act(async () => railToggle()?.click());
  expect(railOpen()).toBe(true);
  await act(async () => toggle()?.click());
  expect(room()?.hasAttribute("data-wall")).toBe(false);
  expect(railOpen()).toBe(false);
  await act(async () => railToggle()?.click());
  expect(railOpen()).toBe(true);
  expect(room()?.getAttribute("data-wall")).toBe("hidden");
});
