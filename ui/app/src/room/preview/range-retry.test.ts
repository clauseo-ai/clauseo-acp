// A busy or slow range read goes again before it fails (range-retry.ts); anything else fails at once.
import { expect, test } from "vitest";
import { PaperError } from "../../transport/paper-bytes.ts";
import { BUSY_TRIES, LATE_TRIES, withRetries } from "./range-retry.ts";

const asleep = async () => {};

test("a busy folder's read goes again until it is served", async () => {
  let calls = 0;
  const read = async () => {
    if (++calls < 4) throw new PaperError("busy");
    return "bytes";
  };
  await expect(withRetries(read, asleep)).resolves.toBe("bytes");
  expect(calls).toBe(4);
});

test("busy past its tries, or slow past its tries, fails as it came; another failure at once", async () => {
  let calls = 0;
  await expect(
    withRetries(async () => {
      calls++;
      throw new PaperError("busy");
    }, asleep),
  ).rejects.toMatchObject({ failure: "busy" });
  expect(calls).toBe(BUSY_TRIES + 1);
  calls = 0;
  await expect(
    withRetries(async () => {
      calls++;
      throw new PaperError("late");
    }, asleep),
  ).rejects.toMatchObject({ failure: "late" });
  expect(calls).toBe(LATE_TRIES + 1);
  calls = 0;
  await expect(
    withRetries(async () => {
      calls++;
      throw new PaperError("changed");
    }, asleep),
  ).rejects.toMatchObject({ failure: "changed" });
  expect(calls).toBe(1);
});

test("a closed document stops trying", async () => {
  let calls = 0;
  await expect(
    withRetries(
      async () => {
        calls++;
        throw new PaperError("busy");
      },
      asleep,
      () => calls >= 2,
    ),
  ).rejects.toMatchObject({ failure: "busy" });
  expect(calls).toBe(2);
});
