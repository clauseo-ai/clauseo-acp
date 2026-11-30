//! The pending checks the scheme serves: one entry per check, under a token of 128 random bits.
//!
//! - [`PageChecks::open`] makes the entry and hands back a [`CheckEntry`], which removes it
//!   when dropped: a check that ends, fails or is cancelled leaves no route behind.
//! - The top page and the HTML are each served once ([`PageChecks::take_top`],
//!   [`PageChecks::take_page`]); a second request for either is 404.
//! - A report reaches the checker only while it waits for one ([`CheckEntry::arm`],
//!   [`PageChecks::deliver`]); any other is handed back for a refusal.
//!
//! Generic over the answer a report carries (Tauri's `UriSchemeResponder` in the app), so the
//! tests hold the rules without a webview.

use std::collections::HashMap;
use std::fmt::Write as _;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use futures::channel::oneshot;

use super::route::is_token;

/// A report posted to `/check/<token>/report`: its body, and the way to answer it.
pub(crate) struct Posted<A> {
    /// The request's body, at most `MAX_REPORT_BYTES`.
    pub(crate) body: Vec<u8>,
    /// Answers the request.
    pub(crate) answer: A,
}

/// One pending check.
struct Pending<A> {
    /// Whether the top page was served.
    top_served: bool,
    /// The page's HTML, until its one GET.
    html: Option<Arc<str>>,
    /// Whether the HTML was served.
    page_served: bool,
    /// The checker, waiting for the next report.
    waiting: Option<oneshot::Sender<Posted<A>>>,
}

/// The pending checks, by token.
pub(crate) struct PageChecks<A> {
    pending: Mutex<HashMap<String, Pending<A>>>,
}

impl<A> Default for PageChecks<A> {
    fn default() -> Self {
        Self {
            pending: Mutex::new(HashMap::new()),
        }
    }
}

impl<A> PageChecks<A> {
    /// The map; a panic elsewhere while it was held leaves it usable.
    fn lock(&self) -> MutexGuard<'_, HashMap<String, Pending<A>>> {
        self.pending.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// A new pending check of `html`, under a fresh token; `None` when the OS gave no random
    /// bytes.
    pub(crate) fn open(self: &Arc<Self>, html: Arc<str>) -> Option<CheckEntry<A>> {
        let token = new_token()?;
        self.lock().insert(
            token.clone(),
            Pending {
                top_served: false,
                html: Some(html),
                page_served: false,
                waiting: None,
            },
        );
        Some(CheckEntry {
            checks: Arc::clone(self),
            token,
        })
    }

    /// Whether `token`'s top page may be served: true once per pending check.
    pub(crate) fn take_top(&self, token: &str) -> bool {
        self.lock().get_mut(token).is_some_and(|pending| {
            let first = !pending.top_served;
            pending.top_served = true;
            first
        })
    }

    /// `token`'s HTML, once, and only after its top page was served.
    pub(crate) fn take_page(&self, token: &str) -> Option<Arc<str>> {
        let mut pending = self.lock();
        let pending = pending
            .get_mut(token)
            .filter(|pending| pending.top_served)?;
        let html = pending.html.take()?;
        pending.page_served = true;
        Some(html)
    }

    /// Hands `posted` to `token`'s checker when it is waiting for a report; else hands it back.
    pub(crate) fn deliver(&self, token: &str, posted: Posted<A>) -> Result<(), Posted<A>> {
        let waiting = self
            .lock()
            .get_mut(token)
            .and_then(|pending| pending.waiting.take());
        match waiting {
            Some(waiting) => waiting.send(posted),
            None => Err(posted),
        }
    }

    /// How many checks are pending (tests).
    #[cfg(test)]
    pub(crate) fn len(&self) -> usize {
        self.lock().len()
    }
}

/// A pending check, removed from [`PageChecks`] when dropped.
pub(crate) struct CheckEntry<A> {
    checks: Arc<PageChecks<A>>,
    token: String,
}

impl<A> CheckEntry<A> {
    /// The check's token.
    pub(crate) fn token(&self) -> &str {
        &self.token
    }

    /// Waits for the next report from now on: a report posted before this call, or while no
    /// call waits, is refused. The receiver fails when the entry is gone.
    pub(crate) fn arm(&self) -> oneshot::Receiver<Posted<A>> {
        let (sender, receiver) = oneshot::channel();
        if let Some(pending) = self.checks.lock().get_mut(&self.token) {
            pending.waiting = Some(sender);
        }
        receiver
    }

    /// Whether the check page fetched the HTML: it started, so a silence after is the page's.
    pub(crate) fn page_served(&self) -> bool {
        self.checks
            .lock()
            .get(&self.token)
            .is_some_and(|pending| pending.page_served)
    }
}

impl<A> Drop for CheckEntry<A> {
    fn drop(&mut self) {
        self.checks.lock().remove(&self.token);
    }
}

/// 128 bits from the OS as 32 lowercase hex digits; `None` when the OS gave none.
fn new_token() -> Option<String> {
    let mut bytes = [0_u8; 16];
    getrandom::fill(&mut bytes).ok()?;
    let mut token = String::with_capacity(32);
    for byte in bytes {
        // Writing to a String never fails.
        let _written = write!(token, "{byte:02x}");
    }
    is_token(&token).then_some(token)
}
