//! `HostCommand::OpenKnownPage`: the app's fixed pages, each URL's one home, and their open. A
//! window names the page, never the URL, so the settings window, which has no `open_external`
//! (decision record 0028), can open these and nothing else. The open is `open_external`'s for a
//! link with no visible text: the same link check, gate and confirm rule. A suggested tool's key
//! page is named by the tool's id, and its URL read from the host's built-in list
//! (`clauseo_host::suggested_key_page`), its one home.

use clauseo_protocol::{ErrorCode, HostError, KnownPage, Language};

use super::{Ask, LinkConfirm, Now, Opener, check_link, gate::Gate, open_external};

/// The page's URL. The two training pages are where each provider keeps its model training
/// switch (checked 1 Dec 2026; the first start's and Privacy's training rows name the path in
/// case the address ever stops opening it), the two pricing pages each provider's plans, the
/// source page Clauseo's own repository (Settings › About), and a tool's key page the one the
/// host's suggested list holds for it: `command.invalid` for a tool that takes no key.
pub(crate) fn known_page_url(page: KnownPage) -> Result<&'static str, HostError> {
    Ok(match page {
        // Not in OpenAI's help, but it opens Data controls (Rohan, 1 Dec 2026).
        KnownPage::ChatgptDataControls => "https://chatgpt.com/#settings/DataControls",
        KnownPage::ClaudePrivacy => "https://claude.ai/settings/data-privacy-controls",
        KnownPage::ChatgptPricing => "https://chatgpt.com/pricing",
        KnownPage::ClaudePricing => "https://claude.com/pricing",
        KnownPage::SourceCode => "https://github.com/clauseo-ai/clauseo-acp",
        KnownPage::ToolKeyPage { tool } => clauseo_host::suggested_key_page(tool)
            .ok_or_else(|| HostError::new(ErrorCode::CommandInvalid, "this tool takes no key"))?,
    })
}

/// Opens `page` in the default browser through `open_external`'s path: `check_link`, then the
/// gate (`command.conflict` while another open is in progress, after a decline, or within
/// `BETWEEN_OPENS` of a link opened with no confirm), and a confirm only where `needs_confirm`
/// would ask for a link with no visible text (none of today's pages). A page with no URL
/// (`known_page_url`) opens nothing.
pub(crate) async fn open_known_page(
    confirm: &dyn LinkConfirm,
    opener: &dyn Opener,
    gate: &Gate,
    now: Now<'_>,
    language: Language,
    page: KnownPage,
) -> Result<(), HostError> {
    let link = check_link(known_page_url(page)?)?;
    open_external(
        confirm,
        opener,
        gate,
        now,
        language,
        &link,
        Ask::IfMisleading(None),
    )
    .await
}
