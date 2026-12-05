//! Adding a skill from where a lawyer finds it (decision record 0040, "Adding from a link"),
//! in two steps so the lawyer sees what and from where before anything is added:
//! `HostQuery::PreviewSkill` (answered [`SkillPreview`]) then `HostCommand::AddSkills`; and
//! the skills.sh catalogue's search, `HostQuery::SearchSkills` (answered [`SkillSearch`]).
//!
//! View types: the app and the host ship together, so every enum here is closed (decision
//! record 0002).

use serde::{Deserialize, Serialize};

use crate::{AddonFrom, Date, Error, McpSuggestionRegion};

/// The most skills one `AddSkills` picks (a pack's own cap on skills is 32 per pack; each
/// picked skill is its own pack, so this bounds one command's work).
pub(crate) const MAX_PICKS: usize = 64;

/// The most bytes of a picked name or a token.
const NAME_MAX: usize = 200;

/// `AddSkills`' shape: a token of 1 to 200 bytes, 1 to [`MAX_PICKS`] names, each 1 to 200
/// bytes. Whether the preview holds the names is state, the host's to check.
pub(crate) fn check_add(token: &str, pick: &[String]) -> Result<(), Error> {
    let bad = |rule| {
        Err(Error::Format {
            kind: "AddSkills",
            rule,
        })
    };
    if token.is_empty() || token.len() > NAME_MAX {
        return bad("the token is 1 to 200 bytes");
    }
    if pick.is_empty() || pick.len() > MAX_PICKS {
        return bad("pick names 1 to 64 skills");
    }
    if pick
        .iter()
        .any(|name| name.is_empty() || name.len() > NAME_MAX)
    {
        return bad("each picked name is 1 to 200 bytes");
    }
    Ok(())
}

/// Where a preview reads from. JSON: `{"skills_sh": "anthropics/skills"}`,
/// `{"url": "https://github.com/owner/repo"}` or `{"path": "<what pick_skill returned>"}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum SkillFrom {
    /// A skills.sh name: `owner/repo`, `owner/repo/skill`, `owner/repo@ref` or
    /// `owner/repo@ref/skill`. Read from GitHub's archive of the repository.
    SkillsSh(String),
    /// An `https` link: a GitHub repository (optionally `/tree/<ref>/<path>`), a skills.sh
    /// page, or a `.zip`.
    Url(String),
    /// A folder, a `SKILL.md` or a `.zip` on this computer, as `pick_skill` returned it.
    Path(String),
    /// A skill Clauseo suggests (`SuggestedSkills`), from the copy built into Clauseo: nothing
    /// is downloaded.
    Suggested(SuggestedSkillId),
    /// Every skill another app keeps on this computer (decision record 0066), copied into the
    /// preview's own folder as read, so what is added is what was shown.
    App(crate::SkillApp),
}

/// `PreviewSkill`'s answer: the token `AddSkills` names it by (it lasts 30 minutes), where it
/// came from, and each skill found that can be added.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct SkillPreview {
    /// The preview's token.
    pub token: String,
    /// Where it came from, as the list's `from` will say it.
    pub from: AddonFrom,
    /// The skills found, in the order found.
    pub skills: Vec<PreviewedSkill>,
}

/// One skill a preview found.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct PreviewedSkill {
    /// Its `SKILL.md` `name`; `AddSkills`' `pick` names it by this.
    pub name: String,
    /// Its `SKILL.md` `description`, on one line, at most 200 characters.
    pub description: String,
    /// Whether it holds a file an agent could run (anything but Markdown, text and images, or a
    /// file marked executable).
    pub has_scripts: bool,
    /// Whether a skill added before holds its id: adding it replaces that one.
    pub already_added: bool,
    /// What the skill tells the agent: its `SKILL.md` after the frontmatter, at most
    /// [`BODY_MAX`] bytes (cut at a character), so the lawyer can read it before adding it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub body: Option<String>,
}

/// The most bytes of a previewed skill's `body`.
pub const BODY_MAX: usize = 64 * 1024;

/// `SearchSkills`' answer: at most 30 catalogue items, most relevant first.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct SkillSearch {
    /// The items.
    pub items: Vec<CatalogueItem>,
}

/// One skills.sh catalogue item.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct CatalogueItem {
    /// `owner/repo/skill`: `PreviewSkill {"skills_sh": id}` previews it.
    pub id: String,
    /// Its name.
    pub name: String,
    /// `owner/repo`, the GitHub repository it comes from.
    pub source: String,
    /// How many times it was installed, as skills.sh counts (capped at `u32::MAX`, so it reads
    /// as a plain number in TypeScript).
    pub installs: u32,
    /// Its page: `https://skills.sh/<id>`.
    pub page: String,
}

/// The skills Clauseo suggests, each a copy built into Clauseo of a skill someone published
/// under a licence that lets Clauseo share it (`profile::packs::suggested`, its one home). The
/// app words each by id (its name and what it does); the host gives the rest.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum SuggestedSkillId {
    /// A legal notice, or a reply to one (India).
    LegalNoticeIn,
    /// A cheque-bounce case under section 138 of the Negotiable Instruments Act (India).
    ChequeBounceIn,
    /// A bail or anticipatory bail application under the BNSS (India).
    BailApplicationIn,
    /// A written statement in a civil suit (India).
    WrittenStatementIn,
    /// A list of dates and events for a filing (India).
    ListOfDatesIn,
    /// The checks a draft passes before it is filed (India).
    PreFilingCheckIn,
    /// An incoming NDA, rated and marked up (India).
    NdaReviewIn,
    /// A commercial contract reviewed against a playbook (any country's law).
    ContractReview,
    /// An employment settlement agreement (England and Wales).
    SettlementAgreementUk,
    /// Synopsis (India).
    SynopsisIn,
    /// Plaint (India).
    PlaintIn,
    /// Replication (India).
    ReplicationIn,
    /// Interim injunction (India).
    InterimInjunctionIn,
    /// Application in a suit (India).
    InterlocutoryApplicationIn,
    /// Civil appeal or revision (India).
    CivilAppealIn,
    /// Execution petition (India).
    ExecutionPetitionIn,
    /// Quashing petition (India).
    QuashingPetitionIn,
    /// Criminal complaint (India).
    CriminalComplaintIn,
    /// Old or new criminal laws (India).
    BnssTransitionIn,
    /// Writ petition (India).
    WritPetitionIn,
    /// Special leave petition (India).
    SpecialLeavePetitionIn,
    /// Notice invoking arbitration (India).
    ArbitrationNoticeIn,
    /// Interim relief in arbitration (India).
    ArbitrationInterimReliefIn,
    /// Appointing an arbitrator (India).
    ArbitratorAppointmentIn,
    /// Challenging an award (India).
    AwardChallengeIn,
    /// Services agreement (India).
    MsaSowIn,
    /// Software-as-a-service agreement review (India).
    SaasAgreementReviewIn,
    /// Shareholders' agreement (India).
    ShareholdersAgreementIn,
    /// Board meeting papers (India).
    BoardResolutionsIn,
    /// Company filings check (India).
    RocComplianceIn,
    /// Due diligence (India).
    DueDiligenceIn,
    /// Insolvency application (India).
    IbcApplicationIn,
    /// SARFAESI action (India).
    SarfaesiIn,
    /// Consumer complaint (India).
    ConsumerComplaintIn,
    /// Lease or leave and licence (India).
    LeaseLicenceIn,
    /// Title report (India).
    TitleDiligenceIn,
    /// RERA complaint (India).
    ReraComplaintIn,
    /// Maintenance petition (India).
    MaintenancePetitionIn,
    /// Divorce by mutual consent (India).
    MutualConsentDivorceIn,
    /// Domestic violence application (India).
    DomesticViolenceIn,
    /// Employment contract (India).
    EmploymentContractIn,
    /// Labour codes check (India).
    LabourCodesComplianceIn,
    /// Ending employment (India).
    TerminationRetrenchmentIn,
    /// GST notice reply (India).
    GstNoticeReplyIn,
    /// Income-tax notice reply (India).
    IncomeTaxNoticeReplyIn,
    /// Trade mark objection reply (India).
    TrademarkExamReplyIn,
    /// IP infringement (India).
    IpInfringementIn,
    /// Compliance calendar (India).
    ComplianceCalendarIn,
    /// Research memo (India).
    ResearchMemoIn,
    /// Legal opinion (India).
    LegalOpinionIn,
    /// Chronology (any country's law).
    ChronologyAny,
    /// Particulars of claim review (England and Wales).
    ParticularsOfClaimReviewUk,
    /// Witness statement review (England and Wales).
    WitnessStatementReviewUk,
    /// Disclosure list review (England and Wales).
    DisclosureListReviewUk,
    /// Dismissal check (England and Wales).
    TerminationReviewUk,
    /// Contract amendments (any country's law).
    AmendmentHistory,
    /// NDA triage (any country's law).
    NdaTriage,
    /// Software-as-a-service contract review (the United States).
    SaasContractReviewUs,
    /// Copyright takedown (the United States).
    CopyrightTakedownUs,
    /// Subject access request (the European Union).
    DsarResponseEu,
    /// Privacy impact assessment (the European Union).
    PrivacyImpactAssessmentEu,
}

/// What kind of work a suggested skill is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum SkillArea {
    /// Work on any court filing: chronologies, checks before filing.
    Litigation,
    /// Civil suits and notices.
    Civil,
    /// Criminal cases.
    Criminal,
    /// Contracts and commercial work.
    Contracts,
    /// Company law: board papers, filings, due diligence.
    Corporate,
    /// Arbitration: notices, interim relief, appointment, challenges to an award.
    Arbitration,
    /// Insolvency and the recovery of debts (the IBC, SARFAESI, debts recovery tribunals).
    Insolvency,
    /// Consumer disputes.
    Consumer,
    /// Property, title and real estate.
    Property,
    /// Family law: maintenance, divorce, protection orders.
    Family,
    /// Employment and labour law.
    Employment,
    /// Tax: notices, replies and appeals.
    Tax,
    /// Intellectual property.
    IntellectualProperty,
    /// Writ petitions and other constitutional remedies.
    Writs,
    /// Data protection and privacy.
    Privacy,
    /// Research memos, opinions and letters to clients.
    Advice,
    /// Compliance: calendars and checks against what the law requires.
    Compliance,
}

/// One skill Clauseo suggests (`SuggestedSkills`): where it comes from, whose law it follows
/// and what it is for. Whether it is added is the skills list's (an added row whose `from` is
/// `{"kind": "suggested", "text": <id>}`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct SuggestedSkill {
    /// Which skill.
    pub id: SuggestedSkillId,
    /// Whose law it follows; `None` for one that follows no one country's.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub region: Option<McpSuggestionRegion>,
    /// What it is for.
    pub area: SkillArea,
    /// Who wrote it, as they name themselves.
    pub author: String,
    /// Its licence, as an SPDX id (`MIT`).
    pub licence: String,
    /// Where it was published: an `https` page.
    pub source_url: String,
    /// The day Clauseo last read every file of it.
    pub checked: Date,
    /// Whether first start offers it too; every suggestion is in Skills and Settings.
    pub first_start: bool,
}

/// A skill the lawyer writes in Clauseo, as its form holds it (`SaveSkill`, `WrittenSkill`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct WrittenSkill {
    /// Its name: 1 to [`WRITTEN_NAME_MAX`] characters.
    pub name: String,
    /// When Clauseo should use it: 1 to [`WRITTEN_WHEN_MAX`] characters, kept on one line.
    pub when: String,
    /// What Clauseo should do: 1 to [`WRITTEN_STEPS_MAX`] bytes.
    pub steps: String,
}

/// The most characters of a written skill's name.
pub const WRITTEN_NAME_MAX: usize = 80;

/// The most characters of a written skill's `when` (Claude Code's own cap on a description).
pub const WRITTEN_WHEN_MAX: usize = 1024;

/// The most bytes of a written skill's `steps`.
pub const WRITTEN_STEPS_MAX: usize = 100 * 1024;

/// `SaveSkill`'s shape: each field non-blank and within its cap. Whether the text makes a skill
/// that loads is the host's check.
pub(crate) fn check_written(skill: &WrittenSkill) -> Result<(), Error> {
    let bad = |rule| {
        Err(Error::Format {
            kind: "SaveSkill",
            rule,
        })
    };
    if skill.name.trim().is_empty() || skill.name.chars().count() > WRITTEN_NAME_MAX {
        return bad("the name is 1 to 80 characters");
    }
    if skill.when.trim().is_empty() || skill.when.chars().count() > WRITTEN_WHEN_MAX {
        return bad("when is 1 to 1,024 characters");
    }
    if skill.steps.trim().is_empty() || skill.steps.len() > WRITTEN_STEPS_MAX {
        return bad("the steps are 1 to 100 KiB");
    }
    Ok(())
}
