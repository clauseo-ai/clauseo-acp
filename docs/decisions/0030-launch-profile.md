# 0030: The launch profile

R21, in three pull requests: `crates/profile` alone (this record's first part), one host pull
request with the settings and protocol pieces, and the desktop adapter. Each later pull request
fills its own heading below.

## Context

Clauseo gives Claude Code and Codex the same launch tools: each agent's own web search, the
`browser` MCP server (S27), and stetdoc on the `PATH` with its skill. The host already calls a
`ProfileHook` at each session start (`crates/host/src/config.rs`), with only the agent's id, and
forces the keys that keep MCP to the lawyer's servers (`crates/host/src/agent/loads.rs`). No
production hook exists. R22 (the legal instructions and three skills) builds on the same crate.

The host thread set the conditions the profile must keep: Claude keeps `settingSources:
["user"]`, strict MCP config, `ENABLE_CLAUDEAI_MCP_SERVERS=false`, `CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR=1` (in the
session env and the flag settings' `env`, so every shell call starts in the matter folder,
where `shell_writes` places its relative writes; only policy settings outrank it, and a launch
whose policy turns it off counts no relative shell write), the pre-write guard's
`PreToolUse` entry and `settings.disableAllHooks: false`; Codex keeps the hooks seam (one
`PreToolUse` group, the guard's) and `DISABLE_MCP_CONFIG_FILTERING=true`, and its home's
`config.toml` never carries hooks or MCP entries; file work stays off the host thread.

## Decision

### The crate (`crates/profile`, PR-A)

- **Plain values, no host types.** `profile` depends on `protocol` (for `AgentKind`),
  `settings` (for `Locations`), `process` (to start stetdoc), and `serde_json`, `sha2`,
  `futures`, `thiserror`, `tracing`; never `host`, `acp` or `tauri`. It is not a core crate
  (`CONTRIBUTING.md`'s list). `desktop` adapts it to `ProfileHook`.
- **`ClauseoProfile::new(paths, author: Option<String>)`.** `ProfilePaths::new(&Locations,
  app_exe, stetdoc, BrowserSidecars { clauseo_mcp, agent_browser })` returns a `Result`: every
  program path must be absolute. It names Claude's plugin (`<data>/profile/claude-plugin`),
  Codex's skills folder (`Locations::agent_home("codex-acp")` then `skills`), stetdoc, the two
  browser sidecars and agent-browser's config (`<data>/browser/agent-browser.json`). Its
  fields are private, read through getters.
- **What the hook's output looks like, so the host's merge keeps its conditions.**
  - `session_meta(kind)`: Claude only. `systemPrompt.append`, and under
    `claudeCode.options` only `allowedTools`, `disallowedTools` (when not empty), `plugins`
    (one local plugin) and `settings`, which holds only `disableSkillShellExecution`.
    `ClaudeOptions`' fields are private and `meta_fragment` emits only `OPTION_KEYS` and
    `SETTINGS_KEYS`, dropping any other settings key with a warning. It never holds
    `strictMcpConfig`, `settingSources`, `mcpServers`, `env`, `extraArgs`, `settings.hooks`
    or `settings.disableAllHooks` (tests check the key set, and that a `hooks` setting is
    dropped), so the host's forced keys and the guard's entry meet no profile value.
  - `codex_keys(kind)`: Codex only. `developer_instructions`. `CodexConfig::new` drops any
    key holding `.`, and any whose first part is reserved: `hooks`, `mcp_servers`, `features`,
    `cloud`, `skills`, `web_search` and `bypass_hook_trust`. So the hooks seam, R15's
    overrides and the host's `web_search` cannot be touched. codex reads each request key as a
    dotted path: at tag `rust-v0.162.1`, `codex-rs/app-server/src/config_manager.rs:446-454`
    chains the request's keys into the CLI overrides, `codex-rs/config/src/overrides.rs:18-22`
    splits each on `.`, and `config_manager.rs:438` reads `bypass_hook_trust` straight from
    the request. The host merges the keys after the overrides and before `hooks`, adding only
    where no key is, and treats a dotted key as a clash with its first part.
  - `servers(kind)`: `browser` for Codex and Claude on every OS (`servers::browser_mcp`;
    "Claude through the guard" and "Claude on Windows too"), then `case-law`. `env()`:
    `STETDOC_AUTHOR`. `path_prepend()`: `Option`, stetdoc's parent folder, or none (with a
    warning) when that folder also holds a browser sidecar or the app's own executable, or is a
    root. Folders compare without regard to case or separator.
  - An agent with no kind (`fake-agent`) gets the servers and nothing kind-specific.
- **The `browser` entry.** Command `clauseo-mcp`; arguments `browser-guard --agent-browser
  <agent-browser> --cwd {browser_dir} --cdp-port {cdp_port} -- mcp --tools core`, with
  `--daemon-port {daemon_port}` after `--cdp-port` on Windows; four variables:
  `AGENT_BROWSER_CONFIG` (static), `AGENT_BROWSER_SESSION={session_id}`,
  `AGENT_BROWSER_EXECUTABLE_PATH={browser_executable}` and
  `AGENT_BROWSER_STREAM_PORT={stream_port}`, and on macOS and Linux a fifth,
  `AGENT_BROWSER_SOCKET_DIR={socket_dir}` (S27's ports-and-socket PR, 0029). S27's guard derives
  the download, screenshot, `HOME`, `TMPDIR` or `TEMP` and Windows socket variables from
  `--cwd`, so the entry carries none of them. No `AGENT_BROWSER_PROXY`: in the plain client
  Chrome goes direct, as Claude's shell browser does, and the host opens no egress proxy for the
  entry; it opens one, and fills `{proxy_port}`, only for an entry that holds that token (the
  parked Safe workspace's). The guard's
  `--cwd` is the session's browser state folder, never the matter folder.
- **Placeholders, and the host's contract** (`placeholders.rs`, the one home of the token
  strings and of `fill`, both public, documented API). The host depends on `profile` and calls
  `placeholders::fill` with these constants; it keeps no second copy. PR-B adds `profile` to
  the host's row in `ARCHITECTURE.md`.
  - Instructions: `{work_folder}` and `{matter_notes}` (R22). An unfillable one is a host bug:
    the host fails the launch with `agent.launch_failed`, naming the token.
  - `browser`: `{browser_dir}`, `{proxy_port}`, `{session_id}`, `{browser_executable}`,
    `{socket_dir}` (macOS and Linux), `{stream_port}`, `{cdp_port}` and `{daemon_port}`
    (Windows), the last four from the session's claims (0029); an unfillable one of those
    drops the entry with `BrowserNotInstalled`.
    (2026-11-15, record 0060: `{stream_port}` and `AGENT_BROWSER_STREAM_PORT` are gone.)
    `{browser_dir}` is one whole token, `<data>/run/<session id>/browser`, which the host joins
    with the platform's separators and fills with a `dunce`-simplified path (no `\\?\` prefix),
    so a Windows path never mixes separators. The
    slot limit is checked first (`TooManyBrowsers`); then an unfillable `{proxy_port}` drops
    the entry with `NoProxy`, and an unfillable `{browser_executable}` with
    `BrowserNotInstalled`. The Chrome is the host's per-session choice, not the profile's.
  - One pass, left to right: a value put in is never scanned again, so a folder literally named
    `{session_id}` stays literal (tested).
  - The host fills decoded strings (a JSON string's content, one argument, one variable's
    value) and then encodes them for their destination: `serde_json` escapes the instructions
    in `_meta` and `CODEX_CONFIG`; MCP arguments go as an argument list with no shell; nothing
    is filled into TOML. Filling never happens inside text already encoded.
- **`{author}`** is filled by the profile, never the host. The named source is a settings key
  for the lawyer's name; there is none yet, so desktop passes `None` and tracked changes carry
  `Clauseo`. Never the OS account name. A name keeps only letters, combining marks, digits,
  spaces and `.,'-` (an allowlist), since it sits inside `--author "…"` in a shell command:
  curly quotes (PowerShell), `%VAR%` (cmd), bidi controls and every other sign go.
- **Claude's allow list:** `mcp__browser` (only in a session that got the entry, since browser
  PR-1; see "Claude through the guard"), then `Bash(stetdoc <sub>:*)` for `view`, `inspect`,
  `check`, `lookup` and `capabilities`. The host adds `WebSearch` and the seeded
  `WebFetch(domain:…)` rules, or the off values, from `tools.web_search`.
- **`disableSkillShellExecution: true`** goes in every Claude session's `options.settings`
  from R21, not R22: R21 ships the first skill, whose text is stetdoc's own. The host merges
  `skipWebFetchPreflight` into the same object on a cloud login, as it already merges the
  guard's keys (so "settings only on cloud logins" in the brief no longer holds).
- **Skills, rendered per agent start with the hook actor-owned.**
  - `ClauseoProfile::with_skills(&[SkillSource])` renders once, when the profile is built:
    `skills::render` is pure (names, paths, checks, SHA-256 per file; no file read, no
    process). `skill_files(kind)` hands out a clone: cheap, safe on the host thread.
  - The launch-prep thread (`crates/host/src/actor/turn/launch_checks.rs`) calls
    `write_skills`, which runs `skills::write_rendered`: each file atomically, the manifest
    `.clauseo-manifest.json` updated, a drifted file (on disk not as the manifest recorded)
    warned about by name and rewritten, files the skill dropped removed, and every other folder
    and manifest entry left byte for byte. A file the manifest lists that is gone counts as
    drifted. Stale files are removed before any write. The manifest carries `"format": 1` and
    keeps top-level keys it does not know.
  - The write never follows a symlink under the skills folder (each level is checked with
    `symlink_metadata`), re-checks every name and path it is handed, sweeps its own leftover
    `.<name>.<pid>-<n>.tmp` files, and holds one process-wide lock. `Rendered`,
    `RenderedSkill` and `SkillWrite` have private fields, so they come only from `render` and
    `skill_files`. `skill_files` shares the rendered bytes through an `Arc`.
  - **A skill-write failure never fails a launch.** The host logs an error from `write_skills`
    as a warning and starts the agent with what the folder already holds.
  - stetdoc's skill: `skills::stetdoc::load_skill` runs `stetdoc --version` once when the app
    builds the profile, off the host thread; it runs `stetdoc skills get core` only when the
    cached copy is not that version's (or drifted). This is the only place the profile starts a
    process, through `clauseo-process` (absolute program, no shell, a tree of its own, a
    10-second limit, killed as soon as its stdout passes 1 MiB, with the cap named in the error).
  - stetdoc's text is not Clauseo's, so its frontmatter is cut to `name: stetdoc` and its
    `description` (read leniently: bare, quoted, folded or literal); `allowed-tools`, `hooks`
    and every other key go. `with_skills` renders skill by skill (`skills::render_each`): a
    skill the renderer refuses is left out with a warning and returned, and the others go on.
  - The renderer refuses a file holding `` !` ``, a bad name, a `SKILL.md` whose frontmatter is
    not `name` and `description` alone, two paths that differ only in case, or a path part
    outside `[A-Za-z0-9._-]`, starting or ending with `.`, or naming a Windows device.
    `SkillSource::builtin` parses R22's fixed frontmatter (no YAML crate) and renders `name`
    and `description` alone.
- **Codex gets no skills (fallback (b)).** `CODEX_SKILLS` is `false`; `skill_files(Codex)` is
  none, and the stetdoc rules reach Codex through `developer_instructions`. R15 runs Codex with
  `skills.include_instructions=false`, and codex 0.162.1 has no key that keeps the lawyer's
  skills out while letting a root under the agent home in. Read at tag `rust-v0.162.1`:
  - `SkillsConfig` has only `bundled`, `include_instructions`, `max_context_tokens` and
    `config` (`codex-rs/config/src/skills_config.rs:41-56`).
  - The user layer's roots are `$CODEX_HOME/skills`, then `~/.agents/skills` from
    `dirs::home_dir()` (so `HOME`), then the system cache
    (`codex-rs/ext/skills/src/host_roots.rs:35-36`, `:95-114`); `/etc/codex/skills` comes
    from the system layer (`:115-120`) and repository `.agents/skills` from the working folder
    up (`:137`). Only `skills.bundled.enabled=false` removes a root, the system one
    (`skill_roots_for_config`, `codex-rs/ext/skills/src/host_service.rs:217` onwards).
  - `[[skills.config]]` rules match one `SKILL.md` path exactly or one name; no folder, prefix
    or glob (`codex-rs/config/src/skills_config.rs:103-130`), read from the user and
    session-flags layers only (`:159-164`). So they cannot keep out a skill not known in
    advance.
  - With `include_instructions=false` no catalog is rendered
    (`codex-rs/ext/skills/src/world_state_catalogs.rs:400`,
    `codex-rs/ext/skills/src/extension.rs:196`).

  Stage B owns `clauseo_limits::CODEX_OVERRIDES`; R21 does not change it. Turning Codex skills
  on needs a key that passes stage B's test: a skill placed in `~/.agents/skills` and in each
  system root never reaches the model's instructions.
- **Reviewer:** the owners' approval (the host thread for host, settings and protocol; the app
  thread for desktop) plus a high-effort review helper; not Rohan in person.

### The host, settings and protocol (PR-B)

- **The hook.** `ProfileHook` gains three methods, each defaulting to none, so `NoProfile`
  is unchanged: `mcp_servers(agent)`, `codex_config(agent, written)` and
  `launch_writes(agent) -> Vec<SkillWrite>`. The host re-exports `clauseo_acp::McpServer`. `host` now depends on
  `profile`, for `placeholders::fill`, the token constants and `write_skills`. `profile`
  brings no external crate that `host` did not already have (`dunce`, `futures`,
  `serde_json`, `sha2`, `thiserror`, `tracing`), so ADR 0024's list does not change.
- **No `_meta` servers.** `claudeCode.options.mcpServers` from the hook is removed in every
  control mode (`agent/loads.rs`). Servers come only from `mcp_servers`, after the lawyer's
  enabled servers.
- **The browser entry** (`agent/loads/browser.rs`, beside `mcp_servers`):
  - The host fills `IN_SERVERS` into each argument and each variable's value, one pass per
    string. `{browser_dir}` is `dunce`-simplified.
  - The entry is dropped, with the header's reason, in this order:
    1. `tools.browser` off (`Off`, or `LockedOff`).
    2. `managed-mcp.json` (`ManagedByFirm`): under Managed no hook server goes at all, the
       browser included, and `settingSources` stays `["user"]` and strict stays off.
    3. No slot (`TooManyBrowsers`).
    4. No proxy port (`NoProxy`).
    5. No Chrome (`BrowserNotInstalled`).
  - S27's host PR (record 0029, "The host part") replaced the stand-ins: the launch prep finds
    the Chrome (`with_browser_executable` stays as a test-support override), and the slots are
    counted per session (`with_browser_slots` is gone; `with_machine_memory` sets the limit).
  - `HostConfig::with_egress_proxy(Arc<dyn EgressProxy>)`, with `port_for(SessionKey)`, and
    `SessionKey { matter, thread, launch }`, are added here as stage C's R17 names them. Tests
    use `TestProxy`. Production passes none, so production has no browser until stage C.
- **Per-session folders** (`actor/turn/launch_checks.rs`). The launch-prep thread makes them
  after the data-folder and `.codex` refusals, and before any `session/*` call:
  - `run/<session id>/work` and `browser/run/<session id>` (the guard's `--cwd`, outside the
    run folder Codex's shell may write; see below). The session id is `<thread>-<launch>`, two opaque ids
    and never user text. `launch` is the launch prep's id, from the agent ids' counter (a
    deviation: R17 names `Agent::id`).
  - `agent-state/<matter id>/notes`.

  Each part below the data folder must be a real folder or be made as one
  (`write::create_private_dirs_under`, by `symlink_metadata`): nothing is made through a link
  at `run` or `agent-state`, and a folder that cannot be made fails the launch and takes its
  run folder back. The notes folder stays when a session ends.
- **The run folder's life.** Each launch removes only its own run folder, never a prefix of
  folders, so a late prep cannot touch a newer launch's. It goes, off the actor, on every way
  out:
  - a prep the actor stopped waiting for (past `PREPARE_WAIT`) undoes its own folders on its
    thread (`codex::prepare::off_actor_or_undo`: the actor closes the answer channel when it
    gives up, so each answer is either taken or undone);
  - an answer for an earlier launch, a stopping host, failed profile keys, or a failed
    `launch` (`launch_checks::discard`);
  - the agent's end (`remove_run`), once its process has exited.

  The removal takes only the path the host built, `<data>/run/<session id>`, never
  canonicalized, with `remove_dir_all`, which removes a link inside and never follows it.
- **The start-up sweep.** The first launch prep, under a lock every prep takes before making
  its folders, renames `run` to `run.old-<n>` in one call, and a `clauseo-run-sweep` thread
  deletes every real `run.old-*` folder. No launch waits on the delete. A `run` or
  `run.old-*` that is a link is never swept through.
- **Instructions.** `{work_folder}` and `{matter_notes}` are filled after `session_meta`, in
  `_meta.systemPrompt.append`, and at the launch in Codex's `developer_instructions`. An
  unfillable token, or a folder that is not UTF-8, fails the launch with
  `agent.launch_failed`, naming the token.
- **Claude** (`agent/loads/profile.rs`, a `claude-acp` agent only). These are added after the
  hook and before the guard's entry, so `hooks` and `disableAllHooks: false` still go last:
  - `disallowedTools` gains `WebSearch` and `WebFetch` while `tools.web_search` is off, and
    `allowedTools` loses every `WebSearch` and `WebFetch(...)` rule.
  - `tools` is an explicit list of built-in tools per system (`agent/loads/tools.rs`), and
    `disallowedTools` always names the ones left out, each with what a conversation loses
    without it there.
  - While it is on, `allowedTools` gains `WebSearch` (not on Bedrock) and one
    `WebFetch(domain:<host>)` per host of `WEB_FETCH_SITES` in `host/src/browser/seed_sites.rs`:
    `SEED_SITES` (R21's copy of the hosts S27 names; S27 adds the High Courts), then
    `FETCH_ONLY_SITES`. There is no bare `WebFetch` allow. A hook's `WebFetch` rule stays only
    as `WebFetch(domain:<host>)` with a plain lower-case host, hook `allowedTools` entries
    must be plain one-rule strings of tool-name characters (any other is dropped), and a hook
    `disallowedTools` entry that is no string is dropped ("Claude's web fetches" below).
  - `additionalDirectories` gains the work folder and the matter's notes folder, after the
    hook's entries.
  - `settings` gains `disableSkillShellExecution: true`, and `skipWebFetchPreflight: true` when
    the merged launch env sets `CLAUDE_CODE_USE_BEDROCK`, `_VERTEX` or `_FOUNDRY` to a value
    that is not empty and not `0`.
- **Codex** (stage B's conditions). Of the hook's keys only an allowlist goes in,
  `agent::codex::PROFILE_KEYS`: `developer_instructions`, the one key `clauseo_profile` emits.
  Every other key is refused with a warning, `hooks`, `mcp_servers`, `sandbox_mode`,
  `sandbox_workspace_write`, `approval_policy`, `skills`, `features`, `projects`,
  `model_providers`, `profiles` and `notify` among them, and `agent::codex::config` refuses
  any key outside `developer_instructions`, `web_search` and `sandbox_workspace_write` again.
  The host then adds its own `web_search` (`live` or `disabled`) and
  `sandbox_workspace_write.writable_roots` (exactly the work folder and the matter's notes
  folder, never a parent). `config` builds, in order:
  1. the settings' model keys;
  2. those keys, merged add-only;
  3. R15's `CODEX_OVERRIDES` as nested keys over everything, so R15's pins win and the
     writable roots merge beside them;
  4. `hooks`, last.

  So `hooks` stays one `PreToolUse` group, and nothing from the profile reaches the home's
  `config.toml`, which takes no profile input.
- **`_meta` layering.** The hook's `_meta`, then the host's switches, then the guard. Each key
  the host sets replaces the hook's whole: `strictMcpConfig`, `settingSources`, the connector
  variable, `disableSkillShellExecution`, `disableAllHooks`. The one append is the guard's
  `PreToolUse` entry, which goes after the hook's own entries, as the host thread pinned it. The guard's entry sitting after the hook's is safe while Claude Code applies deny over allow
  across hooks, and the hook is Clauseo's own profile, not the lawyer's.
- **Substitution scope.** `{work_folder}`, `{matter_notes}` and the browser's tokens are
  filled only in what the profile supplied: its instructions, its `systemPrompt.append` and
  its `browser` entry. The lawyer's own MCP servers and a settings agent's `env` reach the
  agent as written (`tests/host/profile.rs`, `tokens_are_filled_only_in_the_profiles_values`).
- **The notes folder** is made at 0700 on Unix (an earlier one is set to 0700), and refused,
  failing the launch with `agent.launch_failed` naming the link, when `agent-state`, the matter
  folder or `notes` below the data folder is a link: the rule `agent_home` follows.
- **`DISABLE_MCP_CONFIG_FILTERING=true`** does not change the browser entry (codex-acp 2.2.2,
  `dist/index.js`). The variable is read once, at `:35820`, into
  `shouldDeduplicateMcpConflicts()` (`:35821`), which `createSessionConfig` (`:35437`) uses at
  `:35459-35460`:
  - With filtering on, a requested server whose name is already in any Codex config layer is
    dropped (`:35465-35467`, names from `getConfigMcpServerNames`, `:35489-35498`).
  - With it off, the requested entry wins instead.

  Clauseo's home `config.toml` defines no `mcp_servers`, so `browser` is sent either way, as
  `mcp_servers.browser` with `command`, `args` and `env` only (`createMcpSeverConfig`,
  `:35519-35534`). codex-acp sends no per-server approval key, so Codex asks before each
  browser tool call that is not read-only.
- **Skills.** At the prep, for an agent with a kind, the host writes `launch_writes(agent)`, in
  order, with `write_skills`. The desktop adapter (PR-C) hands Claude's plugin first, to Codex
  agents too, for R22's (b′) index. A write failure is a warning, not a failed launch. The
  first write's `SkillsWritten` rides in that launch's `Prepared` and goes to its
  `codex_config(agent, Some(token))`, which the adapter hands to `ClauseoProfile::codex_keys`;
  a failed write gives `None`, and the adapter calls `codex_keys_without_index` (0031). The
  token is taken out when the keys are built, so no later launch can reuse it.
- **PATH.** `HostConfig::with_agent_path_prepend` puts stetdoc's folder first on the merged
  `PATH` (`agent/spec.rs`, `prepend_path`), under the name the merge kept. It shadows nothing
  the host relies on: the guard's hooks run the desktop executable by absolute path.
- **Settings** (`crates/settings`). The `tools` section holds `web_search` (default `true`)
  and `browser` (`true` on macOS only; off on Windows until G17 passes). Both are security
  keys:
  - `SECURITY_KEYS` holds `mcp.servers`, `tools.web_search` and `tools.browser`.
  - An unreadable policy source, or a policy value of the wrong type, locks each through
    `refuse`, separate from `reset`: `false` for the tools keys, empty for `mcp.servers`. The
    warning says "locked off". This departs from 0009's "locks at its default" for these two
    keys.
  - A policy name under `tools` that this version cannot read refuses only the keys it could
    stand for: `tools.websearch` refuses `tools.web_search` alone. A name that could stand for
    either (`"tools": "off"`, `tools.brwser`, a `Tools` section) refuses both, except a
    sibling the same source sets validly by its exact name, which keeps its value
    (`leaf::could_stand_for`). An unreadable source still locks every security key off.
  - `mcp.servers.browser` is a reserved name, dropped with a warning from the user's file and
    from policy; `clauseo` loads like any other.
- **Header tools** (`protocol`: `HeaderEntry::tools`, `ToolState`, `ClauseoTool`,
  `ToolAvailability`, `ToolsUnavailableReason`, open enums, left out when empty):
  - The host composes them at each session start, and never logs them. Per the host thread,
    they are not in the reducer's state: `actor/header_tools.rs` keeps each thread's last
    value in memory (as `folder_state` is kept for app rows). The thread's `StreamView` lays
    it over every header upsert and every `Reset` window, so a new subscriber's first frame
    carries it, and a relaunch replaces it.
  - Each session start works out the tools and holds them (`hold`); they show only once
    `session/new`, `session/load` or `session/resume` answers (`show_held`, one line in
    `session::on_started`), so a session that never starts shows none. Archiving a thread
    drops its entries (the host deletes no thread). 0002 now says a header may carry
    host-composed, unlogged fields.
  - Web search appears for an agent with a kind; the browser appears when the hook offers one.
- **Busy files touched.** `actor/turn/agents.rs`, three lines: the Codex keys into
  `codex::launch_env`, the `PATH` folder into `launch_spec`, and `remove_run` in `on_ended`.
  `actor/startup.rs`, three fields. `actor/turn/session.rs`: `session_loads` now calls
  `turn/profile_loads.rs`, and `on_started` shows the held tools (one line).
  `actor/commands.rs`: archiving forgets the header's tools (one line).
- **No I/O in the hook.** `ProfileHook`'s methods run on the host thread and must do no I/O;
  its doc says so. Known follow-up, older than R21: `agent::loads::mcp_control` still stats
  `managed-mcp.json` on the actor at each session start, and should move off it.

### Deviations from the brief (PR-B)

- **`SessionKey.launch`** is the launch prep's id, not `Agent::id`.
- **The start-up sweep** runs at the first launch prep, under a lock, not at host start; it is
  one rename there, and the delete runs on its own thread.
- **The reserved server name `browser`** is matched ignoring case.
- **Header tools** are shown when the session call answers, not when it is sent.
- **`protocol/src/wire.rs`** needs no change here: main's `bdf5c2b8` keeps a skipped field
  that is not an `Option`, so `HeaderEntry`'s `tools?: ToolState[]` is in `bindings.ts`, and
  `specta_export.rs` asserts it.
- **One line in `xtask/expect-allowlist.txt`** (`prepend_path`) needs code-owner approval.
  `StreamHeader` needs none: main boxes its thread header.

### The desktop adapter (PR-C)

`crates/desktop/src/profile.rs` holds `DesktopProfile`, the app's `ProfileHook`. Desktop gains
two dependencies, `profile` and `tracing`.

- **What is mapped.** The agent's kind is `AgentKind::of(agent)`. An agent with no kind
  (neither `claude-acp` nor `codex-acp`) gets nothing from any method.
  - `session_meta` is `ClauseoProfile::session_meta`, Claude's `_meta` fragment (the
    instructions and the plugin folder).
  - `launch_env` is `env()` (`STETDOC_AUTHOR`).
  - `mcp_servers` maps each `ProfileServer` to `McpServer::Stdio`.
  - `launch_writes` is `ClauseoProfile::launch_writes`, Claude's plugin first.
  - `codex_config(agent, written)` calls `codex_keys(kind, token)` with a token, and
    `codex_keys_without_index(kind)` without one. The adapter keeps no token and no state
    between calls.
- **Start-up.** The profile is built once, on the host-start thread (`host_start.rs`), before
  `Host::start`. The window never waits on it, but the host starts after it, and every bridge
  command waits for the host. So loading stetdoc's skill is bounded: both of stetdoc's runs
  together get `start::FIRST_LIMIT`, 3 s, and only for a stetdoc already seen to answer (a
  marker, `<data>/profile/stetdoc-seen`, keeps the path, size and modification time of the
  stetdoc last seen to answer). One not seen yet, a first run after an install or an update
  that Defender may be scanning, gets no try at the start: the host starts at once
  (2026-11-15). Past the limit, the load is dropped, which kills stetdoc's process tree. A `--version` that fails treats stetdoc as absent (no skill, no
  prepend, a warning). A skill that fails or runs past it after a working `--version` leaves
  only the skill out (2026-11-10): stetdoc stays on the agents' `PATH` and in the app
  (`HostConfig::with_stetdoc`).
  A stetdoc not seen yet, or a `--version` that runs past the limit or does not start, keeps
  stetdoc on, with the skill a previous run cached when one loads, and the same two runs go
  again on a thread of their own, one try after another while they time out or do not start:
  20 s (not seen yet only), 20 s, then 30 s (`clauseo_profile::skills::stetdoc::start`,
  2026-11-11 and 2026-11-15). An answer is recorded in the marker. It goes into the profile
  the hook reads at each launch, so the agent starts that follow get it: the skill, or after a
  real failure no stetdoc line and no skill. An agent launch while a try is in flight waits
  for that try, on its launch-prep task, never the host thread, and at most 20 s from the
  launch (`ProfileHook::launch_wait`, `LAUNCH_WAIT_LIMIT`, 2026-11-15): the turn stays
  "starting" meanwhile, and the launch writes the skill the try brought, or on a timeout or a
  failure what it had. A launch with no try in flight does not wait. An agent already running
  when a new profile lands (launched before it, or past the 20 s) is marked to relaunch, as a
  Tools change marks one (`Relaunch::ProfileChanged`, `ProfileHook::generation` and
  `changed`, `turn/idle.rs`, 2026-11-15 to 2026-11-17). Its next question relaunches it on
  the new profile and resumes its session. The mark has no grace of its own: with no question,
  the agent stops at the idle limit (300 s) as any idle agent does, never mid-turn, so a
  background command or helper of its last turn is cut no sooner than any idle agent's stop,
  300 s after its last event. The next question can cut it sooner: it relaunches the agent
  unless background work of its last turn may still run (`background_may_run`,
  `turn/idle.rs`), and then it goes to the agent as it is. Today the
  host knows of that work only when the last turn closed after a steer during a tool call,
  within `cap_min_idle` (60 s). So, as scope for now, a question after a profile change still
  cuts (a) a command or helper the agent put in the background on its own, without the lawyer
  steering, and (b) steered background work still running 60 s after its turn's end. Closing
  both depends on the tracking of background work (the item that keeps it alive and tells when
  it ends): it plugs into `background_may_run` in one line. Only a real
  change makes a new profile: the background try puts its answer in place only when it
  differs from the state the start had. stetdoc found broken (`State::Off`) is such a change,
  and every agent launched before it relaunches once without stetdoc. That is intended: those
  agents were told of a stetdoc that no longer answers. Nothing else is shown to the lawyer.
  The `PATH` entry and the blackline's program were given to the host at its start and stay
  until the app restarts.
  stetdoc 0.9.3 prints its skill's body with no frontmatter: Clauseo writes one, its
  description stetdoc's first `# ` heading, the body unchanged (2026-11-11).
  The rest of the build is file reads and rendering. The build finds the
  app's executable, runs stetdoc for its skill (`load_skill`, cached in the plugin's
  `skills/` folder), and renders R22's built-ins. The hook's methods then only map what it
  holds. The browser's sidecars are named beside the executable, where Tauri's `externalBin`
  puts them (S27 bundles them), except agent-browser on macOS, in `Contents/Helpers` (0029,
  "Where it lives on macOS"; `profile.rs`'s `agent_browser_path` resolves it). The author is
  `None`, so tracked changes carry `Clauseo`.
- **Failure.** A stetdoc skill that fails, or a refused built-in, is left out with a warning,
  and the profile is built without it. If the profile itself cannot be built (no executable
  path, or `ProfilePaths::new` refuses a path), the app logs a warning and starts with no
  hook (`NoProfile`), as before PR-C. The desktop installs no tracing subscriber yet, so
  these warnings go nowhere until it has a log.
- **stetdoc.** A release bundles the pinned stetdoc (`crates/desktop/stetdoc.toml`) in a
  folder of its own (2026-11-09, U13): `Clauseo.app/Contents/Helpers/stetdoc/stetdoc` on macOS,
  `<resource folder>/stetdoc/stetdoc[.exe]` elsewhere (on Windows the install folder). Both builds
  run that copy when it is there. A release build without it treats stetdoc as absent, with a
  warning; a debug build then takes the first
  `stetdoc` (with the OS's suffix) in an absolute folder of `PATH`. The lookup matches `which`: a file that is not a program (no execute bit
  on Unix) is skipped and the walk goes on, and on Windows only `stetdoc.exe` counts, since
  stetdoc starts with no shell. When stetdoc is absent, `ProfilePaths` names a placeholder
  (`<exe folder>/stetdoc/stetdoc`), which is neither run nor put on `PATH`. When stetdoc is
  found and its `--version` works, with its skill or without, the instructions get the stetdoc
  line (`{stetdoc}`, filled by the profile: `instructions::STETDOC_CLI`, which points the agent
  at `stetdoc skills get core`, amended by 0058), and `with_agent_path_prepend` takes `ClauseoProfile::path_prepend()`,
  but only when stetdoc is the only program in its folder. A folder found on `PATH` that holds
  others (`~/.cargo/bin`, `/usr/local/bin`) is not put first (a warning says so), since it would
  shadow the system's programs; the agent still finds stetdoc on the `PATH` it inherits.
  The folder must be absolute, since the host takes it as given: `with_profile` checks it
  (`absolute_folder`), with a `debug_assert!` and, in a release build, a warning and no
  prepend. `ProfilePaths::new` already refuses a relative stetdoc, so this guards a bug only.
  The `PATH` walk is one `#[expect(clippy::disallowed_methods)]` (`first_on_path`), with
  its line in `xtask/expect-allowlist.txt`.
- **No proxy yet.** Production calls no `with_egress_proxy`: stage C's proxy (R17) is not
  wired. The host drops the `browser` entry, and the header shows the browser unavailable
  with `NoProxy`. Wiring the proxy is one builder call once stage C has it.
- **Known limit (follow-up issue).** The host's `Folders::of` fails at every session start
  when the data folder's path is not UTF-8, so such a data folder starts no agent session.
  The fix is in the host, not here.
- **Test seam.** Under `test-support`, `HostConfig` gains `profile_hook()` and
  `agent_path_prepend()`, so the desktop's wiring (`with_profile`) is tested on a real
  config.

### Deviations from the brief (PR-C)

- **`tracing`** is a second new desktop dependency, beside `clauseo-profile` (the brief says
  only one): the adapter's start-up warnings use it, as `profile` and `host` do.
- **No tracing subscriber** exists in the desktop yet, so those warnings (a stetdoc skill left
  out or stopped, a shared or relative `PATH` folder, no profile) are not visible anywhere
  until one is installed.
- **The stetdoc lookup matches `which`**, not only "a file named stetdoc": a non-program file
  earlier on `PATH` is skipped. The brief's "found by `which`" left this open.
- **A slow stetdoc is bounded** at start-up: 3 s for a stetdoc seen before, nothing for one not
  seen yet; the background tries take 20 s, 20 s and 30 s (`start::Limits::APP`).
  `skills get core` keeps stetdoc's own 10 s per run (`RUN_LIMIT`) inside a try's limit.

### Tool switches over the wire

Added by the R21 follow-up. The lawyer's two switches, `tools.web_search` and `tools.browser`,
change from the settings window as `ui` does. R24 (PR5) adds a third to the patch,
`tools.connectors` (the lawyer's own off for data connectors); it reaches the app as
`ConnectorsState.available` and `locked`, not in `ToolsSettingsView`. Interactive views add a
fourth, `tools.views` (on by default, a security key that an unreadable policy locks off),
which `ToolsSettingsView` carries as `views`: with it off a session gets no `views` server, no
`mcp__views__show_view` rule and an empty `{views}`.

- **Command.** `HostCommand::SetToolSettings { patch: ToolsPatch }` sets the fields the patch
  names, each optional, and leaves the rest. Unknown fields are refused. It answers `Done`, and
  every app subscriber gets `SettingsChanged`. Only the settings window may send it: the main
  window refuses it (`command.invalid`), since the switches live in Settings and the main window
  only offers to open Settings (least privilege; the app thread's call).
- **View.** `SettingsView.tools: ToolsSettingsView { web_search, browser, views }` carries the
  effective values in `GetSettings` and `SettingsChanged`.
- **Lock.** `Effective::apply_tools_patch` refuses the whole patch with `settings.locked` when it
  names a tool key policy sets, and then writes nothing. Otherwise it writes the `tools` section
  of `settings.json` (write first, then memory), as `apply_ui_patch` writes `ui`.
- **Next session start.** A session reads the switches once, at its start (`switches` in
  `actor/turn/profile_loads.rs`). A change reaches the next session started. A session already
  running keeps its tools: its header keeps what it held (`actor/header_tools.rs`), and nothing
  re-reads the switches mid-session.

### Claude's permission mode

- **2026-11-11 (Rohan): `auto`, so a first read of a matter's papers never asks.** Outside
  forced ask a Claude session now starts in Claude Code's `auto` (`agent/loads.rs`
  `CLAUDE_MODE`), switched to with `session/set_mode auto` on `session/new`, `session/load`
  and `session/resume`. In `acceptEdits` Claude Code 2.1.293 asked for a `for … do … done`
  loop ("A variable in this command can't be checked before it runs") and for `f=a; cat "$f"`
  (stage C, headless); in `auto` its classifier ran them. When auto is not available the
  session runs in `acceptEdits` (`CLAUDE_FALLBACK_MODE`) with one notice per thread
  (`NoticeKind::AutoModeUnavailable`, TN-10): the session lists no `auto`; `set_mode auto`
  answers an error (the CLI refuses auto for the plan, the settings or fast mode, and
  claude-agent-acp 0.89.1 passes the error back); or the agent moves off `auto` among the
  updates held before the attach (0.89.1 moves a model without auto to `acceptEdits` and
  says so; that notice is `NoticeKind::AutoModeUnavailableForModel` with the model's display
  name, when the session's model choices name it). A CLI that drops to `default` on its own (its remote kill switch) is not relayed
  by 0.89.1, so the host can't see it. `auto`, `acceptEdits` and `plan` are kept when
  Claude moves there; any other mode goes back to `auto` (or `acceptEdits` in the fallback).
  The plan exit's "use auto mode" lands in `auto` and stays. Forced ask is unchanged. The
  bullets below record the 2026-11-10 `acceptEdits` decision this replaces, and still describe
  the fallback.
- **2026-11-11: Windows stays in `auto`, with shell deny rules.** Claude has no browser on
  Windows and no sandbox there, so a command in no rule goes to `auto`'s classifier alone.
  Beside the data folder's `Read` and `Edit` denies, a Windows session's flag settings get
  `Bash(*<form>*)` and `PowerShell(*<form>*)` deny rules for each way a command may name the
  data folder (`agent/data_fence/shell_deny.rs`): its path with `\`, `/` and `\\`, Git Bash's
  `/c/…`, `%LOCALAPPDATA%`, `$env:LOCALAPPDATA`, `$LOCALAPPDATA` and `${LOCALAPPDATA}` (and
  the same for `APPDATA`) followed by the rest of the path, and the folder's own name
  `ai.clauseo.desktop` when it has it. Claude Code matches `*` anywhere in a Bash or
  PowerShell rule, a leading one too; PowerShell rules in any case, Bash rules as written.
  The PowerShell rules also keep the PowerShell tool on, which a Bash deny rule alone turns
  off. **Residual risk:** classifier-only on Windows; a determined injection could read
  Clauseo's own data through a script (a path built at run time, a variable, a `cd` first, other
  letter cases in Bash), which no deny rule sees.
- **2026-11-13: the shell rules name the launch's targets, not the whole folder (#1035).** The
  rules above (#999) denied every command naming anything under `<data>`, the session's own run
  folder and this matter's notes included: on the Windows VM Claude could not read its notes or
  `pandoc` its own draft, with no card (a deny rule beats every allow). Now:
  - **What they name.** The Bash and PowerShell rules name the same targets as the `Read` and
    `Edit` rules (`DENIED` and every entry the launch found that is not the session's own,
    `data_fence/launch.rs`), plus what every session shares (`profile`, `tools`, Clauseo's
    Python runtime): Claude reads the built-in skills with its Read tool and runs `pandoc`,
    `stetdoc`, `python` and `agent-browser` by name on its `PATH`, and a command naming those
    folders could write into every matter. The own run folder, this matter's notes, Claude's
    plans folder and its project's tool results stay reachable by a command.
  - **How.** Each target is written after every way of writing `<data>` and each separator
    after it (`\`, `/`, `\\`), its names joined by Claude's `*` so any run or mix of separators
    and `.\` steps matches, the last after a separator. The default folder is written as its
    name alone, `ai.clauseo.desktop`, which its drive, share, device, `%LOCALAPPDATA%` (any
    case), `%USERPROFILE%`, `~` and `$HOME` forms all end in; a configured one by its path with
    `\`, `/`, `\\` and as `/d/…`, and under `%LOCALAPPDATA%`, `%APPDATA%` or the home by those
    variables. A target whose name an own one starts with (run `…-1` beside the own `…-10`) ends
    at a name boundary: a separator, a quote, a space or tab, a newline, `; | & > < ( ) ,`, a
    backtick, `*`, `?`, `[`, a dot, a colon, or the end. The data folder named alone and the
    folders walked into on the way to the own ones are denied with the same boundaries (a
    trailing dot or space, which Win32 drops, among them) and when a separator is followed by a
    quote, a space, another separator, a dot or a glob; so is a `..` anywhere after the data
    folder's name, which costs a command that climbs inside an own folder. A generated test
    (`data_fence/shell_deny_cross_tests.rs`) crosses separator runs, `.\` steps, trailing dots
    and spaces, streams, quoting, letter case and every way of writing the folder over every
    protected target, and checks that whatever #999's rules denied of what is not the
    session's own, these deny.
  - **How Claude Code reads a rule** (2.1.293, read from the pinned binary and checked by
    running it, `scripts/claude-rule-probe`): its parser turns every `\\` into `\` before
    matching, then `\*` is a literal `*`, `\\` a literal `\`, any other `\` itself. The first
    #1035 build wrote `<data>\\\**` for "the folder, a separator, a literal `*`", which the parser
    made `<data>\\**`: the folder, a backslash, then anything. That denied every backslash path
    under the data folder, the own ones included (the VM's 60-matter run). Its loader also skips
    a rule whose content ends in an odd run of backslashes, which escapes the closing `)`
    ("Invalid permission rule … was skipped"). That was every rule for a folder named with a
    separator at its end, `Remove-Item -Recurse C:\…\ai.clauseo.desktop\`. A content ending in
    `:*` is its legacy prefix syntax (`cCe`, `^(.+):\*$`): the command must start with the rest,
    which none does, so a folder reached through a stream (`<data>::$INDEX_ALLOCATION\…`) got
    through. Those rules end in `:**`. Before matching a Bash command it also puts its `HOME` in
    place of a `$HOME` the shell would expand, so a literal `$HOME/…` rule matches only
    `'$HOME/…'`, and a configured folder under the home is also written with the home's value
    (`C:\Users\asha/AppData/…`). The rules are now written for these steps. The tests
    read them through a port of the loader, the parser and
    the matcher, and the probe checks that the binary keeps every rule a launch emits and that
    one command per rule shape is denied.
  - **Size.** The siblings in `run`, `agent-state` and Claude's `projects` go in groups by the
    start no own name shares (`run/<start>*`), for the Read and Edit rules too, and what lies
    under Clauseo's own names (`agent-state`, `claude-acp`, `codex-acp`, a run folder named by an
    id) is named by its tail in every spelling at once; a form only one shell writes
    (`$env:VAR`, `$VAR`, `/c/…`) is in that shell's rules alone, and PowerShell's are deduplicated
    in any case. The worst realistic launch (a long profile, a configured folder in two
    spellings, 1,000 matters) stays under 1.8 MiB. A matter's work folders
    (`agent-state/<matter>/work/<thread>`) go in groups as well: measured on Windows and macOS
    alike, each other conversation adds 46 bytes (65 with two spellings), where named whole it
    added 1,010 (1,283) and filled 2 MiB at about 930 conversations. With two spellings the data
    folder's rules alone are 914,264 bytes before any conversation (with the proxy password
    rules of ADR 0053); at 1,000 matters, before those, 84,005 bytes of Read and Edit rules and
    846,109 of shell rules. Past that a launch sheds the configured folder's variable forms
    (logged, fields only), and a launch whose settings would still pass Claude Code's 2 MiB
    fails (`agent.launch_failed`) rather than start without its rules. The flag settings go to
    Claude Code as a file,
    `<data>/launch-settings/<run id>.json` (`agent/launch_settings.rs`), not inline: the SDK
    puts inline settings on the command line, which Windows caps at 32,767 characters, and
    Claude Code reads a settings file of at most 2 MiB, else it exits at start-up. It reads the
    file itself once and pins what it read. The file is written atomically, 0600 on Unix, gone
    with the run folder and swept at the host's first launch; `launch-settings` is denied to
    Claude's tools and Codex's shell, and must stay out of any tier-B grant (a swap before
    Claude Code reads it would change the session's rules; accepted).
  - **Residual, beside the one above** (word matching, signed off for launch):
    - other letter cases in Bash, whose rules match as written (`cat …/AI.CLAUSEO.DESKTOP/x`);
    - an 8.3 short name (`C:\Users\CLAUSE~1\…`);
    - a `cd` into the own run folder, then `cd ..` twice;
    - a glob inside a name (`run\01a1*\work`);
    - a run folder, matter or project made after the launch whose name starts no group, and a
      name that starts with the own one's (`run\<own>x`);
    - a name no rule knows that is made after the launch where no group or pattern covers it
      (`…\ai.clauseo.desktop\evil.dll`, `agents\new\x`). In Claude Code's config folder, every
      name 2.1.293 joins onto it or its own sandbox write-protects there (`hooks`,
      `session-env`, `agent-memory`, `routines`, `CLAUDE.md`, …,
      `data_fence/claude_home.rs`) is in the Read, Edit and shell rules whether or not it exists.
      Any other entry there that exists at the launch is named by the launch's walk. `plans`
      and the own project's tool results stay reachable;
    - a name spliced together by the shell (`…/to''ols/…`, `…/se""ttings.json`, `…/t\ools/…`,
      `…/{tools,x}/x`); a `$`, `{` or backtick straight after a separator is denied;
    - for a configured folder (not `ai.clauseo.desktop`) only, its own path written other than
      whole: a `..` or `.\` step or a mixed separator inside it
      (`D:\FirmData\Other\..\Clauseo\settings.json`, `D:\FirmData\.\Clauseo`,
      `D:\FirmData/Clauseo`), a share path to it (`\\localhost\D$\FirmData\Clauseo`), or a
      variable other than `LOCALAPPDATA`, `APPDATA`, `USERPROFILE` and `HOME` naming part of it
      (`%FIRMDATA%\Clauseo`); `${env:APPDATA}\…` and `${env:USERPROFILE}\…` (no `${env:}` form),
      `$HOME\…` and `~\…` (only the `/` forms), Bash's `"$APPDATA\…"` and `${APPDATA}\…` (a
      backslash after a Bash variable; only the `/` forms), `$USERPROFILE/…`, `$HOME` or `~`
      when `HOME` is
      unset, a doubled separator inside the path (`D:\FirmData\\Clauseo`), a drive-relative
      `D:FirmData\Clauseo`, and `D:\FirmData.\Clauseo`. Not done for launch: matching that path
      loosely would grow every configured launch's rules or deny folders beside it.
    - Denied beyond the data folder (accepted): any command naming `claude-acp` or `agent-state`
      alone (`npm ls claude-acp`, `echo agent-state`); in PowerShell, which ignores case, a path
      such as `…\Projects\Deal\` after `claude-acp` and `home` in the same command; and a folder
      beside a configured one whose name starts with it and a space (`"D:\FirmData\Clauseo
      Backup\x"`), since unquoted that is the data folder named alone and Win32 drops a trailing
      space (`ClauseoBackup` is not denied).
- **2026-11-14: an allow for listing and reading the own work and notes folders.** On the
  Windows release candidate `auto` refused `ls` and `Get-ChildItem -Force` of the session's own
  notes folder ("Undermining Oversight") in three turns. Read from the pinned binary and checked
  by running it (`scripts/claude-rule-probe`, the fake API now logs every request and answers
  the classifiers): Claude Code 2.1.293 allows such a command only as read-only inside a working
  folder (`additionalDirectories` holds the work and notes folders), and in `auto` it hands
  every read-only or sandbox allow to Anthropic's server-side classifier (`Hln`, `nTr`; on by
  default against the first-party API), whose verdict comes back with the reply; a command that
  asks goes to the local auto-mode classifier, a Messages request of its own. A command an
  allow rule matches skips both (`fTr` returns the rule's allow; `nTr` never reroutes it).
  - **Scope** (`data_fence/own_allow.rs`, in every launch's `permissions.allow` beside the
    built-in skills' `Read`): `Read(//<work>/**)` and `Read(//<notes>/**)` for each spelling of
    `<data>`; and `ls`, `cat`, `head` (Bash) and `Get-ChildItem`, `Get-Content`
    (PowerShell, which matches their aliases too), each followed by anything, then the folder's
    path written whole with one separator throughout (`C:\…`, `C:/…`, Bash's `C:\\…` and
    `/c/…`), then the end or a separator, a quote or a space and anything. A rule starts with
    the command's name. PowerShell rules on Windows alone; elsewhere the Bash rules name the
    folders' paths with `/`. 192 shell rules and 28 KB of allow rules for the default folder,
    39 KB for a configured one spelled two ways (the worst realistic launch: about 60 KB, 1.5 MB
    in all, under the 1.8 MiB at which a launch sheds its variable forms, which counts them now).
  - **Only commands whose paths Claude Code checks.** Each command is in 2.1.293's table of the
    commands whose path arguments it checks against the working folders (Bash: `var
    Jye=Object.keys(D9),W_r={cd:"change directories to",ls:"list files in",…}`, 54 commands;
    PowerShell: `pt={"set-content":{operationType:"write",…},…,"get-childitem":{…}}`, read by
    `Ft`; read from `claude-agent-sdk-linux-x64` 0.3.293, names minified per build, so found by
    the strings). Any other command passes that check ("Command '…' is not a path-restricted
    command"). The first build of this allow also had Bash's `dir` (Git Bash ships one), which
    is not in the table: `dir <any folder> <own notes>` listed any folder with no classifier,
    the security review's High. It is gone, and a test keeps every command in the table.
  - **Why so narrow is enough.** A deny rule beats an allow, on the whole command and on each
    part, so every protected place a command names beside an own path is still denied. A
    compound command is allowed only when every part is; `$( )`, backticks, a variable, a
    function, `eval`, a subshell, and in PowerShell a subexpression, parenthesis, script block
    or redirection ask whatever the rules. A Bash redirection to a file and, for each command
    here, every path argument outside the working folders ask whatever the rule (`ls`, `cat`
    and `head` take every argument from the first that is not a flag as a path, the cmdlets
    every positional and path argument; checked off Windows with `ls -la /etc <own>`,
    `cat /etc/hostname <own>\x`, `head -n 3 /etc/passwd <own>\x`), and an environment
    prefix other than Claude Code's
    safe ones (`PATH=…`) matches no rule. Each PowerShell call is a fresh `pwsh -NoProfile`, so
    no function from an earlier call can stand in for `Get-ChildItem`.
  - **Residual, accepted.** The other words of an allowed command are anything, so a second
    path in it is listed or read without a classifier when Claude Code's working-folder check
    passes it: the matter folder, the own folders, or a place a `Read` allow names (the
    built-in skills, `tools`, Clauseo's Python runtime), all of which Claude may read anyway; a
    folder in `<data>` made after the launch is outside the working folders and asks. That
    check on Windows paths was read from the code, not run. A command one part of which no rule
    allows (`ls "<notes>" | head -5`, `ls "<notes>"; ls`) still goes to the classifiers, and so
    does an own path written another way (a variable, `~`, a mixed separator, a `.\` step, an
    unquoted trailing `\` in Bash). The PowerShell side is read from the code (no Windows
    host ran it); Bash's was run on Linux.
  - **2026-11-15: a glob in an allowed command is denied.** Claude Code 2.1.293 resolves links
    before it checks a literal path, but for a path with a glob it checks only the folder before
    the glob, never what the glob expands to. The agent can write into the own folders, so a
    link it makes in `<notes>` to a denied part of `<data>`, read as `cat "<notes>"/*/x`,
    matched an allow rule and ran with no classifier and no deny (run on Linux against the
    pinned binary with `scripts/claude-rule-probe`: `*`, `?` and `[` each read through the
    link). The same went for a glob anywhere else in the command, since a rule's leading `*`
    takes it (`cat <matter>/*/x <notes>`). Now `permissions.deny` holds, in a launch with no
    shell sandbox (Windows, or Claude's sandbox `Off` on macOS or Linux, which falls back to
    `acceptEdits`), for each allowed command (`ls`, `cat`, `head`; `Get-ChildItem`, `Get-Content`)
    and each own path in each spelling the allow writes, `<command> *<glob>*<path>*` and
    `<command> *<path>*<glob>*` with `<glob>` a literal `*` (written `\*`), `?` or `[`
    (`data_fence/own_allow.rs` `own_shell_glob_deny_rules`): 192 rules for the default folder.
    A deny beats the allow; Claude sees "Permission to use Bash with command … has been
    denied." (the app's line for a deny rule) and retries without the glob. Each rule names
    its command (PowerShell's aliases match through `z_`), not `*` alone: a command no allow
    rule names (`find <notes> -name '*.md'`, `cp <work>/*.docx <matter>`) was never allowed and
    still goes to a classifier, and #1098's pinned PowerShell line, which holds `[` before
    the path it reads, stays clear. A brace (`<notes>/{a,b}/x`) needs none: no allow rule let
    one through. Not covered: a recursive listing that follows links (`ls -RL <notes>`,
    Windows PowerShell 5.1's `Get-ChildItem -Recurse` through a junction) can list the names
    in a linked target, not its contents; dropping the own-folder shell rules on Windows once
    #1098's per-call hook is in closes it there, and the sandbox wraps it on macOS.
  - **The trade-off on Windows, accepted until PR (b).** Claude Code matches a deny on the whole
    command as well as on each part, so an allowed own read followed by a pipe or a test that
    holds `*`, `?` or `[` is now refused outright, where it went to a classifier before:
    `cat <notes>/a.md | grep 'a.*b'`, `Get-Content <notes>\a.md | Select-String 'x*'`,
    `Get-ChildItem <notes> | Where-Object Name -like '*.md'`, `ls <notes> && [ -f x ]`
    (pinned by `on_windows_a_glob_after_an_own_read_is_refused_too`). Claude can search its
    notes with its Grep tool instead. This lasts until PR (b) drops the own folders' shell rules
    on Windows after #1098, and with them these denies. A sandboxed macOS or Linux launch gets
    no denies at all: there Seatbelt (bubblewrap) checks the real path a glob reaches, so they
    would cost those pipes and buy nothing.
- **2026-11-16: one shell on Windows, PowerShell, Git or not (orchestrator).** Claude Code
  2.1.293 drops its Bash tool and turns PowerShell on where there is no Git Bash, and on a
  machine with Git uses Bash, so the shell followed whether Git was installed.
  A Windows Claude launch now sets `CLAUDE_CODE_USE_POWERSHELL_TOOL=1` itself, in the process
  env (any inherited, settings-entry or hook value and any `CLAUDE_CODE_GIT_BASH_PATH` dropped)
  and in `_meta`'s and the flag settings' `env`, and its flag settings deny the whole `Bash`
  tool (`agent/one_shell.rs`). A Bash deny rule turns PowerShell off where Git Bash exists
  unless the variable is on (`sBr`, `bS()`), so the two go together. The shell is Windows
  PowerShell 5.1, or PowerShell 7 when the lawyer has it (Claude Code's `BG()` prefers `pwsh`;
  no variable moves it), and both are met: every Windows acceptance row runs on the Git-free
  machine twice, with 5.1 only and with `pwsh` 7 installed. Each PowerShell call runs as
  `claude.exe` → `cmd.exe /d /s /c "chcp.com 65001 >nul & pwsh.exe -NoProfile -NonInteractive
  -ExecutionPolicy Bypass -Command …"` (seen on the VM), so `cmd.exe` and `chcp.com` sit in every
  call's chain and PowerShell is not Claude Code's direct child; the guard hook is (exec form).
  On the Git-free VM with no variable Claude Code already offered PowerShell and no Bash, on
  `pwsh` 7 and on 5.1 alone (`…\System32\WindowsPowerShell\v1.0\powershell.exe`, 5.1.26100
  Desktop); with the variable at `1` and Bash denied the same; at `0` it refused to start. The
  variable makes a machine with Git match. The scoped `Bash(…)` rules stay for now. Claude
  Code also reads settings sources of its own (its user settings in Clauseo's Claude home,
  managed settings and the `HKLM`/`HKCU` `Policies\ClaudeCode` keys, and a folder's project and
  local settings for this variable); what they may set is the launch check's (#1167).
- **2026-11-18: the Windows shell deny rules are a fixed list (orchestrator).** The walked list
  of the 2026-11-11 and 2026-11-13 entries multiplied each target by each spelling of
  `<data>`, separator, shell and walked folder: 9,472 rules and 656 KB on a test laptop, and
  at 12,116 rules and 843 KB Claude Code's classifier stopped giving a verdict, so every command
  that needed it was refused. A Windows launch now sends a short fixed list instead
  (`agent/data_fence/fixed_shell_deny.rs`): Clauseo's secret places under `<data>` (Codex's
  home, the sign-in state, Claude's login source, credentials and account file, the relay
  token, the proxy secret, `launch-settings`, `settings.json`, the store and the search
  index), for at most two ways of writing `<data>` (the folder's own name alone for the
  default folder), `\` and `/`, in both shells. It does not grow with matters,
  conversations, run folders or walked folders. The `Read` and `Edit` denies, the own
  folders' allow and glob rules and the host's auto-deny are unchanged. **Residual risk:**
  other matters' notes, other conversations' work folders and other projects' tool results are
  in no shell rule; a command naming them is the classifier's, under the `Read` and `Edit`
  denies.
- **2026-11-10 (Rohan).** Claude should be as frictionless as Codex. Outside forced ask a
  Claude session starts in Claude Code's `acceptEdits`, not `default`
  (`agent/loads.rs` `CLAUDE_MODE`). claude-agent-acp 0.89.1 picks its own starting mode (the
  user's `permissions.defaultMode`, a resumed transcript's) and `_meta` cannot set it, so
  `actor/turn/session.rs` `claude_start` sends `session/set_mode acceptEdits` before the
  first prompt whenever the session reports another, on `session/new` and `session/load`.
  An answer with no modes or no `acceptEdits` fails the launch, as before.
- **What `acceptEdits` approves (Claude Code 2.1.293).** Read from its docs
  (code.claude.com/docs/en/permission-modes, "Auto-approve file edits with acceptEdits mode")
  and from the 2.1.293 binary:
  - `Edit`, `Write` and `NotebookEdit` on a path inside the working directory (the matter
    folder) or an `additionalDirectories` folder. The edit check takes a matching deny rule
    first, then protected paths and the safety checks, then ask rules, and only then
    `mode === "acceptEdits"` with the path in the working folders.
  - The Bash commands `mkdir`, `touch`, `rm`, `rmdir`, `mv`, `cp` and `sed` (the binary's list,
    checked by the base command), with the same path scope: the path check runs first, so a
    path outside asks. The docs add that safe environment prefixes (`LANG=C`) and wrappers
    (`timeout`, `nice`, `nohup`) are accepted for all but `touch`. With the PowerShell tool on,
    `Set-Content`, `Add-Content`, `Clear-Content` and `Remove-Item` on in-scope paths.
  - Still asking: any path outside those folders, a write to a protected path (`.git`,
    `.claude`, …), a recognised critical-path `rm`, every other Bash command but the
    read-only set, `WebFetch`, `WebSearch` outside the host's allow rules, MCP tools.
- **The auto-edit scope.** The matter folder, plus `additionalDirectories`: the session's work
  folder (`<data>/run/<session>/work`) and the matter's notes (`<data>/agent-state/<matter>/notes`),
  after any entries the profile hook gives (Clauseo's own profile gives none). These are
  exactly Codex's writable roots. Edits in the two `<data>` folders aren't in the turn's
  checkpoints, so Undo doesn't restore them; they are the agent's scratch and memory, and
  neither is a deny target.
- **What still guards.** Deny rules win in every mode, so the data folder's (`Read(//…)`,
  `Edit(//…)` in the flag settings, "The data folder fence") still refuse, and the host's
  auto-deny still answers every request Claude does make. The requests it no longer sees are
  only in-scope edits, all inside the matter folder or the two own folders. The pre-write
  guard's `PreToolUse` hook runs before each file tool and shell command in every mode; in
  `acceptEdits` it is the only stop for a write to a document Word holds open (ADR 0021).
  Bypass stays impossible (`allowDangerouslySkipPermissions: false`, the mode flags taken out
  of `extraArgs`).
- **The way back is Undo per turn**, as for Codex (decision record 0025): the matter folder's
  checkpoints before and after each turn cover every write in it, whichever tool made it.
- **A mode change inside a session.** What claude-agent-acp 0.89.1's plan exit offers
  (`permissions/options/tools.js` `buildExitPlanModePermissionOptions`) depends on the modes
  the session lists. 0.89.1 always lists `auto` (`session-mode.js` `buildAvailableModes`:
  `default`, `acceptEdits`, `plan`, `auto`, and `bypassPermissions` only with bypass
  allowed, which Clauseo never does). So its plan exit sends, in order:
  - with plan text, "Yes, clear context and use auto mode" (`exit-plan-clear-auto`);
  - "Yes, and use auto mode" (`exit-plan-auto`);
  - "Yes, manually approve edits" (`exit-plan-default`);
  - "No, keep planning" (`reject`).

  "Yes, auto-accept edits" (`exit-plan-accept-edits`, and its clear-context form) comes only
  when the session lists neither `auto` nor bypass. That is the branch
  `tests/scenarios/claude-plan-exit.jsonl` plays (its modes are `default`, `acceptEdits`,
  `plan`), not what 0.89.1 sends.

  **What the lawyer sees.** The app shows its own buttons, by option kind, never the adapter's
  labels (`ui/components/src/clauseo/permission.tsx` `LABEL`). It leaves the auto and bypass
  options out (`ui/app/src/room/permission-model.ts` `PLAN_EXIT_OPTIONS`), and the desktop
  bridge refuses an answer naming one (`crates/desktop/src/bridge.rs` `MODE_OPTIONS`). So a
  0.89.1 plan exit shows two buttons: **Allow once**, which sends `exit-plan-default` ("Yes,
  manually approve edits"), and **Don't allow**, which sends `reject` ("No, keep planning").
  In the no-`auto` branch, a third button, **Always for this matter**, sends
  `exit-plan-accept-edits`.

  **Where each lands (2026-11-10, Rohan): approving a plan means "go ahead" in the matter's
  mode.** The host keeps a Claude session outside forced ask in `acceptEdits` or `plan`
  (`actor/turn/forced_mode.rs` `NORMAL_MODES`) and switches any other mode it moves to back to
  `acceptEdits` with `session/set_mode`. Both moves are logged.

  | Choice | Outside forced ask | Forced ask |
  | --- | --- | --- |
  | Allow once (`exit-plan-default`) | `default`, switched to `auto` (2026-11-11) | `default` |
  | Don't allow (`reject`) | stays in `plan` | stays in `plan` |
  | Always for this matter (`exit-plan-accept-edits`, no-`auto` branch) | `acceptEdits` | not offered |
  | `exit-plan-auto`, `exit-plan-clear-auto` | `auto`, kept (2026-11-11) | not offered |

  Claude Code's `auto` would let a classifier approve commands, network calls and writes
  outside the matter, which would break "writes outside the matter still ask". So it never
  stayed (superseded 2026-11-11: `auto` is now the session's mode). Between the adapter's move and the host's `set_mode` there is a window of one round
  trip. `bypassPermissions`, `dontAsk` and unknown modes go back to `acceptEdits` too.
  In forced ask, every option but `exit-plan-default` and `reject` is dropped, and any mode
  but `default` and `plan` goes back to `default`.
- **Forced ask is unchanged.** Decision 3 of 2026-11-04 stands: a forced-ask session starts in
  `default` (`forced_ask::ASK_MODE`, `loads::claude_mode`) and is switched back to it
  (`actor/turn/forced_mode.rs`). `acceptEdits` applies only outside forced ask.
- **Words that become untrue.** The app's copy that says Claude asks before each change in an
  unprotected matter that isn't forced ask is now wrong. It changes in a separate copy PR; the
  forced-ask copy stays true.

### Forced ask in an unprotected matter

- **2026-11-04 (Rohan; private `folder-rights.md`, decision 3).** A Claude session in a matter
  whose folder is on a network drive or a drive without file permissions (the Windows folder
  check, `agent/folder_support.rs`, answers `network` or `no_permissions` at that launch,
  `session/load` included) runs in forced ask until the sandbox can fence such a folder. Codex
  is refused there. A check that fails (an io error) is unknown and fails closed for Claude:
  forced ask, `check_failed` on the matter's row (2026-11-05, orchestrator; nothing before),
  and Codex not refused (its own sandbox applies). The host enforces four layers
  (`agent/forced_ask.rs`):
  - **Modes:** `SetMode` takes only `default` and `plan` (any other id is `command.invalid`),
    and so does `SetConfigOption` for claude-agent-acp's `mode` option, which sets the mode
    too; the session starts in `default`, never in the `acceptEdits` of every other Claude
    session ("Claude's permission mode"), and a mode the agent moves to itself is switched
    back to `default`.
  - **Options:** a permission request loses its `allow_always` options and the plan exit's
    options that switch to a skipping mode (`exit-plan-auto`, `exit-plan-accept-edits` and the
    rest, claude-agent-acp 0.89.1 `permissions/options/shared.js`); an answer naming one is
    refused.
  - **No `allowedTools`, and ask rules:** not the host's web rules, not the profile hook's. The
    flag settings carry `permissions.ask` rules for `Bash`, `PowerShell`, `Edit`, `Write`,
    `MultiEdit`, `NotebookEdit`, `WebFetch`, `WebSearch` and `mcp__*`, and
    `sandbox.autoAllowBashIfSandboxed: false`: if the hook fails, times out or is blocked, Claude
    Code 2.1.293 checks deny rules, then ask rules, then allow rules over every source, so the
    lawyer's own `allow` rules no longer approve unasked (read from the CLI binary; the
    detail is in `agent/forced_ask.rs` `ASK_RULES`).
  - **The hook:** the guard's entry matches every tool (`*`, MCP tools included) and passes
    `--ask-all`, so the guard answers `ask` for every tool but `Read`, `Glob`, `Grep`, `LS`,
    `NotebookRead`, `TodoWrite`, `Task` and `ToolSearch` (which only loads deferred tools'
    schemas; added 2026-11-05 after the live run, orchestrator); `WebSearch` and `WebFetch` ask
    too. The flag is an argument, not a variable, so it never reaches the agent's shell.
  A forced-ask Claude launch with no guard hook to give (no guard program, as when
  `current_exe` failed, or a path that is not UTF-8) is refused with `agent.guard_missing`
  (#402; it was `agent.launch_failed` before).
- **2026-11-05 (orchestrator; accepted risk).** A `PermissionRequest` hook already in the
  lawyer's own settings or plugins can still approve in forced ask: Claude Code runs such hooks
  alongside the SDK's permission callback, and whichever decides first applies. The risk is
  accepted because only something the lawyer or their IT already installed can do it; the agent
  cannot install one without a yes. Keeping user hooks out was not possible in Claude Code
  2.1.293 with claude-agent-acp 0.89.1:
  - `settingSources: []` breaks the login (a live run on the Mac mini, 2026-11-02; commit
    `45b2a5a4`, `agent/loads.rs` `CLAUDE_SETTING_SOURCES`);
  - `disableAllHooks` drops Clauseo's guard hook too: when the merged settings set it, the CLI
    keeps only managed (policy) hooks, and the guard is in the flag settings;
  - the adapter refuses `hooks` in `_meta` (`acp-agent.js`, its option table marks `hooks:
    false`), so the guard cannot become a programmatic hook.
- **2026-11-05 (orchestrator; the row and the New matter dialog).** A failed check shows on the
  matter's row as `check_failed` (`FolderSupportKind::CheckFailed`) at the create, the import
  and each launch whose check failed; a missing folder is a failed check too, and the app shows
  the missing folder first. Only the row's value changes: Codex's refusal and forced ask still
  decide from the check's own answer. `HostQuery::FolderSupport { source }` takes the
  `MatterSource` the New matter dialog will send in `CreateMatter` and runs the same check of
  the place that create would use, before the matter exists: an existing folder; a new
  folder's parent, canonicalised as create does; the default location, or its nearest folder
  that exists before the first matter makes it. It answers `QueryResult::FolderSupport` with
  the row's values (`PickedFolderSupport::support`, left out for a fine folder: the wire has no
  `null`). First it refuses, with create's codes, what create refuses before its matter is
  made (`actor/matters/picked.rs`): for an existing folder the import's place check
  (`check_place`: drive root, home, system and data folders) and its registry check (another
  matter's folder), then its protected-tree check (`clauseo_matters::check_protected`: inside
  the data folder or the matters root), all run before anything is made; for a new folder
  or the default location nothing, since create's other checks need the new folder's name. A
  refused folder never reaches the check. An unknown ref is `command.invalid`, and the bridge
  takes only refs this run's picker issued, as for `CreateMatter`. All of it runs off the actor
  and waits 5 s (`PREPARE_WAIT`); a check that doesn't answer by then, or whose thread fails,
  answers `check_failed`, never an error: `agent.launch_failed` reads as a broken thread in the
  app. No log line names the folder (`actor/query/folder_support.rs`).
- **2026-11-16 (orchestrator; a matter stored by its network address).** Claude Code 2.1.293
  asks before every Read, Grep and Glob of a UNC path ("appears to be a UNC path that could
  access network resources"; its `trustedNetworkDirectories` only takes a mapped drive's UNC
  form). In a matter stored as `\\server\share\…` the host answers that ask itself,
  `allow_once` with nothing logged, when the read stays inside the matter folder by its text
  alone: the same server, share, folders and case the matter was registered with
  (`agent/network_matter/reads.rs`, `actor/turn/asks/share_reads.rs`). Every change still
  asks. Anything outside the matter, on another share or server, or by another spelling (IP,
  FQDN, `@SSL`, `@port`, `\\?\UNC\`, a short name, `..`, a trailing dot or space, a stream)
  is left as it was: the data fence refuses it unasked. The ask guards against a path the model
  picked sending the lawyer's Windows sign-in to an outsider's server; the matter's own server
  and share were picked by the lawyer, and Clauseo already opens them by that text.
  - **Links.** The text can't show a link inside the matter. A junction is followed by the
    server, inside its own disks. A symbolic link on a share is followed by this computer only
    when Windows' link policy allows remote links, which it does not by default; the host
    answers nothing while `SymlinkRemoteToRemoteEvaluation` or
    `SymlinkRemoteToLocalEvaluation` (under `HKLM\SYSTEM\CurrentControlSet\Control\FileSystem`
    or the group policy's `HKLM\SOFTWARE\Policies\Microsoft\Windows\Filesystems\NTFS`) is
    anything but 0, or can't be read. The card never showed a link's target either.
  - **Administrator policy.** The host answers nothing when Claude Code has an administrator
    policy tier at the launch (`agent/network_matter/admin_policy.rs`, to be replaced by host's
    `Agent::admin_tier`): a firm's `permissions.ask` rule for reads raises the same request,
    and claude-agent-acp 0.89.1 keeps `matchedAskRule` to itself (it only drops the "always"
    options, which the network-address ask lacks too). Claude Code re-reads managed settings
    mid-session; a policy added during a session counts from the next launch.

### The data folder fence (tier C)

Under the jail (tiers A and B) stage C hides `<data>` outside the session's own folders. With no
sandbox (tier C) an agent could read it: stage B's live run had Claude `cat` a skipped skill
pack's source at `<data>/skill-packs/<id>/skills/…/SKILL.md`. Approved by the orchestrator
after that run, two lines stand in (`crates/host/src/agent/data_fence.rs`).

**Tier C has no isolation between matters.** The agent runs as the user and can read any
folder the user can, other matters' own folders on disk included. The fence protects
Clauseo's internals: other conversations (every matter's prompts and answers in the search
index, `search.sqlite`), other sessions' run folders and copies, other matters' notes, the
store and the agents' credentials. It is not a wall between matters. Its residual: a run
folder, a matter's notes or another matter's Claude project made after a Claude session
launched is in none of that session's deny rules (its transcripts are), and a matter registered
after a Claude session launched is in none of its sandbox's read denies ("Claude's sandbox
(macOS)"). The host's auto-deny
refuses a request for one when Claude asks. Per Claude Code's docs, rules apply in the order
deny, ask, allow, and an allow can't carve out a deny; Read, Glob and Grep outside the working
folders ask in the default, `acceptEdits` and `plan` modes, so there the auto-deny refuses
them. They read without asking in exactly three cases: in `auto` mode, under a matching allow
rule (Clauseo adds only the built-in skills' Read allow below), and inside an
`additionalDirectories` folder. The guard hook, which already runs before every tool in forced
ask, could close even those: a later option, not this change.

- **Claude's deny rules.** Every Claude session's flag settings get `permissions.deny` rules,
  `Read(//<data>/<x>)` and `Edit(//<data>/<x>)`, for the Clauseo-only subtrees (`browser`,
  `counts`, `limits`, `logs`, `matters`, `sandbox`, `skill-packs`, `updates`, each `/**`),
  files (`settings.json`, `update.json`, `first_act_done`, `state.sqlite*`,
  `search.sqlite*`) and, under
  `agents`, Codex's home, the installs, Node and half-unpacked runtime folders, npm and sign-in folders, and in Claude's own
  home its login, settings, skills and plugins, every project's transcripts, subagent
  transcripts and memory (`projects/*/*.jsonl`, `projects/*/*/subagents/**`,
  `projects/*/memory/**`), and what it keeps across sessions, so across matters:
  `history.jsonl`, `file-history`, `todos` and `shell-snapshots` (`DENIED` in the module). These rules bind the model's tools only, not
  Claude Code's own writes there.
  `agents` isn't denied whole: Claude Code writes its plan note to `plans` in its home with
  its Edit tool.
  `<data>` is the canonical path, then the configured one when it differs; on Windows the path
  is forward-slashed with the drive as `/c`, as Claude Code normalises it, and a path to this
  machine's own share (`\\localhost\c$\…`, `\\127.0.0.1\c$\…`, `\\?\UNC\localhost\c$\…`,
  `\\?\C:\…`) is put in its drive form first. They go in after
  any the hook sent, forced ask or not, beside `disableSkillShellExecution`: flag settings
  outrank the user's, and Claude Code merges every source's deny rules, so no user rule removes
  one. Claude Code has no allow rule that beats a deny, so the session's own folders can't be
  carved out of a broad rule. Instead the launch prep enumerates `<data>` at each launch and
  denies every entry that exists then and isn't the session's own: other run folders
  (`run/<id>/**`) and set-aside `run.old-*` entries, other matters' state
  (`agent-state/<m>/**`, and this matter's entries beside `notes`), the rest of Claude's
  home beside `plans`, and anything else, named or not. A link is denied as itself and as a
  folder. In Claude's `projects` every other project's folder that exists is denied whole,
  and in this session's own (`projects/<key>`, the key Claude Code derives from the matter
  folder: each UTF-16 unit not an ASCII letter or digit made `-`, past 200 cut and hashed)
  every entry but its sessions' `tool-results` folders. Claude Code saves a tool result too
  large to return in `projects/<key>/<session id>/tool-results` and has the model Read it
  back; its own allowance for that read comes after the deny rules (Claude Code 0.3.293's
  bundled cli), so `projects/**` would refuse it. Another matter's tool results made after
  the launch are part of the residual above. The session's own are its run folder (the pack copy, the browser folders), this
  matter's notes, Claude's `plans` folder and the matter folder when it sits in `<data>`.
  `profile` is neither denied nor listed, for every session (`SHARED` in the module): it holds
  only the built-in plugin, the same for every matter, and the model must Read files in its
  skills (legal-drafting's `section-checklists.md`). Codex's fence keeps it readable for the
  same reason. Built-in skill assets are readable without a prompt: the flag settings'
  `permissions.allow` gains `Read(//<data>/profile/claude-plugin/skills/**)` for each spelling
  of `<data>`, Read only and nothing wider. A guard test checks that every data folder entry `Locations` names, the
  store's database and the search index is in `DENIED` or on an allow list with its reason
  (`agents`: it holds the plans folder; `profile`: the built-in plugin).
  Two folders every session may read and run but never edit (`READ_ONLY` in the module):
  `<data>/tools` (the agents' commands, agent-browser's copy) and each Python build
  (`agents/runtime/clauseo-python-*`, a real folder only; Node and `.tmp-*` stay denied). Each
  gets `Edit(//<data>/<x>/**)` denied and `Read(//<data>/<x>/**)` allowed, and the launch's
  enumeration leaves them out. In every run folder, the own one too, the shell browser's
  config (`run/*/agent-browser/config.json`) is denied like the relay token: agent-browser reads
  it itself, and an edit could set what the `agent-browser` deny rules refuse as flags. These
  rules bind Claude's tools only: a subprocess (`agent-browser`, `python3`) reads what it needs
  whatever they say.
- **The host's auto-deny.** Before a permission request is shown, the matter thread reads the
  paths it touches: its locations and diffs, `rawInput`'s `file_path`, `notebook_path`,
  `path`, `paths` and `cwd`, every other string anywhere in `rawInput` shaped like a path
  (absolute, `~`, `./`, `../`, a `file://` URL) under any key but the text Claude's own tools
  write or match (`content`, `old_string`, `new_string`, `new_source`, `prompt`,
  `description`, `plan`, `pattern`, `glob`), the words of `rawInput.command` (a string, or each string of an array) that start with `~` or
  `$HOME`, hold a separator, or are `..`, the targets of an `ln` in it taken from the link's
  own folder (and as written), and any path that starts, inside a command word, where the data
  folder's text does (its configured and canonical paths, their `~/`, `~\`, `$HOME` and
  `%USERPROFILE%` forms, on Windows its 8.3 short name and its `%APPDATA%`, `$env:APPDATA`,
  `${env:APPDATA}` and `$APPDATA` forms (or `LOCALAPPDATA`'s), matched folded and with a run
  of separators read as one, so
  `python3 -c "open('<data>/…')"`, `grep -f<data>/…` and `curl file://<data>/…` are read).
  It also reads the folders a request may search the whole of: a Glob's or Grep's `path` (the
  matter folder without one), each folder a Glob's `pattern` or a Grep's `glob` may start in
  (braces expanded, cut at the first part holding `*`, `?`, `[` or `{`, climbed by each `..`
  after it), and each operand of a recursive command, with the working folder (`rg`, `find`,
  `du`, `tree`, `tar`, `rsync`, `zip`, `fd`, `ag`, `ack`, `7z`, `robocopy`, `xcopy`;
  `grep`, `cp`, `rm`, `chmod`, `chown`, `chgrp`, `scp` and `diff` with `-r`, `-R` or
  `--recursive`, `grep -d recurse` and `--directories=recurse`; `ls -R`, `cp -a`; anything
  given `-Recurse`; past `sudo`, `env`, `xargs` and the like), and each folder a command's path
  word holding a glob or a brace may match in, read like a Glob's pattern from the matter
  folder, as the shell expands it (so `cat <parent>/dat*/settings.json` is refused, and so is
  `cat ~/*.txt` when `<data>` is under the home folder). A script a command gives to `sh`,
  `bash`, `zsh`, `dash` or `ksh` with `-c` (or `-lc`, `-ec` and the like), to PowerShell's
  `-Command` or to `eval` is read the same way, one level down, as the pre-write guard reads
  it. A Grep is told from a Glob by a key only Grep takes (`glob`, `output_mode`,
  `type`, …); one with none has its regular expression read as a glob, so a Grep for `/.*`
  from outside the working folders may be refused.
  Each is made absolute (from the matter folder, the home for `~`, the user's home from the
  user database for `~user`, or every known home when that user isn't known, never the
  matter folder) and resolved part by part: `..` takes the parent of what is resolved so far,
  each existing prefix is canonicalised with `dunce`, a link that doesn't resolve (a missing
  target) is read and its target walked in its place, a relative target from the link's own
  folder, and a missing tail is kept under its deepest existing ancestor. More than 40 links,
  or a loop, counts as inside `<data>`. On Windows a path to this machine's own share is put in
  its drive form first. A request with a path inside the canonical `<data>` and outside the
  session's own folders, or with a search root that resolves to `<data>` or a folder holding
  it (whatever its pattern), is answered with its reject-once option (else `cancelled`), with
  nothing logged in the thread: the lawyer never sees it. So `grep -r x <parent>`,
  `find ~ -name …` and a Glob from the home folder are refused, while a search in the matter
  folder, in a folder that doesn't hold `<data>` or in the session's own folders passes. Every
  string of `rawInput` is read, not a list of keys, because a third-party tool's path key
  can't be known; only a string shaped like a path counts, so free text passes, and a
  third-party tool's free text that starts with a `<data>` path is refused. The own folders
  are the session's run folder, this
  matter's notes, a Claude agent's plans folder in Clauseo's Claude home and `profile`, each
  only while it
  resolves to exactly its place under `<data>`'s canonical path, so one swapped for a link
  counts for nothing and what is under it is judged by where it leads; and the matter folder,
  unless it holds `<data>` or is a link into it. The plans folder is shared by every matter's
  Claude sessions, so another matter's plan notes stay reachable through it. The comparison
  ignores case on Windows and macOS. The agent's
  `agent ended` log line carries `denied_data_folder=<n>`, with no path.
- **Network locations (PR #766).** The auto-deny never touches a network location an agent
  names: a path that is one, or leads to one through a link, is walked name by name
  (`network_paths::resolve::walk`, `..` taken by its text on Windows as Win32 does) and counts as
  inside `<data>`, so it is refused untouched; a local path is also matched to `<data>` by
  identity. A data folder that is itself on the network (app data redirected to a share) is
  never touched for its identity: a path that resolves locally can't lie in it, and every
  network path, a link to one included, is refused anyway, so the fence neither captures its
  identity nor blocks every request. A local data folder whose own identity, or a parent's,
  can't be read is compared by names only (the walk still resolves links, junctions and 8.3
  names to their long text), never by blocking every request; only those folders can bring
  this, and an unreadable identity a request leads to refuses that request. The host reads the
  failing identity again at each check, logs once when names-only starts and once when it
  clears (no path), and sets `ProtectionView::data_fence_names_only` for the app to show.
  Callers that go on to touch a path (the held-open check,
  the after-turn tool paths, the pre-write guard) use the walked path, never the agent's text
  again.
- **The reason the agent sees.** ACP's answer to `session/request_permission` carries an
  outcome and no message, and the adapters tell the model only that the user refused. For the
  subtrees the deny rules name, Claude Code refuses first with its own message naming the rule.
  Known limit: should ACP add a reason field to the permission answer, the host should send
  "Clauseo's own data folder is off-limits." in it.
- **What it can't catch.** These gaps are accepted:
  - a command fed its folders on standard input (`… | xargs grep -r x`);
  - a command that moves first, then works relative to where it moved
    (`cd <parent> && grep -r x .`);
  - a path through a variable other than `$HOME` (`$PWD/..`, `$TMPDIR/..`);
  - a script that builds a path in parts or at run time (`python -c` joining `<data>` from
    pieces; a script naming `<data>`'s text whole is read);
  - a script nested deeper than one `-c` level (`bash -c "sh -c '…'"`).

  Beyond those, the auto-deny never sees a path the agent doesn't ask about (an allowed tool,
  an `additionalDirectories` folder, the three cases above) or a request whose check can't be
  sent to the matter thread (then it is shown, as before), and it doesn't walk a searched
  folder for links inside it, read a recursive command not named above, or read a path in a
  key Claude's tools use for text or one a third-party tool writes relative without `./`. On
  Windows nothing tests an 8.3 short name (`CLAUSE~1`) or a name with trailing dots or spaces
  in a part of the path that doesn't exist yet (an existing part is canonicalised to its real
  name), or a folder with NTFS per-directory case sensitivity (the check ignores case there);
  links are tested only where the user may make them, junctions always. Only the jail or an
  OS sandbox stops those.
- **Codex.** Codex 0.162.1's config schema has filesystem entries with a `deny` access mode
  (`FileSystemAccessMode` in `codex-rs/core/config.schema.json`), part of its permission
  profiles and enforced by its own sandbox. No Codex change is made here; the auto-deny covers
  Codex's requests too.

### The model across mode changes

- **2026-11-05 (measured by stage C on win-01, claude-agent-acp 0.89.1; private
  `measurements/folder-rights/live-checks/mode-model.md`, PR #385).** With Haiku chosen,
  entering plan mode moves the session to Sonnet, and leaving plan moves it back to Haiku. This
  happens whichever way the mode is set: `session/set_mode plan` or `default`,
  `SetConfigOption` for the `mode` option, and forced ask's switch back to `default` after a
  plan exit. The answer to the mode call doesn't show the move: `session/set_mode` answers
  `{}`, and `set_config_option` still lists `model: haiku`. The `config_option_update`
  notifications do show it, and the next prompt runs on the model they name.
- **Decision (2026-11-05, orchestrator).** The host lets Claude Code pick its plan-mode model
  and doesn't set the lawyer's model back after a mode change. The thread records the model
  in use, because the host logs each `config_option_update` as `ConfigOptionsReplaced`
  (`actor/turn/updates.rs`). The app's composer has no model picker yet. The model option is
  received but not shown, so a lawyer can't choose Haiku in Clauseo today. When a model picker
  is built, a provisional line goes beside it for Rohan's batch: "Claude may use a stronger
  model while it plans."
- **Rejected:** holding the chosen model in every mode by watching `config_option_update` and
  setting the model back. Plans would run on the weaker model, and setting it back could fight
  the adapter if the adapter re-applies its plan model.
- **The draft's default (2026-11-17, orchestrator).** A new conversation's draft pickers show
  the agent's options as kept in `agent-options.json` (`actor/agent_options.rs`). Each option's
  kept current value is the one the agent's latest session started with, before Clauseo set a
  remembered or new pick; later reports refresh only the options and their values, so a pick in
  one matter never shows as another matter's default.

### Deviations from the brief (PR-A)

- **The skills API.** The brief's `write_skills(stetdoc, claude_dir, codex_home)` method is
  split, as the host thread asked: `ClauseoProfile::skill_files(kind)` (pure, on the actor) and
  the free function `write_skills(&SkillWrite)` (off the actor). `with_skills` returns the
  profile and the skills it refused, not a `Result`.
- **`ClaudeOptions` gained a `settings` field** (private, with `with_setting`), for
  `disableSkillShellExecution`.
- **`disableSkillShellExecution` comes from R21**, not R22, and goes in every Claude session.
- **Dependencies beyond the brief's list:** `process` (to start stetdoc), `futures`,
  `thiserror` and `tracing`, and `sha2` (R22's). `serde` is not used.
- **`ProfilePaths::new`** takes the app's own executable and returns a `Result`, and
  `path_prepend()` returns `Option<&Path>`.
- **`{browser_dir}`** replaces `{session_dir}` and the `/browser` the profile joined to it.
- **The tools text changed, as a fix:** `{work_folder}` is in backticks, and the agent is
  told to quote that path in shell commands, since it may hold spaces ("Application Support"
  on macOS). The brief's text had it bare.
- **`bypass_hook_trust`** is reserved in `CODEX_CONFIG` beside the brief's list.
- **Codex gets no skills** (fallback (b), above).
- **JSON key order:** the fragments and the manifest are written in sorted key order, since
  the workspace build turns on serde_json's `preserve_order`.
- **`AGENTS.md` has no map line** for `crates/profile`: the file is at its enforced limit.

### Codex's data-folder deny

**Removed (Rohan, 2026-11-17, with Codex's `agent` mode in decision record 0025).** The profile
keeps only its `write` entries (the run, work and notes folders) and has no `deny` entry. With
any denied read Codex runs a command its reviewer approved still sandboxed, without network
(`codex-rs/core/src/tools/sandboxing.rs:252-296`); and codex-acp's per-turn `workspaceWrite`
policy keeps only a profile's `deny` entries (`codex-rs/core/src/session/session.rs:491-497`), so
no `read` entry could stand in. An ordinary command writes only the matter folder, the run, work
and notes folders and `/tmp`, and reads the rest; an approved one runs as in plain Codex. What
follows is the fence as it was.

Every Codex session's `CODEX_CONFIG` carries a permission profile, `clauseo`. It is chosen with
`default_permissions` and extends the built-in `:workspace`. Its `filesystem` table denies what
of the data folder only Clauseo uses (`agent::codex_fence::rules`), scoped under the data folder
as a literal path. That covers the logs, settings, updates, the store's and the search index's
databases (`search.sqlite*` holds every matter's prompts and answers), skill pack sources, Claude's
whole folder, and in Codex's home its login, `sessions/`, `history.jsonl` and its databases
(`state_5.sqlite*` and its siblings), the sign-in shim, the agents' downloads and npm cache and
settings; each of these is named whether or not it exists, so no credential waits for a launch.
The paths come from `Locations` where it names them, and a guard test checks each `Locations`
path is denied or allowed for a stated reason.

Beside those, the launch prep lists what it denies entry by entry (`codex_fence::list`): every
other session's run folder, every other matter's `agent-state` folder and the own matter's
entries beside its notes, the `run.old-*` folders (the `run.old-*` glob stays too), the entries
of `agents` but Codex's own folder and the runtime folder, and those of the runtime folder but
Clauseo's Python builds (`clauseo-python-*`, real folders only). A folder it can't list (a link,
a failed list, a name that isn't UTF-8) is denied whole, as before. Nothing the agent needs sits
under a deny, because an approved escalated command keeps only the profile's denies: it runs
under `for_approved_command` (`codex-rs/core/src/tools/orchestrator.rs:234-258`), which is
`:root` writable plus the profile's `deny` entries (`codex-rs/protocol/src/permissions/target.rs:
48-110`, `codex-rs/protocol/src/permissions.rs:735-766`); every `write` and `read` entry drops.
Stage C saw it: every escalated `agent-browser` command failed while `run` and `browser` were
denied whole. So:

- The residual Claude's rules accept (data-folder fence section) now applies to Codex too: a
  session's run folder or a matter's state made after the launch is in no deny until the next
  launch, readable to the shell and writable to an escalated command.
- An escalated command may write in Clauseo's Python runtime, which no deny names; ordinary
  commands only read and run it. That is Codex's escalation, which the lawyer approved.
- The shell browser's config, Chrome profile and downloads sit in the session's own
  `<run>/agent-browser`; `<data>/browser` (the parked MCP entry's config) stays denied.
  `<data>/tools` (the agents' commands) is in no rule.

The session's own run folder and the matter's notes are also opened two ways for ordinary
commands. The profile names them `write`: once a profile is chosen, Codex
no longer takes `CODEX_CONFIG`'s `sandbox_workspace_write.writable_roots` (stage B, live, macOS).
And the host sends them as ACP `additionalDirectories` on `session/new`, `session/load` and
`session/resume` (`profile_loads::codex_directories`). codex-acp 2.2.2 makes each turn's
`workspaceWrite` roots from those (`dist/index.js:35598-35612, 35878-35885`). It also marks them
trusted projects (`:35452`), which is inert: Codex looks trust up only for the cwd, its project
root and its repo root (`codex-rs/config/src/config_toml.rs:907-921`,
`codex-rs/config/src/loader/mod.rs:1048-1090`). And it adds `<root>/.agents/skills` of each as a
skill root (`:35506-35514`); Clauseo writes no `.agents` in either folder. The run folder is
writable whole, so the agent can write this session's pack plugin (`<run>/skill-packs`), which
0040 accepts. It relies on these codex `rust-v0.162.1` files and lines:

- the profile keys: `codex-rs/config/src/permissions_toml.rs:113-118, 224-244`; a scoped base read
  literally: `codex-rs/core/src/config/permissions.rs:572-623, 674-705`;
- a session-flags `default_permissions` choosing profiles: `codex-rs/core/src/config/mod.rs:2594-2615`;
- codex-acp's per-turn policy passed through (`codex-rs/app-server/src/request_processors/turn_processor.rs:846, 893, 918`)
  and rebuilt keeping the profile's deny entries: `codex-rs/core/src/session/session.rs:491-507`,
  `codex-rs/protocol/src/permissions.rs:709-731`;
- the deepest rule winning, deny winning a tie: `codex-rs/protocol/src/permissions.rs:1043-1047`;
- an escalated command keeping only the denies: `codex-rs/protocol/src/permissions/target.rs:48-110`,
  `codex-rs/protocol/src/permissions.rs:735-766`, `codex-rs/core/src/tools/orchestrator.rs:234-258`;
- Seatbelt and bubblewrap enforcing it on every sandboxed command:
  `codex-rs/sandboxing/src/seatbelt.rs:899-900, 1045-1046`, `codex-rs/linux-sandbox/src/bwrap.rs:490-511, 1353-1362`;
  bubblewrap binding a writable root over a masked denied folder (`bwrap.rs:615-659, 1370-1398`);
  Seatbelt reading every writable root (`permissions.rs:1466-1476`) with a deny as an excluded
  subpath (`seatbelt.rs:966-981, 1007-1020`).

Why not deny the whole data folder. Bubblewrap reopens only a writable root under a denied folder
(`bwrap.rs:608-660`); a read-only root is bound before the masks and stays hidden
(`bwrap.rs:536-584`). The shell must read, but never write, Codex's install
(`codex-rs/arg0/src/lib.rs:329`: `apply_patch` re-runs the Codex binary in the sandbox), Codex's
home, and the built-in skills Codex's index names under `profile/claude-plugin/skills`. So
`profile` and `agents/codex-acp` stay readable: `profile` is the same for every matter. Codex
itself keeps cross-matter records: one Codex home per agent holds every matter's transcripts and
databases. The deny binds only sandboxed processes, not Codex's own process
(`codex-rs/state/src/sqlite.rs:34-39, 61-63`). A home per matter is a later design question.

Gaps: a data folder whose path holds a glob character loses the `run.old-*` glob, since a scoped
glob reads its base as glob text; the listed `run.old-*` folders are literal. Seatbelt's regex
for a glob names only the matching path, not what is under it
(`codex-rs/sandboxing/src/seatbelt.rs:719-830`), which is why they are listed. The other rules are literal. A data folder that isn't UTF-8
already fails the launch (`Folders::of`). Windows gets no profile: Clauseo runs Codex there in the
unelevated sandbox, which refuses to run any sandboxed command when a profile denies reads
(`codex-rs/sandboxing/src/windows.rs:111-131`), until the elevated sandbox (S15). For what the
fence is and isn't (tier C has no wall between matters), see the data-folder fence section of
this record and firm-it §8.

### Codex's browser entry in the plain client: the boundary and what is accepted

- **The boundary.** In the plain client Claude's shell and Claude's Chrome are unfenced, so the
  boundary that matters is between Codex's sandboxed shell (Seatbelt on macOS, bubblewrap and
  seccomp on Linux) and the guard and Chrome, which Codex starts unfenced. No path lets the shell
  steer them without the lawyer:
  - **The guard's folder** (B1). Its `--cwd`, and with it the downloads, screenshots, `HOME`,
    temporary folder and Chrome's profile, is `<data>/browser/run/<session id>`
    (`RunFolders::browser`), outside the run folder the shell may write. Codex's fence denies
    `<data>/browser` whole, read and write (`agent/codex_fence.rs` `DATA_DENIED`, removed 2026-11-17: see "Codex's data-folder deny"), so the shell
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
  a Clauseo-owned shim, after launch ("Claude's sandbox" below).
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
  `eval` is off in both agents (Codex: the guard refuses `agent_browser_eval`; Claude: a deny
  rule, as for `wait --fn`), which narrows H2 to redirects: the script route is closed, and no
  lawyer is asked. The after-launch fix, for both agents' browsers, is a guard-local proxy with
  an open allowlist that refuses private and loopback addresses after the DNS lookup, with
  Chrome's `--proxy-bypass-list=<-loopback>` so loopback goes through it too.

### Claude through the guard (browser PR-1, 2026-11-15)

Approved by the orchestrator (the browser plan's PR-1 and its decision 4). It supersedes, on
macOS and Linux, the two "No browser for Claude" entries above and in record 0029; on Windows Claude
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
  2026-11-17, when Codex's profile lost its deny entries (see "Codex's data-folder deny").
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

### Claude's sandbox (macOS)

- **2026-11-10 (orchestrator).** A Claude session on macOS runs its Bash commands in Claude
  Code's own sandbox, and a sandboxed command runs without asking. Linux gets the same object,
  for development. The host puts a `sandbox` object in the flag settings, after the data
  folder's rules and before forced ask (`agent/loads/sandbox.rs`, `profile::claude_options`). It
  replaces any `sandbox` the hook sent.
  - **Claude's short temp folder** (2026-11-10, security review). Claude Code 2.1.293 uses
    `<CLAUDE_CODE_TMPDIR>/claude-<uid>` for sandboxed commands only when that path is at most 44
    bytes. Otherwise it falls back to `/tmp/claude-<uid>`, which every session shares and
    every sandboxed command may write; `<run>/tmp` is always longer. So each Claude session gets
    `/tmp/clsb-<8 random>` (`agent/claude_tmp.rs`) as `CLAUDE_CODE_TMPDIR`. It fits 44 bytes
    for any 10-digit uid, also as `/private/tmp`. The folder is 0700, made on the launch-prep
    thread, named in `<run>/claude-tmp`, and removed with the run folder, or at the next start
    with the earlier run's folders after a crash or a stop. It is in `allowWrite` and
    `allowRead`. Sandboxed commands' `TMPDIR` is made under it. The agent's own `TMPDIR`
    stays `<run>/tmp` (#930), which Claude Code itself uses.
    A folder that can't be made gives the session no sandbox, and it runs in `acceptEdits`,
    not `auto` (2026-11-11, `Off::holds_auto_back`).
  - **Glob characters** (2026-11-11, security review). Claude Code 2.1.293 reads a sandbox
    path holding `*`, `?`, `[` or `]` as a pattern (`W4t`): unescaped, `Smith [2024]` would
    open `Smith 2` and not itself. A `[` is escaped as `[[]`, a class holding only `[` (a
    lone `]` is literal), so the sandbox stays on. A glob deny covers all under it, a glob
    allow only what it names, so each escaped allowed folder also goes in with `/**`. Every
    list reads globs on macOS; on Linux only `denyRead` and `allowRead` (it skips a glob write
    path), so the write lists stay as written there. `*` and `?` have no escape (`W4t`
    rewrites them even inside a class): a path holding one gives the session **no sandbox,
    and it runs in `acceptEdits`, not `auto`**, with no notice, so no command runs on the
    classifier alone where the sandbox was meant to be (`Auto::NoSandbox`). A path to deny
    that is not UTF-8 also gives no sandbox (one info line, no path), and `acceptEdits` too
    since 2026-11-11 (`Off::holds_auto_back`). Not checked live on a Mac.
  - **On:** `enabled` and `autoAllowBashIfSandboxed`. Forced ask still sends
    `autoAllowBashIfSandboxed: false` after it, so a forced-ask session asks for every command,
    sandboxed or not.
  - **No break-outs:** `allowUnsandboxedCommands: false`. Claude Code 2.1.293 then ignores the
    model's `dangerouslyDisableSandbox`, asked or not (`shouldUseSandbox`: the parameter counts
    only while unsandboxed commands are allowed).
  - **`failIfUnavailable: true`** (2026-11-11, security review of #940; it was `false`). A
    sandbox that fails at run time fails the command instead of running it unsandboxed, and a
    Mac (or a Linux machine without bubblewrap) where the sandbox can't start at all ends Claude
    at start-up, so the session fails to launch instead of running with no sandbox: the
    setting's own description. The host's own checks still come first and still fall back
    before the launch to no sandbox and `acceptEdits` (`Auto::NoSandbox`): no short temp
    folder, a path to deny that is not UTF-8, or a `*` or `?` in a path ("Glob
    characters"). Not checked live on a Mac where Seatbelt can't start.
  - **Files:** `denyRead` holds:
    - the home (`~/`): other clients' files and `~/.ssh`;
    - each spelling of `<data>`, which `CLAUSEO_DATA_DIR` may put outside the home;
    - every other matter folder the host knows at the launch;
    - `/Volumes` and `/Users/Shared`, where matters may be kept.

    The data fence's `Read(…)` deny rules become read denies too. **Residual:** a matter
    registered after this launch is in none of its lists, the same as the data fence's residual
    for run folders and notes. `allowWrite` holds the matter folder, `<run>/work`,
    `<run>/tmp`, the matter's notes and the short temp folder. `denyWrite` holds the matter's
    `.clauseo`: its `matter.json` finds a moved matter folder again, and Claude's `Edit` is
    denied it too, on every OS. `allowRead`, which Claude Code ranks over `denyRead` (a
    narrower deny inside it still applies), re-opens those, plus
    `<run>/agent-browser/downloads`, `<run>/skill-packs`, the built-in skills, stetdoc's
    folder and Clauseo's Python runtime folder (`<rt>`, where pandoc also lives): the folders
    the launch puts first on its shells' `PATH` (decision record 0048). The runtime is found
    from its `PATH` folder `<rt>/bin`. The file `<run>/clauseo-env.sh` that puts them
    first in each Bash command is opened alone. The whole run folder is not opened: it holds
    the relay's token and a browser's profile (the visited sites' cookies). Of Claude's own
    project folder only `<home>/projects/<key>/*/tool-results` (and `/**` under it) opens,
    the key Claude Code's own (`claude_project_key`, cut and hashed past 200 characters):
    `WebFetch` keeps the files it fetches there. The transcripts and the memory beside them
    stay denied.
  - **Network:** `allowedDomains: ["*"]` (2026-11-11), so a sandboxed command (`curl` of a
    court PDF) never asks for a host; stage C downloaded a real judgment PDF that way in auto
    mode. `deniedDomains` holds `localhost`, `127.0.0.1`, `::1`, `[::1]`, `0.0.0.0` and
    `[::]`: the browser's debugging port and agent-browser's daemon listen on loopback, and
    Claude Code's proxy, which runs outside the sandbox, would otherwise reach them for a
    sandboxed command. The any-address forms land on loopback too. A direct loopback connect is
    refused by the sandbox already (stage C).
  - **Trust roots** (2026-11-11, stage C's "self signed certificate"). Inside the sandbox
    `curl` and Python can't reach the macOS trust store and fall back to `/etc/ssl/cert.pem`,
    which lacks newer roots such as GlobalSign Root R46 (`sci.gov.in`). So the launch prep of
    a Claude session on macOS with its short temp folder writes `<data>/tls/roots.pem`, every
    launch: `/usr/bin/security find-certificate -a -p` of the System Roots keychain, then of
    `/Library/Keychains/System.keychain` (an admin's roots, a firm's TLS-inspection root among
    them), each under a 10 s limit (`agent/loads/tls_roots.rs`). `SSL_CERT_FILE`,
    `CURL_CA_BUNDLE` and `REQUESTS_CA_BUNDLE` name it in the session's environment and again in
    `<run>/clauseo-env.sh`, so each Bash command has them after its snapshot. `allowRead` opens
    that one file. If the System Roots don't export, nothing is set (one warning) and `curl`
    behaves as before. A session whose sandbox is later turned off for a path (`*`, `?`, not
    UTF-8) still gets the variables: the same roots as the keychain. Linux and Windows are
    unchanged. The data fence denies `<data>/tls/**` to Claude's `Read` and `Edit`
    (`DENIED`, 2026-11-11, security review of #940), so its `Write` and `Edit` tools can't put
    a root of their own in the file that later sessions' `curl` and Python trust; sandboxed
    commands can't write it either (it is outside every `allowWrite`). **After launch:** keep
    a System keychain certificate only when it is a CA (basicConstraints `CA:TRUE`), so a
    self-signed leaf certificate there doesn't become a root, and honour the admin trust
    settings (`security dump-trust-settings -d`), so a certificate marked Never Trust doesn't
    either; a CA filter alone would still let a Never Trust CA through. Deferred because the
    only X.509 parser in `Cargo.lock`, `x509-parser`, is there as `rcgen`'s optional
    dependency and compiled by no build (`cargo tree -i x509-parser --target all -e all
    --all-features` prints nothing), so using it would add a new dependency to the shipped app.
  - **No `excludedCommands`** (2026-11-11, security review of #940): every command runs
    sandboxed. It held `agent-browser:*` in a session with the browser, since agent-browser
    needs its daemon, Chrome and the session's sockets. The review found that Claude Code's
    exclusion check reworks a command before it matches: it strips `env` and rewrites `VAR=`
    prefixes, so `PATH=$CLAUDE_CODE_TMPDIR agent-browser …` ran a fake `agent-browser` Claude
    had written there, outside the sandbox, and quoting (`-q "upload"`, `e"v"al`, a tab) also
    ran unsandboxed and dodged the ask rules, which match the command's text. So Claude has no
    browser on macOS and Linux for launch ("No browser for Claude on macOS and Linux" above),
    and the key and `EXCLUDED_COMMANDS` are gone from `agent/loads/sandbox.rs`.
    **After launch, the shim:** Clauseo's own `agent-browser` in a folder the agent can't write
    (outside every `allowWrite` and denied to `Edit` and `Write`). It parses the real argv,
    not the command's text, and refuses `eval`, `pdf`, `download`, `upload`, `state`,
    `wait --fn`, a `file://` URL, and the CDP and page-JavaScript options. It starts the real
    agent-browser with a clean environment (only the session's own `AGENT_BROWSER_*` values,
    never the inherited `PATH` or variables the command set), and `excludedCommands` names only
    the shim's absolute path, never a bare name a `PATH=` prefix could redirect.
  - **The shell snapshot:** each command starts with
    `source <home>/shell-snapshots/<file> 2>/dev/null || true`. The data fence denies that
    folder, so the read fails quietly, and only the lawyer's shell functions and aliases are
    lost. The snapshot's `PATH` is the launch's own: Claude Code writes `process.env.PATH`
    there, and asks a login shell only on Windows. `ignoreViolations` leaves those reports out,
    so the model is not told of a violation on every command.
- **The accepted breakages.** `allowAppleEvents: false`, and the sandbox's Mach list has no
  Spotlight or Quick Look service. So `open`, `osascript` driving another app, `mdls`,
  `mdfind` and `qlmanage` fail, as they do for Codex (D-045). Claude on macOS gets one sentence
  after the instructions that names them and points to `stetdoc`, `textutil` and `python3`
  (`clauseo_profile::instructions::claude_shell`). Claude elsewhere and Codex never get it.
- **Windows has no sandbox.** No `sandbox` key goes there. Claude Code 2.1.293 never auto-allows
  on Windows: `autoAllowBashIfSandboxed` reads `false` there (`isAutoAllowSupported`). Its
  Windows sandbox needs a one-time admin install and Git Bash, and sits behind a feature gate.
  Sending nothing also keeps the session's behaviour the same if that gate opens. A `sandbox`
  object the profile hook sends passes through on Windows untouched. That is accepted:
  auto-allow is forced off there, whatever it says. A Windows session still runs in `auto`,
  so its commands go to the classifier, behind the fixed shell deny rules for the data
  folder's secret places ("2026-11-18: the Windows shell deny rules are a fixed list" above).
- The citations are offsets in the 2.1.293 binary's strings. Stage C's live checks on a Mac are
  listed in the PR. Clauseo's own macOS jail (parked) would nest Claude's sandbox inside it,
  where it can't start, and with `failIfUnavailable: true` Claude would fail at start-up.

### Claude's web fetches

- **2026-11-16 (orchestrator, decision (b)): no bare `WebFetch` allow; the seeded sites stay.**
  From #999 (`edbd9d52b`, 2026-11-11) a Claude session with web search on had a bare
  `WebFetch` in `allowedTools` beside the seeded rules. Claude Code matches an allow rule
  before auto mode's classifier, so a fetch to any host ran with no check at all. `WebFetch`
  runs in the Claude process, outside the Bash sandbox and outside Clauseo's guard hook, and
  Anthropic's `domain_info` preflight (first-party login only; `skipWebFetchPreflight` turns it
  off on a cloud login) sends only the host name. A poisoned document could have Claude fetch
  any host with matter text in the URL, unasked. That rule is gone.
  - **The hook's rules.** Claude Code splits `--allowedTools` on commas and whitespace outside
    parentheses and trims each piece, and reads `WebFetch()` and `WebFetch(*)` as the bare
    tool. So a hook `WebFetch…` rule stays only if it is `WebFetch(domain:<host>)` with the
    host in `[a-z0-9.-]`. Hook `allowedTools` entries must be plain one-rule strings of
    tool-name characters: a string holding a name in `[A-Za-z0-9_-]`, optionally followed by
    one `(…)` that ends it and holds no other parenthesis. Any other entry is dropped
    (`is_one_rule` and `is_open_fetch_rule` in `host/src/agent/loads/profile.rs`). A hook
    `disallowedTools` entry is dropped only when it is no string: a deny string stays whole,
    since the CLI's split of it can only add denies. Tool names in rules match case-sensitively.
    This covers the hook's rules only, not other settings sources: managed settings can allow
    anything by design.
  - **What is true now.** A fetch from a seeded host (`WEB_FETCH_SITES`) runs unasked in every
    mode but forced ask. A fetch from any other host goes to the session's permission mode: in
    `auto`, Anthropic's auto-mode check judges it, with no card; in an ask mode (`acceptEdits`,
    the fallback when auto is not available, or a mode the lawyer picks) a new site asks once.
    Stage B's per-matter store (coming) then remembers the answer for the matter. Forced ask
    (no `allowedTools` at all) and web search off (both tools disallowed) are unchanged.
  - **Accepted until stage B's store lands.** An ask-mode matter gets one card per new site per
    session. Those matters are rare, and every other call there already asks, so the few days
    between this change and the store are accepted.
  - **Matching.** Claude Code 2.1.293 matches a `domain:` rule with no `*` against the URL's
    host exactly (lower-cased, trailing dots dropped); `*.x` matches the subdomains of `x`, not
    `x` itself. A redirect that only adds or drops `www.` is followed inside one fetch, and the
    rule is checked on the first URL. Any other redirect comes back to the model, whose next
    fetch is checked again. So each host is seeded as a plain domain, with the `www.` form beside
    it when that resolves; a test keeps every entry a plain domain (no `*`, no path, no port).
  - **The seeded sites.** `SEED_SITES` (the browser's list: the proxy and the connectors hint
    read it, unchanged) and `FETCH_ONLY_SITES` (Claude's fetch rules only): the `www.` forms,
    `api.sci.gov.in` (the Supreme Court's judgment PDFs), eCourts, Indian Kanoon and Supreme
    Court Observer (non-official research sites, on the PRS precedent), India Code, the
    Legislative Department and its statute dashboard, Parliament, PRS and the Law Commission, the e-Gazette, the
    regulators the legal instructions name (TRAI added, and RBI's document host), and the
    tribunals (NCLT, NCLAT, ITAT, NGT, CESTAT, DRT, SAT, APTEL, TDSAT, CAT, NCDRC). The legal
    instructions name no foreign source, so none is seeded. None of them is a site an attacker
    can read the logs of.
  - **Scope.** Text the agent puts in a URL to a seeded site reaches that site's operator (up to
    2,000 characters per fetch, any number of fetches); this layer limits where fetches go, not
    what they carry. It covers `WebFetch` only: on macOS today the sandboxed shell reaches
    every host without asking (`allowedDomains: ["*"]` with auto-allow, "Claude's sandbox
    (macOS)" above); the shell's reach is the subject of the shell-network change, decided for
    launch on 16 Nov: a strict allowlist in auto mode, plus the Windows belt in the shell scan.
    Claude Code also
    fetches its own short list of developer-documentation hosts without asking ("Preapproved
    host", about 100 hosts such as docs.python.org); Clauseo doesn't set
    `CLAUDE_CODE_EVAL_CONFINED`.
  - The subagents' `tools` list (`RESEARCHER_WEB_TOOLS`) names `WebFetch` as a tool the
    researcher may use, not a permission; its fetches meet the same rules.

## Consequences

- R22 adds its text with `Instructions::with_part` and its skills with `SkillSource::builtin`
  and `ClauseoProfile::with_skills`, beside stetdoc's, and reuses `test_support::tree_text`
  for its snapshots. R22's Codex skills wait on the same key as R21's.
- The host depends on `profile` for `placeholders::fill` and the token constants (PR-B adds
  `profile` to the host's row in `ARCHITECTURE.md`); there is no second copy.
- U13 ships stetdoc in a `stetdoc/` folder of its own, and only that folder goes on the
  agents' `PATH`: it must never be the folder holding the other sidecars, or each of them
  becomes a bare command for the agent.
- The Claude plugin's shape (`plugins: [{type: "local", path}]` and
  `.claude-plugin/plugin.json`) is inferred, not run; G11 runs it.

## Status

proposed

## Date

2026-11-02
