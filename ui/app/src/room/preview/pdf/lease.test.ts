// The parser's lease (lease.ts): one worker for every PDF open at once, started by the first, ended a while after the
// last closes, and not ended when another opens in that while.
import { afterEach, expect, test, vi } from "vitest";
import { Lease } from "./lease.ts";

afterEach(() => vi.useRealTimers());

test("one worker while any PDF is open, ended a while after the last closes, kept when another opens in time", () => {
  vi.useFakeTimers();
  const started: number[] = [];
  const ended: number[] = [];
  const lease = new Lease(
    () => {
      started.push(started.length + 1);
      return started.length;
    },
    (n) => ended.push(n),
    20_000,
  );
  expect(lease.hold()).toBe(1);
  expect(lease.hold()).toBe(1);
  lease.release();
  vi.advanceTimersByTime(30_000);
  expect(ended).toEqual([]);
  lease.release();
  vi.advanceTimersByTime(19_000);
  // another opens before the time is up: the same worker, never ended
  expect(lease.hold()).toBe(1);
  vi.advanceTimersByTime(30_000);
  expect(ended).toEqual([]);
  lease.release();
  vi.advanceTimersByTime(20_000);
  expect(ended).toEqual([1]);
  // the next opening starts a new one
  expect(lease.hold()).toBe(2);
  expect(started).toEqual([1, 2]);
});
