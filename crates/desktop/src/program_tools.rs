//! The host's program tools (`clauseo_host::ProgramTools`, decision record 0063's amendment of
//! 2026-11-30) over `clauseo_agents`' pinned installs: each call builds the agents' config for
//! this platform from the data folder, the firm's npm mirror and the installs' proxy as the
//! network thread last resolved it ([`setup::NetworkSlot`]), as the adapters' installs take
//! them. Each install's children start through a passthrough launcher in a tree of their own,
//! ending with the app, with the inherited environment cleared (each step's is whole, an
//! allowlist of the app's own: `clauseo_agents::install_tool`), and a cancel kills the one
//! running. Nothing here logs a proxy or a path.

use std::path::PathBuf;
use std::sync::{Arc, PoisonError};

use clauseo_agents::{AgentsConfig, Platform, ToolCancel, ToolFailureKind};
use clauseo_host::{HostConfig, ProgramCancel, ProgramFailure, ProgramLaunch, ProgramTools};
use clauseo_process::{Launcher, PassthroughLauncher, SpawnOptions};

use crate::setup;

/// The target of the install's log line: host.log keeps info only from `::lifecycle` targets.
const TARGET: &str = "clauseo_desktop::lifecycle";

/// `config` with the program tools under `data_dir`.
pub(crate) fn with_program_tools(
    config: HostConfig,
    data_dir: PathBuf,
    registry: Option<String>,
    network: setup::NetworkSlot,
) -> HostConfig {
    config.with_program_tools(Arc::new(DesktopTools {
        data_dir,
        registry,
        network,
    }))
}

/// The installs, on this computer.
struct DesktopTools {
    data_dir: PathBuf,
    registry: Option<String>,
    network: setup::NetworkSlot,
}

impl DesktopTools {
    /// The agents' config for this platform; `None` where Clauseo installs nothing.
    fn config(&self) -> Option<AgentsConfig> {
        let platform = Platform::current()?;
        let mut config = AgentsConfig::new(self.data_dir.clone(), platform);
        config.install.registry.clone_from(&self.registry);
        let network = self
            .network
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .agents_network();
        config.install.set_network(network);
        Some(config)
    }
}

/// How an install's children start: a tree of their own that ends with the app, with nothing
/// of the app's environment but what each step passes.
fn install_options() -> SpawnOptions {
    SpawnOptions::new().end_with_parent().clear_env()
}

impl ProgramTools for DesktopTools {
    fn install(&self, tool: &str, cancel: &ProgramCancel) -> Result<(), ProgramFailure> {
        let Some(config) = self.config() else {
            return Err(ProgramFailure::RuntimeMissing);
        };
        let stop = ToolCancel::new();
        let on_cancel = stop.clone();
        cancel.on_cancel(Box::new(move || on_cancel.cancel()));
        let launcher: Arc<dyn Launcher> = Arc::new(PassthroughLauncher::new(install_options()));
        match clauseo_agents::install_tool(&config, tool, launcher, &stop) {
            Ok(()) => {
                tracing::info!(target: TARGET, tool, "a program tool is installed");
                Ok(())
            }
            Err(failure) => {
                tracing::warn!(target: TARGET, tool, detail = %failure.detail, "a program tool's install did not finish");
                Err(match failure.kind {
                    ToolFailureKind::RuntimeMissing => ProgramFailure::RuntimeMissing,
                    ToolFailureKind::Cancelled => ProgramFailure::Cancelled,
                    ToolFailureKind::Unknown | ToolFailureKind::Failed => ProgramFailure::Failed,
                })
            }
        }
    }

    fn launch(&self, tool: &str) -> Option<ProgramLaunch> {
        let launch = clauseo_agents::tool_launch(&self.config()?, tool)?;
        Some(ProgramLaunch {
            program: launch.program,
            args: launch.args,
        })
    }

    fn data_dir(&self, tool: &str) -> PathBuf {
        clauseo_agents::tool_data_dir(&self.data_dir, tool)
    }

    fn remove(&self, tool: &str) -> std::io::Result<()> {
        clauseo_agents::remove_tool(&self.data_dir, tool)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// An install's children get no inherited variable: each step's environment is whole.
    #[test]
    fn an_install_clears_the_inherited_environment() {
        let shown = format!("{:?}", install_options());
        assert!(shown.contains("clear_env: true"), "{shown}");
    }

    /// Every program entry of the host's list names a tool `clauseo_agents` pins, and the
    /// launch of one never installed is none.
    #[test]
    fn each_listed_program_is_one_the_agents_crate_pins() {
        let pinned: Vec<&str> = clauseo_agents::tool_ids().collect();
        let listed = clauseo_host::program_tool_ids();
        assert_eq!(listed.len(), pinned.len());
        for tool in listed {
            assert!(pinned.contains(&tool), "{tool} is listed but not pinned");
        }
        let dir =
            std::env::temp_dir().join(format!("clauseo-desktop-tools-{}", std::process::id()));
        let tools = DesktopTools {
            data_dir: dir.clone(),
            registry: None,
            network: setup::NetworkSlot::default(),
        };
        assert_eq!(tools.launch("eur-lex-mcp-server"), None);
        assert_eq!(
            tools.data_dir("eur-lex-mcp-server"),
            dir.join("agents")
                .join("tools")
                .join("eur-lex-mcp-server")
                .join("data")
        );
    }
}
