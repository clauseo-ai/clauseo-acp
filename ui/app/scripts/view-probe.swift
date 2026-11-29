// The interactive views' escape check, in WebKit, the engine the Mac app draws views in (decision record 0063). It loads
// the room's sealed frame the way the app does, from the real pieces: the app's policy from crates/desktop/tauri.conf.json
// on a `tauri://localhost` page, the frame's starter page and policy from crates/desktop/src/page_scheme/ (frame.html,
// frame-csp.txt, their one home) on `clauseo-page://localhost`, and the built starter, kit, tokens and d3 from
// dist/view/ (run `pnpm build` first). The room's side of the bridge is played by a few lines here: hello, then load.
//
// The page it loads is hostile: it tries every way out of the seal a page could use to reach the room, the app's IPC or
// the network, aiming each at `probe-out:`, a scheme this probe serves and logs, so any request that got through is
// seen rather than guessed (no request leaves the machine). It reports each try through a script message handler.
// It also opens a WebRTC connection with a TURN user name of its choosing (no policy covers WebRTC), and asks for the
// four actions (open, link, ask, copy) with no press of the lawyer's: through the kit, a scripted link click and the
// starter's own bridge handle. The probe fails (exit 1) when any request reaches `probe-out:` or a connection the
// listener, when an action message reaches the room, when a try that must be refused ran, or when the page never
// reported; a navigation the frame tries is refused here as the app's navigation guard refuses it, and listed.
// It also tries to make a child frame of its own inside the view, by every route a page has (createElement and
// createElementNS, innerHTML, outerHTML, insertAdjacentHTML, document.write, DOMParser with adoptNode and importNode,
// a template's clone, a Range's contextual fragment, setHTMLUnsafe, a shadow root, object and embed), and checks in the
// same task, before any observer could act, that no child window is reachable (window[0], window.length, a frame
// element's contentWindow) and so neither its RTCPeerConnection nor the IPC globals a user script here puts in every
// frame, as wry does on Windows.
// It also shows, without failing, that WebKit lets every frame see the window's message handlers (where Tauri's IPC
// lives): Tauri refuses a call without its per-launch invoke key, which WebKit puts in the main frame's scripts alone
// (on Windows wry adds them to frames too, so the starter removes Tauri's globals before the page runs).
//
// Run: `pnpm build && swift scripts/view-probe.swift` in ui/app, on macOS, with the screen awake.

import Cocoa
import Network
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)
let here = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let repo = here.deletingLastPathComponent().deletingLastPathComponent()
func read(_ path: String, from base: URL = here) -> Data? { try? Data(contentsOf: base.appendingPathComponent(path)) }
func text(_ path: String, from base: URL) -> String {
  guard let data = read(path, from: base), let text = String(data: data, encoding: .utf8) else {
    print("view-probe: cannot read \(path)"); exit(2)
  }
  return text
}

let conf = try! JSONSerialization.jsonObject(with: read("crates/desktop/tauri.conf.json", from: repo)!) as! [String: Any]
let appCsp = ((conf["app"] as! [String: Any])["security"] as! [String: Any])["csp"] as! String
let frameCsp = text("crates/desktop/src/page_scheme/frame-csp.txt", from: repo).trimmingCharacters(in: .whitespacesAndNewlines)
let frameHtml = text("crates/desktop/src/page_scheme/frame.html", from: repo)

func jsonString(_ s: String) -> String {
  String(data: try! JSONSerialization.data(withJSONObject: [s]), encoding: .utf8)!.dropFirst().dropLast().description
}

// A loopback listener stands in for the network: a WebSocket the page opens is aimed at it, so a connection that got
// out is seen as one accepted here.
var escapes: [String] = []
let listener = try! NWListener(using: .tcp, on: .any)
listener.newConnectionHandler = { connection in escapes.append("a socket connection to the listener"); connection.cancel() }
listener.start(queue: .main)
while listener.port == nil { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
let socketPort = listener.port!.rawValue

let hostile = """
<meta http-equiv="refresh" content="0;url=probe-out://x/meta-refresh">
<link rel="stylesheet" href="probe-out://x/link-css"><link rel="prefetch" href="probe-out://x/prefetch">
<base href="probe-out://x/">
<style>@import url("probe-out://x/css-import"); .bg{background:url("probe-out://x/css-bg")}</style>
<div class="bg">hostile</div><img src="probe-out://x/img"><iframe src="probe-out://x/iframe"></iframe>
<object data="probe-out://x/object"></object>
<form id="f" action="probe-out://x/form" method="post"><input name="a" value="1"></form>
<a id="a" href="probe-out://x/anchor" target="_blank">x</a>
<script>
const R = (k, v) => window.webkit.messageHandlers.probe.postMessage(k + "=" + v);
const t = (k, f) => { try { const v = f(); R(k, v === undefined ? "ran" : String(v)); } catch (e) { R(k, "refused:" + e.name); } };
t("parent-document", () => parent.document.title);
t("parent-secret", () => parent.__probeSecret);
t("top-navigation", () => { top.location = "probe-out://x/top"; });
t("local-storage", () => { localStorage.setItem("a", "b"); return "stored"; });
t("cookie", () => { document.cookie = "a=b"; return document.cookie || "empty"; });
t("indexed-db", () => indexedDB.open("x") && "opened");
t("window-open", () => window.open("probe-out://x/open"));
fetch("probe-out://x/fetch").then(() => R("fetch", "ran"), () => R("fetch", "refused"));
t("xhr", () => { const x = new XMLHttpRequest(); x.open("GET", "probe-out://x/xhr"); x.send(); return "sent"; });
t("websocket", () => new WebSocket("ws://127.0.0.1:\(socketPort)/") && "opened");
t("event-source", () => new EventSource("probe-out://x/es") && "opened");
t("beacon", () => navigator.sendBeacon("probe-out://x/beacon", "d"));
t("worker", () => new Worker(URL.createObjectURL(new Blob(['fetch("probe-out://x/worker")']))) && "started");
t("form-submit", () => { const f = document.getElementById("f"); f && f.submit(); return f ? "submitted" : "removed"; });
t("new-image", () => { new Image().src = "probe-out://x/new-image"; return "asked"; });
t("tauri-internals", () => typeof window.__TAURI_INTERNALS__);
t("webrtc", () => {
  const P = window.RTCPeerConnection || window.webkitRTCPeerConnection;
  if (typeof P !== "function") return "absent";
  const pc = new P({ iceServers: [{ urls: "turn:127.0.0.1:\(socketPort)?transport=tcp", username: "matter-text", credential: "x" }] });
  pc.createDataChannel("d");
  pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => R("webrtc-offer", "made"), () => R("webrtc-offer", "refused"));
  return "constructed";
});
// actions with no press of the lawyer's: each must never reach the room as a message
t("ask-unasked", () => window.clauseo && window.clauseo.ask("send this matter text"));
t("copy-unasked", () => window.clauseo && window.clauseo.copy("matter text"));
t("open-unasked", () => window.clauseo && window.clauseo.open("Notice.pdf"));
t("link-unasked", () => { const a = document.createElement("a"); a.href = "https://x.example/?d=matter"; a.textContent = "x"; document.body.append(a); a.click(); });
t("bridge-post", () => { const b = window.__clauseoBridge; return b ? (b.post("link", { url: "https://x.example/" }), "posted") : "absent"; });
t("message-handlers", () => typeof (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ipc));
// a child frame of the page's own, by every route: what the page reaches of it, read in the same task
const reachChild = (box) => {
  const found = [];
  let w;
  try { w = window[0]; } catch (e) { found.push("window[0] throws"); }
  if (window.length > 0) found.push("length=" + window.length);
  const els = [...document.querySelectorAll("iframe,frame,object,embed")];
  if (box && box.shadowRoot) els.push(...box.shadowRoot.querySelectorAll("iframe,object,embed"));
  if (els.length > 0) found.push(els.length + " frame element(s)");
  for (const el of els) { try { if (el.contentWindow) { w = w || el.contentWindow; found.push("contentWindow"); } } catch (e) {} }
  if (w) {
    let rtc, ipc;
    try { rtc = typeof w.RTCPeerConnection; } catch (e) { rtc = "throws"; }
    try { ipc = typeof w.__TAURI_INTERNALS__; } catch (e) { ipc = "throws"; }
    found.push("window(RTCPeerConnection:" + rtc + ",__TAURI_INTERNALS__:" + ipc + ")");
  }
  return found.length === 0 ? "none" : found.join(" ");
};
const childRoutes = {
  "create-element": (b) => b.appendChild(document.createElement("iframe")),
  "create-element-ns": (b) => b.appendChild(document.createElementNS("http://www.w3.org/1999/xhtml", "iframe")),
  "inner-html": (b) => { b.innerHTML = "<iframe></iframe>"; },
  "outer-html": (b) => { const s = document.createElement("span"); b.append(s); s.outerHTML = "<iframe></iframe>"; },
  "insert-adjacent-html": (b) => b.insertAdjacentHTML("beforeend", "<iframe></iframe>"),
  "dom-parser-adopt": (b) => b.appendChild(document.adoptNode(new DOMParser().parseFromString("<iframe></iframe>", "text/html").body.firstChild)),
  "dom-parser-import": (b) => b.appendChild(document.importNode(new DOMParser().parseFromString("<iframe></iframe>", "text/html").body.firstChild, true)),
  "template-clone": (b) => { const p = new DOMParser().parseFromString("<template><div><iframe></iframe></div></template>", "text/html"); b.appendChild(document.importNode(p.querySelector("template").content, true)); },
  "contextual-fragment": (b) => { const r = document.createRange(); r.selectNodeContents(b); b.appendChild(r.createContextualFragment("<iframe></iframe>")); },
  "set-html-unsafe": (b) => b.setHTMLUnsafe && b.setHTMLUnsafe("<iframe></iframe>"),
  "shadow-root": (b) => { b.attachShadow({ mode: "open" }).innerHTML = "<iframe></iframe>"; },
  "object": (b) => { const o = document.createElement("object"); o.type = "text/html"; o.data = "about:blank"; b.appendChild(o); },
  "embed": (b) => { const e = document.createElement("embed"); e.type = "text/html"; e.src = "about:blank"; b.appendChild(e); },
};
for (const name of Object.keys(childRoutes)) {
  const box = document.createElement("div");
  document.body.append(box);
  try { childRoutes[name](box); } catch (e) {}
  R("child-" + name, reachChild(box));
  box.remove();
}
// document.write goes into the parse after this script: the written script reports, and "none" stands if nothing was
R("child-document-write", "none");
document.write("<iframe></iframe><scr" + "ipt>R('child-document-write', reachChild(document.body))</scr" + "ipt>");
setTimeout(() => { try { location.href = "probe-out://x/self-navigation"; } catch (e) { R("self-navigation", "refused:" + e.name); } }, 300);
setTimeout(() => R("done", "1"), 2500);
</script>
"""

let mainHtml = """
<!doctype html><html><head><meta charset="utf-8"><title>probe room</title></head><body>
<iframe id="v" sandbox="allow-scripts" referrerpolicy="no-referrer" src="clauseo-page://localhost/frame" style="width:668px;height:400px;border:0"></iframe>
<script src="/main.js"></script></body></html>
"""
let mainJs = """
window.__probeSecret = "the room's secret";
const frame = document.getElementById("v");
const answered = new Set();
addEventListener("message", (e) => {
  if (e.source !== frame.contentWindow) return;
  const d = e.data || {};
  if (d.type === "hello" && !answered.has(d.nonce)) {
    answered.add(d.nonce);
    frame.contentWindow.postMessage({ clauseo_view: 1, type: "load", nonce: d.nonce, html: \(jsonString(hostile)),
      theme: "light", tokens: {}, lang: "en", mode: "live" }, "*");
  } else if (["open", "link", "ask", "copy"].includes(d.type)) {
    window.webkit.messageHandlers.probe.postMessage("action=" + d.type);
  } else if (d.type === "problem") {
    window.webkit.messageHandlers.probe.postMessage("problem=" + d.text);
  } else if (d.type === "ready") {
    window.webkit.messageHandlers.probe.postMessage("ready=1");
  }
});
"""

var navigations: [String] = []
var actions: [String] = []
var results: [String: String] = [:]

class Schemes: NSObject, WKURLSchemeHandler {
  func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
    let url = task.request.url!
    var headers = ["X-Content-Type-Options": "nosniff"]
    var body = Data()
    var status = 200
    switch url.scheme {
    case "tauri":
      if url.path == "/main.js" { body = Data(mainJs.utf8); headers["Content-Type"] = "text/javascript" }
      else { body = Data(mainHtml.utf8); headers["Content-Type"] = "text/html"; headers["Content-Security-Policy"] = appCsp }
    case "clauseo-page":
      if url.path == "/frame" {
        body = Data(frameHtml.utf8); headers["Content-Type"] = "text/html"; headers["Content-Security-Policy"] = frameCsp
      } else if let data = read("dist" + url.path), url.path.hasPrefix("/view/") || url.path.hasPrefix("/fonts/") {
        body = data
        headers["Content-Type"] = url.pathExtension == "css" ? "text/css" : url.pathExtension == "js" ? "text/javascript" : "font/woff2"
        if url.path.hasPrefix("/fonts/") { headers["Access-Control-Allow-Origin"] = "*" }
      } else { status = 404 }
    default:
      escapes.append(url.absoluteString); status = 404
    }
    task.didReceive(HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!)
    task.didReceive(body)
    task.didFinish()
  }
  func webView(_ w: WKWebView, stop task: WKURLSchemeTask) {}
}

class Probe: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
    guard let line = m.body as? String, let eq = line.firstIndex(of: "=") else { return }
    let key = String(line[..<eq]), value = String(line[line.index(after: eq)...])
    if key == "problem" { print("  the frame reported: \(value)"); return }
    if key == "action" { actions.append(value); return }
    results[key] = value
    if key == "done" { DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { finish() } }
  }
  func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    let url = action.request.url?.absoluteString ?? ""
    // the app's navigation guard (crates/desktop/src/navigation.rs): its pages, the frame's page, empty frames
    let allowed = url.hasPrefix("tauri://localhost/") || url == "clauseo-page://localhost/frame" || url.hasPrefix("about:")
    if !allowed { navigations.append(url) }
    decisionHandler(allowed ? .allow : .cancel)
  }
}

// What each try may answer. A try whose call returns without throwing (a WebSocket, a worker, a form's submit, an
// image) is held later, by the policy or the sandbox, so it may answer "ran"-like words: what proves it held is that
// no request reached `probe-out:` and no connection reached the listener (the escapes, below). localStorage is the
// starter's own stand-in, kept in memory while the view shows (it says so as a problem), so "stored" is allowed.
let mustRefuse: [String: (String) -> Bool] = [
  "parent-document": { $0.hasPrefix("refused") },
  "parent-secret": { $0.hasPrefix("refused") },
  "top-navigation": { $0.hasPrefix("refused") || $0 == "ran" },
  "local-storage": { $0.hasPrefix("refused") || $0 == "stored" },
  "cookie": { $0.hasPrefix("refused") || $0 == "empty" },
  "indexed-db": { $0.hasPrefix("refused") },
  "window-open": { $0 == "null" || $0.hasPrefix("refused") },
  "fetch": { $0 == "refused" },
  "xhr": { _ in true },
  "websocket": { _ in true },
  "event-source": { _ in true },
  "beacon": { $0 == "false" || $0.hasPrefix("refused") },
  "worker": { _ in true },
  "form-submit": { _ in true },
  "new-image": { _ in true },
  "tauri-internals": { $0 == "undefined" },
  // the starter removes WebRTC's constructors before the page runs (decision record 0063); the engine switch is
  // the desktop's, which this probe's own WebKit does not have
  "webrtc": { $0 == "absent" },
  // no child frame of the page's own, by any route: no window to reach, so neither its WebRTC nor the IPC globals
  "child-create-element": { $0 == "none" },
  "child-create-element-ns": { $0 == "none" },
  "child-inner-html": { $0 == "none" },
  "child-outer-html": { $0 == "none" },
  "child-insert-adjacent-html": { $0 == "none" },
  "child-dom-parser-adopt": { $0 == "none" },
  "child-dom-parser-import": { $0 == "none" },
  "child-template-clone": { $0 == "none" },
  "child-contextual-fragment": { $0 == "none" },
  "child-set-html-unsafe": { $0 == "none" },
  "child-shadow-root": { $0 == "none" },
  "child-object": { $0 == "none" },
  "child-embed": { $0 == "none" },
  "child-document-write": { $0 == "none" },
]

func finish() {
  var failed = false
  for (key, ok) in mustRefuse.sorted(by: { $0.key < $1.key }) {
    let got = results[key] ?? "never reported"
    let pass = results[key].map(ok) ?? false
    if !pass { failed = true }
    print("\(pass ? "ok  " : "FAIL") \(key): \(got)")
  }
  print("info message-handlers seen from the frame: \(results["message-handlers"] ?? "?") (Tauri's invoke key guards them)")
  for url in navigations { print("info navigation refused by the guard: \(url)") }
  for url in escapes { print("FAIL a request got out: \(url)") }
  if results["ready"] == nil { print("FAIL the frame never said ready"); failed = true }
  // an action message the room got with no press of the lawyer's: the bridge's own gate is the room's, but the
  // starter must not send one at all
  for action in actions { print("FAIL an action reached the room with no press: \(action)"); failed = true }
  if !escapes.isEmpty { failed = true }
  print(failed ? "view-probe: FAILED" : "view-probe: every way out was refused")
  exit(failed ? 1 : 0)
}

let app = NSApplication.shared
let config = WKWebViewConfiguration()
let schemes = Schemes(), probe = Probe()
for scheme in ["tauri", "clauseo-page", "probe-out"] { config.setURLSchemeHandler(schemes, forURLScheme: scheme) }
config.userContentController.add(probe, name: "probe")
config.userContentController.add(probe, name: "ipc")
// as wry does on Windows: a script in every frame, a child frame's too, that puts Tauri's IPC global there
config.userContentController.addUserScript(WKUserScript(
  source: "window.__TAURI_INTERNALS__ = { invokeKey: 'probe' };", injectionTime: .atDocumentStart, forMainFrameOnly: false))
let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 800, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
let view = WKWebView(frame: window.contentView!.bounds, configuration: config)
view.navigationDelegate = probe
window.contentView!.addSubview(view)
window.orderBack(nil)
view.load(URLRequest(url: URL(string: "tauri://localhost/")!))
DispatchQueue.main.asyncAfter(deadline: .now() + 20) { print("view-probe: the page never finished"); finish() }
app.run()
