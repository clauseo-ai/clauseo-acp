//! The one Chrome for Testing build this release takes and downloads on a Mac (decision record
//! 0029, "On a Mac, only Clauseo's own copy"): its version, and for each Mac machine the zip's
//! size and SHA-256. The one home of the pin. `super::chrome` takes only
//! `browsers/chrome-<CFT_VERSION>/`, and `super::install` downloads only these zips, refusing one
//! whose size or hash differs. Google's moving Stable and its version list play no part.
//!
//! Bumping it is a step in each release:
//! 1. Pick the build: Stable in Google's version list,
//!    `last-known-good-versions-with-downloads.json` under
//!    <https://googlechromelabs.github.io/chrome-for-testing/>.
//! 2. Fetch both zips, `chrome-mac-arm64.zip` and `chrome-mac-x64.zip`, from [`zip_url`]'s
//!    address for that version (`curl -O`).
//! 3. Hash each (`shasum -a 256`) and note its size in bytes (`stat -f %z`).
//! 4. Write the version, sizes and hashes here, run `cargo test -p clauseo-host --lib pin`, and
//!    note the bump in the release's notes. A Mac with an older copy downloads the new one at
//!    its next start and removes the old.

/// The version this release takes: Stable on 2026-12-07.
pub const CFT_VERSION: &str = "158.0.8127.107";

/// Where Google keeps every Chrome for Testing zip, before `<version>/<platform>/`.
pub const DOWNLOAD_BASE: &str = "https://storage.googleapis.com/chrome-for-testing-public/";

/// One pinned zip: its platform name in Google's layout, its size in bytes, its SHA-256 in lower
/// case hex.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PinnedZip {
    /// `mac-arm64` or `mac-x64`.
    pub platform: &'static str,
    /// The zip's size in bytes.
    pub size: u64,
    /// The zip's SHA-256, 64 lower case hex digits.
    pub sha256: &'static str,
}

/// The pinned zips, one per Mac machine (fetched and hashed 2026-12-07).
pub const CFT_ZIPS: [PinnedZip; 2] = [
    PinnedZip {
        platform: "mac-arm64",
        size: 200_359_156,
        sha256: "e4d6b2ed13ff288fc7500bb6e7398a20c173e74457f8514c0fb930811952f300",
    },
    PinnedZip {
        platform: "mac-x64",
        size: 213_038_890,
        sha256: "49db2fdd120d18f9ca856ddffd1c99e4308ae839e52898c44e1652b0b65a686e",
    },
];

/// What one download must fetch and match, in full: [`for_platform`] in production, a test's own
/// through `HostConfig::with_browser_pin`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Pinned {
    /// The version, which names the folder: `browsers/chrome-<version>/`.
    pub version: String,
    /// The zip's address.
    pub url: String,
    /// The zip's size in bytes.
    pub size: u64,
    /// The zip's SHA-256, lower case hex.
    pub sha256: String,
}

/// The zip's address for `platform` (Google's name, `mac-arm64`) at [`CFT_VERSION`].
pub fn zip_url(platform: &str) -> String {
    format!("{DOWNLOAD_BASE}{CFT_VERSION}/{platform}/chrome-{platform}.zip")
}

/// The pinned download for `platform` (Google's name), or `None` for a machine with no pin.
pub fn for_platform(platform: &str) -> Option<Pinned> {
    let zip = CFT_ZIPS.iter().find(|zip| zip.platform == platform)?;
    Some(Pinned {
        version: CFT_VERSION.to_owned(),
        url: zip_url(platform),
        size: zip.size,
        sha256: zip.sha256.to_owned(),
    })
}

#[cfg(test)]
mod tests;
