// Home's first tasks (run 3: first start's fourth step, the prototype's cards): while the matter Home starts in has
// no conversation yet, three tasks stand under the composer, each its kind and its words; a press puts the words in
// the composer (task-fill.ts), never sends them. The sample matter's are its own (the testing kit's, which work on
// its papers, the sample made here: sample.ts marks it by id); a matter of the lawyer's own gets work on its papers;
// the scratch matter, questions with none.
import type { RoomKey } from "@clauseo/components/lib/words-room.ts";
import type { MatterSummary } from "../../transport/protocol.ts";
import { isSample } from "../first-run/sample.ts";

/** One first task: its kind, over it, and its words, which go into the composer. */
export type FirstTask = { kind: RoomKey; task: RoomKey };

const SAMPLE: readonly FirstTask[] = [
  {
    kind: "Draft",
    task: "Prepare the consumer complaint against the insurer: a chronology, the case law on pre-existing disease, the claim amount from the bills, and an annexure index.",
  },
  {
    kind: "Analyse",
    task: "Build a dated chronology from every document, and flag each place two documents disagree.",
  },
  {
    kind: "Review",
    task: "Redline the junior's draft legal notice with tracked changes, and explain each change in a comment.",
  },
];

const FOLDER: readonly FirstTask[] = [
  {
    kind: "Analyse",
    task: "Summarise these documents in a page, with the key dates and who is who.",
  },
  {
    kind: "Analyse",
    task: "Build a dated chronology from every document, and flag each place two documents disagree.",
  },
  {
    kind: "Review",
    task: "List the open issues in this matter, and what each document says about them.",
  },
];

const SCRATCH: readonly FirstTask[] = [
  {
    kind: "Explain",
    task: "Explain the limitation period for a breach of contract claim, with the law behind it.",
  },
  { kind: "Draft", task: "Draft a short legal notice demanding payment of an unpaid invoice." },
  { kind: "Research", task: "Find the leading cases on when a contract term is unfair." },
];

/** The first tasks for `matter`. */
export function firstTasks(matter: Pick<MatterSummary, "kind" | "matter">): readonly FirstTask[] {
  if (matter.kind === "scratch") return SCRATCH;
  return isSample(matter.matter) ? SAMPLE : FOLDER;
}
