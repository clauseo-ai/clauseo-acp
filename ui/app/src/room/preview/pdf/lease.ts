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

  /** The thing, started if it isn't, held until the matching release. A start that throws holds nothing: the throw
   * goes to the caller, who then has nothing to release. */
  hold(): T {
    this.#thing ??= this.#start();
    this.#held += 1;
    clearTimeout(this.#timer);
    this.#timer = undefined;
    return this.#thing;
  }

  /** `thing` failed: it is ended now and never handed out again; the next hold starts another. Its holders still
   * release it as they finish, which ends nothing more. */
  forget(thing: T): void {
    if (this.#thing !== thing) return;
    this.#thing = undefined;
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#end(thing);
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
