//! What the download's tests share: a zip builder, a pin of a fake's zip, and fake tools.

use std::path::Path;
use std::sync::Mutex;

use super::super::{Cancel, Failure, InstallTools};
use crate::browser::chrome::Platform;
use crate::browser::pin::Pinned;
use crate::write;

/// The version every test downloads.
pub(super) const VERSION: &str = "158.0.8127.107";

/// The browser's path inside the unpacked folder on Apple silicon.
pub(super) const MAC_BINARY: &str =
    "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";

/// Its bundle's `Info.plist`, which [`Made::File`] fills with Chrome for Testing's bundle id.
pub(super) const MAC_INFO: &str =
    "chrome-mac-arm64/Google Chrome for Testing.app/Contents/Info.plist";

/// Chrome for Testing's `Info.plist`, as far as the host reads it.
const CFT_INFO: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
<key>CFBundleIdentifier</key>
<string>com.google.chrome.for.testing</string>
</dict>
</plist>
"#;

/// One zip entry: its name, its bytes, and a Unix mode (`0o120777` makes it a link).
pub(super) struct ZipEntry<'a> {
    pub(super) name: &'a str,
    pub(super) bytes: &'a [u8],
    pub(super) mode: Option<u32>,
}

/// A file entry.
pub(super) fn file<'a>(name: &'a str, bytes: &'a [u8]) -> ZipEntry<'a> {
    ZipEntry {
        name,
        bytes,
        mode: None,
    }
}

fn u16_le(out: &mut Vec<u8>, value: usize) {
    out.extend_from_slice(&u16::try_from(value).unwrap().to_le_bytes());
}

fn u32_le(out: &mut Vec<u8>, value: usize) {
    out.extend_from_slice(&u32::try_from(value).unwrap().to_le_bytes());
}

/// A zip of `entries`, stored (no compression), with no CRC: the checks never read either.
pub(super) fn zip(entries: &[ZipEntry<'_>]) -> Vec<u8> {
    let mut out = Vec::new();
    let mut central = Vec::new();
    for entry in entries {
        let offset = out.len();
        u32_le(&mut out, 0x0403_4b50);
        u16_le(&mut out, 20);
        out.extend_from_slice(&[0; 12]); // flags, method, time, date, crc
        u32_le(&mut out, entry.bytes.len());
        u32_le(&mut out, entry.bytes.len());
        u16_le(&mut out, entry.name.len());
        u16_le(&mut out, 0);
        out.extend_from_slice(entry.name.as_bytes());
        out.extend_from_slice(entry.bytes);

        u32_le(&mut central, 0x0201_4b50);
        let made_by = if entry.mode.is_some() { 0x031e } else { 20 };
        u16_le(&mut central, made_by);
        u16_le(&mut central, 20);
        central.extend_from_slice(&[0; 12]); // flags, method, time, date, crc
        u32_le(&mut central, entry.bytes.len());
        u32_le(&mut central, entry.bytes.len());
        u16_le(&mut central, entry.name.len());
        central.extend_from_slice(&[0; 8]); // extra, comment, disk, internal
        let external = entry.mode.map_or(0, |mode| (mode as usize) << 16);
        u32_le(&mut central, external);
        u32_le(&mut central, offset);
        central.extend_from_slice(entry.name.as_bytes());
    }
    let central_at = out.len();
    out.extend_from_slice(&central);
    u32_le(&mut out, 0x0605_4b50);
    out.extend_from_slice(&[0; 4]);
    u16_le(&mut out, entries.len());
    u16_le(&mut out, entries.len());
    u32_le(&mut out, central.len());
    u32_le(&mut out, central_at);
    u16_le(&mut out, 0);
    out
}

/// The pin of `zip` as [`VERSION`]: its size and SHA-256, so the fake's zip passes the check.
pub(super) fn pin_of(zip: &[u8]) -> Pinned {
    Pinned {
        version: VERSION.to_owned(),
        url: crate::browser::pin::zip_url("mac-arm64"),
        size: u64::try_from(zip.len()).unwrap(),
        sha256: clauseo_profile::skills::manifest::sha256_hex(zip),
    }
}

/// What the fake unpack makes, under the unpack folder.
pub(super) enum Made {
    File(&'static str),
    #[cfg(unix)]
    Link(&'static str, &'static str),
}

/// The `Content-Length` the fake download reports.
#[derive(Clone, Copy)]
pub(super) enum Length {
    /// The zip's own size.
    Right,
    /// This size.
    Wrong(u64),
    /// None.
    Missing,
}

/// Fake tools: a fixed free space, zip, `Content-Length`, unpack and signature.
pub(super) struct Fake {
    pub(super) free: u64,
    pub(super) zip: Vec<u8>,
    /// The `Content-Length` the download reports.
    pub(super) length: Length,
    pub(super) made: Vec<Made>,
    pub(super) signed: Result<(), String>,
    /// The download sets the cancel halfway, as the lawyer's click would, and the tool ends.
    pub(super) cancel_in_download: bool,
    /// Each tool called, in order.
    pub(super) calls: Mutex<Vec<&'static str>>,
    /// The proxy each download was given, in order.
    pub(super) proxies: Mutex<Vec<Option<String>>>,
}

impl Fake {
    /// A download that works: the zip holds the Mac browser, pinned as [`VERSION`].
    pub(super) fn working() -> Self {
        Self {
            free: u64::MAX,
            zip: zip(&[file(MAC_BINARY, b"chrome")]),
            length: Length::Right,
            made: vec![Made::File(MAC_BINARY), Made::File(MAC_INFO)],
            signed: Ok(()),
            cancel_in_download: false,
            calls: Mutex::new(Vec::new()),
            proxies: Mutex::new(Vec::new()),
        }
    }

    pub(super) fn calls(&self) -> Vec<&'static str> {
        self.calls.lock().unwrap().clone()
    }

    fn call(&self, name: &'static str) {
        self.calls.lock().unwrap().push(name);
    }
}

impl InstallTools for Fake {
    fn free_bytes(&self, _folder: &Path) -> std::io::Result<u64> {
        Ok(self.free)
    }

    fn download(
        &self,
        _url: &str,
        proxy: Option<&str>,
        zip: &Path,
        cancel: &Cancel,
        progress: &mut dyn FnMut(u64, u64),
    ) -> Result<Option<u64>, Failure> {
        self.call("download");
        self.proxies.lock().unwrap().push(proxy.map(str::to_owned));
        let total = u64::try_from(self.zip.len()).unwrap();
        let half = self.zip.len() / 2;
        write::write_file(zip, &self.zip[..half]).unwrap();
        progress(u64::try_from(half).unwrap(), total);
        if self.cancel_in_download {
            cancel.cancel();
            return Err(Failure::cancelled());
        }
        write::write_file(zip, &self.zip).unwrap();
        progress(total, total);
        Ok(match self.length {
            Length::Right => Some(total),
            Length::Wrong(length) => Some(length),
            Length::Missing => None,
        })
    }

    fn unpack(&self, _zip: &Path, into: &Path, _cancel: &Cancel) -> Result<(), Failure> {
        self.call("unpack");
        for made in &self.made {
            match made {
                Made::File(name) => {
                    let path = into.join(name);
                    write::create_dir_all(path.parent().unwrap()).unwrap();
                    let bytes = if name.ends_with("Info.plist") {
                        CFT_INFO.as_bytes()
                    } else {
                        b"chrome"
                    };
                    write::write_file(&path, bytes).unwrap();
                }
                #[cfg(unix)]
                Made::Link(name, target) => {
                    write::symlink(Path::new(target), &into.join(name)).unwrap();
                }
            }
        }
        Ok(())
    }

    fn verify_signature(
        &self,
        _platform: Platform,
        _folder: &Path,
        _cancel: &Cancel,
    ) -> Result<(), String> {
        self.call("verify_signature");
        self.signed.clone()
    }
}
