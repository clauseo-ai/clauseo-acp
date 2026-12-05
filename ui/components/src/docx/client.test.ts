// Reading off the window's thread: no worker is no read, and a reader that never answers is ended.
import { afterEach, expect, test, vi } from "vitest";
import { READ_FOR, readWith } from "./client.ts";
import { DocxError } from "./docx.ts";

afterEach(() => {
  vi.useRealTimers();
});

test("where no worker can start the read fails as one that couldn't load: it never reads on the window's thread", async () => {
  const read = readWith(
    () => {
      throw new Error("workers are off");
    },
    new ArrayBuffer(8),
    new AbortController().signal,
  );
  await expect(read).rejects.toThrow("no worker could start");
  await expect(read).rejects.not.toBeInstanceOf(DocxError);
});

test("a reader still busy after its time is ended, and the file called too large to show", async () => {
  vi.useFakeTimers();
  let ended = 0;
  const fake = { terminate: () => void ended++, postMessage: () => {} } as unknown as Worker;
  const read = readWith(() => fake, new ArrayBuffer(8), new AbortController().signal);
  vi.advanceTimersByTime(READ_FOR + 1);
  await expect(read).rejects.toMatchObject({ why: "too_large" });
  expect(ended).toBe(1);
});
