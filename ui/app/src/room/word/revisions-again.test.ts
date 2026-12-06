// A decision whose edit failed (revisions.ts) waits on the bar's Try again, as one Word held waits on the lock's: the
// Try again that goes through answers the first press "done", so the view says what was decided; another decision
// meanwhile lets the first go, cancelled.
import { expect, test } from "vitest";
import { MATTER } from "../../testing/stream-script.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { CommandOutcome, RevisionList } from "../../transport/protocol.ts";
import { Revisions } from "./revisions.ts";

const PATH = "Reply to the bank.docx";
const decided: CommandOutcome = {
  revisions_decided: { before: "cp1", checkpoint: "cp2", left: "after" },
} as CommandOutcome;

function rig() {
  let fail = true;
  const transport = new FakeTransport({
    query: () =>
      ({
        // the file as the host reads it: the bytes the decision left once one went through
        revisions: {
          path: PATH,
          version: fail ? "v1" : "after",
          revisions: [],
          truncated: false,
          total: 0,
        },
      }) as unknown as { revisions: RevisionList },
    dispatch: () => {
      if (fail) throw { code: "word.edit_failed", message: "stetdoc timed out", retryable: true };
      return decided;
    },
  });
  const revisions = new Revisions(transport, MATTER, PATH);
  revisions.start();
  return { revisions, heal: () => (fail = false) };
}

test("a failed edit's press is answered done by the Try again that goes through", async () => {
  const r = rig();
  const press = r.revisions.decide([4], "accept", "drawn-v1");
  await new Promise((done) => setTimeout(done, 0));
  expect(r.revisions.view().refused?.again).not.toBeNull();
  r.heal();
  r.revisions.again();
  expect(await press).toBe("done");
  expect(r.revisions.view().last?.decision).toBe("accept");
});

test("another decision after a failed edit lets the first press go, cancelled", async () => {
  const r = rig();
  const press = r.revisions.decide([4], "accept", "drawn-v1");
  await new Promise((done) => setTimeout(done, 0));
  r.heal();
  const next = r.revisions.decide([5], "reject", "drawn-v1");
  expect(await press).toBe("cancelled");
  expect(await next).toBe("done");
});
