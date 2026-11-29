use std::path::Path;

use super::image::{self, MAX_EDGE, Rgba, cut_rows, fit, fit_png, fitted};
use super::lines::{
    COULD_NOT_CHECK, Class, Ending, MAX_LINE, MAX_LINES, Measure, Posted, PostedWidth, clean,
    summarize,
};
use super::widths::{self, HEIGHT, MEASURE, PAGE_EXTRA, PANE, WINDOW, pane_at};
use super::window::{VIEW_CHECK_WINDOW, page_url};
use clauseo_host::views::Outcome;

fn manifest_dir() -> &'static Path {
    Path::new(env!("CARGO_MANIFEST_DIR"))
}

/// A width whose page ran, with `report`.
fn ran(report: Measure) -> PostedWidth {
    PostedWidth {
        started: true,
        ready: true,
        height: 400.0,
        report: Some(report),
        problems: Vec::new(),
    }
}

fn parse(json: &str) -> PostedWidth {
    let posted: Posted = serde_json::from_str(json).unwrap();
    posted.widths.into_iter().next().unwrap()
}

#[test]
fn the_check_pages_post_is_read() {
    let width = parse(
        r#"{"widths":[{"width":668,"started":true,"ready":true,"height":712.4,
        "report":{"width":668,"height":712,"scrollWidth":700,"overlaps":[["1 March","Board"]],
        "offEdge":["Total"],"tiny":["note"],"blank":false},"problems":["A script error: x"]}]}"#,
    );
    assert_eq!(width.class(), Class::Ran);
    assert_eq!(width.height_px(), 712);
    let report = width.report.unwrap();
    assert_eq!(
        report.overlaps,
        [("1 March".to_owned(), "Board".to_owned())]
    );
    assert_eq!(report.off_edge, ["Total"]);
    assert_eq!(report.tiny, ["note"]);
    assert!((report.scroll_width - 700.0).abs() < f64::EPSILON);
}

#[test]
fn a_post_missing_fields_reads_as_not_started() {
    assert_eq!(parse(r#"{"widths":[{}]}"#).class(), Class::NotStarted);
    assert_eq!(
        parse(r#"{"widths":[{"started":true}]}"#).class(),
        Class::Hung
    );
    let blank = parse(r#"{"widths":[{"started":true,"ready":true,"report":{"blank":true}}]}"#);
    assert_eq!(blank.class(), Class::Blank);
    let empty: Posted = serde_json::from_str("{}").unwrap();
    assert!(empty.widths.is_empty());
}

#[test]
fn a_clean_page_passes_with_one_line() {
    let seen = [
        (668, ran(Measure::default())),
        (358, ran(Measure::default())),
    ];
    let (outcome, lines) = summarize(&seen, Ending::Posted);
    assert_eq!(outcome, Outcome::Passed);
    assert_eq!(lines, ["No layout problems at 668 and 358 px."]);
}

#[test]
fn findings_become_plain_lines_merged_across_widths() {
    let wide = Measure {
        scroll_width: 712.0,
        overlaps: vec![("1 March".to_owned(), "Board meeting".to_owned())],
        tiny: vec!["footnote".to_owned()],
        ..Measure::default()
    };
    let narrow = Measure {
        overlaps: vec![("1 March".to_owned(), "Board meeting".to_owned())],
        off_edge: vec!["Total due".to_owned()],
        ..Measure::default()
    };
    let mut first = ran(wide);
    first.problems = vec!["A script error: x is not defined.".to_owned()];
    let mut second = ran(narrow);
    second.problems = vec![
        "A script error: x is not defined.".to_owned(),
        "The page tried to reach the network; pages have none.".to_owned(),
    ];
    let seen = [(668, first), (358, second), (1280, ran(Measure::default()))];
    let (outcome, lines) = summarize(&seen, Ending::Posted);
    assert_eq!(outcome, Outcome::Passed);
    assert_eq!(
        lines,
        [
            "A script error: x is not defined.",
            "The page tried to reach the network; pages have none.",
            "At 668 px the page is 712 px wide, so it scrolls sideways.",
            "At 668 and 358 px labels overlap: \u{201c}1 March\u{201d} and \u{201c}Board meeting\u{201d}.",
            "At 668 px text is smaller than 11 px: \u{201c}footnote\u{201d}.",
            "At 358 px text runs past the page's edge: \u{201c}Total due\u{201d}.",
        ]
    );
}

#[test]
fn a_page_as_wide_as_its_width_does_not_scroll() {
    let seen = [(
        668,
        ran(Measure {
            scroll_width: 668.4,
            ..Measure::default()
        }),
    )];
    let (_, lines) = summarize(&seen, Ending::Posted);
    assert_eq!(lines, ["No layout problems at 668 px."]);
}

#[test]
fn a_page_that_never_said_ready_hung() {
    let hung = PostedWidth {
        started: true,
        ..PostedWidth::default()
    };
    let (outcome, lines) = summarize(&[(668, hung)], Ending::Posted);
    assert_eq!(outcome, Outcome::Hung);
    assert_eq!(lines.len(), 1);
    assert!(lines[0].starts_with("At 668 px the page didn't finish loading within 5 seconds"));
}

#[test]
fn a_page_that_went_silent_hung() {
    let (outcome, lines) = summarize(&[(668, ran(Measure::default()))], Ending::Silent(358));
    assert_eq!(outcome, Outcome::Hung);
    assert!(lines[0].starts_with("At 358 px the page didn't finish loading"));
}

#[test]
fn a_blank_page_is_refused() {
    let blank = ran(Measure {
        blank: true,
        ..Measure::default()
    });
    let (outcome, lines) = summarize(&[(668, blank)], Ending::Posted);
    assert_eq!(outcome, Outcome::Refused);
    assert!(lines[0].starts_with("At 668 px the page shows nothing"));
}

/// A check that could not run refuses the page: only the host's `NoViewChecker` shows one
/// unchecked.
#[test]
fn a_check_that_never_started_refuses_the_page() {
    for (seen, ending) in [
        (Vec::new(), Ending::Posted),
        (Vec::new(), Ending::NotStarted),
        (vec![(668, PostedWidth::default())], Ending::Posted),
    ] {
        let (outcome, lines) = summarize(&seen, ending);
        assert_eq!(outcome, Outcome::Refused);
        assert_eq!(lines, [COULD_NOT_CHECK]);
    }
}

#[test]
fn a_later_width_whose_frame_never_started_is_left_out() {
    let seen = [
        (668, ran(Measure::default())),
        (358, PostedWidth::default()),
    ];
    let (outcome, lines) = summarize(&seen, Ending::Posted);
    assert_eq!(outcome, Outcome::Passed);
    assert_eq!(lines, ["No layout problems at 668 px."]);
}

#[test]
fn a_ready_page_with_no_measure_says_so() {
    let mut unmeasured = ran(Measure::default());
    unmeasured.report = None;
    let (outcome, lines) = summarize(&[(668, unmeasured)], Ending::Posted);
    assert_eq!(outcome, Outcome::Passed);
    assert_eq!(lines, ["At 668 px the page's layout couldn't be measured."]);
}

#[test]
fn the_pages_strings_are_cleaned_and_cut() {
    assert_eq!(clean("  a\n\tb\u{0}  c ", 300), "a b c");
    assert_eq!(clean("abcdef", 4), "abc\u{2026}");
    assert_eq!(clean("\u{e9}\u{e9}\u{e9}", 3), "\u{e9}\u{e9}\u{e9}");
    let label = "x".repeat(60);
    let seen = [(
        668,
        ran(Measure {
            tiny: vec![label],
            ..Measure::default()
        }),
    )];
    let (_, lines) = summarize(&seen, Ending::Posted);
    let quoted = format!("\u{201c}{}\u{2026}\u{201d}", "x".repeat(39));
    assert_eq!(
        lines,
        [format!("At 668 px text is smaller than 11 px: {quoted}.")]
    );
    let mut long = ran(Measure::default());
    long.problems = vec!["y".repeat(400)];
    let (_, lines) = summarize(&[(668, long)], Ending::Posted);
    assert_eq!(lines[0].chars().count(), MAX_LINE);
}

#[test]
fn at_most_forty_lines_the_last_counting_the_rest() {
    let mut many = ran(Measure::default());
    many.problems = (0..60).map(|n| format!("Problem {n}.")).collect();
    let (_, lines) = summarize(&[(668, many)], Ending::Posted);
    assert_eq!(lines.len(), MAX_LINES);
    assert_eq!(lines[MAX_LINES - 2], "Problem 38.");
    assert_eq!(lines[MAX_LINES - 1], "And 21 more findings like these.");
    let mut exactly = ran(Measure::default());
    exactly.problems = (0..40).map(|n| format!("Problem {n}.")).collect();
    let (_, lines) = summarize(&[(668, exactly)], Ending::Posted);
    assert_eq!(lines.len(), MAX_LINES);
    assert_eq!(lines[MAX_LINES - 1], "Problem 39.");
}

#[test]
fn the_widths_are_inline_pane_and_window() {
    assert_eq!(widths::widths(), [668, 512, 1280]);
    assert_eq!(pane_at(1000), 440);
    assert_eq!(pane_at(2000), 640);
    assert_eq!(f64::from(WINDOW), crate::window_size::WINDOW_SIZE.0);
}

/// The value `tokens-parts.css` gives `name`, as written (`540px`, `clamp(...)`).
fn token(css: &str, name: &str) -> String {
    let start = css.find(&format!("{name}:")).unwrap() + name.len() + 1;
    let end = start + css[start..].find(';').unwrap();
    css[start..end].trim().to_owned()
}

/// The widths copy the UI's tokens: a change there fails here until both agree.
#[test]
fn the_widths_are_the_ui_tokens() {
    let css = std::fs::read_to_string(
        manifest_dir().join("../../ui/components/src/styles/tokens-parts.css"),
    )
    .unwrap();
    assert_eq!(token(&css, "--measure"), format!("{MEASURE}px"));
    assert_eq!(token(&css, "--page-extra"), format!("{PAGE_EXTRA}px"));
    let (floor, share, ceiling) = PANE;
    assert_eq!(
        token(&css, "--pane-w-view"),
        format!("clamp({floor}px, {share}vw, {ceiling}px)")
    );
}

fn solid(width: u32, height: u32, rgba: [u8; 4]) -> Rgba {
    Rgba {
        width,
        height,
        pixels: rgba.repeat(usize::try_from(width * height).unwrap()),
    }
}

#[test]
fn an_image_is_fitted_to_the_long_edge() {
    assert_eq!(fitted(1336, 2400, MAX_EDGE), (873, 1568));
    assert_eq!(fitted(2560, 2400, MAX_EDGE), (1568, 1470));
    assert_eq!(fitted(1568, 10, MAX_EDGE), (1568, 10));
    assert_eq!(fitted(100, 50, MAX_EDGE), (100, 50));
    assert_eq!(fitted(20_000, 1, MAX_EDGE), (1568, 1));
    assert_eq!(fitted(0, 0, MAX_EDGE), (0, 0));
}

#[test]
fn scaling_averages_the_pixels_it_covers() {
    let mut image = solid(4, 2, [0, 0, 0, 255]);
    // The right half white.
    for row in 0..2 {
        for column in 2..4 {
            let at = (row * 4 + column) * 4;
            image.pixels[at..at + 3].copy_from_slice(&[255, 255, 255]);
        }
    }
    let half = fit(image, 2);
    assert_eq!((half.width, half.height), (2, 1));
    assert_eq!(half.pixels, [0, 0, 0, 255, 255, 255, 255, 255]);
    let grey = fit(solid(3, 3, [10, 20, 30, 255]), 2);
    assert_eq!((grey.width, grey.height), (2, 2));
    assert!(
        grey.pixels
            .chunks(4)
            .all(|pixel| pixel == [10, 20, 30, 255])
    );
}

#[test]
fn rows_are_cut_to_the_pages_share() {
    let tall = solid(10, 2400, [1, 2, 3, 255]);
    let cut = cut_rows(tall.clone(), 300, HEIGHT);
    assert_eq!((cut.width, cut.height), (10, 600));
    assert_eq!(cut.pixels.len(), 10 * 600 * 4);
    assert_eq!(cut_rows(tall.clone(), 0, HEIGHT), tall);
    assert_eq!(cut_rows(tall.clone(), 5000, HEIGHT), tall);
    assert_eq!(cut_rows(solid(1, 10, [0; 4]), 1, 10_000).height, 1);
}

#[test]
fn a_png_round_trips_fitted() {
    let big = solid(3000, 400, [200, 30, 30, 255]);
    let png = image::encode(&big).unwrap();
    let out = fit_png(&png, 0, HEIGHT).unwrap();
    let back = image::decode(&out).unwrap();
    assert_eq!((back.width, back.height), (1568, 209));
    assert!(
        back.pixels
            .chunks(4)
            .all(|pixel| pixel == [200, 30, 30, 255])
    );
    assert_eq!(fit_png(b"not a png", 0, HEIGHT), None);
    assert_eq!(fit_png(&[], 0, HEIGHT), None);
}

#[test]
fn an_rgb_png_reads_as_opaque_rgba() {
    let mut out = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut out, 2, 1);
        encoder.set_color(png::ColorType::Rgb);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().unwrap();
        writer.write_image_data(&[1, 2, 3, 4, 5, 6]).unwrap();
        writer.finish().unwrap();
    }
    let read = image::decode(&out).unwrap();
    assert_eq!(read.pixels, [1, 2, 3, 255, 4, 5, 6, 255]);
}

#[test]
fn the_check_page_is_on_this_platforms_form_of_the_scheme() {
    // a check's 32 hex digits, made up
    let check = "0a".repeat(16);
    let url = tauri::Url::parse(&page_url(&check)).unwrap();
    assert!(crate::navigation::allowed(&url, None), "{url}");
    if cfg!(windows) {
        assert_eq!(
            url.as_str(),
            format!("https://clauseo-page.localhost/check/{check}")
        );
    } else {
        assert_eq!(
            url.as_str(),
            format!("clauseo-page://localhost/check/{check}")
        );
    }
}

/// No capability names the check window, or a pattern that would match it, so its pages can
/// call no command.
#[test]
fn no_capability_grants_the_check_window() {
    let dir = manifest_dir().join("capabilities");
    let mut read = 0;
    for entry in std::fs::read_dir(&dir).unwrap() {
        let path = entry.unwrap().path();
        let text = std::fs::read_to_string(&path).unwrap();
        let capability: serde_json::Value = serde_json::from_str(&text).unwrap();
        for key in ["windows", "webviews"] {
            for label in capability[key].as_array().into_iter().flatten() {
                let label = label.as_str().unwrap();
                assert!(
                    label != VIEW_CHECK_WINDOW && !label.contains('*') && !label.contains('?'),
                    "{} grants {label}",
                    path.display()
                );
            }
        }
        assert!(!text.contains(VIEW_CHECK_WINDOW), "{}", path.display());
        read += 1;
    }
    assert!(read > 0, "no capability file was read");
}

#[test]
fn a_hung_views_process_is_ended_only_when_it_is_its_own() {
    use super::hung::endable;
    assert!(endable(4242, &[Some(17), Some(18)]));
    assert!(endable(4242, &[]), "no other window");
    assert!(
        !endable(4242, &[Some(17), None]),
        "another window's process unknown: it may be this one"
    );
    assert!(!endable(4242, &[None]));
    assert!(
        !endable(17, &[Some(17), None]),
        "the main window's process is never ended"
    );
    assert!(!endable(0, &[]), "pid 0 is the process group");
    assert!(!endable(-1, &[]), "-1 is every process the app may signal");
}

/// Every way the desktop fails to check a page refuses it: the report it gives when it has no
/// token or window, or its task ended without a report.
#[test]
fn a_check_the_desktop_could_not_run_refuses_the_page() {
    let report = super::could_not_check();
    assert_eq!(report.outcome, Outcome::Refused);
    assert_eq!(report.lines, [COULD_NOT_CHECK]);
    assert_eq!(report.widths.len(), 0);
    let source = std::fs::read_to_string(manifest_dir().join("src/view_check.rs")).unwrap();
    assert!(
        !source.contains("Outcome::NotChecked"),
        "the desktop never reports NotChecked"
    );
}

/// A retired window has its process ended first, while the window can still name it.
#[test]
fn a_check_window_is_retired_process_first() {
    let order = std::cell::RefCell::new(Vec::new());
    futures::executor::block_on(super::window::retire(
        async { order.borrow_mut().push("end") },
        || order.borrow_mut().push("destroy"),
    ));
    assert_eq!(order.into_inner(), ["end", "destroy"]);
}

/// The check window's drop retires it whatever ended the check (done, hung, timed out,
/// cancelled, the task aborted), not only a page that went silent.
#[test]
fn every_drop_of_the_check_window_ends_its_process() {
    let window = std::fs::read_to_string(manifest_dir().join("src/view_check/window.rs")).unwrap();
    let drop_at = window
        .find("impl<R: Runtime> Drop for CheckWindow<R>")
        .unwrap();
    let body = &window[drop_at..drop_at + window[drop_at..].find("\n}\n").unwrap()];
    assert!(
        body.contains("retire(super::hung::end(&app, &window)"),
        "{body}"
    );
    let check = std::fs::read_to_string(manifest_dir().join("src/view_check.rs")).unwrap();
    assert!(
        !check.contains("hung::end("),
        "the check never ends a process itself"
    );
    assert!(check.contains("window::wait_retired(app).await;"));
}

/// A new check waits for the last window's retirement, up to its limit.
#[test]
fn a_new_check_waits_for_the_last_window_to_go() {
    use std::time::Duration;
    let mut looks = 0;
    let gone = futures::executor::block_on(super::window::wait_until(
        || {
            looks += 1;
            looks == 3
        },
        Duration::from_millis(100),
        Duration::from_millis(1),
    ));
    assert!(gone);
    assert_eq!(looks, 3);
    let never = futures::executor::block_on(super::window::wait_until(
        || false,
        Duration::from_millis(5),
        Duration::from_millis(1),
    ));
    assert!(!never);
}
