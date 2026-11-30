//! The `views` entry: filled from the relay, dropped without one or under the firm's control,
//! and Claude's rule for it.

use std::path::Path;

use clauseo_acp::McpServer;

use super::{CLAUDE_RULE, ViewsInputs, hook_servers, is_views_rule, never_asks};
use crate::agent::loads::McpControl;

fn entry() -> McpServer {
    McpServer::Stdio {
        name: "views".to_owned(),
        command: "/app/clauseo-mcp".into(),
        args: vec!["connector".to_owned(), "views".to_owned()],
        env: vec![
            (
                "CLAUSEO_RELAY".to_owned(),
                "127.0.0.1:{views_relay_port}".to_owned(),
            ),
            (
                "CLAUSEO_RELAY_TOKEN_FILE".to_owned(),
                "{views_token_file}".to_owned(),
            ),
        ],
    }
}

fn other() -> McpServer {
    McpServer::Stdio {
        name: "case-law".to_owned(),
        command: "/app/clauseo-mcp".into(),
        args: Vec::new(),
        env: Vec::new(),
    }
}

#[test]
fn the_entry_is_filled_from_the_relay_and_goes_apart_from_the_rest() {
    let token = Path::new("/data/run/t-1/views-token");
    let windows = [("SystemRoot".to_owned(), "C:\\Windows".to_owned())];
    let inputs = ViewsInputs {
        relay: Some((61_234, token)),
        control: McpControl::Clauseo,
        windows_env: &windows,
    };
    let (rest, filled) = hook_servers(vec![other(), entry()], &inputs);
    assert_eq!(rest, [other()]);
    let Some(McpServer::Stdio { args, env, .. }) = filled else {
        panic!("no entry");
    };
    assert_eq!(args, ["connector", "views"]);
    assert_eq!(
        env,
        [
            ("CLAUSEO_RELAY".to_owned(), "127.0.0.1:61234".to_owned()),
            (
                "CLAUSEO_RELAY_TOKEN_FILE".to_owned(),
                "/data/run/t-1/views-token".to_owned()
            ),
            ("SystemRoot".to_owned(), "C:\\Windows".to_owned()),
        ]
    );
}

#[test]
fn no_relay_or_the_firms_control_drops_the_entry() {
    let token = Path::new("/data/run/t-1/views-token");
    for (relay, control) in [
        (None, McpControl::Clauseo),
        (Some((1, token)), McpControl::Managed),
    ] {
        let inputs = ViewsInputs {
            relay,
            control,
            windows_env: &[],
        };
        let (rest, filled) = hook_servers(vec![entry(), other()], &inputs);
        assert_eq!(rest, [other()]);
        assert_eq!(filled, None);
    }
}

#[test]
fn only_show_view_of_views_runs_unasked_and_claude_gets_its_one_rule() {
    assert!(never_asks("views", Some("show_view")));
    assert!(!never_asks("views", Some("other")));
    assert!(!never_asks("views", None));
    assert!(!never_asks("Views", Some("show_view")));
    assert_eq!(CLAUDE_RULE, "mcp__views__show_view");
    for rule in ["mcp__views", "mcp__views__show_view", "mcp__views__x"] {
        assert!(is_views_rule(rule), "{rule}");
    }
    for rule in ["mcp__viewsy", "mcp__case-law", "mcp__view"] {
        assert!(!is_views_rule(rule), "{rule}");
    }
}
