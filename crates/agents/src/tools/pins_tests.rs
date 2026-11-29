//! The pinned files: each as reviewed (its digest), each pin exact and hashed, and the checks
//! refusing a file that drifts from that.

use serde_json::Value;

use super::{TOOLS, ToolKind, ToolPins};

/// A `requirements.txt` holds only exact pins, each with at least one SHA-256: a line
/// `name==version` (an environment marker after ` ; ` allowed) ending in ` \`, then its
/// `    --hash=sha256:<64 hex>` lines, each but the last ending in ` \`. Returns the names.
fn check_requirements(text: &str) -> Result<Vec<String>, String> {
    let mut names = Vec::new();
    let mut lines = text.lines().peekable();
    while let Some(line) = lines.next() {
        if line.trim().is_empty() {
            continue;
        }
        let head = line
            .strip_suffix(" \\")
            .ok_or_else(|| format!("a pin with no hash: {line}"))?;
        let pin = head.split(" ; ").next().unwrap_or_default();
        let (name, version) = pin
            .split_once("==")
            .ok_or_else(|| format!("not an exact pin: {line}"))?;
        let plain = |s: &str| {
            !s.is_empty()
                && s.chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        };
        if !plain(name) || !plain(version) {
            return Err(format!("not a plain name and version: {line}"));
        }
        let mut hashes = 0;
        loop {
            let Some(next) = lines.next() else {
                return Err(format!("{name}: the file ends inside its hashes"));
            };
            let (hash, more) = match next.strip_suffix(" \\") {
                Some(hash) => (hash, true),
                None => (next, false),
            };
            let hex = hash
                .strip_prefix("    --hash=sha256:")
                .ok_or_else(|| format!("{name}: not a SHA-256 line: {next}"))?;
            if hex.len() != 64
                || !hex
                    .bytes()
                    .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
            {
                return Err(format!("{name}: not a SHA-256: {hex}"));
            }
            hashes += 1;
            if !more {
                break;
            }
        }
        if hashes == 0 {
            return Err(format!("{name}: no hash"));
        }
        names.push(name.to_owned());
    }
    Ok(names)
}

/// A `package.json` with one exact dependency, `package`, and a v3 lock of it whose every entry
/// comes from the npm registry over https with a SHA-512 integrity, runs no install script and
/// links nothing.
fn check_npm(package: &str, manifest: &str, lock: &str) -> Result<(), String> {
    let manifest: Value = serde_json::from_str(manifest).map_err(|e| e.to_string())?;
    let lock: Value = serde_json::from_str(lock).map_err(|e| e.to_string())?;
    let deps = manifest["dependencies"]
        .as_object()
        .ok_or("package.json has no dependencies")?;
    let [(name, version)] = deps.iter().collect::<Vec<_>>()[..] else {
        return Err("package.json has more than one dependency".to_owned());
    };
    let version = version.as_str().unwrap_or_default();
    let exact = version.split('.').count() == 3
        && version
            .split('.')
            .all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit()));
    if name != package || !exact {
        return Err(format!("package.json does not pin {package} exactly"));
    }
    if lock["lockfileVersion"] != 3 {
        return Err("the lock is not lockfileVersion 3".to_owned());
    }
    let packages = lock["packages"]
        .as_object()
        .ok_or("the lock has no packages")?;
    if packages.get("").map(|root| &root["dependencies"]) != Some(&manifest["dependencies"]) {
        return Err("the lock's root is not package.json's".to_owned());
    }
    let root = format!("node_modules/{package}");
    if packages.get(&root).map(|entry| &entry["version"]) != Some(&Value::from(version)) {
        return Err(format!("the lock does not hold {package} {version}"));
    }
    for (path, entry) in packages.iter().filter(|(path, _)| !path.is_empty()) {
        let resolved = entry["resolved"].as_str().unwrap_or_default();
        let integrity = entry["integrity"].as_str().unwrap_or_default();
        if !resolved.starts_with(crate::snapshot::NPM_REGISTRY) {
            return Err(format!("{path} is not from the npm registry"));
        }
        if !integrity.starts_with("sha512-") {
            return Err(format!("{path} has no SHA-512 integrity"));
        }
        if entry.get("hasInstallScript").is_some() || entry.get("link").is_some() {
            return Err(format!("{path} runs an install script or is a link"));
        }
    }
    Ok(())
}

fn file<'a>(pins: &'a ToolPins, name: &str) -> &'a str {
    pins.files
        .iter()
        .find(|(file, _)| *file == name)
        .map(|(_, body)| *body)
        .unwrap()
}

#[test]
fn each_tools_files_are_the_reviewed_ones() {
    for pins in &TOOLS {
        assert_eq!(
            pins.digest(),
            pins.reviewed,
            "{}'s pinned files changed since they were reviewed: review them, then set its \
             `reviewed` to this digest",
            pins.id
        );
    }
}

#[test]
fn each_pin_is_exact_and_hashed_or_integrity_checked() {
    for pins in &TOOLS {
        match pins.kind {
            ToolKind::Python { project, .. } => {
                let names = check_requirements(file(pins, "requirements.txt"))
                    .unwrap_or_else(|err| panic!("{}: {err}", pins.id));
                assert!(names.iter().any(|name| name == project), "{}", pins.id);
                assert_eq!(pins.files.len(), 1, "{}", pins.id);
            }
            ToolKind::Npm { package, .. } => {
                check_npm(
                    package,
                    file(pins, "package.json"),
                    file(pins, "package-lock.json"),
                )
                .unwrap_or_else(|err| panic!("{}: {err}", pins.id));
                assert_eq!(pins.files.len(), 2, "{}", pins.id);
            }
        }
    }
}

#[test]
fn a_drifted_requirement_is_refused() {
    let hash = format!("    --hash=sha256:{}", "a".repeat(64));
    assert!(check_requirements(&format!("x==1.0 \\\n{hash}\n")).is_ok());
    // No hash, a range, a missing hash line, a short or upper-case hash.
    assert!(check_requirements("x==1.0\n").is_err());
    assert!(check_requirements(&format!("x>=1.0 \\\n{hash}\n")).is_err());
    assert!(check_requirements("x==1.0 \\\n").is_err());
    assert!(check_requirements("x==1.0 \\\n    --hash=sha256:abc\n").is_err());
    let upper = format!("x==1.0 \\\n    --hash=sha256:{}\n", "A".repeat(64));
    assert!(check_requirements(&upper).is_err());
    assert!(check_requirements(&format!("git+https://x/y \\\n{hash}\n")).is_err());
}

#[test]
fn a_drifted_lock_is_refused() {
    let pins = ToolPins::of("companies-house-mcp").unwrap();
    let manifest = file(pins, "package.json");
    let lock = file(pins, "package-lock.json");
    assert!(check_npm("companies-house-mcp", manifest, lock).is_ok());
    let mut changed: Value = serde_json::from_str(lock).unwrap();
    let entry = changed["packages"]
        .as_object_mut()
        .unwrap()
        .iter_mut()
        .find(|(path, _)| !path.is_empty())
        .unwrap()
        .1;
    entry["hasInstallScript"] = Value::Bool(true);
    assert!(check_npm("companies-house-mcp", manifest, &changed.to_string()).is_err());
    let ranged = manifest.replace("\"4.0.1\"", "\"^4.0.1\"");
    assert!(check_npm("companies-house-mcp", &ranged, lock).is_err());
    let http = lock.replacen(
        "https://registry.npmjs.org/",
        "http://registry.npmjs.org/",
        1,
    );
    assert!(check_npm("companies-house-mcp", manifest, &http).is_err());
    // One byte more is another digest.
    let body = format!("{manifest} ");
    let drifted = [("package.json", body.as_str()), ("package-lock.json", lock)];
    assert_eq!(super::files_digest(pins.files), pins.reviewed);
    assert_ne!(super::files_digest(&drifted), pins.reviewed);
}

#[test]
fn ids_are_unique_and_folder_names() {
    let mut ids: Vec<&str> = super::tool_ids().collect();
    let all = ids.len();
    ids.sort_unstable();
    ids.dedup();
    assert_eq!(ids.len(), all);
    for id in ids {
        assert!(
            id.bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        );
    }
}
