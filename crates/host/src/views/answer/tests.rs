//! The MCP results: the head line, the lines kept to their caps, each screenshot after its
//! size, at most three, none too large, and the size cap leaving the last ones out.

use base64::Engine as _;
use serde_json::{Value, json};

use super::{HUNG, REFUSED, Shown, refused, shown, stopped};
use crate::views::{Outcome, ViewCheckReport, WidthReport};

/// A PNG header for a `width` by `height` image, then `extra` bytes.
pub(crate) fn png(width: u32, height: u32, extra: usize) -> Vec<u8> {
    let mut png = vec![
        0x89, b'P', b'N', b'G', b'\r', b'\n', 0x1a, b'\n', 0, 0, 0, 13,
    ];
    png.extend_from_slice(b"IHDR");
    png.extend_from_slice(&width.to_be_bytes());
    png.extend_from_slice(&height.to_be_bytes());
    png.extend(std::iter::repeat_n(7, extra));
    png
}

fn report(widths: Vec<WidthReport>, lines: &[&str]) -> ViewCheckReport {
    ViewCheckReport {
        outcome: Outcome::Passed,
        lines: lines.iter().map(|line| (*line).to_owned()).collect(),
        widths,
    }
}

fn width(width: u32, png: Option<Vec<u8>>) -> WidthReport {
    WidthReport {
        width,
        height: 900,
        png,
    }
}

fn kinds(result: &Value) -> Vec<String> {
    result["content"]
        .as_array()
        .unwrap()
        .iter()
        .map(|block| match block["type"].as_str().unwrap() {
            "text" => block["text"].as_str().unwrap().to_owned(),
            other => other.to_owned(),
        })
        .collect()
}

#[test]
fn a_shown_page_names_its_title_and_version_then_its_lines_then_each_screenshot() {
    let one = png(668, 900, 3);
    let widths = vec![
        width(668, Some(one.clone())),
        width(900, None),
        width(1280, Some(png(1280, 900, 0))),
    ];
    let result = shown(
        &Shown {
            title: "Chronology".to_owned(),
            version: 2,
            report: report(
                widths,
                &["Two labels overlap: \"1 May\" and \"3 May\".", " "],
            ),
        },
        usize::MAX,
    );
    assert_eq!(result["isError"], json!(false));
    assert_eq!(
        kinds(&result),
        [
            "Shown to the lawyer as Chronology, version 2.",
            "Two labels overlap: \"1 May\" and \"3 May\".",
            "At 668 px wide, 900 px tall:",
            "image",
            "At 1280 px wide, 900 px tall:",
            "image",
        ]
    );
    let image = &result["content"][3];
    assert_eq!(image["mimeType"], json!("image/png"));
    let data = base64::engine::general_purpose::STANDARD
        .decode(image["data"].as_str().unwrap())
        .unwrap();
    assert_eq!(data, one);
}

#[test]
fn lines_and_screenshots_keep_to_their_caps() {
    let long = "x".repeat(400);
    let many: Vec<&str> = std::iter::repeat_n(long.as_str(), 50).collect();
    let widths = (0..5)
        .map(|n| width(600 + n, Some(png(600, 800, 0))))
        .chain([
            width(2000, Some(png(2000, 800, 0))),
            width(10, Some(b"not a png".to_vec())),
        ])
        .collect();
    let result = shown(
        &Shown {
            title: "T".to_owned(),
            version: 1,
            report: report(widths, &many),
        },
        usize::MAX,
    );
    let content = result["content"].as_array().unwrap();
    let lines = content[1]["text"].as_str().unwrap();
    assert_eq!(lines.lines().count(), 40);
    assert!(lines.lines().all(|line| line.chars().count() == 300));
    let images = content
        .iter()
        .filter(|block| block["type"] == "image")
        .count();
    assert_eq!(images, 3);
}

#[test]
fn a_result_over_the_size_cap_drops_its_last_screenshots_first() {
    let big = || Some(png(668, 900, 30_000));
    let widths = vec![width(668, big()), width(900, big()), width(1280, big())];
    let shown_page = Shown {
        title: "T".to_owned(),
        version: 1,
        report: report(widths, &[]),
    };
    let whole = serde_json::to_vec(&shown(&shown_page, usize::MAX))
        .unwrap()
        .len();
    let cut = shown(&shown_page, whole - 1);
    assert_eq!(
        kinds(&cut),
        [
            "Shown to the lawyer as T, version 1.",
            "At 668 px wide, 900 px tall:",
            "image",
            "At 900 px wide, 900 px tall:",
            "image",
        ]
    );
    assert!(serde_json::to_vec(&cut).unwrap().len() < whole);
    assert_eq!(kinds(&shown(&shown_page, 10)).len(), 1);
}

#[test]
fn a_stopped_page_is_an_error_that_says_why_and_what_to_fix() {
    let mut hung = report(vec![width(668, Some(png(668, 900, 0)))], &["Waited 5 s."]);
    hung.outcome = Outcome::Hung;
    let result = stopped(&hung);
    assert_eq!(result["isError"], json!(true));
    assert_eq!(kinds(&result), [HUNG, "Waited 5 s."]);
    let mut no = report(Vec::new(), &[]);
    no.outcome = Outcome::Refused;
    assert_eq!(kinds(&stopped(&no)), [REFUSED]);
    assert_eq!(
        refused("Nope."),
        json!({"content": [{"type": "text", "text": "Nope."}], "isError": true})
    );
}
