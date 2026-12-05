// The answers' host (open.ts) with the room's preview press (preview/room-docs.ts): a paper with a preview opens as a
// tab at the place its link points to, and nothing goes to open_file; a paper with none opens with its program as
// before; a press that answers false (no preview for that paper) falls back to open_file.
import { expect, test } from "vitest";
import { FakeTransport } from "../transport/fake-transport.ts";
import type { Papers } from "./host-next.ts";
import { AnswerHost, type PreviewPress } from "./open.ts";

const PDF = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a51";
const DOCX = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a52";
const papers = {
  papers: [
    { file: PDF, path: "evidence/Lease deed.pdf", size: 10, modified: 0 },
    { file: DOCX, path: "Notice.docx", size: 10, modified: 0 },
  ],
  skipped: [],
  unread: [],
  truncated: false,
  place: "local",
} as unknown as Papers;
const flush = () => new Promise((done) => setTimeout(done, 0));

function hostWith(press: PreviewPress) {
  const t = new FakeTransport();
  const host = new AnswerHost(t, "m-1", null, null, press);
  host.show({ matter: "m-1", papers });
  return { t, host };
}

test("a PDF's link opens its preview at the page and words, and opens nothing outside", async () => {
  const pressed: unknown[] = [];
  const { t, host } = hostWith((file, path, at) => {
    pressed.push({ file, path, at });
    return path.endsWith(".pdf");
  });
  host.openPath("evidence/Lease deed.pdf", { page: 6, words: "two months" });
  host.openReference("paper", PDF);
  await flush();
  expect(pressed).toEqual([
    { file: PDF, path: "evidence/Lease deed.pdf", at: { page: 6, words: "two months" } },
    { file: PDF, path: "evidence/Lease deed.pdf", at: undefined },
  ]);
  expect(t.only("open_file")).toEqual([]);
});

test("a paper the press does not preview opens with its program, as before", async () => {
  const { t, host } = hostWith((_file, path) => path.endsWith(".pdf"));
  host.openPath("Notice.docx");
  await flush();
  expect(t.only("open_file").map((c) => c.file)).toEqual([DOCX]);
});
