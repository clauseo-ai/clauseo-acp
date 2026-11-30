//! A tool's sign-in against the fake tool server (`fake/tool.rs`): discovery both ways, the
//! refusals, the callback's checks, where the browser goes, the refresh and its rotation, and
//! which refusals of a refresh forget the sign-in.

use std::sync::Arc;
use std::time::{Duration, SystemTime};

use serde_json::json;

use super::*;
use crate::config::ManualClock;
use crate::fake::{FakeTool, FakeToolServer};
use crate::store::MemoryStore;

const SERVER: &str = "docs";

struct Rig {
    fake: FakeTool,
    clock: Arc<ManualClock>,
    client: ToolSignIn,
    store: Arc<MemoryStore>,
}

fn rig() -> Rig {
    let clock = Arc::new(ManualClock::new(
        SystemTime::UNIX_EPOCH + Duration::from_hours(500_000),
    ));
    let fake = FakeToolServer::start(Arc::clone(&clock) as Arc<dyn Clock>).unwrap();
    let client = ToolSignIn::new(fake.config());
    Rig {
        fake,
        clock,
        client,
        store: Arc::new(MemoryStore::new()),
    }
}

impl Rig {
    fn begin(&self) -> Result<PendingToolSignIn, ToolSignInError> {
        let store = Arc::clone(&self.store) as Arc<dyn SecretStore>;
        self.client
            .begin(store, (SERVER, &self.fake.mcp_url()), CancelFlag::new())
    }

    /// A whole sign-in, the browser driven by the test.
    fn sign_in(&self) -> Result<(), ToolSignInError> {
        let pending = self.begin()?;
        let url = pending.authorize_url().clone();
        let finish = std::thread::spawn(move || pending.finish());
        let page = self.fake.drive_authorize(&url).unwrap();
        let result = finish.join().unwrap();
        assert_eq!(page.status, if result.is_ok() { 200 } else { 400 });
        result
    }

    fn saved(&self) -> Option<Saved> {
        Saved::decode(&self.store.peek(&oauth_account(SERVER))?)
    }

    fn bearer(&self) -> Result<Bearer, ToolAuthError> {
        self.client
            .bearer(self.store.as_ref(), (SERVER, &self.fake.mcp_url()))
    }
}

#[test]
fn a_sign_in_found_through_the_challenge_saves_a_token_the_server_takes() {
    let rig = rig();
    assert!(rig.client.asks(&rig.fake.mcp_url()).unwrap());
    rig.sign_in().unwrap();
    let prm = rig
        .fake
        .requests_to("/.well-known/oauth-protected-resource/mcp");
    assert_eq!(prm.len(), 1, "read once, at the challenge's address");
    let authorize = &rig.fake.requests_to("/authorize")[0];
    let pairs = authorize.query_pairs();
    let get = |name: &str| {
        pairs
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, v)| v.as_str())
    };
    assert_eq!(get("resource"), Some(rig.fake.mcp_url().as_str()));
    assert_eq!(get("scope"), Some("tools.read"));
    assert_eq!(get("code_challenge_method"), Some("S256"));
    let register = rig.fake.requests_to("/register")[0].json().unwrap();
    assert_eq!(register["client_name"], "Clauseo");
    assert_eq!(
        register["grant_types"],
        json!(["authorization_code", "refresh_token"])
    );
    let saved = rig.saved().unwrap();
    assert_eq!(saved.resource, rig.fake.mcp_url());
    let bearer = rig.bearer().unwrap();
    assert!(rig.fake.token_ok(bearer.0.expose()));
    assert!(rig.client.saved(rig.store.as_ref(), SERVER).unwrap());
}

#[test]
fn a_sign_in_without_a_challenge_finds_the_metadata_at_the_well_known_address() {
    let rig = rig();
    rig.fake.set_challenge(false);
    assert!(!rig.client.asks(&rig.fake.mcp_url()).unwrap());
    rig.sign_in().unwrap();
    assert_eq!(
        rig.fake
            .requests_to("/.well-known/oauth-protected-resource/mcp")
            .len(),
        1
    );
    assert!(rig.saved().is_some());
}

#[test]
fn a_service_without_a_registration_endpoint_is_unsupported() {
    let rig = rig();
    let mut asm = rig.fake.as_metadata();
    asm.as_object_mut().unwrap().remove("registration_endpoint");
    rig.fake.set_as_metadata(asm);
    let error = rig.begin().unwrap_err();
    assert!(
        matches!(error, ToolSignInError::Unsupported(_)),
        "{error:?}"
    );
    assert_eq!(rig.fake.registrations(), 0);
    assert_eq!(rig.fake.requests_to("/authorize"), []);
}

#[test]
fn a_service_without_s256_is_unsupported() {
    let rig = rig();
    let mut asm = rig.fake.as_metadata();
    asm["code_challenge_methods_supported"] = json!(["plain"]);
    rig.fake.set_as_metadata(asm);
    assert!(matches!(
        rig.begin().unwrap_err(),
        ToolSignInError::Unsupported(_)
    ));
}

#[test]
fn an_http_endpoint_is_refused() {
    let rig = rig();
    let mut asm = rig.fake.as_metadata();
    asm["token_endpoint"] = json!("http://tokens.example.com/token");
    rig.fake.set_as_metadata(asm);
    let error = rig.begin().unwrap_err();
    assert!(matches!(error, ToolSignInError::Refused(_)), "{error:?}");
    assert!(!error.to_string().contains("example"), "{error}");
    assert_eq!(rig.fake.registrations(), 0);
}

#[test]
fn a_private_address_is_refused_before_any_request() {
    let rig = rig();
    let store = Arc::clone(&rig.store) as Arc<dyn SecretStore>;
    for url in [
        "https://10.0.0.7/mcp",
        "https://localhost/mcp",
        "https://[fd00::2]/mcp",
    ] {
        let error = rig
            .client
            .begin(Arc::clone(&store), (SERVER, url), CancelFlag::new())
            .unwrap_err();
        assert!(
            matches!(error, ToolSignInError::Refused(_)),
            "{url}: {error:?}"
        );
        assert!(matches!(
            rig.client.asks(url),
            Err(ToolSignInError::Refused(_))
        ));
    }
    assert_eq!(rig.fake.requests(), []);
    let mut asm = rig.fake.as_metadata();
    asm["authorization_endpoint"] = json!("https://192.168.1.20/authorize");
    rig.fake.set_as_metadata(asm);
    assert!(matches!(
        rig.begin().unwrap_err(),
        ToolSignInError::Refused(_)
    ));
}

#[test]
fn metadata_naming_another_issuer_is_refused() {
    let rig = rig();
    let mut asm = rig.fake.as_metadata();
    asm["issuer"] = json!("https://issuer.example.com");
    rig.fake.set_as_metadata(asm);
    assert_eq!(rig.begin().unwrap_err(), ToolSignInError::IssuerMismatch);
    assert_eq!(rig.fake.registrations(), 0);
}

#[test]
fn a_resource_metadata_for_another_server_is_refused() {
    let rig = rig();
    let mut prm = rig.fake.prm();
    prm["resource"] = json!(format!("{}/other", rig.fake.base()));
    rig.fake.set_prm(prm);
    assert!(matches!(
        rig.begin().unwrap_err(),
        ToolSignInError::Discovery(_)
    ));
}

#[test]
fn a_callback_with_the_wrong_state_is_turned_away_and_the_sign_in_keeps_waiting() {
    let rig = rig();
    rig.fake.set_wrong_state(true);
    let pending = rig.begin().unwrap();
    let url = pending.authorize_url().clone();
    let cancel = pending.cancel_flag();
    let finish = std::thread::spawn(move || pending.finish());
    let page = rig.fake.drive_authorize(&url).unwrap();
    assert_eq!(page.status, 400);
    assert!(
        !finish.is_finished(),
        "a wrong state does not end the sign-in"
    );
    cancel.cancel();
    assert_eq!(finish.join().unwrap(), Err(ToolSignInError::Cancelled));
    assert!(rig.saved().is_none());
    assert_eq!(rig.fake.requests_to("/token"), []);
}

#[test]
fn a_sign_in_cancelled_before_the_save_saves_nothing() {
    let rig = rig();
    let pending = rig.begin().unwrap();
    let url = pending.authorize_url().clone();
    let finish = std::thread::spawn(move || pending.finish_while(&|| false));
    let page = rig.fake.drive_authorize(&url).unwrap();
    assert_eq!(page.status, 400);
    assert_eq!(finish.join().unwrap(), Err(ToolSignInError::Cancelled));
    assert!(rig.saved().is_none());
}

#[test]
fn a_token_near_its_end_is_refreshed_and_the_refresh_token_rotated() {
    let rig = rig();
    rig.sign_in().unwrap();
    let first = rig.saved().unwrap();
    assert_eq!(
        rig.bearer().unwrap().0,
        first.access_token,
        "fresh: no refresh"
    );
    assert_eq!(rig.fake.requests_to("/token").len(), 1);
    rig.clock.advance(Duration::from_secs(3600 - 299));
    let bearer = rig.bearer().unwrap();
    let second = rig.saved().unwrap();
    assert_ne!(bearer.0, first.access_token);
    assert_eq!(bearer.0, second.access_token);
    assert_ne!(second.refresh_token, first.refresh_token);
    assert!(rig.fake.token_ok(bearer.0.expose()));
    let refresh = &rig.fake.requests_to("/token")[1];
    let form = refresh.form();
    assert!(form.contains(&("resource".to_owned(), rig.fake.mcp_url())));
    assert!(form.contains(&("grant_type".to_owned(), "refresh_token".to_owned())));
}

#[test]
fn a_refused_refresh_forgets_the_sign_in_and_asks_for_a_new_one() {
    let rig = rig();
    rig.sign_in().unwrap();
    rig.fake.refuse_refresh();
    rig.clock.advance(Duration::from_secs(3601));
    assert!(rig.client.saved(rig.store.as_ref(), SERVER).unwrap());
    assert_eq!(rig.bearer().unwrap_err(), ToolAuthError::SignInNeeded);
    assert!(rig.saved().is_none());
    assert_eq!(rig.bearer().unwrap_err(), ToolAuthError::NotSignedIn);
    assert!(!rig.client.saved(rig.store.as_ref(), SERVER).unwrap());
}

#[test]
fn a_client_secret_from_the_registration_is_kept_and_sent() {
    let rig = rig();
    rig.fake.set_issue_secret(true);
    rig.sign_in().unwrap();
    assert!(rig.saved().unwrap().client_secret.is_some());
    rig.clock.advance(Duration::from_secs(3600));
    assert!(rig.fake.token_ok(rig.bearer().unwrap().0.expose()));
}

#[test]
fn a_sign_in_is_for_its_own_address_and_forget_deletes_it() {
    let rig = rig();
    rig.sign_in().unwrap();
    let other = format!("{}/other", rig.fake.base());
    assert_eq!(
        rig.client
            .bearer(rig.store.as_ref(), (SERVER, &other))
            .unwrap_err(),
        ToolAuthError::NotSignedIn
    );
    rig.client.forget(rig.store.as_ref(), SERVER).unwrap();
    assert!(rig.saved().is_none());
    assert_eq!(rig.bearer().unwrap_err(), ToolAuthError::NotSignedIn);
}

#[test]
fn no_secret_reaches_the_debug_of_a_pending_sign_in() {
    let rig = rig();
    let pending = rig.begin().unwrap();
    let shown = format!("{pending:?} {:?}", rig.client);
    assert!(
        !shown.contains("fake_client_") && !shown.contains("state"),
        "{shown}"
    );
}

#[test]
fn a_pending_sign_in_says_where_the_browser_goes_and_whether_that_is_another_site() {
    let rig = rig();
    let pending = rig.begin().unwrap();
    assert_eq!(
        pending.service(),
        &ToolSignInService {
            tool_host: "127.0.0.1".to_owned(),
            service_host: "127.0.0.1".to_owned(),
            other_site: false,
        }
    );
    drop(pending);
    let mut asm = rig.fake.as_metadata();
    asm["authorization_endpoint"] = json!("https://login.example.net/authorize");
    rig.fake.set_as_metadata(asm);
    let pending = rig.begin().unwrap();
    assert_eq!(pending.service().service_host, "login.example.net");
    assert!(pending.service().other_site);
    assert!(
        pending
            .authorize_url()
            .as_str()
            .starts_with("https://login.example.net/authorize?")
    );
}

#[test]
fn a_refresh_refused_with_another_error_than_invalid_grant_keeps_the_sign_in() {
    let rig = rig();
    rig.sign_in().unwrap();
    let first = rig.saved().unwrap();
    for (status, code) in [(401, "invalid_client"), (400, "invalid_request")] {
        rig.fake.set_refresh_error(Some((status, code)));
        // Near its end, the refresh fails: the token still good is used.
        rig.clock.advance(Duration::from_secs(3600 - 299));
        assert_eq!(rig.bearer().unwrap().0, first.access_token, "{code}");
        // Ended: no token now, and the sign-in is kept.
        rig.clock.advance(Duration::from_secs(300));
        assert!(
            matches!(rig.bearer(), Err(ToolAuthError::Network(_))),
            "{code}"
        );
        assert_eq!(rig.saved().as_ref(), Some(&first), "{code}");
        rig.clock.set(rig.clock.now() - Duration::from_secs(3601));
    }
    rig.fake.set_refresh_error(None);
    rig.clock.advance(Duration::from_secs(3601));
    let bearer = rig.bearer().unwrap();
    assert!(rig.fake.token_ok(bearer.0.expose()));
}

#[test]
fn without_a_refresh_token_the_access_token_is_used_until_it_ends() {
    let rig = rig();
    rig.fake.set_issue_refresh(false);
    rig.sign_in().unwrap();
    let first = rig.saved().unwrap();
    assert!(first.refresh_token.is_none());
    rig.clock.advance(Duration::from_mins(59));
    assert_eq!(rig.bearer().unwrap().0, first.access_token);
    assert!(rig.saved().is_some());
    assert_eq!(rig.fake.requests_to("/token").len(), 1, "no refresh asked");
    rig.clock.advance(Duration::from_secs(61));
    assert_eq!(rig.bearer().unwrap_err(), ToolAuthError::SignInNeeded);
    assert!(rig.saved().is_none());
}

#[test]
fn items_locked_hold_each_server_s_lock_once() {
    let rig = rig();
    assert!(!rig.client.item_locked("a"));
    let held = rig.client.with_items_locked(&["b", "a", "b"], || {
        (rig.client.item_locked("a"), rig.client.item_locked("b"))
    });
    assert_eq!(held, (true, true));
    assert!(!rig.client.item_locked("a") && !rig.client.item_locked("b"));
}
