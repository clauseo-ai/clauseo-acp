# Threat model

It says what Clauseo protects, where the trust boundaries are, and what stops an attacker
at each one. Each control has a status: `built` means code and a check exist on `main`; `designed`
means the design is decided and the code is not written yet. The record of the Rust-to-webview
boundary is [0001](decisions/0001-rust-webview-boundary.md).

## Assets

- **The lawyer's documents.** Every file in every matter folder, and the threads about them.
- **Agent credentials.** The sign-in tokens Claude Code and Codex keep for the lawyer. Clauseo
  never reads them.
- **Clauseo's version store.** The checkpoints of each matter. Undo and restore depend on it, so
  an agent must not be able to rewrite it.

## Trust boundaries

1. **Webview to host.** The React UI runs in the system webview and may render text an attacker
   wrote (agent output, document contents). Everything it sends to Rust is untrusted.
2. **Agent to host.** The agent and its adapter run as a separate process and speak ACP over
   stdio. A prompt injection in a document can steer the agent, so its messages are untrusted.
3. **Agent to the machine.** Clauseo's OS jail is to stand between the agent process and the
   lawyer's other files. It is built for macOS but not yet wired to agents (see Sandbox), so today
   the agent's own controls hold this boundary: Claude Code's shell sandbox where it runs, the
   deny rules and Clauseo's pre-write guard.
4. **Agent to the network.** The egress proxy is to be the agent's only route out, once the jail
   holds the agent. Today only the guarded browser goes through it; the agent's own fetches and
   shell reach the network directly, limited by the controls under Agents.

## Webview

**What an attacker controls.** Script in the page, through an XSS in rendered agent output or in a
converted document. From there they can call any IPC command the page can reach.

**What stops them.**

- `built`: The release context names three capabilities, each with one permission per command it
  grants: `main` (the main window's bridge commands), `settings` (the settings window's, a
  smaller set) and `counts` (the usage-count command, main window only) ([0012](decisions/0012-desktop-bridge.md),
  [0019](decisions/0019-app-stream-to-the-window.md), [0026](decisions/0026-open-and-reveal.md)), and the two core
  window commands of Tauri's drag script, granted in every build: start a drag, and maximise or
  restore on a double-click ([0015](decisions/0015-window-frame.md)). The frame adds
  `frame.json` at setup on Windows and Linux (`window_frame::grant_caption_commands`): minimise,
  maximise or restore, close, and whether the window is maximised. The `e2e` and `marks`
  builds add `e2e.json` and `marks.json` at setup (`e2e::grant_scoreboard`), and their permissions
  exist only in those builds; the `capabilities` check reads all four files and fails on
  `remote`, `core:default`, `fs:`, `shell:`, `http:`, `opener:` or `dialog:`
- `built`: Tauri's window commands take a `label`, so those granted reach the windows their
  capability names: `main` and the settings window. The hidden check window of interactive views
  is named by no capability, so its pages can call no command, and a test reads every capability
  file to keep it so (`crates/desktop/src/view_check/window.rs`)
  ([0015](decisions/0015-window-frame.md))
- `built`: A pinned CSP: no remote images or connections, no `unsafe-eval`, `object-src 'none'`,
  `base-uri 'none'`, Trusted Types enforced with one allowed policy, `clauseo-sanitize` (defence in
  depth: engines without support ignore it); the `tauri-config` check pins the string
- `built`: An `AppManifest` in `build.rs`, so app commands go through the access check; it lists
  the release build's commands (`COMMANDS` in `crates/desktop/src/commands.rs`) (the `e2e` and `marks` builds add theirs), and a test checks it
  against the code and the capabilities
- `built`: `quit_app` takes no arguments and only `main` and the settings window are granted it.
  It calls `app.exit(0)`, which goes through `RunEvent::ExitRequested` and `stop_host_then_exit`:
  the agents' stop steps and the sign-in cancel run first, the same graceful quit as Cmd+Q, never
  an exit without the stop. The worst script can do with it is quit the app, which closing the
  window already allows. The Get the installer button calls it once the release page opened, so
  no agent's Job Object is left while the elevated installer runs
- `built`: `open_privacy_settings` takes no arguments and only `main` is granted it: it opens
  macOS's Files and Folders privacy pane, a URL fixed in Rust, and nothing else (`command.invalid`
  off macOS). The worst script can do with it is show that pane
- `built`: No global Tauri object and a frozen prototype (`tauri-config` check); no asset protocol
  (`tauri-config` check, and `deny.toml` bans tauri's `protocol-asset` feature); no devtools in
  release builds (`deny.toml` bans the feature; Tauri turns devtools on in debug builds)
- `built`: Rust validates every command (types, opaque ids, allowed values); folders and files are
  named by opaque ids the bridge or the host issued, and folders to show by their matter, never
  paths
- `built`: `dispatch` and `query` are allow-lists that name every host command and read, with no
  catch-all, so one the host adds is refused by the build until the bridge admits it
  ([0019](decisions/0019-app-stream-to-the-window.md))
- `built`: The main window, which shows agent output, never changes the lawyer's MCP servers; it
  adds a suggested tool only by its id in the host's built-in list (`HostCommand::SuggestedTool`,
  [0063](decisions/0063-suggested-tools-and-sign-in.md)), so script there names no address,
  header, key or program, and the add asks the same native confirm as Settings' add
- `built`: A skill is written only by the host, on the lawyer's Save (`HostCommand::SaveSkill`,
  [0064](decisions/0064-suggested-and-written-skills.md)): the agent's draft is only text in its
  answer, its jail denies `.claude`, `.agents` and the data folder, and script in the main window
  that sends `SaveSkill` gains no more than `AddSkills` already gives it; a suggested skill is added
  by its id from Clauseo's own pinned copy, which runs no programs
- `built`: A suggested program tool (0063's amendment of 2026-11-30) is installed only from the
  settings window (`McpCommand::AddSuggestedProgram`), which names an entry of the host's list by
  id and a key at most: the package, its pinned version and hashes, its command and its fixed
  variables are the app's, npm runs no install script and pip builds nothing, and the save asks
  the same native confirm. Its install folder is denied to Claude's file tools like the adapters'
- `built`: A minimal command surface: dispatch, query, subscribe (a stream, or the app-wide events,
  which take nothing from the page), acknowledge, answer a permission, pick a folder
  ([0012](decisions/0012-desktop-bridge.md)), open a link or a matter's document, and show a
  matter's folder or the app data folder ([0026](decisions/0026-open-and-reveal.md))
- `built` for "always allow", the folder picker and external links: escalations only through
  native dialogs drawn by Rust, never a webview confirm; `designed` for the rest
- `built`: On Windows, when a known folder its own folder dialog shows sits on a share that does
  not answer (the dialog would block about 21 s), `pick_folder_or_choose` opens an in-app chooser
  instead (`crates/desktop/src/chooser.rs`). The page moves only by indices into listings the
  desktop made, or to a typed path: a drive path (no `..`, `\\?\`, `\\.\`, relative path, alternate
  stream or device name, and through no link, hidden or system folder), or a share only on a server
  this machine already uses (a mapped drive's or a known folder's; never one with `@` or `%`, a
  loopback or an administrative `c$` share), so script cannot make the app connect to a server of its choosing.
  Choosing ends in a native confirm with the full path and Cancel focused, then the bridge's
  unchanged `pick_folder` issues the ref: script never gets a folder admitted without the lawyer.
  Known gap: on such a machine, script in the page can, without the lawyer seeing it, open up to 20
  sessions a run (at most 3 a minute; past that the pick draws the native dialog), each of up to
  300 listings of 2,000 folder names, and so read local folder names under the drives and home,
  the user's name under `C:\Users` among them (no files, hidden, system or link folders), and
  list shares on servers the machine already uses. The CSP keeps fetch, XHR, WebSocket, images
  and forms on the app's own origins, and `window.open` is denied (wry's default with no
  new-window handler). The two routes that remained, navigating the window to an outside address
  and a `dns-prefetch` link, are closed on Windows by the navigation guard and the host-resolver
  rule (both below)
- `built`: Links go through one `open_external`: https or http to a public host (no credentials,
  no localhost, loopback, private or link-local address, no overlong name), or mailto to plain
  `local@domain` addresses with at most a subject and a body, after a native confirm that names the
  host in ASCII (`xn--` for an international name) or the addresses. Cancel is the default button and
  only the open button accepts (Escape and close decline), one confirm shows at a time and none for a second after a decline; declined is
  `transport.unauthorized` ([0026](decisions/0026-open-and-reveal.md))
- `built`: `open_file` opens only a file the host issued a ref for, inside the folder of the matter
  that owns it (checked by the host and again by the desktop on the resolved path), a regular file
  (with no execute bit, on Linux) of a listed document type, at most one a second; on macOS in the type's
  default app, named, so a file swapped for a link opens as a document, never as a program. `reveal`
  shows a folder selected in its parent and never launches it. Known gap: a process that can write
  the matter folder (the agent, until the sandbox) can swap the file or a folder on its path for a
  link between the check and the open, and so open a document of a listed type outside the matter;
  and script in the page can open the matter's documents without a click
  ([0026](decisions/0026-open-and-reveal.md))
- `built`: The webview never navigates away from the app: both windows refuse any top-level
  navigation but the app's own origin, `about:blank` and `about:srcdoc` (and `devUrl` in a
  development build only), so page script cannot send data out with `location.href` or a
  `meta refresh` (`crates/desktop/src/navigation.rs`); every link click is also cancelled in the
  renderer
- `built`: On Windows the webview resolves no host name: both windows start WebView2 with
  `--host-resolver-rules="MAP * ~NOTFOUND"` (`crates/desktop/src/navigation/browser_args.rs`), so neither a
  refused navigation's host nor a `<link rel=dns-prefetch>` or `preconnect` target reaches a DNS
  query; on a Windows VM no `msedgewebview2` process made any lookup for any of the four. The
  app's pages need no name: they come from `https://tauri.localhost` through interception, and
  every network request is made by Rust. A set `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`, which
  WebView2 takes in place of the app's arguments, gets the rule added at its end as
  `main` starts (Chromium takes the last of a repeated switch, so it wins over the variable's own
  rules). Residual: an `AdditionalBrowserArguments` policy value for the app's exe under `HKCU`
  or `HKLM` `Software\Policies\Microsoft\Edge\WebView2` is documented as replacing the app's
  arguments, which would drop the rule (WebView2 157 on the Windows VM merged them instead, and
  the rule held, 2026-11-07); only something already running with the lawyer's rights, or the firm's admin, can
  set one, and the app logs a warning naming the hive (never the value) when one is set. Known
  gap: on macOS (WKWebView) a refused navigation's host and
  `dns-prefetch`/`preconnect` targets can still put a name of the page's choosing into a DNS
  query (and, for preconnect, a TLS handshake), with no WKWebView API to turn that off. This gap
  is open in this release
- `built`: An interactive view is script the agent wrote, so it is treated as an attacker's page
  from the start ([0063](decisions/0063-interactive-views.md)). It runs in a frame with
  `sandbox="allow-scripts"` alone, an opaque origin, from the `clauseo-page` scheme
  (`clauseo-page:`, Windows `https://clauseo-page.localhost`, never the `http` form), which
  serves only fixed documents and the app's bundled files, never the page itself: the page
  arrives by `postMessage`. The frame's own policy allows no connection, frame, worker, form or
  outside image, style or font; the app's CSP allows only that scheme as a frame, and the
  navigation guard only its `/frame` and `/check/<token>` pages. It cannot read the room
  (another origin). WebKit shows every frame the window's message handlers and Tauri counts a
  registered scheme as local, but each IPC call needs the per-launch invoke key: on macOS and
  Linux only the main frame's scripts hold it; on Windows wry adds Tauri's scripts to frames
  too, so the starter removes Tauri's and wry's globals before the page runs (a Windows e2e test
  asserts it; not run yet). WebRTC, which no policy covers, is off in WebKit (`main` and the
  check window; `/frame` is served only once it reads off), and on Windows held to proxied UDP,
  with the starter removing its constructors. The four actions (open a paper of the wall, a web
  link through `open_external` with its confirm every time, fill the composer, copy) need a
  press of the lawyer's: a trusted event or the frame's transient activation in the frame, and
  the room's own activation, the frame's focus, the window in front and 800 ms since the last,
  in the room. The check runs the page first in the `view-check` window, which no capability
  names; dropping that window ends its own web content process on macOS. The starter's cleaner
  drops markup that would act as the page is parsed (`meta`, `link`, `base`, nested frames,
  objects, form targets, `autofocus`, password fields); it protects nothing from the page's
  script, which owns its DOM and can add any of them back. `ui/app/scripts/view-probe.swift`
  runs a hostile page through the real policies in WebKit. Residual: a view can show misleading
  words; it runs in the room's web content process, so a script the lawyer's press starts can
  freeze the room while it loops, and a same-process side channel (the iLeakage and Spectre
  class) is not ruled out, accepted for this release; and on macOS `<link rel=dns-prefetch>`,
  which a page's script can add, is looked up even with WebKit's DNS prefetching switch off, so
  a view can put a name of its choosing into a DNS query (refused navigations, preconnect and
  prefetch made no lookup in a probe of mDNSResponder's log, 2026-11-30). This gap is open in
  this release, so `tools.views` defaults to off in a release build
  (`CLAUSEO_RELEASE_MODE=release`) and on in test and dry builds
- `built`: The browser panel ([0065](decisions/0065-browser-panel.md)) reaches the room over
  the `clauseo-browser` scheme (`clauseo-browser:`, Windows `https://clauseo-browser.localhost`),
  which adds no command or permission and answers only the `main` webview with the app's exact
  `Origin`: a view's sealed frame (origin `null`, `connect-src 'none'`) and every other window
  are refused, and the app's CSP names the scheme in `connect-src` only. It serves the panels'
  state and frames from memory and takes one checked ask per request; the page's titles,
  addresses and dialog text are shown as text. The lawyer's input reaches the browser only
  through the guard's checks, and only while the lawyer holds the browser
- `built`: Document previews ([0068](decisions/0068-document-previews.md)) read a paper's bytes over
  the `clauseo-paper` scheme (`clauseo-paper:`, Windows `https://clauseo-paper.localhost`),
  which adds no command or permission and answers only the `main` webview with the app's exact
  `Origin`, as `clauseo-browser` does. A paper is named by the file ref the host issued, never a
  path. The matter's folder, its marker and the file are opened once and checked on what was
  opened: on Unix each part below the folder with `O_NOFOLLOW` through the folder's handle, so no
  symlink or swapped folder below it leads outside, and a marker that cannot be read, or names
  another matter, is a refusal; on Windows the same by handle (`NtCreateFile` relative to the
  folder's handle, a junction or symbolic link refused; run on Windows 11 and by Windows CI).
  Every refusal of that kind is the same empty 404. The folder at the matter's recorded path that
  carries the matter's own marker is the matter as far as the scheme can know: a folder swapped in
  at that path before it is opened, holding a copy of the marker, is served, and so is whatever a
  mount below the folder shows (`O_NOFOLLOW` refuses links, not mount points). Whoever can do
  either can already change any file of the matter, so the window is shown nothing the lawyer's
  own folder could not hold. The tag is the open file's identity (device, inode, length,
  modification and change times; on Windows volume, file index, length, last-write and change
  times), taken with the length served from one look at the handle, before the bytes and again
  after them, so two versions of a file never join. On Windows a process that may write the file
  can rewrite it in place at the same length and set both its times back, keeping every field;
  a range read across such a rewrite draws a garbled page, never a write. Accepted: closing it
  needs an identity Windows changes on every write whatever the times say (the change journal's
  update number, which shares and some volumes do not keep). A request asks the host only for its
  file's owner, from the host's records, and starts no thread on the folder before it has a read
  place there; at most four reads run at once in one matter's folder and at most 64 wait there,
  the owner, the wait and the read within one bound, so a stalled share starves no other
  matter. The app's CSP
  names the scheme in `connect-src` only. pdf.js parses the file in a module worker of the app's
  origin, started through the Trusted Types policy, with no eval and no WebAssembly, and fetches
  nothing itself; a link in a PDF or a Word file to the web goes through `open_external`'s
  confirm: a Word link with the words it shows, compared with where it goes; a PDF link always
  asks, naming the site, since a PDF's text layer need not be what the page shows (a font's
  ToUnicode map, words drawn as an image or as paths)
- `built`: Writes to a Word file from its preview (a decision of tracked changes, a comment
  reply, resolve or reopen, an Undo of either) name the SHA-256 of the exact bytes the preview drew
  its ids from; the host refuses (`word.revisions_stale`) when the file is not those bytes, and an
  Undo when the file is no longer the bytes the write left, checked again on the restore's own
  walk, so a write never lands on a newer file's change or comment and an Undo never replaces a
  save made after its check. An id the file gives to two changes is refused, since stetdoc decides by id
  alone
- `designed`: Markdown renders without raw HTML; DOMPurify only on the few HTML-string paths

## Agents

**What an attacker controls.** The agent's behaviour, through a prompt injection in a document,
a web page or a tool result. The agent can read and write whatever the sandbox allows, and send
any ACP message, including permission requests with misleading text.

**What stops them.**

- `designed`: The sandbox wraps the whole agent process (adapter and agent), not only its shell
  commands
- `built`: Every Claude session outside forced ask starts in Claude Code's auto mode, on every
  system (`agent/loads.rs` `CLAUDE_MODE`); where Claude's shell sandbox runs (macOS, Linux with it
  on) the sandbox stands behind it, and on Windows only Claude Code's classifier, the deny rules
  and the guard do. In tier C the matter shows Not protected
- `built`: Claude is offered an explicit list of built-in tools, and the ones left out are denied
  by name too (`agent/loads/tools.rs`)
- `designed`: A human approves only escalations: paths outside the matter, new web domains, sandbox
  off, full-access modes, "always allow", all through native dialogs drawn by Rust or a denial card that
  opens one
- `built`: Claude's web fetch runs unasked only for the seeded legal sites
  (`host/src/browser/seed_sites.rs` `WEB_FETCH_SITES`, exact host names); there is no bare
  `WebFetch` allow. A fetch from any other host is judged by Anthropic's auto-mode check in auto
  mode, with no card, and asks once per new site in an ask mode (one card per site per session
  until a per-matter store remembers it). Limits: this layer covers `WebFetch` only. The
  fetch runs in the Claude process, outside the Bash sandbox and the guard hook, so in auto mode
  that check is the only thing between a poisoned document and a `WebFetch` that carries matter
  text in its URL. The sandboxed shell is a separate path: on macOS today it reaches every host
  without asking (`allowedDomains: ["*"]` with auto-allow); limiting its reach (a strict
  allowlist in auto mode, plus the Windows belt in the shell scan) is deferred until after
  launch. Claude Code also fetches its own short list of
  developer-documentation hosts without asking ("Preapproved host", about 100 hosts such as
  docs.python.org; Clauseo doesn't set `CLAUDE_CODE_EVAL_CONFINED`). The drop of open fetch rules
  covers the hook's rules only, not other settings sources (managed settings can allow anything
  by design). Text the agent puts in a URL to a seeded site reaches that site's operator (up to
  2,000 characters per fetch, any number of fetches); this layer limits where fetches go, not
  what they carry ([0030](decisions/0030-launch-profile.md), "Claude's web fetches")
- `built`: Permission answers are checked against the options offered, in the bridge and again in
  the host; `designed`: options are labelled by kind, not by the agent's text (the permission prompt)
- `designed`: ACP message sizes are capped; Clauseo advertises no file or terminal access to the
  adapter
- `built`: The host checkpoints the matter before and after every turn, so any step can be undone
  ([0007](decisions/0007-matter-history-format.md))
- `designed`: Adapters are installed pinned by version and integrity hash
- `built`: On Windows Claude has one shell tool, PowerShell (Windows PowerShell 5.1, or
  PowerShell 7 when installed), on every machine, Git or not: the launch sets
  `CLAUDE_CODE_USE_POWERSHELL_TOOL=1` and denies the whole `Bash` tool (decision record 0030,
  2026-11-16); every Windows acceptance row runs on a Git-free machine with 5.1 only and with
  `pwsh` 7 installed
- `built`: The browser panel ([0065](decisions/0065-browser-panel.md)): the guard reaches the
  host over a per-launch loopback relay with a token file it reads once and deletes; the
  guard's own CDP sessions are refused to agent-browser; the agent's browser tools are refused
  while the lawyer holds the browser; what the lawyer types is taken out of everything the agent
  reads from the browser (not out of a screenshot the agent takes later); nothing of the panel
  is stored or logged. Residual: a page may show the typed text in another form
- `built`: The launch check (#1167) refuses a Claude launch whose sandbox or pre-write guard hook
  would be silently weaker
- `built`: In the guarded browser (Codex, through `clauseo-mcp browser-guard`) a page whose
  certificate does not verify shows Chrome's warning with no way past it: the guard's own
  profile sets `ssl.error_override_allowed` false and an empty allow-list at every start, with
  remembered "proceed" decisions taken out (`browser_guard/quiet.rs`, `chrome/profile.rs`; no
  policy, so the lawyer's Chrome and Edge are untouched); the guard's DevTools relay refuses every
  certificate-skipping command on every session (`devtools/routes.rs`); Chrome's own pages and
  added switches are refused (`filter.rs`). The real-Chrome test proves it for clicks, typed
  `thisisunsafe`, reload, history, new tabs and an `http://` redirect. A condition of switching
  on Claude's unguarded shell-browser path (`agent/loads/browser.rs:322-347`, `shell_env`; off
  today; there the agent runs agent-browser in its own shell and could pass
  `--ignore-https-errors`): that path must get the same protection first. Scope: a firm's managed
  `SSLErrorOverrideAllowed` or `SSLErrorOverrideAllowedForOrigins` policy (registry, macOS managed
  preferences, or `/etc/opt/chrome/policies/managed`) outranks the profile setting and brings
  "Proceed" back on that computer. Not yet run on Edge (Windows)

## Sandbox

**What an attacker controls.** Code running as the agent process: shell commands, file tools and
anything the agent starts.

**What stops them.**

None of the jail rows below constrains an agent in this release. The jail is built and tested in
`crates/sandbox`, but the desktop starts agents without it (`PassthroughLauncher`, in
`crates/desktop/src/host_start.rs`), and the Safe workspace is off for launch. Until it is wired, the
agent's limits are the ones under Agents.

- `designed`: An OS jail per tier: tier A is Seatbelt (macOS) or MXC (Windows); tier B is a
  sandbox user on Windows; tier C has no sandbox, and Linux stays at tier C (bubblewrap is Later)
- `built` (macOS): Seatbelt through `/usr/bin/sandbox-exec`, with a profile generated from the
  policy in which every path is a parameter, never profile text
  ([0038](decisions/0038-sandbox.md)); `designed`: the host runs every agent through it
- `built` (macOS): The agent reads and writes only the matter folder, its state folder and the
  matter's notes folder; it reads and runs its own runtime, reads listed system locations (nothing
  under `/Users`, `/private/var/folders`, `/private/tmp` or `/Volumes`), and reaches the network
  only through the proxy's loopback port; other matters, their state and notes, the data dir and
  the version store are denied after every allow
- `built` (macOS): Its credential file is linked into the state folder and only the link is
  allowed; for Claude only the store's own files and lock folders are allowed, and the folder
  cannot be listed; `designed`: the link itself and sign-in outside the sandbox. Limit: the
  link is a hard link, which an agent's temp-file-and-rename save breaks (the lawyer's copy keeps a
  stale token); a later split rule is to handle it
- `built` (macOS): The matter, state and notes folders themselves cannot be removed or replaced,
  and `build()` refuses one that is a symbolic link, so an agent cannot point its next launch at
  another folder; paths allowed again after the hidden paths (state, notes, credential link,
  runtime, read) cannot equal or hold the home folder, the matter, a hidden path or `/`
- `built` (macOS): Any `.git` already in the matter, the folder a `gitdir:` file names, files over
  the size cap, and `.codex/`, `.claude/`, `.agents/`, `.clauseo/`, `.mcp.json`, `CLAUDE.md`,
  `CLAUDE.local.md` and `AGENTS.md` at the matter root (existing or not, in any letter case) are
  read-only, and their folders cannot be renamed; `CLAUDE.md` cannot be written in place at any
  depth, but a folder moved into the matter that already holds one (made in the state folder, notes
  or `TMPDIR`) is not stopped, and a nested `CLAUDE.local.md` is writable
- `built` (macOS): A symbolic link in the matter that leads outside it is denied, and so is where it
  leads; so is every name in the matter of a file that also has a name outside it, `.git`
  included (the walk counts names per inode), and a writable name of a file whose other name is
  read-only. Past 256 link rules the nearest folders are denied instead, and a matter that still
  does not fit is refused at launch. A file whose every name is in the matter stays readable
- `built` (macOS): No Unix socket can be made or reached except in the browser socket folder the
  host makes for one launch (`/tmp/clauseo-ab-<id>`: one atomic `mkdir` at 0700, checked with
  `lstat`, removed at the end, stale ones swept at host start); nothing else in `/tmp` is
  writable, the folder itself cannot be removed, renamed or replaced from the jail, and only
  regular files and sockets can be made in it; on some macOS versions a swap (`renamex_np`,
  `RENAME_SWAP`) with a matter path can bring a folder in, with whatever it holds, and the
  removal at drop never follows a link. Its lock file, held for the launch, keeps another host's
  sweep away. Gap: the rules match paths, not owners, so a jailed process that outlived
  its session could meet a folder another local user made again at that path; the host drops
  the folder only after the launch's process tree has exited, and names are random
- `built` (macOS): A refused file read or write reaches a denial sink through the unified log
  watcher; `designed`: the denial event and card, and widening access restarts the agent only if
  the lawyer accepts
- `built` (macOS; the Windows code is built but its tests have not run on Windows): A file or
  folder from elsewhere on the computer reaches the agent
  only as a copy in the matter, never by widening the jail: the lawyer drops it on the window or
  pastes its path, the host previews it (`HostQuery::PreviewBringIn`), and `BringIn` copies only
  after a native confirm drawn in Rust that names each item's full path, which no script in the
  page can press; with no confirm wired every copy is declined. The rules refuse a link, anything
  hidden or under a hidden folder (`~/.ssh`, `~/.claude`) or in `~/Library` (apart from the cloud
  drives' folders in `~/Library/CloudStorage` and iCloud Drive's) or `AppData`, an instruction
  file (`CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `AGENTS.override.md`), the home folder, a
  drive root, a system folder, Clauseo's data, another matter, and folders past 1,000 files or
  2 GB; inside a folder, links,
  hidden entries and instruction files are left out, so no copy brings in a `.git`, an agent's
  settings or instructions it would load. Each file is copied only when the handle opened is a
  regular file and the very file the copy's own check walked (device and inode; volume serial and
  file index on Windows), opened without following a link at its name or waiting on a FIFO. The
  copy is refused while a turn, an undo or a restore
  runs or waits in the matter (also when one starts while the confirm is open), and the next
  checkpoint records it as the lawyer's change. Gaps: the page is handed dropped paths and may
  preview any path, which says whether it exists and how many files and bytes a folder holds
  (never a name inside it); the walk reads a folder by its path, so a folder swapped for a link
  between its listing and its read is walked through; there is no limit on the files and bytes
  of all the paths of one drop together (up to 20 paths, each within its own limits)
- `built` (macOS, Linux, tier C): Codex's own sandbox denies its shell the data folder's
  Clauseo-only paths, every other session's run folder, every other conversation's work folder
  and every other matter's notes, later ones included ([0030](decisions/0030-launch-profile.md)).
  Gaps: `run.old-*` when the data folder's path holds a glob character; none of it on Windows,
  where Codex's unelevated sandbox can't enforce a read deny (until the Safe workspace). On Windows, a Codex
  command's write roots are its own conversation's folders
- `built` (Windows, Codex): Codex runs Clauseo's guard hook as one PowerShell statement
  (`agent/loads/codex.rs`, `ps_command`) naming `clauseo-guard.exe`, a console program installed
  beside `Clauseo.exe` (`codex_guard_program`); the guard's 0 and 2 end the hook, and any other
  ending, input the guard can't read, or a missing program ends with 2 and "Clauseo could not
  check this step, so it did not run." Scope: when Codex's own 30 s limit for the hook passes,
  Codex stops it and runs the tool; where PowerShell is blocked or absent, Codex can't start the
  guard; under `cmd`, the session's fallback shell, the line does not run as one
  command; a firm rule that allows only `Clauseo.exe` by path refuses every Codex step. The
  program's folder is the app's: no Clauseo fence names it, and Codex's own sandbox, which asks
  before a write outside the matter, covers both programs alike
- `built` (tier C, every OS): Codex's home (`CODEX_HOME`) is in none of Codex's writable roots.
  On macOS and Linux Codex's sandbox also denies every command, ordinary or approved, its
  `config.toml`, its `rules` and what each launch removes. The pre-write guard recognises the
  folder's own path and the variable's name; the sandbox, the approval auto-deny and the launch
  removal stand behind it. Each launch removes what Codex loads instructions, settings or code
  from there (`AGENTS.md`, `AGENTS.override.md`, `skills`, `agents`, `.env`, `environments.toml`,
  `models_cache.json`, `cloud-config-bundle-cache.json`, `hooks.json`, `memories`,
  `memories_v2`, `memories_extensions`, `.sandbox-bin`; `rules` already;
  `agent/codex/home_clear.rs`), and on Windows a sandbox SIDs file that is not Codex's own
  (`agent/codex/cap_sid.rs`), never the sign-in, the conversations, the history or Codex's
  databases and logs. Scope: an approved command that runs outside the sandbox on Windows can
  change what the sandbox reaches; the launch check does not undo that. Scope: Codex's cloud
  config cache is among them, so a business, education or enterprise sign-in fetches its cloud
  settings at each start, waits at most 20 s, and fails the session start when the fetch fails:
  a firm's cloud settings are never skipped, offline included. Scope: Codex's home; what Codex
  loads from elsewhere (`$HOME/.agents/skills`, `/etc/codex`, macOS managed preferences) is
  handled elsewhere
- `built` (Windows, our agent-browser build): agent-browser's daemon serves only a client that
  proves the per-session key, over a pipe whose DACL admits the user and SYSTEM. Limit: the key
  stops the bundled CLI run by hand and raw pipe clients, not a process of the same user that
  reads another's memory. agent-browser's processes and the guard keep Windows' default DACL (no
  process hardening, as in the agent's own mode), so any process of the user, a command in
  Codex's unelevated sandbox included, can open them and read the key; the install is per-user,
  so such a process could replace the binary anyway
  ([README](../crates/desktop/agent-browser/README.md))
- `built` (all): A conversation's work folder stays between launches, so a link an agent makes
  in it stays too. Seatbelt and the host's auto-deny resolve links, and a launch replaces a link
  or file in the work folder's place with a new folder and removes a `.claude` in the work and
  notes folders
- `built` (macOS, Windows): ChatGPT's commands run as the lawyer. On a Mac, a sandboxed command
  writes only the matter folder, the conversation's run, work and notes folders and `/tmp`, and
  reads the rest; a command Codex's reviewer approves runs unsandboxed, as in plain Codex
  ([0030](decisions/0030-launch-profile.md)); on Windows, see the tier C bullet above.
- `built` (Windows): Codex's sandbox puts an explicit `(OI)(CI)(M)` entry with a SID of its own on
  each work and notes folder it is given, one SID per folder. Clauseo never removes it: it stays
  until the folder is deleted by hand, and deleting the folder removes it. Checked on Windows 11
  with codex-cli 0.162.1: another conversation's sandboxed command can't write into this work
  folder.
- `built` (Windows): Write isolation between conversations for Codex rests on three things: the
  writable roots, which a test pins to the conversation's own work folder and the matter's notes
  and never a folder above them; Codex's restricted token, which carries only the SIDs of the
  session's own roots, so a sandboxed command's write into another conversation's work folder is
  refused; and the host's path check, which sees escalation requests only
- `built` (Windows): Claude has no wall Windows enforces: no sandbox, only its deny rules and the
  host's path check
- `designed` (all): Each Codex pin bump reads the sandbox's permission model again
  ([0033](decisions/0033-agents-installs.md))

## Egress proxy

**What an attacker controls.** Network requests from inside the sandbox, aimed at sending the
lawyer's documents somewhere.

**What stops them.**

- `designed`: The sandbox allows no network except Clauseo's local proxy; raw sockets are refused
- `built`: One proxy per agent launch on one or two loopback listeners. It carries CONNECT to
  port 443 and plain `http://` to port 80 of a host on the launch's allowlist, and refuses every
  other form, scheme and port; `designed`: the allowlists measured per agent and login kind
- `built`: The agent listener takes only its launch's token (32 random bytes, compared in
  constant time, never logged or sent upstream); the browser listener has a token of its own (one
  listener never takes the other's, `crates/sandbox/src/proxy.rs`), is bound
  only for a launch with the browser (never on tier B), and is held to its matter by the jail's
  port rule
- `built`: Loopback ports for the browser are claimed per session (`ports::claim_port`, and
  `claim_port_at` for agent-browser's Windows daemon port) in a process-wide registry, so no two
  launches of this host get the same port. On macOS and Linux a port is retired once its claim
  or listener ends, never handed to a later launch of the same host process, since a jailed
  child that called `setsid` outlives the tree kill with its jail's rule for that port. Gaps: the
  retired set is in memory, so after a host restart a survivor of the last run can meet a later
  launch on its old port; and another process, such as another user's host, can bind a claimed
  port before the browser does (it binds at its first tool call), and the agent's jail then
  reaches that listener. The Safe workspace's listener rule is to close the second on Windows; on macOS both are
  residual risks
- `built`: Before the allowlist it refuses an IP literal that is not public and `localhost` or
  any name under it, on both listeners, so no allowlist entry lets one through
- `built`: After DNS it refuses a host if any address is loopback, private, link-local, shared,
  unspecified or multicast (IPv4 inside IPv6 included), and connects only to the addresses it
  checked. Through an upstream proxy the name goes on unresolved, and is refused if the
  desktop's own DNS gives any non-public answer. Gap: when local DNS gives no answer (a desktop
  that resolves only through the proxy) the name goes on unchecked, and whoever controls the
  name's DNS can choose that branch (fail or stall the desktop's query, answer the upstream's
  with a private address); the upstream may also resolve it differently (split DNS, or rebinding
  on each request). Refusing that branch when the upstream is on loopback is not decided yet
- `built`: Open mode's browser listener lets in names no list vouched for. Behind a firm's
  proxy, local DNS is asked first and a non-public answer is refused. When it gives no answer,
  the name is refused (`DnsUnavailable`) unless a probe that Clauseo runs, not the page, finds
  that local DNS answers none of a few fixed public names (`github.com`, `registry.npmjs.org`,
  and the OS's own connectivity check: `dns.msftncsi.com` on Windows, `captive.apple.com` on
  macOS; at the proxy's start, then after a failed lookup: at most once a minute while the path
  is off, after 10 s while it is on, at once when a lookup has answered since; no answer within
  3 s counts as none). Only then does the name go on unresolved, and only as a CONNECT to port 443;
  never a single label, a name under `localhost`, `.local`, `.internal`, `.lan`, `.corp`,
  `.home`, `.home.arpa`, `.localdomain` or `.intranet`, a name under a name-to-address service
  (`nip.io`, `sslip.io`, `xip.io`, `localtest.me`, `lvh.me`, `traefik.me`, `local.gd`,
  `vcap.me`, `rbndr.us`, `1u.ms`, `localhost.direct`), the firm proxy's own host, or a name
  under the firm's own suffixes (the domains of `NO_PROXY`, the OS proxy exceptions, the DNS
  search domains and the VPN domains the OS lists, read again on every probe that finds the path
  on; one that is not there counts as none, and if any that is there cannot be read, the path
  stays off). Gap, accepted on networks that really are name-only: the firm's proxy, not
  Clauseo, resolves the name, so a public name that points at a private address (or rebinds to
  one) reaches whatever the firm's proxy lets it reach on port 443, and so does an intranet host
  whose name is under no suffix listed above (PAC rules cannot be listed). What limits it: port
  443 only, the firm's own proxy rules, and the refusals above. Chrome's certificate warning
  cannot be passed in the guarded browser (see Agents)
- `built`: It decides by host name and never intercepts TLS: it holds no CA. Gap: a CONNECT to
  an allowed host can carry TLS whose SNI or `Host` names another site on the same address
  (domain fronting)
- `built`: A firm upstream proxy is chained with no credentials (a 407 from it is reported, for
  CONNECT and plain `http://` alike): the firm's setting, then the host's `HTTPS_PROXY` or
  `HTTP_PROXY`, then the OS proxy settings and PAC (CFNetwork on macOS, WinHTTP with WPAD on
  Windows)
- `built`: One launch cannot take the host's file descriptors: per listener, 64 connections
  still sending their head; per launch, 192 sockets; across every launch, 1024 sockets or half
  the soft open-file limit; at most 4 OS proxy lookups at once; tunnels idle for 15 minutes are
  closed; `designed`: the host raising its open-file limit at start
- `built`: A blocked domain becomes a denial (rate-capped per launch); `designed`: the denial
  event and an "Allow this site?" card that opens a native dialog
