// The line over the composer's field for bringing a file or folder from elsewhere on the computer into the open matter
// (bring-in.ts): the offer for a path in the field, with its button; the hint for a place named with no path; the drop
// zone while files are dragged over the window; Checking… and Bringing it in…; then what came in, what a folder left
// out and what couldn't come in, what came in before a copy failed part way, or the host's refusal, each with a close;
// a copy held while the matter is busy, with Try again once it is free; a drop made while the picker was open. A polite
// live region, so each change is
// read once. Nothing here copies: the button asks the host, and the desktop's own confirm asks the lawyer.
import { useSyncExternalStore } from "react";
import { Button } from "@clauseo/components/ui/button.tsx";
import { IconAddPapers, IconCross } from "@clauseo/components/icons/icons.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { errorWords } from "@clauseo/components/lib/words-errors.ts";
import { bi } from "@clauseo/components/lib/words-bring-in.ts";
import type { BringInLineModel } from "./bring-in.ts";
import { doneLine, leftOutLines, partialLine, refusedLine } from "./bring-in-words.ts";

export function BringInLine({ model }: { model: BringInLineModel }) {
  const view = useSyncExternalStore(model.subscribe, model.view, model.view);
  const { lang } = useDisplay();
  if (view.kind === "idle") return <div className="bring-line" role="status" aria-live="polite" />;
  const close = (
    <Button
      kind="quiet"
      size="small"
      shape="icon"
      aria-label={bi(lang, "Dismiss")}
      onClick={model.dismiss}
      data-testid="bring-in-dismiss"
    >
      <IconCross size={14} />
    </Button>
  );
  const lines = (texts: readonly string[], withClose = true) => (
    <>
      <div className="bring-line-texts">
        {texts.map((text) => (
          <p key={text} className="bring-line-text">
            <Say>{text}</Say>
          </p>
        ))}
      </div>
      {withClose && close}
    </>
  );
  let body;
  switch (view.kind) {
    case "offer":
      body = (
        <>
          {lines(
            [
              view.name === null
                ? bi(
                    lang,
                    "This path is outside this matter. Bring in a copy so Clauseo can read it.",
                  )
                : bi(
                    lang,
                    "“{name}” is outside this matter. Bring in a copy so Clauseo can read it.",
                    {
                      name: view.name,
                    },
                  ),
            ],
            false,
          )}
          <Button
            kind="tone"
            size="small"
            onClick={() => void model.bringTyped()}
            data-testid="bring-in-offer"
          >
            <IconAddPapers size={14} />
            <span className="deva-nudge">{bi(lang, "Bring in a copy")}</span>
          </Button>
        </>
      );
      break;
    case "hint":
      body = lines(
        [
          bi(
            lang,
            "To use a file or folder from your computer, drag it here or paste its full path.",
          ),
        ],
        false,
      );
      break;
    case "drag":
      body = lines([bi(lang, "Drop to bring a copy into this matter.")], false);
      break;
    case "no_matter":
      body = lines([bi(lang, "Open a matter first, then drop files on it.")]);
      break;
    case "too_many":
      body = lines([
        view.via === "attach"
          ? bi(lang, "Attach up to 20 files at a time.")
          : bi(lang, "Drop up to 20 at a time."),
      ]);
      break;
    case "checking":
      body = lines([bi(lang, "Checking…")], false);
      break;
    case "bringing":
      body = lines([bi(lang, "Bringing it in…")], false);
      break;
    case "done":
      body = lines([
        doneLine(lang, view.names),
        ...leftOutLines(lang, view.leftOut),
        ...view.refused.map((r) => refusedLine(lang, r)),
      ]);
      break;
    case "partial":
      body = lines([
        partialLine(lang, view.placed, view.of),
        ...view.refused.map((r) => refusedLine(lang, r)),
      ]);
      break;
    case "refused":
      body = lines(view.refused.map((r) => refusedLine(lang, r)));
      break;
    case "failed":
      body = lines([errorWords(lang, view.code)]);
      break;
    case "held":
      body = (
        <>
          {lines(
            [bi(lang, "Clauseo is working in this matter. Bring these in once it's done.")],
            false,
          )}
          <Button
            kind="tone"
            size="small"
            disabled={!view.free}
            onClick={() => void model.retry()}
            data-testid="bring-in-retry"
          >
            <span className="deva-nudge">{bi(lang, "Try again")}</span>
          </Button>
          {close}
        </>
      );
      break;
    case "picker_open":
      body = lines([bi(lang, "Close the file picker first, then drop your files again.")]);
      break;
  }
  return (
    <div
      className="bring-line"
      role="status"
      aria-live="polite"
      data-kind={view.kind}
      data-testid="bring-in"
    >
      {body}
    </div>
  );
}
