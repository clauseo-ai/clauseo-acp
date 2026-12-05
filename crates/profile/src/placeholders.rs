//! The placeholders the profile leaves for the host to fill per session, and the one way to
//! fill them.
//!
//! The hook sees only the agent's id, so anything that differs per session goes out as a token. The
//! host fills [`IN_INSTRUCTIONS`] in `_meta.systemPrompt.append` and in Codex's
//! `developer_instructions`, and [`IN_SERVERS`] in every argument and variable of the `browser`,
//! `case-law` and `views` entries, both with [`fill`]. `{author}` is not here: the profile fills it
//! itself (`instructions::Instructions::compose`), since it knows the author when it is built.
//!
//! This module is the one home of the token strings and of the fill: the host depends on
//! `clauseo-profile` and calls [`fill`] with these constants, with no copy of its own
//! (decision record 0030).
//!
//! The host fills decoded strings (one argument, one variable's value, the instructions' text)
//! and only then encodes them for their destination (`serde_json` for `_meta` and
//! `CODEX_CONFIG`; MCP arguments go as a list, with no shell). It never fills inside text that
//! is already encoded.

/// The session's work folder: `<data>/run/<session id>/work` until stage C's per-agent state
/// folders exist. Instructions only.
pub const WORK_FOLDER: &str = "{work_folder}";
/// The matter's notes folder, `<data>/agent-state/<matter id>/notes` (R22). Instructions only.
pub const MATTER_NOTES: &str = "{matter_notes}";
/// The matter's version history, `<data>/matters/<matter id>/history.git`, which the agents read
/// with `git`. Instructions only.
pub const MATTER_HISTORY: &str = "{matter_history}";
/// The session's browser state folder, `<data>/run/<session id>/browser`, as the browser
/// guard's `--cwd`. The host joins it with the platform's own separators and fills it with a
/// `dunce`-simplified path (no `\\?\` prefix on Windows), as one whole argument.
pub const BROWSER_DIR: &str = "{browser_dir}";
/// The matter's downloads folder, `<matter folder>/downloads` (the session's folder, as the
/// agent's `cwd`), as the browser guard's `--downloads`: where a file the browser saves is
/// delivered. Filled like [`BROWSER_DIR`]; the guard makes the folder.
pub const MATTER_DOWNLOADS: &str = "{matter_downloads}";
/// Clauseo's own downloads folder for the matter, `<data>/agent-state/<matter id>/downloads`, as
/// the browser guard's `--fallback-downloads`: where the guard saves a file, marked as downloaded
/// from the internet, when the matter's drive cannot keep that mark. Filled like
/// [`BROWSER_DIR`]; the guard makes the folder when it first needs it.
pub const MATTER_FALLBACK_DOWNLOADS: &str = "{matter_fallback_downloads}";
/// The egress proxy's port for the session. Unfillable (no proxy): the host drops `browser`
/// and shows `NoProxy`.
pub const PROXY_PORT: &str = "{proxy_port}";
/// The file holding the password of the session's egress proxy's browser listener,
/// `<data>/run/<session id>/proxy-secret`, as the browser guard's `CLAUSEO_PROXY_SECRET_FILE`
/// (ADR 0053): a path, never the password, which would otherwise sit in the agent's
/// `session/new` and, for Claude, on a command line. The guard reads the file once at its start,
/// deletes it, answers Chrome's proxy challenge with the password over CDP and passes it to no
/// child. Filled only with [`PROXY_PORT`], with a `dunce`-simplified path; unfillable (no
/// proxy, or the file was not written): the host drops `browser` and shows `NoProxy`.
pub const PROXY_SECRET_FILE: &str = "{proxy_secret_file}";
/// agent-browser's session name: the session's id on macOS and Linux; on Windows a name the
/// host draws so that agent-browser's daemon port, a hash of the name, is one it claimed.
pub const SESSION_ID: &str = "{session_id}";
/// The Chrome the host picked for this session. Unfillable (none installed): the host drops
/// `browser` and shows `BrowserNotInstalled`.
pub const BROWSER_EXECUTABLE: &str = "{browser_executable}";

/// macOS and Linux only: the session's browser socket folder, `/tmp/clauseo-ab-<16 random>`,
/// which the host makes for the session (mode 0700) and removes once the agent's process tree
/// was killed, as `AGENT_BROWSER_SOCKET_DIR`. Unfillable (the folder could not be made): the
/// host drops `browser` and shows `BrowserNotInstalled`.
pub const SOCKET_DIR: &str = "{socket_dir}";
/// The loopback port the host claimed for the session's Chrome debugging endpoint, as the
/// guard's `--cdp-port`. Unfillable (no port claimed): the host drops `browser`.
pub const CDP_PORT: &str = "{cdp_port}";
/// Windows only: the loopback port the host claimed for agent-browser's daemon, as the guard's
/// `--daemon-port`. Unfillable (no port claimed): the host drops `browser`.
pub const DAEMON_PORT: &str = "{daemon_port}";

/// The connectors paragraph (R24, decision D6): right after the tools part, with no separator.
/// The host fills it with [`crate::instructions::connectors_part`]: a blank line and the
/// paragraph in a session that got the `case-law` entry; in any other, a blank line and the
/// sentence that says the session has no case-law database. Instructions only.
pub const CONNECTORS: &str = "{connectors}";

/// The browser part, inside the tools part's sentence on reading web pages, with no separator.
/// The host fills it with [`crate::instructions::browser_part_for`]: a space and the
/// `agent-browser` rules in a session whose launch put the command on its `PATH` (none for
/// launch), or the line naming the `browser` MCP entry's tools, Codex's or Claude's, in a
/// session that got the entry; in any
/// other, a space and the sentence that says the session has no browser (and why, when none is
/// installed).
/// Instructions only.
pub const BROWSER: &str = "{browser}";

/// The port of the session's case-law relay, as `CLAUSEO_RELAY=127.0.0.1:{relay_port}` (R24).
/// Unfillable (no relay): the host drops `case-law`.
pub const RELAY_PORT: &str = "{relay_port}";
/// The session's relay token file, `<data>/run/<session id>/relay-token`, as
/// `CLAUSEO_RELAY_TOKEN_FILE` (R24): a path, never the token. The host fills it with a
/// `dunce`-simplified path. Unfillable (no relay): the host drops `case-law`.
pub const RELAY_TOKEN_FILE: &str = "{relay_token_file}";

/// The interactive views part, right after `{connectors}`, with no separator. The host fills it
/// with [`crate::instructions::views_part`]: a blank line and the part naming `show_view` in a
/// session with `tools.views` on, its own `{work_folder}` filled first; nothing at all with it
/// off, so the instructions are then exactly as they were before views. Instructions only.
pub const VIEWS: &str = "{views}";

/// The guide the views part tells the agent to read first, `<data>/run/<session id>/guides/
/// interactive-views.md` ([`crate::instructions::VIEWS_GUIDE_PATH`]), filled by the host into
/// the views part alone, with a `dunce`-simplified path, before `{views}` is. Never in
/// [`IN_INSTRUCTIONS`]: no other text holds it.
pub const VIEWS_GUIDE: &str = "{views_guide}";

/// The port of the session's view relay, as `CLAUSEO_RELAY=127.0.0.1:{views_relay_port}` in the
/// `views` entry. Unfillable (no view relay): the host drops `views`.
pub const VIEWS_RELAY_PORT: &str = "{views_relay_port}";
/// The session's view relay token file, `<data>/run/<session id>/views-token`, as the `views`
/// entry's `CLAUSEO_RELAY_TOKEN_FILE`: a path, never the token. The host fills it with a
/// `dunce`-simplified path. Unfillable (no view relay): the host drops `views`.
pub const VIEWS_TOKEN_FILE: &str = "{views_token_file}";

/// The port of the session's browser panel relay (decision record 0065), as
/// `CLAUSEO_PANEL=127.0.0.1:{panel_port}` in the `browser` entry. With no panel relay the host
/// drops the two panel variables and keeps the entry.
pub const PANEL_PORT: &str = "{panel_port}";
/// The session's panel relay token file, `<data>/run/<session id>/panel-token`, as the `browser`
/// entry's `CLAUSEO_PANEL_TOKEN_FILE`: a path, never the token, `dunce`-simplified.
pub const PANEL_TOKEN_FILE: &str = "{panel_token_file}";

/// The tokens the host fills in the instructions. An unfillable one is a host bug: the host
/// fails the launch with `agent.launch_failed`, naming the token ([`Unfilled`]'s message).
pub const IN_INSTRUCTIONS: [&str; 6] = [
    WORK_FOLDER,
    MATTER_NOTES,
    MATTER_HISTORY,
    CONNECTORS,
    BROWSER,
    VIEWS,
];
/// The tokens the host fills in the `browser`, `case-law` and `views` entries. The browser entry
/// holds [`SOCKET_DIR`] on macOS and Linux only and [`DAEMON_PORT`] on Windows only; the host
/// fills whichever it finds. Only `case-law` holds [`RELAY_PORT`] and [`RELAY_TOKEN_FILE`], and
/// only `views` [`VIEWS_RELAY_PORT`] and [`VIEWS_TOKEN_FILE`]; only `browser` [`PANEL_PORT`] and
/// [`PANEL_TOKEN_FILE`].
pub const IN_SERVERS: [&str; 16] = [
    BROWSER_DIR,
    MATTER_DOWNLOADS,
    MATTER_FALLBACK_DOWNLOADS,
    PROXY_PORT,
    PROXY_SECRET_FILE,
    SESSION_ID,
    BROWSER_EXECUTABLE,
    SOCKET_DIR,
    CDP_PORT,
    DAEMON_PORT,
    RELAY_PORT,
    RELAY_TOKEN_FILE,
    VIEWS_RELAY_PORT,
    VIEWS_TOKEN_FILE,
    PANEL_PORT,
    PANEL_TOKEN_FILE,
];

/// A token in `tokens` that [`fill`] had no value for.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error("no value for the placeholder {0}")]
pub struct Unfilled(pub &'static str);

/// `text` with each of `tokens` replaced by its value in `values`, in one pass from left to
/// right: a value put in is never scanned again, so a folder path that itself holds
/// `{proxy_port}` stays as it is. Text that is no token of `tokens` stays too. A token that
/// `text` holds and `values` has no entry for is an error.
pub fn fill(
    text: &str,
    tokens: &[&'static str],
    values: &[(&str, &str)],
) -> Result<String, Unfilled> {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find('{') {
        let (before, from) = rest.split_at(at);
        out.push_str(before);
        if let Some(token) = tokens.iter().find(|token| from.starts_with(**token)) {
            let value = values
                .iter()
                .find(|(name, _)| name == token)
                .map(|(_, value)| *value)
                .ok_or(Unfilled(token))?;
            out.push_str(value);
            rest = from.get(token.len()..).unwrap_or_default();
        } else {
            out.push('{');
            rest = from.get(1..).unwrap_or_default();
        }
    }
    out.push_str(rest);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_filled_value_is_never_scanned_again() {
        let filled = fill(
            "--cwd {browser_dir} on {proxy_port}",
            &IN_SERVERS,
            &[(BROWSER_DIR, "/tmp/{proxy_port}"), (PROXY_PORT, "8123")],
        );
        assert_eq!(filled.as_deref(), Ok("--cwd /tmp/{proxy_port} on 8123"));
    }

    #[test]
    fn a_token_with_no_value_is_an_error_and_other_braces_stay() {
        assert_eq!(
            fill("http://127.0.0.1:{proxy_port}", &IN_SERVERS, &[]),
            Err(Unfilled(PROXY_PORT))
        );
        assert_eq!(
            fill("{x} {work_folder", &IN_INSTRUCTIONS, &[]).as_deref(),
            Ok("{x} {work_folder")
        );
        assert_eq!(
            fill(
                "{work_folder}{matter_notes}{connectors}",
                &IN_INSTRUCTIONS,
                &[(WORK_FOLDER, "w"), (MATTER_NOTES, "m"), (CONNECTORS, "")]
            )
            .as_deref(),
            Ok("wm")
        );
    }

    #[test]
    fn the_port_and_socket_tokens_fill_in_one_pass() {
        let values = [
            (SOCKET_DIR, "/tmp/clauseo-ab-0123456789abcdef"),
            (CDP_PORT, "{daemon_port}"),
            (DAEMON_PORT, "61102"),
        ];
        assert_eq!(
            fill(
                "{socket_dir} {cdp_port} {daemon_port}",
                &IN_SERVERS,
                &values
            )
            .as_deref(),
            Ok("/tmp/clauseo-ab-0123456789abcdef {daemon_port} 61102")
        );
        for token in [SOCKET_DIR, CDP_PORT, DAEMON_PORT] {
            assert_eq!(fill(token, &IN_SERVERS, &[]), Err(Unfilled(token)));
        }
    }

    /// The guard no longer takes a stream port (agent-browser's stream server is off), so
    /// `{stream_port}` is no token: text that holds it stays as it is.
    #[test]
    fn stream_port_is_no_longer_a_token() {
        assert!(!IN_SERVERS.contains(&"{stream_port}"));
        assert_eq!(
            fill("{stream_port}", &IN_SERVERS, &[]).as_deref(),
            Ok("{stream_port}")
        );
    }

    #[test]
    fn a_server_token_in_the_instructions_is_left_alone() {
        assert_eq!(
            fill(
                "{browser_dir} {work_folder}",
                &IN_INSTRUCTIONS,
                &[(WORK_FOLDER, "w"), (MATTER_NOTES, "m")]
            )
            .as_deref(),
            Ok("{browser_dir} w")
        );
    }
}
