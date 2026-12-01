//! The connector state the host keeps, and the [`ConnectorsState`] the app sees of it (R24,
//! PR5). Plain data: the actor (`actor/connectors.rs`) changes it from the commands' work and
//! the relays' events, and [`CaseLaw::view`] draws the app's view.
//!
//! - Money reaches the app in paise, as integers, GST included (`money.rs`): what the lawyer
//!   sees is what they pay, and the app writes amounts by its own rule. Packs carry their own
//!   `gross_inr`; the account's spend and balance are credits, priced at the price list's
//!   `credit_inr` plus `gst_rate`. A figure that does not read is left out, never guessed.
//! - The research-question estimates (a pack's, the balance's, one question's) are the
//!   connector's own, passed on as sent; the host computes none, and an absent one stays absent.
//!   A text that is not one short plain line is left out (`shown_text`); its number stays.
//! - A pay link is held only as a [`PayUrl`], which only the connector's own `/pay/` links
//!   parse to; the view carries its text.
//! - No token, key or account id is held here: the credential is the connectors crate's.

use clauseo_connectors::{
    Account, CredentialKind, CredentialStatus, KnownConnector, Liveness, Origin, Pack, PayUrl,
    Pricing, ResearchQuestion,
};
use clauseo_protocol::{
    AddonStatus, Balance, ConnectorErrorKind, ConnectorSignInMethod, ConnectorStatus,
    ConnectorView, ConnectorsState, DaySpendView, PackView, RecentSpend, RechargeOutcome,
    ResearchQuestionBasis, ResearchQuestionView, Timestamp,
};

mod money;

use money::GrossRate;
pub(crate) use money::paise;

/// The state's line while the keychain refuses to read the saved sign-in.
pub(crate) const UNREADABLE: &str = "the saved sign-in could not be read from the keychain";

/// The balance is low under this many search pages' worth of credits.
const LOW_SEARCH_PAGES: i64 = 10;

/// The price list's and the account's name for one page of search results.
const SEARCH_PAGE: &str = "search_page";

/// Out of credit, with the connector's pay link when it is our own.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct OutOfCredit {
    pub(crate) pay_url: Option<PayUrl>,
}

/// The error the state shows until the next connector command: its kind and a short English
/// line.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Failure {
    pub(crate) kind: ConnectorErrorKind,
    pub(crate) message: &'static str,
}

impl Failure {
    /// A sign-in or a key check that failed, in `message`'s words.
    pub(crate) const fn sign_in(message: &'static str) -> Self {
        Self {
            kind: ConnectorErrorKind::SignInFailed,
            message,
        }
    }

    /// Signed in, but the keychain refused the credential: memory only until the next start.
    pub(crate) const PERSIST: Self = Self {
        kind: ConnectorErrorKind::PersistFailed,
        message: "signed in, but the sign-in could not be saved for the next start",
    };
}

/// The case-law connector as the host knows it.
#[derive(Debug, Default)]
pub(crate) struct CaseLaw {
    /// The credential as last read; `None` before the first read.
    pub(crate) credential: Option<CredentialStatus>,
    /// The system browser is open on the sign-in page.
    pub(crate) signing_in: bool,
    /// A sign-in or API key failed, or the credential could not be saved, until the next
    /// connector command.
    pub(crate) error: Option<Failure>,
    /// Whether the connectors crate held the credential in memory only when last asked: the
    /// [`Failure::PERSIST`] error shows when this turns `true`, not on every look.
    pub(crate) persist_failed: bool,
    /// A paid call came back out of credit.
    pub(crate) out_of_credit: Option<OutOfCredit>,
    /// The last account read, and the host's wall time when it was applied.
    pub(crate) account: Option<Account>,
    pub(crate) account_at: Option<Timestamp>,
    /// The pay link of the last `AddCredits`, until it is paid or settled otherwise.
    pub(crate) pay_url: Option<PayUrl>,
    /// The last liveness fetch.
    pub(crate) liveness: Option<Liveness>,
    /// How the last watched recharge ended, until the next one is watched or the credential
    /// ends (`ConnectorView::last_recharge`).
    pub(crate) last_recharge: Option<RechargeOutcome>,
    /// The last remove left the saved sign-in in the keychain (`ConnectorView::left_in_keychain`),
    /// until the next add, sign-out or remove.
    pub(crate) left_in_keychain: bool,
}

impl CaseLaw {
    /// The pay link `OpenPayLink` may open: the one `AddCredits` got from the recharge API, else
    /// out of credit's, each a `PayUrl` the connectors crate built (out of credit's from the
    /// `payment.url` of a tool result, kept only when it parsed as the connector's own), and
    /// only while it still reads as `origin`'s form (https, path `/pay/<id>`, host exactly
    /// `data.clauseo.chat` in a production build or `data-staging.clauseo.chat` in a staging
    /// one). `origin` is the wired `Connectors`' own, which desktop fixes at compile time. No
    /// other URL from relay output, a tool result or the agent is ever opened from here, and
    /// the open always asks first (`ConnectorOpener::open_confirmed`).
    pub(crate) fn pay_link(&self, origin: &Origin) -> Option<&PayUrl> {
        let ours = |url: &&PayUrl| url.is_for(&clauseo_connectors::CASE_LAW, origin);
        self.pay_url.as_ref().filter(ours).or_else(|| {
            self.out_of_credit
                .as_ref()
                .and_then(|out| out.pay_url.as_ref())
                .filter(ours)
        })
    }

    /// Whether the credential is a usable one.
    pub(crate) fn signed_in(&self) -> bool {
        matches!(self.credential, Some(CredentialStatus::SignedIn(_)))
    }

    /// Whether the price list says live.
    pub(crate) fn live(&self) -> bool {
        self.liveness.as_ref().is_some_and(|liveness| liveness.live)
    }

    /// Case law's status in the skills and tools list (`ListAddons`), which lists it whatever
    /// the liveness check says. In order: signing in; signed out or revoked (before liveness);
    /// signed in, out of credit (or a balance read as zero) or usable; a last sign-in that
    /// failed is `needs_setup`; then by the check: not made yet or offered is `needs_setup`,
    /// answered but not offered (a preview price list) `not_offered`, no answer
    /// (`Liveness::failed`) `unreachable`.
    pub(crate) fn addon_status(&self) -> AddonStatus {
        if self.signing_in {
            return AddonStatus::SigningIn;
        }
        match self.credential {
            Some(CredentialStatus::SignedOut | CredentialStatus::KeyRevoked) => {
                return AddonStatus::SignedOut;
            }
            Some(CredentialStatus::SignedIn(_))
                if self.out_of_credit.is_some() || self.no_credit() =>
            {
                return AddonStatus::NeedsCredit;
            }
            Some(CredentialStatus::SignedIn(_)) => return AddonStatus::Ready,
            // The list leaves an unreadable credential out (`recheck::status`).
            None | Some(CredentialStatus::NotAdded | CredentialStatus::Unreadable) => {}
        }
        if self.error.is_some() {
            return AddonStatus::NeedsSetup;
        }
        match &self.liveness {
            None => AddonStatus::NeedsSetup,
            Some(liveness) if liveness.live => AddonStatus::NeedsSetup,
            Some(liveness) if liveness.pricing.is_some() => AddonStatus::NotOffered,
            Some(_) => AddonStatus::Unreachable,
        }
    }

    /// Whether the account read shows no credit left (an unread balance is not known to be).
    fn no_credit(&self) -> bool {
        self.account
            .as_ref()
            .is_some_and(|account| account.balance_credits <= 0)
    }

    /// A new credential: when it is no longer usable, the account, the out-of-credit state,
    /// the pay link and the last recharge's outcome go with it.
    pub(crate) fn set_credential(&mut self, credential: CredentialStatus) {
        self.credential = Some(credential);
        if !self.signed_in() {
            self.reset();
        }
    }

    /// Signed out, removed or switched off: what the account held goes.
    pub(crate) fn reset(&mut self) {
        self.account = None;
        self.account_at = None;
        self.out_of_credit = None;
        self.pay_url = None;
        self.last_recharge = None;
    }

    /// A new account read, applied at `at` by the host's clock: a balance above nothing ends
    /// the out-of-credit state.
    pub(crate) fn set_account(&mut self, account: Account, at: Timestamp) {
        if account.balance_credits > 0 {
            self.out_of_credit = None;
        }
        self.account = Some(account);
        self.account_at = Some(at);
    }

    /// A balance a paid recharge's answer carried, applied at `at` to the account held (none
    /// held, nothing to show it on): above nothing, it ends the out-of-credit state. The
    /// account's research-question estimate was for the old balance, so it goes until the next
    /// account read.
    pub(crate) fn set_balance(&mut self, credits: i64, at: Timestamp) {
        if let Some(account) = &mut self.account {
            account.balance_credits = credits;
            account.research_questions = None;
            account.research_questions_text = None;
            self.account_at = Some(at);
        }
        if credits > 0 {
            self.out_of_credit = None;
        }
    }

    /// The connectors crate's `persist_failed` now: signed in, its turning `true` shows
    /// [`Failure::PERSIST`] until the next command.
    pub(crate) fn note_persist(&mut self, failed: bool) {
        if failed && !self.persist_failed && self.signed_in() {
            self.error = Some(Failure::PERSIST);
        }
        self.persist_failed = failed;
    }

    /// The app's view, under the switch as it took effect. The connector is listed when it is
    /// live, or added (so it can be signed out or removed), or signing in, or just removed with
    /// its sign-in left in the keychain (so the app can say so).
    pub(crate) fn view(
        &self,
        known: &KnownConnector,
        available: bool,
        locked: bool,
    ) -> ConnectorsState {
        let added = !matches!(self.credential, None | Some(CredentialStatus::NotAdded));
        let listed = self.live() || added || self.signing_in || self.left_in_keychain;
        ConnectorsState {
            available,
            locked,
            connectors: if listed {
                vec![self.connector_view(known)]
            } else {
                Vec::new()
            },
        }
    }

    fn connector_view(&self, known: &KnownConnector) -> ConnectorView {
        let packs = self.packs();
        let rate = self.gross_rate();
        ConnectorView {
            id: known.id.to_owned(),
            name: known.name.to_owned(),
            price_paise: packs.iter().map(|pack| pack.paise).min(),
            packs,
            recent_spend: self
                .account
                .as_ref()
                .map(|account| recent_spend(account, rate)),
            status: self.status(rate),
            pay_url: self.pay_url.as_ref().map(|url| url.as_str().to_owned()),
            last_recharge: self.last_recharge,
            left_in_keychain: self.left_in_keychain,
            research_question: self
                .live_pricing()
                .and_then(|pricing| pricing.research_question.as_ref())
                .map(research_question_view),
        }
    }

    /// The price list, when live.
    fn live_pricing(&self) -> Option<&Pricing> {
        self.liveness
            .as_ref()
            .filter(|l| l.live)
            .and_then(|l| l.pricing.as_ref())
    }

    /// The packs on sale, when live; a pack whose price or credits do not read is left out.
    fn packs(&self) -> Vec<PackView> {
        self.live_pricing()
            .map(|pricing| pricing.packs.iter().filter_map(pack_view).collect())
            .unwrap_or_default()
    }

    /// A credit's gross worth, from the live price list: what turns the account's credits into
    /// the rupees the lawyer pays. `None`, with one warning that names no figure, when the
    /// list's `credit_inr` or `gst_rate` does not read, so no amount is guessed.
    fn gross_rate(&self) -> Option<GrossRate> {
        let pricing = self.live_pricing()?;
        let rate = GrossRate::from_pricing(pricing);
        if rate.is_none() {
            tracing::warn!("the price list's credit or GST rate does not read: no rupee amounts");
        }
        rate
    }

    fn status(&self, rate: Option<GrossRate>) -> ConnectorStatus {
        if self.signing_in {
            return ConnectorStatus::SigningIn;
        }
        if let Some(Failure { kind, message }) = self.error {
            return ConnectorStatus::Error {
                message: message.to_owned(),
                kind: Some(kind),
            };
        }
        match self.credential {
            None | Some(CredentialStatus::NotAdded) => ConnectorStatus::NotAdded,
            Some(CredentialStatus::SignedOut) => ConnectorStatus::SignedOut,
            Some(CredentialStatus::KeyRevoked) => ConnectorStatus::KeyRevoked,
            // No status of its own on the wire: the sign-in could not be read, and the app
            // points the lawyer to the keychain's Allow by that row's own state.
            Some(CredentialStatus::Unreadable) => ConnectorStatus::Error {
                message: UNREADABLE.to_owned(),
                kind: Some(ConnectorErrorKind::SignInFailed),
            },
            Some(CredentialStatus::SignedIn(kind)) => match &self.out_of_credit {
                Some(OutOfCredit { pay_url }) => ConnectorStatus::OutOfCredit {
                    pay_url: pay_url.as_ref().map(|url| url.as_str().to_owned()),
                },
                None => ConnectorStatus::SignedIn {
                    account_label: None,
                    balance: self
                        .account
                        .as_ref()
                        .map(|account| balance(account, rate, self.account_at)),
                    low: self.low(),
                    method: Some(match kind {
                        CredentialKind::OAuth => ConnectorSignInMethod::Account,
                        CredentialKind::ApiKey => ConnectorSignInMethod::ApiKey,
                    }),
                },
            },
        }
    }

    /// Whether the balance is under ten search pages' worth, by the account's prices or else
    /// the price list's; never low with no balance or no price.
    fn low(&self) -> bool {
        let Some(account) = &self.account else {
            return false;
        };
        let price = account.prices.get(SEARCH_PAGE).copied().or_else(|| {
            self.liveness
                .as_ref()
                .and_then(|liveness| liveness.pricing.as_ref())
                .and_then(|pricing| pricing.prices.get(SEARCH_PAGE).copied())
        });
        price.is_some_and(|price| account.balance_credits < price.saturating_mul(LOW_SEARCH_PAGES))
    }
}

fn pack_view(pack: &Pack) -> Option<PackView> {
    let shown = paise(&pack.gross_inr).zip(i32::try_from(pack.credits).ok());
    if shown.is_none() {
        tracing::warn!(pack = %pack.pack, "a pack whose price or credits do not read is left out");
    }
    let (paise, credits) = shown?;
    Some(PackView {
        pack: pack.pack.clone(),
        credits,
        paise,
        research_questions: pack.research_questions.map(clamp),
        research_questions_text: shown_text(pack.research_questions_text.as_deref()),
    })
}

/// The longest research-question text shown, in characters.
const MAX_SHOWN_TEXT: usize = 80;

/// The connector's research-question text, which the app shows as written, kept only when it is
/// one line of at most [`MAX_SHOWN_TEXT`] characters with no control character; else `None`.
fn shown_text(text: Option<&str>) -> Option<String> {
    let text = text?;
    let plain = !text.contains(['\n', '\r'])
        && !text.chars().any(char::is_control)
        && text.chars().count() <= MAX_SHOWN_TEXT;
    plain.then(|| text.to_owned())
}

/// The connector's estimate of one research question, as sent; its `gross_inr` in paise.
fn research_question_view(question: &ResearchQuestion) -> ResearchQuestionView {
    ResearchQuestionView {
        credits: clamp(question.credits),
        paise: paise(&question.gross_inr),
        basis: question.basis.as_ref().map(|basis| ResearchQuestionBasis {
            new_search_pages: clamp(basis.new_search_pages),
            repeat_search_pages: clamp(basis.repeat_search_pages),
            judgment_opens: clamp(basis.judgment_opens),
            read_credits: clamp(basis.read_credits),
            citator_pages: clamp(basis.citator_pages),
        }),
    }
}

/// The balance, priced from its credits at the gross rate; the account's own `balance_inr` is
/// before GST, so it is not shown.
fn balance(account: &Account, rate: Option<GrossRate>, as_of: Option<Timestamp>) -> Balance {
    Balance {
        credits: clamp(account.balance_credits),
        paise: rate.and_then(|rate| rate.paise(account.balance_credits)),
        as_of,
        research_questions: account.research_questions.map(clamp),
        research_questions_text: shown_text(account.research_questions_text.as_deref()),
    }
}

fn recent_spend(account: &Account, rate: Option<GrossRate>) -> RecentSpend {
    let priced = |credits: i64| rate.and_then(|rate| rate.paise(credits));
    RecentSpend {
        today_credits: clamp(account.spent_today_credits),
        today_paise: priced(account.spent_today_credits),
        days: account
            .recent
            .iter()
            .map(|day| DaySpendView {
                day: day.day.clone(),
                credits: clamp(day.credits),
                paise: priced(day.credits),
            })
            .collect(),
    }
}

/// A count (of credits, pages or questions) in the wire's `i32`, held at its ends.
fn clamp(credits: i64) -> i32 {
    i32::try_from(credits).unwrap_or(if credits < 0 { i32::MIN } else { i32::MAX })
}

#[cfg(test)]
mod tests;
