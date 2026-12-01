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
                include_bytes!(concat!(
                    env!("CARGO_MANIFEST_DIR"),
                    "/assets/suggested/",
                    $folder,
                    "/SKILL.md"
                )),
            ),
            (
                "LICENSE",
                include_bytes!(concat!(
                    env!("CARGO_MANIFEST_DIR"),
                    "/assets/suggested/",
                    $folder,
                    "/LICENSE"
                )),
            ),
            (
                "NOTICE",
                include_bytes!(concat!(
                    env!("CARGO_MANIFEST_DIR"),
                    "/assets/suggested/",
                    $folder,
                    "/NOTICE"
                )),
            ),
        ]
    };
}

/// The day every file below was read.
const CHECKED: (u16, u8, u8) = (2026, 12, 1);

/// One entry, read on [`CHECKED`]: `skill!(Id, "folder", region, Area, "author", "licence",
/// page, first_start)`, version 1, or with `, version: "2"` after it when its files changed
/// (each version pinned in `suggested.lock`).
macro_rules! skill {
    (
        $id:ident, $folder:literal, $region:expr, $area:ident, $author:literal, $licence:literal,
        $url:expr, $first:literal
    ) => {
        skill!($id, $folder, $region, $area, $author, $licence, $url, $first, version: "1")
    };
    (
        $id:ident, $folder:literal, $region:expr, $area:ident, $author:literal, $licence:literal,
        $url:expr, $first:literal, version: $version:literal
    ) => {
        Suggested {
            id: SuggestedSkillId::$id,
            folder: $folder,
            version: $version,
            region: $region,
            area: SkillArea::$area,
            author: $author,
            licence: $licence,
            source_url: $url,
            checked: CHECKED,
            first_start: $first,
            files: files!($folder),
        }
    };
}

/// One Dharmabot Legal Skills skill (India, MIT): its id, folder, kind of work, its name in
/// Dharmabot and whether first start offers it.
macro_rules! dharmabot {
    ($id:ident, $folder:literal, $area:ident, $source:literal, $first:literal) => {
        skill!(
            $id,
            $folder,
            Some(McpSuggestionRegion::India),
            $area,
            "Dharmabot AI",
            "MIT",
            concat!(
                "https://github.com/AdvRahulAR/dharmabot-legal-skills-v1/tree/",
                "41b4d2df6c8e5f56fbafa0bd420ff472064d9279/plugins/dharmabot-legal-skills/skills/",
                $source
            ),
            $first
        )
    };
}

/// One AI with Ananya Legal Skills skill (India, MIT), as [`dharmabot!`] gives one.
macro_rules! ananya {
    ($id:ident, $folder:literal, $area:ident, $source:literal, $first:literal) => {
        skill!(
            $id,
            $folder,
            Some(McpSuggestionRegion::India),
            $area,
            "AI with Ananya",
            "MIT",
            concat!(
                "https://github.com/aiwithananya/ai-with-ananya-legal-skills/tree/",
                "23422ab10987d9560cdfbf6a51f9931c47a6a254/",
                $source
            ),
            $first
        )
    };
}

mod catalogue;
pub use catalogue::CATALOGUE;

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
