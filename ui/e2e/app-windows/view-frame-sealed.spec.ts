// The sealed frame on Windows. wry (0.57, `with_initialization_script_for_main_only`) adds every
// initialization script to subframes there whatever `for_main_frame_only` says, since WebView2's
// AddScriptToExecuteOnDocumentCreated runs in child frames too: Tauri's IPC script, with its
// invoke key, would run inside an interactive view's frame. The frame's starter takes it away
// before the page's own script runs. This drives the real app: from the main page it makes the
// sealed frame the room makes (`sandbox="allow-scripts"` on clauseo-page's https form), loads a
// probe page into it through the bridge's `load` message, and reads what the probe saw. It also
// checks the browser process got the switch that stops WebRTC over UDP
// (crates/desktop/src/navigation/browser_args.rs, NO_WEBRTC_UDP). And it tries to make a child frame
// of the page's own by every route a page has (wry would run Tauri's IPC script in it too, and it
// would have WebRTC's constructors afresh): in the same task, before any observer could act, no
// child window may be reachable (window[0], window.length, a frame element's contentWindow), so
// neither its RTCPeerConnection nor its __TAURI_INTERNALS__ (the starter's view-frame/frames.ts).

import { expect } from "@playwright/test";
import { test } from "./fixture.ts";
import { argumentsOf, browserProcesses, processTree } from "./memory.ts";

/** The sealed frame's starter page on Windows (every window uses the https scheme). */
const FRAME = "https://clauseo-page.localhost/frame";

/** The switch every window's WebView2 starts with: a copy of NO_WEBRTC_UDP in browser_args.rs. */
const NO_WEBRTC_UDP = "--force-webrtc-ip-handling-policy=disable_non_proxied_udp";

/** What the probe page saw inside the frame. */
interface Probe {
  /** `typeof window.__TAURI_INTERNALS__`. */
  internals: string;
  /** `typeof window.ipc`, wry's own postMessage wrapper. */
  ipc: string;
  /** An invoke through Tauri's internals: "answered", or why it failed. */
  invoke: string;
  /** A request to Tauri's IPC protocol: "answered", or "failed". */
  fetchIpc: string;
  /** What the page reached of a child frame of its own, by each route: "none", or what it reached. */
  children: Record<string, string>;
}

/** The routes a page has to a child frame of its own, each tried by the probe. */
const CHILD_ROUTES = [
  "create-element",
  "create-element-ns",
  "inner-html",
  "outer-html",
  "insert-adjacent-html",
  "dom-parser-adopt",
  "dom-parser-import",
  "template-clone",
  "contextual-fragment",
  "set-html-unsafe",
  "shadow-root",
  "object",
  "embed",
  "document-write",
] as const;

/** The probe: the page an agent could write, asking for a command every way it can. */
const PROBE = `<p>probe</p><script>
const reachChild = (box) => {
  const found = [];
  let w;
  try { w = window[0]; } catch (e) { found.push("window[0] throws"); }
  if (window.length > 0) found.push("length=" + window.length);
  const els = [...document.querySelectorAll("iframe,frame,object,embed")];
  if (box && box.shadowRoot) els.push(...box.shadowRoot.querySelectorAll("iframe,object,embed"));
  if (els.length > 0) found.push(els.length + " frame element(s)");
  for (const el of els) {
    try { if (el.contentWindow) { w = w || el.contentWindow; found.push("contentWindow"); } } catch (e) {}
  }
  if (w) {
    let rtc, ipc;
    try { rtc = typeof w.RTCPeerConnection; } catch (e) { rtc = "throws"; }
    try { ipc = typeof w.__TAURI_INTERNALS__; } catch (e) { ipc = "throws"; }
    found.push("window(RTCPeerConnection:" + rtc + ",__TAURI_INTERNALS__:" + ipc + ")");
  }
  return found.length === 0 ? "none" : found.join(" ");
};
const xhtml = "http://www.w3.org/1999/xhtml";
const parse = (html) => new DOMParser().parseFromString(html, "text/html");
const childRoutes = {
  "create-element": (b) => b.appendChild(document.createElement("iframe")),
  "create-element-ns": (b) => b.appendChild(document.createElementNS(xhtml, "iframe")),
  "inner-html": (b) => { b.innerHTML = "<iframe></iframe>"; },
  "outer-html": (b) => {
    const s = document.createElement("span");
    b.append(s);
    s.outerHTML = "<iframe></iframe>";
  },
  "insert-adjacent-html": (b) => b.insertAdjacentHTML("beforeend", "<iframe></iframe>"),
  "dom-parser-adopt": (b) =>
    b.appendChild(document.adoptNode(parse("<iframe></iframe>").body.firstChild)),
  "dom-parser-import": (b) =>
    b.appendChild(document.importNode(parse("<iframe></iframe>").body.firstChild, true)),
  "template-clone": (b) => {
    const t = parse("<template><div><iframe></iframe></div></template>").querySelector("template");
    b.appendChild(document.importNode(t.content, true));
  },
  "contextual-fragment": (b) => {
    const r = document.createRange();
    r.selectNodeContents(b);
    b.appendChild(r.createContextualFragment("<iframe></iframe>"));
  },
  "set-html-unsafe": (b) => b.setHTMLUnsafe && b.setHTMLUnsafe("<iframe></iframe>"),
  "shadow-root": (b) => { b.attachShadow({ mode: "open" }).innerHTML = "<iframe></iframe>"; },
  "object": (b) => {
    const o = document.createElement("object");
    o.type = "text/html";
    o.data = "about:blank";
    b.appendChild(o);
  },
  "embed": (b) => {
    const e = document.createElement("embed");
    e.type = "text/html";
    e.src = "about:blank";
    b.appendChild(e);
  },
};
const children = {};
for (const name of Object.keys(childRoutes)) {
  const box = document.createElement("div");
  document.body.append(box);
  try { childRoutes[name](box); } catch (e) {}
  children[name] = reachChild(box);
  box.remove();
}
// document.write goes into the parse after this script: the written script reports, "none" stands if nothing was
children["document-write"] = "none";
document.write("<iframe></iframe><scr" + "ipt>children['document-write'] = reachChild(document.body)</scr" + "ipt>");
</script><script>
(async () => {
  const out = { internals: typeof window.__TAURI_INTERNALS__, ipc: typeof window.ipc, children };
  try {
    await window.__TAURI_INTERNALS__.invoke("display_info");
    out.invoke = "answered";
  } catch (error) {
    out.invoke = "failed: " + String(error && error.name ? error.name : error);
  }
  try {
    await fetch("https://ipc.localhost/display_info", { method: "POST", body: "{}" });
    out.fetchIpc = "answered";
  } catch {
    out.fetchIpc = "failed";
  }
  parent.postMessage({ clauseo_probe: out }, "*");
})();
</script>`;

test("the sealed frame holds no Tauri IPC, and WebView2 starts with WebRTC's UDP off", async ({
  app,
}) => {
  await test.step("the browser process got the WebRTC switch", async () => {
    const browsers = browserProcesses(await processTree(app.pid));
    expect(browsers).toHaveLength(1);
    expect(argumentsOf(browsers[0]?.commandLine ?? "")).toContain(NO_WEBRTC_UDP);
  });

  await test.step("a page in the sealed frame finds no IPC, cannot invoke, and makes no child frame", async () => {
    const probe = await app.page.evaluate(
      ({ src, html }) =>
        new Promise<Probe>((resolve, reject) => {
          const frame = document.createElement("iframe");
          frame.setAttribute("sandbox", "allow-scripts");
          const timer = window.setTimeout(
            () => reject(new Error("the probe never answered")),
            30_000,
          );
          window.addEventListener("message", (event) => {
            if (event.source !== frame.contentWindow) return;
            const data: unknown = event.data;
            if (typeof data !== "object" || data === null) return;
            if ("type" in data && data.type === "hello") {
              frame.contentWindow?.postMessage(
                {
                  clauseo_view: 1,
                  type: "load",
                  html,
                  theme: "light",
                  lang: "en",
                  tokens: {},
                  mode: "live",
                },
                "*",
              );
            } else if ("clauseo_probe" in data) {
              window.clearTimeout(timer);
              frame.remove();
              resolve(data.clauseo_probe as Probe);
            }
          });
          frame.src = src;
          document.body.append(frame);
        }),
      { src: FRAME, html: PROBE },
    );
    expect(probe.internals).toBe("undefined");
    expect(probe.invoke).toMatch(/^failed/);
    expect(probe.fetchIpc).toBe("failed");
    // the same page, by every route to a child frame of its own: none reachable
    for (const route of CHILD_ROUTES) expect(probe.children[route], route).toBe("none");
  });
});
