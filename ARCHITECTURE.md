# Architecture

Clauseo runs coding agents (Claude Code, Codex) for lawyers, on the lawyer's machine, inside an
OS sandbox, with every matter versioned so any step can be undone. This file is the map. Detail lives
in each crate's `//!` contract. Keep this file to at most 300 lines.

## Bird's-eye view

```
Clauseo app process (Rust)
  Tauri main thread: window, native dialogs (never blocked)
  desktop crate (tokio): async commands --> async-channel --> host thread
       ^ one ipc::Channel per window (16 ms batches, messages under 8 KB, acknowledged)
  host thread: seq, commands, permissions, subscriptions, supervisor
    store writer thread (SQLite)        matters: shadow git repos (gix)
    egress proxy (allowlist)            sign-in runs (outside the sandbox)
        |                                   |
        | system webview                    | ACP over stdio
        v                                   v
  React UI (thin patch store)     sandbox (Seatbelt / MXC or sandbox user)
                                    Node adapter (claude-agent-acp / codex-acp)
                                      Claude Code binary / Codex app-server
                                    reads and writes only the matter folder; network only via the proxy
                                    clauseo-mcp sidecar, reaching the host's broker over a local socket
```

## Event flow

1. The UI calls one async command (send, subscribe, acknowledge, answer a permission, pick a folder,
   open a file or link). Files are named by opaque ids, never paths.
2. `desktop` deserialises and validates the command in Rust (types, opaque ids, allowed values), then
   forwards it over `async-channel` to the host thread. Rust-side validation is the security boundary.
3. The host checks it against current state, assigns the next gapless `seq` in the event's stream
   (a thread's or a matter's), and commits the event to `store` before acting or publishing. Text
   deltas are the exception: they reach the screen at once after a quiet 16 ms, else at most
   once per 16 ms, and disk in batches of at most 250 ms.
4. `reducer` folds events into thread and matter state and view patches (`Upsert`, `Remove`,
   `AppendText`, `Reset`), each with a per-stream `cursor`.
5. The host sends patches to each subscribed window over its Channel. The webview applies only the
   next cursor of each stream, so replays and duplicates are no-ops, and acknowledges what it applied
   (`Ack { stream, epoch, cursor }`).
6. Agent traffic goes the other way: ACP over stdio into `acp`, then to the host as events.
   `matters` checkpoints the matter folder before and after every turn.
7. A reload, renderer crash or stall recovers per stream through `Subscribe { stream, after }`
   (`after` is the last epoch and cursor), which returns the tail or a `Reset` carrying a
   `ViewWindow`.
   `SubscribeEvents { stream, after_seq }` serves envelopes by `seq` instead.

## Crates

Rust crates live in `crates/<name>`, package `clauseo-<name>`; `xtask` keeps its own folder and
name. The frontend is a pnpm workspace under `ui/`. `cargo xtask check` reads the table below and
fails if a crate depends on a crate in its "Never depends on" column, directly or through another
crate. Rows marked `planned` are checked once the crate exists. Every crate that exists
must have a row. The fuzz targets in `fuzz/` are a crate outside the workspace, with its own
lockfile and a pinned nightly, so they have no row; see `fuzz/README.md`.

A dependency counts when it is a normal or build dependency, on any target, with every feature of
the crate itself turned on; dev dependencies never count. Each crate's own graph is resolved, so a
feature that another workspace crate turns on does not count. A dependency's own build
dependencies count too: a crate whose dependency uses tokio only in its `build.rs` fails a tokio
ban.

A "Never depends on" entry that is a row's name bans that crate; any other name bans the
crates.io package of that name. The I/O words (below) win over a row of the same name, so
`clauseo-process` is how a row bans the process crate. One name bans one package: `tauri` does
not cover `tauri-runtime`, `tauri-utils` or `wry`, so banning a family means listing each one.
The check rejects an entry it could misread, such as a likely typo of one of ours, and says what
to write instead.

| Crate | Owns | May depend on | Never depends on | Status |
|---|---|---|---|---|
| `xtask` | check, ci, buildtime, budgets, doc checks | none of ours | tauri | exists |
| `desktop` | Tauri shell: fixed plugin set, AppManifest, capabilities, the bridge commands and the Channel bridge (0012, 0019, 0026), the browser panel's `clauseo-browser` scheme over the host's panel hub (0065), the previews' `clauseo-paper` scheme, a paper's bytes by its file ref in ranges (0068), a bring-in's native confirm and Attach files' native picker (0067), the window frame (0015), the usage counts' tick task and HTTPS upload (0036), the agents' setup over `agents` and the host (0048), every quit stopping the agents first: on Unix SIGTERM, SIGINT and SIGHUP too (caught, never blocked), and macOS's quit and logout through `RunEvent::Exit` (Windows needs none: the Job Object's kill-on-close ends each agent's tree), the windows hidden as a quit starts, and an exit with nothing running (`clauseo_process::live_handles`) waiting for nothing, so an idle app never holds a Windows logoff | host, protocol, settings, process, profile, counts, agents, limits, blocklist, zeroize, sandbox (Windows only), tauri, tracing, futures, async-io, reqwest, rustls, serde, serde_json, memchr, uuid, url, dunce, rfd, getrandom, png, windows (Windows only), webview2-com (Windows only), webkit2gtk (Linux only), objc2-core-foundation, objc2, objc2-foundation, objc2-app-kit, objc2-web-kit, block2, libc (macOS only), tokio (Unix only, `signal`) (dev: tauri-specta, specta, toml, semver, nix and tempfile on Unix) | | exists |
| `protocol` | Event envelope, domain events, commands, queries, view patches, account limits, ids, error codes | serde, serde_json, uuid, compact_str, thiserror, zeroize, specta, specta-serde | tauri, tokio, fs, process | exists |
| `reducer` | Pure fold from events to thread and matter state and view patches; the snapshot format (`MessagePack`, `REDUCER_SCHEMA_VERSION`) | protocol, serde, rmp-serde | any I/O, clock, tauri | exists |
| `reducer_bench` | The gungraun instruction-count bench of `reducer`'s fold (Linux, CI) | none (dev: protocol, reducer, gungraun) | tauri | exists |
| `store` | SQLite log, snapshots, blobs, receipts, writer thread | protocol, rusqlite, serde, serde_json, rmp-serde, blake3, zstd, async-channel, futures, tracing | tauri | exists |
| `search` | `search.sqlite`, the derived FTS5 index of matter and thread titles, entries, tool titles and file names: its writes, the query text built from the lawyer's words, ranking, paging, snippets and the one text normalisation (0043) | protocol, rusqlite, unicode-normalization | tauri, host | exists |
| `chat_import` | Reading a lawyer's chats in other apps for "Bring over from other apps" (0066): ChatGPT's and Claude's data exports (a zip read in place under caps, its folder, or one conversations file), Codex's and Claude Code's session files, one chat at a time, never through a link; the Markdown document each chat becomes and its file name. Reads only | serde, serde_json, zip; rustix (Unix only) | tauri, tokio, host, matters, store | exists |
| `matters` | Shadow repos via gix: create and import, checkpoints, undo, restore, compare; retention after G9 (the open matter's folder watch is `host`'s, 0055) | protocol, gix, serde, serde_json, tracing, dunce, unicode-normalization; nix, objc2-foundation (macOS only); windows, windows-core (Windows only); process (macOS and Windows only: the running Word processes, for the stale owner-file rule) | tauri | exists |
| `settings` | Settings schema and locations, the policy layer | serde, serde_json, serde_json_lenient, schemars, unicode-normalization, plist; windows (Windows only); nix (Unix only); objc2-core-foundation (macOS only) | tauri | exists |
| `process` | Spawning, graceful shutdown, process-tree kill, the agent's descendants and the sweep of those new since a listing, the processes running under a name (macOS and Windows), restart supervisor, the `Launcher` trait | protocol, async-process, async-io, futures, memchr; windows (Windows only); nix (Unix only); libc (macOS only) | tauri | exists |
| `acp` | Wrapper over `agent-client-protocol` | protocol, agent-client-protocol, futures, async-channel, serde, serde_json, memchr | tauri, tokio | exists |
| `codex_appserver` | Types for the pinned Codex app-server JSON schema, a minimal JSON-RPC client over any pipe pair, the schema drift test; reused by the direct Codex driver after the beta | protocol, serde, serde_json, futures, tracing | tauri, tokio | exists |
| `host` | Own thread and executor: sessions, commands, permissions, coalescing, subscriptions, checkpoints per turn; elicitation values withheld from the turn's tool output (0002); the `profile` hook; the `clauseo-search` thread that feeds and queries the search index (0043); the log file and the panic hook (0047); the updater's state machine, run by the actor, its `Updater` seam and the `clauseo-update` thread for `update.json` (0037); the case-law connector relay, its spend caps, its sources and its hint (0050); the interactive views' relay per launch, its `show_view` and the `ViewChecker` seam (`HostConfig::with_view_checker`); the browser panel's relay per launch and its in-memory `PanelHub` (`HostConfig::with_browser_panels`, 0065); the idle stop and resume of agents, and the live-agents cap (0052); this computer's protection, cached from the `Sandbox` seam (`HostConfig::with_sandbox`: detection and set-up), the set-up commands on the `clauseo-sandbox-setup` thread and `sandbox.required`'s refusals (0051); the block list's load, updates and storage, the blocked-site notice, and the lawyer's allowed sites and their per-matter views (0053); the open matter's folder watch, none on Windows, which re-lists at each turn's end (0055) | protocol, reducer, store, matters, process, acp, settings, limits, profile, counts, search, chat_import, sandbox, connectors, blocklist, url, getrandom, async-channel, async-io, futures, uuid, serde, serde_json, tracing, tracing-subscriber, dunce, sha2, zeroize, notify (not Windows) | tauri, tokio, agents | exists |
| `limits` | Plan usage readers: the Claude usage helper and the Codex reader; event-driven refresh; merging live `_claude/rateLimit` signals; the limits model and its view | protocol, process, settings, codex_appserver, serde, serde_json, futures, tracing (dev: agents) | tauri, tokio, keyring | exists |
| `counts` | The usage counts' closed schema (and S22's crash report types), the install id, the day's cells, the weekly tally, the queue and the sender | protocol, serde, serde_json, uuid, flate2, futures, libc (Unix only) | matters, acp, reducer, store, host, tauri, tokio, reqwest | exists |
| `blocklist` | The unsafe-site block list (0053): the v1 format's parse, its minisign check against the compiled-in keys, host matching and the rollback rule, the shared list in use and a launch's allowed sites; no network code | minisign-verify, flate2, serde | tauri, tokio, host, sandbox, ureq, reqwest, hyper, any I/O | exists |
| `engines` | The signed engine list (`engines.json` on the release `engines`): its Tauri updater signature check against the compiled-in updater key, its shape, the official package names, the app's listing, the rollback rule and the never-older-than-bundled rule; no network code | minisign-verify, base64, serde, serde_json, semver | tauri, tokio, host, agents, ureq, reqwest, hyper, any I/O | exists |
| `fake_agent` | Scripted ACP agent for tests | agent-client-protocol, serde, serde_json | | exists |
| `connectors` | The paid connectors' OAuth client, keychain token store, refresh and revocation, account and recharge API, liveness and price; the HTTPS client the host's block list fetch reuses (0053); the browser sign-in (OAuth) of a lawyer's remote MCP server, to public `https` addresses only (`tool_sign_in`) | serde, serde_json, ureq, rustls, rustls-platform-verifier, sha2, base64, rand, url, psl, zeroize, thiserror, tracing; keyring (macOS and Windows only); windows (Windows only) | tauri, tokio, async-std, smol, hyper, reqwest, host, protocol | exists |
| `cli` | Headless client for agents and CI | host, settings | tauri | planned |
| `transport_ws` | Dev and test only WebSocket transport, random token | host | tauri | planned |
| `sandbox` | Policy model, tier detection, per-OS launchers, egress proxy (and its refusal of the block list's hosts, the lawyer's allowed sites first, 0053), denial detection | protocol, process, blocklist, thiserror, tracing, serde, dunce, async-executor, async-io, blocking, futures, httparse, url, psl, getrandom, base64, subtle; async-process, objc2-cf-network, objc2-core-foundation (macOS only); serde_json (macOS and Windows only); rustix (Unix only); socket2, windows (Windows only) | tauri, host | exists |
| `agents` | Agent registry snapshot, Node runtime, silent installs, API keys in the OS keychain; sign-in runs, status checks and login reuse (S18); the program tools' pinned installs (0063) | protocol, process, codex_appserver, serde, serde_json, futures, async-channel, ureq, rustls, sha2, base64, flate2, tar, zip, thiserror, dunce, zeroize; keyring (macOS and Windows only); nix (Unix only); windows (Windows only) (test-support: rcgen) | sandbox, tauri, tokio | exists |
| `profile` | Clauseo profile translated into each agent's native options and files: the instructions, Claude's `_meta` fragment, Codex's `CODEX_CONFIG` keys, the `browser` server, the skills and their manifest (0030); the skill packs and a launch's own pack plugin (0040) | protocol, settings, process, serde_json, sha2, futures, thiserror, tracing, dunce, rustix (Unix), windows (Windows) | tauri, tokio, host, acp | exists |
| `legal` | Case-law and regulator data clients and parsers | protocol | tauri | planned |
| `citations` | Deterministic citation parsing and checks | protocol, legal | tauri | planned |
| `skills` | Skill format, built-in skills, validation, install through `profile` | protocol, profile | tauri | planned |
| `mcp` | The `clauseo-mcp` sidecar: the browser guard in front of agent-browser's MCP server, with the browser panel's guard side (0065), and the connector relay client (0050) | serde, serde_json, getrandom; nix (Unix only); windows (Windows only) | tauri, tokio, reqwest, hyper, ureq, curl, rustls, native-tls | exists |
| `pdf` | Clauseo's own `pdftoppm` and `pdfinfo` for the agents (scanned PDFs): launchers that run the Python runtime on a bundled script over pypdfium2 and Pillow; no poppler | windows (Windows only) | tauri, tokio, host, agents | exists |

The broker (keys, cache and limits for outside services, plus the socket the sandboxed sidecar
reaches) is a module of `host`, not a crate. Frontend packages: `ui/app` (exists), `ui/components`
(exists: the design system's tokens, icons, words, controls and Clauseo's parts, which take data as
props and hold no host logic), `ui/e2e` (exists: Playwright tests of the real app on Windows, over
CDP, and the speed scoreboard's code) and `ui/bindings` (planned). Nothing in `ui/` imports Tauri
APIs outside `ui/app/src/transport/`. `cargo xtask check` runs ui/app's typecheck, lint, unit tests
and build, and the ui workspace's `fmt:check`. So ui/app checks ui/components too: its tsconfig
includes `../components/src`, its vitest config has a `components` project, and oxlint, which
refuses paths with `..`, reaches it through a link in ui/app named components. git does not carry
that link: `pnpm -C ui install` makes it (a junction on Windows), git ignores it, and
`ui/app/.eslintignore` un-ignores it for oxlint. A version both packages need lives once, in the
`catalog` of `ui/pnpm-workspace.yaml`. The check also typechecks and unit-tests ui/e2e; it has no
lint or write rule yet (#86).

"fs", "process", "any I/O" and "clock" in the "Never depends on" column mean the standard
library's APIs, not the `process` crate, and cover the crate's own code. "fs", "process" or "any
I/O" bans the file, network, process and environment APIs, the standard streams, and the
functions that read the disk or the clock, such as `Path::exists` and `Instant::elapsed`.
"clock" alone bans only the two clock `now` functions, which the root `clippy.toml` bans in every
crate. clippy enforces the bans after macro expansion. A crate whose row lists "fs", "process",
"any I/O" or "clock" starts every target root with
`#![forbid(clippy::disallowed_methods, clippy::disallowed_types)]` and has no build script, so it
gets no exception to the bans. Its cfgs use only `test`, `doc` and positive features, it never
names `cfg_select`, and it has no `include!`. Its only `#[path]` attributes sit on a top-level
`mod name;` and name, as a string literal, a `.rs` file in the crate's folder. The rest of these
rules, the macro rules among them, are in `xtask/src/checks/core_io/cfgs.rs`. A crate whose row
lists "fs", "process" or "any I/O" also has its own `clippy.toml`, which `cargo xtask check`
prints when it is missing. Lint configuration lives only in the root `clippy.toml`, those crates'
own files and the root `[workspace.lints]`. The other rules `cargo xtask check` applies are in
`xtask/src/checks/core_io.rs`.

## Seams left open on purpose

1. The host serves subscribers by `seq`. The webview is one subscriber; a phone client can be another.
2. `session/new` and `session/load` always send an `mcpServers` list: the servers the lawyer
   turned on in `mcp.servers` (empty by default), and `clauseo-mcp` once it exists.
3. Tool calls render by tool name, with a generic card as the fallback.
4. Every call has a `principal` (only `LocalDesktop` today). The surface that takes the call
   (desktop bridge, transport, cli) passes it to the host from its connection; it is never read
   from the client's message.
5. Large payloads go to the content-addressed blob store.
6. The policy layer is read at start-up even before any policy exists.
7. All frontend access to the host goes through one `HostTransport` interface.
8. Agent endpoints are configurable.
9. `host` has a hook at `session/new` where `profile` injects per-agent options.
10. `process` launches agents through a `Launcher` trait: a passthrough launcher first, sandbox
    launchers later.

## Invariants

- The append-only event log is the source of truth. Ids are stable; positions are never ids.
- `reducer` is pure: no I/O, no clock, no randomness. Time comes in as data.
- Every Tauri command is async and returns `Result<T, HostError { code, message, retryable }>`.
  The UI shows copy chosen by `code`, never a raw Rust string.
- The webview never navigates. External links go through one `open_external`.
- Clauseo never reads an agent's credentials. Sign-in runs outside the sandbox; the agent runs inside.
- Clauseo's version store is outside the matter folder and invisible to agents.

## Decision records

Changes to the event schema, error codes, a crate's public interface, the dependency table above or
the Rust-to-webview boundary need a record in `docs/decisions/`. Anyone who adds a Tauri command, or
anything else the webview can reach, reads `docs/decisions/0001-rust-webview-boundary.md` and
`docs/threat-model.md` first. Anyone who changes a type in `protocol` reads
`docs/decisions/0002-event-schema.md` first: it says which changes keep the log readable.
