// The composer's bring-in model (bring-in.ts) for its field, and the window's drag and drop events, which the desktop
// sends the page from Rust as `clauseo-drag` (`detail.over`) and `clauseo-drop` (`detail.paths`)
// (crates/desktop/src/bring_in.rs). A detail of any other shape is passed over. One model per composer; with no
// transport (a composer mounted alone), none.
import { useEffect, useState, type RefObject } from "react";
import type { ComposerHandle } from "@clauseo/components/clauseo/composer-handle.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import type { MatterId } from "../../transport/protocol.ts";
import { papersAt } from "../thread/paper-mentions.ts";
import { BringIn } from "./bring-in.ts";

/** The drop event's paths, when its detail holds a list of strings. */
function pathsOf(event: Event): string[] | null {
  const detail: unknown = (event as CustomEvent<unknown>).detail;
  if (typeof detail !== "object" || detail === null || !("paths" in detail)) return null;
  const paths: unknown = detail.paths;
  return Array.isArray(paths) && paths.every((p) => typeof p === "string") ? paths : null;
}

/** The drag event's flag, when its detail holds one. */
function overOf(event: Event): boolean | null {
  const detail: unknown = (event as CustomEvent<unknown>).detail;
  if (typeof detail !== "object" || detail === null || !("over" in detail)) return null;
  return typeof detail.over === "boolean" ? detail.over : null;
}

export function useBringIn(
  transport: HostTransport | null,
  matter: MatterId | null,
  field: RefObject<ComposerHandle | null>,
  initial: string,
): BringIn | null {
  // the draft the field started with, read once, as the field reads it
  const [first] = useState(initial);
  const [model] = useState(() =>
    transport === null
      ? null
      : new BringIn(
          transport,
          {
            typed: () => field.current?.draft().typed ?? "",
            setTyped: (typed) => {
              const now = field.current?.draft();
              field.current?.setText({ typed, pastes: now?.pastes ?? [] });
            },
            append: (text) => field.current?.append(text),
            mention: (items) => field.current?.mention(items),
          },
          (matter, paths) => papersAt(transport, matter, paths),
        ),
  );
  useEffect(() => model?.setMatter(matter), [model, matter]);
  useEffect(() => {
    if (model === null) return;
    model.typed(first);
    const drag = (event: Event) => {
      const over = overOf(event);
      if (over !== null) model.dragging(over);
    };
    const drop = (event: Event) => {
      const paths = pathsOf(event);
      if (paths !== null) void model.dropped(paths);
    };
    window.addEventListener("clauseo-drag", drag);
    window.addEventListener("clauseo-drop", drop);
    return () => {
      window.removeEventListener("clauseo-drag", drag);
      window.removeEventListener("clauseo-drop", drop);
    };
  }, [model, first]);
  return model;
}
