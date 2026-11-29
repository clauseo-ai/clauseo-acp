// Whether the lawyer put first start's suggested tools away (first-tools.tsx's Not now or Done), so the step never comes
// back on a later start. Kept in localStorage under `clauseo.first-tools-put-away`, read through the same guard as
// documents-answered.ts; with storage off it holds for this run only. UiSettings has no field for it. The copy review
// hands each scene's transport a record of its own (providePutAway), so one scene's Not now leaves the others' steps.
import type { HostTransport } from "../../transport/host-transport.ts";

const KEY = "clauseo.first-tools-put-away";

/** Where the record is kept: read it, and put the step away. */
export type PutAway = { away(): boolean; putAway(): void };

/** This run's own record, where storage is off. */
let run = false;

/** localStorage, or null where reaching it throws (storage turned off). */
function pageStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** The page's record: localStorage, and this run's where storage is off. */
const PAGE: PutAway = {
  away: () => {
    const storage = pageStorage();
    if (storage === null) return run;
    try {
      return storage.getItem(KEY) === "1" || run;
    } catch {
      return run;
    }
  },
  putAway: () => {
    run = true;
    try {
      pageStorage()?.setItem(KEY, "1");
    } catch {
      // storage full or off: this run's record holds it
    }
  },
};

const provided = new WeakMap<HostTransport, PutAway>();

/** Hands a transport a record of its own: the copy review's scenes. */
export function providePutAway(transport: HostTransport, record: PutAway): void {
  provided.set(transport, record);
}

/** A record in memory, for one scene. */
export function memoryPutAway(): PutAway {
  let away = false;
  return { away: () => away, putAway: () => void (away = true) };
}

/** The record a transport's window reads: one handed over, else the page's. */
export const putAwayOf = (transport: HostTransport): PutAway => provided.get(transport) ?? PAGE;

/** A test's: forgets this run's record (the storage is the test's to clear). */
export function forgetToolsPutAway(): void {
  run = false;
}
