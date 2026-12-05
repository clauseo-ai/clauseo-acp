// @vitest-environment happy-dom
// The bring-in line (bring-in-line.tsx): empty and silent while idle; the offer's button asks the model; a done line
// says what came in and each kind a folder left out, with a close; a part-failed copy names what came in; the hint and
// the drop zone hold no button; a copy held while the matter is busy offers Try again, pressable once it is free; a drop
// made while the picker was open says to drop again.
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
    retry: async () => {
      presses.push("retry");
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
      leftOut: { hidden: 3, big: 0, names: 0 },
      refused: [{ name: "AGENTS.md", why: "instructions" }],
    },
    presses,
  );
  expect(el.textContent).toContain("Brought in “Exhibits”. The original stays where it was.");
  expect(el.textContent).toContain("Left out 3 hidden or program files.");
  expect(el.textContent).not.toContain("size limit");
  expect(el.textContent).toContain("“AGENTS.md” holds instructions for AI agents");
  await act(async () =>
    el.querySelector<HTMLButtonElement>('[data-testid="bring-in-dismiss"]')?.click(),
  );
  expect(presses).toEqual(["dismiss"]);
});

test("files over the size limit and names Clauseo can't use are each said apart from hidden ones", async () => {
  const el = await mount({
    kind: "done",
    names: ["Exhibits"],
    leftOut: { hidden: 0, big: 2, names: 2 },
    refused: [],
  });
  expect(el.textContent).not.toContain("hidden or program");
  expect(el.textContent).toContain("Left out 2 files over Clauseo's size limit.");
  expect(el.textContent).toContain("Left out 2 items with names Clauseo can't use.");
});

test("a copy that failed part way names what came in and of how many", async () => {
  const el = await mount({
    kind: "partial",
    placed: ["Lease.pdf", "Exhibits"],
    of: 3,
    refused: [],
  });
  expect(el.textContent).toContain(
    "Brought in 2 of 3: “Lease.pdf”, “Exhibits”. Clauseo couldn't copy the rest.",
  );
  expect(el.querySelector('[data-testid="bring-in-dismiss"]')).not.toBeNull();
});

test("the hint and the drop zone hold no button", async () => {
  for (const view of [{ kind: "hint" }, { kind: "drag" }] as const) {
    const el = await mount(view);
    expect(el.querySelectorAll("button")).toHaveLength(0);
    expect(el.textContent).not.toBe("");
  }
});

test("a held copy says why and offers Try again, held until the matter is free", async () => {
  const presses: string[] = [];
  const busy = await mount({ kind: "held", free: false }, presses);
  expect(busy.textContent).toContain(
    "Clauseo is working in this matter. Bring these in once it's done.",
  );
  const held = busy.querySelector<HTMLButtonElement>('[data-testid="bring-in-retry"]');
  expect(held?.textContent).toBe("Try again");
  expect(held?.disabled).toBe(true);
  document.body.replaceChildren();
  const free = await mount({ kind: "held", free: true }, presses);
  const retry = free.querySelector<HTMLButtonElement>('[data-testid="bring-in-retry"]');
  expect(retry?.disabled).toBe(false);
  await act(async () => retry?.click());
  expect(presses).toEqual(["retry"]);
  expect(free.querySelector('[data-testid="bring-in-dismiss"]')).not.toBeNull();
});

test("a drop made while the picker was open says to drop again once it is closed", async () => {
  const el = await mount({ kind: "picker_open" });
  expect(el.textContent).toContain("Close the file picker first, then drop your files again.");
});
