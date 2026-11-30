//! The paid connectors Clauseo runs at `data.clauseo.chat`: sign-in, the credential in the OS
//! keychain, the account, liveness and price. The first and only connector is case law
//! ([`CASE_LAW`]). Also the browser sign-in of a lawyer's own remote MCP server
//! ([`ToolSignIn`]), with the same listener, PKCE and HTTP client.
//!
//! Contract:
//! - Blocking I/O, no async runtime: no tokio, no hyper, no Tauri (a test reads `cargo metadata`).
//! - The credential lives in one keychain item per connector ([`KeyringStore`], service
//!   [`KEYCHAIN_SERVICE`]), never in settings, the state file, logs or an error. Every secret is a
//!   [`Secret`]: no `Display`, no `Serialize`, `Debug` prints `Secret(..)`, zeroed on drop.
//! - The state file (`<data_dir>/connectors/state.json`) holds no secret, only which connectors
//!   were added and how their credential ended; it is written atomically (`write.rs`).
//! - Only compiled-in connectors ([`KNOWN`]) and URLs exist; under a test or staging [`Origin`]
//!   every `https://data.clauseo.chat` URL maps onto that origin, keeping its path.
//! - A pay link leaves the crate only as a [`PayUrl`], which only our own `/pay/` URLs parse to.
//! - Time comes from [`Clock`]; waits are [`CancelFlag::wait_timeout`].
//! - A tool's sign-in ([`ToolSignIn`]) reaches only public `https` addresses ([`AddressGuard`]);
//!   its item is `<server>/oauth` ([`oauth_account`]) in the store its caller passes.
//! - [`HttpsClient`] lends the same client (rustls, `ring`, the OS trust store, the timeouts)
//!   to another crate for plain GETs of public files (the host's block list): no credential, no
//!   redirect followed, the body capped by the caller, the proxy the caller's route names.
//!
//! The `test-support` feature adds the fake connector ([`fake`]), [`MemoryStore`],
//! [`ManualClock`] and `Origin::Fake`.

mod account;
mod calls;
mod cancel;
mod config;
mod connectors;
mod credential;
mod de;
mod error;
mod http;
mod https_client;
mod known;
mod mcp;
mod net;
mod oauth;
mod pkce;
mod pricing;
mod recharge;
mod refresh;
mod secret;
mod sign_out;
mod state;
mod store;
mod tool_sign_in;
mod write;

#[cfg(feature = "test-support")]
pub mod fake;

pub use account::{Account, DaySpend};
pub use calls::ACCOUNT_MIN_INTERVAL;
pub use cancel::CancelFlag;
#[cfg(feature = "test-support")]
pub use config::ManualClock;
pub use config::{
    Clock, Config, KeychainOs, Origin, ProxyChoice, ProxyRefused, ProxyResolver, SystemClock,
};
#[cfg(feature = "test-support")]
pub use connectors::ListenerLoad;
pub use connectors::{ConnectorHandle, Connectors};
pub use credential::{CredentialKind, CredentialStatus, RemoveReport, SignOutReport};
pub use error::{AuthError, Error, SignInError, StoreError};
pub use https_client::{Got, HttpsClient};
#[cfg(feature = "local")]
pub use known::LOCAL_ORIGIN;
pub use known::{CASE_LAW, CLIENT_ID, KEYCHAIN_SERVICE, KNOWN, KnownConnector, PRICING_URL, known};
pub use mcp::{
    CASE_LAW_INITIALIZE, CASE_LAW_TOOLS_LIST, CASE_LAW_TOOLS_LIST_2025_03_26, McpBody, McpReply,
    McpRequestHeaders, ToolOutcome, classify_tool_result, classify_tool_result_for,
};
pub use net::bind_loopback_exclusive;
pub use oauth::PendingSignIn;
pub use pricing::{
    Liveness, Pack, Pricing, PricingStatus, ResearchQuestion, ResearchQuestionBasis,
};
pub use recharge::{Amount, PayUrl, PaymentRef, Recharge, RechargeStatus};
pub use secret::{Bearer, Secret, new_relay_token};
#[cfg(feature = "test-support")]
pub use store::MemoryStore;
pub use store::{KeyringStore, MAX_SECRET_BYTES, SecretStore};
pub use tool_sign_in::{
    AddressGuard, PendingToolSignIn, ToolAuthError, ToolSignIn, ToolSignInConfig, ToolSignInError,
    ToolSignInService, oauth_account,
};
