// A shared worker that lives only while something uses it (engine.ts's pdf.js parser): started by the first hold,
// ended `idleMs` after the last release, so what it holds (its heap, every document's state) goes back to the system
// once no PDF is open, and closing one tab and opening another within that time starts no new worker.

export class Lease<T> {
  #held = 0;
  #thing: T | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  readonly #start: () => T;
  readonly #end: (thing: T) => void;
  readonly #idleMs: number;

  constructor(start: () => T, end: (thing: T) => void, idleMs: number) {
    this.#start = start;
    this.#end = end;
    this.#idleMs = idleMs;
  }

  /** The thing, started if it isn't, held until the matching release. */
  hold(): T {
    this.#held += 1;
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#thing ??= this.#start();
    return this.#thing;
  }

  /** One holder done with it; the last ends it after `idleMs`, unless it is held again by then. */
  release(): void {
    this.#held = Math.max(0, this.#held - 1);
    if (this.#held > 0 || this.#thing === undefined) return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      const thing = this.#thing;
      if (this.#held > 0 || thing === undefined) return;
      this.#thing = undefined;
      this.#end(thing);
    }, this.#idleMs);
  }
}
