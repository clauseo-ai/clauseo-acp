// A comment thread written from the Word preview (comments.ts) over FakeTransport: each act is one write_comment naming
// the comment by Word's id and the version the list was read from, then the list is read again; Word holding the file
// opens the lock's dialog, another refusal stands by its code, and nothing is sent before a list is read or for an id
// that is not Word's.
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
          version: `v${reads}`,
          revisions: [],
          truncated: false,
          total: 0,
        } as unknown as RevisionList,
      };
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
  return { transport, revisions, comments, sent, reads: () => reads };
}

const written: CommandOutcome = {
  comment_written: { before: "cp-before", checkpoint: "cp-after" },
};

test("a reply, a resolve and a reopen each name the comment by Word's id and the list's version, then read it again", async () => {
  const r = rig(() => written);
  await r.revisions.read();
  await r.comments.reply("7", "Agreed: two months.");
  await r.comments.resolve("3");
  await r.comments.reopen("3");
  expect(r.sent()).toEqual([
    {
      matter: MATTER,
      path: PATH,
      version: "v2",
      comment: 7,
      act: { reply: { text: "Agreed: two months." } },
    },
    { matter: MATTER, path: PATH, version: "v3", comment: 3, act: "resolve" },
    { matter: MATTER, path: PATH, version: "v4", comment: 3, act: "reopen" },
  ]);
  expect(r.comments.view()).toEqual({
    busy: false,
    held: false,
    refused: null,
    before: "cp-before",
  });
});

test("Word holding the file opens the lock's dialog, whose Try again sends the act again; another refusal rejects", async () => {
  let code = "matter.file_locked";
  const r = rig(() => {
    throw { code, message: "refused", retryable: false };
  });
  await r.revisions.read();
  await r.comments.resolve("7");
  expect(r.comments.view().held).toBe(true);
  await r.comments.again();
  expect(r.sent().map((w) => [w.comment, w.act])).toEqual([
    [7, "resolve"],
    [7, "resolve"],
  ]);
  r.comments.closeLock();
  expect(r.comments.view().held).toBe(false);
  // nothing waits once the dialog is cancelled
  await r.comments.again();
  expect(r.sent()).toHaveLength(2);
  code = "word.revisions_stale";
  await expect(r.comments.resolve("7")).rejects.toMatchObject({ code: "word.revisions_stale" });
  expect(r.comments.view()).toMatchObject({
    held: false,
    refused: "word.revisions_stale",
    busy: false,
  });
});

test("nothing is sent before the list is read, nor for an id that is not Word's", async () => {
  const r = rig(() => written);
  await r.comments.resolve("7");
  expect(r.sent()).toEqual([]);
  await r.revisions.read();
  await r.comments.resolve("c7");
  await r.comments.resolve("-1");
  expect(r.sent()).toEqual([]);
});
