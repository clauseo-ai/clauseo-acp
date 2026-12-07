//! Tracked changes with the real stetdoc, when one is on `PATH` (a debug build's app finds it
//! the same way; CI may have none, and the test then says so and passes). The Hindi letter
//! (`fixtures/hindi/patra.docx`) gets one tracked replacement from stetdoc itself in the setup;
//! the host lists it, accepts the insertion alone, and stetdoc then reads the file as written:
//! one change left, and the new text part of the document even before the remaining deletion
//! is decided. A file whose changes are all in its header, footer and notes or are formatting
//! (`fixtures/revisions/tracked-nonbody-only.docx`) is listed, decided one change at a time and
//! then all at once.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::time::Duration;

use clauseo_host::HostConfig;
use clauseo_process::{AsyncIoTimer, PassthroughLauncher, SpawnOptions};
use clauseo_profile::skills::stetdoc::{RunOptions, run_for};
use clauseo_protocol::{
    CommandOutcome, CommentAct, DecideRevisions, ErrorCode, HostCommand, HostQuery, MatterId,
    MatterPath, QueryResult, RevisionDecision, RevisionKind, RevisionList, RevisionPlace,
    ShownChange, ShownThread, WriteComment,
};

use crate::support::{Dir, FAKE, Running, Scenario};
use crate::write;

/// `patra.docx`: the letter as `generate.py` writes it.
const ORIGINAL: &[u8] = include_bytes!("../fixtures/hindi/patra.docx");

/// A file whose six changes are formatting or in its header, footer and notes.
const NONBODY_ONLY: &[u8] = include_bytes!("../fixtures/revisions/tracked-nonbody-only.docx");

/// Asha's insertion with Bina's deletion inside it (`fixtures/revisions/README.md`).
const NESTED: &[u8] = include_bytes!("../fixtures/revisions/nested-reject.docx");

/// Text of the letter's third paragraph, and what the setup replaces it with.
const OLD: &str = "अंतिम फ़ैसला";
const NEW: &str = "निर्णय";

/// The first `stetdoc` on `PATH`, as `which` finds it.
#[expect(
    clippy::disallowed_methods,
    reason = "the test looks for a stetdoc the machine has; it may have none"
)]
fn stetdoc_on_path() -> Option<PathBuf> {
    let name = format!("stetdoc{}", std::env::consts::EXE_SUFFIX);
    std::env::split_paths(&std::env::var_os("PATH")?)
        .map(|dir| dir.join(&name))
        .find(|program| program.is_absolute() && program.is_file())
}

/// stetdoc's stdout for `args`, which must exit 0.
fn stetdoc(program: &Path, args: &[&str]) -> String {
    let launcher = PassthroughLauncher::new(SpawnOptions::new().clear_env());
    let args: Vec<OsString> = args.iter().map(OsString::from).collect();
    let ran = futures::executor::block_on(run_for(
        &launcher,
        &AsyncIoTimer,
        program,
        &args,
        &RunOptions::new(Duration::from_secs(10)),
    ))
    .unwrap();
    let stdout = String::from_utf8(ran.stdout).unwrap();
    assert_eq!(ran.code, Some(0), "{stdout}{}", ran.stderr_tail);
    stdout
}

fn list(host: &Running, matter: MatterId, path: &MatterPath) -> RevisionList {
    let query = HostQuery::ListRevisions {
        matter,
        path: path.clone(),
    };
    match host.query(query).unwrap() {
        QueryResult::Revisions(list) => list,
        other => panic!("not revisions: {other:?}"),
    }
}

#[test]
fn the_real_stetdoc_lists_and_accepts_a_tracked_change() {
    let Some(program) = stetdoc_on_path() else {
        eprintln!("skipped: no stetdoc on PATH");
        return;
    };
    let dir = Dir::new(
        "revisions-real",
        &[(FAKE, Scenario::Bundled("prompt-stream"))],
    );
    let folder = dir.work_path("letter");
    let file = folder.join("patra.docx");
    write::write(&file, ORIGINAL);
    let file_text = file.to_str().unwrap();
    stetdoc(
        &program,
        &[
            "replace",
            file_text,
            OLD,
            NEW,
            "--in-place",
            "--author",
            "Clauseo",
        ],
    );
    let host = dir.start_with(0, |config: HostConfig| {
        config.with_stetdoc(program.clone(), "Clauseo".to_owned())
    });
    let matter = host.create_matter("letter", &folder);
    let path = MatterPath::new("patra.docx").unwrap();

    let before = list(&host, matter, &path);
    assert!(!before.truncated);
    let kinds: Vec<_> = before.revisions.iter().map(|r| r.kind).collect();
    assert_eq!(
        kinds,
        [RevisionKind::Delete, RevisionKind::Insert],
        "{before:?}"
    );
    for revision in &before.revisions {
        assert_eq!(revision.author, "Clauseo");
        assert_eq!(revision.block, "p3");
        assert!(revision.at.is_some(), "{revision:?}");
    }
    assert_eq!(before.revisions[0].text.as_deref(), Some(OLD));
    assert_eq!(before.revisions[1].text.as_deref(), Some(NEW));

    let insertion = before.revisions[1].ids.clone();
    let outcome = host.ok(HostCommand::DecideRevisions(DecideRevisions {
        matter,
        path: path.clone(),
        version: before.version,
        shown: as_listed(&before, &insertion),
        whole: None,
        decision: RevisionDecision::Accept,
    }));
    assert!(
        matches!(outcome, CommandOutcome::RevisionsDecided { .. }),
        "{outcome:?}"
    );

    let after = list(&host, matter, &path);
    assert_ne!(after.version, before.version);
    let left: Vec<_> = after.revisions.iter().map(|r| r.kind).collect();
    assert_eq!(left, [RevisionKind::Delete], "{after:?}");
    let final_text = stetdoc(&program, &["view", file_text, "--mode", "final"]);
    assert!(final_text.contains(NEW), "{final_text}");
    assert!(!final_text.contains(OLD), "{final_text}");
    // The insertion is plain text now: the document before its tracked changes holds it too.
    let original_text = stetdoc(&program, &["view", file_text, "--mode", "original"]);
    assert!(original_text.contains(NEW), "{original_text}");
    host.shutdown();
}

/// The listed changes holding `ids`, as a page that drew them shows them.
fn as_listed(list: &RevisionList, ids: &[u32]) -> Vec<ShownChange> {
    list.revisions
        .iter()
        .filter(|r| r.ids.iter().any(|id| ids.contains(id)))
        .map(|r| ShownChange {
            ids: r.ids.clone(),
            kind: r.kind,
            author: r.author.clone(),
            place: r.place,
            text: r.text.clone().unwrap_or_default(),
        })
        .collect()
}

/// Thread `comment` as stetdoc's own thread view of `file` lists it: what a page that drew it
/// shows.
fn thread_shown(program: &Path, file: &str, comment: u32) -> ShownThread {
    let out = stetdoc(program, &["view", file, "--comments", "--all", "--json"]);
    let view: serde_json::Value = serde_json::from_str(&out).unwrap();
    let text = view["text"].as_str().unwrap();
    let names = text
        .lines()
        .find_map(|l| l.strip_prefix("{authors: "))
        .unwrap()
        .trim_end_matches('}');
    let mut thread = None;
    let mut shown = None;
    for line in text.lines().map(str::trim_start) {
        if let Some(head) = line.strip_prefix("{thread ") {
            let quoted = &head[head.find(" \"").unwrap() + 1..head.len() - 1];
            thread = Some(serde_json::from_str::<String>(quoted).unwrap());
            continue;
        }
        let Some((head, words)) = line.strip_prefix("{c").and_then(|r| r.split_once('}')) else {
            continue;
        };
        let fields: Vec<&str> = head.split(' ').collect();
        if fields[0] == comment.to_string() {
            let code = fields[1];
            let name = names
                .split(" · ")
                .find_map(|one| one.strip_prefix(&format!("{code} ")))
                .unwrap()
                .trim_matches('"');
            shown = Some(ShownThread {
                author: name.to_owned(),
                at: fields.get(2).map(|day| format!("{day}T00:00:00Z")),
                words: words.trim().to_owned(),
                anchor: thread.clone().unwrap(),
            });
        }
    }
    shown.unwrap()
}

/// Each listed change's ids, kind and place.
fn shape(list: &RevisionList) -> Vec<(Vec<u32>, RevisionKind, Option<RevisionPlace>)> {
    list.revisions
        .iter()
        .map(|r| (r.ids.clone(), r.kind, r.place))
        .collect()
}

#[test]
fn the_real_stetdoc_decides_changes_outside_the_body_and_formatting() {
    let Some(program) = stetdoc_on_path() else {
        eprintln!("skipped: no stetdoc on PATH");
        return;
    };
    let dir = Dir::new(
        "revisions-real-parts",
        &[(FAKE, Scenario::Bundled("prompt-stream"))],
    );
    let folder = dir.work_path("notice");
    write::write(&folder.join("Notice.docx"), NONBODY_ONLY);
    let host = dir.start_with(0, |config: HostConfig| {
        config.with_stetdoc(program.clone(), "Clauseo".to_owned())
    });
    let matter = host.create_matter("notice", &folder);
    let path = MatterPath::new("Notice.docx").unwrap();
    let decide = |list: &RevisionList, ids: Vec<u32>, decision| {
        let outcome = host.ok(HostCommand::DecideRevisions(DecideRevisions {
            matter,
            path: path.clone(),
            version: list.version,
            shown: as_listed(list, &ids),
            whole: None,
            decision,
        }));
        assert!(
            matches!(outcome, CommandOutcome::RevisionsDecided { .. }),
            "{outcome:?}"
        );
    };
    let (header, note) = (Some(RevisionPlace::HeaderFooter), Some(RevisionPlace::Note));
    let (format, insert, delete) = (
        RevisionKind::Format,
        RevisionKind::Insert,
        RevisionKind::Delete,
    );

    let before = list(&host, matter, &path);
    assert_eq!(
        shape(&before),
        [
            (vec![2], format, None),
            (vec![3], format, None),
            (vec![11], insert, header),
            (vec![12], delete, header),
            (vec![13], insert, note),
            (vec![14], insert, note),
        ]
    );
    assert_eq!(before.revisions[2].text.as_deref(), Some("inserted"));
    assert_eq!(before.revisions[3].text.as_deref(), Some("deleted"));
    assert!(before.revisions.iter().all(|r| r.author == "Reviewer"));

    // The header's insertion accepted: the other five are left, by the same ids.
    decide(&before, vec![11], RevisionDecision::Accept);
    let after = list(&host, matter, &path);
    let ids: Vec<_> = after.revisions.iter().map(|r| r.ids.clone()).collect();
    assert_eq!(ids, [vec![2], vec![3], vec![12], vec![13], vec![14]]);

    // The run's formatting rejected.
    decide(&after, vec![2], RevisionDecision::Reject);
    let after = list(&host, matter, &path);
    let ids: Vec<_> = after.revisions.iter().map(|r| r.ids.clone()).collect();
    assert_eq!(ids, [vec![3], vec![12], vec![13], vec![14]]);

    // Accept all, every change listed named: the paragraph's formatting, the footer's deletion
    // and both notes' insertions.
    decide(&after, ids.concat(), RevisionDecision::Accept);
    let after = list(&host, matter, &path);
    assert_eq!((after.revisions.len(), after.total), (0, 0), "{after:?}");
    let file = folder.join("Notice.docx");
    let check = stetdoc(&program, &["check", "--json", file.to_str().unwrap()]);
    assert!(!check.contains("\"ids\""), "{check}");
    host.shutdown();
}

/// The real stetdoc: two comments on the letter (Word's ids 0 and 1), then a reply to the second
/// under the lawyer's name and a resolve of the first, each a `WriteComment`; stetdoc's own view
/// of the written file shows the reply in its thread and the first thread resolved, then reopened.
#[test]
fn the_real_stetdoc_replies_to_and_resolves_comments() {
    let Some(program) = stetdoc_on_path() else {
        eprintln!("skipped: no stetdoc on PATH");
        return;
    };
    let dir = Dir::new(
        "comments-real",
        &[(FAKE, Scenario::Bundled("prompt-stream"))],
    );
    let folder = dir.work_path("letter");
    let file = folder.join("patra.docx");
    write::write(&file, ORIGINAL);
    let file_text = file.to_str().unwrap();
    let ops = folder.join("ops.json");
    write::write(
        &ops,
        br#"[{"op":"comment","ref":"p1","text":"Check the address."},{"op":"comment","ref":"p2","text":"Is the date right?"}]"#,
    );
    let ops_text = ops.to_str().unwrap();
    stetdoc(
        &program,
        &[
            "edit",
            file_text,
            "--ops",
            ops_text,
            "--in-place",
            "--author",
            "Asha Rao",
        ],
    );
    write::remove_file(&ops);
    let host = dir.start_with(0, |config: HostConfig| {
        config.with_stetdoc(program.clone(), "Ravi Menon".to_owned())
    });
    let matter = host.create_matter("letter", &folder);
    let path = MatterPath::new("patra.docx").unwrap();
    let write_comment = |comment, act| {
        let version = list(&host, matter, &path).version;
        host.ok(HostCommand::WriteComment(WriteComment {
            matter,
            path: path.clone(),
            version,
            comment,
            act,
            shown: thread_shown(&program, file_text, comment),
        }))
    };
    let reply = CommentAct::Reply {
        text: "Yes, 17 March.".to_owned(),
    };
    assert!(matches!(
        write_comment(1, reply),
        CommandOutcome::CommentWritten { .. }
    ));
    assert!(matches!(
        write_comment(0, CommentAct::Resolve),
        CommandOutcome::CommentWritten { .. }
    ));
    let threads = stetdoc(&program, &["view", file_text, "--comments"]);
    assert!(threads.contains("Yes, 17 March."), "{threads}");
    assert!(threads.contains("thread c0 resolved"), "{threads}");
    assert!(
        threads.contains("RM"),
        "the reply is not the lawyer's: {threads}"
    );
    assert!(matches!(
        write_comment(0, CommentAct::Reopen),
        CommandOutcome::CommentWritten { .. }
    ));
    let threads = stetdoc(&program, &["view", file_text, "--comments"]);
    assert!(threads.contains("thread c0 open"), "{threads}");
    host.shutdown();
}

/// The real stetdoc: rejecting Asha's insertion would take Bina's deletion inside it along, which
/// the page never named, so the host refuses it and the file stays byte for byte; accepting the
/// same insertion leaves Bina's deletion, and is written.
#[test]
fn the_real_stetdoc_refuses_a_rejection_that_takes_another_change_along() {
    let Some(program) = stetdoc_on_path() else {
        eprintln!("skipped: no stetdoc on PATH");
        return;
    };
    let dir = Dir::new(
        "revisions-real-nested",
        &[(FAKE, Scenario::Bundled("prompt-stream"))],
    );
    let folder = dir.work_path("fees");
    write::write(&folder.join("Fees.docx"), NESTED);
    let host = dir.start_with(0, |config: HostConfig| {
        config.with_stetdoc(program.clone(), "Clauseo".to_owned())
    });
    let matter = host.create_matter("fees", &folder);
    let path = MatterPath::new("Fees.docx").unwrap();
    let before = list(&host, matter, &path);
    let asha: Vec<u32> = before
        .revisions
        .iter()
        .find(|r| r.author == "Asha Rao")
        .unwrap()
        .ids
        .clone();
    let decide = |decision| {
        HostCommand::DecideRevisions(DecideRevisions {
            matter,
            path: path.clone(),
            version: before.version,
            shown: as_listed(&before, &asha),
            whole: None,
            decision,
        })
    };
    let refused = host.refused(decide(RevisionDecision::Reject), ErrorCode::WordNotAsShown);
    assert!(refused.to_string().contains("more than"), "{refused}");
    assert_eq!(std::fs::read(folder.join("Fees.docx")).unwrap(), NESTED);
    assert!(matches!(
        host.ok(decide(RevisionDecision::Accept)),
        CommandOutcome::RevisionsDecided { .. }
    ));
    let after = list(&host, matter, &path);
    let left: Vec<_> = after
        .revisions
        .iter()
        .map(|r| (r.author.as_str(), r.kind))
        .collect();
    assert_eq!(left, [("Bina Shah", RevisionKind::Delete)]);
    host.shutdown();
}
