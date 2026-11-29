// `window.clauseo`, what an interactive view's page may call (kit.ts puts it there). It takes the starter's handle
// once and hides it, so the page reaches the room only through these calls, each of which the room
// holds to its limits, to the frame having the focus and to one action in 800 ms (room/views/bridge.ts).
import { HI } from "@clauseo/components/lib/words-views.hi.ts";
import { diffInto, table, tabs, type KitWords, type TableOpts } from "./kit-dom.ts";
import { formatDate, lanes } from "./kit-text.ts";
import { BRIDGE, cut, LIMITS, type Bridge, type ViewLang, type ViewTheme } from "./protocol.ts";

export type Clauseo = {
  /** Opens a paper of the matter at its matter-relative path, at `page`, as an answer's link to it does. */
  open: (path: string, opts?: { page?: number }) => void;
  /** Puts `text` in the composer for the lawyer to send, or not. */
  ask: (text: string) => void;
  /** Copies `text`. */
  copy: (text: string) => void;
  readonly theme: ViewTheme;
  readonly lang: ViewLang;
  /** Hears each change of light, text size or language; gives back the call that stops it. */
  onTheme: (cb: (now: { theme: ViewTheme; lang: ViewLang }) => void) => () => void;
  table: (el: HTMLTableElement | string, opts?: TableOpts) => ReturnType<typeof table> | null;
  date: (iso: string, opts?: Intl.DateTimeFormatOptions) => string;
  lanes: typeof lanes;
  diff: typeof diffInto;
  tabs: (el: Element | string, first?: number) => ReturnType<typeof tabs> | null;
};

export function makeKit(win: Window): Clauseo {
  const doc = win.document;
  const handle = (win as unknown as Record<string, Bridge | undefined>)[BRIDGE];
  try {
    delete (win as unknown as Record<string, unknown>)[BRIDGE];
  } catch {
    // held fast: the page could reach the same calls through the kit anyway
  }
  const send: Bridge["post"] = (type, fields) => handle?.post(type, fields);
  const problem = (text: string) => send("problem", { text: cut(text, LIMITS.problemMax) });
  const langNow = (): ViewLang => (doc.documentElement.lang === "hi" ? "hi" : "en");
  const words = (): KitWords =>
    langNow() === "hi"
      ? { filter: HI.Filter, none: HI["No rows match."] }
      : { filter: "Filter", none: "No rows match." };
  const pick = <T extends Element>(el: T | string): T | null =>
    typeof el === "string" ? doc.querySelector<T>(el) : el;
  return {
    open: (path, opts) => {
      if (typeof path !== "string" || path === "" || path.length > LIMITS.pathMax)
        return problem("clauseo.open needs a paper's path inside the matter.");
      const page = opts?.page;
      if (page === undefined) return send("open", { path });
      if (!Number.isInteger(page) || page < 1 || page > LIMITS.pageMax)
        return problem("clauseo.open's page is a whole number from 1.");
      send("open", { path, page });
    },
    ask: (text) => {
      if (typeof text !== "string" || text.trim() === "" || text.length > LIMITS.askMax)
        return problem(`clauseo.ask takes words, at most ${LIMITS.askMax} characters.`);
      send("ask", { text });
    },
    copy: (text) => {
      if (typeof text !== "string" || text.length > LIMITS.copyMax)
        return problem(`clauseo.copy takes text, at most ${LIMITS.copyMax} characters.`);
      send("copy", { text });
    },
    get theme(): ViewTheme {
      return doc.documentElement.dataset["theme"] === "night" ? "dark" : "light";
    },
    get lang(): ViewLang {
      return langNow();
    },
    onTheme: (cb) => {
      const hear = (e: Event) =>
        cb((e as CustomEvent<{ theme: ViewTheme; lang: ViewLang }>).detail);
      win.addEventListener("clauseo:theme", hear);
      return () => win.removeEventListener("clauseo:theme", hear);
    },
    table: (el, opts = {}) => {
      const t = pick<HTMLTableElement>(el);
      if (t === null || t.tagName !== "TABLE") {
        problem("clauseo.table needs a <table>.");
        return null;
      }
      return table(t, opts, langNow(), words());
    },
    date: (iso, opts) => formatDate(iso, langNow(), opts),
    lanes,
    diff: diffInto,
    tabs: (el, first) => {
      const t = pick<Element>(el);
      if (t === null) {
        problem("clauseo.tabs needs the element that holds the tabs.");
        return null;
      }
      return tabs(t, first);
    },
  };
}
