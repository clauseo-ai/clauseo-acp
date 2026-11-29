// The sealed frame's starter (built into frame.js; frame.ts runs it): it says hello to the room until the room loads
// it, cleans the agent's page (clean.ts), writes it with the lent tokens, the kit and d3 (compose.ts), and then
// reports: its content's height on every change of size, `ready` once the page's scripts ran and the faces settled,
// each script error, refused capability or blocked load as a `problem`, and in check mode its layout (measure.ts). It
// routes every link (links.ts) and keeps the page from opening windows, going back, or keeping anything.
// document.open() erases every listener on the window and the document, so the starter listens again after it, before
// it writes, and so hears the page's first script's errors too.
import { clean } from "./clean.ts";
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

/** The page's origin from its address: `clauseo-page://localhost` or `http://clauseo-page.localhost`. A custom scheme's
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

/** Starts the frame in `win`. `fontsCss`: Clauseo's @font-face rules (fonts.css). */
export function startFrame(win: Window & typeof globalThis, fontsCss: string): void {
  const doc = win.document;
  const parent = win.parent;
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

  const heightNow = () => {
    const root = doc.documentElement;
    const body = doc.body;
    const h = Math.max(
      root.getBoundingClientRect().height,
      body === null ? 0 : body.getBoundingClientRect().bottom + win.scrollY,
    );
    return Math.min(LIMITS.heightMax, Math.max(1, Math.ceil(h)));
  };
  const tellHeight = () => {
    const px = heightNow();
    if (px === told) return;
    told = px;
    post("height", { px });
  };

  const onMessage = (e: MessageEvent) => {
    if (e.source !== parent) return;
    const d: unknown = e.data;
    if (!isMessage(d) || own(d, "nonce") !== nonce) return;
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
      write({ type, nonce, html, theme: theme as ViewTheme, lang: lang as ViewLang, tokens, mode });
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
    if (route.kind === "scroll") {
      const at = route.id === "" ? null : (doc.getElementById(route.id) ?? null);
      if (at === null) win.scrollTo(0, 0);
      else at.scrollIntoView({ block: "start" });
    } else if (route.kind === "link") {
      // the words it showed go too: the host asks first when they name another site, as for an answer's link
      const shown = (a.textContent ?? "").replace(/\s+/g, " ").trim();
      post("link", { url: route.url, text: cut(shown, LIMITS.linkTextMax) });
    } else if (route.kind === "open")
      post(
        "open",
        route.page === undefined ? { path: route.path } : { path: route.path, page: route.page },
      );
  };

  const listen = () => {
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
    const bridge: Bridge = {
      post: (type, fields) =>
        type === "problem" ? problem(String(fields["text"])) : post(type, fields),
    };
    Object.defineProperty(win, BRIDGE, { configurable: true, enumerable: false, value: bridge });
    doc.open();
    listen();
    doc.write(html);
    doc.close();
    const sizes = new win.ResizeObserver(() => tellHeight());
    sizes.observe(doc.documentElement);
    if (doc.body !== null) sizes.observe(doc.body);
  };

  win.addEventListener("message", onMessage);
  post("hello");
  hello = win.setInterval(() => post("hello"), HELLO_MS);
}
