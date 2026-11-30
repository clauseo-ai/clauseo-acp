//! The launch profile's host half (R21, R22): Claude's keys, the instructions' JSON escaping,
//! the login and the web-search state. The browser entry is in `profile_tests.rs`.

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::path::Path;

use clauseo_protocol::{AgentKind, ToolsUnavailableReason};
use serde_json::{Value, json};

use super::browser::Switch;
use super::profile::{ClaudeKeys, Folders, Login, claude_options, fill_meta, web_search_state};
use super::profile_tests::{LOCKED_OFF, OFF, ON, reason};
use super::tools::NOT_OFFERED;
use super::{CLAUDE_SHELL_FOLDER_VAR, GuardHook, McpControl, session_meta};
use crate::browser::seed_sites::WEB_FETCH_SITES;

pub(super) fn folders() -> Folders<'static> {
    Folders {
        work: "/data/run/t-1/work",
        notes: "/data/agent-state/m/notes",
        connectors: "",
        browser: "",
        views: "",
    }
}
/// No data folder deny rules (nor a matter): these tests are about the other keys.
static NO_DENY: crate::agent::data_fence::LaunchDeny = crate::agent::data_fence::LaunchDeny {
    spellings: Vec::new(),
    targets: Vec::new(),
    kept: Vec::new(),
    own_reads: Vec::new(),
};

fn keys(web_search: Switch, login: Login) -> ClaudeKeys<'static> {
    ClaudeKeys {
        web_search,
        login,
        folders: folders(),
        seed_sites: WEB_FETCH_SITES.as_slice(),
        forced_ask: false,
        data: &NO_DENY,
        case_law: false,
        views: false,
        browser: crate::agent::loads::profile::ClaudeBrowser::None,
        sandbox: None,
        matter: None,
        trusted_servers: &[],
        code_mode: crate::agent::loads::tools::CodeMode::On,
    }
}

fn options(hook: &Value, keys: &ClaudeKeys<'_>) -> Value {
    let mut options = hook.as_object().cloned().unwrap_or_default();
    claude_options(&mut options, keys);
    Value::Object(options)
}

fn strings(value: &Value) -> Vec<&str> {
    value
        .as_array()
        .map(|items| items.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default()
}

/// R21's "Permissions": the profile's allow list, `WebSearch`, the seed sites, and no bare
/// `WebFetch` (decision record 0030, "Claude's web fetches").
#[test]
fn the_allow_list_is_exactly_the_permissions_list() {
    let hook = json!({"allowedTools": [
        "mcp__docs",
        "Bash(stetdoc view:*)",
        "Bash(stetdoc inspect:*)",
        "Bash(stetdoc check:*)",
        "Bash(stetdoc lookup:*)",
        "Bash(stetdoc capabilities:*)",
    ]});
    let options = options(&hook, &keys(ON, Login::FirstParty));
    let mut expected = vec![
        "mcp__docs".to_owned(),
        "Bash(stetdoc view:*)".to_owned(),
        "Bash(stetdoc inspect:*)".to_owned(),
        "Bash(stetdoc check:*)".to_owned(),
        "Bash(stetdoc lookup:*)".to_owned(),
        "Bash(stetdoc capabilities:*)".to_owned(),
        "WebSearch".to_owned(),
    ];
    expected.extend(
        WEB_FETCH_SITES
            .iter()
            .map(|site| format!("WebFetch(domain:{site})")),
    );
    assert_eq!(strings(&options["allowedTools"]), expected);
    assert!(!strings(&options["allowedTools"]).contains(&"WebFetch"));
    assert_eq!(strings(&options["disallowedTools"]), NOT_OFFERED);
}

/// A hook's bare `WebFetch`, any form Claude Code reads as one, or a `WebFetch` rule holding `*`,
/// would let every host through unasked: dropped while web search is on. A hook's named host
/// stays. The hook's `mcp__browser` goes too: this session has no browser (`ClaudeBrowser::None`),
/// and any hook rule for the `browser` server is dropped then.
#[test]
fn a_hooks_open_webfetch_rules_are_dropped() {
    let hook = json!({"allowedTools": [
        "WebFetch",
        "WebFetch()",
        "WebFetch(*)",
        " WebFetch",
        "WebFetch ",
        "Read,WebFetch",
        "Read WebFetch",
        "WebFetch(domain:x",
        "WebFetch(domain:FIRM.example)",
        "WebFetch(domain:*)",
        "WebFetch(domain:*.in)",
        "WebFetch(domain:firm.example)",
        "mcp__browser",
    ]});
    for login in [Login::FirstParty, Login::Bedrock, Login::OtherCloud] {
        let options = options(&hook, &keys(ON, login));
        let allowed = strings(&options["allowedTools"]);
        assert!(
            allowed
                .iter()
                .all(|rule| *rule != "WebFetch" && !rule.contains('*')),
            "{allowed:?}"
        );
        assert!(
            allowed
                .iter()
                .all(|rule| rule.starts_with("WebFetch(domain:")
                    || rule.starts_with("WebSearch")
                    || rule.starts_with("mcp__")),
            "{allowed:?}"
        );
        // The hook's named host, then `WebSearch` (not on Bedrock) and the seed sites; the
        // hook's `mcp__browser` is not among them.
        let head = if login == Login::Bedrock {
            [
                "WebFetch(domain:firm.example)",
                "WebFetch(domain:sci.gov.in)",
            ]
        } else {
            ["WebFetch(domain:firm.example)", "WebSearch"]
        };
        assert_eq!(allowed[..2], head);
        assert!(!allowed.contains(&"mcp__browser"), "{allowed:?}");
        assert!(allowed.contains(&"WebFetch(domain:sci.gov.in)"));
    }
}

/// One row per form the reviewer named: each is dropped on its own, whatever else the hook sent.
#[test]
fn each_bare_webfetch_form_is_dropped_alone() {
    for form in [
        "WebFetch()",
        "WebFetch(*)",
        " WebFetch",
        "WebFetch ",
        "Read,WebFetch",
        "Read WebFetch",
        "WebFetch(domain:x",
    ] {
        let hook = json!({"allowedTools": [form, "Bash(git status)"]});
        let options = options(&hook, &keys(ON, Login::FirstParty));
        let allowed = strings(&options["allowedTools"]);
        assert!(!allowed.contains(&form), "{form:?}: {allowed:?}");
        assert!(
            allowed.contains(&"Bash(git status)"),
            "{form:?}: {allowed:?}"
        );
        assert!(
            allowed
                .iter()
                .all(|rule| !rule.contains(',') && rule.trim() == *rule),
            "{form:?}: {allowed:?}"
        );
    }
}

/// Hook `allowedTools` entries must be plain one-rule strings of tool-name characters: an entry
/// that is no string, or holds any other character outside its parentheses, is dropped alone,
/// and a plain rule beside it stays. In `disallowedTools` only a non-string is dropped; a string
/// stays as it is.
#[test]
fn hook_entries_that_are_not_plain_rule_strings_are_dropped_alone() {
    let odd = [
        json!(["WebFetch"]),
        json!(["Read", ["WebFetch"]]),
        json!(7),
        json!(null),
        json!({"tool": "WebFetch"}),
        json!("\u{FEFF}WebFetch"),
        json!("WebFetch\u{FEFF}"),
        json!("\u{A0}WebFetch"),
        json!("Read\u{2028}WebFetch"),
        json!("\tWebFetch"),
        json!("Read\tWebFetch"),
        json!("Bash(a (b) WebFetch)"),
        json!("Read(x)WebFetch"),
    ];
    for entry in odd {
        let hook = json!({
            "allowedTools": [entry.clone(), "Bash(git status)"],
            "disallowedTools": [entry.clone(), "Task"],
        });
        for (search, login) in [(ON, Login::FirstParty), (LOCKED_OFF, Login::OtherCloud)] {
            let options = options(&hook, &keys(search, login));
            let allowed = options["allowedTools"].as_array().unwrap();
            let disallowed = options["disallowedTools"].as_array().unwrap();
            assert!(!allowed.contains(&entry), "{entry}: {allowed:?}");
            assert_eq!(
                disallowed.contains(&entry),
                entry.is_string(),
                "{entry}: {disallowed:?}"
            );
            assert!(allowed.iter().all(Value::is_string), "{entry}: {allowed:?}");
            assert!(
                disallowed.iter().all(Value::is_string),
                "{entry}: {disallowed:?}"
            );
            assert!(
                allowed.contains(&json!("Bash(git status)")),
                "{entry}: {allowed:?}"
            );
            assert!(
                disallowed.contains(&json!("Task")),
                "{entry}: {disallowed:?}"
            );
        }
    }
}

/// A hook deny written as two rules in one string survives whole (the CLI splits it into two
/// denies); a non-string beside it is dropped.
#[test]
fn a_hooks_comma_deny_survives_and_a_non_string_deny_is_dropped() {
    let hook = json!({"disallowedTools": ["Read,Write", ["Bash"], 3, "Task"]});
    for search in [ON, LOCKED_OFF] {
        let options = options(&hook, &keys(search, Login::FirstParty));
        let disallowed = strings(&options["disallowedTools"]);
        assert_eq!(disallowed[..2], ["Read,Write", "Task"]);
        assert!(
            options["disallowedTools"]
                .as_array()
                .unwrap()
                .iter()
                .all(Value::is_string)
        );
    }
}

#[test]
fn web_search_off_disallows_both_tools_whatever_the_hook_sent() {
    let hook = json!({
        "allowedTools": ["mcp__docs", "WebSearch", "WebFetch", "WebFetch(domain:x.in)"],
        "disallowedTools": ["Task"],
    });
    let options = options(&hook, &keys(LOCKED_OFF, Login::FirstParty));
    let mut denied = vec!["Task", "WebSearch", "WebFetch"];
    denied.extend(NOT_OFFERED);
    assert_eq!(strings(&options["disallowedTools"]), denied);
    assert_eq!(strings(&options["allowedTools"]), ["mcp__docs"]);
}

#[test]
fn a_bedrock_login_keeps_webfetch_and_skips_the_preflight() {
    let options = options(&json!({}), &keys(ON, Login::Bedrock));
    let allowed = strings(&options["allowedTools"]);
    assert!(!allowed.contains(&"WebSearch"));
    assert!(!allowed.contains(&"WebFetch") && allowed.contains(&"WebFetch(domain:sci.gov.in)"));
    assert_eq!(options["settings"]["skipWebFetchPreflight"], json!(true));
    assert_eq!(strings(&options["disallowedTools"]), NOT_OFFERED);
    let other = self::options(&json!({}), &keys(ON, Login::OtherCloud));
    assert_eq!(other["settings"]["skipWebFetchPreflight"], json!(true));
    assert!(strings(&other["allowedTools"]).contains(&"WebSearch"));
    let first = self::options(&json!({}), &keys(ON, Login::FirstParty));
    assert_eq!(first["settings"].get("skipWebFetchPreflight"), None);
}

/// R22 `skill_shell_off` and `writable_folders`, at the merge.
#[test]
fn skill_shell_is_off_and_the_folders_come_after_the_hooks() {
    let hook = json!({
        "additionalDirectories": ["/firm/precedents"],
        "settings": {"disableSkillShellExecution": false, "keepMe": 1},
    });
    let options = options(&hook, &keys(ON, Login::Bedrock));
    assert_eq!(
        strings(&options["additionalDirectories"]),
        [
            "/firm/precedents",
            "/data/run/t-1/work",
            "/data/agent-state/m/notes"
        ]
    );
    let mut expected =
        json!({"disableSkillShellExecution": true, "keepMe": 1, "skipWebFetchPreflight": true});
    if cfg!(windows) {
        // The whole Bash tool, Windows only (`agent/one_shell.rs`).
        expected["permissions"] = json!({"deny": ["Bash"]});
    }
    assert_eq!(options["settings"], expected);
}

/// The guard's entry, `disableAllHooks: false` and the forced MCP keys survive the profile's keys.
#[test]
fn the_guard_and_the_forced_keys_survive_the_profile_keys() {
    let hook = json!({"claudeCode": {"options": {
        "settings": {"disableSkillShellExecution": true},
        "strictMcpConfig": false,
        "mcpServers": {"x": {}},
    }}});
    let guard = GuardHook {
        program: Path::new("/app/clauseo"),
        matter: Path::new("/matters/a"),
        ask_all: false,
    };
    let keys = keys(OFF, Login::Bedrock);
    let meta = Value::Object(session_meta(
        hook.as_object().cloned(),
        McpControl::Clauseo,
        Some(guard),
        Some(&keys),
    ));
    let options = &meta["claudeCode"]["options"];
    assert_eq!(options["strictMcpConfig"], json!(true));
    assert_eq!(options["settingSources"], json!(["user"]));
    assert_eq!(
        options["env"]["ENABLE_CLAUDEAI_MCP_SERVERS"],
        json!("false")
    );
    assert_eq!(options.get("mcpServers"), None);
    let settings = &options["settings"];
    assert_eq!(settings["disableAllHooks"], json!(false));
    assert_eq!(settings["disableSkillShellExecution"], json!(true));
    assert_eq!(settings["skipWebFetchPreflight"], json!(true));
    let entry = &settings["hooks"]["PreToolUse"][0];
    assert_eq!(entry["hooks"][0]["args"][1], json!("--matter"));
    assert_eq!(entry["hooks"][0]["args"][2], json!("/matters/a"));
}

/// No kind, no Claude keys: only the switches every agent gets.
#[test]
fn an_agent_with_no_kind_gets_no_claude_keys() {
    let meta = Value::Object(session_meta(None, McpControl::Clauseo, None, None));
    let options = &meta["claudeCode"]["options"];
    for key in [
        "allowedTools",
        "disallowedTools",
        "additionalDirectories",
        "settings",
    ] {
        assert_eq!(options.get(key), None, "{key}");
    }
    assert_eq!(web_search_state(None, ON, Login::FirstParty), None);
}

#[test]
fn the_instructions_are_filled_and_escaped_for_json() {
    let mut meta = json!({"systemPrompt": {"append": "Work in `{work_folder}`; brief at {matter_notes}/matter-brief.md."}})
        .as_object()
        .cloned()
        .unwrap();
    let odd = Folders {
        work: "/data/run/a \"b\"\n\\c/work",
        ..folders()
    };
    fill_meta(&mut meta, odd).unwrap();
    let text = Value::Object(meta).to_string();
    let back: Value = serde_json::from_str(&text).unwrap();
    assert_eq!(
        back["systemPrompt"]["append"],
        json!(
            "Work in `/data/run/a \"b\"\n\\c/work`; brief at /data/agent-state/m/notes/matter-brief.md."
        )
    );
    assert!(!text.contains("{work_folder}") && !text.contains("{matter_notes}"));
}

/// Each subagent's prompt gets the session's folders, as the instructions do.
#[test]
fn each_subagent_prompt_is_filled_like_the_instructions() {
    let mut meta = json!({
        "claudeCode": {"options": {"agents": {
            "paper-reader": {"description": "d", "prompt": "Read {work_folder}/text/x.txt."},
            "researcher": {"description": "d", "prompt": "Save nothing in {work_folder}."},
        }}},
        "systemPrompt": {"append": "Work in {work_folder}."},
    })
    .as_object()
    .cloned()
    .unwrap();
    fill_meta(&mut meta, folders()).unwrap();
    let work = folders().work;
    let agents = &meta["claudeCode"]["options"]["agents"];
    assert_eq!(
        agents["paper-reader"]["prompt"],
        json!(format!("Read {work}/text/x.txt."))
    );
    assert_eq!(
        agents["researcher"]["prompt"],
        json!(format!("Save nothing in {work}."))
    );
    assert!(!Value::Object(meta).to_string().contains("{work_folder}"));
}

#[test]
fn the_login_follows_the_merged_launch_env() {
    let none = BTreeMap::<OsString, OsString>::new();
    let settings = BTreeMap::from([("claude_code_use_vertex".to_owned(), "1".to_owned())]);
    assert_eq!(Login::of(&none, &settings, |_| None), Login::OtherCloud);
    let hook = BTreeMap::from([(
        OsString::from("CLAUDE_CODE_USE_VERTEX"),
        OsString::from("0"),
    )]);
    assert_eq!(Login::of(&hook, &settings, |_| None), Login::FirstParty);
    assert_eq!(
        Login::of(&none, &BTreeMap::new(), |name| (name
            == "CLAUDE_CODE_USE_BEDROCK")
            .then(|| OsString::from("true"))),
        Login::Bedrock
    );
    assert_eq!(
        Login::of(&none, &BTreeMap::new(), |name| (name
            == "CLAUDE_CODE_USE_FOUNDRY")
            .then(OsString::new)),
        Login::FirstParty
    );
}

#[test]
fn the_web_search_state_per_kind_and_login() {
    let state = |kind, switch, login| reason(web_search_state(Some(kind), switch, login));
    assert_eq!(state(AgentKind::Claude, ON, Login::FirstParty), None);
    assert_eq!(
        state(AgentKind::Claude, OFF, Login::FirstParty),
        Some(ToolsUnavailableReason::Off)
    );
    assert_eq!(
        state(AgentKind::Codex, LOCKED_OFF, Login::FirstParty),
        Some(ToolsUnavailableReason::LockedOff)
    );
    assert_eq!(
        state(AgentKind::Claude, ON, Login::Bedrock),
        Some(ToolsUnavailableReason::NoSearchOnThisLogin)
    );
    assert_eq!(state(AgentKind::Codex, ON, Login::Bedrock), None);
}

/// A Claude session's shell starts each call in the matter's folder: the variable is `1` in the
/// env claude-agent-acp spawns Claude Code with and in the flag settings' `env`, over a hook's
/// own value; the hook's other settings stay.
#[test]
fn claudes_shell_is_kept_in_the_matters_folder() {
    let keys = keys(OFF, Login::FirstParty);
    for hook in [
        json!({}),
        json!({"claudeCode": {"options": {
            "env": {"CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR": "0"},
            "settings": {"env": {"CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR": "0", "KEEP": "x"}},
        }}}),
        json!({"claudeCode": {"options": {"settings": "path.json"}}}),
    ] {
        let given = hook.as_object().cloned();
        let meta = Value::Object(session_meta(given, McpControl::Clauseo, None, Some(&keys)));
        let options = &meta["claudeCode"]["options"];
        assert_eq!(options["env"][CLAUDE_SHELL_FOLDER_VAR], "1", "{hook}");
        let settings_env = &options["settings"]["env"];
        assert_eq!(settings_env[CLAUDE_SHELL_FOLDER_VAR], "1", "{hook}");
        if hook.to_string().contains("KEEP") {
            assert_eq!(settings_env["KEEP"], "x");
        }
    }
}

/// Codex's shell line says whether the shell has the internet: with web search on, `codex_keys`
/// keeps the online line in `developer_instructions`; with the switch off, it swaps in the
/// offline one.
#[test]
fn codex_shell_line_follows_web_search() {
    use clauseo_profile::instructions::{
        CODEX_SHELL_OFFLINE, CODEX_SHELL_ONLINE, CODEX_SHELL_ONLINE_WINDOWS, codex_shell_net,
    };
    let online = codex_shell_net(true);
    let want = if cfg!(windows) {
        CODEX_SHELL_ONLINE_WINDOWS
    } else {
        CODEX_SHELL_ONLINE
    };
    assert_eq!(online, want.trim());
    let hook = json!({"developer_instructions": format!("Rules.\n\n{online}")});
    let instructions = |switch| {
        let map = hook.as_object().cloned().unwrap();
        let keys = super::profile::codex_keys(map, switch, folders()).unwrap();
        keys["developer_instructions"].as_str().unwrap().to_owned()
    };
    assert_eq!(instructions(ON), format!("Rules.\n\n{online}"));
    let off = instructions(OFF);
    assert_eq!(off, format!("Rules.\n\n{}", CODEX_SHELL_OFFLINE.trim()));
    assert!(!off.contains(online) && off.contains("require_escalated"));
}
