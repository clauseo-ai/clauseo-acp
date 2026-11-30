// The room's side of one sealed frame: it answers the frame's first hello with the page and the lent tokens, sends a
// change of light, text size or language, and takes the frame's reports and the lawyer's actions. A message counts only
// from that frame's own window, from an opaque origin ("null", as a sandbox without allow-same-origin has), with the
// nonce of the frame's first hello, and with every field inside its limit (view-frame/protocol.ts). The room never
// sends the nonce back: the page's scripts hear what the room sends. An action (open, link, ask, copy) counts only in
// the lawyer's gesture as the room sees it too: the room's own transient activation (the lawyer's click in the frame
// gives its ancestors one), the frame holding the focus in a window in front and seen (so leaving the frame, the app
// going to the back or the window hidden ends it), and one in 800 ms. The frame checks the same first (starter.ts).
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
  open: (path: string) => void;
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

/** A page sized by its own frame (100vh and more) grows by the same step every time the box takes its height: this
 * many such steps in a burst hold its height where it stands, until the page has been quiet this long. Growth by other
 * steps (a transition easing open) never counts. */
const RUNAWAY = { reports: 12, ms: 2_000, quietMs: 2_000, step: 1 } as const;

/** The room's own transient activation, or null where the engine has no `navigator.userActivation`. */
export const roomActivation = (): boolean | null => {
  const ua = (
    globalThis.navigator as (Navigator & { userActivation?: { isActive: boolean } }) | undefined
  )?.userActivation;
  return ua === undefined ? null : ua.isActive;
};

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
  readonly #active: () => boolean | null;
  #grew: number[] = [];
  #step = Number.NaN;
  #held = false;
  #last = 0;
  #lastReport = Number.NEGATIVE_INFINITY;

  constructor(
    frame: () => HTMLIFrameElement | null,
    host: BridgeHost,
    opts: { now?: () => number; mode?: ViewMode; active?: () => boolean | null } = {},
  ) {
    this.#frame = frame;
    this.#host = host;
    this.#now = opts.now ?? (() => performance.now());
    this.#mode = opts.mode ?? "live";
    this.#active = opts.active ?? roomActivation;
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
    this.#post({ type: "theme", ...look });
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
      if (!this.#mayAct(frame) || now - this.#lastAction < LIMITS.actionGapMs) return;
      this.#lastAction = now;
    }
    this.#act(m);
  };

  /** Whether the lawyer is acting in the frame now: the room's activation (where the engine has one), the frame
   * holding the focus, the window in front and seen. */
  #mayAct(frame: HTMLIFrameElement): boolean {
    const doc = frame.ownerDocument;
    return (
      this.#active() !== false &&
      doc.activeElement === frame &&
      doc.hasFocus() &&
      doc.visibilityState === "visible"
    );
  }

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
        host.open(m.path);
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

  /** Whether a growth is one too many: one more of a burst of growths by the same step (the page growing with its
   * box), or any growth while held. The hold lifts once the page has been quiet RUNAWAY.quietMs. */
  #runaway(px: number): boolean {
    const now = this.#now();
    const quiet = now - this.#lastReport;
    this.#lastReport = now;
    if (this.#held && quiet >= RUNAWAY.quietMs) {
      this.#held = false;
      this.#grew = [];
      this.#step = Number.NaN;
    }
    if (this.#held) return px > this.#last;
    if (px <= this.#last) return false;
    const step = px - this.#last;
    const same = Math.abs(step - this.#step) <= RUNAWAY.step;
    this.#step = step;
    this.#grew = same ? [...this.#grew.filter((t) => now - t < RUNAWAY.ms), now] : [now];
    if (this.#grew.length <= RUNAWAY.reports) return false;
    this.#held = true;
    this.#host.problem("The page grows with its own frame (a height in vh?); its height is held.");
    return true;
  }

  #load(): void {
    if (this.#loaded || this.#nonce === null || this.#html === null || this.#look === null) return;
    this.#loaded = true;
    this.#post({ type: "load", html: this.#html, ...this.#look, mode: this.#mode });
  }

  #post(message: Record<string, unknown>): void {
    // the frame's origin is opaque: "*" is the only target there is, and only this frame's window gets it
    this.#frame()?.contentWindow?.postMessage({ ...message, [MARK]: 1 }, "*");
  }
}
