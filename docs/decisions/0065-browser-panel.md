# 0065: The browser panel

## Context

The agent's browser (decision records 0029 and 0060: agent-browser behind `clauseo-mcp`'s browser
guard, Chromium over a `DevTools` pipe) runs headless and unseen. Many sites a lawyer's agent
visits need the lawyer at some point: a sign-in, a one-time code, a captcha, a payment, a
question the page asks. The lawyer could not see the browser, and nothing let them act in it, so
the agent had to stop, or ask for a password or a card number in the chat, which then lives in
the transcript. A visible Chrome window (`headed`) was tried as a stopgap and is not shipped.

What forced the shape:

- macOS webviews are `WKWebView`, with no `DevTools` protocol, so the agent's browser stays
  Chromium, and the window can only show pictures of it. The guard alone holds the browser's
  pipe (0060), so the pictures and the lawyer's input go through the guard.
- The guard runs under the agent (an MCP server the agent starts), not in the app, so it needs a
  way to the host: a loopback relay with a token file, as the interactive views' relay (0063).
- Frames are JPEGs of up to a few hundred kilobytes, several a second. The window's
  `ipc::Channel` carries 8 KB messages under a byte cap (0019); Tauri events reach every
  webview. Neither may carry them.
- Chrome 157's `--headless=new` differs from a visible Chrome, as a page sees it, in its user
  agent (`HeadlessChrome/157.0.0.0`) and its screen (800 x 600); client hints, `webdriver`,
  plugins and permissions already match (measured on this Mac, 2026-12-03). Some sites' bot
  protection refuses the headless user agent.
- Some pages load scripts that leave the page once a `DevTools` client sends `Runtime.enable`.
  agent-browser sends it on every page session.
- Some sites allow one tab per sign-in: a second tab breaks the first session. Nothing Clauseo
  does may open a tab on its own.

## Decision

### The guard (`crates/mcp/src/browser_guard/panel/`)

- **Its own sessions.** At each browser start, before agent-browser connects, the guard opens a
  session on the browser target (`Target.attachToBrowserTarget`), so the root session's
  `attachedToTarget` for it reaches no client. Through it, `Target.setDiscoverTargets` (pages
  only) names every page, and the guard attaches to each (`Target.attachToTarget`, flat). Every
  message on these sessions goes to the guard alone, and agent-browser's commands on them, or
  naming one, are refused (`devtools/routes.rs`). On each page session the guard enables `Page`
  and focus emulation. It never sends `Runtime.enable`, `Target.setAutoAttach`,
  `Target.createTarget` or `Target.activateTarget`.
- **Frames.** Only the watched tab is cast (`Page.startScreencast`, JPEG, quality 70, at most
  1600 px), and only while a window watches. Each frame is acknowledged once it has gone to the
  host, so a slow window slows the cast. The watched tab is the first page, then a pop-up its
  page opens; when that closes, the page that opened it.
- **Input.** The lawyer's events (mouse, wheel, keys with their text, text, input-method
  composition) are checked field by field and rebuilt as `Input.dispatchMouseEvent`,
  `dispatchKeyEvent`, `insertText` and `imeSetComposition` on the watched page's session
  (`panel/input.rs`), only while the lawyer holds the browser.
- **Size.** While the lawyer holds the browser over the whole window, the window asks for the
  watched tab to be laid out at the size of the box that shows it (`size`, held to 240 to 2560
  CSS pixels), so the page fills the window instead of a 1280 by 720 picture scaled into it. The
  guard sets `Emulation.setDeviceMetricsOverride` on its own session of that tab and moves it with
  the watched tab. Chrome ends every session's override when any one clears its own (tried on
  Chrome 157: another session's 1280 by 520 came back as the window's 1280 by 633), so before it
  first sets one the guard reads the page's size (`Page.getLayoutMetrics`), and at Hand back it
  clears its own and lays the page out at that size again, waiting for both answers before the
  agent hears the hand back.
- **Dialogs.** `Page.javascriptDialogOpening` reaches the guard's sessions as agent-browser's;
  agent-browser accepts alerts and `beforeunload` itself. A confirm or prompt brings the panel
  forward, and the lawyer's answer goes as `Page.handleJavaScriptDialog`.
- **Who holds it** (`panel/control.rs`). The agent, or the lawyer. The guard adds one MCP tool,
  `agent_browser_ask_lawyer { reason }`: it hands the browser to the lawyer and waits up to 50 s
  for Hand back, answering "the lawyer handed the browser back" with the page's title and
  address (and that earlier references may be stale), or "still with the lawyer, call again";
  no client's tool timeout can cut it short. The panel's Take over hands it over unasked. While
  the lawyer holds it, the agent's other browser tools get "the lawyer is using the browser",
  but the URL, the title and the tab list, and the idle stop waits.
- **Runtime.** `routes.rs` answers agent-browser's `Runtime.enable` and `Runtime.disable` itself,
  with an empty result, and notes the sessions that asked. Runtime goes on, for those sessions
  and from then on, only when the agent calls agent-browser's console or errors tool
  (`panel::RUNTIME_TOOLS`); neither is on the guard's tool list today, so it stays off.
  agent-browser uses no Runtime event but in its recordings and console tools, and every
  real-Chrome test passes with the gate.
- **The look** (`chrome/look.rs`). `--user-agent` is a visible Chrome's reduced user agent for the
  same major version on this OS (Edge's token added for Edge), the major read from the browser's
  files before it starts; `--screen-info={1920x1080}`. Nothing else is changed.
- **What the lawyer types is kept from the agent** (`panel/typed.rs`). The guard holds the text
  of the field being typed in, in memory. Any key that may move the caret or select (arrows,
  Home, End, Delete, a Command or Control shortcut), a click, Enter or Tab ends that run (a
  modifier or dead key pressed alone does not); a run
  of four or more characters then joins the redactor that already takes the relay's secret and
  the proxy's password out of everything agent-browser sends the agent (`relay/redact.rs`),
  whole and in any case, with its JSON form and, for digits, grouped by four. The run still
  being typed is taken out of every reply too, and a prompt's answer joins the redactor. Past
  200 runs the oldest is forgotten, never the newest.

### The host (`crates/host/src/browser_panel/`)

- One relay per launch whose session gets the `browser` entry, opened on the launch-prep thread
  (`actor/turn/launch_checks/panel.rs`) only when the host has a `PanelHub`
  (`HostConfig::with_browser_panels`, the desktop's). Its port and the token file's path are the
  entry's `CLAUSEO_PANEL` and `CLAUSEO_PANEL_TOKEN_FILE`; with no relay the entry drops both and
  keeps the browser. The guard reads the file once and deletes it; no child sees either
  variable.
- The wire (`wire.rs`, with the guard's copy kept equal by a test): a kind byte, a 4-byte length,
  then JSON or a frame (its metadata and the JPEG). The first message is the hello, JSON of at
  most 1 KiB, whole within 2 s on the host's clock, with the token, compared by SHA-256. The
  answer carries a fresh resume secret; once a guard has connected, a hello must carry one of the
  last two (so a lost answer locks no guard out), so the guard can reconnect and nothing else that read the token can take its place. The
  token file is removed at the session's end if the guard never took it.
- `PanelHub` keeps, in memory only, each thread's latest state (its known fields, cut short)
  and frame, and passes the window's asks (`watch`, `take`, `give`, `tab`, `dialog`, `nav`,
  `size`, `input`; one per message, at most 64 KiB) to the thread's guard. A newer launch's panel takes
  a thread's place; an older one's end leaves it alone. Nothing reaches the host thread, the
  event log, the store, a receipt or a log line.

### The desktop (`crates/desktop/src/browser_scheme.rs`)

A custom URI scheme, `clauseo-browser`, registered with
`register_asynchronous_uri_scheme_protocol`: no plugin, no command, no permission. It answers the
`main` webview alone, and a request only when its `Origin` is exactly the app's
(`tauri://localhost`, `https://tauri.localhost`, or a development build's `devUrl`): an
interactive view's frame (origin `null`) and every other window are refused.
`GET /state?after=n` and `GET /frame?thread=<id>&after=n` are long polls (25 s), on the async
runtime, never a blocked thread; `POST /send?thread=<id>` takes one ask. The app's CSP adds
`clauseo-browser:` and `https://clauseo-browser.localhost` to `connect-src` only.

### The room (`ui/app/src/room/browser/`)

The open conversation's browser is a Browser tab of the right-hand pane while it runs. When the
agent asks for the lawyer, nothing comes forward on its own: a card above the composer says what
the agent asked, with a live picture of the page, its site and that the agent can't see what is
typed there, and Open the browser brings it over the whole window. The composer's working line
says "Waiting for you in the browser.", the Browser tab and the papers' toggle carry the court
yellow dot, and the rail shows another conversation or matter whose browser waits as it shows a
question. Only a question the page asks that only a person answers (a confirm or a prompt) opens
the browser over the window on its own; it stands over the whole window in the page's body, so a
hidden pane never hides it. Over the window: a row beside the window's controls (back
to the conversation, the address with the site first and a padlock for https, Back, Forward and
Reload), the request (Not now, which leaves the browser the lawyer's and the card standing, and
Done, carry on, which hands it back), and the page as large as the window allows, its edge court
yellow while it is the lawyer's. The pane draws each frame on a canvas; while the lawyer holds the
browser, a textarea that never shows takes the keys (a character key with its text, other keys
alone, an input method's composition and commit, a paste as text) and the canvas the mouse and
wheel, mapped to the page's CSS pixels; the pointer is captured, so a drag released past the
picture's edge still releases. Command or Control with Escape, or F6, leaves the page for the
panel's own buttons. Asks and input to one thread go in one queue, in order, so Hand back never
overtakes the last keys typed. Done, carry on (Hand back) gives the room back.

## Consequences

- New doors (`docs/threat-model.md`): the scheme, answering the main window's own origin only;
  the relay, loopback with a per-launch token. The lawyer's input reaches the page only through
  the guard's checks, and only while the lawyer holds the browser.
- Nothing new is stored. Frames, page titles and addresses, and the lawyer's input pass through
  memory. Chrome's profile already has password saving and autofill off (`logon.rs`,
  `quiet.rs`) and is deleted with the run.
- Limits: a screenshot the agent takes after the hand back shows what the page shows (a
  displayed card number, say); a page that shows the typed text in another form is not matched.
  agent-browser makes a new tab its own active tab, so after the lawyer opens one the agent works
  in it until it switches back. A three-digit code (a card's CVV) is not redacted: so short a
  run would take ordinary numbers out of every page the agent reads. The card and the panel are
  the open conversation's only; a browser that needs the lawyer in another conversation shows on
  the rail as a question and opens when the lawyer goes there, and the agent's ask waits. While
  the lawyer holds the browser over the window the page is laid out at the window's size, so a
  page the agent reads right after the hand back may reflow to its own size again; the guard puts
  back the page's width and height, not a scale factor or mobile emulation the agent set itself.
  Over the whole window the browser stands above the room's toasts. The lawyer's
  hold ends only with Hand back or the browser's stop. A desktop window from 640 to 999 px wide
  has no column for the pane: the Browser tab, with the documents, opens as a panel over the
  conversation from the papers' toggle (`responsive.css`, pane-over). While the panel fills the window the room
  behind it stays in the tab order.
- No JS-visible effect of `Runtime.enable` was found in Chrome 157 (the stack, element-id, getter
  and timing probes were tried), so the gate is tested at the routing level, not against a page.
- A later change must keep: the guard's sessions its own; no tab opened or activated by the
  guard; input only while the lawyer holds the browser; the scheme to the main window's origin;
  nothing of the panel in the store or the logs.

## Status

proposed

## Date

2026-12-03
