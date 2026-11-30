// "Try the sample matter" (run 3): the host makes a new folder in the place new matters go and writes the sample's
// papers into it (MatterSource::Sample), so the lawyer works on a matter of their own. Its name is the sample's; a
// folder of that name already there (an earlier sample's, its matter removed from the list) takes the next number:
// "Raghavan v. Navkiran Health (sample 2)". The host refuses a folder that exists with command.invalid, so up to
// TRIES names are tried; any other refusal is the lawyer's to read at once.
import type { MatterId } from "../../transport/protocol.ts";
import { toHostError } from "../../transport/host-transport.ts";
import type { Matters } from "../matters.ts";

/** The sample matter's name, as filed: English in every language, as a matter's name is. */
export const SAMPLE_NAME = "Raghavan v. Navkiran Health (sample)";

/** How many names a sample tries before it gives up. */
const TRIES = 4;

/** The sample's name with its number: the first is plain. */
export const sampleName = (n: number): string =>
  n <= 1 ? SAMPLE_NAME : SAMPLE_NAME.replace("(sample)", `(sample ${n})`);

/** Whether `name` is a sample matter's, numbered or not: Home offers it the sample's own first tasks. */
export const isSample = (name: string): boolean =>
  /^Raghavan v\. Navkiran Health \(sample( \d+)?\)$/.test(name);

/** Makes the sample a matter and opens it; rejects with the host's refusal. */
export async function makeSample(matters: Matters): Promise<MatterId> {
  for (let n = 1; ; n += 1) {
    try {
      return await matters.create(sampleName(n), "sample");
    } catch (thrown) {
      // a folder of that name already there: the next number, a few times; anything else is said
      if (toHostError(thrown).code !== "command.invalid" || n >= TRIES) throw thrown;
    }
  }
}
