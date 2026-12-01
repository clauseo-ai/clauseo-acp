// @vitest-environment happy-dom
// The bring-in line (bring-in-line.tsx): empty and silent while idle; the offer's button asks the model; a done line
// says what came in and what a folder left out, with a close; the hint and the drop zone hold no button.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { BringInLine } from "./bring-in-line.tsx";
import { fixedModel, type BringInView } from "./bring-in.ts";

const unmounts: (() => void)[] = [];
afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount();
  document.body.replaceChildren();
});

async function mount(view: BringInView, presses: string[] = []): Promise<HTMLElement> {
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  const model = {
    ...fixedModel(view),
    bringTyped: async () => {
      presses.push("bring");
    },
    dismiss: () => {
      presses.push("dismiss");
    },
  };
  await act(async () => root.render(<BringInLine model={model} />));
  unmounts.push(() => act(() => root.unmount()));
  return el;
}

test("idle, the line is an empty status region", async () => {
  const el = await mount({ kind: "idle" });
  const line = el.querySelector('[role="status"]');
  expect(line?.textContent).toBe("");
  expect(line?.getAttribute("aria-live")).toBe("polite");
});

test("the offer names the file and its button asks the model to bring it in", async () => {
  const presses: string[] = [];
  const el = await mount({ kind: "offer", name: "Lease.pdf" }, presses);
  expect(el.textContent).toContain("“Lease.pdf” is outside this matter.");
  const button = el.querySelector<HTMLButtonElement>('[data-testid="bring-in-offer"]');
  expect(button?.textContent).toBe("Bring in a copy");
  await act(async () => button?.click());
  expect(presses).toEqual(["bring"]);
});

test("a done line says what came in and what was left out, and closes", async () => {
  const presses: string[] = [];
  const el = await mount(
    {
      kind: "done",
      names: ["Exhibits"],
      leftOut: 3,
      refused: [{ name: "AGENTS.md", why: "instructions" }],
    },
    presses,
  );
  expect(el.textContent).toContain("Brought in “Exhibits”. The original stays where it was.");
  expect(el.textContent).toContain("Left out 3 hidden or program files.");
  expect(el.textContent).toContain("“AGENTS.md” holds instructions for AI agents");
  await act(async () =>
    el.querySelector<HTMLButtonElement>('[data-testid="bring-in-dismiss"]')?.click(),
  );
  expect(presses).toEqual(["dismiss"]);
});

test("the hint and the drop zone hold no button", async () => {
  for (const view of [{ kind: "hint" }, { kind: "drag" }] as const) {
    const el = await mount(view);
    expect(el.querySelectorAll("button")).toHaveLength(0);
    expect(el.textContent).not.toBe("");
  }
});
