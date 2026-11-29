//! A program tool's reference (`clauseo-tool:<tool>`) resolved for one session, through the wired
//! `ProgramTools::launch` (`lawyer.rs`).

use crate::config::program_tools::referenced;

/// Resolves each program tool's reference in `references` through `tools`: its program, and its
/// leading arguments as text. One not installed, or with a path that is not UTF-8, stays
/// unresolved, so [`servers`] leaves it out.
pub(super) fn programs(
    secrets: &mut super::McpSecrets,
    tools: Option<&dyn crate::ProgramTools>,
    references: Vec<String>,
) {
    let Some(tools) = tools else {
        return;
    };
    for command in references {
        let Some(launch) = referenced(&command).and_then(|tool| tools.launch(tool)) else {
            continue;
        };
        let args: Option<Vec<String>> = launch
            .args
            .iter()
            .map(|arg| arg.to_str().map(str::to_owned))
            .collect();
        if let Some(args) = args {
            secrets.commands.insert(command.clone(), launch.program);
            secrets.program_args.insert(command, args);
        }
    }
}
