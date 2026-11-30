//! Claude Code's Code Mode by the model (`actor/turn/code_mode.rs`, run 3): a launch for a
//! conversation on Haiku asks for neither `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE` nor `REPL`, one on
//! another model asks for both (`code-mode-haiku`, `code-mode-sonnet`); and a conversation whose
//! session runs with Code Mode, once the lawyer picks Haiku, relaunches its agent before the
//! next prompt, whose `session/load` asks for neither (`code-mode-switch`), as does a prompt
//! that carries its own pick of Haiku (`code-mode-turn-pick`). Each fake agent saves its
//! launch's params in the matter folder.

use std::path::Path;

use clauseo_protocol::{CommandOutcome, DeliveryRequest, HostCommand, StopReason, StreamId};
use serde_json::Value;

use crate::pickers::{CLAUDE, create_thread, current, logged, picks, set, turn};
use crate::support::{Dir, Scenario, text};

const VAR: &str = "CLAUDE_CODE_EXPERIMENTAL_CODE_MODE";

/// The params a launch saved as `name` in `folder`.
fn saved(folder: &Path, name: &str) -> Value {
    let text =
        std::fs::read_to_string(folder.join(name)).unwrap_or_else(|e| panic!("read {name}: {e}"));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("{name}: {e}"))
}

/// Whether the launch's params ask for Code Mode: the variable (in the flag settings' `env`,
/// and never in the process `env`) and `REPL` in the tools, which must agree.
fn asks_code_mode(params: &Value) -> bool {
    let options = &params["_meta"]["claudeCode"]["options"];
    assert_eq!(options["env"].get(VAR), None, "{options}");
    let var = options["settings"]["env"].get(VAR);
    let tools = options["tools"].as_array().expect("a tools list");
    let repl = tools.iter().any(|tool| tool == "REPL");
    assert_eq!(
        var.is_some(),
        repl,
        "the variable and REPL disagree: {options}"
    );
    if let Some(var) = var {
        assert_eq!(var, "1");
    }
    repl
}

#[test]
fn a_haiku_launch_asks_for_no_code_mode_and_another_model_does() {
    for (model, scenario, asks) in [
        ("haiku", "code-mode-haiku", false),
        ("sonnet", "code-mode-sonnet", true),
    ] {
        let dir = Dir::new(
            &format!("code_mode_{model}"),
            &[(CLAUDE, Scenario::Local(scenario))],
        );
        let host = dir.start(0);
        let folder = dir.folder("m", &[("brief.txt", "x\n")]);
        let matter = host.create_matter("m", &folder);
        let thread = create_thread(&host, matter, Some(picks(&[("model", model)])));
        let events = turn(&host, thread, "What does clause 5 say?");
        assert_eq!(current(&logged(&events), "model").as_deref(), Some(model));
        host.shutdown();
        assert_eq!(
            asks_code_mode(&saved(&folder, "session-new.json")),
            asks,
            "{model}"
        );
    }
}

#[test]
fn a_switch_to_haiku_relaunches_the_agent_without_code_mode_before_the_next_prompt() {
    let dir = Dir::new(
        "code_mode_switch",
        &[(CLAUDE, Scenario::Local("code-mode-switch"))],
    );
    let host = dir.start(0);
    let folder = dir.folder("m", &[("brief.txt", "x\n")]);
    let matter = host.create_matter("m", &folder);
    let thread = create_thread(&host, matter, None);
    turn(&host, thread, "Summarise clause 4.");
    assert!(asks_code_mode(&saved(&folder, "session-new.json")));
    assert_eq!(host.ok(set(thread, "model", "haiku")), CommandOutcome::Done);
    let mut events = host.events(StreamId::Thread(thread));
    events.until_caught_up();
    let (second, _) = host.prompt(thread, "And clause 5?");
    let ended = events.until_turn_ended(second);
    events.assert_no_mismatch();
    assert_eq!(ended.stop, StopReason::EndTurn, "{}", events.dump());
    assert_eq!(current(&logged(&events), "model").as_deref(), Some("haiku"));
    host.shutdown();
    assert!(!asks_code_mode(&saved(&folder, "session-load.json")));
}

#[test]
fn a_prompt_with_its_own_pick_of_haiku_relaunches_the_agent_without_code_mode_first() {
    let dir = Dir::new(
        "code_mode_turn_pick",
        &[(CLAUDE, Scenario::Local("code-mode-turn-pick"))],
    );
    let host = dir.start(0);
    let folder = dir.folder("m", &[("brief.txt", "x\n")]);
    let matter = host.create_matter("m", &folder);
    let thread = create_thread(&host, matter, None);
    turn(&host, thread, "Summarise clause 4.");
    assert!(asks_code_mode(&saved(&folder, "session-new.json")));
    let mut events = host.events(StreamId::Thread(thread));
    events.until_caught_up();
    let outcome = host.ok(HostCommand::SendPrompt {
        thread,
        content: text("And clause 5?"),
        delivery: DeliveryRequest::Queue,
        config: Some(picks(&[("model", "haiku")])),
        agent: None,
    });
    let CommandOutcome::PromptAccepted { turn: second, .. } = outcome else {
        panic!("SendPrompt answered {outcome:?}");
    };
    let ended = events.until_turn_ended(second);
    events.assert_no_mismatch();
    assert_eq!(ended.stop, StopReason::EndTurn, "{}", events.dump());
    host.shutdown();
    assert!(!asks_code_mode(&saved(&folder, "session-load.json")));
}
