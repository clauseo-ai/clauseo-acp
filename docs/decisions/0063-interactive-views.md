# 0063: Interactive views

## Context

Rohan asked (2026-11-29) for what clauseo-v2's interactive answers did, made for this Clauseo and
on by default: when an answer has structure a lawyer can work with (a dated chronology, deadlines,
a comparison, parties, figures), the agent builds a real page the lawyer can filter, sort and open
sources from, shown as part of the thread, in Clauseo's look. He chose free HTML written by the
agent over fixed view kinds ("not flexible enough"), as v2 did, with Claude's Artifacts' sense of
a lasting object with versions beside the conversation. He approved, in order: the agent hands the
page to Clauseo through a tool that checks it and makes a version; inline plus Open beside plus
Expand; versions kept by Clauseo, not in the matter folder; Clauseo's own kit plus d3; screenshots
for the agent from the first version; a live view that runs in the room's process, checked first
in a window of its own; no export; on by default, a switch the firm can lock; "Interactive view" as
the name. He approved one new custom URI scheme and the CSP and navigation guard changes it needs.

What forced the shape:

- The room's CSP runs only the app's own scripts (`script-src 'self'`, Trusted Types). A frame
  from `srcdoc`, `blob:` or `data:` inherits that policy, so an agent's script cannot run in one.
  A page needs a document of its own, with its own policy: a new origin.
- Tauri 2.12.4 counts a registered custom scheme as the app's own origin for its IPC permissions
  (`webview/mod.rs` `is_local_url`), and WebKit gives every frame, sealed or not, the window's
  script message handlers (probe, 2026-11-29). Tauri refuses a call without its per-launch
  invoke key (`on_message`). On macOS and Linux the key is in the main frame's initialization
  scripts alone (`for_main_frame_only: true`); on Windows wry 0.57 adds every initialization
  script to frames too (`AddScriptToExecuteOnDocumentCreated` runs in child frames), so the key
  is in the sealed frame there unless the frame removes it first.
- No content policy covers WebRTC: a page can reach a TURN server of its choosing with a user
  name of its choosing.
- WebKit runs a frame in its window's web content process: a page looping in a frame stopped the
  room's timers for as long as it looped (probe: a 3 s loop, a 3,040 ms gap). Each `WKWebView`
  Tauri builds gets a process of its own (probe: a looping check window left the main window's
  timers 53 ms apart at most), and SIGKILL of that process ends it and leaves the others running.
- Clauseo's `open_file` refuses web pages (0026), and a page in the matter folder would run with
  the network if opened outside Clauseo, so pages stay out of the matter folder.
- v2's lessons: the model must see its own page (overlapping labels, stretched and cramped
  layouts were its usual failures, fixed only by screenshots, at most two looks); a guide sent
  with every message cost tokens and broke the cache, a skill read on demand did not; quotes
  retyped by the model drift from the source.

## Decision

### The flow

1. The agent writes one self-contained HTML page in its thread's work folder
   (`<data>/agent-state/<matter>/work/<thread>/views/`), with its own file tools, following the
   guide `crates/profile/assets/guides/interactive-views.md`. The host writes the guide into the
   launch's run folder only when the view relay opened, and the `{views}` instruction names it.
   It is not a skill, so with `tools.views` off nothing indexes or mentions it.
2. It calls `show_view { path, title }` on the MCP server `views`: the existing sidecar mode,
   `clauseo-mcp connector views`, unchanged, relayed over loopback to a per-launch view relay in
   the host (`crates/host/src/views/`), with its own token file, which Claude's tools may not
   read. The host answers `initialize`, `tools/list`, `ping` and `tools/call` itself. Claude is
   allowed the tool (`mcp__views__show_view`); Codex never asks for it (`readOnlyHint`,
   `mcp_trust`). A launch holds at most one call in its check and two waiting, first come first
   served; a fourth is refused as busy, and an ended relay answers each waiting call.
3. The host reads the file under rules checked before and after the open
   (`views/page.rs`, `page/open.rs`): a relative path inside the work folder, opened with no link
   followed (Unix: a walk with `openat` and `O_NOFOLLOW`, `O_NONBLOCK` on the page; Windows: the
   opened handle's final path must be the checked one), then the open file itself: a regular
   file with one name, `.html` or `.htm`, at most 1.5 MiB, UTF-8. A link swapped in after the
   check, a pipe, a folder or a second name is refused, each with a fixed text.
4. The host asks the `ViewChecker` seam (`HostConfig::with_view_checker`). The desktop's
   checker (`crates/desktop/src/view_check/`) renders the page in a hidden window, `view-check`,
   that no capability grants anything, at 668 px (inline: `--measure` plus `--page-extra`),
   512 px (beside: `--pane-w-view` at the 1280 px window) and 1280 px (expanded). At each width
   the sealed frame reports script errors, refused capabilities, overlapping labels, text past an
   edge, tiny text and a blank page, and the checker takes a native snapshot (macOS
   `takeSnapshotWithConfiguration`, Windows `CapturePreview`, none on Linux).
   - `Hung`: the page never said ready. `Refused`: a blank page, or a check the desktop could not
     run (no token, no window, WebRTC not confirmed off, no frame). Neither is shown.
     `NotChecked` is only the host's `NoViewChecker` (tests, no desktop).
   - Dropping the check window, however the check ended, first ends that window's own web content
     process (macOS: `_webProcessIdentifier`, SIGKILL, refused when the PID is 0 or below, is
     another window's, or another window's PID is unknown), then destroys it; the next check
     waits for it to be gone.
5. When the check returns, the thread's running turn must still be the one the call was made
   in, else nothing is committed and the agent is told no turn runs. Otherwise the host commits
   the page as a blob and `InteractiveViewShown` (thread stream), the reducer folds it into
   `ViewEntry::InteractiveView`, and the tool answers with the report's lines and a picture at
   each width.
6. The same path again is the next version of the same view (`name` is the path, lower-cased).

### In the room

- The entry shows inline in the answer flow, in a sealed frame sized to its content, under a line
  with its title, "Version N" past the first, Open beside and Expand (each described by the
  title). Older versions of a view fold to one line. Open beside puts the view in the wall's
  place, as Tracked changes does, with a version picker; a version whose step was undone is
  marked and never "latest". Expand fills the window; Esc returns. The view's code is its own
  lazy chunk; the room keeps the four pages it read last and forgets them when the
  conversation's work unmounts.
- The frame is `<iframe sandbox="allow-scripts" referrerpolicy="no-referrer"
  src="clauseo-page://localhost/frame">` (Windows `https://clauseo-page.localhost/frame`): an
  opaque origin, no same-origin, popups, forms, top navigation, modals or downloads.
- The bridge is `postMessage` with `{ clauseo_view: 1, type, ... }`
  (`ui/app/src/view-frame/protocol.ts`, one home for messages and limits). The room takes a
  message only from that frame's window, with origin `"null"`, within the limits. The frame
  takes `load` and `theme` only from its parent; the room sends it no nonce.
- The four actions, `open` (a paper of the wall, at its start: `open_file` cannot open at a
  page), `link` (`open_external` with `always_ask`, so the host's confirm names the host every
  time), `ask` (fills the composer, never sends) and `copy`, each need the lawyer's press twice
  over. In the frame, the starter sends a link only from a trusted click (`isTrusted`), and the
  kit's calls only while `navigator.userActivation.isActive`, read through the getter the
  starter took before any page script ran; one action per press. In the room, at receipt: the
  room's own transient activation (a press in a frame activates its ancestors; the room skips
  this only in an engine without `userActivation`), the frame as `activeElement`,
  `document.hasFocus()`, a visible window, and 800 ms since that frame's last action. The
  bridge handle the starter gives the kit checks the type of each post. `autofocus` is removed,
  and a page's `focus()` cannot take the room's focus.
- Before hello and again before it writes the page, the starter removes Tauri's and wry's
  globals (`__TAURI_INTERNALS__`, `__TAURI__`, `ipc`, every `__TAURI*` and `__WRY*`,
  `chrome.webview`) and every `RTC*` constructor, setting to `undefined` what cannot be deleted.
  A frame the page makes inside the sandbox has an opaque origin of its own, so the page cannot
  take untouched globals from it.
- Look: the page gets Clauseo's tokens (the built `view/tokens.css` from the design token files,
  then the room's live values of the lent names in `VIEW_TOKENS`, re-sent when the theme, text
  size, density or language changes), Clauseo's faces, `kit.css`'s classes, `window.clauseo`,
  and d3 only when the page's text uses `d3.` or `d3[`. `html` and `body` are held to
  `height: auto`, and the height is measured from the root's box and the body's, never the
  root's `scrollHeight`. The runaway-height guard counts only growth by a repeated equal step
  and lifts after 2 s of quiet.

### The `clauseo-page` scheme

Registered with `register_asynchronous_uri_scheme_protocol` (`crates/desktop/src/page_scheme/`).
It is not a plugin, adds no command and no permission. It serves, GET only: `/frame`, the fixed
starter page under the frame policy (`frame-csp.txt`, its one home), only to a window whose
WebRTC is confirmed off; the check window's `/check/<token>` page (`check-csp.txt`), that check's
page as `text/plain` once, and its report POST; and the bundled `/view/*.js|css` and
`/fonts/*.woff2` from the asset resolver. Nothing from the matter or the disk. Each response:
`nosniff`, `no-referrer`, `X-DNS-Prefetch-Control: off`, `no-store` (`no-cache` for the fixed
assets).

The frame policy:
`default-src 'none'; script-src 'unsafe-inline' <scheme>; style-src 'unsafe-inline' <scheme>;
font-src <scheme>; img-src data: blob:; media-src data: blob:; connect-src 'none';
frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';
frame-ancestors <app> <scheme>`, where `<scheme>` is `clauseo-page:` and
`https://clauseo-page.localhost`. Never `http://clauseo-page.localhost`: nothing serves it, and
any `*.localhost` name resolves to this computer, so a page could reach a local listener on
port 80 through it.

The app's CSP gains the two in `frame-src` and `child-src` only. The navigation guard allows
exactly `/frame` and `/check/<32 hex>` on the scheme. The starter's cleaner drops markup that
would load or act as the page is parsed (`meta`, `link`, `base`, nested frames, `object`,
`embed`, `portal`, form `action` and `target`, `a[target]`, `autofocus`, password fields,
`srcdoc`, `ping`) and writes `x-dns-prefetch-control: off`. It is not a control against the
page's script, which owns its DOM after that and can add any of them back; the policies, the
sandbox, the guard and the engine switches are.

### The engines

- macOS: each window that hosts views (`main`, `view-check`) gets WebKit's WebRTC switch off
  (`_setPeerConnectionEnabled:`, read back; `/frame` is served only after it reads off), and DNS
  prefetching, link preconnect (markup and early hints), link prefetch and speculation rules'
  prefetch off (`crates/desktop/src/no_webrtc/`). Link preload stays on: the frame's policy
  refuses a preload to any outside host before a request, and the room's module preloads may
  count under it.
- Windows: Chromium has no switch that removes WebRTC; every window's browser arguments add
  `--force-webrtc-ip-handling-policy=disable_non_proxied_udp`, and the starter removes the
  `RTC*` constructors. Name lookups are already stopped there (`browser_args`).
- Linux: WebKitGTK's `enable-webrtc` is off by default and nothing turns it on.

### Settings and instructions

`tools.views` (a security key, so an unreadable policy locks it off), in Settings › Privacy
beside the other tool switches. Its default follows the build's release mode
(`CLAUSEO_RELEASE_MODE`, compiled in): on in test and dry builds and in development, off in a
release build while the macOS DNS gap below is open (`views_default_for`, tested); a firm or the
lawyer may still turn it on. The release default flips to on once that gap is closed.
Off: no `views` server, no allow rule, no guide and an
empty `{views}` part, so the session's requests are byte for byte what they were before; a host
test compares the real profile's Claude and Codex `session/new` and config with views off
against the same profile without views. On: one sentence naming the guide, the folder and
`show_view`.

## Consequences

- New doors and what guards them (`docs/threat-model.md`): the scheme serves only fixed
  documents and bundled files; a page runs sealed, with no network, storage or navigation and
  without Tauri's globals; its IPC calls lack the invoke key; its actions need the lawyer's press,
  checked in the frame and in the room.
- Accepted for this release, each written in the threat model:
  - The sealed frame runs in the room's web content process (WebKit; probe, 2026-11-29). A page
    can freeze the room for as long as a script the lawyer's press starts loops, and a
    same-process side channel (the iLeakage and Spectre class) is not ruled out by the seal.
    WebKit offers pages no `SharedArrayBuffer` without cross-origin isolation, and its timers
    are coarse. Moving live views to a webview of their own removes both, at the cost of a
    native layer over the thread; left for after this release.
  - macOS: `<link rel=dns-prefetch>` is looked up even with WebKit's DNS prefetching switch off
    (probe on mDNSResponder's log, 2026-11-30), and a page's script can add one, so a page can
    put a name of its choosing into a DNS query. Refused navigations, preconnect and prefetch
    made no lookup. **This must be closed before the Mac release**; until then a release
    build ships with views off (above), and test builds have them on.
  - Windows: WebRTC over TCP to a raw IP address is stopped only by the starter removing the
    constructors.
- `ui/app/scripts/view-probe.swift` (`pnpm probe:views`) loads a hostile page through the real
  policies and the built starter in WebKit and fails on any way out, any action without a press,
  Tauri's globals present, or a WebRTC offer made; run it after a change to the scheme, the
  policies, the starter or the cleaner. `ui/e2e/app-windows/view-frame-sealed.spec.ts` asserts
  on Windows that the frame has no `__TAURI_INTERNALS__`, that an invoke and an IPC fetch fail,
  and that WebView2 got the WebRTC switch.
- Not run yet: the checker, the scheme and the engine switches in the real app on any OS; the
  Windows e2e test; Windows' `CapturePreview` on a hidden window; Linux has no screenshots.
- A change to the frame policy edits `frame-csp.txt` and its tests; to the widths, the tokens in
  `tokens-parts.css` (the checker's test reads them); to the messages, `protocol.ts`.

## Status

accepted

## Date

2026-11-30
