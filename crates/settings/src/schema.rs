//! The settings schema: [`Settings`], its sections and their value types.
//!
//! `settings.json` and every `policy.json` have this shape. M2 adds sections; it never moves a
//! key. [`json_schema`] gives the JSON Schema, for tests and docs only: `Effective::load` never
//! builds it.

mod mcp;
#[cfg(test)]
mod tests;
pub use mcp::{KeychainRef, McpServerLaunch, McpTransport, McpValue, Saved};

use crate::ui::UiPatch;
use schemars::{JsonSchema, Schema, SchemaGenerator, json_schema};
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::collections::BTreeMap;
use std::path::PathBuf;

/// The top-level keys of `settings.json`, each an object.
pub(crate) const SECTIONS: [&str; 13] = [
    "matters", "agents", "mcp", "ui", "tools", "privacy", "update", "plans", "install", "skills",
    "sandbox", "network", "browser",
];

/// Every setting, as `Effective::settings` gives it: the defaults, then `settings.json`, then
/// the policy layer.
// Serialize only, for `settings_get`: the one way to read settings is `Effective::load`, which
// checks agent commands, warns and applies policy. (A `///` line here would move the schema.)
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(default)]
pub struct Settings {
    /// Where matters live.
    pub matters: MattersSettings,
    /// The agents Clauseo can launch, by id. Empty by default.
    pub agents: BTreeMap<String, AgentLaunch>,
    /// The MCP servers a lawyer can turn on for their agents' sessions.
    pub mcp: McpSettings,
    /// How the app looks. The webview changes these only through a `UiPatch`.
    pub ui: UiSettings,
    /// Clauseo's own tools an agent may use. Read at start-up; a change applies after a restart.
    pub tools: ToolsSettings,
    /// What Clauseo may count and send about its own use (decision record 0036).
    pub privacy: PrivacySettings,
    /// How Clauseo updates itself (task R23).
    pub update: UpdateSettings,
    /// Each agent's firm plan, by agent id (decision record 0048). Empty by default.
    pub plans: BTreeMap<String, Plan>,
    /// Where agent installs come from in a firm (decision record 0048).
    pub install: InstallSettings,
    /// The extra skill packs Clauseo may load (decision record 0040).
    pub skills: SkillsSettings,
    /// Whether the firm requires the agent sandbox, and what runs without it (decision record
    /// 0051).
    pub sandbox: SandboxSettings,
    /// The firm's network: its proxy, CA files and allowed domains (decision record 0051).
    pub network: NetworkSettings,
    /// What the firm allows Clauseo's browser beyond its browser policy.
    pub browser: BrowserSettings,
}

/// The `matters` section.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(default)]
pub struct MattersSettings {
    /// The folder new matters go in, as an absolute path. When absent: `Documents/Clauseo`, or,
    /// with `CLAUSEO_DATA_DIR` set, `<data dir>-matters` beside the data folder.
    pub default_location: Option<PathBuf>,
}

/// How to start one agent. `process` and `host` launch it; this crate only reads it.
// Its `Debug` (below) names each variable but shows no value: a reader adds the stored API key
// to a copy (decision record 0048, ruling 5), and no key reaches a log, an error or a `Debug`.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AgentLaunch {
    /// The program, as an absolute path.
    pub command: String,
    /// Its arguments.
    #[serde(default)]
    pub args: Vec<String>,
    /// Variables added to its environment. Never a secret: keys go in the OS keychain.
    #[serde(default)]
    pub env: BTreeMap<String, String>,
}

impl std::fmt::Debug for AgentLaunch {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let env: BTreeMap<&str, &str> = self
            .env
            .keys()
            .map(|name| (name.as_str(), "[redacted]"))
            .collect();
        f.debug_struct("AgentLaunch")
            .field("command", &self.command)
            .field("args", &self.args)
            .field("env", &env)
            .finish()
    }
}

/// One agent's firm plan (`plans.<id>`): a gateway or a cloud provider instead of the plan
/// login. A security key: a policy source that cannot be read leaves no plan at all, so no
/// endpoint the lawyer chose stands in for the firm's (decision record 0048).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Plan {
    /// The firm's gateway: an `https` URL with a host, and no user name, password, query or
    /// fragment.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub endpoint: Option<String>,
    /// Whose service the plan uses.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub provider: Option<PlanProvider>,
    /// Extra variables for the agent. A name holding `KEY`, `TOKEN`, `SECRET` or `PASSWORD`,
    /// in any case, is refused: secrets stay with IT's own tools and the OS keychain.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub env: BTreeMap<String, String>,
}

/// Whose service a firm plan uses.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum PlanProvider {
    /// Anthropic's API, or a gateway that speaks it.
    Anthropic,
    /// Amazon Bedrock.
    Bedrock,
    /// Google Vertex AI.
    Vertex,
}

/// The `install` section: where agent installs come from in a firm. Both keys are security
/// keys: a policy source that cannot be read leaves both unset, so installs use the pinned
/// public hosts with their integrity checks.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(default)]
pub struct InstallSettings {
    /// An offline bundle folder, as an absolute path. Unset by default.
    pub bundle: Option<PathBuf>,
    /// A firm npm mirror: an `https` URL with a host, and no user name, password, query or
    /// fragment. Unset by default.
    pub registry: Option<String>,
}

/// The `sandbox` section (decision record 0051). Both keys are security keys: a policy source
/// that cannot be read leaves `required` `false` and locks `allow_unprotected_auto` `false`, so
/// an agent outside the sandbox runs only in the ask modes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(default)]
pub struct SandboxSettings {
    /// Whether the firm requires the sandbox: on a computer that cannot give it, no agent starts.
    /// Off by default.
    pub required: bool,
    /// Whether an agent outside the sandbox may still run in an auto mode; when off, it runs
    /// only in the ask modes. On by default.
    pub allow_unprotected_auto: bool,
}

impl Default for SandboxSettings {
    fn default() -> Self {
        Self {
            required: false,
            allow_unprotected_auto: true,
        }
    }
}

/// The `network` section (decision records 0051, 0053). Every key is a security key: a policy
/// source that cannot be read leaves no proxy (so the OS's), no CA file, no added domain and no
/// allowing a blocked site; block list updates stay on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(default)]
pub struct NetworkSettings {
    /// The firm's proxy, which the egress proxy and agent installs send traffic through: an
    /// `http` or `https` URL with a host, and no user name, password, query or fragment. Unset
    /// by default: the proxy the OS is set to.
    pub upstream_proxy: Option<String>,
    /// A CA file per agent id, as an absolute path, that the agent's network clients trust
    /// besides the system's. Empty by default.
    pub ca_certs: BTreeMap<String, PathBuf>,
    /// Host names (`*.` before one allows the names under it) added to every matter's
    /// allowlist. Set by policy only; empty by default.
    pub allowed_domains: Vec<String>,
    /// Whether the lawyer may allow a site the block list names (decision record 0053). On by
    /// default.
    pub allow_unsafe_site_override: bool,
    /// Whether the host fetches block list updates (decision record 0053). On by default; off,
    /// the stored or bundled list stays in use and is never updated. Set by policy only. Locked
    /// on, its default, when a policy source cannot be read: an unreadable policy must not stop
    /// protection updates, so a firm that switched it off gets quiet failed fetches (on a
    /// network that refuses them) while its policy source is unreadable.
    pub unsafe_site_list_updates: bool,
}

impl Default for NetworkSettings {
    fn default() -> Self {
        Self {
            upstream_proxy: None,
            ca_certs: BTreeMap::new(),
            allowed_domains: Vec::new(),
            allow_unsafe_site_override: true,
            unsafe_site_list_updates: true,
        }
    }
}

/// The `browser` section. Its key is a security key, set by policy only: a policy source that
/// cannot be read locks it `false`, its default, and a `settings.json` value is ignored with a
/// warning.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(default)]
pub struct BrowserSettings {
    /// Whether Clauseo's browser may start when the firm turned off Chrome's or Edge's remote
    /// debugging (their `RemoteDebuggingAllowed` policy false), which every browser Clauseo
    /// drives needs. Off by default: such a policy then turns Clauseo's browser off too.
    pub allow_when_remote_debugging_disabled: bool,
}

/// The `skills` section (decision record 0040). `extra`, `curated` and `allow_scripts` are
/// security keys: a policy source that cannot be read, or a policy value that does not type,
/// locks `extra` `off`, `allow_scripts` `false` and `curated` empty. `curated` is set by
/// policy only: a `settings.json` value is ignored with a warning.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(default)]
pub struct SkillsSettings {
    /// Which packs beyond Clauseo's own may load. `off` by default.
    pub extra: SkillsExtra,
    /// The pack ids `curated` admits. Set by policy only; empty by default.
    pub curated: Vec<String>,
    /// Whether a pack may carry scripts (copied, never run). Off by default.
    pub allow_scripts: bool,
    /// The packs turned on, by id, each with the hash it had then (`sha256:<64 lowercase hex>`):
    /// a pack whose files no longer hash to it is not loaded. Empty by default.
    pub enabled: BTreeMap<String, String>,
    /// Each pack's scope, by id: `matter` is on only in the matters switched on for it (the
    /// store's `matters.addon_switches`); a pack not here is on in every matter but one switched
    /// off. Empty by default.
    pub scope: BTreeMap<String, ItemScope>,
}

/// Where a skill pack or an MCP server is on, once it is turned on (decision record 0040).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ItemScope {
    /// Every matter, but one that switches it off.
    #[default]
    All,
    /// Only the matters that switch it on.
    Matter,
}

/// Which packs beyond Clauseo's own may load.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum SkillsExtra {
    /// None.
    #[default]
    Off,
    /// Only those whose id is in `skills.curated`.
    Curated,
    /// Any pack the lawyer turns on.
    Any,
}

/// The `mcp` section.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(default)]
pub struct McpSettings {
    /// The MCP servers by name: 1 to 64 letters, digits, `_` or `-`, never holding `__` nor ending
    /// in `_`; `browser`, `case-law`, `views`, `ide`, `claude-in-chrome` and `computer-use` are
    /// kept for Clauseo's and Claude Code's own. Each is off until it is turned on. A policy value
    /// replaces the whole list. Empty by default. Settings › Tools writes the lawyer's list here,
    /// every value they type in the keychain.
    pub servers: BTreeMap<String, McpServerLaunch>,
}

/// The `tools` section: Clauseo's own tools. Every key is a security key: a policy source that
/// cannot be read, or a policy value that does not type, locks each `false`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(default)]
#[expect(
    clippy::struct_excessive_bools,
    reason = "each field is its own `tools.*` key, which a policy sets and locks apart"
)]
pub struct ToolsSettings {
    /// Whether the agent may search the web and read web pages. On by default.
    pub web_search: bool,
    /// Whether the agent gets Clauseo's browser. On by default on macOS and Windows; off on
    /// Linux, which is for development and CI only.
    pub browser: bool,
    /// Whether data connectors (R24's paid case-law connector) may run. On by default, but
    /// nothing runs until the lawyer adds a connector. A firm turns every connector off here.
    pub connectors: bool,
    /// Whether the agent may show the lawyer interactive views: pages it writes in its work
    /// folder and shows inline through Clauseo's `views` MCP server. On by default in test and dry
    /// builds and in development, off in a release build until the macOS DNS gap is closed
    /// ([`views_default_for`], decision record 0063); a firm or the lawyer may turn it on.
    pub views: bool,
}

impl Default for ToolsSettings {
    fn default() -> Self {
        ToolsSettings {
            web_search: true,
            browser: cfg!(any(target_os = "macos", windows)),
            connectors: true,
            views: views_default_for(RELEASE_MODE),
        }
    }
}

/// The build's release mode as release.yml compiles it in (`CLAUSEO_RELEASE_MODE`: `release` for
/// a `v*` tag, `test`, `dry`; unset in development and CI).
const RELEASE_MODE: Option<&str> = option_env!("CLAUSEO_RELEASE_MODE");

/// `tools.views`'s default in a build whose release mode is `mode`: off in a release build, on in
/// every other. A view can still put a name of its page's choosing into a DNS query on macOS
/// (`<link rel=dns-prefetch>`, decision record 0063), so released builds ship views off until
/// that is closed; then this returns true for every mode.
pub(crate) fn views_default_for(mode: Option<&str>) -> bool {
    mode != Some("release")
}

/// The `privacy` section: the anonymous usage counts and crash reports (decision record 0036).
/// Both keys are privacy keys: a policy can only turn them off. A policy `true` is ignored with a
/// warning and locks nothing; a policy `false`, a policy value that does not type, and a policy
/// source that cannot be read each lock the key `false`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(default)]
pub struct PrivacySettings {
    /// Whether Clauseo keeps and sends its anonymous usage counts. On by default; nothing is
    /// kept or sent before the lawyer's first act.
    pub counts: bool,
    /// Firm IT's lock on crash reports, which go with the counts: a policy `false` turns them off
    /// while counts stay on. Nothing else reads this key; the lawyer's own value is not used.
    pub crash_reports: bool,
}

impl Default for PrivacySettings {
    fn default() -> Self {
        PrivacySettings {
            counts: true,
            crash_reports: false,
        }
    }
}

/// The `update` section. `update.mode` is a security key: a policy may set any of its values,
/// which locks it, and a policy source that cannot be read, or a policy value that does not
/// type, locks it `none`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(default)]
pub struct UpdateSettings {
    /// When Clauseo installs an update. `auto` by default.
    pub mode: UpdateMode,
}

/// When Clauseo installs an update. The app writes only `auto` and `notify`; `none` comes from
/// policy, or a hand-edited `settings.json`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum UpdateMode {
    /// Download in the background, and install at the next start or when the lawyer says.
    #[default]
    Auto,
    /// Download, and install only when the lawyer says.
    Notify,
    /// Never check: the firm updates Clauseo itself.
    None,
}

/// The `ui` section. Design may change these values before M4 without a decision record.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(default)]
pub struct UiSettings {
    /// Light, dark, or as the OS is set.
    pub theme: Theme,
    /// The text size, in points.
    pub font_size: FontSize,
    /// How much space the app leaves round things.
    pub density: Density,
    /// The app's language.
    pub language: Language,
    /// Whether the app drops its heavier effects, or decides from the machine.
    pub lite: Lite,
    /// Whether the app animates, or follows the OS's reduce-motion setting.
    pub motion: Motion,
}

/// The colour theme.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Theme {
    /// As the OS is set.
    #[default]
    System,
    /// Light.
    Light,
    /// Dark.
    Dark,
}

/// How much space the app leaves round things.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Density {
    /// More space.
    #[default]
    Comfortable,
    /// Less space.
    Compact,
}

/// Whether the app runs light: fewer effects, for slow machines.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Lite {
    /// The app decides from the machine.
    #[default]
    Automatic,
    /// Always light.
    On,
    /// Never light.
    Off,
}

/// Whether the app animates.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Motion {
    /// As the OS's reduce-motion setting says.
    #[default]
    System,
    /// Little or no animation.
    Reduce,
    /// Full animation.
    Full,
}

/// A text size from [`FontSize::MIN`] to [`FontSize::MAX`] points.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "u8", into = "u8")]
pub struct FontSize(u8);

/// The app's language: one the app has words for.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Language {
    /// English.
    #[default]
    En,
    /// Hindi.
    Hi,
}

impl Settings {
    /// Sets each `ui` field the patch holds. Only [`crate::Effective::apply_ui_patch`] calls it,
    /// after the write has succeeded, so the file and memory never disagree.
    pub(crate) fn apply_ui_patch(&mut self, patch: &UiPatch) {
        // Every field is named here, so a new field does not compile until it is applied.
        let UiPatch {
            theme,
            font_size,
            density,
            language,
            lite,
            motion,
        } = patch;
        if let Some(theme) = theme {
            self.ui.theme = *theme;
        }
        if let Some(font_size) = font_size {
            self.ui.font_size = *font_size;
        }
        if let Some(density) = density {
            self.ui.density = *density;
        }
        if let Some(language) = language {
            self.ui.language = *language;
        }
        if let Some(lite) = lite {
            self.ui.lite = *lite;
        }
        if let Some(motion) = motion {
            self.ui.motion = *motion;
        }
    }
}

impl FontSize {
    /// The smallest size.
    pub const MIN: u8 = 14;
    /// The largest size.
    pub const MAX: u8 = 20;
    /// The size when none is set.
    pub const DEFAULT: u8 = 16;

    /// The size in points.
    pub fn get(self) -> u8 {
        self.0
    }
}

impl Default for FontSize {
    fn default() -> Self {
        Self(Self::DEFAULT)
    }
}

impl TryFrom<u8> for FontSize {
    type Error = String;

    fn try_from(size: u8) -> Result<Self, String> {
        if (Self::MIN..=Self::MAX).contains(&size) {
            Ok(Self(size))
        } else {
            Err(format!(
                "a font size is from {} to {}, not {size}",
                Self::MIN,
                Self::MAX
            ))
        }
    }
}

impl From<FontSize> for u8 {
    fn from(size: FontSize) -> u8 {
        size.0
    }
}

impl JsonSchema for FontSize {
    fn schema_name() -> Cow<'static, str> {
        "FontSize".into()
    }

    fn json_schema(_: &mut SchemaGenerator) -> Schema {
        json_schema!({
            "description": "A text size, in points.",
            "type": "integer",
            "minimum": Self::MIN,
            "maximum": Self::MAX,
            "default": Self::DEFAULT,
        })
    }
}

/// The JSON Schema of `settings.json`. For tests and docs; never on the start-up path.
pub fn json_schema() -> serde_json::Value {
    schemars::schema_for!(Settings).to_value()
}
