// The messages between an interactive view's sealed frame and the room, and their limits: the one home of both, for
// the frame's starter (frame.ts), the kit (kit.ts) and the room's bridge (room/views/bridge.ts). Every message is a
// plain JSON object `{ clauseo_view: 1, type, ... }`. Pure: no DOM, no clock.

/** The mark every message carries. */
export const MARK = "clauseo_view";

/** A frame's nonce: 32 lower-case hex characters from crypto. */
export const NONCE = /^[0-9a-f]{32}$/;

/** The limits each field is held to. */
export const LIMITS = {
  /** A content height, in CSS px. */
  heightMax: 20_000,
  /** A source paper's matter-relative path. */
  pathMax: 1_024,
  /** A paper's page. */
  pageMax: 100_000,
  /** Words the view asks the lawyer to send, put in the composer. */
  askMax: 2_000,
  /** Words the view copies. */
  copyMax: 200_000,
  /** A problem's report. */
  problemMax: 300,
  /** A web address the lawyer clicked. */
  urlMax: 2_048,
  /** The words a clicked web link showed, for the host's confirm when they name another site. */
  linkTextMax: 300,
  /** The least gap between two actions (open, link, ask, copy) of one frame, in ms. */
  actionGapMs: 800,
} as const;

/** What the frame sends. */
export type FrameMessage =
  | { type: "hello"; nonce: string }
  | { type: "ready"; nonce: string }
  | { type: "height"; nonce: string; px: number }
  | { type: "open"; nonce: string; path: string; page?: number }
  | { type: "link"; nonce: string; url: string; text?: string }
  | { type: "ask"; nonce: string; text: string }
  | { type: "copy"; nonce: string; text: string }
  | { type: "problem"; nonce: string; text: string }
  | { type: "escape"; nonce: string }
  | { type: "measure"; nonce: string; report: MeasureReport };

/** The actions the lawyer's press makes: each needs the frame focused and the gap since the last. */
export const ACTIONS: ReadonlySet<string> = new Set(["open", "link", "ask", "copy"]);

/** The internal handle the kit takes from the starter, once, before the page's scripts run (kit-api.ts). */
export const BRIDGE = "__clauseoBridge";

/** What the kit may send through the starter. */
export type Bridge = {
  post: (type: "open" | "ask" | "copy" | "problem", fields: Record<string, unknown>) => void;
};

/** The light a view is drawn in. */
export type ViewTheme = "light" | "dark";
export type ViewLang = "en" | "hi";
export type ViewMode = "live" | "check";

/** What the room sends: the page with the tokens, then each change of light, text size or language. */
export type LoadMessage = {
  type: "load";
  nonce: string;
  html: string;
  theme: ViewTheme;
  tokens: Record<string, string>;
  lang: ViewLang;
  mode: ViewMode;
};
export type ThemeMessage = {
  type: "theme";
  nonce: string;
  theme: ViewTheme;
  tokens: Record<string, string>;
  lang: ViewLang;
};

/** Check mode's layout findings (the desktop's check page forwards them). */
export type MeasureReport = {
  width: number;
  height: number;
  scrollWidth: number;
  /** The text of two overlapping labels, each at most 40 characters; at most 20 pairs. */
  overlaps: [string, string][];
  /** Visible text whose box passes the left or right edge; at most 20. */
  offEdge: string[];
  /** Text drawn under 11 px; at most 10. */
  tiny: string[];
  /** No visible text and no graphic. */
  blank: boolean;
};

/** A plain object's own field, or undefined: never one from its prototype. */
export function own(data: object, key: string): unknown {
  return Object.hasOwn(data, key) ? (data as Record<string, unknown>)[key] : undefined;
}

/** Whether `data` is a plain object carrying the mark, with a string type: a message at all. */
export function isMessage(data: unknown): data is Record<string, unknown> {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return false;
  const proto: unknown = Object.getPrototypeOf(data);
  // structured clone gives an Object.prototype object from the sender's realm: compare by shape, not identity
  if (proto !== null && Object.getPrototypeOf(proto) !== null) return false;
  return own(data, MARK) === 1 && typeof own(data, "type") === "string";
}

const text = (v: unknown, max: number, empty = false): v is string =>
  typeof v === "string" && v.length <= max && (empty || v.length > 0);

/** The frame's message, if every field passes its limit; else null. The nonce is checked here only for its shape. */
export function frameMessage(data: unknown): FrameMessage | null {
  if (!isMessage(data)) return null;
  const nonce = own(data, "nonce");
  if (typeof nonce !== "string" || !NONCE.test(nonce)) return null;
  const type = own(data, "type");
  switch (type) {
    case "hello":
    case "ready":
    case "escape":
      return { type, nonce };
    case "height": {
      const px = own(data, "px");
      if (typeof px !== "number" || !Number.isFinite(px) || px < 1 || px > LIMITS.heightMax)
        return null;
      return { type, nonce, px: Math.ceil(px) };
    }
    case "open": {
      const path = own(data, "path");
      const page = own(data, "page");
      if (!text(path, LIMITS.pathMax)) return null;
      if (page === undefined) return { type, nonce, path };
      if (typeof page !== "number" || !Number.isInteger(page) || page < 1 || page > LIMITS.pageMax)
        return null;
      return { type, nonce, path, page };
    }
    case "link": {
      const url = own(data, "url");
      const shown = own(data, "text");
      if (!text(url, LIMITS.urlMax) || !isWebAddress(url)) return null;
      if (shown === undefined) return { type, nonce, url };
      return text(shown, LIMITS.linkTextMax, true) ? { type, nonce, url, text: shown } : null;
    }
    case "ask": {
      const t = own(data, "text");
      return text(t, LIMITS.askMax) && t.trim() !== "" ? { type, nonce, text: t } : null;
    }
    case "copy": {
      const t = own(data, "text");
      return text(t, LIMITS.copyMax) ? { type, nonce, text: t } : null;
    }
    case "problem": {
      const t = own(data, "text");
      return text(t, LIMITS.problemMax) ? { type, nonce, text: t } : null;
    }
    case "measure": {
      const report = own(data, "report");
      return typeof report === "object" && report !== null
        ? { type, nonce, report: report as MeasureReport }
        : null;
    }
    default:
      return null;
  }
}

/** Whether `url` is an absolute http or https address. */
export function isWebAddress(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** Cuts `s` to `max` characters, with an ellipsis when it was longer. */
export const cut = (s: string, max: number): string =>
  s.length <= max ? s : `${s.slice(0, Math.max(0, max - 1))}…`;
