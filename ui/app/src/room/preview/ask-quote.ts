// A preview's Ask about this, to the open conversation's composer (decision record 0068): the words chosen go in as a
// quote's chip (quote-text.ts) after what the field holds, the field takes the focus, and nothing is sent. One way per
// window (by transport), as Home's tasks reach the composer (thread/task-fill.ts): the documents' pane stands beside
// the work, not in it. With no conversation open, nothing takes the quote and the view offers Copy alone.
import { useEffect, type RefObject } from "react";
import type { ComposerHandle } from "@clauseo/components/clauseo/composer.tsx";
import { quoteText, type QuoteText } from "@clauseo/components/clauseo/quote-text.ts";
import type { HostTransport } from "../../transport/host-transport.ts";

type Sink = (text: string) => void;

const sinks = new WeakMap<HostTransport, Set<Sink>>();

/** Puts `quote` in the window's open composer; false when none takes it or it can't be quoted. */
export function askQuote(transport: HostTransport, quote: QuoteText): boolean {
  const text = quoteText(quote);
  const open = sinks.get(transport);
  if (text === null || open === undefined || open.size === 0) return false;
  for (const sink of open) sink(text);
  return true;
}

/** The work's composer takes each quote a preview asks about. */
export function useQuoteSink(transport: HostTransport, field: RefObject<ComposerHandle | null>) {
  useEffect(() => {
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
    return () => {
      open.delete(sink);
    };
  }, [transport, field]);
}
