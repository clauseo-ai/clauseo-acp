// @vitest-environment happy-dom
// Home's card to Settings › Bring over from other apps: it opens the settings window at that section, and a host with
// no settings window shows no card.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { FakeTransport } from "../../transport/fake-transport.ts";
import { BringOverLine } from "./bring-over-line.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(transport: FakeTransport) {
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => root.render(<BringOverLine transport={transport} />));
  return { el, done: () => act(async () => root.unmount()).then(() => el.remove()) };
}

test("the card opens Settings at Bring over from other apps", async () => {
  const transport = new FakeTransport({ openSettings: () => {} });
  const { el, done } = await render(transport);
  expect(el.textContent).toContain("Coming from ChatGPT or Claude?");
  await act(async () =>
    el.querySelector<HTMLElement>('[data-testid="home-bring-over-open"]')?.click(),
  );
  expect(transport.calls).toContainEqual({ call: "open_settings", section: "bring_over" });
  await done();
});

test("no settings window, no card", async () => {
  const { el, done } = await render(new FakeTransport());
  expect(el.querySelector('[data-testid="home-bring-over"]')).toBeNull();
  await done();
});
