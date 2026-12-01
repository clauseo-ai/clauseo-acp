//! The skills Clauseo suggests (`packs::suggested`): each one's built-in files are exactly its
//! folder's, pinned in `suggested.lock`, licensed for sharing, and each stages and installs as an
//! instruction-only pack recorded `added_from: suggested` with its page, known again by it.

use std::collections::BTreeSet;
use std::path::Path;

use clauseo_protocol::{Date, SuggestedSkillId};
use sha2::{Digest as _, Sha256};

use super::Scratch;
use clauseo_profile::packs::source::{
    ADDING_DIR, FromKind, Origin, Tree, install_picked, open_preview, stage_tree,
};
use clauseo_profile::packs::suggested::{CATALOGUE, by_source_url, get, wire_id};
use clauseo_profile::packs::{PACK_MANIFEST, PACKS_DIR, manifest};

const NOW: i64 = 1_800_000_000_000;

/// Every id, in the catalogue's order; `all_ids` checks none is missing by an exhaustive match.
const IDS: [SuggestedSkillId; 61] = {
    use SuggestedSkillId as S;
    [
        S::LegalNoticeIn,
        S::ChequeBounceIn,
        S::BailApplicationIn,
        S::WrittenStatementIn,
        S::ListOfDatesIn,
        S::PreFilingCheckIn,
        S::NdaReviewIn,
        S::ContractReview,
        S::SettlementAgreementUk,
        S::SynopsisIn,
        S::PlaintIn,
        S::ReplicationIn,
        S::InterimInjunctionIn,
        S::InterlocutoryApplicationIn,
        S::CivilAppealIn,
        S::ExecutionPetitionIn,
        S::QuashingPetitionIn,
        S::CriminalComplaintIn,
        S::BnssTransitionIn,
        S::WritPetitionIn,
        S::SpecialLeavePetitionIn,
        S::ArbitrationNoticeIn,
        S::ArbitrationInterimReliefIn,
        S::ArbitratorAppointmentIn,
        S::AwardChallengeIn,
        S::MsaSowIn,
        S::SaasAgreementReviewIn,
        S::ShareholdersAgreementIn,
        S::BoardResolutionsIn,
        S::RocComplianceIn,
        S::DueDiligenceIn,
        S::IbcApplicationIn,
        S::SarfaesiIn,
        S::ConsumerComplaintIn,
        S::LeaseLicenceIn,
        S::TitleDiligenceIn,
        S::ReraComplaintIn,
        S::MaintenancePetitionIn,
        S::MutualConsentDivorceIn,
        S::DomesticViolenceIn,
        S::EmploymentContractIn,
        S::LabourCodesComplianceIn,
        S::TerminationRetrenchmentIn,
        S::GstNoticeReplyIn,
        S::IncomeTaxNoticeReplyIn,
        S::TrademarkExamReplyIn,
        S::IpInfringementIn,
        S::ComplianceCalendarIn,
        S::ResearchMemoIn,
        S::LegalOpinionIn,
        S::ChronologyAny,
        S::ParticularsOfClaimReviewUk,
        S::WitnessStatementReviewUk,
        S::DisclosureListReviewUk,
        S::TerminationReviewUk,
        S::AmendmentHistory,
        S::NdaTriage,
        S::SaasContractReviewUs,
        S::CopyrightTakedownUs,
        S::DsarResponseEu,
        S::PrivacyImpactAssessmentEu,
    ]
};

/// Every id, by an exhaustive match: a new id does not compile until it is listed here.
fn all_ids() -> Vec<SuggestedSkillId> {
    use SuggestedSkillId as S;
    let ids = IDS;
    for id in ids {
        match id {
            S::LegalNoticeIn
            | S::ChequeBounceIn
            | S::BailApplicationIn
            | S::WrittenStatementIn
            | S::ListOfDatesIn
            | S::PreFilingCheckIn
            | S::NdaReviewIn
            | S::ContractReview
            | S::SettlementAgreementUk
            | S::SynopsisIn
            | S::PlaintIn
            | S::ReplicationIn
            | S::InterimInjunctionIn
            | S::InterlocutoryApplicationIn
            | S::CivilAppealIn
            | S::ExecutionPetitionIn
            | S::QuashingPetitionIn
            | S::CriminalComplaintIn
            | S::BnssTransitionIn
            | S::WritPetitionIn
            | S::SpecialLeavePetitionIn
            | S::ArbitrationNoticeIn
            | S::ArbitrationInterimReliefIn
            | S::ArbitratorAppointmentIn
            | S::AwardChallengeIn
            | S::MsaSowIn
            | S::SaasAgreementReviewIn
            | S::ShareholdersAgreementIn
            | S::BoardResolutionsIn
            | S::RocComplianceIn
            | S::DueDiligenceIn
            | S::IbcApplicationIn
            | S::SarfaesiIn
            | S::ConsumerComplaintIn
            | S::LeaseLicenceIn
            | S::TitleDiligenceIn
            | S::ReraComplaintIn
            | S::MaintenancePetitionIn
            | S::MutualConsentDivorceIn
            | S::DomesticViolenceIn
            | S::EmploymentContractIn
            | S::LabourCodesComplianceIn
            | S::TerminationRetrenchmentIn
            | S::GstNoticeReplyIn
            | S::IncomeTaxNoticeReplyIn
            | S::TrademarkExamReplyIn
            | S::IpInfringementIn
            | S::ComplianceCalendarIn
            | S::ResearchMemoIn
            | S::LegalOpinionIn
            | S::ChronologyAny
            | S::ParticularsOfClaimReviewUk
            | S::WitnessStatementReviewUk
            | S::DisclosureListReviewUk
            | S::TerminationReviewUk
            | S::AmendmentHistory
            | S::NdaTriage
            | S::SaasContractReviewUs
            | S::CopyrightTakedownUs
            | S::DsarResponseEu
            | S::PrivacyImpactAssessmentEu => {}
        }
    }
    ids.to_vec()
}

fn assets() -> std::path::PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("assets/suggested")
}

#[test]
fn every_id_has_one_entry_and_every_folder_is_listed() {
    let ids = all_ids();
    assert_eq!(CATALOGUE.len(), ids.len());
    for id in ids {
        assert_eq!(CATALOGUE.iter().filter(|s| s.id == id).count(), 1, "{id:?}");
        assert!(get(id).is_some());
    }
    let folders: BTreeSet<String> = std::fs::read_dir(assets())
        .unwrap()
        .flatten()
        .filter(|entry| entry.path().is_dir())
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .collect();
    let listed: BTreeSet<String> = CATALOGUE.iter().map(|s| s.folder.to_owned()).collect();
    assert_eq!(folders, listed);
}

#[test]
fn each_skills_files_are_its_folders_licensed_and_attributed() {
    let mut urls = BTreeSet::new();
    for skill in &CATALOGUE {
        let folder = assets().join(skill.folder);
        let on_disk: BTreeSet<String> = std::fs::read_dir(&folder)
            .unwrap()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .collect();
        let built: BTreeSet<String> = skill.files.iter().map(|(p, _)| (*p).to_owned()).collect();
        assert_eq!(on_disk, built, "{}", skill.folder);
        for (path, bytes) in skill.files {
            assert_eq!(&std::fs::read(folder.join(path)).unwrap(), bytes, "{path}");
        }
        let text = |name: &str| {
            let (_, bytes) = skill.files.iter().find(|(p, _)| *p == name).unwrap();
            String::from_utf8(bytes.to_vec()).unwrap()
        };
        let licence = text("LICENSE");
        match skill.licence {
            "MIT" => assert!(licence.starts_with("MIT License"), "{}", skill.folder),
            "Apache-2.0" => assert!(licence.contains("Apache License"), "{}", skill.folder),
            other => panic!("{}: {other} is not a licence Clauseo bundles", skill.folder),
        }
        let notice = text("NOTICE");
        assert!(notice.starts_with("This skill is adapted by Clauseo from"));
        let repo: Vec<&str> = skill.source_url.split('/').take(5).collect();
        assert!(
            notice.contains(&repo.join("/")),
            "{}: {notice}",
            skill.folder
        );
        let skill_md = text("SKILL.md");
        assert!(skill_md.starts_with(&format!("---\nname: {}\n", skill.folder)));
        assert!(!skill_md.contains("!`") && !skill_md.contains("<!--"));
        assert!(skill.source_url.starts_with("https://github.com/"));
        assert!(urls.insert(skill.source_url), "{} twice", skill.source_url);
        assert_eq!(
            by_source_url(skill.source_url).map(|s| s.id),
            Some(skill.id)
        );
        assert!(skill.checked_date().is_some());
    }
}

/// The hash `versions.lock` takes (decision record 0031): each file's path, 0, bytes, 0, sorted.
fn hash_of(files: &[(&str, &[u8])]) -> String {
    let mut files = files.to_vec();
    files.sort_by(|a, b| a.0.as_bytes().cmp(b.0.as_bytes()));
    let mut hasher = Sha256::new();
    for (path, bytes) in files {
        hasher.update(path.as_bytes());
        hasher.update([0]);
        hasher.update(bytes);
        hasher.update([0]);
    }
    hasher
        .finalize()
        .iter()
        .fold(String::new(), |mut out, byte| {
            use std::fmt::Write as _;
            let _infallible = write!(out, "{byte:02x}");
            out
        })
}

/// The lock's lines as `(skill, version, hash)`; `Err` naming the line when one is not
/// `<skill> <version> <hash>`, or pins a skill's version already pinned to another hash.
fn pins(lock: &str) -> Result<BTreeSet<(String, String, String)>, String> {
    let mut lines = BTreeSet::new();
    let mut hashes = std::collections::BTreeMap::new();
    for line in lock
        .lines()
        .filter(|line| !line.starts_with('#') && !line.trim().is_empty())
    {
        let parts: Vec<&str> = line.split(' ').collect();
        let [skill, version, hash] = parts[..] else {
            return Err(format!("`{line}` is not `<skill> <version> <hash>`"));
        };
        let earlier = hashes.insert((skill.to_owned(), version.to_owned()), hash.to_owned());
        if earlier.is_some_and(|earlier| earlier != hash) {
            return Err(format!(
                "`{line}` pins {skill} {version} again, to another hash"
            ));
        }
        lines.insert((skill.to_owned(), version.to_owned(), hash.to_owned()));
    }
    Ok(lines)
}

#[test]
fn a_lock_that_pins_one_version_to_two_hashes_is_refused() {
    let lock = "# head\nnda-review 1 aaaa\nnda-review 2 bbbb\nnda-review 1 aaaa\n";
    assert_eq!(pins(lock).map(|lines| lines.len()), Ok(2));
    let twice = "nda-review 1 aaaa\nnda-review 1 cccc\n";
    assert_eq!(
        pins(twice),
        Err("`nda-review 1 cccc` pins nda-review 1 again, to another hash".to_owned())
    );
}

#[test]
fn suggested_lock_pins_each_skills_files_at_its_version() {
    let lock = std::fs::read_to_string(assets().join("suggested.lock")).unwrap();
    let lines = pins(&lock).unwrap_or_else(|error| panic!("{error}"));
    for skill in &CATALOGUE {
        let line = (
            skill.folder.to_owned(),
            skill.version.to_owned(),
            hash_of(skill.files),
        );
        assert!(
            lines.contains(&line),
            "{}'s files ({}) are not pinned under version {}: add a line",
            skill.folder,
            line.2,
            skill.version
        );
    }
}

#[test]
fn every_suggested_skill_stages_and_installs_as_an_instruction_only_pack() {
    let data = Scratch::new("suggested-install");
    let adding = data.path().join(ADDING_DIR);
    let packs = data.path().join(PACKS_DIR);
    let today = Date::new(2026, 12, 1).unwrap();
    for skill in &CATALOGUE {
        let origin = Origin {
            kind: FromKind::Suggested,
            text: wire_id(skill.id),
            source_url: Some(skill.source_url.to_owned()),
        };
        let preview = stage_tree(&adding, Tree::Files(skill.files), origin, None, NOW).unwrap();
        let [found] = &preview.skills[..] else {
            panic!("{}: {:?}", skill.folder, preview.skills);
        };
        assert_eq!(found.name, skill.folder);
        assert_eq!(found.problem, None, "{}", skill.folder);
        assert!(!found.has_scripts, "{}", skill.folder);
        assert!(
            found.body.starts_with('#'),
            "{}: {}",
            skill.folder,
            found.body
        );
        let staged = open_preview(&adding, &preview.token, NOW).unwrap();
        let installed = install_picked(
            &staged,
            skill.folder,
            (&packs, &adding),
            (today, false),
            &|_| true,
        )
        .unwrap()
        .unwrap();
        assert_eq!(installed.id.as_str(), skill.folder);
        let bytes = std::fs::read(packs.join(skill.folder).join(PACK_MANIFEST)).unwrap();
        let read = manifest::parse(&bytes).unwrap();
        assert_eq!(read.added_from, Some(FromKind::Suggested));
        assert_eq!(read.source_url, skill.source_url);
        assert!(read.instruction_only, "{}", skill.folder);
    }
}

#[test]
fn a_wire_id_is_the_snake_case_name() {
    assert_eq!(
        wire_id(SuggestedSkillId::BailApplicationIn),
        "bail_application_in"
    );
    assert_eq!(
        wire_id(SuggestedSkillId::SettlementAgreementUk),
        "settlement_agreement_uk"
    );
}
