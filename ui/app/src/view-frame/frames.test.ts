// @vitest-environment happy-dom
// No child frame in a view, by any route a page has: a frame's tag makes an inert element; a node holding a frame goes
// in without it (inside template contents too), and a frame itself not at all; markup is parsed inert and goes in
// without its frames; a frame element gives no window; window.frames and window.length show none; the page's own
// document.write writes nothing; and a page that replaces the built-ins the checks use changes nothing. The observer,
// the last guard, is frames-watch.test.ts's.
import { beforeAll, expect, test } from "vitest";
import { sealFrames } from "./frames.ts";

const problems: string[] = [];
// frames made before the seal, as the engine makes them: what stands in for a frame a route the seal can't see made
// (a test's DOM makes createElement's elements through createElementNS, which the seal replaces too)
const made = new Map<string, Element[]>();
for (const tag of ["iframe", "embed", "object"])
  made.set(
    tag,
    Array.from({ length: 24 }, () => document.createElement(tag)),
  );
const frameOf = (tag = "iframe"): Element => {
  const el = made.get(tag)?.pop();
  if (el === undefined) throw new Error(`no ${tag} left made before the seal`);
  expect(el.localName).toBe(tag);
  return el;
};
const rawAppend = (
  Node.prototype as unknown as { readonly appendChild: (this: Node, child: Node) => Node }
).appendChild;
let writePage: (html: string) => void = () => {};

beforeAll(() => {
  writePage = sealFrames(window as Window & typeof globalThis, (t) => problems.push(t));
});

const frames = () => document.querySelectorAll("iframe, frame, object, embed").length;
const host = () => {
  document.body.replaceChildren();
  const div = document.createElement("div");
  document.body.append(div);
  return div;
};

test("a frame's tag makes an inert element, by either constructor and in any case", () => {
  expect(document.createElement("iframe").localName).toBe("clauseo-no-frame");
  expect(document.createElement("IFRAME").localName).toBe("clauseo-no-frame");
  expect(document.createElement("object").localName).toBe("clauseo-no-frame");
  expect(document.createElementNS("http://www.w3.org/1999/xhtml", "embed").localName).toBe(
    "clauseo-no-frame",
  );
  expect(document.createElement("div").localName).toBe("div");
  expect(problems.length).toBeGreaterThan(0);
});

test("a frame made some other way is never inserted, by any of the node routes", () => {
  const div = host();
  const routes: [string, (f: Element) => void][] = [
    ["appendChild", (f) => div.appendChild(f)],
    ["insertBefore", (f) => div.insertBefore(f, null)],
    ["replaceChild", (f) => div.replaceChild(f, div.appendChild(document.createElement("i")))],
    ["append", (f) => div.append(f)],
    ["prepend", (f) => div.prepend(f)],
    ["before", (f) => div.before(f)],
    ["after", (f) => div.after(f)],
    ["replaceWith", (f) => div.appendChild(document.createElement("b")).replaceWith(f)],
    ["replaceChildren", (f) => div.replaceChildren(f)],
    ["insertAdjacentElement", (f) => div.insertAdjacentElement("beforeend", f)],
    ["a text's after", (f) => div.appendChild(document.createTextNode("x")).after(f)],
    [
      "a range's insertNode",
      (f) => {
        const r = document.createRange();
        r.selectNodeContents(div);
        r.insertNode(f);
      },
    ],
    ["the document's body's append", (f) => document.body.append(f)],
  ];
  for (const [route, put] of routes) {
    put(frameOf());
    expect(frames(), route).toBe(0);
  }
});

test("a node holding a frame goes in without it, template contents too", () => {
  const div = host();
  const outer = document.createElement("section");
  rawAppend.call(outer, frameOf());
  const tpl = document.createElement("template");
  rawAppend.call(tpl.content, frameOf("embed"));
  rawAppend.call(outer, tpl);
  div.append(outer);
  expect(document.body.contains(outer)).toBe(true);
  expect(frames()).toBe(0);
  expect(tpl.content.querySelector("embed")).toBeNull();
});

test("markup goes in without its frames, by every markup route", () => {
  const div = host();
  const routes: [string, () => void][] = [
    ["innerHTML", () => (div.innerHTML = '<p>a</p><iframe src="about:blank"></iframe>')],
    [
      "outerHTML",
      () => (div.appendChild(document.createElement("i")).outerHTML = "<iframe></iframe>"),
    ],
    ["insertAdjacentHTML", () => div.insertAdjacentHTML("beforeend", "<object data=x></object>")],
    [
      "a nested template",
      () => (div.innerHTML = "<template><template><iframe></iframe></template></template>"),
    ],
    [
      "a shadow root's innerHTML",
      () => (div.attachShadow({ mode: "open" }).innerHTML = "<iframe></iframe>"),
    ],
  ];
  for (const [route, put] of routes) {
    put();
    expect(frames(), route).toBe(0);
    expect(div.innerHTML, route).not.toMatch(/<(iframe|object)/);
  }
  expect(div.shadowRoot?.innerHTML ?? "").not.toContain("iframe");
  // markup with no frame goes in as written
  div.innerHTML = "<p class=x>4 March</p>";
  expect(div.innerHTML).toBe('<p class="x">4 March</p>');
});

test("a frame element gives no window or document and takes no address; frames and length show none", () => {
  const f = frameOf() as HTMLIFrameElement;
  expect(f.contentWindow).toBeNull();
  expect(f.contentDocument ?? null).toBeNull();
  f.src = "https://x.example/";
  f.srcdoc = "<p>x</p>";
  expect(f.getAttribute("src")).toBeNull();
  expect(f.getAttribute("srcdoc")).toBeNull();
  expect(window.length).toBe(0);
  expect(window.frames.length).toBe(0);
  expect((window.frames as unknown as Record<number, unknown>)[0]).toBeUndefined();
});

test("the page's own document.write writes nothing; the starter's goes through", () => {
  problems.length = 0;
  document.write("<iframe></iframe>");
  // (writeln where the engine has it)
  (document as { writeln?: (s: string) => void }).writeln?.("<p id=w>x</p>");
  expect(document.getElementById("w")).toBeNull();
  expect(problems.some((p) => p.includes("document.write"))).toBe(true);
  expect(typeof writePage).toBe("function");
});

test("a page that replaces the built-ins the checks use changes nothing", () => {
  const div = host();
  const saved = {
    qsa: Reflect.get(Element.prototype, "querySelectorAll") as Element["querySelectorAll"],
    every: Array.prototype.every,
    includes: Array.prototype.includes,
  };
  try {
    // what a page could do before its own frame: hide frames from a search, make every check pass
    Element.prototype.querySelectorAll = (() => []) as never;
    Array.prototype.every = (() => true) as never;
    Array.prototype.includes = (() => false) as never;
    const outer = document.createElement("section");
    rawAppend.call(outer, frameOf());
    div.append(outer);
  } finally {
    Element.prototype.querySelectorAll = saved.qsa;
    Array.prototype.every = saved.every;
    Array.prototype.includes = saved.includes;
  }
  expect(frames()).toBe(0);
});
