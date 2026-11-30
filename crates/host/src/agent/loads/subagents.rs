//! The launch's say over Claude's subagents (`clauseo_profile::subagents`, sent as
//! `claudeCode.options.agents`) and over the "Working at scale" part that sends work to them
//! (`clauseo_profile::instructions::claude_scale`, the end of `systemPrompt.append`).
//!
//! **A cloud login gets neither.** The profile names Claude Code's alias `haiku`, as measured.
//! On Anthropic's own login Claude Code 2.1.293 resolves it to its catalog's newest Haiku, which
//! every account there is served. On Bedrock, Vertex or Foundry it resolves to that cloud's Haiku
//! id, which an account has only if its firm enabled that model in that region, and Clauseo
//! cannot see that before `session/new` answers. Running the helpers on the conversation's model
//! instead would send 4 to 6 readers on the lawyer's own model (Opus, say) without telling them.
//! So such a session gets no `agents` and no "Working at scale" part: one agent, as before the
//! helpers, and one log line says why. A firm's `availableModels` list without Haiku needs
//! nothing here: Claude Code then runs the helper on the newest allowed model of its family, or
//! the conversation's, and logs a warning.
//!
//! **Claude Code's own agent types and its fork are off** on every login
//! (`super::CLAUDE_BUILTIN_AGENTS_OFF_VAR`, `super::CLAUDE_FORK_OFF_VAR`), so these are the only
//! helpers a session has, and the lead fetches web pages with its own `WebFetch`
//! (`super::CLAUDE_WEB_FETCH_AGENT_VAR`).
//!
//! **Each helper runs on the model its definition names** on Anthropic's own login
//! ([`helper_model_env`]): the paper reader on Haiku, the researcher on the lead's own model
//! (`inherit`, clauseo-v2's research helper). Haiku is the default only for a helper whose
//! definition names no model, and the force variable is off, so a definition's model counts.
//! Claude Code 2.1.x picks, in order: the lead's per-call `model`; else the definition's model,
//! where `inherit` means the lead's own model; else, with no model in the definition, the
//! default (Haiku here). The
//! force once put every helper on Haiku because one question launched nine helpers of Claude
//! Code's own web-fetch type, each on the lead's Opus; those types are off now (above). A cloud
//! login gets neither variable, for the reason above; it has no helpers to run anyway.
//!
//! **The researcher** has the web's tools, the browser guard's
//! (`clauseo_profile::subagents::researcher_tools`) and the case-law connector's search and read
//! tools ([`super::case_law::claude_allow`]), each by exact name: a name that matches no tool in
//! the session is left out by Claude Code. With web search off the web's are denied, and it is
//! left out, as a session can have neither browser nor case law, and Claude Code would refuse to
//! start it ("would be spawned with zero tools"). When to send research out to it is the
//! `legal-research` skill's to say.

use serde_json::{Map, Value};

use super::profile::Login;
use super::take_object;
use clauseo_profile::instructions::claude_scale;
use clauseo_profile::subagents::{PAPER_READER_MODEL, RESEARCHER};

/// The variable naming the model every helper runs on. Claude Code 2.1.x binary, search text
/// `let e=a.CLAUDE_CODE_SUBAGENT_MODEL;return e&&e!=="inherit"?e:"inherit"` (`s.` in 2.1.330).
pub(crate) const HELPER_MODEL_VAR: &str = "CLAUDE_CODE_SUBAGENT_MODEL";

/// The variable that, on, makes [`HELPER_MODEL_VAR`] win over a helper's definition and over the
/// lead's per-call `model`. It is set off, over a hook's value, so the researcher's `inherit`
/// counts. Claude Code 2.1.x binary, search text `if(!s.CLAUDE_CODE_SUBAGENT_MODEL_FORCE)return[`,
/// read as a yes/no.
pub(crate) const HELPER_MODEL_FORCE_VAR: &str = "CLAUDE_CODE_SUBAGENT_MODEL_FORCE";

/// The helper-model variables on `login`: Haiku (the paper reader's model) as the default for a
/// helper whose definition names none, and the force off, on Anthropic's own login; none on a
/// cloud login, where Haiku is not known to be served (see the module doc).
pub(crate) fn helper_model_vars(login: Login) -> &'static [(&'static str, &'static str)] {
    const VARS: [(&str, &str); 2] = [
        (HELPER_MODEL_VAR, PAPER_READER_MODEL),
        (HELPER_MODEL_FORCE_VAR, "0"),
    ];
    if login == Login::FirstParty {
        &VARS
    } else {
        &[]
    }
}

/// Sets [`helper_model_vars`] for `login` in `options.env` (the env the adapter spawns Claude
/// Code with) and in the flag settings' `env`, over a hook's values. A value that is not an
/// object at `env`, `settings` or `settings.env` is replaced; on a cloud login nothing changes.
pub(crate) fn helper_model_env(options: &mut Map<String, Value>, login: Login) {
    let vars = helper_model_vars(login);
    if vars.is_empty() {
        return;
    }
    let mut env = take_object(options, "env");
    let mut settings = take_object(options, "settings");
    let mut settings_env = take_object(&mut settings, "env");
    for (name, value) in vars {
        env.insert((*name).to_owned(), Value::from(*value));
        settings_env.insert((*name).to_owned(), Value::from(*value));
    }
    settings.insert("env".to_owned(), Value::Object(settings_env));
    options.insert("env".to_owned(), Value::Object(env));
    options.insert("settings".to_owned(), Value::Object(settings));
}

/// Sets `options.agents` and the end of `meta`'s `systemPrompt.append` for `login` and
/// `web_search` (see the module doc), before the host fills the append's tokens.
pub(crate) fn subagent_meta(
    meta: &mut Map<String, Value>,
    options: &mut Map<String, Value>,
    login: Login,
    web_search: bool,
) {
    // The profile's append ends with a blank line and the part.
    let scale = claude_scale().map(|scale| format!("\n\n{scale}"));
    let append = meta
        .get_mut("systemPrompt")
        .and_then(Value::as_object_mut)
        .and_then(|prompt| prompt.get_mut("append"))
        .and_then(|text| {
            if let Value::String(text) = text {
                Some(text)
            } else {
                None
            }
        })
        .filter(|text| {
            scale
                .as_ref()
                .is_some_and(|scale| text.ends_with(scale.as_str()))
        });
    if login != Login::FirstParty {
        let had_agents = options.remove("agents").is_some();
        let had_scale = match (append, &scale) {
            (Some(text), Some(scale)) => {
                text.truncate(text.len() - scale.len());
                true
            }
            _ => false,
        };
        if had_agents || had_scale {
            tracing::info!(
                ?login,
                "Claude gets no helpers and no \"Working at scale\" part: Haiku is not known to \
                 be served on this login, and they would run on the lawyer's own model"
            );
        }
        return;
    }
    if let Some(Value::Object(agents)) = options.get_mut("agents") {
        if !web_search {
            agents.remove(RESEARCHER);
        }
        if let Some(Value::Array(tools)) = agents
            .get_mut(RESEARCHER)
            .and_then(|researcher| researcher.get_mut("tools"))
        {
            tools.extend(super::case_law::claude_allow().map(Value::from));
        }
        if agents.is_empty() {
            options.remove("agents");
        }
    }
}
