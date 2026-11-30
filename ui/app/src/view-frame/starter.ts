// The sealed frame's starter (built into frame.js; frame.ts runs it): it says hello to the room until the room loads
// it, cleans the agent's page (clean.ts), writes it with the lent tokens, the kit and d3 (compose.ts), and then
// reports: its content's height on every change of size, `ready` once the page's scripts ran and the faces settled,
// each script error, refused capability or blocked load as a `problem`, and in check mode its layout (measure.ts). It
// routes every link (links.ts) and keeps the page from opening windows, going back, or keeping anything.
// What reaches the lawyer (a link, a paper opened, words put in the composer, a copy) goes only in the lawyer's own
// gesture: a link on a trusted click, the kit's calls while the frame has the lawyer's transient activation, read
// through a getter taken before any page script ran; and one such action per gesture. Before the page's code it takes
// away what a page must never reach: the desktop's IPC globals (WebView2 may give a subframe Tauri's), the WebRTC
// constructors, moving the focus in from outside, and any child frame of its own (frames.ts).
// document.open() erases every listener on the window and the document, so the starter listens again after it, before
// it writes, and so hears the page's first script's errors too.
import { clean } from "./clean.ts";
import { sealFrames, watchFrames } from "./frames.ts";
import { compose, themeAttr, tokenRule } from "./compose.ts";
import { routeOf } from "./links.ts";
import { measure } from "./measure.ts";
import {
  BRIDGE,
  cut,
  type Bridge,
  isMessage,
  LIMITS,
  MARK,
  own,
  type LoadMessage,
  type ViewLang,
  type ViewMode,
  type ViewTheme,
} from "./protocol.ts";

/** How often hello goes until the room answers, in ms. */
const HELLO_MS = 200;
/** When the height is told again after load, in ms: late layout (a chart drawn on a timer, a face swapped in). */
const LATER_MS = [300, 1_200] as const;
/** The problems one frame reports, at most. */
const PROBLEMS_MAX = 20;

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

/** The page's origin from its address: `clauseo-page://localhost` or `https://clauseo-page.localhost`. A custom scheme's
 * URL has no origin of its own (`URL.origin` is "null"), so it is put together from its parts. */
export const originOf = (href: string): string => {
  const u = new URL(href);
  return `${u.protocol}//${u.host}`;
};

const THEMES: ReadonlySet<string> = new Set(["light", "dark"]);
const LANGS: ReadonlySet<string> = new Set(["en", "hi"]);

/** The tokens field, if it is a plain map of strings. */
function tokensOf(v: unknown): Record<string, string> | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const out: Record<string, string> = {};
  for (const [k, value] of Object.entries(v)) if (typeof value === "string") out[k] = value;
  return out;
}

/** An in-memory stand-in for the storage a sealed page has none of. */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k: string) => m.get(String(k)) ?? null,
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(String(k)),
    setItem: (k: string, v: string) => void m.set(String(k), String(v)),
  };
}

/** The desktop's IPC globals, by name, and by prefix any other Tauri or wry puts on a window. */
const IPC_GLOBALS = [
  "__TAURI_INTERNALS__",
  "__TAURI__",
  "__TAURI_IPC__",
  "ipc",
  "isTauri",
] as const;
const IPC_PREFIX = /^__(?:TAURI|WRY)/;
/** The WebRTC constructors, by name, and by prefix the rest of them (an engine's newer ones, a vendor's). */
const RTC_GLOBALS = [
  "RTCPeerConnection",
  "webkitRTCPeerConnection",
  "RTCDataChannel",
  "RTCIceTransport",
  "RTCIceCandidate",
  "RTCSessionDescription",
  "RTCRtpSender",
  "RTCRtpReceiver",
  "RTCRtpTransceiver",
  "RTCDtlsTransport",
  "RTCSctpTransport",
  "RTCCertificate",
  "RTCDTMFSender",
] as const;
const RTC_PREFIX = /^(?:webkit|moz)?RTC/;

/** Takes `name` off `win`: deleted, or, where it is held fast, set to undefined. False where neither worked. */
function takeAway(win: object, name: string): boolean {
  if (!(name in win)) return true;
  try {
    if (Reflect.deleteProperty(win, name) && !Object.hasOwn(win, name)) return true;
  } catch {
    // held fast: set it instead
  }
  try {
    Object.defineProperty(win, name, { value: undefined, configurable: false, writable: false });
    return true;
  } catch {
    return false;
  }
}

/** Takes the desktop's IPC globals and the WebRTC constructors off `win`, and WebView2's host channel
 * (`chrome.webview`); gives back the names it could not take away. */
export function unplug(win: Window): string[] {
  const names = new Set<string>([...IPC_GLOBALS, ...RTC_GLOBALS]);
  for (const name of Object.getOwnPropertyNames(win))
    if (IPC_PREFIX.test(name) || RTC_PREFIX.test(name)) names.add(name);
  const left = [...names].filter((name) => !takeAway(win, name));
  const chrome = (win as unknown as { chrome?: object }).chrome;
  if (typeof chrome === "object" && chrome !== null && !takeAway(chrome, "webview"))
    left.push("chrome.webview");
  return left;
}

/** The lawyer's transient activation as the frame has it, through the getter as it was before any page script ran;
 * null where the engine has no `navigator.userActivation`. */
export function activationOf(win: Window): () => boolean | null {
  const ua = (win.navigator as Navigator & { userActivation?: object }).userActivation;
  const proto = (win as unknown as { UserActivation?: { prototype: object } }).UserActivation;
  // the descriptor as a plain field of function type, so the getter is taken as the value it is and called on `ua`
  const descriptor = (
    proto === undefined ? undefined : Object.getOwnPropertyDescriptor(proto.prototype, "isActive")
  ) as { get?: (this: unknown) => unknown } | undefined;
  const get = descriptor?.get;
  if (ua === undefined || get === undefined) return () => null;
  return () => get.call(ua) === true;
}

/** Where the engine has no userActivation: a trusted gesture this recent counts as the lawyer's, in ms. */
const GESTURE_MS = 1_000;

/** The content's height: the root's box and the body's whole content (its scrollHeight, so a page that pins
 * html and body to the frame's height is still measured by what it holds). Not the root's scrollHeight, which never
 * falls below the frame's own height, so a view could only grow. A page wider than the frame scrolls sideways
 * (frameOverflow): a scrollbar that takes room under it adds its height, so the box holds it and the last line both.
 * Between 1 and the height limit. */
export function contentHeight(doc: Document, win: Window): number {
  const body = doc.body;
  const root = doc.documentElement;
  const h = Math.max(
    root.getBoundingClientRect().height,
    body === null ? 0 : body.scrollHeight,
    body === null ? 0 : body.getBoundingClientRect().bottom + win.scrollY,
  );
  const wide = root.scrollWidth > root.clientWidth;
  const bar = wide ? Math.max(0, win.innerHeight - root.clientHeight) : 0;
  return Math.min(LIMITS.heightMax, Math.max(1, Math.ceil(h + (Number.isFinite(bar) ? bar : 0))));
}

/** The written page's root overflow: never up and down, as the box is as tall as the content and a scrollbar there
 * would take its width, rewrap the text and send the box and the conversation up and down as each height report
 * undid the last; sideways as it needs, as a scrollbar there takes height, never width, so a wide table, a `pre` or a
 * fixed-width page keeps its right side in reach. */
export const FRAME_OVERFLOW = { "overflow-x": "auto", "overflow-y": "hidden" } as const;

/** Starts the frame in `win`. `fontsCss`: Clauseo's @font-face rules (fonts.css). */
export function startFrame(win: Window & typeof globalThis, fontsCss: string): void {
  const doc = win.document;
  const parent = win.parent;
  // before anything of the page's: the IPC globals and WebRTC off the window, and the activation getter taken
  unplug(win);
  const activation = activationOf(win);
  const now = () => win.performance.now();
  // the lawyer's gestures (trusted clicks and keys), counted; each lets one action through, once
  let gesture = 0;
  let gestureAt = Number.NEGATIVE_INFINITY;
  let spent = 0;
  const onGesture = (e: Event) => {
    if (!e.isTrusted) return;
    gesture += 1;
    gestureAt = now();
  };
  /** Whether an action may go now: in a gesture of the lawyer's not yet spent, while the frame has the activation it
   * gives (or, with no userActivation, within GESTURE_MS of it). Spends the gesture, whether it goes or not. */
  const mayAct = (): boolean => {
    if (gesture === spent) return false;
    const active = activation();
    // spent either way: a gesture whose activation has run out never counts later
    spent = gesture;
    return active === true || (active === null && now() - gestureAt <= GESTURE_MS);
  };
  const nonce = hex(win.crypto.getRandomValues(new Uint8Array(16)));
  const post = (type: string, fields: Record<string, unknown> = {}) =>
    parent.postMessage({ ...fields, [MARK]: 1, type, nonce }, "*");
  let loaded = false;
  let hello: number | undefined;
  let mode: ViewMode = "live";
  let told = 0;
  let problems = 0;
  const said = new Set<string>();
  const problem = (text: string) => {
    const t = cut(text, LIMITS.problemMax);
    if (said.has(t) || problems >= PROBLEMS_MAX) return;
    said.add(t);
    problems += 1;
    post("problem", { text: t });
  };

  const heightNow = () => contentHeight(doc, win);
  const tellHeight = () => {
    const px = heightNow();
    if (px === told) return;
    told = px;
    post("height", { px });
  };

  const onMessage = (e: MessageEvent) => {
    if (e.source !== parent) return;
    const d: unknown = e.data;
    // the room sends no nonce (the page hears its messages): it is known by being the parent
    if (!isMessage(d)) return;
    const type = own(d, "type");
    const theme = own(d, "theme");
    const lang = own(d, "lang");
    const tokens = tokensOf(own(d, "tokens"));
    if (typeof theme !== "string" || !THEMES.has(theme) || typeof lang !== "string") return;
    if (!LANGS.has(lang) || tokens === null) return;
    if (type === "load" && !loaded) {
      const html = own(d, "html");
      const m = own(d, "mode");
      if (typeof html !== "string" || (m !== "live" && m !== "check")) return;
      loaded = true;
      win.clearInterval(hello);
      mode = m;
      write({ type, html, theme: theme as ViewTheme, lang: lang as ViewLang, tokens, mode });
    } else if (type === "theme" && loaded) {
      retheme(theme as ViewTheme, lang as ViewLang, tokens);
    }
  };

  const retheme = (theme: ViewTheme, lang: ViewLang, tokens: Record<string, string>) => {
    const root = doc.documentElement;
    root.lang = lang;
    root.dataset["theme"] = themeAttr(theme);
    const sheet = doc.head.querySelector('style[data-clauseo="tokens"]');
    if (sheet !== null) sheet.textContent = tokenRule(tokens);
    win.dispatchEvent(new win.CustomEvent("clauseo:theme", { detail: { theme, lang } }));
  };

  /** The page may not keep anything, open a window or go back: each try is a problem, never an error it can't catch. */
  const seal = () => {
    const store = memoryStorage();
    const quiet = (name: string, value: () => unknown) => {
      try {
        Object.defineProperty(win, name, {
          configurable: true,
          get: () => {
            problem(
              `The page used ${name}; a view keeps nothing, so it lasts only while it shows.`,
            );
            return value();
          },
        });
      } catch {
        // a browser that holds the property fast: the page meets its own refusal
      }
    };
    const session = memoryStorage();
    quiet("localStorage", () => store);
    quiet("sessionStorage", () => session);
    quiet("indexedDB", () => undefined);
    win.open = () => {
      problem("The page tried to open a window; a view stays in its place.");
      return null;
    };
    // the focus moves within the frame only once the lawyer is in it: from outside, no focus() takes it in
    const hold = (proto: { focus?: (o?: FocusOptions) => void } | undefined) => {
      const focus = proto?.focus;
      if (proto === undefined || focus === undefined) return;
      try {
        Object.defineProperty(proto, "focus", {
          configurable: true,
          writable: true,
          value(this: HTMLElement, o?: FocusOptions) {
            if (doc.hasFocus()) focus.call(this, o);
          },
        });
      } catch {
        // as below
      }
    };
    hold(win.HTMLElement?.prototype);
    hold(win.SVGElement?.prototype);
    win.focus = () => {};
    for (const name of ["back", "forward", "go", "pushState", "replaceState"] as const) {
      try {
        Object.defineProperty(win.history, name, {
          configurable: true,
          value: () => problem(`The page used history.${name}; a view has no history.`),
        });
      } catch {
        // as above
      }
    }
  };

  const onClick = (e: MouseEvent) => {
    const target = e.target as Element | null;
    const a = target?.closest?.("a, area") ?? null;
    if (a === null) return;
    e.preventDefault();
    const href =
      a.getAttribute("href") ?? a.getAttributeNS("http://www.w3.org/1999/xlink", "href") ?? null;
    const route = routeOf(href);
    // a link or a paper only in the lawyer's own click: a script's a.click() goes nowhere
    if ((route.kind === "link" || route.kind === "open") && !(e.isTrusted && mayAct())) {
      problem("A link went nowhere: only the lawyer's own click follows one.");
      return;
    }
    if (route.kind === "scroll") {
      const at = route.id === "" ? null : (doc.getElementById(route.id) ?? null);
      if (at === null) win.scrollTo(0, 0);
      else at.scrollIntoView({ block: "start" });
    } else if (route.kind === "link") {
      // the words it showed go too: the host asks first when they name another site, as for an answer's link
      const shown = (a.textContent ?? "").replace(/\s+/g, " ").trim();
      post("link", { url: route.url, text: cut(shown, LIMITS.linkTextMax) });
    } else if (route.kind === "open") post("open", { path: route.path });
  };

  const listen = () => {
    // first, so no page handler comes before them
    win.addEventListener("click", onGesture, true);
    win.addEventListener("keydown", onGesture, true);
    win.addEventListener("message", onMessage);
    win.addEventListener("error", (e: ErrorEvent) => {
      const where = e.lineno > 0 ? ` (line ${e.lineno})` : "";
      problem(`Script error: ${e.message || "unknown"}${where}`);
    });
    win.addEventListener("unhandledrejection", (e: PromiseRejectionEvent) =>
      problem(`Unhandled promise rejection: ${String(e.reason)}`),
    );
    doc.addEventListener("securitypolicyviolation", (e: SecurityPolicyViolationEvent) =>
      problem(`Blocked by the view's rules: ${e.effectiveDirective} ${e.blockedURI || "inline"}`),
    );
    doc.addEventListener("click", onClick, true);
    doc.addEventListener("auxclick", onClick, true);
    doc.addEventListener(
      "submit",
      (e) => {
        e.preventDefault();
        problem("The page tried to send a form; a view sends nothing.");
      },
      true,
    );
    win.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) post("escape");
    });
    win.addEventListener("load", () => void settled(), { once: true });
  };

  const settled = async () => {
    tellHeight();
    for (const ms of LATER_MS) win.setTimeout(tellHeight, ms);
    try {
      await doc.fonts?.ready;
    } catch {
      // a face that failed: the system's stands in
    }
    tellHeight();
    // two timer ticks: the page's own load handlers and what they queued have run
    await new Promise((r) => win.setTimeout(r, 0));
    await new Promise((r) => win.setTimeout(r, 0));
    tellHeight();
    post("ready");
    if (mode === "check") post("measure", { report: measure(doc, win, heightNow()) });
  };

  const write = (load: LoadMessage) => {
    const page = clean(load.html, new win.DOMParser());
    const html = compose({
      page,
      tokens: load.tokens,
      theme: load.theme,
      lang: load.lang,
      origin: originOf(win.location.href),
      fontsCss,
    });
    seal();
    // no child frame, by any route, from here on; the page's own document.write is refused, the starter's goes through
    const writePage = sealFrames(win, problem);
    // the kit's calls, checked as they run: the page can call this with anything
    const bridge: Bridge = {
      post: (type: unknown, fields: unknown) => {
        // compared by ===, never a Set's has, which the page could replace
        if (type !== "open" && type !== "ask" && type !== "copy" && type !== "problem") return;
        const f =
          typeof fields === "object" && fields !== null ? (fields as Record<string, unknown>) : {};
        const field = type === "open" ? "path" : "text";
        const value = f[field];
        if (typeof value !== "string") return;
        if (type === "problem") return problem(value);
        if (!mayAct()) {
          problem(`clauseo.${type} went nowhere: it goes only in the lawyer's own click or key.`);
          return;
        }
        post(type, { [field]: value });
      },
    };
    Object.defineProperty(win, BRIDGE, { configurable: true, enumerable: false, value: bridge });
    doc.open();
    listen();
    watchFrames(win, problem);
    // the page's root first, then the IPC globals away again, then the rest: an engine runs its document-start
    // scripts (WebKit's user scripts; WebView2's, with Tauri's IPC) as the written document's root is made, which is
    // after document.open() and before any script of the page's
    const head = html.indexOf("<head>") + "<head>".length;
    writePage(html.slice(0, head));
    unplug(win);
    writePage(html.slice(head));
    doc.close();
    // the page can't collapse itself to the frame's height (html, body { height: 100% }): its content sets it
    for (const el of [doc.documentElement, doc.body]) {
      el?.style.setProperty("height", "auto", "important");
      el?.style.setProperty("min-height", "0", "important");
    }
    // nor ever scroll up and down, while a wide one scrolls sideways (FRAME_OVERFLOW)
    for (const [property, value] of Object.entries(FRAME_OVERFLOW))
      doc.documentElement?.style.setProperty(property, value, "important");
    const sizes = new win.ResizeObserver(() => tellHeight());
    sizes.observe(doc.documentElement);
    if (doc.body !== null) sizes.observe(doc.body);
  };

  win.addEventListener("message", onMessage);
  post("hello");
  hello = win.setInterval(() => post("hello"), HELLO_MS);
}
