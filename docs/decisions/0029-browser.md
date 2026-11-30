# 0029: The browser: agent-browser behind Clauseo's guard

## Context

Both agents get one browser tool: agent-browser's built-in MCP server, `agent-browser mcp --tools
core`, pinned at v0.41.1 (Apache-2.0), driving a headless Chrome through Clauseo's egress proxy.
The agent starts every MCP server itself, with its own environment. That environment can hold
`HTTP_PROXY`, `NO_PROXY` or `AGENT_BROWSER_*` values, which agent-browser reads and which would undo
the isolation: a cloud browser provider, the lawyer's Chrome profile, a CDP attach, a proxy bypass.
And agent-browser's own check on tool arguments still lets through flags and fields that change the
session, show a window, write files anywhere or load saved browser state.

So the agent never starts agent-browser. It starts `clauseo-mcp browser-guard`, which starts
agent-browser with an environment built from scratch and checks every tool call on the way in.

Source lines below are agent-browser's, at tag v0.41.1, under `cli/src/`.

Amended 2026-11-15 (route 2, PR W1): no browser has a DevTools TCP port on any system any more.
The guard drives it over a DevTools pipe and relays that to agent-browser on a 127.0.0.1
websocket with a 256-bit secret path and a peer check (only agent-browser's own processes). It
hides itself (a protected DACL on Windows, which its children get too; PR_SET_DUMPABLE 0 on Linux)
and tells agent-browser to start no stream server. On Windows the browser is Microsoft Edge, else
a Program Files Google Chrome, never Chrome for Testing. Decision record 0060 has the attack, the
spike results and the design. What this record says below about Chrome's debugging port, the
claimed port and the `DevTools listening` line is history.

## Decision

### The guard (`crates/mcp`, the first S27 pull request)

**The binary.** `clauseo-mcp`, package `clauseo-mcp`. `main.rs` dispatches on argv[1] through one
table of modes, which also builds the usage line; R24 adds `connector` to it. No mode, or any
name not in the table (case-sensitive), prints `usage: clauseo-mcp <mode> ... (modes:
browser-guard)` on stderr and exits 2. Dependencies: `serde_json`, `nix` on Unix (signals, the daemon socket's peer pid) and `windows` on Windows (the Job Object, the parent wait). Plain threads, no async
runtime, no HTTP client; `crates/mcp/tests/guard/deps.rs` walks `Cargo.lock` and fails if
reqwest, hyper, hyper-util, h2, ureq, curl, isahc, attohttpc, rustls, native-tls, openssl,
socket2, mio, tokio, async-std, smol or tauri becomes reachable.

**The command line.** Exactly `clauseo-mcp browser-guard --agent-browser <file> --cwd <folder>
--cdp-port <port> -- <args...>`, in that order, and on Windows `--daemon-port <port>` after
`--cdp-port` (required there, refused on macOS and Linux). `<file>` must be an absolute path to
an existing file and `<folder>` an absolute path to an existing folder; each port is 1024 to
65535 in plain decimal (no sign, no leading zero). Both ports are ones the host claimed for the
session (host part, "Ports and socket folder"). The daemon port is an argument, not a variable,
so it stays out of agent-browser's environment and the allow-list. The child's arguments are
passed exactly as given. Anything else exits 2 with a reason and the mode's usage line.

**The environment.** The child gets exactly this map (`env.rs`), nothing inherited:

| Variable | Value |
|---|---|
| `AGENT_BROWSER_CONFIG`, `AGENT_BROWSER_EXECUTABLE_PATH` | from the guard's environment, set by the host; each must be an existing file at an absolute path; on Windows a path starting with two slashes or backslashes (a network share or device path) or `\??` is refused before anything reads it |
| `AGENT_BROWSER_PROXY` | from the guard's environment when the host sets it; exactly `http://127.0.0.1:<port>`, port 1 to 65535, no leading zero. Optional: the plain client's Codex entry sends none, and the child then gets no proxy variable, no bypass and Chrome no `--proxy-server`, so Chrome goes direct, as Claude's shell browser does |
| `AGENT_BROWSER_SESSION` | from the guard's environment; 1 to 64 of `A-Z a-z 0-9 _ -` |
| `AGENT_BROWSER_PROXY_BYPASS` | `<-loopback>`, so loopback goes through the proxy too; only with `AGENT_BROWSER_PROXY` |
| `AGENT_BROWSER_ARGS` | `--force-webrtc-ip-handling-policy=disable_non_proxied_udp` only. agent-browser no longer launches Chrome (next row); the value holds should it ever. Until the S27 launch fix it also carried `--remote-debugging-port=<--cdp-port>`, which broke every launch ("Chrome on the claimed port", below) |
| `AGENT_BROWSER_CDP` | `ws://127.0.0.1:<--cdp-port>/devtools/browser/<id>`, the endpoint of the Chrome the guard started, read from Chrome's stderr; agent-browser connects to it instead of launching a Chrome |
| `AGENT_BROWSER_IDLE_TIMEOUT_MS` | `600000` |
| `AGENT_BROWSER_MAX_OUTPUT` | `25000` (characters; see below) |
| `AGENT_BROWSER_DEFAULT_TIMEOUT` | `30000` |
| `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY` (and lower case on Unix) | the validated proxy URL; no `NO_PROXY` |
| `AGENT_BROWSER_DOWNLOAD_PATH`, `_SCREENSHOT_DIR` | the downloads folder (`--downloads`, else `<cwd>/downloads`), `<cwd>/screenshots` |
| `AGENT_BROWSER_SOCKET_DIR` | Unix: from the guard's environment, the folder the host made for the session (below); Windows: `<cwd>\run`, whatever the environment says |
| `AGENT_BROWSER_STREAM_PORT` | from the guard's environment, set by the host; a port from 1024 to 65535, no leading zero |
| Unix: `HOME`, `TMPDIR` | `<cwd>/home`, `<cwd>/tmp` |
| Windows: `TEMP`, `TMP` | `<cwd>\tmp` |
| `PATH` | Unix `/usr/bin:/bin:/usr/sbin:/sbin`; Windows `<SystemRoot>\System32;<SystemRoot>` |
| Windows: `SystemRoot` | the guard's own, or the Windows directory (`GetWindowsDirectoryW`; `C:\Windows` if that call fails). Winsock needs it |
| Windows: `windir` | the guard's own, or the resolved `SystemRoot` |
| Windows: `ComSpec` | the guard's own, or `cmd.exe` in the system directory (`GetSystemDirectoryW`; else `<SystemRoot>\System32`) |
| Windows: `PATHEXT` | the guard's own, or `.COM;.EXE;.BAT;.CMD` |
| Unix: `LANG` | passed through when present |
| Windows: `SystemDrive`, `ProgramFiles`, `ProgramFiles(x86)`, `ProgramW6432`, `LOCALAPPDATA`, `APPDATA`, `USERPROFILE` | passed through when present, matched without ASCII case, first match wins, each emitted once under this spelling |

A required variable that is missing or invalid exits 2 with a stderr line naming it; the guard
never falls back. Whatever the guard's environment says, the fixed values above win. The guard
makes the folders under `--cwd` if missing (`--cwd` itself must exist), through the crate's write
module, and refuses one that exists as anything but a real folder (a file or a link): exit 1.

`AGENT_BROWSER_NAMESPACE` is never set, on any OS. With a namespace, agent-browser puts the socket
at `<socket dir>/namespaces/<ns>/run/<session>.sock` (`connection.rs:136-141`,
`session_files.rs:94-96`), and with a session id of UUID length that is over the 103 bytes a Unix
socket path may hold (`connection.rs:902-913`), so the browser would never start on macOS. The
socket folder, `HOME` and `TMPDIR` are per session already, so a namespace adds nothing.

**The Unix socket folder.** `<cwd>/run` can be too long for a socket path, so on Unix the host
makes a short folder per session, `/tmp/clauseo-ab-<16 random>` (stage C's `BrowserSocketDir`,
mode 0700, with its lock file beside it), and passes it as `AGENT_BROWSER_SOCKET_DIR`. The guard
makes nothing there: it checks the folder (`browser_guard/socket.rs`) and exits 2 with a stderr
line unless the path is absolute, names a real folder under `symlink_metadata` (not a link),
with mode exactly 0700 and the same owner uid as `--cwd`, and `<socket folder>/<session>.sock`
is at most 103 bytes (with the host's 32-byte folder it is at most 102 for a 64-character
session). It passes the same value to agent-browser. On Windows the socket folder stays
`<cwd>\run`: agent-browser uses loopback TCP there, and the folder holds only `.port` and
`.pid` files. The host removes the folder once the agent's process tree was killed (host part,
"Ports and socket folder", for what can outlive that).

**The ports agent-browser reports.** agent-browser writes the port each listener got to a file
in the socket folder, and when the port it was asked for will not bind it silently takes another
and writes that one: the stream server's `<socket folder>/<session>.stream` on every OS (started
with port fallback allowed, `native/daemon.rs` `StreamServer::start_without_client`,
`stream/mod.rs`), and on Windows the daemon's `<cwd>\run\<session>.port` (from a port it derives
from the session name, with an ephemeral fallback, the `TcpListener::bind` fallback). The host
claims the stream port (`AGENT_BROWSER_STREAM_PORT`) and draws the Windows session name so the
daemon's port is one it claimed (host part), passed as `--daemon-port`. After every line it
relays from the child, for the session's whole life, the guard reads each file without following
a link (`browser_guard/port_file.rs`): no file yet, or an empty one, means not started or being
written; the claimed port is fine for now, and the file is read again after the next line, since
the daemon can end (idle timeout, `agent_browser_close`) and start again on another port;
another port, text that is no port, a link, or anything but a regular file ends agent-browser,
and the guard exits 1 with a stderr line. A listener on another port would sit outside the ports
the jail pins to the session.

The socket folder is agent-writable (`<cwd>` is, and the jail allows the Unix socket folder to
the whole session), so the agent can write the claimed port into a file itself. The check
catches agent-browser's silent fallback to another port; it is not a boundary against the agent.

How far "ends agent-browser" reaches differs by OS. On Windows the guard creates Chrome,
agent-browser and each one-shot agent-browser directly in a Job Object it owns
(`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, no breakaway allowed): `CreateProcessW` with the job in
a `PROC_THREAD_ATTRIBUTE_JOB_LIST` attribute (`browser_guard/job.rs`, `job/spawn.rs`), so
Windows puts the process in the job as it creates it, and a failed join fails the creation. No
moment exists when a child runs, or waits, outside the job: before, the guard started each one
suspended, then assigned it, then resumed it, and a guard killed between the start and the
assignment left a suspended child outside the job for good. Each child now starts running, not
suspended; nothing has to wait for it to join. Std's `Command` cannot pass the attribute (its
`raw_attribute` is unstable), so the guard builds what `Command` gave before itself: the pipes
and `NUL`, with only the child's three standard handles inherited (a
`PROC_THREAD_ATTRIBUTE_HANDLE_LIST`), `CREATE_NO_WINDOW`, exactly the given environment, the
working folder, and std's argument quoting, ported with std's own test cases
(`browser_guard/command_line.rs`). `DETACHED_PROCESS` and a new process group do not leave a
job, so ending the job ends the daemon and Chrome too. On Unix the guard kills the direct child, then
the daemon, which has left the process group (`setsid`), by the pid of the process listening on
the session's socket, then Chrome's process group ("Chrome on the claimed port", below).

Why each value:
- The proxy variables: `agent_browser_read` with a `url` fetches through the CLI's own reqwest
  client (`read.rs:206-212`, no explicit proxy), which honours only these variables. Without
  them it would reach the network around the proxy. They are Clauseo's own values, never the
  agent's.
- `AGENT_BROWSER_SCREENSHOT_DIR`: the default is `~/.agent-browser/tmp/screenshots`
  (`screenshot.rs:658-666`), and on Windows `dirs::home_dir` ignores `HOME`, so it would land in
  the lawyer's real profile.
- `AGENT_BROWSER_MAX_OUTPUT` has no effect on MCP results: the MCP server always runs the CLI
  with `--json` (`mcp.rs:2658`), and the limit applies only to text output (`output.rs:525-548`).
  It is kept so the value holds if that changes, and the unit is characters (`output.rs:36-59`).

**The child.** agent-browser starts with `--cwd` as its working folder, piped stdin and stdout,
and the guard's stderr; on Windows with `CREATE_NO_WINDOW` (agent-browser issue #1644). The
guard starts it with `std::process::Command::spawn` (on Windows with `CreateProcessW`, to create
it in the guard's job, above), which `clippy.toml` bans because agents start through the
`process` crate: this crate may depend only on serde, serde_json, nix (Unix)
and windows (Windows), the children are fixed programs (agent-browser, the host's Chrome, and on
Unix the guard's own binary as its reaper), and the host starts the guard itself through the
`process` crate, whose tree kill reaches the guard and agent-browser. One `#[expect]` at each
spawn carries it (`spawn_child` in `crates/mcp/src/browser_guard/relay/pumps.rs`, `spawn` in
`chrome.rs`, `Reaper::start` in `reaper.rs`; Unix only for the first two). The guard exits with the child's exit code, or
1 when a signal killed it.

**The relay.** Child to agent: each stdout line is copied whole, bytes unchanged. Agent to child:
each stdin line goes through the filter, and what passes is written as the guard's own
`serde_json::to_string` of the value it checked, so the child sees exactly what was checked (no
duplicate-key or other parser differential). Both directions write whole lines under one lock on
the guard's stdout. When the agent closes stdin, the guard sends one request,
`{"jsonrpc":"2.0","id":"clauseo-guard-close","method":"tools/call","params":{"name":"agent_browser_close","arguments":{}}}`,
swallows its reply, waits at most 10 s for it, then closes the child's stdin and waits at most
5 s for the child's stdout to end; then it kills the child (exit 1, with a stderr line). An agent
message that uses the id `clauseo-guard-close` is refused (below), so no reply of the agent's
can pass for the close reply. When the child ends first, the guard exits at once.

The child's lines are capped at 64 MiB: a longer one kills the child, and the guard writes a
stderr line and exits 1 without relaying any of it (fail closed; page content decides how big a
snapshot is). A last line the child leaves without a newline when it ends is dropped, with a
note on stderr, so the agent never gets half a JSON message.

agent-browser's daemon detaches. On Unix it is started with `setsid` (`connection.rs:947-951`):
it leaves the guard's process group and is reparented once agent-browser's MCP server exits, so
the `process` crate's group kill misses it. Stage B's live macOS check saw such a daemon outlive
the host's shutdown at ppid 1 and relaunch Chrome until it was killed. Since the S27 launch fix
the guard ends it on every way out ("Chrome on the claimed port", below): the host still does not
kill it from the `<session>.pid` file (a PID read from a file can name a process the system
reused; AGENTS.md), and the guard does not either, it asks the kernel for the pid of the process
listening on the session's socket. On Windows it is started with
`CREATE_NEW_PROCESS_GROUP | DETACHED_PROCESS` (`connection.rs:963-983`), which does not leave a
Job Object; agent-browser runs in the job the guard owns (`browser_guard/job.rs`), whose last
handle closes when the guard exits, however it exits, so the daemon and Chrome end with the guard
on Windows.

**The filter** (`filter.rs`) applies to agent-to-child lines only, in this order:

1. A line that is not JSON, or longer than 16 MiB: `{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}`, nothing forwarded.
2. A JSON array (a batch): `-32600`, "Clauseo does not allow batched requests in the browser.",
   nothing forwarded (agent-browser drops batches anyway, `mcp.rs:673-682`). A bare scalar:
   `-32600`, nothing forwarded.
3. Any message whose `id` is the string `clauseo-guard-close`, the guard's own close request's:
   `-32600` "Clauseo reserves the id clauseo-guard-close for itself." with that id, nothing
   forwarded.
4. An object whose `method` is exactly `tools/call` (case-sensitive, as `mcp.rs:700-709`
   matches) names a tool that is not on the allowlist, a missing or non-string name included.
   Only 28 of the 29 tools of agent-browser v0.41.1's `core` profile pass (`ALLOWED_TOOLS`,
   from `cli/src/mcp.rs:340-370` at the tag; `agent_browser_eval` is left out, as page
   JavaScript is off for both agents), the profile the host starts it with
   (`crates/profile/src/servers.rs:81`): the guard enforces the core profile itself, so an agent
   that runs the guard with `--tools all` gains nothing, and a new or renamed tool is refused,
   never let through. `agent_browser_tools_profiles` only prints the profiles and is on the list.
   Every live view (the stream, dashboard and `inspect` tools, `agent_browser_stream_enable` to
   `agent_browser_inspect`) gets "That browser feature isn't available in Clauseo."; any other
   tool off the list, `agent_browser_batch` included (it is not in `core`, so no command inside a
   batch needs a check), gets "That browser tool isn't one Clauseo offers.". Neither reaches
   agent-browser; the macOS browser profile denies every inet bind anyway.
5. An object whose `method` is exactly `tools/call` and whose tool passed rule 4 has
   `params.arguments` checked. Arguments that are absent or not an object pass: agent-browser
   refuses a non-object before running anything (`mcp.rs:3967-3975`). Keys match exactly, as
   agent-browser's do (`mcp.rs:2264-2308`).
   - **`allowedDomains`, first:** in any spelling (`allowedDomains`, `allowed_domains`,
     `allowed-domains`, `--allowed-domains`, any case), as a key at any depth or as a string at
     any depth that starts with `-` (`extraArgs` included, `--allowed-domains=x` too), gets
     "Clauseo already controls which sites the browser may open; open the page without
     allowedDomains." agent-browser turns it into `--allowed-domains` (`mcp.rs:4167-4180`),
     which it cannot apply to a Chrome it reached over CDP (`actions.rs:3797-3801`), and the
     failure stuck on its session: every later call failed the same way, a plain `open`
     included, `agent_browser_close` too (stage C, and the release binary run with
     `AGENT_BROWSER_CDP` set). Should agent-browser still answer a call with that refusal, its
     error field (`structuredContent.response.error`, or a JSON-RPC `error.message`) being
     exactly "--allowed-domains is not supported with --cdp because WebRTC containment cannot be
     installed before existing page scripts run", the guard stops Chrome and agent-browser as its
     idle stop does, keeping the profile, before that reply goes out; the reply and each request
     in flight get the same sentence with "Clauseo restarted the browser, so the next call starts
     clean." (`relay/pumps.rs`). Text that only holds the sentence (a page's thrown error comes
     back as "Evaluation error: ...") stops nothing, and the guard stops the browser this way
     once per run: a later refusal gets "The browser is stuck on a site restriction; close it with
     agent_browser_close, then open the page again without allowedDomains. ...", and a close's
     reply stops the browser whatever it says.
   - **Refused keys:** `session`, `namespace`, `idleTimeout`, `restore`, `restoreSave`, `restoreCheckUrl`, `restoreCheckText`, `restoreCheckFn`, `caCert`, `useSystemCa`, `clearCaCert`, `headed`, `screenshotDir`, `path`.
     Present with any value, even `false` or `null`. `path` on any tool: `screenshot.path` writes
     any file the process can reach (`screenshot.rs:626-649`), past the agent's own write
     permissions; screenshots go to the guard's screenshot folder instead.
   - **Refused unless `false`:** `newTab`, `webgpu`.
     `newTab: true` makes agent-browser read the element's `href` and open it through CDP
     (`actions.rs:6619-6689`), with no scheme check and past Chrome's block on pages opening local
     files, so a hostile page could get `file:`, `chrome:` or `data:` pages opened.
     `webgpu: true` adds `--enable-unsafe-webgpu` (`chrome.rs:483-486`). Any other value, even
     `null`, is refused by the key's name.
   - **`timeoutMs`, `waitTimeoutMs`, `ms`, `readTimeoutMs`, `delayMs`:** each refused unless a
     whole number up to 300000 ("a waitTimeoutMs other than a whole number up to 300000"), and
     `delayMs`, waited between every two keystrokes, up to 1000. The MCP server runs one call at
     a time (`mcp.rs:586`), so a huge value would stall it and the guard's shutdown.
   - **`selector` on `agent_browser_screenshot`:** refused when it holds `/` or `\`, or ends in
     `.png`, `.jpg`, `.jpeg` or `.webp` in any case: "Clauseo does not allow a file path as the
     screenshot selector in the browser." The selector is the screenshot command's one
     positional (`mcp.rs:3106-3109`), and agent-browser takes a lone positional for the output
     path when it holds `/` or ends in one of those extensions (`commands.rs:912-933`), so
     `/Users/x/.zshrc` would be overwritten with PNG bytes (`screenshot.rs:648`). This test is
     stricter than agent-browser's: no `.`/`#`/`@` exemption, any case, and `\` too.
   - **`url`:** refused unless it is a string whose trimmed, lower-cased value starts with
     `http://` or `https://`, equals `about:blank`, or holds no `:` at all (agent-browser then adds
     `https://`, `commands.rs:76-90`, `read.rs:151-165`). The refusal names the scheme when it is
     a well-formed one (`file URLs`), else `non-web URLs`; a non-string is refused as `url`.
     Then its host (`filter/host.rs`, read as a WHATWG parser reads it: userinfo up to the last
     `@`, a port, brackets, trailing dots, one-to-four-part decimal, octal or hex IPv4 such as
     `2130706433` or `0x7f.1`) is refused as `local or private network addresses` when it is
     `localhost` or `*.localhost`, in `0/8` (so `0.0.0.0`), `127/8`, `10/8`, `172.16/12`,
     `192.168/16`, `169.254/16`, or is `[::1]`, `[::]`, in `fc00::/7` or `fe80::/10`, or an
     IPv4-mapped or IPv4-compatible form of a refused IPv4 address. A host it cannot settle (a
     control character or space anywhere, a `%` escape, a character outside letters, digits,
     `.`, `-` and `_`, an empty host, a bad port, an IPv4 that does not fit, an IPv6 that does
     not parse) is refused as `URLs whose host Clauseo cannot read`, and a non-ASCII host as
     `non-ASCII host names (use the xn-- form)`, since IDNA could map it to digits and dots.
     This is extra defence: the proxy's rule below is the real one.
   - **`extraArgs`:** must be an array of strings, each exactly one of the allowed tokens below;
     anything else (another flag, a `--flag=value`, a positional) is refused by the token's name
     before any `=`, and a non-array or a non-string entry as `extraArgs`. None of the allowed
     tokens takes a value, and agent-browser lets positional tokens through unexamined
     (`mcp.rs:2679-2681`). Each allowed token is a global flag, which the CLI reads wherever it
     stands (`GLOBAL_BOOL_FLAGS`, `flags.rs:1298-1324`). `-i` and `--full` are not: on a
     command that does not read them they become a positional (`screenshot <selector> -i` wrote a
     file named `-i`, `commands.rs:906-929`; `read -i` fetched `https://-i`,
     `commands.rs:2445-2452`), and the typed `interactive`, `full` and `fullPage` do their
     work, as `annotate` does `--annotate`'s.
   - **`extraArgs` tokens allowed:** `--json`, `--quiet`, `-q`.
   - **Any other string shaped like a flag:** a string at any depth of the arguments (except
     inside `extraArgs`) that is `-` or `--`, then a name of ASCII letters, digits and
     inner dashes that starts with a letter and does not end in a dash, then optionally `=` and
     anything. agent-browser puts typed values into the CLI's argv, and "the CLI reads global
     flags anywhere in argv" (`mcp.rs:2659-2661`; the CLI's loop, `flags.rs:820-900`), so a
     `selector` of `--headed` or a `url` of `--session` would set them. agent-browser's own
     check admits allow-listed names there (`mcp.rs:2682`). `--headed`, `-p`, `--proxy=x` and
     `-Rohan` are refused; `-5`, `-10`, `-`, `--`, `---x`, `- item`, `--Select--` and `-Select-`
     (placeholder options on Indian government forms) pass. The rule is a shape, not a list of
     flag names, so a flag added upstream is refused too.
   - **Last, the pass list** (`filter/keys.rs`): a key not on the tool's list gets "This option
     is not supported in Clauseo." (fixed: it never repeats the key) and never reaches agent-browser, so nothing passes by being unknown
     and a key added upstream is refused until it is read. Every tool takes `extraArgs` and
     `timeoutMs` (checked above), and its own keys below, from agent-browser v0.41.1's schemas
     (`mcp.rs:832-1058`, `2044-2170`). Left off besides the keys refused by name: `webmcp`
     on `agent_browser_open` (an experimental Chrome feature for tools a page offers, which
     Clauseo does not offer) and `all` on `agent_browser_close` (every session in the socket
     folder; the guard runs one). A unit test reads agent-browser's own `tools/list` reply and
     fails on a key of its schemas that is neither passed nor refused.
     - `agent_browser_tools_profiles`: none.
     - `agent_browser_open`: `url`, `webgpu`.
     - `agent_browser_read`: `filter`, `outline`, `raw`, `readTimeoutMs`.
     - `agent_browser_snapshot`: `compact`, `delta`, `depth`, `full`, `includeUrls`, `interactive`, `selector`.
     - `agent_browser_back`: none.
     - `agent_browser_forward`: none.
     - `agent_browser_reload`: none.
     - `agent_browser_click`: `selector`, `human`, `newTab`.
     - `agent_browser_fill`: `selector`, `text`.
     - `agent_browser_type`: `selector`, `text`, `clear`, `delayMs`.
     - `agent_browser_press`: `key`.
     - `agent_browser_check`: `selector`.
     - `agent_browser_uncheck`: `selector`.
     - `agent_browser_select`: `selector`, `values`.
     - `agent_browser_scroll`: `selector`, `direction`, `amount`.
     - `agent_browser_wait_ms`: `ms`.
     - `agent_browser_wait_for_selector`: `selector`, `waitTimeoutMs`.
     - `agent_browser_wait_for_text`: `text`, `waitTimeoutMs`.
     - `agent_browser_wait_for_load`: `state`, `waitTimeoutMs`.
     - `agent_browser_screenshot`: `selector`, `annotate`, `format`, `fullPage`, `ifChanged`, `quality`, `threshold`.
     - `agent_browser_get_text`: `selector`.
     - `agent_browser_get_url`: none.
     - `agent_browser_get_title`: none.
     - `agent_browser_tab_new`: `url`, `label`.
     - `agent_browser_tab_list`: none.
     - `agent_browser_tab_switch`: `tab`.
     - `agent_browser_tab_close`: `tab`.
     - `agent_browser_close`: none.
6. A refused request is answered with its own id:
   `{"jsonrpc":"2.0","id":<same>,"result":{"content":[{"type":"text","text":"Clauseo does not allow <name> in the browser."}],"isError":true}}`
   for rule 5, with the text of rule 4 in place of that sentence for a tool refusal (and the
   `allowedDomains` and pass-list sentences above for theirs), and it never
   reaches the child. A refused notification (no `id`) is dropped unanswered.
7. Everything else passes: other methods (`initialize`, `tools/list`, ...) and calls to the
   core tools that rule 5 does not refuse.
8. The reply to a `tools/list` (from the running agent-browser or the one-shot) loses every tool
   off the allowlist, and each tool kept loses from its input schema every key off its pass
   list and the keys refused unless `false` (`advertised_tools`, `filter/schema.rs`), so
   neither agent is offered `agent_browser_eval`, `allowedDomains`, `session`, `path` or any
   other refused key; `extraArgs` is advertised as an `enum` of the allowed tokens, each time
   key above with its `maximum` (300000, or 1000 for `delayMs`), and `agent_browser_read` as "Read the open tab as
   agent-readable text." (title "Read page"), in place of agent-browser's text offering a `url`. The guard takes no agent argument: Codex and
   Claude get the same filter and the same list.

A unit test in `filter.rs` fails when the lists above differ from the code's.

### Chrome on the claimed port (the S27 launch fix)

**The bug.** As first built, the guard let agent-browser launch Chrome and pinned its debugging
port with `--remote-debugging-port=<--cdp-port>` in `AGENT_BROWSER_ARGS`. That was never run;
it rested on Chrome's switch rule alone (the last of a repeated switch wins,
`base/command_line.cc:447-449`), and the rule did hold. But agent-browser v0.41.1 puts its own
`--remote-debugging-port=0` first (`cli/src/native/cdp/chrome.rs:467`) and learns the port only
from the `DevToolsActivePort` file in the profile (`chrome.rs:885-976`), which Chrome writes only
when the port is 0 (`chrome/browser/devtools/remote_debugging_server.cc:366-396`,
`content/browser/devtools/devtools_http_handler.cc:293-309`). Its stderr fallback shares the
expired 30 s deadline and never reads (`chrome.rs:978-1000`, an upstream bug). So every
`agent_browser_open` through the guard failed after about 31 s with `os error 11 ...
outcome_unknown`, and the daemon's three launch retries (`chrome.rs:764`) left Chrome running.
No Chrome switch makes it write the file for a fixed port, on any OS.

**The fix.** The guard starts Chrome itself (`browser_guard/chrome.rs`) and agent-browser only
connects to it (`AGENT_BROWSER_CDP`; `flags.rs:689`, `native/actions.rs:4334-4436`):
- Chrome gets agent-browser's own headless flags (`chrome.rs:466-597`, less port 0) with the
  switches of "No background hosts" (below), the session's proxy with the `<-loopback>` bypass, the WebRTC flag, `--user-data-dir=<cwd>/
  chrome-profile-<run id>` (below) and `--remote-debugging-port=<--cdp-port>`; on Linux
  `--gpu-sandbox-failures-fatal` and, in a container, `--disable-dev-shm-usage`. Never `--no-sandbox`: agent-browser's rule adds it as
  root or in a container, and the guard dropped that exception ("Chrome's sandbox, never
  weakened", below). Its environment is agent-browser's less the `AGENT_BROWSER_*`
  names.
- The profile is the run's own, made fresh at the run's first Chrome start, kept across the
  run's later starts ("Lazy start and the idle stop", below) and deleted on the guard's exit
  ("Each run's own names", below). Before each start the guard reads and rewrites the kept
  profile's `Default/Preferences` and `Local State` without following a link at either name
  (`chrome/profile.rs`): each is read with `O_NOFOLLOW` on Unix and as the reparse point itself
  on Windows (a link reads as missing), and written to a new `.<name>.clauseo-new-<pid>-<n>`
  beside it (a name no earlier write had; the temporary files a write killed midway left are
  removed first, so a leftover never fails a later start), then renamed over the name, which
  replaces a link there instead of writing through it; a failed step says which file it was for
  ("cannot make Chrome's profile: could not write Default/Preferences: ...");
  `Default` and the staging folder must be real folders, and a link at either is replaced by
  one. On Unix the folder is opened once with `O_DIRECTORY|O_NOFOLLOW` and the temporary file
  (`O_CREAT|O_EXCL|O_NOFOLLOW`) and the rename are relative to it (`openat`, `renameat`,
  `write/unix.rs`), so a link swapped in for `Default` after its check fails the open and is
  never written through. On Windows both steps resolve the path again, so a junction swapped in
  between the check and the write would redirect it; that is bounded by the jail, since the
  guard runs in the agent's jail with the agent's rights (below), so such a write reaches nothing
  the agent could not write itself. Its
  `Default/Preferences` sends downloads to a staging folder in it (below) and allows "insecure
  content" (`mixed_script`) for `http://` pages only (`http://*:*`): Chrome otherwise holds an
  `http://` download of a "high-risk" type (`.md`, `.pdf`) until someone clicks Keep, which
  never happens headless (seen on iris). Its scope:
  - It is set only in the session's own profile, which the guard makes and deletes; no other
    Chrome profile and no user's Chrome sees it.
  - Its intended effect is to waive the insecure-download check, and only for downloads started
    from `http://` pages (Chromium 147 `insecure_download_blocking.cc:454-519`; that check has
    no feature switch of its own). An `http://` download from an `https://` page stays blocked,
    as in Chrome by default.
  - It may also let an `https://` frame inside an `http://` page load `http://` scripts (not
    confirmed in Chromium's source). The impact is low: the `http://` page around it can already
    be tampered with in transit, and the `https://` site itself would have to load scripts over
    `http://`. Every request still goes through the session's egress proxy.
  - The alternative, CDP's `Browser.setDownloadBehavior` `allow` (what agent-browser's own
    launch set, letting every download through), was rejected for the reasons `allowAndName` was
    (Downloads, below): the behaviour is one per browser context, agent-browser sets `default` on
    each connect, and Chrome resets it when the client that set it disconnects, so the guard
    would have to win that race on every connect.
- The guard starts Chrome and, before it waits for Chrome to listen, tells the reaper Chrome's
  pid (Unix; on Windows Chrome is in the job before it runs), so a guard killed during the wait
  leaves no Chrome. It then reads Chrome's stderr until `DevTools listening on ws://127.0.0.1:
  <port>/devtools/browser/<id>`, at most 15 s (giving up sooner if its parent goes), and refuses (exit 1, Chrome killed, agent-browser never started)
  unless the port is exactly `--cdp-port` and the endpoint has that form. It then writes one
  stderr line naming the port, never the endpoint (which grants control of the browser).
- **The full `ws://` endpoint, not the port** (orchestrator's ruling): for a port or `http://`
  value agent-browser looks the endpoint up with a plain reqwest client (`native/cdp/
  discovery.rs:307-308`) that honours the guard's `HTTP_PROXY`, so the lookup went to the egress
  proxy and failed; a `ws://` value skips it (`browser.rs:2920-2923`). `NO_PROXY` for loopback
  would have fixed the lookup but also let `agent_browser_read`'s client, which follows
  redirects (`read.rs:203-215`), reach loopback around the proxy after a redirect.

Behaviour that changes with it:
- **`agent_browser_close` only disconnects** (`browser.rs:1648-1652`: `Browser.close` only for a
  Chrome it launched), so the guard stops its Chrome itself after the close's reply ("Lazy start
  and the idle stop", below). Cookies, storage and history live until the session ends, then go
  with the profile. Before, each close deleted agent-browser's temp profile.
- **agent-browser's own idle timeout** (10 minutes) ends its daemon, not Chrome; the guard's
  idle stop, at the same 10 minutes, ends both ("Lazy start and the idle stop", below).
- **Chrome starts at the first browser call**, not at the session's start ("Lazy start and the
  idle stop", below): the endpoint holds Chrome's id, so agent-browser starts only after Chrome,
  and the guard answers the handshake without either.
- **Crash: restart once, then exit 1.** agent-browser does not watch a Chrome it did not launch
  (`browser.rs:1703-1709`), and a restarted Chrome has a new id, so the endpoint agent-browser
  holds would be stale. The guard polls its Chrome child every 250 ms. When Chrome exits the
  first time in a session, the guard ends agent-browser and its daemon, answers every call in
  flight with a JSON-RPC error (-32603, "Chrome exited ..."), keeps the profile and starts both
  again at the next tool call. The second time it ends agent-browser and exits 1 (fail closed,
  like a refused port), again answering the calls in flight. It also looks at Chrome once the
  relay ends, so a Chrome that died between two polls while agent-browser ended (the agent
  closing its stdin at the same moment) still makes the guard exit 1: an agent that has gone gets
  no restart.
- **Downloads** land in the matter: the guard's `--downloads`, which the host fills with
  `<matter folder>/downloads` (`{matter_downloads}`) and the guard makes; without the flag,
  `<cwd>/downloads`, the run folder, where the agent never looked (stage C, 2026-11-11: three
  PDFs saved there, the agent never told). Each file is moved there by the guard
  (`browser_guard/downloads.rs`): Chrome downloads into `<profile>/downloads-staging`, and every
  200 ms the guard moves each finished file (Chrome renames `*.crdownload`, or on Windows its
  first name `<guid>.tmp`, only when done: "Windows fixes from G17", below) into the downloads
  folder, with its OS download mark ("Downloads keep their OS marks", below). A name in the
  sandbox's `PROTECTED_NAMES` (`.codex`, `.claude`,
  `.agents`, `.clauseo`, `.mcp.json`, `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`) becomes
  `<stem> (download)<ext>`, compared without ASCII case, trailing dots and spaces, and with `ſ`
  read as `s`; a taken name gets ` (2)`. The move never replaces a file (`write::move_new`: a hard
  link and then the staging name's removal on Unix, `MoveFileExW` without
  `MOVEFILE_REPLACE_EXISTING` on Windows, whose "exists" errors, `ERROR_ALREADY_EXISTS` and
  `ERROR_FILE_EXISTS`, reach std as the Win32 code, not the HRESULT, so they read as
  `AlreadyExists`; its paths are made absolute and normalised before the `\\?\` prefix); a file that appears under the chosen name between the
  look and the move makes the mover take the next free name, 16 tries at most. A web page
  therefore cannot plant agent instructions or config in the downloads folder. The page's name can exist on disk in the staging folder for
  up to one 200 ms poll (up to 30 s on Windows and macOS while the mover waits for Chrome's
  mark, "Downloads keep their OS marks"); that folder is inside the session's browser state folder
  (`<data>/run/<session>/browser`), outside the matter and the work folder, where no agent loads
  instructions from. `Browser.setDownloadBehavior` `allowAndName` (files saved by GUID, so the
  page's name never touches the disk) was rejected: the behaviour is one per browser context, the
  last client to set it wins, agent-browser sets `default` each time it connects
  (`browser.rs:784`, `browser.rs:2563-2574`), and Chrome resets it when the client that set it
  disconnects. agent-browser's explicit `download` tool, with a path the agent picks, is not in
  `--tools core` and is unchanged.
- **The agent is told** (`downloads/saved.rs`). Each delivered file is recorded under the name
  the mover gave it, and the next tool result the guard relays carries `Saved <name> to
  downloads/ in the matter.` An `agent_browser_open` of a URL Chrome saves rather than shows (a
  PDF, with `plugins.always_open_pdf_externally`) fails in agent-browser with
  `net::ERR_ABORTED`; the guard waits up to 5 s for the mover and answers that call as a success
  naming the file, or saying the download is still in progress (no error) when a file is still
  in staging then. With nothing in staging by then, the error goes on as it was.
- **Launch options from the agent** (`extraArgs` and the like) have no effect: agent-browser
  launches nothing. `headed` and `webgpu` were refused already.

**No process outlives the guard.** Chrome is the guard's child, on Unix the leader of its own
process group. On every way out of the guard (stdin's end after the close request, a refused
port, an oversize line, Chrome's exit, the parent's end) the guard ends agent-browser, then on
Unix the daemon (SIGKILL to the pid of the process listening on `<socket dir>/run-<run id>.sock`,
from `SO_PEERCRED` on Linux or `LOCAL_PEERPID` on macOS; no listener, no kill), then Chrome's
process group (only while Chrome is unreaped, so the id cannot be reused), moves the last
finished downloads and deletes the profile. On Windows the job does all of it.
- **agent-browser's process group.** On Unix agent-browser leads a process group of its own, and
  the guard kills that whole group, before it reaps agent-browser and before the daemon kill, on
  every way out, agent-browser's own exit included: a CLI call of agent-browser's still running
  could otherwise start a daemon after the cleanup. A daemon that has already left the group
  (`setsid`) but not yet bound its socket when the guard looks is caught by the reaper, which
  ends the run's daemon once more about 1 s after the guard's `done` or its death; that is safe
  now that the daemon's socket is the run's own. One that binds later still finds Chrome gone and
  exits at its idle timeout.
- **The parent's end.** The guard notices that the process that started it has gone even when
  nothing closes its stdin. It notes its parent first thing, before anything slow, so a parent
  that dies while Chrome starts is still the one watched: on Unix the parent pid (a parent pid of
  1 at the start means the parent is gone already, as no Clauseo setup starts the guard from pid
  1), on Windows a handle to the parent (found with a Toolhelp snapshot, and counted only if it
  started before the guard, so a reused pid is not mistaken for it). A parent gone already (Unix:
  pid 1; Windows: no process under the pid, or one started after the guard) makes the guard exit
  1 at once; a parent Windows will not open a handle to leaves only stdin's end, with a note.
  While Chrome starts the guard looks every 250 ms; afterwards a thread polls the parent pid
  every 250 ms (Unix) or waits on the handle (Windows). Either way the guard then ends
  agent-browser and Chrome and exits 1. **Residual (left as is):** on Unix only a parent pid of 1
  counts as gone at the start. A parent that dies before the guard's first look, under a
  subreaper (which then becomes the guard's parent, so the pid is not 1), goes unnoticed; stdin's
  end, which the dead parent's pipe gives, still stops the guard.
- **A killed or crashed guard** (SIGKILL, an unhandled signal, `panic = "abort"`) cannot clean
  up. On Unix the guard first starts a reaper, `clauseo-mcp browser-reaper` (its own binary, in
  a process group of its own, `browser_guard/reaper.rs`), with a pipe on its stdin, and waits
  for its `ready`, which it writes once it holds its share of the run's lock (below). The guard
  writes Chrome's pid to it as soon as Chrome is started, agent-browser's as soon as it is,
  `reaped chrome` or `reaped agent` once it has killed or reaped that one itself (the reaper
  then never signals that pid or group, which could have been reused), and `done` once it has
  cleaned up itself. When the pipe ends without `done`, the reaper does the guard's cleanup for
  its own run alone, agent-browser's process group first. On Windows the job's last handle closes
  with the guard. The next run's sweep, or the host's run-folder removal, deletes a profile either
  leaves.
- **Each run's own names** (`browser_guard/runs.rs`). An MCP reconnect starts a new guard under
  the same `--cwd` and ports at once. With names shared by the session's runs, the killed
  guard's reaper deleted the new run's `chrome-profile` (the code owner's repro: 5 of 5 runs,
  140 ms after the new guard listened) and could kill its daemon. Now each run has:
  - an id, `<guard pid>-<8 random hex>`;
  - its profile `<cwd>/chrome-profile-<id>`, with Chrome's downloads staging folder inside it;
  - on Unix the agent-browser session name `run-<id>` (at most 23 bytes, which the socket
    folder's length check assumes), so the daemon's socket `<socket dir>/run-<id>.sock` is the
    run's own. On Windows `run-<id>-<n>`, whose derived daemon port is the claimed one ("Lazy
    start and the idle stop", below); there no reaper runs, and the job ends the daemon with its
    guard;
  - its Chrome record `<cwd>/chrome-profile-<id>.chrome` ("Chrome records", below);
  - a lock file `<cwd>/chrome-profile-<id>.lock`, which the guard and its reaper hold shared
    (`File::lock_shared`) for as long as either runs.
  The reaper gets the id (`--run`) and the session name, and deletes and kills only its run's.
  At its start each guard sweeps stale runs: one whose lock file it can lock exclusively (no
  guard and no reaper left; the OS drops a lock with its holder, so a reused pid cannot fool it)
  loses its profile, its Chrome record and then its lock file, and so does a profile with no
  lock file; a run whose
  lock is held stays, whatever its pid. The sweep and the making and locking of the new run's
  lock file happen under an exclusive lock on `<cwd>/chrome-profiles.lock`, so no sweep finds a
  lock file its run does not hold yet.
- The reaper and the guard run in the agent's jail, so they can signal nothing the agent could
  not. The guard holds no CDP connection of its own.

**Tests.** `crates/mcp/tests/guard/lifecycle.rs` runs the guard with stub Chrome and
agent-browser binaries (`examples/chrome_stub.rs`, `daemon_stub.rs`, whose daemon leaves the
process group and listens on the session's socket, and `parent_stub.rs`): stdin's end, a SIGKILL
of the guard, a SIGKILL of its parent while the test holds the guard's stdin, Chrome's exit, a
Chrome on another port, a Chrome that exits at start, and protected download names; after each,
no stub process is left and the run's profile and lock file are gone. `daemon_stub linger`
also leaves a process in agent-browser's group, which must be gone after the guard's exit and
after its SIGKILL.
`crates/mcp/tests/guard/races.rs` holds the guard in its wait for Chrome (a stub that never
prints its endpoint) and SIGKILLs the guard, or its parent, there: Chrome and the profile must be
gone, and, on Linux, every process whose command line names the test's folder; and a Chrome that
dies as the agent's stdin closes must still make the guard exit 1. It also runs the code owner's
repro: guard A is SIGKILLed once Chrome listens and guard B starts at once on the same `--cwd`
and ports; B's profile, staging folder and daemon must stay for 3 s, past A's reaper (on the
guard before per-run names it failed 5 of 5 runs, B's profile gone). And a daemon that binds its
socket only after the cleanup (`daemon_stub late`, in a group of its own) must be ended, after
the guard's SIGKILL and after its `done` (both failed without the reaper's second kill). Since
lazy start every one of these tests starts the browser with a first tool call.
`crates/mcp/tests/guard/lazy.rs` covers lazy start itself: the handshake and `tools/list` start
no Chrome, profile or daemon (on Linux only the guard and its reaper run); the idle stop ends
Chrome and the daemon, keeps the profile, and the next call starts both again with it; Chrome's
first death answers the call in flight with an error and the next call restarts it, its second
answers the call in flight and ends the guard; a SIGKILL of the guard while stopped, and during a
lazy restart before the new Chrome listens, leaves nothing; the first call waits for a busy
debugging port; and the Chrome record through the host's API (none, running, none at the idle
stop, the new Chrome after the restart, gone at the exit with the run settled; and a killed
guard's reaper deleting it). Unit tests cover the sweep, `runs_settled` and the Windows run name
(`runs.rs`), the record's parsing, `gone()` before and after a group's kill and the reaper's and
sweep's forget rule (`record.rs`), and the reaper dropping a pid the guard reaped. A unit test
puts a file under
the download's chosen name between the look and the move; it must not be replaced. `crates/mcp/tests/guard/real_chrome.rs` is the
regression test with the real agent-browser v0.41.1 and a real Chrome, through a test proxy that
serves `http://page.test`: `initialize`, `tools/list`, `agent_browser_open`, `_snapshot` (the
page's heading), four `_click`s that download `CLAUDE.md`, `claude.MD`, `.mcp.json` and
`AGENTS.md` (none arrives under a protected name), `_close`, and the guard's exit, after which no
process of Chrome's process group, no daemon and no process whose command line names the test's
folder (Chrome's crashpad handlers lead process groups of their own) is left; a SIGKILL of the
guard's parent after an `open`, after which the guard, Chrome and the daemon are all gone; and a
SIGKILL of the guard while it waits for Chrome's endpoint (Chrome's stderr hidden from it), once
Chrome and its helpers run, after which nothing of Chrome is left; and the code owner's repro
above with the real binaries, after which B's daemon is the same process and still serves B; and
lazy start with the real binaries: no Chrome after the handshake, the page opened by the first
call, Chrome's group and the daemon gone after the idle stop (3 s there) with the profile kept
and the record `none`, the page opened and read again after the next call, and nothing left at
the exit.
CI's Linux job runs
it with the pinned agent-browser and the runner's Google Chrome on merge groups and main
(`ci.yml`, "Fetch agent-browser for the guard's real-Chrome test"; not yet run there); without `CLAUSEO_TEST_AGENT_BROWSER` it skips with a note on
stderr. On the old guard it failed after 31 s with the `outcome_unknown` error above.

### No background hosts (`browser_guard/quiet.rs`)

Law firms will not want the browser talking to Google on its own, so an idle Chrome contacts no
host at all through the session's proxy. agent-browser's flags (`--disable-background-networking`,
`--disable-component-update`, `--disable-sync`) are not enough: G17 item 5 (300 s idle on
`about:blank`, iris, Chrome for Testing 147) saw `mtalk.google.com:5228`,
`clients2.google.com`, `accounts.google.com`, `www.google.com`, `android.clients.google.com`
and `update.googleapis.com`, all but the last within 3 s of the start. Each was named from a
netlog's URLs; Playwright's `chromiumSwitches` and its issue #42910 name the same ones.

`quiet.rs` adds, beside agent-browser's flags:
- **One `--disable-features` and one `--enable-features`** (Chrome reads only the last of
  each), agent-browser's entries plus: `OptimizationHints` (hint and model downloads,
  `optimizationguide-pa.googleapis.com`, seen from Google Chrome 157), `NetworkTimeServiceQuerying`
  (`clients2.google.com/time`), `AimEnabled` (`www.google.com/async/folae`),
  `PreconnectToSearch` (the preconnect to `www.google.com`), `MediaRouter` (Cast discovery on
  the local network), `AutofillServerCommunication` (form predictions), `MacAppCodeSignClone`
  (on macOS Google Chrome clones its whole app at every start, which macOS counted as Clauseo
  modifying an app: the "prevented from modifying apps" notice); and enabled
  `SkipListAccountsWithoutGaiaCookies`, Chrome 155's own fix for `ListAccounts`, which earlier
  Chrome ignores.
- **Switches:** `--disable-field-trial-config` (Chromium's compiled-in variations config),
  `--disable-breakpad` (crash reports), `--disable-extensions` and
  `--disable-component-extensions-with-background-pages` (extensions and their update checks),
  `--disable-domain-reliability` (error reports to Google), `--no-pings` (hyperlink auditing).
- **The component updater:** `--disable-component-update` skips only Chrome's main component
  list (`RegisterComponentsForUpdate`). Components registered elsewhere, such as the on-device
  model manifest (`ceofaddefefcbblgcgnibnonglccbfja`, registered in `PostBrowserStart`), still
  send on-demand update checks at start-up and start the update timer (Chromium's fix,
  "Make the component updater honor --disable-component-update", main@{#1707606}, is not in
  157). Google Chrome on CI's Linux runner sent `POST update.googleapis.com/service/update2/
  json` within 1 s of the start, on both tries in two merge groups (run 42257907901); on iris
  it came in one of three 300 s runs. `--component-updater=url-source=https://update.invalid:1/`
  is the narrowest switch that stops it: the component updater sends every check and ping to
  that one URL instead of its default and `http://` fallback
  (`component_updater_command_line_config_policy.cc`, `configurator_impl.cc` `UpdateUrl`),
  and port 1 fails with `ERR_UNSAFE_PORT` before any connection. Checked on Google Chrome 157
  with `fast-update` added: without the URL, update checks to `update.googleapis.com` and
  component downloads from `edgedl.me.gvt1.com`; with it, four checks to `update.invalid:1`,
  each `ERR_UNSAFE_PORT`, and no update host. Installed components keep working; none updates.
- **GCM:** the enterprise user-policy invalidation listeners are made for every desktop profile
  with no switch or policy of their own; they check in to `android.clients.google.com`, register
  there (FCM senders 245350905893 and 585406161706, `components/invalidation/
  invalidation_constants.h`) and hold `mtalk.google.com:5228` open. `--gcm-checkin-url`,
  `--gcm-registration-url` and `--gcm-mcs-endpoint` are `about:blank`, which Chrome cannot
  fetch: the check-in fails on the spot with no connection (netlog:
  `ERR_UNKNOWN_URL_SCHEME`), so nothing registers. Web push, which needs GCM, does not work
  in the session.
- **Sign-in:** Chrome fetches `accounts.google.com/ListAccounts` at the start (its sync metrics
  recorder) whatever `--disable-sync` or `signin.allowed` say (on iris the profile's
  `signin.allowed: false` was reset to true at the start). `--gaia-url=https://gaia.invalid:1` moves
  Chrome's own Gaia origin to port 1, which is on Chrome's unsafe-port list, so the fetch fails
  before any connection (netlog: `ERR_UNSAFE_PORT`, retried locally). Pages the agent opens on
  `accounts.google.com` would load as any site, but `accounts.google.com` is in `DENY_HOSTS`
  (`host/src/browser/deny_hosts.rs`), so the proxy refuses it for browser sessions anyway, and
  moving the Gaia origin costs nothing a page could have used. Chrome's own sign-in, never used
  here, cannot work.
  Chrome isolates its Gaia origin in a process of its own; `--isolate-origins=https://
  accounts.google.com` keeps that for the real host, so site isolation is unchanged.
- **Preferences** (merged into the profile's `Default/Preferences`, beside the downloads ones):
  `safebrowsing.enabled` and `scout_reporting_enabled` false, `translate.enabled` false,
  `net.network_prediction_options` 2 (no preconnect or prefetch), `alternate_error_pages` and
  `search.suggest_enabled` false, `browser.enable_spellchecking` false (no dictionary
  download), `url_keyed_anonymized_data_collection` false, autofill profiles and cards off.
  Chrome kept every one of them across a run (read back from the profile on iris).

**Closed by the deny list: `clients1.google.com` from branded Chrome on Windows and macOS
(RLZ).** Installed
Google Chrome 157 on Windows contacted `clients1.google.com:443` through the proxy about 90 s
into an idle session; Chrome for Testing did not. From Chromium's source (tag 157.0.8103.38) it
is RLZ's financial ping, `https://clients1.google.com/tools/pso/ping?as=chrome&brand=...`
(traffic annotation `rlz_ping`, "cannot be disabled in settings"; `rlz/lib/lib_values.cc:45-47`,
`rlz/lib/financial_ping.cc:301`), started from `chrome_browser_main.cc:1665-1682` after the
profile preference `rlz_ping_delay`, 90 s by default (`chrome_rlz_tracker_delegate.cc:51`),
clamped to 20-200 s (`components/rlz/rlz_tracker.cc:44-45,294`). RLZ is built only into branded
Chrome for Windows, macOS and ChromeOS, and pings only for a brand code off Chrome's organic list
(`google_brand.cc` `IsOrganic`); its state is per machine (`HKCU\Software\Google\Common\Rlz` on
Windows), so the session's fresh profile does not stop it, and with the ping refused its pending
events make it repeat at every Chrome start. No switch, feature or preference turns it off
(`rlz_ping_delay` only moves it to at most 200 s; `--test-type` makes the delay zero), so
`quiet.rs` has nothing for it. Linux Google Chrome 157 with the guard's switches, 180 s headless
and 180 s headed, made no request at all (its binary has no `tools/pso/ping`), so it was not
reproduced, and the Windows machine's brand code was not checked. The fix: `clients1.google.com`
is in `DENY_HOSTS` (`host/src/browser/deny_hosts.rs`, `rlzs_ping_host_is_denied`), which stage
C's egress proxy refuses silently for browser sessions, with no card. Chrome still asks the proxy
for the host, but the request is refused there, so nothing leaves the machine; Chrome's ping
just fails, and repeats at the next start. The denial applies to browser sessions only; a page
in the session that loads something from `clients1.google.com` loses that request too.

**Safe Browsing is off, deliberately.** What that costs depends on the Chrome:
- With Chrome for Testing nothing is lost: it made no Safe Browsing traffic at all on iris, so
  it had no lists and no lookups to warn from.
- With branded Google Chrome, real-time phishing and malware warnings are given up. Chrome
  157 fetched its real-time lookup keys from `www.gstatic.com/ohttp_gateway`, which is not
  denied (not in `DENY_HOSTS`), so its hash-prefix check (a prefix of every page's hash sent
  to Google through a relay) would have warned.

The controls instead: the egress proxy's deny list; for downloads, files keep their OS
download marks (see "Downloads keep their OS marks"), so the OS still checks a file the lawyer
opens; and a Clauseo-kept block list of malware and phishing hosts, which is on the later list
(S27 brief). Nothing else here weakens security: no
`--disable-web-security`, no certificate, sandbox or site-isolation change (a unit test refuses
those switches and checks the one feature list of each kind).

**Measured.** G17 item 5 on iris, 300 s idle, Chrome for Testing 147: before, the six hosts
above; after, none. The same 300 s with Chrome started directly with the guard's switches,
Google Chrome 157 (branded, the CI runner's kind): before, `clients2.google.com`,
`www.gstatic.com`, `www.google.com`, `accounts.google.com`,
`optimizationguide-pa.googleapis.com`; after, none. `update.googleapis.com` came in one of three
300 s runs without the change on iris, and on CI (above); the url-source switch stops it.
`real_chrome::idle` holds it: past the page it opens, every request the test proxy sees in
10 s is for `page.test`.

Under lazy start (below) every start of the run's Chrome, the first call's and each restart
after the idle stop or a crash, gets the same switches, and the preferences are merged into
the kept profile's `Default/Preferences` again before each start, over whatever Chrome wrote
back. `real_chrome::idle::a_chrome_restarted_on_the_kept_profile_contacts_no_host_but_the_page`
holds it for a restart: after the idle stop (15 s there) the next call starts Chrome on the kept
profile, and in its 10 s idle the proxy sees only `page.test`.

### Chrome's sandbox, never weakened (`browser_guard/chrome/sandbox.rs`)

The rule: the guard never passes `--no-sandbox` or any other switch that turns off or loosens
Chrome's own sandbox, refuses to start Chrome with one, and refuses the browser when the sandbox
cannot start. There is no retry without the sandbox. Enforced in the launcher, with tests, not
by convention.

**The switches** (Chromium main, November 2026), matched as Chrome reads them: after `--`, `-`
or `/`, whitespace trimmed (all Unicode whitespace, as Chrome on Windows trims it,
`base/command_line.cc:654`), the name compared without case (Windows lowercases it,
`base/command_line.cc`), any `=value`:
- `sandbox/policy/switches.cc`: `no-sandbox`, `disable-gpu-sandbox`,
  `disable-landlock-sandbox`, `disable-namespace-sandbox`, `disable-seccomp-filter-sandbox`,
  `disable-setuid-sandbox`, `disable-webnn-compiler-sandbox`, `no-zygote-sandbox`,
  `allow-sandbox-debugging`, `gpu-sandbox-allow-sysv-shm`, `allow-third-party-modules`,
  `service-sandbox-type`;
- `content/public/common/content_switches.cc`: `no-zygote`, `single-process`, `in-process-gpu`,
  and the switches that put a program of the caller's choosing in front of or instead of a
  sandboxed child: `renderer-cmd-prefix`, `utility-cmd-prefix`, `zygote-cmd-prefix`,
  `gpu-launcher`, `browser-subprocess-path`;
- earlier Chromium's `disable-gpu-appcontainer` and `disable-gpu-lpac`;
- `--disable-features` naming any feature of `sandbox/policy/features.cc`, or any name with
  `sandbox`, `sbox`, `appcontainer`, `lpac`, `seccomp`, `landlock` or `outofprocess` in it
  (feature entries read as `base/feature_list.cc` does: `*` prefix, `<trial` and `:params`
  off). `outofprocess` covers `AudioServiceOutOfProcess` (`content_features.cc`: disabled, the
  audio service runs unsandboxed in the browser's process) and `UseOutOfProcessVideoEncoding`
  (`media/base/media_switches.cc`);
- `--enable-features` naming `NetworkServiceInProcess2` (`content_features.cc`, the network
  service in the browser's process) or its old name `NetworkServiceInProcess`, or any name with
  `inprocess` or `inbrowserprocess` in it (`RunVideoCaptureServiceInBrowserProcess`,
  `UseUnexportableKeyServiceInBrowserProcess`). agent-browser's own feature list has the old
  name, which current Chrome ignores; the guard dropped it;
- `--gpu-sandbox-failures-fatal` with any value (`=no` turns it off); the guard passes it bare.

**The GPU sandbox on Linux.** A GPU process whose seccomp sandbox cannot start (driver threads
running before it) goes on unsandboxed with only a warning unless `--gpu-sandbox-failures-fatal`
is passed (`sandbox/policy/linux/sandbox_linux.cc`; the browser forwards the switch to the GPU
process, `gpu_process_host.cc`). The guard passes it on Linux, the only OS that reads it
(with Chrome OS); there the GPU process ends instead of running unsandboxed.

**Flags from `chrome://flags`.** The kept profile's `Local State` holds what `chrome://flags`
turned on (`browser.enabled_labs_experiments` and its `_origin_lists`,
`components/webui/flags/flags_ui_pref_names.cc`), which Chrome applies as switches at its next
start, past the check above. Before each start the guard removes both keys; nothing else in
`Local State` changes (`chrome/profile.rs`, `without_flags`).

`launch` checks every argument it built and refuses to spawn on a match (a guard bug, not a
host condition). The guard's own command line refuses (exit 2) agent-browser's arguments, and
`AGENT_BROWSER_ARGS`, naming any of these anywhere in a value (`--args=...,--no-sandbox`).

**What can reach Chrome's command line.** Only the guard's own constants, the proxy URL (checked
to be `http://127.0.0.1:<port>`), the profile path and, since route 2 (decision record 0060), the
`--remote-debugging-pipe` switch with, on Windows, the pipe's two handle values (no port). Nothing the agent sends:
agent-browser only connects to the guard's Chrome (`AGENT_BROWSER_CDP`) and never launches one,
so its `--args`, `AGENT_BROWSER_ARGS` (fixed to the WebRTC flag) and the config file (`{}`,
written by the host) never reach Chrome; and the filter refuses every flag-shaped string in a
tool call and every `extraArgs` token but six output flags (`filter.rs`).

**The refusal.** Chrome's stderr, read until Chrome answers the guard's `Browser.getVersion` on
its `DevTools` pipe (route 2, decision record 0060; before it, up to the endpoint line), is
matched against the messages Chromium prints when the sandbox cannot start; a match seen with the
answer still refuses, and a pipe that ends first waits up to 2 s for stderr to say why
(`chrome/pipe.rs`). The reader goes on for that Chrome's life: a match after the start was
accepted (or one that lost the race to the answer) stops Chrome and agent-browser, answers what
is in flight with the refusal, and refuses every later call the same way, starting no browser
again (`chrome/stderr.rs`, `relay.rs`). The messages:
- Linux, `content/browser/zygote_host/zygote_host_impl_linux.cc`: "No usable sandbox!",
  "Running as root without --no-sandbox is not supported", "Zygote process exited prematurely",
  "Failed to receive boot message from zygote", "Failed to receive hello message from zygote";
  `sandbox/linux/suid/sandbox.c`: "Failed to move to new namespace", "The setuid sandbox is not
  running as root"; `sandbox/linux/suid/client/setuid_sandbox_host.cc`: "The SUID sandbox helper
  binary" (missing, or not configured correctly); `sandbox/policy/linux/sandbox_linux.cc`:
  "Failed to instantiate the setuid sandbox client"; `content/app/content_main_runner_impl.cc`:
  "Zygote cannot be disabled if sandbox is enabled";
- Windows, `sandbox/policy/win/sandbox_win.cc`: "Sandbox cannot access executable" (the
  broker's other launch errors are debug-build logs only);
- macOS, `sandbox/mac/seatbelt_exec.cc`: "SeatbeltExec" (a child cannot receive its profile).

On a match, whether Chrome exits or goes on (Windows' broker leaves the browser running), the
start fails with its own kind (`session::StartError::Sandbox`): the tool call gets exactly "The
browser couldn't start its own protection on this computer, so Clauseo won't use it.", Chrome's
tree is killed, and the guard exits 1, its stderr naming the fixed part Chrome printed (never the
line, which can hold a path). A failed start ends the guard, so Chrome is never started again.
On Linux as root (the effective user, `geteuid`) the guard refuses the same way without starting
Chrome, which refuses its sandbox as root itself. In a container Chrome starts with its sandbox, with
`--disable-dev-shm-usage` (shared memory files in the temp folder, not a small `/dev/shm`: no
sandbox change); where the sandbox cannot start there, it is refused. Linux is not a tier 1
platform. The host cannot tell the refusal apart yet: no protocol change.

CI's real-Chrome tests run under `no_new_privs`, where the setuid sandbox cannot start, so a
wrapper script there adds `--no-sandbox` (`tests/guard/real_chrome.rs`). That is the test
harness, never production; the guard sees only the wrapper's path.

Tests: `chrome/sandbox/tests.rs` (every switch in every spelling, the feature lists, a failure
line per message, the host table), `chrome/tests.rs` (`chrome_args` on every OS, as root and in
a container, has no weakening argument), `tests/guard/sandbox.rs` (a stand-in Chrome printing
each message, exiting or not: the exact refusal, one launch, no agent-browser; an early exit
with unknown text: the ordinary failed start, one launch; agent-browser arguments naming a switch
refused), `chrome/tests.rs` also `--gpu-sandbox-failures-fatal` on Linux and the root refusal
through `launch`, `chrome/profile/tests.rs` the `chrome://flags` reset.

### Lazy start and the idle stop (`browser_guard/session.rs`, the S27 release blocker)

As first fixed, Chrome started with the guard: every session that loaded the browser server paid
a Chrome start and about 310 MB PSS, used or not. Now nothing of the browser runs until the
agent's first tool call, and an idle browser stops.

- **At the guard's start** only the guard runs, with its reaper on Unix. The run's names are
  claimed as before, and the run's Chrome record says `none` (below).
- **The handshake without a browser** (`relay/oneshot.rs`). agent-browser's MCP server keeps no
  state between messages: `initialize`, `ping`, `tools/list` and `shutdown` are answered from
  the tool table and the request alone, and only `tools/call` runs its CLI, daemon or browser
  (v0.41.1 `mcp.rs:661-725`). So while the browser is stopped the guard answers every request
  but a tool call with a one-shot agent-browser: the same program, arguments and environment
  less `AGENT_BROWSER_CDP`, the request written and stdin closed, its whole lines relayed until
  it exits (at most 10 s, then killed). It runs in its own process group told to the reaper
  (Unix) or in the job (Windows), and the guard kills that group once it exits. A one-shot that
  exits non-zero, or after `shutdown`, ends the guard with that code, as the running one's exit
  does. Notifications while stopped are dropped, as agent-browser drops them. The answers are
  agent-browser's own, so no copy of its tool list can drift; each costs a process start (about
  20 ms on iris). A pinned tool list in the guard was rejected for that drift.
- **The first tool call** starts the browser, under the relay's state lock so a second call
  waits: the guard waits up to 15 s for the claimed debugging port to be free (a bind probe on
  127.0.0.1, every 100 ms; the run an MCP reconnect replaced may still be ending its Chrome
  there), starts Chrome on it with the run's profile, waits for it to listen as before, then
  starts agent-browser with its endpoint and forwards the call. A call the filter refuses starts
  nothing. If any step fails (the port stays taken, Chrome is refused or does not listen,
  agent-browser does not start), the call gets a JSON-RPC error (-32603), whatever started is
  ended and the guard exits 1, as a failed start did before.
- **The idle stop.** After 10 minutes (`IDLE_STOP`, the same as agent-browser's daemon idle
  timeout) with no tool call in flight and none answered or started, the guard stops the
  browser: agent-browser's process group and the daemon, then Chrome's group (Unix; the job's
  processes on Windows), each reaped and told to the reaper, with the last downloads moved. The
  profile stays, so tabs' cookies and storage survive to the next start; tabs themselves do not.
  Requests that are no tool call (a `tools/list` from the agent) do not keep the browser alive.
  The next tool call starts both again as the first did. The guard looks at the idle time at
  least once a second. A test-only variable, `CLAUSEO_TEST_GUARD_IDLE_MS`, shortens the stop; it
  exists only in builds with the crate's `test-support` feature, which only its own tests enable.
- **The stop at `agent_browser_close`** (B2, defence in depth). agent-browser only disconnects
  from the guard's Chrome, so Chrome and its loopback debugging port lived on after the agent's
  close until the idle stop (10 minutes) or the host's stop of an idle agent (5 minutes); Codex
  closes at the end of every turn. Now, once agent-browser's reply to a close has gone to the
  agent, the relay's thread stops the browser exactly as the idle stop does, keeping the profile,
  so the port lives only from a turn's first browser call to its close. The stop runs after the
  reply, never before it: its wait for Chrome's group (up to 5 s) does not delay the agent, and
  the profile is only kept, never deleted, here. It is skipped when a request went to
  agent-browser after the close (the agent browses again; the idle stop covers it) or the agent
  has gone (the final stop follows). A close whose reply is an error stops the browser too. A
  close while the browser is stopped starts nothing: the guard answers it with agent-browser
  v0.41.1's own result (`relay.rs` `CLOSED_RESULT`, which the real-Chrome test
  `a_close_while_stopped_starts_nothing_and_gets_agent_browsers_result` compares with the real
  binary's); a close that waited on the state lock for a start in progress goes to the started browser and
  stops it again. The guard's own close at stdin's end is unchanged. Cost: the next open is a
  cold start, median 0.32 s against 0.02 s warm (max 0.34 s and 0.04 s, 10 runs each on
  openclaw-gateway, Chromium 147, agent-browser v0.41.1, debug guard). Giving agent-browser a
  pipe to Chrome instead of the port is for after the launch.
- **Generations.** Each start and stop moves a counter on, and every report of a child's
  threads carries it, so a line or an exit from a browser the guard has already stopped is
  dropped and never answers a later call or ends the guard. Calls in flight are tracked by id;
  when the browser stops under them (Chrome's death, the guard's end) each gets a JSON-RPC error
  (-32603) rather than no answer.
- **The guard's end.** Whatever ends the relay (Chrome's second death, agent-browser's exit or
  oversize line, a refused port, the parent gone, the agent's EOF), the guard marks the state
  ended under its lock and stops the browser in the same hold of it. The agent pump keeps
  reading stdin while the guard cleans up and exits, so from then on it answers every request
  with that JSON-RPC error itself ("the browser server ended before this call was answered") and
  starts neither the browser nor a one-shot; a one-shot starts, and is stored where the end
  kills it, only under the same lock. Before this, a tool call arriving after the final stop
  started a Chrome that nothing killed (Chrome has no parent-death signal), on the claimed port,
  which the next session's first call then waited out and failed on (found in review: 9 of 14
  stub rounds and 4 of 4 real-Chrome rounds of a call flood after the second crash).
- **Windows: a session name per run.** The daemon's port derives from the session name (a Java
  string hash folded into 49152 to 65534, v0.41.1 `connection.rs:423-431`), and the host claims
  the port of its own name. The guard now names the run `run-<id>-<n>` with the smallest `n`
  whose derived port is the claimed one (`runs::windows_session`; about 16 000 hashes of short
  strings on average, a million at most), so a restarted run's CLI never reaches a dying run's
  daemon on the same name, and the port checks still hold. If no `n` fits within the limit the
  guard keeps the host's name, with a note.

**Measured on iris** (Chrome for Testing 147, the real agent-browser v0.41.1, debug builds of
the guard, a scratch script: the PSS of every process of the session, summed from
`/proc/<pid>/smaps_rollup`, 5 s after the step, one sample each):

| Step | Before (eager start, f75dec36) | After (lazy start) |
| --- | --- | --- |
| 2 sessions, after `initialize` and `tools/list` | 32 processes, 476.9 MiB | 4 processes, 2.7 MiB |
| 1 session, after its first call (`open about:blank`) | 17 processes, 321.8 MiB | 17 processes, 316.4 MiB |
| 1 session, after the idle stop (15 s here; before: the same wait, no stop) | 16 processes, 313.8 MiB | 2 processes, 2.2 MiB |

Two Chromes share library pages, so the two-session row is less than twice one session.
Another Chrome of the same build ran on iris throughout, which lowers every Chrome row alike.
`browser_session_memory_p95` stays unmeasured.

**Settled runs** (`browser_guard::runs_settled(cwd)`, for the host before it deletes
`run.browser`). It is `true` when every guard run under `cwd` has finished its cleanup: no
`chrome-profile-<id>` folder is left and no `chrome-profile-<id>.lock` is held. It probes each
lock file with an exclusive `try_lock` and releases it at once: a live run holds its share, so
the probe fails and takes nothing from it; a guard or reaper taking its share at that instant
waits the probe out (`lock_shared` blocks). A run in the microseconds between making its lock
file and taking its share (under the sweep lock, which the probe does not take) reads as
settled: it has started nothing yet, so there is nothing to clean up. A free lock file with its
profile still there is not settled (the cleanup has not finished; the next sweep finishes it);
a free lock file alone is. `chrome-profiles.lock` and other names do not count. It means
**cleanup finished, not Chrome dead**: Chrome has no parent-death signal, so it can outlive a SIGKILL of both the guard
and the reaper, and a run whose browser idled out stays unsettled until its guard exits, though
no Chrome runs. The host's Chrome-dead signal for #532 stays "the agent's tree is gone and the
CDP port refuses a connect", with the records below.

**Chrome records** (`browser_guard::chrome_groups(cwd)`, for stage C's "Chrome is gone" check:
the CDP port alone cannot tell "dead" from "still starting, not listening yet"). Each run keeps
`<cwd>/chrome-profile-<id>.chrome`, always written to `<record>.tmp` and renamed over it:
- `none` after the run is claimed, and again once the guard has killed and reaped Chrome at a
  stop (idle, crash, a failed start);
- `starting` just before Chrome is spawned;
- `running <pgid>` on Unix (Chrome leads its own group) or `running <pid> <creation time>` on
  Windows, right after the spawn, before the reaper is told; again at every lazy restart;
- deleted by the guard at its exit, after Chrome is reaped and the profile deleted, before the
  run's lock is released. A reaper cleaning up for a killed guard, and the next run's sweep (for
  a run whose lock is free, or whose lock file is gone), delete it before the profile and the
  lock go, but only when it names no Chrome that may live: `none`; a `running` process that is
  gone (the reaper first kills the group it was told and waits up to 5 s); or `starting`, once
  nothing runs with the run's profile. A live `running` group stays.

**A `starting` record is closed, not expired.** A guard SIGKILLed between the `starting` and
`running` writes may have spawned Chrome without telling anyone its pid, and that record used
to stay forever, so `chrome_groups` read `Starting` for the run until the host's cap, even
with nothing alive. Expiring it after a set time was rejected: it would say "gone" about a
Chrome that may run. Instead the window is closed where it opens:
- **Unix** (`record/scan.rs`): the reaper and the sweep list the processes and pick those whose
  command line holds the exact argument `--user-data-dir=<the run's profile>` (Chrome and its
  helpers carry it, and the profile's name is the run's own, so nothing else matches); each is
  killed with SIGKILL (its whole group when it leads one, as Chrome does), and the listing is
  read again every 100 ms, up to 5 s, until none is left. Then the record goes. Linux reads
  `/proc/<pid>/cmdline`; macOS lists with `proc_listallpids` and reads `sysctl KERN_PROCARGS2`
  into one buffer of `KERN_ARGMAX` bytes per listing, matching only the area's `argc` arguments,
  never its executable path or environment (`record/scan/procargs.rs`). Another user's process
  is skipped on macOS (its arguments are refused); on Linux its `cmdline` is readable, so one
  naming the run's profile would be found, its kill would fail with `EPERM` and the record would
  stay.
  A listing that fails, or cannot read the scanning process's own arguments (a jail, `hidepid`),
  is not trusted: the record stays `Starting`, the one case left. A pid is signalled only while
  its fresh command line names the profile, so no pid read from a file is acted on. The
  process crate's listing (`crates/process`, `os`, `name_match`) matches executables and
  parents, not command lines, so the guard has its own small one.
- **Windows**: no reaper; the guard's Job Object (kill on close) ended Chrome with the guard,
  so once the run's lock is free the next sweep deletes a `starting` record at once.

`chrome_groups` returns one `ChromeState` per run that is not settled, and per other run whose
record was left naming something but `none`: `None`, `Starting` or `Running(ChromeProcess)`.
A live run with no record yet reads `None`; a free run with a profile and no record, a record
that cannot be read or parsed, and a `starting` whose scan failed (above) read `Starting`,
which the host treats as alive until its cap. `ChromeProcess::gone()` is true only
when Chrome is surely gone: on Unix `kill(-pgid, 0)` fails with `ESRCH` (a group's id is not
reused while any member lives, so a reused id only reads as alive); on Windows no process has the
pid, or the one that has it was created at another time, or it has exited, opened with
`PROCESS_QUERY_LIMITED_INFORMATION`; access denied, or any other failure, reads as alive. So it
never says "gone" while Chrome may live; a false "alive" only makes the host wait until its cap.
AGENTS.md warns against acting on a pid read from a file, which can name a reused process: the
record is read-only, probed and never signalled or killed, and every doubt fails safe, so the
rule's danger does not arise. The guard and the reaper kill only the pids they spawned or were
told over the pipe, as before, and, for a `starting` record, the processes a fresh listing
shows running with the run's own profile.

### Windows fixes from G17 (`downloads.rs`, `downloads/marks.rs`, `logon.rs`)

G17's Windows run (clauseo-acp-private #436, `measurements/g17-browser/results/windows/NOTES.md`,
Chrome for Testing 157.0.8103.38, Google Chrome 157.0.8103.39, Edge 156.0.4314.58) found two
bugs in the guard; a third change, the condition for Safe Browsing off, makes downloads keep the
OS's marks. Chromium source below is `main` as of 2026-11-06.

#### Downloads on Windows: Chrome's `<guid>.tmp`

**The bug.** Item 7's download failed to land in 7 of 10 runs with Chrome for Testing and 1 of 4
with Google Chrome (`requested but not found in any download folder within 20 s: cancelled`).
Before Chrome knows a download's name it writes it to the file `base::CreateTemporaryFileInDir`
makes in the download folder (`components/download/internal/common/base_file.cc`,
`BaseFile::Initialize`); on Windows that is `<uuid>.tmp`, a lowercase random UUID
(`base/files/file_util_win.cc`, `CreateAndOpenTemporaryFileInDirWithFlags` and
`FormatTemporaryFileName`); on Unix `.com.google.Chrome.XXXXXX`, which the mover already skipped.
The mover skipped only `*.crdownload` and the Unix names, so it moved the half-written file to
`downloads\<guid>.tmp` (a watcher saw it there 126 ms later) and Chrome's rename to the final
name never happened.

**The fix.** `in_progress` treats `<8-4-4-4-12 hex>.tmp` as in progress on every OS (upper case
too, since Windows names ignore case); any other `.tmp`, such as `notes.tmp`, is a finished
download and moves. A move Windows refuses because the file is open without delete sharing
(`MoveFileExW`'s sharing violation, from Chrome or a scanner) leaves the file in staging for the
next sweep, as before; a unit test now holds it.

**Accepted:** a page can name its download `<guid>.tmp` (`Content-Disposition` or
`<a download>`). That file never moves and is deleted with the profile: the download is lost,
but nothing gets past the guard.

#### Downloads keep their OS marks (`downloads/marks.rs`)

Files the guard moves into `<cwd>/downloads` carry the OS's mark for a file from the internet,
so SmartScreen, Defender, Office's Protected View and Gatekeeper check them when the lawyer opens
them: on Windows the Mark of the Web, the `Zone.Identifier` stream; on macOS the
`com.apple.quarantine` attribute. This is the condition for Safe Browsing off: the guard does not
rely on Safe Browsing, but on the OS checking each file. Where no mark can be kept, downloads are
held back (fail closed).
- **Chrome marks every download, Safe Browsing on or off.** `DownloadItemImpl` always asks for
  the rename with annotation (`download_item_impl.cc`: "even if it already has the right name,
  we need the annotation"); `ChromeDownloadManagerDelegate::ConnectToQuarantineService` binds
  the quarantine service with no pref, policy or Safe Browsing check
  (`chrome_download_manager_delegate.cc`). On Windows `QuarantineFile` runs Attachment Services
  (`IAttachmentExecute::Save`, which also starts the antivirus scan) or writes
  `[ZoneTransfer] ZoneId=3` itself for an empty file or when Attachment Services is unavailable
  (`components/services/quarantine/quarantine_win.cc`); on macOS it sets the quarantine
  properties (`quarantine_mac.mm`). A failed mark does not fail the download
  (`base_file.cc`, `ANNOTATION_FAILED`). Windows' own "do not preserve zone information"
  policy makes Attachment Services write none.
- **The wait: up to 30 s for Chrome's own mark.** Chrome marks after the rename to the final
  name (`download_file_impl.cc`, `RenameWithRetryInternal`), and Attachment Services' `Save`
  "has been known to take longer than 10 seconds" (`quarantine_win.cc`). A move during the scan
  would make Chrome fail the download and let out a file the antivirus would have deleted in
  staging. So on Windows and macOS a finished file without a mark stays in staging until Chrome's
  mark appears, at most 150 polls (30 s, `MARK_WAIT`). Each file waits on its own: a slow one
  holds back no other, and a file Chrome has marked moves on the next poll. Only setups where
  Chrome never marks (the Windows policy above) pay the 30 s. The sweep after Chrome has stopped
  does not wait.
- **The mark is made sure of in staging, then the file moves.** Once the wait ends, the guard
  checks the mark in the staging folder, which Chrome made and the agent cannot reach, and writes
  one where needed; the move then keeps it: `MoveFileExW` within one volume renames the file with
  its streams, the Unix hard link is the same inode with its attributes. `write::move_new` has
  no copy fallback: a matter on another volume than the data folder gets no download (the
  move fails with `CrossesDevices`; the file stays in staging and goes with the profile), and
  the agent is told once that the file was not saved, never given it without the mark. Nothing is
  written after the move, so no write lands in the agent-writable downloads folder, follows a
  link planted there, or leaves a moment where the file is there unmarked.
- **The zone rules (Windows).** A `Zone.Identifier` whose `ZoneId` is 1 (intranet), 2 (trusted),
  3 (internet) or 4 (restricted) is kept as it is, Chrome's `HostUrl` included, as Edge keeps it.
  A page cannot pick its zone: Chrome strips `:` from download names, so a page cannot plant a
  stream, and Attachment Services maps the zone from the source URL (`data:` falls back to
  `about:internet`, `blob:` uses the page's origin), so 1 and 2 come only from the firm's own
  zone settings. No stream, `ZoneId=0` (this computer), or a stream whose `ZoneId` does not read
  is replaced with `[ZoneTransfer]\r\nZoneId=3\r\n` (no `HostUrl`: the guard does not know the
  source). The guard's mark goes on even where Windows' policy said not to preserve zone
  information: the browser is the agent's, and the lawyer opens what it fetched.
- **macOS.** A `com.apple.quarantine` already there is kept as it is. A file without one gets
  `0081;<hex seconds>;Clauseo;`, the time being the file's last change (when Chrome finished it).
- **Fail closed where no mark can be kept.** At the first finished file the guard probes the
  staging folder: it writes a scratch file there (`.clauseo-mark-probe`), marks it, reads the
  mark back and removes it. If that fails (a FAT or exFAT drive, a share without streams or
  extended attributes), no download goes into `<cwd>/downloads`: files stay in staging and are
  deleted with the profile, the downloads folder gets one plain note, `DOWNLOADS-BLOCKED.txt`
  (made new, never replacing a file), saying downloads are held back because the folder's drive
  cannot record the "downloaded from the internet" mark that Windows and macOS use to check
  files, and the guard says so once on stderr. A single file whose mark cannot be written after
  a good probe also stays in staging, noted once, and is tried again each poll.
- **Lazy start.** Each Chrome start has its own mover, so the probe runs again at the first
  finished file after each start, and each file's wait starts over. Chrome's idle stop, like the
  guard's exit, runs the sweep that waits for no mark: what finished is marked in staging and
  delivered, and staging keeps only unfinished files (and, where downloads are held back, the
  held files, which go with the profile when the session ends).
- **Linux** has no such mark: the probe passes without writing, the mover does not wait, and
  downloads are delivered as before.

**Tests** (`downloads/tests.rs`): a file without a mark waits, then moves marked (on Linux at
once); a marked file moves while an unmarked one waits; an injected probe failure holds every
download in staging with one `DOWNLOADS-BLOCKED.txt`; the real probe passes on the test machine's
drive and leaves nothing; the `ZoneId` parser and rules; on Windows, moved files keep zones 2 and
3 (with `HostUrl`) and get `ZoneId=3` for zone 0, a garbled stream and none; on macOS, an
existing quarantine value is kept and a missing one written.

#### Executable downloads (`downloads/held.rs`)

**Ruling** (orchestrator): the agent never delivers an executable. Chrome holds a download it
rates dangerous (on Windows every `.exe`, with Safe Browsing off) under the name
`<prefix> <n>.crdownload` until someone clicks Keep: `<prefix>` is
`IDS_DOWNLOAD_UNCONFIRMED_PREFIX` in Chrome's language ("Unconfirmed" in English) and `<n>` a
number from 0 to 1 000 000 (`download_target_determiner.cc`, `kUnconfirmedFormatSuffix`).
Headless nobody can click, so the file never got its own name, the mover never delivered it,
and the agent waited for it in vain.

**What the guard does.**
- The mover matches that name (a prefix without a dot, a space, 1 to 7 digits, `.crdownload`),
  records each such file once and never moves it.
- The next tool call's result the guard relays gets one more text block after agent-browser's
  own content, which stays as it is: "Clauseo does not deliver executable downloads. The
  browser held back 1 download as an executable or another file type it treats as dangerous,
  so it was not saved to the downloads folder and will be deleted. Tell your user it was not
  delivered." A result with no `content` gets it as its only block; an error reply carries
  nothing and the note waits for the next result. The note cannot name the file: Chrome's held
  name carries nothing of it.
- When Chrome stops (the idle stop, a crash's stop, the guard's exit, and on Unix the reaper's
  sweep after a killed guard) the held files are deleted from staging, tried for up to 1 s while
  Windows still refuses; the profile's deletion at the guard's exit takes any left.

**Why a block in the next result.** agent-browser 0.41.1's MCP tools have no download tool: a
download starts from a click or an `open`, and the click's result comes back before
Chrome names the file (up to one 200 ms poll later). The guard already reads every reply line to
take its id off the in-flight list; adding one block to a tool call's result changes none of
agent-browser's content, and needs no new message type the agent's client would have to know.
The reply is then re-serialized by serde_json (same values, key order and spacing may differ).

**Accepted.** A download still in progress whose own name has no extension and ends in a space
and a number (`Report 12`) looks the same while it is written: the agent is told it was held,
and a stop in that window deletes it. It still lands if it finishes while Chrome runs.

**Tests**: `downloads/held/tests.rs` (the names in English, German and Japanese and the near
misses, the note's place and its once-only telling, the mover's record, the clearing at the
mover's finish and the reaper's sweep); `tests/guard/held.rs` (a held file in staging; the next
tool result through the built guard carries the note, the one after it does not).

#### No failed logon at start (`logon.rs`)

**The bug.** Item 2: every launch of Chrome for Testing and of Edge wrote one event 4625 (process
`chrome.exe` or `msedge.exe`, the signed-in user, logon type 2, sub-status `0xc000006a`, bad
password); 20 launches gave 20. With the lockout policy (5 tries in 30 minutes) the account
locked out (4740), and `win ssh` to the machine failed until it unlocked. A lawyer's machine
with a lockout policy would lock the lawyer out of their own account.

**The cause.** Chromium's blank-password check,
`chrome/browser/password_manager/password_manager_util_win.cc` `CheckBlankPasswordWithPrefs`,
calls `LogonUser(<user>, L".", L"", LOGON32_LOGON_INTERACTIVE, ...)`: an interactive (type 2)
logon with an empty password, which fails with a bad password on any account that has one. It is
the only `LogonUser` in the browser (the others are in `remoting/` and the Google credential
provider). At start it is reached from the first tab: `ChromeAutofillClient`'s constructor calls
`SupportsDeviceReauth` when `AutofillAiWalletPrivatePasses` or `AutofillAmbientAutofill` is on
and the entity data manager has not checked yet (`chrome_autofill_client.cc`,
`entity_data_manager.cc` `ShouldUpdateReauthAvailability`: once per launch), which goes
`CanAuthenticateWithBiometricOrScreenLock` (`device_reauth/win`),
`AuthenticatorWin::CanAuthenticateWithScreenLock`, `DeviceAuthenticationPresent`,
`CheckBlankPassword`. Other callers (payments' and Autofill AI's re-auth, the password
manager's re-auth) go the same way. A domain-joined machine never gets there
(`base::win::IsEnrolledToDomain` in `DeviceAuthenticationPresent`), and neither does an account
`NetUserGetInfo` cannot read; a local account on a stand-alone machine, as on the VM, does.

**The fix.** `CheckBlankPasswordWithPrefs` skips the logon when Local State's
`password_manager.os_password_last_changed` is above 0 and not older than the account's password
(`NetUserGetInfo`'s password age, which logs no logon), and then returns
`password_manager.os_password_blank`. The guard writes both into a new profile's `Local State`:
`os_password_last_changed` = `"9223372036854775807"` (`i64::MAX`, as a string: Chrome keeps an
int64 preference as a decimal string, `base::ValueToInt64`, and a number there would read as the
default 0 and recheck) and `os_password_blank` = `false`. That is the narrowest setting: it
stops this one call on every path to it, whichever feature asked; it changes no switch, no
feature, no sandbox and no site isolation. Chrome then believes the account has a password, so a
re-auth prompt (never reached headless) would ask for it. A feature switch was rejected: the
callers are several features, with one `--disable-features` shared with "No background hosts".

**Restarts on the kept profile** (lazy start). Before each start on the run's kept profile,
`ready_profile` reads Chrome's own `Local State` and puts back either key that is missing or
that Chrome would not read (`os_password_last_changed` not a decimal string above 0,
`os_password_blank` not a boolean), keeping everything else Chrome stored there. Chrome's own
rewrite of the two keys is kept: after the skipped check it stores the password's real change
time plus 1 s and the answer it read (`CheckBlankPasswordWithPrefs`, the end), which keeps
skipping the logon while the account's password is unchanged. If the lawyer changes the
Windows password during the session, the next restart's check would run once and log one 4625;
re-asserting `i64::MAX` at every start would avoid that, but would overwrite Chrome's own
value, so the guard keeps Chrome's.

The profile also turns off **Chrome's password manager** (`credentials_enable_service`,
`credentials_enable_autosignin` and `credentials_enable_passkeys` false in
`Default/Preferences`): the agent should not save or fill passwords or passkeys. That alone
would not stop the logon (the autofill path above does not read it). These preferences are
merged into `Default/Preferences` beside the "No background hosts" ones (`quiet.rs`), whose
keys they do not share, and put back at every restart like them. A new profile's
`Local State` holds only the two `password_manager` keys.

**Edge.** Edge is Chromium and logged the same event; its Local State is expected to hold the same
`password_manager.os_password_*` keys, from the shared `components/password_manager` code. Edge's
source is not public, so this rests on the VM's re-run, which found 0 events 4625 for Edge as for
Chrome (Not verified).

**Tests.** `downloads/tests.rs`: Chrome's in-progress names (GUID `.tmp` in both cases,
near-GUIDs that are not), a half-written `<guid>.tmp` that stays through sweeps and moves once
renamed, a `notes.tmp` that moves, and on Windows a file held open without sharing that a later
sweep moves. `logon.rs`: the written `Local State` and `Preferences` hold the settings, in the
types Chrome reads.

### Requirements on stage C's proxy and jail

The guard cannot enforce these; stage C's egress proxy and sandbox must.

- **The proxy refuses local destinations for browser sessions.** After DNS resolution, it
  refuses loopback, unspecified, private and link-local addresses (the ranges the `url` rule
  lists, and their IPv6 forms) for every browser session's request, with no "Allow this site?"
  card and no way for the lawyer to allow them. Reason: `AGENT_BROWSER_PROXY_BYPASS=<-loopback>`
  sends loopback through the proxy, and if the proxy forwarded it, a page at
  `http://127.0.0.1:<stream port>/` passes the stream server's Origin check (`http.rs:127-146`)
  and can post to `/api/command` (`http.rs:270-290`), which relaunches Chrome with any
  arguments, executable or profile; `/api/sessions` has no Origin check at all
  (`http.rs:249-268`). A name that resolves to a local address, a redirect, or a page's own
  `fetch` all reach the proxy without passing the guard's `url` check, which is why that check
  is only extra defence. The smoke test needs a test-only exception for its local page.
- **The proxy handles absolute-form requests.** For `http://` targets, Chrome and reqwest send
  `GET http://host/path` to the proxy, not `CONNECT`; the proxy must apply the same rules to
  those.
- **The jail allows one socket folder, made by the host.** On Unix agent-browser keeps its
  socket in a folder outside `--cwd` (the state path is over the 103-byte socket limit). Since
  #257 the host makes it (`BrowserSocketDir`: `/tmp/clauseo-ab-<16 random>`, mode 0700,
  lstat-checked, removed once the agent's process tree was killed; an agent that ignores its
  kill and the Unix daemon, which leaves the tree, can outlive that) and the jail may use only that
  folder, not create it. The guard makes nothing there: it checks the folder it is given and
  refuses to start on a failed check.
- **`<state>/browser` and the browser's loopback ports, in the jail: the jail adds nothing
  beyond itself.** This restates stage C's two requirements that `--cwd` (`<state>/browser`)
  sit outside what the agent can write and that the agent's own tools be kept off the daemon's
  socket and Chrome's CDP and stream ports (none has authentication, `daemon.rs:548`). On the
  in-jail path neither can hold: one Seatbelt profile cannot tell the agent from the browser,
  so everything Chrome may write or reach, the agent may too, and the guard, which checks its
  folders only at start (`browser_guard.rs`), cannot stop a later swap of one for a link. What
  keeps it safe is that a swapped link, or a direct CDP or stream call, reaches nothing beyond
  the jail: Seatbelt checks resolved paths, and Chrome is jailed too. Real separation needs
  Chrome in its own jail, the outside-jail fallback (`BrowserLaunch::OutsideJail`), which is a
  row of G17 item 1.
- **The host treats `<state>/browser` as agent-writable.** The host runs outside the jail, so it
  follows no link there when it reads or writes: agent-browser's config file (already so:
  `browser::write_config` refuses a linked folder and replaces a link at the file name),
  Chrome's profile, and downloads (the host reads neither yet; whoever adds the read keeps
  this rule).
- **Stage C's `BrowserSocketDir` and `ports::claim_port` merged in #257.** The host makes the
  socket folder per session (`AGENT_BROWSER_SOCKET_DIR = BrowserSocketDir::path()`) and claims
  the CDP, stream and Windows daemon ports (host part, "Ports and socket folder"). The jail
  policy is not built on main yet: R17 takes both from the launch's `RunFolders::browser_session`
  where it builds the session's policy, `PolicyBuilder::browser_socket_dir(&session.socket_dir)`
  and `Loopback::Ports(session.ports.loopback())` (CDP, stream, then the daemon's on Windows).
- **No daemon outlives its session** since the S27 launch fix: the guard, or its reaper when
  the guard is killed, ends it ("Chrome on the claimed port"). The host still does not kill it
  by PID.

### The host part (the second S27 pull request, `crates/host`)

#### Which Chrome (`host/src/browser/chrome.rs`)

The launch-prep thread (`actor/turn/launch_checks.rs`), never the actor, picks each session's
Chrome and keeps it on the session's `RunFolders` (`chrome`), which fills
`{browser_executable}`. It looks only when `tools.browser` is on and there is a proxy, so a
session that cannot get the browser makes no file system calls for it. Before any of the steps
below, the prep reads the firm's own Chrome, Edge and Chromium `RemoteDebuggingAllowed` (registry
`HKLM`/`HKCU`, `SOFTWARE\Policies\Chromium` too; macOS managed preferences files,
`org.chromium.Chromium` too; Linux `managed` policy folders of Chrome, Edge (`/etc/opt/edge`)
and Chromium (`/etc/chromium`), at most 256 files of 16 MiB each;
`clauseo_settings::chromium_policy`, `host/src/browser/rd_policy.rs`), taking what Chrome's own
conversion takes (a `REG_SZ` `"0"` is false). Chrome for Testing reads its own policy key and
chrome-headless-shell none, so a false anywhere starts no browser at all, and the entry drops with
`BrowserBlockedByPolicy`. Nothing set, or a value Chrome would not take, does not block; a place
that cannot be read (not missing: denied, failed or past a cap) means nothing is known, so with no
false elsewhere the entry drops with its own `BrowserPolicyUnreadable`, read again at the next
launch, or at once when the lawyer presses Try again (`HostCommand::RecheckBrowserPolicy`, from
the settings window only since run 2 (main before), off the actor, one read at a time, `Unreadable` after 10 s on the host clock;
`HostEvent::BrowserPolicy` says what it found, a running session keeps its header, `Blocked`
re-words the headers that said unreadable, and each later launch's read keeps that state). The
firm's Clauseo policy `browser.allow_when_remote_debugging_disabled` (policy only, a
security key, default false) overrides both. Each unread place and bad value is logged once per
host, with no path (`docs/firm-it.md`, "Browser automation and RemoteDebuggingAllowed"). In
order:

1. Google Chrome installed (Windows only since run 2; on a Mac see "On a Mac, only Clauseo's own
   copy" below): on macOS `/Applications/Google Chrome.app/Contents/MacOS/Google
   Chrome`, then the same under `~/Applications`; on Windows `%ProgramFiles%`,
   `%ProgramFiles(x86)%`, then `%LOCALAPPDATA%`, each with `\Google\Chrome\Application\chrome.exe`.
2. Windows only: Microsoft Edge (`%ProgramFiles(x86)%`, then `%ProgramFiles%`, with
   `\Microsoft\Edge\Application\msedge.exe`), only while `EDGE_ALLOWED` is true. It is false
   until G17 item 4.
3. Chrome for Testing in `<app data>/browsers/chrome-<version>/`, highest dotted version first,
   with the binary where the zip puts it: `chrome-mac-arm64/Google Chrome for
   Testing.app/Contents/MacOS/Google Chrome for Testing` (and `chrome-mac-x64/...`),
   `chrome-win64\chrome.exe`. A version folder without its binary is passed over. Skipped on
   Windows ARM64. `<app data>` is the host's data folder.
4. Otherwise none: `BrowserNotInstalled`.

The download that fills step 3 is the next section.

Linux (development and CI only): `/usr/bin/google-chrome`, then `/usr/bin/chromium`. A path
counts when it is a regular file, following links (an installed Chrome may be one). In
`<app data>/browsers/` a version folder must be a real folder (`file_type`, no link followed)
and the binary, links resolved, must sit under the browsers folder, so a planted link picks
nothing. That folder must stay outside what any agent can write (in tier C too). Every root comes in through `ChromeRoots`
(`HostConfig::with_chrome_roots`; production uses `ChromeRoots::system`, which reads `HOME`,
`ProgramFiles`, `ProgramFiles(x86)` and `LOCALAPPDATA`). The tests use one fixture folder per
case (`browser/chrome/tests.rs`), ARM64 included, and `tests/host/browser.rs` checks that the
Chrome found reaches `session/new`. `with_browser_executable` stays as a test-support override.

**agent-browser's config file.** The guard refuses an `AGENT_BROWSER_CONFIG` that names no
file, so the same prep, once it has found a Chrome, makes `<data>/browser/` (through no link
below the data folder, 0700 on Unix) and writes `{}` to `agent-browser.json` there, atomically,
at every such launch (`browser::write_config`, through the host's write path). What was there is
never kept: a planted file could set agent-browser's `provider` or `profile`. A link at the
file's name is replaced, never followed. A failed write is logged with the file's path and the
session gets no Chrome, so the entry drops with `BrowserNotInstalled`; since the Chrome is the
last of the drop reasons, an off switch, the firm's `managed-mcp.json`, no slot or no proxy
still shows first. `BrowserNotInstalled` is the nearest existing reason; a reason of its own
would be a protocol change. `tests/host/browser.rs` checks the file after a browser session
starts and that its path is the one the profile's entry names. The smoke test writes its own
config file, which stands in for this one.

#### Ports and socket folder (`host/src/browser/session.rs`)

For a session that can get the browser (`tools.browser` on, a proxy, a free slot, and a
`browser` entry from the profile hook), the launch-prep thread, after finding its Chrome,
claims a `BrowserSession`:

- `BrowserPorts { cdp, stream, daemon }`, each a stage C `PortClaim`: `cdp` and `stream` from
  `ports::claim_port()`, `daemon` on Windows only (below). No other session of this host is
  handed them while they are held. They fill `{cdp_port}`, `{stream_port}` and `{daemon_port}`.
  (2026-11-15, record 0060: the stream port is gone. The host claims no `stream` port and the
  profile passes no `AGENT_BROWSER_STREAM_PORT`; agent-browser's stream server is off.)
- macOS and Linux: one `BrowserSocketDir` (`BrowserSocketDir::create()`), whose `path()`, the
  `/tmp/...` form, fills `{socket_dir}`; never `canonical()`, which on macOS is 8 bytes longer
  (`/private/tmp/...`) and counts against the socket path's 103 bytes.
- agent-browser's session name, `{session_id}`: the session's id on macOS and Linux.

The `BrowserSession` rides on the launch's `RunFolders` (in an `Arc`; the thread's turn state
is its one lasting holder) and drops with the run folder in `launch_checks::discard`, off the
actor: after the agent's process tree was killed (`clauseo-process` kills what is left of the
tree however the agent ends), or when the agent never started. Processes can outlive that
kill, and the claims drop anyway: an agent that ignores its kill (`StopStep::Unresponsive`,
logged), and any jailed process that calls `setsid`, which `killpg` does not reach, such as
agent-browser's Unix daemon, which the guard or its reaper ends ("Chrome on the claimed port").

**Residual risk: a claimed port taken by another host.** A claim holds within this host process
only (stage C's `ports`). Chrome, the stream server and agent-browser's daemon bind only at the
agent's first browser tool call (and again after an idle stop), and the stream
server and the daemon fall back to another port
when theirs is taken. So a second host on the same machine (two OS users, or two Windows users
sharing one loopback range) can be handed a port this host claimed but has not bound yet. This
host's jailed agent could then reach that host's Chrome on its CDP port, and this host's
`.port` and `.stream` files never appear, so the guard's checks never fire. The odds are low on
macOS (two hosts drawing the same ephemeral port in the window before the first tool call); on
Windows, S15's per-launch rules (exact ports per launch, never the whole range, and a
listener-side rule) close it; the upstream mitigation is a pipe or socket mode for CDP and the
stream (vercel-labs/agent-browser#2313). Stage C's next sandbox PR also retires released ports
for the host's life on Unix. Dropping the session releases the ports
and removes the folder and its lock file. A claim that fails, or a token the claims cannot fill
(`{socket_dir}` on Windows, `{daemon_port}` elsewhere), leaves the browser out with
`BrowserNotInstalled` and a log line.

At host start, once the store is open, `BrowserSocketDir::sweep_stale` removes the socket
folders an earlier host left in `/tmp` (no id is kept: no launch is live yet; a folder whose
lock another live host holds stays). `HostConfig::with_browser_socket_root` (test support)
moves both the folders and the sweep to a test folder.

**The Windows name search.** agent-browser derives its Windows daemon port from the session
name (`connection.rs` `get_port_for_session`, no namespace): start with `h: i32 = 0`; for each
character `c`, `h = (h << 5).wrapping_sub(h).wrapping_add(c as i32)`; the port is
`49152 + (h.unsigned_abs() % 16383)`. The jail's Windows range is 61080 to 61179, so the
remainder must be 11928 to 12027. The host draws random names of 16 characters from the guard's
charset (`A-Z a-z 0-9 _ -`, from the OS's random source) until a name's port is in the range and
`ports::claim_port_at(port)` claims it (`AddrInUse` draws again), at most 200,000 draws (a
name lands in range about once in 164), then fails typed (`ClaimError::NameSearchExhausted`).
That name is agent-browser's session name, and the port goes to the guard as `--daemon-port`,
which checks the daemon's `.port` file (guard part, "The ports agent-browser reports"). Upstream issue
vercel-labs/agent-browser#2313, a daemon port set by the caller, would remove the search.

Amended 2026-11-07 (S15 PR7): tier B's range moved to 46100 to 46199 and is for tier B's
listeners alone, so the browser claims outside it: `ports::claim_browser_port` for the CDP and
stream ports, `ports::claim_browser_port_at` for the daemon's, which takes any port of 49152 to
65534 that isn't held. Nearly every draw now claims; the 200,000-draw bound stays.

**Missing sidecars.** The same prep checks that the browser entry's `clauseo-mcp` (its command)
and agent-browser (its `--agent-browser` argument) are files. A development build has no
agent-browser: a missing one leaves the browser out with `BrowserNotInstalled` and a log line
naming the file, and claims nothing.

#### The Chrome for Testing download (`host/src/browser/install.rs`, part 3)

agent-browser's own `install` writes under the home folder, which Clauseo cannot move on
Windows, so the host downloads Chrome for Testing itself, once the lawyer agreed.

**Wire.** `HostCommand::InstallBrowser {}` starts it and answers `Done` at once; while one runs
it answers `Done` and does nothing (no second download), except while a cancelled one is still
ending: then a new download starts once its `Failed { cancelled }` is out. `HostCommand::CancelBrowserInstall
{}` stops it, and does nothing when none runs. Neither stores a receipt. Every app subscriber gets
`HostEvent::BrowserInstall { state }` as it goes: some `Downloading { bytes, total }` (at most
four a second, only once `Content-Length` is known), `Unpacking`, then one `Done` or one
`Failed { code, message }`. The app's copy keys on `code` (`BrowserInstallFailure`, an open
enum: `network`, `size_mismatch`, `disk_space`, `host_refused`, `signature`, `unpack`,
`unsupported`, `cancelled`); `message` is for the log. The latest state goes into every app catch-up:
the running download's last step, or the last download's end until the next one starts. So a
window that lagged, resubscribed after a pause or the watchdog, or reloaded hears where the
download stands, its end included. The desktop bridge admits both commands from the main window only (0012, 0028);
the event goes to main's app feed and, since run 2, the settings window's, whose Privacy section says it (0028).

**Flow.** One download at a time, on a thread of its own; the actor never waits on it.

1. The machine: `mac-arm64`, `mac-x64` or `win64`. Linux, Windows ARM64 and the rest:
   `unsupported`. The platform and `<app data>` are the launch prep's `ChromeRoots`, so the
   search looks where the download writes.
2. `<app data>/browsers/` is made (0700, through no link). Under 1 GB free there
   (`statvfs` on macOS, `GetDiskFreeSpaceExW` on Windows): `disk_space`. A failed read only
   warns.
3. The version list, at most 1 MiB. Its URL must be `https://googlechromelabs.github.io/...`.
   Stable's `version` must be dotted digits (32 bytes at most), and the `chrome` URL for the
   platform must equal, byte for byte,
   `https://storage.googleapis.com/chrome-for-testing-public/<version>/<platform>/chrome-<platform>.zip`.
   Else `host_refused`, before anything downloads. The list has no hash (checked 2026-11-02),
   so integrity is HTTPS to Google's host plus the size check.
4. The zip goes into `browsers/.partial-<version>-<random>/chrome.zip`. Its size must equal
   the final response's `Content-Length`; a response without one fails too (`size_mismatch`).
5. Unpacking (`Unpacking`): first the zip's entry names are read in Rust, from the central
   directory and each local header (zip64 included). Refused: absolute names, `:` (drives and
   streams), `\`, `..`, `.` and empty segments (a folder entry's trailing `/` aside), segments
   ending in a dot or a space (Windows drops those), control characters, names that are not ASCII (macOS and
   Windows match names ignoring Unicode case and normalisation, so two spellings could slip an
   entry under a link entry), a name twice
   (ignoring ASCII case), a Unicode-path extra field naming another file, and any entry under a
   link entry (made on Unix or OS X), compared segment by segment, so every path has one
   spelling. Then `ditto -x -k` (macOS) or `tar -xf` (Windows) unpacks into `.partial-…/chrome/`.
   Then the result is walked without following links: a link must be relative, must never
   climb above the unpack folder at any step when read as text from its own folder (so it
   cannot leave and come back by that folder's name, which changes at the rename), and must
   resolve inside; anything not a file, folder or link is refused. The browser binary must be a file
   where the search expects it. Else `unpack`.
6. The signature (next paragraph).
7. Whatever is at `chrome-<version>` (a folder the search passed over, a file, a link, never
   followed) is removed, `chrome/` is renamed to `browsers/chrome-<version>/` and walked again
   there (removed if that fails), and the working folder goes.

Every failure removes the working folder. A cancel, the lawyer's or the host's shutdown, ends
the running tool's process tree and waits for it to exit before that removal; shutdown waits for
the download's last state. At start a thread removes every `browsers/.partial-*` a crash left
(folders with their contents, links and files themselves, never a link's target; a link at
`browsers` itself is not followed), and the first
download waits for it.

**Tools.** Each is an absolute path, never a `PATH` lookup: `/usr/bin/curl`, `/usr/bin/ditto` and
`/usr/bin/codesign` on macOS; `curl.exe` and `tar.exe` in `GetSystemDirectoryW()` (System32) on
Windows. A missing tool is `unsupported`. Each runs through `clauseo_process::spawn_in_tree`. curl
gets `-q` first (no `.curlrc`), then `--proto =https --proto-redir =https --tlsv1.2 --fail
--location --max-redirs 0 --max-filesize 419430400 --connect-timeout 30 -y 60 -Y 1` (`CURL_FLAGS`).
Since run 2 the zip's request takes the block list's route: `--proxy` with the firm's
`network.upstream_proxy` when set, else the system's proxy for the URL (`HTTPS_PROXY` with
`NO_PROXY`, then the OS's settings or PAC, `clauseo_sandbox::upstream_for`), else `--noproxy '*'`,
so no environment variable goes around the route; a setting that does not read downloads
nothing (`network`). Trust: the host's `/usr/bin/curl` runs outside any sandbox and reads the
macOS trust store, where a firm's TLS-inspection root is installed (`agent/loads/tls_roots.rs`
records that only Claude's sandboxed curl falls back to `/etc/ssl/cert.pem`); no host-wide CA
setting exists (`network.ca_certs` is per agent), and the pinned hash still gates what lands.
`--max-redirs 0` tightens the agreed `3` (security review): any redirect fails as curl's exit
47, `host_refused` (a retry would meet the same redirect). HTTPS to Google's host is the whole
integrity check while the signature does not enforce, so a redirect to another https host
must not replace it; neither URL redirects today (checked 2026-11-04). curl's exit 63 (over
the 400 MiB cap) is `size_mismatch`, any other failure `network`. Progress comes from polling the file's size and the `-D` header file every 250 ms. The tools sit behind
`InstallTools`; the tests use fakes (`HostConfig::with_browser_install_tools`).

**Signature.** macOS: `codesign --verify --deep --strict` on the app bundle, then `codesign -dv`
must show `TeamIdentifier=EQHXZ8M8AV` (Google). Windows: `WinVerifyTrust` (Authenticode) on
`chrome.exe`, without fetching revocation. The result is logged; it fails the download
(`signature`) only while `SIGNATURE_REQUIRED_MAC` or `SIGNATURE_REQUIRED_WINDOWS` is true. Both
are false: nobody has checked here whether Chrome for Testing is signed. The by-hand check below
decides, and a later PR flips the constant.

**Quarantine.** curl sets no `com.apple.quarantine` attribute, so Gatekeeper does not check the
download when Chrome starts. HTTPS to Google's host, the size check, and the logged `codesign`
result are the checks today.

**By hand.** On a Mac (arm64 and Intel) and on Windows x64:
`cargo test -p clauseo-host --lib real_download -- --ignored --nocapture` downloads the real zip
into a temporary folder. Record what it logs, then run `codesign -dv --verbose=4` on the app, or
`Get-AuthenticodeSignature` on `chrome.exe`, and note whether it passes.

#### On a Mac, only Clauseo's own copy (amended 2026-11-30, run 2)

**Why.** macOS charged the installed Google Chrome's self-update to Clauseo: started by Clauseo
for a session, Chrome's updater ran as Clauseo's child, and the system asked the lawyer whether
"Clauseo wants to manage apps" (App Management). Rohan chose option A: Clauseo never starts the
lawyer's own Chrome, or any browser of theirs, on a Mac, only its own Chrome for Testing, which
has no updater.

**Which Chrome.** On a Mac `chrome::find` looks only at step 3, `<app data>/browsers/`, and takes
only the pinned version's copy (`browser::pin`, below), with its own bundle
id (`com.google.chrome.for.testing`). Google Chrome, Edge, Brave and the rest are never taken,
wherever they are installed. Windows and Linux are unchanged.

**One pinned build** (amended 2026-11-30, Rohan's decision). Each Clauseo release pins one
Chrome for Testing build: its version, and each Mac zip's size and SHA-256, in
`crates/host/src/browser/pin.rs`, the pin's one home (as Node's is in
`crates/agents/src/snapshot/embedded.rs`; the repo has no pins file for runtime downloads). On a
Mac `chrome::find` takes only `browsers/chrome-<pinned version>/`, and the download fetches only
the pinned zip: one whose size differs from the pin's is `size_mismatch`, one whose SHA-256
differs is `host_refused`, before anything unpacks. The hash is the gate; the signature check
stays logged. Google's version list and its moving Stable play no part any more, so steps 3 of
the flow above (the list, its URL and version checks) no longer run. `pin/tests.rs` fails when
the machines the download serves and the pinned zips part, or a pin is malformed.

**Updating Chrome is a step in each release.** Pick Stable from Google's version list, fetch
both Mac zips from the pinned address for it, hash each (`shasum -a 256`) and note its size, and
write the three into `pin.rs` (its module doc has the steps). A Mac with an older copy downloads
the new build at its next start. Pinned 2026-11-30: 158.0.8127.88, `mac-arm64` 200,337,306
bytes, `mac-x64` 213,548,436 bytes (their SHA-256 in `pin.rs`).

**Download by default.** The desktop wires `HostConfig::with_browser_auto_install` on macOS. With
it, and the browser's switch on, the host starts the download above by itself once it serves
(not during start-up, which waits for a running download), and again when the switch turns on.
No `InstallBrowser` is needed. Before anything, the download's thread reads the firm's browser
policy as a launch does (`RdPolicy::recheck`, with `browser.allow_when_remote_debugging_disabled`):
when it keeps the browser off nothing downloads and the browser's availability says why; on a
block every copy in `browsers/` goes too, while an unreadable place keeps them, since the next
read may pass. The pinned copy already in place costs nothing: no tool runs, no network. Once the pinned copy is in place every other `chrome-<version>` folder goes. None is in
use: `chrome::find` takes no other version and sessions end with the host, so another copy is
one an earlier release used (a Chrome a crashed host left running from it is the exception, as
in "cleanup finished, not Chrome dead"). Whether removing such a bundle can itself ask for
"manage apps" was not checked; it happens once per Chrome bump. The unpacked arm64 copy is 377
MB. The first use waits for it: a session started before `Done` has no browser
(`BrowserNotInstalled`), and the next one has it.

**Where it shows.** Settings › Privacy's Browser row, while the switch is on and not locked, the
one place the app says why the agent can't browse (nothing under the message box since run 2):
the share downloaded, the check, or the failure (out of space, or any other way), and that Clauseo
tries again at its next start; else why the host last found the browser not ready. That is
`HostEvent::BrowserAvailability`, app-wide and in every catch-up: each launch's browser entry sets
it (got the browser: none; `BrowserNotInstalled`, `BrowserBlockedByPolicy`,
`BrowserPolicyUnreadable`, `BrowserBlockedEdge`, `BrowserBlockedChrome` or
`BrowserPerUserChromeOnly`: that reason; left out for another reason: unchanged), and a policy
re-read's end does too (a clean read lifts a policy reason). Where a re-read can help (a policy
that blocks or could not be read) the row offers Try again, `RecheckBrowserPolicy`, which the
bridge now admits from the settings window only; after a clean read the row says the browser
comes with the next conversation (`settings/sections/browser-note.ts`,
`store/browser-state.ts`; 0028 lets the settings window's feed carry `browser_install`,
`browser_policy` and `browser_availability`).

**Signature, checked by hand.** The zip of 158.0.8127.88 for `mac-arm64`, unpacked with `ditto
-x -k`, is signed ad hoc only: `codesign -dvvvv` shows `Signature=adhoc`, `TeamIdentifier=not
set` and `flags=0x20002(adhoc,linker-signed)`, and `codesign --verify --deep --strict` fails ("code
has no resources but signature indicates they must be present"). So `SIGNATURE_REQUIRED_MAC`
stays false: required, it would refuse every download and leave a Mac with no browser. The
integrity checks stay HTTPS to Google's host with no redirect, the URL's exact form, the size
check, the pinned SHA-256 (since the pin), and the unpack walk. `mac-x64` was not checked.

#### Slots and limits (`host/src/browser/limits.rs`)

`slot_limit(total_memory_bytes)` is 2 at 8 GiB or less, 4 above. The idle timeout (600000 ms),
default timeout (30000 ms) and max output (25000 characters) are the guard's alone
(`crates/mcp`); the host keeps no copy. PR-B's `with_browser_slots`
stand-in is gone. The actor holds a `BrowserSlots` (the limit and the set of `SessionKey`s
holding one). `profile_loads::session_loads` checks it before filling the entry
(`TooManyBrowsers` when none is free; a session that already holds one keeps it, so its
`session/load` after a `session/new` counts once), and takes the slot when the entry is filled.
`launch_checks::discard`, which every way out of a session goes through (the agent's end, a failed
launch, a stopping host), frees it. Total memory comes in through
`HostConfig::with_machine_memory(bytes)`; the default, unknown, means 2. The workspace had no
memory reader to reuse (searched for `sysinfo`, `total_memory`, `MemTotal`, `hw.memsize` and
`GlobalMemoryStatus`); the desktop fills it in a later PR.

#### Where Chrome runs (`BrowserLaunch`)

`HostConfig::with_browser_launch` takes `BrowserLaunch::InJail` (the default, the only one
built) or `OutsideJail { cdp_port }`, stage C's switch, under which the entry would carry
`AGENT_BROWSER_CDP` instead of starting Chrome. `OutsideJail` is refused for now with
`UnsupportedLaunch` ("... is not built yet"), tested in `config/tests.rs`.

#### Seed and deny lists

`host/src/browser/seed_sites.rs`, `SEED_SITES`: the eight national sites, then the 25 High
Courts, each court's own site:

| Court | Host | Resolves |
|---|---|---|
| Allahabad | `allahabadhighcourt.in` | 221.134.71.211 |
| Andhra Pradesh | `aphc.gov.in` | 45.127.64.27 |
| Bombay | `bombayhighcourt.nic.in` | 164.100.229.168 |
| Calcutta | `calcuttahighcourt.gov.in` | 202.61.117.204 |
| Chhattisgarh | `highcourt.cg.gov.in` | 103.195.217.193 |
| Delhi | `delhihighcourt.nic.in` | 45.127.75.133 |
| Gauhati | `ghconline.gov.in` | 157.20.175.29 |
| Gujarat | `gujarathighcourt.nic.in` | 103.195.217.201 |
| Himachal Pradesh | `hphighcourt.nic.in` | 164.100.138.103 |
| Jammu & Kashmir and Ladakh | `jkhighcourt.nic.in` | 164.100.220.61 |
| Jharkhand | `jharkhandhighcourt.nic.in` | 164.100.211.140 |
| Karnataka | `judiciary.karnataka.gov.in` | 103.138.198.32 |
| Kerala | `highcourt.kerala.gov.in` | 103.135.131.179 |
| Madhya Pradesh | `mphc.gov.in` | 117.239.39.50 |
| Madras | `hcmadras.tn.gov.in` | 103.59.64.38 |
| Manipur | `hcmimphal.nic.in` | 164.100.188.18 |
| Meghalaya | `meghalayahighcourt.nic.in` | 103.195.218.129 |
| Orissa | `orissahighcourt.nic.in` | 103.195.219.33 |
| Patna | `patnahighcourt.gov.in` | 117.244.242.24 |
| Punjab and Haryana | `highcourtchd.gov.in` | 164.100.221.50 |
| Rajasthan | `hcraj.nic.in` | 103.195.217.203 |
| Sikkim | `hcs.gov.in` | 164.100.126.241 |
| Telangana | `tshc.gov.in` | 164.164.39.3 |
| Tripura | `thc.nic.in` | 164.100.178.45 |
| Uttarakhand | `highcourtofuttarakhand.gov.in` | 164.100.52.170 |

Checked with `getent hosts <host>` on 2026-11-03 between 01:09 and 01:12 UTC, from a Linux
machine outside India: all 25 resolve, and so do the eight national sites (`rbi.org.in` and
`indiacode.nic.in` gave IPv6 addresses only). Each host was matched to its court by the page it
serves or a court or eCommittee listing. Bombay's and Kerala's sites did not answer HTTPS from
that machine (DNS resolves); Bombay's host rests on a directory listing. Karnataka has no
dedicated domain: `judiciary.karnataka.gov.in` serves "High Court of Karnataka". Madras's older
`hcmadras.tn.nic.in` also resolves; the current `.gov.in` host is listed.

Re-checked on 2026-11-03 at 02:31 UTC after review, with `getent hosts` and `curl -sI` over
HTTPS:
- Kerala: `hckerala.gov.in` does not resolve; `highcourt.kerala.gov.in` resolves
  (103.135.131.179) and answers HTTPS 200 with the title "HIGH COURT OF KERALA". Kept.
- Madras: `hcmadras.tn.gov.in` resolves (103.59.64.38) and answers HTTPS 200 with the title
  "Madras High Court": the court's home page, which links to everything else. `mhc.tn.gov.in`
  resolves (164.100.134.181) and hosts the court's services (`/judis/` judgments and cause
  lists, case status, recruitment), but its `/` redirects to `/recruitment/` and its
  certificate chain did not verify from here (curl exit 60). Kept `hcmadras.tn.gov.in`; the
  judgments host `mhc.tn.gov.in` is not seeded, so it asks once per matter. Whether to seed it
  too is for G17.
- Allahabad: `allahabadhighcourt.in` is the only seeded host on an openly registrable domain
  (not `gov.in` or `nic.in`), so it alone could lapse or be squatted; a seed list bump must
  re-check who holds it. Guessed hosts that do
not resolve (`karnatakahighcourt.gov.in`, `nainitalhc.gov.in`, `sikkimhighcourt.nic.in`,
`tripurahighcourt.nic.in`, `manipurhighcourt.gov.in`, `orissahighcourt.gov.in`,
`highcourtofkerala.gov.in`) are not listed. Rules match exact hosts, so a site that redirects to
`www.` will ask once for that host; G17 or stage C's proxy decides whether `www.` variants are
seeded too. The unit tests never touch the network.

`host/src/browser/deny_hosts.rs`, `DENY_HOSTS`, **provisional until G17 item 5**: Chrome's
background hosts the proxy denies with no card, each with a one-line reason. agent-browser's
flags (`--disable-background-networking`, `--disable-component-update`, `--disable-sync`,
`chrome.rs:466-480`) leave the component updater (`update.googleapis.com`,
`clients2.google.com`, `redirector.gvt1.com`, `edgedl.me.gvt1.com`), Safe Browsing
(`safebrowsing.googleapis.com`, `sb-ssl.google.com`; no `--safebrowsing-disable-auto-update`),
the optimization guide (`optimizationguide-pa.googleapis.com`), autofill predictions
(`content-autofill.googleapis.com`), the variations seed (`clientservices.googleapis.com`),
RLZ's ping on branded Windows and macOS Chrome (`clients1.google.com`, which no switch stops:
"No background hosts") and sign-in checks (`accounts.google.com`). The denial applies to browser sessions only, never to
the agent's own traffic. `accounts.google.com` in particular is provisional for G17 item 5:
denying it without a card breaks Google sign-in on every site. Stage C's proxy reads both
lists; the `browser` module is public for it.

### Bundling agent-browser

#### Bundling (desktop)

A release build ships agent-browser as a sidecar binary for each target. Nothing is committed:
the release fetches the pinned asset, checks its hash and writes it into the desktop crate.

- **The pin**, `crates/desktop/agent-browser.toml`: `version = "0.41.1"`, then one table per Rust
  target triple with `url` and `sha256` (lowercase hex) of the release's raw binary (no archive).
  Since 2026-11-15 the macOS and Windows tables point at our build (below, "Our build"), and three
  more keys before the tables pin its source: `patched_tag`, `upstream_commit` and
  `upstream_tarball_sha256`.
  A triple with no build may hold `none = true` and be left out explicitly; none does today, and the Rust
  and node pin tests refuse it, so a future `none` is a deliberate change to those tests. The
  file's header states the format. Each hash was taken from a download of the asset and matches
  the digest GitHub lists for it. `crates/desktop/src/agent_browser_pin.rs` (the
  `agent_browser_pin` test) checks the file: semver version, the source keys, the six triples,
  each url under its pinned release (ours for macOS and Windows, upstream's for Linux) with its
  asset name, each sha256 in shape.
- **The fetch**, `crates/desktop/sidecars/agent-browser.mjs`: `fetchAgentBrowser(triple,
  destPath)`, Node built-ins only. It reads the pin, throws on a triple the pin does not name,
  accepts only an https URL on `github.com/vercel-labs/agent-browser/releases/download/v<version>/`
  or our `github.com/clauseo-ai/clauseo-acp/releases/download/<patched_tag>/` (refusing the
  all-zero placeholder sha256 before any request) whose asset name is one plain segment (no `/`, no `%`), and downloads it with a 120 s timeout.
  The response must be HTTP 200 and at most 64 MB (a larger Content-Length is refused up front; a
  larger body is refused while reading). Redirects are followed; the SHA-256 of the bytes decides
  trust. A mismatch throws and writes nothing. Otherwise it writes `<destPath>.partial`, sets mode
  0755 on non-Windows and renames it into place. Its tests, `sidecars/agent-browser.test.mjs`, stub
  the network: `node --test 'crates/desktop/sidecars/*.test.mjs'` (Node 24 does not take a folder
  argument). CI does not run them, because the xtask check is frozen.
- **Stage F's script**, the release's sidecar script (not in this PR), calls `fetchAgentBrowser` once per release
  target and writes `crates/desktop/binaries/clauseo-agent-browser-<triple>[.exe]`. It is not in this PR.
  The base Tauri config has no `externalBin`, and this PR does not add one.
- **The installed name** is `clauseo-agent-browser` (`.exe` on Windows), under 0035's `clauseo-`
  prefix rule, since the `.deb` and `.rpm` put sidecars in `/usr/bin`; the desktop passes that
  path as `--agent-browser` (`crates/desktop/src/profile.rs`). agent-browser's own image-name check
  (`connection.rs:198`, `is_agent_browser_process`, which wants the name to start with
  `agent-browser`) then skips its stale-daemon kill. On Windows the guard's Job Object (#329) covers
  that; on Unix the guard ends the daemon itself ("Chrome on the claimed port").
- **Where it lives on macOS** (2026-11-09): `Clauseo.app/Contents/Helpers/clauseo-agent-browser`,
  Apple's folder for nested helper code, not `Contents/MacOS`, which the agent's sandbox can reach
  (0035, "Sidecars"). The desktop looks there first and, transitionally, beside the exe; the
  fallback goes in the same change as stage C's J3 deny on `Contents/Helpers`.
- **Our build** (2026-11-15): macOS and Windows take upstream's source at the pinned commit plus
  our patches (`crates/desktop/agent-browser/README.md`: a cross-platform switch that keeps the
  stream server off, offered upstream, and the Windows named pipe and hardening), built per
  triple, Windows ARM64 natively, by the workflow `agent-browser-build.yml` (from PR #1089) and
  published as a pre-release of this repository under `patched_tag`. It replaces upstream's x64 asset, which
  Windows on ARM used to run under x64 emulation. Linux keeps upstream's binary for now
  (development and CI only; the stream server is still on there).
- **The license**: `LICENSES/Apache-2.0-agent-browser.txt`, a copy of upstream's `LICENSE` (upstream
  has no NOTICE file), listed in `LICENSES/README.md`.
- **Machine memory**: the desktop reads the machine's total physical memory once at start-up
  (macOS `hw.memsize`, Windows `GlobalMemoryStatusEx`, Linux `MemTotal`) and passes it with
  `HostConfig::with_machine_memory`, so the browser limit is 2 sessions at 8 GB or less and 4
  above. Before this, production took the 2-browser default. The read runs on the thread that
  starts the host, before `Host::start`. If it fails, nothing is passed and a warning is logged.

#### `PageVisited` (`host/src/sources.rs`, `sources/browser.rs`)

The host records one `PageVisited { via: Browser }` per completed open, built with
`PageVisited::new` (S26's caps and `logged_url`), committed after the tool call's own event:

- **The tool, by name.** Claude: `mcp__browser__agent_browser_open`, in the call's `name` or
  `title`. Codex: `mcp.browser.agent_browser_open`. codex-acp 2.2.2 titles an MCP call
  `` `mcp.${item.server}.${item.tool}` `` with kind `execute` and no `name`
  (`dist/index.js:29492-29503`); its `rawInput` is `{ server, tool, arguments }`
  (`:29520-29522`); the completed update repeats the input and carries `{ result, error }` as
  `rawOutput` (`:29507-29513`, `:29524`), with no title and no `content`.
- **The URL** is the `url` of the last `rawInput` the host had for that tool call id (top level,
  or under Codex's `arguments`), read when an update reports `completed`. A value with no `:`
  gets `https://` in front, as agent-browser does; then only `http` and `https` URLs count, so
  `about:blank` and other schemes write nothing. An input stored as a blob is passed over.
- **An error result is no visit.** A completed call whose `rawOutput` has a non-null `error`
  (Codex) or `isError: true` (at its top level or under `result`), or whose text starts with the
  guard's "Clauseo does not allow", writes nothing.
- **The title** is the tool result's text, its first line: the first text content (Claude), else
  the first text of `rawOutput`'s MCP result (`content`, or Codex's `result.content`). For an open
  agent-browser's text is the page's title (`cli/src/mcp.rs`, `response_text` takes `title` before
  `url`). A text equal to the URL gives no title. Control characters and the bidi formatting
  characters (U+202A to U+202E, U+2066 to U+2069) are taken out, so a page cannot spoof the
  sources list.
- **Only the live turn.** The thread keeps its unfinished opens across turns and agent restarts
  (`TurnState::browser_opens`, at most 64), but records a page only for a completion in the live
  turn: `Origin::Late` (after a cancel) and `Origin::Replay` (an agent's replay on `session/load`)
  are dropped by their origin first (`actor/turn/updates.rs`). The tests leave an open running,
  then send its completion late or in a replay, and see no page. A failed, cancelled or unfinished
  call writes nothing.

The scenario `crates/host/tests/scenarios/browser-visit.jsonl` (`tests/host/browser.rs`,
`a_completed_open_is_one_page_visited`) opens `https://sci.gov.in/judgments#top`, clicks, and
fails a second open: one `PageVisited` with the URL (fragment dropped), the title, the turn and
the open's tool call, after its completed update; none for the click or the failed open; and the
reopened host's log replays the one page.

#### No daemon kill by PID

The host does not kill agent-browser's daemon from its `.pid` file (above). The guard ends it, by
the pid of the process listening on its socket, not by the file ("Chrome on the claimed port").

#### Budgets

`budgets.toml` gains `browser_cold_start_p95` (3 s) and `browser_session_memory_p95` (600 MB),
both `alert` and `unmeasured`.

#### The smoke test, by hand (`crates/host/tests/browser_smoke.rs`)

`browser_smoke` is `#[ignore]`d, so normal runs skip it. It starts a logging proxy on loopback
(`CONNECT` and absolute-form HTTP; `smoke.test` resolves to a page server the test runs), starts
`clauseo-mcp browser-guard` with a temp `--cwd` and the four variables the entry sets, and speaks
MCP: `initialize`, `tools/list`, `agent_browser_open` on `https://example.com`,
`agent_browser_snapshot`, `agent_browser_open` on `http://smoke.test:<port>/`, then a WebRTC
page on `smoke.test` that gathers ICE candidates, reports them with a `fetch` to `smoke.test`,
and loads an image from `http://127.0.0.1:<port2>/pixel`; then `agent_browser_close`. It passes
when the proxy log holds only `example.com:443`, `smoke.test:<port>` and `127.0.0.1:<port2>`,
the pixel came through the proxy, no UDP `host` or `srflx` candidate was reported, and the
guard's `chrome-profile-<run id>` is gone from `--cwd` once the guard exited (the test first checks it
existed while Chrome ran). example.com's page no longer has an "Example Domain" heading, so the
snapshot check looks for its paragraph ("documentation examples"). The guard's `url` check refuses loopback hosts, so the pages use `smoke.test`.
The WebRTC page also reports `iceGatheringState` and whether its SDP has an `m=application`
line; both must show gathering ran (`complete`, true), so an empty candidate list cannot pass
because WebRTC never started. The page also `fetch`es `http://127.0.0.1:<port2>/pixel2`, and both
loopback requests must carry the proxy's marker header.

Limits: the proxy log sees only what reaches the proxy, so "no other host" cannot catch a
connection that bypasses it; only the two loopback requests, which arrive marked by the proxy,
prove the path. Hosts from `DENY_HOSTS` in the log are printed apart and do not fail the test:
they are G17 item 5's finding (which background hosts Chrome still reaches), not a leak around
the proxy.

`crates/host/tests/browser_smoke.rs` (ignored in normal runs). Run it on the Mac mini and on the
Windows VM:

1. Build `clauseo-mcp` from branch `s27-mcp-guard`: `cargo build -p clauseo-mcp --release`.
2. Get agent-browser v0.41.1 (`npm i -g agent-browser@0.41.1`, or the release binary from
   <https://github.com/vercel-labs/agent-browser/releases/tag/v0.41.1>) and Chrome.
3. Set, each to an absolute path:
   - `CLAUSEO_SMOKE_MCP`: the `clauseo-mcp` binary;
   - `CLAUSEO_SMOKE_AGENT_BROWSER`: the agent-browser native binary;
   - `CLAUSEO_SMOKE_CHROME`: the Chrome executable.
4. Run `cargo nextest run -p clauseo-host --run-ignored only -E 'test(browser_smoke)'`.

It needs the network (it opens `https://example.com`). It passes when every request Chrome made
went through the test proxy (only `example.com:443`, `smoke.test:<port>` and the loopback pixel
`127.0.0.1:<port>`), the WebRTC page reported no UDP `host` or `srflx` candidate, and the
guard's `chrome-profile-<run id>` is gone from `--cwd` after the guard exits. On failure it
keeps its folder under the temp folder and prints the proxy log.

## Deviations from the S27 brief

The host part:

- The Codex open's name is `mcp.browser.agent_browser_open` (codex-acp's title), matched
  beside Claude's `mcp__browser__agent_browser_open`; an open whose `tool_call` already says
  `completed` is recorded too.
- The slot is freed in `launch_checks::discard`, the one path every session end takes, rather than
  at a separate "session ended" hook.
- `HostConfig::with_browser_launch` returns a `Result`: `OutsideJail` is refused when the host is
  configured, not at each session.
- Chrome is searched only when `tools.browser` is on and a proxy is configured; production has no
  proxy until stage C, so it never searches yet.
- `seed_sites.rs`'s constant changes from `[&str; 8]` to `&[&str]`, and `browser` becomes a
  public module so stage C's proxy can read both lists.
- `with_browser_executable` stays as a test-support override beside `with_chrome_roots`.
- The host writes agent-browser's config file (`{}`) at every launch prep that found a Chrome;
  a failed write is reported as `BrowserNotInstalled`, the nearest existing reason.
- `BrowserLaunch::InJail` is accepted and not stored: it is what the host does anyway.
- This file is copied from PR #200's branch with the host part added; it merges with #200's copy
  when either lands.
- The smoke test is longer than planned (about 840 lines: `browser_smoke.rs` and four modules in
  `browser_smoke/`, two with an allowlisted `#![expect(clippy::disallowed_methods)]`) and has never
  run here: this machine has no agent-browser and no Chrome.

The guard:

- `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY` (and lower case on Unix) are set, to Clauseo's proxy;
  the brief said none. The brief's aim, never passing the agent's values, holds.
- `AGENT_BROWSER_SCREENSHOT_DIR` is added; `path` and `screenshotDir` are refused keys.
- `extraArgs` takes only the six exact tokens; the brief refused only unknown dash tokens.
- New rules: the `url` scheme check, the flag-shaped strings in typed values, batches and scalars
  refused, the 16 MiB line limit, and the close request on stdin EOF.
- The child starts through `std::process::Command`, not the `process` crate (above).
- `ARCHITECTURE.md`'s row lists `tauri, tokio, reqwest, hyper, ureq, curl, rustls, native-tls`
  under "Never depends on", not "tauri, any HTTP client": the crates-table check reads only crate
  names there. Status is `exists`, the table's word, not `active`. The dependency test also bans
  tokio.
- `serde` is not a direct dependency: `serde_json` alone does the work.
- `AGENT_BROWSER_NAMESPACE` is not set; the brief set it to the session. With it, the Unix socket
  path is too long (above).
- `AGENT_BROWSER_SOCKET_DIR` is `/tmp/clauseo-ab-<16 random>` on Unix, not `<cwd>/run`, made by
  the host and checked by the guard; Windows keeps `<cwd>\run`.
- On Unix agent-browser's session name is the guard run's own, `run-<run id>`, not the session
  id the host passes ("Each run's own names"); Windows keeps the host's.
- The ports-and-socket PR adds `--daemon-port <port>` (Windows only) to the guard, filled from
  the Windows-only `{daemon_port}` token, so the guard can check agent-browser's `.port` file;
  the brief listed only `--cdp-port`. The host does not see when the daemon starts (on the
  agent's first browser call, inside the agent's MCP child), so the check sits in the guard.
  The guard also takes an empty `.port` file as not written yet, so a reply relayed while the
  daemon writes it cannot kill a good session.
- After the security review: the guard reads the port files after every relayed line for the
  session's whole life (a match no longer ends the checks); it checks the stream server's
  `<session>.stream` too, on every OS; and on Windows agent-browser runs in a Job Object the
  guard owns, so a refusal ends the daemon and Chrome, not just the direct child. `crates/mcp`
  gains `windows` (Windows only) for it, with one `unsafe_code` expect in `job.rs`;
  `clauseo-process` has the same steps but for an async child, with dependencies this crate may
  not take.
- The host depends on `clauseo-sandbox` (`BrowserSocketDir`, `ports`) and `getrandom` (the
  Windows names); `ARCHITECTURE.md`'s row lists both.
- `AGENT_BROWSER_CONFIG` and `AGENT_BROWSER_EXECUTABLE_PATH` must name existing files, and on
  Windows not network or device paths; the brief asked only for absolute paths. Windows also
  gets `SystemRoot`, `windir`, `ComSpec` and `PATHEXT` set when absent.
- Rules from the security review, beyond the brief: `newTab` and `webgpu` refused unless
  `false`, `timeoutMs` capped at 300000, a path-like screenshot `selector` refused, local and
  private `url` hosts refused, the reserved id refused, the flag shape narrowed and
  `eval.script` exempted, the 5 s exit wait and kill, the 64 MiB child line cap, and a cut-off
  last child line dropped.
- `AGENTS.md` lost the Map's comment line to fit the new `crates/mcp` line within its 120 lines
  and 8 KiB; `ARCHITECTURE.md` already says planned crates are in its table.

The download (part 3):

- The brief's `Failed { message }` also carries a `code`, so the app picks its copy without
  reading English.
- The tests use fake tools (`InstallTools`), not a local stub server: curl accepts only https,
  so a stub would need a trusted certificate. The real tools have an ignored by-hand test.
- A truncated download fails the size check (`size_mismatch`), and a broken zip fails the name
  check (`unpack`). Neither leaves a folder.
- A second `InstallBrowser` while one runs is not refused, as the brief said: it answers `Done`
  and starts nothing. A refusal needs a new error code and a user-facing string, and the
  running download's `BrowserInstall` events already say one is under way.

### The plain client's Codex entry: the boundary and what is accepted

Record 0030 has the entry; this is the browser's side of it.

- **The boundary.** In the plain client Claude's shell and Claude's Chrome are unfenced, so the
  boundary that matters is between Codex's sandboxed shell (Seatbelt on macOS, bubblewrap and
  seccomp on Linux) and the guard and Chrome, which Codex starts unfenced. No path lets the shell
  steer them without the lawyer:
  - **The guard's folder** (B1). Its `--cwd`, and with it the downloads, screenshots, `HOME`,
    temporary folder and Chrome's profile, is `<data>/browser/run/<session id>`
    (`RunFolders::browser`), outside the run folder the shell may write. Codex's fence denies
    `<data>/browser` whole, read and write (`agent/codex_fence.rs` `DATA_DENIED`, removed 2026-11-17: decision record 0030), so the shell
    cannot plant a link the guard would write through. The folder goes with the run folder at the
    session's end (`RunFolders::remove`) and `<data>/browser/run` is set aside and deleted at
    the first launch after a start, as `<data>/run` is (`sweep.rs`). The downloads mover also
    refuses a downloads folder that is no longer a real folder right before each move.
  - **The daemon socket and the debugging port** (B2). The host makes the socket folder
    (`/tmp/clauseo-ab-<16 random>`, 0700) at the claim and adds it to the session's Codex fence
    as a `deny` by exact path. The shell's own sandbox already refuses the connection:
    Seatbelt's `(deny default)` (`codex-rs/sandboxing/src/seatbelt_base_policy.sbpl:8`) with no
    network rule when network is off and no Unix socket is allowed (`seatbelt.rs:318-322,
    381-382`); on Linux seccomp denies `connect` in the restricted mode
    (`codex-rs/linux-sandbox/src/landlock.rs:201-203`) and bubblewrap unshares the network
    (`bwrap.rs:304-306`), so loopback TCP is closed too.
  - **`read`** (H1). agent-browser marks `agent_browser_read` read-only, so Codex runs it with
    no prompt; the guard refuses its `url`, `llms` and `requireMd` keys, so it reads only the
    page already open, through Chrome (agent-browser v0.41.1 `native/actions.rs:5964-5994`).
- **Codex's browser on Windows, back on** (2026-11-17). It was off: Clauseo gives Codex's shell
  the unelevated restricted-token sandbox there (`windows.sandbox = "unelevated"`), whose only
  network block is proxy variables that leave loopback out (codex 0.162.1
  `windows-sandbox-rs/src/env.rs:126-170`, applied at `spawn_prep.rs:141-143`), and
  agent-browser's daemon took no password, so a shell command Codex ran without a prompt could
  have driven the guard's browser past the filter. That way back, an authenticated daemon, is
  #1091: the guard draws a per-session key that only its own agent-browser gets (never in a file,
  on a command line or in Chrome's environment), the patched daemon serves no client without it,
  and Chrome speaks CDP over a pipe, not a port (record 0060). So Codex gets its guarded entry on
  Windows as on macOS and Linux (`servers::browser_mcp`, `servers::no_browser` false for Codex
  on every OS), with the session's egress proxy and downloads to the matter. Claude got its entry on
  Windows after it ("Claude on Windows too" below).
- **No browser for Claude on macOS and Linux, for launch** (2026-11-11, security review of
  #940). Claude's shell `agent-browser` would have to run outside Claude Code's sandbox
  (`excludedCommands`), and Claude Code 2.1.293's exclusion check reworks a command before it
  matches: it strips `env` and rewrites `VAR=` prefixes, so `PATH=$CLAUDE_CODE_TMPDIR
  agent-browser …` would run a program Claude wrote, unsandboxed, and quoting (`-q "upload"`,
  `e"v"al`, a tab) would run unsandboxed and slip past the ask rules. So on macOS and Linux a
  Claude session gets no browser, whether or not its sandbox ends up on (`servers::no_browser` is
  true for Claude there): no entry, no `agent-browser` on its `PATH`, no `AGENT_BROWSER_*`
  variables, no browser in its header (the app offers no browser action), and the no-browser
  sentence ("You have no browser in this session."), so it reads pages with web fetch and `curl`.
  The app copies no `agent-browser` into `<data>/tools` there, so no session gets that folder or
  the browser's skill (`servers::shell_browser`): Codex's entry runs the bundled sidecar itself.
  The agent-browser ask and allow rules stay in the code, with no session to apply to. Codex
  keeps its guarded entry on macOS and Linux. The way back is
  a Clauseo-owned shim, after launch (record 0030, "Claude's sandbox").
- **No browser for Claude on Windows either, for launch** (2026-11-11, security review round 4
  of #1014). Claude Code has no sandbox on Windows, so Claude's shell `agent-browser` ran on deny
  rules alone, and a deny list cannot be complete: Bash rules match the command as written, so
  brace expansion (`agent-browser {upload,} …`), a glob (`upl?ad`), a variable
  (`S=eval; agent-browser $S`), `${IFS}`, `cmd //c`, `xargs`, `npx`, `agent-browser.exe` and
  another letter case each spell a refused command that no rule sees; the match-anywhere denies
  catch only the plain spellings. So `servers::no_browser` is true for Claude
  on every OS: on Windows too it gets no entry, no `agent-browser` on its `PATH`, no
  `AGENT_BROWSER_*` variables, no browser in its header and the no-browser sentence. No agent
  gets the shell command anywhere now (`servers::shell_browser` is false), so the app copies
  no `agent-browser` into `<data>/tools` and renders the browser's skill for no session; the
  copy code stays for the way back. The Claude-only line Codex on Windows got
  (`browser-claude-only.txt`) is gone with it, since a Claude conversation has no browser there
  either. Claude's rule code (the allow and ask rules, the match-anywhere denies) stays,
  dormant. The way back is the same Clauseo-owned shim.
- **Accepted at Claude parity** (H2, M1, and no prompts). With no proxy, nothing stops Chrome
  reaching loopback or private addresses after a redirect or a page's own navigation; the guard
  checks only the address it is given. A page on `127.0.0.1:<debugging port>` could ask Chrome's
  `/json/new?file:///…` for a `file://` tab and read it. Codex's "allow for this session" is per
  tool, not per argument, and the host now answers the browser server's approvals itself
  (`actor/turn/asks.rs`), as Claude's allow rules do for its shell browser, so prompt injection
  could make either agent open a URL carrying text from the conversation. All of this is what
  Claude's unfenced shell browser can do in the plain client, and it is accepted for launch.
  `eval` is off in both agents (Codex: the guard refuses `agent_browser_eval`; Claude: a
  deny rule, as for `wait --fn` and `get cdp-url`), which narrows H2 to redirects: the script
  route is closed, and no lawyer is asked. The after-launch fix, for both agents' browsers, is
  a guard-local proxy with an open allowlist that refuses private and loopback addresses after
  the DNS lookup, with Chrome's `--proxy-bypass-list=<-loopback>` so loopback goes through it too.

### Claude through the guard (browser PR-1, 2026-11-15)

Approved by the orchestrator (the browser plan's PR-1 and its decision 4). It supersedes, on
macOS and Linux, the two "No browser for Claude" entries above; on Windows Claude
stayed without a browser until "Claude on Windows too" (below).

- **The entry.** `servers::browser_mcp` is true for Claude, as for Codex (off Windows at
  first; on Windows too since "Claude on Windows too" below). Claude gets the same `browser`
  entry (`clauseo-mcp browser-guard … -- mcp --tools core`), the same filter, the same downloads
  mover and the same "Saved … to downloads/" note. No agent gets the shell `agent-browser`
  (`servers::shell_browser` is false on its own now, no longer derived from Claude's gate), so
  the app still copies nothing into `<data>/tools` and renders the browser's skill for no session.
- **No prompts.** In a session the entry went to, `claudeCode.options.allowedTools` gains the
  server-level rule `mcp__browser` (`mcp_trust::claude_rule`; `ClaudeKeys::browser_mcp`, set
  only when the header shows the browser `Available`). Any hook rule for the server
  (`mcp__browser`, `mcp__browser__<tool>`) is dropped first. In forced ask there is no
  `allowedTools`, and the `mcp__*` ask rule gives a card per call, by design. The host answers
  nothing for Claude: Codex's auto-answer (`codex_auto.rs`) stays Codex's. The dormant shell
  rules (`ClaudeKeys::browser`) never go with the entry.
- **The boundary.** Claude Code starts a stdio MCP server itself, outside the sandbox it puts
  Bash commands in, so the guard and Chrome run unfenced, as Codex's do, and the boundary is
  Claude's sandboxed shell against them. Loopback is denied directly and through Claude Code's
  proxy (`DENIED_DOMAINS`), every spelling of `<data>` (the guard's folder, its port file) is
  unreadable, and now agent-browser's socket folders, every session's, are denied too:
  `/tmp/clauseo-ab-*` in `denyRead`, and with `/private/tmp/clauseo-ab-*` in `denyRead` and
  `denyWrite` on macOS (`agent/loads/sandbox.rs` `SOCKET_DIRS`; Linux skips a glob write path,
  and `/tmp` is not writable there). Codex's fence denied the same folder by exact path until
  2026-11-17, when Codex's profile lost its deny entries (decision record 0030).
- **Sandbox off: no browser, and one notice** (decision 4). When Claude's sandbox falls back
  off on macOS or Linux (`Off::NoTemp`, `Off::NotUtf8`, `Off::Wildcard`; `Off::drops_browser`),
  its shell could reach the debugging port and the daemon, so the session gets no entry, no
  allow rule, no browser in its header and the no-browser sentence
  (`actor/turn/profile_loads/claude.rs`). The same decision already holds `auto` back
  (`Off::holds_auto_back`, `Auto::NoSandbox`: Claude runs in `acceptEdits` and asks before
  commands), which used to say nothing. Both now come with one notice from that one place,
  `NoticeKind::SandboxOff` at the attach, once per thread for the host's run (UC-510,
  orchestrator 2026-11-15): "Clauseo couldn't start Claude's safeguards for this matter, so Claude
  asks before running commands and has no browser in this conversation." The launch prep still
  claims the browser's ports and socket folder for such a session (the sandbox is decided after
  it); they go unused and are released at its end.
- **The stream server** (security review of PR-1). agent-browser's stream server is an
  unauthenticated loopback listener whose `/api/command` drives the browser and can relaunch
  Chrome with any arguments or executable, past the guard's `weakening` check. agent-browser
  0.41.1 has no switch for it: it always starts one (`native/daemon.rs:110-131`; port 0 or no
  port only picks a random one). The guard now sets `AGENT_BROWSER_STREAM_DISABLED=1` on every
  OS, as W1 does on Windows (decision record 0060), which W2's patched agent-browser honours; W2
  builds it for macOS and Linux too, and W1/W2 then drop the claimed stream port.
  **Remaining exposure until the patched Mac sidecar ships:** on macOS (and Linux) the stream
  server still starts on a port the OS picks, which the guard does not read (0060), and
  Chrome on its debugging port. Every browser
  listener binds `127.0.0.1` or a Unix socket. What keeps Claude's sandboxed shell off them, from
  the source of @anthropic-ai/sandbox-runtime 0.0.83, which Claude Code 2.1.293 bundles: its
  Seatbelt profile builder (`dist/sandbox/macos-sandbox-utils.js`), the switch that turns network
  restriction on once `allowedDomains` is set (`sandbox-manager.js:2150-2152`), and Claude Code's
  sandbox-config builder, which copies the Unix-socket and local-binding keys from the settings
  with no defaults. The full evidence is in the pull request's description. It showed:
  - Seatbelt's profile is `(deny default)`; with `allowedDomains` set, the only outbound TCP it
    allows is to the HTTP and SOCKS proxy ports (`macos-sandbox-utils.js:756, 981-993`). No
    Unix-socket create or connect rule is emitted, since Clauseo sets neither `allowUnixSockets`
    nor `allowAllUnixSockets` nor `allowLocalBinding` (`:951-978`), so the daemon's socket is
    unreachable whatever its permissions; the `denyRead` above only stops listing the folders.
  - The proxy normalises each request's host before `deniedDomains` (`127.1`, decimal forms);
    loopback names are refused after the DNS lookup; an IP literal off the list passes. The URL
    parser keeps IPv4-mapped IPv6 mapped (`[::ffff:127.0.0.1]` becomes `[::ffff:7f00:1]`), which
    a dual-stack connect lands on loopback, so `DENIED_DOMAINS` lists the mapped forms too
    (security re-check of PR-1).
  - W1 removes the debugging port on every system regardless (pipe plus relay, no DevTools TCP
    port at launch). A Claude Code bump re-runs this check by hand from Claude's
    shell (each loopback spelling over the proxy, CONNECT and SOCKS).
  - Once the patched agent-browser honours the switch, the guard refuses any stream port file
    on Windows (`port_file.rs`, `stream_off`) and reads none elsewhere (0060).
- **Instructions.** Claude's part is `browser-claude-mcp.txt`: Codex's rules without "your shell
  has no internet… never with curl", false for Claude. Both parts now say where a saved file
  lands: in downloads/ in the matter, by clicking its link (Codex) or clicking or opening it (Claude). The dormant shell part
  (`browser.txt`, "save a file into the matter with `curl`") reaches no session and is unchanged.
- **Settings.** The Browser switch's line reads "Claude and ChatGPT use it. Runs on this
  computer." (UC-213, provisional); the row shows on Windows too, since both
  agents have the browser there (2026-11-17).
- **Not verified here (the live Mac check).** That Claude Code 2.1.293 starts the MCP child
  outside Seatbelt and Chrome starts; 0 prompts in `auto`; and that `curl 127.0.0.1:<cdp>` and
  `nc -U <socket>` are refused from Claude's shell. That Seatbelt refuses the AF_UNIX connect is
  read from sandbox-runtime's source (below), not tried.
- **Claude on Windows too** (2026-11-17, after Codex's above). `servers::no_browser` is false
  for every agent on every OS, so a Claude session on Windows gets the same guarded entry, with
  the session's egress proxy. Claude Code has no sandbox there (`Off::Windows`), so nothing
  fences Claude's shell off loopback; what keeps it off the guard's browser is what let Codex
  have it on Windows: the patched daemon serves no client without the guard's per-session key
  (#1091), which only the guard's own agent-browser gets, and Chrome speaks CDP over a pipe, not
  a port (record 0060). `Off::drops_browser` stays false for `Off::Windows`, since no sandbox
  was meant to be there, and such a session gets no notice.

## Consequences

- An agent-browser bump re-reads its `tools/list` schema and `extraArgs` handling: a new typed
  field that changes isolation passes the guard until it is added to the refused keys.
- The guard never forwards bytes it did not parse, so the agent cannot rely on key order or
  number formatting reaching agent-browser (an integer beyond `u64` becomes a float).
- A child line over 64 MiB ends the session: a page large enough to produce one fails rather
  than exhausting the guard's memory.
- Chrome runs only from the first browser call until the agent's `agent_browser_close` or 10
  minutes without a call; a session that never browses pays a one-shot agent-browser per
  handshake request and no Chrome. Cookies and storage survive `agent_browser_close` and the
  idle stop until the session ends; open tabs survive neither.
- The first call of a session, and the first after a close or an idle stop, waits for Chrome's
  start (about 1 s on iris) and up to 15 s more while a dying run still holds the debugging port.
- On Linux as root, and wherever Chrome's sandbox cannot start (a container without user
  namespaces, a host with them disabled), there is no browser. A Chromium bump re-reads
  `sandbox/policy/switches.cc`, `sandbox/policy/features.cc` and the failure messages in
  `chrome/sandbox.rs`.
- A Chrome crash costs the calls in flight and a restart; a second crash ends the browser server
  for the session (the guard exits 1).
- The host has two read-only probes for a run folder: `runs_settled` (cleanup finished) and
  `chrome_groups` (whose Chrome may live). Neither proves Chrome dead by itself.
- On Windows the guard creates its children itself (`job/spawn.rs`, `job/child.rs`), so a std
  change to `Command` (its quoting, its handle rules) does not reach them; `command_line.rs`
  follows std 1.99 and a toolchain bump re-reads std's `make_command_line`, `append_arg` and
  `make_envp`. The program path goes to `CreateProcessW` as given: no `.exe` added, no `PATH`
  search and no verbatim prefix for a path over `MAX_PATH` (both programs are absolute paths the
  guard checked). A relative program, and a `.bat` or `.cmd` file, which Windows would run
  through `cmd.exe` with quoting rules of its own (CVE-2024-24576), are refused. Environment
  names fold and sort as UTF-16, one unit at a time, as Windows compares them. Creating a process
  in a job takes Windows 10 or later.

## Not verified

- The sandbox refusal ran against a stand-in Chrome printing Chromium's messages, not a real
  Chrome failing to start its sandbox; the Windows and macOS messages were read from source, never
  seen. A sandbox error printed after Chrome's endpoint (Windows, at a later child's launch) is
  not watched for.
- Claude through the guard (above): the MCP child outside Claude Code's sandbox, 0 prompts in
  `auto`, and `curl` to the debugging port and `nc -U` to the socket refused from Claude's
  shell were never run on a Mac; the sandbox-runtime claims are read from its source, not run.

- Windows: compiled with `cargo clippy --target x86_64-pc-windows-gnu`, never run.
  `CREATE_NO_WINDOW`, the case-insensitive pass-through on a real environment block, and the
  daemon's end under the Job Object are unverified.
- The guard in front of the real agent-browser: `browser_smoke` exists but has not run yet (by
  hand, on the Mac mini and the Windows VM).
- Which Chrome on a real Mac or Windows machine: only fixture folders.
- That every host in `DENY_HOSTS` is still contacted by Chrome with agent-browser's flags (G17
  item 5). With the guard's own switches ("No background hosts") an idle Chrome contacted none of
  them on iris; the list stays as a backstop.
- "No background hosts" on macOS and Windows Chrome, and on Edge: measured on Linux only
  (Chrome for Testing 147 through the guard, Google Chrome 157 started directly). Edge has
  its own services (`msForceBrowserSignIn` and others in Playwright's list) that these
  switches may not cover. The traffic while a page is open was not measured, only idle.
- reqwest's reading of the proxy variables is from its documented behaviour, not from a run.
- The URL host reader follows the WHATWG URL standard as written; it was not compared with
  Chrome's or the `url` crate's parser on the same inputs.
- The socket folder's owner and mode check ran on Linux only, not macOS.
- The Windows name search and the port-file checks: their logic runs as tests on Linux; the
  Windows wiring (`claim_port_at` in the jail's range, the read with
  `FILE_FLAG_OPEN_REPARSE_POINT`, the guard's Job Object) passes `cargo clippy --target
  x86_64-pc-windows-gnu` and was never run here; `tests/guard/tree.rs` runs it on CI's Windows
  job. That Chrome honours the later `--remote-debugging-port` over agent-browser's own `=0`
  was from Chrome's switch rule, not a run; it held, but broke the launch ("Chrome on the claimed
  port"). The fix ran on Linux (iris, Chrome for Testing 147); CI runs the real-Chrome test on
  merge groups and main, which it has not yet done.
- `browser_smoke` on iris (Chrome for Testing 147, after the launch fix): the pages, the guard's
  exit and the profile check ran, then it failed on Chrome background hosts outside `DENY_HOSTS`
  (`www.google.com:443`, `android.clients.google.com:443`, `mtalk.google.com:5228`). agent-browser's
  own launch reaches the first two as well, so they are G17 item 5's finding, not the fix's; its
  WebRTC and pixel checks, which come after, did not run.
- The S27 launch fix on macOS and Windows: not run. The Windows parts (Chrome in the job, the
  parent handle opened at the start, the no-replace download move with `MoveFileExW` and its
  `AlreadyExists` mapping and path normalisation, with their unit tests) pass `cargo clippy
  --target x86_64-pc-windows-gnu` only; CI's Windows job runs those tests. `LOCAL_PEERPID` on
  macOS is from nix's documentation and `cargo check`, not a run. The per-run lock files
  (`File::lock`: `flock` on macOS, `LockFileEx` on Windows) and the sweep ran on Linux only.
- Lazy start on macOS and Windows: not run. The Windows parts (the per-run session name, the
  creation-time read and `gone()` with `OpenProcess`/`GetExitCodeProcess`, the one-shot in the
  job) pass `cargo clippy --target x86_64-pc-windows-gnu` only; the run-name search runs as a
  Linux unit test against agent-browser's own hash vectors. The `chrome_groups` and
  `runs_settled` probes ran on Linux only (`flock` on macOS, `LockFileEx` on Windows).
- A dead guard and reaper leave a `running` record whose group is still alive, or a `starting`
  one whose process scan failed, until a later run's sweep finds it forgettable or the host
  deletes the run folder; the host reads it as alive until its cap. A run whose Chrome outlived
  both keeps its record that way too, which is the intent.
- The `starting` scan ran on Linux only (unit and stub tests); the macOS listing
  (`proc_listallpids`, `KERN_PROCARGS2`) passes clippy for `aarch64-apple-darwin` only, and
  whether a macOS jail lets the reaper read other processes' arguments is unknown (if not, the
  self-check fails and the record stays `Starting`). On Windows Chrome is created in the job
  (`job/spawn.rs`), so the job ends any Chrome a `starting` record may name; that gap (a guard
  killed between a suspended spawn and the assignment to the job) is closed, and the in-job
  creation runs only in CI's Windows job (`job/tests.rs`), not on the VM yet.
- The one-shot handshake assumes agent-browser's MCP server stays stateless between messages; an
  agent-browser bump re-reads `mcp.rs` for that.
- The Unix parent check counts only pid 1 as a parent gone at the start; under a subreaper a
  parent that died first goes unnoticed until stdin's end ("The parent's end"). Not fixed.
- The reaped-pid lines close the window only from the guard's side: a guard killed between
  reaping Chrome after its own exit (the 250 ms watcher) and writing `reaped chrome` leaves the
  reaper the pid for microseconds. Hitting another process then needs that pid reused as a
  process group leader in between; not tested.
- The Chrome for Testing download with the real tools: run only through fakes on Linux. Not
  run: curl, `ditto` or `tar`, `codesign` and `WinVerifyTrust`, the free-space reads, and
  whether Chrome for Testing is signed on Windows (the by-hand steps above). On a Mac the
  `mac-arm64` zip of 158.0.8127.88 was fetched with curl, unpacked with `ditto` and checked with
  `codesign` by hand (2026-11-30, "On a Mac, only Clauseo's own copy"); the host's own run of
  them, and whether the copy starts without a prompt from macOS, were not. The Windows code
  (`install/windows.rs`) was checked with clippy for `x86_64-pc-windows-msvc` in a crate of its own.

- G17's Windows fixes: the logon fix ran on the Windows VM at e609c223 (60 launches of Chrome
  for Testing, Google Chrome and Edge with the lockout policy on: 0 events 4625, 0 events 4740).
  Since then `logon.rs` adds only `credentials_enable_passkeys`; since #549 its preferences are
  merged after `quiet.rs`'s, with no key in common; since lazy start (#560) a restart on the
  kept profile puts missing or unreadable logon keys back. A new profile's `Local State` is
  unchanged. The restart path ran as unit tests only. The `<guid>.tmp` fix ran as unit tests on
  Linux; its Windows test passes `cargo clippy --target x86_64-pc-windows-gnu` and runs on CI's
  Windows job; the VM's item 7 re-run is its proof.
- Downloads keep their OS marks: the logic runs as unit tests on Linux (the probe failure
  injected); the Windows and macOS code passes `cargo clippy` for `x86_64-pc-windows-gnu` and
  `aarch64-apple-darwin` and was never run. CI's Windows job runs the `Zone.Identifier` tests,
  CI on main and merge groups the macOS one; the Windows VM's marks and SmartScreen check is the
  proof. Not known: whether Attachment Services writes the zone before or after the antivirus
  scan (if before, a mark does not mean the scan is done), whether a scanner holds the file
  without delete sharing (then the move waits for the next poll), and what Gatekeeper makes of
  the flags `0081` with no event id.
- Executable downloads (`downloads/held.rs`): unit tests and a stub test on Linux, with a held
  name written by hand; a real Chrome holding a download was not tried. The Windows VM's item 7
  with an `.exe` is the proof that the note arrives and the file goes at the idle stop.
- The link-safe profile writes (`chrome/profile.rs`): the link tests run on Unix only; a Windows
  junction at `Default` or the staging folder (removed with `remove_dir`) was never tried.
- macOS: the `KERN_PROCARGS2` parser runs as unit tests on every OS, and `read_xattr`'s `ERANGE`
  retry has a macOS unit test; both pass `cargo clippy --target aarch64-apple-darwin` and were
  not run on a Mac (CI's macOS job runs the xattr test).

## Status

proposed

## Date

2026-11-02
