use serde_json::json;

use super::{Typing, command};

#[test]
fn a_click_is_a_press_and_a_release_in_the_pages_pixels() {
    let down = command(&json!({"t": "mouse", "type": "down", "x": 120.5, "y": 40,
        "button": "left", "clicks": 1, "buttons": 1}))
    .unwrap();
    assert_eq!(down.method, "Input.dispatchMouseEvent");
    assert_eq!(
        down.params,
        json!({"type": "mousePressed", "x": 120.5, "y": 40.0, "button": "left",
            "modifiers": 0, "buttons": 1, "clickCount": 1})
    );
    assert_eq!(down.typing, Typing::Break);
    let wheel = command(
        &json!({"t": "mouse", "type": "wheel", "x": 1, "y": 2, "dx": 0,
        "dy": -120}),
    )
    .unwrap();
    assert_eq!(wheel.params["type"], "mouseWheel");
    assert_eq!(wheel.params["deltaY"], -120.0);
    assert!(wheel.params.get("clickCount").is_none());
}

#[test]
fn a_printable_key_carries_its_text_and_is_recorded_a_control_key_is_not() {
    let a = command(
        &json!({"t": "key", "type": "down", "key": "क", "code": "KeyK",
        "keyCode": 75, "text": "क"}),
    )
    .unwrap();
    assert_eq!(a.params["type"], "keyDown");
    assert_eq!(a.params["text"], "क");
    assert_eq!(a.typing, Typing::Text("क".to_owned()));
    let enter = command(
        &json!({"t": "key", "type": "down", "key": "Enter", "code": "Enter",
        "keyCode": 13, "text": "\r"}),
    )
    .unwrap();
    assert_eq!(enter.params["text"], "\r");
    assert_eq!(enter.typing, Typing::Break);
    let back = command(&json!({"t": "key", "type": "down", "key": "Backspace",
        "code": "Backspace", "keyCode": 8}))
    .unwrap();
    assert_eq!(back.params["type"], "rawKeyDown");
    assert_eq!(back.typing, Typing::Backspace);
    let up = command(
        &json!({"t": "key", "type": "up", "key": "a", "code": "KeyA",
        "keyCode": 65, "text": "a"}),
    )
    .unwrap();
    assert_eq!(up.params["type"], "keyUp");
    assert!(up.params.get("text").is_none());
    assert_eq!(up.typing, Typing::Nothing);
}

#[test]
fn command_shortcuts_name_their_editing_command() {
    let all = command(
        &json!({"t": "key", "type": "down", "key": "a", "code": "KeyA",
        "keyCode": 65, "mods": 4}),
    )
    .unwrap();
    assert_eq!(all.params["commands"], json!(["selectAll"]));
    let redo = command(
        &json!({"t": "key", "type": "down", "key": "Z", "code": "KeyZ",
        "keyCode": 90, "mods": 12}),
    )
    .unwrap();
    assert_eq!(redo.params["commands"], json!(["redo"]));
}

#[test]
fn text_and_composition_go_to_the_input_method_commands() {
    let text = command(&json!({"t": "text", "text": "नमस्ते 4111"})).unwrap();
    assert_eq!(text.method, "Input.insertText");
    assert_eq!(text.typing, Typing::Text("नमस्ते 4111".to_owned()));
    let compose = command(&json!({"t": "compose", "text": "नम", "start": 9, "end": 1})).unwrap();
    assert_eq!(compose.method, "Input.imeSetComposition");
    assert_eq!(
        compose.params,
        json!({"text": "नम", "selectionStart": 2, "selectionEnd": 2})
    );
}

#[test]
fn anything_out_of_range_or_unlisted_is_dropped() {
    for event in [
        json!({"t": "eval", "expression": "1"}),
        json!({"t": "mouse", "type": "down", "x": 1e9, "y": 0}),
        json!({"t": "mouse", "type": "down", "x": "1", "y": 0}),
        json!({"t": "mouse", "type": "drag", "x": 1, "y": 0}),
        json!({"t": "mouse", "type": "down", "x": 1, "y": 0, "button": "fourth"}),
        json!({"t": "key", "type": "down", "key": "", "code": "KeyA", "keyCode": 65}),
        json!({"t": "key", "type": "down", "key": "a", "code": "KeyA", "keyCode": 900}),
        json!({"t": "key", "type": "down", "key": "a", "code": "KeyA", "keyCode": 65,
            "text": "abc"}),
        json!({"t": "key", "type": "down", "key": "a", "code": "KeyA", "keyCode": 65,
            "mods": 99}),
        json!({"t": "text", "text": "x".repeat(4097)}),
    ] {
        assert!(command(&event).is_none(), "{event}");
    }
}

#[test]
fn a_key_that_may_move_the_caret_or_select_ends_the_typing_run() {
    for (key, mods) in [
        ("a", 4),
        ("ArrowLeft", 0),
        ("Home", 0),
        ("Delete", 0),
        ("v", 2),
    ] {
        let event = json!({"t": "key", "type": "down", "key": key, "code": "KeyA",
            "keyCode": 65, "mods": mods});
        assert_eq!(
            command(&event).unwrap().typing,
            Typing::Break,
            "{key} {mods}"
        );
    }
    for modifier in ["Shift", "Alt", "AltGraph", "Control", "Meta", "Dead"] {
        let alone = json!({"t": "key", "type": "down", "key": modifier, "code": "ShiftLeft",
            "keyCode": 16, "mods": 8});
        assert_eq!(
            command(&alone).unwrap().typing,
            Typing::Nothing,
            "{modifier}"
        );
    }
    let word_back = json!({"t": "key", "type": "down", "key": "Backspace",
        "code": "Backspace", "keyCode": 8, "mods": 1});
    assert_eq!(command(&word_back).unwrap().typing, Typing::Break);
}
