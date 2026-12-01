// The training tick (training-off.ts) where storage reads but refuses a write (full, or a private window): the tick
// holds for this run, never read back as storage's older record.
import { afterEach, expect, test, vi } from "vitest";
import { keepTrainingOff, readTrainingOff } from "./training-off.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("a tick whose write storage refuses stays ticked this run, though storage still reads", () => {
  vi.stubGlobal("localStorage", {
    getItem: () => JSON.stringify({ claude: false, chatgpt: false }),
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  });
  keepTrainingOff("claude", true);
  expect(readTrainingOff()).toEqual({ claude: true, chatgpt: false });
  keepTrainingOff("chatgpt", true);
  expect(readTrainingOff()).toEqual({ claude: true, chatgpt: true });
});
