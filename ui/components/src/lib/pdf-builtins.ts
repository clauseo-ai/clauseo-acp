// The built-ins pdf.js 6.5's legacy build uses unguarded and supplies no polyfill for, which webviews the app supports
// can lack (decision record 0068 lists them with the first WebKit and Chromium that have each): loaded before pdf.js,
// on the page (ui/app/src/room/preview/pdf/pdfjs.ts) and in the parser's worker (pdf-parser-worker.ts). Each is set
// only where the engine has none of its own. Everything else newer than those webviews that pdf.js uses, its legacy
// build polyfills itself (core-js) or tests for before use.

type WithResolvers = <T>() => {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
};

if (typeof Reflect.get(Promise, "withResolvers") !== "function") {
  const withResolvers: WithResolvers = <T>() => {
    let resolve: (value: T | PromiseLike<T>) => void = () => {};
    let reject: (reason?: unknown) => void = () => {};
    const promise = new Promise<T>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    return { promise, resolve, reject };
  };
  Object.defineProperty(Promise, "withResolvers", {
    value: withResolvers,
    configurable: true,
    writable: true,
  });
}

// the page's pdf.js only; a worker has AbortSignal too, and the parser never calls any
if (typeof AbortSignal !== "undefined" && typeof Reflect.get(AbortSignal, "any") !== "function") {
  const any = (signals: Iterable<AbortSignal>): AbortSignal => {
    const all = Array.from(signals);
    const done = new AbortController();
    const gone = all.find((s) => s.aborted);
    if (gone !== undefined) {
      done.abort(gone.reason);
      return done.signal;
    }
    for (const s of all)
      s.addEventListener("abort", () => done.abort(s.reason), { once: true, signal: done.signal });
    return done.signal;
  };
  Object.defineProperty(AbortSignal, "any", { value: any, configurable: true, writable: true });
}

// the parser's export of every font it sends the page (compileFontInfo)
if (typeof Reflect.get(ArrayBuffer.prototype, "transferToFixedLength") !== "function") {
  Object.defineProperty(ArrayBuffer.prototype, "transferToFixedLength", {
    value(this: ArrayBuffer, length: number = this.byteLength): ArrayBuffer {
      const out = new ArrayBuffer(length);
      new Uint8Array(out).set(new Uint8Array(this, 0, Math.min(length, this.byteLength)));
      return out;
    },
    configurable: true,
    writable: true,
  });
}

export {};
