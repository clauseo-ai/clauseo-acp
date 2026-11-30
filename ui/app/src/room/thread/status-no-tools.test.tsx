// @vitest-environment happy-dom
// Run 2: nothing under the message box speaks of web search or the browser. A conversation whose header lists both
// tools, on or not, shows the plan and its model alone on the composer's status line: the switches are Settings ›
// Privacy's (privacy.tsx), and both are on unless the lawyer or the firm turns them off there.
import { act } from "react";
import { settled } from "@clauseo/components/lib/late.ts";
import { afterEach, expect, test } from "vitest";
import { header, reset } from "../../testing/stream-script.ts";
import { mountRoom, type Harness } from "./harness.ts";

let h: Harness | null = null;
afterEach(async () => {
  await h?.unmount();
  h = null;
});

test("a conversation's tools say nothing under the message box, on or off", async () => {
  h = await mountRoom({ openSettings: () => {} });
  const base = header("idle").header!;
  await h.deliverAwaited([
    reset([], {
      header: {
        ...base,
        tools: [
          { tool: "web_search", availability: "available" },
          { tool: "browser", availability: { unavailable: { reason: "browser_not_installed" } } },
        ],
      },
    }),
  ]);
  await act(() => settled());
  const status = h.host.querySelector(".room-status");
  expect(status).not.toBeNull();
  expect(status?.textContent).not.toMatch(/Web search|Browser|Install Chrome/);
  expect(h.host.querySelector('[data-testid="tool-line"]')).toBeNull();
});
