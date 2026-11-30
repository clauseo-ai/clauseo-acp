// @vitest-environment happy-dom
// Settings, Privacy's Browser row as the one place that says the download of Clauseo's own browser (decision 0029's
// Mac amendment, run 2), in the real window over FakeTransport: a window opened mid-download hears its share from the
// feed's first frames; each later step shows as it comes, the check, then the row's own helper once done; a failure
// says out of space, or any other way plainly, and when it tries again; a cancel says nothing; the browser off or
// locked by the firm says what it says without the download.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { settled } from "@clauseo/components/lib/late.ts";
import { afterEach, expect, test, vi } from "vitest";
import { connectDisplay } from "../../display/connect.ts";
import type { DisplayStore } from "../../room/display-store.ts";
import type { Settings } from "../../room/host-next.ts";
import { stubFonts } from "../../room/thread/testing.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { BrowserInstallState, ToolsSettingsView } from "../../transport/protocol.ts";
import { SettingsApp } from "../settings-app.tsx";

vi.mock("../../transport/window-title.ts", () => ({ setWindowTitle: () => {} }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
stubFonts();

let host: HTMLDivElement | null = null;
let root: Root | null = null;
let store: DisplayStore | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  store?.dispose();
  root = null;
  host = null;
  store = null;
});

const ON: ToolsSettingsView = { web_search: true, browser: true, views: true };
const NOTE = "Claude and ChatGPT use it. Runs on this computer.";
const AGAIN = "Clauseo tries again when it next starts.";

async function mount(
  first: BrowserInstallState | null,
  { tools = ON, locked = [] }: { tools?: ToolsSettingsView; locked?: string[] } = {},
) {
  history.replaceState(null, "", "/settings.html#privacy");
  const settings: Settings = {
    ui: { theme: "system", font_size: 16, language: "en", lite: "automatic", motion: "system" },
    locked,
    tools,
  };
  const transport = new FakeTransport({
    next: {
      query: (query) => {
        if (query === "get_settings") return { settings };
        throw new Error("not scripted");
      },
      first: () => (first === null ? [] : [{ browser_install: { state: first } }]),
    },
  });
  const made = connectDisplay(transport).store;
  store = made;
  const el = document.createElement("div");
  host = el;
  document.body.append(el);
  root = createRoot(el);
  await act(async () =>
    root?.render(<SettingsApp store={made} transport={transport} windowControls={null} />),
  );
  await act(async () => made.setPlatform("mac"));
  await act(async () => settled());
  return { el, transport };
}

const browserRow = (el: HTMLElement) =>
  [...el.querySelectorAll(".set-row")].find((r) => r.textContent?.startsWith("Browser")) ?? null;

async function step(transport: FakeTransport, state: BrowserInstallState) {
  await act(async () => transport.appEvent({ browser_install: { state } }));
  await act(async () => settled());
}

test("a window opened mid-download says its share, then the check, then the row's own helper once done", async () => {
  const { el, transport } = await mount({ downloading: { bytes: 50_000_000, total: 200_000_000 } });
  expect(browserRow(el)?.textContent).toBe(
    "BrowserGetting Clauseo's own browser: 25%. New conversations have it once it's ready.",
  );
  await step(transport, { downloading: { bytes: 199_999_999, total: 200_000_000 } });
  // never 100% before the check
  expect(browserRow(el)?.textContent).toContain("99%");
  await step(transport, "unpacking");
  expect(browserRow(el)?.textContent).toBe("BrowserChecking Clauseo's own browser.");
  await step(transport, "done");
  expect(browserRow(el)?.textContent).toBe(`Browser${NOTE}`);
});

test("a failure says out of space, or any other way plainly, and when it tries again; a cancel says nothing", async () => {
  const { el, transport } = await mount({
    failed: { code: "disk_space", message: "12 MB free" },
  });
  expect(browserRow(el)?.textContent).toBe(
    `BrowserNot enough space on this computer for Clauseo's own browser. ${AGAIN}`,
  );
  await step(transport, { failed: { code: "signature", message: "not Google's" } });
  expect(browserRow(el)?.textContent).toBe(
    `BrowserClauseo's own browser didn't download. ${AGAIN}`,
  );
  expect(browserRow(el)?.textContent).not.toContain("not Google's");
  await step(transport, { failed: { code: "cancelled", message: "cancelled" } });
  expect(browserRow(el)?.textContent).toBe(`Browser${NOTE}`);
});

test("with the browser off, or locked by the firm, the row says nothing of a download", async () => {
  const downloading: BrowserInstallState = { downloading: { bytes: 1, total: 2 } };
  const off = await mount(downloading, { tools: { ...ON, browser: false } });
  expect(browserRow(off.el)?.textContent).toBe(`Browser${NOTE}`);
  await act(async () => root?.unmount());
  host?.remove();
  store?.dispose();
  const locked = await mount(downloading, { locked: ["tools.browser"] });
  expect(browserRow(locked.el)?.textContent).toBe("BrowserManaged by firm");
});
