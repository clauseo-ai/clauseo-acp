// @vitest-environment happy-dom
// What the Word tab (word-tab.tsx) hands the Word view (word/word-props.ts), the view stood in for, with the page's
// writes on (word-writes.ts; off in 0.1.1, where word-tab-read-only.test.tsx holds): an answer's marks,
// the one in hand and the way back; the kept place; and every write naming the exact bytes on screen. Each load's
// bytes are hashed as the host hashes a file; a decision or a comment write carries the hash of the load the view says
// it drew (onDrawn), never the list's version, so a list read from a newer file while the old one is on screen cannot
// lend its version to ids drawn from the old; the host's grouping of ids reaches the view only while it was read from
// those bytes; a write named from a load the tab never hashed is not sent; after its own write the view waits while
// the load it went against is the one drawn.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { MATTER } from "../../testing/stream-script.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { PaperReader } from "../../transport/paper-bytes.ts";
import type { CommandOutcome, QueryResult } from "../../transport/protocol.ts";
import { versionOfBytes } from "./doc-version.ts";
import type { DocViewProps, OpenAt } from "./view.ts";
import type { WordViewProps } from "./word/word-props.ts";

/** A change and a thread as the page shows them: the host checks them, the tab only carries them. */
const CHANGE = { ids: [4], kind: "insert" as const, author: "Asha Rao", text: "New" };
const THREAD = { author: "Asha Rao", words: "Check the date.", anchor: "in advance" };

const seen: { props: WordViewProps | null } = { props: null };
vi.mock("./word/word-chunk.ts", () => ({
  WordView: (props: WordViewProps) => {
    seen.props = props;
    return null;
  },
}));
// the binder as it stands with the page's writes on, so 0.1.2 turns them on with every test of them still holding
vi.mock("./word-writes.ts", () => ({ WORD_PAGE_WRITES: true }));
const { default: WordTab } = await import("./word-tab.tsx");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  seen.props = null;
  document.body.replaceChildren();
});

const BYTES = new TextEncoder().encode("PK the reply as drawn");

function mount(
  answer: (command: Record<string, unknown>) => CommandOutcome,
  at: OpenAt | null,
  listed = "newer",
) {
  let bytes = BYTES;
  const reader: PaperReader = {
    head: () => new Promise<never>(() => {}),
    range: () => new Promise<never>(() => {}),
    whole: async () => ({ bytes, tag: "t" }) as never,
  };
  let list = listed;
  const transport = new FakeTransport({
    query: () =>
      ({
        revisions: {
          path: "Reply.docx",
          version: list,
          revisions: [{ ids: [4, 5] }],
          truncated: false,
          total: 1,
        },
      }) as unknown as QueryResult,
    dispatch: (command) => answer(command.command as Record<string, unknown>),
  });
  const props: DocViewProps = {
    reader,
    version: "a",
    name: "Reply.docx",
    path: "Reply.docx",
    expanded: false,
    onExpand: () => {},
    onCollapse: () => {},
    onOpenOutside: () => {},
    at,
    kept: { view: "final", zoom: 1.25, top: 480 },
    onKeep: () => {},
    onLinkOut: () => {},
    host: { transport, matter: MATTER },
  };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  return {
    transport,
    root,
    relist: (to: string) => (list = to),
    rewrite: (to: Uint8Array<ArrayBuffer>) => (bytes = to),
    render: (version = "a") =>
      act(async () => root.render(<WordTab {...props} version={version} />)),
    // the view loads the bytes, then says they are drawn
    draw: async (version = "a") => {
      await act(async () => void (await seen.props!.load(new AbortController().signal)));
      await act(async () => seen.props!.onDrawn?.(version));
    },
  };
}

const decided: CommandOutcome = {
  revisions_decided: { before: "cp1", checkpoint: "cp2", left: "after" },
} as CommandOutcome;

test("an answer's marks, the one in hand and the way back, and the kept place reach the view", async () => {
  const onMark = vi.fn();
  const m = mount(() => decided, {
    n: 1,
    words: "two months",
    hand: 2,
    onMark,
    marks: [
      { n: 1, words: "thirty days" },
      { n: 2, words: "two months" },
    ],
  });
  await m.render();
  const p = seen.props!;
  expect(p.marks).toEqual([
    { n: 1, words: "thirty days" },
    { n: 2, words: "two months" },
  ]);
  expect(p.hand).toBe(2);
  expect(p.openAt).toBeNull();
  p.onMark?.(1);
  expect(onMark).toHaveBeenCalledWith(1);
  expect(p.kept).toEqual({ view: "final", zoom: 1.25, top: 480 });
  await act(async () => m.root.unmount());
});

test("a decision names the hash of the bytes drawn, even when the list has read a newer file", async () => {
  const m = mount(() => decided, null, "newer");
  await m.render();
  await m.draw();
  const drawn = await versionOfBytes(BYTES);
  // the list is another file's: its grouping does not reach the view
  expect(seen.props!.revisions).toBeNull();
  let outcome: unknown;
  await act(async () => {
    outcome = await seen.props!.review!.accept([CHANGE], "a");
  });
  expect(outcome).toBe("done");
  const sent = m.transport.only("dispatch").map((c) => c.command.command.decide_revisions);
  expect(sent).toEqual([
    { matter: MATTER, path: "Reply.docx", version: drawn, shown: [CHANGE], decision: "accept" },
  ]);
  await act(async () => m.root.unmount());
});

test("the host's grouping reaches the view while it was read from the bytes drawn", async () => {
  const drawn = await versionOfBytes(BYTES);
  const m = mount(() => decided, null, drawn);
  await m.render();
  await m.draw();
  expect(seen.props!.revisions).toEqual([[4, 5]]);
  await act(async () => m.root.unmount());
});

test("a version string two loads gave different bytes names no bytes, and nothing is sent from it", async () => {
  const m = mount(() => decided, null);
  await m.render();
  await m.draw();
  // the file rewritten with its length and time kept: the same version string, other bytes, loaded again
  m.rewrite(new TextEncoder().encode("PK the reply rewritten"));
  await m.draw();
  let outcome: unknown;
  await act(async () => {
    outcome = await seen.props!.review!.accept([CHANGE], "a");
  });
  expect(outcome).toBe("not-sent");
  expect(m.transport.only("dispatch")).toEqual([]);
  await act(async () => m.root.unmount());
});

test("a write named from a load the tab never hashed is not sent, and says so", async () => {
  const m = mount(() => decided, null);
  await m.render();
  let decision: unknown;
  let reply: unknown;
  await act(async () => {
    decision = await seen.props!.review!.acceptAll([CHANGE], null, "never-loaded");
    reply = await seen.props!.comments!.reply("11", "Agreed.", THREAD, "never-loaded");
  });
  expect([decision, reply]).toEqual(["not-sent", "not-sent"]);
  expect(m.transport.only("dispatch")).toEqual([]);
  await act(async () => m.root.unmount());
});

test("a comment write names the drawn bytes too; a refusal for good is refused, and the bar says why", async () => {
  let refuse = false;
  const m = mount((command) => {
    if (refuse) throw { code: "command.invalid", message: "no such comment", retryable: false };
    if ("write_comment" in command)
      return {
        comment_written: { before: "cp1", checkpoint: "cp2", left: "after" },
      } as CommandOutcome;
    throw { code: "internal", message: "unexpected", retryable: false };
  }, null);
  await m.render();
  await m.draw();
  const drawn = await versionOfBytes(BYTES);
  await act(async () => void (await seen.props!.comments!.reply("11", "Agreed.", THREAD, "a")));
  const sent = m.transport.only("dispatch").map((c) => c.command.command.write_comment);
  expect(sent).toEqual([
    {
      matter: MATTER,
      path: "Reply.docx",
      version: drawn,
      comment: 11,
      act: { reply: { text: "Agreed." } },
      shown: THREAD,
    },
  ]);
  refuse = true;
  let outcome: unknown;
  await act(async () => {
    outcome = await seen.props!.comments!.resolve("11", THREAD, "a");
  });
  expect(outcome).toBe("refused");
  expect(seen.props!.review!.refused?.sentence).toBe(
    "Clauseo couldn't take that request as it was.",
  );
  await act(async () => m.root.unmount());
});

const written = (left: string): CommandOutcome =>
  ({ comment_written: { before: "cp1", checkpoint: "cp2", left } }) as CommandOutcome;

test("a comment write's Undo is offered only while the file is what the write left", async () => {
  const m = mount(() => written("after"), null);
  await m.render();
  await m.draw();
  const drawn = await versionOfBytes(BYTES);
  // the list read after the reply is of the bytes the reply left: Undo is offered
  m.relist("after");
  await act(async () => void (await seen.props!.comments!.reply("11", "Agreed.", THREAD, "a")));
  expect(seen.props!.comments!.undoable).toEqual({ id: "11", act: "reply" });
  // the file changed again since (Word saved it): the list reads another version, and Undo goes
  m.relist(drawn);
  await act(async () => void (await seen.props!.comments!.resolve("12", THREAD, "a")));
  m.relist("someone-else's");
  await act(async () => void (await seen.props!.comments!.reply("13", "Seen.", THREAD, "a")));
  expect(seen.props!.comments!.undoable).toBeNull();
  await act(async () => m.root.unmount());
});

test("a write refused because the file changed is changed, for the view to say; only a decision's Undo, whose outcome the view never hears, is said in the bar", async () => {
  let stale = true;
  const m = mount((command) => {
    if ("decide_revisions" in command && !stale) return decided;
    throw { code: "word.revisions_stale", message: "changed", retryable: false };
  }, null);
  await m.render();
  await m.draw();
  let reply: unknown;
  let accept: unknown;
  await act(async () => {
    reply = await seen.props!.comments!.reply("11", "Agreed.", THREAD, "a");
    accept = await seen.props!.review!.accept([CHANGE], "a");
  });
  expect([reply, accept]).toEqual(["changed", "changed"]);
  expect(seen.props!.review!.refused ?? null).toBeNull();
  // the file is read again, though its listed version did not change: the page shows it as it is
  expect(seen.props!.version).not.toBe("a");
  // a decision written, then the file changed: its Undo is refused, and the bar says so in the view's words
  stale = false;
  m.relist("after");
  await act(async () => void (await seen.props!.review!.accept([CHANGE], "a")));
  stale = true;
  await act(async () => {
    seen.props!.review!.undo();
    await Promise.resolve();
  });
  await act(async () => {});
  expect(seen.props!.review!.refused?.sentence).toBe(
    "This file changed after it was shown, so nothing was written. The page now shows it as it is.",
  );
  await act(async () => m.root.unmount());
});

test("after its own write the view is told to wait until the bytes the write left are drawn", async () => {
  const after = new TextEncoder().encode("PK the reply, accepted");
  const left = await versionOfBytes(after);
  const m = mount(
    () =>
      ({
        revisions_decided: { before: "cp1", checkpoint: "cp2", left },
      }) as CommandOutcome,
    null,
  );
  await m.render();
  await m.draw();
  expect(seen.props!.redrawing).toBe(false);
  m.relist(left);
  await act(async () => void (await seen.props!.review!.accept([CHANGE], "a")));
  // written: a second press waits for the file the write left
  expect(seen.props!.redrawing).toBe(true);
  // the file the write left comes in and is drawn: presses go again
  m.rewrite(after);
  await m.render("b");
  await m.draw("b");
  expect(seen.props!.redrawing).toBe(false);
  await act(async () => m.root.unmount());
});

test("any other load drawn after the write ends the wait, whatever its bytes: saved by someone else, or the bytes before come back", async () => {
  const left = await versionOfBytes(new TextEncoder().encode("PK the reply, accepted"));
  const m = mount(
    () => ({ revisions_decided: { before: "cp1", checkpoint: "cp2", left } }) as CommandOutcome,
    null,
  );
  await m.render();
  await m.draw();
  m.relist(left);
  await act(async () => void (await seen.props!.review!.accept([CHANGE], "a")));
  expect(seen.props!.redrawing).toBe(true);
  // the bytes before come back before what the write left was ever drawn (the matter's Undo, a file copied over):
  // the write's own bytes never come, and the keys are not held for them
  await m.render("b");
  await m.draw("b");
  expect(seen.props!.redrawing).toBe(false);
  // a second write, then Word saves the file before Clauseo drew what the write left
  await act(async () => void (await seen.props!.review!.accept([CHANGE], "b")));
  expect(seen.props!.redrawing).toBe(true);
  m.rewrite(new TextEncoder().encode("PK the reply, saved in Word"));
  await m.render("c");
  await m.draw("c");
  expect(seen.props!.redrawing).toBe(false);
  await act(async () => m.root.unmount());
});

test("an Undo done is waited for as any write is: presses wait until the next load is drawn", async () => {
  const after = new TextEncoder().encode("PK the reply, accepted");
  const left = await versionOfBytes(after);
  const m = mount(
    (command) =>
      "undo_word_edit" in command
        ? ({ version_restored: { checkpoint: "cp3" } } as CommandOutcome)
        : ({ revisions_decided: { before: "cp1", checkpoint: "cp2", left } } as CommandOutcome),
    null,
  );
  await m.render();
  await m.draw();
  m.relist(left);
  await act(async () => void (await seen.props!.review!.accept([CHANGE], "a")));
  m.rewrite(after);
  await m.render("b");
  await m.draw("b");
  expect(seen.props!.redrawing).toBe(false);
  await act(async () => {
    seen.props!.review!.undo();
    await new Promise((done) => setTimeout(done, 0));
  });
  // the Undo wrote the file back; until that load is drawn a press would name the bytes before it
  expect(seen.props!.redrawing).toBe(true);
  m.rewrite(BYTES);
  await m.render("c");
  await m.draw("c");
  expect(seen.props!.redrawing).toBe(false);
  await act(async () => m.root.unmount());
});

test("a press made from a drawing no longer on screen is changed, and nothing is sent", async () => {
  const m = mount(() => decided, null);
  await m.render();
  await m.draw();
  m.rewrite(new TextEncoder().encode("PK the reply, saved in Word"));
  await m.render("b");
  await m.draw("b");
  let outcomes: unknown[] = [];
  await act(async () => {
    outcomes = [
      await seen.props!.review!.accept([CHANGE], "a"),
      await seen.props!.review!.reject([CHANGE], "a"),
      await seen.props!.comments!.reply("11", "Agreed.", THREAD, "a"),
    ];
  });
  expect(outcomes).toEqual(["changed", "changed", "changed"]);
  expect(m.transport.only("dispatch")).toEqual([]);
  await act(async () => m.root.unmount());
});

test("with no composer to take words the view gets no Ask about this, so it offers Copy alone", async () => {
  const m = mount(() => decided, null);
  await m.render();
  expect(seen.props!.onAsk).toBeUndefined();
  await act(async () => m.root.unmount());
});
