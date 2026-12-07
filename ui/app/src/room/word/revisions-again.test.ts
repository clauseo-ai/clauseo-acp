// A decision whose edit failed (revisions.ts) waits on the bar's Try again, as one Word held waits on the lock's: the
// Try again that goes through answers the first press "done", so the view says what was decided; another decision
// meanwhile lets the first go, cancelled. Cancel while a Try again is on its way changes nothing: the answer decides.
import { expect, test } from "vitest";
import { MATTER } from "../../testing/stream-script.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { CommandOutcome, RevisionList } from "../../transport/protocol.ts";
import { Revisions } from "./revisions.ts";

const PATH = "Reply to the bank.docx";
/** Change `id` as a page shows it: the host checks it, the window only carries it. */
const shown = (id: number) => ({
  ids: [id],
  kind: "insert" as const,
  author: "Asha Rao",
  text: "New",
});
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
  const press = r.revisions.decide([shown(4)], "accept", "drawn-v1");
  await new Promise((done) => setTimeout(done, 0));
  expect(r.revisions.view().refused?.again).not.toBeNull();
  r.heal();
  r.revisions.again();
  expect(await press).toBe("done");
  expect(r.revisions.view().last?.decision).toBe("accept");
});

test("another decision after a failed edit lets the first press go, cancelled", async () => {
  const r = rig();
  const press = r.revisions.decide([shown(4)], "accept", "drawn-v1");
  await new Promise((done) => setTimeout(done, 0));
  r.heal();
  const next = r.revisions.decide([shown(5)], "reject", "drawn-v1");
  expect(await press).toBe("cancelled");
  expect(await next).toBe("done");
});

/** Word holds the file, then lets go; Try again is sent, and the host's answer is held until the test gives it. */
function heldThenRetried(retry: () => CommandOutcome) {
  let calls = 0;
  let answer = () => {};
  const transport = new FakeTransport({
    query: () =>
      ({
        revisions: { path: PATH, version: "v1", revisions: [], truncated: false, total: 0 },
      }) as unknown as { revisions: RevisionList },
    dispatch: async () => {
      calls += 1;
      if (calls === 1) throw { code: "matter.file_locked", message: "held", retryable: false };
      await new Promise<void>((done) => (answer = done));
      return retry();
    },
  });
  const revisions = new Revisions(transport, MATTER, PATH);
  revisions.start();
  return { revisions, answer: () => answer() };
}

test("Cancel pressed while a Try again is on its way changes nothing: the host's answer, done, is the press's", async () => {
  const r = heldThenRetried(() => decided);
  const press = r.revisions.decide([shown(4)], "accept", "drawn-v1");
  await new Promise((done) => setTimeout(done, 0));
  expect(r.revisions.view().locked).not.toBeNull();
  r.revisions.again();
  r.revisions.closeLock();
  expect(r.revisions.view().locked).not.toBeNull();
  r.answer();
  expect(await press).toBe("done");
  expect(r.revisions.view().locked).toBeNull();
});

test("Cancel pressed while a Try again is on its way that is then refused: the press is the refusal, not cancelled", async () => {
  const r = heldThenRetried(() => {
    throw { code: "word.revisions_stale", message: "changed", retryable: false };
  });
  const press = r.revisions.decide([shown(4)], "accept", "drawn-v1");
  await new Promise((done) => setTimeout(done, 0));
  r.revisions.again();
  r.revisions.closeLock();
  r.answer();
  expect(await press).toBe("changed");
});

test("a list that cannot be read again takes Undo away: the file is not known, so Undo could not be shown to hold", async () => {
  let unreadable = false;
  const transport = new FakeTransport({
    query: () => {
      if (unreadable) throw { code: "matter.folder_missing", message: "gone", retryable: true };
      return {
        revisions: { path: PATH, version: "after", revisions: [], truncated: false, total: 0 },
      } as unknown as { revisions: RevisionList };
    },
    dispatch: () => decided,
  });
  const revisions = new Revisions(transport, MATTER, PATH);
  revisions.start();
  expect(await revisions.decide([shown(4)], "accept", "drawn-v1")).toBe("done");
  expect(revisions.view().last).not.toBeNull();
  unreadable = true;
  await revisions.read();
  expect(revisions.view().last).toBeNull();
  expect(await revisions.undo()).toBe("not-sent");
});

test("the lock's first send holds the keys through its reread, so no Try again starts under it; the retry then owns them", async () => {
  let release = () => {};
  let holdReads = false;
  let calls = 0;
  let answer = () => {};
  const transport = new FakeTransport({
    query: async () => {
      if (holdReads) await new Promise<void>((done) => (release = done));
      return {
        revisions: { path: PATH, version: "v1", revisions: [], truncated: false, total: 0 },
      } as unknown as { revisions: RevisionList };
    },
    dispatch: async () => {
      calls += 1;
      if (calls === 1) throw { code: "matter.file_locked", message: "held", retryable: false };
      await new Promise<void>((done) => (answer = done));
      return decided;
    },
  });
  const revisions = new Revisions(transport, MATTER, PATH);
  revisions.start();
  await revisions.read();
  holdReads = true;
  const press = revisions.decide([shown(4)], "accept", "drawn-v1");
  await new Promise((done) => setTimeout(done, 0));
  // the lock's dialog is open and the first send's reread still runs: Try again sends nothing yet
  expect(revisions.view().locked).not.toBeNull();
  expect(revisions.view().sending).toBe(true);
  revisions.again();
  await new Promise((done) => setTimeout(done, 0));
  expect(calls).toBe(1);
  holdReads = false;
  release();
  await new Promise((done) => setTimeout(done, 0));
  expect(revisions.view().sending).toBe(false);
  // now Try again goes, and owns the keys until the host answers: Cancel does nothing meanwhile
  revisions.again();
  await new Promise((done) => setTimeout(done, 0));
  expect(calls).toBe(2);
  expect(revisions.view().sending).toBe(true);
  revisions.closeLock();
  expect(revisions.view().locked).not.toBeNull();
  answer();
  expect(await press).toBe("done");
  expect(revisions.view().sending).toBe(false);
});
