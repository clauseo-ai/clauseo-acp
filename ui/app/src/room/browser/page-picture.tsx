// The picture of a thread's page (decision record 0065), drawn on a canvas from its frames (frames.ts). Two fits:
// "width" fills the width it is given at the page's own proportions (the Browser tab, the request's card), and
// "contain" fills the box it stands in, as large as the box allows at the page's proportions, centred (the browser over
// the whole window). The box's size goes to `onStage`, so the browser can lay the page out at that size while the
// lawyer holds it. Whatever stands over the page (who holds it, the page's own question) goes in as children, in the
// picture's own frame.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { bw } from "@clauseo/components/lib/words-browser.ts";
import type { BrowserFeed, FrameMeta } from "../../transport/browser-feed.ts";
import { fitted, listenFrames, type Size } from "./frames.ts";

export function PagePicture({
  feed,
  thread,
  fit,
  canvas,
  meta,
  onStage,
  className,
  children,
}: {
  feed: BrowserFeed;
  thread: string;
  fit: "width" | "contain";
  /** The canvas, for whoever maps the pointer onto it. */
  canvas?: RefObject<HTMLCanvasElement | null>;
  /** The latest frame's metadata, kept for the pointer's mapping. */
  meta?: RefObject<FrameMeta | null>;
  /** The box's size in CSS pixels, at each change, while it contains. */
  onStage?: (size: Size) => void;
  className?: string;
  children?: ReactNode;
}) {
  const { lang } = useDisplay();
  const own = useRef<HTMLCanvasElement>(null);
  const drawOn = canvas ?? own;
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [picture, setPicture] = useState<Size | null>(null);
  const [room, setRoom] = useState<Size | null>(null);

  useEffect(() => {
    let painting = Promise.resolve();
    return listenFrames(feed, thread, (next) => {
      painting = painting
        .then(async () => {
          const c = drawOn.current;
          if (c === null) return;
          const bitmap = await createImageBitmap(next.image);
          if (c.width !== bitmap.width) c.width = bitmap.width;
          if (c.height !== bitmap.height) c.height = bitmap.height;
          c.getContext("2d")?.drawImage(bitmap, 0, 0);
          bitmap.close();
          if (meta !== undefined) meta.current = next.meta;
          const drawn = { w: c.width, h: c.height };
          setPicture((was) => (was?.w === drawn.w && was.h === drawn.h ? was : drawn));
        })
        // a frame that would not decode is skipped; the next one draws
        .catch(() => {});
    });
  }, [feed, thread, drawOn, meta]);

  useEffect(() => {
    const box = stage.current;
    if (fit !== "contain" || box === null || typeof ResizeObserver !== "function") return;
    const watch = new ResizeObserver(([entry]) => {
      if (entry === undefined) return;
      const size = {
        w: Math.floor(entry.contentRect.width),
        h: Math.floor(entry.contentRect.height),
      };
      setRoom((was) => (was?.w === size.w && was.h === size.h ? was : size));
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, [fit]);

  const told = useRef(onStage);
  useEffect(() => {
    told.current = onStage;
  }, [onStage]);
  useEffect(() => {
    if (room !== null && room.w > 0 && room.h > 0) told.current?.(room);
  }, [room]);

  // the frame's size, set on the element (the app's CSP allows no style attribute in its markup)
  useLayoutEffect(() => {
    const box = frame.current;
    if (box === null) return;
    const size =
      fit === "contain" && picture !== null && room !== null ? fitted(picture, room) : null;
    box.style.width = size === null ? "" : `${size.w}px`;
    box.style.height = size === null ? "" : `${size.h}px`;
  }, [fit, picture, room]);

  return (
    <div ref={stage} className={`bp-stage ${className ?? ""}`} data-fit={fit}>
      <div ref={frame} className="bp-frame" data-drawn={picture === null ? undefined : ""}>
        <canvas ref={drawOn} className="bp-canvas" data-testid="browser-canvas" />
        {children}
      </div>
      {picture === null && <p className="bp-wait">{bw(lang, "Waiting for the page")}</p>}
    </div>
  );
}
