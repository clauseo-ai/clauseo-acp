// @vitest-environment happy-dom
// The room's side of a sealed frame takes a message only from that frame's window, from an opaque origin, with the
// nonce it answered, inside every limit; an action only while the frame holds the focus, one in 800 ms. A hostile
// page's own messages (a load sent up, a prototype trick, a second hello) do nothing.
import { afterEach, expect, test } from "vitest";
import { LIMITS } from "../../view-frame/protocol.ts";
import { VIEW_TOKENS } from "../../view-frame/tokens.ts";
import { lentTokens, ViewBridge, type BridgeHost, type Look } from "./bridge.ts";

const NONCE = "0123456789abcdef0123456789abcdef";
const OTHER = "fedcba9876543210fedcba9876543210";
const LOOK: Look = { theme: "light", tokens: { "--primary": "#23201d" }, lang: "en" };

type Rig = {
  bridge: ViewBridge;
  frame: HTMLIFrameElement;
  win: { postMessage: (m: unknown, target: string) => void };
  sent: unknown[];
  calls: string[];
  clock: { now: number };
  /** A message as the window gets it: from the frame's window and "null" unless said otherwise. */
  say: (data: unknown, from?: { source?: unknown; origin?: string }) => void;
};

function rig(): Rig {
  // a focusable stand-in for the iframe, with a window of its own: happy-dom loads no frame
  const frame = document.createElement("div") as unknown as HTMLIFrameElement;
  frame.tabIndex = 0;
  document.body.append(frame);
  const sent: unknown[] = [];
  const win = { postMessage: (m: unknown) => void sent.push(m) };
  Object.defineProperty(frame, "contentWindow", { get: () => win });
  const calls: string[] = [];
  const clock = { now: 10_000 };
  const host: BridgeHost = {
    ready: () => calls.push("ready"),
    height: (px) => calls.push(`height ${px}`),
    open: (path, page) => calls.push(`open ${path}${page === undefined ? "" : ` p${page}`}`),
    link: (url, shown) => calls.push(`link ${url} ${shown ?? ""}`.trim()),
    ask: (text) => calls.push(`ask ${text}`),
    copy: (text) => calls.push(`copy ${text}`),
    problem: (text) => calls.push(`problem ${text}`),
    escape: () => calls.push("escape"),
  };
  const bridge = new ViewBridge(() => frame, host, { now: () => clock.now });
  const say: Rig["say"] = (data, from = {}) =>
    bridge.receive(
      new MessageEvent("message", {
        data,
        origin: from.origin ?? "null",
        source: (from.source ?? win) as MessageEventSource,
      }),
    );
  return { bridge, frame, win, sent, calls, clock, say };
}

const msg = (type: string, fields: Record<string, unknown> = {}) => ({
  clauseo_view: 1,
  type,
  nonce: NONCE,
  ...fields,
});

/** A rig whose frame has said hello and been loaded, and holds the focus. */
function loaded(): Rig {
  const r = rig();
  r.bridge.page("<p>Hi</p>", LOOK);
  r.say(msg("hello"));
  r.frame.focus();
  // happy-dom may not move the focus into an iframe: the room's check reads activeElement
  if (document.activeElement !== r.frame)
    Object.defineProperty(document, "activeElement", { configurable: true, get: () => r.frame });
  return r;
}

afterEach(() => {
  Reflect.deleteProperty(document, "activeElement");
  document.body.replaceChildren();
});

test("the first hello is answered with the page, the look and live mode, once", () => {
  const r = rig();
  r.say(msg("hello"));
  expect(r.sent).toEqual([]);
  r.bridge.page("<p>Hi</p>", LOOK);
  expect(r.sent).toEqual([
    { clauseo_view: 1, type: "load", nonce: NONCE, html: "<p>Hi</p>", ...LOOK, mode: "live" },
  ]);
  r.say(msg("hello"));
  r.say(msg("hello", { nonce: OTHER }));
  expect(r.sent).toHaveLength(1);
});

test("a relook goes only once the frame has its page, with the nonce it answered", () => {
  const r = rig();
  r.bridge.relook(LOOK);
  expect(r.sent).toEqual([]);
  r.bridge.page("<p/>", LOOK);
  r.say(msg("hello"));
  r.bridge.relook({ ...LOOK, theme: "dark" });
  expect(r.sent[1]).toEqual({
    clauseo_view: 1,
    type: "theme",
    nonce: NONCE,
    ...LOOK,
    theme: "dark",
  });
});

test("a message from another window, another origin or with another nonce does nothing", () => {
  const r = loaded();
  r.say(msg("ready"), { source: window });
  r.say(msg("ready"), { origin: "clauseo-page://localhost" });
  r.say(msg("ready"), { origin: "tauri://localhost" });
  r.say(msg("ready", { nonce: OTHER }));
  r.say(msg("ready", { nonce: "not-a-nonce" }));
  expect(r.calls).toEqual([]);
  r.say(msg("ready"));
  expect(r.calls).toEqual(["ready"]);
});

test("a message before the frame's hello does nothing, and a second hello takes no new nonce", () => {
  const r = rig();
  r.say(msg("ready"));
  expect(r.calls).toEqual([]);
  r.say(msg("hello"));
  r.say(msg("hello", { nonce: OTHER }));
  r.say(msg("ready", { nonce: OTHER }));
  expect(r.calls).toEqual([]);
});

test("every field over its limit, or of the wrong kind, is refused", () => {
  const r = loaded();
  const step = () => (r.clock.now += 1_000);
  r.say(msg("height", { px: 0 }));
  r.say(msg("height", { px: LIMITS.heightMax + 1 }));
  r.say(msg("height", { px: "300" }));
  r.say(msg("height", { px: Number.NaN }));
  r.say(msg("open", { path: "a".repeat(LIMITS.pathMax + 1) }));
  step();
  r.say(msg("open", { path: "" }));
  step();
  r.say(msg("open", { path: "Notice.pdf", page: 0 }));
  step();
  r.say(msg("open", { path: "Notice.pdf", page: 1.5 }));
  step();
  r.say(msg("open", { path: "Notice.pdf", page: LIMITS.pageMax + 1 }));
  step();
  r.say(msg("ask", { text: "x".repeat(LIMITS.askMax + 1) }));
  step();
  r.say(msg("ask", { text: "   " }));
  step();
  r.say(msg("copy", { text: "x".repeat(LIMITS.copyMax + 1) }));
  step();
  r.say(msg("link", { url: "javascript:alert(1)" }));
  step();
  r.say(msg("link", { url: "file:///etc/passwd" }));
  step();
  r.say(msg("link", { url: `https://example.com/${"a".repeat(LIMITS.urlMax)}` }));
  r.say(msg("problem", { text: "p".repeat(LIMITS.problemMax + 1) }));
  expect(r.calls).toEqual([]);
  r.say(msg("height", { px: 420.2 }));
  step();
  r.say(msg("open", { path: "Notice to the bank.pdf", page: 3 }));
  expect(r.calls).toEqual(["height 421", "open Notice to the bank.pdf p3"]);
});

test("an action needs the frame to hold the focus", () => {
  const r = rig();
  r.bridge.page("<p/>", LOOK);
  r.say(msg("hello"));
  r.say(msg("copy", { text: "4 March" }));
  r.say(msg("open", { path: "Notice.pdf" }));
  r.say(msg("ask", { text: "Draft the reply" }));
  r.say(msg("link", { url: "https://indiankanoon.org/" }));
  expect(r.calls).toEqual([]);
  // reports need no focus
  r.say(msg("height", { px: 300 }));
  expect(r.calls).toEqual(["height 300"]);
});

test("two actions within 800 ms: the second does nothing", () => {
  const r = loaded();
  r.say(msg("copy", { text: "one" }));
  r.clock.now += LIMITS.actionGapMs - 1;
  r.say(msg("copy", { text: "two" }));
  r.clock.now += 1;
  r.say(msg("ask", { text: "three" }));
  r.clock.now += 100;
  r.say(msg("link", { url: "https://example.com/", text: "Example" }));
  expect(r.calls).toEqual(["copy one", "ask three"]);
  r.clock.now += LIMITS.actionGapMs;
  r.say(msg("link", { url: "https://example.com/", text: "Example" }));
  expect(r.calls).toEqual(["copy one", "ask three", "link https://example.com/ Example"]);
});

test("a hostile page's tricks do nothing: a load sent up, a prototype's fields, a class instance, no mark", () => {
  const r = loaded();
  r.say(msg("load", { html: "<script>evil()</script>", theme: "light", tokens: {}, lang: "en" }));
  r.say(msg("theme", { theme: "dark", tokens: {}, lang: "en" }));
  // the fields on the prototype, never on the message
  const proto = { clauseo_view: 1, type: "copy", nonce: NONCE, text: "stolen" };
  r.say(Object.create(proto));
  r.say(JSON.parse(`{"clauseo_view":1,"type":"copy","nonce":"${NONCE}","__proto__":{"text":"x"}}`));
  class Fake {
    clauseo_view = 1;
    type = "ask";
    nonce = NONCE;
    text = "send it";
  }
  r.say(new Fake());
  r.say({ type: "ask", nonce: NONCE, text: "no mark" });
  r.say({ clauseo_view: "1", type: "ask", nonce: NONCE, text: "a string mark" });
  r.say([msg("ask", { text: "in an array" })]);
  r.say("ask");
  r.say(null);
  expect(r.calls).toEqual([]);
  expect(r.sent).toHaveLength(1);
});

test("escape and problems reach the room; a page that grows with its frame is held", () => {
  const r = loaded();
  r.say(msg("escape"));
  r.say(msg("problem", { text: "Script error: x is not defined (line 3)" }));
  expect(r.calls).toEqual(["escape", "problem Script error: x is not defined (line 3)"]);
  r.calls.length = 0;
  for (let i = 1; i <= 14; i += 1) {
    r.clock.now += 50;
    r.say(msg("height", { px: 300 + i * 100 }));
  }
  const heights = r.calls.filter((c) => c.startsWith("height"));
  expect(heights).toHaveLength(12);
  expect(r.calls.filter((c) => c.startsWith("problem"))).toHaveLength(1);
  // held: no growth, but it may still shrink
  r.say(msg("height", { px: 5_000 }));
  r.say(msg("height", { px: 200 }));
  expect(r.calls.at(-1)).toBe("height 200");
});

test("the lent tokens are read from the root as computed, every name on the list and only those", () => {
  const root = document.documentElement;
  root.style.setProperty("--primary", "#23201d");
  root.style.setProperty("--s3", "12px");
  root.style.setProperty("--not-lent", "red");
  const tokens = lentTokens(root);
  expect(tokens["--primary"]).toBe("#23201d");
  expect(tokens["--s3"]).toBe("12px");
  expect(Object.keys(tokens).every((k) => (VIEW_TOKENS as readonly string[]).includes(k))).toBe(
    true,
  );
  expect(tokens["--not-lent"]).toBeUndefined();
});
