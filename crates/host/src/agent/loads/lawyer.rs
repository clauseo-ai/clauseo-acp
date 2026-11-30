//! The lawyer's own MCP servers in one session (Settings › Tools): which go, with what
//! environment, and the keychain values they need, read on the launch-prep thread.
//!
//! - Only under [`McpControl::Clauseo`], and never in the Safe workspace (the orchestrator's
//!   call, 2026-11-11: a lawyer's server is a child of the agent, and the fence is not shown to
//!   cover it). The built-ins (`browser`, `case-law`) are not decided here.
//! - The enabled servers go in name order: a local one as a stdio server, a remote one as ACP's
//!   http server (`McpServer::Http`) with its headers. `clauseo-acp` sends a remote one only to
//!   an agent whose `initialize` said `mcpCapabilities.http` (claude-agent-acp and codex-acp
//!   both advertise it) and leaves it out, logged by name, for any other.
//! - A server's `command` is what the lawyer typed, a bare name (`npx`) or an absolute path; the
//!   launch-prep thread resolves it ([`Resolve`], the same search a save makes) and the session
//!   gets the resolved path. A command not found leaves its server out, with its name logged.
//!   A program tool's reference (`clauseo-tool:<tool>`, decision record 0063's amendment) is
//!   resolved through the wired `ProgramTools::launch` instead, from the install's receipt: the
//!   session gets its program, and its leading arguments before the server's (Node's script);
//!   a tool not installed for this build is left out the same way.
//! - A variable or header whose value is `{"keychain": true}` takes the keychain item
//!   `clauseo_settings::keychain_account(server, Env | Header, name)`. [`wanted`] lists those
//!   accounts on the actor, [`read`] reads them on the launch-prep thread (each read is a
//!   blocking keychain call), and the values ride the run's folders ([`McpSecrets`]) to the
//!   session calls. A server with a value missing or unreadable (not UTF-8, holding NUL, or a
//!   keychain error) is left out of the session, with a log line naming the server and the
//!   variable or header, never a value.
//!   A plain value (a firm's policy, a hand-edited file) goes as it is. A header value that an
//!   HTTP header cannot hold ([`header_value_ok`]: a control character other than tab, which
//!   would split the request, or a non-ASCII byte) leaves its server out the same way.
//! - A remote server whose entry says `sign_in` (a browser sign-in, OAuth) takes
//!   `Authorization: Bearer <token>`: the launch-prep thread asks
//!   `clauseo_connectors::ToolSignIn::bearer`, which refreshes a token near its end. With no
//!   token, or a refresh the service refused, the server is left out (logged by name) and the
//!   view shows it needs a sign-in ([`McpSecrets::sign_ins`]); a refresh that did not get
//!   through leaves it out of this session only. The lawyer's own `Authorization` header, when
//!   the entry has one, wins.
//! - The servers are made once per run, at launch ([`Sent`]). Every value they carry, and each
//!   remote server's URL, its host and its path and query parts, go to the agent's stderr
//!   redactor in the forms an error line prints them in ([`redacted`], `lawyer/redact.rs`): an
//!   agent that dies before its session is ready has its last stderr line logged, and that is
//!   when `session/new` held them.
//! - `PATH`: unless the server's own variables set it, the server's `PATH` is its resolved
//!   command's folder, then the `PATH` Clauseo was started with. Each agent starts a stdio
//!   server with its own `PATH` and the entry's variables over it; on macOS an app started from
//!   the Dock or Finder has launchd's `/usr/bin:/bin:/usr/sbin:/sbin`, so `npx` (a
//!   `#!/usr/bin/env node` script) in `/opt/homebrew/bin` or an nvm folder could not find the
//!   `node` beside it.
//! - On Windows the entry also gets the variables Windows programs need that the host has
//!   (`case_law::windows_env`: `SystemRoot`, `windir`, `TEMP`, `TMP`, `PATHEXT`), each unless
//!   the server sets it, as the case-law entry does.

use std::collections::{BTreeMap, BTreeSet};
use std::ffi::OsString;
use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use clauseo_acp::McpServer;
use clauseo_connectors::{SecretStore, ToolSignIn};
use clauseo_settings::{Effective, McpTransport, McpValue, McpValueKind, keychain_account};
use zeroize::Zeroizing;

use super::McpControl;
use crate::actor::addon_rules::Placed;
use crate::config::program_tools::referenced;

mod bearer;
mod key;
mod programs;
mod redact;

use bearer::{bearers, has_authorization, has_authorization_sent, with_bearer};
pub(crate) use key::ToolsKey;
use programs::programs;
pub(crate) use redact::redacted;

/// Finds a server's program: a bare name on this computer's search paths, or an absolute path
/// that is a file; `None` when there is none. File system calls: off the actor only.
pub(crate) type Resolve = crate::config::mcp::McpResolver;

/// What the launch-prep thread found for one session's lawyer servers: the keychain values by
/// account, and each command as typed with the program it resolved to. `Debug` prints counts
/// only.
#[derive(Default)]
pub(crate) struct McpSecrets {
    values: BTreeMap<String, Zeroizing<String>>,
    unreadable: BTreeSet<String>,
    /// Of `unreadable`, the accounts whose read the keychain refused (an error that is not "no
    /// item", such as a read it may not ask about now): the item may well be there.
    refused: BTreeSet<String>,
    commands: BTreeMap<String, PathBuf>,
    /// By a program tool's reference, the arguments its install puts before the server's.
    program_args: BTreeMap<String, Vec<String>>,
    /// By program tool the run's servers start, whether an install of it was found: the actor
    /// shows one not found as missing (`actor/mcp/program.rs`).
    program_tools: BTreeMap<String, bool>,
    /// What the run's servers are made from ([`ToolsKey`]), taken with the reads.
    pub(crate) key: ToolsKey,
    /// The enabled servers the run's matter leaves out (its switch, or the server's scope):
    /// [`servers`] skips them.
    pub(crate) off: BTreeSet<String>,
    /// By server that asks for a sign-in, its `Bearer <token>` header value.
    bearers: BTreeMap<String, Zeroizing<String>>,
    /// Of the servers that ask, whether each could get a token (`false`: a sign-in is needed);
    /// one whose refresh did not get through is in neither.
    sign_ins: BTreeMap<String, bool>,
}

impl fmt::Debug for McpSecrets {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("McpSecrets")
            .field("values", &self.values.len())
            .field("unreadable", &self.unreadable.len())
            .field("refused", &self.refused.len())
            .field("commands", &self.commands.len())
            .field("program_args", &self.program_args.len())
            .field("program_tools", &self.program_tools.len())
            .field("key", &self.key)
            .field("off", &self.off.len())
            .field("bearers", &self.bearers.len())
            .field("sign_ins", &self.sign_ins)
            .finish()
    }
}

/// What the launch-prep thread reads and resolves for a session ([`wanted`]).
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(crate) struct Wanted {
    /// The keychain accounts.
    pub(crate) accounts: Vec<String>,
    /// The commands, as typed.
    pub(crate) commands: Vec<String>,
    /// The remote servers that take a sign-in's token: name and URL.
    pub(crate) bearers: Vec<(String, String)>,
}

impl McpSecrets {
    /// The value of `account`, when it was read and is usable.
    fn get(&self, account: &str) -> Option<&str> {
        self.values.get(account).map(|value| value.as_str())
    }

    /// The accounts whose read the keychain refused (not "no item").
    pub(crate) fn refused(&self) -> &BTreeSet<String> {
        &self.refused
    }

    /// Of the servers that ask for a sign-in, whether each could get a token now (`false`: no
    /// sign-in saved, or the service refused its refresh).
    pub(crate) fn sign_ins(&self) -> impl Iterator<Item = (&String, bool)> {
        self.sign_ins.iter().map(|(name, usable)| (name, *usable))
    }

    /// By program tool the run's servers start, whether its install was found.
    pub(crate) fn program_tools(&self) -> impl Iterator<Item = (&str, bool)> {
        self.program_tools
            .iter()
            .map(|(tool, found)| (tool.as_str(), *found))
    }

    /// The same, with `server`'s token (`Some`) or its sign-in needed (`None`) (tests).
    #[cfg(test)]
    pub(crate) fn with_bearer(mut self, server: &str, token: Option<&str>) -> Self {
        match token {
            Some(token) => {
                self.bearers
                    .insert(server.to_owned(), Zeroizing::new(format!("Bearer {token}")));
                self.sign_ins.insert(server.to_owned(), true);
            }
            None => {
                self.sign_ins.insert(server.to_owned(), false);
            }
        }
        self
    }

    /// The same, with `accounts` read and found missing or unreadable (tests).
    #[cfg(test)]
    pub(crate) fn with_unreadable(mut self, accounts: &[&str]) -> Self {
        self.unreadable
            .extend(accounts.iter().map(|account| (*account).to_owned()));
        self
    }

    /// Values and resolved commands in memory, as `read` would make them (tests).
    #[cfg(test)]
    pub(crate) fn of(values: &[(&str, &str)], commands: &[(&str, &str)]) -> Self {
        Self {
            values: values
                .iter()
                .map(|(account, value)| {
                    ((*account).to_owned(), Zeroizing::new((*value).to_owned()))
                })
                .collect(),
            unreadable: BTreeSet::new(),
            refused: BTreeSet::new(),
            key: ToolsKey::default(),
            off: BTreeSet::new(),
            bearers: BTreeMap::new(),
            sign_ins: BTreeMap::new(),
            commands: commands
                .iter()
                .map(|(typed, path)| ((*typed).to_owned(), PathBuf::from(path)))
                .collect(),
            program_args: BTreeMap::new(),
            program_tools: BTreeMap::new(),
        }
    }

    /// The same, with the program tool `typed` resolved to `program` and `args` (tests).
    #[cfg(test)]
    pub(crate) fn with_program(mut self, typed: &str, program: &str, args: &[&str]) -> Self {
        self.commands
            .insert(typed.to_owned(), PathBuf::from(program));
        self.program_args.insert(
            typed.to_owned(),
            args.iter().map(|arg| (*arg).to_owned()).collect(),
        );
        self
    }
}

/// What decides a session's lawyer servers besides the settings.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Lawyer {
    /// Who decides MCP on this computer.
    pub(crate) control: McpControl,
    /// Whether the session runs in the Safe workspace: then no lawyer server goes.
    pub(crate) safe_workspace: bool,
}

/// Whether `lawyer` lets any of the lawyer's servers go.
fn allowed(lawyer: Lawyer) -> bool {
    lawyer.control == McpControl::Clauseo && !lawyer.safe_workspace
}

/// What the session's servers need: every `{"keychain": true}` variable's or header's account
/// and every command of each enabled local server; nothing in the Safe workspace. On the actor; no
/// keychain or file system call. The firm's `managed-mcp.json` is checked at the session call
/// ([`servers`]), not here.
#[cfg(test)]
pub(crate) fn wanted(effective: &Effective, safe_workspace: bool) -> Wanted {
    wanted_except(effective, safe_workspace, &BTreeSet::new())
}

/// [`wanted`], leaving out the servers named in `off` (those the matter leaves out).
pub(crate) fn wanted_except(
    effective: &Effective,
    safe_workspace: bool,
    off: &BTreeSet<String>,
) -> Wanted {
    let mut wanted = Wanted::default();
    if safe_workspace {
        return wanted;
    }
    for (name, server) in effective
        .enabled_mcp_servers()
        .filter(|(name, _)| !off.contains(*name))
    {
        let (values, kind) = match &server.transport {
            McpTransport::Local { command, env, .. } => {
                wanted.commands.push(command.clone());
                (env, McpValueKind::Env)
            }
            McpTransport::Remote {
                headers,
                url,
                sign_in,
            } => {
                if *sign_in && !has_authorization(headers) {
                    wanted.bearers.push((name.to_owned(), url.clone()));
                }
                (headers, McpValueKind::Header)
            }
        };
        wanted.accounts.extend(
            values
                .iter()
                .filter(|(_, value)| matches!(value, McpValue::Keychain(_)))
                .map(|(var, _)| keychain_account(name, kind, var)),
        );
    }
    wanted
}

/// What a launch's prep thread reads and resolves for the session's lawyer servers, gathered on
/// the actor ([`Reads::of`]) and read off it ([`Reads::read`]).
pub(crate) struct Reads {
    store: Option<Arc<dyn SecretStore>>,
    sign_in: Option<ToolSignIn>,
    resolve: Resolve,
    programs: Option<Arc<dyn crate::ProgramTools>>,
    wanted: Wanted,
    key: ToolsKey,
    off: BTreeSet<String>,
}

impl Reads {
    /// The keychain, the resolver and what the servers on in `matter` need ([`wanted`]);
    /// nothing in the Safe workspace.
    pub(crate) fn of(actor: &crate::actor::Actor, matter: clauseo_protocol::MatterId) -> Self {
        let placed = Placed::of(actor, matter);
        let safe = actor.protection.safe_workspace();
        let off = placed.servers_off();
        Self {
            store: actor.wiring.mcp_secrets.clone(),
            sign_in: actor.wiring.tool_sign_in.clone(),
            resolve: Arc::clone(&actor.wiring.mcp_resolve),
            programs: actor.wiring.program_tools.clone(),
            wanted: wanted_except(&actor.effective, safe, &off),
            key: ToolsKey::of(&placed, safe, &actor.mcp.secret_revs, actor.mcp.tools_rev),
            off,
        }
    }

    /// The reads and the resolves ([`read`]), then each sign-in's token ([`bearers`]):
    /// blocking, on the launch-prep thread.
    pub(crate) fn read(mut self) -> McpSecrets {
        let wanted_bearers = std::mem::take(&mut self.wanted.bearers);
        let references: Vec<String> = self
            .wanted
            .commands
            .iter()
            .filter(|command| referenced(command).is_some())
            .cloned()
            .collect();
        let mut secrets = read(self.store.as_deref(), &self.resolve, self.wanted);
        programs(&mut secrets, self.programs.as_deref(), references);
        bearers(
            &mut secrets,
            self.sign_in.as_ref(),
            self.store.as_deref(),
            wanted_bearers,
        );
        secrets.key = self.key;
        secrets.off = self.off;
        secrets
    }
}

/// Reads `wanted`'s accounts from `store` and resolves its commands with `resolve`: blocking
/// keychain and file system calls, so on the launch-prep thread. A missing item, a keychain
/// error, an item that is not UTF-8 or holds NUL is unreadable (its bytes zeroed); with no
/// store every account is. A keychain error is also kept apart as refused: the item may be
/// there, and `KeychainReadAgain` reads only those again (`actor/mcp/read_again.rs`).
pub(crate) fn read(
    store: Option<&dyn SecretStore>,
    resolve: &Resolve,
    wanted: Wanted,
) -> McpSecrets {
    let mut secrets = McpSecrets::default();
    for command in wanted.commands {
        // A program tool's reference is the installs' to resolve ([`programs`]), never a search.
        if referenced(&command).is_some() {
            continue;
        }
        if let Some(found) = resolve(&command) {
            secrets.commands.insert(command, found);
        }
    }
    for account in wanted.accounts {
        let value = store.and_then(|store| match store.get(&account) {
            Ok(Some(bytes)) => usable(bytes),
            Ok(None) => None,
            Err(error) => {
                // The store's error names its kind, never the item.
                tracing::warn!(%error, "an MCP server's keychain value could not be read");
                secrets.refused.insert(account.clone());
                None
            }
        });
        match value {
            Some(value) => {
                secrets.values.insert(account, value);
            }
            None => {
                secrets.unreadable.insert(account);
            }
        }
    }
    secrets
}

/// `bytes` as text an environment can hold: UTF-8 without NUL. The bytes are zeroed either way.
fn usable(bytes: Vec<u8>) -> Option<Zeroizing<String>> {
    let bytes = Zeroizing::new(bytes);
    let text = std::str::from_utf8(&bytes).ok()?;
    (!text.contains('\0')).then(|| Zeroizing::new(text.to_owned()))
}

/// The host's environment the entries draw on.
#[derive(Debug, Clone, Copy)]
pub(crate) struct HostEnv<'a> {
    /// The `PATH` Clauseo was started with: its name as the host has it (`Path` on Windows)
    /// and its value; `None` when it has none.
    pub(crate) path: Option<(&'a str, &'a OsString)>,
    /// On Windows, the variables a Windows program needs (`case_law::windows_env`); else none.
    pub(crate) windows_env: &'a [(String, String)],
}

/// A server left out because a value it needs is missing or unreadable: the server and the
/// variable or header.
pub(crate) type LeftOut = (String, String);

/// The lawyer's servers of one run, made once at launch ([`servers`]): the session calls send
/// `servers` and the agent's stderr redactor hides their values ([`redacted`]), so both come
/// from the same snapshot. `Debug` shows names only (`McpServer`'s).
#[derive(Debug, Default, Clone)]
pub(crate) struct Sent {
    /// The servers, in name order.
    pub(crate) servers: Vec<McpServer>,
    /// Those left out for a value they lack.
    pub(crate) left_out: Vec<LeftOut>,
}

/// The session's lawyer servers, in name order, and those left out for a missing value.
pub(crate) fn servers(
    effective: &Effective,
    lawyer: Lawyer,
    secrets: &McpSecrets,
    host: HostEnv<'_>,
) -> (Vec<McpServer>, Vec<LeftOut>) {
    let mut sent = Vec::new();
    let mut left_out = Vec::new();
    if !allowed(lawyer) {
        return (sent, left_out);
    }
    for (name, server) in effective
        .enabled_mcp_servers()
        .filter(|(name, _)| !secrets.off.contains(*name))
    {
        let (typed, args, env) = match &server.transport {
            McpTransport::Local { command, args, env } => (command, args, env),
            McpTransport::Remote {
                url,
                headers,
                sign_in,
            } => {
                let filled = filled(name, McpValueKind::Header, headers, secrets);
                let filled = match filled {
                    Ok(headers) if *sign_in && !has_authorization_sent(&headers) => {
                        with_bearer(name, headers, secrets)
                    }
                    other => other.map(Some),
                };
                match filled {
                    Ok(None) => {}
                    Ok(Some(headers)) => sent.push(McpServer::Http {
                        name: name.to_owned(),
                        url: url.clone(),
                        headers,
                    }),
                    Err(Unfilled::Missing(header)) => {
                        tracing::warn!(
                            server = name,
                            header = header.as_str(),
                            "an MCP server's header value is missing, unreadable or not one an \
                             HTTP header can hold; the server is left out of this session"
                        );
                        left_out.push((name.to_owned(), header));
                    }
                    Err(Unfilled::Unread(header)) => tracing::warn!(
                        server = name,
                        header = header.as_str(),
                        "an MCP server changed while this session started; it is left out of this \
                         session"
                    ),
                }
                continue;
            }
        };
        let Some(command) = secrets.commands.get(typed) else {
            tracing::warn!(
                server = name,
                "an MCP server's program is not on this computer; the server is left out of this \
                 session"
            );
            continue;
        };
        match filled(name, McpValueKind::Env, env, secrets) {
            Ok(mut env) => {
                add_host_env(&mut env, command, host);
                let args = match secrets.program_args.get(typed) {
                    Some(before) => before.iter().chain(args).cloned().collect(),
                    None => args.clone(),
                };
                sent.push(McpServer::Stdio {
                    name: name.to_owned(),
                    command: command.clone(),
                    args,
                    env,
                });
            }
            Err(Unfilled::Missing(var)) => {
                tracing::warn!(
                    server = name,
                    variable = var.as_str(),
                    "an MCP server's keychain value is missing or unreadable; the server is left \
                     out of this session"
                );
                left_out.push((name.to_owned(), var));
            }
            Err(Unfilled::Unread(var)) => tracing::warn!(
                server = name,
                variable = var.as_str(),
                "an MCP server changed while this session started; it is left out of this session"
            ),
        }
    }
    (sent, left_out)
}

/// Why a server's value is not there to fill.
pub(super) enum Unfilled {
    /// The prep read its item and found it missing or unreadable, or (a header) its value is not
    /// one an HTTP header can hold.
    Missing(String),
    /// The prep never read it: the settings changed after the prep (a rename, a new variable),
    /// so the item is neither known missing nor known present.
    Unread(String),
}

/// `values` (a local server's variables or a remote one's headers, as `kind` says) with each
/// keychain value filled, in name order; or the first name whose value `secrets` does not
/// hold, or, for a header, whose value an HTTP header cannot hold ([`header_value_ok`]), and why.
fn filled(
    server: &str,
    kind: McpValueKind,
    values: &BTreeMap<String, McpValue>,
    secrets: &McpSecrets,
) -> Result<Vec<(String, String)>, Unfilled> {
    values
        .iter()
        .map(|(var, value)| {
            let text = match value {
                McpValue::Plain(text) => text.as_str(),
                McpValue::Keychain(_) => {
                    let account = keychain_account(server, kind, var);
                    match secrets.get(&account) {
                        Some(text) => text,
                        None if secrets.unreadable.contains(&account) => {
                            return Err(Unfilled::Missing(var.clone()));
                        }
                        None => return Err(Unfilled::Unread(var.clone())),
                    }
                }
            };
            if kind == McpValueKind::Header && !header_value_ok(text) {
                return Err(Unfilled::Missing(var.clone()));
            }
            Ok((var.clone(), text.to_owned()))
        })
        .collect()
}

/// Whether an HTTP header can carry `value`: printable ASCII and tab only (RFC 9110 §5.5). A CR
/// or LF would end the header and start another; a non-ASCII byte is refused by Node's `undici`
/// (claude-agent-acp's and codex-acp's runtime), so the server would fail anyway.
pub(crate) fn header_value_ok(value: &str) -> bool {
    value
        .bytes()
        .all(|byte| byte == b'\t' || (0x20..0x7f).contains(&byte))
}

/// Adds the `PATH` (the command's folder first) and the Windows variables to `env`, each only
/// when the server does not set that name (in any case).
fn add_host_env(env: &mut Vec<(String, String)>, command: &Path, host: HostEnv<'_>) {
    let has = |env: &[(String, String)], name: &str| {
        env.iter().any(|(own, _)| own.eq_ignore_ascii_case(name))
    };
    if !has(env, "PATH")
        && let Some(path) = server_path(command, host.path)
    {
        env.push(path);
    }
    for (name, value) in host.windows_env {
        if !has(env, name) {
            env.push((name.clone(), value.clone()));
        }
    }
}

/// The server's `PATH`: `command`'s folder, then the absolute folders of the host's `PATH`,
/// under the host's name for it; `None` when there is no folder or the result is not UTF-8
/// (logged). A relative or empty entry of the host's `PATH` is left out: it would resolve
/// against the server's working folder, the matter folder, which the agent can write. Nothing
/// else is added: no working folder, no matter folder.
#[expect(
    clippy::disallowed_methods,
    reason = "the host's PATH is split once to keep its absolute folders; nothing is looked up on it"
)]
fn server_path(command: &Path, host: Option<(&str, &OsString)>) -> Option<(String, String)> {
    let folder = command.parent().filter(|folder| folder.is_absolute())?;
    let name = host.map_or("PATH", |(name, _)| name);
    let rest: Vec<PathBuf> = host
        .map(|(_, value)| std::env::split_paths(value).collect())
        .unwrap_or_default();
    let folders = std::iter::once(folder.to_owned())
        .chain(rest.into_iter().filter(|part| part.is_absolute()));
    let Some(value) = std::env::join_paths(folders)
        .ok()
        .and_then(|value| value.into_string().ok())
    else {
        tracing::warn!("an MCP server's PATH cannot be joined as text; it gets the agent's own");
        return None;
    };
    Some((name.to_owned(), value))
}

/// The search a save and a launch make: the settings crate's resolver over this process's
/// environment (`clauseo_settings::mcp_import::resolve_command`): an absolute path that is a
/// file, or a bare name on the `PATH`, then in Homebrew's, nvm's, Volta's and the Windows Node
/// folders. File system calls: off the actor only.
pub(crate) fn resolve_here(command: &str) -> Option<PathBuf> {
    let env = clauseo_settings::mcp_import::RealEnv::from_process()?;
    clauseo_settings::mcp_import::resolve_command(&env.env(), command)
}
