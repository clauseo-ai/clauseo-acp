//! Clauseo's sample matter: the papers first start's "Try the sample matter" writes into a new
//! matter folder of the lawyer's own (`MatterSource::Sample`, `MatterJob::Create`'s `seed`). A
//! made-up Indian health insurance claim dispute, built for testing and Rohan's to ship: every
//! paper carries the line "Specimen document made for software testing. Not a real policy,
//! person or claim." and no document properties, and no name in it is a real firm's or
//! doctor's (checked 30 Nov 2026). The bytes live in the binary, untouched until a sample is
//! made, so a start never reads them; the app never opens or points at them in place.

/// The sample's papers: each file's name in the new folder, and its bytes.
pub(crate) const PAPERS: &[(&str, &[u8])] = &[
    (
        "01 Client Instruction Note - Arvind Raghavan (13 Nov 2026).docx",
        include_bytes!("../sample/01 Client Instruction Note - Arvind Raghavan (13 Nov 2026).docx"),
    ),
    (
        "02 Policy Schedule - NKH-FS-2024-0048721 (renewal 2026).pdf",
        include_bytes!("../sample/02 Policy Schedule - NKH-FS-2024-0048721 (renewal 2026).pdf"),
    ),
    (
        "03 Policy Wording - Navkiran Family Shield (extract).pdf",
        include_bytes!("../sample/03 Policy Wording - Navkiran Family Shield (extract).pdf"),
    ),
    (
        "04 Online Proposal Form (11 Jan 2024).pdf",
        include_bytes!("../sample/04 Online Proposal Form (11 Jan 2024).pdf"),
    ),
    (
        "05 Premium Receipts and Renewal Declarations 2024-2026.pdf",
        include_bytes!("../sample/05 Premium Receipts and Renewal Declarations 2024-2026.pdf"),
    ),
    (
        "06 Cashless Pre-authorisation Request - Lotus Crest (3 Sep 2026) - scan.pdf",
        include_bytes!(
            "../sample/06 Cashless Pre-authorisation Request - Lotus Crest (3 Sep 2026) - scan.pdf"
        ),
    ),
    (
        "07 Cashless Denial Letter - Kesar Health TPA (4 Sep 2026).pdf",
        include_bytes!("../sample/07 Cashless Denial Letter - Kesar Health TPA (4 Sep 2026).pdf"),
    ),
    (
        "08 Treating Doctor's Letter - Dr Shalini Bapat (5 Sep 2026).pdf",
        include_bytes!("../sample/08 Treating Doctor's Letter - Dr Shalini Bapat (5 Sep 2026).pdf"),
    ),
    (
        "09 Discharge Summary (Lotus Crest) and Death Summary (Government General Hospital).pdf",
        include_bytes!(
            "../sample/09 Discharge Summary (Lotus Crest) and Death Summary (Government General Hospital).pdf"
        ),
    ),
    (
        "10 Hospital Bills and Expenses.xlsx",
        include_bytes!("../sample/10 Hospital Bills and Expenses.xlsx"),
    ),
    (
        "11 Email Thread - Family, Hospital, TPA and Insurer (Sep 2026).pdf",
        include_bytes!(
            "../sample/11 Email Thread - Family, Hospital, TPA and Insurer (Sep 2026).pdf"
        ),
    ),
    (
        "12 Claim Repudiation Letter - Navkiran (15 Oct 2026).pdf",
        include_bytes!("../sample/12 Claim Repudiation Letter - Navkiran (15 Oct 2026).pdf"),
    ),
    (
        "13 Grievance, Insurer Reply and Bima Bharosa Acknowledgment.pdf",
        include_bytes!("../sample/13 Grievance, Insurer Reply and Bima Bharosa Acknowledgment.pdf"),
    ),
    (
        "14 Draft Legal Notice v1 (junior, 15 Nov 2026).docx",
        include_bytes!("../sample/14 Draft Legal Notice v1 (junior, 15 Nov 2026).docx"),
    ),
];

#[cfg(test)]
mod tests {
    use super::PAPERS;

    #[test]
    fn the_sample_has_fourteen_papers_named_as_files_and_none_too_big() {
        assert_eq!(PAPERS.len(), 14);
        let total: usize = PAPERS.iter().map(|(_, bytes)| bytes.len()).sum();
        assert!(total < 600_000, "the sample grew to {total} bytes");
        for (name, bytes) in PAPERS {
            assert!(!bytes.is_empty(), "{name} is empty");
            assert!(
                !name.contains(['/', '\\', ':']),
                "{name} is not a plain file name"
            );
        }
    }
}
