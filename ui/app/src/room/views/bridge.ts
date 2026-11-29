// The room's side of one sealed frame: it answers the frame's first hello with the page and the lent tokens, sends a
// change of light, text size or language, and takes the frame's reports and the lawyer's actions. A message counts only
// from that frame's own window, from an opaque origin ("null", as a sandbox without allow-same-origin has), with the
// nonce it answered, and with every field inside its limit (view-frame/protocol.ts). An action (open, link, ask, copy)
// counts only while the frame holds the focus, and one in 800 ms: a page can't act for the lawyer behind their back.
// Escape is the frame's way to say the key: the expanded view closes on it.
import { VIEW_TOKENS } from "../../view-frame/tokens.ts";
import {
  ACTIONS,
  frameMessage,
  LIMITS,
  MARK,
  type FrameMessage,
  type MeasureReport,
  type ViewLang,
  type ViewMode,
  type ViewTheme,
} from "../../view-frame/protocol.ts";

/** What the frame's messages do in the room. */
export type BridgeHost = {
  ready: () => void;
  height: (px: number) => void;
  open: (path: string, page?: number) => void;
  link: (url: string, shown?: string) => void;
  ask: (text: string) => void;
  copy: (text: string) => void;
  problem: (text: string) => void;
  escape: () => void;
  measure?: (report: MeasureReport) => void;
};

/** The light, the lent tokens and the language, as the frame takes them. */
export type Look = { theme: ViewTheme; tokens: Record<string, string>; lang: ViewLang };

/** The lent tokens' values on `root` as computed now: the theme, the text size, lite and reduced motion in them. */
export function lentTokens(root: Element): Record<string, string> {
  const style = root.ownerDocument.defaultView?.getComputedStyle(root);
  const out: Record<string, string> = {};
  if (style === undefined) return out;
  for (const name of VIEW_TOKENS) {
    const value = style.getPropertyValue(name).trim();
    if (value !== "") out[name] = value;
  }
  return out;
}

/** Growth past the frame's height this many times in a burst is a page sized by its own frame (100vh and more):
 * its height is held where it stands. */
const RUNAWAY = { reports: 12, ms: 2_000 } as const;

export class ViewBridge {
  readonly #frame: () => HTMLIFrameElement | null;
  readonly #host: BridgeHost;
  readonly #now: () => number;
  readonly #mode: ViewMode;
  #nonce: string | null = null;
  #html: string | null = null;
  #look: Look | null = null;
  #loaded = false;
  #lastAction = Number.NEGATIVE_INFINITY;
  #grew: number[] = [];
  #held = false;
  #last = 0;

  constructor(
    frame: () => HTMLIFrameElement | null,
    host: BridgeHost,
    opts: { now?: () => number; mode?: ViewMode } = {},
  ) {
    this.#frame = frame;
    this.#host = host;
    this.#now = opts.now ?? (() => performance.now());
    this.#mode = opts.mode ?? "live";
  }

  /** The page, once read, and the look to send with it. */
  page(html: string, look: Look): void {
    this.#html = html;
    this.#look = look;
    this.#load();
  }

  /** A change of light, text size or language: sent once the frame has its page. */
  relook(look: Look): void {
    this.#look = look;
    if (!this.#loaded || this.#nonce === null) return;
    this.#post({ type: "theme", nonce: this.#nonce, ...look });
  }

  /** One message from the window: whatever isn't the frame's, in its limits, does nothing. */
  readonly receive = (e: MessageEvent): void => {
    const frame = this.#frame();
    const win = frame?.contentWindow ?? null;
    if (frame === null || win === null || e.source !== win || e.origin !== "null") return;
    const m = frameMessage(e.data);
    if (m === null) return;
    if (m.type === "hello") {
      // the first nonce is the frame's; any later hello (the page's own script) is not
      this.#nonce ??= m.nonce;
      if (m.nonce === this.#nonce) this.#load();
      return;
    }
    if (this.#nonce === null || m.nonce !== this.#nonce) return;
    if (ACTIONS.has(m.type)) {
      const now = this.#now();
      const focused = frame.ownerDocument.activeElement === frame;
      if (!focused || now - this.#lastAction < LIMITS.actionGapMs) return;
      this.#lastAction = now;
    }
    this.#act(m);
  };

  #act(m: FrameMessage): void {
    const host = this.#host;
    switch (m.type) {
      case "ready":
        host.ready();
        return;
      case "height":
        if (this.#runaway(m.px)) return;
        this.#last = m.px;
        host.height(m.px);
        return;
      case "open":
        host.open(m.path, m.page);
        return;
      case "link":
        host.link(m.url, m.text);
        return;
      case "ask":
        host.ask(m.text);
        return;
      case "copy":
        host.copy(m.text);
        return;
      case "problem":
        host.problem(m.text);
        return;
      case "escape":
        host.escape();
        return;
      case "measure":
        host.measure?.(m.report);
        return;
      default:
        return;
    }
  }

  /** Whether a growth is one too many in a burst: the height is then held as it stands. */
  #runaway(px: number): boolean {
    if (this.#held) return px > this.#last;
    if (px <= this.#last) return false;
    const now = this.#now();
    this.#grew = [...this.#grew.filter((t) => now - t < RUNAWAY.ms), now];
    if (this.#grew.length <= RUNAWAY.reports) return false;
    this.#held = true;
    this.#host.problem("The page grows with its own frame (a height in vh?); its height is held.");
    return true;
  }

  #load(): void {
    const nonce = this.#nonce;
    if (this.#loaded || nonce === null || this.#html === null || this.#look === null) return;
    this.#loaded = true;
    this.#post({ type: "load", nonce, html: this.#html, ...this.#look, mode: this.#mode });
  }

  #post(message: Record<string, unknown>): void {
    // the frame's origin is opaque: "*" is the only target there is, and only this frame's window gets it
    this.#frame()?.contentWindow?.postMessage({ ...message, [MARK]: 1 }, "*");
  }
}
