// A comment thread written from the Word preview (comments.ts) over FakeTransport. Each act names the comment by Word's
// id and the version of the bytes the preview drew it from (never the list's, which may be a newer file's), and answers
// what it came to: written, never sent, cancelled at the lock, or a rejection with the host's refusal. Word holding the
// file leaves the act waiting on the lock's dialog: Cancel answers "cancelled" (the reply's words stay), Try again sends
// it with the same version (a file changed meanwhile is refused, not written), and a Try again refused for another
// reason closes the dialog and rejects. The latest write is undone with the bytes the host said it left.
import { expect, test } from "vitest";
import { MATTER } from "../../testing/stream-script.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { CommandEnvelope, CommandOutcome, RevisionList } from "../../transport/protocol.ts";
import { CommentWrites } from "./comments.ts";
import { Revisions } from "./revisions.ts";

const PATH = "Reply to the bank.docx";

function rig(answer: (command: CommandEnvelope["command"]) => CommandOutcome) {
  let reads = 0;
  const transport = new FakeTransport({
    query: () => {
      reads += 1;
      return {
        revisions: {
          path: PATH,
          version: `list-${reads}`,
          revisions: [],
          truncated: false,
          total: 0,
        },
      } as unknown as { revisions: RevisionList };
    },
    dispatch: (command) => answer(command.command),
  });
  const revisions = new Revisions(transport, MATTER, PATH);
  revisions.start();
  const comments = new CommentWrites(transport, MATTER, PATH, revisions);
  const sent = () =>
    transport
      .only("dispatch")
      .map((c) => c.command.command.write_comment)
      .filter((w) => w !== undefined);
  return { transport, revisions, comments, sent };
}

/** The thread as a page shows it: the host checks it, the window only carries it. */
const SHOWN = { author: "Asha Rao", words: "Check the date.", anchor: "in advance" };

const written: CommandOutcome = {
  comment_written: { before: "cp-before", checkpoint: "cp-after", left: "drawn-after" },
};

test("each act names the version of the bytes on screen, not the list's, and answers done", async () => {
  const r = rig(() => written);
  await r.revisions.read();
  // the list has read a newer file than the one drawn: the write still names the drawn one's bytes
  expect(await r.comments.reply("7", "Agreed: two months.", SHOWN, "drawn-v1")).toBe("done");
  expect(await r.comments.resolve("3", SHOWN, "drawn-v1")).toBe("done");
  expect(await r.comments.reopen("3", SHOWN, "drawn-v1")).toBe("done");
  expect(r.sent()).toEqual([
    {
      matter: MATTER,
      path: PATH,
      version: "drawn-v1",
      comment: 7,
      act: { reply: { text: "Agreed: two months." } },
      shown: SHOWN,
    },
    { matter: MATTER, path: PATH, version: "drawn-v1", comment: 3, act: "resolve", shown: SHOWN },
    { matter: MATTER, path: PATH, version: "drawn-v1", comment: 3, act: "reopen", shown: SHOWN },
  ]);
  expect(r.comments.view().last).toEqual({
    id: "3",
    act: "reopen",
    before: "cp-before",
    left: "drawn-after",
  });
});

test("with no drawn version, or an id that is not Word's, nothing is sent and the act says so", async () => {
  const r = rig(() => written);
  expect(await r.comments.resolve("7", SHOWN, null)).toBe("not-sent");
  expect(await r.comments.resolve("c7", SHOWN, "drawn-v1")).toBe("not-sent");
  expect(await r.comments.resolve("-1", SHOWN, "drawn-v1")).toBe("not-sent");
  expect(r.sent()).toEqual([]);
});

test("Word holding the file: the act waits; Cancel answers cancelled and nothing more is sent", async () => {
  const r = rig(() => {
    throw { code: "matter.file_locked", message: "held", retryable: false };
  });
  let answered: string | null = null;
  const reply = r.comments.reply("7", "Agreed.", SHOWN, "drawn-v1").then((o) => (answered = o));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(r.comments.view().held).toBe(true);
  // the dialog is open: the act has not answered, so the reply's words stay in its field
  expect(answered).toBeNull();
  r.comments.closeLock();
  await reply;
  expect(answered).toBe("cancelled");
  expect(r.comments.view().held).toBe(false);
  expect(r.sent()).toHaveLength(1);
});

test("Try again sends the same version, even after a newer list; the file changed meanwhile closes the dialog as changed", async () => {
  let code = "matter.file_locked";
  const r = rig(() => {
    throw { code, message: "refused", retryable: false };
  });
  const reply = r.comments.reply("7", "Agreed.", SHOWN, "drawn-v1");
  await new Promise((resolve) => setTimeout(resolve, 0));
  await r.revisions.read();
  // the file was replaced while the dialog stood: the retry names the bytes the reply was written against
  code = "word.revisions_stale";
  await r.comments.again();
  expect(await reply).toBe("changed");
  expect(r.sent().map((w) => w.version)).toEqual(["drawn-v1", "drawn-v1"]);
  expect(r.comments.view()).toMatchObject({ held: false, refused: "word.revisions_stale" });
});

test("Try again that is written answers the waiting act done", async () => {
  let locked = true;
  const r = rig(() => {
    if (locked) throw { code: "matter.file_locked", message: "held", retryable: false };
    return written;
  });
  const reply = r.comments.reply("7", "Agreed.", SHOWN, "drawn-v1");
  await new Promise((resolve) => setTimeout(resolve, 0));
  locked = false;
  await r.comments.again();
  expect(await reply).toBe("done");
});

test("a refusal a second try would meet again is refused, with its code; only a failure one may pass rejects", async () => {
  let refusal = { code: "command.invalid", message: "no such comment", retryable: false };
  const r = rig(() => {
    throw refusal;
  });
  expect(await r.comments.resolve("7", SHOWN, "drawn-v1")).toBe("refused");
  expect(r.comments.view().refused).toBe("command.invalid");
  refusal = { code: "word.edit_failed", message: "stetdoc timed out", retryable: true };
  await expect(r.comments.resolve("7", SHOWN, "drawn-v1")).rejects.toMatchObject({
    code: "word.edit_failed",
  });
  expect(r.comments.view().refused).toBe("word.edit_failed");
});

test("the latest write is undone with the bytes it left; one with no version kept after it has no Undo", async () => {
  let checkpoint: string | undefined = "cp-after";
  const r = rig((command) =>
    command.undo_word_edit === undefined
      ? {
          comment_written: {
            before: "cp-before",
            left: "drawn-after",
            ...(checkpoint === undefined ? {} : { checkpoint }),
          },
        }
      : { version_restored: { checkpoint: "cp-undone" } },
  );
  await r.comments.resolve("7", SHOWN, "drawn-v1");
  expect(await r.comments.undo()).toBe("done");
  expect(
    r.transport
      .only("dispatch")
      .map((c) => c.command.command.undo_word_edit)
      .filter(Boolean),
  ).toEqual([{ matter: MATTER, path: PATH, before: "cp-before", left: "drawn-after" }]);
  checkpoint = undefined;
  await r.comments.resolve("7", SHOWN, "drawn-v1");
  expect(r.comments.view()).toMatchObject({ last: null, unversioned: true });
  expect(await r.comments.undo()).toBe("not-sent");
});

test("Cancel pressed while the list is read again after the lock answers the waiting reply cancelled", async () => {
  let release = () => {};
  let readsHeld = false;
  const transport = new FakeTransport({
    query: async () => {
      if (readsHeld) await new Promise<void>((done) => (release = done));
      return {
        revisions: { path: PATH, version: "list", revisions: [], truncated: false, total: 0 },
      } as unknown as { revisions: RevisionList };
    },
    dispatch: () => {
      throw { code: "matter.file_locked", message: "held", retryable: false };
    },
  });
  const revisions = new Revisions(transport, MATTER, PATH);
  revisions.start();
  const comments = new CommentWrites(transport, MATTER, PATH, revisions);
  await revisions.read();
  readsHeld = true;
  const reply = comments.reply("7", "Agreed.", SHOWN, "drawn-v1");
  // the dialog opens; the list's read again is still running when the lawyer presses Cancel
  await new Promise((done) => setTimeout(done, 0));
  expect(comments.view().held).toBe(true);
  comments.closeLock();
  release();
  expect(await reply).toBe("cancelled");
});

test("Cancel pressed while a Try again is on its way changes nothing: written, the reply answers done; refused, that", async () => {
  for (const [retry, expected] of [
    [() => written, "done"],
    [
      () => {
        throw { code: "word.revisions_stale", message: "changed", retryable: false };
      },
      "changed",
    ],
  ] as const) {
    let calls = 0;
    let answer = () => {};
    const r = rig(() => {
      calls += 1;
      if (calls === 1) throw { code: "matter.file_locked", message: "held", retryable: false };
      return retry();
    });
    // the retry's dispatch waits for the test's word
    const dispatch = r.transport.dispatch.bind(r.transport);
    r.transport.dispatch = async (command) => {
      if (calls >= 1) await new Promise<void>((done) => (answer = done));
      return dispatch(command);
    };
    const reply = r.comments.reply("7", "Agreed.", SHOWN, "drawn-v1");
    await new Promise((done) => setTimeout(done, 0));
    answer();
    await new Promise((done) => setTimeout(done, 0));
    expect(r.comments.view().held).toBe(true);
    const again = r.comments.again();
    expect(r.comments.view().retrying).toBe(true);
    r.comments.closeLock();
    answer();
    await again;
    expect(await reply).toBe(expected);
  }
});

test("a written reply stays busy until the list is read again: a second press meanwhile is not sent", async () => {
  let release = () => {};
  let hold = false;
  const transport = new FakeTransport({
    query: async () => {
      if (hold) await new Promise<void>((done) => (release = done));
      return {
        revisions: { path: PATH, version: "list", revisions: [], truncated: false, total: 0 },
      } as unknown as { revisions: RevisionList };
    },
    dispatch: () => written,
  });
  const revisions = new Revisions(transport, MATTER, PATH);
  revisions.start();
  const comments = new CommentWrites(transport, MATTER, PATH, revisions);
  await revisions.read();
  hold = true;
  const reply = comments.reply("7", "Agreed.", SHOWN, "drawn-v1");
  await new Promise((done) => setTimeout(done, 0));
  // written, the list still being read again: the bytes on screen are from before this write
  expect(comments.view().busy).toBe(true);
  expect(await comments.resolve("7", SHOWN, "drawn-v1")).toBe("not-sent");
  release();
  expect(await reply).toBe("done");
  expect(comments.view().busy).toBe(false);
});
