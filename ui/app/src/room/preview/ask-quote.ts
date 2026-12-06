// A preview's Ask about this, to the open conversation's composer (decision record 0068): the words chosen go in as a
// quote's chip (quote-text.ts) after what the field holds, the field takes the focus, and nothing is sent. One way per
// window (by transport), as Home's tasks reach the composer (thread/task-fill.ts): the documents' pane stands beside
// the work, not in it. With no composer to take it (no conversation open, or an archived one), the view offers Copy
// alone (useCanQuote).
import { useEffect, useSyncExternalStore, type RefObject } from "react";
import type { ComposerHandle } from "@clauseo/components/clauseo/composer.tsx";
import { quoteText, type QuoteText } from "@clauseo/components/clauseo/quote-text.ts";
import type { HostTransport } from "../../transport/host-transport.ts";

type Sink = (text: string) => void;

const sinks = new WeakMap<HostTransport, Set<Sink>>();
/** Who hears a window's composers come and go. */
const watchers = new WeakMap<HostTransport, Set<() => void>>();

const told = (transport: HostTransport) => {
  for (const watcher of watchers.get(transport) ?? []) watcher();
};

/** Whether the window has a composer to take a quote now, kept as composers mount and unmount. */
export function useCanQuote(transport: HostTransport): boolean {
  return useSyncExternalStore(
    (listener) => {
      let set = watchers.get(transport);
      if (set === undefined) {
        set = new Set();
        watchers.set(transport, set);
      }
      set.add(listener);
      return () => set.delete(listener);
    },
    () => (sinks.get(transport)?.size ?? 0) > 0,
    // drawn on the server (the app's own test renders it so): no composer there
    () => false,
  );
}

/** Puts `quote` in the window's open composer; false when none takes it or it can't be quoted. */
export function askQuote(transport: HostTransport, quote: QuoteText): boolean {
  const put = quoteFor(transport, quote);
  put?.();
  return put !== null;
}

/** The way to put `quote` in the window's open composer, or null when none takes it or it can't be quoted: asked
 * before anything moves, so a quote that can't go leaves the reader where they are with the words still chosen. */
export function quoteFor(transport: HostTransport, quote: QuoteText): (() => void) | null {
  const text = quoteText(quote);
  const open = sinks.get(transport);
  if (text === null || open === undefined || open.size === 0) return null;
  return () => {
    for (const sink of open) sink(text);
  };
}

/** The work's composer takes each quote a preview asks about. */
export function useQuoteSink(
  transport: HostTransport,
  field: RefObject<ComposerHandle | null>,
  takes = true,
) {
  useEffect(() => {
    if (!takes) return;
    let open = sinks.get(transport);
    if (open === undefined) {
      open = new Set();
      sinks.set(transport, open);
    }
    const sink: Sink = (text) => {
      field.current?.append({ typed: "", pastes: [text] });
      field.current?.focus();
    };
    open.add(sink);
    told(transport);
    return () => {
      open.delete(sink);
      told(transport);
    };
  }, [transport, field, takes]);
}
