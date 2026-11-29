//! The widths a view is checked at, and the check window's height. The UI's CSS is their home;
//! these copy it, and a test reads `ui/components/src/styles/tokens-parts.css` and fails when
//! they disagree (`tests.rs`).

/// `--measure` (540 px): the reading column.
pub(super) const MEASURE: u32 = 540;

/// `--page-extra` (128 px): the turned page's 64 px either side of the measure.
pub(super) const PAGE_EXTRA: u32 = 128;

/// `--pane-w-view`'s floor, share of the window and ceiling: `clamp(440px, 40vw, 640px)`, the
/// wall while Open beside puts a view in it (the room widens the wall to it).
pub(super) const PANE: (u32, u32, u32) = (440, 40, 640);

/// The window a view is expanded into: `main`'s opening width (`window_size::WINDOW_SIZE`).
pub(super) const WINDOW: u32 = 1280;

/// The widths, in the order they are checked: inline in the thread (`--measure` +
/// `--page-extra`, 668 px), then beside in the pane at the opening window's width (512 px),
/// then expanded to that window (1280 px). The inline width first: it is where the lawyer sees
/// the view, and a page that hangs there is not tried again.
pub(super) const fn widths() -> [u32; 3] {
    [MEASURE + PAGE_EXTRA, pane_at(WINDOW), WINDOW]
}

/// `--pane-w-view` in a window `window` px wide: 40% of it, between 440 and 640, rounded down.
pub(super) const fn pane_at(window: u32) -> u32 {
    let (floor, share, ceiling) = PANE;
    let wide = window * share / 100;
    if wide < floor {
        floor
    } else if wide > ceiling {
        ceiling
    } else {
        wide
    }
}

/// The check window's height in CSS px: the most of a page a screenshot shows. A taller page is
/// cut there; its height is still reported.
pub(super) const HEIGHT: u32 = 1200;
