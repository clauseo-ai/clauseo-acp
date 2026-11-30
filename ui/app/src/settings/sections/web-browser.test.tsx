// @vitest-environment happy-dom
// Settings, Web and views' Browser row (Privacy's until run 3) as the one place that says why the agent can't browse (run 2), in the real window
// over FakeTransport: a window opened mid-download of Clauseo's own browser hears its share from the feed's first
// frames; each later step shows as it comes, the check, then the row's own helper once done; a failure says out of
// space, or any other way plainly, and when it tries again; a cancel says nothing; why the host last found the browser
// not ready shows in plain words, per platform, with Try again where a re-read of the firm's policy can help, which
// sends recheck_browser_policy and says the browser comes with the next conversation when nothing blocks; the browser
// off or locked by the firm says what it says without any of it.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { settled } from "@clauseo/components/lib/late.ts";
import { afterEach, expect, test, vi } from "vitest";
import { connectDisplay } from "../../display/connect.ts";
import type { DisplayStore } from "../../room/display-store.ts";
import type { Settings } from "../../room/host-next.ts";
import { stubFonts } from "../../room/thread/testing.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { Platform } from "@clauseo/components/lib/display.ts";
import type { AppEvent } from "../../room/host-next.ts";
import type {
  BrowserInstallState,
  ToolsSettingsView,
  ToolsUnavailableReason,
} from "../../transport/protocol.ts";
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
const NOTE = "Clauseo uses it to open web pages. Runs on this computer.";
const AGAIN = "Clauseo tries again when it next starts.";

async function mount(
  first: BrowserInstallState | null,
  {
    tools = ON,
    locked = [],
    also = [],
    platform = "mac",
    recheck,
  }: {
    tools?: ToolsSettingsView;
    locked?: string[];
    also?: AppEvent[];
    platform?: Platform;
    recheck?: AppEvent[];
  } = {},
) {
  history.replaceState(null, "", "/settings.html#web");
  const settings: Settings = {
    ui: { theme: "system", font_size: 16, language: "en", lite: "automatic", motion: "system" },
    locked,
    tools,
  };
  const transport = new FakeTransport({
    dispatch: (sent) => {
      if (recheck !== undefined && "recheck_browser_policy" in (sent.command as object))
        queueMicrotask(() => {
          for (const event of recheck) transport.appEvent(event);
        });
      return "done";
    },
    next: {
      query: (query) => {
        if (query === "get_settings") return { settings };
        throw new Error("not scripted");
      },
      first: () => [...(first === null ? [] : [{ browser_install: { state: first } }]), ...also],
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
  await act(async () => made.setPlatform(platform));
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
    "BrowserGetting the browser: 25%. It'll be ready for your next conversation.",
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

const reason = (r: ToolsUnavailableReason): AppEvent => ({ browser_availability: { reason: r } });
/** How many re-reads of the firm's policy the window sent. */
const rechecks = (transport: FakeTransport) =>
  transport
    .only("dispatch")
    .filter((c) => "recheck_browser_policy" in (c.command.command as object)).length;
const tryAgain = (el: HTMLElement) =>
  el.querySelector<HTMLButtonElement>('[data-testid="browser-try-again"]');

test("why the host last found the browser not ready shows in plain words, per platform, Try again where it helps", async () => {
  const cases: [ToolsUnavailableReason, Platform, string, boolean][] = [
    ["browser_not_installed", "mac", `Clauseo's own browser isn't ready. ${AGAIN}`, false],
    [
      "browser_not_installed",
      "windows",
      "Install Google Chrome or Microsoft Edge, then start a new conversation.",
      false,
    ],
    [
      "browser_blocked_by_policy",
      "mac",
      "A Chrome or Edge policy on this computer doesn't let apps control the browser, so Clauseo can't use one for you.",
      true,
    ],
    [
      "browser_blocked_edge",
      "windows",
      "Your firm's settings don't let apps control Microsoft Edge. Ask your firm's IT to allow this for Clauseo, then start a new conversation.",
      true,
    ],
    [
      "browser_per_user_chrome_only",
      "windows",
      "Clauseo can't use a copy of Google Chrome installed just for you. Install Microsoft Edge, or ask your firm's IT to install Google Chrome for everyone on this computer. Then start a new conversation.",
      false,
    ],
    [
      "browser_policy_unreadable",
      "mac",
      "Clauseo couldn't check this computer's browser settings, so it won't use a browser for now. It checks again the next time it needs one.",
      true,
    ],
  ];
  for (const [r, platform, words, retry] of cases) {
    const { el } = await mount(null, { also: [reason(r)], platform });
    expect(browserRow(el)?.textContent, r).toBe(`Browser${words}${retry ? "Try again" : ""}`);
    expect(tryAgain(el) !== null, r).toBe(retry);
    await act(async () => root?.unmount());
    host?.remove();
    store?.dispose();
  }
});

test("a firm's policy that keeps the browser off speaks over an earlier download's failure", async () => {
  // a download failed; then a policy held the next one, which sends no new download state
  const { el, transport } = await mount({ failed: { code: "network", message: "offline" } });
  expect(browserRow(el)?.textContent).toBe(
    `BrowserClauseo's own browser didn't download. ${AGAIN}`,
  );
  await act(async () => transport.appEvent(reason("browser_blocked_by_policy")));
  await act(async () => settled());
  expect(browserRow(el)?.textContent).toBe(
    "BrowserA Chrome or Edge policy on this computer doesn't let apps control the browser, so Clauseo can't use one for you.Try again",
  );
});

test("Try again sends recheck_browser_policy once, waits while the read runs, and a clean read says the next conversation has it", async () => {
  const { el, transport } = await mount(null, {
    also: [reason("browser_policy_unreadable")],
    recheck: [{ browser_policy: { state: "clear" } }, { browser_availability: {} }],
  });
  await act(async () => tryAgain(el)?.click());
  await act(async () => settled());
  expect(rechecks(transport)).toBe(1);
  expect(browserRow(el)?.textContent).toBe("BrowserThe browser comes with your next conversation.");
  expect(tryAgain(el)).toBeNull();
});

test("a read that still finds the policy blocking keeps saying so, and a running read disables Try again", async () => {
  const blocked =
    "A Chrome or Edge policy on this computer doesn't let apps control the browser, so Clauseo can't use one for you.";
  const { el, transport } = await mount(null, {
    also: [reason("browser_blocked_by_policy"), { browser_policy: { state: "checking" } }],
  });
  expect(tryAgain(el)?.disabled).toBe(true);
  await act(async () => tryAgain(el)?.click());
  expect(rechecks(transport)).toBe(0);
  await act(async () => transport.appEvent({ browser_policy: { state: "blocked" } }));
  await act(async () => settled());
  expect(browserRow(el)?.textContent).toBe(`Browser${blocked}Try again`);
  expect(tryAgain(el)?.disabled).toBe(false);
});

test("a locked or switched-off browser says nothing of why it isn't ready", async () => {
  const off = await mount(null, {
    also: [reason("browser_policy_unreadable")],
    tools: { ...ON, browser: false },
  });
  expect(browserRow(off.el)?.textContent).toBe(`Browser${NOTE}`);
  expect(tryAgain(off.el)).toBeNull();
});
