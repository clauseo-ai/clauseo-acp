//! Workspace automation: `cargo xtask check [--quick [--no-dependents]] [--skip-ui] [--no-tests]`,
//! `cargo xtask setup [--binaries] [--only <tool>]... | --list`,
//! `cargo xtask buildtime [rust|web|all|worktree] [--runs N] [--json]`, `cargo xtask mutants`,
//! `cargo xtask python-runtime {check,bump,build}` and `cargo xtask notices {check,write}`.
//!
//! For people and agents:
//! - Add an external step: one `ToolStep` in `steps/plan.rs`, or `steps/policy.rs` for a
//!   repo-policy tool. Its `parse` turns the output into findings.
//! - Add a static check: a new file in `src/checks/` with a `StaticCheck`, plus one line in
//!   `checks::ALL`. Its `run` returns an `Inspection` that counts what it inspected (zero fails),
//!   and its planted cases go in one `checks::planted::cases!` list.
//! - Pin a tool: one `Tool` in `setup::TOOLS` for a cargo crate, else one `Binary` in
//!   `setup::BINARIES`.
//! - `setup` prints a `Binary`'s install command; `setup --binaries` also runs it. `setup --only
//!   <tool>`, repeatable, sets up only the named `Tool`s and `Binary`s. `setup --list` prints
//!   every pin; its format is written out once, in the doc of the `list` field below.
//! - Budgets live in `budgets.toml` at the repo root; `budgets.rs` reads them for the check and for
//!   `buildtime`.
//! - Failures print as `path:line: what`, then `    fix: ...`. A failure with no location prints
//!   the tool's output once, then a `fix:` line.
//! - Live tool output appears only when stdout is a terminal. Otherwise a passing tool prints its
//!   header and our findings only.
//! - Only `process.rs` starts processes and only `output.rs` prints. Keep it that way. Every
//!   command gets a time limit in `Cmd::new`; `process.rs` says how its tree is stopped. The one
//!   clock read (`clock.rs`) and the one `Command::spawn` (`spawn` in `process.rs`) carry
//!   `#[expect(clippy::disallowed_methods, reason = "...")]`.
//! - Two subcommands are hidden from `--help`: `process-leader`, the leader `process.rs` starts
//!   on Unix, and `process-test`, which `xtask/tests/process.rs` runs.
//! - `buildtime web` runs `node ui/app/scripts/buildtime.mjs`, which times the
//!   `ui/app/package.json` scripts with Node's own clock and prints JSON (the contract is in
//!   `buildtime/web.rs`); xtask computes the statistics and judges them against budgets.
//! - Frozen, as AGENTS.md says: no new checks. Two exceptions, approved by Rohan 2026-11-03:
//!   `check --skip-ui`, which `.github/scripts/pre-push.sh` passes on a branch with no ui change
//!   and CI never passes; and `--quick` adding clauseo-fake_agent when a selected package's
//!   tests run it (`changes::built_for_tests`). A third, approved by Rohan 2026-11-04:
//!   `check --no-tests`, which `.github/scripts/pre-push.sh` always passes so that a push runs
//!   the format, lint, typecheck and build steps only, and CI never passes. A fourth, approved
//!   by Rohan 2026-11-09: `check --quick --no-dependents`, which `.github/scripts/pre-push.sh`
//!   always passes so that a push lints the changed packages and not their dependents, and CI
//!   never passes. A fifth, approved by the orchestrator 2026-11-11: the local merge train's fast
//!   lane runs `check --quick` on Linux for a batch whose diff is ui-only (no path a Rust test
//!   reads); every other CI run is a full `check`. A sixth, approved by the orchestrator
//!   2026-11-12: the `unix-paths` static check (`checks/unix_paths.rs`), after three PRs failed
//!   only on the Windows gate over a Unix absolute path in a test.
//! - `python-runtime` checks, bumps and builds Clauseo's pinned Python runtime from
//!   `python-runtime/lock.toml` (`python_runtime.rs` says how). It is not a check of
//!   `cargo xtask check`: its offline lock check runs there as the xtask test `real_lock_passes`.
//! - `notices` checks offline, or rewrites, the app's third-party notices (`notices.rs` says
//!   how). Like `python-runtime`'s, its check runs in `cargo xtask check` only as the xtask test
//!   `real_notices_pass`.
//! - `mutants` runs cargo-mutants on the diff against origin/main and reads its `outcomes.json`
//!   (`mutants/outcomes.rs`); exclusions live in `.cargo/mutants.toml`, each with its reason.

mod budgets;
mod buildtime;
mod changes;
mod check;
mod checks;
mod clock;
mod fix;
mod mutants;
mod notices;
mod output;
mod parse;
mod process;
mod python_runtime;
#[cfg(test)]
mod scratch;
mod setup;
mod steps;
mod violation;
mod workspace;
mod write;

use clap::{Parser, Subcommand};
use std::process::ExitCode;

/// Workspace automation for Clauseo.
#[derive(Parser)]
#[command(name = "xtask", bin_name = "cargo xtask")]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Run fmt, the static checks, clippy, the ui steps and nextest. Failures print as
    /// `path:line: what` and `fix:`.
    Check {
        /// Only check packages changed since `git merge-base HEAD origin/main`, and their
        /// dependents.
        #[arg(long)]
        quick: bool,
        /// Skip the eight ui steps (pnpm install, typecheck, lint, format, tests, build); the
        /// summary marks each `(skipped: --skip-ui)`. `.github/scripts/pre-push.sh` passes it
        /// when the pushed branch changes no ui path (`changes.sh` prints `ui=false`). CI never
        /// passes it.
        #[arg(long)]
        skip_ui: bool,
        /// Skip the five test steps (nextest, nextest-specta, doctest, vitest, playwright-unit);
        /// the summary marks each `(skipped: --no-tests)`. Format, lint, typecheck and build
        /// steps still run. `.github/scripts/pre-push.sh` always passes it; CI never does.
        #[arg(long)]
        no_tests: bool,
        /// With `--quick`: only the changed packages, without their dependents; the summary says
        /// so. Needs `--quick`. `.github/scripts/pre-push.sh` always passes it; CI never does.
        #[arg(long, requires = "quick")]
        no_dependents: bool,
    },
    /// Install the pinned cargo tools (`cargo install --locked <tool> --version <version>`), print
    /// how to install gitleaks and lefthook, and check their versions against the pins. `--only`
    /// narrows all of this to the named tools; `--list` does none of it and prints the pins.
    Setup {
        /// Also install the selected binaries (gitleaks and lefthook unless `--only` narrows them)
        /// where the version check fails, then check again.
        ///
        /// A binary already at its pin is left alone. On macOS and Linux the release asset is
        /// moved into `CARGO_HOME/bin` only if its sha256 matches the pin; on Windows winget runs.
        /// A failed install fails setup with a fix line. Versions are checked either way.
        #[arg(long)]
        binaries: bool,
        /// Set up only this pinned tool, named as `setup` prints it (`cargo-nextest`,
        /// `gitleaks`, ...). Repeat it to name more. An unknown name fails before any install.
        #[arg(long, value_name = "TOOL")]
        only: Vec<String>,
        /// Print every pin and install and check nothing. Takes no other flag.
        ///
        /// `--list` (or `--list=text`) prints one line per pin, fields separated by tabs:
        /// `tool<TAB><name><TAB><version>` for each pinned cargo tool, then
        /// `binary<TAB><name><TAB><version><TAB><os><TAB><arch><TAB><sha256><TAB><url>` for each
        /// pinned release asset of gitleaks and lefthook, on every OS and arch, Windows included.
        /// `os` and `arch` are as in Rust's `std::env::consts`, `sha256` is lowercase hex, and
        /// `url` is the asset's download URL, whose last part is its file name.
        ///
        /// `--list=json` prints one JSON object: `{"tools": [{"name", "version", "bin_sha256":
        /// [{"os", "arch", "sha256"}, ...]}, ...], "binaries": [{"name", "version", "os", "arch",
        /// "sha256", "asset", "url"}, ...]}`, the same pins in the same order, with `asset` the
        /// file name. A tool's `bin_sha256` holds the sha256 of the prebuilt binary
        /// taiki-e/install-action installs, per OS and arch; the text leaves it out.
        ///
        /// Scripts read `--list=json`: its keys are only ever added, never renamed, moved or
        /// removed, so a reader ignores keys it does not know. The text is for people and may
        /// change. Check the exit code before reading stdout: when it fails, it prints nothing on
        /// stdout and says why on stderr.
        #[arg(
            long,
            value_name = "FORMAT",
            num_args = 0..=1,
            require_equals = true,
            default_missing_value = "text",
            exclusive = true
        )]
        list: Option<setup::ListFormat>,
    },
    /// Time the build loop against `budgets.toml`: the Rust half, the web half, both (the
    /// default), or a fresh worktree end to end (`worktree`, not part of `all`).
    Buildtime {
        /// What to time.
        #[arg(default_value = "all")]
        part: buildtime::Part,
        /// Timed runs per probe, after one warm-up run.
        #[arg(long, default_value_t = 5, value_parser = clap::value_parser!(u32).range(1..))]
        runs: u32,
        /// Print one JSON object on stdout instead of the table.
        #[arg(long)]
        json: bool,
    },
    /// Mutation-test the lines changed since `git merge-base HEAD origin/main` with cargo-mutants
    /// (settings in `.cargo/mutants.toml`). Each missed mutant fails as `path:line: what` and
    /// `fix:`. A run is capped at 20 minutes.
    Mutants,
    /// Check offline, or rewrite, the app's third-party notices
    /// (ui/app/src/settings/notices/third-party-notices.txt).
    Notices {
        #[command(subcommand)]
        action: notices::Action,
    },
    /// Check, bump or build Clauseo's pinned Python runtime (python-runtime/lock.toml).
    PythonRuntime {
        #[command(subcommand)]
        action: python_runtime::Action,
    },
    /// The leader `process.rs` starts on Unix: stops the process groups it is told about when
    /// its stdin closes.
    #[cfg(unix)]
    #[command(hide = true)]
    ProcessLeader,
    /// Runs `sh -c <script>` through the process door, for `xtask/tests/process.rs`.
    #[command(hide = true)]
    ProcessTest {
        output: process::TestOutput,
        script: String,
    },
}

fn main() -> ExitCode {
    match Cli::parse().command {
        Commands::Check {
            quick,
            skip_ui,
            no_tests,
            no_dependents,
        } => {
            let root = workspace::workspace_root();
            let ctx = workspace::Context {
                members: workspace::load(&root),
                root: root.clone(),
                load_resolved_graph: true,
            };
            let ci = check::is_ci(std::env::var("CI").ok().as_deref());
            let mut exec = |cmd: &process::Cmd, on_output: &mut dyn FnMut(&[u8])| {
                process::capture(cmd, &root, on_output)
            };
            let flags = check::Flags {
                quick: check::Quick::from_flags(quick, no_dependents),
                skip_ui,
                no_tests,
            };
            check::run(&ctx, flags, ci, &mut exec, &mut process::run_quiet)
        }
        Commands::Setup {
            list: Some(format), ..
        } => setup::list(
            &mut output::Printer::stdout(),
            &mut output::Printer::stderr(),
            format,
        ),
        Commands::Setup { binaries, only, .. } => setup::run(
            &workspace::workspace_root(),
            setup::Selection::of(&only),
            binaries,
            &mut process::run,
        ),
        Commands::Buildtime { part, runs, json } => {
            buildtime::run(&workspace::workspace_root(), part, runs, json)
        }
        Commands::Mutants => mutants::run(&workspace::workspace_root()),
        Commands::Notices { action } => notices::run(&workspace::workspace_root(), action),
        Commands::PythonRuntime { action } => {
            python_runtime::run(&workspace::workspace_root(), action)
        }
        #[cfg(unix)]
        Commands::ProcessLeader => process::lead(),
        Commands::ProcessTest { output, script } => process::test_mode(output, &script),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_dependents_needs_quick() {
        let Err(error) = Cli::try_parse_from(["xtask", "check", "--no-dependents"]) else {
            panic!("--no-dependents without --quick parsed");
        };
        assert_eq!(
            error.kind(),
            clap::error::ErrorKind::MissingRequiredArgument
        );
        assert!(error.to_string().contains("--quick"), "{error}");
    }

    #[test]
    fn no_dependents_parses_with_quick() {
        let cli = Cli::try_parse_from(["xtask", "check", "--quick", "--no-dependents"]);
        assert!(matches!(
            cli.map(|cli| cli.command),
            Ok(Commands::Check {
                quick: true,
                no_dependents: true,
                ..
            })
        ));
    }
}
