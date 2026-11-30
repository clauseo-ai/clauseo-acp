// "Try the sample matter" (run 3): the host makes a new folder in the place new matters go and writes the sample's
// papers into it (MatterSource::Sample), so the lawyer works on a matter of their own. Its name is the sample's; a
// folder of that name already there (an earlier sample's, its matter removed from the list) takes the next number:
// "Raghavan v. Navkiran Health (sample 2)". The host refuses a folder that exists with command.invalid, and one a
// matter removed from the list still names with matter.folder_is_matter, so on either the next number is tried, up to
// TRIES names; any other refusal is the lawyer's to read at once (first-screen.tsx's sampleRefusal).
import type { MatterId } from "../../transport/protocol.ts";
import { toHostError } from "../../transport/host-transport.ts";
import type { Matters } from "../matters.ts";

/** The sample matter's name, as filed: English in every language, as a matter's name is. */
export const SAMPLE_NAME = "Raghavan v. Navkiran Health (sample)";

/** The host's refusals of a sample name whose folder is taken. */
const TAKEN = new Set(["command.invalid", "matter.folder_is_matter"]);

/** How many names a sample tries before it gives up. */
const TRIES = 4;

/** The sample's name with its number: the first is plain. */
export const sampleName = (n: number): string =>
  n <= 1 ? SAMPLE_NAME : SAMPLE_NAME.replace("(sample)", `(sample ${n})`);

/** The page storage's key for the sample matters made here, by id. */
export const SAMPLE_MARKS_KEY = "clauseo.sample-matters";

/** The sample matters made on this computer: Home offers them the sample's own first tasks, by id, never by name, so
 * a matter of the lawyer's that happens to share the name gets its own folder's tasks. */
function sampleIds(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SAMPLE_MARKS_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Whether `matter` is a sample made here. */
export const isSample = (matter: MatterId): boolean => sampleIds().includes(matter);

function markSample(matter: MatterId): void {
  try {
    localStorage.setItem(SAMPLE_MARKS_KEY, JSON.stringify([...sampleIds(), matter]));
  } catch {
    // a private window: the sample gets a folder's first tasks
  }
}

/** Makes the sample a matter and opens it; rejects with the host's refusal. */
export async function makeSample(matters: Matters): Promise<MatterId> {
  for (let n = 1; ; n += 1) {
    try {
      const made = await matters.create(sampleName(n), "sample");
      markSample(made);
      return made;
    } catch (thrown) {
      // a folder of that name already there, or one a removed matter still names: the next number, a few times
      const { code } = toHostError(thrown);
      if (!TAKEN.has(code) || n >= TRIES) throw thrown;
    }
  }
}
