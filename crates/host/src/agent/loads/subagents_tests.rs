//! The launch's say over Claude's subagents and its "Working at scale" part (`subagents.rs`),
//! through `session_meta` as a launch runs it, on the profile's own agents and part.

use std::io::Write;
use std::sync::{Arc, Mutex};

use serde_json::{Map, Value, json};

use super::browser::Switch;
use super::profile::{ClaudeBrowser, ClaudeKeys, Folders, Login};
use super::{McpControl, session_meta};
use crate::browser::seed_sites::SEED_SITES;
use clauseo_profile::instructions::claude_scale;
use clauseo_profile::subagents::{
    PAPER_READER, RESEARCHER, RESEARCHER_ARM, researcher_tools, subagents,
};

const ON: Switch = Switch {
    on: true,
    locked: false,
};
const OFF: Switch = Switch {
    on: false,
    locked: false,
};

static NO_DENY: crate::agent::data_fence::LaunchDeny = crate::agent::data_fence::LaunchDeny {
    spellings: Vec::new(),
    targets: Vec::new(),
    kept: Vec::new(),
    own_reads: Vec::new(),
};

fn keys(web_search: Switch, login: Login, browser: bool) -> ClaudeKeys<'static> {
    ClaudeKeys {
        web_search,
        login,
        folders: Folders {
            work: "/data/run/s/work",
            notes: "/data/agent-state/m/notes",
            connectors: "",
            browser: "",
            views: "",
        },
        seed_sites: SEED_SITES,
        forced_ask: false,
        data: &NO_DENY,
        case_law: false,
        views: false,
        browser: if browser {
            ClaudeBrowser::Shell
        } else {
            ClaudeBrowser::None
        },
        sandbox: None,
        matter: None,
        trusted_servers: &[],
        code_mode: crate::agent::loads::tools::CodeMode::On,
    }
}

/// The profile's own append, as it ends: the shared text, then the part.
fn profile_append() -> String {
    format!("Legal text.\n\n{}", claude_scale().unwrap())
}

/// The profile's `_meta` for Claude, reduced to the append and `options.agents`.
fn profile_meta() -> Map<String, Value> {
    let meta = json!({
        "systemPrompt": {"append": profile_append()},
        "claudeCode": {"options": {"agents": subagents()}},
    });
    meta.as_object().unwrap().clone()
}

/// `session_meta` over [`profile_meta`], as a launch runs it: the agents left, and the append.
fn launched(keys: &ClaudeKeys<'_>) -> (Map<String, Value>, String) {
    let meta = session_meta(Some(profile_meta()), McpControl::Clauseo, None, Some(keys));
    let agents = meta["claudeCode"]["options"]
        .get("agents")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    let append = meta["systemPrompt"]["append"].as_str().unwrap().to_owned();
    (agents, append)
}

/// The agents left after a launch with `keys`.
fn agents_after(keys: &ClaudeKeys<'_>) -> Map<String, Value> {
    launched(keys).0
}

fn tools(agent: &Value) -> Vec<&str> {
    agent["tools"]
        .as_array()
        .unwrap()
        .iter()
        .map(|tool| tool.as_str().unwrap())
        .collect()
}

/// What a tracing subscriber writes, for the log line.
#[derive(Clone, Default)]
struct Captured(Arc<Mutex<Vec<u8>>>);

impl Write for Captured {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        self.0.lock().unwrap().extend_from_slice(buf);
        Ok(buf.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

/// The researcher's tools are the web's, the browser guard's and the case-law connector's
/// search and read tools, by exact name, with no `Bash` form and no `recharge` in any session
/// that has it: browser on or off, web search on, Anthropic's login.
#[test]
fn the_researcher_never_gets_a_shell_rule() {
    assert!(RESEARCHER_ARM.is_some(), "the researcher ships");
    let case_law: Vec<String> = super::case_law::claude_allow().collect();
    assert_eq!(case_law.len(), super::case_law::UNASKED_TOOLS.len());
    for browser in [false, true] {
        let agents = agents_after(&keys(ON, Login::FirstParty, browser));
        let researcher = tools(&agents[RESEARCHER]);
        let mut expected = researcher_tools();
        expected.extend(case_law.iter().cloned());
        assert_eq!(researcher, expected, "browser {browser}");
        assert!(researcher.contains(&"mcp__browser__agent_browser_open"));
        assert!(researcher.contains(&"mcp__case-law__search_law"));
        assert!(!researcher.iter().any(|tool| tool.ends_with("recharge")));
        for tool in researcher.iter().chain(&tools(&agents[PAPER_READER])) {
            assert!(
                !tool.starts_with("Bash") && !tool.starts_with("PowerShell"),
                "{tool}: browser {browser}"
            );
            assert!(!tool.contains("agent-browser"), "{tool}");
        }
    }
    // A cloud login has no researcher to give tools to.
    for login in [Login::Bedrock, Login::OtherCloud] {
        assert!(agents_after(&keys(ON, login, true)).is_empty(), "{login:?}");
    }
}

/// On Anthropic's own login the paper reader keeps Haiku, the researcher the lead's model, and
/// the append keeps "Working at scale".
/// On a cloud login, where Haiku may not be enabled, Claude gets no helpers and no part, so the
/// lawyer gets one agent, and the host's log says why.
#[test]
fn a_cloud_login_gets_no_helpers_and_no_scale_text() {
    let (first, append) = launched(&keys(ON, Login::FirstParty, false));
    let names: Vec<&str> = first.keys().map(String::as_str).collect();
    assert_eq!(names, [PAPER_READER, RESEARCHER]);
    assert_eq!(first[PAPER_READER]["model"], "haiku");
    assert_eq!(first[RESEARCHER]["model"], "inherit");
    assert_eq!(append, profile_append());
    assert!(append.contains("## Working at scale") && append.contains("paper-reader"));
    for login in [Login::Bedrock, Login::OtherCloud] {
        let captured = Captured::default();
        let sink = captured.clone();
        let subscriber = tracing_subscriber::fmt()
            .with_ansi(false)
            .with_writer(move || sink.clone())
            .finish();
        let meta = tracing::subscriber::with_default(subscriber, || {
            session_meta(
                Some(profile_meta()),
                McpControl::Clauseo,
                None,
                Some(&keys(ON, login, true)),
            )
        });
        assert!(
            meta["claudeCode"]["options"].get("agents").is_none(),
            "{login:?}"
        );
        assert_eq!(meta["systemPrompt"]["append"], "Legal text.", "{login:?}");
        let log = String::from_utf8(captured.0.lock().unwrap().clone()).unwrap();
        assert!(log.contains("Claude gets no helpers"), "{log}");
        assert!(log.contains(&format!("{login:?}")), "{log}");
    }
}

/// Without web search the researcher could have no tool (the web's are denied, and a session can
/// have neither the browser nor case law), and Claude Code refuses such a helper mid-answer: it
/// is left out instead.
#[test]
fn without_web_search_the_researcher_is_left_out() {
    for browser in [false, true] {
        let agents = agents_after(&keys(OFF, Login::FirstParty, browser));
        let names: Vec<&str> = agents.keys().map(String::as_str).collect();
        assert_eq!(names, [PAPER_READER], "browser {browser}");
        assert_eq!(agents[PAPER_READER], subagents()[PAPER_READER]);
    }
    // A launch with no agents at all gets none.
    let meta = session_meta(
        None,
        McpControl::Clauseo,
        None,
        Some(&keys(OFF, Login::FirstParty, false)),
    );
    assert!(meta["claudeCode"]["options"].get("agents").is_none());
}
