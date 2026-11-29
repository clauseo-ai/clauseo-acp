//! The default checker.

use std::sync::Arc;

use super::{NOT_CHECKED_LINE, NoViewChecker, Outcome, ViewCheckRequest, ViewChecker};

#[test]
fn the_default_checker_checks_nothing_and_says_so() {
    let request = ViewCheckRequest {
        html: Arc::from("<p>A</p>"),
        title: "A".to_owned(),
    };
    let report = futures::executor::block_on(NoViewChecker.check(request));
    assert_eq!(report.outcome, Outcome::NotChecked);
    assert_eq!(report.lines, [NOT_CHECKED_LINE]);
    assert_eq!(report.widths, []);
}
