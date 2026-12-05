// @vitest-environment happy-dom
// The composer's Attach files in the real room: held while an answer runs anywhere in the open matter (the host takes
// no copy into a busy matter), not only in the open conversation, and pressable again once the matter rests.
import { afterEach, expect, test } from "vitest";
import { reset } from "../../testing/stream-script.ts";
import type { MatterStatus } from "../../transport/protocol.ts";
import { detailed, fakeNext } from "../fake-next.ts";
import { mountRoom, summary, THE_MATTER, type Harness } from "../thread/harness.ts";

let h: Harness | null = null;
afterEach(async () => {
  await h?.unmount();
  h = null;
  reset();
});

/** The room over a matter in `status`, its conversation resting. */
async function roomWith(status: MatterStatus): Promise<HTMLButtonElement | null> {
  h = await mountRoom({
    next: fakeNext({
      matters: () => [detailed(THE_MATTER, { status })],
      threads: () => [{ ...summary(), seen: true }],
    }),
  });
  return document.querySelector<HTMLButtonElement>(".room-field-add");
}

test("Attach files is held while another conversation answers in the matter", async () => {
  const add = await roomWith("working");
  expect(add).not.toBeNull();
  expect(add?.disabled).toBe(true);
});

test("Attach files is held while a conversation in the matter waits on the lawyer", async () => {
  expect((await roomWith("needs_permission"))?.disabled).toBe(true);
});

test("Attach files can be pressed while the matter rests", async () => {
  const add = await roomWith("idle");
  expect(add).not.toBeNull();
  expect(add?.disabled).toBe(false);
});
