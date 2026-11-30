//! The `views` entry of one session: `clauseo-mcp connector views`, which relays the agent's MCP
//! lines to the session's view relay in the host (`views/relay.rs`), which answers `show_view`.
//!
//! The hook offers the entry with two tokens of its own
//! (`clauseo_profile::placeholders::VIEWS_RELAY_PORT` and `VIEWS_TOKEN_FILE`). The host fills
//! them here, once per session, from the relay its launch prep opened, or drops the entry: no
//! relay (`tools.views` off, or it did not open), or the firm's `managed-mcp.json`, under which
//! no Clauseo server goes. It goes last, after `case-law`, and on Windows carries the variables
//! Winsock needs, as `case-law`'s does (`case_law::windows_env`). Its args and env name the
//! token file, never the token. Claude pre-allows its one tool ([`CLAUDE_RULE`]); the host
//! answers Codex's approval of it (`mcp_trust::never_asks`).

use std::path::Path;

use clauseo_acp::McpServer;
use clauseo_profile::placeholders::{self, IN_SERVERS, VIEWS_RELAY_PORT, VIEWS_TOKEN_FILE};
use clauseo_profile::servers::{SHOW_VIEW, VIEWS};

use super::McpControl;

/// Claude's pre-allow rule for `show_view`: `mcp__views__show_view`.
pub(crate) const CLAUDE_RULE: &str = "mcp__views__show_view";

/// Whether `rule` is one of Claude's rules for the `views` server (`mcp__views`, or one of its
/// tools): a hook's is dropped, so only [`CLAUDE_RULE`] goes, and only with the entry.
pub(crate) fn is_views_rule(rule: &str) -> bool {
    rule.strip_prefix("mcp__views")
        .is_some_and(|rest| rest.is_empty() || rest.starts_with("__"))
}

/// Whether `tool` of `server` is `show_view` of `views`, by exact name: it runs unasked.
pub(crate) fn never_asks(server: &str, tool: Option<&str>) -> bool {
    server == VIEWS && tool == Some(SHOW_VIEW)
}

/// What the `views` entry of one session needs.
#[derive(Debug, Clone, Copy)]
pub(crate) struct ViewsInputs<'a> {
    /// The view relay's port and token file, when it opened.
    pub(crate) relay: Option<(u16, &'a Path)>,
    /// Who controls MCP on this machine, now.
    pub(crate) control: McpControl,
    /// On Windows, the variables the entry's env gets from the host; none elsewhere.
    pub(crate) windows_env: &'a [(String, String)],
}

/// The hook's servers without any `views` entry, and the entry filled (none when the session
/// does not get it).
pub(crate) fn hook_servers(
    hook: Vec<McpServer>,
    inputs: &ViewsInputs<'_>,
) -> (Vec<McpServer>, Option<McpServer>) {
    let (offered, rest): (Vec<McpServer>, Vec<McpServer>) =
        hook.into_iter().partition(|server| server.name() == VIEWS);
    let entry = offered
        .into_iter()
        .next()
        .filter(|_| inputs.control == McpControl::Clauseo)
        .zip(inputs.relay)
        .and_then(|(entry, (port, token_file))| fill(entry, port, token_file, inputs.windows_env));
    (rest, entry)
}

/// The entry with its tokens filled and each of `windows_env` it does not name added; none
/// when a value cannot go (a token file path that is not UTF-8, a token the host cannot fill).
fn fill(
    server: McpServer,
    port: u16,
    token_file: &Path,
    windows_env: &[(String, String)],
) -> Option<McpServer> {
    let Some(token_file) = dunce::simplified(token_file).to_str() else {
        tracing::warn!("the view relay's token file path is not UTF-8: views are left out");
        return None;
    };
    let port = port.to_string();
    let values = [
        (VIEWS_RELAY_PORT, port.as_str()),
        (VIEWS_TOKEN_FILE, token_file),
    ];
    let fill = |text: &str| placeholders::fill(text, &IN_SERVERS, &values);
    let McpServer::Stdio {
        name,
        command,
        args,
        env,
    } = server
    else {
        tracing::error!("the views entry is not a stdio server: views are left out");
        return None;
    };
    let filled = (|| -> Result<McpServer, placeholders::Unfilled> {
        let mut env: Vec<(String, String)> = env
            .iter()
            .map(|(key, value)| Ok((key.clone(), fill(value)?)))
            .collect::<Result<_, _>>()?;
        for (key, value) in windows_env {
            if !env.iter().any(|(own, _)| own.eq_ignore_ascii_case(key)) {
                env.push((key.clone(), value.clone()));
            }
        }
        Ok(McpServer::Stdio {
            name,
            command,
            args: args.iter().map(|arg| fill(arg)).collect::<Result<_, _>>()?,
            env,
        })
    })();
    match filled {
        Ok(entry) => Some(entry),
        Err(unfilled) => {
            tracing::error!(%unfilled, "the views entry has a token the host cannot fill");
            None
        }
    }
}

#[cfg(test)]
mod tests;
