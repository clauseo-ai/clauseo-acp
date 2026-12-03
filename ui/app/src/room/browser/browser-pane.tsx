// The agent's browser in the room (decision record 0065): the Browser tab of the right-hand pane (room-pane.tsx), or the
// whole window (Expand, or on its own when the lawyer is needed). It shows the page the agent watches as pictures from
// the hidden browser, a line saying who holds it, and, while the lawyer holds it, takes their mouse, keys, paste and an
// input method's typing (Hindi and other Indian languages included) straight into the page. Take over and Hand back
// pass it between them; a question the page asks (alert, confirm, prompt) stands as a card over the picture. The page's
// tabs are listed when there is more than one; choosing one shows it here and opens nothing in the browser.
//
// The keys go through a textarea over the picture that never shows: a key that types one character goes as that key
// with its text, a key that types none (Enter, Tab, Backspace, the arrows, a shortcut) as the key alone, an input
// method's text as composition then text, and a paste as text. Nothing of it is kept here.
import { useEffect, useRef, useState, type ReactNode } from "react";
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
import type { RoomBrowser } from "./use-browser.ts";
import "./browser.css";

/** The room's Browser tab: the open conversation's panel, while it runs. */
export function RoomBrowserTab({ browser }: { browser: RoomBrowser }) {
  if (browser.panel === null) return null;
  return (
    <BrowserPane
      feed={browser.feed}
      panel={browser.panel}
      expanded={browser.full}
      onExpand={() => browser.setFull(true)}
      onCollapse={() => browser.setFull(false)}
    />
  );
}

export function BrowserPane({
  feed,
  panel,
  expanded,
  onExpand,
  onCollapse,
}: {
  feed: BrowserFeed;
  panel: BrowserPanel;
  /** Whether it fills the window. */
  expanded: boolean;
  onExpand: () => void;
  onCollapse: () => void;
}) {
  const { lang } = useDisplay();
  const canvas = useRef<HTMLCanvasElement>(null);
  const keys = useRef<HTMLTextAreaElement>(null);
  const meta = useRef<FrameMeta | null>(null);
  const [drawn, setDrawn] = useState(false);
  const thread = panel.thread;
  const lawyer = panel.holder === "lawyer";
  const tab = panel.tabs.find((t) => t.id === panel.watched) ?? panel.tabs[0];

  // the pictures, while this is on the page; the browser casts only while a window watches
  useEffect(() => {
    let painting = Promise.resolve();
    const stop = feed.frames(thread, (frame) => {
      painting = painting.then(async () => {
        const c = canvas.current;
        if (c === null) return;
        const picture = await createImageBitmap(frame.image);
        if (c.width !== picture.width) c.width = picture.width;
        if (c.height !== picture.height) c.height = picture.height;
        c.getContext("2d")?.drawImage(picture, 0, 0);
        picture.close();
        meta.current = frame.meta;
        setDrawn(true);
      });
    });
    const watch = (on: boolean) => void feed.send(thread, { watch: on });
    const onShown = () => watch(document.visibilityState === "visible");
    watch(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onShown);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onShown);
      watch(false);
    };
  }, [feed, thread]);

  // the lawyer's input, only while they hold the browser; the moves go at most once a frame
  const send = (events: PanelInput[]) => {
    if (lawyer && events.length > 0) feed.input(thread, events);
  };
  const box = () =>
    canvas.current?.getBoundingClientRect() ?? { left: 0, top: 0, width: 0, height: 0 };
  const moving = useRef<MouseEvent | null>(null);
  useEffect(() => {
    const c = canvas.current;
    if (c === null || !lawyer) return;
    let frame = 0;
    const onMove = (e: MouseEvent) => {
      moving.current = e;
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const last = moving.current;
        if (last !== null && meta.current !== null)
          feed.input(thread, [input.mouse("move", last, c.getBoundingClientRect(), meta.current)]);
      });
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (meta.current !== null)
        feed.input(thread, [input.wheel(e, c.getBoundingClientRect(), meta.current)]);
    };
    c.addEventListener("mousemove", onMove);
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      c.removeEventListener("mousemove", onMove);
      c.removeEventListener("wheel", onWheel);
    };
  }, [feed, thread, lawyer]);

  const take = () => void feed.send(thread, { take: {} });
  // handing back gives the room back too
  const give = () => {
    void feed.send(thread, { give: {} });
    onCollapse();
  };
  const say = (line: string, act: ReactNode) => (
    <div className="bp-line" data-holder={panel.holder} data-testid="browser-line">
      <p className="bp-say">{line}</p>
      {act}
    </div>
  );
  const line = !lawyer
    ? say(
        bw(lang, "Clauseo is using this browser."),
        <Button kind="quiet" size="small" data-testid="browser-take" onClick={take}>
          {bw(lang, "Take over")}
        </Button>,
      )
    : say(
        panel.asked === null
          ? bw(lang, "You have the browser. Clauseo waits until you hand it back.")
          : `${bw(lang, "Clauseo asks: {reason}", { reason: panel.asked })} ${bw(
              lang,
              "Type straight into the page. What you type stays out of the conversation.",
            )}`,
        <Button kind="primary" size="small" data-testid="browser-give" onClick={give}>
          {bw(lang, "Hand back")}
        </Button>,
      );

  return (
    <section
      className="bp"
      data-expanded={expanded ? "" : undefined}
      data-testid="browser-pane"
      aria-label={bw(lang, "Browser")}
    >
      <header className="bp-head">
        {panel.tabs.length > 1 && (
          <nav aria-label={bw(lang, "Pages in this browser")} className="bp-tabs">
            {panel.tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                className="bp-tab"
                aria-current={t.id === panel.watched ? "page" : undefined}
                onClick={() => void feed.send(thread, { tab: t.id })}
              >
                <bdi>{t.title || bw(lang, "Untitled page")}</bdi>
              </button>
            ))}
          </nav>
        )}
        <div className="bp-bar">
          {lawyer && (
            <span className="bp-nav">
              {(["back", "forward", "reload"] as const).map((nav) => (
                <Button
                  key={nav}
                  kind="quiet"
                  size="small"
                  onClick={() => void feed.send(thread, { nav })}
                >
                  {bw(lang, nav === "back" ? "Back" : nav === "forward" ? "Forward" : "Reload")}
                </Button>
              ))}
            </span>
          )}
          <output className="bp-url" aria-label={bw(lang, "Page address")}>
            <bdi>{tab?.url ?? ""}</bdi>
          </output>
          <Button
            kind="quiet"
            size="small"
            data-testid={expanded ? "browser-collapse" : "browser-expand"}
            onClick={expanded ? onCollapse : onExpand}
          >
            {bw(lang, expanded ? "Back to the conversation" : "Expand")}
          </Button>
        </div>
        {line}
      </header>
      <div className="bp-page" data-lawyer={lawyer ? "" : undefined}>
        <canvas
          ref={canvas}
          className="bp-canvas"
          data-testid="browser-canvas"
          onMouseDown={(e) => {
            if (!lawyer || meta.current === null) return;
            e.preventDefault();
            keys.current?.focus({ preventScroll: true });
            send([input.mouse("down", e.nativeEvent, box(), meta.current)]);
          }}
          onMouseUp={(e) => {
            if (meta.current !== null)
              send([input.mouse("up", e.nativeEvent, box(), meta.current)]);
          }}
          onContextMenu={(e) => e.preventDefault()}
        />
        {!drawn && <p className="bp-wait">{bw(lang, "Waiting for the page")}</p>}
        {lawyer && (
          <textarea
            ref={keys}
            className="bp-keys"
            aria-label={tab?.title || bw(lang, "Untitled page")}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            data-testid="browser-keys"
            onKeyDown={(e) => {
              const k = e.nativeEvent;
              if (input.composing(k) || input.pastes(k)) return;
              e.preventDefault();
              send([input.key("down", k)]);
            }}
            onKeyUp={(e) => {
              const k = e.nativeEvent;
              if (input.composing(k)) return;
              e.preventDefault();
              send([input.key("up", k)]);
            }}
            onCompositionUpdate={(e) => send([input.compose(e.data)])}
            onCompositionEnd={(e) => {
              send(input.text(e.data));
              e.currentTarget.value = "";
            }}
            onInput={(e) => {
              const native = e.nativeEvent as InputEvent;
              if (native.isComposing) return;
              const typed = e.currentTarget.value;
              e.currentTarget.value = "";
              send(input.text(typed));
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
      </div>
    </section>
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
      <p className="bp-say">{bw(lang, "This page asks:")}</p>
      <p className="bp-question-text">
        <bdi>{dialog.message}</bdi>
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
