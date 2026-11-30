// An interactive view over the whole window (Expand): a modal dialog, so the room behind it can't be reached, with
// Close and the view's title on a bar that stays as the page scrolls, and the view as wide as the window allows. Esc
// closes it, from the room's side or from inside the frame (the frame says the key, bridge.ts), and the focus goes back
// to Expand.
import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Heading } from "@clauseo/components/clauseo/heading.tsx";
import { IconCross } from "@clauseo/components/icons/icons.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { vw } from "@clauseo/components/lib/words-views.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import type { InteractiveViewEntry } from "./entry.ts";
import { SealedView } from "./sealed-view.tsx";

export function ViewFull({ entry, onClose }: { entry: InteractiveViewEntry; onClose: () => void }) {
  const { lang } = useDisplay();
  const headId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (d === null) return;
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else d.setAttribute("open", "");
    close.current?.focus();
    return () => {
      if (d.open && typeof d.close === "function") d.close();
    };
  }, []);
  const onKey = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    onClose();
  };
  return createPortal(
    <dialog
      ref={dialog}
      className="vw-full"
      aria-labelledby={headId}
      data-testid="view-full"
      onKeyDown={onKey}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="vw-full-bar">
        <Button
          ref={close}
          kind="quiet"
          size="small"
          className="pr-s3 pl-s2"
          data-testid="view-full-close"
          onClick={onClose}
        >
          <IconCross size={16} />
          {vw(lang, "Close")}
        </Button>
        <Heading level={2} className="wall-title" id={headId}>
          <bdi>{entry.title}</bdi>
        </Heading>
        {entry.version > 1 && (
          <span className="vw-sub">{vw(lang, "Version {n}", { n: entry.version })}</span>
        )}
      </div>
      <div className="vw-full-body">
        <SealedView entry={entry} place="full" onEscape={onClose} />
      </div>
    </dialog>,
    document.body,
  );
}
