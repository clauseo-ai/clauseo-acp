//! With `tools.views` off, a launch of the app's real profile is byte for byte the launch of the
//! same profile with no views at all (today's main: no `{views}` in its instructions, no `views`
//! server): Claude's `session/new` whole (its `mcpServers`, its `_meta` with the instructions,
//! the options and the allow rules), and Codex's `session/new` and `CODEX_CONFIG` whole. And no
//! view relay opens, no token file or guide is written.

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::path::PathBuf;
use std::sync::Arc;

use clauseo_host::views::ViewRelayTap;
use clauseo_host::{McpServer, ProfileHook};
use clauseo_profile::instructions::LEGAL;
use clauseo_profile::{ClauseoProfile, Instructions, PacksWritten, SkillWrite, SkillsWritten};
use clauseo_protocol::{AgentId, AgentKind};
use serde_json::{Map, Value, json};

use crate::profile_rig::{CLAUDE, CODEX, Seen, Wired, agents, settings, template, turn};
use crate::support::Dir;

/// The desktop adapter's mapping (`crates/desktop/src/profile.rs`) over a real profile, its
/// servers as stdio entries; `views: false` leaves the `views` server out, as main had none.
struct RealHook {
    profile: Arc<ClauseoProfile>,
    views: bool,
}

impl ProfileHook for RealHook {
    fn session_meta(
        &self,
        agent: &AgentId,
        packs: Option<&PacksWritten>,
    ) -> Option<Map<String, Value>> {
        self.profile
            .session_meta_with_packs(AgentKind::of(agent), packs)
    }

    fn launch_env(&self, _agent: &AgentId) -> BTreeMap<OsString, OsString> {
        BTreeMap::new()
    }

    fn mcp_servers(&self, agent: &AgentId) -> Vec<McpServer> {
        let Some(kind) = AgentKind::of(agent) else {
            return Vec::new();
        };
        self.profile
            .servers(Some(kind))
            .into_iter()
            .filter(|server| self.views || server.name != clauseo_profile::servers::VIEWS)
            .map(|server| McpServer::Stdio {
                name: server.name,
                command: server.command,
                args: server.args,
                env: server.env.into_iter().collect(),
            })
            .collect()
    }

    fn codex_config(
        &self,
        agent: &AgentId,
        written: Option<&SkillsWritten>,
        packs: Option<&PacksWritten>,
    ) -> Map<String, Value> {
        self.profile
            .codex_keys_with_packs(AgentKind::of(agent), written, packs)
    }

    fn launch_writes(&self, agent: &AgentId) -> Vec<SkillWrite> {
        self.profile.launch_writes(AgentKind::of(agent))
    }
}

/// A scenario that saves its `session/new` params to `saved` (under the agent's working
/// folder), then answers one prompt: Claude's (claude-agent-acp's modes) or Codex's.
fn lines(name: &str, saved: &str, codex: bool) -> String {
    let (info, modes) = if codex {
        (
            json!({"protocolVersion": 1, "agentCapabilities": {"loadSession": true,
                "promptCapabilities": {"image": true, "embeddedContext": true},
                "mcpCapabilities": {"http": true, "sse": false}, "sessionCapabilities": {
                "list": {}, "delete": {}, "additionalDirectories": {}, "resume": {}, "close": {}}},
                "authMethods": [], "agentInfo": {"name": "@agentclientprotocol/codex-acp",
                "title": "Codex", "version": "2.2.2"}}),
            json!({"currentModeId": "agent", "availableModes": [
                {"id": "read-only", "name": "Read-only"},
                {"id": "workspace-write", "name": "Workspace access"},
                {"id": "agent", "name": "Auto review"},
                {"id": "agent-full-access", "name": "Full access"}]}),
        )
    } else {
        (
            json!({"protocolVersion": 1, "agentCapabilities": {"loadSession": true},
                "authMethods": [], "agentInfo": {"name": "fake_agent", "version": "0.0.0"}}),
            json!({"currentModeId": "auto", "availableModes": [
                {"id": "default", "name": "Manual"}, {"id": "acceptEdits", "name": "Accept edits"},
                {"id": "plan", "name": "Plan"}, {"id": "auto", "name": "Auto"}]}),
        )
    };
    [
        json!({"scenario": name, "description": "a views-off launch", "on_stdin_close": "exit"}),
        json!({"expect": {"method": "initialize", "as": "init", "params": {"protocolVersion": 1}}}),
        json!({"respond": {"to": "init", "result": info}}),
        json!({"expect": {"method": "session/new", "as": "new", "params": {"cwd": "{{any}}"}}}),
        json!({"save_params": {"of": "new", "path": saved}}),
        json!({"respond": {"to": "new", "result": {"sessionId": "sess-1", "modes": modes}}}),
        json!({"expect": {"method": "session/prompt", "as": "p", "params": {"sessionId": "sess-1"}}}),
        json!({"update": {"update": {"sessionUpdate": "agent_message_chunk", "messageId": "m-1",
            "content": {"type": "text", "text": "Done."}}}}),
        json!({"respond": {"to": "p", "result": {"stopReason": "end_turn"}}}),
    ]
    .map(|line| line.to_string())
    .join("\n")
}

/// The file `name` anywhere under `roots`.
fn find(roots: &[PathBuf], name: &str) -> Option<PathBuf> {
    let mut stack: Vec<PathBuf> = roots.to_vec();
    while let Some(folder) = stack.pop() {
        for entry in std::fs::read_dir(&folder).into_iter().flatten().flatten() {
            let path = entry.path();
            if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
                stack.push(path);
            } else if entry.file_name() == name {
                return Some(path);
            }
        }
    }
    None
}

/// How many files and folders under `roots` have a name starting `prefix`.
fn named(roots: &[PathBuf], prefix: &str) -> usize {
    let mut stack: Vec<PathBuf> = roots.to_vec();
    let mut count = 0;
    while let Some(folder) = stack.pop() {
        for entry in std::fs::read_dir(&folder).into_iter().flatten().flatten() {
            if entry.file_name().to_string_lossy().starts_with(prefix) {
                count += 1;
            }
            if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
                stack.push(entry.path());
            }
        }
    }
    count
}

/// `text` with each run folder's launch number (`run/<thread>-<n>`, in a path or a key, from a
/// counter the process shares) written `N`, so launches of separate hosts compare.
fn launches(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find("run/") {
        let (before, from) = rest.split_at(at + "run/".len());
        out.push_str(before);
        let id_len = 36;
        match from.get(..=id_len) {
            Some(id) if id.ends_with('-') => {
                out.push_str(id);
                let after = &from[id_len + 1..];
                let digits =
                    after.len() - after.trim_start_matches(|c: char| c.is_ascii_digit()).len();
                out.push('N');
                rest = &after[digits..];
            }
            _ => rest = from,
        }
    }
    out.push_str(rest);
    out
}

/// What one launch of each agent sent: Claude's and Codex's `session/new` params, and Codex's
/// `CODEX_CONFIG`, as text with the test's own folder written `@ROOT@`.
struct Sent {
    claude: String,
    codex: String,
    codex_config: String,
    /// The view relays opened, and the run folders that got a token file or a guide.
    relays: usize,
    files: usize,
    /// The files and folders named `interactive-views*` under the test's folders.
    named_views: usize,
}

/// Launches a Claude and a Codex thread under `name` with `profile` (its `views` server offered
/// or not) and `tools`, and gives what they sent.
fn launch(name: &str, views: bool, instructions: Option<Instructions>, tools: &Value) -> Sent {
    let dir = Dir::new(name, &[]);
    let mut profile = crate::packs::profile(dir.data());
    if let Some(instructions) = instructions {
        profile = profile.with_instructions(instructions);
    }
    let hook = RealHook {
        profile: Arc::new(profile),
        views,
    };
    let claude = template(
        &dir,
        "off-claude",
        &lines("off-claude", "claude-new.json", false),
    );
    let codex = template(
        &dir,
        "off-codex",
        &lines("off-codex", "codex-new.json", true),
    );
    let all = agents(&[(CLAUDE, &claude, json!({})), (CODEX, &codex, json!({}))]);
    settings(&dir, all, json!({"tools": tools}));
    let tap = ViewRelayTap::default();
    let launcher = Wired::new(&dir);
    let host = dir.start_launching(0, Arc::<Wired>::clone(&launcher), |config| {
        config
            .with_profile_hook(Box::new(hook))
            .with_view_relay_tap(tap.clone())
    });
    let matter = host.create_matter("m", &dir.folder("m", &[]));
    turn(&host, host.create_thread(matter, CLAUDE));
    turn(&host, host.create_thread(matter, CODEX));
    let seen = launcher.seen();
    let relays = tap.opened().len();
    let files = seen
        .iter()
        .map(|seen| seen.run.as_ref().unwrap())
        .filter(|run| run.join("views-token").exists() || run.join("guides").exists())
        .count();
    host.shutdown();
    let root = dir.data().parent().unwrap().to_owned();
    let work = PathBuf::from(format!("{}-work", root.display()));
    let normal = |text: String| launches(&text.replace(&root.display().to_string(), "@ROOT@"));
    let saved = |file: &str| {
        let path = find(&[root.clone(), work.clone()], file).unwrap_or_else(|| panic!("{file}"));
        normal(std::fs::read_to_string(path).unwrap())
    };
    let config = seen
        .iter()
        .find_map(Seen::codex_config)
        .expect("a Codex launch");
    Sent {
        claude: saved("claude-new.json"),
        codex: saved("codex-new.json"),
        codex_config: normal(config.to_string()),
        relays,
        files,
        named_views: named(&[root.clone(), work.clone()], "interactive-views"),
    }
}

/// Fails with where `left` and `right` first differ.
fn same(left: &str, right: &str, what: &str) {
    if left == right {
        return;
    }
    let at = left
        .char_indices()
        .zip(right.chars())
        .find(|((_, a), b)| a != b)
        .map_or(left.len().min(right.len()), |((at, _), _)| at);
    let near = |text: &str| {
        text.get(at.saturating_sub(80)..)
            .unwrap_or("")
            .chars()
            .take(240)
            .collect::<String>()
    };
    panic!(
        "{what} differs at byte {at}:\n  with views off: {}\n  today:          {}",
        near(left),
        near(right)
    );
}

/// The done-when: the real profile with `tools.views` off launches exactly as the same profile
/// with no views at all, on both agents; and with it on (a control) the launch differs.
#[test]
fn with_views_off_the_real_profiles_launch_is_todays() {
    let off = json!({"views": false});
    let views = launch("views_off_real", true, None, &off);
    let main = Instructions::tools().with_connectors().with_part(LEGAL);
    let today = launch("views_off_main", false, Some(main), &json!({}));
    same(&views.claude, &today.claude, "Claude's session/new");
    same(&views.codex, &today.codex, "Codex's session/new");
    same(
        &views.codex_config,
        &today.codex_config,
        "Codex's CODEX_CONFIG",
    );
    assert_eq!(
        (views.relays, views.files),
        (0, 0),
        "no relay, token file or guide"
    );
    // Nor a skill: nothing the agents get or the launch writes names the views' guide.
    for (what, text) in [("Claude", &views.claude), ("Codex", &views.codex_config)] {
        assert!(!text.contains("interactive-views"), "{what}: {text}");
    }
    assert_eq!(
        views.named_views, 0,
        "no file or folder named interactive-views"
    );
    // The control: with views on, the same profile's launch is not today's.
    let on = launch("views_off_on", true, None, &json!({"views": true}));
    assert_ne!(
        on.claude, today.claude,
        "views on changes Claude's session/new"
    );
    assert!(on.claude.contains("mcp__views__show_view"), "{}", on.claude);
    assert_eq!(
        (on.relays, on.files),
        (2, 2),
        "each session's relay, token and guide"
    );
    assert!(
        on.codex_config.contains("guides/interactive-views.md"),
        "the part names the guide"
    );
}
