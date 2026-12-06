// pdf.js's real parser for the PDF view's tests (room/preview/pdf/): the parser's module run in the test's own thread
// at one end of a MessageChannel, whose other end stands in for the Worker the engine (engine.ts) starts. Call
// `parserInThread()` before importing the engine; it returns what to call when the file's tests are done.
import { vi } from "vitest";

type Parser = { initializeFromPort(port: MessagePort): void };

export async function parserInThread(): Promise<() => void> {
  // pdf.js 6 reads a file's fingerprint with Uint8Array's toHex, which WebKit and WebView2 have and Node 24 lacks
  const proto = Uint8Array.prototype as Uint8Array & { toHex?: () => string };
  if (proto.toHex === undefined) {
    Object.defineProperty(proto, "toHex", {
      configurable: true,
      value(this: Uint8Array) {
        return Array.from(this, (b) => b.toString(16).padStart(2, "0")).join("");
      },
    });
  }
  // and its viewer's event bus keeps listeners with Map's getOrInsertComputed, which Node 24 lacks too
  const maps = Map.prototype as Map<unknown, unknown> & { getOrInsertComputed?: unknown };
  if (maps.getOrInsertComputed === undefined) {
    Object.defineProperty(maps, "getOrInsertComputed", {
      configurable: true,
      value<K, V>(this: Map<K, V>, key: K, make: (key: K) => V): V {
        if (!this.has(key)) this.set(key, make(key));
        return this.get(key) as V;
      },
    });
  }
  // the parser's own module; it has no types of its own, and leaves its handler on globalThis
  const parserModule = "pdfjs-dist/build/pdf.worker.mjs";
  await import(/* @vite-ignore */ parserModule);
  const parser = (globalThis as unknown as { pdfjsWorker: { WorkerMessageHandler: Parser } })
    .pdfjsWorker.WorkerMessageHandler;
  const channels: MessageChannel[] = [];
  // the worker: the page's end of a channel whose other end the parser holds
  class ThreadWorker {
    readonly #port: MessagePort;
    constructor() {
      const channel = new MessageChannel();
      channels.push(channel);
      parser.initializeFromPort(channel.port2);
      channel.port1.start();
      channel.port2.start();
      this.#port = channel.port1;
    }
    postMessage(message: unknown, transfer: Transferable[] = []) {
      this.#port.postMessage(message, transfer);
    }
    addEventListener(type: string, listener: EventListener, options?: AddEventListenerOptions) {
      this.#port.addEventListener(type, listener, options);
    }
    removeEventListener(type: string, listener: EventListener) {
      this.#port.removeEventListener(type, listener);
    }
    terminate() {
      this.#port.close();
    }
  }
  // a page to start the worker from (trusted-types.ts compares the worker's URL with it), where the test has none
  if (globalThis.location === undefined) vi.stubGlobal("location", new URL("http://localhost/"));
  vi.stubGlobal("Worker", ThreadWorker);
  return () => {
    for (const { port1, port2 } of channels) {
      port1.close();
      port2.close();
    }
    vi.unstubAllGlobals();
  };
}
