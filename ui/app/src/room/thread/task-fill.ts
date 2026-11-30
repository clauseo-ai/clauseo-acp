// A task Home's cards put into the composer (run 3: first start's first task, home.tsx): Home stands beside the work,
// not in it, so a card's words go through this, one per window (by transport), and the work's composer takes them
// as typed words, replacing what it held, focus in the field, as one step undo takes back (ComposerHandle.setText).
// Nothing is sent: the lawyer reads the task, edits it or not, and presses Ask.
import { useEffect, type RefObject } from "react";
import type { ComposerHandle } from "@clauseo/components/clauseo/composer.tsx";
import type { HostTransport } from "../../transport/host-transport.ts";

type Listener = (text: string) => void;

/** One window's way from Home's cards to its composer. */
export type TaskFill = {
  /** Puts `text` in the composer. */
  fill: (text: string) => void;
  /** Hears each fill; answers the unsubscribe. */
  subscribe: (listener: Listener) => () => void;
};

const fills = new WeakMap<HostTransport, TaskFill>();

/** The window's task fill, made the first time it is asked for. */
export function taskFillOf(transport: HostTransport): TaskFill {
  const known = fills.get(transport);
  if (known !== undefined) return known;
  const listeners = new Set<Listener>();
  const made: TaskFill = {
    fill: (text) => {
      for (const listener of listeners) listener(text);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  fills.set(transport, made);
  return made;
}

/** The work's composer takes each task Home fills. */
export function useTaskFill(transport: HostTransport, field: RefObject<ComposerHandle | null>) {
  useEffect(
    () => taskFillOf(transport).subscribe((text) => field.current?.setText(text)),
    [transport, field],
  );
}
