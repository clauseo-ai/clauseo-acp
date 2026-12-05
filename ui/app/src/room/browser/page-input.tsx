// The page the lawyer can act in (decision record 0065): its picture (page-picture.tsx), and while the lawyer holds the
// browser "You're in control" on its edge and their mouse, wheel, keys, paste and an input method's typing (Hindi and
// other Indian languages included) straight into the page. A question the page asks (alert, confirm, prompt) stands
// as a card over the picture.
//
// The keys go through a textarea over the picture that never shows: a key that types one character goes as that key
// with its text, a key that types none (Enter, Tab, Backspace, the arrows, a shortcut) as the key alone, an input
// method's text as composition then text, and a paste as text. Nothing of it is kept here.
import { useEffect, useRef, useState, type RefObject } from "react";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { bw } from "@clauseo/components/lib/words-browser.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import type {
  BrowserFeed,
  BrowserPanel,
  FrameMeta,
  PanelInput,
} from "../../transport/browser-feed.ts";
import * as input from "./input.ts";
import { PagePicture } from "./page-picture.tsx";

export function PageInput({
  feed,
  panel,
  fit,
  onStage,
  leaveTo,
}: {
  feed: BrowserFeed;
  panel: BrowserPanel;
  fit: "width" | "contain";
  onStage?: (size: { w: number; h: number }) => void;
  /** Where Command or Control with Escape, or F6, takes the focus out of the page: the way to finish. */
  leaveTo: RefObject<HTMLElement | null>;
}) {
  const { lang } = useDisplay();
  const canvas = useRef<HTMLCanvasElement>(null);
  const keys = useRef<HTMLTextAreaElement>(null);
  const meta = useRef<FrameMeta | null>(null);
  const thread = panel.thread;
  const lawyer = panel.holder === "lawyer";
  const tab = panel.tabs.find((t) => t.id === panel.watched) ?? panel.tabs[0];

  // the lawyer's input, only while they hold the browser; the moves go at most once a frame
  const send = (events: PanelInput[]) => {
    if (lawyer && events.length > 0) feed.input(thread, events);
  };
  // a press's count, as the page would see it: within 500 ms and 5 px of the one before
  const presses = useRef({ at: 0, x: 0, y: 0, count: 0 });
  useEffect(() => {
    const c = canvas.current;
    if (c === null || !lawyer) return;
    const go = (events: PanelInput[]) => feed.input(thread, events);
    const pressed = (e: PointerEvent) => {
      const last = presses.current;
      const near = Math.abs(e.clientX - last.x) < 5 && Math.abs(e.clientY - last.y) < 5;
      const count = near && e.timeStamp - last.at < 500 ? Math.min(last.count + 1, 3) : 1;
      presses.current = { at: e.timeStamp, x: e.clientX, y: e.clientY, count };
      return count;
    };
    const fields = (e: PointerEvent, detail: number) => {
      const { clientX, clientY, button, buttons, altKey, ctrlKey, metaKey, shiftKey } = e;
      return { clientX, clientY, button, buttons, altKey, ctrlKey, metaKey, shiftKey, detail };
    };
    let frame = 0;
    let moving: PointerEvent | null = null;
    const onMove = (e: PointerEvent) => {
      moving = e;
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (moving !== null && meta.current !== null)
          go([input.mouse("move", moving, c.getBoundingClientRect(), meta.current)]);
      });
    };
    const onDown = (e: PointerEvent) => {
      if (meta.current === null) return;
      e.preventDefault();
      c.setPointerCapture(e.pointerId);
      keys.current?.focus({ preventScroll: true });
      const event = fields(e, pressed(e));
      go([input.mouse("down", event, c.getBoundingClientRect(), meta.current)]);
    };
    // a cancelled press releases, so the page never keeps a button held
    const onUp = (e: PointerEvent) => {
      if (meta.current === null) return;
      const event = fields(e, presses.current.count);
      go([input.mouse("up", event, c.getBoundingClientRect(), meta.current)]);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (meta.current !== null) go([input.wheel(e, c.getBoundingClientRect(), meta.current)]);
    };
    const noMenu = (e: Event) => e.preventDefault();
    c.addEventListener("pointermove", onMove);
    c.addEventListener("pointerdown", onDown);
    c.addEventListener("pointerup", onUp);
    c.addEventListener("pointercancel", onUp);
    c.addEventListener("wheel", onWheel, { passive: false });
    c.addEventListener("contextmenu", noMenu);
    return () => {
      cancelAnimationFrame(frame);
      c.removeEventListener("pointermove", onMove);
      c.removeEventListener("pointerdown", onDown);
      c.removeEventListener("pointerup", onUp);
      c.removeEventListener("pointercancel", onUp);
      c.removeEventListener("wheel", onWheel);
      c.removeEventListener("contextmenu", noMenu);
    };
  }, [feed, thread, lawyer]);

  // an input method's commit as WebKit sends it: the commit, then the text again as input
  const committed = useRef<string | null>(null);

  return (
    <PagePicture
      feed={feed}
      thread={thread}
      fit={fit}
      canvas={canvas}
      meta={meta}
      {...(onStage === undefined ? {} : { onStage })}
      {...(lawyer ? { className: "bp-yours" } : {})}
    >
      {lawyer && (
        <span className="bp-holder" data-testid="browser-holder">
          {bw(lang, "You're in control")}
        </span>
      )}
      {lawyer && (
        <textarea
          ref={keys}
          className="bp-keys"
          aria-label={tab?.title || bw(lang, "Untitled page")}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          aria-keyshortcuts="Meta+Escape Control+Escape F6"
          data-testid="browser-keys"
          onKeyDown={(e) => {
            const k = e.nativeEvent;
            // the room's own keys: Command or Control with Escape leaves the page for the way to finish
            if (input.leaves(k)) {
              e.preventDefault();
              leaveTo.current?.focus();
              return;
            }
            e.stopPropagation();
            committed.current = null;
            // an input method's, a paste's, or a key whose text is more than one character (an
            // Inscript conjunct): its text comes as input
            if (input.composing(k) || input.pastes(k) || input.textOnly(k)) return;
            e.preventDefault();
            send([input.key("down", k)]);
          }}
          onKeyUp={(e) => {
            const k = e.nativeEvent;
            e.stopPropagation();
            if (input.composing(k) || input.textOnly(k)) return;
            e.preventDefault();
            send([input.key("up", k)]);
          }}
          onCompositionUpdate={(e) => send([input.compose(e.data)])}
          onCompositionEnd={(e) => {
            // a composition given up leaves nothing in the page
            if (e.data === "") send([input.compose("")]);
            else send(input.text(e.data));
            committed.current = e.data;
            e.currentTarget.value = "";
          }}
          onInput={(e) => {
            const native = e.nativeEvent as InputEvent;
            if (native.isComposing) return;
            const typed = e.currentTarget.value;
            e.currentTarget.value = "";
            // WebKit puts a commit in the field after compositionend: it went already
            const again = committed.current !== null && typed === committed.current;
            committed.current = null;
            if (!again) send(input.text(typed));
          }}
          onPaste={(e) => {
            e.preventDefault();
            send(input.text(e.clipboardData.getData("text/plain")));
          }}
        />
      )}
      {panel.dialog !== null && (
        <PageQuestion
          key={`${panel.dialog.kind}:${panel.dialog.message}`}
          dialog={panel.dialog}
          onAnswer={(accept, text) =>
            void feed.send(thread, { dialog: text === undefined ? { accept } : { accept, text } })
          }
        />
      )}
    </PagePicture>
  );
}

function PageQuestion({
  dialog,
  onAnswer,
}: {
  dialog: NonNullable<BrowserPanel["dialog"]>;
  onAnswer: (accept: boolean, text?: string) => void;
}) {
  const { lang } = useDisplay();
  const [text, setText] = useState(dialog.default);
  const first = useRef<HTMLInputElement & HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  const asks = dialog.kind === "prompt";
  return (
    <div
      className="bp-question"
      role="alertdialog"
      aria-label={bw(lang, "This page asks:")}
      data-testid="browser-question"
    >
      <p className="bp-question-lead">{bw(lang, "This page asks:")}</p>
      <p className="bp-question-text">
        <bdi>{dialog.kind === "beforeunload" ? bw(lang, "Leave this page?") : dialog.message}</bdi>
      </p>
      {asks && (
        <input
          ref={first}
          className="bp-question-input"
          value={text}
          autoComplete="off"
          onChange={(e) => setText(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onAnswer(true, text);
          }}
        />
      )}
      <div className="bp-question-acts">
        <Button
          kind="primary"
          size="small"
          ref={asks ? undefined : first}
          onClick={() => onAnswer(true, asks ? text : undefined)}
        >
          {bw(lang, "OK")}
        </Button>
        {dialog.kind !== "alert" && (
          <Button kind="quiet" size="small" onClick={() => onAnswer(false)}>
            {bw(lang, "Cancel")}
          </Button>
        )}
      </div>
    </div>
  );
}
