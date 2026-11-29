//! A remote server that asks for a browser sign-in in one session (`lawyer.rs`,
//! `lawyer/bearer.rs`): it goes with `Authorization: Bearer <token>`, which the stderr
//! redactor hides; without a token it is left out and not marked missing; the lawyer's own
//! `Authorization` header wins, and only the servers that take a token are asked for one.

use clauseo_acp::McpServer;
use clauseo_settings::{Effective, Locations, SystemFiles};
use serde_json::json;

use super::McpControl;
use super::lawyer::{self, HostEnv, Lawyer, McpSecrets};

const TOKEN: &str = "fake_at_0123456789abcdef";

fn effective(test: &str, servers: &serde_json::Value) -> Effective {
    let root = std::env::temp_dir().join(format!("clauseo-sign-in-{test}-{}", std::process::id()));
    crate::write::create_dir_all(&root).unwrap();
    let text = json!({"mcp": {"servers": servers}}).to_string();
    crate::write::write_file(&root.join("settings.json"), text.as_bytes()).unwrap();
    let effective = Effective::load(&Locations::under_root(&root), &SystemFiles, &[]);
    crate::write::remove_dir_all(&root).unwrap();
    assert_eq!(effective.warnings(), []);
    effective
}

const CLAUSEO: Lawyer = Lawyer {
    control: McpControl::Clauseo,
    safe_workspace: false,
};

const NO_HOST: HostEnv<'static> = HostEnv {
    path: None,
    windows_env: &[],
};

fn servers() -> serde_json::Value {
    json!({
        "docs": {"url": "https://mcp.example.com/mcp", "sign_in": true, "enabled": true},
        "own": {"url": "https://own.example.com/mcp", "sign_in": true, "enabled": true,
            "headers": {"authorization": "Bearer the-lawyers-own"}},
        "plain": {"url": "https://plain.example.com/mcp", "enabled": true},
    })
}

#[test]
fn only_a_server_that_asks_and_sets_no_authorization_is_asked_for_a_token() {
    let effective = effective("wanted", &servers());
    assert_eq!(
        lawyer::wanted(&effective, false).bearers,
        [("docs".to_owned(), "https://mcp.example.com/mcp".to_owned())]
    );
    assert_eq!(lawyer::wanted(&effective, true).bearers, []);
}

#[test]
fn a_signed_in_server_goes_with_its_bearer_which_is_redacted() {
    let effective = effective("sent", &servers());
    let secrets = McpSecrets::of(&[], &[]).with_bearer("docs", Some(TOKEN));
    let (sent, left_out) = lawyer::servers(&effective, CLAUSEO, &secrets, NO_HOST);
    assert_eq!(left_out, []);
    let headers = |name: &str| {
        sent.iter().find_map(|server| match server {
            McpServer::Http {
                name: own, headers, ..
            } if own == name => Some(headers.clone()),
            McpServer::Http { .. } | McpServer::Stdio { .. } => None,
        })
    };
    assert_eq!(
        headers("docs"),
        Some(vec![(
            "Authorization".to_owned(),
            format!("Bearer {TOKEN}")
        )])
    );
    assert_eq!(
        headers("own"),
        Some(vec![(
            "authorization".to_owned(),
            "Bearer the-lawyers-own".to_owned()
        )])
    );
    assert_eq!(headers("plain"), Some(Vec::new()));
    let hidden = lawyer::redacted(&sent);
    assert!(hidden.iter().any(|text| text == TOKEN), "{hidden:?}");
    assert!(hidden.iter().any(|text| text == &format!("Bearer {TOKEN}")));
}

#[test]
fn a_server_without_a_token_is_left_out_and_not_marked_missing() {
    let effective = effective("needed", &servers());
    for secrets in [
        McpSecrets::of(&[], &[]).with_bearer("docs", None),
        McpSecrets::of(&[], &[]),
    ] {
        let (sent, left_out) = lawyer::servers(&effective, CLAUSEO, &secrets, NO_HOST);
        let names: Vec<&str> = sent.iter().map(McpServer::name).collect();
        assert_eq!(names, ["own", "plain"]);
        assert_eq!(left_out, []);
    }
    let needed = McpSecrets::of(&[], &[]).with_bearer("docs", None);
    let sign_ins: Vec<(&String, bool)> = needed.sign_ins().collect();
    assert_eq!(sign_ins, [(&"docs".to_owned(), false)]);
}
