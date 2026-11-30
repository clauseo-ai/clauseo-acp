//! Claude Code's Code Mode by the model (run 3): every Claude launch asks for it but a Haiku one
//! (`agent::loads::tools::code_mode_for`), which gets neither the variable nor `REPL`.
//!
//! - The choice is the launch's: Claude Code takes Code Mode when its session starts and keeps
//!   it while the session runs, whatever model a `session/set_config_option` moves it to. So
//!   the launch reads the model its session will run ([`on_haiku`]): the turn's own model pick,
//!   over a `SetConfigOption` of the model waiting for the session, over the picks the start
//!   will set (`picks::candidates`: the thread's own model, the model its last session ran, its
//!   `CreateThread` config or the matter's prefs), else the model its options hold (before the
//!   thread's first session, its agent's kept options: the agent's default).
//! - The lawyer's switch to Haiku in a conversation whose session has Code Mode marks its agent
//!   for a relaunch (`idle::Relaunch::HaikuModel`): a `SetConfigOption` of the model the agent
//!   took ([`picked`]), or the turn's own model pick at its step 4 ([`mark_for_turn`]), before
//!   that pick is set. `agents::restart_if_marked` then relaunches it for the next prompt (that
//!   turn, for its own pick), and the relaunch loads the session without Code Mode, so the model
//!   never meets a `REPL`-only tool list. A session that starts on Haiku without the launch
//!   knowing (its agent's default, before any session of it reported one) is not relaunched:
//!   it runs with Code Mode, and its agent's next launch knows the model. A switch away from
//!   Haiku relaunches nothing: the session goes on without Code Mode, which loses nothing but
//!   the `REPL` tool, until its agent's next launch (the idle stop, 300 s after its last event)
//!   asks for it again.
//! - Known gap: `agents::restart_if_marked` declines a relaunch while a config call is in
//!   flight, a permission or question is open, output is held for the agent's own turn, the
//!   turn is the agent's own, or background work of the last turn may still run after a steer
//!   (`idle::holds_relaunch`). That turn then runs on Haiku with Code Mode, as before this
//!   change (Haiku goes through `REPL` after a refused direct call); the mark stays, so the
//!   next prompt, or the idle stop, relaunches it. Keeping the earlier model for that one turn
//!   is no small fix: after a `SetConfigOption` the session already runs Haiku, and setting it
//!   back would undo the lawyer's pick behind their back.

use clauseo_protocol::{
    AgentKind, ConfigCategory, ConfigChoice, ConfigOption, ConfigOptionKind, ConfigValue, ThreadId,
    TurnId,
};

use super::super::Actor;
use super::agents::Waiting;
use super::idle::{self, Relaunch};
use super::state;
use crate::agent::loads::tools::{CodeMode, code_mode_for};

/// claude-agent-acp's id of its model option, for a pick read before any options are known.
const MODEL_OPTION: &str = "model";

/// Whether `thread`'s session is to run on Haiku, as far as the host knows now (module doc).
pub(super) fn on_haiku(actor: &mut Actor, thread: ThreadId) -> bool {
    let Some(agent) = actor
        .threads
        .get(&thread)
        .map(|entry| entry.row.agent.clone())
    else {
        return false;
    };
    let options: Vec<ConfigOption> = match super::picks::logged(actor, thread) {
        Some(options) => options.to_vec(),
        None => actor.agent_options.of(agent.as_str()).to_vec(),
    };
    let model = options
        .iter()
        .find(|option| option.category == ConfigCategory::Model);
    let id = model.map_or(MODEL_OPTION, |option| option.id.as_str());
    let mut value = model
        .and_then(select)
        .map(|(current, _)| current.to_owned());
    for (option, picked) in super::picks::candidates(actor, thread, &options) {
        if option.as_str() == id {
            value = Some(picked.as_str().to_owned());
        }
    }
    // A `SetConfigOption` of the model waiting for the session, read by the option's id even
    // before any options say which option is the model (`candidates` needs them to).
    let waiting = state(actor, thread)
        .and_then(|state| state.agent.as_deref())
        .map(|agent| agent.waiting.as_slice())
        .unwrap_or_default();
    for item in waiting {
        if let Waiting::Config(_, option, ConfigValue::Select(picked)) = item
            && option.as_str() == id
        {
            value = Some(picked.as_str().to_owned());
        }
    }
    if let Some(own) = super::prompt_picks::turn_model(actor, thread, id) {
        value = Some(own);
    }
    value.is_some_and(|value| haiku(model, &value))
}

/// Whether `value` of the model option `model` (as the agent lists it, when known) is Haiku.
fn haiku(model: Option<&ConfigOption>, value: &str) -> bool {
    let listed = model
        .and_then(select)
        .and_then(|(_, choices)| choices.iter().find(|choice| choice.value == value));
    let (name, description) = listed.map_or(("", None), |choice| {
        (choice.name.as_str(), choice.description.as_deref())
    });
    code_mode_for(value, name, description) == CodeMode::Off
}

/// A select option's current value and its choices; `None` for another kind.
fn select(option: &ConfigOption) -> Option<(&str, &[ConfigChoice])> {
    let ConfigOptionKind::Select {
        current_value,
        options,
    } = &option.kind
    else {
        return None;
    };
    Some((current_value.as_str(), options.as_slice()))
}

/// Whether the launch of `thread`'s session (an agent of `kind`) asks for Code Mode: a Claude
/// one not on Haiku. Its agent keeps the answer, for [`mark_for_turn`].
pub(super) fn launch(actor: &mut Actor, thread: ThreadId, kind: Option<AgentKind>) -> CodeMode {
    let code_mode = if kind == Some(AgentKind::Claude) && !on_haiku(actor, thread) {
        CodeMode::On
    } else {
        CodeMode::Off
    };
    if let Some(agent) = state(actor, thread).and_then(|state| state.agent.as_deref_mut()) {
        agent.code_mode = code_mode;
    }
    code_mode
}

/// Whether `thread`'s live agent runs a session with Code Mode.
fn with_code_mode(actor: &mut Actor, thread: ThreadId) -> bool {
    state(actor, thread)
        .and_then(|state| state.agent.as_deref())
        .is_some_and(|agent| agent.code_mode == CodeMode::On)
}

/// Marks `thread`'s agent for a relaunch without Code Mode (module doc).
fn mark(actor: &mut Actor, thread: ThreadId) {
    tracing::info!(
        target: crate::log_file::LIFECYCLE,
        %thread,
        "the lawyer picked Haiku in a session with Code Mode; its agent relaunches without"
    );
    idle::mark_relaunch(actor, thread, Relaunch::HaikuModel);
}

/// Step 4 of `turn`: a turn whose own model pick is Haiku, in a session with Code Mode, marks
/// its agent for a relaunch, which `agents::restart_if_marked` then makes for this turn.
pub(super) fn mark_for_turn(actor: &mut Actor, thread: ThreadId, _turn: TurnId) {
    if !with_code_mode(actor, thread) {
        return;
    }
    let options: Vec<ConfigOption> = super::picks::thread_options(actor, thread);
    let model = options
        .iter()
        .find(|option| option.category == ConfigCategory::Model);
    let id = model.map_or(MODEL_OPTION, |option| option.id.as_str());
    if super::prompt_picks::turn_model(actor, thread, id).is_some_and(|own| haiku(model, &own)) {
        mark(actor, thread);
    }
}

/// The agent took the lawyer's pick of `value` for `option`, and answered with `options`: a
/// model pick of Haiku in a session with Code Mode marks its agent for a relaunch.
pub(super) fn picked(
    actor: &mut Actor,
    thread: ThreadId,
    (option, value): (&str, &str),
    options: &[ConfigOption],
) {
    let model = options
        .iter()
        .find(|listed| listed.id == option && listed.category == ConfigCategory::Model);
    if model.is_some() && haiku(model, value) && with_code_mode(actor, thread) {
        mark(actor, thread);
    }
}
