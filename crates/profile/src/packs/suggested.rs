//! The skills Clauseo suggests (decision record 0040, "Suggested skills"): its one home. Each is
//! a copy, built into Clauseo, of a skill someone published under a licence that lets Clauseo
//! share it (MIT or Apache-2.0), adapted only where it named a script or a skill Clauseo does not
//! ship, with its `LICENSE` and a `NOTICE` saying where it came from and what Clauseo changed.
//! Clauseo read every file of each on the day `checked` gives.
//!
//! Adding one goes through the same preview and add as a skill from a link
//! (`source::stage_tree` with [`super::source::Tree::Files`], then `install_picked`), so it is
//! checked as any pack is, recorded `added_from: suggested` with its `source_url`, and removed as
//! any skill added here is. Nothing is downloaded.
//!
//! The bytes are pinned: `assets/suggested/suggested.lock` holds each skill's version and the
//! SHA-256 of its files, and a test fails when the files change without a new line there.

use clauseo_protocol::{Date, McpSuggestionRegion, SkillArea, SuggestedSkillId};

/// One suggested skill.
#[derive(Debug, Clone, Copy)]
pub struct Suggested {
    /// Which skill.
    pub id: SuggestedSkillId,
    /// Its folder under `assets/suggested/`, also its `SKILL.md` `name`.
    pub folder: &'static str,
    /// Its version in `suggested.lock`.
    pub version: &'static str,
    /// Whose law it follows; `None` for any country's.
    pub region: Option<McpSuggestionRegion>,
    /// What it is for.
    pub area: SkillArea,
    /// Who wrote it, as they name themselves.
    pub author: &'static str,
    /// Its licence, as an SPDX id.
    pub licence: &'static str,
    /// The skill's own page at the commit Clauseo copied.
    pub source_url: &'static str,
    /// The day Clauseo last read every file of it: year, month, day.
    pub checked: (u16, u8, u8),
    /// Whether first start offers it.
    pub first_start: bool,
    /// Its files, `SKILL.md` first.
    pub files: &'static [(&'static str, &'static [u8])],
}

impl Suggested {
    /// [`Self::checked`] as a date.
    pub fn checked_date(&self) -> Option<Date> {
        let (year, month, day) = self.checked;
        Date::new(year, month, day).ok()
    }
}

/// A suggested skill's three files, from its folder.
macro_rules! files {
    ($folder:literal) => {
        &[
            (
                "SKILL.md",
                include_bytes!(concat!("../../assets/suggested/", $folder, "/SKILL.md")),
            ),
            (
                "LICENSE",
                include_bytes!(concat!("../../assets/suggested/", $folder, "/LICENSE")),
            ),
            (
                "NOTICE",
                include_bytes!(concat!("../../assets/suggested/", $folder, "/NOTICE")),
            ),
        ]
    };
}

/// The day every file below was read.
const CHECKED: (u16, u8, u8) = (2026, 12, 1);

/// Every suggested skill, in the order the app shows them within a country.
pub const CATALOGUE: [Suggested; 9] = [
    Suggested {
        id: SuggestedSkillId::LegalNoticeIn,
        folder: "legal-notice",
        version: "1",
        region: Some(McpSuggestionRegion::India),
        area: SkillArea::Civil,
        author: "Dharmabot AI",
        licence: "MIT",
        source_url: const_format_url::LEGAL_NOTICE,
        checked: CHECKED,
        first_start: true,
        files: files!("legal-notice"),
    },
    Suggested {
        id: SuggestedSkillId::BailApplicationIn,
        folder: "bail-application",
        version: "1",
        region: Some(McpSuggestionRegion::India),
        area: SkillArea::Criminal,
        author: "Dharmabot AI",
        licence: "MIT",
        source_url: const_format_url::BAIL,
        checked: CHECKED,
        first_start: true,
        files: files!("bail-application"),
    },
    Suggested {
        id: SuggestedSkillId::ListOfDatesIn,
        folder: "list-of-dates",
        version: "1",
        region: Some(McpSuggestionRegion::India),
        area: SkillArea::Litigation,
        author: "AI with Ananya",
        licence: "MIT",
        source_url: "https://github.com/aiwithananya/ai-with-ananya-legal-skills/tree/\
23422ab10987d9560cdfbf6a51f9931c47a6a254/list-of-dates-drafter",
        checked: CHECKED,
        first_start: true,
        files: files!("list-of-dates"),
    },
    Suggested {
        id: SuggestedSkillId::ChequeBounceIn,
        folder: "cheque-bounce",
        version: "1",
        region: Some(McpSuggestionRegion::India),
        area: SkillArea::Criminal,
        author: "Dharmabot AI",
        licence: "MIT",
        source_url: const_format_url::CHEQUE,
        checked: CHECKED,
        first_start: false,
        files: files!("cheque-bounce"),
    },
    Suggested {
        id: SuggestedSkillId::WrittenStatementIn,
        folder: "written-statement",
        version: "1",
        region: Some(McpSuggestionRegion::India),
        area: SkillArea::Civil,
        author: "Dharmabot AI",
        licence: "MIT",
        source_url: const_format_url::WRITTEN_STATEMENT,
        checked: CHECKED,
        first_start: false,
        files: files!("written-statement"),
    },
    Suggested {
        id: SuggestedSkillId::NdaReviewIn,
        folder: "nda-review",
        version: "1",
        region: Some(McpSuggestionRegion::India),
        area: SkillArea::Contracts,
        author: "Dharmabot AI",
        licence: "MIT",
        source_url: const_format_url::NDA,
        checked: CHECKED,
        first_start: false,
        files: files!("nda-review"),
    },
    Suggested {
        id: SuggestedSkillId::PreFilingCheckIn,
        folder: "pre-filing-check",
        version: "1",
        region: Some(McpSuggestionRegion::India),
        area: SkillArea::Litigation,
        author: "Dharmabot AI",
        licence: "MIT",
        source_url: const_format_url::PRE_FILING,
        checked: CHECKED,
        first_start: false,
        files: files!("pre-filing-check"),
    },
    Suggested {
        id: SuggestedSkillId::SettlementAgreementUk,
        folder: "settlement-agreement-review",
        version: "1",
        region: Some(McpSuggestionRegion::UnitedKingdom),
        area: SkillArea::Employment,
        author: "Andrew Bird",
        licence: "Apache-2.0",
        source_url: "https://github.com/b1rdmania/settlement-agreement-review/tree/\
434bff56db5d6fb9e885677cdad41d1bcd8d2a27",
        checked: CHECKED,
        first_start: true,
        files: files!("settlement-agreement-review"),
    },
    Suggested {
        id: SuggestedSkillId::ContractReview,
        folder: "contract-review",
        version: "1",
        region: None,
        area: SkillArea::Contracts,
        author: "Anthropic",
        licence: "Apache-2.0",
        source_url: "https://github.com/anthropics/knowledge-work-plugins/tree/\
0f9465302d18cc503f46846404d270678dc2e971/legal/skills/review-contract",
        checked: CHECKED,
        first_start: true,
        files: files!("contract-review"),
    },
];

/// Each Dharmabot Legal Skills page, at the commit Clauseo copied.
mod const_format_url {
    /// `concat!` takes literals only, so the shared start is spelt out in each.
    macro_rules! dharmabot {
        ($skill:literal) => {
            concat!(
                "https://github.com/AdvRahulAR/dharmabot-legal-skills-v1/tree/",
                "41b4d2df6c8e5f56fbafa0bd420ff472064d9279/plugins/dharmabot-legal-skills/skills/",
                $skill
            )
        };
    }
    pub(super) const LEGAL_NOTICE: &str = dharmabot!("legal-notice-drafter");
    pub(super) const BAIL: &str = dharmabot!("bnss-bail-application-drafter");
    pub(super) const CHEQUE: &str = dharmabot!("cheque-dishonour-case-drafter");
    pub(super) const WRITTEN_STATEMENT: &str = dharmabot!("written-statement-drafter");
    pub(super) const NDA: &str = dharmabot!("nda-triage-reviewer");
    pub(super) const PRE_FILING: &str = dharmabot!("pre-filing-verification-checker");
}

/// The suggested skill `id`.
pub fn get(id: SuggestedSkillId) -> Option<&'static Suggested> {
    CATALOGUE.iter().find(|skill| skill.id == id)
}

/// The suggested skill whose page is `url`: how a skill added from the list is known again.
pub fn by_source_url(url: &str) -> Option<&'static Suggested> {
    CATALOGUE.iter().find(|skill| skill.source_url == url)
}

/// The wire name of `id` (`legal_notice_in`), as `AddonFrom::text` carries it.
pub fn wire_id(id: SuggestedSkillId) -> String {
    serde_json::to_value(id)
        .ok()
        .and_then(|value| value.as_str().map(str::to_owned))
        .unwrap_or_default()
}
