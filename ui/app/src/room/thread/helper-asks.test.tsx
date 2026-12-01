// @vitest-environment happy-dom A helper's asks name it (helper-asker.tsx, from C2's #1310: a
// permission request's or a question's `helper`), and the lead's say nothing more; and ChatGPT's
// helper as #1310 sends it: a name it chose, no task and no launching step, model gpt-6-luna, a
// background helper still working after the lead's turn ended, its report its final answer.
import { afterEach, describe, expect, test } from "vitest";
import { steps } from "@clauseo/components/lib/words-steps.ts";
import { ONE_QUESTION, askEntry } from "../elicitation-fixtures.ts";
import { permission, step, upsert, uuid } from "../../testing/stream-script.ts";
import { helper, helperId, helperStep, helperText } from "../../testing/helper-script.ts";
import { cards, cleanup, h, room, text } from "./helper-card-fixtures.ts";
import { askedBy } from "./helper-entries.ts";

afterEach(cleanup);

const chatgpt = (over: Parameters<typeof helper>[2] = {}) =>
  helper(10, 1, { name: "Read documents", model: "gpt-6-luna", ...over });

describe("who asks", () => {
  test("a helper's permission request names the helper above it", async () => {
    await room(
      [
        chatgpt(),
        helperStep(11, 60, 1, "pending", "pdftotext deed.pdf", "execute"),
        askedBy(permission(12, 60), helperId(1)),
      ],
      "running",
      "codex-acp",
    );
    const asker = h!.one("helper-asker");
    expect(text(asker)).toBe(
      steps("en", "The helper working on {task} asks:", { task: "Read documents" }),
    );
    expect(asker?.dataset["helper"]).toBe(helperId(1));
    // above the prompt, in the permission's row
    expect(
      asker?.closest(`[data-entry-id]`)?.querySelector("[data-testid^='permission']"),
    ).not.toBeNull();
  });

  test("a helper's question names the helper above it", async () => {
    await room(
      [chatgpt(), askedBy(askEntry(12, uuid(1, 9), ONE_QUESTION), helperId(1))],
      "running",
      "codex-acp",
    );
    const asker = h!.one("helper-asker");
    expect(text(asker)).toBe(
      steps("en", "The helper working on {task} asks:", { task: "Read documents" }),
    );
    expect(asker?.closest('[data-testid="elicitation"]')).not.toBeNull();
  });

  test("the lead's permission request and question say nothing more", async () => {
    await room([
      chatgpt(),
      helperStep(11, 61, null, "pending", "rm notes.txt", "execute"),
      permission(12, 61),
      askEntry(13, uuid(2, 9), ONE_QUESTION),
    ]);
    expect(h!.all("helper-asker")).toHaveLength(0);
    expect(h!.all("elicitation")).toHaveLength(1);
  });

  test("a helper the window has no entry for: a helper asks", async () => {
    await room([askedBy(permission(12, 62, "pending", null), helperId(9))], "running");
    expect(text(h!.one("helper-asker"))).toBe(steps("en", "A helper asks:"));
  });

  test("a helper with no task words, its name only a type: a helper asks, never the type", async () => {
    await room(
      [
        helper(10, 1, { name: "default" }),
        askedBy(permission(12, 63, "pending", null), helperId(1)),
      ],
      "running",
    );
    expect(text(h!.one("helper-asker"))).toBe(steps("en", "A helper asks:"));
  });
});

describe("ChatGPT's helper, as #1310 sends it", () => {
  test("said by its own name, never its model; working, then in the background, then its final answer", async () => {
    await room(
      [
        chatgpt(),
        helperText(11, 1, 1, "I'll read the lease first."),
        helperStep(12, 60, 1, "completed"),
      ],
      "running",
      "codex-acp",
    );
    const card = cards()[0]!;
    expect(text(h!.one("helper-task"))).toBe("Read documents");
    expect(text(card)).not.toContain("6 Luna");
    // the block's head counts the minutes; no line has a time of its own
    expect(text(h!.one("helper-head"))).toBe(steps("en", "Working with a helper"));
    expect(text(h!.one("helper-state"))).toMatch(/minute|min$/);
    expect(card.querySelector("[data-testid='helper-state']")).toBeNull();
    // the lead's turn ends by itself: a background helper stays open (the host ends it later)
    h!.deliver([upsert(step(20, { ts: 10_000 + 60_000 }))]);
    await h!.settle();
    expect(cards()[0]!.dataset["state"]).toBe("working");
    expect(text(h!.one("helper-state"))).toBe(steps("en", "Working in the background"));
    // its end, with its final answer as the report; its words stay its words, not the report
    h!.deliver([
      upsert(
        chatgpt({
          outcome: "done",
          finished_at: 10_000 + 3 * 60_000,
          summary: { inline: "Lease start: 5 May 2026. Rent: Rs 2,40,000 a month." },
        }),
      ),
    ]);
    await h!.settle();
    expect(cards()[0]!.dataset["state"]).toBe("done");
    expect(text(h!.one("helper-state"))).toBe("Took 3 min");
    const found = text(h!.one("helper-found"));
    expect(found).toContain("Lease start: 5 May 2026.");
    expect(found).not.toContain("I'll read the lease first.");
  });
});

describe("what a stopped or failed helper had written so far (#1310)", () => {
  const SO_FAR = "The 1987 deed is clear: Ram Lal sold Plot 14. The 1998 deed";
  const ended = (outcome: "done" | "stopped" | "failed", summary: string | null) =>
    chatgpt({
      outcome,
      finished_at: 10_000 + 2 * 60_000,
      ...(summary === null ? {} : { summary: { inline: summary } }),
    });

  test("stopped with a summary: said as what it had written when it stopped", async () => {
    await room([ended("stopped", SO_FAR)], "idle", "codex-acp");
    expect(text(h!.one("helper-partial"))).toBe(
      steps("en", "What it had written when it stopped:") + " ",
    );
    expect(text(h!.one("helper-found"))).toContain(SO_FAR);
    expect(cards()[0]!.dataset["state"]).toBe("stopped");
  });

  test("failed with a summary: said as what it had written when it failed", async () => {
    await room([ended("failed", SO_FAR)], "idle", "codex-acp");
    expect(text(h!.one("helper-partial"))).toBe(
      steps("en", "What it had written when it failed:") + " ",
    );
    expect(text(h!.one("helper-found"))).toContain(SO_FAR);
  });

  test("done with a summary: its report, no label", async () => {
    await room([ended("done", SO_FAR)], "idle", "codex-acp");
    expect(h!.one("helper-partial")).toBeNull();
    expect(text(h!.one("helper-found"))).toContain("The 1987 deed is clear");
  });

  test("stopped without a summary: its time on the block's head and what it did by then", async () => {
    await room([ended("stopped", null), helperStep(11, 60, 1, "completed")], "idle", "codex-acp");
    expect(h!.one("helper-partial")).toBeNull();
    expect(text(h!.one("helper-state"))).toBe("Stopped after 2 min");
    expect(text(h!.one("helper-found"))).toBe("Read 1 document.");
  });
});
