// @vitest-environment happy-dom
// What the PDF view says in place of its pages (pdf-said.tsx): the password ask takes a password and says when one did
// not open it, and every failure is a sentence with a way on, never a blank pane: Open for a damaged file, Try again for
// a folder that did not answer, and no Open for a paper gone from the folder.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { Failed, PasswordAsk } from "./pdf-said.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = host = null;
});

async function render(node: React.ReactNode): Promise<HTMLDivElement> {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(node));
  return host;
}

const buttons = (el: HTMLElement) => [...el.querySelectorAll("button")].map((b) => b.textContent);

test("a password is given with Open it, and Open opens the file elsewhere", async () => {
  const onGive = vi.fn();
  const onOpenOutside = vi.fn();
  const el = await render(
    <PasswordAsk again={false} onGive={onGive} onOpenOutside={onOpenOutside} />,
  );
  expect(el.textContent).toContain("This document is locked with a password.");
  expect(el.querySelector('[role="alert"]')).toBeNull();
  const field = el.querySelector<HTMLInputElement>('input[type="password"]');
  expect(document.activeElement).toBe(field);
  const submit = [...el.querySelectorAll("button")].find((b) => b.textContent === "Open it");
  expect(submit?.disabled).toBe(true);
  await act(async () => {
    const value = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    value?.set?.call(field, "clauseo");
    field?.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => el.querySelector("form")?.requestSubmit());
  expect(onGive).toHaveBeenCalledWith("clauseo");
  await act(async () =>
    [...el.querySelectorAll("button")].find((b) => b.textContent === "Open")?.click(),
  );
  expect(onOpenOutside).toHaveBeenCalledOnce();
});

test("a wrong password says so, and nothing is given with an empty field", async () => {
  const onGive = vi.fn();
  const el = await render(<PasswordAsk again onGive={onGive} onOpenOutside={() => {}} />);
  expect(el.querySelector('[role="alert"]')?.textContent).toBe(
    "That password didn't open it. Try again.",
  );
  expect(el.querySelector("input")?.getAttribute("aria-invalid")).toBe("true");
  await act(async () => el.querySelector("form")?.requestSubmit());
  expect(onGive).not.toHaveBeenCalled();
});

test.each([
  [
    "broken",
    "This PDF is damaged, so Clauseo can't show it. Another program may still open it.",
    ["Open"],
  ],
  ["gone", "This document is no longer in the matter's folder.", []],
  ["late", "The matter's folder didn't answer in time.", ["Try again", "Open"]],
  ["unknown", "Clauseo couldn't show this document.", ["Try again", "Open"]],
  ["too-large", "Clauseo couldn't show this document.", ["Open"]],
] as const)("a %s file says so with its way on", async (failure, line, ways) => {
  const onOpenOutside = vi.fn();
  const onAgain = vi.fn();
  const el = await render(
    <Failed failure={failure} onOpenOutside={onOpenOutside} onAgain={onAgain} />,
  );
  expect(el.querySelector('[role="alert"]')?.textContent).toContain(line);
  expect(buttons(el)).toEqual(ways);
});
