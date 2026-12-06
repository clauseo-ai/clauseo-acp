// pdf.js's real parser for the PDF view's tests (room/preview/pdf/): the app's parser module run in the test's own
// thread at one end of a MessageChannel, whose other end stands in for the Worker the engine (engine.ts) starts. Call
// `parserInThread()` before importing the engine; it returns what to call when the file's tests are done.
import { vi } from "vitest";

type Parser = { initializeFromPort(port: MessagePort): void };

export async function parserInThread(): Promise<() => void> {
  // the parser's own module, as the app's worker runs it (with the built-ins it needs that this engine may lack); it
  // leaves its handler on globalThis
  await import("@clauseo/components/lib/pdf-parser-worker.ts");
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
