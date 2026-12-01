// A dialog that holds a form or a long text, such as a skill (the app's skill dialogs): the plane, scrim, motion and
// focus of dialog.tsx, wider (--size-dialog-wide), with its body a column of parts between the title and the buttons.
// Escape, Cancel or a press on the scrim closes it, and focus returns where it came from. A form starts on its first
// field; a question on its safe choice, the first button.
import { Dialog as Base } from "@base-ui/react/dialog";
import { useState, type ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { focusPlane } from "../ui/dialog-start.ts";
import {
  dialogActions,
  dialogPlace,
  dialogPlane,
  dialogTitle,
  scrim,
} from "../ui/recipes-overlays.ts";

export function WideDialog({
  open,
  onClose,
  title,
  children,
  actions,
  form = false,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  /** The buttons, the one that acts last. */
  actions: ReactNode;
  /** A form: focus starts on its first field; else on the first button. */
  form?: boolean;
  testId: string;
}) {
  const [{ mount, start, field }] = useState(focusPlane);
  return (
    <Base.Root open={open} onOpenChange={(next: boolean) => !next && onClose()}>
      <Base.Portal>
        <Base.Backdrop className={scrim} />
        <Base.Popup
          ref={mount}
          data-dialog-plane=""
          data-testid={testId}
          className={cn(dialogPlace, dialogPlane, "wide-dialog")}
          initialFocus={form ? field() : start(false)}
        >
          <Base.Title className={dialogTitle}>{title}</Base.Title>
          <div className="wide-dialog-body">{children}</div>
          <div className={dialogActions} data-dialog-acts="">
            {actions}
          </div>
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}
