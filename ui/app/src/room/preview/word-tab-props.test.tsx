// @vitest-environment happy-dom
// What the Word tab (word-tab.tsx) hands the Word view (word/word-props.ts), the view stood in for: an answer's marks,
// the one in hand and the way back; the kept place; the comment threads' writes to the host (write_comment by the
// thread's first w:id), refused writes rejected for the view to say; and a refused decision as its sentence with
// Try again.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { MATTER } from "../../testing/stream-script.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { PaperReader } from "../../transport/paper-bytes.ts";
import type { CommandOutcome } from "../../transport/protocol.ts";
import type { DocViewProps, OpenAt } from "./view.ts";
import type { WordViewProps } from "./word/word-props.ts";

const seen: { props: WordViewProps | null } = { props: null };
vi.mock("./word/word-chunk.ts", () => ({
  WordView: (props: WordViewProps) => {
    seen.props = props;
    return null;
  },
}));
const { default: WordTab } = await import("./word-tab.tsx");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  seen.props = null;
  document.body.replaceChildren();
});

const never = () => new Promise<never>(() => {});
const READER: PaperReader = { head: never, range: never, whole: never };

function mount(answer: (command: Record<string, unknown>) => CommandOutcome, at: OpenAt | null) {
  const transport = new FakeTransport({
    query: () => ({
      revisions: { path: "Reply.docx", version: "v1", revisions: [], truncated: false, total: 1 },
    }),
    dispatch: (command) => answer(command.command as Record<string, unknown>),
  });
  const props: DocViewProps = {
    reader: READER,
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
  return { transport, root, render: () => act(async () => root.render(<WordTab {...props} />)) };
}

test("an answer's marks, the one in hand and the way back, and the kept place reach the view", async () => {
  const onMark = vi.fn();
  const m = mount(() => ({ comment_written: { before: "cp1" } }) as unknown as CommandOutcome, {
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
  // the marks bring their own place: the words are not asked for twice
  expect(p.openAt).toBeNull();
  p.onMark?.(1);
  expect(onMark).toHaveBeenCalledWith(1);
  expect(p.kept).toEqual({ view: "final", zoom: 1.25, top: 480 });
  await act(async () => m.root.unmount());
});

test("a thread's reply goes to the host by its first w:id; a refused one rejects for the view to say", async () => {
  let refuse = false;
  const m = mount((command) => {
    if (refuse) throw { code: "command.invalid", message: "no such comment", retryable: false };
    if ("write_comment" in command) return { comment_written: { before: "cp1" } } as CommandOutcome;
    throw { code: "word.revisions_stale", message: "stale", retryable: false };
  }, null);
  await m.render();
  await act(async () => {});
  await act(async () => seen.props!.comments!.reply("11", "Agreed."));
  const sent = m.transport.only("dispatch").map((c) => c.command.command.write_comment);
  expect(sent).toEqual([
    {
      matter: MATTER,
      path: "Reply.docx",
      version: "v1",
      comment: 11,
      act: { reply: { text: "Agreed." } },
    },
  ]);
  refuse = true;
  await act(async () => {
    await expect(seen.props!.comments!.resolve("11")).rejects.toMatchObject({
      code: "command.invalid",
    });
  });
  // a refused decision: the bar says the host's sentence
  refuse = false;
  await act(async () => seen.props!.review!.acceptAll());
  await act(async () => {});
  expect(seen.props!.review!.refused?.sentence).toMatch(/\S/u);
  await act(async () => m.root.unmount());
});
