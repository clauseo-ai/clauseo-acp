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
  script message handlers (probe, 2026-11-29). What refuses a frame's IPC call is Tauri's
  per-launch invoke key (`on_message`), which only the main frame's initialization scripts hold
  (`for_main_frame_only: true`), and an opaque origin, which cannot read the room's globals.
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
   built-in skill `interactive-views` (`crates/profile/assets/skills/interactive-views/SKILL.md`).
2. It calls `show_view { path, title }` on the MCP server `views`: the existing sidecar mode,
   `clauseo-mcp connector views`, unchanged, relayed over loopback to a per-launch view relay in
   the host (`crates/host/src/views/`), with its own token file. The host answers `initialize`,
   `tools/list`, `ping` and `tools/call` itself. Claude is allowed the tool
   (`mcp__views__show_view`); Codex never asks for it (`readOnlyHint`, `mcp_trust`).
3. The host reads the file (relative, inside the work folder once resolved, a regular `.html` or
   `.htm` file, at most 1.5 MiB, UTF-8; each refusal a fixed text) and asks the `ViewChecker`
   seam (`HostConfig::with_view_checker`) to check it.
4. The desktop's checker (`crates/desktop/src/view_check/`) renders it in a hidden window,
   `view-check`, that no capability grants anything, at 668 px (inline: `--measure` plus
   `--page-extra`), 512 px (beside: `--pane-w-view` at the 1280 px window) and 1280 px
   (expanded). At each width the sealed frame reports script errors, refused capabilities,
   overlapping labels, text past an edge, tiny text and a blank page, and the checker takes a
   native snapshot (macOS `takeSnapshotWithConfiguration`, Windows `CapturePreview`, none on
   Linux). A page that never says ready is `Hung`: its window's own process is ended (macOS,
   never a process another window runs in) and nothing is shown. A blank page is `Refused`.
5. Otherwise the host commits the page as a blob and `InteractiveViewShown` (thread stream), the
   reducer folds it into `ViewEntry::InteractiveView`, and the tool answers with the report's
   lines and a picture at each width, so the agent can fix the page and show it again.
6. The same path again is the next version of the same view (`name` is the path, lower-cased).

### In the room

- The entry shows inline in the answer flow, in a sealed frame sized to its content, under a line
  with its title, "Version N" past the first, Open beside and Expand. Older versions of a view
  fold to one line. Open beside puts the view in the wall's place, as Tracked changes does, with a
  version picker; a version whose step was undone is marked and never "latest". Expand fills the
  window; Esc returns. The view's code is its own lazy chunk.
- The frame is `<iframe sandbox="allow-scripts" referrerpolicy="no-referrer"
  src="clauseo-page://localhost/frame">` (Windows `https://clauseo-page.localhost/frame`): an
  opaque origin, no same-origin, popups, forms, top navigation, modals or downloads.
- The bridge is `postMessage` with `{ clauseo_view: 1, type, ... }`
  (`ui/app/src/view-frame/protocol.ts`, one home for messages and limits). The room takes a
  message only from that frame's window, with origin `"null"` and the nonce it answered, within
  the limits; `open`, `link`, `ask` and `copy` also need the frame focused and 800 ms since the
  last. `open` goes through the answers' paper path (only the wall's papers open), `link` through
  `open_external` (its confirm rules, 0026), `ask` fills the composer and never sends.
- Look: the page gets Clauseo's tokens (the built `view/tokens.css` from the design token files,
  then the room's live values of the lent names in `VIEW_TOKENS`, re-sent when the theme, text
  size, density or language changes), Clauseo's faces, `kit.css`'s classes and `window.clauseo`.
  The skill lists the same token names; a test holds the two lists together.

### The `clauseo-page` scheme

Registered with `register_asynchronous_uri_scheme_protocol` (`crates/desktop/src/page_scheme/`).
It is not a plugin, adds no command and no permission. It serves, GET only: `/frame`, the fixed
starter page under the frame policy (`frame-csp.txt`, its one home); the check window's
`/check/<token>` page (`check-csp.txt`), that check's page as `text/plain` once, and its report
POST; and the bundled `/view/*.js|css` and `/fonts/*.woff2` from the asset resolver. Nothing from
the matter or the disk. Each response: `nosniff`, `no-referrer`, `no-store` (`no-cache` for the
fixed assets).

The frame policy:
`default-src 'none'; script-src 'unsafe-inline' <scheme>; style-src 'unsafe-inline' <scheme>;
font-src <scheme>; img-src data: blob:; media-src data: blob:; connect-src 'none';
frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';
frame-ancestors <app> <scheme>`.

The app's CSP gains the scheme in `frame-src` and `child-src` only. The navigation guard allows
exactly `/frame` and `/check/<32 hex>` on the scheme. The starter cleans the agent's HTML before
writing it (`meta`, `link`, `base`, nested frames, `object`, `embed`, `portal`, form `action` and
`target`, `a[target]`, password fields, `srcdoc`, `ping`) and turns links into `open` or `link`.

### Settings and instructions

`tools.views` (default on; a security key, so an unreadable policy locks it off), in Settings ›
Privacy beside the other tool switches. Off: no `views` server, no allow rule and an empty
`{views}` instruction part, so the session's request is byte for byte what it was before
(tested). On: one sentence naming the skill, the folder and `show_view`.

## Consequences

- New doors and what guards them (`docs/threat-model.md`): the scheme serves only fixed
  documents and bundled files; a page runs sealed with no network, storage or navigation; its
  IPC calls lack the invoke key; its actions need the lawyer's press. What a page can still do:
  show misleading words, and, in the room, freeze the window for as long as a script started by
  the lawyer's press loops (the check catches a page that hangs on load).
- `ui/app/scripts/view-probe.swift` (`pnpm probe:views`) loads a hostile page through the real
  policies and the built starter in WebKit and fails on any way out; run it after a change to the
  scheme, the policies, the starter or the cleaner.
- Not run yet: the checker and the scheme in the real app on any OS; Windows' `CapturePreview` on
  a hidden window, and whether WebView2 ends a hung renderer; Linux has no screenshots.
- A change to the frame policy edits `frame-csp.txt` and its tests; to the widths, the tokens in
  `tokens-parts.css` (the checker's test reads them); to the messages, `protocol.ts`.
- Skills render once at start, so the skill is there with the switch off; the tool and the
  instruction are not, and the skill says to build views only with the tool.

## Status

accepted

## Date

2026-11-30
