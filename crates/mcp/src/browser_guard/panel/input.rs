//! The lawyer's input from the panel, checked field by field and turned into the CDP command
//! the guard sends on its own page session (decision record 0065). Nothing is passed through:
//! each command is built from the checked values, and an event with a field out of its range or
//! of a kind not listed here is dropped.
//!
//! The panel's events (`ui/app/src/room/browser/input.ts` writes them):
//! - `{"t":"mouse","type":"down|up|move|wheel","x":f,"y":f,"button":"left|middle|right|none",
//!   "clicks":n,"buttons":n,"mods":n,"dx":f,"dy":f}`, in the page's CSS pixels;
//! - `{"t":"key","type":"down|up","key":s,"code":s,"keyCode":n,"text":s?,"mods":n,"loc":n}`;
//! - `{"t":"text","text":s}`: typed, pasted or an input method's committed text;
//! - `{"t":"compose","text":s,"start":n,"end":n}`: an input method's text still being composed.
//!
//! `mods` is CDP's bit set: Alt 1, Control 2, Meta (Command) 4, Shift 8.

use serde_json::{Map, Value, json};

/// The most characters of a key or code name.
const MAX_NAME: usize = 32;
/// The most characters of a text event.
pub(crate) const MAX_TEXT: usize = 4096;
/// The farthest a coordinate or wheel delta may be from 0, in CSS pixels.
const MAX_COORD: f64 = 100_000.0;

/// What an event means for the record of what the lawyer typed (`typed.rs`).
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Typing {
    /// Text went into the page.
    Text(String),
    /// One character was taken back.
    Backspace,
    /// The typing in one field ended (a click, Enter, Tab).
    Break,
    /// Nothing for the record.
    Nothing,
}

/// One checked event: the CDP command (method and params) and its effect on the record.
#[derive(Debug, PartialEq)]
pub(crate) struct Command {
    pub(crate) method: &'static str,
    pub(crate) params: Value,
    pub(crate) typing: Typing,
}

/// The CDP command for one panel event, or none when it is not one of the module header's.
pub(crate) fn command(event: &Value) -> Option<Command> {
    match event.get("t")?.as_str()? {
        "mouse" => mouse(event),
        "key" => key(event),
        "text" => {
            let text = text(event.get("text")?)?;
            Some(Command {
                method: "Input.insertText",
                params: json!({"text": text}),
                typing: Typing::Text(text),
            })
        }
        "compose" => {
            let text = text(event.get("text")?)?;
            let chars = u64::try_from(text.chars().count()).ok()?;
            let start = event.get("start")?.as_u64()?.min(chars);
            let end = event.get("end")?.as_u64()?.clamp(start, chars);
            Some(Command {
                method: "Input.imeSetComposition",
                params: json!({"text": text, "selectionStart": start, "selectionEnd": end}),
                typing: Typing::Nothing,
            })
        }
        _ => None,
    }
}

fn mouse(event: &Value) -> Option<Command> {
    let kind = match event.get("type")?.as_str()? {
        "down" => "mousePressed",
        "up" => "mouseReleased",
        "move" => "mouseMoved",
        "wheel" => "mouseWheel",
        _ => return None,
    };
    let button = event
        .get("button")
        .and_then(Value::as_str)
        .unwrap_or("none");
    if !matches!(button, "left" | "middle" | "right" | "none") {
        return None;
    }
    let mut params = Map::new();
    params.insert("type".to_owned(), json!(kind));
    params.insert("x".to_owned(), json!(coord(event.get("x")?)?));
    params.insert("y".to_owned(), json!(coord(event.get("y")?)?));
    params.insert("button".to_owned(), json!(button));
    params.insert("modifiers".to_owned(), json!(mods(event)?));
    let buttons = event.get("buttons").map_or(Some(0), Value::as_u64)?;
    params.insert("buttons".to_owned(), json!(buttons.min(31)));
    if kind == "mouseWheel" {
        params.insert("deltaX".to_owned(), json!(coord(event.get("dx")?)?));
        params.insert("deltaY".to_owned(), json!(coord(event.get("dy")?)?));
    } else {
        let clicks = event.get("clicks").map_or(Some(0), Value::as_u64)?;
        params.insert("clickCount".to_owned(), json!(clicks.min(3)));
    }
    let typing = if kind == "mousePressed" {
        Typing::Break
    } else {
        Typing::Nothing
    };
    Some(Command {
        method: "Input.dispatchMouseEvent",
        params: Value::Object(params),
        typing,
    })
}

fn key(event: &Value) -> Option<Command> {
    let down = match event.get("type")?.as_str()? {
        "down" => true,
        "up" => false,
        _ => return None,
    };
    let key = name(event.get("key")?)?;
    let code = name(event.get("code")?)?;
    let key_code = event.get("keyCode")?.as_u64().filter(|code| *code < 256)?;
    let mods = mods(event)?;
    let location = event.get("loc").map_or(Some(0), Value::as_u64)?.min(3);
    let typed = match event.get("text") {
        None | Some(Value::Null) => None,
        Some(given) => Some(text(given).filter(|text| text.chars().count() <= 2)?),
    };
    let mut params = Map::new();
    let kind = match (down, &typed) {
        (false, _) => "keyUp",
        (true, Some(_)) => "keyDown",
        (true, None) => "rawKeyDown",
    };
    params.insert("type".to_owned(), json!(kind));
    params.insert("key".to_owned(), json!(key));
    params.insert("code".to_owned(), json!(code));
    params.insert("windowsVirtualKeyCode".to_owned(), json!(key_code));
    params.insert("nativeVirtualKeyCode".to_owned(), json!(key_code));
    params.insert("modifiers".to_owned(), json!(mods));
    params.insert("location".to_owned(), json!(location));
    if let (true, Some(text)) = (down, &typed) {
        params.insert("text".to_owned(), json!(text));
        params.insert("unmodifiedText".to_owned(), json!(text));
    }
    if down && let Some(command) = editing_command(&key, mods) {
        params.insert("commands".to_owned(), json!([command]));
    }
    // Anything that may move the caret, select or change the field otherwise ends the record's
    // run: the record can no longer say what the field holds.
    let typing = match (key.as_str(), &typed) {
        _ if !down => Typing::Nothing,
        ("Backspace", _) if mods & (CONTROL | META | ALT) == 0 => Typing::Backspace,
        (_, Some(text)) if !text.chars().any(char::is_control) => Typing::Text(text.clone()),
        // A modifier or a dead key pressed alone changes nothing in the field yet.
        ("Shift" | "CapsLock" | "Alt" | "AltGraph" | "Control" | "Meta" | "Fn" | "Dead", _) => {
            Typing::Nothing
        }
        _ => Typing::Break,
    };
    Some(Command {
        method: "Input.dispatchKeyEvent",
        params: Value::Object(params),
        typing,
    })
}

/// CDP's modifier bits.
const ALT: u64 = 1;
const CONTROL: u64 = 2;
const META: u64 = 4;
const SHIFT: u64 = 8;

/// On macOS the browser, not the page, turns Command shortcuts into editing: a headless one
/// needs them named (`Input.dispatchKeyEvent`'s `commands`). Only these few.
fn editing_command(key: &str, mods: u64) -> Option<&'static str> {
    if mods & META == 0 {
        return None;
    }
    match (key.to_ascii_lowercase().as_str(), mods & SHIFT != 0) {
        ("a", _) => Some("selectAll"),
        ("z", false) => Some("undo"),
        ("z", true) => Some("redo"),
        ("x", _) => Some("cut"),
        ("c", _) => Some("copy"),
        _ => None,
    }
}

fn coord(value: &Value) -> Option<f64> {
    value
        .as_f64()
        .filter(|value| value.is_finite() && value.abs() <= MAX_COORD)
}

fn mods(event: &Value) -> Option<u64> {
    let mods = event.get("mods").map_or(Some(0), Value::as_u64)?;
    (mods < 16).then_some(mods)
}

fn name(value: &Value) -> Option<String> {
    let name = value.as_str()?;
    (!name.is_empty() && name.chars().count() <= MAX_NAME).then(|| name.to_owned())
}

fn text(value: &Value) -> Option<String> {
    let text = value.as_str()?;
    (text.chars().count() <= MAX_TEXT).then(|| text.to_owned())
}

#[cfg(test)]
#[path = "input_tests.rs"]
mod tests;
