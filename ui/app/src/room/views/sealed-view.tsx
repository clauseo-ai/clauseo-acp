// One interactive view in its sealed frame: an iframe from Clauseo's private address (`<page-origin>/frame`), sandboxed
// to scripts alone, so the page has an opaque origin and reaches nothing of the room's; its page read from the blob
// (read-page.ts) and handed over through the bridge (bridge.ts) with the room's tokens, again on every change of light,
// text size or language. The box is as tall as the page's content (the frame reports it), so the view never scrolls
// inside itself; it grows as the app's parts grow (views.css), or at once under reduced motion and lite. Until the page
// says it is ready, a quiet line stands in its place; a page that can't be read, or never gets ready, says it didn't
// open. A view's `open` goes through the answers' host (only the wall's papers open, a refusal shows as an answer
// link's does), `link` through the computer's browser after the host's confirm (always: a view is the agent's page),
// `ask` into the composer, `copy` onto the clipboard, and a copy the clipboard refused says so under the view.
import { useEffect, useRef, useState, type RefObject } from "react";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { vw } from "@clauseo/components/lib/words-views.ts";
import { pageOrigin } from "../../platform.ts";
import { useRoomViews, type RoomViews } from "./beside.ts";
import { lentTokens, ViewBridge, type Look } from "./bridge.ts";
import type { BlobRef } from "../../transport/protocol.ts";
import type { InteractiveViewEntry } from "./entry.ts";
import { readPage } from "./read-page.ts";
import { quietly } from "../open.ts";

/** How long a frame may take, once its own page has loaded, to say it is ready before its line says it didn't open,
 * in ms. */
const READY_MS = 15_000;

type State = "building" | "ready" | "failed";

/** What a frame's calls reach in the room, as of its view's last render. */
type Reach = {
  views: RoomViews | null;
  title: string;
  html: BlobRef;
  onEscape: (() => void) | undefined;
  look: () => Look | null;
};

/** The bridge of one frame: the box takes the page's height once the page is ready, and every height after. */
function bridgeOf(
  frame: RefObject<HTMLIFrameElement | null>,
  box: RefObject<HTMLDivElement | null>,
  at: RefObject<Reach>,
  ready: () => void,
  copied: (ok: boolean) => void,
): ViewBridge {
  let tall: number | null = null;
  let shown = false;
  const fit = () => {
    if (box.current !== null && tall !== null) box.current.style.height = `${tall}px`;
  };
  return new ViewBridge(() => frame.current, {
    ready: () => {
      shown = true;
      fit();
      ready();
    },
    height: (px) => {
      tall = px;
      if (shown) fit();
    },
    open: (path) => at.current.views?.host.openPath(path),
    // a view's link always asks first, whatever its words say: the page is the agent's
    link: (url, text) => {
      const transport = at.current.views?.transport;
      if (transport != null) void quietly("open_external", transport.openExternal(url, text, true));
    },
    ask: (text) => void at.current.views?.compose(text),
    copy: (text) => {
      const clip = navigator.clipboard as Clipboard | undefined;
      if (clip === undefined) return copied(false);
      clip.writeText(text).then(
        () => copied(true),
        () => copied(false),
      );
    },
    problem: (text) => console.warn(`interactive view "${at.current.title}": ${text}`),
    escape: () => at.current.onEscape?.(),
  });
}

export function SealedView({
  entry,
  place,
  onEscape,
}: {
  entry: InteractiveViewEntry;
  /** Where it stands: in the answer (loaded as it nears the screen), beside, or over the window. */
  place: "inline" | "beside" | "full";
  onEscape?: () => void;
}) {
  const views = useRoomViews();
  const display = useDisplay();
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>("building");
  // the last copy the clipboard refused, said under the view until a copy goes through
  const [uncopied, setUncopied] = useState(false);
  // what the bridge's calls reach, as of the last render: the bridge itself lives as long as its frame
  const at = useRef<Reach>({
    views,
    title: entry.title,
    html: entry.html,
    onEscape,
    look: () => null,
  });
  const look = (): Look => ({
    theme: display.theme === "night" ? "dark" : "light",
    tokens: lentTokens(document.documentElement),
    lang: display.lang,
  });
  useEffect(() => {
    at.current = { views, title: entry.title, html: entry.html, onEscape, look };
  });
  const bridge = useRef<ViewBridge | null>(null);
  // the frame's bridge, made once for the frame's life (it holds the nonce the frame's hello gave): the frame's
  // messages come to the window, each checked by it; the page goes to the frame once read
  const hash = entry.html.hash;
  useEffect(() => {
    const b = (bridge.current ??= bridgeOf(
      frame,
      box,
      at,
      () => setState("ready"),
      (ok) => setUncopied(!ok),
    ));
    window.addEventListener("message", b.receive);
    let live = true;
    readPage(at.current.views?.transport ?? null, at.current.html).then(
      (page) => {
        const now = at.current.look();
        if (live && now !== null) b.page(page, now);
      },
      (error: unknown) => {
        console.warn(
          `the interactive view "${at.current.title}" could not be read: ${String(error)}`,
        );
        if (live) setState("failed");
      },
    );
    return () => {
      live = false;
      window.removeEventListener("message", b.receive);
    };
    // the blob is the page: a new entry object for the same page reads nothing again
  }, [hash]);
  // a change of light, text size, language, lite or motion: the tokens again, read once the room has taken them
  const { theme, textSize, lang, render, motion } = display;
  useEffect(() => {
    const now = at.current.look();
    if (now !== null) bridge.current?.relook(now);
  }, [theme, textSize, lang, render, motion]);
  // the wait for ready starts once the frame's own page has loaded: a view far up the thread loads only as it nears
  // the screen, and waits until then without ever saying it didn't open
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!loaded) return;
    const late = setTimeout(() => setState((s) => (s === "building" ? "failed" : s)), READY_MS);
    return () => clearTimeout(late);
  }, [loaded]);
  const src = `${pageOrigin(display.platform)}/frame`;
  return (
    <>
      <div ref={box} className="vw-box" data-state={state} data-testid="view-box">
        <iframe
          ref={frame}
          className="vw-frame"
          title={entry.title}
          src={src}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          loading={place === "inline" ? "lazy" : "eager"}
          onLoad={() => setLoaded(true)}
          data-testid="view-frame"
        />
        {state !== "ready" && (
          <p className="vw-wait" role="status" data-testid="view-wait">
            {state === "failed"
              ? vw(display.lang, "The view didn't open.")
              : vw(display.lang, "Building the view…")}
          </p>
        )}
      </div>
      {uncopied && (
        <p className="vw-said" role="status" data-testid="view-uncopied">
          {vw(display.lang, "Nothing was copied from the view.")}
        </p>
      )}
    </>
  );
}
