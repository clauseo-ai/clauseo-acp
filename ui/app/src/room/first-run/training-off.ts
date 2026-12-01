// The lawyer's own tick, "I've switched it off", for each plan's training switch (training.tsx): kept on this computer
// in localStorage under `clauseo.training-off`, read through the same guard as protection/explained.ts, so the first
// start's panel and Settings › Privacy agree, in either window (the storage event carries a tick across). With storage
// off, or once it refuses a write, the tick lasts this run. It is the lawyer's word only: Clauseo can't see the provider's setting.
import { useSyncExternalStore } from "react";
import type { Plan } from "@clauseo/components/clauseo/first-launch/gate.tsx";
import { TRAINING } from "@clauseo/components/clauseo/first-launch/training-facts.ts";
import type { HostTransport } from "../../transport/host-transport.ts";

/** Opens the plan's training setting in the browser, as "See {name}'s plans" opens its prices: a web link that opens
 * at once (open_external), its failure only logged. */
export function openTraining(transport: Pick<HostTransport, "openExternal">, plan: Plan): void {
  void transport
    .openExternal(TRAINING[plan].url)
    .catch((error: unknown) => console.warn(`open_external failed: ${JSON.stringify(error)}`));
}

const KEY = "clauseo.training-off";

export type TrainingOff = Readonly<Record<Plan, boolean>>;

const NONE: TrainingOff = { claude: false, chatgpt: false };

/** This run's own record, where storage is off or refused the last write. */
let run: TrainingOff = NONE;
/** Whether storage refused the last write: reads then take this run's record, not storage's older one. */
let refused = false;
/** The last record read, so a read that finds the same ticks gives the same object (useSyncExternalStore). */
let last: TrainingOff = NONE;
const listeners = new Set<() => void>();

/** localStorage, or null where reaching it throws (storage turned off). */
function pageStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** The ticks as kept: each plan's, false unless kept as true. */
export function readTrainingOff(): TrainingOff {
  const storage = pageStorage();
  let now = run;
  if (storage !== null && !refused)
    try {
      const kept = JSON.parse(storage.getItem(KEY) ?? "null") as Partial<TrainingOff> | null;
      now = { claude: kept?.claude === true, chatgpt: kept?.chatgpt === true };
    } catch {
      now = run;
    }
  if (now.claude !== last.claude || now.chatgpt !== last.chatgpt) last = now;
  return last;
}

/** Keeps the plan's tick, and tells every reader in this window. */
export function keepTrainingOff(plan: Plan, off: boolean): void {
  const next = { ...readTrainingOff(), [plan]: off };
  const storage = pageStorage();
  if (storage === null) run = next;
  else
    try {
      storage.setItem(KEY, JSON.stringify(next));
      refused = false;
    } catch {
      run = next;
      refused = true;
    }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // the other window's tick (the first screen's, or Settings'): the storage event comes only to the windows that
  // didn't write
  const other = (event: StorageEvent) => {
    if (event.key === KEY) listener();
  };
  globalThis.addEventListener?.("storage", other);
  return () => {
    listeners.delete(listener);
    globalThis.removeEventListener?.("storage", other);
  };
}

/** The ticks, live. */
export function useTrainingOff(): TrainingOff {
  return useSyncExternalStore(subscribe, readTrainingOff, readTrainingOff);
}
