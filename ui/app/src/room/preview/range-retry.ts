// A range read that meets a busy or slow folder (paper-bytes.ts's "busy", 429: its reads all taken and its queue full;
// "late", 503: it did not answer in time) tries again before anything fails: a busy queue is a wait, never a broken
// file. Apart from the views so it is tested without pdf.js.
import { PaperError } from "../../transport/paper-bytes.ts";

/** How many more times a busy read goes: the folder's queue clears as its reads finish. */
export const BUSY_TRIES = 8;
/** How many more times a slow read goes: each already waited the folder's whole bound. */
export const LATE_TRIES = 2;
/** The first wait before a read goes again, doubled each time, at most `MAX_WAIT_MS`. */
const FIRST_WAIT_MS = 100;
const MAX_WAIT_MS = 2000;

/** `read`, again after a busy or slow answer, at most the tries above, waiting `sleep` between; any other failure,
 * or the last, as it came. `stopped` ends the tries early (the document closed). */
export async function withRetries<T>(
  read: () => Promise<T>,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms)),
  stopped: () => boolean = () => false,
): Promise<T> {
  let busy = 0;
  let late = 0;
  for (;;) {
    try {
      return await read();
    } catch (error) {
      const failure = error instanceof PaperError ? error.failure : null;
      const again =
        (failure === "busy" && busy++ < BUSY_TRIES) || (failure === "late" && late++ < LATE_TRIES);
      if (!again || stopped()) throw error;
      await sleep(Math.min(MAX_WAIT_MS, FIRST_WAIT_MS * 2 ** (busy + late - 1)));
    }
  }
}
