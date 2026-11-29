// @vitest-environment happy-dom
// The frame's starter, in a window of its own: it says hello with a fresh nonce until the room loads it, takes a
// load only from its parent and only with its nonce, writes the cleaned page after the kit, and reports its height
// and ready; a theme message sets the lent tokens again. The page's own scripts may not keep anything or open a
// window: each try is a problem.
import { beforeAll, expect, test } from "vitest";
import { MARK, NONCE } from "./protocol.ts";
import { originOf, startFrame } from "./starter.ts";

type Happy = { happyDOM?: { setURL: (url: string) => void; settings: Record<string, unknown> } };

const posted: Record<string, unknown>[] = [];
const parentStub = {
  postMessage: (m: Record<string, unknown>) => void posted.push(m),
};

beforeAll(() => {
  const happy = (window as unknown as Happy).happyDOM;
  // the frame's own address, and nothing loaded from it: happy-dom reaches no network
  happy?.setURL("clauseo-page://localhost/frame");
  if (happy !== undefined) {
    happy.settings["disableJavaScriptFileLoading"] = true;
    happy.settings["disableCSSFileLoading"] = true;
    happy.settings["handleDisabledFileLoadingAsSuccess"] = true;
  }
  Object.defineProperty(window, "parent", { configurable: true, value: parentStub });
});

const types = () => posted.map((m) => m["type"]);
const settle = () => new Promise((r) => setTimeout(r, 30));
const say = (data: Record<string, unknown>, source: unknown = parentStub) =>
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { [MARK]: 1, ...data },
      source: source as MessageEventSource,
    }),
  );

test("the page's origin is put together from its address, as a custom scheme has none of its own", () => {
  expect(originOf("clauseo-page://localhost/frame")).toBe("clauseo-page://localhost");
  expect(originOf("http://clauseo-page.localhost/frame")).toBe("http://clauseo-page.localhost");
});

test("hello, then only the parent's load with the nonce writes the page, which reports its height and ready", async () => {
  startFrame(window as Window & typeof globalThis, '@font-face { src: url("/fonts/a.woff2"); }');
  expect(types()).toEqual(["hello"]);
  const nonce = String(posted[0]!["nonce"]);
  expect(nonce).toMatch(NONCE);
  const load = {
    type: "load",
    nonce,
    html: `<html><head><meta http-equiv="refresh" content="0;url=https://evil.example/"></head>
      <body><p id="p">Notice of 4 March</p><script>draw()</script></body></html>`,
    theme: "light",
    tokens: { "--primary": "#23201d", "--brand": "red" },
    lang: "en",
    mode: "live",
  };
  // another window's load, the wrong nonce, a bad theme: nothing is written
  say(load, window);
  say({ ...load, nonce: "fedcba9876543210fedcba9876543210" });
  say({ ...load, theme: "sepia" });
  expect(document.getElementById("p")).toBeNull();
  say(load);
  expect(document.getElementById("p")?.textContent).toBe("Notice of 4 March");
  expect(document.querySelector('meta[http-equiv="refresh"]')).toBeNull();
  expect(document.querySelector('style[data-clauseo="tokens"]')?.textContent).toBe(
    ":root:root:root{--primary:#23201d}",
  );
  // the token files' own words for the light: day, and night below
  expect(document.documentElement.dataset["theme"]).toBe("day");
  expect(document.head.innerHTML).toContain('href="clauseo-page://localhost/view/tokens.css"');
  expect(document.head.innerHTML).toContain('url("clauseo-page://localhost/fonts/a.woff2")');
  // a second load with the same nonce writes nothing more
  say({ ...load, html: "<p id='q'>again</p>" });
  expect(document.getElementById("q")).toBeNull();
  window.dispatchEvent(new Event("load"));
  await settle();
  expect(types()).toContain("ready");
  expect(types()).toContain("height");
  expect(posted.every((m) => m["nonce"] === nonce && m[MARK] === 1)).toBe(true);
  expect(document.body.innerHTML).toContain("<script>draw()</script>");
  // what the page's code would do (happy-dom runs no written script): its storage lasts only while it shows, and its
  // window.open opens nothing; each is a problem, never an error it can't catch
  window.localStorage.setItem("k", "v");
  expect(window.localStorage.getItem("k")).toBe("v");
  expect(window.open("https://evil.example/")).toBeNull();
  const problems = posted.filter((m) => m["type"] === "problem").map((m) => String(m["text"]));
  expect(problems.some((p) => p.includes("localStorage"))).toBe(true);
  expect(problems.some((p) => p.includes("open a window"))).toBe(true);
  // a theme message sets the tokens and the light again
  say({ type: "theme", nonce, theme: "dark", tokens: { "--primary": "#eee" }, lang: "hi" });
  expect(document.documentElement.dataset["theme"]).toBe("night");
  expect(document.documentElement.lang).toBe("hi");
  expect(document.querySelector('style[data-clauseo="tokens"]')?.textContent).toBe(
    ":root:root:root{--primary:#eee}",
  );
});

test("a link to a paper opens it, a web link goes up with its words, a place scrolls, and none navigates", () => {
  const nonce = String(posted[0]!["nonce"]);
  posted.length = 0;
  document.body.insertAdjacentHTML(
    "beforeend",
    `<a id="paper" href="Notice%20to%20the%20bank.pdf#page=3">Notice, p. 3</a>
     <a id="web" href="https://indiankanoon.org/doc/1/">The judgment</a>
     <a id="js" href="javascript:void(0)">nothing</a>`,
  );
  const click = (id: string) => {
    const e = new MouseEvent("click", { bubbles: true, cancelable: true });
    document.getElementById(id)!.dispatchEvent(e);
    return e.defaultPrevented;
  };
  expect([click("paper"), click("web"), click("js")]).toEqual([true, true, true]);
  expect(posted).toEqual([
    { [MARK]: 1, type: "open", nonce, path: "Notice to the bank.pdf", page: 3 },
    {
      [MARK]: 1,
      type: "link",
      nonce,
      url: "https://indiankanoon.org/doc/1/",
      text: "The judgment",
    },
  ]);
});
